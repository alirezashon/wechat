import { useState } from 'react';

interface Room {
  id: string;
  name: string;
  type: string;
}

interface RoomsProps {
  rooms: Room[];
  onCreateRoom: (name: string, type: string) => void;
  onJoinRoom: (roomId: string, roomName: string) => void;
}

export function Rooms({ rooms, onCreateRoom, onJoinRoom }: RoomsProps) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [roomType, setRoomType] = useState('public');
  const [loading, setLoading] = useState(false);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomName.trim()) return;

    setLoading(true);
    try {
      onCreateRoom(roomName.trim(), roomType);
      setRoomName('');
      setRoomType('public');
      setShowCreateForm(false);
    } catch (error) {
      console.error('Error creating room:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rooms-container">
      <div className="rooms-header">
        <h3>Rooms</h3>
        <button
          className="create-room-btn"
          onClick={() => setShowCreateForm(!showCreateForm)}
        >
          {showCreateForm ? 'Cancel' : '+ Create Room'}
        </button>
      </div>

      {showCreateForm && (
        <form onSubmit={handleCreateRoom} className="create-room-form">
          <input
            type="text"
            placeholder="Room name"
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
            className="room-name-input"
            autoFocus
          />
          <select
            value={roomType}
            onChange={(e) => setRoomType(e.target.value)}
            className="room-type-select"
          >
            <option value="public">Public</option>
            <option value="private">Private</option>
          </select>
          <button
            type="submit"
            disabled={!roomName.trim() || loading}
            className="submit-room-btn"
          >
            Create
          </button>
        </form>
      )}

      <div className="rooms-list">
        <div
          className="room-item-list"
          onClick={() => onJoinRoom('general', 'General')}
        >
          <div className="room-info">
            <span className="room-name"># General</span>
            <span className="room-type">Public</span>
          </div>
          <button className="join-btn">Join</button>
        </div>

        {rooms.length === 0 ? (
          <div className="empty-state">No rooms available. Create one!</div>
        ) : (
          rooms.map((room) => (
            <div
              key={room.id}
              className="room-item-list"
              onClick={() => onJoinRoom(room.id, room.name)}
            >
              <div className="room-info">
                <span className="room-name"># {room.name}</span>
                <span className="room-type">{room.type}</span>
              </div>
              <button className="join-btn">Join</button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
