import { useState, useEffect } from 'react';

interface Contact {
  id: string;
  username: string;
  online: boolean;
  last_seen: string;
}

interface User {
  id: string;
  username: string;
  online: boolean;
}

interface ContactsProps {
  contacts: Contact[];
  onAddContact: (userId: string) => void;
  onStartChat: (userId: string, username: string) => void;
}

export function Contacts({ contacts, onAddContact, onStartChat }: ContactsProps) {
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // Fetch all users
    const fetchUsers = async () => {
      try {
        setLoading(true);
        const response = await fetch('http://localhost:3001/api/users');
        if (response.ok) {
          const users = await response.json();
          setAllUsers(users.map((u: any) => ({ ...u, online: false })));
        }
      } catch (error) {
        console.error('Error fetching users:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchUsers();
  }, []);

  const contactIds = new Set(contacts.map(c => c.id));
  const availableUsers = allUsers.filter(u => !contactIds.has(u.id) && u.username.toLowerCase().includes(searchQuery.toLowerCase()));
  const filteredContacts = contacts.filter(c => c.username.toLowerCase().includes(searchQuery.toLowerCase()));

  const handleAddContact = (userId: string) => {
    onAddContact(userId);
    // Remove from available users
    setAllUsers(prev => prev.filter(u => u.id !== userId));
  };

  return (
    <div className="contacts-container">
      <div className="contacts-header">
        <h3>Contacts</h3>
        <input
          type="text"
          placeholder="Search contacts..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="search-input"
        />
      </div>

      <div className="contacts-list">
        <h4>My Contacts</h4>
        {filteredContacts.length === 0 ? (
          <div className="empty-state">No contacts found</div>
        ) : (
          filteredContacts.map((contact) => (
            <div
              key={contact.id}
              className="contact-item-list"
              onClick={() => onStartChat(contact.id, contact.username)}
            >
              <div className="contact-info">
                <span className="contact-name">{contact.username}</span>
                <span className="contact-status">
                  {contact.online ? '🟢 Online' : '⚫ Offline'}
                </span>
              </div>
              <button
                className="chat-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onStartChat(contact.id, contact.username);
                }}
              >
                Chat
              </button>
            </div>
          ))
        )}

        <h4 style={{ marginTop: '1.5rem' }}>Add New Contact</h4>
        {loading ? (
          <div className="empty-state">Loading users...</div>
        ) : availableUsers.length === 0 ? (
          <div className="empty-state">No users available</div>
        ) : (
          availableUsers.map((user) => (
            <div key={user.id} className="contact-item-list">
              <div className="contact-info">
                <span className="contact-name">{user.username}</span>
                <span className="contact-status">
                  {user.online ? '🟢 Online' : '⚫ Offline'}
                </span>
              </div>
              <button
                className="add-btn"
                onClick={() => handleAddContact(user.id)}
              >
                Add
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
