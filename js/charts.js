// Gráficos SVG simples, sin librerías externas.
import { s, money, monthName } from './util.js';

export function donut(slices, total, centerLabel) {
  const R = 80, r = 52, cx = 100, cy = 100;
  const svg = s('svg', { viewBox: '0 0 200 200', class: 'donut', role: 'img', 'aria-label': 'Gastos por categoría' });
  if (!total) { svg.appendChild(s('circle', { cx, cy, r: (R + r) / 2, fill: 'none', class: 'donut-empty', 'stroke-width': R - r })); }
  let a0 = -Math.PI / 2;
  for (const sl of slices) {
    const frac = sl.value / total; if (frac <= 0) continue;
    const a1 = a0 + frac * Math.PI * 2;
    if (frac >= 0.9999) {
      svg.appendChild(s('circle', { cx, cy, r: (R + r) / 2, fill: 'none', stroke: sl.color, 'stroke-width': R - r }));
    } else {
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (rad, a) => `${cx + rad * Math.cos(a)} ${cy + rad * Math.sin(a)}`;
      const d = `M ${p(R, a0)} A ${R} ${R} 0 ${large} 1 ${p(R, a1)} L ${p(r, a1)} A ${r} ${r} 0 ${large} 0 ${p(r, a0)} Z`;
      svg.appendChild(s('path', { d, fill: sl.color, class: 'donut-seg', 'stroke-width': 1.5 }));
    }
    a0 = a1;
  }
  svg.appendChild(s('text', { x: cx, y: cy - 4, 'text-anchor': 'middle', class: 'donut-big' }, money(total, { short: true })));
  svg.appendChild(s('text', { x: cx, y: cy + 16, 'text-anchor': 'middle', class: 'donut-small' }, centerLabel));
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
    g.appendChild(s('rect', { x: x + bw * 0.12, y: base - hI, width: bw * 0.36, height: Math.max(hI, 0), rx: 2, class: 'bar-inc' }));
    g.appendChild(s('rect', { x: x + bw * 0.5, y: base - hE, width: bw * 0.36, height: Math.max(hE, 0), rx: 2, class: 'bar-exp' }));
    g.appendChild(s('text', { x: x + bw / 2, y: H - 6, 'text-anchor': 'middle', class: 'bar-lbl' }, monthName(d.mk, true).split(' ')[0]));
    g.appendChild(s('rect', { x, y: 0, width: bw, height: H, fill: 'transparent' }));
    if (onPick) g.addEventListener('click', () => onPick(d.mk));
    svg.appendChild(g);
  });
  return svg;
}
