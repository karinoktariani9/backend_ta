'use strict';
const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/authMiddleware');
const { listNotifications, unreadCount, markRead, markAllRead, deleteNotification } = require('../controllers/notificationController');

router.get('/',              authenticateToken, listNotifications);
router.get('/unread-count',  authenticateToken, unreadCount);       // ← baru, untuk badge navbar
router.post('/read-all',     authenticateToken, markAllRead);
router.post('/:id/read',     authenticateToken, markRead);
router.delete('/:id',        authenticateToken, deleteNotification);

module.exports = router;