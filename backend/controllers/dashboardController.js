/**
 * Controller Dashboard Tenant & Pegawai
 */
const db = require('../config/database');

exports.getDashboardStats = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;

        // 1. Total Pelanggan
        const [[{ totalPelanggan }]] = await db.execute(
            'SELECT COUNT(*) AS totalPelanggan FROM customers WHERE tenant_id = ?',
            [tenantId]
        );

        // 2. Total Pesanan
        const [[{ totalPesanan }]] = await db.execute(
            'SELECT COUNT(*) AS totalPesanan FROM orders WHERE tenant_id = ?',
            [tenantId]
        );

        // 3. Pesanan Sedang Diproses
        const [[{ pesananProses }]] = await db.execute(
            `SELECT COUNT(*) AS pesananProses FROM orders 
             WHERE tenant_id = ? AND status_pesanan IN ('Diproses', 'Dicuci', 'Dikeringkan', 'Disetrika')`,
            [tenantId]
        );

        // 4. Pesanan Selesai
        const [[{ pesananSelesai }]] = await db.execute(
            `SELECT COUNT(*) AS pesananSelesai FROM orders 
             WHERE tenant_id = ? AND status_pesanan = 'Selesai'`,
            [tenantId]
        );

        // 5. Total Pendapatan
        const [[{ totalPendapatan }]] = await db.execute(
            'SELECT COALESCE(SUM(jumlah_bayar), 0) AS totalPendapatan FROM payments WHERE tenant_id = ?',
            [tenantId]
        );

        // 6. Total Pengeluaran
        const [[{ totalPengeluaran }]] = await db.execute(
            'SELECT COALESCE(SUM(jumlah_biaya), 0) AS totalPengeluaran FROM expenses WHERE tenant_id = ?',
            [tenantId]
        );

        // 7. Cek Stok Menipis (Inventaris)
        const [[{ stokMenipis }]] = await db.execute(
            'SELECT COUNT(*) AS stokMenipis FROM inventories WHERE tenant_id = ? AND stok <= stok_minimal',
            [tenantId]
        );

        // 8. 5 Pesanan Terbaru
        const [recentOrders] = await db.execute(
            `SELECT o.*, c.nama AS nama_pelanggan, c.no_telp, u.nama AS nama_kasir 
             FROM orders o 
             JOIN customers c ON o.customer_id = c.customer_id 
             JOIN users u ON o.user_id = u.user_id 
             WHERE o.tenant_id = ? 
             ORDER BY o.order_id DESC LIMIT 5`,
            [tenantId]
        );

        // 9. Data Grafik 7 Hari Terakhir
        const chartLabels = [];
        const chartOrders = [];
        const chartIncome = [];

        for (let i = 6; i >= 0; i--) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            const dateStr = d.toISOString().split('T')[0];
            const dateDisplay = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });

            chartLabels.push(dateDisplay);

            // Hitung order harian
            const [[{ orderCount }]] = await db.execute(
                'SELECT COUNT(*) AS orderCount FROM orders WHERE tenant_id = ? AND DATE(tanggal_masuk) = ?',
                [tenantId, dateStr]
            );
            chartOrders.push(orderCount);

            // Hitung pendapatan harian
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

