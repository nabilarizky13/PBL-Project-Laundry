/**
 * Middleware Autentikasi dan Kontrol Akses Multi-Tenant
 * Mendukung JWT Session + API Key (X-API-Key) + Sesi Revocable
 */
const jwt = require('jsonwebtoken');
const db = require('../config/database');
const { sha256 } = require('../utils/helpers');

const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_jwt_key_laundry_multitenant_2026_xyz';

// 1. Verifikasi Token JWT atau X-API-Key
async function authenticateToken(req, res, next) {
    const apiKeyHeader = req.headers['x-api-key'];
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    // Jalur A: Autentikasi dengan API Key (Fitur 130)
    if (apiKeyHeader) {
        try {
            const hashed = sha256(apiKeyHeader.trim());
            const [keys] = await db.execute(
                `SELECT ak.api_key_id, ak.user_id, u.tenant_id, u.nama, u.email, u.role, u.status_akun,
                        t.nama_laundry, t.status AS tenant_status
                 FROM api_keys ak
                 JOIN users u ON ak.user_id = u.user_id
                 LEFT JOIN tenants t ON u.tenant_id = t.tenant_id
                 WHERE ak.key_hash = ? AND ak.revoked_at IS NULL
                 LIMIT 1`,
                [hashed]
            );

            if (keys.length === 0) {
                return res.status(401).json({ success: false, message: 'API Key tidak valid atau sudah dicabut.' });
            }

            const k = keys[0];
            if (k.status_akun === 'nonaktif' || (k.role !== 'super_admin' && k.tenant_status !== 'aktif')) {
                return res.status(403).json({ success: false, message: 'Akun atau usaha laundry sedang dinonaktifkan.' });
            }

            await db.execute('UPDATE api_keys SET last_used_at = NOW() WHERE api_key_id = ?', [k.api_key_id]);

            req.user = {
                userId: k.user_id,
                tenantId: k.tenant_id,
                nama: k.nama,
                email: k.email,
                role: k.role,
                tenantNama: k.nama_laundry || 'Super Admin',
                authType: 'api_key'
            };
            return next();
        } catch (err) {
            return res.status(500).json({ success: false, message: 'Gagal memverifikasi API Key.' });
        }
    }

    // Jalur B: Autentikasi dengan Bearer JWT
    if (!token) {
        return res.status(401).json({
            success: false,
            message: 'Akses ditolak. Token autentikasi tidak ditemukan. Silakan login terlebih dahulu.'
        });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);

        // Cek apakah sesi masih aktif di user_sessions jika sessionId tersedia
        if (decoded.sessionId) {
            try {
                const [sess] = await db.execute(
                    'SELECT session_id FROM user_sessions WHERE session_id = ? AND revoked_at IS NULL AND expires_at > NOW() LIMIT 1',
                    [decoded.sessionId]
                );
                if (sess.length === 0) {
                    return res.status(401).json({
                        success: false,
                        message: 'Sesi Anda telah diakhiri atau kedaluwarsa. Silakan login kembali.'
                    });
                }
            } catch (sessErr) {
                // Jika tabel user_sessions belum dimigrasi pada database lama, lanjutkan verifikasi JWT standar
                if (sessErr.code !== 'ER_NO_SUCH_TABLE') {
                    throw sessErr;
                }
            }
        }

        const [rows] = await db.execute(
            `SELECT u.user_id, u.tenant_id, u.nama, u.email, u.role,
                    t.nama_laundry, t.status AS tenant_status 
             FROM users u 
             LEFT JOIN tenants t ON u.tenant_id = t.tenant_id 
             WHERE u.user_id = ? LIMIT 1`,
            [decoded.userId]
        );

        if (rows.length === 0) {
            return res.status(401).json({
                success: false,
                message: 'Pengguna tidak ditemukan atau telah dihapus.'
            });
        }

        const user = rows[0];

        if (user.role !== 'super_admin' && user.tenant_status !== 'aktif') {
            return res.status(403).json({
                success: false,
                message: 'Akun usaha laundry Anda sedang dinonaktifkan oleh Super Admin.'
            });
        }

        req.user = {
            userId: user.user_id,
            tenantId: user.tenant_id,
            nama: user.nama,
            email: user.email,
            role: user.role,
            tenantNama: user.nama_laundry || 'Super Admin',
            sessionId: decoded.sessionId || null,
            authType: 'jwt'
        };

        next();
    } catch (err) {
        return res.status(401).json({
            success: false,
            message: 'Token tidak valid atau telah kedaluwarsa. Silakan login kembali.'
        });
    }
}

function requireSuperAdmin(req, res, next) {
    if (req.user && req.user.role === 'super_admin') {
        return next();
    }
    return res.status(403).json({
        success: false,
        message: 'Akses terlarang. Fitur ini hanya untuk Super Administrator.'
    });
}

function requireTenantAdmin(req, res, next) {
    if (req.user && req.user.role === 'tenant_admin') {
        return next();
    }
    return res.status(403).json({
        success: false,
        message: 'Akses terlarang. Fitur ini hanya untuk Pemilik Usaha (Tenant Admin).'
    });
}

function requireTenantAccess(req, res, next) {
    if (req.user && (req.user.role === 'tenant_admin' || req.user.role === 'pegawai')) {
        if (!req.user.tenantId) {
            return res.status(403).json({
                success: false,
                message: 'Akun Anda tidak terikat dengan tenant laundry manapun.'
            });
        }
        return next();
    }
    return res.status(403).json({
        success: false,
        message: 'Akses ditolak untuk peran akun Anda.'
    });
}

async function verifyTenantOwnership(table, idColumn, idValue, tenantId) {
    const [rows] = await db.execute(
        `SELECT 1 FROM \`${table}\` WHERE \`${idColumn}\` = ? AND \`tenant_id\` = ? LIMIT 1`,
        [idValue, tenantId]
    );
    return rows.length > 0;
}

module.exports = {
    authenticateToken,
    requireSuperAdmin,
    requireTenantAdmin,
    requireTenantAccess,
    verifyTenantOwnership
};
