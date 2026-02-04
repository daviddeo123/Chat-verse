// ChatVerse - Main JavaScript
// ==========================================

class ChatVerse {
    constructor() {
        this.socket = null;
        this.currentUser = null;
        this.currentRoom = 'General';
        this.isTyping = false;
        this.typingTimeout = null;

        this.init();
    }

    init() {
        this.checkAuth();
        this.bindEvents();
    }

    // ==========================================
    // Authentication Methods
    // ==========================================

    checkAuth() {
        const token = localStorage.getItem('chatverse_token');
        const user = localStorage.getItem('chatverse_user');

        if (token && user) {
            this.currentUser = JSON.parse(user);
            this.showChatInterface();
            this.connectSocket();
        } else {
            this.showAuthInterface();
        }
    }

    async register(username, password) {
        try {
            const response = await fetch('/api/register', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ username, password })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'Registration failed');
            }

            localStorage.setItem('chatverse_token', data.token);
            localStorage.setItem('chatverse_user', JSON.stringify(data.user));

            this.currentUser = data.user;
            this.showToast('Account created successfully! Welcome to ChatVerse!', 'success');
            this.showChatInterface();
            this.connectSocket();

        } catch (error) {
            this.showToast(error.message, 'error');
        }
    }

    async login(username, password) {
        try {
            const response = await fetch('/api/login', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ username, password })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'Login failed');
            }

            localStorage.setItem('chatverse_token', data.token);
            localStorage.setItem('chatverse_user', JSON.stringify(data.user));

            this.currentUser = data.user;
            this.showToast('Welcome back!', 'success');
            this.showChatInterface();
            this.connectSocket();

        } catch (error) {
            this.showToast(error.message, 'error');
        }
    }

    logout() {
        if (this.socket) {
            this.socket.disconnect();
        }

        localStorage.removeItem('chatverse_token');
        localStorage.removeItem('chatverse_user');

        this.currentUser = null;
        this.currentRoom = 'General';

        this.showAuthInterface();
        this.showToast('You have been logged out', 'success');
    }

    showAuthInterface() {
        document.getElementById('auth-section').classList.remove('hidden');
        document.getElementById('chat-section').classList.add('hidden');
    }

    showChatInterface() {
        document.getElementById('auth-section').classList.add('hidden');
        document.getElementById('chat-section').classList.remove('hidden');

        // Update user info
        document.getElementById('user-avatar').src = this.currentUser.avatar;
        document.getElementById('current-username').textContent = this.currentUser.username;
        document.getElementById('mobile-user-avatar').src = this.currentUser.avatar;

        // Load rooms
        this.loadRooms();
    }

    // ==========================================
    // Socket Connection
    // ==========================================

    connectSocket() {
        this.socket = io();

        this.socket.on('connect', () => {
            console.log('Connected to server');
            this.socket.emit('join', {
                username: this.currentUser.username,
                room: this.currentRoom
            });
        });

        this.socket.on('message', (message) => {
            this.displayMessage(message);
            this.scrollToBottom();
        });

        this.socket.on('chatHistory', (messages) => {
            const chatContainer = document.getElementById('chat-messages');
            chatContainer.innerHTML = '';

            messages.forEach(message => {
                this.displayMessage(message, false);
            });

            this.scrollToBottom();
        });

        this.socket.on('roomUsers', ({ room, users }) => {
            this.updateOnlineUsers(users);
            document.getElementById('user-count').textContent = `${users.length} users online`;
        });

        this.socket.on('typing', ({ username }) => {
            this.showTypingIndicator(username);
        });

        this.socket.on('disconnect', () => {
            console.log('Disconnected from server');
        });
    }

    // ==========================================
    // Room Management
    // ==========================================

    async loadRooms() {
        try {
            const response = await fetch('/api/rooms');
            const rooms = await response.json();

            const roomList = document.getElementById('room-list');
            roomList.innerHTML = '';

            const roomIcons = {
                'General': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
                'Gaming': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
                'Music': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
                'Movies': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="2" y1="7" x2="7" y2="7"/><line x1="2" y1="17" x2="7" y2="17"/><line x1="17" y1="17" x2="22" y2="17"/><line x1="17" y1="7" x2="22" y2="7"/></svg>',
                'Random': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>'
            };

            rooms.forEach(room => {
                const roomItem = document.createElement('div');
                roomItem.className = `room-item ${room === this.currentRoom ? 'active' : ''}`;
                roomItem.dataset.room = room;
                roomItem.innerHTML = `
                    <span class="room-icon">${roomIcons[room] || roomIcons['General']}</span>
                    <span class="room-name">${room}</span>
                `;

                roomItem.addEventListener('click', () => {
                    if (room !== this.currentRoom) {
                        this.switchRoom(room);
                    }
                });

                roomList.appendChild(roomItem);
            });

        } catch (error) {
            console.error('Failed to load rooms:', error);
        }
    }

    switchRoom(newRoom) {
        // Clear current room's messages visually
        const chatContainer = document.getElementById('chat-messages');
        chatContainer.innerHTML = '';

        // Notify server
        this.socket.emit('leaveRoom', {
            username: this.currentUser.username,
            room: this.currentRoom,
            newRoom: newRoom
        });

        this.currentRoom = newRoom;

        // Update UI
        document.getElementById('current-room').textContent = newRoom;
        document.getElementById('mobile-room-name').textContent = newRoom;

        // Update active room in sidebar
        document.querySelectorAll('.room-item').forEach(item => {
            item.classList.toggle('active', item.dataset.room === newRoom);
        });
    }

    // ==========================================
    // Message Display
    // ==========================================

    displayMessage(message, animate = true) {
        const chatContainer = document.getElementById('chat-messages');
        const isOutgoing = message.username === this.currentUser.username;
        const isSystem = message.isBot;

        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${isOutgoing ? 'outgoing' : ''} ${isSystem ? 'system' : ''}`;
        messageDiv.style.animation = animate ? 'messageSlide 0.3s ease' : 'none';

        if (isSystem) {
            messageDiv.innerHTML = `
                <div class="message-content">
                    <div class="message-bubble">${message.text}</div>
                </div>
            `;
        } else {
            messageDiv.innerHTML = `
                <img src="https://api.dicebear.com/7.x/avataaars/svg?seed=${message.username}"
                     alt="${message.username}"
                     class="avatar-small">
                <div class="message-content">
                    <div class="message-header">
                        <span class="message-username">${message.username}</span>
                        <span class="message-time">${message.time}</span>
                    </div>
                    <div class="message-bubble">${this.formatMessage(message.text)}</div>
                </div>
            `;
        }

        chatContainer.appendChild(messageDiv);
    }

    formatMessage(text) {
        // Convert URLs to links
        const urlRegex = /(https?:\/\/[^\s]+)/g;
        text = text.replace(urlRegex, '<a href="$1" target="_blank" rel="noopener noreferrer" style="color: inherit; text-decoration: underline;">$1</a>');

        // Convert emoji shortcodes to actual emojis
        const emojiMap = {
            ':)': '😊',
            ':-)': '😊',
            ':(': '😔',
            ':-(': '😔',
            ':D': '😃',
            ':-D': '😃',
            ':P': '😜',
            ':-P': '😜',
            '<3': '❤️',
            ';-)': '😉',
            ';)': '😉',
            ':O': '😮',
            ':-O': '😮',
            ':|': '😐',
            ':-|': '😐'
        };

        Object.keys(emojiMap).forEach(code => {
            const emoji = emojiMap[code];
            const regex = new RegExp(this.escapeRegex(code), 'g');
            text = text.replace(regex, emoji);
        });

        return text;
    }

    escapeRegex(string) {
        return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    scrollToBottom() {
        const chatContainer = document.getElementById('chat-messages');
        chatContainer.scrollTop = chatContainer.scrollHeight;
    }

    showTypingIndicator(username) {
        const indicator = document.getElementById('typing-indicator');

        if (username !== this.currentUser.username) {
            indicator.textContent = `${username} is typing...`;
            indicator.style.display = 'block';

            clearTimeout(this.typingTimeout);
            this.typingTimeout = setTimeout(() => {
                indicator.style.display = 'none';
            }, 2000);
        }
    }

    // ==========================================
    // User Management
    // ==========================================

    updateOnlineUsers(users) {
        const userList = document.getElementById('online-users');
        userList.innerHTML = '';

        if (users.length === 0) {
            userList.innerHTML = '<p style="color: var(--text-muted); font-size: 0.9rem; padding: 8px;">No users online</p>';
            return;
        }

        users.forEach(user => {
            const userDiv = document.createElement('div');
            userDiv.className = 'online-user';
            userDiv.innerHTML = `
                <img src="https://api.dicebear.com/7.x/avataaars/svg?seed=${user.username}"
                     alt="${user.username}"
                     class="avatar-small">
                <span class="username">${user.username}</span>
            `;
            userList.appendChild(userDiv);
        });
    }

    // ==========================================
    // Contact Form
    // ==========================================

    async submitContactForm(formData) {
        try {
            const response = await fetch('/api/contact', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(formData)
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'Failed to send message');
            }

            this.showToast('Message sent successfully! We\'ll get back to you soon.', 'success');
            document.getElementById('contact-form').reset();

        } catch (error) {
            this.showToast(error.message, 'error');
        }
    }

    // ==========================================
    // Event Binding
    // ==========================================

    bindEvents() {
        // Tab switching
        const tabBtns = document.querySelectorAll('.tab-btn');
        const authForms = document.querySelectorAll('.auth-form');

        tabBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const tab = btn.dataset.tab;

                tabBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');

                authForms.forEach(form => {
                    form.classList.toggle('active', form.id === `${tab}-form`);
                });
            });
        });

        // Login form
        document.getElementById('login-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const username = document.getElementById('login-username').value.trim();
            const password = document.getElementById('login-password').value;

            if (username && password) {
                this.login(username, password);
            }
        });

        // Register form
        document.getElementById('register-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const username = document.getElementById('register-username').value.trim();
            const password = document.getElementById('register-password').value;
            const confirm = document.getElementById('register-confirm').value;

            if (password !== confirm) {
                this.showToast('Passwords do not match', 'error');
                return;
            }

            if (username && password) {
                this.register(username, password);
            }
        });

        // Chat form
        const chatForm = document.getElementById('chat-form');
        const messageInput = document.getElementById('message-input');

        chatForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const message = messageInput.value.trim();

            if (message && this.socket) {
                this.socket.emit('chatMessage', {
                    username: this.currentUser.username,
                    room: this.currentRoom,
                    message: message
                });

                messageInput.value = '';
            }
        });

        // Typing indicator
        messageInput.addEventListener('input', () => {
            if (this.socket && this.currentRoom) {
                this.socket.emit('typing', {
                    username: this.currentUser.username,
                    room: this.currentRoom
                });
            }
        });

        // Logout button
        document.getElementById('logout-btn').addEventListener('click', () => {
            this.logout();
        });

        // Contact button
        document.getElementById('contact-btn').addEventListener('click', () => {
            document.getElementById('contact-modal').classList.add('active');
        });

        // Contact form submission
        document.getElementById('contact-form').addEventListener('submit', (e) => {
            e.preventDefault();

            const formData = {
                name: document.getElementById('contact-name').value.trim(),
                email: document.getElementById('contact-email').value.trim(),
                subject: document.getElementById('contact-subject').value.trim(),
                message: document.getElementById('contact-message').value.trim()
            };

            this.submitContactForm(formData);
            document.getElementById('contact-modal').classList.remove('active');
        });

        // Modal close
        document.getElementById('modal-close').addEventListener('click', () => {
            document.getElementById('contact-modal').classList.remove('active');
        });

        document.querySelector('.modal-overlay').addEventListener('click', () => {
            document.getElementById('contact-modal').classList.remove('active');
        });

        // Mobile menu toggle
        document.getElementById('menu-toggle').addEventListener('click', () => {
            document.getElementById('sidebar').classList.toggle('active');

            // Add overlay if not exists
            if (!document.querySelector('.sidebar-overlay')) {
                const overlay = document.createElement('div');
                overlay.className = 'sidebar-overlay';
                document.body.appendChild(overlay);

                overlay.addEventListener('click', () => {
                    document.getElementById('sidebar').classList.remove('active');
                    overlay.classList.remove('active');
                });
            }

            document.querySelector('.sidebar-overlay').classList.toggle('active');
        });

        // Close sidebar when clicking room item on mobile
        document.querySelectorAll('.room-item').forEach(item => {
            item.addEventListener('click', () => {
                if (window.innerWidth <= 768) {
                    document.getElementById('sidebar').classList.remove('active');
                    document.querySelector('.sidebar-overlay')?.classList.remove('active');
                }
            });
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                document.getElementById('contact-modal').classList.remove('active');
            }
        });
    }

    // ==========================================
    // Utility Methods
    // ==========================================

    showToast(message, type = 'info') {
        const toast = document.getElementById('toast');
        toast.textContent = message;
        toast.className = `toast show ${type}`;

        setTimeout(() => {
            toast.classList.remove('show');
        }, 3000);
    }
}

// Initialize the application
document.addEventListener('DOMContentLoaded', () => {
    window.chatVerse = new ChatVerse();
});
