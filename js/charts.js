// Gráficos SVG simples, sin librerías externas.
import { s, money, monthName } from './util.js';

export function donut(slices, total, centerLabel) {
  // Anillo con segmentos redondeados y una pequeña separación entre ellos
  const cx = 100, cy = 100, R = 76, W = 20, C = 2 * Math.PI * R;
  const svg = s('svg', { viewBox: '0 0 200 200', class: 'donut', role: 'img', 'aria-label': 'Gastos por categoría' });
  svg.appendChild(s('circle', { cx, cy, r: R, fill: 'none', class: 'donut-empty', 'stroke-width': W }));
  const parts = slices.filter(sl => sl.value > 0 && total > 0);
  const gap = parts.length > 1 ? Math.min(6, C * 0.012) + W * 0.9 : 0; // el extremo redondeado ocupa ~W/2 por lado
  let off = 0;
  for (const sl of parts) {
    const len = (sl.value / total) * C;
    const vis = Math.max(0.01, len - gap);
    svg.appendChild(s('circle', { cx, cy, r: R, fill: 'none', stroke: sl.color, 'stroke-width': W, 'stroke-linecap': parts.length > 1 && vis > 0.5 ? 'round' : 'butt',
      'stroke-dasharray': `${vis} ${C - vis}`, 'stroke-dashoffset': -(off + gap / 2), transform: `rotate(-90 ${cx} ${cy})`, class: 'donut-seg' }));
    off += len;
  }
  svg.appendChild(s('text', { x: cx, y: cy + 2, 'text-anchor': 'middle', class: 'donut-big' }, money(total, { short: true })));
  svg.appendChild(s('text', { x: cx, y: cy + 22, 'text-anchor': 'middle', class: 'donut-small' }, centerLabel));
  return svg;
}

// Barras por mes: [{mk, exp, inc}] ; selected = mes resaltado
export function monthBars(data, selected, onPick) {
  const W = 340, H = 170, pad = 22, bw = (W - pad) / data.length;
  const max = Math.max(1, ...data.map(d => Math.max(d.exp, d.inc)));
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'bars', role: 'img', 'aria-label': 'Gastos e ingresos por mes' });
  const base = H - 22;
  svg.appendChild(s('line', { x1: 0, x2: W, y1: base, y2: base, class: 'axis' }));
  data.forEach((d, i) => {
    const x = pad / 2 + i * bw; const hE = (d.exp / max) * (base - 10), hI = (d.inc / max) * (base - 10);
    const g = s('g', { class: 'bar-g' + (d.mk === selected ? ' sel' : '') });
    g.appendChild(s('rect', { x: x + bw * 0.12, y: base - hI, width: bw * 0.34, height: Math.max(hI, 0), rx: Math.min(bw * 0.17, hI / 2), class: 'bar-inc' }));
    g.appendChild(s('rect', { x: x + bw * 0.5, y: base - hE, width: bw * 0.34, height: Math.max(hE, 0), rx: Math.min(bw * 0.17, hE / 2), class: 'bar-exp' }));
    g.appendChild(s('text', { x: x + bw / 2, y: H - 6, 'text-anchor': 'middle', class: 'bar-lbl' }, monthName(d.mk, true).split(' ')[0]));
    g.appendChild(s('rect', { x, y: 0, width: bw, height: H, fill: 'transparent' }));
    if (onPick) g.addEventListener('click', () => onPick(d.mk));
    svg.appendChild(g);
  });
  return svg;
}
