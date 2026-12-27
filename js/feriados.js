// Días hábiles en el Perú: de lunes a viernes, sin feriados nacionales. Solo lo usan las fechas de las tarjetas (cardCycle en model.js).
// Si una ley cambia un feriado, se cambia aquí y en ningún otro lugar.
import { addDays, parseIso } from './util.js';
const FIJOS = ['01-01', '05-01', '06-07', '06-29', '07-23', '07-28', '07-29', '08-06', '08-30', '10-08', '11-01', '12-08', '12-09', '12-25'];
// Domingo de Pascua (calendario gregoriano). El Jueves y el Viernes Santo son tres y dos días antes.
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, g = Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3), k = (19 * a + b - d - g + 15) % 30;
  const l = (32 + 2 * e + 2 * (c >> 2) - k - (c % 4)) % 7, n = k + l - 7 * Math.floor((a + 11 * k + 22 * l) / 451) + 114;
  return `${y}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String(n % 31 + 1).padStart(2, '0')}`;
}
export function isHoliday(iso) { if (FIJOS.includes(iso.slice(5))) return true; const p = easter(Number(iso.slice(0, 4))); return iso === addDays(p, -3) || iso === addDays(p, -2); }
export const isBusinessDay = iso => ![0, 6].includes(parseIso(iso).getDay()) && !isHoliday(iso);
// El día hábil más cercano hacia atrás (step -1) o hacia adelante (step 1); si ya es hábil, el mismo día
export function businessDay(iso, step) { while (!isBusinessDay(iso)) iso = addDays(iso, step); return iso; }
