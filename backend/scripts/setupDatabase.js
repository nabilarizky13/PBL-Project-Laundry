/**
 * Skrip Pemasangan Database Sekali Jalan (npm run db:setup)
 * Membaca database/laundry.sql dan mengeksekusinya ke MySQL/MariaDB.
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
    const sqlPath = path.join(__dirname, '../../database/laundry.sql');
    const sqlContent = fs.readFileSync(sqlPath, 'utf8');
    const statements = parseSqlWithDelimiter(sqlContent);

    const conn = await mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASS || '',
        port: parseInt(process.env.DB_PORT || '3306', 10),
        multipleStatements: true
    });

    try {
        console.log(`[DB Setup] Menjalankan ${statements.length} perintah SQL dari laundry.sql...`);
        for (const stmt of statements) {
            await conn.query(stmt);
        }
        console.log('[DB Setup] Database laundry_multitenant (24 tabel, views, functions, procedure, triggers & seed) berhasil dipasang!');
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
