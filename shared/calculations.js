// Cálculos compartidos entre el navegador y el servidor.
// Las reglas están basadas en las guías y páginas oficiales de SUNAT (Perú).

export const IGV_RATE = 0.18;
export const RETENTION_RATE = 0.08;
export const RETENTION_THRESHOLD = 1500;
export const AFFECTATIONS = ['gravado', 'exonerado', 'inafecto'];
export const DETRACTION_CODE = '022';
export const DETRACTION_PERCENT = 12;
export const DETRACTION_RATE = 0.12;
export const DETRACTION_MIN_TOTAL_PEN = 700;
export const UNIT_CODES = [
  { value: 'ZZ', label: 'ZZ · Servicio' },
  { value: 'NIU', label: 'NIU · Unidad' },
];

// Detracción SPOT para «otros servicios empresariales» (código 022).
// Se calcula en soles sobre el total de la factura con IGV.
export function calcDetraction(totalPen) {
  return {
    code: DETRACTION_CODE,
    percent: DETRACTION_PERCENT,
    amountPen: round2(Number(totalPen) * DETRACTION_RATE),
  };
}

export function isDetractionEligible(totalPen) {
  return Number(totalPen) > DETRACTION_MIN_TOTAL_PEN;
}

export function round2(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function isRucFormat(value) {
  return /^\d{11}$/.test(String(value || '').trim());
}

// Dígito verificador del RUC peruano (módulo 11).
export function isValidRuc(value) {
  const ruc = String(value || '').trim();
  if (!isRucFormat(ruc)) return false;
  if (!/^(10|15|17|20)/.test(ruc)) return false;
  const factors = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 10; i += 1) sum += Number(ruc[i]) * factors[i];
  let digit = 11 - (sum % 11);
  if (digit === 10) digit = 0;
  if (digit === 11) digit = 1;
  return digit === Number(ruc[10]);
}

export function isValidDni(value) {
  return /^\d{8}$/.test(String(value || '').trim());
}

export function validateDocument(docType, docNumber) {
  const number = String(docNumber || '').trim();
  if (docType === 'RUC') return isValidRuc(number);
  if (docType === 'DNI') return isValidDni(number);
  return false;
}

export function documentLabel(docType) {
  if (docType === 'RUC') return 'RUC';
  if (docType === 'DNI') return 'DNI';
  return 'Documento';
}

// Calcula una línea. unitPrice es el precio unitario tal como lo ingresó el usuario:
// con IGV incluido si priceIncludesIgv es true, o sin IGV si es false.
export function calcLine(item, priceIncludesIgv) {
  const quantity = Number(item.quantity) || 0;
  const unitPrice = Number(item.unitPrice) || 0;
  const affectation = AFFECTATIONS.includes(item.affectation) ? item.affectation : 'gravado';
  const gross = round2(quantity * unitPrice);

  if (affectation !== 'gravado') {
    return {
      base: gross,
      igv: 0,
      total: gross,
      unitValue: quantity > 0 ? round2(gross / quantity) : 0,
      priceWithIgv: unitPrice,
    };
  }

  if (priceIncludesIgv) {
    const base = round2(gross / (1 + IGV_RATE));
    const igv = round2(gross - base);
    return {
      base,
      igv,
      total: gross,
      unitValue: quantity > 0 ? round2(base / quantity) : 0,
      priceWithIgv: unitPrice,
    };
  }

  const base = gross;
  const igv = round2(base * IGV_RATE);
  return {
    base,
    igv,
    total: round2(base + igv),
    unitValue: unitPrice,
    priceWithIgv: round2(unitPrice * (1 + IGV_RATE)),
  };
}

export function calcInvoice(items, priceIncludesIgv) {
  const lines = (items || []).map((item) => ({ ...item, ...calcLine(item, priceIncludesIgv) }));
  const sums = lines.reduce(
    (acc, line) => {
      acc.base = round2(acc.base + line.base);
      acc.igv = round2(acc.igv + line.igv);
      acc.total = round2(acc.total + line.total);
      if (line.affectation === 'gravado') acc.gravadoBase = round2(acc.gravadoBase + line.base);
      if (line.affectation === 'exonerado') acc.exoneradoBase = round2(acc.exoneradoBase + line.base);
      if (line.affectation === 'inafecto') acc.inafectoBase = round2(acc.inafectoBase + line.base);
      return acc;
    },
    { base: 0, igv: 0, total: 0, gravadoBase: 0, exoneradoBase: 0, inafectoBase: 0 },
  );
  return { lines, ...sums };
}

