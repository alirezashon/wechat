import { useState, useEffect } from 'react'
import { UserForm } from './components/UserForm'
import { Chat } from './components/Chat'
import './App.css'

function App() {
  const [username, setUsername] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check if user exists in cookies
    const checkUser = async () => {
      try {
        const response = await fetch('http://localhost:3001/api/user', {
          credentials: 'include',
        });

        if (response.ok) {
          const data = await response.json();
          setUsername(data.username);
          setUserId(data.userId);
        }
      } catch (error) {
        console.error('Error checking user:', error);
      } finally {
        setLoading(false);
      }
    };

    checkUser();
  }, []);

  const handleUserSet = (newUsername: string, newUserId: string) => {
    setUsername(newUsername);
    setUserId(newUserId);
  };

  if (loading) {
    return <div className="app-loading">Loading...</div>;
  }

  return (
    <div className="app">
      {username && userId ? (
        <Chat username={username} userId={userId} />
      ) : (
        <UserForm onUserSet={handleUserSet} />
      )}
    </div>
  )
}

export default App
