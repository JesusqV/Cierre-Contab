// Representaciones impresas en A4 con pdf-lib (funciona en Cloudflare Workers).
// Usa las mismas secciones y datos que la versión de escritorio.

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { amountToWords } from '../shared/calculations.js';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 45;
const RIGHT = PAGE_W - M;
const CONTENT_W = RIGHT - M;

const C = {
  ink: '#14263D',
  inkSoft: '#31465F',
  muted: '#746F65',
  line: '#DED7CA',
  soft: '#F7F2E9',
  cream: '#FBF8F1',
  red: '#C7452D',
  redSoft: '#F8E7E1',
  green: '#0E6B5C',
  greenSoft: '#E2F1EC',
  amber: '#8A5A12',
  amberSoft: '#FBF0DA',
  blue: '#2A4F7A',
  blueSoft: '#E8EEF6',
  white: '#FFFFFF',
};

const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

const INVOICE_STATUS = {
  pendiente: { label: 'PENDIENTE DE ENVÍO A SUNAT', tone: 'amber', note: 'Pendiente de envío a SUNAT: este documento no tiene validez tributaria hasta su aceptación. Valida en sunat.gob.pe.' },
  enviada: { label: 'ENVIADA A SUNAT · ESPERA CDR', tone: 'blue', note: 'Enviada a SUNAT u OSE, en espera de la constancia de recepción (CDR). Conserva el CDR cuando lo recibas.' },
  aceptada: { label: 'ACEPTADA POR SUNAT', tone: 'green', note: 'Aceptada por SUNAT según el estado registrado en tu libro. Valida el comprobante en sunat.gob.pe.' },
};

const RECEIPT_STATUS = {
  pendiente: { label: 'POR REGISTRAR EN SUNAT', tone: 'amber', note: 'RHE de control interno. Para su validez, emítelo en SUNAT SOL o APP Personas. Consulta en sunat.gob.pe.' },
  registrado: { label: 'REGISTRADO EN SUNAT', tone: 'green', note: 'RHE registrado en SUNAT según tu libro. Verifica su validez en sunat.gob.pe.' },
};

const colorCache = new Map();
function col(hex) {
  const key = C[hex] || hex;
  if (!colorCache.has(key)) {
    const n = parseInt(key.slice(1), 16);
    colorCache.set(key, rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255));
  }
  return colorCache.get(key);
}

// Las fuentes estándar usan WinAnsi: se reemplazan o quitan los caracteres que no admite.
function safeText(value) {
  return String(value ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00a0/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\u00A1-\u00FF\u20AC]/g, '');
}

function formatMoney(value, currency = 'PEN', withSymbol = true) {
  const n = Number(value) || 0;
  const formatted = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(n));
  if (!withSymbol) return `${n < 0 ? '-' : ''}${formatted}`;
  return `${n < 0 ? '-' : ''}${currency === 'USD' ? 'US$' : 'S/'} ${formatted}`;
}

function formatQuantity(value) {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 }).format(Number(value) || 0);
}

function formatDate(iso) {
  if (!iso) return '—';
  const [year, month, day] = String(iso).split('-');
  return `${day}/${month}/${year}`;
}

function formatDateLong(iso) {
  if (!iso) return '—';
  const [year, month, day] = String(iso).split('-').map(Number);
  return `${day} de ${MONTHS[month - 1]} de ${year}`;
}

function initialsOf(name = '') {
  const ignored = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', '&', 'sac', 's.a.c.', 'eirl', 'e.i.r.l.', 'sa', 's.a.']);
  const words = String(name).replace(/[.,]/g, ' ').split(/\s+/).filter((word) => word && !ignored.has(word.toLowerCase()));
  const initials = words.slice(0, 2).map((word) => word[0]).join('');
  return (initials || 'C').toUpperCase();
}

async function newCtx(title, author) {
  const doc = await PDFDocument.create();
  doc.setTitle(safeText(title));
  doc.setAuthor(safeText(author || 'Cierre'));
  doc.setCreator('Cierre · Contabilidad para Perú');
  doc.setProducer('Cierre');
  const fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    oblique: await doc.embedFont(StandardFonts.HelveticaOblique),
  };
  const ctx = { doc, fonts, pages: [], page: null };
  addPage(ctx);
  return ctx;
}

