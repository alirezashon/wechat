import { Server, Socket } from 'socket.io';
import Database from 'better-sqlite3';

interface User {
  id: string;
  username: string;
  online?: boolean;
}

interface Message {
  id: number;
  userId: string;
  username: string;
  message: string;
  roomId?: string;
  timestamp: string;
}

interface Room {
  id: string;
  name: string;
  type: string;
}

// Store active connections: socketId -> userId
const activeConnections = new Map<string, string>();
// Store user rooms: userId -> Set<roomId>
const userRooms = new Map<string, Set<string>>();

export function setupSocketIO(io: Server, db: Database.Database) {
  io.on('connection', (socket: Socket) => {
    console.log(`✅ User connected: ${socket.id}`);
    
    // Get user info from handshake
    const userId = socket.handshake.query.userId as string;
    const username = socket.handshake.query.username as string;
    const roomId = (socket.handshake.query.roomId as string) || 'general';
    
    if (!userId || !username) {
      socket.emit('error', { message: 'User information missing' });
      socket.disconnect();
      return;
    }
    
    // Ensure user exists in database (create or update)
    try {
      const userExists = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
      if (!userExists) {
        db.prepare('INSERT INTO users (id, username, created_at, last_seen) VALUES (?, ?, ?, ?)')
          .run(userId, username, new Date().toISOString(), new Date().toISOString());
      } else {
        // Update last_seen
        db.prepare('UPDATE users SET last_seen = ? WHERE id = ?')
          .run(new Date().toISOString(), userId);
      }
    } catch (error) {
      console.error('Error creating/updating user:', error);
      socket.emit('error', { message: 'Failed to initialize user' });
      socket.disconnect();
      return;
    }
    
    // Store connection
    activeConnections.set(socket.id, userId);
    
    // Initialize user rooms set
    if (!userRooms.has(userId)) {
      userRooms.set(userId, new Set());
    }
    
    // Join user to their own room (for private messages)
    socket.join(userId);
    
    // Join default room - ensure room exists first
    const roomExists = db.prepare('SELECT id FROM rooms WHERE id = ?').get(roomId);
    if (!roomExists) {
      // Create general room if it doesn't exist
      const systemUserId = 'system';
      const systemUser = db.prepare('SELECT id FROM users WHERE id = ?').get(systemUserId);
      if (!systemUser) {
        // Create system user with a default password hash
        const systemPasswordHash = 'system_password_hash_' + systemUserId;
        db.prepare('INSERT OR IGNORE INTO users (id, username, password, created_at, last_seen) VALUES (?, ?, ?, ?, ?)')
          .run(systemUserId, 'System', systemPasswordHash, new Date().toISOString(), new Date().toISOString());
      }
      
      // Verify system user exists before creating room
      const verifiedSystemUser = db.prepare('SELECT id FROM users WHERE id = ?').get(systemUserId);
      if (verifiedSystemUser) {
        try {
          db.prepare(`
            INSERT INTO rooms (id, name, type, created_by, created_at) 
            VALUES (?, ?, ?, ?, ?)
          `).run('general', 'General', 'public', systemUserId, new Date().toISOString());
        } catch (error: any) {
          console.error('Error creating general room:', error);
        }
      }
    }
    
    socket.join(roomId);
    userRooms.get(userId)!.add(roomId);
    
    // Ensure user is a member of the room in database
    // First verify both room and user exist
    const verifiedRoom = db.prepare('SELECT id FROM rooms WHERE id = ?').get(roomId);
    const verifiedUser = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
    
    if (verifiedRoom && verifiedUser) {
      const roomMemberCheck = db.prepare('SELECT room_id FROM room_members WHERE room_id = ? AND user_id = ?')
        .get(roomId, userId);
      if (!roomMemberCheck) {
        try {
          db.prepare('INSERT INTO room_members (room_id, user_id, joined_at) VALUES (?, ?, ?)')
            .run(roomId, userId, new Date().toISOString());
        } catch (error: any) {
          console.error('Error adding user to room:', error);
        }
      }
    } else {
      console.warn(`Cannot add user ${userId} to room ${roomId}: room or user does not exist`);
    }
    
    // Get online users
    const onlineUserIds = new Set(activeConnections.values());
    const onlineUsers: User[] = db.prepare(`
      SELECT id, username FROM users WHERE id IN (${Array.from(onlineUserIds).map(() => '?').join(',')})
    `).all(...Array.from(onlineUserIds)) as User[];
    
    // Broadcast user joined
    socket.broadcast.emit('user_joined', {
      userId,
      username,
      timestamp: new Date().toISOString()
    });
    
    // Send online users list to the new user
    socket.emit('online_users', onlineUsers.map(u => ({ ...u, online: true })));
    
    // Broadcast updated online users to all
    io.emit('users_updated', onlineUsers.map(u => ({ ...u, online: true })));
    
    // Load recent messages for the room
    const recentMessages = db.prepare(`
      SELECT id, user_id as userId, username, message, room_id as roomId, to_user_id as toUserId, created_at as timestamp
      FROM messages 
      WHERE room_id = ?
      ORDER BY created_at ASC
      LIMIT 50
    `).all(roomId) as Message[];
    
    socket.emit('recent_messages', recentMessages);
    
    // Get user's rooms
    const userRoomsList = db.prepare(`
      SELECT r.id, r.name, r.type 
      FROM rooms r
      INNER JOIN room_members rm ON r.id = rm.room_id
      WHERE rm.user_id = ?
    `).all(userId) as Room[];
    
    socket.emit('user_rooms', userRoomsList);
    
    // Handle get private messages
    socket.on('get_private_messages', (data: { userId: string }) => {
      const otherUserId = data.userId;
      
      // Verify the other user exists
      const otherUser = db.prepare('SELECT id, username FROM users WHERE id = ?').get(otherUserId);
      if (!otherUser) {
        socket.emit('error', { message: 'User not found' });
        return;
      }
      
      // Load private messages between current user and other user
      const privateMessages = db.prepare(`
        SELECT id, user_id as userId, username, message, room_id as roomId, to_user_id as toUserId, created_at as timestamp
        FROM messages 
        WHERE ((user_id = ? AND to_user_id = ?) OR (user_id = ? AND to_user_id = ?))
        AND room_id IS NULL
        ORDER BY created_at ASC
        LIMIT 100
      `).all(userId, otherUserId, otherUserId, userId) as Message[];
      
      socket.emit('recent_messages', privateMessages);
    });
    
    // Handle join room
    socket.on('join_room', (data: { roomId: string }) => {
      const targetRoomId = data.roomId;
      
      // Check if room exists
      const room = db.prepare('SELECT id, name, type FROM rooms WHERE id = ?').get(targetRoomId) as Room | undefined;
      if (!room) {
        socket.emit('error', { message: 'Room not found' });
        return;
      }
      
      // Leave current room
      socket.leave(roomId);
      
      // Join new room
      socket.join(targetRoomId);
      userRooms.get(userId)!.delete(roomId);
      userRooms.get(userId)!.add(targetRoomId);
      
      // Update database
      db.prepare('DELETE FROM room_members WHERE room_id = ? AND user_id = ?').run(roomId, userId);
      const memberCheck = db.prepare('SELECT room_id FROM room_members WHERE room_id = ? AND user_id = ?')
        .get(targetRoomId, userId);
      if (!memberCheck) {
        db.prepare('INSERT INTO room_members (room_id, user_id, joined_at) VALUES (?, ?, ?)')
          .run(targetRoomId, userId, new Date().toISOString());
      }
      
      // Load messages for new room
      const roomMessages = db.prepare(`
        SELECT id, user_id as userId, username, message, room_id as roomId, to_user_id as toUserId, created_at as timestamp
        FROM messages 
        WHERE room_id = ?
        ORDER BY created_at ASC
        LIMIT 50
      `).all(targetRoomId) as Message[];
      
      socket.emit('recent_messages', roomMessages);
      socket.emit('room_joined', { roomId: targetRoomId, roomName: room.name });
    });
    
    // Handle create room
    socket.on('create_room', (data: { name: string, type?: string }) => {
      const newRoomId = `room_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const roomType = data.type || 'public';
      
      try {
        db.prepare(`
          INSERT INTO rooms (id, name, type, created_by, created_at) 
          VALUES (?, ?, ?, ?, ?)
        `).run(newRoomId, data.name, roomType, userId, new Date().toISOString());
        
        db.prepare('INSERT INTO room_members (room_id, user_id, joined_at) VALUES (?, ?, ?)')
          .run(newRoomId, userId, new Date().toISOString());
        
        const newRoom: Room = { id: newRoomId, name: data.name, type: roomType };
        socket.emit('room_created', newRoom);
        socket.join(newRoomId);
        userRooms.get(userId)!.add(newRoomId);
        
        // Update user rooms list
        const userRoomsList = db.prepare(`
          SELECT r.id, r.name, r.type 
          FROM rooms r
          INNER JOIN room_members rm ON r.id = rm.room_id
          WHERE rm.user_id = ?
        `).all(userId) as Room[];
        
        socket.emit('user_rooms', userRoomsList);
      } catch (error) {
        console.error('Error creating room:', error);
        socket.emit('error', { message: 'Failed to create room' });
      }
    });
    
    // Handle new message
    socket.on('send_message', (data: { message: string, roomId?: string, toUserId?: string }) => {
      if (!data.message || data.message.trim() === '') {
        socket.emit('error', { message: 'Message cannot be empty' });
        return;
      }
      
      const timestamp = new Date().toISOString();
      
      // Store message in database
      try {
        let messageData: Message & { toUserId?: string };
        
        // If private message, don't use room_id
        if (data.toUserId) {
          // For private messages, store with NULL room_id and set to_user_id
          const stmt = db.prepare(`
            INSERT INTO messages (user_id, username, message, room_id, to_user_id, created_at) 
            VALUES (?, ?, ?, ?, ?, ?)
          `);
          const result = stmt.run(userId, username, data.message.trim(), null, data.toUserId, timestamp);
          
          messageData = {
            id: Number(result.lastInsertRowid),
            userId,
            username,
            message: data.message.trim(),
            roomId: undefined, // Private messages don't have room_id
            toUserId: data.toUserId,
            timestamp
          };
          
          // Send to both users
          io.to(data.toUserId).emit('new_message', messageData);
          socket.emit('new_message', messageData); // Also send to sender
          
          console.log(`💬 Private message from ${username} to ${data.toUserId}: ${data.message}`);
        } else {
          // For room messages, use room_id
          const targetRoomId = data.roomId || roomId;
          const stmt = db.prepare(`
            INSERT INTO messages (user_id, username, message, room_id, created_at) 
            VALUES (?, ?, ?, ?, ?)
          `);
          const result = stmt.run(userId, username, data.message.trim(), targetRoomId, timestamp);
          
          messageData = {
            id: Number(result.lastInsertRowid),
            userId,
            username,
            message: data.message.trim(),
            roomId: targetRoomId,
            timestamp
          };
          
          // Broadcast to room
          io.to(targetRoomId).emit('new_message', messageData);
          
          console.log(`💬 Message from ${username} in ${targetRoomId}: ${data.message}`);
        }
      } catch (error) {
        console.error('Error saving message:', error);
        socket.emit('error', { message: 'Failed to send message' });
      }
    });
    
    // Handle get contacts
    socket.on('get_contacts', () => {
      const contacts = db.prepare(`
        SELECT u.id, u.username, u.last_seen
        FROM users u
        INNER JOIN contacts c ON u.id = c.contact_id
        WHERE c.user_id = ?
      `).all(userId) as Array<{ id: string; username: string; last_seen: string }>;
      
      const contactsWithStatus = contacts.map(contact => ({
        ...contact,
        online: onlineUserIds.has(contact.id)
      }));
      
      socket.emit('contacts_list', contactsWithStatus);
    });
    
    // Handle add contact
    socket.on('add_contact', (data: { userId: string }) => {
      if (data.userId === userId) {
        socket.emit('error', { message: 'Cannot add yourself as contact' });
        return;
      }
      
      try {
        db.prepare('INSERT OR IGNORE INTO contacts (user_id, contact_id, created_at) VALUES (?, ?, ?)')
          .run(userId, data.userId, new Date().toISOString());
        
        const contact = db.prepare('SELECT id, username, last_seen FROM users WHERE id = ?')
          .get(data.userId) as { id: string; username: string; last_seen: string } | undefined;
        
        if (contact) {
          socket.emit('contact_added', {
            ...contact,
            online: onlineUserIds.has(contact.id)
          });
        }
      } catch (error) {
        console.error('Error adding contact:', error);
        socket.emit('error', { message: 'Failed to add contact' });
      }
    });
    
    // Handle disconnect
    socket.on('disconnect', () => {
      console.log(`❌ User disconnected: ${socket.id}`);
      
      activeConnections.delete(socket.id);
      
      // Update last_seen
      db.prepare('UPDATE users SET last_seen = ? WHERE id = ?')
        .run(new Date().toISOString(), userId);
      
      // Check if user is still online (multiple tabs)
      const stillOnline = Array.from(activeConnections.values()).includes(userId);
      
      if (!stillOnline) {
        socket.broadcast.emit('user_left', {
          userId,
          username,
          timestamp: new Date().toISOString()
        });
        
        // Update online users list
        const onlineUserIds = new Set(activeConnections.values());
        const onlineUsers: User[] = db.prepare(`
          SELECT id, username FROM users WHERE id IN (${Array.from(onlineUserIds).map(() => '?').join(',')})
        `).all(...Array.from(onlineUserIds)) as User[];
        
        io.emit('users_updated', onlineUsers.map(u => ({ ...u, online: true })));
      }
    });
  });
}
