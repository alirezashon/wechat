import Database from 'better-sqlite3';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export function initDatabase(): Database.Database {
  // Create persistent file-based database
  const dbPath = join(__dirname, '../../data/chat.db');
  const db = new Database(dbPath);
  
  // Enable foreign keys
  db.pragma('foreign_keys = ON');
  
  // Create users table
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_seen TEXT
    )
  `);
  
  // Migrate: Add missing columns if they don't exist
  try {
    db.prepare('SELECT last_seen FROM users LIMIT 1').get();
  } catch (error: any) {
    if (error.code === 'SQLITE_ERROR' && error.message.includes('no such column')) {
      console.log('🔄 Migrating: Adding last_seen column to users table...');
      db.exec('ALTER TABLE users ADD COLUMN last_seen TEXT');
    }
  }
  
  try {
    db.prepare('SELECT password FROM users LIMIT 1').get();
  } catch (error: any) {
    if (error.code === 'SQLITE_ERROR' && error.message.includes('no such column')) {
      console.log('🔄 Migrating: Adding password column to users table...');
      db.exec('ALTER TABLE users ADD COLUMN password TEXT NOT NULL DEFAULT ""');
      // Update existing users with empty password (they'll need to reset)
      db.exec('UPDATE users SET password = "" WHERE password IS NULL');
    }
  }
  
  // Create rooms table
  db.exec(`
    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'public',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  
  // Create room_members table (many-to-many relationship)
  db.exec(`
    CREATE TABLE IF NOT EXISTS room_members (
      room_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (room_id, user_id),
      FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  
  // Create contacts table (user relationships)
  db.exec(`
    CREATE TABLE IF NOT EXISTS contacts (
      user_id TEXT NOT NULL,
      contact_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, contact_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (contact_id) REFERENCES users(id) ON DELETE CASCADE,
      CHECK (user_id != contact_id)
    )
  `);
  
  // Create messages table
  db.exec(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      room_id TEXT,
      to_user_id TEXT,
      message TEXT NOT NULL,
      message_type TEXT NOT NULL DEFAULT 'text',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
      FOREIGN KEY (to_user_id) REFERENCES users(id) ON DELETE CASCADE,
      CHECK ((room_id IS NOT NULL AND to_user_id IS NULL) OR (room_id IS NULL AND to_user_id IS NOT NULL))
    )
  `);
  
  // Migrate: Add to_user_id column if it doesn't exist
  try {
    db.prepare('SELECT to_user_id FROM messages LIMIT 1').get();
  } catch (error: any) {
    if (error.code === 'SQLITE_ERROR' && error.message.includes('no such column')) {
      console.log('🔄 Migrating: Adding to_user_id column to messages table...');
      db.exec('ALTER TABLE messages ADD COLUMN to_user_id TEXT');
      // Recreate the table with proper constraints if needed
      // Note: SQLite doesn't support adding CHECK constraints via ALTER TABLE
      // So we'll handle this at application level
    }
  }
  
  // Create indexes for better performance
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_messages_room_id ON messages(room_id);
    CREATE INDEX IF NOT EXISTS idx_messages_to_user_id ON messages(to_user_id);
    CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at);
    CREATE INDEX IF NOT EXISTS idx_room_members_user_id ON room_members(user_id);
    CREATE INDEX IF NOT EXISTS idx_contacts_user_id ON contacts(user_id);
  `);
  
  // Create default public room if it doesn't exist
  const defaultRoomCheck = db.prepare('SELECT id FROM rooms WHERE id = ?').get('general');
  if (!defaultRoomCheck) {
    const defaultUserId = 'system';
    // Create system user if it doesn't exist (with password hash)
    const systemPasswordHash = 'system_password_hash_' + defaultUserId;
    db.prepare('INSERT OR IGNORE INTO users (id, username, password, created_at, last_seen) VALUES (?, ?, ?, ?, ?)')
      .run(defaultUserId, 'System', systemPasswordHash, new Date().toISOString(), new Date().toISOString());
    
    // Verify system user exists before creating room
    const systemUser = db.prepare('SELECT id FROM users WHERE id = ?').get(defaultUserId);
    if (systemUser) {
      db.prepare(`
        INSERT INTO rooms (id, name, type, created_by, created_at) 
        VALUES (?, ?, ?, ?, ?)
      `).run('general', 'General', 'public', defaultUserId, new Date().toISOString());
    }
  }
  
  console.log(' SQLite database initialized:', dbPath);
  
  return db;
}
