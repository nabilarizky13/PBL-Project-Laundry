const express = require('express');
const router = express.Router();
const reportController = require('../controllers/reportController');
const { authenticateToken, requireTenantAdmin } = require('../middleware/authMiddleware');

router.use(authenticateToken, requireTenantAdmin);

router.get('/financial', reportController.getFinancialReport);
router.get('/comparison', reportController.getPeriodComparison);
router.get('/export-csv', reportController.exportCSV);

module.exports = router;
