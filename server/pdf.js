import PDFDocument from 'pdfkit';
import { amountToWords } from '../shared/calculations.js';

// Representaciones impresas en A4. Se generan en el servidor y se descargan
// como PDF. El diseño usa la misma identidad visual que la aplicación.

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

function newDocument(title, author) {
  return new PDFDocument({
    size: 'A4',
    margin: 0,
    bufferPages: true,
    info: {
      Title: title,
      Author: author || 'Cierre',
      Creator: 'Cierre · Contabilidad para Perú',
    },
  });
}

function formatMoney(value, currency = 'PEN', withSymbol = true) {
  const n = Number(value) || 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(n));
  if (!withSymbol) return `${n < 0 ? '-' : ''}${formatted}`;
  const symbol = currency === 'USD' ? 'US$' : 'S/';
  return `${n < 0 ? '-' : ''}${symbol} ${formatted}`;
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

export function initialsOf(name = '') {
  const ignored = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', '&', 'sac', 's.a.c.', 'eirl', 'e.i.r.l.', 'sa', 's.a.']);
  const words = String(name)
    .replace(/[.,]/g, ' ')
    .split(/\s+/)
    .filter((word) => word && !ignored.has(word.toLowerCase()));
  const initials = words.slice(0, 2).map((word) => word[0]).join('');
  return (initials || 'C').toUpperCase();
}

// opts: { font, size, color, ...pdfkitTextOptions }
function write(doc, text, x, y, opts = {}) {
  const { font = 'Helvetica', size = 9, color = C.ink, ...rest } = opts;
  doc.font(font).fontSize(size).fillColor(color);
  doc.text(String(text ?? ''), x, y, rest);
}

function drawPill(doc, label, y, tone = 'amber') {
  const palette = {
    amber: [C.amberSoft, C.amber],
    blue: [C.blueSoft, C.blue],
    green: [C.greenSoft, C.green],
    red: [C.redSoft, C.red],
  };
  const [bg, fg] = palette[tone] || palette.amber;
  doc.font('Helvetica-Bold').fontSize(6.6);
  const width = doc.widthOfString(label) + 18;
  const x = RIGHT - width;
  doc.roundedRect(x, y, width, 16, 8).fill(bg);
  write(doc, label, x, y + 4.8, {
    font: 'Helvetica-Bold', size: 6.6, color: fg, width, align: 'center', characterSpacing: 0.3,
  });
}

function drawBrandHeader(doc, issuer, { titleLines, number, chip }) {
  doc.rect(0, 0, PAGE_W, 7).fill(C.red);

  const boxX = M;
  const boxY = 33;
  const boxSize = 42;
  doc.roundedRect(boxX, boxY, boxSize, boxSize, 11).fill(C.ink);
  write(doc, initialsOf(issuer.tradeName || issuer.legalName), boxX, boxY + 14, {
    font: 'Helvetica-Bold', size: 14, color: C.white, width: boxSize, align: 'center',
  });

  const infoX = boxX + boxSize + 14;
  const infoW = 250;
  write(doc, issuer.legalName, infoX, 30, {
    font: 'Helvetica-Bold', size: 10.2, width: infoW, height: 23, lineGap: 0.5, ellipsis: true,
  });
  if (issuer.tradeName && issuer.tradeName !== issuer.legalName) {
    write(doc, issuer.tradeName, infoX, 51.5, {
      font: 'Helvetica-Bold', size: 7.7, color: C.red, width: infoW, height: 10, ellipsis: true,
    });
  }
  write(doc, `RUC ${issuer.ruc}`, infoX, 64, { font: 'Helvetica-Bold', size: 8.3, color: C.inkSoft });
  write(doc, issuer.address || '—', infoX, 76, {
    font: 'Helvetica', size: 7.6, color: C.muted, width: infoW, height: 20, lineGap: 1.2, ellipsis: true,
  });
  const contact = [issuer.phone, issuer.email].filter(Boolean).join('  ·  ');
  if (contact) {
    write(doc, contact, infoX, 99.5, {
      font: 'Helvetica', size: 7.2, color: C.muted, width: infoW, height: 10, ellipsis: true,
    });
  }

  let rightY = 34;
  write(doc, `RUC ${issuer.ruc}`, RIGHT - 235, rightY, {
    font: 'Helvetica-Bold', size: 8.3, color: C.muted, width: 235, align: 'right',
  });
  titleLines.forEach((line, index) => {
    const first = index === 0;
    write(doc, line, RIGHT - 245, first ? 49 : 63, {
      font: 'Helvetica-Bold',
      size: first ? (titleLines.length > 1 ? 11.4 : 13.2) : 8.5,
      color: C.red,
      width: 245,
      align: 'right',
      characterSpacing: first ? 0.2 : 0.85,
    });
  });
  const numberY = titleLines.length > 1 ? 78 : 72;
  write(doc, number, RIGHT - 245, numberY, {
    font: 'Helvetica-Bold', size: 14.5, color: C.ink, width: 245, align: 'right',
  });
  drawPill(doc, chip.label, titleLines.length > 1 ? 100 : 97, chip.tone);
}

