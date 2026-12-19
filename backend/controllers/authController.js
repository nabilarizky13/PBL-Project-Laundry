/**
 * Controller Autentikasi, Sesi, Riwayat Masuk & Pemulihan Sandi
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/database');
const {
    logActivity,
    validatePasswordPolicy,
    sha256,
    recordAudit
} = require('../utils/helpers');

const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_jwt_key_laundry_multitenant_2026_xyz';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

async function recordLoginHistory(userId, emailAttempted, req, status, alasan = null) {
    try {
        const ip = req.ip || req.socket?.remoteAddress || '-';
        const ua = String(req.headers['user-agent'] || '-').slice(0, 250);
        await db.execute(
            `INSERT INTO login_histories (user_id, email_attempted, ip_address, user_agent, status, alasan, created_at)
             VALUES (?, ?, ?, ?, ?, ?, NOW())`,
            [userId || null, String(emailAttempted || '').slice(0, 100), ip, ua, status, alasan]
        );
    } catch (e) {
        // Abaikan jika tabel login_histories belum ada
    }
}

exports.login = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Email dan password wajib diisi.'
            });
        }

        const cleanEmail = email.trim();
        const [users] = await db.execute(
            `SELECT u.*, t.nama_laundry, t.status AS tenant_status 
             FROM users u 
             LEFT JOIN tenants t ON u.tenant_id = t.tenant_id 
             WHERE u.email = ? LIMIT 1`,
            [cleanEmail]
        );

        if (users.length === 0) {
            await recordLoginHistory(null, cleanEmail, req, 'gagal', 'Email tidak ditemukan');
            return res.status(401).json({
                success: false,
                message: 'Email atau password yang Anda masukkan salah.'
            });
        }

        const user = users[0];

        // Cek status akun nonaktif (Fitur 11)
        if (user.status_akun === 'nonaktif') {
            await recordLoginHistory(user.user_id, cleanEmail, req, 'gagal', 'Akun dinonaktifkan');
            return res.status(403).json({
                success: false,
                message: `Akun Anda dinonaktifkan. ${user.nonaktif_alasan ? 'Alasan: ' + user.nonaktif_alasan : ''}`.trim()
            });
        }

        // Cek penguncian sementara (Fitur 05)
        if (user.locked_until && new Date(user.locked_until) > new Date()) {
            const sisaMenit = Math.ceil((new Date(user.locked_until) - new Date()) / 60000);
            await recordLoginHistory(user.user_id, cleanEmail, req, 'terkunci', `Terkunci ${sisaMenit} menit`);
            return res.status(423).json({
                success: false,
                message: `Akun dikunci sementara karena ${MAX_FAILED_ATTEMPTS}x gagal masuk. Coba lagi dalam ${sisaMenit} menit.`
            });
        }

        // Verifikasi kata sandi bcrypt
        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            const nextFails = (user.failed_attempts || 0) + 1;
            if (nextFails >= MAX_FAILED_ATTEMPTS) {
                const lockUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
                await db.execute(
                    'UPDATE users SET failed_attempts = ?, locked_until = ? WHERE user_id = ?',
                    [nextFails, lockUntil, user.user_id]
                );
                await recordLoginHistory(user.user_id, cleanEmail, req, 'terkunci', `Gagal ${nextFails}x berturut-turut`);
                return res.status(423).json({
                    success: false,
                    message: `Terlalu banyak percobaan gagal. Akun dikunci selama ${LOCK_MINUTES} menit.`
                });
            } else {
                await db.execute(
                    'UPDATE users SET failed_attempts = ?, locked_until = NULL WHERE user_id = ?',
                    [nextFails, user.user_id]
                );
                await recordLoginHistory(user.user_id, cleanEmail, req, 'gagal', `Password salah (percobaan ${nextFails})`);
            }
            return res.status(401).json({
                success: false,
                message: 'Email atau password yang Anda masukkan salah.'
            });
        }

        // Cek status tenant jika bukan Super Admin
        if (user.role !== 'super_admin' && user.tenant_status !== 'aktif') {
            await recordLoginHistory(user.user_id, cleanEmail, req, 'gagal', 'Tenant nonaktif');
            return res.status(403).json({
                success: false,
                message: 'Akun usaha laundry Anda dinonaktifkan oleh Super Admin. Silakan hubungi admin pengelola sistem.'
            });
        }

        // Reset penghitung gagal login
        await db.execute('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE user_id = ?', [user.user_id]);

        // Simpan sesi ke tabel user_sessions (Fitur 09)
        const sessionId = crypto.randomBytes(24).toString('hex');
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        try {
            const ip = req.ip || req.socket?.remoteAddress || '-';
            const ua = String(req.headers['user-agent'] || '-').slice(0, 250);
            await db.execute(
                `INSERT INTO user_sessions (session_id, user_id, ip_address, user_agent, is_trusted, expires_at, created_at)
                 VALUES (?, ?, ?, ?, 1, ?, NOW())`,
                [sessionId, user.user_id, ip, ua, expiresAt]
            );
        } catch (e) {
            // Abaikan jika tabel user_sessions belum dimigrasi
        }

        const token = jwt.sign(
            {
                userId: user.user_id,
                tenantId: user.tenant_id,
                role: user.role,
                nama: user.nama,
                email: user.email,
                sessionId
            },
            JWT_SECRET,
            { expiresIn: JWT_EXPIRES_IN }
        );

        await recordLoginHistory(user.user_id, cleanEmail, req, 'berhasil', 'Login sukses');
        await logActivity(user.tenant_id, user.user_id, 'Login Berhasil', 'Pengguna masuk ke sistem.');

        return res.json({
            success: true,
            message: 'Login berhasil.',
            token,
            user: {
                userId: user.user_id,
                tenantId: user.tenant_id,
                nama: user.nama,
                email: user.email,
                role: user.role,
                tenantNama: user.nama_laundry || 'Super Admin'
            }
        });
    } catch (err) {
        console.error('Error saat login:', err);
        return res.status(500).json({
            success: false,
            message: 'Terjadi kesalahan pada server: ' + err.message
        });
    }
};

// Pendaftaran Usaha Laundry Baru Mandiri (Fitur 01 & 04)
exports.register = async (req, res) => {
    const connection = await db.getConnection();
    try {
        const { nama_laundry, alamat_laundry, no_telp, nama, email, password } = req.body;

        if (!nama_laundry || !nama || !email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Nama usaha laundry, nama pemilik, email, dan kata sandi wajib diisi.'
            });
        }

        const policy = validatePasswordPolicy(password);
        if (!policy.valid) {
            return res.status(400).json({ success: false, message: policy.message });
        }

        const [existing] = await connection.execute('SELECT 1 FROM users WHERE email = ?', [email.trim()]);
        if (existing.length > 0) {
            return res.status(400).json({ success: false, message: 'Email sudah terdaftar di sistem.' });
        }

        await connection.beginTransaction();

        const [tenantRes] = await connection.execute(
            'INSERT INTO tenants (nama_laundry, alamat_laundry, no_telp, status, created_at) VALUES (?, ?, ?, ?, NOW())',
            [nama_laundry.trim(), alamat_laundry ? alamat_laundry.trim() : '', no_telp ? no_telp.trim() : '', 'aktif']
        );
        const tenantId = tenantRes.insertId;

        const hashed = await bcrypt.hash(password, 10);
        const [userRes] = await connection.execute(
            'INSERT INTO users (tenant_id, nama, email, password_hash, role, status_akun, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())',
            [tenantId, nama.trim(), email.trim(), hashed, 'tenant_admin', 'aktif']
        );
        const userId = userRes.insertId;

        // Kategori & Layanan bawaan agar tenant langsung siap pakai
        const [catRes] = await connection.execute(
            'INSERT INTO categories (tenant_id, nama_kategori, created_at) VALUES (?, ?, NOW())',
            [tenantId, 'Reguler']
        );
        await connection.execute(
            'INSERT INTO categories (tenant_id, nama_kategori, created_at) VALUES (?, ?, NOW()), (?, ?, NOW())',
            [tenantId, 'Express', tenantId, 'Laundry Satuan']
        );
        await connection.execute(
            'INSERT INTO services (category_id, tenant_id, nama_layanan, satuan, harga_per_satuan, estimasi_waktu_jam, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())',
            [catRes.insertId, tenantId, 'Cuci Komplit Reguler', 'kg', 7000, 48]
        );

        await recordAudit({
            tenantId,
            userId,
            namaTabel: 'tenants',
            recordId: tenantId,
            aksi: 'INSERT',
            nilaiBaru: { nama_laundry, email }
        }, connection);

        await connection.commit();
        await logActivity(tenantId, userId, 'Registrasi Tenant Mandiri', `Usaha baru ${nama_laundry} mendaftar ke sistem.`);

        return res.status(201).json({
            success: true,
            message: `Pendaftaran ${nama_laundry} berhasil! Silakan login menggunakan email Anda.`
        });
    } catch (err) {
        await connection.rollback();
        return res.status(500).json({ success: false, message: err.message });
    } finally {
        connection.release();
    }
};

// Ganti Kata Sandi dengan konfirmasi sandi lama (Fitur 08)
exports.changePassword = async (req, res) => {
    try {
        const userId = req.user.userId;
        const { old_password, new_password } = req.body;

        if (!old_password || !new_password) {
            return res.status(400).json({ success: false, message: 'Kata sandi lama dan baru wajib diisi.' });
        }

        const policy = validatePasswordPolicy(new_password);
        if (!policy.valid) {
            return res.status(400).json({ success: false, message: policy.message });
        }

        const [rows] = await db.execute('SELECT password_hash FROM users WHERE user_id = ?', [userId]);
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan.' });
        }

        const validOld = await bcrypt.compare(old_password, rows[0].password_hash);
        if (!validOld) {
            return res.status(400).json({ success: false, message: 'Kata sandi lama yang Anda masukkan salah.' });
        }

        const newHash = await bcrypt.hash(new_password, 10);
        await db.execute('UPDATE users SET password_hash = ? WHERE user_id = ?', [newHash, userId]);
        await logActivity(req.user.tenantId, userId, 'Ganti Kata Sandi', 'Pengguna mengganti kata sandi akun.');

        return res.json({ success: true, message: 'Kata sandi berhasil diperbarui.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

// Lupa Kata Sandi -> buat token sekali pakai ber-hash SHA-256 (Fitur 07)
exports.forgotPassword = async (req, res) => {
    try {
        const { email } = req.body;
        if (!email) {
            return res.status(400).json({ success: false, message: 'Email wajib diisi.' });
        }

        const [rows] = await db.execute('SELECT user_id, nama FROM users WHERE email = ? LIMIT 1', [email.trim()]);
        if (rows.length === 0) {
            return res.json({
                success: true,
                message: 'Jika email terdaftar, token pemulihan sekali pakai telah dibuat.'
            });
        }

        const rawToken = crypto.randomBytes(16).toString('hex');
        const tokenHash = sha256(rawToken);
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

        await db.execute(
            'INSERT INTO password_resets (user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, NOW())',
            [rows[0].user_id, tokenHash, expiresAt]
        );

        await logActivity(null, rows[0].user_id, 'Permintaan Reset Sandi', 'Token reset sekali pakai dibuat (berlaku 15 menit).');

        return res.json({
            success: true,
            message: 'Token pemulihan sekali pakai berhasil dibuat (simulasi lokal tanpa SMTP). Berlaku 15 menit.',
            resetToken: rawToken
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.resetPassword = async (req, res) => {
    const connection = await db.getConnection();
    try {
        const { token, new_password } = req.body;
        if (!token || !new_password) {
            return res.status(400).json({ success: false, message: 'Token dan kata sandi baru wajib diisi.' });
        }

        const policy = validatePasswordPolicy(new_password);
        if (!policy.valid) {
            return res.status(400).json({ success: false, message: policy.message });
        }

        const tokenHash = sha256(token.trim());
        const [rows] = await connection.execute(
            'SELECT * FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW() LIMIT 1',
            [tokenHash]
        );

        if (rows.length === 0) {
            return res.status(400).json({ success: false, message: 'Token reset tidak valid, sudah dipakai, atau kedaluwarsa.' });
        }

        const pr = rows[0];
        await connection.beginTransaction();

        const newHash = await bcrypt.hash(new_password, 10);
        await connection.execute(
            'UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL WHERE user_id = ?',
            [newHash, pr.user_id]
        );
        await connection.execute('UPDATE password_resets SET used_at = NOW() WHERE reset_id = ?', [pr.reset_id]);
        await connection.execute('UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [pr.user_id]);

        await connection.commit();
        await logActivity(null, pr.user_id, 'Reset Kata Sandi', 'Kata sandi berhasil dipulihkan menggunakan token sekali pakai.');

        return res.json({ success: true, message: 'Kata sandi berhasil diatur ulang. Silakan login kembali.' });
    } catch (err) {
        await connection.rollback();
        return res.status(500).json({ success: false, message: err.message });
    } finally {
        connection.release();
    }
};

exports.getMe = async (req, res) => {
    try {
        return res.json({ success: true, user: req.user });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Gagal mengambil data profil.' });
    }
};

exports.getSessions = async (req, res) => {
    try {
        const [sessions] = await db.execute(
            `SELECT session_id, ip_address, user_agent, is_trusted, expires_at, revoked_at, created_at
             FROM user_sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
            [req.user.userId]
        );
        return res.json({ success: true, data: sessions, currentSessionId: req.user.sessionId });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.revokeSession = async (req, res) => {
    try {
        const { sessionId } = req.params;
        await db.execute(
            'UPDATE user_sessions SET revoked_at = NOW() WHERE session_id = ? AND user_id = ?',
            [sessionId, req.user.userId]
        );
        return res.json({ success: true, message: 'Sesi perangkat berhasil dicabut.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.logoutAll = async (req, res) => {
    try {
        await db.execute(
            'UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL',
            [req.user.userId]
        );
        await logActivity(req.user.tenantId, req.user.userId, 'Keluar Semua Perangkat', 'Seluruh sesi aktif pengguna diakhiri.');
        return res.json({ success: true, message: 'Semua sesi aktif di seluruh perangkat berhasil diakhiri.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.getLoginHistory = async (req, res) => {
    try {
        const [rows] = await db.execute(
            `SELECT history_id, email_attempted, ip_address, user_agent, status, alasan, created_at
             FROM login_histories WHERE user_id = ? ORDER BY history_id DESC LIMIT 30`,
            [req.user.userId]
        );
        return res.json({ success: true, data: rows });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.logout = async (req, res) => {
    try {
        if (req.user) {
            if (req.user.sessionId) {
                try {
                    await db.execute('UPDATE user_sessions SET revoked_at = NOW() WHERE session_id = ?', [req.user.sessionId]);
                } catch (e) { /* ignore */ }
            }
            await logActivity(req.user.tenantId, req.user.userId, 'Logout', 'Pengguna keluar dari sistem.');
        }
        return res.json({ success: true, message: 'Logout berhasil.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Gagal logout.' });
    }
};
