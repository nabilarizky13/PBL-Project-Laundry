/**
 * Controller Panel Super Administrator
 */
const bcrypt = require('bcryptjs');
const db = require('../config/database');
const { logActivity } = require('../utils/helpers');

// 1. Dashboard Global Stats
exports.getGlobalStats = async (req, res) => {
    try {
        const [[{ totalTenants }]] = await db.execute('SELECT COUNT(*) AS totalTenants FROM tenants');
        const [[{ activeTenants }]] = await db.execute("SELECT COUNT(*) AS activeTenants FROM tenants WHERE status = 'aktif'");
        const [[{ totalUsers }]] = await db.execute('SELECT COUNT(*) AS totalUsers FROM users');
        const [[{ totalOrders }]] = await db.execute('SELECT COUNT(*) AS totalOrders FROM orders');
        const [[{ totalMoney }]] = await db.execute('SELECT COALESCE(SUM(jumlah_bayar), 0) AS totalMoney FROM payments');

        // Daftar Tenant
        const [tenants] = await db.execute(
            `SELECT t.*, 
                    (SELECT COUNT(*) FROM users u WHERE u.tenant_id = t.tenant_id) AS total_users,
                    (SELECT COUNT(*) FROM orders o WHERE o.tenant_id = t.tenant_id) AS total_orders,
                    (SELECT COALESCE(SUM(jumlah_bayar), 0) FROM payments p WHERE p.tenant_id = t.tenant_id) AS total_omset 
             FROM tenants t 
             ORDER BY t.tenant_id DESC`
        );

        // 6 Log Aktivitas Terbaru
        const [recentLogs] = await db.execute(
            `SELECT l.*, t.nama_laundry, u.nama AS nama_user 
             FROM log_entries l 
             LEFT JOIN tenants t ON l.tenant_id = t.tenant_id 
             LEFT JOIN users u ON l.user_id = u.user_id 
             ORDER BY l.log_id DESC LIMIT 6`
        );

        return res.json({
            success: true,
            data: {
                totalTenants,
                activeTenants,
                inactiveTenants: totalTenants - activeTenants,
                totalUsers,
                totalOrders,
                totalMoney: parseFloat(totalMoney),
                tenants,
                recentLogs
            }
        });
    } catch (err) {
        console.error('Error getGlobalStats:', err);
        return res.status(500).json({ success: false, message: err.message });
    }
};

