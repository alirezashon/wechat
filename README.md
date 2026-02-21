# WeChat - Real-time Chat Application

A real-time chat application built with React, Vite, Express, Socket.io, and in-memory SQLite.

## Features

- 🚀 Single package.json setup - runs both frontend and backend from one command
- 💬 Real-time messaging with Socket.io
- 🍪 User authentication with cookie storage
- 💾 In-memory SQLite database for message storage
- 🎨 Modern, responsive chat UI

## Architecture

- **Frontend**: React + Vite (runs on port 5173)
- **Backend**: Express + Socket.io (runs on port 3001)
- **Database**: In-memory SQLite (better-sqlite3)
- **Server**: Single `server.js` file that spawns both servers

## Installation

1. Install dependencies:
```bash
npm install
# or
yarn install
```

## Running the Application

Start both servers with a single command:

```bash
npm run dev
```

This will:
- Start the Express backend server on `http://localhost:3001`
- Start the Vite dev server on `http://localhost:5173`
- Initialize the in-memory SQLite database

## Usage

1. Open your browser to `http://localhost:5173`
2. Enter your username when prompted
3. Your user details will be stored in cookies
4. Start chatting! Messages are sent in real-time via WebSocket

## Project Structure

```
wechat/
├── server.js              # Main server file (runs both servers)
├── src/
│   ├── App.tsx          # Main React component
│   ├── components/
│   │   ├── UserForm.tsx # User login form
│   │   └── Chat.tsx     # Chat interface component
│   └── back-end/
│       ├── db.ts        # Database initialization
│       ├── db.js        # Database (compiled)
│       ├── socket.ts    # Socket.io handlers
│       └── socket.js    # Socket.io (compiled)
├── package.json
└── vite.config.ts       # Vite configuration with proxy
```

## API Endpoints

- `GET /api/user` - Get current user from cookies
- `POST /api/user` - Create new user and set cookies

## Socket.io Events

### Client → Server
- `send_message` - Send a new message

### Server → Client
- `recent_messages` - Receive recent messages on connection
- `new_message` - Receive a new message from any user
- `user_joined` - Notification when a user joins
- `user_left` - Notification when a user leaves
- `error` - Error messages

## Technologies

- **React 19** - UI framework
- **Vite** - Build tool and dev server
- **Express** - Backend server
- **Socket.io** - WebSocket communication
- **better-sqlite3** - In-memory SQLite database
- **TypeScript** - Type safety
- **cookie-parser** - Cookie handling

## Notes

- The database is in-memory, so all data is lost when the server restarts
- User information is stored in cookies (24-hour expiration)
- Messages are stored in the database and loaded on connection