function drawFooter(doc, title, note) {
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i += 1) {
    doc.switchToPage(range.start + i);
    doc.rect(0, PAGE_H - 52, PAGE_W, 0.6).fill(C.line);
    write(doc, title, M, PAGE_H - 42, {
      font: 'Helvetica-Bold', size: 7.2, color: C.ink, width: 400, height: 10, ellipsis: true,
    });
    write(doc, note, M, PAGE_H - 30, {
      font: 'Helvetica', size: 6.5, color: C.muted, width: 415, height: 10, ellipsis: true,
    });
    write(doc, `Cierre  ·  Página ${i + 1} de ${range.count}`, RIGHT - 110, PAGE_H - 30, {
      font: 'Helvetica', size: 6.5, color: C.muted, width: 110, align: 'right',
    });
  }
}

function drawInvoiceTableHeader(doc, y) {
  doc.rect(M, y, CONTENT_W, 23).fill(C.ink);
  const base = { font: 'Helvetica-Bold', size: 6.6, color: C.white, characterSpacing: 0.4 };
  write(doc, 'DESCRIPCIÓN', M + 10, y + 8.2, { ...base, width: 180 });
  write(doc, 'CANT.', 245, y + 8.2, { ...base, width: 32, align: 'right' });
  write(doc, 'UND.', 281, y + 8.2, { ...base, width: 28 });
  write(doc, 'V. UNITARIO', 312, y + 8.2, { ...base, width: 62, align: 'right' });
  write(doc, 'P. UNITARIO', 378, y + 8.2, { ...base, width: 62, align: 'right' });
  write(doc, 'VALOR VENTA', 444, y + 8.2, { ...base, width: RIGHT - 10 - 444, align: 'right' });
  return y + 23;
}

function drawInvoiceContinuation(doc, invoice) {
  doc.addPage();
  doc.rect(0, 0, PAGE_W, 7).fill(C.red);
  write(doc, 'FACTURA ELECTRÓNICA', M, 32, {
    font: 'Helvetica-Bold', size: 7.6, color: C.red, characterSpacing: 0.6,
  });
  write(doc, `${invoice.fullNumber}  ·  ${invoice.client.name}`, 240, 32, {
    font: 'Helvetica-Bold', size: 7.8, color: C.ink, width: RIGHT - 240, align: 'right', height: 11, ellipsis: true,
  });
  return drawInvoiceTableHeader(doc, 52);
}

