const express = require('express');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const db = require('../database');
const { signToken } = require('../middleware/auth');

const router = express.Router();

const AVATAR_COLORS = [
    '#6c63ff', '#f72585', '#4cc9f0', '#4361ee', '#7209b7',
    '#f77f00', '#06d6a0', '#ef476f', '#118ab2', '#ffd166'
];

// POST /api/auth/register
router.post('/register', async (req, res) => {
    try {
        const { username, email, password } = req.body;
        if (!username || !email || !password) {
            return res.status(400).json({ error: 'All fields are required' });
        }
        if (password.length < 6) {
            return res.status(400).json({ error: 'Password must be at least 6 characters' });
        }

        const existing = await db.prepare('SELECT id FROM users WHERE email = ? OR username = ?').get(email, username);
        if (existing) {
            return res.status(409).json({ error: 'Email or username already taken' });
        }

        const passwordHash = await bcrypt.hash(password, 12);
        const avatarColor = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];

        const result = await db.prepare('INSERT INTO users (username, email, password_hash, avatar_color) VALUES (?, ?, ?, ?)').run(username, email, passwordHash, avatarColor);
        const id = result.insertId;

        const token = signToken({ id, username, email, avatarColor });
        res.status(201).json({ token, user: { id, username, email, avatarColor } });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required' });
        }

        const user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
        if (!user) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const valid = await bcrypt.compare(password, user.password_hash);
        if (!valid) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const token = signToken({ id: user.id, username: user.username, email: user.email, avatarColor: user.avatar_color });
        res.json({ token, user: { id: user.id, username: user.username, email: user.email, avatarColor: user.avatar_color } });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
