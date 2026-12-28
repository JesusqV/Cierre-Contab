// Capa de datos para Cloudflare Workers + D1.
// Cada cuenta guarda su libro como un documento JSON en la tabla books.

import { buildSeed, emptyBook } from '../server/seed.js';

export const DEMO_EMAIL = 'demo@cierre.pe';
export const DEMO_PASSWORD = 'demo1234';
const DEMO_USER_ID = 'user-demo';
const SESSION_DAYS = 30;

const encoder = new TextEncoder();
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const RECOVERY_CODE_COUNT = 10;

function toHex(bytes) {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex) {
  const clean = String(hex || '');
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function randomHex(bytes = 16) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return toHex(arr);
}

export function randomInt(max) {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return arr[0] % max;
}

export async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(String(value)));
  return toHex(digest);
}

async function pbkdf2(password, saltHex) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromHex(saltHex), iterations: 60000, hash: 'SHA-256' },
    key,
    256,
  );
  return toHex(bits);
}

export async function hashPassword(password) {
  const salt = randomHex(16);
  return { salt, hash: await pbkdf2(password, salt) };
}

export async function verifyPassword(password, salt, hash) {
  try {
    const actual = await pbkdf2(password, salt);
    if (typeof hash !== 'string' || actual.length !== hash.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i += 1) diff |= actual.charCodeAt(i) ^ hash.charCodeAt(i);
    return diff === 0;
  } catch {
    return false;
  }
}

function normalizeCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function buildRecoveryCodes() {
  const codes = [];
  while (codes.length < RECOVERY_CODE_COUNT) {
    let raw = '';
    for (let i = 0; i < 8; i += 1) raw += RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)];
    const code = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    if (!codes.includes(code)) codes.push(code);
  }
  return codes;
}

async function hashCodes(codes) {
  return Promise.all(codes.map(async (code) => ({ hash: await sha256(normalizeCode(code)), usedAt: null })));
}

function normalizeBook(book) {
  const target = book && typeof book === 'object' ? book : emptyBook();
  target.version ||= 1;
  target.seeded = Boolean(target.seeded);
  target.seededAt ||= null;
  target.companies = Array.isArray(target.companies) ? target.companies : [];
  target.clients = Array.isArray(target.clients) ? target.clients : [];
  target.invoices = Array.isArray(target.invoices) ? target.invoices : [];
  target.receipts = Array.isArray(target.receipts) ? target.receipts : [];
  target.expenses = Array.isArray(target.expenses) ? target.expenses : [];
  target.activity = Array.isArray(target.activity) ? target.activity : [];
  target.drafts = Array.isArray(target.drafts) ? target.drafts : [];
  for (const company of target.companies) {
    company.ubigeo ||= '';
    company.establishmentCode ||= '0000';
    company.detractionAccount ||= '';
  }
  for (const client of target.clients) {
    client.ubigeo ||= '';
    client.district ||= '';
    client.city ||= '';
    client.region ||= '';
  }
  return target;
}

function publicUser(row) {
  let codes = [];
  try {
    codes = JSON.parse(row.recovery_codes || '[]');
  } catch {
    codes = [];
  }
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    createdAt: row.created_at,
    recoveryCodesRemaining: (Array.isArray(codes) ? codes : []).filter((item) => !item.usedAt).length,
    emailRecoveryPending: false,
  };
}

async function init(env) {
  const db = env.DB;
  if (!db) throw new Error('Falta la base de datos D1 (enlace DB).');
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      recovery_codes TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS books (
      user_id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
  ]);
  const demo = await db.prepare('SELECT id FROM users WHERE email = ?').bind(DEMO_EMAIL).first();
  if (!demo) {
    const { salt, hash } = await hashPassword(DEMO_PASSWORD);
    const now = new Date().toISOString();
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO users (id, email, name, salt, password_hash, recovery_codes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(DEMO_USER_ID, DEMO_EMAIL, 'Cuenta de ejemplo', salt, hash, '[]', now),
      db.prepare('INSERT OR IGNORE INTO books (user_id, data, updated_at) VALUES (?, ?, ?)')
        .bind(DEMO_USER_ID, JSON.stringify(normalizeBook(buildSeed())), now),
    ]);
  }
}

let ready = null;

export function ensureReady(env) {
  if (!ready) {
    ready = init(env).catch((error) => {
      ready = null;
      throw error;
    });
  }
  return ready;
}

async function findUserRow(db, email) {
  return db.prepare('SELECT * FROM users WHERE email = ?').bind(String(email || '').trim().toLowerCase()).first();
}

