const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const JWT_SECRET = 'chatverse-secret-key-2024';

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// In-memory data stores (replace with database in production)
const users = new Map();
const messages = new Map();
const onlineUsers = new Map();

const defaultRooms = ['General', 'Gaming', 'Music', 'Movies', 'Random'];

// Initialize messages for each room
defaultRooms.forEach(room => messages.set(room, []));

// Authentication middleware
function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ error: 'Access denied. No token provided.' });
    }

    try {
        const verified = jwt.verify(token, JWT_SECRET);
        req.user = verified;
        next();
    } catch (err) {
        res.status(403).json({ error: 'Invalid token.' });
    }
}

// Routes
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Contact form endpoint
app.post('/api/contact', (req, res) => {
    const { name, email, subject, message } = req.body;

    if (!name || !email || !subject || !message) {
        return res.status(400).json({ error: 'All fields are required.' });
    }

    // In production, send email or save to database
    console.log('Contact form submission:', { name, email, subject, message });

    res.json({ success: true, message: 'Message sent successfully!' });
});

// Auth routes
app.post('/api/register', async (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password are required.' });
    }

    if (username.length < 3) {
        return res.status(400).json({ error: 'Username must be at least 3 characters.' });
    }

    if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    // Check if user exists
    for (const [id, user] of users) {
        if (user.username.toLowerCase() === username.toLowerCase()) {
            return res.status(400).json({ error: 'Username already exists.' });
        }
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);
    const userId = uuidv4();

    const user = {
        id: userId,
        username: username,
        password: hashedPassword,
        avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${username}`,
        createdAt: new Date()
    };

    users.set(userId, user);

    // Generate token
    const token = jwt.sign({ id: userId, username: username }, JWT_SECRET, { expiresIn: '24h' });

    res.json({
        success: true,
        token,
        user: { id: userId, username: username, avatar: user.avatar }
    });
});

app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password are required.' });
    }

    // Find user
    let foundUser = null;
    for (const [id, user] of users) {
        if (user.username.toLowerCase() === username.toLowerCase()) {
            foundUser = user;
            break;
        }
    }

    if (!foundUser) {
        return res.status(400).json({ error: 'Invalid username or password.' });
    }

    // Check password
    const validPassword = await bcrypt.compare(password, foundUser.password);
    if (!validPassword) {
        return res.status(400).json({ error: 'Invalid username or password.' });
    }

    // Generate token
    const token = jwt.sign({ id: foundUser.id, username: foundUser.username }, JWT_SECRET, { expiresIn: '24h' });

    res.json({
        success: true,
        token,
        user: { id: foundUser.id, username: foundUser.username, avatar: foundUser.avatar }
    });
});

// Get rooms
app.get('/api/rooms', (req, res) => {
    res.json(defaultRooms);
});

// Socket.io connection handling
io.on('connection', (socket) => {
    console.log('New client connected:', socket.id);

    // User joins chat
    socket.on('join', ({ username, room }) => {
        const user = { id: socket.id, username, room };
        socket.join(room);

        // Add to online users
        onlineUsers.set(socket.id, user);

        // Welcome current user
        socket.emit('message', formatMessage('ChatBot', `Welcome to #${room}, ${username}! Enjoy your stay.`));

        // Broadcast to others
        socket.to(room).emit('message', formatMessage('ChatBot', `${username} has joined the chat.`));

        // Update user list
        io.to(room).emit('roomUsers', {
            room,
            users: getRoomUsers(room)
        });

        // Send chat history
        const roomMessages = messages.get(room) || [];
        socket.emit('chatHistory', roomMessages);
    });

    // Listen for chat messages
    socket.on('chatMessage', ({ username, room, message }) => {
        const formattedMessage = formatMessage(username, message);
        const roomMessages = messages.get(room) || [];
        roomMessages.push(formattedMessage);
        messages.set(room, roomMessages);

        // Keep only last 100 messages per room
        if (roomMessages.length > 100) {
            roomMessages.shift();
        }

        io.to(room).emit('message', formattedMessage);
    });

    // Handle typing indicator
    socket.on('typing', ({ username, room }) => {
        socket.to(room).emit('typing', { username });
    });

    // User disconnects
    socket.on('disconnect', () => {
        const user = onlineUsers.get(socket.id);

        if (user) {
            const { username, room } = user;

            // Remove from online users
            onlineUsers.delete(socket.id);

            // Notify others
            io.to(room).emit('message', formatMessage('ChatBot', `${username} has left the chat.`));

            // Update user list
            io.to(room).emit('roomUsers', {
                room,
                users: getRoomUsers(room)
            });
        }

        console.log('Client disconnected:', socket.id);
    });

    // User leaves room
    socket.on('leaveRoom', ({ username, room, newRoom }) => {
        socket.leave(room);

        io.to(room).emit('message', formatMessage('ChatBot', `${username} has moved to #${newRoom}.`));

        socket.join(newRoom);
        const user = { id: socket.id, username, room: newRoom };
        onlineUsers.set(socket.id, user);

        socket.emit('message', formatMessage('ChatBot', `Welcome to #${newRoom}, ${username}!`));
        socket.to(newRoom).emit('message', formatMessage('ChatBot', `${username} has joined the chat.`));

        io.to(newRoom).emit('roomUsers', {
            room: newRoom,
            users: getRoomUsers(newRoom)
        });

        // Send chat history for new room
        const roomMessages = messages.get(newRoom) || [];
        socket.emit('chatHistory', roomMessages);
    });
});

// Helper functions
function formatMessage(username, text) {
    return {
        id: uuidv4(),
        username,
        text,
        time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
        isBot: username === 'ChatBot'
    };
}

function getRoomUsers(room) {
    const usersInRoom = [];
    for (const [socketId, user] of onlineUsers) {
        if (user.room === room) {
            usersInRoom.push({
                id: socketId,
                username: user.username,
                avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${user.username}`
            });
        }
    }
    return usersInRoom;
}

// Start server
server.listen(PORT, () => {
    console.log(`ChatVerse server running on port ${PORT}`);
});
