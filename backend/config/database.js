/**
 * Konfigurasi Koneksi Database MySQL menggunakan mysql2/promise
 * Mendukung konfigurasi lokal (.env DB_*) maupun cloud hosting (Railway MYSQL_* / DB_SSL)
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mysql = require('mysql2/promise');

const dbHost = process.env.DB_HOST || process.env.MYSQLHOST || 'localhost';
const dbUser = process.env.DB_USER || process.env.MYSQLUSER || 'root';
const dbPass = process.env.DB_PASS ?? process.env.MYSQLPASSWORD ?? '';
const dbName = process.env.DB_NAME || process.env.MYSQLDATABASE || 'laundry_multitenant';
const dbPort = parseInt(process.env.DB_PORT || process.env.MYSQLPORT || '3306', 10);

const poolConfig = {
    host: dbHost,
    user: dbUser,
    password: dbPass,
    database: dbName,
    port: dbPort,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    dateStrings: true
};

if (process.env.DB_SSL === 'true') {
    poolConfig.ssl = { rejectUnauthorized: false };
}

const pool = mysql.createPool(poolConfig);

// Tes koneksi saat inisialisasi
async function testConnection() {
    try {
        const connection = await pool.getConnection();
        console.log(`[Database] Terhubung ke MySQL database '${dbName}' (${dbHost}:${dbPort})`);
        connection.release();
    } catch (err) {
        console.error(`[Database Error] Gagal terhubung ke MySQL:`, err.message);
        console.error(`Pastikan MySQL sudah berjalan dan database '${dbName}' sudah diimpor.`);
    }
}

testConnection();

module.exports = pool;