export async function registerUser(env, { name, email, password }) {
  const db = env.DB;
  const normalizedEmail = String(email).trim().toLowerCase();
  const existing = await findUserRow(db, normalizedEmail);
  if (existing) {
    const error = new Error('Ya existe una cuenta con ese correo. Inicia sesión.');
    error.code = 'EMAIL_TAKEN';
    throw error;
  }
  const { salt, hash } = await hashPassword(password);
  const codes = buildRecoveryCodes();
  const hashed = await hashCodes(codes);
  const user = {
    id: crypto.randomUUID(),
    name: String(name).trim(),
    email: normalizedEmail,
    salt,
    passwordHash: hash,
    createdAt: new Date().toISOString(),
    recoveryCodes: hashed,
  };
  const now = user.createdAt;
  await db.batch([
    db.prepare('INSERT INTO users (id, email, name, salt, password_hash, recovery_codes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(user.id, user.email, user.name, user.salt, user.passwordHash, JSON.stringify(user.recoveryCodes), user.createdAt),
    db.prepare('INSERT INTO books (user_id, data, updated_at) VALUES (?, ?, ?)')
      .bind(user.id, JSON.stringify(normalizeBook(emptyBook())), now),
  ]);
  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
      recoveryCodesRemaining: RECOVERY_CODE_COUNT,
      emailRecoveryPending: false,
    },
    recoveryCodes: codes,
  };
}

export async function authenticateUser(env, email, password) {
  const row = await findUserRow(env.DB, email);
  if (!row) return null;
  const ok = await verifyPassword(password, row.salt, row.password_hash);
  return ok ? publicUser(row) : null;
}

export async function regenerateRecoveryCodes(env, userId) {
  const db = env.DB;
  const row = await db.prepare('SELECT id FROM users WHERE id = ?').bind(userId).first();
  if (!row) return null;
  const codes = buildRecoveryCodes();
  const hashed = await hashCodes(codes);
  await db.prepare('UPDATE users SET recovery_codes = ? WHERE id = ?').bind(JSON.stringify(hashed), userId).run();
  return codes;
}

export async function resetWithRecoveryCode(env, email, code, newPassword) {
  const db = env.DB;
  const row = await findUserRow(db, email);
  const normalized = normalizeCode(code);
  if (!row || normalized.length !== 8) return { ok: false, reason: 'invalid' };
  let codes = [];
  try {
    codes = JSON.parse(row.recovery_codes || '[]');
  } catch {
    codes = [];
  }
  if (!Array.isArray(codes)) codes = [];
  const hash = await sha256(normalized);
  const entry = codes.find((item) => !item.usedAt && item.hash === hash);
  if (!entry) return { ok: false, reason: 'invalid' };
  entry.usedAt = new Date().toISOString();
  const { salt, hash: newHash } = await hashPassword(newPassword);
  await db.batch([
    db.prepare('UPDATE users SET salt = ?, password_hash = ?, recovery_codes = ? WHERE id = ?')
      .bind(salt, newHash, JSON.stringify(codes), row.id),
    db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(row.id),
  ]);
  return {
    ok: true,
    user: {
      id: row.id,
      name: row.name,
      email: row.email,
      createdAt: row.created_at,
      recoveryCodesRemaining: codes.filter((item) => !item.usedAt).length,
      emailRecoveryPending: false,
    },
    remaining: codes.filter((item) => !item.usedAt).length,
  };
}

export async function createSession(env, userId) {
  const db = env.DB;
  await db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(new Date().toISOString()).run();
  const token = randomHex(32);
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), userId, expiresAt, createdAt).run();
  return token;
}

export async function getUserBySession(env, token) {
  if (!token) return null;
  const db = env.DB;
  const tokenHash = await sha256(token);
  const row = await db.prepare(`SELECT u.*, s.expires_at AS session_expires_at
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`).bind(tokenHash).first();
  if (!row) return null;
  if (Date.parse(row.session_expires_at) <= Date.now()) {
    await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }
  return publicUser(row);
}

export async function destroySession(env, token) {
  if (!token) return;
  await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
}

export async function loadBook(env, userId) {
  const row = await env.DB.prepare('SELECT data FROM books WHERE user_id = ?').bind(userId).first();
  if (!row) return normalizeBook(emptyBook());
  try {
    return normalizeBook(JSON.parse(row.data));
  } catch {
    return normalizeBook(emptyBook());
  }
}

export async function saveBook(env, userId, book) {
  const now = new Date().toISOString();
  await env.DB.prepare(`INSERT INTO books (user_id, data, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`)
    .bind(userId, JSON.stringify(book), now).run();
}

export async function resetBook(env, userId, mode) {
  const book = normalizeBook(mode === 'demo' ? buildSeed() : emptyBook());
  await saveBook(env, userId, book);
  return book;
}
