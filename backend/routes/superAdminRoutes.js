const express = require('express');
const router = express.Router();
const superAdminController = require('../controllers/superAdminController');
const { authenticateToken, requireSuperAdmin } = require('../middleware/authMiddleware');

router.use(authenticateToken, requireSuperAdmin);

// Dashboard stats
router.get('/stats', superAdminController.getGlobalStats);

// Tenants
router.get('/tenants', superAdminController.getTenants);
router.post('/tenants', superAdminController.createTenant);
router.put('/tenants/:id', superAdminController.updateTenant);
router.patch('/tenants/:id/toggle', superAdminController.toggleTenantStatus);
router.delete('/tenants/:id', superAdminController.deleteTenant);

// Users
router.get('/users', superAdminController.getAllUsers);
router.post('/users', superAdminController.createUser);
router.put('/users/:id', superAdminController.updateUser);
router.delete('/users/:id', superAdminController.deleteUser);

// Logs
router.get('/logs', superAdminController.getSystemLogs);

module.exports = router;

