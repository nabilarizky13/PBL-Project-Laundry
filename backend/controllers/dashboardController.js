/**
 * Controller Dashboard Tenant & Pegawai
 * Membaca ringkasan KPI utama dari SQL View v_dashboard_tenant_summary (Fitur 47)
 */
const db = require('../config/database');

exports.getDashboardStats = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;

        let summary = null;
        try {
            const [viewRows] = await db.execute(
                'SELECT * FROM v_dashboard_tenant_summary WHERE tenant_id = ? LIMIT 1',
                [tenantId]
            );
            if (viewRows.length > 0) summary = viewRows[0];
        } catch (e) {
            // Fallback bila view belum terpasang
        }

        let totalPelanggan, totalPesanan, pesananProses, pesananSelesai, totalPendapatan, totalPengeluaran;

        if (summary) {
            totalPelanggan = summary.total_pelanggan;
            totalPesanan = summary.total_pesanan;
            pesananProses = summary.pesanan_proses;
            pesananSelesai = summary.pesanan_selesai;
            totalPendapatan = summary.total_pendapatan;
            totalPengeluaran = summary.total_pengeluaran;
        } else {
            ([[{ totalPelanggan }]] = await db.execute('SELECT COUNT(*) AS totalPelanggan FROM customers WHERE tenant_id = ? AND deleted_at IS NULL', [tenantId]));
            ([[{ totalPesanan }]] = await db.execute('SELECT COUNT(*) AS totalPesanan FROM orders WHERE tenant_id = ?', [tenantId]));
            ([[{ pesananProses }]] = await db.execute(`SELECT COUNT(*) AS pesananProses FROM orders WHERE tenant_id = ? AND status_pesanan IN ('Menunggu','Diproses','Dicuci','Dikeringkan','Disetrika')`, [tenantId]));
            ([[{ pesananSelesai }]] = await db.execute(`SELECT COUNT(*) AS pesananSelesai FROM orders WHERE tenant_id = ? AND status_pesanan IN ('Siap Diambil','Selesai')`, [tenantId]));
            ([[{ totalPendapatan }]] = await db.execute('SELECT COALESCE(SUM(jumlah_bayar), 0) AS totalPendapatan FROM payments WHERE tenant_id = ?', [tenantId]));
            ([[{ totalPengeluaran }]] = await db.execute('SELECT COALESCE(SUM(jumlah_biaya), 0) AS totalPengeluaran FROM expenses WHERE tenant_id = ?', [tenantId]));
        }

        // Cek Stok Menipis (Inventaris)
        const [[{ stokMenipis }]] = await db.execute(
            'SELECT COUNT(*) AS stokMenipis FROM inventories WHERE tenant_id = ? AND stok <= stok_minimal',
            [tenantId]
        );

        // 5 Pesanan Terbaru dari View v_order_rekap_lengkap atau fallback JOIN
        let recentOrders;
        try {
            const [vOrders] = await db.execute(
                `SELECT v.*, v.telp_pelanggan AS no_telp
                 FROM v_order_rekap_lengkap v
                 WHERE v.tenant_id = ?
                 ORDER BY v.order_id DESC LIMIT 5`,
                [tenantId]
            );
            recentOrders = vOrders;
        } catch (e) {
            const [jOrders] = await db.execute(
                `SELECT o.*, c.nama AS nama_pelanggan, c.no_telp, u.nama AS nama_kasir 
                 FROM orders o 
                 JOIN customers c ON o.customer_id = c.customer_id 
                 JOIN users u ON o.user_id = u.user_id 
                 WHERE o.tenant_id = ? 
                 ORDER BY o.order_id DESC LIMIT 5`,
                [tenantId]
            );
            recentOrders = jOrders;
        }

        // Data Grafik 7 Hari Terakhir
        const chartLabels = [];
        const chartOrders = [];
        const chartIncome = [];

        for (let i = 6; i >= 0; i--) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            const dateStr = d.toISOString().split('T')[0];
            const dateDisplay = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });

            chartLabels.push(dateDisplay);

            const [[{ orderCount }]] = await db.execute(
                'SELECT COUNT(*) AS orderCount FROM orders WHERE tenant_id = ? AND DATE(tanggal_masuk) = ?',
                [tenantId, dateStr]
            );
            chartOrders.push(orderCount);

            const [[{ incomeSum }]] = await db.execute(
                'SELECT COALESCE(SUM(jumlah_bayar), 0) AS incomeSum FROM payments WHERE tenant_id = ? AND DATE(tanggal_bayar) = ?',
                [tenantId, dateStr]
            );
            chartIncome.push(parseFloat(incomeSum));
        }

        const pendapatan = parseFloat(totalPendapatan);
        const pengeluaran = parseFloat(totalPengeluaran);
        const labaBersih = pendapatan - pengeluaran;

        return res.json({
            success: true,
            data: {
                totalPelanggan,
                totalPesanan,
                pesananProses,
                pesananSelesai,
                totalPendapatan: pendapatan,
                totalPengeluaran: pengeluaran,
                labaBersih,
                stokMenipis,
                recentOrders,
                chart: {
                    labels: chartLabels,
                    orders: chartOrders,
                    income: chartIncome
                }
            }
        });
    } catch (err) {
        console.error('Error getDashboardStats:', err);
        return res.status(500).json({
            success: false,
            message: 'Gagal mengambil statistik dashboard: ' + err.message
        });
    }
};
