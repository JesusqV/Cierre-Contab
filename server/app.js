import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AFFECTATIONS,
  calcDetraction,
  calcInvoice,
  calcReceipt,
  isValidRuc,
  nextCorrelative,
  round2,
  validateDocument,
} from '../shared/calculations.js';
import {
  authenticateUser,
  clearEmailReset,
  createEmailResetCode,
  createSession,
  destroySession,
  getUserBySession,
  loadDb,
  regenerateRecoveryCodes,
  registerUser,
  resetDb,
  resetWithEmailCode,
  resetWithRecoveryCode,
  saveDb,
} from './store.js';
import { isMailConfigured, sendPasswordResetEmail } from './mail.js';
import { buildInvoiceXml } from './xml.js';
import { createInvoicePdf, createReceiptPdf } from './pdf.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function bad(message) {
  throw new HttpError(400, message);
}

function notFound(message = 'No se encontró el registro.') {
  throw new HttpError(404, message);
}

function route(handler) {
  return (req, res, next) => {
    try {
      const result = handler(req, res, next);
      if (result && typeof result.catch === 'function') result.catch(next);
    } catch (error) {
      next(error);
    }
  };
}

function clean(value, max = 500) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
}

function cleanMultiline(value, max = 500) {
  return String(value ?? '').trim().slice(0, max);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RECOVER_EMAIL_SENT = 'Si el correo está registrado, te enviamos un código de 6 dígitos. Revisa también la carpeta de spam.';
const SESSION_COOKIE = 'cierre_session';
const SESSION_MAX_AGE = 30 * 24 * 60 * 60;

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return part.slice(index + 1).trim();
      }
    }
  }
  return '';
}

