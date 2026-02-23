import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import cookieParser from 'cookie-parser';
import { initDatabase } from './src/back-end/db.ts';
import { setupSocketIO } from './src/back-end/socket.ts';
import crypto from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: "http://localhost:5173",
    methods: ["GET", "POST"],
    credentials: true
  }
});

const BACKEND_PORT = 3001;
const FRONTEND_PORT = 5173;

// Middleware
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "http://localhost:5173");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
  res.header("Access-Control-Allow-Credentials", "true");

  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }

  next();
});
app.use(express.json());
app.use(cookieParser());
app.use(express.static(join(__dirname, 'dist')));

// Initialize database
const db = initDatabase();

// API Routes
app.get('/api/user/:userId', (req, res) => {
  const { userId } = req.params;
  
  try {
    const user = db.prepare('SELECT id, username, created_at, last_seen FROM users WHERE id = ?')
      .get(userId) as { id: string; username: string; created_at: string; last_seen: string } | undefined;
    
    if (user) {
      res.json(user);
    } else {
      res.status(404).json({ error: 'User not found' });
    }
  } catch (error) {
    res.status(500).json({ error: 'Failed to get user' });
  }
});

// Helper function to hash password
function hashPassword(password: string): string {
  return crypto.createHash('sha256').update(password).digest('hex');
}

// Register endpoint
app.post('/api/register', (req, res) => {
  const { username, password } = req.body;

  if (!username || !username.trim()) {
    return res.status(400).json({ error: 'Username is required' });
  }

  if (!password || password.length < 3) {
    return res.status(400).json({ error: 'Password must be at least 3 characters' });
  }

  // Generate unique user ID
  const userId = `user_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  const timestamp = new Date().toISOString();
  const hashedPassword = hashPassword(password);

  // Store user in database
  try {
    // Check if username already exists
    const existingUser = db.prepare('SELECT id FROM users WHERE username = ?').get(username.trim());
    if (existingUser) {
      return res.status(400).json({ error: 'Username already taken' });
    }

    db.prepare('INSERT INTO users (id, username, password, created_at, last_seen) VALUES (?, ?, ?, ?, ?)')
      .run(userId, username.trim(), hashedPassword, timestamp, timestamp);

    // Set cookies
    res.cookie('chat_userId', userId, { 
      maxAge: 86400000 * 7, // 7 days
      httpOnly: false,
      sameSite: 'lax'
    });
    res.cookie('chat_username', username.trim(), { 
      maxAge: 86400000 * 7,
      httpOnly: false,
      sameSite: 'lax'
    });

    res.json({ userId, username: username.trim() });
  } catch (error: any) {
    console.error('Error creating user:', error);
    if (error.message && error.message.includes('UNIQUE constraint')) {
      return res.status(400).json({ error: 'Username already taken' });
    }
    res.status(500).json({ error: 'Failed to create user' });
  }
});

// Login endpoint
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;

  if (!username || !username.trim()) {
    return res.status(400).json({ error: 'Username is required' });
  }

  if (!password) {
    return res.status(400).json({ error: 'Password is required' });
  }

  try {
    const hashedPassword = hashPassword(password);
    const user = db.prepare('SELECT id, username FROM users WHERE username = ? AND password = ?')
      .get(username.trim(), hashedPassword) as { id: string; username: string } | undefined;

    if (!user) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    // Update last_seen
    db.prepare('UPDATE users SET last_seen = ? WHERE id = ?')
      .run(new Date().toISOString(), user.id);

    // Set cookies
    res.cookie('chat_userId', user.id, { 
      maxAge: 86400000 * 7, // 7 days
      httpOnly: false,
      sameSite: 'lax'
    });
    res.cookie('chat_username', user.username, { 
      maxAge: 86400000 * 7,
      httpOnly: false,
      sameSite: 'lax'
    });

    res.json({ userId: user.id, username: user.username });
  } catch (error) {
    console.error('Error logging in:', error);
    res.status(500).json({ error: 'Failed to login' });
  }
});

// Get current user from cookies
app.get('/api/user', (req, res) => {
  const userId = req.cookies.chat_userId;
  const username = req.cookies.chat_username;

  if (userId && username) {
    try {
      const user = db.prepare('SELECT id, username, last_seen FROM users WHERE id = ?')
        .get(userId) as { id: string; username: string; last_seen: string } | undefined;
      
      if (user) {
        res.json({ userId: user.id, username: user.username, last_seen: user.last_seen });
      } else {
        res.status(404).json({ error: 'User not found' });
      }
    } catch (error) {
      res.status(500).json({ error: 'Failed to get user' });
    }
  } else {
    res.status(401).json({ error: 'Not authenticated' });
  }
});

// Logout endpoint
app.post('/api/logout', (req, res) => {
  res.clearCookie('chat_userId');
  res.clearCookie('chat_username');
  res.json({ success: true });
});

app.get('/api/rooms', (req, res) => {
  try {
    const rooms = db.prepare(`
      SELECT id, name, type, created_by, created_at 
      FROM rooms 
      WHERE type = 'public'
      ORDER BY created_at DESC
    `).all();
    
    res.json(rooms);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get rooms' });
  }
});

app.get('/api/rooms/:userId', (req, res) => {
  const { userId } = req.params;
  
  try {
    const rooms = db.prepare(`
      SELECT r.id, r.name, r.type, r.created_at
      FROM rooms r
      INNER JOIN room_members rm ON r.id = rm.room_id
      WHERE rm.user_id = ?
      ORDER BY r.created_at DESC
    `).all(userId);
    
    res.json(rooms);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get user rooms' });
  }
});

app.get('/api/users', (req, res) => {
  try {
    const users = db.prepare(`
      SELECT id, username, created_at, last_seen 
      FROM users 
      ORDER BY username ASC
    `).all();
    
    res.json(users);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get users' });
  }
});

// Setup Socket.io
setupSocketIO(io, db);

// Start backend server
httpServer.listen(BACKEND_PORT, () => {
  console.log(`🚀 Backend server running on http://localhost:${BACKEND_PORT}`);
  console.log(`🔌 Socket.io server ready`);

  // Start Vite dev server
  console.log(`📦 Starting Vite dev server on http://localhost:${FRONTEND_PORT}...`);

  const vite = spawn('npx', ['vite', '--port', FRONTEND_PORT.toString()], {
    stdio: 'inherit',
    shell: true,
    cwd: __dirname
  });

  vite.on('error', (error) => {
    console.error('Failed to start Vite:', error);
  });

  vite.on('exit', (code) => {
    console.log(`Vite process exited with code ${code}`);
  });

  // Graceful shutdown
  process.on('SIGINT', () => {
    console.log('\n🛑 Shutting down servers...');
    vite.kill();
    httpServer.close(() => {
      console.log('✅ Servers closed');
      process.exit(0);
    });
  });
});
