// Gráficos SVG simples, sin librerías externas.
import { s, money } from './util.js';

// Evolución: una barra por periodo, con la elegida resaltada. Sin montos: comparar alturas no pide calcular, y el monto del periodo elegido
// está arriba en grande (tocar una barra lo cambia). data: [{ exp, name, label, on }]. Sin onPick las barras no se tocan. El alto es siempre el mismo.
export function evolution(data, onPick) {
  const many = data.length > 8, W = 340, H = 150, top = 6, base = H - 26, slot = W / data.length, bw = Math.min(38, slot * 0.66), step = Math.ceil(data.length / 12);
  const max = Math.max(1, ...data.map(d => d.exp)); const y = v => base - (v / max) * (base - top);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'evo' + (many ? ' many' : '') + (onPick ? '' : ' still'), role: 'group', 'aria-label': 'Evolución de los gastos' });
  const fill = s('linearGradient', { id: 'evo-f', x1: 0, y1: 0, x2: 0, y2: 1 }); fill.append(s('stop', { offset: 0, class: 'evo-1' }), s('stop', { offset: 1, class: 'evo-2' })); const defs = s('defs'); defs.appendChild(fill); svg.appendChild(defs);
  data.forEach((d, i) => {
    const cx = slot * (i + 0.5), h = d.exp ? Math.max(4, base - y(d.exp)) : 0;
    const g = s('g', { class: 'evo-g' + (d.on ? ' on' : ''), 'aria-label': `${d.name}: ${money(d.exp)}`, ...(onPick ? { role: 'button', tabindex: 0, 'aria-pressed': String(!!d.on) } : { role: 'img' }) });
    g.appendChild(s('rect', { x: slot * i, y: 0, width: slot, height: H, fill: 'transparent' }));
    g.appendChild(s('rect', { x: cx - bw / 2, y: base - h, width: bw, height: h, rx: Math.min(many ? 5 : 9, h / 2), fill: 'url(#evo-f)', class: 'evo-b' }));
    if (i % step === 0) g.appendChild(s('text', { x: cx, y: H - 6, 'text-anchor': 'middle', class: 'evo-m' }, d.label));
    if (onPick) { g.addEventListener('click', () => onPick(i)); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(i); } }); }
    svg.appendChild(g);
  });
  return svg;
}