function addPage(ctx) {
  const page = ctx.doc.addPage([PAGE_W, PAGE_H]);
  ctx.pages.push(page);
  ctx.page = page;
  return page;
}

function wrapLines(text, font, size, maxWidth) {
  const out = [];
  const paragraphs = safeText(text).split(/\r?\n/);
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push('');
      continue;
    }
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(test, size) <= maxWidth) {
        line = test;
        continue;
      }
      if (line) out.push(line);
      if (font.widthOfTextAtSize(word, size) <= maxWidth) {
        line = word;
        continue;
      }
      let chunk = '';
      for (const ch of word) {
        if (font.widthOfTextAtSize(chunk + ch, size) <= maxWidth) chunk += ch;
        else {
          if (chunk) out.push(chunk);
          chunk = ch;
        }
      }
      line = chunk;
    }
    if (line) out.push(line);
  }
  return out.length ? out : [''];
}

function fitEllipsis(line, font, size, maxWidth) {
  let text = `${line}...`;
  while (text.length > 3 && font.widthOfTextAtSize(text, size) > maxWidth) text = `${text.slice(0, -4)}...`;
  return text;
}

// Coordenadas: x desde la izquierda, top desde arriba (como en un documento impreso).
function put(ctx, text, x, top, opts = {}) {
  const {
    font = 'regular', size = 9, color = C.ink, width, align = 'left',
    lineGap = 1.2, maxLines, ellipsis = false,
  } = opts;
  const f = ctx.fonts[font];
  let lines = width ? wrapLines(text, f, size, width) : safeText(text).split(/\r?\n/);
  if (maxLines && lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    if (ellipsis && width) lines[maxLines - 1] = fitEllipsis(lines[maxLines - 1], f, size, width);
  }
  const lineH = size * 1.18 + lineGap;
  lines.forEach((line, index) => {
    const textW = f.widthOfTextAtSize(line, size);
    let px = x;
    if (align === 'right') px = x + (width || 0) - textW;
    else if (align === 'center') px = x + ((width || 0) - textW) / 2;
    ctx.page.drawText(line, {
      x: px,
      y: PAGE_H - (top + index * lineH) - size * 0.82,
      size,
      font: f,
      color: col(color),
    });
  });
  return lines.length * lineH;
}

function measureLines(ctx, text, font, size, width) {
  return wrapLines(text, ctx.fonts[font], size, width).length;
}

function rect(ctx, x, top, w, h, fill, stroke, borderWidth = 0.6) {
  ctx.page.drawRectangle({
    x,
    y: PAGE_H - top - h,
    width: w,
    height: h,
    color: fill ? col(fill) : undefined,
    borderColor: stroke ? col(stroke) : undefined,
    borderWidth: stroke ? borderWidth : undefined,
  });
}

function line(ctx, x1, top1, x2, top2, color = C.line, thickness = 0.6) {
  ctx.page.drawLine({
    start: { x: x1, y: PAGE_H - top1 },
    end: { x: x2, y: PAGE_H - top2 },
    thickness,
    color: col(color),
  });
}

function drawPill(ctx, label, top, tone = 'amber') {
  const palette = {
    amber: [C.amberSoft, C.amber],
    blue: [C.blueSoft, C.blue],
    green: [C.greenSoft, C.green],
    red: [C.redSoft, C.red],
  };
  const [bg, fg] = palette[tone] || palette.amber;
  const f = ctx.fonts.bold;
  const size = 6.6;
  const width = f.widthOfTextAtSize(safeText(label), size) + 18;
  const x = RIGHT - width;
  rect(ctx, x, top, width, 16, bg);
  put(ctx, label, x, top + 4.8, { font: 'bold', size, color: fg, width, align: 'center' });
}

