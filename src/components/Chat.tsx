import { useState, useEffect, useRef, type ChangeEvent } from 'react';
import { io, Socket } from 'socket.io-client';

interface Message {
  id: number;
  userId: string;
  username: string;
  message: string;
  timestamp: string;
}

interface ChatProps {
  username: string;
  userId: string;
}

export function Chat({ username, userId }: ChatProps) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [connected, setConnected] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const newSocket = io('http://localhost:3001', {
      query: {
        userId,
        username,
      },
    });

    newSocket.on('connect', () => {
      console.log('Connected to server');
      setConnected(true);
    });

    newSocket.on('disconnect', () => {
      console.log('Disconnected from server');
      setConnected(false);
    });

    newSocket.on('recent_messages', (recentMessages: Message[]) => {
      setMessages(recentMessages);
    });

    newSocket.on('new_message', (message: Message) => {
      setMessages((prev) => [...prev, message]);
    });

    newSocket.on('user_joined', (data: { username: string; userId: string }) => {
      console.log(`${data.username} joined the chat`);
    });

    newSocket.on('user_left', (data: { username: string; userId: string }) => {
      console.log(`${data.username} left the chat`);
    });

    newSocket.on('error', (error: { message: string }) => {
      console.error('Socket error:', error);
    });

    setSocket(newSocket);

    return () => {
      newSocket.close();
    };
  }, [userId, username]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendMessage = (e:ChangeEvent) => {
    e.preventDefault();
    
    if (!inputMessage.trim() || !socket || !connected) {
      return;
    }

    socket.emit('send_message', { message: inputMessage });
    setInputMessage('');
  };

  const formatTime = (timestamp: string) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="chat-container">
      <div className="chat-header">
        <h2>Chat Room</h2>
        <div className="user-info">
          <span className="username">{username}</span>
          <span className={`status ${connected ? 'connected' : 'disconnected'}`}>
            {connected ? ' Connected' : ' Disconnected'}
          </span>
        </div>
      </div>

      <div className="messages-container">
        {messages.length === 0 ? (
          <div className="no-messages">No messages yet. Start the conversation!</div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`message ${msg.userId === userId ? 'own-message' : ''}`}
            >
              <div className="message-header">
                <span className="message-username">{msg.username}</span>
                <span className="message-time">{formatTime(msg.timestamp)}</span>
              </div>
              <div className="message-content">{msg.message}</div>
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      <form onSubmit={handleSendMessage} className="message-form">
        <input
          type="text"
          value={inputMessage}
          onChange={(e) => setInputMessage(e.target.value)}
          placeholder="Type a message..."
          disabled={!connected}
        />
        <button type="submit" disabled={!connected || !inputMessage.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}