function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE}`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function requireDate(value, label) {
  if (!isValidIsoDate(value)) bad(`${label} no es una fecha válida.`);
  return value;
}

function snapshotIssuer(company) {
  return {
    ruc: company.ruc,
    legalName: company.legalName,
    tradeName: company.tradeName,
    address: company.address,
    district: company.district,
    city: company.city,
    region: company.region,
    ubigeo: company.ubigeo || '',
    establishmentCode: company.establishmentCode || '0000',
    detractionAccount: company.detractionAccount || '',
    phone: company.phone,
    email: company.email,
  };
}

function snapshotClient(client) {
  return {
    docType: client.docType,
    docNumber: client.docNumber,
    name: client.name,
    address: client.address || '',
    email: client.email || '',
    phone: client.phone || '',
    ubigeo: client.ubigeo || '',
    district: client.district || '',
    city: client.city || '',
    region: client.region || '',
  };
}

const COMPANY_COLORS = ['#C7452D', '#0E6B5C', '#B7791F', '#2A4F7A', '#7A3E65', '#3D5A40'];

function moneyText(value, currency = 'PEN') {
  const number = Number(value) || 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(number));
  return `${number < 0 ? '-' : ''}${currency === 'USD' ? 'US$' : 'S/'} ${formatted}`;
}

function validCompanyId(db, value) {
  return db.companies.some((company) => company.id === value) ? value : null;
}

// Registro de actividad por empresa para «Últimos cambios» del panel.
function draftText(value, max) {
  return String(value ?? '').slice(0, max);
}

function sanitizeDraft(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const isoDate = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value) : '');
  const items = (Array.isArray(raw.items) ? raw.items : []).slice(0, 80).map((item, index) => ({
    key: draftText(item?.key, 60) || `item-${index + 1}`,
    description: draftText(item?.description, 500),
    quantity: draftText(item?.quantity, 20),
    unitCode: ['ZZ', 'NIU'].includes(item?.unitCode) ? item.unitCode : 'ZZ',
    unitPrice: draftText(item?.unitPrice, 20),
    affectation: AFFECTATIONS.includes(item?.affectation) ? item.affectation : 'gravado',
  }));
  return {
    clientSelection: draftText(raw.clientSelection, 80),
    newClient: {
      name: draftText(raw.newClient?.name, 180),
      docNumber: draftText(raw.newClient?.docNumber, 20),
      address: draftText(raw.newClient?.address, 220),
      email: draftText(raw.newClient?.email, 120),
      ubigeo: draftText(raw.newClient?.ubigeo, 6),
    },
    issueDate: isoDate(raw.issueDate),
    paymentMethod: raw.paymentMethod === 'credito' ? 'credito' : 'contado',
    dueDate: isoDate(raw.dueDate),
    currency: raw.currency === 'USD' ? 'USD' : 'PEN',
    exchangeRate: draftText(raw.exchangeRate, 20),
    priceIncludesIgv: raw.priceIncludesIgv !== false,
    applyDetraction: raw.applyDetraction !== false,
    items,
    notes: draftText(raw.notes, 500),
  };
}

function logActivity(db, entry) {
  if (!entry?.companyId) return;
  if (!Array.isArray(db.activity)) db.activity = [];
  db.activity.push({
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    ...entry,
  });
  if (db.activity.length > 300) db.activity.splice(0, db.activity.length - 300);
}

function normalizeCompany(db, body, existing = null) {
  const legalName = clean(body.legalName, 180);
  if (legalName.length < 2) bad('Ingresa la razón social o el nombre de la empresa.');
  const tradeName = clean(body.tradeName, 120) || legalName;
  const ruc = clean(body.ruc, 11).replace(/\s/g, '');
  if (!isValidRuc(ruc)) {
    bad('El RUC no es válido. Debe tener 11 dígitos y el dígito verificador correcto.');
  }
  if (db.companies.some((company) => company.ruc === ruc && company.id !== existing?.id)) {
    bad('Ya existe una empresa con ese RUC en tu libro.');
  }
  const address = clean(body.address, 220);
  if (address.length < 5) bad('Ingresa el domicilio fiscal de la empresa.');
  const district = clean(body.district, 80);
  const city = clean(body.city, 80);
  const region = clean(body.region, 80);
  if (!district || !city || !region) bad('Completa distrito, provincia y departamento del domicilio fiscal.');
  const ubigeo = clean(body.ubigeo, 6);
  if (!/^\d{6}$/.test(ubigeo)) bad('Ingresa el ubigeo de 6 dígitos del domicilio fiscal (por ejemplo, 150131).');
  const establishmentCode = clean(body.establishmentCode, 4) || '0000';
  if (!/^\d{4}$/.test(establishmentCode)) bad('El código de establecimiento SUNAT debe tener 4 dígitos (por ejemplo, 0000).');
  const detractionAccount = clean(body.detractionAccount, 40);
  if (detractionAccount && !/^[0-9][0-9\-\s]{5,29}$/.test(detractionAccount)) {
    bad('Revisa el número de cuenta de detracciones del Banco de la Nación.');
  }
  const email = clean(body.email, 120);
  if (email && !EMAIL_RE.test(email)) bad('El correo de la empresa no tiene un formato válido.');
  const seriesFactura = clean(body.seriesFactura, 4).toUpperCase() || 'F001';
  if (!/^F[0-9A-Z]{3}$/.test(seriesFactura)) {
    bad('La serie de facturas debe tener 4 caracteres y empezar con F (por ejemplo, F001).');
  }
  const seriesRHE = clean(body.seriesRHE, 4).toUpperCase() || 'E001';
  if (!/^E[0-9A-Z]{3}$/.test(seriesRHE)) {
    bad('La serie de recibos debe tener 4 caracteres y empezar con E (por ejemplo, E001).');
  }
  const regimeOptions = ['Régimen General', 'Régimen MYPE Tributario', 'Régimen Especial de Renta (RER)', 'Nuevo RUS'];
  const regime = regimeOptions.includes(body.regime) ? body.regime : 'Régimen General';
  return {
    legalName,
    tradeName,
    ruc,
    address,
    district,
    city,
    region,
    ubigeo,
    establishmentCode,
    detractionAccount,
    phone: clean(body.phone, 40),
    email,
    regime,
    seriesFactura,
    seriesRHE,
  };
}

function normalizeClient(db, body, existing = null) {
  const docType = body.docType === 'DNI' ? 'DNI' : body.docType === 'RUC' ? 'RUC' : null;
  if (!docType) bad('Selecciona si el documento es RUC o DNI.');
  const docNumber = clean(body.docNumber, 20).replace(/\s/g, '');
  if (!validateDocument(docType, docNumber)) {
    bad(docType === 'RUC'
      ? 'El RUC no es válido. Revisa los 11 dígitos y el dígito verificador.'
      : 'El DNI debe tener exactamente 8 dígitos.');
  }
  const name = clean(body.name, 180);
  if (name.length < 2) bad('Ingresa el nombre o la razón social del contacto.');
  const email = clean(body.email, 120);
  if (email && !EMAIL_RE.test(email)) bad('El correo del contacto no tiene un formato válido.');
  const ubigeo = clean(body.ubigeo, 6);
  if (ubigeo && !/^\d{6}$/.test(ubigeo)) bad('El ubigeo del contacto debe tener 6 dígitos (por ejemplo, 150131).');
  if (db.clients.some((client) => client.docType === docType && client.docNumber === docNumber && client.id !== existing?.id)) {
    bad(`Ya existe un contacto con ${docType} ${docNumber}.`);
  }
  return {
    docType,
    docNumber,
    name,
    address: clean(body.address, 220),
    email,
    phone: clean(body.phone, 40),
    ubigeo,
    district: clean(body.district, 80),
    city: clean(body.city, 80),
    region: clean(body.region, 80),
  };
}

function findCompany(db, companyId) {
  const company = db.companies.find((item) => item.id === companyId);
  if (!company) bad('Selecciona una empresa válida.');
  return company;
}

function resolveClient(db, body, allowedTypes) {
  if (body.clientId) {
    const client = db.clients.find((item) => item.id === body.clientId);
    if (!client) bad('El cliente seleccionado ya no existe. Elige otro.');
    if (!allowedTypes.includes(client.docType)) {
      if (allowedTypes.length === 1 && allowedTypes[0] === 'RUC') {
        bad('La factura electrónica se emite a un cliente con RUC. Para un cliente con DNI corresponde una boleta de venta, que no está incluida en esta versión.');
      }
      bad('El tipo de documento del cliente no es válido para este comprobante.');
    }
    return client;
  }

  const raw = body.newClient;
  if (!raw || typeof raw !== 'object') bad('Selecciona un cliente o registra uno nuevo.');

  if (raw.newClient === true) bad('Datos de cliente no válidos.');
  const docType = raw.docType === 'DNI' ? 'DNI' : 'RUC';
  if (!allowedTypes.includes(docType)) {
    bad('La factura electrónica se emite a un cliente con RUC. Para un cliente con DNI corresponde una boleta de venta, que no está incluida en esta versión.');
  }
  // Si el documento ya está en el directorio, reutilizamos ese contacto aunque
  // el usuario lo haya escrito como "nuevo" dentro del comprobante.
  const existingNumber = clean(raw.docNumber, 20).replace(/\s/g, '');
  if (!validateDocument(docType, existingNumber)) {
    bad(docType === 'RUC'
      ? 'El RUC no es válido. Revisa los 11 dígitos y el dígito verificador.'
      : 'El DNI debe tener exactamente 8 dígitos.');
  }
  const existing = db.clients.find(
    (client) => client.docType === docType && client.docNumber === existingNumber,
  );
  if (existing) return existing;
  const normalized = normalizeClient(db, { ...raw, docType });

  const created = {
    id: crypto.randomUUID(),
    ...normalized,
    createdAt: new Date().toISOString(),
  };
  db.clients.push(created);
  return created;
}

// --- Datos ---

app.get('/api/health', route((req, res) => {
  res.json({ ok: true, service: 'cierre-contable' });
}));

// --- Cuentas ---

app.post('/api/auth/register', route((req, res) => {
  const body = req.body || {};
  const name = clean(body.name, 80);
  const email = clean(body.email, 254).toLowerCase();
  const password = String(body.password ?? '');
  if (name.length < 2) bad('Ingresa tu nombre (al menos 2 caracteres).');
  if (!EMAIL_RE.test(email)) bad('Ingresa un correo electrónico válido.');
  if (password.length < 6) bad('La contraseña debe tener al menos 6 caracteres.');
  if (password.length > 100) bad('La contraseña es demasiado larga.');
  let created;
  try {
    created = registerUser({ name, email, password });
  } catch (error) {
    if (error.code === 'EMAIL_TAKEN') throw new HttpError(409, error.message);
    throw error;
  }
  const token = createSession(created.user.id);
  setSessionCookie(res, token);
  res.status(201).json({ user: created.user, recoveryCodes: created.recoveryCodes });
}));

app.post('/api/auth/login', route((req, res) => {
  const email = clean(req.body?.email, 254).toLowerCase();
  const password = String(req.body?.password ?? '');
  if (!email || !password) bad('Ingresa tu correo y tu contraseña.');
  const user = authenticateUser(email, password);
  if (!user) throw new HttpError(401, 'Correo o contraseña incorrectos.');
  const token = createSession(user.id);
  setSessionCookie(res, token);
  res.json({ user });
}));

app.post('/api/auth/logout', route((req, res) => {
  const token = readCookie(req, SESSION_COOKIE);
  destroySession(token);
  clearSessionCookie(res);
  res.json({ ok: true });
}));

app.get('/api/auth/me', route((req, res) => {
  const user = getUserBySession(readCookie(req, SESSION_COOKIE));
  if (!user) throw new HttpError(401, 'Inicia sesión para continuar.');
  res.json({ user });
}));

// Configuración pública de la pantalla de ingreso (sin secretos).
app.get('/api/auth/config', route((req, res) => {
  res.json({ emailRecovery: isMailConfigured() });
}));

// Recuperación por correo: paso 1, enviar un código de 6 dígitos.
app.post('/api/auth/recover/email', route(async (req, res) => {
  if (!isMailConfigured()) {
    bad('La recuperación por correo no está disponible en este servidor. Usa tus códigos de recuperación.');
  }
  const email = clean(req.body?.email, 254).toLowerCase();
  if (!EMAIL_RE.test(email)) bad('Ingresa un correo electrónico válido.');
  const reset = createEmailResetCode(email);
  if (reset.shouldSend) {
    try {
      await sendPasswordResetEmail({ to: email, name: reset.user.name, code: reset.code });
    } catch (error) {
      clearEmailReset(email);
      console.error('No se pudo enviar el correo de recuperación:', error.message);
      throw new HttpError(502, 'No se pudo enviar el correo en este momento. Prueba de nuevo o usa un código de recuperación.');
    }
  }
  res.json({ ok: true, message: RECOVER_EMAIL_SENT });
}));

// Recuperación por correo: paso 2, validar el código y definir la nueva contraseña.
app.post('/api/auth/reset/email', route((req, res) => {
  const email = clean(req.body?.email, 254).toLowerCase();
  const code = String(req.body?.code ?? '').replace(/\s/g, '');
  const newPassword = String(req.body?.newPassword ?? '');
  if (!EMAIL_RE.test(email)) bad('Ingresa un correo electrónico válido.');
  if (!/^\d{6}$/.test(code)) bad('Ingresa el código de 6 dígitos que te llegó por correo.');
  if (newPassword.length < 6) bad('La nueva contraseña debe tener al menos 6 caracteres.');
  if (newPassword.length > 100) bad('La contraseña es demasiado larga.');
  const result = resetWithEmailCode(email, code, newPassword);
  if (!result.ok) {
    if (result.reason === 'expired') throw new HttpError(400, 'El código venció. Pide uno nuevo.');
    if (result.reason === 'locked') throw new HttpError(429, 'Hubo demasiados intentos. Pide un código nuevo.');
    if (result.attemptsLeft === 1) throw new HttpError(400, 'Código incorrecto. Te queda 1 intento.');
    if (result.attemptsLeft != null) throw new HttpError(400, `Código incorrecto. Te quedan ${result.attemptsLeft} intentos.`);
    throw new HttpError(400, 'Código incorrecto o vencido. Pide uno nuevo.');
  }
  const token = createSession(result.user.id);
  setSessionCookie(res, token);
  res.json({ user: result.user });
}));

// Recuperación con un código de un solo uso guardado por el usuario.
app.post('/api/auth/reset/code', route((req, res) => {
  const email = clean(req.body?.email, 254).toLowerCase();
  const code = String(req.body?.code ?? '');
  const newPassword = String(req.body?.newPassword ?? '');
  if (!EMAIL_RE.test(email)) bad('Ingresa un correo electrónico válido.');
  if (!code.trim()) bad('Ingresa uno de tus códigos de recuperación.');
  if (newPassword.length < 6) bad('La nueva contraseña debe tener al menos 6 caracteres.');
  if (newPassword.length > 100) bad('La contraseña es demasiado larga.');
  const result = resetWithRecoveryCode(email, code, newPassword);
  if (!result.ok) {
    throw new HttpError(400, 'El correo o el código de recuperación no son válidos, o el código ya fue usado.');
  }
  const token = createSession(result.user.id);
  setSessionCookie(res, token);
  res.json({ user: result.user, remainingRecoveryCodes: result.remaining });
}));

// Todo lo demás en /api exige una sesión activa: cada cuenta ve solo su propio libro.
app.use('/api', (req, res, next) => {
  const publicAuthPaths = [
    '/health', '/auth/register', '/auth/login', '/auth/logout', '/auth/me', '/auth/config',
    '/auth/recover/email', '/auth/reset/email', '/auth/reset/code',
  ];
  if (publicAuthPaths.includes(req.path)) {
    return next();
  }
  const user = getUserBySession(readCookie(req, SESSION_COOKIE));
  if (!user) {
    return res.status(401).json({ error: 'Tu sesión expiró. Inicia sesión de nuevo para continuar.' });
  }
  req.user = user;
  req.userId = user.id;
  return next();
});

// --- Cuenta (requiere sesión) ---

app.post('/api/auth/recovery-codes', route((req, res) => {
  const recoveryCodes = regenerateRecoveryCodes(req.userId);
  if (!recoveryCodes) throw new HttpError(404, 'La cuenta no existe.');
  res.json({ recoveryCodes });
}));

// --- Datos ---

app.get('/api/bootstrap', route((req, res) => {
  const db = loadDb(req.userId);
  res.json({ ...db, user: req.user });
}));

app.post('/api/admin/reset', route((req, res) => {
  const mode = req.body?.mode === 'demo' ? 'demo' : 'empty';
  res.json({ ...resetDb(req.userId, mode), user: req.user });
}));

// --- Empresas ---

app.post('/api/companies', route((req, res) => {
  const db = loadDb(req.userId);
  const normalized = normalizeCompany(db, req.body || {});
  const company = {
    id: crypto.randomUUID(),
    ...normalized,
    color: COMPANY_COLORS[db.companies.length % COMPANY_COLORS.length],
    createdAt: new Date().toISOString(),
  };
  db.companies.push(company);
  logActivity(db, {
    companyId: company.id,
    type: 'company_created',
    title: 'Empresa creada',
    detail: `${company.tradeName || company.legalName} · RUC ${company.ruc}`,
    refType: 'company',
    refId: company.id,
  });
  saveDb(db);
  res.status(201).json(company);
}));

app.put('/api/companies/:id', route((req, res) => {
  const db = loadDb(req.userId);
  const index = db.companies.findIndex((company) => company.id === req.params.id);
  if (index === -1) notFound('La empresa no existe.');
  const normalized = normalizeCompany(db, req.body || {}, db.companies[index]);
  db.companies[index] = { ...db.companies[index], ...normalized };
  logActivity(db, {
    companyId: db.companies[index].id,
    type: 'company_updated',
    title: 'Datos de la empresa actualizados',
    detail: `${db.companies[index].tradeName || db.companies[index].legalName} · RUC ${db.companies[index].ruc}`,
    refType: 'company',
    refId: db.companies[index].id,
  });
  saveDb(db);
  res.json(db.companies[index]);
}));

// --- Contactos ---

app.post('/api/clients', route((req, res) => {
  const db = loadDb(req.userId);
  const normalized = normalizeClient(db, req.body || {});
  const client = {
    id: crypto.randomUUID(),
    ...normalized,
    createdAt: new Date().toISOString(),
  };
  db.clients.push(client);
  logActivity(db, {
    companyId: validCompanyId(db, req.body?.companyId),
    type: 'client_created',
    title: `Contacto agregado: ${client.name}`,
    detail: `${client.docType} ${client.docNumber}`,
    refType: 'client',
    refId: client.id,
  });
  saveDb(db);
  res.status(201).json(client);
}));

app.put('/api/clients/:id', route((req, res) => {
  const db = loadDb(req.userId);
  const index = db.clients.findIndex((client) => client.id === req.params.id);
  if (index === -1) notFound('El contacto no existe.');
  const normalized = normalizeClient(db, req.body || {}, db.clients[index]);
  db.clients[index] = { ...db.clients[index], ...normalized };
  logActivity(db, {
    companyId: validCompanyId(db, req.body?.companyId),
    type: 'client_updated',
    title: `Contacto actualizado: ${db.clients[index].name}`,
    detail: `${db.clients[index].docType} ${db.clients[index].docNumber}`,
    refType: 'client',
    refId: db.clients[index].id,
  });
  saveDb(db);
  res.json(db.clients[index]);
}));

app.delete('/api/clients/:id', route((req, res) => {
  const db = loadDb(req.userId);
  const client = db.clients.find((item) => item.id === req.params.id);
  if (!client) notFound('El contacto no existe.');
  const used = db.invoices.some((invoice) => invoice.clientId === client.id)
    || db.receipts.some((receipt) => receipt.clientId === client.id);
  if (used) bad('No se puede eliminar: el contacto tiene comprobantes asociados.');
  db.clients = db.clients.filter((item) => item.id !== client.id);
  logActivity(db, {
    companyId: validCompanyId(db, req.query.companyId),
    type: 'client_deleted',
    title: `Contacto eliminado: ${client.name}`,
    detail: `${client.docType} ${client.docNumber}`,
    refType: 'client',
    refId: client.id,
  });
  saveDb(db);
  res.json({ ok: true });
}));

// --- Facturas ---

app.post('/api/invoices', route((req, res) => {
  const body = req.body || {};
  const db = loadDb(req.userId);
  const company = findCompany(db, body.companyId);
  const client = resolveClient(db, body, ['RUC']);

  const issueDate = requireDate(body.issueDate, 'La fecha de emisión');
  const paymentMethod = body.paymentMethod === 'credito' ? 'credito' : 'contado';
  if (body.paymentMethod && !['contado', 'credito'].includes(body.paymentMethod)) {
    bad('La forma de pago debe ser contado o crédito.');
  }
  let dueDate = issueDate;
  if (paymentMethod === 'credito') {
    if (!body.dueDate) bad('Indica la fecha de vencimiento para una factura al crédito.');
    dueDate = requireDate(body.dueDate, 'La fecha de vencimiento');
    if (dueDate < issueDate) bad('La fecha de vencimiento no puede ser anterior a la fecha de emisión.');
  }

  const currency = body.currency === 'USD' ? 'USD' : 'PEN';
  if (body.currency && !['PEN', 'USD'].includes(body.currency)) bad('La moneda debe ser soles (PEN) o dólares (USD).');
  let exchangeRate = 1;
  if (currency === 'USD') {
    exchangeRate = Number(body.exchangeRate);
    if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
      bad('Ingresa un tipo de cambio válido (soles por dólar).');
    }
    exchangeRate = Math.round(exchangeRate * 10000) / 10000;
  }

  if (!Array.isArray(body.items) || body.items.length === 0) bad('Agrega al menos un producto o servicio.');
  if (body.items.length > 80) bad('Una factura puede tener como máximo 80 líneas en esta versión.');
  const items = body.items.map((item, index) => {
    const description = clean(item?.description, 500);
    if (!description) bad(`Completa la descripción de la línea ${index + 1}.`);
    const quantity = Number(item?.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) bad(`La cantidad de la línea ${index + 1} debe ser mayor a cero.`);
    const unitPrice = Number(item?.unitPrice);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) bad(`El precio de la línea ${index + 1} no es válido.`);
    const affectation = AFFECTATIONS.includes(item?.affectation) ? item.affectation : 'gravado';
    const unitCode = ['ZZ', 'NIU'].includes(item?.unitCode) ? item.unitCode : 'ZZ';
    return { description, quantity, unitPrice, affectation, unitCode };
  });

  const priceIncludesIgv = body.priceIncludesIgv !== false;
  const calc = calcInvoice(items, priceIncludesIgv);
  if (!(calc.total > 0)) bad('El importe total de la factura debe ser mayor a cero.');

  const series = company.seriesFactura;
  const number = nextCorrelative(db.invoices, company.id, series);
  const totalPen = round2(calc.total * exchangeRate);
  const igvPen = round2(calc.igv * exchangeRate);

  const wantsDetraction = body.hasDetraction === true;
  let detraction = null;
  if (wantsDetraction) {
    if (!calc.lines.every((line) => line.affectation === 'gravado')) {
      bad('La detracción SPOT solo aplica cuando todas las líneas están gravadas con IGV. Emite otra factura para las operaciones no sujetas.');
    }
    if (!(totalPen > 700)) {
      bad('La detracción SPOT aplica cuando el importe total de la factura supera S/ 700.');
    }
    const account = clean(company.detractionAccount, 40);
    if (!account) {
      bad('Registra tu cuenta de detracciones del Banco de la Nación en Configuración para emitir facturas con detracción.');
    }
    const det = calcDetraction(totalPen);
    const pendingAmount = round2(calc.total - (currency === 'USD' ? det.amountPen / exchangeRate : det.amountPen));
    if (!(pendingAmount > 0)) bad('El monto pendiente después de la detracción debe ser mayor a cero.');
    detraction = { ...det, account, pendingAmount };
  }

  const invoice = {
    id: crypto.randomUUID(),
    companyId: company.id,
    clientId: client.id,
    series,
    number,
    fullNumber: `${series}-${number}`,
    issueDate,
    dueDate,
    currency,
    exchangeRate,
    paymentMethod,
    priceIncludesIgv,
    items,
    lines: calc.lines,
    base: calc.base,
    igv: calc.igv,
    total: calc.total,
    gravadoBase: calc.gravadoBase,
    exoneradoBase: calc.exoneradoBase,
    inafectoBase: calc.inafectoBase,
    basePen: round2(totalPen - igvPen),
    igvPen,
    totalPen,
    notes: cleanMultiline(body.notes, 500),
    hasDetraction: Boolean(detraction),
    operationType: detraction ? '1001' : '0101',
    detraction,
    sunatStatus: 'pendiente',
    sentAt: null,
    acceptedAt: null,
    issuer: snapshotIssuer(company),
    client: snapshotClient(client),
    createdAt: new Date().toISOString(),
  };
  db.invoices.push(invoice);
  db.drafts = (db.drafts || []).filter((draft) => draft.companyId !== company.id);
  logActivity(db, {
    companyId: company.id,
    type: 'invoice_created',
    title: `Factura ${invoice.fullNumber} generada`,
    detail: `${client.name} · ${moneyText(invoice.total, currency)}${detraction ? ' · con detracción SPOT' : ''}`,
    refType: 'invoice',
    refId: invoice.id,
  });
  saveDb(db);
  res.status(201).json({ invoice, client });
}));

// Borrador de factura sin terminar: uno por empresa y por cuenta.
app.put('/api/invoices/draft', route((req, res) => {
  const db = loadDb(req.userId);
  const companyId = validCompanyId(db, req.body?.companyId);
  if (!companyId) bad('Selecciona una empresa válida para guardar el borrador.');
  const data = sanitizeDraft(req.body?.draft);
  if (!data) bad('El borrador no es válido.');
  const updatedAt = new Date().toISOString();
  db.drafts = (db.drafts || []).filter((draft) => draft.companyId !== companyId);
  db.drafts.push({ companyId, data, updatedAt });
  saveDb(db);
  res.json({ ok: true, updatedAt });
}));

app.delete('/api/invoices/draft', route((req, res) => {
  const db = loadDb(req.userId);
  const companyId = String(req.query?.companyId || '');
  db.drafts = (db.drafts || []).filter((draft) => draft.companyId !== companyId);
  saveDb(db);
  res.json({ ok: true });
}));

app.patch('/api/invoices/:id/status', route((req, res) => {
  const db = loadDb(req.userId);
  const invoice = db.invoices.find((item) => item.id === req.params.id);
  if (!invoice) notFound('La factura no existe.');
  const next = req.body?.sunatStatus;
  if (!['pendiente', 'enviada', 'aceptada'].includes(next)) bad('Estado de SUNAT no válido.');
  const previous = invoice.sunatStatus;
  invoice.sunatStatus = next;
  const now = new Date().toISOString();
  if (next === 'pendiente') {
    invoice.sentAt = null;
    invoice.acceptedAt = null;
  } else {
    invoice.sentAt = invoice.sentAt || now;
    invoice.acceptedAt = next === 'aceptada' ? (invoice.acceptedAt || now) : null;
  }
  if (previous !== next) {
    const action = next === 'enviada'
      ? 'marcada como enviada a SUNAT'
      : next === 'aceptada' ? 'aceptada por SUNAT' : 'devuelta a pendiente';
    logActivity(db, {
      companyId: invoice.companyId,
      type: 'invoice_status',
      title: `Factura ${invoice.fullNumber} ${action}`,
      detail: `${invoice.client.name} · ${moneyText(invoice.total, invoice.currency)}`,
      refType: 'invoice',
      refId: invoice.id,
    });
  }
  saveDb(db);
  res.json(invoice);
}));

app.get('/api/invoices/:id/pdf', route((req, res) => {
  const db = loadDb(req.userId);
  const invoice = db.invoices.find((item) => item.id === req.params.id);
  if (!invoice) notFound('La factura no existe.');
  if (!invoice.issuer) {
    const company = db.companies.find((item) => item.id === invoice.companyId);
    if (!company) notFound('No se encontraron los datos del emisor.');
    invoice.issuer = snapshotIssuer(company);
  }
  const doc = createInvoicePdf(invoice);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${invoice.fullNumber}.pdf"`);
  res.setHeader('Cache-Control', 'no-store');
  doc.pipe(res);
  doc.end();
}));