function drawBrandHeader(ctx, issuer, { titleLines, number, chip }) {
  rect(ctx, 0, 0, PAGE_W, 7, C.red);

  const boxX = M;
  const boxY = 33;
  const boxSize = 42;
  rect(ctx, boxX, boxY, boxSize, boxSize, C.ink);
  put(ctx, initialsOf(issuer.tradeName || issuer.legalName), boxX, boxY + 14, {
    font: 'bold', size: 14, color: C.white, width: boxSize, align: 'center',
  });

  const infoX = boxX + boxSize + 14;
  const infoW = 250;
  put(ctx, issuer.legalName, infoX, 30, { font: 'bold', size: 10.2, width: infoW, lineGap: 0.5, maxLines: 2, ellipsis: true });
  if (issuer.tradeName && issuer.tradeName !== issuer.legalName) {
    put(ctx, issuer.tradeName, infoX, 51.5, { font: 'bold', size: 7.7, color: C.red, width: infoW, maxLines: 1, ellipsis: true });
  }
  put(ctx, `RUC ${issuer.ruc}`, infoX, 64, { font: 'bold', size: 8.3, color: C.inkSoft });
  put(ctx, issuer.address || '—', infoX, 76, { size: 7.6, color: C.muted, width: infoW, maxLines: 2, ellipsis: true, lineGap: 1.2 });
  const contact = [issuer.phone, issuer.email].filter(Boolean).join('  ·  ');
  if (contact) {
    put(ctx, contact, infoX, 99.5, { size: 7.2, color: C.muted, width: infoW, maxLines: 1, ellipsis: true });
  }

  put(ctx, `RUC ${issuer.ruc}`, RIGHT - 235, 34, { font: 'bold', size: 8.3, color: C.muted, width: 235, align: 'right' });
  titleLines.forEach((title, index) => {
    const first = index === 0;
    put(ctx, title, RIGHT - 245, first ? 49 : 63, {
      font: 'bold',
      size: first ? (titleLines.length > 1 ? 11.4 : 13.2) : 8.5,
      color: C.red,
      width: 245,
      align: 'right',
    });
  });
  const numberY = titleLines.length > 1 ? 78 : 72;
  put(ctx, number, RIGHT - 245, numberY, { font: 'bold', size: 14.5, width: 245, align: 'right' });
  drawPill(ctx, chip.label, titleLines.length > 1 ? 100 : 97, chip.tone);
  line(ctx, M, 122, RIGHT, 122, C.line, 0.8);
}

function drawFooters(ctx, title, note) {
  const total = ctx.pages.length;
  ctx.pages.forEach((page, index) => {
    ctx.page = page;
    line(ctx, 0, PAGE_H - 52, PAGE_W, PAGE_H - 52, C.line, 0.6);
    put(ctx, title, M, PAGE_H - 42, { font: 'bold', size: 7.2, width: 400, maxLines: 1, ellipsis: true });
    put(ctx, note, M, PAGE_H - 30, { size: 6.5, color: C.muted, width: 415, maxLines: 1, ellipsis: true });
    put(ctx, `Cierre  ·  Página ${index + 1} de ${total}`, RIGHT - 110, PAGE_H - 30, {
      size: 6.5, color: C.muted, width: 110, align: 'right',
    });
  });
}

function drawInvoiceTableHeader(ctx, top) {
  rect(ctx, M, top, CONTENT_W, 23, C.ink);
  const base = { font: 'bold', size: 6.6, color: C.white };
  put(ctx, 'DESCRIPCIÓN', M + 10, top + 8.2, { ...base, width: 180 });
  put(ctx, 'CANT.', 245, top + 8.2, { ...base, width: 32, align: 'right' });
  put(ctx, 'UND.', 281, top + 8.2, { ...base, width: 28 });
  put(ctx, 'V. UNITARIO', 312, top + 8.2, { ...base, width: 62, align: 'right' });
  put(ctx, 'P. UNITARIO', 378, top + 8.2, { ...base, width: 62, align: 'right' });
  put(ctx, 'VALOR VENTA', 444, top + 8.2, { ...base, width: RIGHT - 10 - 444, align: 'right' });
  return top + 23;
}

function drawInvoiceContinuation(ctx, invoice) {
  addPage(ctx);
  rect(ctx, 0, 0, PAGE_W, 7, C.red);
  put(ctx, 'FACTURA ELECTRÓNICA', M, 32, { font: 'bold', size: 7.6, color: C.red });
  put(ctx, `${invoice.fullNumber}  ·  ${invoice.client.name}`, 240, 32, {
    font: 'bold', size: 7.8, width: RIGHT - 240, align: 'right', maxLines: 1, ellipsis: true,
  });
  return drawInvoiceTableHeader(ctx, 52);
}