function drawInvoiceLines(doc, invoice, startY) {
  let y = startY;
  const amountW = RIGHT - 10 - 444;
  const descW = 180;
  invoice.lines.forEach((line, index) => {
    doc.font('Helvetica').fontSize(8.6);
    const descH = doc.heightOfString(line.description || '', { width: descW, lineGap: 1.3 });
    const extra = line.affectation !== 'gravado' ? 10 : 0;
    const rowH = Math.max(24, descH + extra + 11);

    if (y + rowH > 752) {
      y = drawInvoiceContinuation(doc, invoice);
    }
    if (index % 2 === 1) doc.rect(M, y, CONTENT_W, rowH).fill('#FAF7F1');

    write(doc, line.description, M + 10, y + 7, {
      font: 'Helvetica', size: 8.6, color: C.ink, width: descW, lineGap: 1.3,
    });
    if (extra) {
      write(doc, line.affectation === 'exonerado' ? 'Operación exonerada del IGV' : 'Operación inafecta al IGV', M + 10, y + 8 + descH, {
        font: 'Helvetica-Oblique', size: 6.9, color: C.muted, width: descW,
      });
    }
    write(doc, formatQuantity(line.quantity), 245, y + 7, { size: 8.6, width: 32, align: 'right' });
    write(doc, line.unitCode || 'ZZ', 281, y + 7.4, { size: 7.4, color: C.muted, width: 28 });
    write(doc, formatMoney(line.unitValue, invoice.currency), 312, y + 7, { size: 7.8, width: 62, align: 'right' });
    write(doc, formatMoney(line.priceWithIgv, invoice.currency), 378, y + 7, { size: 7.8, width: 62, align: 'right' });
    write(doc, formatMoney(line.base, invoice.currency), 444, y + 7, { size: 8.6, width: amountW, align: 'right' });

    y += rowH;
    doc.moveTo(M, y).lineTo(RIGHT, y).lineWidth(0.5).strokeColor(C.line).stroke();
  });
  return y;
}

function buildInvoiceFooterNote(invoice, status) {
  if (invoice.paymentMethod === 'credito' && invoice.sunatStatus === 'pendiente') {
    return `Pendiente de envío a SUNAT: sin aceptación no tiene validez tributaria. Vence ${formatDate(invoice.dueDate)}. Valida en sunat.gob.pe.`;
  }
  return status.note;
}

