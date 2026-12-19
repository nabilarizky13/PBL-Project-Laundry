/**
 * Controller Laporan Keuangan & Operasional (Reports)
 */
const db = require('../config/database');

exports.getFinancialReport = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const now = new Date();
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
        const today = now.toISOString().split('T')[0];

        const startDate = req.query.start_date || startOfMonth;
        const endDate = req.query.end_date || today;

        // 1. Total Pendapatan
        const [[{ totalPendapatan }]] = await db.execute(
            'SELECT COALESCE(SUM(jumlah_bayar), 0) AS totalPendapatan FROM payments WHERE tenant_id = ? AND DATE(tanggal_bayar) BETWEEN ? AND ?',
            [tenantId, startDate, endDate]
        );

        // 2. Total Pengeluaran
        const [[{ totalPengeluaran }]] = await db.execute(
            'SELECT COALESCE(SUM(jumlah_biaya), 0) AS totalPengeluaran FROM expenses WHERE tenant_id = ? AND tanggal_pengeluaran BETWEEN ? AND ?',
            [tenantId, startDate, endDate]
        );

        // 3. Total Pesanan
        const [[{ totalPesanan }]] = await db.execute(
            'SELECT COUNT(*) AS totalPesanan FROM orders WHERE tenant_id = ? AND DATE(tanggal_masuk) BETWEEN ? AND ?',
            [tenantId, startDate, endDate]
        );

        // 4. Layanan Terlaris (Top Services)
        const [topServices] = await db.execute(
            `SELECT s.nama_layanan, s.satuan, 
                    SUM(od.jumlah) AS total_volume, 
                    COUNT(od.order_detail_id) AS frekuensi_order, 
                    SUM(od.subtotal) AS total_omset 
             FROM order_details od 
             JOIN services s ON od.service_id = s.service_id 
             JOIN orders o ON od.order_id = o.order_id 
             WHERE o.tenant_id = ? AND DATE(o.tanggal_masuk) BETWEEN ? AND ? 
             GROUP BY s.service_id 
             ORDER BY total_volume DESC LIMIT 5`,
            [tenantId, startDate, endDate]
        );

        // 5. Pelanggan Paling Aktif (Top Customers)
        const [topCustomers] = await db.execute(
            `SELECT c.nama, c.no_telp, 
                    COUNT(o.order_id) AS total_order, 
                    SUM(o.total_biaya) AS total_belanja 
             FROM orders o 
             JOIN customers c ON o.customer_id = c.customer_id 
             WHERE o.tenant_id = ? AND DATE(o.tanggal_masuk) BETWEEN ? AND ? 
             GROUP BY c.customer_id 
             ORDER BY total_order DESC, total_belanja DESC LIMIT 5`,
            [tenantId, startDate, endDate]
        );

        // 6. Rekap Daftar Pesanan
        const [orders] = await db.execute(
            `SELECT o.*, c.nama AS nama_pelanggan, u.nama AS nama_kasir 
             FROM orders o 
             JOIN customers c ON o.customer_id = c.customer_id 
             JOIN users u ON o.user_id = u.user_id 
             WHERE o.tenant_id = ? AND DATE(o.tanggal_masuk) BETWEEN ? AND ? 
             ORDER BY o.order_id DESC`,
            [tenantId, startDate, endDate]
        );

        const pendapatan = parseFloat(totalPendapatan);
        const pengeluaran = parseFloat(totalPengeluaran);
        const labaBersih = pendapatan - pengeluaran;

        return res.json({
            success: true,
            data: {
                startDate,
                endDate,
                totalPendapatan: pendapatan,
                totalPengeluaran: pengeluaran,
                labaBersih,
                totalPesanan,
                topServices,
                topCustomers,
                orders
            }
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.exportCSV = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const now = new Date();
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
        const today = now.toISOString().split('T')[0];

        const startDate = req.query.start_date || startOfMonth;
        const endDate = req.query.end_date || today;

        const [orders] = await db.execute(
            `SELECT o.kode_order, c.nama AS nama_pelanggan, c.no_telp, o.tanggal_masuk, o.tanggal_selesai, o.status_pesanan, o.status_pembayaran, o.total_biaya, u.nama AS nama_kasir 
             FROM orders o 
             JOIN customers c ON o.customer_id = c.customer_id 
             JOIN users u ON o.user_id = u.user_id 
             WHERE o.tenant_id = ? AND DATE(o.tanggal_masuk) BETWEEN ? AND ? 
             ORDER BY o.order_id ASC`,
            [tenantId, startDate, endDate]
        );

        let csvContent = '\uFEFF'; // BOM untuk Excel
        csvContent += '"No. Order","Nama Pelanggan","No. Telepon","Tgl Masuk","Tgl Selesai","Status Pesanan","Status Pembayaran","Total Tagihan (Rp)","Kasir"\n';

        orders.forEach(o => {
            csvContent += `"${o.kode_order}","${o.nama_pelanggan}","${o.no_telp}","${o.tanggal_masuk}","${o.tanggal_selesai || '-'}","${o.status_pesanan}","${o.status_pembayaran}","${o.total_biaya}","${o.nama_kasir}"\n`;
        });

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename=Laporan_Transaksi_${startDate}_sd_${endDate}.csv`);
        return res.send(csvContent);

    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

// Analitik Tren Bulanan dengan Window Function & Rata-rata Bergerak (Fitur 48, 106, 107)
exports.getPeriodComparison = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const [rows] = await db.execute(
            `SELECT periode, total_order, total_omset,
                    SUM(total_omset) OVER (ORDER BY periode) AS omset_kumulatif,
                    LAG(total_omset) OVER (ORDER BY periode) AS omset_bulan_lalu,
                    AVG(total_omset) OVER (ORDER BY periode ROWS BETWEEN 2 PRECEDING AND CURRENT ROW) AS moving_avg_3_bulan
             FROM (
                SELECT DATE_FORMAT(tanggal_masuk, '%Y-%m') AS periode,
                       COUNT(*) AS total_order,
                       COALESCE(SUM(total_biaya), 0) AS total_omset
                FROM orders
                WHERE tenant_id = ?
                GROUP BY DATE_FORMAT(tanggal_masuk, '%Y-%m')
             ) sub
             ORDER BY periode ASC`,
            [tenantId]
        );
        return res.json({ success: true, data: rows });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};