function drawInvoiceLines(ctx, invoice, startTop) {
  let top = startTop;
  const amountW = RIGHT - 10 - 444;
  const descW = 180;
  invoice.lines.forEach((item, index) => {
    const descLines = measureLines(ctx, item.description || '', 'regular', 8.6, descW);
    const descH = descLines * (8.6 * 1.18 + 1.3);
    const extra = item.affectation !== 'gravado' ? 10 : 0;
    const rowH = Math.max(24, descH + extra + 11);
    if (top + rowH > 752) top = drawInvoiceContinuation(ctx, invoice);
    if (index % 2 === 1) rect(ctx, M, top, CONTENT_W, rowH, '#FAF7F1');

    put(ctx, item.description, M + 10, top + 7, { size: 8.6, width: descW, lineGap: 1.3 });
    if (extra) {
      put(ctx, item.affectation === 'exonerado' ? 'Operación exonerada del IGV' : 'Operación inafecta al IGV', M + 10, top + 8 + descH, {
        font: 'oblique', size: 6.9, color: C.muted, width: descW, maxLines: 1,
      });
    }
    put(ctx, formatQuantity(item.quantity), 245, top + 7, { size: 8.6, width: 32, align: 'right' });
    put(ctx, item.unitCode || 'ZZ', 281, top + 7.4, { size: 7.4, color: C.muted, width: 28 });
    put(ctx, formatMoney(item.unitValue, invoice.currency), 312, top + 7, { size: 7.8, width: 62, align: 'right' });
    put(ctx, formatMoney(item.priceWithIgv, invoice.currency), 378, top + 7, { size: 7.8, width: 62, align: 'right' });
    put(ctx, formatMoney(item.base, invoice.currency), 444, top + 7, { size: 8.6, width: amountW, align: 'right' });

    top += rowH;
    line(ctx, M, top, RIGHT, top, C.line, 0.5);
  });
  return top;
}

function buildInvoiceFooterNote(invoice, status) {
  if (invoice.paymentMethod === 'credito' && invoice.sunatStatus === 'pendiente') {
    return `Pendiente de envío a SUNAT: sin aceptación no tiene validez tributaria. Vence ${formatDate(invoice.dueDate)}. Valida en sunat.gob.pe.`;
  }
  return status.note;
}

