/**
 * Middleware Autentikasi dan Kontrol Akses Multi-Tenant
 */
const jwt = require('jsonwebtoken');
const db = require('../config/database');

const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_jwt_key_laundry_multitenant_2026_xyz';

// 1. Verifikasi Token JWT
async function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Format: Bearer <token>

    if (!token) {
        return res.status(401).json({
            success: false,
            message: 'Akses ditolak. Token autentikasi tidak ditemukan. Silakan login terlebih dahulu.'
        });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);

        // Ambil data user terkini dari database untuk memastikan akun masih aktif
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

        // Validasi status tenant jika bukan super_admin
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
            tenantNama: user.nama_laundry || 'Super Admin'
        };

        next();
    } catch (err) {
        return res.status(403).json({
            success: false,
            message: 'Token tidak valid atau telah kedaluwarsa. Silakan login kembali.'
        });
    }
}

// 2. Wajibkan Role Super Admin
function requireSuperAdmin(req, res, next) {
    if (req.user && req.user.role === 'super_admin') {
        return next();
    }
    return res.status(403).json({
        success: false,
        message: 'Akses terlarang. Fitur ini hanya untuk Super Administrator.'
    });
}

// 3. Wajibkan Role Pemilik Usaha (Tenant Admin)
function requireTenantAdmin(req, res, next) {
    if (req.user && req.user.role === 'tenant_admin') {
        return next();
    }
    return res.status(403).json({
        success: false,
        message: 'Akses terlarang. Fitur ini hanya untuk Pemilik Usaha (Tenant Admin).'
    });
}

// 4. Wajibkan Akses Tenant (Tenant Admin atau Pegawai)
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

// 5. Helper Verifikasi Kepemilikan Data Multi-Tenant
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

