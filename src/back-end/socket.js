export function setupSocketIO(io, db) {
  io.on('connection', (socket) => {
    console.log(` User connected: ${socket.id}`);
    
    const userId = socket.handshake.query.userId;
    const username = socket.handshake.query.username;
    
    if (!userId || !username) {
      socket.emit('error', { message: 'User information missing' });
      socket.disconnect();
      return;
    }
    
    socket.join(userId);
    
    socket.broadcast.emit('user_joined', {
      userId,
      username,
      timestamp: new Date().toISOString()
    });
    
    const recentMessages = db.prepare(`
      SELECT id, user_id, username, message, created_at 
      FROM messages 
      ORDER BY created_at DESC 
      LIMIT 50
    `).all().reverse();
    
    socket.emit('recent_messages', recentMessages);
    
    socket.on('send_message', (data) => {
      if (!data.message || data.message.trim() === '') {
        socket.emit('error', { message: 'Message cannot be empty' });
        return;
      }
      
      const timestamp = new Date().toISOString();
      
      try {
        const stmt = db.prepare(`
          INSERT INTO messages (user_id, username, message, created_at) 
          VALUES (?, ?, ?, ?)
        `);
        const result = stmt.run(userId, username, data.message.trim(), timestamp);
        
        const messageData = {
          id: result.lastInsertRowid,
          userId,
          username,
          message: data.message.trim(),
          timestamp
        };
        
        io.emit('new_message', messageData);
        
        console.log(` Message from ${username}: ${data.message}`);
      } catch (error) {
        console.error('Error saving message:', error);
        socket.emit('error', { message: 'Failed to send message' });
      }
    });
    
    socket.on('disconnect', () => {
      console.log(`❌ User disconnected: ${socket.id}`);
      socket.broadcast.emit('user_left', {
        userId,
        username,
        timestamp: new Date().toISOString()
      });
    });
  });
}
