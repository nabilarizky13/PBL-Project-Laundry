/**
 * Controller Profil Usaha & Kelola Pegawai Tenant
 */
const bcrypt = require('bcryptjs');
const db = require('../config/database');
const { logActivity } = require('../utils/helpers');
const { verifyTenantOwnership } = require('../middleware/authMiddleware');

// 1. Profil Usaha Laundry
exports.getProfile = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const [rows] = await db.execute('SELECT * FROM tenants WHERE tenant_id = ?', [tenantId]);
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Tenant tidak ditemukan.' });
        }
        return res.json({ success: true, data: rows[0] });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateProfile = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const userId = req.user.userId;
        const { nama_laundry, alamat_laundry, no_telp, password_baru } = req.body;

        if (!nama_laundry) {
            return res.status(400).json({ success: false, message: 'Nama usaha laundry tidak boleh kosong.' });
        }

        await db.execute(
            'UPDATE tenants SET nama_laundry = ?, alamat_laundry = ?, no_telp = ? WHERE tenant_id = ?',
            [nama_laundry.trim(), alamat_laundry ? alamat_laundry.trim() : '', no_telp ? no_telp.trim() : '', tenantId]
        );

        if (password_baru && password_baru.trim()) {
            const hashedPassword = await bcrypt.hash(password_baru.trim(), 10);
            await db.execute('UPDATE users SET password_hash = ? WHERE user_id = ?', [hashedPassword, userId]);
        }

        await logActivity(tenantId, userId, 'Update Profil Laundry', `Memperbarui profil usaha: ${nama_laundry}`);

        return res.json({
            success: true,
            message: 'Profil usaha laundry berhasil diperbarui.',
            namaLaundry: nama_laundry
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

// 2. Kelola Pegawai
exports.getEmployees = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const [employees] = await db.execute(
            `SELECT u.user_id, u.tenant_id, u.nama, u.email, u.role, u.created_at, 
                    (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.user_id) AS total_order_dibuat 
             FROM users u 
             WHERE u.tenant_id = ? AND u.role = 'pegawai' 
             ORDER BY u.user_id ASC`,
            [tenantId]
        );
        return res.json({ success: true, data: employees });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.createEmployee = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { nama, email, password } = req.body;

        if (!nama || !email || !password) {
            return res.status(400).json({ success: false, message: 'Nama, Email, dan Password wajib diisi.' });
        }

        const [existing] = await db.execute('SELECT 1 FROM users WHERE email = ?', [email.trim()]);
        if (existing.length > 0) {
            return res.status(400).json({ success: false, message: 'Email sudah terdaftar untuk pengguna lain.' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const [result] = await db.execute(
            'INSERT INTO users (tenant_id, nama, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, NOW())',
            [tenantId, nama.trim(), email.trim(), hashedPassword, 'pegawai']
        );

        await logActivity(tenantId, req.user.userId, 'Tambah Pegawai', `Menambahkan akun pegawai: ${nama} (${email})`);

        return res.json({
            success: true,
            message: `Akun pegawai ${nama} berhasil dibuat.`,
            employeeId: result.insertId
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateEmployee = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;
        const { nama, email, password } = req.body;

        const isOwner = await verifyTenantOwnership('users', 'user_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        const [existing] = await db.execute('SELECT 1 FROM users WHERE email = ? AND user_id != ?', [email.trim(), id]);
        if (existing.length > 0) {
            return res.status(400).json({ success: false, message: 'Email sudah digunakan oleh akun lain.' });
        }

        if (password && password.trim()) {
            const hashedPassword = await bcrypt.hash(password.trim(), 10);
            await db.execute(
                'UPDATE users SET nama = ?, email = ?, password_hash = ? WHERE user_id = ? AND tenant_id = ?',
                [nama.trim(), email.trim(), hashedPassword, id, tenantId]
            );
        } else {
            await db.execute(
                'UPDATE users SET nama = ?, email = ? WHERE user_id = ? AND tenant_id = ?',
                [nama.trim(), email.trim(), id, tenantId]
            );
        }

        await logActivity(tenantId, req.user.userId, 'Update Pegawai', `Memperbarui data pegawai ID #${id} (${nama})`);

        return res.json({ success: true, message: `Data pegawai ${nama} berhasil diperbarui.` });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.deleteEmployee = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;

        const isOwner = await verifyTenantOwnership('users', 'user_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        const [[{ orderCount }]] = await db.execute('SELECT COUNT(*) AS orderCount FROM orders WHERE user_id = ?', [id]);
        if (orderCount > 0) {
            return res.status(400).json({
                success: false,
                message: 'Pegawai ini tidak dapat dihapus karena sudah memiliki riwayat mencatat transaksi pesanan cucian.'
            });
        }

        await db.execute('DELETE FROM users WHERE user_id = ? AND tenant_id = ?', [id, tenantId]);
        await logActivity(tenantId, req.user.userId, 'Hapus Pegawai', `Menghapus pegawai ID #${id}`);

        return res.json({ success: true, message: 'Akun pegawai berhasil dihapus.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

