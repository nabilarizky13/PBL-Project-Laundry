/**
 * Controller Sistem: Kesehatan Aplikasi, Dokumentasi API, API Keys, Audit Chain & Asisten AI
 */
const crypto = require('crypto');
const db = require('../config/database');
const { sha256, maskSensitiveData, logActivity } = require('../utils/helpers');

// 1. Pemeriksaan Kesehatan Aplikasi & Basis Data (Fitur 117)
exports.getHealth = async (req, res) => {
    try {
        await db.execute('SELECT 1 AS ok');
        const [[{ tableCount }]] = await db.execute(
            `SELECT COUNT(*) AS tableCount FROM information_schema.tables WHERE table_schema = DATABASE()`
        );
        return res.json({
            success: true,
            status: 'UP',
            database: 'connected',
            tablesCount: tableCount,
            uptimeSeconds: Math.round(process.uptime()),
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        return res.status(500).json({
            success: false,
            status: 'DOWN',
            database: 'disconnected',
            message: err.message
        });
    }
};

// 2. Dokumentasi API REST (Fitur 131)
exports.getApiDocs = (req, res) => {
    const endpoints = [
        { method: 'POST', path: '/api/auth/login', auth: 'Publik', desc: 'Masuk pengguna dengan penguncian 5x gagal & pencatatan sesi.' },
        { method: 'POST', path: '/api/auth/register', auth: 'Publik', desc: 'Pendaftaran usaha laundry baru beserta akun pemilik.' },
        { method: 'POST', path: '/api/auth/forgot-password', auth: 'Publik', desc: 'Pembuatan token reset kata sandi sekali pakai (hash SHA-256).' },
        { method: 'POST', path: '/api/auth/reset-password', auth: 'Publik', desc: 'Reset kata sandi memakai token sekali pakai.' },
        { method: 'GET', path: '/api/dashboard/stats', auth: 'Tenant / Pegawai', desc: 'Ringkasan metrik dari view v_dashboard_tenant_summary & grafik 7 hari.' },
        { method: 'GET', path: '/api/customers', auth: 'Tenant / Pegawai', desc: 'Daftar pelanggan aktif atau terhapus (deleted=1) dengan filter.' },
        { method: 'POST', path: '/api/orders', auth: 'Tenant / Pegawai', desc: 'Buat transaksi kepala-rincian atomik dengan kunci idempotensi.' },
        { method: 'PUT', path: '/api/orders/:id/status', auth: 'Tenant / Pegawai', desc: 'Ubah status pesanan via stored procedure sp_ubah_status_order.' },
        { method: 'GET', path: '/api/reports/financial', auth: 'Pemilik Laundry', desc: 'Laporan pendapatan, pengeluaran, laba bersih, top layanan & pelanggan.' },
        { method: 'GET', path: '/api/reports/comparison', auth: 'Pemilik Laundry', desc: 'Analitik tren bulanan menggunakan SQL window function & rata-rata bergerak.' },
        { method: 'POST', path: '/api/system/ai-ask', auth: 'Login (Bearer/API Key)', desc: 'Asisten tanya jawab data usaha dengan penyamaran data sensitif & log token.' },
        { method: 'GET', path: '/api/system/audit-verify', auth: 'Super Admin', desc: 'Verifikasi keutuhan rantai hash SHA-256 pada tabel audit_logs.' }
    ];
    return res.json({ success: true, version: '1.0.0', baseUrl: '/api', endpoints });
};

// 3. Manajemen API Key per Pengguna (Fitur 130)
exports.getApiKeys = async (req, res) => {
    try {
        const [keys] = await db.execute(
            `SELECT api_key_id, nama_kunci, key_prefix, last_used_at, revoked_at, created_at
             FROM api_keys WHERE user_id = ? ORDER BY api_key_id DESC`,
            [req.user.userId]
        );
        return res.json({ success: true, data: keys });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.createApiKey = async (req, res) => {
    try {
        const { nama_kunci } = req.body;
        if (!nama_kunci || !nama_kunci.trim()) {
            return res.status(400).json({ success: false, message: 'Nama kunci API wajib diisi.' });
        }

        const rawKey = 'lnd_' + crypto.randomBytes(20).toString('hex');
        const prefix = rawKey.slice(0, 10) + '...';
        const keyHash = sha256(rawKey);

        await db.execute(
            'INSERT INTO api_keys (user_id, tenant_id, nama_kunci, key_prefix, key_hash, created_at) VALUES (?, ?, ?, ?, ?, NOW())',
            [req.user.userId, req.user.tenantId, nama_kunci.trim(), prefix, keyHash]
        );

        await logActivity(req.user.tenantId, req.user.userId, 'Buat Kunci API', `Membuat kunci API: ${nama_kunci.trim()}`);

        return res.status(201).json({
            success: true,
            message: 'Kunci API berhasil dibuat. Simpan sekarang karena hanya tampil satu kali.',
            apiKey: rawKey
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.revokeApiKey = async (req, res) => {
    try {
        const { id } = req.params;
        await db.execute(
            'UPDATE api_keys SET revoked_at = NOW() WHERE api_key_id = ? AND user_id = ?',
            [id, req.user.userId]
        );
        return res.json({ success: true, message: 'Kunci API berhasil dicabut.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

// 4. Audit Logs & Verifikasi Rantai Hash (Fitur 54, 59, 109)
exports.getAuditLogs = async (req, res) => {
    try {
        const [rows] = await db.execute(
            `SELECT a.*, u.nama AS nama_user, t.nama_laundry
             FROM audit_logs a
             LEFT JOIN users u ON a.user_id = u.user_id
             LEFT JOIN tenants t ON a.tenant_id = t.tenant_id
             ORDER BY a.audit_id DESC LIMIT 100`
        );
        return res.json({ success: true, data: rows });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.verifyAuditChain = async (req, res) => {
    try {
        const [rows] = await db.execute('SELECT * FROM audit_logs ORDER BY audit_id ASC');
        const broken = [];
        for (let i = 1; i < rows.length; i++) {
            if (rows[i].prev_hash !== rows[i - 1].row_hash) {
                broken.push({
                    audit_id: rows[i].audit_id,
                    expected_prev: rows[i - 1].row_hash,
                    actual_prev: rows[i].prev_hash
                });
            }
        }
        return res.json({
            success: true,
            totalRecords: rows.length,
            intact: broken.length === 0,
            brokenLinks: broken
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

// 5. Asisten Tanya Jawab Konteks Tenant + Penyamaran PII + Log AI (Fitur 118, 119, 121, 124, 125)
exports.askAssistant = async (req, res) => {
    try {
        const { question } = req.body;
        if (!question || !question.trim()) {
            return res.status(400).json({ success: false, message: 'Pertanyaan tidak boleh kosong.' });
        }

        const userId = req.user.userId;
        const tenantId = req.user.tenantId;
        const maskedPrompt = maskSensitiveData(question.trim());

        // Cek kuota harian (maks 30 pertanyaan/hari per pengguna - Fitur 124)
        const [[{ todayUsed }]] = await db.execute(
            'SELECT COUNT(*) AS todayUsed FROM ai_logs WHERE user_id = ? AND DATE(created_at) = CURDATE()',
            [userId]
        );
        if (todayUsed >= 30) {
            await db.execute(
                `INSERT INTO ai_logs (tenant_id, user_id, fitur, prompt_masked, response_text, tokens_used, status, created_at)
                 VALUES (?, ?, 'asisten_qa', ?, 'Melebihi kuota harian', 0, 'ditolak', NOW())`,
                [tenantId, userId, maskedPrompt]
            );
            return res.status(429).json({
                success: false,
                message: 'Kuota harian asisten (30 pertanyaan/hari) sudah tercapai.'
            });
        }

        const qLower = maskedPrompt.toLowerCase();

        // Tolak pertanyaan lintas tenant bila user bukan super_admin (Fitur 119)
        if (req.user.role !== 'super_admin' && /(tenant lain|laundry lain|semua laundry|toko lain)/i.test(qLower)) {
            const rejectMsg = 'Permintaan ditolak: Asisten hanya dapat mengakses data usaha laundry milik Anda sendiri.';
            await db.execute(
                `INSERT INTO ai_logs (tenant_id, user_id, fitur, prompt_masked, response_text, tokens_used, status, created_at)
                 VALUES (?, ?, 'asisten_qa', ?, ?, 20, 'ditolak', NOW())`,
                [tenantId, userId, maskedPrompt, rejectMsg]
            );
            return res.json({ success: true, data: { answer: rejectMsg, status: 'ditolak', remainingQuota: 30 - todayUsed - 1 } });
        }

        let answer = '';
        if (req.user.role === 'super_admin') {
            const [[{ totalTenants }]] = await db.execute('SELECT COUNT(*) AS totalTenants FROM tenants');
            const [[{ totalOrders }]] = await db.execute('SELECT COUNT(*) AS totalOrders FROM orders');
            const [[{ totalOmset }]] = await db.execute('SELECT COALESCE(SUM(jumlah_bayar),0) AS totalOmset FROM payments');
            answer = `Ringkasan Global Sistem (Sumber: tabel tenants, orders, payments): Saat ini terdapat ${totalTenants} usaha laundry terdaftar dengan total ${totalOrders} transaksi pesanan dan total pembayaran masuk Rp ${Number(totalOmset).toLocaleString('id-ID')}.`;
        } else {
            const [[summary]] = await db.execute(
                'SELECT * FROM v_dashboard_tenant_summary WHERE tenant_id = ? LIMIT 1',
                [tenantId]
            );
            const [[{ unpaidCount }]] = await db.execute(
                "SELECT COUNT(*) AS unpaidCount FROM orders WHERE tenant_id = ? AND status_pembayaran = 'Belum Lunas'",
                [tenantId]
            );
            const [lowStock] = await db.execute(
                'SELECT nama_barang, stok, satuan FROM inventories WHERE tenant_id = ? AND stok <= stok_minimal',
                [tenantId]
            );

            if (/stok|inventaris|habis|detergen|pewangi/i.test(qLower)) {
                answer = lowStock.length > 0
                    ? `Peringatan Stok (Sumber: tabel inventories): Ada ${lowStock.length} item menipis, yaitu ${lowStock.map(i => `${i.nama_barang} (sisa ${parseFloat(i.stok)} ${i.satuan})`).join(', ')}.`
                    : 'Kondisi Stok Aman (Sumber: tabel inventories): Seluruh perlengkapan laundry saat ini masih di atas batas minimum.';
            } else if (/lunas|bayar|hutang|piutang|tagihan/i.test(qLower)) {
                answer = `Status Tagihan (Sumber: tabel orders & payments): Terdapat ${unpaidCount} pesanan berstatus Belum Lunas. Total kas masuk yang sudah diterima adalah Rp ${Number(summary?.total_pendapatan || 0).toLocaleString('id-ID')}.`;
            } else {
                const laba = Number(summary?.total_pendapatan || 0) - Number(summary?.total_pengeluaran || 0);
                answer = `Ringkasan Usaha ${summary?.nama_laundry || ''} (Sumber: view v_dashboard_tenant_summary): Total ${summary?.total_pelanggan || 0} pelanggan, ${summary?.total_pesanan || 0} pesanan (${summary?.pesanan_proses || 0} sedang diproses, ${unpaidCount} belum lunas), pendapatan Rp ${Number(summary?.total_pendapatan || 0).toLocaleString('id-ID')}, pengeluaran Rp ${Number(summary?.total_pengeluaran || 0).toLocaleString('id-ID')}, dan laba bersih Rp ${laba.toLocaleString('id-ID')}.`;
            }
        }

        const tokensUsed = Math.max(15, Math.ceil((maskedPrompt.length + answer.length) / 4));
        await db.execute(
            `INSERT INTO ai_logs (tenant_id, user_id, fitur, prompt_masked, response_text, tokens_used, status, created_at)
             VALUES (?, ?, 'asisten_qa', ?, ?, ?, 'berhasil', NOW())`,
            [tenantId, userId, maskedPrompt, answer, tokensUsed]
        );

        const [recentAi] = await db.execute(
            'SELECT ai_log_id, fitur, prompt_masked, response_text, tokens_used, status, created_at FROM ai_logs WHERE user_id = ? ORDER BY ai_log_id DESC LIMIT 10',
            [userId]
        );

        return res.json({
            success: true,
            data: {
                answer,
                maskedPrompt,
                tokensUsed,
                remainingQuota: Math.max(0, 30 - todayUsed - 1),
                history: recentAi
            }
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.getAiHistory = async (req, res) => {
    try {
        const [rows] = await db.execute(
            'SELECT ai_log_id, fitur, prompt_masked, response_text, tokens_used, status, created_at FROM ai_logs WHERE user_id = ? ORDER BY ai_log_id DESC LIMIT 20',
            [req.user.userId]
        );
        return res.json({ success: true, data: rows });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};
