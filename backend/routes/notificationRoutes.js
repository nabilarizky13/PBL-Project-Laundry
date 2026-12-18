const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notificationController');
const { authenticateToken, requireTenantAccess } = require('../middleware/authMiddleware');

router.use(authenticateToken, requireTenantAccess);

router.get('/', notificationController.getNotifications);
router.patch('/mark-all-read', notificationController.markAllRead);
router.patch('/:id/read', notificationController.markRead);
router.delete('/:id', notificationController.deleteNotification);

module.exports = router;