app.get('/api/invoices/:id/xml', route((req, res) => {
  const db = loadDb(req.userId);
  const invoice = db.invoices.find((item) => item.id === req.params.id);
  if (!invoice) notFound('La factura no existe.');
  if (!invoice.issuer) {
    const company = db.companies.find((item) => item.id === invoice.companyId);
    if (!company) notFound('No se encontraron los datos del emisor.');
    invoice.issuer = snapshotIssuer(company);
  }
  if (!/^\d{6}$/.test(String(invoice.issuer?.ubigeo || ''))) {
    bad('Completa el ubigeo de 6 dígitos de la empresa en Configuración para generar el XML.');
  }
  const xml = buildInvoiceXml(invoice);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${invoice.fullNumber}.xml"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(xml);
}));

// --- Recibos por honorarios ---

app.post('/api/receipts', route((req, res) => {
  const body = req.body || {};
  const db = loadDb(req.userId);
  const company = findCompany(db, body.companyId);
  if (!String(company.ruc).startsWith('10')) {
    bad('El recibo por honorarios lo emite una persona natural con RUC que empieza en 10. Cambia a un perfil profesional o registra uno en Configuración.');
  }
  const client = resolveClient(db, body, ['RUC', 'DNI']);

  const issueDate = requireDate(body.issueDate, 'La fecha de emisión');
  const paymentMethod = body.paymentMethod === 'credito' ? 'credito' : 'contado';
  if (body.paymentMethod && !['contado', 'credito'].includes(body.paymentMethod)) {
    bad('La forma de pago debe ser contado o crédito.');
  }
  let dueDate = issueDate;
  if (paymentMethod === 'credito') {
    if (!body.dueDate) bad('Indica la fecha de vencimiento para un recibo al crédito.');
    dueDate = requireDate(body.dueDate, 'La fecha de vencimiento');
    if (dueDate < issueDate) bad('La fecha de vencimiento no puede ser anterior a la fecha de emisión.');
  }

  const serviceDescription = cleanMultiline(body.serviceDescription, 500);
  if (serviceDescription.length < 3) bad('Describe el servicio profesional prestado.');
  const amount = round2(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) bad('El monto de los honorarios debe ser mayor a cero.');
  if (amount > 99999999.99) bad('El monto de los honorarios es demasiado alto.');

  const isAgentRetention = body.isAgentRetention !== false;
  const hasSuspension = Boolean(body.hasSuspension);
  const calc = calcReceipt({ amount, isAgentRetention, hasSuspension });

  const series = company.seriesRHE;
  const number = nextCorrelative(db.receipts, company.id, series);
  const receipt = {
    id: crypto.randomUUID(),
    companyId: company.id,
    clientId: client.id,
    series,
    number,
    fullNumber: `${series}-${number}`,
    issueDate,
    dueDate,
    serviceDescription,
    amount,
    isAgentRetention,
    hasSuspension,
    retention: calc.retention,
    netAmount: calc.net,
    retentionReason: calc.reason,
    paymentMethod,
    sunatStatus: 'pendiente',
    registeredAt: null,
    issuer: snapshotIssuer(company),
    client: snapshotClient(client),
    createdAt: new Date().toISOString(),
  };
  db.receipts.push(receipt);
  logActivity(db, {
    companyId: company.id,
    type: 'receipt_created',
    title: `Recibo ${receipt.fullNumber} generado`,
    detail: `${client.name} · ${moneyText(receipt.amount)}${receipt.retention > 0 ? ` · retención ${moneyText(receipt.retention)}` : ''}`,
    refType: 'receipt',
    refId: receipt.id,
  });
  saveDb(db);
  res.status(201).json({ receipt, client });
}));

