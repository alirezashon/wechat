import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cookieParser from 'cookie-parser';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { initDatabase } from './src/back-end/db.js';
import { setupSocketIO } from './src/back-end/socket.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: "http://localhost:5173",
    methods: ["GET", "POST"]
  }
});

const BACKEND_PORT = 3001;
const FRONTEND_PORT = 5173;

// Middleware
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "http://localhost:5173");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept");
  res.header("Access-Control-Allow-Credentials", "true");

  // پاسخ به preflight request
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
app.get('/api/user', (req, res) => {
  const username = req.cookies.username;
  const userId = req.cookies.userId;

  if (username && userId) {
    res.json({ username, userId });
  } else {
    res.status(404).json({ error: 'User not found' });
  }
});

app.post('/api/user', (req, res) => {
  const { username } = req.body;

  if (!username) {
    return res.status(400).json({ error: 'Username is required' });
  }

  // Generate user ID
  const userId = `user_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

  // Store user in database
  try {
    const stmt = db.prepare('INSERT INTO users (id, username, created_at) VALUES (?, ?, ?)');
    stmt.run(userId, username, new Date().toISOString());

    // Set cookies
    res.cookie('username', username, { maxAge: 86400000, httpOnly: false });
    res.cookie('userId', userId, { maxAge: 86400000, httpOnly: false });

    res.json({ username, userId });
  } catch (error) {
    res.status(500).json({ error: 'Failed to create user' });
  }
});

// Setup Socket.io
setupSocketIO(io, db);

// Start backend server
httpServer.listen(BACKEND_PORT, () => {
  console.log(` Backend server running on http://localhost:${BACKEND_PORT}`);
  console.log(` Socket.io server ready`);

  // Start Vite dev server
  console.log(` Starting Vite dev server on http://localhost:${FRONTEND_PORT}...`);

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
    console.log('\n Shutting down servers...');
    vite.kill();
    httpServer.close(() => {
      console.log(' Servers closed');
      process.exit(0);
    });
  });
});
