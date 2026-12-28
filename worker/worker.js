// API y servidor de Cierre · Contabilidad para Perú para Cloudflare Workers.
// Los archivos estáticos se sirven desde env.ASSETS y los datos viven en D1 (env.DB).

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
import { buildInvoiceXml } from '../server/xml.js';
import {
  authenticateUser,
  createSession,
  destroySession,
  ensureReady,
  getUserBySession,
  loadBook,
  regenerateRecoveryCodes,
  registerUser,
  resetBook,
  resetWithRecoveryCode,
  saveBook,
} from './store.js';
import { createInvoicePdf, createReceiptPdf } from './pdf.js';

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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RECOVER_EMAIL_SENT = 'Si el correo está registrado, te enviamos un código de 6 dígitos. Revisa también la carpeta de spam.';
const EMAIL_RECOVERY_OFF = 'La recuperación por correo no está disponible en este servidor. Usa tus códigos de recuperación.';
const SESSION_COOKIE = 'cierre_session';
const SESSION_MAX_AGE = 30 * 24 * 60 * 60;
const COMPANY_COLORS = ['#C7452D', '#0E6B5C', '#B7791F', '#2A4F7A', '#7A3E65', '#3D5A40'];

function json(data, status = 200, headers = {}) {
  const h = new Headers(headers);
  h.set('Content-Type', 'application/json; charset=utf-8');
  h.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(data), { status, headers: h });
}

