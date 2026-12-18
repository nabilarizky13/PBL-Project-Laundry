/**
 * Controller Autentikasi Pengguna
 */
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/database');
const { logActivity } = require('../utils/helpers');

const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_jwt_key_laundry_multitenant_2026_xyz';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';

exports.login = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Email dan password wajib diisi.'
            });
        }

        // Cari user berdasarkan email
        const [users] = await db.execute(
            `SELECT u.*, t.nama_laundry, t.status AS tenant_status 
             FROM users u 
             LEFT JOIN tenants t ON u.tenant_id = t.tenant_id 
             WHERE u.email = ? LIMIT 1`,
            [email.trim()]
        );

        if (users.length === 0) {
            return res.status(401).json({
                success: false,
                message: 'Email atau password yang Anda masukkan salah.'
            });
        }

        const user = users[0];

        // Verifikasi kata sandi bcrypt
        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({
                success: false,
                message: 'Email atau password yang Anda masukkan salah.'
            });
        }

        // Cek status tenant jika bukan Super Admin
        if (user.role !== 'super_admin' && user.tenant_status !== 'aktif') {
            return res.status(403).json({
                success: false,
                message: 'Akun usaha laundry Anda dinonaktifkan oleh Super Admin. Silakan hubungi admin pengelola sistem.'
            });
        }

        // Buat JWT Token
        const token = jwt.sign(
            {
                userId: user.user_id,
                tenantId: user.tenant_id,
                role: user.role,
                nama: user.nama,
                email: user.email
            },
            JWT_SECRET,
            { expiresIn: JWT_EXPIRES_IN }
        );

        // Catat Log Aktivitas
        await logActivity(user.tenant_id, user.user_id, 'Login Berhasil', 'Pengguna masuk ke sistem.');

        return res.json({
            success: true,
            message: 'Login berhasil.',
            token,
            user: {
                userId: user.user_id,
                tenantId: user.tenant_id,
                nama: user.nama,
                email: user.email,
                role: user.role,
                tenantNama: user.nama_laundry || 'Super Admin'
            }
        });

    } catch (err) {
        console.error('Error saat login:', err);
        return res.status(500).json({
            success: false,
            message: 'Terjadi kesalahan pada server: ' + err.message
        });
    }
};

exports.getMe = async (req, res) => {
    try {
        return res.json({
            success: true,
            user: req.user
        });
    } catch (err) {
        return res.status(500).json({
            success: false,
            message: 'Gagal mengambil data profil.'
        });
    }
};

exports.logout = async (req, res) => {
    try {
        if (req.user) {
            await logActivity(req.user.tenantId, req.user.userId, 'Logout', 'Pengguna keluar dari sistem.');
        }
        return res.json({
            success: true,
            message: 'Logout berhasil.'
        });
    } catch (err) {
        return res.status(500).json({
            success: false,
            message: 'Gagal logout.'
        });
    }
};

