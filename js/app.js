import { altoLibre, h, s as svgEl, money, signedMoney, parseAmount, centsToInput, today, monthKey, shiftMonth, monthName, dayLabel, dayDate, shortDate, norm, isoDate, uid, validIso, addDays, parsePhone, showPhone, inkOn } from './util.js';
import * as db from './db.js';
import { createVault, unlockVault, changePin, encryptJson, decryptJson, makeBackup, openBackup, newCode, plainCode, wrapWithCode } from './crypto.js';
import { TYPES, PALETTE, newState, upgrade, byId, accountBalances, monthTotals, totals, PERIODS, periodOf, shiftPeriod, inPeriod, comparePeriod, periodBars, daysBetween, payRecurring, unpayTxn, maybePaid, isLoan, loanRate, loanPer, loanTable, loanCost, loanCapital, yearly, whoOf, planLeft, parties, debtSides, groupTxns, removeTxns, asCuota, cuotasByMonth, budgetStatus, limitIn, setLimit, nextLimit, firstLimit, joinLimits, debtOpen, peopleList, peopleBalances, phoneOf, rememberPerson, renamePerson, forgetPerson, debtName, places, isRide, planAccount,
  recurringDue, detectRecurring, addTxn, sortTxns, countedAmount, guessIcon, debtMessage, settlePerson, consolidatePerson, payDebt, forgiveSplit, openDebtsOf, creditInfo, creditAlerts,
  planCuotas, planRemaining, planPaidCount, planLabel, cuotasDue, payCuota, nextCuota, splitTotal, firstCuotaDate, cuotaOf, pendingFor, goalInfo, accCur, nombreCuenta, tipoCuenta, toPEN, balToPEN, usdRate, investInfo, setCardDebt, setCardDates, cardCycle, lastCycle, cardShifts, planFirst, planTotal, cuotaDate, problemIn, looksLikeNumber } from './model.js';
import { parseMonefy, planImport, includeMaybe, applyImport, parsePaste, applyPaste, exportCsv, exportJson, readExport, parseSplitwise } from './io.js';
import { MAX_TEXTO, OTROS, NO_ENTENDIDO, textoDe, esOrden, pedido, leerMensaje, alReves } from './claude.js';
import { turnos, herramientas, leerRespuesta, consultado } from './consultar.js';
import { REGISTROS, SIN_CUENTA, camposDe, tiposDe, revisar, elegir, juntar, guardar, destinos, destino, enlace, cuentasPara, destinosDe, metasPropias, monedaDe, tipoCat, ladoDe, ponCuenta, yaTexto } from './registro.js';
import { ORIGENES, esBilletera, recuerdaCuenta, copiasDe, reglasImagenes, leerImagenes, repetidos, tomadaEl } from './imagenes.js';
import { SIN_FECHA, POR_ENVIO, enumera, enLotes, porLotes, diaDe, nombreDia, porDia, diaActual, hora12, preguntaDia, porDecidir, decide, confirma, loQueVe, REGLAS_CONVERSAR, leerConversacion, aBorrador, deBorrador } from './conversar.js';
import { pedidoCuadre, leerCuadre, enGrupos } from './cuadrar.js';
import { evolution } from './charts.js';
import { GLYPHS } from './glyphs.js';
import { canon, connect as cloudConnect, makeLock, checkLock } from './cloud.js';

const APP_VERSION = '2.18.0';
const root = document.getElementById('app');
// Con qué ícono y nombre se abrió la app: los trae la página (index.html o una de tools/iconos.py), así se conocen antes del PIN
const ICONOS = [['', 'Mis Gastos'], ['marea', 'Marea'], ['cumbre', 'Cumbre'], ['maceta', 'Maceta'], ['cometa', 'Cometa'], ['faro', 'Faro']];
let ICONO = root.dataset.icono || '', NOMBRE = root.dataset.nombre || 'Mis Gastos'; const DE_FABRICA = ICONO, iconKey = 'mg-icono';
let meta = null, dek = null, st = null;
// Dentro de Claude (artifact) los datos van a la base de datos de tu cuenta de Claude; fuera de Claude (PWA), cifrados en el teléfono.
const CLOUD = typeof globalThis.claude?.use === 'function';
// En qué teléfono corre, solo para dar las instrucciones que tocan
const ANDROID = /Android/i.test(navigator.userAgent || ''), IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || '') || (/Macintosh/.test(navigator.userAgent || '') && navigator.maxTouchPoints > 1);
let installer = null; // Chrome avisa que la app se puede instalar; se usa al tocar "Instalar"
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; document.querySelectorAll('.inst').forEach(b => b.classList.remove('hidden')); document.querySelectorAll('.inst-s').forEach(b => b.classList.add('hidden')); });
let cloud = null, held = null;
let ui = { tab: 'home', stack: [], period: null, barEnd: null, flip: new Set(), txLimit: 150 }; // flip: días que van al revés de la vista general (abiertos o cerrados a mano)

// ================= Guardado =================
let saveChain = Promise.resolve();
function save() {
  if (CLOUD) { if (st && cloud) { cloud.attach(st); saveChain = cloud.push(); } return saveChain; }
  if (!st || !dek) return saveChain;
  const p = encryptJson(dek, st); // serializa ahora mismo
  saveChain = saveChain.then(() => p).then(box => db.set('vault', box)).catch(e => { console.error(e); toast('No se pudo guardar. Intenta de nuevo.', 'bad'); });
  return saveChain;
}
function commit(msg) { save(); if (msg) toast(msg); render(); }

// ================= Utilidades UI =================
function toast(text, kind = '', undo = null) {
  document.querySelectorAll('.toast.act').forEach(x => x.remove());
  const t = h('div', { class: 'toast ' + kind + (undo ? ' act' : ''), role: 'status' }, undo ? h('span', null, text) : text, undo ? h('button', { type: 'button', onclick: () => { t.remove(); undo(); } }, 'Deshacer') : null);
  document.body.appendChild(t); const ms = undo ? 6000 : 2600;
  setTimeout(() => t.classList.add('out'), ms); setTimeout(() => t.remove(), ms + 500);
}
// Diálogos propios (dentro de Claude no se permiten los del navegador)
function dialog(msg, { ok, cancel = 'Cancelar', danger = /borrar|quitar|eliminar|reemplazar/i.test(msg), input = null, modo = 'decimal' } = {}) {
  // El botón dice lo que hace ("Borrar", "Archivar"), no solo "Sí"
  if (!ok) { const v = (msg.match(/^¿\s*(\p{L}+)/u) || [])[1] || ''; ok = /^(borrar|archivar|quitar|eliminar|reemplazar|juntar|unir|registrar|deshacer|cambiar|restaurar|pasar|marcar)$/i.test(v) ? v[0].toUpperCase() + v.slice(1).toLowerCase() : 'Sí'; }
  return new Promise(res => {
    const prev = document.activeElement;
    const inp = input !== null ? h('input', { type: 'text', inputmode: modo, value: input, maxlength: 140 }) : null;
    const close = v => { ov.classList.add('out'); setTimeout(() => ov.remove(), 160); try { prev?.focus?.({ preventScroll: true }); } catch {} res(v); syncHistory(); };
    const okBtn = btn(ok, () => close(inp ? inp.value : true), danger ? 'danger-solid' : 'primary');
    const ov = h('div', { class: 'modal' + (inp ? ' arriba' : ''), onclick: e => { if (e.target === ov) close(inp ? null : false); } },
      h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' }, h('p', null, msg), inp, h('div', { class: 'row gap' }, btn(cancel, () => close(inp ? null : false)), okBtn)));
    ov.addEventListener('keydown', e => { if (e.key === 'Escape') close(inp ? null : false); if (e.key === 'Enter' && inp) close(inp.value); });
    ov.close = () => close(inp ? null : false); document.body.appendChild(ov); (inp || okBtn).focus(); syncHistory();
  });
}
const confirmBox = msg => dialog(msg);
const textBox = (msg, value = '') => dialog(msg, { ok: 'Guardar', input: value, danger: false });
// ---------- Teclado del teléfono ----------
// En el iPhone (y en Chrome para Android desde la versión 108) el teclado se pone encima y no achica la página: lo fijo abajo queda tapado.
// Dentro de Claude la app vive en un recuadro que tampoco se entera, así que no se mide el teclado: se cuenta con que ocupa la mitad de abajo.
// Por eso toda hoja donde se escribe (`.arriba`) nace pegada arriba y, mientras se escribe, cabe entera en la mitad de arriba con sus botones.
const touch = () => matchMedia('(pointer: coarse)').matches;
const isText = el => !!el?.matches?.('textarea, input') && !el.readOnly && !['date', 'checkbox', 'radio', 'file', 'color', 'range', 'button', 'hidden'].includes(el.type);
let touchedAt = 0, typingOff = null;
document.addEventListener('pointerdown', () => { touchedAt = Date.now(); }, { capture: true, passive: true });
function startTyping(el) { if (!isText(el) || !touch()) return; clearTimeout(typingOff); const c = document.body.classList; if (!c.contains('escribiendo')) altoAntes = [window.innerWidth, window.innerHeight]; c.add('escribiendo'); c.toggle('en-caja', !!el.closest('.compon')); medirLibre(); setTimeout(() => reveal(el), 350); }
// En los chats la caja va abajo, debajo de lo último, como en cualquier chat. Al escribir, el chat entero ocupa solo la parte que queda libre sobre el teclado, con la caja en su borde.
// Se cuenta con la mitad de la pantalla. Si el teléfono sí informa cuánto queda (achica la página o la parte visible), se usa esa medida, que es más exacta.
let altoAntes = [0, 0];
function medirLibre() { if (!document.body.classList.contains('en-caja')) return; if (window.innerWidth !== altoAntes[0]) altoAntes = [window.innerWidth, window.innerHeight]; document.body.style.setProperty('--libre', `${altoLibre(altoAntes[1], window.innerHeight, window.visualViewport?.height)}px`); }
window.addEventListener('resize', medirLibre); window.visualViewport?.addEventListener?.('resize', medirLibre); window.visualViewport?.addEventListener?.('scroll', () => { if (document.body.classList.contains('en-caja')) window.scrollTo(0, 0); });
// Con el teclado abierto, tocar fuera de la caja lo cierra. Va en el clic, cuando el botón tocado ya hizo lo suyo
document.addEventListener('click', e => { if (document.body.classList.contains('en-caja') && !e.target.closest?.('.compon')) { const a = document.activeElement; if (a?.closest?.('.compon')) a.blur(); } });
document.addEventListener('focusin', e => { if (Date.now() - touchedAt < 1000) startTyping(e.target); }); // sin un toque, el iPhone enfoca pero no abre el teclado
document.addEventListener('click', e => { if (!document.body.classList.contains('escribiendo')) startTyping(e.target); });
// Al soltar se espera un momento: si el botón se moviera antes de terminar el toque, el toque se perdería
document.addEventListener('focusout', () => { clearTimeout(typingOff); typingOff = setTimeout(() => { if (!isText(document.activeElement)) document.body.classList.remove('escribiendo', 'en-caja'); }, 300); });
// Deja el campo, y el botón de su formulario si cabe, en la mitad de arriba. Si el teléfono ya lo acomodó, no hace nada.
function reveal(el) {
  if (!el.isConnected || document.activeElement !== el) return; const f = el.getBoundingClientRect(), box = el.closest('.sheet-b');
  if (box) { const b = box.getBoundingClientRect(); if (f.bottom > b.bottom - 6) box.scrollTop += f.bottom - b.bottom + 12; else if (f.top < b.top) box.scrollTop -= b.top - f.top + 6; return; }
  if (el.closest('.compon')) return window.scrollTo(0, 0); // el chat ya cabe entero: si el teléfono movió la página, vuelve a su lugar
  if (el.closest('.modal') || window.visualViewport?.offsetTop > 0) return;
  const free = window.innerHeight * .5, next = el.closest('.card, form')?.querySelector('.btn.primary')?.getBoundingClientRect(), end = next && next.bottom > f.bottom && next.bottom - f.top < free - 96 ? next.bottom : f.bottom;
  const by = Math.min(end + 12 - free, f.top - 84); if (by > 0) window.scrollBy({ top: by, behavior: 'smooth' });
}
// ---------- Botón Atrás del teléfono ----------
// En Android el botón (o gesto) Atrás tiene que cerrar la hoja o volver una pantalla, no salir de la app. Se guarda un paso del
// historial por cada nivel abierto. Dentro de Claude el historial es de la página de Claude: ahí no se toca.
let steps = 0, moving = null, syncing = null; // moving: temporizador mientras el navegador retrocede por pedido de la app
const openSheets = () => [...document.querySelectorAll('.modal:not(.out)')];
const depth = () => (st ? openSheets().length + ui.stack.length + (ui.tab !== 'home' ? 1 : 0) : 0);
function syncHistory() {
  if (CLOUD) return; clearTimeout(syncing);
  syncing = setTimeout(() => { if (moving) return; const d = depth();
    while (steps < d) history.pushState({ mg: ++steps }, '');
    if (steps > d) { const n = d - steps; steps = d; moving = setTimeout(() => { moving = null; syncHistory(); }, 1000); history.go(n); } }, 0);
}
if (!CLOUD) window.addEventListener('popstate', e => {
  if (moving) { clearTimeout(moving); moving = null; syncHistory(); return; }
  const n = Number(e.state?.mg) || 0; steps = n;
  for (let i = 0; i < 50 && depth() > n; i++) { const m = openSheets().pop(); if (m) { m.close ? m.close() : m.remove(); if (m.isConnected) m.classList.add('out'); } else if (ui.stack.length) back(); else tab('home'); }
  syncHistory();
});
function go(view, params = {}) { ui.stack.push({ view, params }); render(); window.scrollTo(0, 0); }
function back() { ui.stack.pop(); render(); }
function tab(name) { if (name === 'home') { ui.period = ui.barEnd = null; ui.flip.clear(); ui.txLimit = 150; } ui.tab = name; ui.stack = []; render(); window.scrollTo(0, 0); }
const isStandalone = () => window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
// Solo un input/select/textarea va dentro de <label>; botones (colores, segmentos) van en <div>
// para que tocar uno no active otro control (fallaba el selector de color en iPhone).
const field = (label, input, hint) => h(['INPUT', 'SELECT', 'TEXTAREA'].includes(input?.tagName) ? 'label' : 'div',
  { class: 'field' }, h('span', { class: 'lbl' }, label), input, hint ? h('small', { class: 'hint' }, hint) : null);
const ICON_MAP = { home: 'house', list: 'receipt', chart: 'chart-pie', more: 'ellipsis', back: 'chevron-left', chev: 'chevron-right', edit: 'pencil' };
const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined); // sin lo heredado: una categoría puede llamarse "constructor"
function glyph(name, sw = 1.9) {
  const els = own(GLYPHS, name) || GLYPHS.tag;
  return svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': sw, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, els.map(([t, a]) => svgEl(t, a)));
}
const icon = (name, sw = 2) => glyph(ICON_MAP[name] || name, name === 'more' ? 2.6 : sw);
// Íconos propios por categoría (por nombre o por el emoji que tenía antes); se puede cambiar en Categorías.
const CAT_GLYPH = { casa: 'house', comida: 'shopping-cart', supermercado: 'shopping-cart', mercado: 'shopping-cart', comunicaciones: 'smartphone', deportes: 'dumbbell', entretenimiento: 'clapperboard',
  higiene: 'droplets', mascotas: 'paw-print', regalos: 'gift', restaurante: 'utensils', ropa: 'shirt', salud: 'pill', taxi: 'car-taxi-front', transporte: 'bus', viajes: 'plane',
  educacion: 'graduation-cap', servicios: 'lightbulb', otros: 'package', sueldo: 'briefcase', 'trabajos extra': 'wrench', 'regalos recibidos': 'party-popper', 'otros ingresos': 'coins',
  ventas: 'tag', cafe: 'coffee', bebidas: 'beer', gasolina: 'fuel', internet: 'wifi', musica: 'music', juegos: 'gamepad-2', libros: 'book-open', belleza: 'scissors', bebe: 'baby', hogar: 'house',
  tecnologia: 'laptop', suscripciones: 'tv', delivery: 'shopping-bag', compras: 'shopping-bag', bancos: 'landmark', impuestos: 'receipt', alquiler: 'building-2', luz: 'zap', agua: 'droplets', gas: 'flame', telefono: 'phone' };
const EMOJI_GLYPH = { '🏠': 'house', '🛒': 'shopping-cart', '📱': 'smartphone', '⚽': 'dumbbell', '🎬': 'clapperboard', '🧴': 'droplets', '🐾': 'paw-print', '🎁': 'gift', '🍽️': 'utensils', '👕': 'shirt',
  '💊': 'pill', '🚕': 'car-taxi-front', '🚌': 'bus', '✈️': 'plane', '📚': 'graduation-cap', '💡': 'lightbulb', '📦': 'package', '💼': 'briefcase', '🧾': 'wrench', '🎉': 'party-popper', '💰': 'coins', '🏷️': 'tag',
  '☕': 'coffee', '🍺': 'beer', '⛽': 'fuel', '🎵': 'music', '🎮': 'gamepad-2', '💇': 'scissors', '👶': 'baby', '💻': 'laptop', '📺': 'tv', '🛍️': 'shopping-bag', '❤️': 'heart', '🐶': 'dog', '🐱': 'cat' };
// Íconos para categorías, con las palabras con que se buscan (la primera es su nombre). Para agregar uno: su trazo en glyphs.js y una línea aquí.
const ICONS_ES = [['shopping-cart', 'mercado compras supermercado comida'], ['utensils', 'restaurante comida almuerzo cena menú'], ['coffee', 'café desayuno bebida'], ['beer', 'cerveza bar bebida alcohol'], ['cake', 'torta cumpleaños postre dulce'],
  ['bus', 'bus transporte pasaje micro'], ['car-taxi-front', 'taxi auto transporte carro'], ['train-front', 'tren metro transporte'], ['bike', 'bicicleta transporte deporte'], ['fuel', 'gasolina combustible auto grifo'], ['plane', 'viaje avión vacaciones'],
  ['house', 'casa hogar alquiler'], ['building-2', 'edificio departamento alquiler oficina'], ['lightbulb', 'luz servicios foco'], ['zap', 'electricidad luz energía servicios'], ['droplets', 'agua higiene servicios'], ['flame', 'gas cocina fuego servicios'], ['wifi', 'internet wifi servicios'], ['smartphone', 'celular teléfono comunicaciones'], ['tv', 'televisión suscripciones streaming'],
  ['pill', 'medicina salud farmacia pastilla'], ['stethoscope', 'médico salud doctor consulta'], ['heart', 'corazón pareja salud'], ['scissors', 'peluquería belleza corte'], ['sparkles', 'limpieza belleza brillo'], ['glasses', 'lentes vista salud'],
  ['shirt', 'ropa vestimenta polo'], ['shopping-bag', 'compras delivery bolsa'], ['store', 'tienda negocio bodega'], ['gift', 'regalo cumpleaños'], ['party-popper', 'fiesta celebración'], ['clapperboard', 'cine película entretenimiento'], ['ticket', 'entrada evento concierto'], ['music', 'música concierto'], ['gamepad-2', 'juegos videojuegos entretenimiento'], ['dumbbell', 'gimnasio deporte ejercicio'],
  ['book-open', 'libro lectura estudio'], ['graduation-cap', 'educación estudio universidad colegio curso'], ['baby', 'bebé hijo niños'], ['paw-print', 'mascota animal veterinario'], ['dog', 'perro mascota'], ['cat', 'gato mascota'], ['tree-palm', 'playa vacaciones viaje palmera'], ['umbrella', 'seguro paraguas'], ['flower', 'flores jardín plantas'],
  ['laptop', 'computadora tecnología laptop trabajo'], ['wrench', 'reparación herramienta mantenimiento'], ['hammer', 'construcción herramienta casa'], ['briefcase', 'trabajo sueldo oficina'], ['coins', 'monedas dinero ingresos'], ['hand-coins', 'préstamo dinero propina'], ['banknote', 'billete efectivo dinero'], ['receipt', 'recibo impuestos factura'], ['landmark', 'banco impuestos trámites'], ['tag', 'etiqueta venta otros'], ['package', 'paquete envío otros']];
const catGlyph = c => (own(GLYPHS, c?.glyph) && c.glyph) || own(CAT_GLYPH, norm(c?.name || '')) || own(EMOJI_GLYPH, c?.icon) || (c?.type === 'income' ? 'coins' : 'tag');
const accGlyph = a => { const n = norm(a?.name || ''); return a?.kind === 'credit' ? 'credit-card' : a?.kind === 'invest' ? 'trending-up' : /yape|plin|tunki|bim/.test(n) ? 'smartphone'
  : /efectivo|cash|billetera/.test(n) ? 'banknote' : a?.currency === 'USD' ? 'dollar-sign' : /ahorro/.test(n) ? 'piggy-bank' : 'landmark'; };
// Ficha de ícono: cuadro redondeado teñido con el color (de la categoría o cuenta)
const safeColor = c => (typeof c === 'string' && /^(#[0-9a-f]{3,8}|var\(--[a-z0-9-]+\))$/i.test(c) ? c : 'var(--accent)'); // un archivo o el chat podrían traer cualquier texto
// Ficha de color lleno: el ícono va blanco, y sobre un color claro va en un tono oscuro de ese mismo color, para que siempre se vea
const paint = (el, color) => { const c = safeColor(color); el.style.setProperty('--c', c); el.style.setProperty('--i', inkOn(c)); return el; };
const tile = (g, color, cls = '') => { const el = h('span', { class: 'tile ' + cls }, glyph(g)); return color ? paint(el, color) : el; };
// Ilustración para pantallas vacías: sol sobre el mar
function emptyArt() {
  return svgEl('svg', { viewBox: '0 0 160 96', class: 'empty-art', 'aria-hidden': 'true' },
    svgEl('circle', { cx: 112, cy: 34, r: 18, class: 'ea-sun' }),
    svgEl('path', { d: 'M0 62c20-10 40 10 60 0s40-10 60 0 30 6 40 0v34H0z', class: 'ea-w1' }),
    svgEl('path', { d: 'M0 74c22-8 42 8 64 0s42-8 64 0 22 5 32 0v22H0z', class: 'ea-w2' }));
}
// Inicial de una persona en un círculo con su propio color (siempre el mismo para el mismo nombre)
const avatar = name => { let n = 0; for (const ch of norm(name)) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  const el = h('span', { class: 'tile avatar' }, h('b', null, (name || '?').trim().slice(0, 1).toUpperCase())); return paint(el, PALETTE[n % PALETTE.length]); };
const empty = (title, text, action) => h('div', { class: 'empty' }, emptyArt(), h('strong', null, title), text ? h('p', { class: 'muted small' }, text) : null, action || null);
const chev = () => h('span', { class: 'chev' }, icon('chev'));
const card = (...c) => h('section', { class: 'card' }, ...c);
// Lo que no hace falta ver siempre: un bloque cerrado que se abre al tocarlo
const fold = (title, ...c) => h('details', { class: 'card fold' }, h('summary', null, h('span', null, title), glyph('chevron-right', 2.2)), h('div', { class: 'fold-b' }, ...c));
const headBtn = (ic, label, onclick, on = false) => h('button', { type: 'button', class: 'btn icon-btn' + (on ? ' on' : ''), 'aria-label': label, onclick }, icon(ic, 2.2));
const cap = t => t.replace(/^./, c => c.toUpperCase());
const monthWord = mk => monthTitle(mk).toLowerCase().replace(/ (\d{4})$/, (x, y) => (mk < shiftMonth(monthKey(today()), 6) && mk > shiftMonth(monthKey(today()), -6) ? '' : ` de ${y}`)); // "enero", con el año solo si hay duda
const monthTitle = mk => cap(monthName(mk).replace(' ' + today().slice(0, 4), '')); // el año solo si no es el actual
const curSym = cur => (cur === 'USD' ? 'US$' : 'S/');
const btn = (text, onclick, cls = '') => h('button', { type: 'button', class: 'btn ' + cls, onclick }, text);
// ---------- Piezas que se repiten ----------
// Reglas de posición: un texto largo se corta con "…", nunca empuja a otro elemento; y ninguna opción queda debajo de una lista que crece.
// Escala de jerarquía (AGENTS.md): 1 título de pantalla, 2 dato principal (panel), 3 encabezado de grupo (sec, bloque), 4 fila, 5 detalle (small).
const panel = (label, amount, { tone = '', note = null, onclick = null } = {}) => h(onclick ? 'button' : 'div', { type: onclick ? 'button' : null, class: 'sumup' + (tone ? ' ' + tone : ''), onclick }, h('small', null, label), h('strong', { class: 'num' + bigSize(amount) }, amount), note ? h('small', null, note) : null, onclick ? h('span', { class: 'hero-go' }, icon('chev', 2.4)) : null);
const sec = (title, right) => h('div', { class: 'sec-h' }, h('h2', { class: 'sec' }, title), right || null);
// Un grupo que contiene sus filas: encabezado de una línea con fondo propio (nombre, un número pequeño con cuántas son y total) y, dentro de la misma caja, el contenido.
// El número va sin palabra para no ocupar; `of` lo nombra para quien usa lector de pantalla.
const bloque = ({ title, n = null, of = '', amount = null, cls = '', open = true, toggle = null }, rows) => h('section', { class: 'day' + (open ? ' open' : '') }, h(toggle ? 'button' : 'div', { type: toggle ? 'button' : null, class: 'day-h' + (open ? ' open' : '') + (toggle ? '' : ' fija'), 'aria-expanded': toggle ? String(open) : null, onclick: toggle },
  h('span', { class: 'day-d' }, h('span', { class: 'l1' }, title), n === null ? null : h('small', null, String(n), h('span', { class: 'sr' }, ` ${of}`))), amount !== null ? h('strong', { class: 'num ' + cls }, amount) : null, toggle ? glyph('chevron-right', 2.4) : null), open ? h('div', { class: 'txlist' }, rows()) : null);
const cuotaTxt = (pl, i) => (pl.n === 1 ? 'Un solo pago' : `Cuota ${i + 1} de ${pl.n}`); // una deuda de un pago no habla de cuotas
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const mt = (name, sub) => h('span', { class: 'mt' }, h('span', { class: 'l1' }, name), sub ? h('small', null, sub) : null);
const seg = (opts, on, pick) => h('div', { class: 'seg' }, opts.map(([k, l]) => h('button', { type: 'button', class: on === k ? 'on' : '', 'aria-pressed': String(on === k), onclick: () => pick(k) }, l)));
// Agregar: siempre el mismo botón, en el mismo lugar (arriba de la lista) y con el nombre de lo que agrega
const addBtn = (label, fn) => h('button', { type: 'button', class: 'btn agregar', onclick: fn }, glyph('plus', 2.4), h('span', null, label));
// Cifras en columnas iguales: [etiqueta, texto, clase, alTocar]
const cifras = list => h('div', { class: 'cifras' }, list.map(([l, v, cls, fn, tone]) => h(fn ? 'button' : 'div', { type: fn ? 'button' : null, class: tone || null, onclick: fn || null }, h('small', null, l), h('strong', { class: 'num ' + (cls || '') + (v.length > 12 ? ' chico' : '') }, v))));
const bigSize = t => (t.length > 15 ? ' xl' : t.length > 12 ? ' l' : '');
// Flechas siempre en los bordes y el nombre al centro: cambiar de periodo no mueve nada
const navBar = (label, { pick, prev, next, sub = null }) => h('div', { class: 'nav' }, h('button', { type: 'button', class: 'btn icon-btn', 'aria-label': 'Anterior', disabled: !prev, onclick: prev || null }, icon('back', 2.2)),
  pick ? h('button', { type: 'button', class: 'nav-l', 'aria-label': `Periodo: ${label}.${sub ? ` ${sub}.` : ''} Cambiar`, onclick: pick }, h('span', { class: 'nav-t' }, h('span', { class: 'l1' }, label), sub ? h('small', null, sub) : null), glyph('chevron-right', 2.6)) : h('h2', { class: 'nav-l' }, h('span', null, label)),
  h('button', { type: 'button', class: 'btn icon-btn', 'aria-label': 'Siguiente', disabled: !next, onclick: next || null }, icon('chev', 2.2)));
// Listas largas: se dibujan por partes, y desde ocho elementos hay un buscador arriba
const PART = 60;
function many(items, row, cls = 'menu') {
  const box = h('div', { class: cls }), more = h('div'); let n = 0;
  const add = () => { box.append(...items.slice(n, n + PART).map(row)); n = Math.min(items.length, n + PART); more.replaceChildren(...(n < items.length ? [btn(`Ver más (${items.length - n})`, add, 'block')] : [])); };
  add(); return [box, more];
}
function finder(items, text, row, { label = 'Buscar', cls = 'menu', min = 8, none = 'Sin resultados' } = {}) {
  const out = h('div'); const draw = k => { const f = k ? items.filter(x => norm(text(x)).includes(k)) : items; out.replaceChildren(...(f.length ? many(f, row, cls) : [h('p', { class: 'muted center' }, none)])); };
  const q = items.length > min ? h('input', { type: 'search', class: 'search', placeholder: label, 'aria-label': label, autocomplete: 'off', oninput: e => draw(norm(e.target.value)) }) : null;
  draw(''); return [q, out];
}
// Atajos en una sola fila de alto fijo: entran los que caben completos, y "Más" abre el resto
// ---------- Periodo ----------
// Uno solo para Inicio y Reportes. La app recuerda si la persona mira por semana, mes o año.
const period = () => (ui.period ||= periodOf(st.settings.period || 'month'));
function periodLabel(p) {
  if (p.kind === 'month') return monthTitle(monthKey(p.from)); if (p.kind === 'year') return p.from.slice(0, 4);
  if (p.from === p.to) return shortDate(p.from);
  return `${monthKey(p.from) === monthKey(p.to) ? Number(p.from.slice(8)) : shortDate(p.from)} al ${shortDate(p.to)}`;
}
const periodWord = p => (p.kind === 'month' ? periodLabel(p).toLowerCase() : periodLabel(p));
function setPeriod(p) { ui.period = p; ui.txLimit = 150; if (p.kind !== 'custom' && st.settings.period !== p.kind) { st.settings.period = p.kind; save(); } render(); }
const laterThan = p => p.to < today() || st.txns.some(t => t.date > p.to), earlierThan = p => st.txns.some(t => t.date < p.from);
const periodBar = (p, set, any) => navBar(p ? periodLabel(p) : any, { pick: () => periodSheet(p, set, any), prev: p && earlierThan(p) ? () => set(shiftPeriod(p, -1)) : null, next: p && laterThan(p) ? () => set(shiftPeriod(p, 1)) : null });
// Elegir periodo: Semana, Mes, Año o Personalizado, sin más texto; las fechas salen solo con Personalizado. La misma hoja en Inicio, Reportes y Buscar.
// Sin filtros, un toque aplica y cierra. Con filtros (`extra`) se eligen todos juntos y se aplican con un botón (NN/g, filtros por lote en el teléfono).
function periodSheet(p, set, any, extra = null) {
  const ref = !p || inPeriod(p, today()) ? today() : p.to < today() ? p.to : p.from; let kind = p?.kind || '';
  const from = h('input', { type: 'date', value: p?.from || addDays(today(), -29), 'aria-label': 'Desde' }), to = h('input', { type: 'date', value: p ? p.to : today(), 'aria-label': 'Hasta' }), err = h('p', { class: 'err' });
  const own = () => { if (!validIso(from.value) || !validIso(to.value)) { err.textContent = 'Completa las dos fechas.'; return null; } return periodOf('custom', from.value, to.value); };
  const F = extra && { ...extra.f }; const apply = () => { const x = kind === 'custom' ? own() : kind ? periodOf(kind, ref) : null; if (kind && !x) return; if (extra) Object.assign(extra.f, F); ov.close(); set(x); };
  const row = (k, label) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(kind === k), class: 'pick' + (kind === k ? ' on' : ''), onclick: () => { kind = k; extra || k === 'custom' ? draw() : apply(); } }, h('span', null, label));
  const rows = h('div', { class: 'picks', role: 'radiogroup', 'aria-label': 'Periodo' }), dates = h('div', { class: 'fechas' }, h('div', { class: 'row gap' }, field('Desde', from), field('Hasta', to)), err, extra ? null : btn('Aplicar', apply, 'primary block'));
  // En Inicio el lugar de las fechas queda reservado, para que al mostrarlas no se muevan las opciones
  const draw = () => { rows.replaceChildren(...[any ? row('', any) : null, ...['week', 'month', 'year'].map(k => row(k, PERIODS[k])), row('custom', 'Personalizado')].filter(Boolean)); dates.classList.toggle(extra ? 'hidden' : 'oculto', kind !== 'custom'); }; draw();
  const ov = sheet(extra ? 'Filtros' : 'Periodo', [extra ? h('h3', { class: 'sub' }, 'Periodo') : null, rows, dates,
    extra ? extra.fields.map(([k, label, all, opts]) => field(label, select([['', all], ...opts], F[k], v => { F[k] = v; }, { 'aria-label': label }))) : null], extra ? { full: true, foot: btn('Aplicar', apply, 'primary block') } : {});
}
// Lo que está filtrado se lee siempre en el mismo renglón, y se quita con un toque
const filterText = (f, fields) => fields.filter(([k]) => f[k]).map(([k, , , opts]) => opts.find(([v]) => v === f[k])?.[1]).filter(Boolean).join(' · ');
function select(options, value, onchange, attrs = {}) {
  const el = h('select', { ...attrs, onchange: e => onchange(e.target.value) }, options.map(([v, l]) => h('option', { value: v }, l)));
  el.value = value ?? ''; return el;
}
const activeCats = type => st.categories.filter(c => c.type === type && !c.archived).sort((a, b) => a.name.localeCompare(b.name, 'es'));
const activeAccs = () => st.accounts.filter(a => !a.archived);
const penAccs = () => activeAccs().filter(a => (a.currency || 'PEN') === 'PEN' && !a.kind);
const moneyAccs = () => activeAccs().filter(a => a.kind !== 'invest');
const curOf = id => accCur(st, id);
const m$ = (cents, id) => money(cents, { cur: curOf(id) });
const planCur = pl => pl.withKind === 'card' ? curOf(pl.accountId) : 'PEN';
const catOf = t => byId(st.categories, t.categoryId);
const accName = id => nombreCuenta(byId(st.accounts, id)) || '—';
// Una cuenta para elegir: las tarjetas van después de las cuentas y dicen qué son, porque un banco puede tener las dos con el mismo nombre
const porTipo = l => [...l].sort((a, b) => Number(a.kind === 'credit') - Number(b.kind === 'credit')), opcionCuenta = (a, sub) => ({ label: a.name, sub: sub || tipoCuenta(a) || null, ic: tile(accGlyph(a), a.color, 'ci') });
async function downloadFile(name, text, mime) {
  if (CLOUD) {
    const dl = await globalThis.claude.use('downloads');
    if (!dl) { toast('Aquí no se pueden guardar archivos. Abre la app en el navegador o en una computadora.', 'bad'); return false; }
    try { await dl.save({ filename: name, data: text }); return true; }
    catch (e) { if (e?.code !== 'declined') toast(e?.code === 'host_unavailable' ? 'Esta app de Claude no puede guardar archivos. Ábrela en el navegador.' : 'No se pudo guardar el archivo.', 'bad'); return false; }
  }
  const file = new File([text], name, { type: mime });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    return navigator.share({ files: [file], title: name }).then(() => true).catch(e => { if (e.name === 'AbortError') return false; return fallback(); });
  }
  return Promise.resolve(fallback());
  function fallback() {
    const url = URL.createObjectURL(file);
    const a = h('a', { href: url, download: name }); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000); return true;
  }
}
function readFile(accept) {
  return new Promise(res => {
    const inp = h('input', { type: 'file', accept, class: 'hidden' });
    inp.addEventListener('change', async () => { const f = inp.files[0]; inp.remove(); if (!f) return res(null); if (f.size > 20e6) { toast('Archivo demasiado grande', 'bad'); return res(null); } res({ name: f.name, text: await f.text() }); });
    document.body.appendChild(inp); inp.click();
  });
}

// ================= Bloqueo automático =================
let idleTimer = null, hiddenAt = null;
function resetIdle() {
  clearTimeout(idleTimer);
  if (st) idleTimer = setTimeout(() => lock('Se bloqueó por inactividad'), (st.settings.lockMinutes || 5) * 60000);
}
['pointerdown', 'keydown', 'touchstart'].forEach(e => document.addEventListener(e, () => st && resetIdle(), { passive: true }));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { guardaPendiente(); hiddenAt = Date.now(); document.body.classList.add('shield'); }
  else {
    const away = hiddenAt ? (Date.now() - hiddenAt) / 1000 : 0; hiddenAt = null;
    if (st && away >= (st.settings.lockOnHideSeconds ?? 60)) lock();
    if (cloud?.pendiente) cloud.push();
    newDay();
    document.body.classList.remove('shield');
  }
});
// El día cambia a medianoche, según el reloj del teléfono. Si la app sigue abierta, la pantalla se pone al día sola, salvo que estés escribiendo.
let seenDay = today();
function newDay() { const was = seenDay; seenDay = today(); if (was === seenDay) return; if (ui.period && ui.period.kind !== 'custom' && inPeriod(ui.period, was)) ui.period = null; redrawIfIdle(); }
setInterval(newDay, 30000).unref?.();
window.addEventListener('online', () => { if (cloud?.pendiente) cloud.push(); });
window.addEventListener('pagehide', () => document.body.classList.add('shield'));
window.addEventListener('pageshow', () => { if (!hiddenAt) document.body.classList.remove('shield'); });
function lock(reason) {
  if (ui.demo) { location.replace(location.pathname); return; }
  charlas.registrar.cierra?.(); guardaPendiente(); const { borrador, queda } = charlas.registrar; // lo leído y sin guardar espera detrás del PIN; la conversación y las imágenes se borran
  for (const c of Object.values(charlas)) { c.corta?.abort(); [...c.imgs, ...c.fotos].forEach(quitaImg); Object.assign(c, nuevaCharla()); } Object.assign(charlas.registrar, { borrador, queda: queda || borrador });
  document.querySelectorAll('.modal, .toast').forEach(x => x.remove()); // un diálogo abierto no se queda encima del bloqueo
  if (CLOUD) held = st || held; else dek = null;
  clearTimeout(idleTimer); st = null; ui.stack = []; ui.tab = 'home'; syncHistory(); root.replaceChildren();
  if (CLOUD && !held) return; if (CLOUD && !held.lock) newPinScreen(claudeDoor()); else lockScreen(CLOUD ? claudeDoor() : phoneDoor(), reason);
}

// ================= Inicio / PIN =================
async function boot() {
  if (CLOUD) return cloudBoot();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) registerSW();
  try { if (navigator.storage?.persist) await navigator.storage.persist(); } catch {}
  if (new URLSearchParams(location.search).get('demo') === '1') {
    const { demoState } = await import('./demo.js'); st = upgrade(demoState()); ui.demo = true; // sin PIN, sin guardar
    const tema = { oscuro: 'dark', claro: 'light' }[new URLSearchParams(location.search).get('tema')]; if (tema) st.settings.theme = tema; render(); return;
  }
  meta = await db.get('meta');
  if (meta) lockScreen(phoneDoor()); else renderWelcome();
}

// ================= Tema =================
// Automático sigue al teléfono (en Claude, también al tema de Claude). Claro y Oscuro lo dejan fijo. Se guarda en settings.theme;
// este aparato recuerda además el último en localStorage, para la pantalla del PIN, donde los datos aún no se abren.
const THEMES = [['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Oscuro']], themeKey = 'mg-tema'; let theme = 'auto', hostTheme = null, darkRules = null;
function setTheme(t, keep = false) {
  t = t === 'dark' || t === 'light' ? t : 'auto'; if (keep) try { localStorage.setItem(themeKey, t); } catch {}
  if (t === theme) return; const el = document.documentElement; if (theme === 'auto') hostTheme = el.getAttribute('data-theme'); theme = t;
  try { darkRules ||= [...document.styleSheets].flatMap(x => [...x.cssRules]).filter(x => /prefers-color-scheme: dark/.test(x.media?.mediaText || '')); } catch { darkRules = null; }
  for (const x of darkRules || []) x.media.mediaText = t === 'auto' ? '(prefers-color-scheme: dark)' : t === 'dark' ? 'all' : 'not all';
  el.style.colorScheme = t === 'auto' ? '' : t; const a = t === 'auto' ? hostTheme : t; if (a) el.setAttribute('data-theme', a); else el.removeAttribute('data-theme');
  for (const m of document.querySelectorAll('meta[name=theme-color]')) { m.dataset.auto ||= m.content; m.content = t === 'auto' ? m.dataset.auto : t === 'dark' ? '#0b1519' : '#f5f1ea'; }
}
// Claude puede cambiar data-theme con la app abierta: se anota para Automático y se respeta el tema elegido
new MutationObserver(() => { const el = document.documentElement, a = el.getAttribute('data-theme'); if (theme !== 'auto' && a !== theme) { hostTheme = a; el.setAttribute('data-theme', theme); } }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
try { setTheme(localStorage.getItem(themeKey)); } catch {}
// Dentro de Claude el ícono y el nombre se eligen en Ajustes (settings.icon) y cambian al instante. Este aparato recuerda el último, para la pantalla del PIN.
function setIcon(k, keep = false) {
  const x = ICONOS.find(i => i[0] === k) || ICONOS.find(i => i[0] === DE_FABRICA) || ICONOS[0]; [ICONO, NOMBRE] = x; if (keep) try { localStorage.setItem(iconKey, x[0]); } catch {}
}
if (CLOUD) try { const k = localStorage.getItem(iconKey); if (k !== null) setIcon(k); } catch {}
// El encabezado se funde con el fondo de color y solo se vuelve sólido cuando algo pasa por debajo
window.addEventListener('scroll', () => document.body.classList.toggle('bajo', window.scrollY > 6), { passive: true });

// El PIN se puede guardar en Contraseñas o en otro gestor (NIST SP 800-63B-4 pide permitirlo): `current-password` al entrar y `new-password` al crearlo.
const digitsOnly = (p, on) => { if (on) { p.setAttribute('inputmode', 'numeric'); p.setAttribute('pattern', '[0-9]*'); } else { p.removeAttribute('inputmode'); p.removeAttribute('pattern'); } };
function pinInput(kind, attrs = {}) {
  const p = h('input', { type: 'password', name: 'pin', autocomplete: 'current-password', autocapitalize: 'off', spellcheck: 'false', class: 'pin', ...attrs }); digitsOnly(p, kind === 'digits'); return p;
}
const newPinInput = (kind, attrs) => pinInput(kind, { name: 'pin-nuevo', autocomplete: 'new-password', ...attrs });
const EASY = 'Ese PIN es muy fácil de adivinar. Elige otro.';
const easyPin = p => /^(\d)\1+$/.test(p) || '01234567890123'.includes(p) || '98765432109876'.includes(p);
function validPin(p, kind) { return kind === 'digits' ? /^\d{6,12}$/.test(p) : p.length >= 8; }
const pinProblem = (a, b, kind) => !validPin(a, kind) ? (kind === 'digits' ? 'Usa entre 6 y 12 dígitos.' : 'Usa al menos 8 caracteres.') : easyPin(a) ? EASY : a !== b ? 'Los dos no coinciden.' : '';
// Hay dos versiones de la app, y pueden estar en el mismo teléfono: cada pantalla del PIN dice cuál es.
const PLACE = CLOUD ? ['claude', 'En tu cuenta de Claude', 'sparkles', 'en Claude'] : ['telefono', 'Solo en este teléfono', 'smartphone', 'en el teléfono'];
const placeTag = d => h('p', { class: 'lugar ' + d.place[0] }, glyph(d.place[2]), h('span', null, d.place[1]));
const pinForm = (d, ...c) => h('form', { onsubmit: e => e.preventDefault() }, h('input', { type: 'text', class: 'sr', name: 'usuario', autocomplete: 'username', value: `${NOMBRE} ${d.place[3]}`, readonly: true, tabindex: '-1', 'aria-hidden': 'true' }), ...c);
const verTag = () => h('p', { class: 'version num' }, `Versión ${APP_VERSION}`); // al pie de toda pantalla de entrada, antes del PIN
const frontPage = (d, title, ...c) => { document.body.classList.remove('chat'); root.replaceChildren(h('main', { class: 'welcome lock' }, logo(), h('h1', null, title), placeTag(d), ...c, verTag())); window.scrollTo(0, 0); };
// Tarjeta para crear un PIN. `save(pin, tipo)` devuelve cuando ya quedó guardado; si falla, el PIN de antes sigue valiendo.
function newPinCard(d, { title = 'Crea tu PIN', note, ok, busy = 'Guardando…', letters = !CLOUD, save, fail = () => 'No se pudo guardar. Intenta de nuevo.' }) {
  let kind = 'digits'; const err = h('p', { class: 'err' });
  const p1 = newPinInput(kind, { placeholder: 'Mínimo 6 dígitos' }), p2 = newPinInput(kind, { placeholder: 'Repite tu PIN' });
  const other = letters ? btn('Prefiero una contraseña con letras', () => {
    kind = kind === 'digits' ? 'text' : 'digits'; const n = kind === 'digits'; for (const p of [p1, p2]) { p.value = ''; digitsOnly(p, n); }
    p1.placeholder = n ? 'Mínimo 6 dígitos' : 'Mínimo 8 caracteres'; p2.placeholder = n ? 'Repite tu PIN' : 'Repite tu contraseña'; other.textContent = n ? 'Prefiero una contraseña con letras' : 'Prefiero un PIN numérico';
  }, 'link') : null;
  const go = btn(ok, async () => {
    if (go.disabled) return; err.textContent = pinProblem(p1.value, p2.value, kind); if (err.textContent) return;
    go.disabled = true; go.textContent = busy; const pin = p1.value;
    try { await save(pin, kind); p1.value = p2.value = ''; } catch (e) { console.error(e); err.textContent = fail(e); go.disabled = false; go.textContent = ok; }
  }, 'primary block');
  p2.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); }); setTimeout(() => p1.focus(), 50);
  return card(h('h2', null, title), note ? h('p', { class: 'muted small' }, note) : null, pinForm(d, field('PIN', p1), field('Confirmar', p2), err, go, other));
}

// Cómo se instala en cada teléfono. En Chrome, si ya ofreció instalarla, basta un botón.
const installBtn = () => h('button', { type: 'button', class: 'btn primary block inst' + (installer ? '' : ' hidden'), onclick: async () => { if (!installer) return; const e = installer; installer = null; document.querySelectorAll('.inst').forEach(b => b.classList.add('hidden')); document.querySelectorAll('.inst-s').forEach(b => b.classList.remove('hidden')); try { await e.prompt(); } catch {} } }, 'Instalar en este teléfono');
const installSteps = () => h('span', { class: 'inst-s' + (installer ? ' hidden' : '') }, IOS ? 'En Safari toca Compartir → "Agregar a pantalla de inicio" y ábrela desde su ícono.' : ANDROID ? 'En Chrome toca ⋮ → "Agregar a pantalla principal" → "Instalar" y ábrela desde su ícono.' : 'Ábrela en tu celular e instálala desde el menú del navegador.');
const installNote = () => h('div', { class: 'note' }, h('strong', null, 'Primero, instálala. '), installSteps(), IOS ? ' Hazlo antes de crear tu PIN: lo que guardes en Safari no pasa a la app del ícono.' : null, installBtn());
function renderWelcome() {
  const d = phoneDoor();
  root.replaceChildren(h('main', { class: 'welcome' }, logo(), h('h1', null, NOMBRE), placeTag(d),
    h('p', { class: 'muted' }, 'Tu app privada de gastos. Todo se guarda cifrado en este teléfono: no hay servidor, cuentas ni anuncios.'),
    !isStandalone() ? installNote() : null,
    newPinCard(d, { note: 'Con él se cifran tus datos. En el siguiente paso recibes un código para entrar si lo olvidas.', ok: 'Crear mi bóveda', busy: 'Creando…', fail: e => 'No se pudo crear la bóveda: ' + e.message, save: async (pin, kind) => { await newVault(pin, kind, newState()); await giveCode(d, pin); } }), verTag()));
}
async function newVault(pin, kind, data) {
  const v = await createVault(pin), m = { ...v.meta, pinKind: kind, at: new Date().toISOString() };
  await db.setMany({ meta: m, vault: await encryptJson(v.dek, data), attempts: { fails: 0, until: 0 } }); meta = m; dek = v.dek; st = data; ui.tab = 'home'; resetIdle();
}

// ---------- La puerta: qué cambia entre las dos versiones ----------
// `rec` guarda los códigos de recuperación vigentes: { at, ok, … }. `ok` = el dueño escribió el final del código, o sea que lo guardó.
// Un código que se mostró y no se confirmó también abre: pudo haberlo guardado y no volver a la app.
const recList = x => (Array.isArray(x?.rec) ? x.rec : []);
const addRec = (x, r) => [...recList(x).filter(y => y.ok), r];
const phoneDoor = () => ({
  place: PLACE, kind: () => meta?.pinKind || 'digits', info: () => meta, attempts: async () => (await db.get('attempts')) || { fails: 0, until: 0 }, setAttempts: a => db.set('attempts', a),
  async open(pin) { try { dek = await unlockVault(pin, meta); st = upgrade(await decryptJson(dek, await db.get('vault'))); return true; } catch { dek = null; st = null; return false; } },
  async find(code) { for (const r of recList(meta)) try { await unlockVault(plainCode(code), r); return r; } catch {} return null; },
  async renew(code, r, pin, kind) { const n = await changePin(plainCode(code), pin, r), m = { ...n.meta, pinKind: kind, at: new Date().toISOString() }, data = upgrade(await decryptJson(n.dek, await db.get('vault'))); await db.setMany({ meta: m, attempts: { fails: 0, until: 0 } }); meta = m; dek = n.dek; st = data; },
  async makeRec(pin, code) { const m = { ...meta, rec: addRec(meta, { ...await wrapWithCode(pin, code, meta), at: new Date().toISOString(), ok: false }) }; await db.set('meta', m); meta = m; },
  async keepRec() { const m = { ...meta, rec: [{ ...recList(meta).at(-1), ok: true }] }; await db.set('meta', m); meta = m; },
});
const claudeDoor = () => {
  const now = () => st || held, put = async l => { const s = now(), was = s.lock; s.lock = l; cloud.attach(s); if (!await cloud.push()) { s.lock = was; throw new Error('no se guardó'); } };
  return {
    place: PLACE, kind: () => now()?.lock?.kind || 'digits', info: () => now()?.lock, attempts: async () => getAttempts(), setAttempts: async a => setAttempts(a),
    async open(pin) { if (!await checkLock(pin, held.lock)) return false; st = held; held = null; return true; },
    async find(code) { for (const r of recList(held.lock)) if (await checkLock(plainCode(code), r)) return r; return null; },
    async renew(code, r, pin, kind) { if (r ? !recList(held.lock).some(x => x.hash === r.hash) : held.lock) throw new Error('el PIN cambió mientras tanto'); await put({ ...await makeLock(pin, kind), at: new Date().toISOString() }); setAttempts({ fails: 0, until: 0 }); st = held; held = null; },
    async makeRec(pin, code) { const l = now().lock; await put({ ...l, rec: addRec(l, { ...await makeLock(plainCode(code)), at: new Date().toISOString(), ok: false }) }); },
    async keepRec() { const l = now().lock; await put({ ...l, rec: [{ ...recList(l).at(-1), ok: true }] }); },
  };
};
const door = () => (CLOUD ? claudeDoor() : phoneDoor());
const hasCode = d => recList(d.info()).some(r => r.ok);
const whenAt = iso => { const t = new Date(iso); return Number.isNaN(+t) ? '' : `${dayDate(isoDate(t))}, ${t.toLocaleTimeString('es-PE', { hour: 'numeric', minute: '2-digit' })}`; };

// Propósito: guardar el código fuera de la app. Se muestra una vez y se comprueba con sus últimos 4 caracteres.
function codeCard(d, code, done) {
  const inp = h('input', { type: 'text', class: 'cod', maxlength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'Últimos 4 caracteres' }), err = h('p', { class: 'err' });
  const ok = btn('Ya lo guardé', async () => { if (ok.disabled) return; if (plainCode(inp.value) !== plainCode(code).slice(-4)) return (err.textContent = 'No coincide con el final del código.'); ok.disabled = true; try { await d.keepRec(); done(); } catch (e) { console.error(e); ok.disabled = false; err.textContent = 'No se pudo guardar. Intenta de nuevo.'; } }, 'primary block');
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') ok.click(); });
  return card(h('h2', null, 'Guarda tu código de recuperación'), h('p', { class: 'muted small' }, 'Sirve para crear otro PIN si olvidas el tuyo. Se muestra solo esta vez.'), h('div', { class: 'codigo num' }, code.split('-').map(x => h('span', null, x))), btn('Copiar código', () => copyText(code, 'Código copiado'), 'block'),
    h('p', { class: 'small' }, 'Guárdalo en papel o en tu gestor de contraseñas. Quien lo tenga puede abrir esta app: no lo envíes por chat.'), field('Escribe los últimos 4 para comprobar', inp), err, ok);
}
async function giveCode(d, pin) { // el PIN ya quedó guardado: si esto falla, se entra igual y el código queda pendiente en Avisos
  const code = newCode(); try { await d.makeRec(pin, code); } catch (e) { console.error(e); render(); toast('Falta tu código de recuperación: créalo desde Avisos.', 'bad'); return; }
  resetIdle(); frontPage(d, NOMBRE, codeCard(d, code, () => { ui.tab = 'home'; ui.stack = []; render(); window.scrollTo(0, 0); toast('Listo. Tu app está protegida.'); })); }

// Propósito: entrar. Dice qué versión es y qué hacer si no recuerdas el PIN.
function lockScreen(d, reason) {
  const digits = d.kind() === 'digits', p = pinInput(d.kind(), { placeholder: digits ? 'PIN' : 'Contraseña', 'aria-label': 'PIN' }), err = h('p', { class: 'err' }, reason || '');
  const go = btn('Abrir', unlock, 'primary block'), secs = a => Math.ceil((a.until - Date.now()) / 1000);
  async function unlock() {
    if (go.disabled || !p.value) return; go.disabled = true; // un intento a la vez: varios Enter seguidos no se saltan la espera
    const a = await d.attempts(); if (Date.now() < a.until) { err.textContent = `Demasiados intentos. Espera ${secs(a)} s.`; go.disabled = false; return; }
    go.textContent = 'Abriendo…'; err.textContent = '';
    if (await d.open(p.value)) { p.value = ''; await d.setAttempts({ fails: 0, until: 0 }); resetIdle(); render(); window.scrollTo(0, 0); return; }
    a.fails = (a.fails || 0) + 1; if (a.fails >= 5) a.until = Date.now() + Math.min(3600, 30 * 2 ** (a.fails - 5)) * 1000; await d.setAttempts(a);
    err.textContent = a.fails >= 5 ? `PIN incorrecto. Espera ${secs(a)} s para reintentar.` : `PIN incorrecto (${a.fails} de 5 intentos antes de esperar).`;
    p.value = ''; go.disabled = false; go.textContent = 'Abrir'; p.focus();
  }
  p.addEventListener('keydown', e => { if (e.key === 'Enter') unlock(); });
  frontPage(d, NOMBRE, card(pinForm(d, field(digits ? 'Ingresa tu PIN' : 'Ingresa tu contraseña', p), err, go, btn(digits ? 'Olvidé mi PIN' : 'Olvidé mi contraseña', () => forgotScreen(d), 'link block'))));
  setTimeout(() => p.focus(), 50);
}

// Propósito: volver a entrar sin el PIN. Con el código se crea otro; sin él, cada versión tiene su salida.
const backToLock = d => btn('Volver', () => lockScreen(d), 'link block');
function forgotScreen(d) {
  const inp = h('input', { type: 'text', class: 'cod', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'XXXX-XXXX-XXXX-XXXX' }), err = h('p', { class: 'err' }), at = d.info()?.at;
  const go = btn('Continuar', async () => {
    if (go.disabled) return; if (plainCode(inp.value).length !== 16) return (err.textContent = 'El código tiene 16 letras y números.');
    go.disabled = true; go.textContent = 'Comprobando…'; const code = inp.value, r = await d.find(code); if (r) return newPinScreen(d, code, r);
    err.textContent = 'El código no es correcto.'; go.disabled = false; go.textContent = 'Continuar';
  }, 'primary block');
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); });
  const none = d.place[0] === 'claude' ? [h('p', { class: 'small' }, 'Desde aquí no se puede crear otro PIN. Tus datos no se pierden: siguen en tu cuenta de Claude.')]
    : [h('p', { class: 'small' }, 'Tus datos están cifrados y solo queda restaurar un respaldo. Si no tienes uno, no borres la app: volverán a abrirse si recuerdas el PIN.'), btn('Restaurar un respaldo', () => restoreScreen(d), 'block')];
  frontPage(d, 'Olvidé mi PIN', card(h('h2', null, 'Con tu código de recuperación'), field('Código', inp), err, go), card(h('h2', null, 'Si no tienes el código'), none), at ? h('p', { class: 'muted small center' }, `Último cambio de PIN: ${whenAt(at)}`) : null, backToLock(d));
}
// Crear otro PIN: con el código (`r`), o porque el PIN se quitó desde el chat a pedido del dueño
function newPinScreen(d, code = null, r = null) {
  frontPage(d, NOMBRE, newPinCard(d, { title: 'Crea otro PIN', note: r ? 'El PIN anterior y el código que usaste dejan de servir.' : 'El PIN anterior se quitó. Tus datos siguen iguales.', ok: 'Guardar el PIN', save: async (pin, kind) => { await d.renew(code, r, pin, kind); await giveCode(d, pin); } }), r ? backToLock(d) : null);
}
// Solo en la versión del teléfono. Nada se reemplaza hasta que el respaldo se abrió y hay un PIN nuevo.
function restoreScreen(d, file = null, open = null) {
  const pw = h('input', { type: 'password', autocomplete: 'off', placeholder: 'Contraseña del respaldo' }), err = h('p', { class: 'err' });
  const pick = btn(file ? 'Elegir otro archivo' : 'Elegir archivo', async () => { const f = await readFile('.json,application/json'); if (!f) return; try { const x = readExport(f.text); restoreScreen(d, f, x ? usable(x) : null); } catch (e) { toast(e.message, 'bad'); } }, file ? 'block' : 'primary block');
  const n = open?.state.txns?.length || 0;
  frontPage(d, 'Restaurar un respaldo', card(file ? h('p', null, `Archivo: ${file.name}`) : h('p', { class: 'muted small' }, 'Sirve un respaldo cifrado, con su contraseña, o un archivo de "Exportar todo (JSON)".'), pick,
    file && !open ? [pw, err, btn('Abrir respaldo', async () => { err.textContent = ''; try { restoreScreen(d, file, usable(await openBackup(pw.value, file.text))); } catch (e) { err.textContent = e.message; } }, 'primary block')] : null),
  open ? newPinCard(d, { title: 'Crea otro PIN', note: `El respaldo es del ${dayDate(isoDate(new Date(open.createdAt)))} y tiene ${n} ${n === 1 ? 'movimiento' : 'movimientos'}. Reemplaza lo que hay en este teléfono: se pierde lo que anotaste después.`, ok: 'Reemplazar y guardar el PIN', save: async (pin, kind) => { const { lock: _otro, ...data } = open.state; await newVault(pin, kind, upgrade(data)); await giveCode(d, pin); } }) : null,
  btn('Volver', () => forgotScreen(d), 'link block'));
}

// ================= Modo cuenta de Claude =================
const logo = () => (ICONO ? h('img', { class: 'logo-i', src: `icons/${ICONO}-192.png`, alt: '' }) : h('div', { class: 'logo' }, 'S/'));
const attemptsKey = 'mg-attempts';
let attemptsMem = { fails: 0, until: 0 }; // si el navegador no deja guardar, al menos cuenta mientras la app está abierta
const getAttempts = () => { try { const a = JSON.parse(localStorage.getItem(attemptsKey)); if (a && (a.fails || 0) >= attemptsMem.fails) return a; } catch {} return attemptsMem; };
const setAttempts = a => { attemptsMem = { ...a }; try { localStorage.setItem(attemptsKey, JSON.stringify(a)); } catch {} };
// Llegó un cambio de afuera: se redibuja solo si no hay un formulario abierto ni alguien escribiendo
function redrawIfIdle() {
  if (!st) return; const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  if (!ui.stack.length && !typing) return render();
  root.querySelector('.updbar.pend')?.remove(); const b = pendingBar(); if (b) root.append(b);
}
async function cloudBoot() {
  const msg = h('p', { class: 'muted' }, 'Abriendo tus datos…');
  root.replaceChildren(h('main', { class: 'welcome' }, logo(), h('h1', null, NOMBRE), msg, verTag()));
  const slow = setTimeout(() => { msg.textContent = 'Está tardando más de lo normal. Revisa tu conexión; sigo intentando.'; }, 10000);
  cloud = await cloudConnect(90000);
  if (!cloud) { clearTimeout(slow); msg.textContent = 'No pude abrir tus datos. Abre la app desde tu cuenta de Claude, con la sesión iniciada.'; return; }
  let data;
  try { data = await cloud.load(); } catch (e) { clearTimeout(slow); console.error(e); msg.textContent = 'No pude leer tus datos ahora. Vuelve a abrir la app en un momento.'; return; }
  clearTimeout(slow);
  cloud.onRemote = () => { if (!st && held && !held.lock) newPinScreen(claudeDoor()); else redrawIfIdle(); };
  cloud.onError = e => { toast(e?.code === 'quota_exceeded' ? 'La base de datos está llena: no se pudo guardar.' : 'Sin conexión: tu cambio sigue aquí y se guardará solo.', 'bad'); redrawIfIdle(); };
  cloud.onSaved = () => { toast('Ya quedó todo guardado'); redrawIfIdle(); };
  if (!data) return cloudWelcome();
  held = upgrade(data); setIcon(held.settings.icon, true); cloud.attach(held); cloud.listen(); cloud.borrador().then(b => { if (b && !charlas.registrar.pend.length && !charlas.registrar.borrador) { charlas.registrar.borrador = charlas.registrar.queda = b; redrawIfIdle(); } });
  if (held.lock) lockScreen(claudeDoor()); else newPinScreen(claudeDoor()); // con datos y sin PIN (se quitó desde el chat), primero se crea otro
}
function cloudWelcome() {
  const d = claudeDoor();
  root.replaceChildren(h('main', { class: 'welcome' }, logo(), h('h1', null, NOMBRE), placeTag(d),
    h('p', { class: 'muted' }, 'Puedes decirle a Claude en el chat lo que gastaste y él lo registra aquí, y revisar tus números con él.'),
    newPinCard(d, { note: 'Protege la entrada a la app. Tus datos no se cifran con él, para que Claude pueda leerlos. En el siguiente paso recibes un código para entrar si lo olvidas.', ok: 'Crear mi PIN y empezar', busy: 'Preparando…', save: async (pin, kind) => {
      if (await cloud.load()) return cloudBoot(); // ya había datos (otro dispositivo, o la primera lectura llegó vacía): no se pisan
      const nuevo = newState(); nuevo.lock = { ...await makeLock(pin, kind), at: new Date().toISOString() };
      cloud.attach(nuevo); if (!await cloud.push()) { cloud.attach(null); clearTimeout(cloud.timer); throw new Error('no se guardó'); }
      cloud.listen(); st = nuevo; resetIdle(); await giveCode(d, pin);
    } }),
    h('p', { class: 'muted small' }, 'Lo que tengas en la app independiente se trae después desde Más → Respaldo.'), verTag()));
}

// ================= Estructura principal =================
const VIEWS = {};
// Cada sección tiene su color (fondo, pestaña y cifra principal). Depende de la pantalla y no de cómo se llegó a ella.
const SECTION = Object.fromEntries(Object.entries({ debts: 'debts people person personEdit personPay debt debtNew splitwise plan plans', reports: 'reports', more: 'more settings icons rate accounts accountEdit invest goals goalEdit goal budgets recurring recurringFound recurringEdit categories categoryEdit backup restore security recovery about import paste' }).flatMap(([k, v]) => v.split(' ').map(x => [x, k])));
let looked = false;
function render() {
  if (!st) return;
  if (CLOUD && !looked) { looked = true; findClaude(); }
  if ((st.settings.theme || 'auto') !== theme) setTheme(st.settings.theme, !ui.demo);
  if (CLOUD && (st.settings.icon ?? DE_FABRICA) !== ICONO) setIcon(st.settings.icon, !ui.demo);
  const top = ui.stack[ui.stack.length - 1];
  const name = top ? top.view : ui.tab;
  let v;
  try { v = VIEWS[name](top ? top.params : {}); }
  catch (e) { // un dato inesperado no debe dejar la app en blanco
    console.error(e);
    v = { title: 'Algo falló', body: [card(h('h2', null, 'No pude mostrar esta pantalla'), h('p', { class: 'muted small' }, 'Tus datos no se tocaron. Baja una copia y cuéntale a Claude qué pantalla abrías.'),
      btn('Exportar todo (JSON) sin cifrar', () => downloadFile(`datos-${today()}.json`, exportJson(st), 'application/json'), 'block'))] };
  }
  // En las pestañas: título grande a la izquierda; dentro de una pantalla: título centrado con "Atrás"
  const header = top
    ? h('header', { class: 'top' }, h('button', { class: 'back', type: 'button', onclick: back, 'aria-label': 'Atrás' }, icon('back', 2.4)),
      h('h1', null, v.title), v.action || h('span', { class: 'back-sp' }))
    : h('header', { class: 'top root' }, h('div', { class: 'ttl' }, h('h1', null, v.title)), v.action ? h('div', { class: 'acts' }, v.action) : null);
  const tabs = h('nav', { class: 'tabs' },
    [['home', 'home', 'Inicio'], ['debts', 'handshake', 'Deudas'], ['add', 'plus', 'Registrar'], ['reports', 'chart', 'Reportes'], ['more', 'more', 'Más']].map(([k, ic, l]) =>
      k === 'add' ? h('button', { type: 'button', class: 'tab add', onclick: () => go('edit', {}) }, h('i', null, icon('plus', 2.6)), h('span', null, 'Registrar'))
        : h('button', { type: 'button', class: 'tab' + (ui.tab === k && !top ? ' on' : ''), onclick: () => tab(k) }, icon(ic, 1.9), h('span', null, l))));
  document.body.dataset.sec = v.sec || SECTION[name] || 'home';
  const key = name + ':' + ui.stack.length; document.body.classList.toggle('chat', !!v.chat); const main = h('main', { class: 'content' + (v.chat ? ' sala' : '') + (key !== ui.lastKey ? ' enter' : '') }, v.body); ui.lastKey = key;
  // Guardar queda siempre a la vista, con el mensaje de error pegado encima, aunque el formulario sea largo
  const e = main.querySelector(':scope > .err'), ok = e?.nextElementSibling; if (ok?.matches('.btn.primary')) { const pie = h('div', { class: 'pie' }); e.before(pie); pie.append(e, ok); }
  root.replaceChildren(...[header, ui.demo ? h('div', { class: 'demo-bar' }, 'Demostración con datos inventados: nada se guarda.') : null, main,
    v.solo || /(Edit|Pay|New)$/.test(name) ? null : tabs, pendingBar(), updateBar()].filter(Boolean));
  if (v.focus) try { v.focus.focus({ preventScroll: true }); } catch {}
  syncHistory();
}

// ================= Inicio =================
// Una fila dice qué fue y cuánto te costó a ti. La cuenta y lo demás se ven al abrirla.
function txRow(t, tap = true) {
  const c = catOf(t); const own2 = t.type === 'expense' || t.type === 'income';
  const who = !own2 && t.person ? ` · ${t.person}` : '';
  const base = t.type === 'transfer' ? (curOf(t.accountId) !== curOf(t.toAccountId) ? 'Cambio de moneda' : 'Transferencia') : own2 ? (c?.name || 'Sin categoría') : TYPES[t.type].label;
  const note = (t.note || '').trim(); const useNote = note && norm(note) !== norm(base);
  const cu = t.source === 'cuotas' && cuotaOf(st, t.id); // "Laptop" solo no dice cuál de las doce fue
  const sub = cu ? `${cuotaTxt(cu.pl, cu.i)}${t.person ? ` · ${t.person}` : ''}` : t.type === 'transfer' ? `${accName(t.accountId)} → ${accName(t.toAccountId)}` : useNote ? base + who : who ? t.person : null;
  const plus = ['income', 'reimburse', 'borrow'].includes(t.type);
  return h(tap ? 'button' : 'div', { type: tap ? 'button' : null, class: 'tx', onclick: tap ? () => go('edit', { id: t.id }) : null },
    own2 ? tile(catGlyph(c), c?.color) : tile(t.type === 'transfer' ? 'arrow-left-right' : t.type === 'reimburse' ? 'undo-2' : t.type === 'borrow' ? 'landmark' : 'handshake', null, 'neutral'),
    h('span', { class: 'tx-main' }, h('span', { class: 'tx-t' }, useNote ? note : base), sub ? h('span', { class: 'tx-s' }, sub) : null),
    h('span', { class: 'tx-a ' + (t.type === 'income' ? 'pos' : t.type === 'expense' ? '' : 'neu') }, (plus ? '+' : '') + m$(countedAmount(t), t.accountId), t.split || t.capital ? h('small', null, `de ${m$(t.amount, t.accountId)}`) : null));
}
// Un pago con alguien puede dejar varios movimientos; aquí se ve como lo que fue: un solo pago, con tu gasto y su detalle a un toque.
const paidText = g => (g.net > 0 ? `Te pagó ${m$(g.net, g.accountId)}` : g.net < 0 ? `Le pagaste ${m$(-g.net, g.accountId)}` : 'Deudas compensadas');
function groupRow(g) {
  const mine = g.txns.filter(t => t.type === 'expense').reduce((s, t) => s + countedAmount(t), 0);
  return h('button', { type: 'button', class: 'tx', onclick: () => groupSheet(g) }, tile('handshake', null, 'neutral'), h('span', { class: 'tx-main' }, h('span', { class: 'tx-t' }, `Cuenta con ${g.person}`), h('span', { class: 'tx-s' }, paidText(g))),
    h('span', { class: 'tx-a' + (mine ? '' : ' neu') }, mine ? m$(mine, g.accountId) : (g.net > 0 ? '+' : '') + m$(Math.abs(g.net), g.accountId), mine && mine !== -g.net ? h('small', null, 'tu gasto') : null));
}
function groupSheet(g) {
  const what = t => (t.type === 'expense' ? `Gasto en ${catOf(t)?.name || 'Sin categoría'}` : t.type === 'reimburse' ? `Deuda de ${g.person}: no es ingreso` : 'Deuda tuya: no es gasto');
  const row = t => h('button', { type: 'button', class: 'mini', onclick: () => { ov.close(); go('edit', { id: t.id }); } }, mt((t.note || '').trim() || TYPES[t.type].label, what(t)), h('span', { class: 'num' }, `${TYPES[t.type].sign > 0 ? '+' : '−'}${m$(t.amount, t.accountId)}`));
  const ov = sheet(`Cuenta con ${g.person}`, [h('p', { class: 'muted small' }, `${dayLabel(g.date)} · ${accName(g.accountId)}`), h('div', { class: 'detalle' }, [...g.txns].sort((x, y) => (y.type === 'expense') - (x.type === 'expense')).map(row), h('div', { class: 'mini total' }, h('span', null, g.net > 0 ? 'Te pagó' : g.net < 0 ? 'Le pagaste' : 'Diferencia'), h('strong', { class: 'num' }, m$(Math.abs(g.net), g.accountId))))],
    { foot: btn('Borrar este pago', async () => { if (!await confirmBox(`¿Borrar el pago completo? Se borran sus ${g.txns.length} movimientos y las deudas vuelven a quedar pendientes.`)) return; ov.close(); removeTxns(st, g.txns); commit('Pago borrado'); }, 'link danger block') });
}
const rowOf = x => (x.txns ? groupRow(x) : txRow(x));
const daysTo = iso => Math.round((new Date(iso + 'T12:00') - new Date(today() + 'T12:00')) / 864e5);
const whenDue = (iso, get = false) => (iso < today() ? (get ? 'Debía pagarte el' : 'Venció el') : get ? 'Te paga el' : 'Vence el') + ' ' + dayDate(iso);
function shareBar(f) { const b = h('span', { class: 'lbar' }, h('i')); b.firstChild.style.width = Math.max(2, Math.round(f * 100)) + '%'; return b; }
function colorize(el, color) { el.style.setProperty('--c', safeColor(color)); return el; }

// ---------- Avisos ----------
// Todo lo que pide una acción vive aquí y en ningún otro lado. Cada aviso trae el botón que lo resuelve; tocar el resto de la fila
// lo abre para cambiar algo antes. Los de plazo van primero.
// Cada aviso tiene una clave. Marcarlo como leído (settings.readAlerts) apaga el punto de la campana, pero un pago sigue en la lista hasta
// registrarse; si vence, su clave cambia y vuelve a avisar. Lo que solo informa (presupuesto excedido) se va al leerlo (settings.seenAlerts).
const seen = k => (st.settings.seenAlerts || []).includes(k), isRead = a => (st.settings.readAlerts || []).includes(a.key);
function markSeen(...ks) { const mk = monthKey(today()); st.settings.seenAlerts = [...(st.settings.seenAlerts || []).filter(x => x.endsWith(mk) && !ks.includes(x)), ...ks]; save(); }
function readAll() { const list = alerts(); markSeen(...list.filter(a => a.once).map(a => a.key)); st.settings.readAlerts = list.filter(a => !a.once).map(a => a.key); commit('Avisos marcados como leídos'); }
const okAcc = id => { const a = byId(st.accounts, id); return !!a && !a.archived; };
const rateOf = id => (curOf(id) === 'USD' ? { rate: usdRate(st) } : {});
function drop1(id) { st.txns = st.txns.filter(t => t.id !== id); }
let quickAt = 0; // al registrar, la lista sube: un doble toque caería en el aviso siguiente
const twice = () => { const t = Date.now(); if (t - quickAt < 700) return true; quickAt = t; return false; };
function quickFixed(d) { // registra un gasto fijo tal como siempre, con opción de deshacer
  if (twice()) return; const r = d.r; if (!okAcc(r.accountId) || !byId(st.categories, r.categoryId)) return go('edit', { recurring: r.id, month: d.month, date: d.date });
  const t = addTxn(st, { type: 'expense', amount: r.amount, date: d.date <= today() ? d.date : today(), accountId: r.accountId, categoryId: r.categoryId, note: r.name, source: 'fijo', ...rateOf(r.accountId) });
  payRecurring(r, d.month, t.id); save(); render();
  toast(`${r.name}: ${m$(t.amount, t.accountId)} registrado`, '', () => { unpayTxn(st, t); drop1(t.id); commit('Registro deshecho'); });
}
function quickCuota(c) {
  if (twice()) return; const pl = c.pl, acc = planAccount(st, pl); if (!acc || !okAcc(acc)) return go('edit', { plan: pl.id });
  const t = payCuota(st, pl, c.i, { amount: c.amount, accountId: acc, date: c.date <= today() ? c.date : today() }); save(); render();
  toast(`${pl.name}: ${pl.n === 1 ? 'pago registrado' : `cuota ${c.i + 1} de ${pl.n} registrada`}`, '', () => { unpayTxn(st, t); drop1(t.id); commit('Registro deshecho'); });
}
// Une un movimiento que ya existe con lo pendiente, sin crear otro
function linkPaid(t, { rec, month, plan, i }) {
  if (rec) payRecurring(rec, month, t.id); else asCuota(st, plan, i, t);
  t.updatedAt = new Date().toISOString();
}
// Hay un movimiento que podría ser este mismo pago: se muestra antes de registrar otro
function paidSheet(a, t) {
  const ov = sheet('Posible pago ya registrado', [h('p', { class: 'muted' }, `Pendiente: ${a.title}, ${a.amount}.`), h('div', { class: 'ya' }, txRow(t, false), h('small', { class: 'muted' }, `${dayLabel(t.date)} · ${accName(t.accountId)}`)),
    btn('Es el mismo pago', () => { ov.close(); linkPaid(t, a.link); commit(`${a.title}: marcado como pagado`); }, 'primary block'), btn('Es otro: registrar el pago', () => { ov.close(); a.pay(); }, 'block')]);
}
function alerts() {
  const out = []; const mk = monthKey(today()); const add = (group, date, a) => out.push({ group, date, ...a });
  const due = (date, a, find) => { const late = date < today(), t = maybePaid(st, find); add(late ? 'Vencidos' : 'Por vencer', date, { ...a, late, key: a.key + (late ? '|v' : ''), cta: t ? 'Revisar' : 'Registrar', run: t ? () => paidSheet(a, t) : a.pay, maybe: t }); };
  if (cloud?.ilegibles) { const n = cloud.ilegibles, fix = () => dialog(`${n === 1 ? 'Hay 1 registro que no se puede leer y no está' : `Hay ${n} registros que no se pueden leer y no están`} en tus totales. Pídele a Claude en el chat que lo revise.`, { ok: 'Entendido', cancel: 'Cerrar', danger: false });
    add('Otros avisos', '0', { key: `ilegibles|${n}`, ic: tile('triangle-alert', '#E2674A'), title: n === 1 ? '1 registro no se puede leer' : `${n} registros no se pueden leer`, sub: 'No está en tus totales', cta: 'Ver', run: fix, open: fix }); }
  for (const c of creditAlerts(st)) { const late = c.due < today(), f = () => go('edit', { payCard: c.acc.id, amount: c.statement }); add(late ? 'Vencidos' : 'Por vencer', c.due, { key: `tarjeta|${c.acc.id}|${c.due}${late ? '|v' : ''}`, ic: tile('credit-card', '#4A7FB5'), title: c.acc.name, amount: m$(c.statement, c.acc.id), sub: whenDue(c.due), late, cta: 'Registrar', run: f, open: f }); }
  for (const c of cuotasDue(st)) { const get = c.pl.dir === 'receive'; due(c.date, { key: `cuota|${c.pl.id}|${c.i}`, ic: tile('calendar-clock', get ? '#1E8A60' : '#E2674A'), title: planLabel(c.pl), amount: money(c.amount, { cur: planCur(c.pl) }), sub: whenDue(c.date, get), pay: () => quickCuota(c), open: () => go('edit', { plan: c.pl.id }), link: { plan: c.pl, i: c.i } },
    { name: c.pl.name, amount: c.amount, date: c.date, type: get ? ['income', 'reimburse'] : 'expense', cur: planCur(c.pl) }); }
  for (const d of recurringDue(st)) due(d.date, { key: `fijo|${d.r.id}|${d.month}`, ic: tile('repeat', '#7A5C99'), title: d.r.name, amount: m$(d.r.amount, d.r.accountId), sub: whenDue(d.date), pay: () => quickFixed(d), open: () => go('edit', { recurring: d.r.id, month: d.month, date: d.date }), link: { rec: d.r, month: d.month } }, { name: d.r.name, amount: d.r.amount, date: d.date, cur: curOf(d.r.accountId) });
  for (const b of budgetStatus(st, mk)) { const k = `tope|${b.cat.id}|${b.limit}|${mk}`; if (b.level !== 'over' || seen(k)) continue; const f = () => { markSeen(k); go('budgets'); }; // ya no se puede evitar: basta con saberlo una vez
    add('Otros avisos', '1', { key: k, once: true, ic: tile(catGlyph(b.cat), b.cat.color), title: b.cat.name, amount: money(b.spent - b.limit), sub: 'Presupuesto excedido', cta: 'Ver', run: f, open: f }); }
  const sin = sample ? charlas.registrar.pend.length || charlas.registrar.queda?.filas?.length || 0 : 0; if (sin) { const f = () => go('claude', { modo: 'registrar' }); add('Otros avisos', '0', { key: `borrador|${today()}`, ic: tile('sparkles', '#0E6E68'), title: sin === 1 ? '1 registro sin guardar' : `${sin} registros sin guardar`, sub: 'En Registrar con Claude', cta: 'Seguir', run: f, open: f }); }
  if (!st.settings.balancesSet && st.txns.length) { const bal = accountBalances(st); if (activeAccs().some(a => !a.kind && bal[a.id] < 0)) { const f = () => go('accounts'); add('Otros avisos', '2', { key: 'saldos', ic: tile('scale', '#C2861A'), title: 'Registra el saldo de tus cuentas', sub: 'Una cuenta está en negativo', cta: 'Ver', run: f, open: f }); } }
  if (!ui.demo && door().info() && !hasCode(door())) { const f = () => go('recovery'); add('Otros avisos', '1', { key: 'codigo', ic: tile('key-round', '#C2861A'), title: 'Crea tu código de recuperación', sub: 'Para entrar si olvidas tu PIN', cta: 'Crear', run: f, open: f }); }
  if (!CLOUD && !isStandalone() && !ui.demo) { const f = () => go('install'); add('Otros avisos', '3', { key: 'instalar', ic: tile('smartphone', '#0E6E68'), title: 'Instala la app', sub: 'Para abrirla desde su ícono', cta: 'Ver', run: f, open: f }); }
  const last = st.settings.lastBackupAt; const since = (Date.now() - new Date(last || st.settings.createdAt || 0)) / 864e5; // a quien recién empieza no se le pide un respaldo el primer día
  if (st.txns.length && since > (last ? st.settings.backupEveryDays || 7 : 3)) { const f = () => go('backup'); add('Otros avisos', '4', { key: `respaldo|${last || ''}`, ic: tile('hard-drive-download', '#1E8A60'), title: 'Guarda un respaldo', sub: last ? `Último respaldo: ${dayDate(isoDate(new Date(last)))}` : 'Aún no hay ninguno', cta: 'Ver', run: f, open: f }); }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
const bell = () => { const n = alerts().filter(a => !isRead(a)).length; const b = headBtn('bell', n ? `Avisos: ${n} sin leer` : 'Avisos', () => go('alerts')); if (n) b.append(h('i', { class: 'punto' })); return b; };
// Orden de lectura de cada pago: qué es, cuánto, cuándo vence y el botón que lo resuelve
VIEWS.alerts = () => {
  const list = alerts(), unread = list.filter(a => !isRead(a)).length;
  const row = a => h('div', { class: 'aviso' + (isRead(a) ? ' leido' : '') }, h('button', { type: 'button', class: 'aviso-b', onclick: a.open }, a.ic, h('span', { class: 'aviso-t' }, h('span', { class: 'l1' }, a.title), isRead(a) ? null : h('i', { class: 'sr' }, 'Sin leer')), h('strong', { class: 'num amt' }, a.amount || ''),
    h('span', { class: 'aviso-s' }, h('span', { class: 'tx-s' + (a.late ? ' neg' : '') }, a.sub), a.maybe ? h('span', { class: 'tx-s warn-t' }, `Posible pago: ${dayDate(a.maybe.date)}, ${m$(a.maybe.amount, a.maybe.accountId)}`) : null)), btn(a.cta, a.run, 'small aviso-go'));
  return { title: 'Avisos', body: list.length ? [h('div', { class: 'found' }, h('span', null, h('small', null, unread ? `${unread} sin leer` : 'Todo leído')), btn('Marcar todos como leídos', readAll, 'link' + (unread ? '' : ' oculto'))),
    ['Vencidos', 'Por vencer', 'Otros avisos'].map(g => { const l = list.filter(a => a.group === g); return l.length ? [sec(g), many(l, row, 'menu avisos')] : null; })]
    : [empty('Sin avisos', 'Aquí aparecen pagos por vencer, gastos fijos, presupuestos excedidos y respaldos pendientes. Cada pago se va cuando lo registras.')] };
};
VIEWS.install = () => ({ title: 'Instala la app', body: [card(h('p', null, installSteps()), installBtn(), IOS ? h('p', { class: 'warn-t small' }, 'En iPhone, lo que guardas en Safari no pasa a la app del ícono. Antes de cambiarte, haz un respaldo aquí y restáuralo allá.') : h('p', { class: 'muted small' }, 'Tus datos siguen en este teléfono.'))] });

// ================= Inicio =================
// Propósito: cuánto tengo y qué se movió en el periodo. Lo que falta hacer vive en la campana; buscar, en la lupa.
VIEWS.home = () => {
  const acts = [headBtn('search', 'Buscar', () => go('search', {})), bell()];
  if (!st.txns.length) return { title: 'Inicio', action: acts.slice(1), body: [
    card(emptyArt(), h('h2', { class: 'center' }, 'Registra tu primer gasto'), h('p', { class: 'muted center' }, 'Monto, descripción y categoría.'), btn('Registrar un gasto', () => go('edit', {}), 'primary block')),
    h('div', { class: 'menu' }, menuItem('landmark', '#0E6E68', 'Poner el saldo de mis cuentas', 'accounts'), menuItem('download', '#A0715A', 'Importar historial de Monefy', 'import'), menuItem('hard-drive-download', '#1E8A60', 'Restaurar un respaldo', 'restore'))] };
  const p = period(), t = totals(st, p); const bal = accountBalances(st); const total = money(activeAccs().filter(a => !a.kind).reduce((s, a) => s + balToPEN(st, a, bal[a.id]), 0));
  const list = sortTxns(st.txns.filter(t => inPeriod(p, t.date)));
  return { title: 'Inicio', action: acts, body: [
    h('button', { type: 'button', class: 'hero', onclick: () => go('accounts') }, h('span', { class: 'hero-l' }, 'Saldo disponible'), h('span', { class: 'hero-n' + (total.startsWith('-') ? ' neg' : '') + bigSize(total) }, total), h('span', { class: 'hero-go' }, icon('chev', 2.4))),
    periodBar(p, setPeriod),
    cifras([['Gastos', money(t.exp), '', () => tab('reports'), 'sale'], ['Ingresos', money(t.inc), '', () => go('search', { period: p, type: 'income' }), 'entra']]),
    list.length ? dayList(list) : empty('Sin movimientos', 'No hay movimientos en este periodo.')] };
};
// Movimientos agrupados por día. El día es el contenedor: encabezado con fecha y total, y dentro sus movimientos. "Ver solo totales" los cierra todos y queda así.
function dayList(list, redraw = render, { sum = null, count = false, plain = false } = {}) {
  const items = groupTxns(list), days = new Map(); for (const x of items) days.has(x.date) ? days.get(x.date).push(x) : days.set(x.date, [x]);
  if (plain) return [...days].map(([d, xs]) => bloque({ title: dayLabel(d) }, () => xs.map(rowOf)));
  const all = !!st.settings.daysClosed; const out = []; let n = 0, shown = 0;
  for (const [d, xs] of days) {
    if (n >= ui.txLimit) break; const shut = ui.flip.has(d) ? !all : all; n += shut ? 1 : xs.length; shown++;
    const ts = xs.flatMap(x => x.txns || [x]), sumOf = type => ts.filter(t => t.type === type).reduce((a, t) => a + toPEN(st, t, countedAmount(t)), 0), exp = sumOf('expense'), inc = sumOf('income');
    out.push(bloque({ title: dayLabel(d), n: xs.length, of: xs.length === 1 ? 'movimiento' : 'movimientos', amount: exp || !inc ? money(exp) : '+' + money(inc), cls: exp || !inc ? '' : 'pos', open: !shut, toggle: () => { ui.flip.has(d) ? ui.flip.delete(d) : ui.flip.add(d); redraw(); } }, () => xs.map(rowOf)));
  }
  // Al buscar importa cuántos salieron y cuánto suman; en Inicio, no: basta el nombre de la lista
  return [h('div', { class: 'found' }, count ? h('span', null, h('small', null, plural(items.length, 'movimiento', 'movimientos')), sum ? h('strong', { class: 'num' }, sum) : null) : h('h2', { class: 'sec' }, 'Movimientos'),
    btn(all ? 'Ver movimientos' : 'Ver solo totales', () => { st.settings.daysClosed = !all; ui.flip.clear(); save(); redraw(); }, 'link')), ...out,
    shown < days.size ? btn(`Ver más días (${days.size - shown})`, () => { ui.txLimit += 300; redraw(); }, 'block') : null];
}
// Una cifra por fila: lo que queda. Lo gastado y el límite están a un toque, en la hoja del presupuesto.
function budgetBar(b, mk = monthKey(today())) {
  const cur = monthKey(today()), over = b.level === 'over', next = mk > cur;
  const head = h('div', { class: 'budget-h' }, h('span', { class: 'lbl-i' }, tile(catGlyph(b.cat), b.cat.color, 'sm'), h('span', { class: 'l1' }, b.cat.name)), h('span', { class: 'queda' + (over ? ' neg' : '') }, money(next ? b.limit : Math.abs(b.limit - b.spent)), h('small', { class: over ? 'neg' : (b.level === 'warn' || b.level === 'full') && mk === cur ? 'warn-t' : 'muted' }, next ? 'presupuesto' : over ? 'excedido' : mk < cur ? 'sin usar' : 'disponible')));
  const bar = h('div', { class: 'bar ' + (mk < cur && b.level === 'warn' ? 'ok' : b.level) }, h('div', { class: 'fill' })); bar.firstChild.style.width = Math.min(100, Math.round(b.pct * 100)) + '%';
  return h('div', { class: 'budget' }, head, next ? null : bar);
}

// ================= Buscar =================
// Propósito: encontrar un movimiento, de cualquier fecha. Los resultados cambian mientras escribes.
VIEWS.search = (p) => {
  const f = p._f ||= { q: p.q || '', period: p.period || null, cat: p.cat || '', acc: p.acc || '', type: p.type || '' }; const fresh = !p._open; p._open = true;
  const out = h('div', { class: 'res' });
  const draw = () => {
    const q = norm(f.q); if (!q && !f.period && !f.cat && !f.acc && !f.type) return out.replaceChildren(h('p', { class: 'muted center' }, 'Escribe una descripción, una persona o un monto, o elige un filtro.'));
    const list = sortTxns(st.txns.filter(t => (!f.period || inPeriod(f.period, t.date)) && (!f.cat || t.categoryId === f.cat) && (!f.acc || t.accountId === f.acc || t.toAccountId === f.acc) && (!f.type || t.type === f.type) &&
      (!q || norm([t.note, catOf(t)?.name, accName(t.accountId), t.person, (t.amount / 100).toFixed(2)].join(' ')).includes(q))));
    const sum = type => list.filter(t => t.type === type).reduce((a, t) => a + toPEN(st, t, countedAmount(t)), 0); const spent = sum('expense'), got = sum('income');
    out.replaceChildren(...(list.length ? dayList(list, draw, { count: true, sum: spent ? money(spent) : got ? '+' + money(got) : null }).filter(Boolean) : [empty('Sin resultados', 'Ningún movimiento coincide con la búsqueda.')]));
  };
  const again = () => { ui.txLimit = 150; draw(); };
  const q = h('input', { type: 'search', class: 'search', placeholder: 'Buscar', 'aria-label': 'Buscar', value: f.q, enterkeyhint: 'search', autocomplete: 'off', oninput: e => { f.q = e.target.value; again(); } });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') q.blur(); });
  if (fresh) ui.txLimit = 150; draw();
  const fields = [['type', 'Tipo', 'Todos los tipos', Object.entries(TYPES).map(([k, v]) => [k, v.label])], ['cat', 'Categoría', 'Todas las categorías', catOptions(f.cat)], ['acc', 'Cuenta', 'Todas las cuentas', st.accounts.filter(a => a.kind !== 'invest').map(a => [a.id, nombreCuenta(a)])]];
  const on = filterText(f, fields), clean = () => { Object.assign(f, { period: null, type: '', cat: '', acc: '' }); ui.txLimit = 150; render(); };
  return { title: 'Buscar', body: [q, h('div', { class: 'nav uno' }, h('button', { type: 'button', class: 'nav-l', 'aria-label': `Filtros: ${f.period ? periodLabel(f.period) : 'Cualquier fecha'}. ${on || 'Sin filtros'}. Cambiar`, onclick: () => periodSheet(f.period, x => { f.period = x; ui.txLimit = 150; render(); }, 'Cualquier fecha', { f, fields }) },
      h('span', { class: 'nav-t' }, h('span', { class: 'l1' }, f.period ? periodLabel(f.period) : 'Cualquier fecha'), h('small', null, on || 'Todos los tipos, categorías y cuentas')), glyph('sliders-horizontal', 2.2)),
      h('button', { type: 'button', class: 'btn icon-btn' + (on || f.period ? '' : ' oculto'), 'aria-label': 'Quitar filtros', onclick: clean }, glyph('x'))), out],
    focus: fresh && !p.period && !p.cat && !p.acc && !p.type && !p.q ? q : null };
};
const catOptions = keep => st.categories.filter(c => !c.archived || c.id === keep).sort((a, b) => a.name.localeCompare(b.name, 'es')).map(c => [c.id, c.name]);
// ================= Registrar / editar =================
const catBtn = (c, on, onclick) => colorize(h('button', { type: 'button', class: 'cat' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick }, tile(catGlyph(c), c.color, 'ci'), h('span', { class: 'cn' }, c.name)), c.color);
// Hoja de categorías: primero las que más usas. Buscar y crear van arriba, para no depender de cuántas haya
function catSheet(type, current, onPick, title = 'Categoría', sin = null) {
  const usage = {}; const since = shiftMonth(monthKey(today()), -4) + '-01';
  for (const t of st.txns) if (t.date >= since && t.categoryId) usage[t.categoryId] = (usage[t.categoryId] || 0) + 1;
  const list = activeCats(type).slice().sort((a, b) => (usage[b.id] || 0) - (usage[a.id] || 0) || a.name.localeCompare(b.name, 'es'));
  const ov = sheet(title, finder(list, c => c.name, c => catBtn(c, c.id === current, () => { ov.close(); onPick(c.id); }), { label: 'Buscar categoría', cls: 'catgrid', none: 'Ninguna categoría con ese nombre.' }),
    { full: true, write: true, top: [addBtn(`Nueva categoría de ${type === 'income' ? 'ingreso' : 'gasto'}`, () => { ov.close(); go('categoryEdit', { type }); }), sin ? btn(sin, () => { ov.close(); onPick(''); }, 'block') : null].filter(Boolean) });
}
// Lo que se registra a mano. Deuda va aquí porque un préstamo anotado como ingreso o gasto descuadra los reportes
const TIPOS_REG = [['expense', 'Gasto'], ['income', 'Ingreso'], ['transfer', 'Transferencia'], ['deuda', 'Deuda']];
const segTipos = (on, pick) => { const el = seg(TIPOS_REG, on, pick); el.classList.add('cuatro'); return el; };
// Hoja con una lista corta para elegir una opción: [{ label, ic, on, pick, extra }]
function pickSheet(title, items) {
  const row = x => h(x.extra ? 'label' : 'button', { type: x.extra ? null : 'button', role: x.extra ? null : 'radio', 'aria-checked': x.extra ? null : String(!!x.on), class: 'pick' + (x.on ? ' on' : ''),
    onclick: x.extra ? null : () => { ov.close(); x.pick(); } }, x.ic || null, h('span', null, x.label), x.sub ? h('small', null, x.sub) : null, x.on ? glyph('check', 2.6) : null, x.extra || null);
  const long = items.length > 8; const ov = sheet(title, long ? finder(items, x => x.label, row, { cls: 'picks' }) : h('div', { class: 'picks', role: 'radiogroup' }, items.map(row)), { full: long });
  return ov;
}
// Elegir la fecha y la cuenta: las mismas hojas en Registrar y al revisar lo que leyó Claude
function dateSheet(date, onPick) {
  const near = [0, 1, 2].map(n => addDays(today(), -n)), other = !near.includes(date); const ov = pickSheet('Fecha', [
    ...near.map((d, n) => ({ label: dayLabel(d), sub: ['Hoy', 'Ayer'][n], on: date === d, pick: () => onPick(d) })), // aquí la palabra ayuda a elegir, junto a la fecha
    { label: other ? dayLabel(date) : 'Otra fecha', on: other, extra: h('input', { type: 'date', class: 'date-in', value: date, 'aria-label': 'Otra fecha', onclick: e => { try { e.target.showPicker?.(); } catch {} }, onchange: e => { if (validIso(e.target.value)) { ov.close(); onPick(e.target.value); } } }) }]);
}
const accSheet = (label, list, id, onPick, mas = []) => pickSheet(label, [...porTipo(list).map(x => ({ ...opcionCuenta(x, label === 'Hacia' && x.kind === 'credit' && creditInfo(st, x).owed ? `Debes ${m$(creditInfo(st, x).owed, x.id)}` : ''), on: x.id === id, pick: () => onPick(x.id) })), ...mas]);
// Hoja inferior genérica: título y botones fijos, y solo el contenido se desplaza. Cierra con la X, tocando afuera o con Escape.
// `top`: lo que queda fijo bajo el título; `foot`: lo que queda fijo abajo; `full`: alto constante, para que filtrar no la mueva.
// `write`: se escribirá en ella aunque al abrir aún no haya un campo. Con un campo a la vista se detecta sola.
function sheet(title, content, { top = null, foot = null, full = false, write = false } = {}) {
  const prev = document.activeElement;
  const ov = h('div', { class: 'modal' }, h('div', { class: 'sheet tall' + (full ? ' full' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'sheet-h' }, h('h2', null, title), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Cerrar', onclick: () => ov.close() }, glyph('x'))), top, h('div', { class: 'sheet-b' }, content), foot ? h('div', { class: 'sheet-f' }, foot) : null));
  ov.close = () => { if (ov._c) return; ov._c = 1; ov.classList.add('out'); setTimeout(() => ov.remove(), 160); try { prev?.focus?.({ preventScroll: true }); } catch {} syncHistory(); };
  ov.addEventListener('click', e => { if (e.target === ov) ov.close(); });
  ov.addEventListener('keydown', e => { if (e.key === 'Escape') ov.close(); });
  if (write || [...ov.querySelectorAll('input, textarea')].some(isText)) ov.classList.add('arriba');
  document.body.appendChild(ov); syncHistory();
  try { ov.querySelector('.sheet-h button').focus({ preventScroll: true }); } catch {} // sin foco dentro, Escape no llega a la hoja
  return ov;
}
// Propósito: registrar un movimiento en segundos. Monto, descripción, categoría y fecha, cuenta; cada dato en su línea y las opciones en desplegables.
// Nada se mueve mientras escribes: las sugerencias flotan, y el aviso de cuota ocupa el renglón de opciones, que ya tiene su alto.
VIEWS.edit = (p) => {
  const editing = p.id ? byId(st.txns, p.id) : null;
  if (p.id && !editing) { setTimeout(back); return { title: '', body: [] }; }
  const rec = p.recurring ? byId(st.recurring, p.recurring) : null;
  const plan0 = p.plan ? byId(st.plans, p.plan) : null, cuota0 = plan0 && nextCuota(st, plan0); if (p.plan && !cuota0) { setTimeout(back); return { title: '', body: [] }; }
  const wasCuota = editing && cuotaOf(st, editing.id);
  const linked = editing ? st.debts.filter(d => d.txnId === editing.id) : [];
  const linkedPaid = linked.some(d => (d.payments || []).length);
  // Si el movimiento salda o crea una deuda, cambiar solo su monto dejaría la deuda descuadrada
  const fixedAmount = !!editing && ((linked.length && !editing.split) || st.debts.some(d => (d.payments || []).some(pm => pm.txnId === editing.id)) || st.plans.some(pl => pl.txnId === editing.id));
  // estado del formulario (se conserva entre re-render del mismo formulario)
  const F = p._f ||= editing ? {
    type: editing.type, amount: centsToInput(editing.amount), toAmount: editing.toAmount != null ? centsToInput(editing.toAmount) : '', categoryId: editing.categoryId, accountId: editing.accountId, toAccountId: editing.toAccountId,
    date: editing.date, note: editing.note || '',
    split: linked.length ? linked.map(d => ({ person: d.person, amount: centsToInput(d.amount) })) : [], even: false,
  } : {
    type: plan0?.dir === 'receive' ? 'income' : p.type || 'expense', amount: rec ? centsToInput(rec.amount) : cuota0 ? centsToInput(cuota0.amount) : p._de?.amount || '', categoryId: rec?.categoryId || plan0?.categoryId || '',
    accountId: rec?.accountId || (plan0 && planAccount(st, plan0)) || lastAccount(), toAccountId: '', date: p.date || p._de?.date || (cuota0 && cuota0.date < today() ? cuota0.date : today()), note: rec?.name || plan0?.name || p._de?.note || '', split: [], even: true,
    link: rec ? { rec: rec.id, month: p.month } : plan0 ? { plan: plan0.id, i: cuota0.i } : null, inst: null,
  };
  const payCard = (id, amount) => Object.assign(F, { type: 'transfer', toAccountId: id, amount: centsToInput(amount || 0), note: F.note.trim() || `Pago tarjeta ${accName(id).replace(/^tarjeta( de)?\s+/i, '')}`, accountId: byId(st.accounts, F.accountId)?.kind ? activeAccs().find(a => !a.kind)?.id || F.accountId : F.accountId });
  if (p.payCard && !p._pc) { p._pc = 1; payCard(p.payCard, p.amount); }
  const special = editing && !['expense', 'income', 'transfer'].includes(editing.type);
  const rerender = () => render();
  const fresh0 = !editing && !rec && !plan0 && !p.payCard, aDeuda = x => { ui.stack.pop(); go('debtNew', { reg: 1, dir: 'pay', amt: F.amount, note: F.note.trim(), date: F.date, ...x }); };
  const KINDS = { expense: ['Gasto', 'arrow-up-right', '#E2674A'], income: ['Ingreso', 'arrow-down-left', '#1E8A60'], transfer: ['Transferencia', 'arrow-left-right', '#4A7FB5'] };
  // Una cuota se paga desde aquí mismo: eliges cuál y el formulario se llena solo
  const cobra = F.type === 'income', openPlans = st.plans.filter(pl => nextCuota(st, pl) && (pl.dir === 'receive') === cobra), gente = editing ? [] : peopleBalances(st).filter(x => (cobra ? x.owedToMe > x.iOwe : x.iOwe > x.owedToMe));
  const pickCuota = () => pickSheet(cobra ? 'Deuda por cobrar' : 'Deuda por pagar', [...gente.map(x => ({ label: x.person, sub: money(Math.abs(x.owedToMe - x.iOwe)), ic: whoTile(x.person, false, 'ci'), pick: () => { ui.stack.pop(); go('personPay', { name: x.person }); } })), ...openPlans.map(pl => ({ label: planLabel(pl), sub: money(nextCuota(st, pl).amount, { cur: planCur(pl) }), ic: tile(pl.dir === 'receive' ? 'undo-2' : isLoan(pl) ? 'landmark' : 'calendar-clock', pl.dir === 'receive' ? '#1E8A60' : '#4A7FB5', 'ci'), on: F.link?.plan === pl.id, pick: () => useLink({ plan: pl.id, i: nextCuota(st, pl).i }, true) }))]);
  const linkOf = l => { if (!l) return null; if (l.rec) { const x = byId(st.recurring, l.rec); return x && { name: x.name, amount: x.amount, categoryId: x.categoryId, accountId: x.accountId, text: `Gasto fijo de ${monthName(l.month).split(' ')[0]}` }; }
    const pl = byId(st.plans, l.plan), c = pl && planCuotas(st, pl)[l.i]; return c && { pl, name: pl.name, amount: c.amount, categoryId: pl.categoryId, accountId: planAccount(st, pl), text: `${cuotaTxt(pl, c.i)}${whoOf(pl) ? ` · ${whoOf(pl)}` : ''}` }; };
  // Une lo que se anota con la cuota o el gasto fijo. `fill`: la persona lo eligió, así que llena todo; si solo se reconoció por el nombre, completa lo vacío.
  function useLink(l, fill) {
    const x = linkOf(l); if (!x) return; F.link = { ...l, auto: !fill }; F.inst = null; const acc = okAcc(x.accountId) && !F._accTouched ? x.accountId : null;
    if (fill) { Object.assign(F, { type: x.pl?.dir === 'receive' ? 'income' : 'expense', amount: centsToInput(x.amount), note: x.name, categoryId: x.categoryId || '' }); if (acc) F.accountId = acc; return rerender(); }
    if (!F.amount) { F.amount = amt.value = centsToInput(x.amount); fit(); } if (acc) { F.accountId = acc; drawAcc(); } if (x.categoryId && !F._catTouched) F.categoryId = x.categoryId; F.split.length ? spread() : null; if (catEl && x.categoryId) setCat(F.categoryId); drawLink();
  }
  const kinds = Object.keys(KINDS).filter(k => k === F.type || !(special || fixedAmount || (linked.length && k !== 'expense')));
  const setKind = k => { if (k === F.type) return; F.type = k; F.categoryId = ''; F._catTouched = false; F.link = F.inst = null; rerender(); };
  const kindSeg = special || kinds.length < 2 ? null : fresh0 ? segTipos(F.type, k => (k === 'deuda' ? aDeuda() : setKind(k))) : seg(kinds.map(k => [k, KINDS[k][0]]), F.type, setKind);
  const fromCur = curOf(F.accountId), toCur = F.type === 'transfer' && F.toAccountId ? curOf(F.toAccountId) : fromCur;
  const fx = F.type === 'transfer' && F.toAccountId && fromCur !== toCur;
  const toAmt = fx ? h('input', { inputmode: 'decimal', value: F.toAmount || '', placeholder: '0.00', oninput: e => { F.toAmount = e.target.value; fxInfo(); } }) : null;
  const fxOut = h('small', { class: 'hint' });
  function fxInfo() { if (!fx) return; const a = parseAmount(F.amount), b = parseAmount(F.toAmount);
    fxOut.textContent = a && b ? `Tipo de cambio: S/ ${(fromCur === 'USD' ? b / a : a / b).toFixed(3)} por dólar` : usdRate(st) ? `Referencia: S/ ${usdRate(st)} por dólar` : ''; }
  const amt = h('input', { class: 'amount', inputmode: 'decimal', placeholder: '0', value: F.amount, disabled: fixedAmount, 'aria-label': 'Monto', oninput: e => { F.amount = e.target.value; fit(); spread(); updMine(); fxInfo(); if (F.inst) drawInst(); else if (!F.link) drawSugs();
    if (fx && toAmt && !F._toTouched && usdRate(st)) { const a = parseAmount(F.amount); if (a) { toAmt.value = F.toAmount = centsToInput(fromCur === 'USD' ? Math.round(a * usdRate(st)) : Math.round(a / usdRate(st))); fxInfo(); } } } });
  if (toAmt) toAmt.addEventListener('input', () => { F._toTouched = true; });
  const fit = () => { amt.className = 'amount' + bigSize(amt.value); }; fit(); // un número largo se achica; "S/" no se mueve
  // Una línea del formulario que se abre como desplegable
  const drop = (label, ic, text, onclick, { unset = false, lead = null } = {}) => h('button', { type: 'button', class: 'drop' + (unset ? ' unset' : ''), 'aria-label': `${label}: ${unset ? 'elegir' : text}`, onclick }, ic, h('span', { class: 'dt' }, lead ? h('small', null, lead) : null, text), glyph('chevron-right', 2.2));
  const setCat = id => { F.categoryId = id; const n = catDrop(); catEl.replaceWith(n); catEl = n; };
  const catDrop = () => { const c = byId(st.categories, F.categoryId); return drop('Categoría', c ? tile(catGlyph(c), c.color, 'sm') : tile('tag', null, 'sm neutral'), c?.name || 'Categoría', () => catSheet(F.type, F.categoryId, id => { F._catTouched = true; setCat(id); }), { unset: !c }); };
  const getting = F.type === 'income' && !!F.link?.plan; // te pagan una cuota: no es ingreso, no lleva categoría
  let catEl = F.type === 'transfer' || special || getting ? null : catDrop();
  const isTr = F.type === 'transfer';
  const setDate = v => { F.date = v; rerender(); };
  const dateEl = drop('Fecha', catEl ? null : tile('calendar-check', null, 'sm neutral'), dayLabel(F.date), () => dateSheet(F.date, setDate));
  const accList = moneyAccs().concat(F.accountId && byId(st.accounts, F.accountId)?.archived ? [byId(st.accounts, F.accountId)] : []);
  const otro = fresh0 && !F.split.length && !F.link ? [{ label: 'Lo pagó otra persona', ic: tile('handshake', null, 'neutral ci'), pick: () => aDeuda({ why: 'gasto', catId: F.categoryId }) }] : [];
  const accDrop = (label, id, list, set, lead) => { const a = byId(st.accounts, id); return drop(label, a ? tile(accGlyph(a), a.color, 'sm') : tile('wallet', null, 'sm neutral'), nombreCuenta(a) || 'Elige una cuenta',
    () => accSheet(label, list, id, x => { set(x); rerender(); }, F.type === 'expense' && label === 'Cuenta' ? otro : []), { unset: !a, lead }); };
  const accNew = () => accDrop(isTr ? 'Desde' : 'Cuenta', F.accountId, accList, id => { F.accountId = id; F._accTouched = true; if (F.toAccountId === id) F.toAccountId = ''; }, isTr ? 'Desde' : getting ? 'Entra a' : null);
  let accEl = accNew(); const sym = h('span', null, curSym(fromCur));
  const drawAcc = () => { const n = accNew(); accEl.replaceWith(n); accEl = n; sym.textContent = curSym(curOf(F.accountId)); };
  const toEl = isTr ? accDrop('Hacia', F.toAccountId, moneyAccs().filter(a => a.id !== F.accountId), id => { const ci = creditInfo(st, byId(st.accounts, id)); ci?.owed && !F.amount ? payCard(id, ci.statement || ci.owed) : F.toAccountId = id; }, 'Hacia') : null;
  // Descripción: mientras escribes propone lo que ya anotaste antes, con su categoría
  let past = null;
  const pastNotes = () => past ||= (() => { const m = new Map(), since = addDays(today(), -90); for (const t of sortTxns(st.txns.filter(t => t.type === F.type && (t.note || '').trim())).reverse()) { const k = norm(t.note); const e = m.get(k) || { n: 0, cats: {} }; e.k = k; e.note = t.note.trim(); e.n++; if (t.date >= since) e.recent = (e.recent || 0) + 1; e.amount = t.amount; e.cur = curOf(t.accountId); if (t.categoryId) e.cats[t.categoryId] = (e.cats[t.categoryId] || 0) + 1; m.set(k, e); } return [...m.values()].sort((a, b) => b.n - a.n); })();
  const usualCat = e => { const c = byId(st.categories, Object.entries(e.cats).sort((a, b) => b[1] - a[1])[0]?.[0]); return c && !c.archived ? c : null; };
  // Sugerencias: una lista que flota bajo la descripción mientras el cursor está ahí. No reserva espacio ni mueve nada (W3C, Combobox).
  // Muestra las que caben entre el campo y lo primero que no debe tapar: el teclado o Guardar. Hasta cinco, sin barra de desplazamiento (Baymard: de 4 a 8 en el teléfono).
  const sugs = h('div', { class: 'sugs hidden', id: 'sugs', role: 'listbox', 'aria-label': 'Sugerencias' }); let writing = false, sugAt = -1; const SUG_H = 46;
  const fitSugs = () => { if (!note.isConnected) return; const vv = window.visualViewport, top = note.getBoundingClientRect().bottom, end = Math.min(vv ? vv.offsetTop + vv.height : window.innerHeight, document.querySelector('.guardar')?.getBoundingClientRect().top || Infinity);
    const max = top && end ? Math.max(2, Math.min(5, Math.floor((end - top - 12) / SUG_H))) : 5; [...sugs.querySelectorAll('.sug-i')].forEach((x, i) => x.classList.toggle('hidden', i >= max)); };
  const closeSugs = () => { sugAt = -1; sugs.classList.add('hidden'); note.setAttribute('aria-expanded', 'false'); note.removeAttribute('aria-activedescendant'); };
  const outside = e => { if (!note.isConnected) return stopSugs(); if (e.target !== note && !sugs.contains(e.target)) note.blur(); }; // en iPhone, tocar fuera no siempre quita el cursor
  const startSugs = () => { if (!writing) { writing = true; document.addEventListener('pointerdown', outside, true); window.visualViewport?.addEventListener('resize', fitSugs); } drawSugs(); };
  function stopSugs() { writing = false; document.removeEventListener('pointerdown', outside, true); window.visualViewport?.removeEventListener('resize', fitSugs); closeSugs(); }
  const sug = (label, ic, color, onclick, sub) => h('button', { type: 'button', role: 'option', tabindex: '-1', class: 'sug-i', onmousedown: ev => ev.preventDefault(), onclick }, tile(ic, color, 'sm'), h('span', { class: 'l1' }, label), sub ? h('small', null, sub) : null);
  const rideBy = () => { const c = byId(st.categories, F.categoryId); const w = F.note.trim().split(' ')[0]; return w || (norm(c.name) === 'taxi' ? 'Taxi' : 'Pasaje'); };
  // Paso del recorrido: 'from' (sin descripción o solo "Taxi"), 'to' ("Taxi casa a "), o nada si ya está completo o escribió otra cosa
  const rideStep = () => { if (F.type !== 'expense' || editing || special || rec || !isRide(byId(st.categories, F.categoryId))) return null; const n = F.note.trim(); if (F._from && (n + ' ').startsWith(`${F._by} ${F._from} a `)) return 'to'; return !n || /^(taxi|uber|didi|indrive|cabify|pasaje|colectivo|bus|metropolitano)$/i.test(n) ? 'from' : null; };
  // Lo que toca pagar ahora va primero: un toque y queda todo lleno
  const dues = () => (F.type === 'income' ? [] : recurringDue(st).map(d => ({ name: d.r.name, title: d.r.name, amount: d.r.amount, l: { rec: d.r.id, month: d.month } }))).concat(cuotasDue(st).filter(c => (c.pl.dir === 'receive') === (F.type === 'income')).map(c => ({ name: c.pl.n === 1 ? c.pl.name : `${c.pl.name} ${c.i + 1}/${c.pl.n}`, title: c.pl.name, amount: c.amount, l: { plan: c.pl.id, i: c.i } })));
  const dueSug = d => sug(d.name, 'calendar-clock', '#7A5C99', () => useLink(d.l, true), F.type === 'income' ? 'Por cobrar' : 'Por pagar');
  function suggestions() {
    if (wasCuota || F.link || editing || special || rec || isTr) return []; const step = rideStep(), fresh = !F.inst;
    if (step) { const q = step === 'to' ? norm(F.note.slice(`${F._by} ${F._from} a`.length)) : ''; const list = places(st, step === 'to' ? F._from : null).filter(x => norm(x).startsWith(q) && norm(x) !== q).slice(0, 5);
      if (list.length > 1 || (q && list.length)) return list.map(x => sug(x, 'car-taxi-front', '#C2861A', () => {
        if (step === 'from') { F._by = rideBy(); F._from = x; F.note = note.value = `${F._by} ${x} a `; drawSugs(); } else { F.note = note.value = `${F._by} ${F._from} a ${x}`; note.blur(); } }, step === 'to' ? 'Destino' : 'Origen')); }
    const k = norm(F.note), pend = dues(), owing = new Set(k ? [] : pend.map(d => norm(d.title))), list = k ? pastNotes().filter(e => e.k !== k && e.k.startsWith(k)).concat(k.length > 2 ? pastNotes().filter(e => !e.k.startsWith(k) && e.k.includes(k)) : [])
      : pastNotes().filter(e => e.recent && !owing.has(e.k) && (!F.categoryId || e.cats[F.categoryId])).sort((a, b) => b.recent - a.recent);
    const extra = !fresh ? [] : !k ? pend.slice(0, 2).map(dueSug) : pend.filter(d => d.amount === parseAmount(F.amount)).slice(0, 2).map(dueSug); // mismo monto que algo pendiente: quizá es eso
    if (fresh && !k && F.type === 'income') extra.push(...peopleBalances(st).filter(x => x.owedToMe > x.iOwe).slice(0, 3).map(x => sug(`Pago de ${x.person}`, 'undo-2', '#1E8A60', () => { ui.stack.pop(); go('personPay', { name: x.person }); }, 'Te debe'))); // no es un ingreso: salda su deuda
    return [...extra, ...list.slice(0, Math.max(0, 5 - extra.length)).map(e => { const c = usualCat(e); return sug(e.note, c ? catGlyph(c) : 'tag', c?.color, () => { F.note = e.note; if (c) F.categoryId = c.id; if (!F.amount && e.cur === fromCur) { F.amount = centsToInput(e.amount); spread(); } const l = !F._noLink && !F.inst && pendingFor(st, F.note, F.type, F.date); if (l) return useLink(l, true); rerender(); }, c?.name); })];
  }
  function drawSugs() { if (!writing) return; sugAt = -1; const list = suggestions(); if (!list.length) return closeSugs(); list.forEach((x, i) => { x.id = `sug-${i}`; }); sugs.replaceChildren(...list); sugs.classList.remove('hidden'); note.setAttribute('aria-expanded', 'true'); note.removeAttribute('aria-activedescendant'); fitSugs(); }
  const note = h('input', { type: 'text', class: 'desc', placeholder: 'Descripción', value: F.note, maxlength: 140, 'aria-label': 'Descripción', enterkeyhint: 'done', autocomplete: 'off', role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': 'sugs', oninput: e => { F.note = e.target.value; spot(); startSugs(); }, onfocus: startSugs, onclick: startSugs, onblur: stopSugs,
    onchange: () => { if (F._catTouched || F.categoryId || !catEl) return; const e = pastNotes().find(x => x.k === norm(F.note)); const c = e && usualCat(e); if (c) setCat(c.id); }, });
  note.addEventListener('keydown', e => { const open = !sugs.classList.contains('hidden'), l = [...sugs.querySelectorAll('.sug-i:not(.hidden)')];
    if (e.key === 'Enter') { e.preventDefault(); open && l[sugAt] ? l[sugAt].click() : note.blur(); } else if (e.key === 'Escape' && open) { e.preventDefault(); closeSugs(); }
    else if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); sugAt = (sugAt + (e.key === 'ArrowDown' ? 1 : l.length - (sugAt < 0 ? 0 : 1))) % l.length; l.forEach((x, i) => { x.classList.toggle('on', i === sugAt); x.setAttribute('aria-selected', String(i === sugAt)); }); note.setAttribute('aria-activedescendant', l[sugAt].id); } });
  // Si lo que escribes es una cuota o un gasto fijo pendiente, queda unido (y se dice): así no aparece otra vez en Avisos
  function spot() { if (editing || special || isTr || F._noLink || F.inst || (F.link && !F.link.auto)) return; const l = pendingFor(st, F.note, F.type, F.date); if (l) { if (!F.link) useLink(l, false); } else if (F.link) { F.link = null; drawLink(); } }
  // Lo unido (una cuota, un gasto fijo) se lee en el renglón de opciones bajo el formulario, que ya tiene su alto: no empuja a los demás campos
  const linkBox = h('div', { class: 'opciones' });
  const drawLink = () => { const l = wasCuota ? { plan: wasCuota.pl.id, i: wasCuota.i } : F.link, x = linkOf(l); linkBox.replaceChildren(...(!x ? [optBtns(), joinBtn()].filter(Boolean) : [h('div', { class: 'enlace' }, tile(l.rec ? 'repeat' : 'calendar-clock', '#7A5C99', 'sm'),
    wasCuota ? h('button', { type: 'button', class: 'en-t', onclick: () => go('plan', { id: l.plan }) }, x.text, chev()) : h('span', { class: 'en-t' }, x.text, getting ? h('small', null, isLoan(x.pl) ? 'Solo los intereses son ingreso' : 'No cuenta como ingreso') : null),
    wasCuota || rec || plan0 ? null : h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Quitar la unión', onclick: () => { F.link = null; F._noLink = true; if (getting) return rerender(); drawLink(); drawInst(); } }, glyph('x'))), l.rec ? optBtns() : null].filter(Boolean))); };
  // Compra en cuotas: el monto es el precio total, y cada cuota cuenta como gasto el mes que se paga
  const instBox = h('div', { class: 'enlaces' });
  const instInfo = () => { const x = F.inst; if (!x) return null; const t = parseAmount(F.amount) || 0; return x.per ? { per: x.per } : t ? splitTotal(t, x.n) : { per: 0 }; };
  const drawInst = () => { const x = F.inst; accLine.classList.toggle('hidden', !!x); instBox.replaceChildren(...(!x ? [] : [h('button', { type: 'button', class: 'line enlace', onclick: () => instSheet() }, tile('calendar-clock', '#4A7FB5', 'sm'),
    h('span', { class: 'en-t' }, `${x.n} cuotas de ${money(instInfo().per, { cur: x.person ? 'PEN' : curOf(x.accountId) })}`, h('small', null, `${x.person ? `Le pagas a ${x.person}` : accName(x.accountId)} · desde el ${dayDate(x.first)}`)), glyph('chevron-right', 2.2))])); };
  function instSheet() {
    const cards = activeAccs().filter(a => a.kind === 'credit'); const x = { n: F.inst?.n || 0, per: F.inst?.per || 0, accountId: F.inst?.accountId || (cards.find(a => a.id === F.accountId) || cards[0])?.id || '', person: F.inst?.person || '', first: F.inst?.first || '' }; if (F.inst?.person) x.accountId = '';
    const NUMS = [3, 6, 12, 18, 24, 36], total = () => parseAmount(F.amount) || 0; const err = h('p', { class: 'err' }); let dated = !!F.inst;
    const n = h('input', { inputmode: 'numeric', value: NUMS.includes(x.n) ? '' : x.n || '', placeholder: 'Otro número', 'aria-label': 'Número de cuotas', oninput: () => { x.n = parseInt(n.value, 10) || 0; draw(); } });
    const per = h('input', { inputmode: 'decimal', value: x.per ? centsToInput(x.per) : '' }); const nums = h('div', { class: 'chips nums' });
    const first = h('input', { type: 'date', value: x.first, onchange: () => { dated = true; } }); const whoBox = h('div');
    const draw = () => { nums.replaceChildren(...NUMS.map(k => h('button', { type: 'button', class: 'chip' + (x.n === k ? ' on' : ''), 'aria-pressed': String(x.n === k), onclick: () => { x.n = k; n.value = ''; draw(); } }, String(k)))); per.placeholder = x.n > 0 && total() ? centsToInput(splitTotal(total(), x.n).per) : '0.00';
      if (!dated) first.value = firstCuotaDate(byId(st.accounts, x.accountId), F.date); whoBox.replaceChildren(...(x.accountId ? [] : [field('Persona', personField(x.person, v => { x.person = v; }))])); };
    const by = select([...cards.map(a => [a.id, a.name]), ['', 'Con una persona']], x.accountId, v => { x.accountId = v; draw(); });
    draw();
    const ov = sheet('Compra en cuotas', [h('h3', { class: 'sub' }, 'Número de cuotas'), nums, n, field('Monto de cada cuota', per, 'Cámbialo solo si tiene intereses.'), field('Medio de pago', by), whoBox, field('Fecha de la primera cuota', first)], { foot: [err, btn('Aceptar', () => {
      const P = per.value.trim() ? parseAmount(per.value) : 0; if (!(x.n >= 2 && x.n <= 120)) return (err.textContent = 'Elige entre 2 y 120 cuotas.'); if (P === null || P < 0) return (err.textContent = 'Revisa el monto de la cuota.');
      if (!x.accountId && !x.person.trim()) return (err.textContent = 'Elige a la persona.'); if (!validIso(first.value)) return (err.textContent = 'Revisa la fecha.');
      F.inst = { n: x.n, per: P, first: first.value, accountId: x.accountId, person: x.accountId ? '' : x.person }; F.link = null; ov.close(); rerender(); }, 'primary block'), F.inst ? btn('Quitar las cuotas', () => { F.inst = null; ov.close(); rerender(); }, 'link block') : null] });
  }
  if (p.inst && !p._inst) { p._inst = true; setTimeout(instSheet); }
  // Dividir: eliges a las personas de tu lista y el monto se reparte solo; si cambias uno a mano, se respeta lo que pusiste
  const mineOut = h('div', { class: 'mine' });
  function updMine() {
    if (!F.split.length) { mineOut.textContent = ''; return; }
    const total = parseAmount(F.amount) || 0; const others = F.split.reduce((s, x) => s + (parseAmount(x.amount) || 0), 0);
    mineOut.textContent = others > total ? 'Lo dividido supera el total' : `Tu parte: ${money(total - others)}`;
    mineOut.className = 'mine' + (others > total ? ' neg' : '');
  }
  const cells = [];
  function spread() { if (!F.even || linkedPaid || !F.split.length) return; const t = parseAmount(F.amount) || 0; const each = Math.floor(t / (F.split.length + 1)); F.split.forEach((x, i) => { x.amount = t ? centsToInput(each) : ''; if (cells[i]) cells[i].value = x.amount; }); }
  const choose = () => { if (curOf(F.accountId) === 'USD') return toast('Para dividir, elige una cuenta en soles.', 'bad');
    peopleSheet(F.split.map(x => x.person), names => { const old = F.split; F.split = names.map(n => old.find(x => norm(x.person) === norm(n)) || { person: n, amount: '' }); if (!old.length) F.even = true; spread(); rerender(); }); };
  const opBtn = (g, l, fn) => h('button', { type: 'button', class: 'op', onclick: fn }, glyph(g), h('span', null, l));
  function optBtns() { if (F.type === 'income') return !fresh0 || F.link || !(openPlans.length + gente.length) ? null : h('div', { class: 'ops' }, opBtn('undo-2', 'Cobrar una deuda', pickCuota)); return F.type !== 'expense' || special || F.split.length || F.inst || (F.link && F.link.plan) || wasCuota ? null : h('div', { class: 'ops' }, opBtn('users', 'Dividir', choose), editing || F.link ? null : opBtn('shopping-bag', 'Comprar en cuotas', instSheet), editing || F.link || !(openPlans.length + gente.length) ? null : opBtn('handshake', 'Pagar una deuda', pickCuota)); }
  // Un gasto ya anotado que coincide con una cuota pendiente se puede unir a ella
  function joinBtn() { const l = editing && editing.type === 'expense' && !special ? pendingFor(st, F.note, 'expense', F.date) : null; return l?.plan ? h('div', { class: 'ops' }, opBtn('calendar-clock', `Unir a ${linkOf(l).text.replace('Cuota', 'cuota')}`, () => { F.link = { ...l }; drawLink(); })) : null; }
  const splitBox = F.type === 'expense' && !special && F.split.length ? h('div', { class: 'splitbox' }, h('div', { class: 'form' },
    F.split.map((x, i) => h('div', { class: 'line split-row' }, avatar(x.person), h('span', { class: 'sp-n' }, x.person),
      cells[i] = h('input', { inputmode: 'decimal', placeholder: '0.00', value: x.amount, disabled: linkedPaid, 'aria-label': `Le toca a ${x.person}`, oninput: e => { x.amount = e.target.value; if (F.even) { F.even = false; evenB.classList.remove('oculto'); } updMine(); } }))),
    h('div', { class: 'line split-f' }, mineOut, linkedPaid ? h('small', { class: 'muted' }, 'Con pagos registrados') : btn('Cambiar personas', choose, 'link')))) : null;
  const evenB = btn('Partes iguales', () => { F.even = true; spread(); updMine(); evenB.classList.add('oculto'); }, 'link small' + (F.even || linkedPaid ? ' oculto' : ''));
  if (F.split.length) splitBox?.append(evenB);
  const accLine = h('div', { class: 'line' }, accEl);
  updMine(); drawLink(); drawInst();
  const err = h('p', { class: 'err' });
  async function submit() {
    err.textContent = '';
    const amount = parseAmount(F.amount);
    if (!amount || amount <= 0) return (err.textContent = 'Escribe un monto válido.');
    if (!validIso(F.date)) return (err.textContent = 'Fecha inválida.');
    if (F.inst) return buy(amount);
    if (!F.accountId || !byId(st.accounts, F.accountId)) return (err.textContent = 'Elige una cuenta.');
    const link = linkOf(F.link), cur = curOf(F.accountId);
    if (link?.pl && link.pl.withKind !== 'card' && cur === 'USD') return (err.textContent = 'Para esta cuota, elige una cuenta en soles.');
    let toAmount = null;
    if (F.type === 'transfer') { if (!F.toAccountId || F.toAccountId === F.accountId) return (err.textContent = 'Elige una cuenta destino distinta.');
      if (fx) { toAmount = parseAmount(F.toAmount); if (!toAmount || toAmount <= 0) return (err.textContent = 'Escribe cuánto recibes en la otra moneda.'); } }
    else if (!special && !getting && !F.categoryId) return (err.textContent = 'Elige una categoría.');
    let splitRows = [];
    if (F.type === 'expense' && F.split.length && !linkedPaid && cur === 'USD') return (err.textContent = 'Para dividir, usa una cuenta en soles.');
    if (F.type === 'expense' && F.split.length && !linkedPaid) {
      splitRows = F.split.filter(x => x.person.trim() || x.amount);
      for (const x of splitRows) { const a = parseAmount(x.amount); if (!x.person.trim() || !a || a <= 0) return (err.textContent = `Escribe cuánto le toca a ${x.person.trim() || 'cada persona'}.`); }
      const others = splitRows.reduce((s, x) => s + parseAmount(x.amount), 0);
      if (others > amount) return (err.textContent = 'Lo dividido supera el total.');
    }
    const data = { type: F.type, amount, date: F.date, accountId: F.accountId, note: F.note.trim() };
    if (F.type === 'transfer') { data.toAccountId = F.toAccountId; data.categoryId = undefined; data.toAmount = fx ? toAmount : undefined; data.rate = fx ? (fromCur === 'USD' ? toAmount / amount : amount / toAmount) : undefined; }
    else if (getting) data.type = 'income'; // asCuota separa después lo prestado (no es ingreso) de los intereses
    else if (!special) { data.categoryId = F.categoryId; data.toAccountId = undefined; data.toAmount = undefined; data.rate = cur === 'USD' ? (editing?.rate && editing.accountId === F.accountId ? editing.rate : usdRate(st)) : undefined; }
    data.capital = (wasCuota && !special && loanCapital(wasCuota.pl, wasCuota.i, amount)) || undefined;
    // El mismo pago pudo registrarse antes desde Avisos con otro nombre
    const twin = !editing && !link && F.type === 'expense' && st.txns.find(t => (t.source === 'fijo' || t.source === 'cuotas') && t.type === 'expense' && t.amount === amount && t.accountId === F.accountId && Math.abs(daysBetween(t.date, F.date)) <= 7);
    if (twin && !await dialog(`Ya registraste ${twin.note} por ${m$(twin.amount, twin.accountId)} el ${dayDate(twin.date)}. ¿Registrar otro movimiento con el mismo monto?`, { ok: 'Registrar otro', danger: false })) return;
    if (fx && data.rate && !editing) st.settings.usdRate = Math.round(data.rate * 1000) / 1000;
    let t;
    if (editing) { t = editing; Object.assign(t, data); for (const k of Object.keys(t)) if (t[k] === undefined) delete t[k]; t.updatedAt = new Date().toISOString(); }
    else { t = addTxn(st, { ...data, source: F.link?.rec ? 'fijo' : link?.pl ? 'cuotas' : 'manual' }); for (const k of Object.keys(t)) if (t[k] === undefined) delete t[k]; }
    if (special) { /* préstamos y pagos: sus deudas se manejan en Deudas */ }
    else if (!linkedPaid) {
      st.debts = st.debts.filter(d => d.txnId !== t.id);
      if (splitRows.length) {
        const others = splitRows.reduce((s, x) => s + parseAmount(x.amount), 0);
        t.split = { mine: amount - others };
        for (const x of splitRows) st.debts.push({ id: uid(), person: rememberPerson(st, x.person), direction: 'owed_to_me', amount: parseAmount(x.amount), date: F.date, note: F.note.trim(), txnId: t.id, payments: [] });
      } else delete t.split;
    } else if (t.split) { const others = linked.reduce((s, d) => s + d.amount, 0); t.split.mine = Math.max(0, amount - others); }
    if (link && F.link.rec) { const x = byId(st.recurring, F.link.rec); payRecurring(x, F.link.month, t.id); }
    if (link?.pl && !link.pl.paid?.[F.link.i]) asCuota(st, link.pl, F.link.i, t);
    if (!editing) st.settings.lastAccountId = F.accountId;
    save();
    let msg = editing ? 'Cambios guardados' : link?.pl ? `${link.name}: ${link.pl.n === 1 ? 'pago registrado' : `cuota ${F.link.i + 1} de ${link.pl.n} registrada`}` : link ? `${link.name}: registrado` : 'Registrado';
    const b = t.type === 'expense' && budgetStatus(st, monthKey(t.date)).find(b => b.cat.id === t.categoryId);
    if (b && b.level !== 'ok') msg += b.level === 'over' ? `. ${b.cat.name}: presupuesto excedido por ${money(b.spent - b.limit)}.` : b.level === 'full' ? `. ${b.cat.name}: presupuesto completo.` : `. ${b.cat.name}: ${Math.round(b.pct * 100)}% del presupuesto usado.`;
    ui.stack.pop(); toast(msg, b?.level === 'over' ? 'bad' : ''); render();
  }
  // Guardar una compra en cuotas: todavía no es un gasto, se vuelve uno con cada cuota que pagas
  function buy(total) {
    const x = F.inst; if (!F.note.trim()) return (err.textContent = 'Escribe una descripción.'); if (!F.categoryId) return (err.textContent = 'Elige una categoría.'); if (!x.person && !okAcc(x.accountId)) return (err.textContent = 'Elige el medio de pago.');
    const pl = { id: uid(), dir: 'pay', withKind: x.person ? 'person' : 'card', name: F.note.trim().slice(0, 60), n: x.n, ...(x.per ? { per: x.per } : splitTotal(total, x.n)), firstDate: x.person ? x.first : planFirst(byId(st.accounts, x.accountId), x.first), categoryId: F.categoryId, ...(x.person ? { person: rememberPerson(st, x.person) } : { accountId: x.accountId }), paid: {}, createdAt: new Date().toISOString() };
    if (!(pl.per > 0)) return (err.textContent = 'El monto no alcanza para tantas cuotas.');
    st.plans.push(pl); save(); ui.stack.pop(); toast(`Compra en cuotas guardada. Primera cuota: ${dayDate(x.first)}.`); go('plan', { id: pl.id });
  }
  async function del() {
    const extra = linked.length ? ' También se borrarán sus divisiones pendientes.' : '';
    if (!await confirmBox('¿Borrar este movimiento?' + extra)) return;
    removeTxns(st, [editing]); // la deuda, cuota o gasto fijo que pagaba vuelve a estar pendiente
    ui.stack.pop(); commit('Movimiento borrado');
  }
  const skip = () => { (rec.skipped ||= []).push(p.month); ui.stack.pop(); commit('Omitido este mes'); };
  return { title: special ? TYPES[editing.type].label : editing ? 'Editar movimiento' : 'Registrar', solo: true, action: !editing && !rec && !plan0 ? claudeBtn('registrar') : null, body: [kindSeg,
    h('label', { class: 'amtbox' }, sym, amt),
    !fixedAmount ? null : linked.length && !editing.split ? btn('Abrir la deuda para cambiar el monto', () => { ui.stack.pop(); go('debt', { id: linked[0].id }); }, 'link block') : h('p', { class: 'muted small center' }, 'Es el pago de una deuda. Para cambiar el monto, bórralo y regístralo de nuevo.'),
    h('div', { class: 'conlista' }, h('div', { class: 'form' }, h('div', { class: 'line' }, note), h('div', { class: 'line two' }, catEl, dateEl), accLine, instBox, toEl ? h('div', { class: 'line' }, toEl) : null,
      fx ? h('label', { class: 'line fx' }, h('span', null, `Recibes en ${toCur === 'USD' ? 'dólares' : 'soles'}`, fxOut), toAmt) : null), sugs),
    linkBox, splitBox, err, btn(editing ? 'Guardar cambios' : 'Guardar', submit, 'primary big block guardar'),
    rec && p.month ? btn('Omitir este mes', skip, 'link block') : null,
    plan0 ? btn('Marcar como pagada sin registrar un gasto', () => { (plan0.paid ||= {})[F.link.i] = { before: true, date: today() }; ui.stack.pop(); commit('Marcada como pagada'); }, 'link block') : null,
    editing ? btn('Borrar movimiento', del, 'link danger block') : null],
    focus: !editing && !p._focused && !F.amount && !p.inst ? (p._focused = true, amt) : null };
};
function lastAccount() { const id = st.settings.lastAccountId; const a = id && byId(st.accounts, id); return (a && !a.archived && a.kind !== 'invest') ? id : moneyAccs()[0]?.id || ''; }

// ================= Reportes =================
// Propósito: entender un periodo. De lo general al detalle: cuánto gasté y cuánto cambió, cómo evolucionó, y en qué categorías.
// Preguntar a Claude está en el encabezado, que siempre queda a la vista.
VIEWS.reports = () => {
  const p = period(), f = ui.repF ||= { cat: '', acc: '' }; if (f.cat && !byId(st.categories, f.cat)) f.cat = ''; if (f.acc && !byId(st.accounts, f.acc)) f.acc = '';
  const head = { title: 'Reportes', action: claudeBtn('preguntar') };
  if (!st.txns.length) return { ...head, body: [empty('Sin datos todavía', 'Los reportes aparecen cuando registras movimientos.')] };
  const t = totals(st, p, f), c = comparePeriod(st, p, f), whole = f.cat ? totals(st, p, { acc: f.acc }).exp : 0;
  // Las barras solo se corren cuando el periodo elegido queda fuera
  let end = ui.barEnd?.kind === p.kind ? ui.barEnd : periodOf(p.kind === 'custom' ? 'month' : p.kind); if (p.from > end.from) end = p; if (p.from < shiftPeriod(end, -5).from) end = shiftPeriod(p, 5); ui.barEnd = end;
  const own2 = p.kind === 'week' || p.kind === 'month', bars = periodBars(p, end).map(x => ({ p: x, exp: totals(st, x, f).exp })); const unit = { day: 'día', week: 'semana', month: 'mes', year: 'año' }[bars[0].p.kind];
  const fields = [['cat', 'Categoría', 'Todas las categorías', catOptions(f.cat).filter(([id]) => byId(st.categories, id).type === 'expense')], ['acc', 'Cuenta', 'Todas las cuentas', st.accounts.filter(a => a.kind !== 'invest').map(a => [a.id, nombreCuenta(a)])]], on = filterText(f, fields);
  // Una frase con una sola diferencia. Porcentajes, promedios y balance están en "Ver detalle".
  const to = periodLabel({ kind: 'custom', from: c.prev.from, to: c.cut }), prev = c.running ? to : p.kind === 'month' ? `en ${periodWord(c.prev)}` : p.kind === 'year' ? `en ${periodWord(c.prev)}` : periodWord(c.prev);
  const gap = Math.round(Math.abs(c.diff) / 100), than = prev.startsWith('en ') ? prev : `del ${prev}`; // comparar no necesita céntimos
  const change = !c.before ? 'Sin gastos en el periodo anterior' : !gap ? `Lo mismo que ${than}` : `S/ ${gap.toLocaleString('en-US')} ${c.diff > 0 ? 'más' : 'menos'} que ${than}`;
  const byNote = () => { const m = new Map(); for (const x of st.txns) if (x.type === 'expense' && inPeriod(p, x.date) && x.categoryId === f.cat && (!f.acc || x.accountId === f.acc)) { const k = norm(x.note), e = m.get(k) || { name: (x.note || '').trim() || 'Sin descripción', v: 0 }; e.v += toPEN(st, x, countedAmount(x)); m.set(k, e); } return [...m.values()]; };
  const one = byId(st.categories, f.cat); const slices = (one ? byNote().map(x => ({ ...x, c: one, go: { cat: f.cat, q: x.name === 'Sin descripción' ? '' : x.name } })) : Object.entries(t.byCat).map(([id, v]) => { const c = byId(st.categories, id); return { v, c, id, name: c?.name || 'Sin categoría', go: { cat: id } }; })).filter(x => x.v).sort((a, b) => b.v - a.v);
  const over = new Set(p.kind === 'month' && !f.acc && !f.cat ? budgetStatus(st, monthKey(p.from)).filter(b => b.level === 'over').map(b => b.cat.id) : []); const MAX = 6, all = ui.allCats || slices.length <= MAX + 1;
    const bar = navBar(periodLabel(p), { sub: on || 'Todas las categorías y cuentas', pick: () => periodSheet(p, setPeriod, null, { f, fields }), prev: earlierThan(p) ? () => setPeriod(shiftPeriod(p, -1)) : null, next: laterThan(p) ? () => setPeriod(shiftPeriod(p, 1)) : null });
  return { ...head, body: [bar,
    h('section', { class: 'card gran' }, h('div', { class: 'gran-h' }, on ? h('button', { type: 'button', class: 'quitar', 'aria-label': `Quitar filtros: ${on}`, onclick: () => { f.cat = f.acc = ''; render(); } }, h('span', { class: 'l1' }, on), glyph('x', 2.6)) : h('small', null, 'Gastos')),
      h('strong', { class: 'num' + bigSize(money(t.exp)) }, money(t.exp)), h('p', { class: 'cambio' }, change)),
    card(h('h2', null, `Gastos por ${unit}`), evolution(bars.map(b => ({ exp: b.exp, on: own2 && b.p.from === p.from, name: periodLabel(b.p), label: b.p.kind === 'month' ? monthName(monthKey(b.p.from), true).split(' ')[0] : b.p.kind === 'year' ? b.p.from.slice(0, 4) : shortDate(b.p.from).split(' ').slice(0, b.p.kind === 'day' || bars.length > 8 ? 1 : 2).join(' ') })),
      own2 || p.kind === 'year' ? i => setPeriod(bars[i].p) : null), btn('Ver detalle', () => repSheet(p, f, t, c, bars, unit, slices, whole), 'link more')),
    slices.length ? [sec(one ? 'Gastos por descripción' : 'Gastos por categoría'), h('div', { class: 'menu legend' }, (all ? slices.slice(0, 200) : slices.slice(0, MAX)).map(x => colorize(h('button', { type: 'button', class: 'leg', onclick: () => go('search', { period: p, acc: f.acc, ...x.go }) },
      tile(catGlyph(x.c), x.c?.color, 'sm'), h('span', { class: 'ln' }, h('span', { class: 'l1' }, x.name), over.has(x.id) ? h('small', { class: 'neg' }, 'Presupuesto excedido') : null), h('span', { class: 'la num' }, money(x.v)), shareBar(x.v / slices[0].v)), x.c?.color))),
      slices.length > MAX + 1 ? btn(all ? 'Ver menos' : `Ver todo (${slices.length})`, () => { ui.allCats = !all; render(); }, 'link more') : null] : empty('Sin gastos', 'No hay gastos en este periodo con estos filtros.')] };
};
// Todo lo que pide comparar o calcular, junto y a un toque
function repSheet(p, f, t, c, bars, unit, slices, whole) {
  const line = (l, v, cls = '') => h('div', { class: 'cardline' }, h('span', null, l), h('strong', { class: 'num ' + cls }, v)), sign = v => (v > 0 ? '+' : v < 0 ? '−' : ''), pc = v => `${Math.round(v * 100)}%`;
  const full = bars.filter(b => b.p.to < today() && b.exp), avg = full.length > 1 ? Math.round(full.reduce((a, b) => a + b.exp, 0) / full.length) : 0;
  const days = daysBetween(p.from, p.to < today() ? p.to : today() < p.from ? p.to : today()) + 1, bal = t.inc - t.exp, why = c.why && !f.cat && byId(st.categories, c.why.id);
  sheet(`Detalle de ${periodWord(p)}`, [h('h3', { class: 'sub' }, 'Resumen'), line('Gastos', money(t.exp)), f.cat ? line('Del total de gastos', whole ? pc(t.exp / whole) : '0%') : [line('Ingresos', money(t.inc)), line('Balance', signedMoney(bal), bal < 0 ? 'neg' : 'pos')], line('Gasto promedio por día', money(Math.round(t.exp / days))), avg ? line(`Gasto promedio por ${unit}`, money(avg)) : null,
    c.before ? [h('h3', { class: 'sub' }, `Periodo anterior: ${periodLabel({ kind: 'custom', from: c.prev.from, to: c.cut })}`), line('Gastos de ese periodo', money(c.before)), line('Diferencia', `${sign(c.diff)}${money(Math.abs(c.diff))}`), line('Variación', `${sign(c.diff)}${pc(Math.abs(c.diff / c.before))}`), why ? line(`Mayor diferencia: ${why.name}`, `${sign(c.why.diff)}${money(Math.abs(c.why.diff))}`) : null] : null,
    slices.length && t.exp ? [h('h3', { class: 'sub' }, 'Parte del total'), slices.slice(0, 200).map(x => line(x.name, pc(x.v / t.exp)))] : null]);
}

// ================= Más =================
// Propósito: llegar a lo que no usas todos los días. Solo nombres; las cifras están adentro.
const menuItem = (g, color, label, view, sub) => h('button', { type: 'button', class: 'menu-i', onclick: () => go(view) }, tile(g, color), mt(label, sub), chev());
VIEWS.more = () => {
  const big = (g, color, label, view) => colorize(h('button', { type: 'button', class: 'qtile', onclick: () => go(view) }, tile(g, color), h('span', null, label)), color);
  return { title: 'Más', body: [
    h('div', { class: 'qgrid' }, big('landmark', '#0E6E68', 'Cuentas', 'accounts'), big('target', '#C2861A', 'Presupuestos', 'budgets'), big('repeat', '#7A5C99', 'Gastos fijos', 'recurring'),
      big('piggy-bank', '#D16D8C', 'Metas', 'goals'), big('tags', '#3B9C8F', 'Categorías', 'categories'), big('hard-drive-download', '#1E8A60', 'Respaldo', 'backup')),
    h('div', { class: 'menu mtop' }, menuItem('settings', '#6C7A80', 'Ajustes', 'settings'))] };
};
VIEWS.settings = () => ({ title: 'Ajustes', body: [
  h('h2', { class: 'sec' }, 'Tema'),
  seg(THEMES, st.settings.theme || 'auto', k => { st.settings.theme = k; setTheme(k, !ui.demo); save(); render(); }),
  h('p', { class: 'hint tema-h' }, CLOUD ? 'Automático usa el tema de Claude o del teléfono.' : 'Automático usa el tema del teléfono.'),
  h('h2', { class: 'sec' }, 'Datos y seguridad'),
  h('div', { class: 'menu' }, st.accounts.some(a => a.currency === 'USD') ? menuItem('dollar-sign', '#5E81AC', 'Tipo de cambio', 'rate') : null, menuItem('shield-check', '#7A6BB0', 'Seguridad', 'security'), menuItem('smartphone', '#0E6E68', 'Ícono y nombre', 'icons')),
  h('h2', { class: 'sec' }, 'Importar movimientos'),
  h('div', { class: 'menu' }, menuItem('clipboard-paste', '#5D6F9E', CLOUD ? 'Pegar varios movimientos' : 'Pegar desde una IA', 'paste'), menuItem('download', '#A0715A', 'Importar historial', 'import'), menuItem('handshake', '#D16D8C', 'Saldos de Splitwise', 'splitwise')),
  h('div', { class: 'menu mtop' }, menuItem('info', '#6C7A80', 'Cómo funciona', 'about')),
  h('p', { class: 'muted small center' }, `${NOMBRE} ${APP_VERSION}`)] });
// Fuera de Claude: qué se ve en la pantalla de inicio; el teléfono lo fija al agregar la app, por eso hay que agregarla de nuevo.
// Dentro de Claude: qué se ve al abrirla. El nombre en la lista de Claude lo cambia quien actualiza la app: una página que pudiera cambiarlo
// también podría reescribir su propio código, y eso no se habilita. En un iPhone, un acceso de Atajos lleva el ícono y el nombre elegidos.
VIEWS.icons = () => ({ title: 'Ícono y nombre', body: [h('p', { class: 'muted' }, CLOUD ? 'Se ven al abrir la app, antes de escribir el PIN.' : 'Se ven en la pantalla de inicio y antes de escribir el PIN.'),
  h('div', { class: 'iconos' }, ICONOS.map(([k, n]) => h('button', { type: 'button', class: 'icoapp' + (k === ICONO ? ' on' : ''), 'aria-label': k === ICONO ? `${n}, en uso` : n, onclick: () => (CLOUD ? pickIcon(k, n) : iconSheet(k, n)) }, h('img', { src: `icons/${k || 'icon'}-192.png`, alt: '' }), h('span', null, n), h('small', null, k === ICONO ? 'En uso' : '')))),
  CLOUD && !ANDROID ? h('div', { class: 'menu' }, h('button', { type: 'button', class: 'menu-i', onclick: accessSheet }, tile('smartphone', '#0E6E68'), mt('Agregar a la pantalla de inicio'), chev())) : null,
  h('p', { class: 'muted small' }, CLOUD ? 'El nombre en la lista de Claude se cambia pidiéndoselo a Claude en el chat.' : 'Cambia solo lo que se ve por fuera. Lo que protege tus datos es el PIN.')] });
function pickIcon(k, n) { if (k === ICONO) return toast('Ya usas este ícono'); st.settings.icon = k; setIcon(k, !ui.demo); commit(`Ahora se llama ${n}`); }
// Un acceso de Atajos abre un enlace con el nombre y la imagen que la persona elija (Apple, guía de Atajos, "Add a shortcut to the Home Screen").
function accessSheet() {
  const link = root.dataset.enlace || ''; const steps = ['Mantén presionada la imagen y toca Guardar en Fotos.', link ? 'Toca Copiar enlace.' : 'Copia el enlace de esta app desde el menú Compartir de Claude.', 'En la app Atajos, crea un atajo con la acción Abrir URL y pega el enlace.', 'Abre los detalles del atajo y toca "Agregar a pantalla de inicio".', `Toca el ícono, elige la foto, escribe ${NOMBRE} y toca Agregar.`];
  sheet(`Agregar ${NOMBRE}`, [h('img', { class: 'logo-i', src: `icons/${ICONO || 'icon'}-512.png`, alt: `Ícono ${NOMBRE}` }), h('ol', { class: 'pasos' }, steps.map(t => h('li', null, t)))], { full: true, foot: link ? btn('Copiar enlace', () => copyText(link, 'Enlace copiado'), 'primary block') : null });
}
const iconLink = k => new URL(k ? `${k}.html` : './', location.href.split(/[?#]/)[0]).href;
function iconSheet(k, n) {
  if (k === ICONO) return toast('Ya usas este ícono'); const nav = ANDROID ? 'Chrome' : 'Safari';
  const steps = ANDROID ? ['Crea un respaldo cifrado, por seguridad.', 'Copia el enlace y ábrelo en Chrome.', 'Toca ⋮, "Agregar a pantalla principal" e "Instalar".', 'Abre la app nueva y comprueba que estén tus movimientos.', 'Quita la app anterior.']
    : ['Crea un respaldo cifrado. La app nueva empieza vacía.', 'Copia el enlace y ábrelo en Safari.', 'Toca Compartir y "Agregar a pantalla de inicio". Ahí puedes cambiar el nombre.', 'Abre la app nueva, crea tu PIN y restaura el respaldo en Más → Respaldo.', 'Comprueba que estén tus movimientos y recién entonces borra la app anterior: al borrarla se pierden sus datos.'];
  const ov = sheet(n, [h('img', { class: 'logo-i', src: `icons/${k || 'icon'}-192.png`, alt: '' }), h('ol', { class: 'pasos' }, steps.map(t => h('li', null, t)))], { full: true, foot: [btn('Copiar enlace', () => copyText(iconLink(k), `Enlace copiado. Ábrelo en ${nav}.`), 'primary block'), btn('Ir a Respaldo', () => { ov.close(); go('backup'); }, 'link block')] });
}
VIEWS.rate = () => ({ title: 'Tipo de cambio', body: [rateCard()] });

// ================= Cuentas =================
// Propósito: ver cuánto tengo y dónde está. Arriba solo el patrimonio; cómo se calcula está a un toque.
// Patrimonio = cuentas + inversiones − todo lo que debes, sea con quien sea (la misma cifra de Deudas). Lo que te deben no se suma: aún no lo tienes.
VIEWS.accounts = () => {
  const bal = accountBalances(st);
  const row = a => { const ii = a.kind === 'invest' ? investInfo(a) : null;
    return h('button', { type: 'button', class: 'menu-i', onclick: () => go(ii ? 'invest' : 'account', { id: a.id }) }, tile(accGlyph(a), a.color), mt(a.name, a.kind === 'credit' ? (debe(a) ? 'Debes' : 'Sin deuda') : ii && ii.invested ? `${ii.gain >= 0 ? 'Ganancia' : 'Pérdida'}: ${Math.abs(ii.pct * 100).toFixed(1)}%` : null), h('span', { class: 'num amt' + (!ii && bal[a.id] < 0 ? ' neg' : '') }, m$(ii ? ii.value : a.kind === 'credit' ? debe(a) : bal[a.id], a.id)), chev()); };
  const debe = a => { const c = creditInfo(st, a); return c.owed + c.inCuotas; }; // lo mismo que dice Deudas
  const by = k => st.accounts.filter(a => !a.archived && (a.kind || 'normal') === k); const sum = k => by(k).reduce((t, a) => t + balToPEN(st, a, bal[a.id]), 0);
  const cash = sum('normal'), inv = sum('invest'), { owe, owed } = debtSides(st), net = money(cash + inv - owe);
  const how = () => { const line = (l, v, cls = '') => h('div', { class: 'cardline' + cls }, h('span', null, l), h('strong', { class: 'num' }, v)), to = t => () => { ov.close(); ui.debtTab = t; tab('debts'); };
    const ov = sheet('Patrimonio', [line('Cuentas', money(cash)), line('Inversiones', money(inv)), line('Lo que debes', '−' + money(owe)), line('Patrimonio', net, ' total'), owed ? h('p', { class: 'muted small' }, `Te deben ${money(owed)}. No se suma hasta que lo recibas.`) : null], { foot: btn('Ver deudas', to('pay'), 'block') }); };
  const old = st.accounts.filter(a => a.archived);
  const group = (k, name) => (by(k).length ? [sec(name), h('div', { class: 'menu' }, by(k).map(row))] : null);
  return { title: 'Cuentas', body: [
    panel('Patrimonio', net, { onclick: how }),
    addBtn('Nueva cuenta', () => go('accountEdit', {})), group('normal', 'Cuentas'), group('credit', 'Tarjetas de crédito'), group('invest', 'Inversiones'),
    st.accounts.some(a => a.currency === 'USD') && !usdRate(st) ? rateCard() : null,
    old.length ? h('p', { class: 'muted small center' }, 'Archivadas: ' + old.map(a => a.name).join(', ')) : null] };
};
// Propósito: saber cómo está una cuenta y actuar. Los datos que casi nunca cambian van detrás del lápiz.
VIEWS.account = (p) => {
  const a = byId(st.accounts, p.id); if (!a || a.archived) { setTimeout(back); return { title: '', body: [] }; }
  const cur = accountBalances(st)[a.id]; const ci = creditInfo(st, a);
  const line = (l, v, sub) => h('div', { class: 'cardline' }, h('span', null, l, sub ? h('small', null, sub) : null), h('strong', null, v));
  const act = (g, color, label, fn) => h('button', { type: 'button', class: 'menu-i', onclick: fn }, tile(g, color), mt(label), chev());
  const lines = ci ? [ci.due ? line(ci.statement ? whenDue(ci.due) : 'Por vencer', m$(ci.statement, a.id)) : null, ci.due ? line('Siguiente estado de cuenta', m$(ci.cycle, a.id), `Cierra el ${noYear(shortDate(ci.nextClose))} · vence el ${noYear(shortDate(ci.nextDue))}`) : null, ci.inCuotas ? line('Cuotas por facturar', m$(ci.inCuotas, a.id)) : null, ci.limit ? line('Línea disponible', m$(ci.available, a.id)) : null].filter(Boolean) : [];
  const buys = ci ? st.plans.filter(pl => pl.withKind === 'card' && pl.accountId === a.id && nextCuota(st, pl)) : [];
  const last = sortTxns(st.txns.filter(t => t.accountId === a.id || t.toAccountId === a.id));
  const fix = async () => {
    const t = await textBox(`Saldo real de ${a.name}. Se corrige sin cambiar tus movimientos.`, centsToInput(cur)); if (t === null) return;
    const v = parseAmount(t); if (v === null) return toast('Monto inválido', 'bad');
    a.initial = (a.initial || 0) + (v - accountBalances(st)[a.id]); st.settings.balancesSet = true; commit('Saldo corregido');
  };
  return { title: a.name, sec: ci ? 'debts' : 'more', action: headBtn('edit', 'Editar', () => go('accountEdit', { id: a.id })), body: [
    panel(ci ? 'Debes' : 'Saldo', m$(ci ? ci.owed + ci.inCuotas : cur, a.id), { tone: ci ? 'sale' : '', note: a.currency === 'USD' && usdRate(st) ? `${money(balToPEN(st, a, ci ? ci.owed + ci.inCuotas : cur))} en soles` : null }),
    ci && ci.owed ? btn('Registrar pago', () => go('edit', { payCard: a.id, amount: ci.statement || ci.owed }), 'primary block') : null,
    lines.length ? card(lines) : null, ci?.due ? h('div', { class: 'menu' }, act('calendar-clock', '#4A7FB5', 'Fechas de cierre y pago', () => go('cardDates', { id: a.id }))) : null, buys.length ? [sec('Compras en cuotas'), many(buys, planBar, 'card')] : null,
    ci ? null : h('div', { class: 'menu mtop' }, act('scale', '#C2861A', 'Corregir el saldo', fix)), // la deuda de una tarjeta se corrige en Editar
    last.length ? [sec('Últimos movimientos', last.length > 8 ? btn('Ver todos', () => go('search', { acc: a.id }), 'link') : null), dayList(last.slice(0, 8), render, { plain: true })] : null] };
};
const noYear = d => d.replace(/ \d{4}$/, ''); // donde el año ya se sabe
// Las fechas de cada ciclo, como en el calendario que publica el banco: qué días de consumo entran y hasta cuándo se pagan.
VIEWS.cardDates = (p) => {
  const a = byId(st.accounts, p.id); if (!a?.closeDay || !a.dueDay) { setTimeout(back); return { title: '', body: [] }; }
  const first = lastCycle(a).mk, rows = Array.from({ length: 13 }, (_, i) => { const mk = shiftMonth(first, i); return { ...cardCycle(a, mk), from: addDays(cardCycle(a, shiftMonth(mk, -1)).close, 1), fixed: !!a.dates?.[mk] }; });
  const years = [...new Set(rows.map(r => r.due.slice(0, 4)))];
  const row = r => h('button', { type: 'button', class: 'menu-i', onclick: () => cycleSheet(a, r) }, mt(noYear(dayLabel(r.due)), `Consumos del ${noYear(shortDate(r.from))} al ${noYear(shortDate(r.close))}`), r.fixed ? h('small', { class: 'muted' }, 'Corregida') : null, chev());
  return { title: 'Fechas de cierre y pago', sec: 'debts', body: [years.map(y => [sec(`Pagos de ${y}`), h('div', { class: 'menu' }, rows.filter(r => r.due.startsWith(y)).map(row))]),
    h('p', { class: 'muted small' }, 'Si tu estado de cuenta dice otra fecha, tócala para corregirla.')] };
};
function cycleSheet(a, r) {
  const close = h('input', { type: 'date', value: r.close }), due = h('input', { type: 'date', value: r.due }), err = h('p', { class: 'err' }); let ov;
  const done = (x, msg) => { setCardDates(st, a, r.mk, x); ov.close(); commit(msg); };
  const near = shiftMonth(r.mk, 1), prev = cardCycle(a, shiftMonth(r.mk, -1)).close, next = cardCycle(a, near).close;
  ov = sheet('Corregir fechas', [field('Cierre', close), field('Último día de pago', due)], { foot: [err, btn('Guardar', () => {
    if (!validIso(close.value) || !validIso(due.value)) return (err.textContent = 'Revisa las fechas.');
    if (close.value <= prev || close.value >= next) return (err.textContent = `El cierre va entre el ${dayDate(addDays(prev, 1))} y el ${dayDate(addDays(next, -1))}.`);
    if (due.value <= close.value) return (err.textContent = 'El pago va después del cierre.');
    done({ close: close.value, due: due.value }, 'Fechas guardadas'); }, 'primary block'), r.fixed ? btn('Volver a las fechas calculadas', () => done({}, 'Fechas calculadas'), 'link block') : null] });
}
function rateCard() {
  const inp = h('input', { inputmode: 'decimal', value: usdRate(st) ? String(usdRate(st)) : '', placeholder: 'Ej: 3.75' });
  inp.addEventListener('change', () => { const v = Number(inp.value.replace(',', '.')); if (!(v > 0.5 && v < 50)) { toast('Tipo de cambio inválido', 'bad'); return; } st.settings.usdRate = Math.round(v * 1000) / 1000; commit('Tipo de cambio guardado'); });
  return card(h('div', { class: 'brow' }, h('div', null, h('div', null, 'Tipo de cambio'), h('small', { class: 'muted' }, CLOUD ? 'Soles por 1 dólar. Claude lo actualiza cada mañana; también puedes cambiarlo tú.' : 'Soles por 1 dólar. Lo pones tú; se usa para los totales en soles.')), inp),
    !usdRate(st) ? h('p', { class: 'warn-t small' }, 'Escribe el tipo de cambio para que tus dólares cuenten en los totales.') : null);
}
VIEWS.accountEdit = (p) => {
  const a = p.id ? byId(st.accounts, p.id) : null;
  const F = p._f ||= { kind: a?.kind || p.kind || 'normal', cur: a?.currency || 'PEN', color: a?.color || PALETTE[(st.accounts.length * 3) % PALETTE.length], shift: a ? cardShifts(a) : undefined };
  const credit = F.kind === 'credit', invest = F.kind === 'invest';
  const bal = accountBalances(st); const cur = a ? bal[a.id] : 0;
  const ci = a && a.kind === 'credit' ? creditInfo(st, a) : null;
  const keep = (k, el) => { el.addEventListener('input', () => { p['_' + k] = el.value; }); if (p['_' + k] !== undefined) el.value = p['_' + k]; return el; };
  const name = keep('name', h('input', { type: 'text', value: a?.name ?? '', maxlength: 40, placeholder: credit ? 'Ej: Visa BCP' : invest ? 'Ej: Acciones, Fondo mutuo' : 'Ej: BCP, Efectivo' }));
  const real = keep('real', h('input', { inputmode: 'decimal', value: a && !credit ? centsToInput(cur) : '0.00' }));
  const billed = keep('billed', h('input', { inputmode: 'decimal', value: ci ? centsToInput(ci.due ? ci.statement : ci.owed) : '', placeholder: '0.00' }));
  const cycle = keep('cycle', h('input', { inputmode: 'decimal', value: ci && ci.due ? centsToInput(ci.cycle) : '', placeholder: '0.00' }));
  const limit = keep('limit', h('input', { inputmode: 'decimal', value: a?.limit ? centsToInput(a.limit) : '', placeholder: 'Ej: 5000' }));
  const closeDay = keep('close', h('input', { inputmode: 'numeric', value: a?.closeDay || '', placeholder: '1-31' }));
  const dueDay = keep('due', h('input', { inputmode: 'numeric', value: a?.dueDay || '', placeholder: '1-31' }));
  const err = h('p', { class: 'err' });
  const used = a && (st.txns.some(t => t.accountId === a.id || t.toAccountId === a.id) || (a.holdings || []).length);
  const seg = (opts, key, onPick) => h('div', { class: 'seg' }, opts.map(([k, l]) => h('button', { type: 'button', class: F[key] === k ? 'on' : '', onclick: () => { F[key] = k; onPick?.(); render(); } }, l)));
  // Se elige sola por el nombre del banco mientras la persona no la toque; se redibuja en su sitio para no perder el campo activo
  const shiftBox = h('div'); const drawShift = () => { if (!F._shift && !a) F.shift = cardShifts({ name: name.value }); shiftBox.replaceChildren(h('div', { class: 'seg' }, [[false, 'No cambia'], [true, 'Se ajusta']].map(([k, l]) => h('button', { type: 'button', class: F.shift === k ? 'on' : '', 'aria-pressed': String(F.shift === k), onclick: () => { F.shift = k; F._shift = true; drawShift(); } }, l)))); };
  if (credit) { drawShift(); name.addEventListener('input', drawShift); }
  return { title: a ? a.name : credit ? 'Nueva tarjeta' : invest ? 'Nueva inversión' : 'Nueva cuenta', body: [
    a ? null : seg([['normal', 'Cuenta'], ['credit', 'Tarjeta'], ['invest', 'Inversión']], 'kind'),
    field('Nombre', name, a ? null : `Solo un nombre: nunca pongas números de tarjeta o de cuenta.${credit || invest ? '' : ' Yape y Plin pagan desde tu cuenta de banco: usa esa misma cuenta.'}`),
    used ? h('p', { class: 'muted small' }, `Moneda: ${F.cur === 'USD' ? 'dólares (US$)' : 'soles (S/)'}`) : field('Moneda', seg([['PEN', 'Soles S/'], ['USD', 'Dólares US$']], 'cur')),
    F.cur === 'USD' && !usdRate(st) ? rateCard() : null,
    credit ? [
      h('div', { class: 'row gap' }, field('Día de cierre', closeDay), field('Día de pago', dueDay)),
      field('Si la fecha cae en fin de semana o feriado', shiftBox, 'Se ajusta: cierra el día hábil anterior y se paga hasta el siguiente. Así lo hace Interbank.'),
      field('Facturado en tu último estado de cuenta', billed),
      field('Gastado después de ese cierre', cycle),
      field('Línea de crédito (opcional)', limit)]
      : invest ? h('p', { class: 'muted small' }, 'Después de guardar, agregas lo que tienes (por ejemplo cada acción o fondo) con cuánto pusiste y cuánto vale. El valor lo actualizas tú; la app no se conecta a ningún sitio.')
      : field(a ? 'Saldo real' : 'Saldo inicial', real, a ? 'Escribe el monto real: el saldo se ajusta sin cambiar tus movimientos.' : null),
    field('Color', colorField(() => F.color, c => { F.color = c; })), err,
    btn('Guardar', () => {
      const n = name.value.trim();
      if (!n) return (err.textContent = 'Escribe un nombre.');
      if (looksLikeNumber(n)) return (err.textContent = 'Parece un número de cuenta o tarjeta. Usa solo un nombre.');
      if (st.accounts.some(x => x !== a && !x.archived && norm(x.name) === norm(n))) return (err.textContent = 'Ya tienes una cuenta con ese nombre.');
      const acc = a || { id: uid(), initial: 0, createdAt: new Date().toISOString() };
      Object.assign(acc, { name: n, color: F.color });
      if (F.cur === 'USD') acc.currency = 'USD'; else delete acc.currency;
      if (credit) {
        const B = billed.value.trim() ? parseAmount(billed.value) : 0, Cy = cycle.value.trim() ? parseAmount(cycle.value) : 0;
        const l = limit.value.trim() ? parseAmount(limit.value) : 0;
        const c = closeDay.value.trim() ? parseInt(closeDay.value, 10) : 0, d = dueDay.value.trim() ? parseInt(dueDay.value, 10) : 0;
        if (B === null || B < 0 || Cy === null || Cy < 0) return (err.textContent = 'Montos inválidos.');
        if (l === null || l < 0) return (err.textContent = 'Línea inválida.');
        if ((c && !(c >= 1 && c <= 31)) || (d && !(d >= 1 && d <= 31))) return (err.textContent = 'Los días van del 1 al 31.');
        if (!!c !== !!d) return (err.textContent = 'Escribe los dos días (cierre y pago) o ninguno.');
        acc.kind = 'credit'; acc.limit = l; if (c) { acc.closeDay = c; acc.dueDay = d; acc.shift = cardShifts({ name: n, shift: F.shift }); } else { delete acc.closeDay; delete acc.dueDay; delete acc.shift; }
        if (!a) st.accounts.push(acc);
        setCardDebt(st, acc, B, c ? Cy : 0); if (!c) acc.initial -= Cy; // sin días: todo es deuda
      } else if (invest) {
        acc.kind = 'invest'; acc.holdings ||= [];
        if (!a) st.accounts.push(acc);
      } else {
        const v = parseAmount(real.value); if (v === null) return (err.textContent = 'Saldo inválido.');
        delete acc.kind; acc.initial = (acc.initial || 0) + (v - cur); if (!a) { acc.initialDate = today(); st.accounts.push(acc); } else st.settings.balancesSet = true;
      }
      ui.stack.pop(); if (invest && !a) ui.stack.push({ view: 'invest', params: { id: acc.id } });
      commit(credit ? 'Tarjeta guardada' : 'Guardado');
    }, 'primary block'),
    a ? btn(used ? 'Archivar' : 'Borrar', async () => {
      if (used) { if (!await confirmBox('Se ocultará de las opciones, pero su historial se queda.')) return; a.archived = true; }
      else { if (!await confirmBox('¿Borrar esta cuenta?')) return; st.accounts = st.accounts.filter(x => x !== a); }
      ui.stack = ui.stack.filter(x => x.params?.id !== a.id); commit();
    }, 'danger block') : null] };
};
VIEWS.invest = (p) => {
  const a = byId(st.accounts, p.id); if (!a) { setTimeout(back); return { title: '', body: [] }; }
  const ii = investInfo(a); const c = a.currency || 'PEN';
  const inputs = [];
  const rows = (a.holdings || []).map(hd => {
    const val = h('input', { inputmode: 'decimal', value: centsToInput(hd.value || 0), 'aria-label': `Valor de ${hd.name}` }); inputs.push([hd, val]);
    const g = (hd.value || 0) - (hd.invested || 0);
    return h('div', { class: 'brow' }, h('div', null, h('div', null, hd.name), h('small', { class: 'muted' }, `Invertido: ${money(hd.invested, { cur: c })} · ${g >= 0 ? '+' : '−'}${money(Math.abs(g), { cur: c })}${hd.updatedAt ? ' · al ' + shortDate(hd.updatedAt) : ''}`)), val);
  });
  const nName = h('input', { type: 'text', placeholder: 'Ej: Apple, S&P 500, fondo', maxlength: 40 });
  const nInv = h('input', { inputmode: 'decimal', placeholder: '0.00' }), nVal = h('input', { inputmode: 'decimal', placeholder: '0.00' });
  const err = h('p', { class: 'err' });
  return { title: a.name, action: h('button', { type: 'button', class: 'btn icon-btn', 'aria-label': 'Editar', onclick: () => go('accountEdit', { id: a.id }) }, icon('edit')), body: [
    card(h('div', { class: 'kpi-row' },
      h('div', { class: 'kpi' }, h('span', { class: 'lbl' }, 'Valor actual'), h('strong', null, money(ii.value, { cur: c }))),
      h('div', { class: 'kpi' }, h('span', { class: 'lbl' }, 'Ganancia'), h('strong', { class: ii.gain >= 0 ? 'pos' : 'neg' }, `${ii.gain >= 0 ? '+' : '−'}${money(Math.abs(ii.gain), { cur: c })}`))),
      h('p', { class: 'muted small' }, `Invertido: ${money(ii.invested, { cur: c })}${ii.invested ? ` · ${(ii.pct * 100).toFixed(1)}%` : ''}${c === 'USD' && usdRate(st) ? ` · ≈ ${money(balToPEN(st, a, ii.value))}` : ''}`)),
    rows.length ? card(h('h2', null, 'Valor de cada inversión'), rows, err,
      btn('Guardar valores', () => {
        for (const [hd, el] of inputs) { const v = parseAmount(el.value); if (v === null || v < 0) return (err.textContent = `Valor inválido en ${hd.name}.`); }
        for (const [hd, el] of inputs) { const v = parseAmount(el.value); if (v !== hd.value) { hd.value = v; hd.updatedAt = today(); } }
        commit('Valores actualizados');
      }, 'primary block')) : null,
    (rows.length ? fold : (t, ...c2) => card(h('h2', null, t), ...c2))('Agregar', field('Nombre', nName), h('div', { class: 'row gap' }, field('Monto invertido', nInv), field('Valor actual', nVal)),
      h('p', { class: 'muted small' }, 'Si compras más de lo mismo, súmalo en "Invertido" más abajo. La app no descuenta esto de tus cuentas: si el dinero salió de tu banco, ajusta el saldo del banco en Cuentas.'),
      btn('Agregar', () => {
        const n = nName.value.trim(), iv = parseAmount(nInv.value), vv = nVal.value.trim() ? parseAmount(nVal.value) : iv;
        if (!n) return toast('Escribe un nombre', 'bad'); if (!iv || iv < 0 || vv === null || vv < 0) return toast('Montos inválidos', 'bad');
        (a.holdings ||= []).push({ id: uid(), name: n, invested: iv, value: vv, updatedAt: today() }); commit('Agregado');
      }, 'block')),
    (a.holdings || []).length ? fold('Editar o quitar', (a.holdings || []).map(hd => h('div', { class: 'mini' }, h('span', null, hd.name),
      h('span', { class: 'sug-b' }, btn('Invertido', async () => { const v = await textBox(`Total invertido en ${hd.name}`, centsToInput(hd.invested)); if (v === null) return; const x = parseAmount(v); if (x === null || x < 0) return toast('Monto inválido', 'bad'); hd.invested = x; commit('Guardado'); }, 'small'),
        btn('Quitar', async () => { if (!await confirmBox(`¿Quitar ${hd.name}?`)) return; a.holdings = a.holdings.filter(x => x !== hd); commit('Quitado'); }, 'small danger'))))) : null] };
};
// ---------- Color e ícono ----------
// En el formulario se ve solo lo elegido; las opciones viven en una hoja con su propio desplazamiento. Así da igual si son 50 o 600.
const COLOR_NAMES = ['Verde agua', 'Terracota', 'Naranja claro', 'Amarillo', 'Verde oliva', 'Azul', 'Rosa viejo', 'Morado', 'Rojo', 'Celeste', 'Verde', 'Lila', 'Rosa', 'Marrón', 'Verde azulado', 'Azul gris', 'Naranja', 'Verde claro'];
const colorName = c => COLOR_NAMES[PALETTE.findIndex(x => x.toLowerCase() === String(c).toLowerCase())] || 'Color propio';
const dot = c => colorize(h('span', { class: 'swatch mini-s' }), c);
function boxField(label, draw, open) { const el = h('button', { type: 'button', class: 'drop box', onclick: () => open(redraw) }); const redraw = () => { const [ic, t] = draw(); el.setAttribute('aria-label', `${label}: ${t}`); el.replaceChildren(ic, h('span', { class: 'dt' }, t), glyph('chevron-right', 2.2)); }; redraw(); el.redraw = redraw; return el; }
function colorField(get, set) {
  return boxField('Color', () => [dot(get()), colorName(get())], done => { const ov = sheet('Color', h('div', { class: 'swatches' }, PALETTE.map((c, i) => colorize(h('button', { type: 'button', class: 'swatch' + (get().toLowerCase() === c ? ' on' : ''), 'aria-label': COLOR_NAMES[i], 'aria-pressed': String(get() === c), onclick: () => { ov.close(); set(c); done(); } }), c)))); });
}
function iconField(get, set, color) {
  return boxField('Ícono', () => [tile(get(), color()), cap((ICONS_ES.find(x => x[0] === get())?.[1] || 'Ícono').split(' ')[0].replace(/_/g, ' '))], done => {
    const ov = sheet('Ícono', finder(ICONS_ES, x => x[1].replace(/_/g, ' '), ([k, w]) => h('button', { type: 'button', class: 'gpick' + (k === get() ? ' on' : ''), 'aria-label': cap(w.split(' ')[0].replace(/_/g, ' ')), 'aria-pressed': String(k === get()), onclick: () => { ov.close(); set(k); done(); } }, glyph(k)), { cls: 'glyphs', label: 'Buscar ícono: comida, taxi, salud', none: 'Ningún ícono con ese nombre.' }), { full: true }); colorize(ov, color()); });
}

// ================= Deudas =================
// Propósito: cuánto debo y cuánto me deben. El orden es siempre el mismo: total, con quién, sus deudas y las cuotas de cada una.
// Con quién es (persona, banco, caja, tarjeta) no cambia las reglas: cada deuda tiene las suyas. Solo aparece quien tiene algo pendiente;
// los demás están en Historial, y siguen saliendo al dividir un gasto o agregar una deuda.
const planPEN = (pl, v) => (planCur(pl) === 'USD' ? Math.round(v * usdRate(st)) : v);
const whoTile = (name, entity, cls = '') => (entity ? tile('landmark', '#4A7FB5', cls) : avatar(name));
VIEWS.debts = () => {
  const on = ui.debtTab ||= 'pay', { pay, receive, owe, owed } = debtSides(st), get = on === 'receive', list = get ? receive : pay.filter(x => x.amount || x.kind !== 'card' || !pay.some(y => y.amount));
  const open = x => () => (x.kind === 'card' ? go('account', { id: x.acc.id }) : x.kind === 'plan' ? go('plan', { id: x.plans[0].id }) : go('person', { name: x.name }));
  const sub = x => { const n = (x.debts?.length || 0) + x.plans.length; return x.next ? whenDue(x.next, get && x.kind !== 'card') : x.kind === 'card' ? (x.amount ? 'Sin pagos por vencer' : 'Sin deuda') : !x.amount ? 'Deudas por compensar' : plural(n, 'deuda', 'deudas'); };
  const row = x => h('button', { type: 'button', class: 'menu-i', onclick: open(x) }, x.kind === 'card' ? tile('credit-card', x.acc.color) : x.kind === 'plan' ? tile('calendar-clock', '#7A5C99') : whoTile(x.name, x.entity), mt(x.name, sub(x)), h('span', { class: 'num amt' }, money(x.amount)), chev());
  return { title: 'Deudas', action: pastDebts().length ? btn('Historial', () => go('people', {}), 'discreto') : null, body: [seg([['pay', 'Debo'], ['receive', 'Me deben']], on, k => { ui.debtTab = k; render(); }),
    panel(get ? 'Te deben' : 'Debes', money(get ? owed : owe), { tone: get ? 'entra' : 'sale' }),
    h('div', { class: 'par' }, addBtn('Agregar deuda', () => go('debtNew', { dir: on })), h('button', { type: 'button', class: 'btn agregar', onclick: () => go('plans', { tab: on }) }, glyph('calendar-clock'), h('span', null, 'Ver calendario'))),
    list.length ? [sec(get ? 'Quién te debe' : 'A quién le debes'), finder(list, x => x.name, row, { label: 'Buscar por nombre' })]
      : empty(get ? 'Nadie te debe' : 'Sin deudas', get ? 'Aquí aparece lo que te deben cuando divides un gasto o prestas dinero.' : 'Aquí aparecen tus deudas con personas, bancos y otras entidades, y tus tarjetas de crédito.')] };
};
// Todo lo que hay con alguien. Lo que se usa a veces (editar, mensaje, unir) va en el menú del encabezado.
VIEWS.person = (p) => {
  const same = x => norm(x) === norm(p.name), info = peopleList(st, { all: true }).find(x => same(x.name)), e = parties(st).find(x => same(x.name)), net = e?.net || 0, entity = info?.entity;
  const open = openDebtsOf(st, p.name).reverse(), done = st.debts.filter(d => same(d.person) && debtOpen(d) <= 0 && !(d.payments || []).some(x => x.consolidated)).sort((a, b) => b.date.localeCompare(a.date));
  const plans = st.plans.filter(pl => same(whoOf(pl)) && nextCuota(st, pl)), ended = st.plans.filter(pl => same(whoOf(pl)) && !nextCuota(st, pl));
  const msg = debtMessage(st, p.name), phone = phoneOf(st, p.name), on = p.tab || 'open', total = money(Math.abs(net));
  const row = d => {
    const o = debtOpen(d), mine = d.direction === 'owed_to_me', txn = d.txnId ? byId(st.txns, d.txnId) : null;
    return h('button', { type: 'button', class: 'debt tap', onclick: () => go('debt', { id: d.id }) },
      mt(d.note || (txn ? catOf(txn)?.name : '') || 'Sin descripción', [dayDate(d.date), o <= 0 ? 'pagada' : o !== d.amount ? 'con pagos parciales' : ''].filter(Boolean).join(' · ')),
      h('strong', { class: 'num amt ' + (o <= 0 ? 'muted' : mine ? 'pos' : 'neg') }, `${mine ? '+' : '−'}${money(o > 0 ? o : d.amount)}`), chev());
  };
  const find = l => finder(l, d => `${d.note || ''} ${d.date}`, row, { cls: 'card', label: 'Buscar deuda' }), none = t => h('p', { class: 'muted center' }, t);
  const lista = (pls, ds, vacio) => { const c = pls.filter(x => x.n > 1), u = pls.filter(x => x.n === 1); return [c.length ? [sec('En cuotas'), many(c, planBar, 'card')] : null, u.length || ds.length ? [sec('De un solo pago'), u.length ? many(u, planBar, 'card') : null, ds.length ? find(ds) : null] : null, pls.length || ds.length ? null : none(vacio)]; };
  const menu = () => pickSheet(p.name, [{ label: entity ? 'Editar nombre' : 'Editar nombre o celular', ic: tile('pencil', '#0E6E68', 'ci'), pick: () => go('personEdit', { name: p.name }) },
    msg && !entity ? { label: 'Ver mensaje de WhatsApp', ic: tile('message-circle', '#1E8A60', 'ci'), pick: () => sheet('Mensaje de WhatsApp', [h('pre', { class: 'msg' }, msg.text), h('p', { class: 'muted small' }, phone ? 'WhatsApp abre su chat con este mensaje escrito. Tú lo envías.' : 'WhatsApp se abre con este mensaje escrito. Tú eliges el chat y lo envías.')],
      { foot: btn('Copiar', async () => { try { await navigator.clipboard.writeText(msg.text); toast('Mensaje copiado'); } catch { toast('No se pudo copiar', 'bad'); } }, 'block') }) } : null,
    open.length > 1 ? { label: `Unir ${open.length} deudas en una`, ic: tile('tags', '#7A5C99', 'ci'), pick: async () => {
      if (!await confirmBox(`¿Unir las ${open.length} deudas de un pago con ${p.name} en una sola, "Deuda anterior", de ${money(Math.abs(msg.total))}? No mueve dinero.`)) return; conDeshacer('Deudas unidas', () => consolidatePerson(st, p.name, today())); } } : null].filter(Boolean));
  const pay = msg ? btn(msg.total ? 'Registrar pago' : 'Compensar deudas', () => go('personPay', { name: p.name }), 'primary block') : plans.length ? btn('Registrar pago', () => (plans.length === 1 ? go('edit', { plan: plans[0].id }) : pickSheet('Deuda', plans.map(x => ({ label: x.name, sub: money(nextCuota(st, x).amount), pick: () => go('edit', { plan: x.id }) })))), 'primary block') : null;
  return { title: p.name, action: headBtn('more', 'Más opciones', menu), body: [
    panel(net > 0 ? 'Te debe' : net < 0 ? 'Le debes' : 'Saldo', total, { tone: net > 0 ? 'entra' : net < 0 ? 'sale' : '' }), pay,
    h('div', { class: 'par' }, addBtn('Agregar deuda', () => go('debtNew', { person: p.name, dir: net > 0 ? 'receive' : 'pay' })), msg && !entity ? h('a', { class: 'btn agregar', href: `https://wa.me/${phone.slice(1)}?text=${encodeURIComponent(msg.text)}`, target: '_blank', rel: 'noopener noreferrer' }, glyph('message-circle'), h('span', null, 'WhatsApp')) : null),
    seg([['open', 'Pendientes'], ['done', 'Pagadas']], on, k => { p.tab = k; render(); }),
    on === 'open' ? lista(plans, open, 'Sin deudas pendientes.') : lista(ended, done, 'Sin deudas pagadas.')] };
};
// Libreta: todos, tengan deudas o no. Sin montos: eso se ve en Deudas.
// Historial: con quién ya no hay nada pendiente, y las compras en cuotas terminadas. Lo último primero. Aquí se llega también a editar a alguien sin deudas.
function pastDebts() {
  const open = new Set(parties(st).map(x => norm(x.name))), max = l => l.filter(Boolean).sort().at(-1) || '', paidAt = pl => max(Object.values(pl.paid || {}).map(c => c?.date));
  const who = peopleList(st, { entities: true }).filter(x => !open.has(norm(x.name))).map(x => { const k = norm(x.name); return { name: x.name, ic: whoTile(x.name, x.entity), last: max([...st.debts.filter(d => norm(d.person) === k).flatMap(d => (d.payments || []).map(y => y.date)), ...st.plans.filter(pl => norm(whoOf(pl) || '') === k).map(paidAt)]), open: () => go('person', { name: x.name, tab: 'done' }) }; });
  const buys = st.plans.filter(pl => !whoOf(pl) && !nextCuota(st, pl)).map(pl => ({ name: pl.name, of: pl.withKind === 'card' ? accName(pl.accountId) : '', ic: tile('calendar-clock', '#7A5C99'), last: paidAt(pl), open: () => go('plan', { id: pl.id, tab: 'done' }) }));
  return [...who, ...buys].sort((a, b) => b.last.localeCompare(a.last) || a.name.localeCompare(b.name, 'es'));
}
VIEWS.people = () => {
  const row = x => h('button', { type: 'button', class: 'menu-i', onclick: x.open }, x.ic, mt(x.name, [x.of, x.last ? `Último pago: ${dayDate(x.last)}` : 'Sin deudas registradas'].filter(Boolean).join(' · ')), chev()), list = pastDebts();
  return { title: 'Historial', body: [list.length ? finder(list, x => x.name, row, { label: 'Buscar por nombre' }) : empty('Sin historial', 'Aquí quedan las personas y entidades con las que ya no tienes deudas pendientes.')] };
};
function personForm(old, done, okText = 'Guardar', { kinds = ['person', 'entity'], onKind = null } = {}) {
  const phone0 = old ? phoneOf(st, old) : ''; let kind = (old && peopleList(st, { all: true }).find(x => norm(x.name) === norm(old))?.entity) ? 'entity' : 'person';
  const name = h('input', { type: 'text', value: old || '', maxlength: 40, placeholder: 'Ej: Ana', 'aria-label': 'Nombre', autocomplete: 'off', autocapitalize: 'words' });
  const phone = h('input', { type: 'tel', inputmode: 'tel', value: showPhone(phone0), maxlength: 24, placeholder: 'Ej: 987 654 321', autocomplete: 'off' });
  const kindBox = h('div'), phoneBox = field('Celular (opcional)', phone, 'Para abrir su chat de WhatsApp con el detalle escrito.'), hint = h('p', { class: 'hint' }, 'Entidad: banco, caja, financiera o empresa.');
  const drawKind = () => { kindBox.replaceChildren(...(kinds.length > 1 ? [seg([['person', 'Persona'], ['entity', 'Entidad'], ['card', 'Tarjeta']].filter(([k]) => kinds.includes(k)), kind, k => { if (k === 'card') return onKind(k); kind = k; drawKind(); }), hint] : [])); phoneBox.classList.toggle('hidden', kind === 'entity'); name.placeholder = kind === 'entity' ? 'Ej: Banco del barrio' : 'Ej: Ana'; };
  drawKind();
  const err = h('p', { class: 'err' });
  const ok = async () => {
    const n = name.value.replace(/\s+/g, ' ').trim(), ph = kind === 'entity' ? '' : parsePhone(phone.value); if (!n) return (err.textContent = 'Escribe el nombre.');
    if (looksLikeNumber(n)) return (err.textContent = 'Parece un número de cuenta o tarjeta. Usa solo un nombre.');
    if (ph === null) return (err.textContent = 'Revisa el celular: 9 cifras, o con + y el código de otro país.');
    const twin = norm(n) !== norm(old || '') && peopleList(st, { all: true }).find(x => norm(x.name) === norm(n));
    if (twin && old && !await confirmBox(`¿Juntar a ${old} con ${twin.name}? Sus deudas quedarán en una sola cuenta.`)) return;
    if (twin && !old && !twin.hidden && !ph && twin.entity === (kind === 'entity')) return done(twin.name);
    if (old && old !== n) { renamePerson(st, old, n); for (const x of ui.stack) if (x.params?.name && norm(x.params.name) === norm(old)) x.params.name = n; }
    done(rememberPerson(st, n, ph || (twin ? undefined : ''), kind));
  };
  phone.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
  return { name, body: [kindBox, field('Nombre', name), phoneBox, err, btn(okText, ok, 'primary block')] };
}
VIEWS.personEdit = (p) => {
  const f = personForm(p.name, () => { ui.stack.pop(); commit('Guardado'); }); const uses = peopleList(st, { all: true }).find(x => norm(x.name) === norm(p.name))?.uses;
  return { title: p.name, body: [f.body, btn(uses ? 'Quitar de la lista' : 'Borrar', async () => {
    if (!await confirmBox(uses ? `¿Quitar a ${p.name} de la lista? Sus deudas y su historial se quedan.` : `¿Borrar a ${p.name}?`)) return;
    forgetPerson(st, p.name); ui.stack = []; commit(uses ? 'Persona quitada' : 'Persona borrada'); }, 'link danger block')] };
};
// Hoja para elegir personas: a varias (dividir) o a una sola. Agregar va arriba y Aceptar queda fijo abajo.
function peopleSheet(chosen, onDone, { one = false, entities = false } = {}) {
  const on = new Map(chosen.filter(Boolean).map(n => [norm(n), n])); const box = h('div', { class: 'personas' }), foot = h('div');
  const ov = sheet(one ? 'Persona' : 'Dividir con', box, { full: true, write: true, foot: one ? null : foot });
  const finish = () => { ov.close(); onDone([...on.values()]); };
  const list = () => { const l = peopleList(st, { entities }); for (const [k, n] of on) if (!l.some(x => norm(x.name) === k)) l.push({ name: n }); return l; };
  const make = () => { foot.replaceChildren(); const f = personForm('', n => { save(); if (one) on.clear(); on.set(norm(n), n); one ? finish() : draw(); }, 'Agregar', { kinds: entities ? ['person', 'entity'] : ['person'] }); box.replaceChildren(...f.body, list().length ? btn('Volver a la lista', draw, 'link block') : ''); f.name.focus(); };
  const count = () => foot.replaceChildren(btn(on.size ? `Aceptar (${on.size})` : 'Aceptar', finish, 'primary block'));
  const row = x => { const k = norm(x.name); const el = h('button', { type: 'button', role: one ? 'radio' : 'checkbox', onclick: () => { if (one) { on.clear(); on.set(k, x.name); return finish(); } on.has(k) ? on.delete(k) : on.set(k, x.name); paint(); count(); } }, avatar(x.name), h('span', null, x.name), glyph('check', 2.6)); const paint = () => { el.className = 'pick' + (on.has(k) ? ' on' : ''); el.setAttribute('aria-checked', String(on.has(k))); }; paint(); return el; };
  const draw = () => { const l = list(); if (!l.length) return make(); if (!one) count(); box.replaceChildren(addBtn('Nueva persona', make), ...finder(l, x => x.name, row, { cls: 'picks', label: 'Buscar persona' }).filter(Boolean)); };
  draw(); return ov;
}
// Campo para elegir a una persona en un formulario
function personField(current, onPick) {
  const el = h('button', { type: 'button', class: 'drop box' }); const draw = n => { el.classList.toggle('unset', !n); el.setAttribute('aria-label', `Persona: ${n || 'elegir'}`); el.replaceChildren(n ? avatar(n) : tile('users', null, 'neutral'), h('span', { class: 'dt' }, n || 'Elige a la persona'), glyph('chevron-right', 2.2)); };
  el.addEventListener('click', () => peopleSheet([current], ([n]) => { current = n; draw(n); onPick(n); }, { one: true })); draw(current); return el;
}
// Un dato que se elige en una hoja, dentro de un formulario: su dibujo, lo elegido y una flecha
const caja = (label, ic, text, onclick, unset = false) => h('button', { type: 'button', class: 'drop box' + (unset ? ' unset' : ''), 'aria-label': `${label}: ${unset ? 'elegir' : text}`, onclick }, ic, h('span', { class: 'dt' }, text), glyph('chevron-right', 2.2));
// Lo que cambia deudas se puede deshacer, mientras no haya otro cambio después
function conDeshacer(msg, hacer) {
  const antes = structuredClone({ txns: st.txns, debts: st.debts, plans: st.plans, people: st.people }), r = hacer(); save(); const h1 = huella(); render();
  toast(msg, '', () => { if (!st || huella() !== h1) return toast('Ya hay otro cambio después. Corrígelo desde la deuda.', 'bad'); Object.assign(st, antes); commit('Registro deshecho'); }); return r;
}
const cierraDeuda = d => { const o = debtOpen(d), t = d.txnId && byId(st.txns, d.txnId), regala = d.direction === 'owed_to_me' && t?.split, fin = f => conDeshacer('Deuda cerrada', f); // lo que nadie te va a devolver de un gasto dividido lo pagaste tú
  const sin = () => fin(() => (d.payments ||= []).push({ date: today(), amount: o, forgiven: true }));
  if (regala) return pickSheet('Cerrar deuda', [{ label: 'No lo pagará', sub: 'Pasa a ser gasto tuyo', pick: () => fin(() => { forgiveSplit(st, d); if (!st.debts.includes(d)) ui.stack.pop(); }) }, { label: 'Ya lo pagó', sub: 'Tus saldos no cambian', pick: sin }]);
  dialog(`¿Cerrar la deuda sin registrar un pago? Quedan ${money(o)}. Tus saldos no cambian.`, { ok: 'Cerrar deuda' }).then(si => si && sin()); };

// Pagar o cobrar: la misma pantalla para toda la cuenta con alguien o para una sola deuda. Qué se paga se elige arriba; una cuota se registra en Registrar.
VIEWS.personPay = (p) => {
  const msg = debtMessage(st, p.name), d0 = p.debt && byId(st.debts, p.debt), get = p.get ??= d0 ? d0.direction === 'owed_to_me' : msg ? msg.total >= 0 : false, zero = !p.debt && msg && !msg.total;
  const l = destinos(st, { type: get ? 'got' : 'gave', person: p.name }), F = p._f ||= { what: p.debt ? `d:${p.debt}` : '', amt: null, acc: (penAccs().find(a => a.id === lastAccount()) || penAccs()[0])?.id, date: today() };
  const o = l.find(x => x.id === F.what) || l[0]; if (!o && !zero) { setTimeout(back); return { title: '', body: [] }; }
  const open = zero ? 0 : o.open; if (F.amt === null) F.amt = centsToInput(open); const err = h('p', { class: 'err' }), efecto = h('p', { class: 'muted small dos', 'aria-live': 'polite' }), quedan = h('small', { class: 'hint' });
  const all = zero || o.id === 'todo'; // lo que parte de este pago es gasto tuyo: lo que debías con una categoría
  const calc = () => { const a = zero ? 0 : parseAmount(F.amt) || 0, otras = all ? openDebtsOf(st, p.name).filter(d => (d.direction === 'owed_to_me') !== get) : [], suyo = otras.reduce((s, d) => s + debtOpen(d), 0); let left = get && !zero ? suyo : a + (all ? suyo : 0), gasto = 0;
    for (const d of all ? openDebtsOf(st, p.name).filter(x => x.direction !== 'owed_to_me') : o.d && !get ? [o.d] : []) { const x = Math.min(debtOpen(d), left); left -= x; if (byId(st.categories, d.categoryId)) gasto += x; }
    efecto.textContent = [gasto ? `${money(gasto)} cuenta como gasto tuyo.` : get || zero ? 'No cuenta como ingreso.' : 'No cuenta como gasto.', otras.length && !zero ? `Descuenta ${money(suyo)} que ${get ? 'le debes' : 'te debe'}.` : ''].filter(Boolean).join(' ');
    quedan.textContent = !zero && a > 0 && a < open ? `Pago parcial: quedan ${money(open - a)}.` : ''; };
  const que = l.length > 1 ? caja('Deuda', tile(o?.pl ? 'calendar-clock' : 'handshake', null, 'neutral'), o.label, () => pickSheet('Deuda', l.map(x => ({ label: x.label, sub: money(x.open), on: x.id === o.id, pick: () => { if (x.pl) { ui.stack.pop(); return go('edit', { plan: x.pl.id }); } F.what = x.id; F.amt = null; render(); } })))) : o ? h('p', { class: 'fijo-d' }, o.label) : null;
  const amt = h('input', { inputmode: 'decimal', value: F.amt, 'aria-label': 'Monto', oninput: e => { F.amt = e.target.value; calc(); } }); calc();
  return { title: zero ? 'Compensar deudas' : get ? `Pago de ${p.name}` : `Pago a ${p.name}`, body: [
    zero ? h('p', { class: 'muted' }, 'Lo que te debe y lo que le debes suman lo mismo. Se cancelan sin mover dinero.') : [field('Deuda', que), h('label', { class: 'field' }, h('span', { class: 'lbl' }, 'Monto'), amt, quedan), field(get ? 'Entró a' : 'Salió de', select(penAccs().map(a => [a.id, a.name]), F.acc, v => { F.acc = v; }))],
    field('Fecha', caja('Fecha', tile('calendar-check', null, 'neutral'), dayLabel(F.date), () => dateSheet(F.date, v => { F.date = v; render(); }))), efecto, err,
    btn(zero ? 'Compensar deudas' : 'Registrar pago', () => {
      const a = zero ? 0 : parseAmount(F.amt); if (!zero && !(a > 0)) return (err.textContent = 'Escribe un monto válido.'); if (a > open) return (err.textContent = `Lo pendiente es ${money(open)}.`); if (!okAcc(F.acc)) return (err.textContent = 'Elige una cuenta.');
      conDeshacer(zero ? 'Deudas compensadas' : a === open ? 'Pago registrado: deuda pagada' : `Pago registrado: quedan ${money(open - a)}`, () => { all ? settlePerson(st, p.name, get ? a : -a, F.acc, F.date) : payDebt(st, o.d, { amount: a, accountId: F.acc, date: F.date }); if (!zero) st.settings.lastAccountId = F.acc; ui.stack.pop(); });
    }, 'primary block')] };
};
// Una deuda de un solo pago: cuánto falta, de dónde viene y sus pagos. Se ve igual que una en cuotas (VIEWS.plan): Editar arriba, y pagar es lo principal.
VIEWS.debt = (p) => {
  const d = byId(st.debts, p.id); if (!d) { setTimeout(back); return { title: '', body: [] }; }
  const o = debtOpen(d), get = d.direction === 'owed_to_me', cat = byId(st.categories, d.categoryId), t = d.txnId && byId(st.txns, d.txnId), pays = d.payments || [];
  const quita = async x => { if (!await confirmBox('¿Quitar este cierre? La deuda vuelve a estar pendiente.')) return; d.payments = d.payments.filter(y => y !== x); commit('Deuda pendiente'); };
  const pago = x => { const m = x.txnId && byId(st.txns, x.txnId); return h('button', { type: 'button', class: 'debt tap', onclick: () => (m ? go('edit', { id: m.id }) : quita(x)) }, mt(m ? accName(m.accountId) : x.consolidated ? 'Unida a otra deuda' : 'Cerrada sin registrar un pago', dayDate(x.date)), h('strong', { class: 'num amt' }, money(x.amount)), chev()); };
  return { title: debtName(st, d), action: o > 0 ? headBtn('edit', 'Editar', () => go('debtNew', { debt: d.id })) : null, body: [
    panel(o > 0 ? (get ? 'Te debe' : 'Le debes') : 'Pagada', money(o > 0 ? o : d.amount), { tone: get ? 'entra' : 'sale' }), o > 0 ? btn('Registrar pago', () => go('personPay', { name: d.person, debt: d.id }), 'primary block') : null,
    h('p', { class: 'muted small' }, `${d.person} · ${dayDate(d.date)}${o > 0 && o !== d.amount ? ` · era ${money(d.amount)}` : ''}. ${get ? 'No cuenta como ingreso.' : cat ? `Cuenta como gasto en ${cat.name} cuando la pagas.` : 'No cuenta como gasto.'}`),
    t ? [sec(t.split ? 'Gasto dividido' : 'Movimiento del préstamo'), h('div', { class: 'card lista' }, txRow(t))] : null,
    sec('Pagos'), pays.length ? h('div', { class: 'card' }, pays.map(pago)) : h('p', { class: 'muted center' }, 'Sin pagos todavía.'), o > 0 ? btn('Cerrar sin registrar un pago', () => cierraDeuda(d), 'link block') : null] };
};
// Un solo formulario para cualquier deuda, en los dos sentidos. Pregunta lo que pasó, en este orden: con quién, cuánto, qué fue, y sus reglas (casi siempre un pago sin intereses, por eso van en una línea).
// Qué fue decide lo demás. Un gasto tuyo: pide categoría y cuenta como gasto al pagarlo. Dinero prestado: pide la cuenta donde entró y no es gasto ni ingreso. Lo que prestas sale de una cuenta.
// También edita una deuda en cuotas (p.id) y una de un pago (p.debt). Las de un pago sin intereses van a st.debts; las demás, a st.plans.
VIEWS.debtNew = (p) => {
  const pl = p.id ? byId(st.plans, p.id) : null, d = p.debt ? byId(st.debts, p.debt) : null; if ((p.id && !pl) || (p.debt && !d)) { setTimeout(back); return { title: '', body: [] }; } const old = pl || d, tx = d?.txnId && byId(st.txns, d.txnId), prest = tx && (tx.type === 'lend' || tx.type === 'borrow'), pagos = (d?.payments || []).length, pagado = pagos ? d.amount - debtOpen(d) : 0;
  const isEnt = n => !!peopleList(st, { all: true }).find(x => norm(x.name) === norm(n))?.entity, sum = pl && planTotal(pl), loan0 = pl && isLoan(pl), cost0 = loan0 && loanCost(pl) > 0, usual = (penAccs().find(a => a.id === lastAccount()) || penAccs()[0])?.id || '';
  const F = p._f ||= pl ? { dir: pl.dir === 'receive' ? 'receive' : 'pay', who: whoOf(pl), card: pl.withKind === 'card' ? pl.accountId : '', amt: centsToInput(loan0 ? pl.principal : sum), note: pl.name, why: pl.dir === 'receive' || pl.counts === 'interest' ? 'dinero' : 'gasto', date: today(), many: pl.n > 1, int: cost0, n: String(pl.n), per: cost0 && pl.n > 1 ? centsToInput(pl.per) : '', tea: '', total: cost0 && pl.n === 1 ? centsToInput(pl.per) : '', before: '', first: cuotaDate(st, pl, 0), catId: pl.categoryId || '', acc: '' }
    : { dir: d ? (d.direction === 'owed_to_me' ? 'receive' : 'pay') : p.dir === 'receive' ? 'receive' : 'pay', who: d?.person || p.person || '', card: '', amt: d ? centsToInput(d.amount) : p.amt || '', note: d ? d.note || '' : p.note || '', why: d ? (d.categoryId ? 'gasto' : 'dinero') : p.why || '', date: d?.date || p.date || today(), many: false, int: false, n: '', per: '', tea: '', total: '', before: '', first: '', catId: d?.categoryId || p.catId || '', acc: d ? (prest ? tx.accountId : '') : usual };
  const card1 = byId(st.accounts, F.card), many2 = F.many || !!card1, get = F.dir === 'receive', why = get ? 'dinero' : card1 ? 'gasto' : F.why || (F.who && isEnt(F.who) ? 'dinero' : 'gasto'), dinero = why === 'dinero', plan = many2 || F.int, kind = get ? 'income' : 'expense';
  if (F.catId && byId(st.categories, F.catId)?.type !== kind) F.catId = ''; if (get && F.int && !F.catId) F.catId = activeCats('income').find(c => /otros/i.test(c.name))?.id || '';
  const inp = (k, a) => h('input', { type: 'text', value: F[k], oninput: e => { F[k] = e.target.value; }, ...a }), err = h('p', { class: 'err' });
  const c = byId(st.categories, F.catId), catEl = () => caja('Categoría', c ? tile(catGlyph(c), c.color) : tile('tag', null, 'neutral'), c?.name || 'Elige una categoría', () => catSheet(kind, F.catId, id => { F.catId = id; render(); }), !c);
  const who = caja('Con quién', card1 ? tile('credit-card', card1.color) : F.who ? whoTile(F.who, isEnt(F.who)) : tile('users', null, 'neutral'), card1?.name || F.who || 'Elige a la persona o entidad', () => whoSheet(!get, F, () => { if (F.card) F.many = true; render(); }), !F.who && !card1);
  const forma = () => { const x = leeForma(F, many2), ok = x.per > 0 && x.i !== null, n = many2 && !F.int && x.N > 1 ? plural(x.N, 'cuota', 'cuotas') : ''; return caja('Forma de pago', tile('calendar-clock', null, 'neutral'), !plan ? 'Un solo pago, sin intereses' : ok ? (many2 ? `${plural(x.N, 'cuota', 'cuotas')} de ${money(x.per, { cur: card1 ? curOf(card1.id) : 'PEN' })}` : `Un solo pago de ${money(x.per)}`) : n || 'Número de cuotas', () => formaSheet(F, { card1, get, dinero, pl }, render), plan && !ok && !n); };
  let formaEl = forma(); const amt = inp('amt', { inputmode: 'decimal', placeholder: '0.00', 'aria-label': 'Monto', oninput: e => { F.amt = e.target.value; const n = forma(); formaEl.replaceWith(n); formaEl = n; } });
  const into = select([['', 'Ninguna'], ...penAccs().map(a => [a.id, nombreCuenta(a)])], F.acc, v => { F.acc = v; render(); }), fija = tx?.split; // la parte de alguien en un gasto dividido se cambia en ese gasto
  const keep = more => () => { const name = F.note.replace(/\s+/g, ' ').trim(), x = leeForma(F, many2), k = pl ? 0 : parseInt(F.before || '0', 10), say = t => { err.textContent = t; };
    if (!card1 && !F.who) return say('Elige a la persona o entidad.'); if (!(x.T > 0)) return say('Escribe el monto.'); if (d && x.T < pagado) return say(`Ya hay ${money(pagado)} en pagos: el monto no puede ser menor.`); if (!dinero && !F.catId) return say('Elige una categoría.'); if (plan && !name) return say('Escribe una descripción.');
    const mal = plan && revisaForma(F, x, many2, k); if (mal) return say(mal); if (plan && F.int && !F.catId) return say('Elige la categoría de los intereses en Forma de pago.');
    const person = card1 ? undefined : rememberPerson(st, F.who), now = new Date().toISOString(), acc = dinero && !card1 ? F.acc : '', move = note => (acc ? addTxn(st, { type: get ? 'lend' : 'borrow', amount: x.T, date: F.date, accountId: acc, note: note || 'Préstamo', person, source: 'prestamo' }).id : undefined); let made;
    const clean = o => { for (const q of Object.keys(o)) if (o[q] === undefined || o[q] === '') delete o[q]; return o; };
    if (d) { // el movimiento del préstamo cambia junto con su deuda
      if (prest && !acc) { st.txns = st.txns.filter(t => t !== tx); d.txnId = undefined; } else if (prest) Object.assign(tx, { amount: x.T, date: F.date, accountId: acc, person, note: name || 'Préstamo', updatedAt: now }); else if (acc && !tx) d.txnId = move(name);
      Object.assign(d, { person, amount: x.T, date: F.date, note: name || undefined, categoryId: dinero ? undefined : F.catId }); clean(d);
    } else if (!plan) st.debts.push(clean({ id: uid(), person, direction: get ? 'owed_to_me' : 'i_owe', amount: x.T, date: F.date, categoryId: dinero ? undefined : F.catId, txnId: move(name), payments: [], createdAt: now, note: name || undefined }));
    else { const withKind = card1 ? 'card' : F.int || (dinero && !get) ? 'loan' : 'person', loan = withKind === 'loan';
      const data = { name: name.slice(0, 60), dir: F.dir, withKind, n: x.N, per: x.per, lastPer: x.lastPer, firstDate: planFirst(card1, F.first), categoryId: !dinero || F.int ? F.catId : undefined, person, lender: undefined, accountId: card1?.id, principal: loan ? x.T : undefined, counts: !loan ? undefined : dinero ? 'interest' : 'all' };
      if (pl) { Object.assign(pl, data); for (const i of Object.keys(pl.paid || {})) if (+i >= x.N) delete pl.paid[i]; clean(pl); }
      else st.plans.push(made = clean({ id: uid(), ...data, txnId: move(name), paid: Object.fromEntries(Array.from({ length: k }, (_, i) => [i, { before: true }])), createdAt: now })); }
    if (acc && !old) st.settings.lastAccountId = acc; save(); toast(old ? 'Cambios guardados' : acc ? `Deuda guardada: ${get ? 'salen' : 'entran'} ${money(x.T)} ${get ? 'de' : 'a'} ${accName(acc)}` : 'Deuda guardada');
    if (more) { p._f = { ...F, amt: '', note: '', many: false, int: false, n: '', per: '', tea: '', total: '', before: '', first: '', card: '' }; return render(); } if (!old) ui.debtTab = F.dir; ui.stack.pop(); made ? go('plan', { id: made.id }) : render(); };
  const borra = async () => { if (pl) return dropPlan(pl); if (pagos) return (err.textContent = 'Tiene pagos registrados. Bórralos primero, desde la deuda.'); if (!await confirmBox(fija ? `¿Borrar la deuda? ${money(d.amount)} pasa a ser gasto tuyo.` : prest ? `¿Borrar la deuda? También se borra su movimiento en ${accName(tx.accountId)}.` : '¿Borrar la deuda? Tus saldos no cambian.')) return; ui.stack.splice(-2); conDeshacer('Deuda borrada', () => (fija ? forgiveSplit(st, d) : prest ? removeTxns(st, [tx]) : (st.debts = st.debts.filter(x => x !== d)))); };
  const kinds = p.reg ? segTipos('deuda', k => { if (k === 'deuda') return; ui.stack.pop(); go('edit', { type: k, _de: { amount: F.amt, note: F.note, date: F.date } }); }) : null;
  return { solo: !!p.reg, title: old ? 'Editar deuda' : p.reg ? 'Registrar' : 'Nueva deuda', action: p.reg ? claudeBtn('registrar') : null, body: [kinds, old ? null : seg([['pay', 'Debo'], ['receive', 'Me deben']], F.dir, k => { F.dir = k; if (k === 'receive') { F.card = ''; } render(); }),
    fija || pagos ? h('p', { class: 'fijo-d' }, `${get ? 'Te debe' : 'Le debes a'} ${F.who}`) : field(get ? 'Quién te debe' : 'A quién le debes', who),
    fija ? h('p', { class: 'fijo-d' }, `${money(d.amount)}: es su parte de un gasto dividido.`) : field(card1 ? 'Precio total' : 'Monto', amt), fija && !pagos ? btn('Abrir el gasto para cambiar el monto', () => go('edit', { id: tx.id }), 'link block') : null,
    get || card1 || pl || pagos ? null : field('Motivo', seg([['gasto', 'Un gasto mío'], ['dinero', 'Dinero prestado']], why, k => { F.why = k; render(); })),
    fija || pagos ? null : !dinero ? field('Categoría', catEl(), many2 ? 'Cada cuota cuenta como gasto cuando la pagas.' : 'Cuenta como gasto cuando la pagas.')
      : pl ? null : field(get ? 'Salió de' : 'Entró a', into, F.acc ? `${get ? 'Se resta de' : 'Se suma a'} esa cuenta. No es ${get ? 'gasto' : 'ingreso'}.` : get ? 'Tus saldos no cambian. Si ya registraste el gasto, ábrelo y toca Dividir.' : 'Tus saldos no cambian.'),
    field(plan ? 'Descripción' : 'Descripción (opcional)', inp('note', { maxlength: 140, placeholder: 'Ej: préstamo, laptop, taxi' })),
    pl || fija ? null : field('Fecha', caja('Fecha', tile('calendar-check', null, 'neutral'), dayLabel(F.date), () => dateSheet(F.date, v => { F.date = v; render(); }))), d ? null : field('Forma de pago', formaEl), err,
    btn('Guardar', keep(false), 'primary block'), old ? btn('Borrar deuda', borra, 'link danger block') : p.reg ? null : btn('Guardar y agregar otra', keep(true), 'link block')] };
};
// El monto de cada cuota y, si hay intereses, cuánto cuestan. Todo sale de aquí
function leeForma(F, many) {
  const T = parseAmount(F.amt), N = many ? parseInt(F.n, 10) : 1, tea = Number(String(F.tea).replace('%', '').replace(',', '.')) / 100; if (!(T > 0 && N >= 1 && N <= 600)) return { T, N };
  if (!F.int) return { T, N, ...splitTotal(T, N), cost: 0 }; const per = many ? parseAmount(F.per) || (tea > 0 ? loanPer(T, tea, N) : 0) : parseAmount(F.total); return { T, N, per: per || 0, cost: per ? per * N - T : 0, i: per ? loanRate(T, per, N) : undefined };
}
function revisaForma(F, x, many, k) {
  if (many && !(x.N >= 1 && x.N <= 600)) return 'Escribe entre 1 y 600 cuotas.'; if (F.int && x.T > 0 && !(x.per > 0)) return many ? 'Escribe la cuota o la TEA.' : 'Escribe el total por pagar.'; if (F.int && x.i === null) return `Con ese monto se pagarían ${money(x.per * x.N)}, menos que lo prestado.`;
  if (x.T > 0 && !(x.per > 0)) return 'El monto no alcanza para tantas cuotas.'; if (!validIso(F.first)) return 'Revisa la fecha.'; if (!(k >= 0 && k <= x.N)) return 'Revisa las cuotas ya pagadas.'; return '';
}
// Cómo se paga una deuda. Una hoja aparte, igual que Compra en cuotas: casi siempre es un solo pago sin intereses y no hace falta abrirla
function formaSheet(F, { card1, get, dinero, pl }, done) {
  const G = { ...F, many: F.many || !!card1, first: F.first || firstCuotaDate(card1, F.date) }, box = h('div'), out = h('p', { class: 'muted small dos', 'aria-live': 'polite' }), err = h('p', { class: 'err' }), kind = get ? 'income' : 'expense';
  if (get && !G.catId) G.catId = activeCats('income').find(c => /otros/i.test(c.name))?.id || '';
  const calc = () => { const x = leeForma(G, G.many); out.textContent = !(x.per > 0) || x.i === null ? '' : [G.many ? `${plural(x.N, 'cuota', 'cuotas')} de ${money(x.per, { cur: card1 ? curOf(card1.id) : 'PEN' })}.` : '', G.int ? `Intereses: ${money(x.cost)}${G.many ? ` (tasa anual estimada: ${(yearly(x.i) * 100).toFixed(1)}%)` : ''}.` : ''].filter(Boolean).join(' '); };
  const inp = (k, a) => h('input', { type: 'text', value: G[k], ...a, oninput: e => { G[k] = e.target.value; calc(); } }), yesno = (k, a, b) => seg([[false, a], [true, b]], G[k], v => { G[k] = v; draw(); });
  const draw = () => { const c = byId(st.categories, G.catId); err.textContent = ''; calc(); box.replaceChildren(...[card1 ? null : yesno('many', 'Un solo pago', 'En cuotas'), yesno('int', 'Sin intereses', 'Con intereses'),
    G.many ? h('div', { class: 'row gap' }, field('Número de cuotas', inp('n', { inputmode: 'numeric', placeholder: 'Ej: 12' })), pl ? null : field('Cuotas ya pagadas', inp('before', { inputmode: 'numeric', placeholder: '0' }))) : null,
    G.int ? (G.many ? h('div', { class: 'row gap' }, field('Monto de cada cuota', inp('per', { inputmode: 'decimal', placeholder: '0.00' })), field('o TEA (%)', inp('tea', { inputmode: 'decimal', placeholder: 'Ej: 25' }))) : field('Total por pagar', inp('total', { inputmode: 'decimal', placeholder: '0.00' }))) : null,
    G.many || G.int ? field(G.many ? 'Fecha de la primera cuota' : 'Fecha de pago', inp('first', { type: 'date' })) : null,
    G.int && dinero ? field('Categoría de los intereses', caja('Categoría de los intereses', c ? tile(catGlyph(c), c.color) : tile('tag', null, 'neutral'), c?.name || 'Elige una categoría', () => catSheet(kind, G.catId, id => { G.catId = id; draw(); }), !c), get ? 'Solo los intereses cuentan como ingreso.' : 'Solo los intereses cuentan como gasto.') : null, G.many || G.int ? out : null].filter(Boolean)); };
  draw(); const ov = sheet('Forma de pago', box, { full: true, write: true, foot: [err, btn('Aceptar', () => { if (G.many || G.int) { const mal = revisaForma(G, leeForma(G, G.many), G.many, parseInt(G.before || '0', 10)); if (mal) return (err.textContent = mal); if (G.int && dinero && !byId(st.categories, G.catId)) return (err.textContent = 'Elige la categoría de los intereses.'); } ov.close(); Object.assign(F, G); done(); }, 'primary block')] });
}
// Con quién es la deuda: tus tarjetas (solo si debes), personas y entidades. Agregar va arriba.
function whoSheet(cards, F, done) {
  const box = h('div', { class: 'personas' }), ov = sheet(cards ? 'A quién le debes' : 'Quién te debe', box, { full: true, write: true }); const set = (who, card = '') => { Object.assign(F, { who, card }); ov.close(); done(); };
  const list = () => [...(cards ? st.accounts.filter(a => a.kind === 'credit' && !a.archived).map(a => ({ name: a.name, ic: tile('credit-card', a.color), on: F.card === a.id, pick: () => set('', a.id) })) : []), ...peopleList(st, { entities: true }).map(x => ({ name: x.name, ic: whoTile(x.name, x.entity), on: !F.card && norm(F.who) === norm(x.name), pick: () => set(x.name) }))];
  const make = () => { const f = personForm('', n => { save(); set(n); }, 'Agregar', { kinds: cards ? ['person', 'entity', 'card'] : ['person', 'entity'], onKind: () => { ov.close(); go('accountEdit', { kind: 'credit' }); } }); box.replaceChildren(...f.body, list().length ? btn('Volver a la lista', draw, 'link block') : ''); f.name.focus(); };
  const row = x => h('button', { type: 'button', role: 'radio', 'aria-checked': String(x.on), class: 'pick' + (x.on ? ' on' : ''), onclick: x.pick }, x.ic, h('span', null, x.name), glyph('check', 2.6));
  const draw = () => { const l = list(); if (!l.length) return make(); box.replaceChildren(addBtn(cards ? 'Agregar persona, entidad o tarjeta' : 'Agregar persona o entidad', make), ...finder(l, x => x.name, row, { cls: 'picks', label: 'Buscar por nombre' }).filter(Boolean)); }; draw();
}
VIEWS.splitwise = (p) => {
  const r = p._r;
  const body = [h('p', { class: 'muted' }, 'En splitwise.com abre el amigo o grupo, toca "Exportar como hoja de cálculo" y guarda el archivo en tu teléfono. Se importa solo el saldo final con cada persona, no cada gasto.'),
    btn(r ? 'Elegir otro archivo' : 'Elegir archivo de Splitwise', async () => {
      const f = await readFile('.csv,text/csv,text/plain'); if (!f) return;
      try { const x = parseSplitwise(f.text); x.file = f.name.replace(/\.csv$/i, ''); x.me = x.people.find(n => norm(n) === norm(st.settings.splitwiseName || '')) || ''; p._r = x; render(); }
      catch (e) { toast(e.message, 'bad'); }
    }, r ? 'block' : 'primary block')];
  if (r) {
    const others = r.people.filter(n => n !== r.me);
    const myBal = r.bal[r.me] || 0;
    const groupName = h('input', { type: 'text', value: r.file });
    const foreign = r.currencies.filter(c => c !== 'PEN');
    body.push(card(h('h2', null, `${r.count} movimientos en el archivo`),
      field('Tu nombre en Splitwise', select([['', 'Elige tu nombre'], ...r.people.map(n => [n, n])], r.me, v => { r.me = v; render(); })),
      !r.me ? null : [
      others.length === 1 ? h('p', null, myBal > 0 ? `${others[0]} te debe ${money(myBal)}.` : myBal < 0 ? `Le debes ${money(-myBal)} a ${others[0]}.` : `Sin deudas con ${others[0]}.`)
        : [h('p', null, `Es un grupo de ${r.people.length}. Tu saldo en el grupo: ${myBal >= 0 ? 'te deben' : 'debes'} ${money(Math.abs(myBal))}. Splitwise no dice exactamente quién, así que se guarda con el nombre del grupo.`), field('Nombre', groupName)],
      foreign.length ? h('p', { class: 'warn-t small' }, `Hay montos en ${foreign.join(', ')}; se registrarán como soles.`) : null,
      myBal !== 0 ? btn('Registrar este saldo', async () => {
        const person = others.length === 1 ? others[0] : groupName.value.trim(); if (!person) return toast('Escribe un nombre', 'bad');
        if (openDebtsOf(st, person).some(d => d.note === 'Saldo de Splitwise') && !await confirmBox(`Ya hay un "Saldo de Splitwise" con ${person}. ¿Agregar otro?`)) return;
        st.settings.splitwiseName = r.me;
        st.debts.push({ id: uid(), person: rememberPerson(st, person), direction: myBal > 0 ? 'owed_to_me' : 'i_owe', amount: Math.abs(myBal), date: r.last || today(), note: 'Saldo de Splitwise', payments: [], createdAt: new Date().toISOString() });
        delete p._r; ui.stack.pop(); commit('Saldo de Splitwise registrado');
      }, 'primary block') : null]));
  }
  return { title: 'Importar de Splitwise', body };
};

// ================= Cuotas =================
function goalBar(x) {
  const bar = h('div', { class: 'bar' }, h('div', { class: 'fill' })); bar.firstChild.style.width = Math.round(x.pct * 100) + '%';
  return h('button', { type: 'button', class: 'budget rowbtn col', onclick: () => go('goal', { id: x.g.id }) },
    h('div', { class: 'budget-h' }, h('span', { class: 'lbl-i' }, tile('piggy-bank', '#D16D8C', 'sm'), h('span', { class: 'l1' }, x.g.name)), h('span', null, money(x.done ? x.saved : x.left, { short: true }))), bar,
    h('small', { class: x.done ? 'pos' : 'muted' }, x.done ? 'Meta cumplida' : 'Por ahorrar'));
}
// Cabecera de un detalle con avance: el número que importa, la barra y una línea.
function progressHead(label, amount, pct, note) {
  const bar = h('div', { class: 'bar big' }, h('div', { class: 'fill' })); bar.firstChild.style.width = Math.round(Math.min(1, Math.max(0, pct)) * 100) + '%';
  return h('div', { class: 'sumup prog' }, h('small', null, label), h('strong', null, amount), bar, h('small', null, note));
}
// Una deuda en cuotas en una lista: qué es, cuánto falta y cuándo toca. La barra dice cuánto va pagado.
function planBar(pl) {
  const paid = planPaidCount(pl), next = nextCuota(st, pl), get = pl.dir === 'receive', late = next && next.date < today(); const bar = h('div', { class: 'bar' }, h('div', { class: 'fill' })); bar.firstChild.style.width = Math.round(paid / pl.n * 100) + '%';
  return h('button', { type: 'button', class: 'budget rowbtn col', onclick: () => go('plan', { id: pl.id }) },
    h('div', { class: 'budget-h' }, h('span', { class: 'lbl-i' }, tile('calendar-clock', get ? '#1E8A60' : '#7A5C99', 'sm'), h('span', { class: 'l1' }, pl.name)), h('span', { class: get ? 'pos' : '' }, money(next ? planLeft(pl) : planTotal(pl), { cur: planCur(pl) }))), pl.n > 1 ? bar : null,
    h('small', { class: late ? 'neg' : 'muted' }, !next ? (get ? 'Cobrada' : 'Pagada') : pl.n === 1 ? whenDue(next.date, get) : `${cuotaTxt(pl, next.i)} · ${late ? 'venció el' : 'vence el'} ${dayDate(next.date)}`));
}
async function dropPlan(pl) { if (!await confirmBox(`¿Borrar ${pl.name}? Los pagos ya registrados se quedan en tus movimientos.`)) return; st.plans = st.plans.filter(x => x !== pl); ui.stack = ui.stack.filter(x => x.params?.id !== pl.id); commit('Borrado'); }
// Una deuda en cuotas: cuánto falta, la cuota que toca y el resto. Los intereses y el capital de cada cuota, en un bloque cerrado.
VIEWS.plan = (p) => {
  const pl = byId(st.plans, p.id); if (!pl) { setTimeout(back); return { title: '', body: [] }; }
  const cs = planCuotas(st, pl), next = cs.find(c => !c.paid), paid = planPaidCount(pl), loan = isLoan(pl), cost = loan ? loanCost(pl) : 0, get = pl.dir === 'receive', who = whoOf(pl) || (pl.withKind === 'card' ? accName(pl.accountId) : '');
  const $ = v => money(v, { cur: planCur(pl) }), on = p.tab || 'next', shown = cs.filter(c => c.paid === (on === 'done')), line = (l, v) => h('div', { class: 'cardline' }, h('span', null, l), h('strong', { class: 'num' }, v));
  const counts = get ? (cost ? 'Solo los intereses cuentan como ingreso.' : 'No cuenta como ingreso.') : pl.counts === 'interest' ? (cost ? 'Solo los intereses cuentan como gasto.' : 'No cuenta como gasto: devuelves dinero que recibiste.') : pl.n === 1 ? 'Cuenta como gasto cuando lo pagas.' : 'Cada cuota cuenta como gasto cuando la pagas.';
  const head = progressHead(cost ? 'Falta, sin intereses' : get ? 'Falta cobrar' : 'Falta pagar', $(planLeft(pl)), paid / pl.n, pl.n === 1 ? (next ? whenDue(next.date, get) : get ? 'Cobrada' : 'Pagada') : `${paid} de ${pl.n} cuotas ${get ? 'cobradas' : 'pagadas'}`); head.classList.add(get ? 'entra' : 'sale');
  return { title: pl.name, action: headBtn('edit', 'Editar', () => go('debtNew', { id: pl.id })), body: [head,
    next ? btn(pl.n === 1 ? `Registrar pago: ${$(next.amount)}` : `Registrar cuota ${next.i + 1}: ${$(next.amount)}`, () => go('edit', { plan: pl.id }), 'primary block') : null,
    h('p', { class: 'muted small' }, [who ? `${get ? 'Te paga' : 'Le pagas a'} ${who}.` : '', counts].filter(Boolean).join(' ')),
    cost ? fold('Intereses', line(get ? 'Por cobrar, con intereses' : 'Por pagar, con intereses', $(planRemaining(pl))), line('Intereses en total', $(cost)), pl.n > 1 ? line('Tasa anual estimada', `${(yearly(loanRate(pl.principal, pl.per, pl.n) || 0) * 100).toFixed(1)}%`) : null,
      get ? null : h('p', { class: 'muted small' }, 'Se calcula con lo prestado y las cuotas, así que incluye seguros y comisiones. El cronograma real puede variar.'), many(loanTable(pl), c => h('div', { class: 'mini' }, h('span', null, pl.n === 1 ? 'Un solo pago' : `Cuota ${c.i + 1}`), h('span', { class: 'muted' }, `Capital ${$(c.capital)} · Intereses ${$(c.cost)}`)), 'detalle')) : null,
    seg([['next', 'Pendientes'], ['done', get ? 'Cobradas' : 'Pagadas']], on, k => { p.tab = k; render(); }),
    !shown.length ? h('p', { class: 'muted center' }, on === 'done' ? (get ? 'Sin cobros todavía.' : 'Sin pagos todavía.') : get ? 'Sin cobros pendientes.' : 'Sin pagos pendientes.') : many(shown, c => { const at = pl.paid?.[c.i]?.date; return h('div', { class: 'mini cu' }, mt(pl.n === 1 ? 'Un solo pago' : `Cuota ${c.i + 1}`, h('span', { class: !c.paid && c.date < today() ? 'neg' : '' }, c.paid ? (at ? `Pagada el ${dayDate(at)}` : 'Pagada antes') : whenDue(c.date, get))), h('strong', { class: 'num' }, $(c.amount))); }, 'card')] };
};
// Un solo calendario con todas las cuotas, sea con quien sea. El mes es el contenedor: su total, y dentro cada cuota.
VIEWS.plans = (p) => {
  const on = p.tab || 'pay', set = p.open ||= new Set([monthKey(today())]), months = cuotasByMonth(st, on);
  const row = c => h('button', { type: 'button', class: 'tx', onclick: () => go('plan', { id: c.pl.id }) }, h('span', { class: 'tx-main' }, h('span', { class: 'tx-t' }, c.pl.name), h('span', { class: 'tx-s' + (c.date < today() ? ' neg' : '') }, `${whenDue(c.date, on === 'receive')}${whoOf(c.pl) ? ` · ${whoOf(c.pl)}` : c.pl.withKind === 'card' ? ` · ${accName(c.pl.accountId)}` : ''}`)), h('span', { class: 'tx-a' }, money(c.amount, { cur: planCur(c.pl) })));
  return { title: 'Calendario de cuotas', body: [seg([['pay', 'Debo'], ['receive', 'Me deben']], on, k => { p.tab = k; render(); }),
    months.length ? many(months, m => bloque({ title: monthTitle(m.mk), n: m.items.length, of: m.items.length === 1 ? 'cuota' : 'cuotas', amount: money(m.total), open: set.has(m.mk), toggle: () => { set.has(m.mk) ? set.delete(m.mk) : set.add(m.mk); render(); } }, () => m.items.map(row)), 'dias')
        : empty('Sin cuotas pendientes', on === 'pay' ? 'Aquí se ven, mes a mes, las cuotas que debes a personas, bancos y tarjetas.' : 'Aquí se ven, mes a mes, las cuotas que te deben.')] };
};
// ================= Metas de ahorro =================
VIEWS.goals = () => {
  const list = (st.goals || []).map(g => ({ g, ...goalInfo(st, g) }));
  return { title: 'Metas de ahorro', body: [addBtn('Nueva meta', () => go('goalEdit', {})), list.length ? many(list, goalBar, 'card') : empty('Sin metas', 'Registra un monto objetivo y lo que vas ahorrando, o elige la cuenta donde guardas ese ahorro.')] };
};
VIEWS.goalEdit = (p) => {
  const g = p.id ? byId(st.goals, p.id) : null;
  const name = h('input', { type: 'text', value: g?.name || '', maxlength: 50, placeholder: 'Ej: Fondo de emergencia' });
  const target = h('input', { inputmode: 'decimal', value: g ? centsToInput(g.target) : '' });
  const deadline = h('input', { type: 'date', value: g?.deadline || '' });
  let acc = g?.accountId || '';
  const err = h('p', { class: 'err' });
  return { title: g ? 'Editar meta' : 'Nueva meta', body: [field('Nombre', name), field('Monto objetivo', target), field('Fecha límite (opcional)', deadline, 'Con fecha se calcula cuánto ahorrar al mes.'),
    field('Origen del ahorro', select([['', 'Lo registro a mano'], ...activeAccs().filter(a => a.kind !== 'credit').map(a => [a.id, `Todo el saldo de ${a.name}`])], acc, v => { acc = v; }),
      'Si tienes una cuenta solo para este ahorro, elígela y el avance será su saldo.'), err,
    btn('Guardar', () => {
      const t = parseAmount(target.value);
      if (!name.value.trim()) return (err.textContent = 'Escribe un nombre.');
      if (!t || t <= 0) return (err.textContent = 'Monto inválido.');
      if (deadline.value && !validIso(deadline.value)) return (err.textContent = 'Fecha inválida.');
      const data = { name: name.value.trim(), target: t, deadline: deadline.value || undefined, accountId: acc || undefined };
      if (g) { Object.assign(g, data); for (const k of Object.keys(g)) if (g[k] === undefined) delete g[k]; }
      else { const ng = { id: uid(), ...data, entries: [] }; for (const k of Object.keys(ng)) if (ng[k] === undefined) delete ng[k]; st.goals.push(ng); }
      ui.stack.pop(); commit('Meta guardada');
    }, 'primary block'),
    g ? btn('Borrar meta', async () => { if (!await confirmBox('¿Borrar esta meta? Tu dinero y tus movimientos no cambian.')) return; st.goals = st.goals.filter(x => x !== g); ui.stack.splice(-2); commit('Meta borrada'); }, 'danger block') : null] };
};
VIEWS.goal = (p) => {
  const g = byId(st.goals, p.id); if (!g) { setTimeout(back); return { title: '', body: [] }; }
  const x = goalInfo(st, g);
  const amt = h('input', { inputmode: 'decimal', placeholder: '0.00' }); const err = h('p', { class: 'err' });
  const add = sign => () => { const a = parseAmount(amt.value); if (!a || a <= 0) return (err.textContent = 'Monto inválido.'); (g.entries ||= []).push({ date: today(), amount: sign * a }); commit(sign > 0 ? 'Ahorro registrado' : 'Retiro registrado'); };
  return { title: g.name, action: h('button', { type: 'button', class: 'btn icon-btn', 'aria-label': 'Editar', onclick: () => go('goalEdit', { id: g.id }) }, icon('edit')), body: [
    progressHead('Ahorrado', money(x.saved), x.pct, x.done ? 'Meta cumplida' : `De ${money(g.target)}${g.deadline ? `, para el ${dayDate(g.deadline)}` : ''}`),
    x.perMonth && !x.done ? h('p', { class: 'center muted' }, `Ahorro necesario: ${money(x.perMonth)} al mes.`) : null,
    g.accountId ? h('p', { class: 'muted small' }, `El avance es el saldo de ${accName(g.accountId)}. Para sumar, pasa dinero a esa cuenta.`)
      : card(h('h2', null, 'Registrar ahorro'), amt, err, h('div', { class: 'row gap' }, btn('Agregar', add(1), 'primary'), btn('Retirar', add(-1), '')),
        h('p', { class: 'muted small' }, 'No mueve dinero de tus cuentas.'),
        (g.entries || []).slice(-10).reverse().map(e => h('div', { class: 'mini' }, h('span', null, dayDate(e.date)), h('span', { class: e.amount > 0 ? 'pos' : 'neg' }, signedMoney(e.amount)))))] };
};

// ================= Presupuestos =================
// Propósito: saber si voy dentro de mis presupuestos. Un mes a la vez; solo aparecen las categorías que tienen uno.
VIEWS.budgets = (p) => {
  const cur = monthKey(today()), mk = p.mk ||= cur, status = budgetStatus(st, mk), first = firstLimit(st), mes = monthWord(mk); const move = to => () => { p.mk = to; render(); }, low = first && first < cur ? first : cur;
  const rows = mk > cur ? status.sort((a, b) => a.cat.name.localeCompare(b.cat.name, 'es')) : status;
  return { title: 'Presupuestos', body: [navBar(monthTitle(mk), { prev: mk > low ? move(shiftMonth(mk, -1)) : null, next: mk < shiftMonth(cur, 12) ? move(shiftMonth(mk, 1)) : null }),
    mk < cur ? h('p', { class: 'fijo-n' }, 'Mes cerrado: solo lectura') : addBtn('Nuevo presupuesto', () => catSheet('expense', '', id => limitSheet(id, mk), 'Presupuesto para')),
    rows.length ? many(rows, b => (h('button', { type: 'button', class: 'rowbtn col', onclick: () => limitSheet(b.cat.id, mk) }, budgetBar(b, mk))), 'card')
      : empty(first ? `Sin presupuestos en ${mes}` : 'Sin presupuestos', !first ? 'Elige una categoría y un monto máximo al mes. Si lo excedes, aparece en Avisos.' : first > mk ? `Empiezan en ${monthWord(first)}.` : 'Ninguna categoría tiene presupuesto este mes.')] };
};
function limitSheet(id, mk) {
  const c = byId(st.categories, id), mes = monthWord(mk), old = limitIn(st, id, mk); let once = st.budgets[id]?.only?.[mk] !== undefined;
  const avg = Math.round([1, 2, 3].reduce((s, i) => s + (monthTotals(st, shiftMonth(monthKey(today()), -i)).byCat[id] || 0), 0) / 3);
  const cur = monthKey(today()), spent = monthTotals(st, mk).byCat[id] || 0, line = (l, v, cls = '') => h('div', { class: 'cardline' }, h('span', null, l), h('strong', { class: 'num ' + cls }, v));
  const now = old && mk <= cur ? [line('Gastado', money(spent)), line('Presupuesto', money(old)), line(spent > old ? 'Excedido' : mk < cur ? 'Sin usar' : 'Disponible', money(Math.abs(old - spent)), spent > old ? 'neg' : '')] : null;
  if (mk < cur) return sheet(`${c.name}, ${mes}`, [now, h('p', { class: 'muted small' }, 'Mes cerrado: solo lectura.')]);
  const inp = h('input', { type: 'text', inputmode: 'decimal', value: old ? centsToInput(old) : '', placeholder: '0.00', 'aria-label': `Presupuesto de ${c.name}`, oninput: () => draw() });
  const box = h('div'), says = h('p', { class: 'muted small dos' }), err = h('p', { class: 'err' });
  // Qué pasará después, dicho antes de guardar
  const draw = () => { err.textContent = ''; box.replaceChildren(seg([[false, `Desde ${mes}`], [true, `Solo ${mes}`]], once, k => { once = k; draw(); }));
    const sim = { budgets: { ...st.budgets } }; setLimit(sim, id, mk, parseAmount(inp.value) || 0, once); const nx = nextLimit(sim, id, mk); const what = nx && (nx.limit ? money(nx.limit) : 'sin presupuesto');
    says.textContent = nx ? `${cap(monthWord(nx.mk))}: ${what}.` : 'Se mantiene los meses siguientes hasta que lo cambies.'; };
  const put = n => { setLimit(st, id, mk, n, once); ov.close(); commit(n ? `Presupuesto guardado ${once ? 'solo para' : 'desde'} ${mes}` : `Sin presupuesto ${once ? 'solo en' : 'desde'} ${mes}`); };
  draw(); const ov = sheet(`Presupuesto de ${c.name}`, [now ? h('div', { class: 'detalle' }, now) : null, h('h3', { class: 'sub' }, old ? 'Cambiar presupuesto' : 'Monto al mes'), h('p', { class: 'muted small' }, avg ? `Gasto promedio de los últimos 3 meses: ${money(avg)}.` : 'Sin gastos en los últimos 3 meses.'), inp, box, says, err],
    { foot: [btn('Guardar', () => { const n = parseAmount(inp.value); if (!n || n <= 0) return (err.textContent = 'Escribe un monto mayor que cero.'); put(n); }, 'primary block'), old ? btn('Quitar presupuesto', () => put(0), 'link block') : null] });
}

// ================= Gastos fijos =================
VIEWS.recurring = () => {
  const found = detectRecurring(st);
  return { title: 'Gastos fijos', body: [addBtn('Nuevo gasto fijo', () => go('recurringEdit', {})),
    found.length ? h('div', { class: 'menu' }, menuItem('lightbulb', '#C2861A', 'Sugerencias', 'recurringFound', found.length === 1 ? '1 gasto que se repite cada mes' : `${found.length} gastos que se repiten cada mes`)) : null,
    st.recurring.length ? finder(st.recurring, r => r.name, r => { const rc = byId(st.categories, r.categoryId); return h('button', { type: 'button', class: 'menu-i', onclick: () => go('recurringEdit', { id: r.id }) },
      rc ? tile(catGlyph(rc), rc.color) : tile('repeat', 'var(--accent)'), mt(r.name, r.paused ? 'Pausado' : `Día ${r.day} de cada mes`), h('span', { class: 'num amt' }, m$(r.amount, r.accountId)), chev()); }, { label: 'Buscar gasto fijo' })
      : empty('Sin gastos fijos', 'Agrega los que se repiten cada mes. Aparecen en Avisos y se registran cuando los confirmas.')] };
};
VIEWS.recurringFound = () => {
  const found = detectRecurring(st);
  return { title: 'Sugerencias', body: found.length ? [h('p', { class: 'muted' }, 'Gastos con la misma descripción y un monto parecido en al menos 3 meses.'), card(found.map(f => h('div', { class: 'sug' }, mt(f.name, `${money(f.amount)}, día ${f.day}`),
    h('div', { class: 'sug-b' }, btn('Agregar', () => { st.recurring.push({ id: uid(), name: f.name, amount: f.amount, categoryId: f.categoryId, accountId: f.accountId, day: f.day, startMonth: monthKey(today()), done: [], skipped: [] }); commit('Gasto fijo agregado'); }, 'small primary'),
      btn('Descartar', () => { st.dismissedRecurring.push(f.key); commit(); }, 'small')))))] : empty('Sin sugerencias', 'No hay otros gastos que se repitan cada mes.') };
};
VIEWS.recurringEdit = (p) => {
  const r = p.id ? byId(st.recurring, p.id) : null;
  const name = h('input', { type: 'text', value: r?.name || '', maxlength: 60, placeholder: 'Ej: Internet, Netflix, alquiler' });
  const amt = h('input', { inputmode: 'decimal', value: r ? centsToInput(r.amount) : '', placeholder: 'Monto aproximado' });
  const day = h('input', { inputmode: 'numeric', value: r?.day || '', placeholder: '1-31' });
  let cat = r?.categoryId || '', acc = r?.accountId || lastAccount(), paused = !!r?.paused;
  const err = h('p', { class: 'err' });
  return { title: r ? 'Editar gasto fijo' : 'Nuevo gasto fijo', body: [
    field('Nombre', name), field('Monto aproximado', amt, 'Al confirmarlo cada mes puedes cambiar el monto real.'), field('Día del mes', day),
    field('Categoría', select([['', 'Elige'], ...activeCats('expense').map(c => [c.id, c.name])], cat, v => { cat = v; })),
    field('Cuenta', select(moneyAccs().map(a => [a.id, nombreCuenta(a)]), acc, v => { acc = v; })),
    r ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: paused, onchange: e => { paused = e.target.checked; } }), ' Pausado (no sugerir)') : null, err,
    btn('Guardar', () => {
      const a = parseAmount(amt.value), d = parseInt(day.value, 10);
      if (!name.value.trim()) return (err.textContent = 'Escribe un nombre.');
      if (!a || a <= 0) return (err.textContent = 'Monto inválido.');
      if (!(d >= 1 && d <= 31)) return (err.textContent = 'Día entre 1 y 31.');
      if (!cat) return (err.textContent = 'Elige una categoría.');
      const data = { name: name.value.trim(), amount: a, day: d, categoryId: cat, accountId: acc, paused };
      if (r) Object.assign(r, data); else st.recurring.push({ id: uid(), ...data, startMonth: monthKey(today()), done: [], skipped: [] });
      ui.stack.pop(); commit('Guardado');
    }, 'primary block'),
    r ? btn('Borrar', async () => { if (!await confirmBox('¿Borrar este gasto fijo? Tu historial no cambia.')) return; st.recurring = st.recurring.filter(x => x !== r); ui.stack.pop(); commit('Borrado'); }, 'danger block') : null] };
};

// ================= Categorías =================
VIEWS.categories = (p) => {
  const kind = p.kind || 'expense'; const list = st.categories.filter(c => c.type === kind).sort((a, b) => (!!a.archived - !!b.archived) || a.name.localeCompare(b.name, 'es'));
  return { title: 'Categorías', body: [seg([['expense', 'Gastos'], ['income', 'Ingresos']], kind, k => { p.kind = k; render(); }), addBtn(`Nueva categoría de ${kind === 'income' ? 'ingreso' : 'gasto'}`, () => go('categoryEdit', { type: kind })),
    finder(list, c => c.name, c => h('button', { type: 'button', class: 'menu-i' + (c.archived ? ' dim' : ''), onclick: () => go('categoryEdit', { id: c.id }) }, tile(catGlyph(c), c.color), mt(c.name, c.archived ? 'Archivada' : null), chev()), { label: 'Buscar categoría' })] };
};
VIEWS.categoryEdit = (p) => {
  const c = p.id ? byId(st.categories, p.id) : null;
  const type = c?.type || p.type || 'expense'; let color = c?.color || PALETTE[st.categories.length % PALETTE.length];
  const name = h('input', { type: 'text', value: c?.name || '', maxlength: 30, placeholder: type === 'income' ? 'Ej: Alquileres' : 'Ej: Gimnasio' });
  let g = c ? catGlyph(c) : 'tag'; const pick = iconField(() => g, k => { g = k; }, () => color);
  const used = c && st.txns.some(t => t.categoryId === c.id);
  const others = c ? st.categories.filter(x => x.type === c.type && x.id !== c.id && !x.archived) : [];
  let mergeInto = '';
  const err = h('p', { class: 'err' });
  return { title: c ? c.name : `Nueva categoría de ${type === 'income' ? 'ingreso' : 'gasto'}`, body: [
    field('Nombre', name), field('Ícono', pick), field('Color', colorField(() => color, v => { color = v; pick.redraw(); })), err,
    btn('Guardar', () => {
      const n = name.value.trim(); if (!n) return (err.textContent = 'Escribe un nombre.');
      if (st.categories.some(x => x !== c && x.type === type && norm(x.name) === norm(n))) return (err.textContent = 'Ya existe una categoría con ese nombre.');
      if (c) Object.assign(c, { name: n, color, glyph: g }); else st.categories.push({ id: uid(), name: n, type, icon: guessIcon(n, type), color, glyph: g });
      ui.stack.pop(); commit('Categoría guardada');
    }, 'primary block'),
    c && used && others.length ? card(h('h2', null, 'Unir con otra'), h('p', { class: 'muted small' }, `Pasa todos los movimientos de ${c.name} a otra categoría y archiva esta.`),
      select([['', 'Elige categoría'], ...others.map(x => [x.id, x.name])], '', v => { mergeInto = v; }),
      btn('Unir', async () => {
        const to = byId(st.categories, mergeInto); if (!to) return;
        if (!await confirmBox(`¿Pasar todos los movimientos de ${c.name} a ${to.name}?`)) return;
        for (const t of st.txns) if (t.categoryId === c.id) t.categoryId = to.id;
        for (const r of st.recurring) if (r.categoryId === c.id) r.categoryId = to.id;
        for (const d of st.debts) if (d.categoryId === c.id) d.categoryId = to.id;
        for (const pl of st.plans) if (pl.categoryId === c.id) pl.categoryId = to.id;
        joinLimits(st, c.id, to.id);
        st.categories = st.categories.filter(x => x !== c);
        ui.stack.pop(); commit(`Unida con ${to.name}`);
      }, 'block')) : null,
    c ? btn(c.archived ? 'Volver a usar' : used ? 'Archivar' : 'Borrar', async () => {
      if (c.archived) delete c.archived;
      else if (used) c.archived = true;
      else { if (!await confirmBox('¿Borrar categoría?')) return; st.categories = st.categories.filter(x => x !== c); delete st.budgets[c.id]; }
      ui.stack.pop(); commit();
    }, c.archived ? 'block' : 'danger block') : null] };
};

// ================= Importar Monefy =================
// Solo sirve justo después de cargar: pasado un día, "Deshacer" borraría un historial que ya se usa.
function undoBox() {
  const lb = st.settings.lastBatch; if (!lb || !(Date.now() - Date.parse(lb.at) < 864e5)) return null;
  const n = st.txns.filter(t => t.batch === lb.id).length + st.debts.filter(d => d.batch === lb.id && !(d.payments || []).length).length; if (!n) return null;
  return h('div', { class: 'note' }, `Última carga: ${n} registros (${lb.label}). `, btn('Deshacer', async () => {
    if (!await confirmBox(`¿Quitar los ${n} registros de esa carga?`)) return;
    const ids = new Set(st.txns.filter(t => t.batch === lb.id).map(t => t.id));
    st.txns = st.txns.filter(t => !ids.has(t.id)); st.debts = st.debts.filter(d => !ids.has(d.txnId) && !(d.batch === lb.id && !(d.payments || []).length));
    delete st.settings.lastBatch; commit('Carga deshecha');
  }, 'small'));
}
VIEWS.import = (p) => {
  const plan = p._plan;
  const pick = btn('Elegir archivo CSV de Monefy', async () => {
    const f = await readFile('.csv,text/csv,text/plain'); if (!f) return;
    try {
      const parsed = parseMonefy(f.text);
      const pl = planImport(st, parsed.rows, 'monefy'); pl.errors = parsed.errors; pl.currencies = parsed.currencies; pl.file = f.name;
      p._plan = pl; render();
    } catch (e) { toast(e.message, 'bad'); }
  }, plan ? 'block' : 'primary block');
  const body = [
    h('p', { class: 'muted' }, 'En Monefy: Configuración → Exportar a archivo (CSV). Guárdalo en tu teléfono y elígelo aquí. Puedes importar el mismo archivo otra vez: lo que ya tienes no se duplica, aunque le hayas cambiado la descripción.'),
    undoBox(), pick];
  if (plan) {
    const foreign = plan.currencies.filter(c => c !== 'PEN');
    body.push(card(h('h2', null, plan.file),
      h('ul', { class: 'facts' },
        h('li', null, h('strong', null, plan.toAdd.length), ' movimientos nuevos', plan.from ? ` (${shortDate(plan.from)} a ${shortDate(plan.to)})` : ''),
        plan.dupes ? h('li', null, `${plan.dupes} ya estaban y se omiten`) : null,
        plan.maybe.length ? h('li', { class: 'warn-t' }, `${plan.maybe.length} se parecen a otros ya registrados con otra descripción`) : null,
        plan.newCats.length ? h('li', null, 'Categorías nuevas: ' + plan.newCats.join(', ')) : null,
        plan.newAccs.length ? h('li', null, 'Cuentas nuevas: ' + plan.newAccs.join(', ')) : null,
        plan.errors.length ? h('li', { class: 'warn-t' }, `${plan.errors.length} filas no se pudieron leer`) : null,
        foreign.length ? h('li', { class: 'warn-t' }, `Hay montos en ${foreign.join(', ')}; se cargarán como soles.`) : null),
      plan.maybe.length ? h('details', { class: 'maybe' }, h('summary', null, 'Ver los parecidos'), plan.maybe.slice(0, 60).map(x => h('div', { class: 'mini' }, h('span', null, `${shortDate(x.row.date)} · ${x.row.note || x.row.cat}`, h('small', { class: 'block-s muted' }, `En la app: ${x.note || 'sin descripción'}`)), h('span', null, money(x.row.amount)))),
        btn('Son otros movimientos: importarlos también', () => { includeMaybe(st, plan); render(); }, 'block')) : null,
      plan.toAdd.length ? btn(`Importar ${plan.toAdd.length} movimientos`, () => {
        const batch = applyImport(st, plan); st.settings.lastBatch = { id: batch, label: 'Monefy ' + shortDate(today()), at: new Date().toISOString() };
        delete p._plan; save(); toast(`${plan.toAdd.length} movimientos importados`);
        ui.stack.pop(); render();
      }, 'primary block') : h('p', { class: 'muted' }, 'No hay nada nuevo que importar.')));
  }
  return { title: 'Importar historial', body };
};

// ================= Pegar desde una IA (Claude u otra) =================
const FORMAT_HELP = [
  'Un movimiento por línea, con los campos separados por |',
  'fecha | gasto | monto | categoría | cuenta | nota',
  'fecha | ingreso | monto | categoría | cuenta | nota',
  'fecha | transferencia | monto | Origen > Destino | nota',
  'fecha | me debe | monto | Persona | nota   (una deuda de antes, que no salió de mis cuentas)',
  'fecha | le debo | monto | Persona | nota',
  'Para dividir un gasto, agrega al final: | dividir: Ana 30, Luis 30',
  'o en partes iguales contigo: | dividir: Ana, Luis',
  'Si pagué algo que otra persona me debe completo, es un gasto dividido por todo el monto: gasto | 30 | … | dividir: Ana 30',
  'La fecha puede ser 2026-12-20, hoy o ayer.'];
async function copyText(text, msg) { try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast('No se pudo copiar en este navegador', 'bad'); } }
// Instrucciones para que cualquier IA convierta lo que él cuenta en líneas que esta app entiende
function aiInstructions() {
  return ['Eres el asistente de mi app de gastos. Cuando te cuente lo que gasté o recibí, conviértelo en movimientos con este formato exacto y dame solo las líneas, en un bloque de código:',
    ...FORMAT_HELP, 'Montos con punto decimal y sin símbolo. Pagar una tarjeta de crédito es una transferencia hacia la tarjeta, no un gasto.',
    `Categorías de gasto (usa solo estas): ${activeCats('expense').map(c => c.name).join(', ')}.`, `Categorías de ingreso: ${activeCats('income').map(c => c.name).join(', ')}.`,
    `Cuentas: ${moneyAccs().map(nombreCuenta).join(', ')}.`, 'Si falta el monto, la cuenta o la categoría, pregúntame antes de inventarlo.'].join('\n');
}
// ================= Claude dentro de la app (solo en tu cuenta de Claude) =================
// Dos chats, cada uno con un solo propósito: el de Registrar anota y el de Reportes responde. Si aquí no se puede usar, no aparece nada.
let sample = null, conImagen = null; // conImagen: { maxCount, maxInputBytes, mediaTypes } si aquí se le pueden enviar imágenes
async function findClaude() { if (!CLOUD || sample) return; try { sample = await globalThis.claude.use('sample'); } catch { sample = null; } try { conImagen = (await sample?.limits?.())?.images || null; } catch { conImagen = null; } if (sample && st) redrawIfIdle(); }
const askError = e => (e?.code === 'rate_limited' ? 'Claude está ocupado. Intenta en un momento.' : e?.code === 'not_granted' ? 'Falta tu permiso para usar Claude aquí.' : e?.code === 'image_rejected' ? 'Una imagen no se pudo abrir. Usa una captura o una foto en JPG o PNG.' : e?.code === 'images_unavailable' ? 'Aquí no se pueden enviar imágenes a Claude.' : e?.code === 'tools_unavailable' ? 'Esta versión de la app de Claude no permite consultar tus datos. Actualízala, o pregunta desde claude.ai.' : 'No se pudo conectar con Claude. Intenta otra vez.');
const CHAT = { registrar: { boton: 'Con Claude', titulo: 'Registrar con Claude', ph: 'Gasté 20 en taxi y Ana me pagó 50' }, preguntar: { boton: 'Preguntar', titulo: 'Preguntar a Claude', ph: '¿Por qué gasté más este mes?' } };
const claudeBtn = modo => (sample ? h('button', { type: 'button', class: 'btn preguntar', 'aria-label': CHAT[modo].titulo, onclick: () => go('claude', { modo }) }, glyph('sparkles'), h('span', null, CHAT[modo].boton)) : null);
// Cada conversación sobrevive a que la pantalla se vuelva a dibujar y se borra al bloquear o cerrar la app.
// items: [{ q, busy?, paso?, partes: [{ r } | { otro } | { t, err? }], hecho? }]; r es lo que redactó Claude, ya revisado por leerRespuesta; pend: registros sin guardar, siempre en una sola tarjeta, la del mensaje `en`.
const nuevaCharla = () => ({ items: [], text: '', busy: false, inp: null, draw: null, corta: null, pend: [], en: null, err: '', n: 0, imgs: [], fotos: [], nimg: 0, dia: '', cierra: null, borrador: null, queda: null, faltan: 0, varios: false, propios: new Set(), listos: new Set() }), charlas = { registrar: nuevaCharla(), preguntar: nuevaCharla() };
const ETIQUETA = { type: 'Tipo', amount: 'Monto', note: 'Descripción', date: 'Fecha', cat: 'Categoría', acc: 'Cuenta', to: 'Hacia', toAmount: 'Monto recibido', person: 'Persona', target: 'Deuda', goal: 'Meta', cuotas: 'Cuotas', medio: 'Medio de pago', month: 'Desde', day: 'Día del mes', limit: 'Fecha límite', split: 'Dividir con', link: 'Pago pendiente', ya: 'Pago ya registrado' };
// Lo leído y sin guardar se guarda aparte cada vez que cambia, para seguir después aunque la app se cierre. `borrador` es la última copia
let relojB = null;
function guardaPendiente() {
  clearTimeout(relojB); relojB = null; const c = charlas.registrar; if (!CLOUD || !cloud || !st || c.queda) return; // todavía no se abrió lo que había quedado
  const v = aBorrador(c); if (canon(v) === canon(c.borrador)) return; c.borrador = v; cloud.guardaBorrador(v);
}
const anotaPendiente = () => { if (CLOUD) relojB ||= setTimeout(guardaPendiente, 700); };
// Deshacer solo vale mientras nada de eso haya cambiado después; luego se corrige desde Buscar, como todo
const huella = () => canon([st.txns.length, st.txns.map(t => t.updatedAt || '').sort().at(-1), st.debts, st.plans, st.goals, st.recurring, st.budgets, st.accounts, st.people]);
const etiqueta = (x, k) => (k === 'note' && (x.type === 'fixed' || x.type === 'goal') ? 'Nombre' : k === 'acc' && x.type === 'transfer' ? 'Desde' : k === 'acc' && x.type === 'owed' ? 'Con qué pagaste' : k === 'target' && x.type === 'cuota' ? 'Cuota' : ETIQUETA[k]);
const FALTA = { type: 'Falta tipo', amount: 'Falta monto', note: 'Falta nombre', date: 'Falta fecha', cat: 'Falta categoría', acc: 'Falta cuenta', to: 'Falta destino', toAmount: 'Falta lo recibido', person: 'Falta persona', target: 'Elegir deuda', goal: 'Falta meta', cuotas: 'Falta cuotas', medio: 'Falta medio', month: 'Falta mes', day: 'Falta día', limit: 'Falta fecha', split: 'Revisar división', ya: 'Posible repetido', rep: 'Falta decidir', pro: 'Falta decidir' };
const falta = (it, k) => { const x = it.txn, s = k === 'amount' || k === 'toAmount' ? it.sug[k] : 0; return s ? `Revisar ${money(s, { cur: k === 'amount' ? monedaDe(st, x) : curOf(x.to) })}` : k === 'amount' && x.amount ? 'Revisar monto' : k === 'target' && x.type === 'cuota' ? 'Elegir cuota' : k === 'acc' && x.type === 'transfer' ? 'Falta origen' : k === 'acc' && x.type === 'owed' ? 'Con qué pagaste' : FALTA[k]; };
// Cómo se lee cada dato de un registro. Vacío: todavía no tiene valor
function valor(it, k) {
  const x = it.txn, $ = (v, c) => money(v, { cur: c }); switch (k) {
    case 'type': { const y = REGISTROS[x.meta || x.type]; return y.op || y.n; } case 'amount': return x.amount || (x.type === 'balance' && x.amount === 0) ? $(x.amount, monedaIt(it)) : ''; case 'toAmount': return x.toAmount ? $(x.toAmount, curOf(x.to)) : '';
    case 'date': return validIso(x.date) ? dayDate(x.date) : ''; case 'limit': return x.limit ? dayDate(x.limit) : ''; case 'cat': return byId(st.categories, x.cat)?.name || (x.type === 'iowe' && it.fijo.has('cat') && !x.cat ? 'No es un gasto mío' : ''); case 'acc': case 'to': return x[k] === SIN_CUENTA ? 'No salió de mis cuentas' : nombreCuenta(byId(st.accounts, x[k])); case 'medio': return x.medio === 'persona' ? x.person : nombreCuenta(byId(st.accounts, x.medio));
    case 'target': { const o = destino(st, x); return !o ? '' : o.pl && x.type === 'cuota' ? (o.pl.n === 1 ? 'Pago único' : `Cuota ${o.i + 1} de ${o.pl.n}`) : o.label; } case 'goal': return byId(st.goals, x.goal)?.name || ''; case 'cuotas': return x.cuotas ? `${x.cuotas} cuotas` : ''; case 'day': return x.day ? `Día ${x.day}` : ''; case 'month': return x.month ? `${x.once ? 'Solo' : 'Desde'} ${monthName(x.month)}` : '';
    case 'split': return x.split?.people.length ? x.split.people.map(y => y.person).join(', ') : ''; case 'link': { const e = enlace(st, x.link); return e ? (e.pl ? (e.pl.n === 1 ? `Pago de ${e.pl.name}` : `Cuota ${e.i + 1} de ${e.pl.n}`) : `Fijo de ${monthName(x.link.month).split(' ')[0]}`) : ''; } case 'ya': return !it.posible ? '' : x.ya === 'no' ? 'Es otro pago' : x.ya ? 'Es el mismo pago' : ''; default: return x[k] || ''; }
}
const repite = x => `Se guarda este pago y se repite cada mes${x.day ? `, el día ${x.day}` : ''}.`;
const titulo = it => { const x = it.txn, p = x.person, c = !it.pide.includes('cat') && valor(it, 'cat'); if (x.meta) return x.meta === 'save' ? 'Ahorro' : 'Retiro del ahorro'; return ({ owed: p ? `${p} te debe` : 'Te deben', iowe: p ? `Le debes a ${p}` : 'Debes', lend: p ? `Le prestaste a ${p}` : 'Prestaste', borrow: p ? `${p} te prestó` : 'Te prestaron', got: p ? `${p} te pagó` : 'Te pagaron una deuda', gave: p ? `Le pagaste a ${p}` : 'Pagaste una deuda', cuota: destino(st, x)?.pl?.name || 'Pago de cuota', save: 'Ahorro', take: 'Retiro del ahorro', budget: c ? `Presupuesto de ${c}` : 'Presupuesto', balance: 'Saldo de una cuenta' })[x.type] || x.note || c || REGISTROS[x.type].n; };
const dibujo = it => { const x = it.txn, c = byId(st.categories, x.cat); return c && ['expense', 'income', 'budget', 'buy', 'fixed'].includes(x.type) ? tile(catGlyph(c), c.color) : tile({ transfer: 'arrow-left-right', cuota: 'calendar-clock', buy: 'shopping-bag', save: 'piggy-bank', take: 'piggy-bank', goal: 'target', budget: 'target', fixed: 'repeat', balance: 'scale', expense: 'tag', income: 'tag' }[x.meta || x.type] || 'handshake', null, 'neutral'); };
// La cuenta de una captura se lee en cada fila; si falta, se elige una sola vez para toda la imagen, arriba. En una fila es un botón solo si es distinta o no sirve
// La categoría se lee en la línea de la fila; es un botón solo si faltaba, y ahí se queda al elegirla
const deImagen = (it, k) => { if (!it.img) return false; if (k === 'cat') { if (it.falta.includes('cat')) it.img.faltaba = true; return !it.img.faltaba; } return k === ladoDe(it) && !it.img.suya && (!it.img.g.acc || (it.txn[k] === it.img.g.acc && !it.falta.includes(k))); };
const monedaIt = it => (it.img?.mon && !it.txn[ladoDe(it)] ? it.img.mon : monedaDe(st, it.txn)); // sin cuenta todavía, la moneda es la que se ve en la imagen
// Los datos que no se ven en el título, el monto ni los botones, en una línea
const resto = (it, enDia) => { const x = it.txn, ve = k => (it.img && (k === 'cat' || k === ladoDe(it)) ? deImagen(it, k) : !it.pide.includes(k)) && valor(it, k), usa = camposDe(x), tr = x.type === 'transfer'; return [enDia ? hora12(it.img?.hora) : ve('date') && usa.includes('date') ? valor(it, 'date') : '', ['income', 'buy', 'fixed', 'goal'].includes(x.type) || (x.type === 'cuota' && destino(st, x)) || (tr && x.note) ? REGISTROS[x.meta || x.type].n : '', x.meta || !['expense', 'income', 'buy', 'fixed', 'goal', 'transfer', 'cuota', 'save', 'take'].includes(x.type) ? x.note : '',
  ...usa.filter(k => !['date', 'amount', 'note', 'person', 'split', 'ya'].includes(k) && !(k === 'cat' && (x.type === 'budget' || !x.note)) && !(tr && ['acc', 'to'].includes(k)) && ve(k)).map(k => valor(it, k)), tr ? [ve('acc'), ve('to')].filter(Boolean).join(' → ') : ''].filter(Boolean).join(' · '); };

// Elegir un dato: siempre la misma hoja, desde el botón de lo que falta o desde Editar registro
function pideDato(it, k, luego) {
  const x = it.txn, pon = v => { elegir(st, it, k, v); luego(k); }, lista = (label, l, ver) => pickSheet(label, l.map(y => ({ ...ver(y), pick: () => pon(y.id) })));
  const cifra = async (msg, v, { cero = false, entero = false } = {}) => { const t = await dialog(msg, { ok: 'Aceptar', input: v, danger: false, modo: entero ? 'numeric' : 'decimal' }); if (t === null) return; const n = entero ? parseInt(t, 10) : parseAmount(t); if (!(n > 0 || (cero && n === 0))) return toast(entero ? 'Escribe un número.' : 'Escribe un monto mayor que cero.', 'bad'); pon(n); };
  const cuentas = c => lista(etiqueta(x, k), porTipo(cuentasPara(st, x.type, k).filter(a => a.id !== c)), a => ({ ...opcionCuenta(a), on: a.id === x[k] })), persona = f => peopleSheet([x.person], ([n]) => n && f(n), { one: true, entities: true });
  const mes = m => [{ label: `Desde ${monthName(m)}`, on: x.month === m && !x.once, pick: () => { x.once = false; pon(m); } }, { label: `Solo ${monthName(m)}`, on: x.month === m && x.once, pick: () => { x.once = true; pon(m); } }];
  ({ type: () => lista('Tipo', tiposDe(it, st).map(id => ({ id })), y => ({ label: REGISTROS[y.id].op || REGISTROS[y.id].n, on: y.id === (x.meta || x.type) && !it.duda.has('type') })),
    amount: () => cifra(it.img?.llega ? `Monto que salió de ${valor(it, 'acc')}, en ${curOf(x.acc) === 'USD' ? 'dólares' : 'soles'}` : it.sug.amount && !x.amount ? `Claude leyó ${money(it.sug.amount, { cur: monedaDe(st, x) })}, que no está en tu mensaje. Escribe el monto correcto.` : 'Monto', x.amount || it.sug.amount ? centsToInput(x.amount || it.sug.amount) : '', { cero: x.type === 'balance' }),
    toAmount: () => cifra(`Monto que recibe ${valor(it, 'to')}, en ${curOf(x.to) === 'USD' ? 'dólares' : 'soles'}`, x.toAmount || it.sug.toAmount ? centsToInput(x.toAmount || it.sug.toAmount) : ''), cuotas: () => cifra('Número de cuotas', x.cuotas || '', { entero: true }), day: () => cifra('Día del mes en que se paga, del 1 al 31', x.day || '', { entero: true }),
    note: async () => { const t = await dialog(etiqueta(x, k), { ok: 'Aceptar', input: x.note, danger: false, modo: 'text' }); if (t !== null) pon(t.replace(/\s+/g, ' ').trim()); },
    date: () => dateSheet(x.date, pon), limit: () => pickSheet('Fecha límite', [{ label: 'Sin fecha límite', on: !x.limit, pick: () => pon('') }, { label: x.limit ? dayLabel(x.limit) : 'Elegir fecha', on: !!x.limit, extra: h('input', { type: 'date', class: 'date-in', value: x.limit, 'aria-label': 'Fecha límite', onchange: e => { if (validIso(e.target.value)) { e.target.closest('.modal').close(); pon(e.target.value); } } }) }]), month: () => pickSheet('Desde', [0, 1, 2].flatMap(n => mes(shiftMonth(monthKey(today()), n)))),
    cat: () => catSheet(tipoCat(x.type), x.cat, pon, 'Categoría', x.type === 'iowe' ? 'No es un gasto mío' : null), acc: () => (x.type === 'owed' && !it.img ? pickSheet(etiqueta(x, k), [...porTipo(cuentasPara(st, x.type, k)).map(a => ({ ...opcionCuenta(a), on: a.id === x.acc, pick: () => pon(a.id) })), { label: 'No salió de mis cuentas', ic: tile('handshake', null, 'neutral ci'), on: x.acc === SIN_CUENTA, pick: () => pon(SIN_CUENTA) }]) : cuentas(x.type === 'transfer' ? x.to : '')), to: () => cuentas(x.acc), goal: () => (metasPropias(st).length ? lista('Meta', metasPropias(st), g => ({ label: g.name, ic: tile('piggy-bank', '#D16D8C', 'ci'), on: g.id === x.goal })) : toast('No hay metas para elegir. Crea una primero.', 'bad')),
    person: () => { const con = ['got', 'gave'].includes(x.type) ? peopleList(st, { entities: true }).filter(p => destinos(st, { ...x, person: p.name }).length) : []; con.length ? pickSheet('Persona', con.map(p => ({ label: p.name, ic: whoTile(p.name, p.entity), on: norm(p.name) === norm(x.person), pick: () => pon(p.name) }))) : persona(pon); },
    medio: () => { const c = cuentasPara(st, 'buy', 'medio'), con = () => persona(n => { x.person = n; pon('persona'); }); if (it.img) return cuentas(''); c.length ? pickSheet('Medio de pago', [...c.map(a => ({ ...opcionCuenta(a), on: a.id === x.medio, pick: () => pon(a.id) })), { label: 'Con una persona', ic: tile('users', null, 'neutral ci'), on: x.medio === 'persona', pick: con }]) : con(); },
    target: () => { const l = destinosDe(st, it), otro = (t, label) => ({ label, pick: () => { elegir(st, it, 'type', t); luego('type'); } }); l.length ? lista(etiqueta(x, k), l, o => ({ label: o.label, sub: money(o.open, { cur: o.cur }), on: o.id === x.target })) : pickSheet('Sin deuda pendiente', x.type === 'got' ? [otro('income', 'Registrar como ingreso'), otro('iowe', 'Registrar como deuda mía')] : x.type === 'gave' ? [otro('expense', 'Registrar como gasto'), otro('lend', 'Registrar como préstamo')] : it.img?.entra ? [otro('income', 'Registrar como ingreso')] : [otro('expense', 'Registrar como gasto'), ...(tiposDe(it, st).includes('buy') ? [otro('buy', 'Registrar la compra en cuotas')] : [])]); },
    link: () => { const e = enlace(st, x.link); pickSheet('Pago pendiente', [{ label: `${e.name}: ${valor(it, 'link').toLowerCase()}`, on: true, pick: () => pon(x.link) }, { label: 'Es otro gasto', pick: () => pon(null) }]); },
    ya: () => { const t = it.posible, ov = sheet('Posible pago ya registrado', [h('div', { class: 'ya' }, txRow(t, false), h('small', { class: 'muted' }, `${dayLabel(t.date)} · ${accName(t.accountId)}`))], { foot: [btn('Es el mismo pago', () => { ov.close(); pon(t.id); }, 'primary block'), btn('Es otro pago', () => { ov.close(); pon('no'); }, 'block')] }); },
    split: () => splitSheet(it, luego) })[k]();
}
// Con quién se divide y cuánto le toca a cada uno
function splitSheet(it, luego) {
  const x = it.txn, elige = (l, f) => peopleSheet(l.map(y => y.person), n => f(n.map(p => l.find(y => norm(y.person) === norm(p)) || { person: p, amount: null })));
  const abre = (l, even) => { if (!l.length) { elegir(st, it, 'split', null); return luego('split'); } const err = h('p', { class: 'err' }), total = x.amount || 0, ins = l.map(y => h('input', { inputmode: 'decimal', placeholder: '0.00', value: !even && y.amount ? centsToInput(y.amount) : total && even ? centsToInput(Math.floor(total / (l.length + 1))) : '', 'aria-label': `Le toca a ${y.person}`, oninput: () => { even = false; } }));
    const ov = sheet('Dividir con', [h('div', { class: 'splitbox' }, h('div', { class: 'form' }, l.map((y, i) => h('div', { class: 'line split-row' }, avatar(y.person), h('span', { class: 'sp-n' }, y.person), ins[i])))), h('p', { class: 'muted small' }, total ? `Total: ${money(total)}. El resto es tu parte.` : 'En partes iguales cuando pongas el monto.'), btn('Cambiar personas', () => { ov.close(); elige(l, n => abre(n, even)); }, 'link block')], { foot: [err, btn('Aceptar', () => {
      const v = ins.map(i => parseAmount(i.value)); if (!even && v.some(a => !(a > 0))) return (err.textContent = 'Escribe cuánto le toca a cada persona.'); if (!even && total && v.reduce((a, b) => a + b, 0) > total) return (err.textContent = 'Lo dividido supera el total.'); ov.close(); elegir(st, it, 'split', { people: l.map((y, i) => ({ person: y.person, amount: even ? null : v[i] })), even, mine: 0 }); luego('split'); }, 'primary block'), btn('Quitar la división', () => { ov.close(); elegir(st, it, 'split', null); luego('split'); }, 'link block')] }); };
  x.split?.people.length ? abre(x.split.people, x.split.even) : elige([], l => l.length && abre(l, true));
}
// Cambiar la cuenta de una fila leída en una imagen: casi siempre es la de toda la imagen, así que se pregunta una vez
function deTodas(it, otras, luego) {
  const g = it.img.g, k = ladoDe(it), id = it.txn[k]; pickSheet(`${nombreCuenta(byId(st.accounts, id)) || 'Cuenta'}`, [{ label: 'Solo este registro', pick: () => {} }, { label: `Los ${otras.length + 1} de la imagen ${g.n}`, pick: () => { g.acc = id; for (const y of [it, ...otras]) { delete y.img.suya; revisar(st, ponCuenta(st, y)); } luego(); } }]);
}
// Todos los datos de un registro, uno por línea. Se corrige cualquiera, también el tipo
function editaRegistro(it) {
  const box = h('div', { class: 'form' }), dibuja = () => { const x = it.txn, ver = k => (k === 'toAmount' ? x.toAmount || it.falta.includes(k) : k === 'link' ? x.link : k === 'ya' ? it.posible : k === 'target' ? x.person || x.type === 'cuota' : k === 'cat' && x.type === 'expense' && x.link?.plan ? false : !(k === 'acc' && destino(st, x)?.pl?.withKind === 'card')), opcional = k => ['limit', 'split'].includes(k) || (k === 'note' && !['buy', 'fixed', 'goal'].includes(x.type));
    box.replaceChildren(...['type', ...camposDe(x).filter(ver)].map(k => { const no = it.falta.includes(k), v = no ? '' : valor(it, k); return h('div', { class: 'line' }, h('button', { type: 'button', class: 'drop campo' + (v ? '' : ' unset') + (no ? ' falta' : ''), 'aria-label': `${etiqueta(x, k)}: ${v || (no ? falta(it, k) : 'opcional')}`, onclick: () => { const g = it.img?.g, antes = g?.acc, otras = g && k === ladoDe(it) && !it.img.suya ? charlas.registrar.pend.filter(y => y !== it && y.img?.g === g && !y.img.suya) : []; pideDato(it, k, () => { if (otras.length && antes !== x[k]) deTodas(it, otras, () => { dibuja(); charlas.registrar.draw(); }); dibuja(); charlas.registrar.draw(); }); } }, h('small', null, etiqueta(x, k)), h('span', { class: 'dt' }, v || (no ? falta(it, k) : opcional(k) ? 'Opcional' : 'Elegir')), glyph('chevron-right', 2.2))); })); };
  dibuja(); const foto = it.img && charlas.registrar.fotos.find(i => i.n === it.img.g.n), ov = sheet('Editar registro', [box, foto ? btn(`Ver imagen ${foto.n}`, () => verImagen(foto), 'link block') : null], { full: true, foot: btn('Listo', () => ov.close(), 'primary block') });
}

// Capturas y fotos por enviar. Viven en memoria mientras dure la conversación: no se guardan
const quitaImg = i => URL.revokeObjectURL(i.url), verImagen = i => sheet(i.nombre, h('img', { class: 'ver-img', src: i.url, alt: '' }), { full: true });
// La foto en pequeño, siempre del mismo tamaño. Lo enviado ocupa una sola fila, sean 2 fotos o 20: las que no entran se abren juntas
const miniFoto = (i, label) => h('button', { type: 'button', class: 'foto-m', 'aria-label': label || `Ver ${i.nombre.toLowerCase()}`, onclick: () => verImagen(i) }, h('img', { src: i.url, alt: '', width: 40, height: 52 }));
const FOTOS_FILA = 5, tiraFotos = l => h('div', { class: 'fotos' }, l.slice(0, l.length > FOTOS_FILA ? FOTOS_FILA - 1 : FOTOS_FILA).map(i => miniFoto(i)), l.length > FOTOS_FILA ? h('button', { type: 'button', class: 'foto-m mas', 'aria-label': `Ver las ${l.length} imágenes`, onclick: () => sheet(`${l.length} imágenes`, h('div', { class: 'fotos todas' }, l.map(i => miniFoto(i))), { full: true }) }, `+${l.length - FOTOS_FILA + 1}`) : null);
function eligeImagenes(chat) {
  const tipos = conImagen.mediaTypes || ['image/jpeg', 'image/png'], inp = h('input', { type: 'file', accept: tipos.join(','), multiple: true, class: 'hidden' }); document.body.append(inp);
  inp.addEventListener('change', () => { const l = [...inp.files], ok = l.filter(f => tipos.includes(f.type) && f.size <= (conImagen.maxInputBytes || 20e6)); inp.remove(); if (!st) return;
    chat.imgs.push(...ok.map(f => ({ file: f, url: URL.createObjectURL(f), nombre: 'Imagen' }))); if (ok.length < l.length) toast('Solo se pueden usar imágenes JPG, PNG, WebP o GIF.', 'bad'); chat.draw(true); }); inp.click();
}

// Propósito: `registrar`, anotar escribiendo o con capturas: nada se guarda sin tocar Guardar. `preguntar`, saber algo de lo ya registrado: Claude pide datos a la app, la app calcula y Claude redacta.
// Los dos se ven y se comportan igual, en el orden de cualquier chat: lo anterior arriba, lo último abajo y la caja debajo. Ver "Teclado del teléfono".
VIEWS.claude = ({ modo = 'registrar' }) => {
  const reg = modo === 'registrar', chat = charlas[modo], p = period(), hilo = h('div', { class: 'hilo' }), log = h('div', { class: 'charla', role: 'log', 'aria-label': 'Conversación' }, hilo), junto = t => t.replace(/(S\/|US\$) /g, '$1\u00a0'); // el símbolo y su monto no se separan en dos líneas
  const inp = h('textarea', { rows: 2, placeholder: CHAT[modo].ph, 'aria-label': 'Mensaje para Claude', maxlength: MAX_TEXTO, enterkeyhint: 'send', oninput: e => { chat.text = e.target.value; } }); inp.value = chat.text; chat.inp = inp;
  const envia = q => (reg ? enviar(q) : pregunta(q)), send = h('button', { type: 'button', class: 'enviar', 'aria-label': 'Enviar', onclick: () => (chat.busy && chat.corta ? chat.corta.abort() : envia(inp.value)) }, glyph('arrow-up-right', 2.4)); inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); envia(inp.value); } });
  // En el iPhone el teléfono sube la página para mostrar un campo que está abajo. Por eso la caja sube primero y recién ahí se enfoca, dentro del mismo toque
  let desde = null; inp.addEventListener('touchstart', e => { const t = e.touches?.[0]; desde = t ? [t.clientX, t.clientY] : null; }, { passive: true });
  inp.addEventListener('touchend', e => { const t = e.changedTouches?.[0]; if (!IOS || document.activeElement === inp || (t && desde && Math.hypot(t.clientX - desde[0], t.clientY - desde[1]) > 10)) return; e.preventDefault(); startTyping(inp); void inp.offsetHeight; inp.focus({ preventScroll: true }); });
  // La lista se mide desde abajo (column-reverse): al achicarse o crecer, lo último sigue pegado a la caja. Una respuesta más alta que la pantalla se muestra desde su comienzo.
  let sigue = true; const alFinal = () => { sigue = true; const u = hilo.lastElementChild; log.scrollTop = u && chat.items.length && u.offsetHeight > log.clientHeight - 16 ? log.clientHeight - 10 - u.offsetHeight : 0; };
  for (const k of ['touchmove', 'wheel', 'keydown']) log.addEventListener(k, () => { sigue = false; }, { passive: true }); if (globalThis.ResizeObserver) { let alto = 0; new ResizeObserver(() => { const a = log.clientHeight; if (sigue && a > alto) alFinal(); alto = a; }).observe(log); } // al achicarse por el teclado no hay que hacer nada: el borde de abajo no se mueve
  const datos = r => h('div', { class: 'ella' }, h('p', null, junto(r.texto || r.aclarar)), r.filas.map(([a, b]) => h('div', { class: 'dato' }, h('span', null, junto(a)), h('strong', { class: 'num' }, junto(b)))), r.dudas.length ? h('p', { class: 'duda' }, junto(`Sin comprobar: la app no calculó ${r.dudas.join(', ')}.`)) : null,
    r.vio.length ? h('details', { class: 'aparte', open: r.abierto || null, ontoggle: e => { r.abierto = e.currentTarget.open; } }, h('summary', null, h('span', null, 'Datos consultados'), glyph('chevron-right', 2.2)), h('ul', null, r.vio.map(x => h('li', null, x)))) : null), dice = (t, extra) => h('div', { class: 'ella' }, h('p', null, t), extra);
  // Una pregunta. Claude consulta con herramientas que solo leen; se puede detener, y si la app se bloquea deja de responderle
  async function pregunta(q) {
    q = q.trim(); if (!q || chat.busy) return; const e = { q, partes: [], paso: 'Leyendo la pregunta…' }, di = (t, err) => e.partes.push({ t, err }), usado = [], antes = chat.items.flatMap(x => x.partes.filter(y => y.r).map(y => ({ q: x.q, texto: y.r.texto || y.r.aclarar, filas: y.r.filas }))), corta = new AbortController();
    chat.items.push(e); chat.text = inp.value = ''; if (touch()) inp.blur(); if (esOrden(q)) { di('El mensaje contiene instrucciones para la IA. Escribe solo lo que quieres preguntar.'); return chat.draw(true); }
    chat.busy = e.busy = true; chat.corta = corta; chat.draw(true); const vale = () => st && chat.items.includes(e), paso = t => { if (!vale() || corta.signal.aborted) throw new Error('Consulta detenida.'); e.paso = `${t}…`; chat.draw(); };
    try {
      const r = await sample.json(turnos(st, p, q, antes), { modelTier: 'default', effort: 'medium', cache: false, signal: corta.signal, tools: herramientas(st, p, { usa: u => usado.push(u), paso }) }); if (!vale()) return;
      const x = leerRespuesta(r, usado, q); if (!x) di(NO_ENTENDIDO.preguntar); else { if (x.texto || x.aclarar) e.partes.push({ r: { ...x, vio: x.texto ? consultado(usado) : [] } }); for (const k of x.otros) e.partes.push({ otro: k }); }
    } catch (x) { if (!vale()) return; if (x?.code === 'cancelled') { di('Pregunta detenida.'); if (!chat.text) chat.text = q; } else if (['refused', 'invalid_json', 'empty_completion'].includes(x?.code)) { console.warn(x); di(NO_ENTENDIDO.preguntar); } else { console.warn(x); di(askError(x), 1); if (!chat.text) chat.text = q; } }
    finally { chat.busy = e.busy = false; chat.corta = null; if (chat.inp && !chat.inp.value) chat.inp.value = chat.text; chat.draw?.(sigue); }
  }
  // Al pasar al otro chat, el mensaje va escrito en su caja: no hay que repetirlo
  const abre = (v, e) => { if (!CHAT[v]) return v === 'debts' ? tab('debts') : go(v, {}); const otro = charlas[v]; if (!otro.text && e.partes.length === 1 && e !== chat.en && !e.hecho) otro.text = e.q; go('claude', { modo: v }); };
  const parte = (x, e) => { if (x.r) return datos(x.r); if (x.h) return hecho(x, e); if (x.c) return h('div', { class: 'ella' }, x.c.map(t => h('p', null, junto(t)))); if (x.q) return dice(x.t, x.v === huella() || !x.q.some(it => chat.pend.includes(it)) ? btn('Deshacer', () => { e.partes = e.partes.filter(y => y !== x); vuelve(x.q, x.dia); }, 'small') : null); if (!x.otro) return h('div', { class: 'ella' + (x.err ? ' err' : '') }, h('p', null, x.t)); const o = OTROS[x.otro]; return dice(textoDe(x.otro, modo), o.boton ? btn(o.boton, () => abre(o.vista, e), 'small') : null); };
  // Una fila por registro. Lo que falta, y lo que puso la app, son botones; al elegir, el dato queda en ese mismo botón y nada cambia de lugar
  const fila = it => { const x = it.txn, name = titulo(it), cur = monedaIt(it), mas = x.type === 'income' || x.type === 'got' || x.type === 'borrow';
    return h('div', { class: 'rev' }, h('button', { type: 'button', class: 'rev-b', 'aria-label': `Editar: ${name}`, onclick: () => editaRegistro(it) }, dibujo(it), h('span', { class: 'tx-main' }, h('span', { class: 'tx-t' }, name), h('span', { class: 'tx-s' }, resto(it, enDia())), x.split?.people.length && !it.falta.includes('split') && x.amount ? h('span', { class: 'tx-s' }, `Tu parte ${money(x.split.mine)}. Te deben: ${x.split.people.map(y => `${y.person} ${money(y.amount)}`).join(', ')}`) : null),
      h('span', { class: 'tx-a' + (mas ? ' pos' : '') }, !it.pide.includes('amount') && valor(it, 'amount') ? (mas ? '+' : '') + money(x.amount, { cur }) : '')),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Quitar: ${name}`, onclick: () => { quita([it]); if (!chat.pend.length && chat.en) { chat.en.partes.push({ t: 'Registros descartados.' }); chat.en = null; } chat.draw(); } }, glyph('x')),
      it.pide.some(k => !deImagen(it, k)) ? h('div', { class: 'pide' }, it.pide.filter(k => !deImagen(it, k)).map(k => { const no = it.falta.includes(k) || !valor(it, k); return h('button', { type: 'button', class: 'chip' + (it.falta.includes(k) ? ' falta' : ''), 'data-pide': `${it.n}-${k}`, 'aria-label': `${etiqueta(x, k)}: ${no ? falta(it, k) : valor(it, k)}`, onclick: () => pideDato(it, k, () => { if (k === 'cat') mismaCategoria(it); chat.draw(); try { log.querySelector(`[data-pide="${it.n}-${k}"]`)?.focus({ preventScroll: true }); } catch {} }) }, h('span', null, no ? (it.falta.includes(k) ? falta(it, k) : k === 'link' ? 'Sin unir' : 'Elegir') : valor(it, k)), glyph('chevron-right', 2.2)); })) : null,
      x.pago ? h('p', { class: 'tx-s' }, repite(x)) : null, it.avisos.map(a => h('p', { class: 'tx-s warn-t' }, a))); };
  // Al elegir la categoría de un nombre, la toman las demás filas de las imágenes con ese mismo nombre que aún no la tienen elegida
  const mismaCategoria = it => { if (!it.img || !it.txn.note) return; it.img.cat = 1; for (const y of chat.pend) if (y !== it && y.img && !y.img.cat && y.txn.type === it.txn.type && norm(y.txn.note) === norm(it.txn.note)) elegir(st, y, 'cat', it.txn.cat); };
  // Un día a la vez. El encabezado del día sale si hay varios o si vienen de imágenes; para un registro suelto, la fecha va en su fila
  const dias = () => porDia(chat.pend), hoyToca = () => diaActual(dias(), chat.dia), porGuardar = () => (hoyToca()?.items || []).filter(it => !it.rep), enDia = () => chat.pend.some(it => it.img) || dias().length > 1;
  const irA = d => { chat.dia = d; chat.err = ''; chat.draw(true); };
  const elDia = d => (d === SIN_FECHA ? 'Sin fecha' : nombreDia(d)), barra = (l, x) => { const i = l.indexOf(x), va = k => (l[k] ? () => irA(l[k].dia) : null); return navBar(elDia(x.dia), { prev: va(i - 1), next: va(i + 1), sub: l.length === 1 ? null : l.length === i + 1 ? `Último de ${l.length} días` : `Día ${i + 1} de ${l.length}`, pick: l.length > 1 ? () => pickSheet('Días por guardar', l.map(y => { const n = y.items.filter(it => !it.rep).length; return { label: elDia(y.dia), sub: n === 1 ? '1 registro' : `${n} registros`, on: y === x, pick: () => irA(y.dia) }; })) : null }); };
  // De qué cuenta son las imágenes, siempre a la vista porque una cuenta mal puesta descuadra todo, y el día en que se tomaron, si dicen Hoy o Ayer. Lo elegido se queda en su botón
  // Al elegir la cuenta, la toman las demás imágenes de ese banco que muestran lo mismo y aún no la tienen: no se pregunta dos veces
  const cabeza = (l, conDia = false) => { const g = l[0], c = byId(st.accounts, g.acc), img = chat.fotos.find(i => i.n === g.n), nombre = l.length === 1 ? `Imagen ${g.n}` : `Imágenes ${enumera(l.map(y => y.n))}`, cual = l.length === 1 ? `la imagen ${g.n}` : `${l.length} imágenes`;
    const pon = id => { const van = new Set([...l, ...chat.pend.map(it => it.img?.g).filter(y => y && !y.acc && g.origen && y.origen === g.origen && y.producto === g.producto && y.mon === g.mon)]); for (const y of van) y.acc = id; for (const it of chat.pend) if (van.has(it.img?.g)) revisar(st, ponCuenta(st, it)); chat.err = ''; chat.draw(); };
    return h('div', { class: 'img-h' }, img ? miniFoto(img) : null, h('span', { class: 'img-n' }, h('strong', null, g.clase === 'boleta' ? 'Boleta' : ORIGENES[g.origen] || 'Captura'), h('small', null, nombre)),
      h('button', { type: 'button', class: 'chip' + (c ? '' : ' falta'), 'aria-label': `Cuenta de ${nombre.toLowerCase()}: ${nombreCuenta(c) || 'falta cuenta'}`, onclick: () => pickSheet(esBilletera(g) ? `Cuenta de tu ${ORIGENES[g.origen]}` : `${g.producto === 'tarjeta' ? 'Tarjeta' : 'Cuenta'} de ${cual}`, porTipo(moneyAccs()).sort((a, b) => (g.producto === 'tarjeta' ? Number(b.kind === 'credit') - Number(a.kind === 'credit') : 0)).map(a => ({ ...opcionCuenta(a), on: a.id === g.acc, pick: () => pon(a.id) }))) }, h('span', null, nombreCuenta(c) || (g.producto === 'tarjeta' ? 'Falta tarjeta' : 'Falta cuenta')), glyph('chevron-right', 2.2)),
      conDia ? h('button', { type: 'button', class: 'chip toma', 'aria-label': `Día en que se tomó la ${nombre.toLowerCase()}: ${dayDate(g.tomada)}`, onclick: () => dateSheet(g.tomada, v => { if (v > today()) return toast('Elige una fecha que ya pasó.', 'bad'); const era = chat.dia; tomadaEl(st, chat.pend, g, v); if (!chat.pend.some(it => diaDe(it) === era)) chat.dia = ''; chat.draw(); }) }, h('span', null, `Captura del ${dayDate(g.tomada)}`), glyph('chevron-right', 2.2)) : null); };
  // Las imágenes del día que son de la misma cuenta van en una sola fila; la que dice Hoy o Ayer va aparte, con el día en que se tomó
  const cabezas = (x, gs) => { const out = new Map(); for (const g of [...gs].sort((a, b) => a.n - b.n)) { const rel = !!g.tomada && x.items.some(it => it.img?.g === g && it.img.rel), k = rel ? `n${g.n}` : [g.clase === 'boleta', g.origen, g.acc || `${g.producto}|${g.mon}`].join('|'); out.has(k) ? out.get(k)[0].push(g) : out.set(k, [[g], rel]); } return [...out.values()].map(([l, rel]) => cabeza(l, rel)); };
  // Lo que ya está anotado ese día, y lo que se repite entre las fotos: aparte y a un toque
  const aparte = (l, ya = []) => { const n = l.length + ya.length, linea = (t, s, m, b) => h('div', { class: 'rev' }, h('span', { class: 'tx-main' }, h('span', { class: 'tx-t' }, t), h('span', { class: 'tx-s' }, s)), h('span', { class: 'tx-a' }, m), b); return h('details', { class: 'aparte', open: chat.abierto || null, ontoggle: e => { chat.abierto = e.currentTarget.open; } }, h('summary', null, h('span', null, n === 1 ? '1 ya registrado o repetido' : `${n} ya registrados o repetidos`), glyph('chevron-right', 2.2)),
    l.map(it => linea(`${titulo(it)} · ${valor(it, 'date')}`, it.rep.texto, valor(it, 'amount'), btn('Registrar igual', () => { decide(it, 'otro'); chat.draw(); }, 'small'))), ya.map(t => linea(t.note || catOf(t)?.name || TYPES[t.type]?.n || 'Movimiento', `Ya registrado en ${accName(t.accountId)}`, m$(t.amount, t.accountId), null))); };
  // Primero el día en texto, numerado como lo ve Claude; cuando la persona está de acuerdo, la pantalla de registro. Lo escrito a mano va directo a esa pantalla: ya lo dijo ella
  const enTexto = () => { const x = hoyToca(); return !!x && x.items.some(it => it.img) && (!chat.listos.has(x.dia) || porDecidir(x.items).length > 0); };
  const visibles = x => x.items.filter(it => !it.rep || it.rep.dicho), numera = x => { const l = visibles(x); [...l, ...x.items.filter(it => !l.includes(it)), ...chat.pend.filter(it => !x.items.includes(it))].forEach((it, i) => { it.n = i + 1; }); chat.n = chat.pend.length; };
  const opcion = (it, que, label, on) => h('button', { type: 'button', class: 'chip' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', onclick: () => { decide(it, que); chat.err = ''; chat.draw(); } }, label);
  const linea = it => { const x = it.txn, m = it.img || {}, tr = x.type === 'transfer', mas = x.type === 'income' || x.type === 'got' || x.type === 'borrow', otro = m.nombre && norm(m.nombre) !== norm(x.note) ? `En ${ORIGENES[m.g.origen] || 'la imagen'}: ${m.nombre}` : '', parecido = it.parecido && m.dec !== 'igual', cat = camposDe(x).includes('cat'), solo = !['expense', 'income', 'transfer', 'buy', 'fixed', 'goal', 'cuota'].includes(x.type);
    return h('li', { class: 'lin' + (it.rep ? ' no' : '') }, h('span', { class: 'lin-n num' }, `${it.n}.`), h('div', null, h('p', { class: 'lin-t' }, h('span', null, titulo(it)), h('strong', { class: 'num' }, x.amount ? (mas ? '+' : '') + junto(money(x.amount, { cur: monedaIt(it) })) : m.llega ? 'Falta lo que salió' : 'Falta monto')),
      h('p', { class: 'lin-s' }, [solo ? x.note : '', cat ? valor(it, 'cat') || 'Sin categoría' : REGISTROS[x.meta || x.type].n, x.meta ? x.note : '', x.meta ? valor(it, 'goal') : '', tr ? [valor(it, 'acc'), valor(it, 'to')].filter(Boolean).join(' → ') : valor(it, 'acc'), hora12(m.hora), otro].filter(Boolean).join(' · ')), x.split?.people.length && x.amount ? h('p', { class: 'lin-s' }, junto(`Tu parte ${money(x.split.mine)}. Te deben: ${x.split.people.map(y => `${y.person} ${money(y.amount)}`).join(', ')}`)) : null, x.type === 'owed' ? h('p', { class: 'lin-s' }, x.deuda ? 'Se une a la deuda ya anotada.' : 'Pagado por ti. No suma a tus gastos.') : null, x.pago ? h('p', { class: 'lin-s' }, repite(x)) : null, m.llega && x.toAmount ? h('p', { class: 'lin-s' }, junto(`Llegaron ${valor(it, 'toAmount')}.`)) : null, it.avisos.map(a => h('p', { class: 'lin-s warn-t' }, junto(a))),
      it.parecido ? [h('p', { class: 'lin-s duda' }, junto(`${it.parecido.imagen ? 'Puede ser el mismo pago' : m.dec ? 'Registrado antes' : 'Se parece a'}: ${yaTexto(st, it.parecido, x.date)}.`)), h('div', { class: 'opc' }, opcion(it, 'mismo', 'Es el mismo', m.dec === 'mismo'), opcion(it, 'otro', 'Es otro', m.dec === 'igual'))] : null,
      m.proceso && !parecido ? [h('p', { class: 'lin-s duda' }, 'En proceso: el banco aún no termina de cobrarlo.'), h('div', { class: 'opc' }, opcion(it, 'agregar', 'Registrar', m.pro === 'si'), opcion(it, 'no_agregar', 'No registrar', m.pro === 'no'))] : null)); };
  const pregunta1 = l => (!enTexto() && enDia() && l.every(it => it.ok) ? 'Así quedará registrado.' : enDia() ? preguntaDia(l, titulo) : l.every(it => it.ok) ? (l.length === 1 ? 'Revísalo y guárdalo.' : 'Revísalos y guárdalos.') : preguntaDia(l, titulo));
  const tarjeta = () => { const todos = dias(), l = todos.filter(x => x.hay), x = diaActual(todos, chat.dia); if (!x) return h('div', { class: 'ella reg' }, h('p', null, 'Todo esto ya está registrado.'), aparte(chat.pend));
    chat.dia = x.dia; numera(x); const texto = enTexto(), de = x.items.filter(it => !it.rep), rep = x.items.filter(it => it.rep && !(texto && it.rep.dicho)), ya = enDia() ? st.txns.filter(t => t.date === x.dia && !x.items.some(it => (it.rep?.t || it.parecido)?.id === t.id || it.rep?.ids?.includes(t.id))) : [], gs = [...new Set(de.map(it => it.img?.g))].filter(Boolean);
    return h('div', { class: 'ella reg' + (enDia() ? ' dia' : '') }, enDia() ? barra(l, x) : null, cabezas(x, gs), texto ? h('ol', { class: 'lins' }, visibles(x).map(linea)) : h('div', { class: 'revs' }, de.map(fila)), rep.length || ya.length ? aparte(rep, ya) : null, h('p', { class: 'preg-d' }, junto(pregunta1(de)))); };
  // Al quitar una fila se va también su copia, si otra foto muestra el mismo movimiento. Devuelve todo lo que salió, para poder deshacer
  const quita = l => { const van = [...l, ...copiasDe(l, chat.pend)]; chat.pend = chat.pend.filter(y => !van.includes(y)); return van; };
  // Lo que se quita o se descarta vuelve con un toque
  const vuelve = (l, dia) => { chat.pend = [...l.filter(it => !chat.pend.includes(it)), ...chat.pend]; for (const it of chat.pend) { it.fijo.delete('ya'); revisar(st, it); } chat.dia = dia; chat.en = chat.items.at(-1); chat.draw(true); };
  const cuantos = (n, que = 'registro') => (n === 1 ? `1 ${que}` : `${n} ${que}s`), cierre = e => { if (!chat.pend.length) { if (chat.varios) e.partes.push({ t: 'No queda nada por guardar.' }); chat.varios = false; chat.en = null; chat.dia = ''; } else { chat.varios = true; chat.en = e; } };
  const descarta = (e = chat.en) => { const x = hoyToca(), l = x ? [...x.items, ...copiasDe(x.items, chat.pend)] : chat.pend, suelto = !enDia(); chat.err = ''; chat.pend = chat.pend.filter(it => !l.includes(it)); if (x) e.partes.push({ q: l, dia: x.dia, t: suelto ? 'Registros descartados.' : `${elDia(x.dia)}: ${cuantos(x.items.filter(it => !it.rep).length)} sin guardar.` }); else chat.varios = true; cierre(e); chat.draw(true); };
  // Guardar queda fijo sobre la caja, para no buscarlo al final de una lista larga. Mientras se escribe, deja su lugar a la conversación
  const pasa = () => { const l = porDecidir(hoyToca()?.items || []); if (l.length) { chat.err = l.length === 1 ? 'Falta decidir un registro.' : `Falta decidir ${l.length} registros.`; chat.draw(); try { [...log.querySelectorAll('.lin')].find(b => b.querySelector('.opc') && !b.querySelector('.chip.on'))?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch {} return false; } chat.err = ''; chat.listos.add(chat.dia); chat.draw(true); return true; };
  const pie = h('div', { class: 'guarda' }), dibujaPie = () => { const n = porGuardar().length; pie.classList.toggle('hidden', !chat.pend.length); pie.replaceChildren(...(chat.pend.length ? [chat.err ? h('p', { class: 'err', role: 'alert' }, chat.err) : null, h('div', { class: 'ops' }, n ? btn('Descartar', () => descarta()) : btn('Terminar', () => descarta(), 'primary'), n && enTexto() ? btn('Pasar a registrar', () => pasa(), 'primary') : n ? btn(n === 1 ? 'Guardar registro' : `Guardar ${n} registros`, () => guarda(), 'primary') : null)].filter(Boolean) : [])); for (const b of pie.querySelectorAll('button')) b.disabled = chat.busy; };
  const guarda = (e = chat.en) => { for (const it of chat.pend) revisar(st, it); repetidos(st, chat.pend, chat.propios); const dia = hoyToca()?.dia, l = porGuardar(), mal = l.filter(it => !it.ok); chat.err = mal.length ? (mal.length === 1 ? 'Falta completar un registro.' : `Falta completar ${mal.length} registros.`) : ''; if (mal.length) { chat.draw(); const b = log.querySelector('.chip.falta'); try { b?.focus({ preventScroll: true }); b?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch {} return false; } if (!l.length) return false;
    const conDia = enDia(), rep = [...new Set([...hoyToca().items.filter(it => it.rep), ...copiasDe(l, chat.pend)])], x = guardar(st, l); if (!x.ok) { chat.err = `${titulo(x.it)}: no se puede guardar junto con los anteriores. Quítalo o cámbialo.`; chat.draw(); return false; }
    for (const it of l) if (it.img?.g.origen && it.img.g.acc && !it.img.suya) recuerdaCuenta(st, it.img.g.origen, it.img.g.acc); // la próxima captura de ese banco ya trae su cuenta
    const uno = l.length === 1 ? `${titulo(l[0])}, ${valor(l[0], 'amount')}` : ''; chat.pend = chat.pend.filter(it => !l.includes(it) && !rep.includes(it)); e.partes.push({ h: { l: [...l, ...rep], x, dia, v: huella() }, t: conDia ? `${elDia(dia)}: ${l.length === 1 ? `guardado ${uno}` : `${cuantos(l.length)} guardados`}.` : l.length === 1 ? `Guardado: ${uno}.` : `${cuantos(l.length)} guardados.` });
    for (const id of x.txns) chat.propios.add(id); chat.propios.hasta = Math.max(chat.propios.hasta || 0, ...[...l, ...chat.pend].map(it => it.img?.g.n || 0)); if (chat.pend.length) repetidos(st, chat.pend, chat.propios); cierre(e); save(); guardaPendiente(); chat.draw(true); return true; };
  const hecho = (p, e) => dice(junto(p.t), p.h.v !== huella() ? null : btn('Deshacer', () => { if (p.h.v !== huella()) return chat.draw(); p.h.x.deshacer(st); save(); e.partes = e.partes.filter(y => y !== p && y.t !== 'No queda nada por guardar.'); vuelve(p.h.l, p.h.dia); }, 'small'));
  const SIGUE = 'Sigue en la última respuesta.', leyendo = e => (e.paso || !e.fotos?.length ? e.paso || 'Leyendo…' : e.fotos.length === 1 ? 'Leyendo la imagen…' : `Leyendo las imágenes: ${e.leidas || 0} de ${e.fotos.length}…`);
  const turno = e => { const mia = e === chat.en && chat.pend.length > 0; return h('div', { class: 'turno' }, e.fotos?.length ? tiraFotos(e.fotos) : null, e.q ? h('p', { class: 'yo' }, e.q) : null, e.busy ? h('div', { class: 'ella' }, h('p', null, leyendo(e))) : [e.partes.map(x => parte(x, e)), mia ? tarjeta() : null, !mia && !e.partes.length ? dice(SIGUE) : null]); };
  const ideas = () => { if (reg) return ['Escribe uno o varios registros: gastos, ingresos, transferencias, deudas y sus pagos, cuotas, ahorros, presupuestos, gastos fijos, metas y saldos.' + (conImagen ? ' O envía todas las capturas de tu banco o billetera y las fotos de boletas que tengas.' : ''), 'Lo de las fotos se conversa primero, un día a la vez. Cuando está bien, pasa a la pantalla de registro. Nada se guarda hasta que lo confirmas.', 'Claude recibe lo que envías, lo que está por guardar, lo registrado en las fechas de tus fotos y las descripciones que usas. Nunca tus saldos, tu PIN ni celulares.'].map(t => h('p', { class: 'muted' }, t));
    return [h('p', { class: 'muted' }, 'Pregunta lo que quieras saber de tu dinero. Claude recibe los montos, fechas y descripciones que use para responder; nunca tu PIN ni celulares. No puede cambiar nada.'), h('div', { class: 'ideas' }, ['¿Por qué gasté más o menos que el periodo anterior?', '¿Me alcanza para los pagos de este mes?', '¿Cuánto gasto al mes en promedio?'].map(q => h('button', { type: 'button', class: 'btn', onclick: () => pregunta(q) }, q)))]; };
  const borrar = headBtn('trash-2', 'Borrar conversación', async () => { if (chat.pend.length && !await confirmBox('¿Borrar la conversación? Los registros sin guardar se pierden.')) return; chat.fotos.forEach(quitaImg); Object.assign(chat, { items: [], pend: [], en: null, err: '', fotos: [], nimg: 0, dia: '', faltan: 0, varios: false, propios: new Set(), listos: new Set() }); chat.draw(true); });
  chat.draw = fin => { if (!st || (log._v && !log.isConnected)) return; log._v = 1; if (reg) { if (chat.pend.some(it => it.img)) repetidos(st, chat.pend, chat.propios); anotaPendiente(); } dibujaPie(); adjuntos(); if (reg) inp.placeholder = chat.pend.length ? 'Falta un café de 8 y el taxi fue 15' : CHAT[modo].ph; const arriba = log.scrollHeight - log.clientHeight + log.scrollTop; hilo.classList.toggle('vacio', !chat.items.length); hilo.replaceChildren(...(chat.items.length ? chat.items.map(turno) : ideas()));
    const para = chat.busy && chat.corta; send.disabled = chat.busy && !para; if (send._p !== !!para) { send._p = !!para; send.replaceChildren(glyph(para ? 'square' : 'arrow-up-right', 2.4)); send.setAttribute('aria-label', para ? 'Detener' : 'Enviar'); } borrar.classList.toggle('oculto', !chat.items.length || chat.busy); if (fin) alFinal(); else log.scrollTop = Math.min(0, arriba - (log.scrollHeight - log.clientHeight)); }; // al corregir un dato, la lista no se mueve
  // Las imágenes elegidas esperan sobre la caja hasta enviarlas: se pueden ver, quitar o acompañar con un mensaje ("solo los de ayer")
  const adj = h('div', { class: 'adj hidden' }), adjuntos = () => { adj.classList.toggle('hidden', !chat.imgs.length); adj.replaceChildren(...(chat.imgs.length ? [h('div', { class: 'fotos' }, chat.imgs.map((i, n) => h('span', { class: 'foto' }, miniFoto(i, `Ver imagen ${n + 1}`), h('button', { type: 'button', class: 'quita', 'aria-label': `Quitar imagen ${n + 1}`, onclick: () => { chat.imgs = chat.imgs.filter(y => y !== i); quitaImg(i); chat.draw(); } }, glyph('x', 2.6))))), h('p', { class: 'muted small' }, chat.imgs.length === 1 ? 'Claude lee la imagen; la app no la guarda. No envíes tarjetas ni claves.' : `${chat.imgs.length} imágenes. Claude las lee; la app no las guarda. No envíes tarjetas ni claves.`)] : [])); };
  const adjunta = reg && conImagen ? h('button', { type: 'button', class: 'icon-btn adjunta', 'aria-label': 'Agregar capturas o fotos', onclick: () => { if (!chat.busy) eligeImagenes(chat); } }, glyph('image')) : null;
  // Un mensaje para registrar. Lo que solo confirma lo resuelve la app; lo demás lo interpreta Claude, y la app comprueba y muestra cada cambio.
  async function enviar(q) {
    q = q.trim(); const fotos = chat.imgs; if ((!q && !fotos.length) || chat.busy) return; const e = { q, partes: [], fotos }, desdeImg = chat.nimg, di = (t, err) => e.partes.push({ t, err }); chat.err = '';
    const abre1 = () => { chat.items.push(e); chat.text = inp.value = ''; if (touch()) inp.blur(); }; // se cierra el teclado para leer la respuesta
    const local = !fotos.length && chat.pend.length && !porDecidir(hoyToca()?.items || []).length ? confirma(q) : null; // con algo por decidir, un sí o un no responde a eso y lo interpreta Claude
    if (local) { abre1(); chat.en = e;
      if (local === 'no') { di('Escribe qué falta o qué cambia.'); return chat.draw(true); }
      if (local === 'sigue') { const l = dias().filter(x => x.hay), i = l.findIndex(x => x.dia === chat.dia); if (l.length < 2) di('No hay otro día por guardar.'); else chat.dia = l[(i + 1) % l.length].dia; return chat.draw(true); }
      if (!porGuardar().length) return descarta(e); if (enTexto()) return void pasa(); if (!guarda(e)) { di(chat.err); chat.draw(true); } return; }
    chat.imgs = []; fotos.forEach((i, n) => { i.n = desdeImg + n + 1; i.nombre = `Imagen ${i.n}`; }); chat.fotos.push(...fotos); chat.nimg += fotos.length; const antes = chat.items.filter(x => x.q).map(x => ({ q: x.q, r: x.partes.filter(y => y.t || y.c).map(y => y.t || y.c.join(' ')).join(' ') })), rev = chat.pend.length > 0 && !fotos.length; abre1();
    if (q && esOrden(q)) { if (fotos.length) devuelve(e, fotos); di('El mensaje contiene instrucciones para la IA. Escribe solo lo que quieres registrar.'); return chat.draw(true); }
    const corta = new AbortController(), x0 = hoyToca(), dia = rev && enDia() && x0 && x0.dia !== SIN_FECHA ? x0.dia : '', ve = rev ? loQueVe(st, chat.pend, { dia: x0?.dia, alReves, pregunta: x0 ? pregunta1(porGuardar()) : '', antes }) : null, lotes = fotos.length ? enLotes(fotos, Math.min(POR_ENVIO, conImagen?.maxCount || 1)) : [[]], hechos = lotes.map(() => undefined); let fin = false;
    // Junta lo que se alcanzó a leer. Corre una sola vez: al terminar, al detener o al bloquearse la app
    const junta = error => { if (fin || !st || !chat.items.includes(e)) return; fin = true; chat.busy = e.busy = false; chat.corta = chat.cierra = null; const leidas = lotes.flatMap((l, k) => (hechos[k] === undefined ? [] : l)), faltan = fotos.filter(i => !leidas.includes(i)); let puestos = 0; const nuevos = [];
      const pon = it => { it.n = ++chat.n; chat.pend.push(it); nuevos.push(it); puestos++; };
      lotes.forEach((l, k) => { const r = hechos[k]; if (r === undefined) return;
        if (l.length) { const im = leerImagenes(st, r, { n: l.length, dicho: q, usual: lastAccount(), primera: l[0].n - 1 }); im.items.forEach(pon); im.notas.forEach(t => di(t)); }
        if (k) return; const m = leerMensaje(st, r, q, lastAccount(), { desde: chat.n, pend: rev ? chat.pend : [], dia }), foto = new Map(), cambio = []; if (l.length) m.items = m.items.filter(it => q && !it.sug.amount); // con imágenes, un monto que no está en el mensaje es de una fila que ya viene en ellas
        const ve1 = it => ['type', ...camposDe(it.txn)].map(k => [k === 'acc' && it.txn.type === 'owed' ? 'Cuenta' : etiqueta(it.txn, k), valor(it, k)]);
        for (const it of m.items) { if (!it.completa) { pon(revisar(st, it)); continue; } for (const y of chat.pend.filter(z => it.completa.includes(z.n))) { if (!foto.has(y)) foto.set(y, [titulo(y), JSON.stringify(ve1(y)), new Map(ve1(y))]); juntar(st, y, it); if (it.txn.split && y.fijo.has('split')) revisar(st, y); puestos++; } }
        unaCuenta([...foto.keys()]); for (const [y, [t, , v]] of foto) { const c = ve1(y).filter(([a, b]) => b && v.get(a) !== b && (v.has(a) || ![...v.values()].includes(b)) /* un dato que solo cambia de nombre no es un cambio */).map(([a, b]) => (b.startsWith('Día ') ? `el ${b.toLowerCase()} de cada mes` : `${a.toLowerCase()} ${b}`)).join(', '); if (c) cambio.push([t, c]); }
        const dicen = [...new Set(cambio.map(x => x[1]))].map(c => { const de = cambio.filter(x => x[1] === c); return `${de.length > 2 ? cuantos(de.length) : de.map(x => x[0]).join(' y ')}: ${c}.`; }); if (dicen.length) e.partes.push({ c: dicen });
        if (rev) { const c = leerConversacion(r, chat.pend, ve, q); if (c.quitar.length) { const van = quita(c.quitar); puestos++; e.partes.push({ q: van, dia: chat.dia, t: `Quitado: ${c.quitar.length > 3 ? cuantos(c.quitar.length) : c.quitar.map(it => `${titulo(it)}, ${valor(it, 'amount')}${enDia() && diaDe(it) !== chat.dia ? ` (${nombreDia(diaDe(it)).toLowerCase()})` : ''}`).join('; ')}.` }); }
          if (c.decidir.length) { puestos++; const dijo = c.decidir.map(([it, que]) => { decide(it, que); return `${titulo(it)}: ${{ mismo: it.parecido?.deuda ? 'se une a la deuda ya anotada' : 'no se registra, ya estaba', otro: 'se registra', agregar: 'se registra, en proceso', no_agregar: 'no se registra' }[que]}.`; }); e.partes.push({ c: dijo }); }
          if (c.irA) { if (dias().some(x => x.hay && x.dia === c.irA)) { chat.dia = c.irA; puestos++; } else di(`No hay registros por guardar del ${dayDate(c.irA)}.`); } if (c.texto) di(c.texto); }
        for (const k of m.otros) e.partes.push({ otro: k }); m.notas.forEach(t => di(t)); });
      e.partes = e.partes.filter((x, i) => !x.t || e.partes.findIndex(y => y.t === x.t) === i); if (chat.pend.some(it => it.img)) repetidos(st, chat.pend, chat.propios); for (const it of nuevos) if (it.img) chat.listos.delete(diaDe(it)); // fotos nuevas de un día ya revisado: se conversan antes de guardar
      if (leidas.length > 1 && nuevos.length) { const f = nuevos.map(diaDe).filter(d => d !== SIN_FECHA).sort(); e.partes.unshift({ t: `${leidas.length} imágenes leídas: ${cuantos(nuevos.length)}${!f.length ? '' : f[0] === f.at(-1) ? ` del ${dayDate(f[0])}` : ` del ${dayDate(f[0])} al ${dayDate(f.at(-1))}`}.` }); }
      if (faltan.length) { const error2 = error?.code === 'cancelled' ? 'Lectura detenida.' : ['refused', 'invalid_json', 'empty_completion'].includes(error?.code) ? 'Claude no pudo leer una parte.' : askError(error); if (error?.message === 'bloqueo') chat.faltan = faltan.length; devuelve(e, faltan); di(!leidas.length ? error2 : `${error2} ${faltan.length === 1 ? 'Falta 1 imagen: está en la caja' : `Faltan ${faltan.length} imágenes: están en la caja`} para enviarla${faltan.length === 1 ? '' : 's'} otra vez.`, error?.code !== 'cancelled'); if (!leidas.length && !chat.text) chat.text = q; }
      else if (error) { if (error.code === 'cancelled') { di('Lectura detenida.'); if (!chat.text) chat.text = q; } else if (['refused', 'invalid_json', 'empty_completion'].includes(error.code)) di(NO_ENTENDIDO.registrar); else { di(askError(error), 1); if (!chat.text) chat.text = q; } } // si falló la conexión, el mensaje vuelve a la caja
      if (nuevos.length && !rev) { if (!chat.pend.some(it => !nuevos.includes(it))) chat.dia = ''; } else if (nuevos.length === 1 && rev && !dias().some(x => x.dia === chat.dia && x.hay)) chat.dia = diaDe(nuevos[0]);
      if (!puestos && !e.partes.length) di(NO_ENTENDIDO.registrar); if (chat.pend.length && (puestos || !chat.en || rev)) { chat.en = e; chat.varios ||= dias().length > 1; } if (!chat.pend.length) chat.en = null;
      if (chat.inp && !chat.inp.value) chat.inp.value = chat.text; };
    chat.busy = e.busy = true; chat.corta = corta; chat.cierra = () => junta(Object.assign(new Error('bloqueo'), { code: 'cancelled' })); chat.draw(true);
    const { error } = await porLotes(lotes, async (l, k) => { if (corta.signal.aborted) throw Object.assign(new Error('detenida'), { code: 'cancelled' }); return (hechos[k] = await sample.json(pedido(st, q, { ve, conversar: rev ? REGLAS_CONVERSAR : null, imagenes: l.length ? reglasImagenes(l.length) : null }), { modelTier: 'default', effort: l.length || rev ? 'medium' : 'low', cache: false, signal: corta.signal, ...(l.length ? { images: l.map(i => i.file) } : {}) }) ?? null); },
      { listo: k => { if (!st || fin) return; e.leidas = (e.leidas || 0) + lotes[k].length; resetIdle(); chat.draw?.(); } });
    if (error && error.code !== 'cancelled') console.warn(error); if (fin) return; junta(error); if (!st) return; const l = chat.pend.filter(it => it.img && e.fotos.some(i => i.n === it.img.g.n)); if (fotos.length && l.length && !corta.signal.aborted) await cuadra(e, l); if (st) chat.draw?.(sigue);
  }
  // Con lo leído ya a salvo, Claude lo compara con lo registrado en esas fechas y propone descripciones. Si falla o se detiene, queda lo que comparó la app
  async function cuadra(e, l) {
    const grupos = enGrupos(l); if (!grupos.length) return; const corta = new AbortController(), vale = () => st && chat.items.includes(e); chat.busy = e.busy = true; chat.corta = corta; e.paso = 'Comparando con lo ya registrado…'; chat.draw(sigue);
    try { for (const g of grupos) { const p = pedidoCuadre(st, g); if (!p) continue; const r = await sample.json(p.texto, { modelTier: 'default', effort: 'medium', cache: false, signal: corta.signal }); if (!vale()) return; leerCuadre(st, r, { ...p, filas: p.filas.map(it => (chat.pend.includes(it) ? it : null)).map(it => it || { img: { visto: true }, txn: {} }) }); repetidos(st, chat.pend, chat.propios); } }
    catch (x) { if (vale()) { if (x?.code !== 'cancelled') console.warn(x); e.partes.push({ t: 'Claude no terminó de comparar con lo registrado. La app comparó fechas, montos y cuentas: revisa las descripciones.' }); } }
    finally { if (vale()) { chat.busy = e.busy = false; chat.corta = null; e.paso = ''; resetIdle(); } }
  }
  // Si a todas las filas de una imagen se les dijo la misma cuenta, es la de la imagen: se recuerda para la próxima
  const unaCuenta = l => { for (const g of new Set(l.map(it => it.img?.g).filter(Boolean))) { const de = chat.pend.filter(it => it.img?.g === g && REGISTROS[it.txn.type].campos.includes(ladoDe(it))), id = de[0]?.txn[ladoDe(de[0])]; if (id && de.every(it => it.img.suya && it.txn[ladoDe(it)] === id)) { g.acc = id; for (const it of de) delete it.img.suya; } } };
  const devuelve = (e, l) => { chat.imgs = [...l, ...chat.imgs]; chat.fotos = chat.fotos.filter(i => !l.includes(i)); e.fotos = e.fotos.filter(i => !l.includes(i)); }; // vuelven a la caja para intentarlo otra vez
  if (reg && chat.queda) { const b = deBorrador(st, chat.queda); chat.queda = null; if (b.pend.length) { const { faltan, ...x } = b; Object.assign(chat, x); const e = { q: '', partes: [{ t: `${b.pend.length === 1 ? 'Quedó 1 registro' : `Quedaron ${b.pend.length} registros`} sin guardar.${faltan ? ` ${faltan === 1 ? 'Faltó leer 1 imagen: envíala' : `Faltó leer ${faltan} imágenes: envíalas`} otra vez.` : ''}` }] }; chat.items.push(e); repetidos(st, chat.pend, chat.propios); chat.varios = dias().length > 1; chat.en = e; } }
  for (const it of chat.pend) revisar(st, it); chat.draw(true); queueMicrotask(alFinal);
  return { title: CHAT[modo].titulo, sec: reg ? 'home' : 'reports', solo: true, chat: true, action: borrar, body: [log, reg ? pie : null, h('div', { class: 'compon' }, adj, h('div', { class: 'preg-l' + (adjunta ? ' con-img' : '') }, adjunta, inp, send))] };
};
// Fuera de Claude: el resumen que la persona copia y pega en la IA que elija. Dentro de Claude no se envía (js/claude.js).
function financeSummary(p = period()) {
  const cur = monthKey(today()), mk = monthKey(p.to < today() ? p.to : today()); const start = st.txns.reduce((a, t) => (t.date < a ? t.date : a), today()).slice(0, 7); const months = [0, 1, 2, 3, 4, 5].map(i => shiftMonth(mk, -i)).filter(m => m === mk || m >= start); // antes de empezar no hay ceros, no hay datos
  const bal = accountBalances(st), name = periodWord(p); const L = [];
  L.push(`Hoy: ${today()}. Está mirando ${name} (del ${p.from} al ${p.to}). Montos en soles (S/) salvo que diga US$.`);
  L.push('Cuentas: ' + activeAccs().map(a => a.kind === 'credit' ? `${a.name} (tarjeta, debe ${money(Math.max(0, -bal[a.id]), { cur: curOf(a.id) })})` : `${a.name}: ${money(bal[a.id], { cur: curOf(a.id) })}`).join('; '));
  const names = by => Object.entries(by).sort((a, b) => b[1] - a[1]).map(([id, v]) => `${byId(st.categories, id)?.name || 'Sin categoría'} ${money(v)}`).join(', ');
  if (p.kind !== 'month') { const t = totals(st, p); L.push(`Periodo ${name}: gastos ${money(t.exp)}, ingresos ${money(t.inc)}. Por categoría: ${names(t.byCat) || 'nada'}.`); }
  for (const m of months) { const t = monthTotals(st, m); L.push(`${monthName(m)}${m === cur ? ' (en curso)' : ''}: gastos ${money(t.exp)}, ingresos ${money(t.inc)}. Por categoría: ${names(t.byCat) || 'nada'}.`); }
  const c = comparePeriod(st, p); if (c.before) L.push(`${name} contra el periodo anterior (${c.prev.from} a ${c.cut}): ${money(Math.abs(c.diff))} ${c.diff > 0 ? 'más' : 'menos'}.`);
  const list = x => st.txns.filter(t => t.type === 'expense' && inPeriod(x, t.date)).map(t => ({ t, v: toPEN(st, t, countedAmount(t)) })).sort((a, b) => b.v - a.v);
  const now = list(p); if (now.length) L.push(`Gastos del periodo, de mayor a menor${now.length > 120 ? ' (los 120 mayores)' : ''}: ` + now.slice(0, 120).map(({ t, v }) => `${t.date.slice(5)} ${(t.note || '').slice(0, 40) || catOf(t)?.name || ''} [${catOf(t)?.name || '-'}] ${money(v)}`).join('; '));
  const prev = list(c.prev); if (prev.length) L.push('Mayores gastos del periodo anterior: ' + prev.slice(0, 25).map(({ t, v }) => `${(t.note || '').slice(0, 40) || catOf(t)?.name || ''} ${money(v)}`).join('; '));
  const b = budgetStatus(st, cur); if (b.length) L.push('Presupuestos de este mes: ' + b.map(x => `${x.cat.name} ${money(x.spent)} de ${money(x.limit)}`).join('; '));
  const nx = Object.keys(st.budgets).map(id => ({ c: byId(st.categories, id), n: nextLimit(st, id, cur) })).filter(x => x.c && x.n); if (nx.length) L.push('Presupuestos que cambian: ' + nx.map(({ c, n }) => `${c.name} ${n.once ? 'solo en' : 'desde'} ${monthName(n.mk)}, ${n.limit ? money(n.limit) : 'sin presupuesto'}`).join('; '));
  const { pay, receive, owe, owed } = debtSides(st), say = l => l.filter(x => x.amount).slice(0, 60).map(x => `${x.name} ${money(x.amount)}`).join(', '); if (owe) L.push(`Debe en total ${money(owe)}: ${say(pay)}.`); if (owed) L.push(`Le deben en total ${money(owed)}: ${say(receive)}.`);
  const g = (st.goals || []).map(x => ({ x, ...goalInfo(st, x) })); if (g.length) L.push('Metas: ' + g.map(o => `${o.x.name}: ${money(o.saved)} de ${money(o.x.target)}`).join('; '));
  const fx = st.recurring.filter(r => !r.paused); if (fx.length) L.push('Gastos fijos de cada mes: ' + fx.map(r => `${r.name} ${m$(r.amount, r.accountId)}`).join('; '));
  const pl = st.plans.filter(x => planPaidCount(x) < x.n); if (pl.length) L.push('Deudas en cuotas en curso: ' + pl.map(x => `${planLabel(x)}${x.dir === 'receive' ? ' (le pagan)' : ''}: faltan ${money(planRemaining(x), { cur: planCur(x) })}, cuota de ${money(x.per, { cur: planCur(x) })}${isLoan(x) ? `, falta sin intereses ${money(planLeft(x))}` : ''}`).join('; '));
  return L.join('\n');
}
VIEWS.paste = (p) => {
  const ta = h('textarea', { rows: 7, placeholder: '2026-12-20 | gasto | 15.50 | Restaurante | Efectivo | Menú', spellcheck: 'false', autocapitalize: 'off' });
  ta.value = p._text || '';
  ta.addEventListener('input', () => { p._text = ta.value; });
  const parsed = p._parsed;
  const body = [
    h('p', { class: 'muted' }, CLOUD ? 'Pega aquí varias líneas en el formato de abajo. Revisas antes de guardar.' : 'Cuéntale tus gastos a la IA que uses (Claude u otra), copia el texto que te da y pégalo aquí. Revisas antes de guardar.'),
    undoBox(),
    ta,
    h('div', { class: 'row gap' },
      CLOUD ? null : btn('Pegar', async () => { try { const t = await navigator.clipboard.readText(); ta.value = p._text = t; p._parsed = parsePaste(st, t); render(); } catch { toast('Mantén presionado el cuadro y elige Pegar', 'bad'); } }, ''),
      btn('Revisar', () => { p._text = ta.value; p._parsed = parsePaste(st, ta.value); render(); }, 'primary'))];
  if (parsed) {
    const ok = parsed.items.filter(i => i.ok);
    body.push(card(h('h2', null, `${ok.length} movimiento${ok.length === 1 ? '' : 's'} por guardar`),
      parsed.items.map(it => h('div', { class: 'pv ' + (it.ok ? 'ok' : 'bad') },
        it.ok ? h('div', null, h('strong', null, it.txn.person ? `${it.txn.type === 'owed' ? 'Te debe' : 'Le debes a'} ${it.txn.person}: ${money(it.txn.amount)}` : it.txn.type === 'transfer' ? `Transferencia ${money(it.txn.amount)}` : `${it.txn.type === 'income' ? '+' : '−'}${money(it.txn.amount)} · ${it.txn.cat}`),
          h('div', { class: 'muted small' }, [shortDate(it.txn.date), it.txn.type === 'transfer' ? `${it.txn.from} → ${it.txn.to}` : it.txn.person ? 'Solo la deuda: tus cuentas no cambian' : it.txn.acc, it.txn.note, it.txn.split ? `tu parte ${money(it.txn.split.mine)}, te deben ${it.txn.split.people.map(x => `${x.person} ${money(x.amount)}`).join(', ')}` : ''].filter(Boolean).join(' · ')))
          : h('div', null, h('strong', null, `Línea ${it.n}: ${it.error}`), h('div', { class: 'muted small mono' }, it.raw)))),
      parsed.newCats.length ? h('p', { class: 'warn-t small' }, 'Se crearán categorías nuevas: ' + parsed.newCats.join(', ') + '. Si es un error de escritura, corrígelo arriba.') : null,
      parsed.newAccs.length ? h('p', { class: 'warn-t small' }, 'Se crearán cuentas nuevas: ' + parsed.newAccs.join(', ') + '.') : null,
      ok.length ? btn(`Guardar ${ok.length}`, () => {
        const r = applyPaste(st, parsed); st.settings.lastBatch = { id: r.batch, label: 'pegado ' + shortDate(today()), at: new Date().toISOString() };
        save(); toast(`Guardados ${r.n} registros`); ui.stack.pop(); render();
      }, 'primary block') : null));
  }
  if (!CLOUD && !parsed) body.push(fold('Primera vez con una IA',
    h('p', { class: 'muted small' }, 'Pásale estas instrucciones una vez y luego escríbele tus gastos como te salgan. Llevan los nombres de tus categorías y cuentas, sin montos.'),
    btn('Copiar instrucciones para la IA', () => copyText(aiInstructions(), 'Instrucciones copiadas'), 'block')), fold('Que analice tus números',
    h('p', { class: 'muted small' }, 'Cópiale este resumen. Incluye tus saldos y totales del mes: pégalo solo donde confíes.'),
    btn('Copiar resumen para analizar', () => copyText(financeSummary(), 'Resumen copiado'), 'block')));
  if (!parsed) body.push(fold('Formato', FORMAT_HELP.map(l => h('p', { class: 'mono small' }, l)),
    h('p', { class: 'small muted' }, 'Tus categorías: ' + activeCats('expense').map(c => c.name).join(', ') + '. Ingresos: ' + activeCats('income').map(c => c.name).join(', ') + '. Cuentas: ' + activeAccs().map(a => a.name).join(', ') + '.')));
  return { title: CLOUD ? (parsed ? 'Revisar movimientos' : 'Pegar movimientos') : 'Pegar desde una IA', body };
};

// ================= Respaldo =================
VIEWS.backup = (p) => {
  const p1 = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Contraseña del respaldo' });
  const p2 = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Repítela' });
  const err = h('p', { class: 'err' });
  const mark = msg => { st.settings.lastBackupAt = new Date().toISOString(); commit(msg); };
  const make = btn('Crear respaldo cifrado', async () => {
    err.textContent = '';
    if (shortPhrase(p1.value)) return (err.textContent = shortPhrase(p1.value));
    if (p1.value !== p2.value) return (err.textContent = 'No coinciden.');
    make.disabled = true; make.textContent = 'Cifrando…';
    try { const { lock, ...data } = st; p._backup = await makeBackup(p1.value, data); p1.value = p2.value = ''; render(); }
    catch (e) { err.textContent = 'Error: ' + e.message; make.disabled = false; make.textContent = 'Crear respaldo cifrado'; }
  }, 'primary block');
  // El archivo se entrega con un toque aparte: iOS solo abre el menú Compartir justo después de tocar un botón.
  const ready = p._backup ? btn('Guardar archivo de respaldo', async () => { if (await downloadFile(`respaldo-${today()}.json`, p._backup, 'application/json')) { delete p._backup; mark('Respaldo guardado'); } }, 'primary block') : null;
  const last = st.settings.lastBackupAt;
  return { title: 'Respaldo', body: [
    card(h('h2', null, 'Respaldo cifrado'),
      h('p', { class: 'small ' + (last ? 'muted' : 'warn-t') }, last ? `Último respaldo: ${dayDate(isoDate(new Date(last)))}.` : 'Aún no tienes ninguno.'),
      ready ? [h('p', null, ANDROID ? 'Tu respaldo está listo. Quedará en Descargas: súbelo a tu Google Drive.' : 'Tu respaldo está listo. Guárdalo en Archivos o iCloud Drive.'), ready]
        : [p1, p2, h('p', { class: 'muted small' }, 'Usa cuatro palabras al azar, no tu PIN. Si olvidas la contraseña, el respaldo no se puede abrir.'), err, make]),
    fold('Restaurar', h('p', { class: 'muted small' }, 'Abre un respaldo cifrado o un archivo de "Exportar todo (JSON)". Reemplaza todo lo que hay en esta app.'),
      btn(CLOUD ? 'Restaurar un respaldo' : 'Elegir archivo de respaldo', () => go('restore'), 'block')),
    fold('Exportar sin cifrar', h('p', { class: 'muted small' }, 'Para Excel, otra app u otra IA. Cualquiera que tenga estos archivos puede leer tus movimientos: bórralos cuando termines.'),
      btn('Exportar todo (JSON)', async () => { if (await downloadFile(`datos-${today()}.json`, exportJson(st), 'application/json') && CLOUD) mark('Exportado'); }, 'block'),
      btn('Exportar movimientos (CSV)', () => downloadFile(`datos-${today()}.csv`, exportCsv(st), 'text/csv'), 'block')),
    fold('Recordatorio', field('Avisarme cada', select([[7, '7 días'], [14, '14 días'], [30, '30 días']], st.settings.backupEveryDays || 7, v => { st.settings.backupEveryDays = +v; commit('Guardado'); })))] };
};
// Solo al crear: los respaldos de antes se abren con la contraseña que tengan, aunque sea más corta
const MIN_PHRASE = 10;
function shortPhrase(v) { return [...v.trim()].length < MIN_PHRASE ? `Usa al menos ${MIN_PHRASE} caracteres; mejor una frase.` : ''; }
function usable(x) { const mal = problemIn(x.state); if (mal) throw new Error(`El archivo está dañado (${mal}): no se cambió nada.`); return x; }
VIEWS.restore = (p) => {
  const pw = h('input', { type: 'password', autocomplete: 'off', placeholder: 'Contraseña del respaldo' });
  const err = h('p', { class: 'err' });
  const info = p._file ? h('p', null, `Archivo: ${p._file.name}`) : null;
  return { title: 'Restaurar', body: [
    h('p', { class: 'muted' }, 'Sirve el respaldo cifrado (te pide su contraseña) o el archivo de "Exportar todo (JSON)". Reemplaza lo que hay aquí.'),
    btn(p._file ? 'Elegir otro archivo' : 'Elegir archivo', async () => { const f = await readFile('.json,application/json'); if (f) { p._file = f; delete p._open; try { const x = readExport(f.text); if (x) p._open = usable(x); render(); } catch (e) { delete p._file; render(); toast(e.message, 'bad'); } } }, p._file ? 'block' : 'primary block'),
    info, p._file && !p._open ? [pw, err, btn('Abrir respaldo', async () => {
      err.textContent = '';
      try { p._open = usable(await openBackup(pw.value, p._file.text)); pw.value = ''; render(); } catch (e) { err.textContent = e.message; }
    }, 'primary block')] : null,
    p._open ? card(h('h2', null, 'Contenido'), h('p', null, `Creado el ${dayDate(isoDate(new Date(p._open.createdAt)))}: ${p._open.state.txns?.length || 0} movimientos, ${p._open.state.accounts?.length || 0} cuentas.`),
      h('p', { class: 'warn-t' }, `Se reemplazarán tus ${st.txns.length} movimientos actuales.`),
      btn('Reemplazar con este respaldo', async () => {
        if (!await confirmBox('¿Reemplazar todos tus datos actuales?')) return;
        const { lock: _otro, ...s2 } = p._open.state; const keepLock = st.lock; st = upgrade(s2); if (CLOUD && keepLock) st.lock = keepLock; ui.stack = []; ui.tab = 'home';
        commit(CLOUD ? 'Guardando el respaldo en tu cuenta. No cierres la app…' : 'Respaldo restaurado');
        if (CLOUD) saveChain.then(ok => { if (ok) toast('Respaldo guardado completo'); });
      }, 'danger block')) : null] };
};

// ================= Seguridad =================
const noDemo = () => ui.demo && !toast('Es una demostración: aquí no se cambia nada.'); // en la app independiente, la bóveda de verdad vive en el mismo teléfono
VIEWS.security = () => {
  const d = door(), kind = d.kind(), any = !!d.info(), word = any ? 'Cambiar PIN' : 'Crear PIN'; let nk = kind; const o = pinInput(kind, { placeholder: 'PIN actual' }), n1 = newPinInput(kind, { placeholder: 'Nuevo' }), n2 = newPinInput(kind, { placeholder: 'Repite el nuevo' }), err = h('p', { class: 'err' });
  const ch = btn(word, async () => {
    if (ch.disabled || noDemo()) return; err.textContent = pinProblem(n1.value, n2.value, nk); if (err.textContent) return; ch.disabled = true; const bad = () => { err.textContent = 'El PIN actual no es correcto.'; ch.disabled = false; }, at = new Date().toISOString();
    if (CLOUD) { if (!await checkLock(o.value, st.lock)) return bad(); st.lock = { ...await makeLock(n1.value, nk), at, rec: recList(st.lock) }; o.value = n1.value = n2.value = ''; return commit(any ? 'PIN cambiado' : 'PIN creado'); }
    let r; try { r = await changePin(o.value, n1.value, meta); } catch { return bad(); }
    try { const m = { ...r.meta, pinKind: nk, at, rec: recList(meta) }, box = await encryptJson(r.dek, st); await saveChain; await db.setMany({ meta: m, vault: box }); meta = m; dek = r.dek; o.value = n1.value = n2.value = ''; toast('PIN cambiado'); } catch (e) { console.error(e); err.textContent = 'No se pudo guardar. Intenta de nuevo.'; }
    ch.disabled = false;
  }, 'primary block');
  const conf = h('input', { type: 'text', placeholder: 'Escribe BORRAR', autocapitalize: 'characters' }), code = recList(d.info()).find(r => r.ok);
  const wipe = async () => {
    if (noDemo()) return; if (conf.value.trim().toUpperCase() !== 'BORRAR') return toast('Escribe BORRAR para confirmar', 'bad');
    if (!await confirmBox('Última confirmación: ¿borrar todos tus datos?')) return;
    if (!CLOUD) { await saveChain; await db.wipe(); st = null; dek = null; meta = null; ui.stack = []; ui.tab = 'home'; syncHistory(); return renderWelcome(); }
    try { [...charlas.registrar.imgs, ...charlas.registrar.fotos].forEach(quitaImg); Object.assign(charlas.registrar, nuevaCharla()); await cloud.wipe(); st = null; cloudWelcome(); }
    catch (e) { console.error(e); st = null; toast('No se pudo borrar todo. Revisa tu conexión e inténtalo otra vez.', 'bad'); cloudBoot(); }
  };
  const li = t => h('li', null, t), facts = CLOUD ? ['Viven en la base de datos de esta app, dentro de tu cuenta de Claude, en un espacio privado: solo tú (y Claude cuando trabaja para ti) puede leerlo.',
    'El PIN protege esta pantalla, no tu cuenta: quien use tu cuenta de Claude puede pedir tus datos en el chat. Lo que de verdad los cuida es el bloqueo del teléfono y la seguridad de esa cuenta.',
    'Si olvidas el PIN y no tienes el código, pide en el chat de Claude que lo quite. Tus datos no se pierden, y al abrir la app se crea otro. Quien use tu cuenta de Claude también puede pedirlo; tu PIN dejaría de servir y en "Olvidé mi PIN" verías la fecha del cambio.',
    'Nunca guardes números de tarjeta, de cuenta ni claves: la app solo usa nombres y saldos.', 'Puedes exportar todo en JSON o CSV cuando quieras (Más → Respaldo).']
    : ['Se cifran con AES-256 usando una clave que sale de tu PIN (600.000 rondas de PBKDF2).', 'No hay servidor: nada sale del teléfono, y la app tiene bloqueada cualquier conexión externa.',
      'Si olvidas el PIN, solo abren tus datos el código de recuperación o un respaldo. Nadie más puede recuperarlos.', 'Al salir de la app se tapa la pantalla para que no se vea en el selector de apps.',
      'Si alguien copiara los datos de tu teléfono, un PIN de solo números se podría adivinar probando. Contra eso protege una contraseña con letras (en Cambiar PIN).'];
  return { title: 'Seguridad', body: [
    card(h('h2', null, 'Bloqueo automático'),
      field('Si no la usas por', select([[1, '1 minuto'], [3, '3 minutos'], [5, '5 minutos'], [10, '10 minutos']], st.settings.lockMinutes, v => { st.settings.lockMinutes = +v; resetIdle(); commit('Guardado'); })),
      field('Si sales de la app por', select([[0, 'Bloquear al instante'], [30, '30 segundos'], [60, '1 minuto'], [300, '5 minutos']], st.settings.lockOnHideSeconds ?? 60, v => { st.settings.lockOnHideSeconds = +v; commit('Guardado'); })),
      btn('Bloquear ahora', () => lock(), 'block')),
    !any ? null : h('div', { class: 'menu' }, h('button', { type: 'button', class: 'menu-i', onclick: () => go('recovery') }, tile('key-round', '#C2861A'), mt('Código de recuperación', code ? `Creado el ${dayDate(isoDate(new Date(code.at)))}` : 'Falta crearlo'), chev())),
    fold(word, pinForm(d, any ? o : null, n1, n2, CLOUD ? null : btn(nk === 'digits' ? 'Usar contraseña con letras' : 'Usar PIN numérico', e => {
      nk = nk === 'digits' ? 'text' : 'digits'; for (const x of [n1, n2]) { x.value = ''; digitsOnly(x, nk === 'digits'); } e.target.textContent = nk === 'digits' ? 'Usar contraseña con letras' : 'Usar PIN numérico'; }, 'link'), err, ch)),
    fold('Cómo se protegen tus datos', h('ul', { class: 'facts small' }, facts.map(li), li('Tras 5 PIN incorrectos, hay que esperar cada vez más.'))),
    fold(CLOUD ? 'Borrar todos tus datos' : 'Borrar todo de este teléfono', h('p', { class: 'muted small' }, CLOUD ? 'Elimina todos tus movimientos, cuentas y ajustes de tu cuenta de Claude. No se puede deshacer: exporta antes si los quieres guardar.' : 'Elimina la bóveda y todos tus movimientos. No se puede deshacer; si no tienes respaldo, se pierden para siempre.'), conf, btn('Borrar todo', wipe, 'danger block'))] };
};
// Propósito: crear un código de recuperación. Pide el PIN, porque quien tenga el código puede abrir la app.
VIEWS.recovery = p => {
  const d = door(); if (p._code) return { title: 'Código de recuperación', body: [codeCard(d, p._code, () => { delete p._code; back(); toast('Código guardado'); })] };
  const o = pinInput(d.kind(), { placeholder: 'PIN actual' }), err = h('p', { class: 'err' });
  const make = btn('Crear código', async () => {
    if (make.disabled || noDemo()) return; if (!o.value) return (err.textContent = 'Escribe tu PIN.'); make.disabled = true; make.textContent = 'Creando…'; const pin = o.value, code = newCode();
    try { if (CLOUD) { if (!await checkLock(pin, st.lock)) throw null; } else await unlockVault(pin, meta).catch(() => { throw null; }); await d.makeRec(pin, code); p._code = code; render(); }
    catch (e) { if (e) console.error(e); err.textContent = e ? 'No se pudo guardar. Intenta de nuevo.' : 'El PIN no es correcto.'; o.value = ''; make.disabled = false; make.textContent = 'Crear código'; }
  }, 'primary block');
  o.addEventListener('keydown', e => { if (e.key === 'Enter') make.click(); });
  return { title: 'Código de recuperación', body: [card(h('p', null, 'Sirve para crear otro PIN si olvidas el tuyo. Se usa una sola vez.'), hasCode(d) ? h('p', { class: 'muted small' }, 'Ya tienes uno. Si creas otro, el anterior deja de servir cuando confirmes el nuevo.') : null, pinForm(d, field('Escribe tu PIN', o), err, make))] };
};

const aboutMoney = () => [h('h2', null, 'Qué cuenta como gasto tuyo'), h('p', null, 'Solo tu parte. Si pagas una cena de 90 y la divides entre tres, tu gasto es 30: los otros 60 quedan en Deudas, y cuando te los devuelven no cuentan como ingreso. Pagar tu tarjeta tampoco es un gasto, porque cada compra ya se contó.'),
  h('h2', null, 'Qué es tu patrimonio'), h('p', null, 'El saldo de tus cuentas, más tus inversiones, menos todo lo que debes, a personas, bancos u otras entidades: el mismo total que ves en Deudas. Incluye el saldo de tus tarjetas y las cuotas que faltan; de una deuda con intereses cuenta solo el capital. Lo que te deben no se suma hasta que lo recibes.'),
  h('h2', null, 'Por qué un pago es una sola fila'), h('p', null, 'Al saldar con alguien pueden quedar varios movimientos: tu gasto, lo que te debía y lo que le debías. Se ven juntos como "Cuenta con" y su nombre. Tócala para ver cada parte.'),
  h('h2', null, 'Cómo se calculan los intereses'), h('p', null, 'Sirve igual si debes o si te deben. Con el monto prestado, la cuota mensual y el número de cuotas se halla la tasa que los iguala. De ahí salen el costo total, la tasa anual estimada (TCEA) y cuánto de cada cuota es capital y cuánto intereses y cargos. No calcula cuotas variables, períodos de gracia, pagos adelantados ni mora, y no separa los seguros de los intereses.')];
VIEWS.about = () => CLOUD ? { title: 'Cómo funciona', body: [card(aboutMoney(),
  h('h2', null, 'Tus datos'), h('p', null, 'Viven en la base de datos de esta app, dentro de tu cuenta de Claude, en un espacio privado tuyo. Se guardan solos en cada cambio y los ves igual en el teléfono o en la computadora.'),
  h('h2', null, 'Claude'), h('p', null, 'Dentro de la app hay dos chats: el de Registrar anota y el de Reportes responde preguntas. En Registrar, Claude convierte lo que escribes en registros por revisar; recibe tu mensaje y los nombres de tus categorías y cuentas, y se guarda solo cuando tocas Guardar. En Reportes, pide a la app los datos de cada pregunta y redacta la respuesta: recibe los montos, fechas, descripciones, personas, saldos y deudas que use, y no puede cambiar nada. Debajo de cada respuesta ves qué datos consultó. Nunca recibe tu PIN ni celulares. En el chat de Claude es distinto: ahí puede leer y registrar todo lo que le pidas.'),
  h('h2', null, 'Qué protege el PIN'), h('p', null, 'La entrada a esta app. Quien use tu cuenta de Claude puede pedir tus datos en el chat sin saber el PIN, así que no compartas esa cuenta y actívale la verificación en dos pasos.'),
  h('h2', null, 'Llevártelos a otro lado'), h('p', null, 'En Más → Respaldo bajas todo en JSON y CSV, archivos abiertos que cualquier programa o IA puede leer.'))] } : ({ title: 'Cómo funciona', body: [card(aboutMoney(),
  h('h2', null, 'Tus datos'), h('p', null, 'Viven solo en este teléfono, dentro de esta app, cifrados con tu PIN. No hay cuenta, servidor ni internet de por medio: la app funciona sin conexión.'),
  h('h2', null, 'Respaldos'), h('p', null, 'Si borras la app, limpias los datos del navegador o pierdes el teléfono, tus datos se van con él. Haz un respaldo cifrado cada cierto tiempo y guárdalo fuera del teléfono, por ejemplo en iCloud Drive o Google Drive.'),
  h('h2', null, 'Tu IA'), h('p', null, 'Ninguna IA puede ver ni escribir en esta app. La que uses (Claude u otra) te ayuda generando texto que tú pegas en "Pegar desde una IA", y siempre revisas antes de guardar.'),
  h('h2', null, 'Actualizaciones'), h('p', null, 'Cuando haya una versión nueva aparecerá un aviso abajo. Actualizar no toca tus datos.'))] });

// ================= Actualizaciones (service worker) =================
let waitingSW = null;
function pendingBar() {
  if (!cloud?.pendiente || ui.stack.some(x => x.view === 'edit')) return null;
  return h('div', { class: 'updbar pend', role: 'status' }, 'Hay cambios sin guardar. No cierres la app.', btn('Reintentar', () => cloud.push(), 'small primary'));
}
function updateBar() {
  if (!waitingSW) return null;
  return h('div', { class: 'updbar' }, 'Hay una versión nueva', btn('Actualizar', () => { waitingSW.postMessage('skipWaiting'); }, 'small primary'));
}
function registerSW() {
  navigator.serviceWorker.register('./sw.js').then(reg => {
    // Si la app está bloqueada (sin datos abiertos), la versión nueva se aplica sola; si está abierta, aparece el aviso "Actualizar".
    const ready = w => { if (!navigator.serviceWorker.controller) return; if (!st) w.postMessage('skipWaiting'); else { waitingSW = w; render(); } };
    const track = w => w && w.addEventListener('statechange', () => { if (w.state === 'installed') ready(w); });
    if (reg.waiting) ready(reg.waiting);
    reg.addEventListener('updatefound', () => track(reg.installing));
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  }).catch(() => {});
  let primera = !navigator.serviceWorker.controller, reloaded = false; // la primera vez solo empieza a funcionar sin internet: nada cambió de versión y volver a cargar borraría lo que se escribe
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (primera) primera = false; else if (!reloaded) { reloaded = true; location.reload(); } });
}

boot();