// Retención del Impuesto a la Renta de cuarta categoría (RHE).
// Se aplica 8% cuando el pagador es agente de retención, el recibo supera S/ 1,500
// y el emisor no cuenta con suspensión vigente.
export function calcReceipt({ amount, isAgentRetention = true, hasSuspension = false }) {
  const gross = round2(amount);
  let applies = false;
  let reason = 'no_agente';

  if (!isAgentRetention) {
    reason = 'no_agente';
  } else if (hasSuspension) {
    reason = 'suspension';
  } else if (gross <= RETENTION_THRESHOLD) {
    reason = 'umbral';
  } else {
    applies = true;
    reason = 'aplica';
  }

  const retention = applies ? round2(gross * RETENTION_RATE) : 0;
  return { retention, net: round2(gross - retention), applies, reason };
}

export const RETENTION_REASON_TEXT = {
  aplica: 'Se retiene 8% porque el recibo supera S/ 1,500 y el pagador es agente de retención.',
  umbral: 'No se retiene: el recibo es de S/ 1,500 o menos.',
  no_agente: 'No se retiene: el pagador no está obligado a actuar como agente de retención.',
  suspension: 'No se retiene: el emisor cuenta con suspensión vigente de retenciones.',
};

// Devuelve el siguiente número correlativo (8 dígitos) para una empresa y serie.
export function nextCorrelative(documents, companyId, series) {
  const numbers = (documents || [])
    .filter((doc) => doc.companyId === companyId && doc.series === series)
    .map((doc) => Number.parseInt(doc.number, 10))
    .filter((n) => Number.isFinite(n));
  const next = numbers.length ? Math.max(...numbers) + 1 : 1;
  return String(next).padStart(8, '0');
}

// --- Importe en letras (para la representación impresa) ---

const UNITS = [
  'cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve',
  'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete',
  'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés',
  'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve',
];
const TENS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const HUNDREDS = [
  '', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos',
  'seiscientos', 'setecientos', 'ochocientos', 'novecientos',
];

function apocope(words) {
  return words
    .replace(/veintiuno$/, 'veintiún')
    .replace(/ y uno$/, ' y un')
    .replace(/^uno$/, 'un');
}

function under100(n) {
  if (n < 30) return UNITS[n];
  const ten = Math.floor(n / 10);
  const unit = n % 10;
  return unit ? `${TENS[ten]} y ${UNITS[unit]}` : TENS[ten];
}

function under1000(n) {
  if (n === 100) return 'cien';
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  if (!hundred) return under100(rest);
  return rest ? `${HUNDREDS[hundred]} ${under100(rest)}` : HUNDREDS[hundred];
}

function under1e6(n) {
  if (n < 1000) return under1000(n);
  const thousands = Math.floor(n / 1000);
  const rest = n % 1000;
  const prefix = thousands === 1 ? 'mil' : `${apocope(under1000(thousands))} mil`;
  return rest ? `${prefix} ${under1000(rest)}` : prefix;
}

export function integerToWords(value) {
  let n = Math.floor(Math.abs(Number(value) || 0));
  if (n < 1e6) return under1e6(n);
  if (n >= 1e9) return String(n);
  const millions = Math.floor(n / 1e6);
  const rest = n % 1e6;
  const prefix = millions === 1 ? 'un millón' : `${apocope(under1000(millions))} millones`;
  return rest ? `${prefix} ${under1e6(rest)}` : prefix;
}

export function amountToWords(amount, currency = 'PEN') {
  const value = Math.max(0, Number(amount) || 0);
  const whole = Math.floor(value);
  const cents = Math.round((value - whole) * 100);
  const currencyName = currency === 'USD'
    ? (whole === 1 ? 'dólar americano' : 'dólares americanos')
    : (whole === 1 ? 'sol' : 'soles');
  const wholeWords = whole === 0 ? 'cero' : apocope(integerToWords(whole));
  return `${wholeWords} con ${String(cents).padStart(2, '0')}/100 ${currencyName}`;
}
