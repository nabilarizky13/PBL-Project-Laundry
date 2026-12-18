const express = require('express');
const router = express.Router();
const tenantController = require('../controllers/tenantController');
const { authenticateToken, requireTenantAdmin } = require('../middleware/authMiddleware');

router.use(authenticateToken, requireTenantAdmin);

// Profil
router.get('/profile', tenantController.getProfile);
router.put('/profile', tenantController.updateProfile);

// Pegawai
router.get('/employees', tenantController.getEmployees);
router.post('/employees', tenantController.createEmployee);
router.put('/employees/:id', tenantController.updateEmployee);
router.delete('/employees/:id', tenantController.deleteEmployee);

module.exports = router;

