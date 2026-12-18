const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
const { authenticateToken, requireTenantAccess, requireTenantAdmin } = require('../middleware/authMiddleware');

router.use(authenticateToken, requireTenantAccess);

router.get('/next-code', orderController.getNextCode);
router.get('/', orderController.getOrders);
router.get('/:id', orderController.getOrderDetail);
router.post('/', orderController.createOrder);
router.patch('/:id/status', orderController.updateStatus);
router.delete('/:id', requireTenantAdmin, orderController.deleteOrder);

module.exports = router;

