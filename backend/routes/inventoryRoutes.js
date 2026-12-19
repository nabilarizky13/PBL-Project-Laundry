const express = require('express');
const router = express.Router();
const inventoryController = require('../controllers/inventoryController');
const { authenticateToken, requireTenantAdmin } = require('../middleware/authMiddleware');

router.use(authenticateToken, requireTenantAdmin);

router.get('/', inventoryController.getInventories);
router.get('/:id/mutations', inventoryController.getMutations);
router.post('/', inventoryController.createInventory);
router.put('/:id', inventoryController.updateInventory);
router.patch('/:id/adjust', inventoryController.adjustStock);
router.delete('/:id', inventoryController.deleteInventory);

module.exports = router;
