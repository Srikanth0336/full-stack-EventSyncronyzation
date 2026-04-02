const express = require('express');
const db = require('../database');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

// GET /api/users/search?q=query - Search users to invite
router.get('/search', authMiddleware, async (req, res) => {
    try {
        const { q, eventId } = req.query;
        if (!q || q.length < 1) return res.json([]);

        let users;
        if (eventId) {
            // Exclude already-invited users and the creator
            users = await db.prepare(`
        SELECT id, username, email, avatar_color FROM users
        WHERE (username LIKE ? OR email LIKE ?)
          AND id != ?
          AND id NOT IN (SELECT user_id FROM participants WHERE event_id = ?)
        LIMIT 10
      `).all(`%${q}%`, `%${q}%`, req.user.id, eventId);
        } else {
            users = await db.prepare(`
        SELECT id, username, email, avatar_color FROM users
        WHERE (username LIKE ? OR email LIKE ?) AND id != ?
        LIMIT 10
      `).all(`%${q}%`, `%${q}%`, req.user.id);
        }

        res.json(users);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// GET /api/users/me - Get current user profile
router.get('/me', authMiddleware, async (req, res) => {
    try {
        const user = await db.prepare('SELECT id, username, email, avatar_color, created_at FROM users WHERE id = ?').get(req.user.id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        res.json(user);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// GET /api/users - Get all users (for admin/search purposes)
router.get('/', authMiddleware, async (req, res) => {
    try {
        const users = await db.prepare('SELECT id, username, email, avatar_color FROM users WHERE id != ? ORDER BY username ASC').all(req.user.id);
        res.json(users);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