export async function createInvoicePdf(invoice) {
  const issuer = invoice.issuer;
  const client = invoice.client;
  const status = INVOICE_STATUS[invoice.sunatStatus] || INVOICE_STATUS.pendiente;
  const ctx = await newCtx(`Factura ${invoice.fullNumber}`, issuer.legalName);

  drawBrandHeader(ctx, issuer, { titleLines: ['FACTURA ELECTRÓNICA'], number: invoice.fullNumber, chip: status });

  // Cliente y datos del comprobante
  const boxY = 136;
  const boxH = 86;
  const clientW = 300;
  rect(ctx, M, boxY, clientW, boxH, C.soft);
  put(ctx, 'CLIENTE', M + 12, boxY + 10, { font: 'bold', size: 6.7, color: C.muted });
  put(ctx, client.name, M + 12, boxY + 22, { font: 'bold', size: 9.6, width: clientW - 24, lineGap: 1, maxLines: 2, ellipsis: true });
  put(ctx, `${client.docType}  ${client.docNumber}`, M + 12, boxY + 50, { font: 'bold', size: 8.2, color: C.inkSoft, width: clientW - 24 });
  put(ctx, client.address || 'Domicilio no consignado', M + 12, boxY + 63, { size: 7.8, color: C.muted, width: clientW - 24, maxLines: 2, ellipsis: true });

  const metaX = M + clientW + 16;
  const metaW = RIGHT - metaX;
  rect(ctx, metaX, boxY, metaW, boxH, C.cream, C.line, 0.6);
  const metaRows = [
    ['Fecha de emisión', formatDate(invoice.issueDate)],
    ['Forma de pago', invoice.paymentMethod === 'credito' ? 'Crédito' : 'Contado'],
  ];
  if (invoice.paymentMethod === 'credito') metaRows.push(['Vencimiento', formatDate(invoice.dueDate)]);
  metaRows.push(['Moneda', invoice.currency === 'USD' ? 'Dólares (USD)' : 'Soles (PEN)']);
  metaRows.forEach(([label, value], index) => {
    const rowTop = boxY + 11 + index * 18;
    put(ctx, label, metaX + 12, rowTop, { size: 7.3, color: C.muted, width: 90 });
    put(ctx, value, metaX + 92, rowTop, { font: 'bold', size: 7.9, width: metaW - 104, align: 'right' });
  });

  // Detalle
  let top = drawInvoiceTableHeader(ctx, boxY + boxH + 16);
  top = drawInvoiceLines(ctx, invoice, top);

  // Totales y datos de pago
  let totalsTop = top + 16;
  const extraTotals = invoice.detraction ? 42 : invoice.paymentMethod === 'credito' ? 20 : 0;
  if (totalsTop + 172 + extraTotals > 760) {
    addPage(ctx);
    rect(ctx, 0, 0, PAGE_W, 7, C.red);
    put(ctx, `FACTURA ELECTRÓNICA  ·  ${invoice.fullNumber}`, M, 34, { font: 'bold', size: 7.8, color: C.red });
    totalsTop = 62;
  }

  const totalsW = 225;
  const tx = RIGHT - totalsW;
  const leftW = tx - M - 24;

  const totalRows = [];
  if (invoice.gravadoBase > 0) totalRows.push(['Op. gravadas', invoice.gravadoBase]);
  if (invoice.exoneradoBase > 0) totalRows.push(['Op. exoneradas', invoice.exoneradoBase]);
  if (invoice.inafectoBase > 0) totalRows.push(['Op. inafectas', invoice.inafectoBase]);
  if (invoice.gravadoBase > 0) totalRows.push(['IGV 18%', invoice.igv]);

  line(ctx, tx, totalsTop, RIGHT, totalsTop, C.ink, 0.8);
  let rowTop = totalsTop + 10;
  totalRows.forEach(([label, value]) => {
    put(ctx, label, tx, rowTop, { size: 8.3, color: C.muted, width: 120 });
    put(ctx, formatMoney(value, invoice.currency), tx + 120, rowTop, { font: 'bold', size: 8.4, width: totalsW - 120, align: 'right' });
    rowTop += 18;
  });
  rowTop += 4;
  rect(ctx, tx, rowTop, totalsW, 32, C.ink);
  put(ctx, 'IMPORTE TOTAL', tx + 12, rowTop + 11.5, { font: 'bold', size: 7.3, color: C.white, width: 105 });
  put(ctx, formatMoney(invoice.total, invoice.currency), tx + 102, rowTop + 9.5, { font: 'bold', size: 11.2, color: C.white, width: totalsW - 114, align: 'right' });

  if (invoice.detraction) {
    const dy = rowTop + 40;
    const netLabel = invoice.paymentMethod === 'credito' ? 'Neto pendiente de pago' : 'Neto a cobrar';
    put(ctx, 'Detracción SPOT (12%)', tx, dy, { size: 7.6, color: C.muted, width: 120 });
    put(ctx, `- ${formatMoney(invoice.detraction.amountPen, 'PEN')}`, tx + 120, dy, { font: 'bold', size: 7.9, width: totalsW - 120, align: 'right' });
    put(ctx, netLabel, tx, dy + 15, { font: 'bold', size: 8.3, width: 130 });
    put(ctx, formatMoney(invoice.detraction.pendingAmount, invoice.currency), tx + 120, dy + 15, { font: 'bold', size: 9.2, width: totalsW - 120, align: 'right' });
  } else if (invoice.paymentMethod === 'credito') {
    const dy = rowTop + 40;
    put(ctx, 'Neto pendiente de pago', tx, dy, { font: 'bold', size: 8.3, width: 130 });
    put(ctx, formatMoney(invoice.total, invoice.currency), tx + 120, dy, { font: 'bold', size: 9.2, width: totalsW - 120, align: 'right' });
  }

  // Letras, forma de pago y notas
  put(ctx, 'IMPORTE EN LETRAS', M, totalsTop, { font: 'bold', size: 6.7, color: C.muted });
  put(ctx, `SON: ${amountToWords(invoice.total, invoice.currency).toUpperCase()}`, M, totalsTop + 14, {
    font: 'bold', size: 7.9, width: leftW, lineGap: 2, maxLines: 3, ellipsis: true,
  });
  let leftTop = totalsTop + 64;
  put(ctx, 'FORMA DE PAGO', M, leftTop, { font: 'bold', size: 6.7, color: C.muted });
  const paymentText = invoice.paymentMethod === 'credito'
    ? `Crédito · vence el ${formatDateLong(invoice.dueDate)}`
    : `Contado · ${formatDateLong(invoice.issueDate)}`;
  put(ctx, paymentText, M, leftTop + 11, { font: 'bold', size: 8.2, width: leftW, maxLines: 1, ellipsis: true });
  leftTop += 28;
  if (invoice.currency === 'USD') {
    put(ctx, `Tipo de cambio aplicado: S/ ${Number(invoice.exchangeRate || 0).toFixed(3)} por US$ 1.00`, M, leftTop, {
      size: 7.6, color: C.muted, width: leftW, maxLines: 1, ellipsis: true,
    });
    leftTop += 16;
  }
  if (invoice.detraction) {
    put(ctx, 'DETRACCIÓN SPOT', M, leftTop + 1, { font: 'bold', size: 6.7, color: C.muted });
    put(ctx, `Código 022 · 12% · Cuenta Banco de la Nación: ${invoice.detraction.account}`, M, leftTop + 13, {
      font: 'bold', size: 7.8, width: leftW, maxLines: 2, ellipsis: true,
    });
    leftTop += 32;
  }
  if (invoice.notes) {
    put(ctx, 'OBSERVACIONES', M, leftTop + 2, { font: 'bold', size: 6.7, color: C.muted });
    put(ctx, invoice.notes, M, leftTop + 14, { size: 7.5, color: C.inkSoft, width: leftW, lineGap: 1.8, maxLines: 3, ellipsis: true });
  }

  drawFooters(
    ctx,
    `Representación impresa de la factura electrónica · ${invoice.fullNumber}`,
    buildInvoiceFooterNote(invoice, status),
  );
  return ctx.doc.save();
}

