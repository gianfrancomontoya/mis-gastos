// Gráficos SVG simples, sin librerías externas.
import { s, money, monthName } from './util.js';

// Evolución: una barra por mes con su monto, el mes elegido resaltado y una línea punteada en el promedio.
export function evolution(data, selected, onPick, avg = 0) {
  const W = 340, H = 176, top = 24, base = H - 26, slot = W / data.length, bw = Math.min(38, slot * 0.66);
  const max = Math.max(1, avg, ...data.map(d => d.exp)); const y = v => base - (v / max) * (base - top);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'evo', role: 'group', 'aria-label': 'Tus gastos de cada mes' });
  if (avg) svg.appendChild(s('line', { x1: 0, x2: W, y1: y(avg), y2: y(avg), class: 'evo-avg' })); // detrás, para no tachar los montos
  data.forEach((d, i) => {
    const cx = slot * (i + 0.5), h = d.exp ? Math.max(4, base - y(d.exp)) : 0; const on = d.mk === selected; const name = monthName(d.mk);
    const g = s('g', { class: 'evo-g' + (on ? ' on' : ''), role: 'button', tabindex: 0, 'aria-label': `${name}: ${money(d.exp)}`, 'aria-pressed': String(on) });
    g.appendChild(s('rect', { x: slot * i, y: 0, width: slot, height: H, fill: 'transparent' }));
    g.appendChild(s('rect', { x: cx - bw / 2, y: base - h, width: bw, height: h, rx: Math.min(9, h / 2), class: 'evo-b' }));
    g.appendChild(s('text', { x: cx, y: base - h - 8, 'text-anchor': 'middle', class: 'evo-v' }, d.exp ? Math.round(d.exp / 100).toLocaleString('es-PE') : '–'));
    g.appendChild(s('text', { x: cx, y: H - 6, 'text-anchor': 'middle', class: 'evo-m' }, monthName(d.mk, true).split(' ')[0]));
    g.addEventListener('click', () => onPick(d.mk)); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(d.mk); } });
    svg.appendChild(g);
  });
  return svg;
}
