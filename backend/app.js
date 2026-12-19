/**
 * Aplikasi Express.js Utama
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const { securityHeaders, createRateLimiter } = require('./middleware/securityMiddleware');
const { recordErrorLog } = require('./utils/helpers');

const app = express();

// Middleware Keamanan & Global
app.use(securityHeaders);
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/api', createRateLimiter({ windowMs: 60 * 1000, max: 180 }));

// Routing API
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/dashboard', require('./routes/dashboardRoutes'));
app.use('/api/superadmin', require('./routes/superAdminRoutes'));
app.use('/api/customers', require('./routes/customerRoutes'));
app.use('/api/categories', require('./routes/categoryRoutes'));
app.use('/api/services', require('./routes/serviceRoutes'));
app.use('/api/orders', require('./routes/orderRoutes'));
app.use('/api/payments', require('./routes/paymentRoutes'));
app.use('/api/inventory', require('./routes/inventoryRoutes'));
app.use('/api/expenses', require('./routes/expenseRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));
app.use('/api/tenant', require('./routes/tenantRoutes'));
app.use('/api/system', require('./routes/systemRoutes'));

// Serve Frontend Static Files
const frontendPath = path.join(__dirname, '../frontend');
app.use(express.static(frontendPath));

// API 404 Handler
app.use('/api/*', (req, res) => {
    res.status(404).json({
        success: false,
        message: 'Endpoint API tidak ditemukan.'
    });
});

// Fallback untuk SPA / Halaman Web
app.get('*', (req, res) => {
    res.sendFile(path.join(frontendPath, 'index.html'));
});

// Global Error Handler (mencatat kesalahan terstruktur ke error_logs)
app.use(async (err, req, res, next) => {
    console.error('[Server Error]', err.stack);
    await recordErrorLog('ERROR', `${req.method} ${req.originalUrl}`, err.message, req.user?.userId || null);
    res.status(500).json({
        success: false,
        message: 'Terjadi kesalahan internal pada server.'
    });
});

module.exports = app;
