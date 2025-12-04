import 'server-only';

import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { v4 as uuid } from 'uuid';

import db from './db';

const ADMIN_NAME = 'parikshit';
const ADMIN_CODE = '5403';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export type UserRole = 'admin' | 'staff';

export interface UserRecord {
  id: string;
  name: string;
  email: string | null;
  role: UserRole;
  status: 'active' | 'pending' | 'disabled';
  accessCodeHash: string;
  createdAt: string;
}

export type SessionUser = Pick<UserRecord, 'id' | 'name' | 'role'>;

export interface SignupRequest {
  id: string;
  name: string;
  email: string | null;
  message: string | null;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
}

const insertUserStmt = db.prepare(`
  INSERT INTO users (id, name, email, role, status, accessCodeHash)
  VALUES (@id, @name, @email, @role, @status, @accessCodeHash)
`);

const updateUserStmt = db.prepare(`
  UPDATE users
  SET role = @role,
      status = @status,
      accessCodeHash = @accessCodeHash
  WHERE id = @id
`);

const selectUserByNameStmt = db.prepare<[string], UserRecord | undefined>(`
  SELECT * FROM users WHERE LOWER(name) = LOWER(?) LIMIT 1
`);

const selectUserByIdStmt = db.prepare<[string], UserRecord | undefined>(`
  SELECT * FROM users WHERE id = ? LIMIT 1
`);

const insertSessionStmt = db.prepare(`
  INSERT INTO sessions (id, userId, token, expiresAt)
  VALUES (@id, @userId, @token, @expiresAt)
`);

const deleteSessionStmt = db.prepare(`
  DELETE FROM sessions WHERE token = ?
`);

const selectSessionUserStmt = db.prepare<[string], SessionUser | undefined>(`
  SELECT users.id, users.name, users.role
  FROM sessions
  JOIN users ON users.id = sessions.userId
  WHERE sessions.token = ?
    AND datetime(sessions.expiresAt) > datetime('now')
  LIMIT 1
`);

const insertSignupRequestStmt = db.prepare(`
  INSERT INTO signup_requests (id, name, email, message, status)
  VALUES (@id, @name, @email, @message, 'pending')
`);

const listPendingSignupRequestsStmt = db.prepare<[], SignupRequest[]>(`
  SELECT * FROM signup_requests
  WHERE status = 'pending'
  ORDER BY datetime(createdAt) DESC
`);

const getSignupRequestByIdStmt = db.prepare<[string], SignupRequest | undefined>(`
  SELECT * FROM signup_requests WHERE id = ? LIMIT 1
`);

const approveSignupRequestStmt = db.prepare(`
  UPDATE signup_requests
  SET status = 'approved',
      approvedBy = @approvedBy,
      approvedAt = datetime('now')
  WHERE id = @id
`);

function hashAccessCode(code: string) {
  return crypto.createHash('sha256').update(code).digest('hex');
}

function generateAccessCode() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function ensureAdminSeed() {
  const existing = selectUserByNameStmt.get(ADMIN_NAME);
  const payload = {
    name: ADMIN_NAME,
    email: null,
    role: 'admin' as UserRole,
    status: 'active' as const,
    accessCodeHash: hashAccessCode(ADMIN_CODE),
  };

  if (!existing) {
    insertUserStmt.run({
      id: uuid(),
      ...payload,
    });
    return;
  }

  if (existing.role !== 'admin' || existing.status !== 'active' || existing.accessCodeHash !== payload.accessCodeHash) {
    updateUserStmt.run({
      id: existing.id,
      ...payload,
    });
  }
}

ensureAdminSeed();

export function getUserByName(name: string) {
  return selectUserByNameStmt.get(name) ?? null;
}

export function getUserById(id: string) {
  return selectUserByIdStmt.get(id) ?? null;
}

export function createSession(userId: string) {
  const token = uuid();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  insertSessionStmt.run({
    id: uuid(),
    userId,
    token,
    expiresAt,
  });
  return { token, expiresAt };
}

export function destroySession(token: string) {
  deleteSessionStmt.run(token);
}

export function getCurrentUserFromToken(token: string | undefined | null): SessionUser | null {
  if (!token) {
    return null;
  }
  const user = selectSessionUserStmt.get(token);
  return user ?? null;
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get('session_token')?.value;
  return getCurrentUserFromToken(token);
}

export function requireUserFromRequest(request: NextRequest): SessionUser {
  const token = request.cookies.get('session_token')?.value;
  const user = getCurrentUserFromToken(token);
  if (!user) {
    throw new Response('Unauthorized', { status: 401 });
  }
  return user;
}

export function requireAdmin(user: SessionUser) {
  if (user.role !== 'admin') {
    throw new Response('Forbidden', { status: 403 });
  }
}

export function createSignupRequest(input: { name: string; email?: string; message?: string }) {
  const id = uuid();
  insertSignupRequestStmt.run({
    id,
    name: input.name.trim(),
    email: input.email?.trim() || null,
    message: input.message?.trim() || null,
  });
  return getSignupRequestByIdStmt.get(id) as SignupRequest;
}

export function listPendingSignupRequests() {
  return listPendingSignupRequestsStmt.all();
}

export function approveSignupRequest(id: string, adminId: string, customCode?: string) {
  const request = getSignupRequestByIdStmt.get(id);
  if (!request) {
    throw new Error('Request not found');
  }
  if (request.status !== 'pending') {
    throw new Error('Request already processed');
  }
  if (getUserByName(request.name)) {
    throw new Error('A user with this name already exists');
  }

  const accessCode = customCode?.trim() || generateAccessCode();
  const accessCodeHash = hashAccessCode(accessCode);

  const tx = db.transaction(() => {
    approveSignupRequestStmt.run({ id, approvedBy: adminId });
    insertUserStmt.run({
      id: uuid(),
      name: request.name,
      email: request.email,
      role: 'staff',
      status: 'active',
      accessCodeHash,
    });
  });

  tx();
  return { accessCode, request };
}

export function verifyAccessCode(name: string, code: string) {
  const user = getUserByName(name);
  if (!user) {
    return null;
  }
  if (user.status !== 'active') {
    throw new Error('Account not active yet');
  }
  const hash = hashAccessCode(code);
  if (hash !== user.accessCodeHash) {
    return null;
  }
  return user;
}


