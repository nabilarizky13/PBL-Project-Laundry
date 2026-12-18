const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');
const { authenticateToken, requireTenantAccess } = require('../middleware/authMiddleware');

router.use(authenticateToken, requireTenantAccess);

router.get('/', paymentController.getPayments);
router.post('/', paymentController.createPayment);

module.exports = router;

