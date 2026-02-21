import { useState } from 'react';

interface UserFormProps {
  onUserSet: (username: string, userId: string) => void;
}

export function UserForm({ onUserSet }: UserFormProps) {
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.ChangeEvent) => {
    e.preventDefault();
    
    if (!username.trim()) {
      setError('Please enter a username');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await fetch('http://localhost:3001/api/user', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ username: username.trim() }),
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Failed to create user');
      }

      const data = await response.json();
      onUserSet(data.username, data.userId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to set user');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="user-form">
      <h2>Enter Your Username</h2>
      <form onSubmit={handleSubmit}>
        <input
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Enter your username"
          disabled={loading}
          autoFocus
        />
        <button type="submit" disabled={loading || !username.trim()}>
          {loading ? 'Connecting...' : 'Join Chat'}
        </button>
      </form>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
