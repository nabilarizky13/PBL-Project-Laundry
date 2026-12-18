/**
 * Konfigurasi Koneksi Database MySQL menggunakan mysql2/promise
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME || 'laundry_multitenant',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    dateStrings: true // Mengembalikan format DATETIME/DATE sebagai string agar sesuai format lokal
});

// Tes koneksi saat inisialisasi
async function testConnection() {
    try {
        const connection = await pool.getConnection();
        console.log(`[Database] Terhubung ke MySQL database '${process.env.DB_NAME || 'laundry_multitenant'}'`);
        connection.release();
    } catch (err) {
        console.error(`[Database Error] Gagal terhubung ke MySQL:`, err.message);
        console.error(`Pastikan MySQL di XAMPP sudah berjalan dan database '${process.env.DB_NAME || 'laundry_multitenant'}' sudah diimpor.`);
    }
}

testConnection();

module.exports = pool;

