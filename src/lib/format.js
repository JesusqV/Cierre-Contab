const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

function pad(value, length = 2) {
  return String(value).padStart(length, '0');
}

export function cx(...classes) {
  return classes.filter(Boolean).join(' ');
}

export function money(value, currency = 'PEN') {
  const n = Number(value) || 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(n));
  const symbol = currency === 'USD' ? 'US$' : 'S/';
  return `${n < 0 ? '-' : ''}${symbol} ${formatted}`;
}

export function compactSoles(value) {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  const trim = (text) => text.replace(/\.0$/, '');
  if (abs >= 1000000) return `S/ ${trim((n / 1000000).toFixed(1))}M`;
  if (abs >= 1000) return `S/ ${trim((n / 1000).toFixed(1))}k`;
  return `S/ ${trim(n.toFixed(0))}`;
}

function isoParts(iso) {
  return String(iso || '').split('-').map(Number);
}

export function formatDateShort(iso) {
  if (!iso) return '—';
  const [year, month, day] = isoParts(iso);
  if (!year || !month || !day) return '—';
  return `${pad(day)} ${MONTHS_SHORT[month - 1]} ${year}`;
}

export function formatDateNumeric(iso) {
  if (!iso) return '—';
  const [year, month, day] = isoParts(iso);
  if (!year || !month || !day) return '—';
  return `${pad(day)}/${pad(month)}/${year}`;
}

export function formatDateLong(iso) {
  if (!iso) return '—';
  const [year, month, day] = isoParts(iso);
  if (!year || !month || !day) return '—';
  return `${day} de ${MONTHS[month - 1]} de ${year}`;
}

export function formatActivityTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad2 = (value) => String(value).padStart(2, '0');
  const time = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  const startOfDay = (value) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const today = new Date();
  const diffDays = Math.round((startOfDay(today) - startOfDay(date)) / 86400000);
  if (diffDays === 0) return `Hoy, ${time}`;
  if (diffDays === 1) return `Ayer, ${time}`;
  return `${pad2(date.getDate())} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}, ${time}`;
}

export function todayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(iso, days) {
  const [year, month, day] = isoParts(iso);
  const date = new Date(year, month - 1, day + Number(days || 0), 12, 0, 0);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function currentPeriod() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
}

export function shiftPeriod(period, offset) {
  const [year, month] = String(period).split('-').map(Number);
  const date = new Date(year, month - 1 + offset, 1, 12, 0, 0);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

export function periodLabel(period, { lower = false } = {}) {
  const [year, month] = String(period || '').split('-').map(Number);
  if (!year || !month) return '';
  const label = `${MONTHS[month - 1]} ${year}`;
  return lower ? label : `${label.charAt(0).toUpperCase()}${label.slice(1)}`;
}

export function monthShort(period) {
  const [year, month] = String(period || '').split('-').map(Number);
  if (!year || !month) return '';
  return `${MONTHS_SHORT[month - 1].charAt(0).toUpperCase()}${MONTHS_SHORT[month - 1].slice(1)}`;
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

export const EXPENSE_CATEGORIES = [
  'Alquiler',
  'Planilla',
  'Servicios',
  'Honorarios',
  'Software',
  'Movilidad',
  'Capacitación',
  'Tributos',
  'Otros',
];

export const REGIME_OPTIONS = [
  'Régimen General',
  'Régimen MYPE Tributario',
  'Régimen Especial de Renta (RER)',
  'Nuevo RUS',
];
