import { v4 as uuid } from 'uuid';
import { z } from 'zod';

import db from './db';

export type InviteTier = 'SINGLE' | 'DOUBLE' | 'TRIPLE' | 'FOUR';

export interface InviteRecord {
  id: string;
  guestName: string;
  contact: string | null;
  inviteType: InviteTier;
  maxEntries: number;
  entriesUsed: number;
  code: string;
  notes: string | null;
  createdAt: string;
}

export interface InviteWithStatus extends InviteRecord {
  remaining: number;
  isExhausted: boolean;
}

export const inviteTypeToEntries: Record<InviteTier, number> = {
  SINGLE: 1,
  DOUBLE: 2,
  TRIPLE: 3,
  FOUR: 4,
};

const insertInviteStmt = db.prepare(`
  INSERT INTO invites (id, guestName, contact, inviteType, maxEntries, entriesUsed, code, notes)
  VALUES (@id, @guestName, @contact, @inviteType, @maxEntries, @entriesUsed, @code, @notes)
`);

const listInvitesStmt = db.prepare<[], InviteRecord>(`
  SELECT * FROM invites ORDER BY datetime(createdAt) DESC
`);

const getInviteByCodeStmt = db.prepare<[string], InviteRecord>(`
  SELECT * FROM invites WHERE code = ?
`);

const updateEntriesStmt = db.prepare(`
  UPDATE invites
  SET entriesUsed = entriesUsed + @count
  WHERE code = @code
`);

const logScanStmt = db.prepare(`
  INSERT INTO scans (id, inviteCode, count, staffName)
  VALUES (@id, @inviteCode, @count, @staffName)
`);

const deleteScansByCodeStmt = db.prepare(`
  DELETE FROM scans WHERE inviteCode = ?
`);

const deleteInviteByCodeStmt = db.prepare(`
  DELETE FROM invites WHERE code = ?
`);

const findInviteByGuestContactStmt = db.prepare<{ guestName: string; contact: string }, InviteRecord>(`
  SELECT *
  FROM invites
  WHERE LOWER(guestName) = @guestName
    AND contact = @contact
  LIMIT 1
`);

const phoneRegex = /^\+?[0-9]{10,15}$/;

const contactSchema = z
  .string()
  .trim()
  .transform((val) => val.replace(/\s+/g, ''))
  .refine((val) => phoneRegex.test(val), {
    message: 'Enter a valid phone number (10-15 digits, optional +)',
  });

const createInviteSchema = z.object({
  guestName: z.string().min(1, 'Guest name is required'),
  contact: contactSchema.optional(),
  inviteType: z.enum(['SINGLE', 'DOUBLE', 'TRIPLE', 'FOUR']),
});

export type CreateInviteInput = z.infer<typeof createInviteSchema>;

export function createInvite(input: CreateInviteInput): InviteWithStatus {
  const parsed = createInviteSchema.parse(input);
  const id = uuid();
  const code = uuid().replace(/-/g, '').slice(0, 12).toUpperCase();
  const maxEntries = inviteTypeToEntries[parsed.inviteType];
  const normalizedContact = parsed.contact ?? null;

  if (normalizedContact) {
    const duplicate = findInviteByGuestContactStmt.get({
      guestName: parsed.guestName.toLowerCase(),
      contact: normalizedContact,
    });
    if (duplicate) {
      throw new Error('An invite already exists for this guest and phone number');
    }
  }

  insertInviteStmt.run({
    id,
    guestName: parsed.guestName,
    contact: normalizedContact,
    inviteType: parsed.inviteType,
    maxEntries,
    entriesUsed: 0,
    code,
    notes: null,
  });

  const record = getInviteByCode(code);
  if (!record) {
    throw new Error('Failed to create invite');
  }
  return withStatus(record);
}

export function listInvites(): InviteWithStatus[] {
  const rows = listInvitesStmt.all();
  return rows.map(withStatus);
}

export function getInviteByCode(code: string): InviteRecord | null {
  const trimmed = code.trim();
  const record = getInviteByCodeStmt.get(trimmed);
  return record ?? null;
}

export function redeemEntries(code: string, count: number): InviteWithStatus {
  const redeemTx = db.transaction(() => {
    const invite = getInviteByCode(code);
    if (!invite) {
      throw new Error('Invite not found');
    }

    if (count < 1) {
      throw new Error('Invalid count');
    }

    if (invite.entriesUsed + count > invite.maxEntries) {
      throw new Error('Not enough remaining entries');
    }

    updateEntriesStmt.run({ code, count });
    logScanStmt.run({
      id: uuid(),
      inviteCode: code,
      count,
      staffName: null,
    });

    const updated = getInviteByCode(code);
    if (!updated) {
      throw new Error('Failed to read invite post-update');
    }
    return withStatus(updated);
  });

  return redeemTx();
}

export function withStatus(invite: InviteRecord): InviteWithStatus {
  const remaining = invite.maxEntries - invite.entriesUsed;
  return {
    ...invite,
    remaining,
    isExhausted: remaining <= 0,
  };
}

export function getScansForInvite(code: string) {
  const stmt = db.prepare(`
    SELECT * FROM scans WHERE inviteCode = ? ORDER BY datetime(scannedAt) DESC
  `);
  return stmt.all(code);
}

export function deleteInviteByCode(code: string) {
  const normalized = code.trim().toUpperCase();
  const invite = getInviteByCode(normalized);
  if (!invite) {
    throw new Error('Invite not found');
  }

  const tx = db.transaction(() => {
    deleteScansByCodeStmt.run(invite.code);
    deleteInviteByCodeStmt.run(invite.code);
  });

  tx();
  return invite;
}

