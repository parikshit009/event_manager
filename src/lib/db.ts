import 'server-only';

import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'invites.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS invites (
    id TEXT PRIMARY KEY,
    guestName TEXT NOT NULL,
    contact TEXT,
    inviteType TEXT NOT NULL,
    maxEntries INTEGER NOT NULL,
    entriesUsed INTEGER NOT NULL DEFAULT 0,
    code TEXT NOT NULL UNIQUE,
    notes TEXT,
    createdAt TEXT NOT NULL DEFAULT (datetime('now'))
  )
`);

db.exec(`
  CREATE UNIQUE INDEX IF NOT EXISTS idx_invites_guest_contact
  ON invites(guestName, contact)
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS scans (
    id TEXT PRIMARY KEY,
    inviteCode TEXT NOT NULL,
    count INTEGER NOT NULL,
    staffName TEXT,
    scannedAt TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (inviteCode) REFERENCES invites(code)
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT,
    role TEXT NOT NULL CHECK(role IN ('admin', 'staff')),
    status TEXT NOT NULL CHECK(status IN ('active', 'pending', 'disabled')),
    accessCodeHash TEXT NOT NULL,
    createdAt TEXT NOT NULL DEFAULT (datetime('now'))
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    expiresAt TEXT NOT NULL,
    createdAt TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS signup_requests (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT,
    message TEXT,
    status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected')),
    createdAt TEXT NOT NULL DEFAULT (datetime('now')),
    approvedBy TEXT,
    approvedAt TEXT,
    FOREIGN KEY (approvedBy) REFERENCES users(id)
  )
`);

db.exec(`CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_users_role ON users(role)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_signup_requests_status ON signup_requests(status)`);

export default db;

