/**
 * Controller Pesanan Laundry (Orders & Order Details)
 */
const db = require('../config/database');
const { logActivity, createNotification, generateOrderCode } = require('../utils/helpers');
const { verifyTenantOwnership } = require('../middleware/authMiddleware');

exports.getNextCode = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const code = await generateOrderCode(tenantId);
        return res.json({ success: true, kode_order: code });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.getOrders = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { status, bayar, search, from, to } = req.query;

        let sql = `SELECT o.*, c.nama AS nama_pelanggan, c.no_telp, u.nama AS nama_kasir, 
                   (SELECT COUNT(*) FROM order_details od WHERE od.order_id = o.order_id) AS total_item 
                   FROM orders o 
                   JOIN customers c ON o.customer_id = c.customer_id 
                   JOIN users u ON o.user_id = u.user_id 
                   WHERE o.tenant_id = ?`;
        const params = [tenantId];

        if (status) {
            sql += ' AND o.status_pesanan = ?';
            params.push(status);
        }
        if (bayar) {
            sql += ' AND o.status_pembayaran = ?';
            params.push(bayar);
        }
        if (search) {
            sql += ' AND (o.kode_order LIKE ? OR c.nama LIKE ? OR c.no_telp LIKE ?)';
            params.push(`%${search}%`, `%${search}%`, `%${search}%`);
        }
        if (from) {
            sql += ' AND DATE(o.tanggal_masuk) >= ?';
            params.push(from);
        }
        if (to) {
            sql += ' AND DATE(o.tanggal_masuk) <= ?';
            params.push(to);
        }

        sql += ' ORDER BY o.order_id DESC';
        const [orders] = await db.execute(sql, params);
        return res.json({ success: true, data: orders });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.getOrderDetail = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;

        const isOwner = await verifyTenantOwnership('orders', 'order_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Pesanan tidak ditemukan atau akses ditolak.' });
        }

        // Ambil info order
        const [orders] = await db.execute(
            `SELECT o.*, c.nama AS nama_pelanggan, c.no_telp, c.alamat, u.nama AS nama_kasir, t.nama_laundry, t.alamat_laundry, t.no_telp AS tenant_telp 
             FROM orders o 
             JOIN customers c ON o.customer_id = c.customer_id 
             JOIN users u ON o.user_id = u.user_id 
             JOIN tenants t ON o.tenant_id = t.tenant_id 
             WHERE o.order_id = ? AND o.tenant_id = ?`,
            [id, tenantId]
        );
        const order = orders[0];

        // Ambil rincian item
        const [items] = await db.execute(
            `SELECT od.*, s.nama_layanan, s.satuan 
             FROM order_details od 
             JOIN services s ON od.service_id = s.service_id 
             WHERE od.order_id = ?`,
            [id]
        );

        // Ambil rincian pembayaran
        const [payments] = await db.execute(
            `SELECT p.*, u.nama AS nama_penerima 
             FROM payments p 
             JOIN users u ON p.user_id = u.user_id 
             WHERE p.order_id = ? 
             ORDER BY p.payment_id DESC LIMIT 1`,
            [id]
        );

        return res.json({
            success: true,
            data: {
                order,
                items,
                payment: payments[0] || null
            }
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.createOrder = async (req, res) => {
    const connection = await db.getConnection();
    try {
        const tenantId = req.user.tenantId;
        const userId = req.user.userId;
        const {
            customer_id,
            tanggal_masuk,
            tanggal_selesai,
            catatan,
            items,
            payment_choice,
            metode_bayar,
            jumlah_bayar,
            kembalian
        } = req.body;

        if (!customer_id || !items || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ success: false, message: 'Pelanggan dan minimal 1 item layanan harus diisi.' });
        }

        const isCustomerValid = await verifyTenantOwnership('customers', 'customer_id', customer_id, tenantId);
        if (!isCustomerValid) {
            return res.status(400).json({ success: false, message: 'Data pelanggan tidak valid.' });
        }

        await connection.beginTransaction();

        // 1. Validasi items & kalkulasi total tagihan server-side
        let calculatedTotal = 0;
        const validItems = [];

        for (const it of items) {
            const serviceId = parseInt(it.service_id, 10);
            const jumlah = parseFloat(it.jumlah);
            const catatanKhusus = it.catatan_khusus ? String(it.catatan_khusus).trim() : '';

            if (serviceId > 0 && jumlah > 0) {
                const [services] = await connection.execute(
                    'SELECT harga_per_satuan FROM services WHERE service_id = ? AND tenant_id = ?',
                    [serviceId, tenantId]
                );
                if (services.length > 0) {
                    const hargaSatuan = parseFloat(services[0].harga_per_satuan);
                    const subtotal = Math.round(jumlah * hargaSatuan * 100) / 100;
                    calculatedTotal += subtotal;

                    validItems.push({
                        service_id: serviceId,
                        jumlah,
                        harga_satuan: hargaSatuan,
                        subtotal,
                        catatan_khusus: catatanKhusus
                    });
                }
            }
        }

        if (validItems.length === 0) {
            throw new Error('Tidak ada layanan cucian yang valid.');
        }

        // 2. Buat nomor order otomatis
        const kodeOrder = await generateOrderCode(tenantId);
        const statusPesanan = 'Menunggu';
        const statusPembayaran = (payment_choice === 'now') ? 'Lunas' : 'Belum Lunas';

        // 3. Simpan ke tabel orders
        const [orderResult] = await connection.execute(
            `INSERT INTO orders 
             (tenant_id, customer_id, user_id, kode_order, tanggal_masuk, tanggal_selesai, status_pesanan, status_pembayaran, total_biaya, catatan, created_at) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
            [
                tenantId,
                customer_id,
                userId,
                kodeOrder,
                tanggal_masuk || new Date(),
                tanggal_selesai || null,
                statusPesanan,
                statusPembayaran,
                calculatedTotal,
                catatan ? catatan.trim() : ''
            ]
        );
        const orderId = orderResult.insertId;

        // 4. Simpan ke tabel order_details
        for (const vi of validItems) {
            await connection.execute(
                `INSERT INTO order_details 
                 (order_id, service_id, jumlah, harga_satuan, subtotal, catatan_khusus) 
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [orderId, vi.service_id, vi.jumlah, vi.harga_satuan, vi.subtotal, vi.catatan_khusus]
            );
        }

        // 5. Catat Pembayaran jika Bayar Sekarang
        if (payment_choice === 'now') {
            const jmlBayar = parseFloat(jumlah_bayar) || calculatedTotal;
            const kmbln = parseFloat(kembalian) || 0;
            await connection.execute(
                `INSERT INTO payments 
                 (order_id, tenant_id, user_id, metode_bayar, jumlah_bayar, kembalian, tanggal_bayar, created_at) 
                 VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                [orderId, tenantId, userId, metode_bayar || 'Tunai', jmlBayar, kmbln]
            );
        }

        // 6. Buat Notifikasi & Catat Log
        await createNotification(tenantId, `Pesanan baru ${kodeOrder} telah didaftarkan ke sistem.`, 'Pesanan Baru', customer_id, orderId);
        await logActivity(tenantId, userId, 'Buat Pesanan Baru', `Order ${kodeOrder} senilai Rp ${calculatedTotal.toLocaleString('id-ID')} (${statusPembayaran})`);

        await connection.commit();

        return res.json({
            success: true,
            message: `Pesanan ${kodeOrder} berhasil dibuat.`,
            orderId,
            kodeOrder
        });

    } catch (err) {
        await connection.rollback();
        console.error('Error createOrder:', err);
        return res.status(500).json({ success: false, message: err.message });
    } finally {
        connection.release();
    }
};

exports.updateStatus = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const userId = req.user.userId;
        const { id } = req.params;
        const { status_pesanan, catatan_status } = req.body;

        const allowed = ['Menunggu', 'Diproses', 'Dicuci', 'Dikeringkan', 'Disetrika', 'Siap Diambil', 'Selesai', 'Dibatalkan'];
        if (!allowed.includes(status_pesanan)) {
            return res.status(400).json({ success: false, message: 'Status pesanan tidak valid.' });
        }

        const isOwner = await verifyTenantOwnership('orders', 'order_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        const [orders] = await db.execute('SELECT kode_order, customer_id FROM orders WHERE order_id = ?', [id]);
        const ord = orders[0];

        await db.execute(
            'UPDATE orders SET status_pesanan = ? WHERE order_id = ? AND tenant_id = ?',
            [status_pesanan, id, tenantId]
        );

        const tipeNotif = ['Siap Diambil', 'Selesai'].includes(status_pesanan) ? 'Siap Diambil' : 'Proses';
        const msg = `Pesanan ${ord.kode_order} status berubah menjadi: ${status_pesanan}. ${catatan_status || ''}`;

        await createNotification(tenantId, msg.trim(), tipeNotif, ord.customer_id, id);
        await logActivity(tenantId, userId, 'Update Status Pesanan', `Pesanan ${ord.kode_order} diubah ke: ${status_pesanan}`);

        return res.json({ success: true, message: `Status pesanan berhasil diperbarui menjadi ${status_pesanan}.` });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.deleteOrder = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;

        const isOwner = await verifyTenantOwnership('orders', 'order_id', id, tenantId);
        if (!isOwner) {
            return res.status(403).json({ success: false, message: 'Akses tidak sah.' });
        }

        await db.execute('DELETE FROM orders WHERE order_id = ? AND tenant_id = ?', [id, tenantId]);
        await logActivity(tenantId, req.user.userId, 'Hapus Pesanan', `Menghapus pesanan ID #${id}`);

        return res.json({ success: true, message: 'Pesanan berhasil dihapus.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

