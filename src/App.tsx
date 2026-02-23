import { useState, useEffect } from 'react'
import { AuthForm } from './components/AuthForm'
import { ChatApp } from './components/ChatApp'
import './App.css'

function App() {
  const [username, setUsername] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check authentication from both sessionStorage and cookies
    const checkAuth = async () => {
      try {
        // First check sessionStorage (per-tab storage)
        const storedUserId = sessionStorage.getItem('chat_userId');
        const storedUsername = sessionStorage.getItem('chat_username');
        
        // Always verify with server to ensure session is valid
        const response = await fetch('http://localhost:3001/api/user', {
          credentials: 'include',
          method: 'GET',
        });
        
        if (response.ok) {
          const data = await response.json();
          // Update state
          setUserId(data.userId);
          setUsername(data.username);
          
          // Sync sessionStorage with server data
          sessionStorage.setItem('chat_userId', data.userId);
          sessionStorage.setItem('chat_username', data.username);
        } else {
          // Clear invalid session from both storage and cookies
          sessionStorage.removeItem('chat_userId');
          sessionStorage.removeItem('chat_username');
          setUserId(null);
          setUsername(null);
        }
      } catch (error) {
        console.error('Error checking auth:', error);
        // On error, clear session storage
        sessionStorage.removeItem('chat_userId');
        sessionStorage.removeItem('chat_username');
        setUserId(null);
        setUsername(null);
      } finally {
        setLoading(false);
      }
    };

    checkAuth();
  }, []);

  const handleAuthSuccess = (newUsername: string, newUserId: string) => {
    setUsername(newUsername);
    setUserId(newUserId);
    // Store in sessionStorage for per-tab isolation
    // Cookies are already set by the server
    sessionStorage.setItem('chat_userId', newUserId);
    sessionStorage.setItem('chat_username', newUsername);
  };

  const handleLogout = async () => {
    try {
      // Clear server-side cookies
      await fetch('http://localhost:3001/api/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch (error) {
      console.error('Error logging out:', error);
    } finally {
      // Always clear client-side storage
      setUsername(null);
      setUserId(null);
      sessionStorage.removeItem('chat_userId');
      sessionStorage.removeItem('chat_username');
    }
  };

  if (loading) {
    return <div className="app-loading">Loading...</div>;
  }

  return (
    <div className="app">
      {username && userId ? (
        <ChatApp username={username} userId={userId} onLogout={handleLogout} />
      ) : (
        <AuthForm onAuthSuccess={handleAuthSuccess} />
      )}
    </div>
  )
}

export default App
