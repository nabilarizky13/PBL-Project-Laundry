/**
 * Controller Data Pelanggan (Customers)
 * Mendukung Soft Delete (deleted_at), Pemulihan, Fulltext Search & Ekspor CSV/JSON
 */
const db = require('../config/database');
const { logActivity, recordAudit } = require('../utils/helpers');
const { verifyTenantOwnership } = require('../middleware/authMiddleware');

exports.getCustomers = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { search, deleted } = req.query;
        const showDeleted = deleted === '1';

        let sql = `SELECT c.*, 
                   (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.customer_id) AS total_order,
                   (SELECT COALESCE(SUM(total_biaya), 0) FROM orders o WHERE o.customer_id = c.customer_id) AS total_belanja 
                   FROM customers c 
                   WHERE c.tenant_id = ? AND ${showDeleted ? 'c.deleted_at IS NOT NULL' : 'c.deleted_at IS NULL'}`;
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

exports.exportCustomers = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const format = (req.query.format || 'csv').toLowerCase();
        const [rows] = await db.execute(
            `SELECT customer_id, nama, no_telp, alamat, created_at
             FROM customers WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY nama ASC`,
            [tenantId]
        );

        if (format === 'json') {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Content-Disposition', 'attachment; filename=data_pelanggan.json');
            return res.send(JSON.stringify(rows, null, 2));
        }

        let csv = '\uFEFF"ID","Nama Pelanggan","No. Telepon","Alamat","Tanggal Terdaftar"\n';
        for (const r of rows) {
            csv += `"${r.customer_id}","${(r.nama || '').replace(/"/g, '""')}","${r.no_telp || ''}","${(r.alamat || '').replace(/"/g, '""')}","${r.created_at}"\n`;
        }
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename=data_pelanggan.csv');
        return res.send(csv);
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

        await recordAudit({
            tenantId,
            userId: req.user.userId,
            namaTabel: 'customers',
            recordId: result.insertId,
            aksi: 'INSERT',
            nilaiBaru: { nama: nama.trim(), no_telp: no_telp.trim() }
        });
        await logActivity(tenantId, req.user.userId, 'Tambah Pelanggan', `Menambahkan pelanggan: ${nama} (${no_telp})`);

        return res.status(201).json({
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

        const [oldRows] = await db.execute('SELECT nama, no_telp, alamat FROM customers WHERE customer_id = ?', [id]);
        await db.execute(
            'UPDATE customers SET nama = ?, no_telp = ?, alamat = ? WHERE customer_id = ? AND tenant_id = ?',
            [nama.trim(), no_telp.trim(), alamat ? alamat.trim() : '', id, tenantId]
        );

        await recordAudit({
            tenantId,
            userId: req.user.userId,
            namaTabel: 'customers',
            recordId: id,
            aksi: 'UPDATE',
            nilaiLama: oldRows[0] || null,
            nilaiBaru: { nama: nama.trim(), no_telp: no_telp.trim(), alamat: alamat ? alamat.trim() : '' }
        });
        await logActivity(tenantId, req.user.userId, 'Update Pelanggan', `Memperbarui data pelanggan ID #${id} (${nama})`);

        return res.json({ success: true, message: `Data pelanggan ${nama} berhasil diperbarui.` });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

// Hapus Lembut (Soft Delete) - data riwayat order tetap utuh (Fitur 31)
exports.deleteCustomer = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;

        const isOwner = await verifyTenantOwnership('customers', 'customer_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        await db.execute('UPDATE customers SET deleted_at = NOW() WHERE customer_id = ? AND tenant_id = ?', [id, tenantId]);
        await recordAudit({
            tenantId,
            userId: req.user.userId,
            namaTabel: 'customers',
            recordId: id,
            aksi: 'UPDATE',
            nilaiLama: { deleted_at: null },
            nilaiBaru: { deleted_at: 'NOW()' }
        });
        await logActivity(tenantId, req.user.userId, 'Arsipkan Pelanggan', `Menandai hapus lembut pelanggan ID #${id}`);

        return res.json({ success: true, message: 'Data pelanggan dipindahkan ke arsip terhapus dan dapat dipulihkan.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.restoreCustomer = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;

        const isOwner = await verifyTenantOwnership('customers', 'customer_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        await db.execute('UPDATE customers SET deleted_at = NULL WHERE customer_id = ? AND tenant_id = ?', [id, tenantId]);
        await logActivity(tenantId, req.user.userId, 'Pulihkan Pelanggan', `Memulihkan data pelanggan ID #${id}`);

        return res.json({ success: true, message: 'Data pelanggan berhasil dipulihkan.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};
