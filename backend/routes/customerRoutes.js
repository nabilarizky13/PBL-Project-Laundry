const express = require('express');
const router = express.Router();
const customerController = require('../controllers/customerController');
const { authenticateToken, requireTenantAccess } = require('../middleware/authMiddleware');

router.use(authenticateToken, requireTenantAccess);

router.get('/', customerController.getCustomers);
router.get('/export', customerController.exportCustomers);
router.get('/:id', customerController.getCustomerDetail);
router.post('/', customerController.createCustomer);
router.put('/:id', customerController.updateCustomer);
router.patch('/:id/restore', customerController.restoreCustomer);
router.delete('/:id', customerController.deleteCustomer);

module.exports = router;