export function createInvoicePdf(invoice) {
  const issuer = invoice.issuer;
  const client = invoice.client;
  const status = INVOICE_STATUS[invoice.sunatStatus] || INVOICE_STATUS.pendiente;
  const doc = newDocument(`Factura ${invoice.fullNumber}`, issuer.legalName);

  drawBrandHeader(doc, issuer, {
    titleLines: ['FACTURA ELECTRÓNICA'],
    number: invoice.fullNumber,
    chip: status,
  });
  doc.moveTo(M, 122).lineTo(RIGHT, 122).lineWidth(0.8).strokeColor(C.line).stroke();

  // Cliente y datos del comprobante
  const boxY = 136;
  const boxH = 86;
  const clientW = 300;
  doc.roundedRect(M, boxY, clientW, boxH, 9).fill(C.soft);
  write(doc, 'CLIENTE', M + 12, boxY + 10, {
    font: 'Helvetica-Bold', size: 6.7, color: C.muted, characterSpacing: 0.85,
  });
  write(doc, client.name, M + 12, boxY + 22, {
    font: 'Helvetica-Bold', size: 9.6, color: C.ink, width: clientW - 24, height: 26, lineGap: 1, ellipsis: true,
  });
  write(doc, `${client.docType}  ${client.docNumber}`, M + 12, boxY + 50, {
    font: 'Helvetica-Bold', size: 8.2, color: C.inkSoft, width: clientW - 24,
  });
  write(doc, client.address || 'Domicilio no consignado', M + 12, boxY + 63, {
    font: 'Helvetica', size: 7.8, color: C.muted, width: clientW - 24, height: 16, ellipsis: true,
  });

  const metaX = M + clientW + 16;
  const metaW = RIGHT - metaX;
  doc.lineWidth(0.6).roundedRect(metaX, boxY, metaW, boxH, 9).fillAndStroke(C.cream, C.line);
  const metaRows = [
    ['Fecha de emisión', formatDate(invoice.issueDate)],
    ['Forma de pago', invoice.paymentMethod === 'credito' ? 'Crédito' : 'Contado'],
  ];
  if (invoice.paymentMethod === 'credito') metaRows.push(['Vencimiento', formatDate(invoice.dueDate)]);
  metaRows.push(['Moneda', invoice.currency === 'USD' ? 'Dólares (USD)' : 'Soles (PEN)']);
  metaRows.forEach(([label, value], index) => {
    const rowY = boxY + 11 + index * 18;
    write(doc, label, metaX + 12, rowY, { size: 7.3, color: C.muted, width: 90 });
    write(doc, value, metaX + 92, rowY, {
      font: 'Helvetica-Bold', size: 7.9, color: C.ink, width: metaW - 104, align: 'right',
    });
  });

  // Detalle
  let y = drawInvoiceTableHeader(doc, boxY + boxH + 16);
  y = drawInvoiceLines(doc, invoice, y);

  // Totales y datos de pago
  let totalsY = y + 16;
  const extraTotals = invoice.detraction ? 42 : invoice.paymentMethod === 'credito' ? 20 : 0;
  if (totalsY + 172 + extraTotals > 760) {
    doc.addPage();
    doc.rect(0, 0, PAGE_W, 7).fill(C.red);
    write(doc, `FACTURA ELECTRÓNICA  ·  ${invoice.fullNumber}`, M, 34, {
      font: 'Helvetica-Bold', size: 7.8, color: C.red, characterSpacing: 0.4,
    });
    totalsY = 62;
  }

  const totalsW = 225;
  const tx = RIGHT - totalsW;
  const leftW = tx - M - 24;

  const totalRows = [];
  if (invoice.gravadoBase > 0) totalRows.push(['Op. gravadas', invoice.gravadoBase]);
  if (invoice.exoneradoBase > 0) totalRows.push(['Op. exoneradas', invoice.exoneradoBase]);
  if (invoice.inafectoBase > 0) totalRows.push(['Op. inafectas', invoice.inafectoBase]);
  if (invoice.gravadoBase > 0) totalRows.push(['IGV 18%', invoice.igv]);

  doc.moveTo(tx, totalsY).lineTo(RIGHT, totalsY).lineWidth(0.8).strokeColor(C.ink).stroke();
  let rowY = totalsY + 10;
  totalRows.forEach(([label, value]) => {
    write(doc, label, tx, rowY, { size: 8.3, color: C.muted, width: 120 });
    write(doc, formatMoney(value, invoice.currency), tx + 120, rowY, {
      font: 'Helvetica-Bold', size: 8.4, color: C.ink, width: totalsW - 120, align: 'right',
    });
    rowY += 18;
  });
  rowY += 4;
  doc.roundedRect(tx, rowY, totalsW, 32, 7).fill(C.ink);
  write(doc, 'IMPORTE TOTAL', tx + 12, rowY + 11.5, {
    font: 'Helvetica-Bold', size: 7.3, color: C.white, characterSpacing: 0.55, width: 105,
  });
  write(doc, formatMoney(invoice.total, invoice.currency), tx + 102, rowY + 9.5, {
    font: 'Helvetica-Bold', size: 11.2, color: C.white, width: totalsW - 114, align: 'right',
  });

  if (invoice.detraction) {
    const dy = rowY + 40;
    const netLabel = invoice.paymentMethod === 'credito' ? 'Neto pendiente de pago' : 'Neto a cobrar';
    write(doc, 'Detracción SPOT (12%)', tx, dy, { size: 7.6, color: C.muted, width: 120 });
    write(doc, `- ${formatMoney(invoice.detraction.amountPen, 'PEN')}`, tx + 120, dy, {
      font: 'Helvetica-Bold', size: 7.9, color: C.ink, width: totalsW - 120, align: 'right',
    });
    write(doc, netLabel, tx, dy + 15, { font: 'Helvetica-Bold', size: 8.3, color: C.ink, width: 130 });
    write(doc, formatMoney(invoice.detraction.pendingAmount, invoice.currency), tx + 120, dy + 15, {
      font: 'Helvetica-Bold', size: 9.2, color: C.ink, width: totalsW - 120, align: 'right',
    });
  } else if (invoice.paymentMethod === 'credito') {
    const dy = rowY + 40;
    write(doc, 'Neto pendiente de pago', tx, dy, { font: 'Helvetica-Bold', size: 8.3, color: C.ink, width: 130 });
    write(doc, formatMoney(invoice.total, invoice.currency), tx + 120, dy, {
      font: 'Helvetica-Bold', size: 9.2, color: C.ink, width: totalsW - 120, align: 'right',
    });
  }

  // Letras, forma de pago y notas
  write(doc, 'IMPORTE EN LETRAS', M, totalsY, {
    font: 'Helvetica-Bold', size: 6.7, color: C.muted, characterSpacing: 0.8,
  });
  write(doc, `SON: ${amountToWords(invoice.total, invoice.currency).toUpperCase()}`, M, totalsY + 14, {
    font: 'Helvetica-Bold', size: 7.9, color: C.ink, width: leftW, height: 42, lineGap: 2, ellipsis: true,
  });
  let leftY = totalsY + 64;
  write(doc, 'FORMA DE PAGO', M, leftY, {
    font: 'Helvetica-Bold', size: 6.7, color: C.muted, characterSpacing: 0.8,
  });
  const paymentText = invoice.paymentMethod === 'credito'
    ? `Crédito · vence el ${formatDateLong(invoice.dueDate)}`
    : `Contado · ${formatDateLong(invoice.issueDate)}`;
  write(doc, paymentText, M, leftY + 11, {
    font: 'Helvetica-Bold', size: 8.2, color: C.ink, width: leftW, height: 12, ellipsis: true,
  });
  leftY += 28;
  if (invoice.currency === 'USD') {
    write(doc, `Tipo de cambio aplicado: S/ ${Number(invoice.exchangeRate || 0).toFixed(3)} por US$ 1.00`, M, leftY, {
      font: 'Helvetica', size: 7.6, color: C.muted, width: leftW, height: 11, ellipsis: true,
    });
    leftY += 16;
  }
  if (invoice.detraction) {
    write(doc, 'DETRACCIÓN SPOT', M, leftY + 1, {
      font: 'Helvetica-Bold', size: 6.7, color: C.muted, characterSpacing: 0.8,
    });
    write(doc, `Código 022 · 12% · Cuenta Banco de la Nación: ${invoice.detraction.account}`, M, leftY + 13, {
      font: 'Helvetica-Bold', size: 7.8, color: C.ink, width: leftW, height: 20, ellipsis: true,
    });
    leftY += 32;
  }
  if (invoice.notes) {
    write(doc, 'OBSERVACIONES', M, leftY + 2, {
      font: 'Helvetica-Bold', size: 6.7, color: C.muted, characterSpacing: 0.8,
    });
    write(doc, invoice.notes, M, leftY + 14, {
      font: 'Helvetica', size: 7.5, color: C.inkSoft, width: leftW, height: 38, lineGap: 1.8, ellipsis: true,
    });
  }

  drawFooter(
    doc,
    `Representación impresa de la factura electrónica · ${invoice.fullNumber}`,
    buildInvoiceFooterNote(invoice, status),
  );
  return doc;
}

