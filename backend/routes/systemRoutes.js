const express = require('express');
const router = express.Router();
const systemController = require('../controllers/systemController');
const { authenticateToken, requireSuperAdmin } = require('../middleware/authMiddleware');

// Endpoint publik untuk monitoring & dokumentasi API
router.get('/health', systemController.getHealth);
router.get('/docs', systemController.getApiDocs);

// Endpoint terautentikasi (API Key & Asisten AI)
router.get('/api-keys', authenticateToken, systemController.getApiKeys);
router.post('/api-keys', authenticateToken, systemController.createApiKey);
router.delete('/api-keys/:id', authenticateToken, systemController.revokeApiKey);

router.post('/ai-ask', authenticateToken, systemController.askAssistant);
router.get('/ai-history', authenticateToken, systemController.getAiHistory);

// Khusus Super Admin: Audit Logs & Verifikasi Rantai Hash
router.get('/audit-logs', authenticateToken, requireSuperAdmin, systemController.getAuditLogs);
router.get('/audit-verify', authenticateToken, requireSuperAdmin, systemController.verifyAuditChain);

module.exports = router;
