/**
 * Helper Utilities untuk Backend Node.js
 */
const db = require('../config/database');

/**
 * Mencatat aktivitas sistem ke tabel log_entries
 */
async function logActivity(tenantId, userId, aktivitas, deskripsi = '') {
    try {
        await db.execute(
            `INSERT INTO log_entries (tenant_id, user_id, aktivitas, deskripsi, created_at) 
             VALUES (?, ?, ?, ?, NOW())`,
            [tenantId || null, userId || null, aktivitas, deskripsi]
        );
    } catch (err) {
        console.error('Error logActivity:', err.message);
    }
}

/**
 * Menambahkan notifikasi baru ke tabel notifications
 */
async function createNotification(tenantId, pesan, tipe, customerId = null, orderId = null) {
    try {
        await db.execute(
            `INSERT INTO notifications (tenant_id, customer_id, order_id, pesan, tipe_notifikasi, status_baca, created_at) 
             VALUES (?, ?, ?, ?, ?, 0, NOW())`,
            [tenantId, customerId || null, orderId || null, pesan, tipe]
        );
    } catch (err) {
        console.error('Error createNotification:', err.message);
    }
}

/**
 * Generate nomor kode order otomatis per tenant
 * Contoh format: ORD-202611-0001
 */
async function generateOrderCode(tenantId) {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const prefix = `ORD-${year}${month}-`;

    const [rows] = await db.execute(
        `SELECT kode_order FROM orders 
         WHERE tenant_id = ? AND kode_order LIKE ? 
         ORDER BY order_id DESC LIMIT 1`,
        [tenantId, `${prefix}%`]
    );

    let nextNum = 1;
    if (rows.length > 0) {
        const lastCode = rows[0].kode_order;
        const lastNum = parseInt(lastCode.split('-').pop(), 10);
        if (!isNaN(lastNum)) {
            nextNum = lastNum + 1;
        }
    }

    return `${prefix}${String(nextNum).padStart(4, '0')}`;
}

module.exports = {
    logActivity,
    createNotification,
    generateOrderCode
};

