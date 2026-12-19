/**
 * Skrip Pemasangan Database Sekali Jalan (npm run db:setup)
 * Membaca database/laundry.sql dan mengeksekusinya ke MySQL/MariaDB lokal maupun cloud.
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

function parseSqlWithDelimiter(sqlText) {
    const lines = sqlText.split(/\r?\n/);
    let delimiter = ';';
    let buffer = '';
    const statements = [];

    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith('--')) continue;

        const delimMatch = line.match(/^DELIMITER\s+(\S+)$/i);
        if (delimMatch) {
            delimiter = delimMatch[1];
            continue;
        }

        buffer += (buffer ? '\n' : '') + rawLine;

        while (buffer.trimEnd().endsWith(delimiter)) {
            const trimmed = buffer.trimEnd();
            const stmt = trimmed.slice(0, trimmed.length - delimiter.length).trim();
            if (stmt) statements.push(stmt);
            buffer = '';
            break;
        }
    }

    if (buffer.trim()) {
        statements.push(buffer.trim());
    }
    return statements;
}

async function setupDatabase() {
    const targetDb = process.env.DB_NAME || process.env.MYSQLDATABASE || 'laundry_multitenant';
    const sqlPath = path.join(__dirname, '../../database/laundry.sql');
    let sqlContent = fs.readFileSync(sqlPath, 'utf8');

    // Jika deploy di cloud (misal Railway/Aiven) dengan nama DB selain 'laundry_multitenant'
    if (targetDb !== 'laundry_multitenant') {
        sqlContent = sqlContent
            .replace(/CREATE DATABASE IF NOT EXISTS `laundry_multitenant`[^;]*;/i, '')
            .replace(/USE `laundry_multitenant`;/i, `USE \`${targetDb}\`;`);
    }

    const statements = parseSqlWithDelimiter(sqlContent);

    const connConfig = {
        host: process.env.DB_HOST || process.env.MYSQLHOST || 'localhost',
        user: process.env.DB_USER || process.env.MYSQLUSER || 'root',
        password: process.env.DB_PASS ?? process.env.MYSQLPASSWORD ?? '',
        port: parseInt(process.env.DB_PORT || process.env.MYSQLPORT || '3306', 10),
        multipleStatements: true
    };
    if (process.env.DB_SSL === 'true') {
        connConfig.ssl = { rejectUnauthorized: false };
    }

    const conn = await mysql.createConnection(connConfig);

    try {
        console.log(`[DB Setup] Menjalankan ${statements.length} perintah SQL ke '${targetDb}'...`);
        for (const stmt of statements) {
            await conn.query(stmt);
        }
        console.log(`[DB Setup] Database '${targetDb}' (24 tabel, views, functions, procedure, triggers & seed) berhasil dipasang!`);
    } finally {
        await conn.end();
    }
}

if (require.main === module) {
    setupDatabase()
        .then(() => process.exit(0))
        .catch(err => {
            console.error('[DB Setup Error]', err.message);
            process.exit(1);
        });
}

module.exports = { parseSqlWithDelimiter, setupDatabase };
