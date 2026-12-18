const express = require('express');
const router = express.Router();
const dashboardController = require('../controllers/dashboardController');
const { authenticateToken, requireTenantAccess } = require('../middleware/authMiddleware');

router.get('/stats', authenticateToken, requireTenantAccess, dashboardController.getDashboardStats);

module.exports = router;

