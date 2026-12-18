const express = require('express');
const router = express.Router();
const serviceController = require('../controllers/serviceController');
const { authenticateToken, requireTenantAdmin } = require('../middleware/authMiddleware');

// Get services bisa diakses oleh Pegawai juga (misal saat buat pesanan), tapi create/update/delete hanya Tenant Admin
router.get('/', authenticateToken, serviceController.getServices);
router.post('/', authenticateToken, requireTenantAdmin, serviceController.createService);
router.put('/:id', authenticateToken, requireTenantAdmin, serviceController.updateService);
router.delete('/:id', authenticateToken, requireTenantAdmin, serviceController.deleteService);

module.exports = router;

