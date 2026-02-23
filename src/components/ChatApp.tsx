import { useState, useEffect } from 'react';
import { io, Socket } from 'socket.io-client';
import { Chat } from './Chat';
import { Contacts } from './Contacts';
import { Rooms } from './Rooms';
import './ChatApp.css';

interface ChatAppProps {
  username: string;
  userId: string;
  onLogout: () => void;
}

interface Room {
  id: string;
  name: string;
  type: string;
}

interface Contact {
  id: string;
  username: string;
  online: boolean;
  last_seen: string;
}

export function ChatApp({ username, userId, onLogout }: ChatAppProps) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [currentRoomId, setCurrentRoomId] = useState<string>('general');
  const [currentRoomName, setCurrentRoomName] = useState<string>('General');
  const [isPrivateChat, setIsPrivateChat] = useState(false);
  const [privateChatUserId, setPrivateChatUserId] = useState<string | null>(null);
  const [privateChatUsername, setPrivateChatUsername] = useState<string | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [activeView, setActiveView] = useState<'chat' | 'contacts' | 'rooms'>('chat');
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const newSocket = io('http://localhost:3001', {
      query: {
        userId,
        username,
        roomId: currentRoomId,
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

    newSocket.on('user_rooms', (userRooms: Room[]) => {
      setRooms(userRooms);
      // Set current room name if we're in that room
      const currentRoom = userRooms.find(r => r.id === currentRoomId);
      if (currentRoom) {
        setCurrentRoomName(currentRoom.name);
      }
    });

    newSocket.on('room_joined', (data: { roomId: string; roomName: string }) => {
      setCurrentRoomId(data.roomId);
      setCurrentRoomName(data.roomName);
      setIsPrivateChat(false);
      setPrivateChatUserId(null);
      setPrivateChatUsername(null);
    });

    newSocket.on('room_created', (newRoom: Room) => {
      setRooms(prev => [...prev, newRoom]);
    });

    newSocket.on('contacts_list', (contactsList: Contact[]) => {
      setContacts(contactsList);
    });

    newSocket.on('contact_added', (contact: Contact) => {
      setContacts(prev => [...prev, contact]);
    });

    newSocket.on('users_updated', () => {
      // Refresh contacts to update online status
      newSocket.emit('get_contacts');
    });

    newSocket.on('error', (error: { message: string }) => {
      console.error('Socket error:', error);
    });

    // Load contacts and rooms on connect
    newSocket.on('connect', () => {
      newSocket.emit('get_contacts');
    });

    setSocket(newSocket);

    return () => {
      newSocket.close();
    };
  }, [userId, username, currentRoomId]);

  const handleJoinRoom = (roomId: string, roomName: string) => {
    if (socket) {
      socket.emit('join_room', { roomId });
      setCurrentRoomId(roomId);
      setCurrentRoomName(roomName);
      setIsPrivateChat(false);
      setPrivateChatUserId(null);
      setPrivateChatUsername(null);
      setActiveView('chat');
    }
  };

  const handleStartPrivateChat = (contactUserId: string, contactUsername: string) => {
    setIsPrivateChat(true);
    setPrivateChatUserId(contactUserId);
    setPrivateChatUsername(contactUsername);
    setCurrentRoomName(contactUsername);
    setActiveView('chat');
    
    // Request private messages if socket is ready
    if (socket && socket.connected) {
      socket.emit('get_private_messages', { userId: contactUserId });
    } else if (socket) {
      // Wait for connection
      socket.once('connect', () => {
        socket.emit('get_private_messages', { userId: contactUserId });
      });
    }
  };

  const handleCreateRoom = (name: string, type: string = 'public') => {
    if (socket) {
      socket.emit('create_room', { name, type });
    }
  };

  const handleAddContact = (contactUserId: string) => {
    if (socket) {
      socket.emit('add_contact', { userId: contactUserId });
    }
  };

  return (
    <div className="chat-app">
      <div className="chat-sidebar">
        <div className="sidebar-header">
          <h2>WeChat</h2>
          <div className="user-info-sidebar">
            <span className="username-sidebar">{username}</span>
            <button onClick={onLogout} className="logout-btn">Logout</button>
          </div>
        </div>

        <div className="sidebar-tabs">
          <button
            className={`tab-btn ${activeView === 'chat' ? 'active' : ''}`}
            onClick={() => setActiveView('chat')}
          >
            💬 Chat
          </button>
          <button
            className={`tab-btn ${activeView === 'contacts' ? 'active' : ''}`}
            onClick={() => setActiveView('contacts')}
          >
             Contacts
          </button>
          <button
            className={`tab-btn ${activeView === 'rooms' ? 'active' : ''}`}
            onClick={() => setActiveView('rooms')}
          >
             Rooms
          </button>
        </div>

        <div className="sidebar-content">
          {activeView === 'chat' && (
            <div className="rooms-list">
              <h3>Rooms</h3>
              <div
                className={`room-item ${currentRoomId === 'general' && !isPrivateChat ? 'active' : ''}`}
                onClick={() => handleJoinRoom('general', 'General')}
              >
                <span># General</span>
              </div>
              {rooms.map((room) => (
                <div
                  key={room.id}
                  className={`room-item ${currentRoomId === room.id && !isPrivateChat ? 'active' : ''}`}
                  onClick={() => handleJoinRoom(room.id, room.name)}
                >
                  <span># {room.name}</span>
                </div>
              ))}
              <h3 style={{ marginTop: '1rem' }}>Private Chats</h3>
              {contacts.map((contact) => (
                <div
                  key={contact.id}
                  className={`contact-item ${privateChatUserId === contact.id && isPrivateChat ? 'active' : ''}`}
                  onClick={() => handleStartPrivateChat(contact.id, contact.username)}
                >
                  <span className="contact-name">{contact.username}</span>
                  {contact.online && <span className="online-indicator">🟢</span>}
                </div>
              ))}
            </div>
          )}

          {activeView === 'contacts' && (
            <Contacts
              contacts={contacts}
              onAddContact={handleAddContact}
              onStartChat={handleStartPrivateChat}
            />
          )}

          {activeView === 'rooms' && (
            <Rooms
              rooms={rooms}
              onCreateRoom={handleCreateRoom}
              onJoinRoom={handleJoinRoom}
            />
          )}
        </div>
      </div>

      <div className="chat-main">
        {socket && (
          <Chat
            socket={socket}
            username={username}
            userId={userId}
            roomId={isPrivateChat ? 'private' : currentRoomId}
            roomName={currentRoomName}
            isPrivateChat={isPrivateChat}
            toUserId={privateChatUserId || undefined}
            connected={connected}
          />
        )}
      </div>
    </div>
  );
}
