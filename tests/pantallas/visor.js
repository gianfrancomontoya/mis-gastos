// Mide las pantallas de la demostración a los anchos de teléfono más usados, en claro y oscuro: lo que se sale, lo que se corta, los botones chicos o tapados y lo que se mueve solo.
// Se abre en un navegador real, desde la página publicada: tests/pantallas/visor.html. En jsdom no sirve, porque ahí nada tiene tamaño.
// Qué no es: Safari de un iPhone. No tiene su teclado, su barra inferior ni su forma de tocar.
export const ANCHOS = [360, 390, 430], TEMAS = ['claro', 'oscuro'];
const CAMINOS = [['Inicio'], ['Deudas'], ['Deudas', 'Me deben'], ['Deudas', 'Ver calendario'], ['Deudas', 'Historial'], ['Reportes'], ['Registrar'], ['Registrar', 'Transferencia'], ['Registrar', 'Deuda'], ...['Cuentas', 'Presupuestos', 'Gastos fijos', 'Metas', 'Categorías', 'Respaldo', 'Ajustes'].map(x => ['Más', x])];
const espera = ms => new Promise(r => setTimeout(r, ms)), texto = e => (e.textContent || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 50), visible = (w, e) => { const r = e.getBoundingClientRect(), s = w.getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.opacity !== '0' && !e.closest('.sr') ? r : null; };
// Lo que está mal en una pantalla. Recibe la ventana del marco
export function mide(w) {
  const d = w.document, W = d.documentElement.clientWidth, H = w.innerHeight, mal = [], di = (q, e) => mal.push(`${q}: ${texto(e) || e.className}`);
  if (d.documentElement.scrollWidth > W + 1) mal.push(`la página es más ancha que la pantalla (${d.documentElement.scrollWidth} de ${W})`);
  for (const e of d.querySelectorAll('header *, main *, nav *, .modal *')) {
    const r = visible(w, e); if (!r) continue; const s = w.getComputedStyle(e);
    if (r.right > W + 1 || r.left < -1) { if (!e.closest('svg') && ![...d.querySelectorAll('.scroll-x')].some(x => x.contains(e))) di('se sale de la pantalla', e); }
    if (/^(IMG|VIDEO)$/.test(e.tagName) && r.height > H * 0.5) di('imagen que ocupa más de media pantalla', e);
    if (!e.children.length && /(S\/|US\$)\s?[\d,]/.test(e.textContent) && e.scrollWidth > e.clientWidth + 1 && s.overflow !== 'visible') di('monto cortado', e);
    if (/^(BUTTON|A)$/.test(e.tagName) && !e.disabled) { if (r.width < 24 || r.height < 24) di(`botón de ${Math.round(r.width)} × ${Math.round(r.height)}, menos de 24`, e); const x = r.left + r.width / 2, y = r.top + r.height / 2, t = y > 0 && y < H && x > 0 && x < W ? d.elementFromPoint(x, y) : null; if (t && !e.contains(t) && !t.contains(e) && !t.closest('nav')) di('botón tapado', e); }
  }
  return [...new Set(mal)];
}
const lugares = w => [...w.document.querySelectorAll('header button, main button, nav button')].slice(0, 40).map(e => { const r = e.getBoundingClientRect(); return [texto(e), Math.round(r.left), Math.round(r.top)].join(); });
const toca = async (w, t) => { const b = [...w.document.querySelectorAll('nav button, main button, header button')].find(x => texto(x).startsWith(t)); if (!b) return false; b.click(); await espera(500); return true; };
export async function recorre(app, marcos, avisa = () => {}) {
  const todo = [];
  for (const ancho of ANCHOS) for (const tema of TEMAS) {
    const f = Object.assign(document.createElement('iframe'), { width: ancho, height: 780, src: `${app}?demo=1&tema=${tema}` }); marcos.replaceChildren(f); for (let n = 0; n < 60 && !f.contentDocument?.querySelector('nav button'); n++) await espera(250); await espera(2500); // la primera vez se vuelve a cargar sola
    for (const c of CAMINOS) { const w = f.contentWindow; avisa(`${ancho} ${tema} ${c.join(' > ')}`); while (w.document.querySelector('.back')) { w.document.querySelector('.back').click(); await espera(200); } let ok = true; for (const t of c) ok = ok && await toca(w, t); const antes = lugares(w); await espera(700); const mal = ok ? mide(w) : ['no se pudo abrir']; if (ok && lugares(w).join('|') !== antes.join('|')) mal.push('algo se movió sin tocarlo'); if (mal.length) todo.push(`${ancho} ${tema} ${c.join(' > ')}: ${mal.slice(0, 6).join('; ')}`); }
  }
  return todo;
}
if (typeof document !== 'undefined' && document.getElementById('marcos')) { const e = document.getElementById('estado'), r = await recorre('../../', document.getElementById('marcos'), t => { e.textContent = `Midiendo ${t}`; }); e.textContent = r.length ? `Terminó: ${r.length} por revisar` : `Terminó: ${ANCHOS.length * TEMAS.length * CAMINOS.length} pantallas sin problemas`; document.getElementById('salida').textContent = r.join('\n'); }
