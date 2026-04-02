const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const cors = require('cors');

const db = require('./src/database');
const authRoutes = require('./src/routes/auth');
const eventRoutes = require('./src/routes/events');
const participantRoutes = require('./src/routes/participants');
const userRoutes = require('./src/routes/users');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: '*',
        methods: ['GET', 'POST', 'PUT', 'DELETE']
    }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Attach io to every request so routes can emit events
app.use((req, res, next) => {
    req.io = io;
    next();
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/participants', participantRoutes);
app.use('/api/users', userRoutes);

// Catch-all: Serve index.html for all non-API routes
app.use((req, res, next) => {
    // If it's a GET request and not an API call
    if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.includes('.')) {
        res.sendFile(path.join(__dirname, 'public', 'index.html'));
    } else {
        next();
    }
});

// Socket.io
io.on('connection', (socket) => {
    console.log(`Client connected: ${socket.id}`);

    socket.on('join-room', (userId) => {
        socket.join(`user-${userId}`);
        console.log(`User ${userId} joined their room`);
    });

    socket.on('disconnect', () => {
        console.log(`Client disconnected: ${socket.id}`);
    });
});

const PORT = process.env.PORT || 3000;

async function startServer() {
    try {
        await db.initDB();
        server.listen(PORT, () => {
            console.log(`\n🚀 EventSync server running at http://localhost:${PORT}\n`);
        });
    } catch (error) {
        console.error('Failed to start server due to DB connection error:', error);
    }
}

startServer();
