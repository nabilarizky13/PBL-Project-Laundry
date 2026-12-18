/**
 * Controller Kategori Layanan Laundry (Categories)
 */
const db = require('../config/database');
const { logActivity } = require('../utils/helpers');
const { verifyTenantOwnership } = require('../middleware/authMiddleware');

exports.getCategories = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const [categories] = await db.execute(
            `SELECT c.*, 
                    (SELECT COUNT(*) FROM services s WHERE s.category_id = c.category_id) AS total_layanan 
             FROM categories c 
             WHERE c.tenant_id = ? 
             ORDER BY c.category_id ASC`,
            [tenantId]
        );
        return res.json({ success: true, data: categories });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.createCategory = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { nama_kategori } = req.body;

        if (!nama_kategori) {
            return res.status(400).json({ success: false, message: 'Nama kategori wajib diisi.' });
        }

        const [result] = await db.execute(
            'INSERT INTO categories (tenant_id, nama_kategori, created_at) VALUES (?, ?, NOW())',
            [tenantId, nama_kategori.trim()]
        );

        await logActivity(tenantId, req.user.userId, 'Tambah Kategori', `Menambahkan kategori: ${nama_kategori}`);

        return res.json({
            success: true,
            message: `Kategori ${nama_kategori} berhasil ditambahkan.`,
            categoryId: result.insertId
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateCategory = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;
        const { nama_kategori } = req.body;

        const isOwner = await verifyTenantOwnership('categories', 'category_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        if (!nama_kategori) {
            return res.status(400).json({ success: false, message: 'Nama kategori wajib diisi.' });
        }

        await db.execute(
            'UPDATE categories SET nama_kategori = ? WHERE category_id = ? AND tenant_id = ?',
            [nama_kategori.trim(), id, tenantId]
        );

        await logActivity(tenantId, req.user.userId, 'Update Kategori', `Memperbarui kategori ID #${id} (${nama_kategori})`);

        return res.json({ success: true, message: `Kategori berhasil diperbarui menjadi ${nama_kategori}.` });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.deleteCategory = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;

        const isOwner = await verifyTenantOwnership('categories', 'category_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        await db.execute('DELETE FROM categories WHERE category_id = ? AND tenant_id = ?', [id, tenantId]);
        await logActivity(tenantId, req.user.userId, 'Hapus Kategori', `Menghapus kategori ID #${id}`);

        return res.json({ success: true, message: 'Kategori dan layanan di dalamnya berhasil dihapus.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

