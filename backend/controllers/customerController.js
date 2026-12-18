/**
 * Controller Data Pelanggan (Customers)
 */
const db = require('../config/database');
const { logActivity } = require('../utils/helpers');
const { verifyTenantOwnership } = require('../middleware/authMiddleware');

exports.getCustomers = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { search } = req.query;

        let sql = `SELECT c.*, 
                   (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.customer_id) AS total_order,
                   (SELECT COALESCE(SUM(total_biaya), 0) FROM orders o WHERE o.customer_id = c.customer_id) AS total_belanja 
                   FROM customers c 
                   WHERE c.tenant_id = ?`;
        const params = [tenantId];

        if (search) {
            sql += ' AND (c.nama LIKE ? OR c.no_telp LIKE ? OR c.alamat LIKE ?)';
            params.push(`%${search}%`, `%${search}%`, `%${search}%`);
        }

        sql += ' ORDER BY c.customer_id DESC';
        const [customers] = await db.execute(sql, params);
        return res.json({ success: true, data: customers });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.getCustomerDetail = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;

        const isOwner = await verifyTenantOwnership('customers', 'customer_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Pelanggan tidak ditemukan atau akses ditolak.' });
        }

        const [customers] = await db.execute('SELECT * FROM customers WHERE customer_id = ? AND tenant_id = ?', [id, tenantId]);
        const customer = customers[0];

        const [orders] = await db.execute(
            'SELECT * FROM orders WHERE customer_id = ? AND tenant_id = ? ORDER BY order_id DESC',
            [id, tenantId]
        );

        return res.json({
            success: true,
            data: {
                customer,
                orders
            }
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.createCustomer = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { nama, no_telp, alamat } = req.body;

        if (!nama || !no_telp) {
            return res.status(400).json({ success: false, message: 'Nama dan Nomor Telepon wajib diisi.' });
        }

        const [result] = await db.execute(
            'INSERT INTO customers (tenant_id, nama, no_telp, alamat, created_at) VALUES (?, ?, ?, ?, NOW())',
            [tenantId, nama.trim(), no_telp.trim(), alamat ? alamat.trim() : '']
        );

        await logActivity(tenantId, req.user.userId, 'Tambah Pelanggan', `Menambahkan pelanggan: ${nama} (${no_telp})`);

        return res.json({
            success: true,
            message: `Pelanggan ${nama} berhasil ditambahkan.`,
            customerId: result.insertId
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateCustomer = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;
        const { nama, no_telp, alamat } = req.body;

        const isOwner = await verifyTenantOwnership('customers', 'customer_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah ke data pelanggan ini.' });
        }

        if (!nama || !no_telp) {
            return res.status(400).json({ success: false, message: 'Nama dan Nomor Telepon wajib diisi.' });
        }

        await db.execute(
            'UPDATE customers SET nama = ?, no_telp = ?, alamat = ? WHERE customer_id = ? AND tenant_id = ?',
            [nama.trim(), no_telp.trim(), alamat ? alamat.trim() : '', id, tenantId]
        );

        await logActivity(tenantId, req.user.userId, 'Update Pelanggan', `Memperbarui data pelanggan ID #${id} (${nama})`);

        return res.json({ success: true, message: `Data pelanggan ${nama} berhasil diperbarui.` });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.deleteCustomer = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;

        const isOwner = await verifyTenantOwnership('customers', 'customer_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        // Cek riwayat order
        const [[{ orderCount }]] = await db.execute('SELECT COUNT(*) AS orderCount FROM orders WHERE customer_id = ?', [id]);
        if (orderCount > 0) {
            return res.status(400).json({
                success: false,
                message: 'Pelanggan tidak dapat dihapus karena masih memiliki riwayat transaksi cucian.'
            });
        }

        await db.execute('DELETE FROM customers WHERE customer_id = ? AND tenant_id = ?', [id, tenantId]);
        await logActivity(tenantId, req.user.userId, 'Hapus Pelanggan', `Menghapus pelanggan ID #${id}`);

        return res.json({ success: true, message: 'Data pelanggan berhasil dihapus.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