export async function createReceiptPdf(receipt) {
  const issuer = receipt.issuer;
  const client = receipt.client;
  const status = RECEIPT_STATUS[receipt.sunatStatus] || RECEIPT_STATUS.pendiente;
  const ctx = await newCtx(`Recibo por honorarios ${receipt.fullNumber}`, issuer.legalName);

  drawBrandHeader(ctx, issuer, {
    titleLines: ['RECIBO POR HONORARIOS', 'ELECTRÓNICO'],
    number: receipt.fullNumber,
    chip: status,
  });

  // Emisor y usuario
  const boxY = 136;
  const boxH = 86;
  const gap = 16;
  const boxW = (CONTENT_W - gap) / 2;
  const rightX = M + boxW + gap;

  rect(ctx, M, boxY, boxW, boxH, C.soft);
  put(ctx, 'EMISOR', M + 12, boxY + 10, { font: 'bold', size: 6.7, color: C.muted });
  put(ctx, issuer.legalName, M + 12, boxY + 22, { font: 'bold', size: 9.2, width: boxW - 24, lineGap: 1, maxLines: 2, ellipsis: true });
  put(ctx, `RUC  ${issuer.ruc}`, M + 12, boxY + 50, { font: 'bold', size: 8.2, color: C.inkSoft, width: boxW - 24 });
  put(ctx, issuer.address || 'Domicilio no consignado', M + 12, boxY + 63, { size: 7.6, color: C.muted, width: boxW - 24, maxLines: 2, ellipsis: true });

  rect(ctx, rightX, boxY, boxW, boxH, C.cream, C.line, 0.6);
  put(ctx, 'USUARIO DEL SERVICIO', rightX + 12, boxY + 10, { font: 'bold', size: 6.7, color: C.muted });
  put(ctx, client.name, rightX + 12, boxY + 22, { font: 'bold', size: 9.2, width: boxW - 24, lineGap: 1, maxLines: 2, ellipsis: true });
  put(ctx, `${client.docType}  ${client.docNumber}`, rightX + 12, boxY + 50, { font: 'bold', size: 8.2, color: C.inkSoft, width: boxW - 24 });
  put(ctx, client.address || 'Domicilio no consignado', rightX + 12, boxY + 63, { size: 7.6, color: C.muted, width: boxW - 24, maxLines: 2, ellipsis: true });

  // Servicio
  const serviceLabelTop = boxY + boxH + 16;
  put(ctx, 'SERVICIO PRESTADO', M, serviceLabelTop, { font: 'bold', size: 6.7, color: C.muted });
  rect(ctx, M, serviceLabelTop + 13, CONTENT_W, 58, C.soft);
  put(ctx, receipt.serviceDescription, M + 12, serviceLabelTop + 26, {
    size: 9.6, width: CONTENT_W - 24, lineGap: 2.2, maxLines: 3, ellipsis: true,
  });

  // Totales
  const totalsTop = serviceLabelTop + 13 + 58 + 18;
  const totalsW = 225;
  const tx = RIGHT - totalsW;
  const leftW = tx - M - 24;
  line(ctx, tx, totalsTop, RIGHT, totalsTop, C.ink, 0.8);

  let rowTop = totalsTop + 10;
  put(ctx, 'Total por honorarios', tx, rowTop, { size: 8.3, color: C.muted, width: 118 });
  put(ctx, formatMoney(receipt.amount, 'PEN'), tx + 118, rowTop, { font: 'bold', size: 8.4, width: totalsW - 118, align: 'right' });
  rowTop += 19;
  put(ctx, 'Retención IR 4.ª categoría (8%)', tx, rowTop, { size: 8.3, color: C.muted, width: 140 });
  put(ctx, receipt.retention > 0 ? `- ${formatMoney(receipt.retention, 'PEN')}` : formatMoney(0, 'PEN'), tx + 140, rowTop, {
    font: 'bold', size: 8.4, width: totalsW - 140, align: 'right',
  });
  rowTop += 23;
  rect(ctx, tx, rowTop, totalsW, 34, C.ink);
  put(ctx, 'IMPORTE NETO RECIBIDO', tx + 12, rowTop + 12.5, { font: 'bold', size: 6.9, color: C.white, width: 112 });
  put(ctx, formatMoney(receipt.netAmount, 'PEN'), tx + 112, rowTop + 10.5, { font: 'bold', size: 10.8, color: C.white, width: totalsW - 124, align: 'right' });

  put(ctx, 'FORMA DE PAGO', M, totalsTop, { font: 'bold', size: 6.7, color: C.muted });
  const paymentText = receipt.paymentMethod === 'credito'
    ? `Crédito · vence el ${formatDateLong(receipt.dueDate)}`
    : 'Contado';
  put(ctx, paymentText, M, totalsTop + 11, { font: 'bold', size: 8.2, width: leftW, maxLines: 1, ellipsis: true });

  put(ctx, 'RETENCIÓN APLICADA', M, totalsTop + 35, { font: 'bold', size: 6.7, color: C.muted });
  put(ctx, receipt.retention > 0 ? 'Sí · 8% del total del recibo' : 'No', M, totalsTop + 46, {
    font: 'bold', size: 8.2, width: leftW, maxLines: 1, ellipsis: true,
  });
  const reason = receipt.retention > 0
    ? 'Se retiene el 8% porque el recibo supera S/ 1,500 y el pagador es agente de retención.'
    : 'No corresponde retención según el monto, la condición del pagador o la suspensión vigente.';
  put(ctx, reason, M, totalsTop + 59, { size: 7.3, color: C.muted, width: leftW, lineGap: 1.8, maxLines: 3, ellipsis: true });

  let wordsTop = Math.max(totalsTop + 112, rowTop + 34) + 14;
  if (wordsTop + 70 > 760) {
    addPage(ctx);
    rect(ctx, 0, 0, PAGE_W, 7, C.red);
    put(ctx, `RECIBO POR HONORARIOS  ·  ${receipt.fullNumber}`, M, 34, { font: 'bold', size: 7.8, color: C.red });
    wordsTop = 62;
  }
  put(ctx, 'IMPORTE NETO EN LETRAS', M, wordsTop, { font: 'bold', size: 6.7, color: C.muted });
  put(ctx, `SON: ${amountToWords(receipt.netAmount, 'PEN').toUpperCase()}`, M, wordsTop + 14, {
    font: 'bold', size: 8.1, width: CONTENT_W, lineGap: 2, maxLines: 2, ellipsis: true,
  });
  rect(ctx, M, wordsTop + 50, CONTENT_W, 28, C.soft);
  put(ctx, 'El recibo por honorarios corresponde a rentas de cuarta categoría. La retención, si se aplica, es un pago a cuenta del Impuesto a la Renta del emisor.', M + 10, wordsTop + 58, {
    size: 7, color: C.muted, width: CONTENT_W - 20, maxLines: 2, ellipsis: true,
  });

  drawFooters(
    ctx,
    `Documento de control · Recibo por honorarios ${receipt.fullNumber}`,
    status.note,
  );
  return ctx.doc.save();
}
