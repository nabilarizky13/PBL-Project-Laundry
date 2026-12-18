/**
 * Controller Pembayaran (Payments)
 */
const db = require('../config/database');
const { logActivity, createNotification } = require('../utils/helpers');
const { verifyTenantOwnership } = require('../middleware/authMiddleware');

exports.getPayments = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { metode, from, to } = req.query;

        // 1. Riwayat Pembayaran Masuk
        let sql = `SELECT p.*, o.kode_order, o.total_biaya, c.nama AS nama_pelanggan, u.nama AS nama_kasir 
                   FROM payments p 
                   JOIN orders o ON p.order_id = o.order_id 
                   JOIN customers c ON o.customer_id = c.customer_id 
                   JOIN users u ON p.user_id = u.user_id 
                   WHERE p.tenant_id = ?`;
        const params = [tenantId];

        if (metode) {
            sql += ' AND p.metode_bayar = ?';
            params.push(metode);
        }
        if (from) {
            sql += ' AND DATE(p.tanggal_bayar) >= ?';
            params.push(from);
        }
        if (to) {
            sql += ' AND DATE(p.tanggal_bayar) <= ?';
            params.push(to);
        }

        sql += ' ORDER BY p.payment_id DESC';
        const [payments] = await db.execute(sql, params);

        // 2. Daftar Pesanan Belum Lunas
        const [unpaidOrders] = await db.execute(
            `SELECT o.*, c.nama AS nama_pelanggan, c.no_telp 
             FROM orders o 
             JOIN customers c ON o.customer_id = c.customer_id 
             WHERE o.tenant_id = ? AND o.status_pembayaran = 'Belum Lunas' 
             ORDER BY o.order_id DESC`,
            [tenantId]
        );

        let totalDiterima = 0;
        payments.forEach(p => {
            totalDiterima += parseFloat(p.jumlah_bayar);
        });

        return res.json({
            success: true,
            data: {
                payments,
                unpaidOrders,
                totalDiterima
            }
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.createPayment = async (req, res) => {
    const connection = await db.getConnection();
    try {
        const tenantId = req.user.tenantId;
        const userId = req.user.userId;
        const { order_id, metode_bayar, jumlah_bayar, kembalian } = req.body;

        const isOwner = await verifyTenantOwnership('orders', 'order_id', order_id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah ke transaksi ini.' });
        }

        const [orders] = await connection.execute('SELECT * FROM orders WHERE order_id = ? AND tenant_id = ?', [order_id, tenantId]);
        if (orders.length === 0) {
            return res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan.' });
        }

        const order = orders[0];
        const jmlBayar = parseFloat(jumlah_bayar);
        const totalBiaya = parseFloat(order.total_biaya);

        if (jmlBayar < totalBiaya) {
            return res.status(400).json({
                success: false,
                message: `Jumlah pembayaran kurang dari total tagihan (Rp ${totalBiaya.toLocaleString('id-ID')}).`
            });
        }

        const kmbln = parseFloat(kembalian) || Math.max(0, jmlBayar - totalBiaya);

        await connection.beginTransaction();

        // 1. Simpan pembayaran
        await connection.execute(
            `INSERT INTO payments (order_id, tenant_id, user_id, metode_bayar, jumlah_bayar, kembalian, tanggal_bayar, created_at) 
             VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [order_id, tenantId, userId, metode_bayar || 'Tunai', jmlBayar, kmbln]
        );

        // 2. Update status pembayaran order
        await connection.execute(
            "UPDATE orders SET status_pembayaran = 'Lunas' WHERE order_id = ? AND tenant_id = ?",
            [order_id, tenantId]
        );

        // 3. Notifikasi & Log
        await createNotification(
            tenantId,
            `Pembayaran untuk ${order.kode_order} sebesar Rp ${jmlBayar.toLocaleString('id-ID')} (${metode_bayar}) telah lunas diterima.`,
            'Pembayaran',
            order.customer_id,
            order_id
        );
        await logActivity(
            tenantId,
            userId,
            'Pencatatan Pembayaran',
            `Menerima pembayaran ${order.kode_order} metode ${metode_bayar} senilai Rp ${jmlBayar.toLocaleString('id-ID')}`
        );

        await connection.commit();

        return res.json({
            success: true,
            message: `Pembayaran pesanan ${order.kode_order} berhasil dicatat.`
        });
    } catch (err) {
        await connection.rollback();
        console.error('Error createPayment:', err);
        return res.status(500).json({ success: false, message: err.message });
    } finally {
        connection.release();
    }
};