app.patch('/api/receipts/:id/status', route((req, res) => {
  const db = loadDb(req.userId);
  const receipt = db.receipts.find((item) => item.id === req.params.id);
  if (!receipt) notFound('El recibo no existe.');
  const next = req.body?.sunatStatus;
  if (!['pendiente', 'registrado'].includes(next)) bad('Estado de registro no válido.');
  const previous = receipt.sunatStatus;
  receipt.sunatStatus = next;
  receipt.registeredAt = next === 'registrado' ? (receipt.registeredAt || new Date().toISOString()) : null;
  if (previous !== next) {
    logActivity(db, {
      companyId: receipt.companyId,
      type: 'receipt_status',
      title: `Recibo ${receipt.fullNumber} ${next === 'registrado' ? 'marcado como registrado en SUNAT' : 'devuelto a por registrar'}`,
      detail: `${receipt.client.name} · ${moneyText(receipt.amount)}`,
      refType: 'receipt',
      refId: receipt.id,
    });
  }
  saveDb(db);
  res.json(receipt);
}));

app.get('/api/receipts/:id/pdf', route((req, res) => {
  const db = loadDb(req.userId);
  const receipt = db.receipts.find((item) => item.id === req.params.id);
  if (!receipt) notFound('El recibo no existe.');
  if (!receipt.issuer) {
    const company = db.companies.find((item) => item.id === receipt.companyId);
    if (!company) notFound('No se encontraron los datos del emisor.');
    receipt.issuer = snapshotIssuer(company);
  }
  const doc = createReceiptPdf(receipt);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${receipt.fullNumber}.pdf"`);
  res.setHeader('Cache-Control', 'no-store');
  doc.pipe(res);
  doc.end();
}));

