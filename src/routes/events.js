const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../database');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

// GET /api/events - Get all events for current user (created + invited)
router.get('/', authMiddleware, async (req, res) => {
    try {
        const userId = req.user.id;
        const events = await db.prepare(`
      SELECT e.*, u.username as creator_name, u.avatar_color as creator_color,
        (SELECT COUNT(*) FROM participants WHERE event_id = e.id) as participant_count,
        (SELECT COUNT(*) FROM participants WHERE event_id = e.id AND status = 'accepted') as accepted_count,
        p.status as my_status
      FROM events e
      LEFT JOIN users u ON e.created_by = u.id
      LEFT JOIN participants p ON p.event_id = e.id AND p.user_id = ?
      WHERE e.created_by = ? OR p.user_id = ?
      ORDER BY e.date ASC, e.time ASC
    `).all(userId, userId, userId);
        res.json(events);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// GET /api/events/:id - Get specific event details
router.get('/:id', authMiddleware, async (req, res) => {
    try {
        const event = await db.prepare(`
      SELECT e.*, u.username as creator_name, u.avatar_color as creator_color
      FROM events e
      LEFT JOIN users u ON e.created_by = u.id
      WHERE e.id = ?
    `).get(req.params.id);

        if (!event) return res.status(404).json({ error: 'Event not found' });

        const participants = await db.prepare(`
      SELECT p.*, u.username, u.email, u.avatar_color
      FROM participants p
      JOIN users u ON p.user_id = u.id
      WHERE p.event_id = ?
      ORDER BY p.invited_at ASC
    `).all(req.params.id);

        res.json({ ...event, participants });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/events - Create a new event
router.post('/', authMiddleware, async (req, res) => {
    try {
        const { title, description, date, time, location, category } = req.body;
        if (!title || !date || !time) {
            return res.status(400).json({ error: 'Title, date, and time are required' });
        }

        const result = await db.prepare('INSERT INTO events (title, description, date, time, location, category, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)').run(title, description || '', date, time, location || '', category || 'general', req.user.id);
        const id = result.insertId;

        const event = await db.prepare(`
      SELECT e.*, u.username as creator_name, u.avatar_color as creator_color, 0 as participant_count, 0 as accepted_count, NULL as my_status
      FROM events e LEFT JOIN users u ON e.created_by = u.id WHERE e.id = ?
    `).get(id);

        // Broadcast to all connected clients
        req.io.emit('event:created', event);

        res.status(201).json(event);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// PUT /api/events/:id - Update event
router.put('/:id', authMiddleware, async (req, res) => {
    try {
        const event = await db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
        if (!event) return res.status(404).json({ error: 'Event not found' });
        if (event.created_by !== req.user.id) return res.status(403).json({ error: 'Forbidden' });

        const { title, description, date, time, location, category } = req.body;
        await db.prepare('UPDATE events SET title=?, description=?, date=?, time=?, location=?, category=? WHERE id=?').run(
            title || event.title, description ?? event.description, date || event.date,
            time || event.time, location ?? event.location, category || event.category, event.id
        );

        const updated = await db.prepare(`
      SELECT e.*, u.username as creator_name, u.avatar_color as creator_color,
        (SELECT COUNT(*) FROM participants WHERE event_id = e.id) as participant_count,
        (SELECT COUNT(*) FROM participants WHERE event_id = e.id AND status = 'accepted') as accepted_count
      FROM events e LEFT JOIN users u ON e.created_by = u.id WHERE e.id = ?
    `).get(event.id);

        req.io.emit('event:updated', updated);
        res.json(updated);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// DELETE /api/events/:id - Delete event
router.delete('/:id', authMiddleware, async (req, res) => {
    try {
        const event = await db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
        if (!event) return res.status(404).json({ error: 'Event not found' });
        if (event.created_by !== req.user.id) return res.status(403).json({ error: 'Forbidden' });

        await db.prepare('DELETE FROM events WHERE id = ?').run(req.params.id);
        req.io.emit('event:deleted', { id: req.params.id });
        res.json({ message: 'Event deleted' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
