import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSeed, emptyBook } from './seed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.resolve(__dirname, '..', 'data');
const dbPath = path.join(dataDir, 'app-data.json');
const tmpPath = path.join(dataDir, 'app-data.tmp');

export { dbPath };

export const DEMO_EMAIL = 'demo@cierre.pe';
export const DEMO_PASSWORD = 'demo1234';
const DEMO_USER_ID = 'user-demo';
const SESSION_DAYS = 30;

let root = null;

export function ensureDataDir() {
  fs.mkdirSync(dataDir, { recursive: true });
}

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password, salt, hash) {
  try {
    const expected = Buffer.from(String(hash || ''), 'hex');
    const actual = crypto.scryptSync(String(password), String(salt || ''), expected.length || 64);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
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

function publicUser(user) {
  const codes = Array.isArray(user.recoveryCodes) ? user.recoveryCodes : [];
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
    recoveryCodesRemaining: codes.filter((item) => !item.usedAt).length,
    emailRecoveryPending: Boolean(user.emailReset),
  };
}

const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const RECOVERY_CODE_COUNT = 10;
const EMAIL_CODE_TTL_MS = 15 * 60 * 1000;
const EMAIL_CODE_COOLDOWN_MS = 60 * 1000;
const EMAIL_CODE_MAX_ATTEMPTS = 5;

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function normalizeRecoveryCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function normalizeEmailCode(code) {
  return String(code || '').replace(/\D/g, '');
}

function makeRecoveryCode() {
  let raw = '';
  for (let index = 0; index < 8; index += 1) {
    raw += RECOVERY_ALPHABET[crypto.randomInt(0, RECOVERY_ALPHABET.length)];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

function buildRecoveryCodes() {
  const codes = [];
  while (codes.length < RECOVERY_CODE_COUNT) {
    const code = makeRecoveryCode();
    if (!codes.includes(code)) codes.push(code);
  }
  return codes;
}

function makeUserRecord({ id, name, email, password }) {
  const { salt, hash } = hashPassword(password);
  return {
    id: id || crypto.randomUUID(),
    name,
    email: String(email).trim().toLowerCase(),
    salt,
    passwordHash: hash,
    createdAt: new Date().toISOString(),
  };
}

function writeRoot() {
  ensureDataDir();
  const serializable = {
    version: 2,
    users: root.users,
    sessions: root.sessions,
    books: root.books,
  };
  fs.writeFileSync(tmpPath, JSON.stringify(serializable, null, 2), 'utf8');
  fs.renameSync(tmpPath, dbPath);
}

function migrateLegacyBook(parsed) {
  const demo = makeUserRecord({
    id: DEMO_USER_ID,
    name: 'Cuenta de ejemplo',
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
  });
  return {
    users: [demo],
    sessions: [],
    books: { [demo.id]: normalizeBook(parsed) },
  };
}

function ensureRoot() {
  if (root) return root;
  ensureDataDir();
  if (!fs.existsSync(dbPath)) {
    const demo = makeUserRecord({
      id: DEMO_USER_ID,
      name: 'Cuenta de ejemplo',
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
    });
    root = {
      users: [demo],
      sessions: [],
      books: { [demo.id]: normalizeBook(buildSeed()) },
    };
    writeRoot();
    return root;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
    if (!parsed || typeof parsed !== 'object') throw new Error('Formato inesperado');
    if (Array.isArray(parsed.users) && parsed.books && typeof parsed.books === 'object') {
      const users = parsed.users.filter((user) => user && user.id && user.email && user.passwordHash && user.salt);
      for (const user of users) {
        if (!Array.isArray(user.recoveryCodes)) user.recoveryCodes = [];
        if (user.emailReset === undefined) user.emailReset = null;
      }
      const books = {};
      for (const user of users) books[user.id] = normalizeBook(parsed.books[user.id] || emptyBook());
      root = {
        users,
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        books,
      };
    } else if (Array.isArray(parsed.companies)) {
      // Libro anterior a las cuentas: se conserva como cuenta de ejemplo.
      root = migrateLegacyBook(parsed);
      writeRoot();
    } else {
      throw new Error('Formato inesperado');
    }
    return root;
  } catch (error) {
    // Si el archivo está dañado, se conserva una copia y se reinicia con los datos de ejemplo.
    console.error('No se pudo leer el libro local. Se crea una copia y se reinicia:', error.message);
    try {
      fs.copyFileSync(dbPath, `${dbPath}.corrupt-${Date.now()}`);
    } catch {
      // Sin copia disponible.
    }
    root = migrateLegacyBook(buildSeed());
    writeRoot();
    return root;
  }
}

// --- Cuentas y sesiones ---

export function registerUser({ name, email, password }) {
  ensureRoot();
  const normalizedEmail = String(email).trim().toLowerCase();
  if (root.users.some((user) => user.email === normalizedEmail)) {
    const error = new Error('Ya existe una cuenta con ese correo. Inicia sesión.');
    error.code = 'EMAIL_TAKEN';
    throw error;
  }
  const user = makeUserRecord({ name: String(name).trim(), email: normalizedEmail, password });
  const recoveryCodes = buildRecoveryCodes();
  user.recoveryCodes = recoveryCodes.map((code) => ({ hash: sha256(normalizeRecoveryCode(code)), usedAt: null }));
  user.emailReset = null;
  root.users.push(user);
  root.books[user.id] = normalizeBook(emptyBook());
  writeRoot();
  return { user: publicUser(user), recoveryCodes };
}

function findUserRecord(email) {
  ensureRoot();
  const normalizedEmail = String(email || '').trim().toLowerCase();
  return root.users.find((user) => user.email === normalizedEmail) || null;
}

// Reemplaza los códigos anteriores por 10 nuevos. Solo se muestran una vez.
export function regenerateRecoveryCodes(userId) {
  ensureRoot();
  const user = root.users.find((item) => item.id === userId);
  if (!user) return null;
  const recoveryCodes = buildRecoveryCodes();
  user.recoveryCodes = recoveryCodes.map((code) => ({ hash: sha256(normalizeRecoveryCode(code)), usedAt: null }));
  writeRoot();
  return recoveryCodes;
}

function applyNewPassword(user, newPassword) {
  const { salt, hash } = hashPassword(newPassword);
  user.salt = salt;
  user.passwordHash = hash;
  user.emailReset = null;
  // Se cierran todas las sesiones abiertas de la cuenta.
  root.sessions = root.sessions.filter((session) => session.userId !== user.id);
  writeRoot();
}

// Restablece la contraseña con un código de recuperación de un solo uso.
export function resetWithRecoveryCode(email, code, newPassword) {
  const user = findUserRecord(email);
  const normalized = normalizeRecoveryCode(code);
  if (!user || normalized.length !== 8) return { ok: false, reason: 'invalid' };
  const hash = sha256(normalized);
  const entry = (user.recoveryCodes || []).find((item) => !item.usedAt && item.hash === hash);
  if (!entry) return { ok: false, reason: 'invalid' };
  entry.usedAt = new Date().toISOString();
  applyNewPassword(user, newPassword);
  return {
    ok: true,
    user: publicUser(user),
    remaining: user.recoveryCodes.filter((item) => !item.usedAt).length,
  };
}

// Crea un código de 6 dígitos para enviarlo por correo. Devuelve el código solo si hay que enviarlo.
export function createEmailResetCode(email) {
  const user = findUserRecord(email);
  if (!user) return { ok: true, shouldSend: false };
  const now = Date.now();
  if (user.emailReset?.sentAt && now - Date.parse(user.emailReset.sentAt) < EMAIL_CODE_COOLDOWN_MS) {
    return { ok: true, shouldSend: false };
  }
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  user.emailReset = {
    hash: sha256(normalizeEmailCode(code)),
    expiresAt: new Date(now + EMAIL_CODE_TTL_MS).toISOString(),
    sentAt: new Date(now).toISOString(),
    attempts: 0,
  };
  writeRoot();
  return { ok: true, shouldSend: true, code, user: publicUser(user) };
}

export function clearEmailReset(email) {
  const user = findUserRecord(email);
  if (!user || !user.emailReset) return;
  user.emailReset = null;
  writeRoot();
}

// Restablece la contraseña con el código enviado por correo.
export function resetWithEmailCode(email, code, newPassword) {
  const user = findUserRecord(email);
  const normalized = normalizeEmailCode(code);
  if (!user || !user.emailReset || normalized.length !== 6) return { ok: false, reason: 'invalid', attemptsLeft: null };
  const reset = user.emailReset;
  if (Date.parse(reset.expiresAt) <= Date.now()) {
    user.emailReset = null;
    writeRoot();
    return { ok: false, reason: 'expired', attemptsLeft: null };
  }
  if (reset.attempts >= EMAIL_CODE_MAX_ATTEMPTS) {
    user.emailReset = null;
    writeRoot();
    return { ok: false, reason: 'locked', attemptsLeft: 0 };
  }
  if (sha256(normalized) !== reset.hash) {
    reset.attempts += 1;
    const attemptsLeft = Math.max(0, EMAIL_CODE_MAX_ATTEMPTS - reset.attempts);
    if (attemptsLeft === 0) user.emailReset = null;
    writeRoot();
    return { ok: false, reason: attemptsLeft === 0 ? 'locked' : 'invalid', attemptsLeft };
  }
  applyNewPassword(user, newPassword);
  return { ok: true, user: publicUser(user) };
}

export function findUserByEmail(email) {
  ensureRoot();
  const normalizedEmail = String(email || '').trim().toLowerCase();
  return root.users.find((user) => user.email === normalizedEmail) || null;
}

export function authenticateUser(email, password) {
  ensureRoot();
  const user = findUserByEmail(email);
  if (!user || !verifyPassword(password, user.salt, user.passwordHash)) return null;
  return publicUser(user);
}

export function getUserById(userId) {
  ensureRoot();
  const user = root.users.find((item) => item.id === userId);
  return user ? publicUser(user) : null;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function pruneSessions() {
  const now = Date.now();
  const before = root.sessions.length;
  root.sessions = root.sessions.filter((session) => Date.parse(session.expiresAt) > now);
  return root.sessions.length !== before;
}

export function createSession(userId) {
  ensureRoot();
  pruneSessions();
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  root.sessions.push({
    tokenHash: hashToken(token),
    userId,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString(),
  });
  root.sessions = root.sessions.slice(-200);
  writeRoot();
  return token;
}

export function getUserBySession(token) {
  if (!token) return null;
  ensureRoot();
  const tokenHash = hashToken(token);
  const session = root.sessions.find((item) => item.tokenHash === tokenHash);
  if (!session) return null;
  if (Date.parse(session.expiresAt) <= Date.now()) {
    root.sessions = root.sessions.filter((item) => item.tokenHash !== tokenHash);
    writeRoot();
    return null;
  }
  return getUserById(session.userId);
}

export function destroySession(token) {
  if (!token) return;
  ensureRoot();
  const tokenHash = hashToken(token);
  const next = root.sessions.filter((item) => item.tokenHash !== tokenHash);
  if (next.length !== root.sessions.length) {
    root.sessions = next;
    writeRoot();
  }
}

// --- Libro de cada usuario ---

export function loadDb(userId) {
  if (!userId) throw new Error('Se necesita una cuenta para abrir el libro.');
  ensureRoot();
  if (!root.books[userId]) root.books[userId] = normalizeBook(emptyBook());
  const book = root.books[userId];
  normalizeBook(book);
  if (book.__userId !== userId) {
    Object.defineProperty(book, '__userId', { value: userId, enumerable: false, configurable: true });
  }
  return book;
}

export function saveDb(db) {
  const userId = db?.__userId;
  if (!userId || !root) throw new Error('No se pudo guardar el libro: falta la cuenta.');
  // El objeto ya vive dentro de root.books; se escribe todo el archivo de forma atómica.
  writeRoot();
}

export function resetDb(userId, mode) {
  ensureRoot();
  const book = mode === 'demo' ? normalizeBook(buildSeed()) : normalizeBook(emptyBook());
  root.books[userId] = book;
  writeRoot();
  return loadDb(userId);
}