// --- Gastos ---

app.post('/api/expenses', route((req, res) => {
  const body = req.body || {};
  const db = loadDb(req.userId);
  const company = findCompany(db, body.companyId);
  const date = requireDate(body.date, 'La fecha del gasto');
  const description = clean(body.description, 200);
  if (description.length < 2) bad('Describe el gasto.');
  const category = clean(body.category, 40) || 'Otros';
  const amount = round2(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) bad('El importe del gasto debe ser mayor a cero.');
  if (amount > 1e9) bad('El importe del gasto es demasiado alto.');
  const creditIgv = body.creditIgv !== false;
  const base = creditIgv ? round2(amount / 1.18) : amount;
  const igv = creditIgv ? round2(amount - base) : 0;

  const expense = {
    id: crypto.randomUUID(),
    companyId: company.id,
    date,
    category,
    description,
    amount,
    creditIgv,
    base,
    igv,
    createdAt: new Date().toISOString(),
  };
  db.expenses.push(expense);
  logActivity(db, {
    companyId: company.id,
    type: 'expense_created',
    title: `Gasto registrado: ${expense.description}`,
    detail: `${expense.category} · ${moneyText(expense.amount)}`,
    refType: 'expense',
    refId: expense.id,
  });
  saveDb(db);
  res.status(201).json(expense);
}));

app.delete('/api/expenses/:id', route((req, res) => {
  const db = loadDb(req.userId);
  const expense = db.expenses.find((item) => item.id === req.params.id);
  if (!expense) notFound('El gasto no existe.');
  db.expenses = db.expenses.filter((item) => item.id !== expense.id);
  logActivity(db, {
    companyId: expense.companyId,
    type: 'expense_deleted',
    title: `Gasto eliminado: ${expense.description}`,
    detail: moneyText(expense.amount),
    refType: 'expense',
    refId: expense.id,
  });
  saveDb(db);
  res.json({ ok: true });
}));

// --- API no encontrada y archivos estáticos ---

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada.' });
});

const distDir = path.resolve(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('*', (req, res) => {
    res.status(503).type('text/plain').send('La interfaz aún no está compilada. Ejecuta "npm run build" y reinicia el servidor.');
  });
}

// Errores
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message });
  }
  if (error?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'El contenido enviado no es un JSON válido.' });
  }
  console.error(error);
  return res.status(500).json({ error: 'Ocurrió un error interno. Intenta de nuevo.' });
});

export default app;
