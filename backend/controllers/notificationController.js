/**
 * Controller Notifikasi
 */
const db = require('../config/database');

exports.getNotifications = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { status } = req.query;

        let sql = `SELECT n.*, o.kode_order, c.nama AS nama_pelanggan 
                   FROM notifications n 
                   LEFT JOIN orders o ON n.order_id = o.order_id 
                   LEFT JOIN customers c ON n.customer_id = c.customer_id 
                   WHERE n.tenant_id = ?`;
        const params = [tenantId];

        if (status === 'unread') {
            sql += ' AND n.status_baca = 0';
        } else if (status === 'read') {
            sql += ' AND n.status_baca = 1';
        }

        sql += ' ORDER BY n.notification_id DESC LIMIT 100';
        const [notifications] = await db.execute(sql, params);

        // Hitung unread count
        const [[{ unreadCount }]] = await db.execute(
            'SELECT COUNT(*) AS unreadCount FROM notifications WHERE tenant_id = ? AND status_baca = 0',
            [tenantId]
        );

        return res.json({
            success: true,
            data: {
                notifications,
                unreadCount
            }
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.markRead = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;

        await db.execute(
            'UPDATE notifications SET status_baca = 1 WHERE notification_id = ? AND tenant_id = ?',
            [id, tenantId]
        );

        return res.json({ success: true, message: 'Notifikasi ditandai sudah dibaca.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.markAllRead = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        await db.execute('UPDATE notifications SET status_baca = 1 WHERE tenant_id = ?', [tenantId]);
        return res.json({ success: true, message: 'Semua notifikasi telah ditandai sudah dibaca.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.deleteNotification = async (req, res) => {
    try {
        const tenantId = req.user.tenantId;
        const { id } = req.params;

        await db.execute('DELETE FROM notifications WHERE notification_id = ? AND tenant_id = ?', [id, tenantId]);
        return res.json({ success: true, message: 'Notifikasi berhasil dihapus.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

