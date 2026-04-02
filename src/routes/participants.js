const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../database');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

// POST /api/participants/invite - Invite a user to an event
router.post('/invite', authMiddleware, async (req, res) => {
    try {
        const { eventId, userId } = req.body;
        if (!eventId || !userId) return res.status(400).json({ error: 'eventId and userId are required' });

        const event = await db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
        if (!event) return res.status(404).json({ error: 'Event not found' });
        if (event.created_by !== req.user.id) return res.status(403).json({ error: 'Only the event creator can invite participants' });

        const userExists = await db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
        if (!userExists) return res.status(404).json({ error: 'User not found' });

        // Check if already invited
        const existing = await db.prepare('SELECT id FROM participants WHERE event_id = ? AND user_id = ?').get(eventId, userId);
        if (existing) return res.status(409).json({ error: 'User already invited' });

        const result = await db.prepare('INSERT INTO participants (event_id, user_id, status) VALUES (?, ?, ?)').run(eventId, userId, 'pending');
        const id = result.insertId;

        const participant = await db.prepare(`
      SELECT p.*, u.username, u.email, u.avatar_color
      FROM participants p JOIN users u ON p.user_id = u.id
      WHERE p.id = ?
    `).get(id);

        // Emit to all clients
        req.io.emit('participant:invited', { eventId, participant });
        // Notify the invited user specifically
        req.io.to(`user-${userId}`).emit('invitation:received', { event, participant });

        res.status(201).json(participant);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// PUT /api/participants/:id/status - Update status (accept/reject)
router.put('/:id/status', authMiddleware, async (req, res) => {
    try {
        const { status } = req.body;
        if (!['accepted', 'rejected', 'pending'].includes(status)) {
            return res.status(400).json({ error: 'Status must be accepted, rejected, or pending' });
        }

        const participant = await db.prepare('SELECT * FROM participants WHERE id = ?').get(req.params.id);
        if (!participant) return res.status(404).json({ error: 'Participant record not found' });
        if (participant.user_id !== req.user.id) return res.status(403).json({ error: 'Forbidden' });

        await db.prepare('UPDATE participants SET status = ?, responded_at = CURRENT_TIMESTAMP WHERE id = ?').run(status, req.params.id);

        const updated = await db.prepare(`
      SELECT p.*, u.username, u.email, u.avatar_color
      FROM participants p JOIN users u ON p.user_id = u.id
      WHERE p.id = ?
    `).get(req.params.id);

        req.io.emit('participant:statusUpdated', { eventId: participant.event_id, participant: updated });

        res.json(updated);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// DELETE /api/participants/:id - Remove participant
router.delete('/:id', authMiddleware, async (req, res) => {
    try {
        const participant = await db.prepare('SELECT * FROM participants WHERE id = ?').get(req.params.id);
        if (!participant) return res.status(404).json({ error: 'Not found' });

        const event = await db.prepare('SELECT * FROM events WHERE id = ?').get(participant.event_id);
        const isCreator = event && event.created_by === req.user.id;
        const isSelf = participant.user_id === req.user.id;

        if (!isCreator && !isSelf) return res.status(403).json({ error: 'Forbidden' });

        await db.prepare('DELETE FROM participants WHERE id = ?').run(req.params.id);
        req.io.emit('participant:removed', { eventId: participant.event_id, participantId: req.params.id, userId: participant.user_id });

        res.json({ message: 'Participant removed' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
