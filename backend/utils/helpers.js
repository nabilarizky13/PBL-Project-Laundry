/**
 * Helper Utilities untuk Backend Node.js
 */
const crypto = require('crypto');
const db = require('../config/database');

const COMMON_PASSWORDS = new Set([
    '123456', '12345678', '123456789', 'password', 'password123',
    'qwerty123', 'admin123', '11111111', 'abc12345', 'laundry123'
]);

/**
 * Validasi Kebijakan Kata Sandi (Fitur 04)
 * Minimal 8 karakter, mengandung huruf & angka, bukan password umum.
 */
function validatePasswordPolicy(password) {
    const pw = String(password || '');
    if (pw.length < 8) {
        return { valid: false, message: 'Kata sandi minimal harus 8 karakter.' };
    }
    if (!/[a-zA-Z]/.test(pw) || !/[0-9]/.test(pw)) {
        return { valid: false, message: 'Kata sandi harus mengandung kombinasi huruf dan angka.' };
    }
    if (COMMON_PASSWORDS.has(pw.toLowerCase())) {
        return { valid: false, message: 'Kata sandi terlalu umum dan mudah ditebak. Gunakan kombinasi lain.' };
    }
    return { valid: true, message: 'OK' };
}

/**
 * Hash SHA-256 (untuk token reset sandi, API Key, dan rantai hash audit)
 */
function sha256(value) {
    return crypto.createHash('sha256').update(String(value)).digest('hex');
}

/**
 * Menyamarkan data sensitif (nomor HP, email) sebelum dikirim/dicatat AI (Fitur 125 & 149)
 */
function maskSensitiveData(text) {
    if (!text) return '';
    let masked = String(text);
    // Samarkan nomor telepon Indonesia / deret digit panjang (>= 9 digit)
    masked = masked.replace(/\b(\+?\d{2,4})[\d\s-]{4,}(\d{3})\b/g, '$1****$2');
    // Samarkan email
    masked = masked.replace(/\b([a-zA-Z0-9._%+-]{1,2})[a-zA-Z0-9._%+-]*(@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/g, '$1***$2');
    return masked;
}

/**
 * Hitung hash berantai untuk tabel audit_logs (Fitur 109)
 */
function computeAuditHash(prevHash, { namaTabel, recordId, aksi, nilaiLama, nilaiBaru }) {
    const base = `${prevHash}|${namaTabel}|${recordId}|${aksi}|${nilaiLama || ''}|${nilaiBaru || ''}`;
    return sha256(base);
}

/**
 * Mencatat perubahan nilai lama & baru ke audit_logs dengan rantai hash
 */
async function recordAudit({ tenantId = null, userId = null, namaTabel, recordId, aksi, nilaiLama = null, nilaiBaru = null }, conn = null) {
    const runner = conn || db;
    try {
        const [lastRows] = await runner.execute('SELECT row_hash FROM audit_logs ORDER BY audit_id DESC LIMIT 1');
        const prevHash = lastRows.length > 0 ? lastRows[0].row_hash : '0'.repeat(64);
        const lamaStr = nilaiLama ? (typeof nilaiLama === 'string' ? nilaiLama : JSON.stringify(nilaiLama)) : null;
        const baruStr = nilaiBaru ? (typeof nilaiBaru === 'string' ? nilaiBaru : JSON.stringify(nilaiBaru)) : null;
        const rowHash = computeAuditHash(prevHash, {
            namaTabel,
            recordId: String(recordId),
            aksi,
            nilaiLama: lamaStr,
            nilaiBaru: baruStr
        });

        await runner.execute(
            `INSERT INTO audit_logs (tenant_id, user_id, nama_tabel, record_id, aksi, nilai_lama, nilai_baru, prev_hash, row_hash, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
            [tenantId, userId, namaTabel, String(recordId), aksi, lamaStr, baruStr, prevHash, rowHash]
        );
    } catch (err) {
        // Jangan gagalkan transaksi utama bila tabel audit belum dimigrasi
        console.warn('[Audit Warn]', err.message);
    }
}

/**
 * Mencatat error terstruktur ke error_logs (Fitur 57)
 */
async function recordErrorLog(level, lokasi, pesan, userId = null) {
    try {
        await db.execute(
            'INSERT INTO error_logs (level, lokasi, pesan, user_id, created_at) VALUES (?, ?, ?, ?, NOW())',
            [level, lokasi, String(pesan).slice(0, 1000), userId]
        );
    } catch (err) {
        // Abaikan jika tabel error_logs belum tersedia
    }
}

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
    validatePasswordPolicy,
    sha256,
    maskSensitiveData,
    computeAuditHash,
    recordAudit,
    recordErrorLog,
    logActivity,
    createNotification,
    generateOrderCode
};
