/**
 * Controller Inventaris & Mutasi Stok Perlengkapan (Fitur 36 & 66)
 */
const db = require('../config/database');
const { logActivity, recordAudit } = require('../utils/helpers');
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

exports.getMutations = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;

        const isOwner = await verifyTenantOwnership('inventories', 'inventory_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        const [mutations] = await db.execute(
            `SELECT m.*, u.nama AS nama_user
             FROM inventory_mutations m
             LEFT JOIN users u ON m.user_id = u.user_id
             WHERE m.inventory_id = ? AND m.tenant_id = ?
             ORDER BY m.mutation_id DESC LIMIT 50`,
            [id, tenantId]
        );
        return res.json({ success: true, data: mutations });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.createInventory = async (req, res) => {
    const connection = await db.getConnection();
    try {
        const tenantId = req.user.tenantId;
        const { nama_barang, satuan, stok, stok_minimal } = req.body;

        if (!nama_barang) {
            return res.status(400).json({ success: false, message: 'Nama barang wajib diisi.' });
        }

        const stokAwal = Math.max(0, parseFloat(stok || 0));
        await connection.beginTransaction();

        const [result] = await connection.execute(
            'INSERT INTO inventories (tenant_id, nama_barang, stok, satuan, stok_minimal, created_at) VALUES (?, ?, ?, ?, ?, NOW())',
            [tenantId, nama_barang.trim(), stokAwal, satuan || 'pcs', parseFloat(stok_minimal || 3)]
        );
        const invId = result.insertId;

        if (stokAwal > 0) {
            try {
                await connection.execute(
                    `INSERT INTO inventory_mutations (inventory_id, tenant_id, user_id, tipe, jumlah, stok_sebelum, stok_sesudah, keterangan, created_at)
                     VALUES (?, ?, ?, 'masuk', ?, 0, ?, 'Stok awal barang baru', NOW())`,
                    [invId, tenantId, req.user.userId, stokAwal, stokAwal]
                );
            } catch (e) { /* skip if table missing */ }
        }

        await connection.commit();
        await logActivity(tenantId, req.user.userId, 'Tambah Barang Inventaris', `Menambahkan item: ${nama_barang} (${stokAwal} ${satuan || 'pcs'})`);

        return res.status(201).json({
            success: true,
            message: `Barang ${nama_barang} berhasil ditambahkan.`,
            inventoryId: invId
        });
    } catch (err) {
        await connection.rollback();
        return res.status(500).json({ success: false, message: err.message });
    } finally {
        connection.release();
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
    const connection = await db.getConnection();
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;
        const { adj_type, adj_qty, catatan } = req.body;

        const isOwner = await verifyTenantOwnership('inventories', 'inventory_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        const qty = parseFloat(adj_qty);
        if (qty <= 0 || isNaN(qty)) {
            return res.status(400).json({ success: false, message: 'Kuantitas penyesuaian harus lebih dari 0.' });
        }

        await connection.beginTransaction();

        const [rows] = await connection.execute('SELECT * FROM inventories WHERE inventory_id = ? FOR UPDATE', [id]);
        const item = rows[0];

        const currentStock = parseFloat(item.stok);
        let newStock = 0;
        let keterangan = '';
        let tipe = 'masuk';

        if (adj_type === 'in') {
            newStock = currentStock + qty;
            tipe = 'masuk';
            keterangan = catatan || `Penambahan stok masuk +${qty} ${item.satuan}`;
        } else {
            if (currentStock - qty < 0) {
                await connection.rollback();
                return res.status(400).json({
                    success: false,
                    message: `Stok tidak mencukupi. Sisa stok saat ini: ${currentStock} ${item.satuan}.`
                });
            }
            newStock = currentStock - qty;
            tipe = 'keluar';
            keterangan = catatan || `Pengurangan stok keluar -${qty} ${item.satuan}`;
        }

        await connection.execute('UPDATE inventories SET stok = ? WHERE inventory_id = ? AND tenant_id = ?', [newStock, id, tenantId]);

        try {
            await connection.execute(
                `INSERT INTO inventory_mutations (inventory_id, tenant_id, user_id, tipe, jumlah, stok_sebelum, stok_sesudah, keterangan, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
                [id, tenantId, req.user.userId, tipe, qty, currentStock, newStock, keterangan]
            );
        } catch (e) { /* skip if table missing */ }

        await recordAudit({
            tenantId,
            userId: req.user.userId,
            namaTabel: 'inventories',
            recordId: id,
            aksi: 'UPDATE',
            nilaiLama: { stok: currentStock },
            nilaiBaru: { stok: newStock }
        }, connection);

        await connection.commit();
        await logActivity(tenantId, req.user.userId, 'Penyesuaian Stok', `${item.nama_barang}: ${keterangan} (Sisa: ${newStock})`);

        return res.json({
            success: true,
            message: `Stok ${item.nama_barang} berhasil disesuaikan menjadi ${newStock} ${item.satuan}.`,
            newStock
        });
    } catch (err) {
        await connection.rollback();
        return res.status(500).json({ success: false, message: err.message });
    } finally {
        connection.release();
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
