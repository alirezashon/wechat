import { useState, useEffect, useRef, type ChangeEvent } from 'react';
import { Socket } from 'socket.io-client';

interface Message {
  id: number;
  userId: string;
  username: string;
  message: string;
  roomId?: string | null;
  toUserId?: string;
  timestamp: string;
}

interface ChatProps {
  socket: Socket;
  username: string;
  userId: string;
  roomId: string;
  roomName: string;
  isPrivateChat?: boolean;
  toUserId?: string;
  connected: boolean;
}

export function Chat({ socket, username, userId, roomId, roomName, isPrivateChat = false, toUserId, connected }: ChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Reset messages when room changes
    setMessages([]);

    // Load messages based on chat type
    if (isPrivateChat && toUserId && socket.connected) {
      // Load private messages
      socket.emit('get_private_messages', { userId: toUserId });
    }

    const handleRecentMessages = (recentMessages: Message[]) => {
      // Filter messages to ensure they're for the current chat
      if (isPrivateChat && toUserId) {
        // For private chats, only show messages between current user and target user
        // Handle both directions: user -> toUserId and toUserId -> user
        const filtered = recentMessages.filter(msg => {
          if (!msg.toUserId) return false;
          return (msg.userId === userId && msg.toUserId === toUserId) ||
                 (msg.userId === toUserId && msg.toUserId === userId);
        });
        setMessages(filtered);
      } else {
        // For room chats, only show messages for the current room
        const filtered = recentMessages.filter(msg => msg.roomId === roomId);
        setMessages(filtered);
      }
    };

    const handleNewMessage = (message: Message) => {
      // Only add message if it's for the current room or private chat
      if (isPrivateChat && toUserId) {
        // For private chats, show messages if they're from/to the current user
        // Handle both directions: user -> toUserId and toUserId -> user
        if (message.toUserId && 
            ((message.userId === userId && message.toUserId === toUserId) ||
             (message.userId === toUserId && message.toUserId === userId))) {
          // Make sure we don't duplicate messages
          setMessages((prev) => {
            const exists = prev.some(m => m.id === message.id && m.timestamp === message.timestamp);
            if (exists) return prev;
            return [...prev, message];
          });
        }
      } else {
        // For room chats, show messages for the current room
        if (message.roomId === roomId && !message.toUserId) {
          setMessages((prev) => {
            const exists = prev.some(m => m.id === message.id && m.timestamp === message.timestamp);
            if (exists) return prev;
            return [...prev, message];
          });
        }
      }
    };

    const handleRoomJoined = () => {
      // Room changed, messages will be loaded via recent_messages event
    };

    socket.on('recent_messages', handleRecentMessages);
    socket.on('new_message', handleNewMessage);
    socket.on('room_joined', handleRoomJoined);

    return () => {
      socket.off('recent_messages', handleRecentMessages);
      socket.off('new_message', handleNewMessage);
      socket.off('room_joined', handleRoomJoined);
    };
  }, [socket, roomId, isPrivateChat, toUserId, userId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendMessage = (e: ChangeEvent<HTMLFormElement>) => {
    e.preventDefault();
    
    if (!inputMessage.trim() || !socket || !connected) {
      return;
    }

    const messageData: { message: string; roomId?: string; toUserId?: string } = {
      message: inputMessage,
    };

    if (isPrivateChat && toUserId) {
      // For private messages, use toUserId
      messageData.toUserId = toUserId;
    } else {
      // For room messages, use roomId
      messageData.roomId = roomId;
    }

    socket.emit('send_message', messageData);
    setInputMessage('');
  };

  const formatTime = (timestamp: string) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="chat-container">
      <div className="chat-header">
        <h2>{isPrivateChat ? ` ${roomName}` : `# ${roomName}`}</h2>
        <div className="user-info">
          <span className="username">{username}</span>
          <span className={`status ${connected ? 'connected' : 'disconnected'}`}>
            {connected ? ' Connected' : ' Disconnected'}
          </span>
        </div>
      </div>

      <div className="messages-container">
        {messages.length === 0 ? (
          <div className="no-messages">
            {isPrivateChat 
              ? `No messages yet. Start a conversation with ${roomName}!`
              : 'No messages yet. Start the conversation!'
            }
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={`${msg.id}-${msg.timestamp}`}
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
          placeholder={isPrivateChat ? `Message ${roomName}...` : 'Type a message...'}
          disabled={!connected}
        />
        <button type="submit" disabled={!connected || !inputMessage.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}
