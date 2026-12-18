/**
 * Controller Inventaris & Stok Perlengkapan
 */
const db = require('../config/database');
const { logActivity } = require('../utils/helpers');
const { verifyTenantOwnership } = require('../middleware/authMiddleware');

exports.getInventories = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const [inventories] = await db.execute(
            'SELECT * FROM inventories WHERE tenant_id = ? ORDER BY nama_barang ASC',
            [tenantId]
        );

        let lowStockCount = 0;
        inventories.forEach(inv => {
            if (parseFloat(inv.stok) <= parseFloat(inv.stok_minimal)) {
                lowStockCount++;
            }
        });

        return res.json({
            success: true,
            data: {
                inventories,
                lowStockCount
            }
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.createInventory = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { nama_barang, satuan, stok, stok_minimal } = req.body;

        if (!nama_barang) {
            return res.status(400).json({ success: false, message: 'Nama barang wajib diisi.' });
        }

        const [result] = await db.execute(
            'INSERT INTO inventories (tenant_id, nama_barang, stok, satuan, stok_minimal, created_at) VALUES (?, ?, ?, ?, ?, NOW())',
            [tenantId, nama_barang.trim(), parseFloat(stok || 0), satuan || 'pcs', parseFloat(stok_minimal || 3)]
        );

        await logActivity(tenantId, req.user.userId, 'Tambah Barang Inventaris', `Menambahkan item: ${nama_barang} (${stok || 0} ${satuan || 'pcs'})`);

        return res.json({
            success: true,
            message: `Barang ${nama_barang} berhasil ditambahkan.`,
            inventoryId: result.insertId
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateInventory = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;
        const { nama_barang, satuan, stok_minimal } = req.body;

        const isOwner = await verifyTenantOwnership('inventories', 'inventory_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        await db.execute(
            'UPDATE inventories SET nama_barang = ?, satuan = ?, stok_minimal = ? WHERE inventory_id = ? AND tenant_id = ?',
            [nama_barang.trim(), satuan || 'pcs', parseFloat(stok_minimal || 3), id, tenantId]
        );

        await logActivity(tenantId, req.user.userId, 'Update Barang Inventaris', `Memperbarui info: ${nama_barang}`);

        return res.json({ success: true, message: `Data barang ${nama_barang} berhasil diperbarui.` });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.adjustStock = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;
        const { adj_type, adj_qty } = req.body;

        const isOwner = await verifyTenantOwnership('inventories', 'inventory_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        const qty = parseFloat(adj_qty);
        if (qty <= 0 || isNaN(qty)) {
            return res.status(400).json({ success: false, message: 'Kuantitas penyesuaian harus lebih dari 0.' });
        }

        const [rows] = await db.execute('SELECT * FROM inventories WHERE inventory_id = ?', [id]);
        const item = rows[0];

        const currentStock = parseFloat(item.stok);
        let newStock = 0;
        let keterangan = '';

        if (adj_type === 'in') {
            newStock = currentStock + qty;
            keterangan = `Penambahan stok masuk +${qty} ${item.satuan}`;
        } else {
            newStock = Math.max(0, currentStock - qty);
            keterangan = `Pengurangan stok keluar -${qty} ${item.satuan}`;
        }

        await db.execute('UPDATE inventories SET stok = ? WHERE inventory_id = ? AND tenant_id = ?', [newStock, id, tenantId]);
        await logActivity(tenantId, req.user.userId, 'Penyesuaian Stok', `${item.nama_barang}: ${keterangan} (Sisa: ${newStock})`);

        return res.json({
            success: true,
            message: `Stok ${item.nama_barang} berhasil disesuaikan menjadi ${newStock} ${item.satuan}.`,
            newStock
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.deleteInventory = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;

        const isOwner = await verifyTenantOwnership('inventories', 'inventory_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        await db.execute('DELETE FROM inventories WHERE inventory_id = ? AND tenant_id = ?', [id, tenantId]);
        await logActivity(tenantId, req.user.userId, 'Hapus Barang Inventaris', `Menghapus item inventaris ID #${id}`);

        return res.json({ success: true, message: 'Barang inventaris berhasil dihapus.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

