/**
 * Controller Pengeluaran Biaya Operasional (Expenses)
 */
const db = require('../config/database');
const { logActivity } = require('../utils/helpers');
const { verifyTenantOwnership } = require('../middleware/authMiddleware');

exports.getExpenses = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { kategori, from, to } = req.query;

        let sql = `SELECT e.*, u.nama AS nama_pencatat 
                   FROM expenses e 
                   JOIN users u ON e.user_id = u.user_id 
                   WHERE e.tenant_id = ?`;
        const params = [tenantId];

        if (kategori) {
            sql += ' AND e.kategori = ?';
            params.push(kategori);
        }
        if (from) {
            sql += ' AND e.tanggal_pengeluaran >= ?';
            params.push(from);
        }
        if (to) {
            sql += ' AND e.tanggal_pengeluaran <= ?';
            params.push(to);
        }

        sql += ' ORDER BY e.tanggal_pengeluaran DESC, e.expense_id DESC';
        const [expenses] = await db.execute(sql, params);

        let totalPengeluaran = 0;
        expenses.forEach(ex => {
            totalPengeluaran += parseFloat(ex.jumlah_biaya);
        });

        return res.json({
            success: true,
            data: {
                expenses,
                totalPengeluaran
            }
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.createExpense = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const userId = req.user.userId;
        const { tanggal_pengeluaran, kategori, keterangan, jumlah_biaya } = req.body;

        const biaya = parseFloat(jumlah_biaya);
        if (!keterangan || biaya <= 0 || isNaN(biaya)) {
            return res.status(400).json({ success: false, message: 'Keterangan dan nominal biaya wajib diisi dengan benar.' });
        }

        const [result] = await db.execute(
            `INSERT INTO expenses (tenant_id, user_id, kategori, keterangan, jumlah_biaya, tanggal_pengeluaran, created_at) 
             VALUES (?, ?, ?, ?, ?, ?, NOW())`,
            [tenantId, userId, kategori || 'Lain-lain', keterangan.trim(), biaya, tanggal_pengeluaran || new Date()]
        );

        await logActivity(tenantId, userId, 'Catat Pengeluaran', `Pengeluaran ${kategori}: ${keterangan} (Rp ${biaya.toLocaleString('id-ID')})`);

        return res.json({
            success: true,
            message: 'Biaya pengeluaran berhasil dicatat.',
            expenseId: result.insertId
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateExpense = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;
        const { tanggal_pengeluaran, kategori, keterangan, jumlah_biaya } = req.body;

        const isOwner = await verifyTenantOwnership('expenses', 'expense_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        const biaya = parseFloat(jumlah_biaya);
        await db.execute(
            `UPDATE expenses SET tanggal_pengeluaran = ?, kategori = ?, keterangan = ?, jumlah_biaya = ? 
             WHERE expense_id = ? AND tenant_id = ?`,
            [tanggal_pengeluaran, kategori, keterangan.trim(), biaya, id, tenantId]
        );

        await logActivity(tenantId, req.user.userId, 'Update Pengeluaran', `Memperbarui pengeluaran ID #${id} (Rp ${biaya.toLocaleString('id-ID')})`);

        return res.json({ success: true, message: 'Catatan pengeluaran berhasil diperbarui.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.deleteExpense = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;

        const isOwner = await verifyTenantOwnership('expenses', 'expense_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        await db.execute('DELETE FROM expenses WHERE expense_id = ? AND tenant_id = ?', [id, tenantId]);
        await logActivity(tenantId, req.user.userId, 'Hapus Pengeluaran', `Menghapus pengeluaran ID #${id}`);

        return res.json({ success: true, message: 'Catatan pengeluaran berhasil dihapus.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

