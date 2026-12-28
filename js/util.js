// Utilidades generales. Todo el DOM se construye con textContent: nunca innerHTML con datos.
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false || ((k === 'disabled' || k === 'required' || k === 'readonly') && !v)) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  return el;
}
function append(el, children) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
}
const SVGNS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs, ...children) {
  const el = document.createElementNS(SVGNS, tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) el.setAttribute(k, String(v));
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function uid() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
}

// ---------- Dinero (siempre en céntimos enteros) ----------
const fmt = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN', minimumFractionDigits: 2 });
const fmt0 = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function money(cents, opts = {}) {
  const v = (cents || 0) / 100;
  if (opts.cur === 'USD') return (v < 0 ? '-' : '') + 'US$ ' + num.format(Math.abs(v)).replace(/\u00a0/g, ' ');
  const out = (opts.short && Math.abs(v) >= 1000 ? fmt0 : fmt).format(v);
  return out.replace(/\u00a0/g, ' ');
}
export function signedMoney(cents, cur) {
  return (cents > 0 ? '+' : cents < 0 ? '−' : '') + money(Math.abs(cents), { cur });
}
// Acepta "15", "15.5", "15,50", "1,234.50", "1.234,50", "S/ 20". Devuelve céntimos o null.
export function parseAmount(raw) {
  if (raw === null || raw === undefined) return null;
  let t = String(raw).trim().replace(/^s\/\.?\s*/i, '').replace(/\s/g, '');
  if (!t) return null;
  let neg = false;
  if (t.startsWith('-') || t.startsWith('−')) { neg = true; t = t.slice(1); }
  if (!/^[0-9.,]+$/.test(t)) return null;
  // Separador de miles bien puesto: grupos de tres y sin cero adelante ("1,234,567"; no "0.125" ni "1234.567")
  const groups = (x, sep) => (sep === '.' ? /^[1-9]\d{0,2}(\.\d{3})+$/ : /^[1-9]\d{0,2}(,\d{3})+$/).test(x);
  const lastDot = t.lastIndexOf('.'), lastComma = t.lastIndexOf(',');
  let intPart = t, dec = '';
  if (lastDot >= 0 && lastComma >= 0) {
    const sep = Math.max(lastDot, lastComma);
    intPart = t.slice(0, sep); dec = t.slice(sep + 1);
    if (!groups(intPart, t[sep] === '.' ? ',' : '.')) return null;
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = Math.max(lastDot, lastComma);
    if (!groups(t, t[sep])) { if (t.split(t[sep]).length > 2) return null; intPart = t.slice(0, sep); dec = t.slice(sep + 1); }
  }
  intPart = intPart.replace(/[.,]/g, '');
  if (dec.length > 2) return null;
  if (!/^\d*$/.test(intPart) || !/^\d*$/.test(dec)) return null;
  const cents = parseInt(intPart || '0', 10) * 100 + parseInt((dec + '00').slice(0, 2), 10);
  if (!(cents <= 1e12)) return null; // diez mil millones: más que eso es un error de tipeo
  return neg ? -cents : cents;
}
export function centsToInput(c) { return (c / 100).toFixed(2); }

// ---------- Celulares ----------
// Se guardan con código de país ("+51987654321"). Un número de 9 cifras que empieza en 9 es de Perú.
// Devuelve '' si está vacío y null si no se entiende.
export function parsePhone(raw) {
  const t = String(raw ?? '').trim(); if (!t) return '';
  if (/[^\d\s+().-]/.test(t)) return null;
  const intl = /^(\+|00)/.test(t); const d = t.replace(/\D/g, '').replace(/^00/, '');
  if (!intl && /^9\d{8}$/.test(d)) return '+51' + d;
  if (/^519\d{8}$/.test(d) || (intl && /^[1-9]\d{9,14}$/.test(d))) return '+' + d;
  return null;
}
export function showPhone(p) { const m = String(p || '').match(/^\+51(\d{3})(\d{3})(\d{3})$/); return m ? `${m[1]} ${m[2]} ${m[3]}` : p || ''; }

// ---------- Fechas (YYYY-MM-DD en hora local) ----------
export function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function today() { return isoDate(new Date()); }
export function addDays(iso, n) { const d = parseIso(iso); d.setDate(d.getDate() + n); return isoDate(d); }
export function parseIso(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); }
export function validIso(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = parseIso(iso); return isoDate(d) === iso;
}
export function monthKey(iso) { return iso.slice(0, 7); }
export function shiftMonth(mk, n) {
  const [y, m] = mk.split('-').map(Number); const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function monthName(mk, short = false) {
  const [y, m] = mk.split('-').map(Number);
  return short ? `${MES_C[m - 1]} ${String(y).slice(2)}` : `${MESES[m - 1]} ${y}`;
}
// Dos formas y nada más: con día de la semana para un hecho o un plazo ("Dom 27 dic"), y sin él para rangos y ejes ("27 dic").
// El año va solo si no es el actual. Nunca "Hoy" ni "Ayer": la fecha sigue siendo cierta aunque se lea otro día.
const DIA_C = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export function shortDate(iso) { const d = parseIso(iso), y = d.getFullYear() === parseIso(today()).getFullYear() ? '' : ` ${d.getFullYear()}`; return `${d.getDate()} ${MES_C[d.getMonth()]}${y}`; }
export const dayDate = iso => `${DIA_C[parseIso(iso).getDay()]} ${shortDate(iso)}`;
export const dayLabel = iso => dayDate(iso).replace(/^./, c => c.toUpperCase());
export function daysInMonth(mk) { const [y, m] = mk.split('-').map(Number); return new Date(y, m, 0).getDate(); }

// Normaliza texto para comparar (sin tildes, minúsculas, espacios simples)
export function norm(t) {
  return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

// Tinta de un ícono sobre un color lleno: blanca si se distingue (3 a 1, WCAG 1.4.11); si no, un tono oscuro de ese color.
export function inkOn(color) {
  const m = /^#([0-9a-f]{6})/i.exec(color); if (!m) return 'var(--accent-ink)';
  const c = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)), l = c.map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
  return 1.05 / (l + 0.05) >= 3 ? '#ffffff' : '#' + c.map(v => Math.round(v * 0.3).toString(16).padStart(2, '0')).join('');
}
// Alto que queda libre sobre el teclado: el de la página si se achicó, el visible si el teléfono lo informa, y si no, la mitad
export const altoLibre = (antes, ahora, visible) => (ahora < antes - 120 ? ahora : visible && visible < ahora - 120 ? Math.round(visible) : Math.round(ahora / 2));
