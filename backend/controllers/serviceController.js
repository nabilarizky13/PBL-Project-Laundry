/**
 * Controller Layanan & Tarif Laundry (Services)
 */
const db = require('../config/database');
const { logActivity } = require('../utils/helpers');
const { verifyTenantOwnership } = require('../middleware/authMiddleware');

exports.getServices = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const [services] = await db.execute(
            `SELECT s.*, c.nama_kategori 
             FROM services s 
             JOIN categories c ON s.category_id = c.category_id 
             WHERE s.tenant_id = ? 
             ORDER BY c.nama_kategori ASC, s.nama_layanan ASC`,
            [tenantId]
        );
        return res.json({ success: true, data: services });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.createService = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { category_id, nama_layanan, satuan, harga_per_satuan, estimasi_waktu_jam } = req.body;

        const isCategoryOwner = await verifyTenantOwnership('categories', 'category_id', category_id, tenantId);
        if (!isCategoryOwner) {
            return res.status(400).json({ success: false, message: 'Kategori tidak valid.' });
        }

        if (!nama_layanan || !harga_per_satuan) {
            return res.status(400).json({ success: false, message: 'Nama layanan dan tarif harga wajib diisi.' });
        }

        const [result] = await db.execute(
            `INSERT INTO services (category_id, tenant_id, nama_layanan, satuan, harga_per_satuan, estimasi_waktu_jam, created_at) 
             VALUES (?, ?, ?, ?, ?, ?, NOW())`,
            [category_id, tenantId, nama_layanan.trim(), satuan || 'kg', parseFloat(harga_per_satuan), parseInt(estimasi_waktu_jam || 24, 10)]
        );

        await logActivity(tenantId, req.user.userId, 'Tambah Layanan', `Menambahkan layanan: ${nama_layanan} (Rp ${harga_per_satuan}/${satuan || 'kg'})`);

        return res.json({
            success: true,
            message: `Layanan ${nama_layanan} berhasil ditambahkan.`,
            serviceId: result.insertId
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateService = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;
        const { category_id, nama_layanan, satuan, harga_per_satuan, estimasi_waktu_jam } = req.body;

        const isOwner = await verifyTenantOwnership('services', 'service_id', id, tenantId);
        const isCategoryOwner = await verifyTenantOwnership('categories', 'category_id', category_id, tenantId);
        if (!isOwner || !isCategoryOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        await db.execute(
            `UPDATE services SET category_id = ?, nama_layanan = ?, satuan = ?, harga_per_satuan = ?, estimasi_waktu_jam = ? 
             WHERE service_id = ? AND tenant_id = ?`,
            [category_id, nama_layanan.trim(), satuan || 'kg', parseFloat(harga_per_satuan), parseInt(estimasi_waktu_jam || 24, 10), id, tenantId]
        );

        await logActivity(tenantId, req.user.userId, 'Update Layanan', `Memperbarui layanan ID #${id} (${nama_layanan})`);

        return res.json({ success: true, message: `Layanan ${nama_layanan} berhasil diperbarui.` });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.deleteService = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;

        const isOwner = await verifyTenantOwnership('services', 'service_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        // Cek order details
        const [[{ detailCount }]] = await db.execute('SELECT COUNT(*) AS detailCount FROM order_details WHERE service_id = ?', [id]);
        if (detailCount > 0) {
            return res.status(400).json({
                success: false,
                message: 'Layanan tidak dapat dihapus karena sudah tercatat dalam riwayat transaksi cucian.'
            });
        }

        await db.execute('DELETE FROM services WHERE service_id = ? AND tenant_id = ?', [id, tenantId]);
        await logActivity(tenantId, req.user.userId, 'Hapus Layanan', `Menghapus layanan ID #${id}`);

        return res.json({ success: true, message: 'Layanan berhasil dihapus.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