function fileResponse(body, type, filename) {
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': type,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}

function cookieHeader(request, token) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE}${secure}`;
}

function clearCookieHeader(request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

function readCookie(request, name) {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      const raw = part.slice(index + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return '';
}

function clean(value, max = 500) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
}

function cleanMultiline(value, max = 500) {
  return String(value ?? '').trim().slice(0, max);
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

function moneyText(value, currency = 'PEN') {
  const number = Number(value) || 0;
  const formatted = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(number));
  return `${number < 0 ? '-' : ''}${currency === 'USD' ? 'US$' : 'S/'} ${formatted}`;
}

function validCompanyId(db, value) {
  return db.companies.some((company) => company.id === value) ? value : null;
}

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
  db.activity.push({ id: crypto.randomUUID(), createdAt: new Date().toISOString(), ...entry });
  if (db.activity.length > 300) db.activity.splice(0, db.activity.length - 300);
}

function normalizeCompany(db, body, existing = null) {
  const legalName = clean(body.legalName, 180);
  if (legalName.length < 2) bad('Ingresa la razón social o el nombre de la empresa.');
  const tradeName = clean(body.tradeName, 120) || legalName;
  const ruc = clean(body.ruc, 11).replace(/\s/g, '');
  if (!isValidRuc(ruc)) bad('El RUC no es válido. Debe tener 11 dígitos y el dígito verificador correcto.');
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
  if (!/^F[0-9A-Z]{3}$/.test(seriesFactura)) bad('La serie de facturas debe tener 4 caracteres y empezar con F (por ejemplo, F001).');
  const seriesRHE = clean(body.seriesRHE, 4).toUpperCase() || 'E001';
  if (!/^E[0-9A-Z]{3}$/.test(seriesRHE)) bad('La serie de recibos debe tener 4 caracteres y empezar con E (por ejemplo, E001).');
  const regimeOptions = ['Régimen General', 'Régimen MYPE Tributario', 'Régimen Especial de Renta (RER)', 'Nuevo RUS'];
  const regime = regimeOptions.includes(body.regime) ? body.regime : 'Régimen General';
  return {
    legalName, tradeName, ruc, address, district, city, region, ubigeo, establishmentCode,
    detractionAccount, phone: clean(body.phone, 40), email, regime, seriesFactura, seriesRHE,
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
    docType, docNumber, name,
    address: clean(body.address, 220), email, phone: clean(body.phone, 40), ubigeo,
    district: clean(body.district, 80), city: clean(body.city, 80), region: clean(body.region, 80),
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
  const existingNumber = clean(raw.docNumber, 20).replace(/\s/g, '');
  if (!validateDocument(docType, existingNumber)) {
    bad(docType === 'RUC'
      ? 'El RUC no es válido. Revisa los 11 dígitos y el dígito verificador.'
      : 'El DNI debe tener exactamente 8 dígitos.');
  }
  const existing = db.clients.find((client) => client.docType === docType && client.docNumber === existingNumber);
  if (existing) return existing;
  const normalized = normalizeClient(db, { ...raw, docType });
  const created = { id: crypto.randomUUID(), ...normalized, createdAt: new Date().toISOString() };
  db.clients.push(created);
  return created;
}

async function routeApi({ request, env, path, method, body, user, token }) {
  // --- Cuentas ---

  if (path === '/api/auth/register' && method === 'POST') {
    const name = clean(body.name, 80);
    const email = clean(body.email, 254).toLowerCase();
    const password = String(body.password ?? '');
    if (name.length < 2) bad('Ingresa tu nombre (al menos 2 caracteres).');
    if (!EMAIL_RE.test(email)) bad('Ingresa un correo electrónico válido.');
    if (password.length < 6) bad('La contraseña debe tener al menos 6 caracteres.');
    if (password.length > 100) bad('La contraseña es demasiado larga.');
    let created;
    try {
      created = await registerUser(env, { name, email, password });
    } catch (error) {
      if (error.code === 'EMAIL_TAKEN') throw new HttpError(409, error.message);
      throw error;
    }
    const session = await createSession(env, created.user.id);
    return json({ user: created.user, recoveryCodes: created.recoveryCodes }, 201, { 'Set-Cookie': cookieHeader(request, session) });
  }

  if (path === '/api/auth/login' && method === 'POST') {
    const email = clean(body.email, 254).toLowerCase();
    const password = String(body.password ?? '');
    if (!email || !password) bad('Ingresa tu correo y tu contraseña.');
    const found = await authenticateUser(env, email, password);
    if (!found) throw new HttpError(401, 'Correo o contraseña incorrectos.');
    const session = await createSession(env, found.id);
    return json({ user: found }, 200, { 'Set-Cookie': cookieHeader(request, session) });
  }

  if (path === '/api/auth/logout' && method === 'POST') {
    await destroySession(env, token);
    return json({ ok: true }, 200, { 'Set-Cookie': clearCookieHeader(request) });
  }

  if (path === '/api/auth/me' && method === 'GET') {
    if (!user) throw new HttpError(401, 'Inicia sesión para continuar.');
    return json({ user });
  }

  if (path === '/api/auth/config' && method === 'GET') {
    return json({ emailRecovery: false });
  }

  if ((path === '/api/auth/recover/email' || path === '/api/auth/reset/email') && method === 'POST') {
    return json({ ok: false, message: EMAIL_RECOVERY_OFF, error: EMAIL_RECOVERY_OFF }, 400);
  }

  if (path === '/api/auth/reset/code' && method === 'POST') {
    const email = clean(body.email, 254).toLowerCase();
    const code = String(body.code ?? '');
    const newPassword = String(body.newPassword ?? '');
    if (!EMAIL_RE.test(email)) bad('Ingresa un correo electrónico válido.');
    if (!code.trim()) bad('Ingresa uno de tus códigos de recuperación.');
    if (newPassword.length < 6) bad('La nueva contraseña debe tener al menos 6 caracteres.');
    if (newPassword.length > 100) bad('La contraseña es demasiado larga.');
    const result = await resetWithRecoveryCode(env, email, code, newPassword);
    if (!result.ok) throw new HttpError(400, 'El correo o el código de recuperación no son válidos, o el código ya fue usado.');
    const session = await createSession(env, result.user.id);
    return json({ user: result.user, remainingRecoveryCodes: result.remaining }, 200, { 'Set-Cookie': cookieHeader(request, session) });
  }

  if (path === '/api/auth/recovery-codes' && method === 'POST') {
    const recoveryCodes = await regenerateRecoveryCodes(env, user.id);
    if (!recoveryCodes) throw new HttpError(404, 'La cuenta no existe.');
    return json({ recoveryCodes });
  }

  const userId = user.id;

  if (path === '/api/bootstrap' && method === 'GET') {
    const book = await loadBook(env, userId);
    return json({ ...book, user });
  }

  if (path === '/api/admin/reset' && method === 'POST') {
    const mode = body.mode === 'demo' ? 'demo' : 'empty';
    const book = await resetBook(env, userId, mode);
    return json({ ...book, user });
  }

  // --- Empresas ---

  if (path === '/api/companies' && method === 'POST') {
    const book = await loadBook(env, userId);
    const normalized = normalizeCompany(book, body);
    const company = {
      id: crypto.randomUUID(),
      ...normalized,
      color: COMPANY_COLORS[book.companies.length % COMPANY_COLORS.length],
      createdAt: new Date().toISOString(),
    };
    book.companies.push(company);
    logActivity(book, {
      companyId: company.id,
      type: 'company_created',
      title: 'Empresa creada',
      detail: `${company.tradeName || company.legalName} · RUC ${company.ruc}`,
      refType: 'company',
      refId: company.id,
    });
    await saveBook(env, userId, book);
    return json(company, 201);
  }

  let match;
  if ((match = path.match(/^\/api\/companies\/([^/]+)$/)) && method === 'PUT') {
    const id = decodeURIComponent(match[1]);
    const book = await loadBook(env, userId);
    const index = book.companies.findIndex((company) => company.id === id);
    if (index === -1) notFound('La empresa no existe.');
    const normalized = normalizeCompany(book, body, book.companies[index]);
    book.companies[index] = { ...book.companies[index], ...normalized };
    logActivity(book, {
      companyId: book.companies[index].id,
      type: 'company_updated',
      title: 'Datos de la empresa actualizados',
      detail: `${book.companies[index].tradeName || book.companies[index].legalName} · RUC ${book.companies[index].ruc}`,
      refType: 'company',
      refId: book.companies[index].id,
    });
    await saveBook(env, userId, book);
    return json(book.companies[index]);
  }

  // --- Contactos ---

  if (path === '/api/clients' && method === 'POST') {
    const book = await loadBook(env, userId);
    const normalized = normalizeClient(book, body);
    const client = { id: crypto.randomUUID(), ...normalized, createdAt: new Date().toISOString() };
    book.clients.push(client);
    logActivity(book, {
      companyId: validCompanyId(book, body.companyId),
      type: 'client_created',
      title: `Contacto agregado: ${client.name}`,
      detail: `${client.docType} ${client.docNumber}`,
      refType: 'client',
      refId: client.id,
    });
    await saveBook(env, userId, book);
    return json(client, 201);
  }

  if ((match = path.match(/^\/api\/clients\/([^/]+)$/)) && method === 'PUT') {
    const id = decodeURIComponent(match[1]);
    const book = await loadBook(env, userId);
    const index = book.clients.findIndex((client) => client.id === id);
    if (index === -1) notFound('El contacto no existe.');
    const normalized = normalizeClient(book, body, book.clients[index]);
    book.clients[index] = { ...book.clients[index], ...normalized };
    logActivity(book, {
      companyId: validCompanyId(book, body.companyId),
      type: 'client_updated',
      title: `Contacto actualizado: ${book.clients[index].name}`,
      detail: `${book.clients[index].docType} ${book.clients[index].docNumber}`,
      refType: 'client',
      refId: book.clients[index].id,
    });
    await saveBook(env, userId, book);
    return json(book.clients[index]);
  }

  if ((match = path.match(/^\/api\/clients\/([^/]+)$/)) && method === 'DELETE') {
    const id = decodeURIComponent(match[1]);
    const book = await loadBook(env, userId);
    const client = book.clients.find((item) => item.id === id);
    if (!client) notFound('El contacto no existe.');
    const used = book.invoices.some((invoice) => invoice.clientId === client.id)
      || book.receipts.some((receipt) => receipt.clientId === client.id);
    if (used) bad('No se puede eliminar: el contacto tiene comprobantes asociados.');
    book.clients = book.clients.filter((item) => item.id !== client.id);
    logActivity(book, {
      companyId: validCompanyId(book, new URL(request.url).searchParams.get('companyId')),
      type: 'client_deleted',
      title: `Contacto eliminado: ${client.name}`,
      detail: `${client.docType} ${client.docNumber}`,
      refType: 'client',
      refId: client.id,
    });
    await saveBook(env, userId, book);
    return json({ ok: true });
  }

  // --- Facturas ---

  if (path === '/api/invoices' && method === 'POST') {
    const book = await loadBook(env, userId);
    const company = findCompany(book, body.companyId);
    const client = resolveClient(book, body, ['RUC']);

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
      if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) bad('Ingresa un tipo de cambio válido (soles por dólar).');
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
    const number = nextCorrelative(book.invoices, company.id, series);
    const totalPen = round2(calc.total * exchangeRate);
    const igvPen = round2(calc.igv * exchangeRate);

    const wantsDetraction = body.hasDetraction === true;
    let detraction = null;
    if (wantsDetraction) {
      if (!calc.lines.every((item) => item.affectation === 'gravado')) {
        bad('La detracción SPOT solo aplica cuando todas las líneas están gravadas con IGV. Emite otra factura para las operaciones no sujetas.');
      }
      if (!(totalPen > 700)) bad('La detracción SPOT aplica cuando el importe total de la factura supera S/ 700.');
      const account = clean(company.detractionAccount, 40);
      if (!account) bad('Registra tu cuenta de detracciones del Banco de la Nación en Configuración para emitir facturas con detracción.');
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
    book.invoices.push(invoice);
    book.drafts = (book.drafts || []).filter((draft) => draft.companyId !== company.id);
    logActivity(book, {
      companyId: company.id,
      type: 'invoice_created',
      title: `Factura ${invoice.fullNumber} generada`,
      detail: `${client.name} · ${moneyText(invoice.total, currency)}${detraction ? ' · con detracción SPOT' : ''}`,
      refType: 'invoice',
      refId: invoice.id,
    });
    await saveBook(env, userId, book);
    return json({ invoice, client }, 201);
  }

  if (path === '/api/invoices/draft' && method === 'PUT') {
    const book = await loadBook(env, userId);
    const companyId = validCompanyId(book, body.companyId);
    if (!companyId) bad('Selecciona una empresa válida para guardar el borrador.');
    const data = sanitizeDraft(body.draft);
    if (!data) bad('El borrador no es válido.');
    const updatedAt = new Date().toISOString();
    book.drafts = (book.drafts || []).filter((draft) => draft.companyId !== companyId);
    book.drafts.push({ companyId, data, updatedAt });
    await saveBook(env, userId, book);
    return json({ ok: true, updatedAt });
  }

  if (path === '/api/invoices/draft' && method === 'DELETE') {
    const book = await loadBook(env, userId);
    const companyId = String(new URL(request.url).searchParams.get('companyId') || '');
    book.drafts = (book.drafts || []).filter((draft) => draft.companyId !== companyId);
    await saveBook(env, userId, book);
    return json({ ok: true });
  }

  if ((match = path.match(/^\/api\/invoices\/([^/]+)\/status$/)) && method === 'PATCH') {
    const id = decodeURIComponent(match[1]);
    const book = await loadBook(env, userId);
    const invoice = book.invoices.find((item) => item.id === id);
    if (!invoice) notFound('La factura no existe.');
    const next = body.sunatStatus;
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
      logActivity(book, {
        companyId: invoice.companyId,
        type: 'invoice_status',
        title: `Factura ${invoice.fullNumber} ${action}`,
        detail: `${invoice.client.name} · ${moneyText(invoice.total, invoice.currency)}`,
        refType: 'invoice',
        refId: invoice.id,
      });
    }
    await saveBook(env, userId, book);
    return json(invoice);
  }

  if ((match = path.match(/^\/api\/invoices\/([^/]+)\/(pdf|xml)$/)) && method === 'GET') {
    const id = decodeURIComponent(match[1]);
    const kind = match[2];
    const book = await loadBook(env, userId);
    const invoice = book.invoices.find((item) => item.id === id);
    if (!invoice) notFound('La factura no existe.');
    if (!invoice.issuer) {
      const company = book.companies.find((item) => item.id === invoice.companyId);
      if (!company) notFound('No se encontraron los datos del emisor.');
      invoice.issuer = snapshotIssuer(company);
    }
    if (kind === 'pdf') {
      const bytes = await createInvoicePdf(invoice);
      return fileResponse(bytes, 'application/pdf', `${invoice.fullNumber}.pdf`);
    }
    if (!/^\d{6}$/.test(String(invoice.issuer?.ubigeo || ''))) {
      bad('Completa el ubigeo de 6 dígitos de la empresa en Configuración para generar el XML.');
    }
    const xml = buildInvoiceXml(invoice);
    return fileResponse(xml, 'application/xml; charset=utf-8', `${invoice.fullNumber}.xml`);
  }

  // --- Recibos por honorarios ---

  if (path === '/api/receipts' && method === 'POST') {
    const book = await loadBook(env, userId);
    const company = findCompany(book, body.companyId);
    if (!String(company.ruc).startsWith('10')) {
      bad('El recibo por honorarios lo emite una persona natural con RUC que empieza en 10. Cambia a un perfil profesional o registra uno en Configuración.');
    }
    const client = resolveClient(book, body, ['RUC', 'DNI']);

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
    const number = nextCorrelative(book.receipts, company.id, series);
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
    book.receipts.push(receipt);
    logActivity(book, {
      companyId: company.id,
      type: 'receipt_created',
      title: `Recibo ${receipt.fullNumber} generado`,
      detail: `${client.name} · ${moneyText(receipt.amount)}${receipt.retention > 0 ? ` · retención ${moneyText(receipt.retention)}` : ''}`,
      refType: 'receipt',
      refId: receipt.id,
    });
    await saveBook(env, userId, book);
    return json({ receipt, client }, 201);
  }

  if ((match = path.match(/^\/api\/receipts\/([^/]+)\/status$/)) && method === 'PATCH') {
    const id = decodeURIComponent(match[1]);
    const book = await loadBook(env, userId);
    const receipt = book.receipts.find((item) => item.id === id);
    if (!receipt) notFound('El recibo no existe.');
    const next = body.sunatStatus;
    if (!['pendiente', 'registrado'].includes(next)) bad('Estado de registro no válido.');
    const previous = receipt.sunatStatus;
    receipt.sunatStatus = next;
    receipt.registeredAt = next === 'registrado' ? (receipt.registeredAt || new Date().toISOString()) : null;
    if (previous !== next) {
      logActivity(book, {
        companyId: receipt.companyId,
        type: 'receipt_status',
        title: `Recibo ${receipt.fullNumber} ${next === 'registrado' ? 'marcado como registrado en SUNAT' : 'devuelto a por registrar'}`,
        detail: `${receipt.client.name} · ${moneyText(receipt.amount)}`,
        refType: 'receipt',
        refId: receipt.id,
      });
    }
    await saveBook(env, userId, book);
    return json(receipt);
  }

  if ((match = path.match(/^\/api\/receipts\/([^/]+)\/pdf$/)) && method === 'GET') {
    const id = decodeURIComponent(match[1]);
    const book = await loadBook(env, userId);
    const receipt = book.receipts.find((item) => item.id === id);
    if (!receipt) notFound('El recibo no existe.');
    if (!receipt.issuer) {
      const company = book.companies.find((item) => item.id === receipt.companyId);
      if (!company) notFound('No se encontraron los datos del emisor.');
      receipt.issuer = snapshotIssuer(company);
    }
    const bytes = await createReceiptPdf(receipt);
    return fileResponse(bytes, 'application/pdf', `${receipt.fullNumber}.pdf`);
  }

  // --- Gastos ---

  if (path === '/api/expenses' && method === 'POST') {
    const book = await loadBook(env, userId);
    const company = findCompany(book, body.companyId);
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
    book.expenses.push(expense);
    logActivity(book, {
      companyId: company.id,
      type: 'expense_created',
      title: `Gasto registrado: ${expense.description}`,
      detail: `${expense.category} · ${moneyText(expense.amount)}`,
      refType: 'expense',
      refId: expense.id,
    });
    await saveBook(env, userId, book);
    return json(expense, 201);
  }

  if ((match = path.match(/^\/api\/expenses\/([^/]+)$/)) && method === 'DELETE') {
    const id = decodeURIComponent(match[1]);
    const book = await loadBook(env, userId);
    const expense = book.expenses.find((item) => item.id === id);
    if (!expense) notFound('El gasto no existe.');
    book.expenses = book.expenses.filter((item) => item.id !== expense.id);
    logActivity(book, {
      companyId: expense.companyId,
      type: 'expense_deleted',
      title: `Gasto eliminado: ${expense.description}`,
      detail: moneyText(expense.amount),
      refType: 'expense',
      refId: expense.id,
    });
    await saveBook(env, userId, book);
    return json({ ok: true });
  }

  return json({ error: 'Ruta no encontrada.' }, 404);
}

const PUBLIC_PATHS = new Set([
  '/api/health', '/api/auth/register', '/api/auth/login', '/api/auth/logout',
  '/api/auth/config', '/api/auth/recover/email', '/api/auth/reset/email', '/api/auth/reset/code',
]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (!path.startsWith('/api/') && path !== '/api') {
      return env.ASSETS.fetch(request);
    }

    try {
      if (path === '/api/health') return json({ ok: true, service: 'cierre-contable' });
      await ensureReady(env);
      const method = request.method;
      let body = {};
      if (method !== 'GET' && method !== 'HEAD') {
        const raw = await request.text();
        if (raw) {
          try {
            body = JSON.parse(raw);
          } catch {
            throw new HttpError(400, 'El contenido enviado no es un JSON válido.');
          }
        }
        if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
      }
      const token = readCookie(request, SESSION_COOKIE);
      if (path === '/api/auth/me') {
        const current = await getUserBySession(env, token);
        if (!current) throw new HttpError(401, 'Inicia sesión para continuar.');
        return json({ user: current });
      }
      let user = null;
      if (!PUBLIC_PATHS.has(path)) {
        user = await getUserBySession(env, token);
        if (!user) {
          return json({ error: 'Tu sesión expiró. Inicia sesión de nuevo para continuar.' }, 401);
        }
      }
      return await routeApi({ request, env, path, method, body, user, token });
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error('Error en la API:', error && error.stack ? error.stack : error);
      return json({ error: 'Ocurrió un error interno. Intenta de nuevo.' }, 500);
    }
  },
};
