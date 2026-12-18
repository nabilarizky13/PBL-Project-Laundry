/**
 * Server Entry Point - Sistem Informasi Manajemen Laundry Multi-Tenant
 */
const app = require('./app');

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log('================================================================');
    console.log(`🚀 Server Backend Laundry Multi-Tenant Berjalan!`);
    console.log(`🌐 Akses Web: http://localhost:${PORT}`);
    console.log(`📡 API Base : http://localhost:${PORT}/api`);
    console.log(`⏱️ Waktu    : ${new Date().toLocaleString('id-ID')}`);
    console.log('================================================================');
});