// 2. Kelola Tenants
exports.getTenants = async (req, res) => {
    try {
        const [tenants] = await db.execute(
            `SELECT t.*, 
                    (SELECT u.nama FROM users u WHERE u.tenant_id = t.tenant_id AND u.role = 'tenant_admin' LIMIT 1) AS owner_name,
                    (SELECT u.email FROM users u WHERE u.tenant_id = t.tenant_id AND u.role = 'tenant_admin' LIMIT 1) AS owner_email,
                    (SELECT COUNT(*) FROM users u WHERE u.tenant_id = t.tenant_id) AS total_users,
                    (SELECT COUNT(*) FROM orders o WHERE o.tenant_id = t.tenant_id) AS total_orders 
             FROM tenants t 
             ORDER BY t.tenant_id DESC`
        );
        return res.json({ success: true, data: tenants });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.createTenant = async (req, res) => {
    const connection = await db.getConnection();
    try {
        const { nama_laundry, alamat_laundry, no_telp, owner_nama, owner_email, owner_password } = req.body;

        if (!nama_laundry || !owner_nama || !owner_email || !owner_password) {
            return res.status(400).json({ success: false, message: 'Kolom bertanda bintang wajib diisi lengkap.' });
        }

        // Cek email duplikat
        const [existing] = await connection.execute('SELECT 1 FROM users WHERE email = ?', [owner_email.trim()]);
        if (existing.length > 0) {
            return res.status(400).json({ success: false, message: 'Email pemilik sudah digunakan akun lain.' });
        }

        await connection.beginTransaction();

        // 1. Simpan Tenant
        const [tenantResult] = await connection.execute(
            'INSERT INTO tenants (nama_laundry, alamat_laundry, no_telp, status, created_at) VALUES (?, ?, ?, ?, NOW())',
            [nama_laundry.trim(), alamat_laundry || '', no_telp || '', 'aktif']
        );
        const newTenantId = tenantResult.insertId;

        // 2. Simpan Owner
        const hashedPassword = await bcrypt.hash(owner_password, 10);
        await connection.execute(
            'INSERT INTO users (tenant_id, nama, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, NOW())',
            [newTenantId, owner_nama.trim(), owner_email.trim(), hashedPassword, 'tenant_admin']
        );

        // 3. Tambahkan Kategori Layanan Default
        await connection.execute(
            'INSERT INTO categories (tenant_id, nama_kategori, created_at) VALUES (?, ?, NOW()), (?, ?, NOW())',
            [newTenantId, 'Reguler', newTenantId, 'Express']
        );

        // Catat Log
        await logActivity(newTenantId, req.user.userId, 'Pendaftaran Tenant', `Super Admin mendaftarkan tenant: ${nama_laundry} (Owner: ${owner_email})`);

        await connection.commit();
        return res.json({ success: true, message: `Usaha laundry ${nama_laundry} dan akun pemilik berhasil didaftarkan.` });

    } catch (err) {
        await connection.rollback();
        console.error('Error createTenant:', err);
        return res.status(500).json({ success: false, message: err.message });
    } finally {
        connection.release();
    }
};

exports.updateTenant = async (req, res) => {
    try {
        const { id } = req.params;
        const { nama_laundry, alamat_laundry, no_telp, status } = req.body;

        if (!nama_laundry) {
            return res.status(400).json({ success: false, message: 'Nama laundry tidak boleh kosong.' });
        }

        await db.execute(
            'UPDATE tenants SET nama_laundry = ?, alamat_laundry = ?, no_telp = ?, status = ? WHERE tenant_id = ?',
            [nama_laundry.trim(), alamat_laundry || '', no_telp || '', status || 'aktif', id]
        );

        await logActivity(id, req.user.userId, 'Update Tenant', `Super Admin mengubah data tenant: ${nama_laundry}`);

        return res.json({ success: true, message: 'Data usaha laundry berhasil diperbarui.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.toggleTenantStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const [rows] = await db.execute('SELECT nama_laundry, status FROM tenants WHERE tenant_id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Tenant tidak ditemukan.' });
        }

        const currentStatus = rows[0].status;
        const newStatus = (currentStatus === 'aktif') ? 'nonaktif' : 'aktif';

        await db.execute('UPDATE tenants SET status = ? WHERE tenant_id = ?', [newStatus, id]);
        await logActivity(id, req.user.userId, 'Ubah Status Tenant', `Status laundry ${rows[0].nama_laundry} diubah menjadi: ${newStatus}`);

        return res.json({
            success: true,
            message: `Status usaha laundry ${rows[0].nama_laundry} berhasil diubah menjadi ${newStatus}.`,
            newStatus
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.deleteTenant = async (req, res) => {
    try {
        const { id } = req.params;
        const [rows] = await db.execute('SELECT nama_laundry FROM tenants WHERE tenant_id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Tenant tidak ditemukan.' });
        }

        const name = rows[0].nama_laundry;
        await db.execute('DELETE FROM tenants WHERE tenant_id = ?', [id]);
        await logActivity(null, req.user.userId, 'Hapus Tenant', `Super Admin menghapus tenant: ${name} (ID #${id})`);

        return res.json({ success: true, message: `Usaha laundry ${name} berhasil dihapus.` });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

// 3. Kelola Semua Pengguna (Users)
exports.getAllUsers = async (req, res) => {
    try {
        const { role, tenant_id } = req.query;
        let sql = `SELECT u.user_id, u.tenant_id, u.nama, u.email, u.role, u.created_at, t.nama_laundry 
                   FROM users u 
                   LEFT JOIN tenants t ON u.tenant_id = t.tenant_id 
                   WHERE 1=1`;
        const params = [];

        if (role) {
            sql += ' AND u.role = ?';
            params.push(role);
        }
        if (tenant_id) {
            sql += ' AND u.tenant_id = ?';
            params.push(tenant_id);
        }

        sql += ' ORDER BY u.user_id DESC';
        const [users] = await db.execute(sql, params);
        return res.json({ success: true, data: users });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.createUser = async (req, res) => {
    try {
        const { nama, email, password, role, tenant_id } = req.body;
        if (!nama || !email || !password || !role) {
            return res.status(400).json({ success: false, message: 'Semua kolom wajib diisi.' });
        }

        const [existing] = await db.execute('SELECT 1 FROM users WHERE email = ?', [email.trim()]);
        if (existing.length > 0) {
            return res.status(400).json({ success: false, message: 'Email sudah terdaftar.' });
        }

        const assignedTenantId = (role === 'super_admin') ? null : (tenant_id || null);
        const hashedPassword = await bcrypt.hash(password, 10);

        await db.execute(
            'INSERT INTO users (tenant_id, nama, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, NOW())',
            [assignedTenantId, nama.trim(), email.trim(), hashedPassword, role]
        );

        await logActivity(assignedTenantId, req.user.userId, 'Tambah Pengguna', `Super Admin menambahkan user: ${nama} (${email}, ${role})`);

        return res.json({ success: true, message: `Pengguna ${nama} berhasil ditambahkan.` });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateUser = async (req, res) => {
    try {
        const { id } = req.params;
        const { nama, email, password, role, tenant_id } = req.body;

        const [existing] = await db.execute('SELECT 1 FROM users WHERE email = ? AND user_id != ?', [email.trim(), id]);
        if (existing.length > 0) {
            return res.status(400).json({ success: false, message: 'Email sudah digunakan pengguna lain.' });
        }

        const assignedTenantId = (role === 'super_admin') ? null : (tenant_id || null);

        if (password) {
            const hashedPassword = await bcrypt.hash(password, 10);
            await db.execute(
                'UPDATE users SET tenant_id = ?, nama = ?, email = ?, password_hash = ?, role = ? WHERE user_id = ?',
                [assignedTenantId, nama.trim(), email.trim(), hashedPassword, role, id]
            );
        } else {
            await db.execute(
                'UPDATE users SET tenant_id = ?, nama = ?, email = ?, role = ? WHERE user_id = ?',
                [assignedTenantId, nama.trim(), email.trim(), role, id]
            );
        }

        await logActivity(assignedTenantId, req.user.userId, 'Update Pengguna', `Super Admin memperbarui data user ID #${id} (${nama})`);

        return res.json({ success: true, message: `Data pengguna ${nama} berhasil diperbarui.` });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.deleteUser = async (req, res) => {
    try {
        const { id } = req.params;
        if (parseInt(id, 10) === req.user.userId) {
            return res.status(400).json({ success: false, message: 'Anda tidak dapat menghapus akun Anda sendiri saat sedang login.' });
        }

        await db.execute('DELETE FROM users WHERE user_id = ?', [id]);
        await logActivity(null, req.user.userId, 'Hapus Pengguna', `Super Admin menghapus user ID #${id}`);

        return res.json({ success: true, message: 'Pengguna berhasil dihapus.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

// 4. Riwayat Log Sistem (Audit Trail)
exports.getSystemLogs = async (req, res) => {
    try {
        const { tenant_id, date, search } = req.query;
        let sql = `SELECT l.*, t.nama_laundry, u.nama AS nama_user, u.role AS role_user 
                   FROM log_entries l 
                   LEFT JOIN tenants t ON l.tenant_id = t.tenant_id 
                   LEFT JOIN users u ON l.user_id = u.user_id 
                   WHERE 1=1`;
        const params = [];

        if (tenant_id) {
            sql += ' AND l.tenant_id = ?';
            params.push(tenant_id);
        }
        if (date) {
            sql += ' AND DATE(l.created_at) = ?';
            params.push(date);
        }
        if (search) {
            sql += ' AND (l.aktivitas LIKE ? OR l.deskripsi LIKE ? OR u.nama LIKE ?)';
            params.push(`%${search}%`, `%${search}%`, `%${search}%`);
        }

        sql += ' ORDER BY l.log_id DESC LIMIT 150';
        const [logs] = await db.execute(sql, params);
        return res.json({ success: true, data: logs });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