export function createReceiptPdf(receipt) {
  const issuer = receipt.issuer;
  const client = receipt.client;
  const status = RECEIPT_STATUS[receipt.sunatStatus] || RECEIPT_STATUS.pendiente;
  const doc = newDocument(`Recibo por honorarios ${receipt.fullNumber}`, issuer.legalName);

  drawBrandHeader(doc, issuer, {
    titleLines: ['RECIBO POR HONORARIOS', 'ELECTRÓNICO'],
    number: receipt.fullNumber,
    chip: status,
  });
  doc.moveTo(M, 122).lineTo(RIGHT, 122).lineWidth(0.8).strokeColor(C.line).stroke();

  // Emisor y usuario
  const boxY = 136;
  const boxH = 86;
  const gap = 16;
  const boxW = (CONTENT_W - gap) / 2;
  const rightX = M + boxW + gap;

  doc.roundedRect(M, boxY, boxW, boxH, 9).fill(C.soft);
  write(doc, 'EMISOR', M + 12, boxY + 10, {
    font: 'Helvetica-Bold', size: 6.7, color: C.muted, characterSpacing: 0.85,
  });
  write(doc, issuer.legalName, M + 12, boxY + 22, {
    font: 'Helvetica-Bold', size: 9.2, color: C.ink, width: boxW - 24, height: 26, lineGap: 1, ellipsis: true,
  });
  write(doc, `RUC  ${issuer.ruc}`, M + 12, boxY + 50, {
    font: 'Helvetica-Bold', size: 8.2, color: C.inkSoft, width: boxW - 24,
  });
  write(doc, issuer.address || 'Domicilio no consignado', M + 12, boxY + 63, {
    font: 'Helvetica', size: 7.6, color: C.muted, width: boxW - 24, height: 15, ellipsis: true,
  });

  doc.lineWidth(0.6).roundedRect(rightX, boxY, boxW, boxH, 9).fillAndStroke(C.cream, C.line);
  write(doc, 'USUARIO DEL SERVICIO', rightX + 12, boxY + 10, {
    font: 'Helvetica-Bold', size: 6.7, color: C.muted, characterSpacing: 0.85,
  });
  write(doc, client.name, rightX + 12, boxY + 22, {
    font: 'Helvetica-Bold', size: 9.2, color: C.ink, width: boxW - 24, height: 26, lineGap: 1, ellipsis: true,
  });
  write(doc, `${client.docType}  ${client.docNumber}`, rightX + 12, boxY + 50, {
    font: 'Helvetica-Bold', size: 8.2, color: C.inkSoft, width: boxW - 24,
  });
  write(doc, client.address || 'Domicilio no consignado', rightX + 12, boxY + 63, {
    font: 'Helvetica', size: 7.6, color: C.muted, width: boxW - 24, height: 15, ellipsis: true,
  });

  // Servicio
  const serviceLabelY = boxY + boxH + 16;
  write(doc, 'SERVICIO PRESTADO', M, serviceLabelY, {
    font: 'Helvetica-Bold', size: 6.7, color: C.muted, characterSpacing: 0.85,
  });
  doc.roundedRect(M, serviceLabelY + 13, CONTENT_W, 58, 9).fill(C.soft);
  write(doc, receipt.serviceDescription, M + 12, serviceLabelY + 26, {
    font: 'Helvetica', size: 9.6, color: C.ink, width: CONTENT_W - 24, height: 36, lineGap: 2.2, ellipsis: true,
  });

  // Totales
  const totalsY = serviceLabelY + 13 + 58 + 18;
  const totalsW = 225;
  const tx = RIGHT - totalsW;
  const leftW = tx - M - 24;
  doc.moveTo(tx, totalsY).lineTo(RIGHT, totalsY).lineWidth(0.8).strokeColor(C.ink).stroke();

  let rowY = totalsY + 10;
  write(doc, 'Total por honorarios', tx, rowY, { size: 8.3, color: C.muted, width: 118 });
  write(doc, formatMoney(receipt.amount, 'PEN'), tx + 118, rowY, {
    font: 'Helvetica-Bold', size: 8.4, color: C.ink, width: totalsW - 118, align: 'right',
  });
  rowY += 19;
  write(doc, 'Retención IR 4.ª categoría (8%)', tx, rowY, { size: 8.3, color: C.muted, width: 140 });
  write(doc, receipt.retention > 0 ? `- ${formatMoney(receipt.retention, 'PEN')}` : formatMoney(0, 'PEN'), tx + 140, rowY, {
    font: 'Helvetica-Bold', size: 8.4, color: C.ink, width: totalsW - 140, align: 'right',
  });
  rowY += 23;
  doc.roundedRect(tx, rowY, totalsW, 34, 7).fill(C.ink);
  write(doc, 'IMPORTE NETO RECIBIDO', tx + 12, rowY + 12.5, {
    font: 'Helvetica-Bold', size: 6.9, color: C.white, characterSpacing: 0.45, width: 112,
  });
  write(doc, formatMoney(receipt.netAmount, 'PEN'), tx + 112, rowY + 10.5, {
    font: 'Helvetica-Bold', size: 10.8, color: C.white, width: totalsW - 124, align: 'right',
  });

  write(doc, 'FORMA DE PAGO', M, totalsY, {
    font: 'Helvetica-Bold', size: 6.7, color: C.muted, characterSpacing: 0.8,
  });
  const paymentText = receipt.paymentMethod === 'credito'
    ? `Crédito · vence el ${formatDateLong(receipt.dueDate)}`
    : 'Contado';
  write(doc, paymentText, M, totalsY + 11, {
    font: 'Helvetica-Bold', size: 8.2, color: C.ink, width: leftW, height: 12, ellipsis: true,
  });

  write(doc, 'RETENCIÓN APLICADA', M, totalsY + 35, {
    font: 'Helvetica-Bold', size: 6.7, color: C.muted, characterSpacing: 0.8,
  });
  write(doc, receipt.retention > 0 ? 'Sí · 8% del total del recibo' : 'No', M, totalsY + 46, {
    font: 'Helvetica-Bold', size: 8.2, color: C.ink, width: leftW, height: 12, ellipsis: true,
  });
  const reason = receipt.retention > 0
    ? 'Se retiene el 8% porque el recibo supera S/ 1,500 y el pagador es agente de retención.'
    : 'No corresponde retención según el monto, la condición del pagador o la suspensión vigente.';
  write(doc, reason, M, totalsY + 59, {
    font: 'Helvetica', size: 7.3, color: C.muted, width: leftW, height: 29, lineGap: 1.8, ellipsis: true,
  });

  let wordsY = Math.max(totalsY + 112, rowY + 34) + 14;
  if (wordsY + 70 > 760) {
    doc.addPage();
    doc.rect(0, 0, PAGE_W, 7).fill(C.red);
    write(doc, `RECIBO POR HONORARIOS  ·  ${receipt.fullNumber}`, M, 34, {
      font: 'Helvetica-Bold', size: 7.8, color: C.red, characterSpacing: 0.4,
    });
    wordsY = 62;
  }
  write(doc, 'IMPORTE NETO EN LETRAS', M, wordsY, {
    font: 'Helvetica-Bold', size: 6.7, color: C.muted, characterSpacing: 0.8,
  });
  write(doc, `SON: ${amountToWords(receipt.netAmount, 'PEN').toUpperCase()}`, M, wordsY + 14, {
    font: 'Helvetica-Bold', size: 8.1, color: C.ink, width: CONTENT_W, height: 32, lineGap: 2, ellipsis: true,
  });
  doc.roundedRect(M, wordsY + 50, CONTENT_W, 28, 7).fill(C.soft);
  write(doc, 'El recibo por honorarios corresponde a rentas de cuarta categoría. La retención, si se aplica, es un pago a cuenta del Impuesto a la Renta del emisor.', M + 10, wordsY + 58, {
    font: 'Helvetica', size: 7, color: C.muted, width: CONTENT_W - 20, height: 14, ellipsis: true,
  });

  drawFooter(
    doc,
    `Documento de control · Recibo por honorarios ${receipt.fullNumber}`,
    status.note,
  );
  return doc;
}
