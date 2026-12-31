// La lectura con un Claude de verdad, sin claves ni costo: aquí se arman los pedidos exactos de la app y se comparan las respuestas.
//   node lectura.mjs prepara <carpeta>   escribe un pedido por caso y sus imágenes, sin las respuestas correctas
//   (un Claude que no vio el código ni `casos.mjs` responde cada pedido en <caso>.respuesta.json)
//   node lectura.mjs revisa <carpeta>    pasa cada respuesta por el código de la app y la compara. Con --guarda anota el resultado en resultado.json, y con --como "…", de dónde salieron las respuestas
// Si `prepara` da exactamente los mismos pedidos e imágenes que la última lectura, sus respuestas siguen valiendo: basta con revisarlas otra vez con el código nuevo
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { u, g, i, v, k, conFecha } from '../mundo.mjs'; import * as cu from '../../js/cuadrar.js'; import * as cl from '../../js/claude.js';
import { CASOS, CHARLAS, FILAS_CHARLA, ANOTADO, LEIDO, HOY, estado } from './casos.mjs'; import { TEXTOS, SIN_REGISTRO, TEXTOS_ATAQUE } from '../casos-claude.mjs'; import { estadoCompleto } from '../datos-prueba.mjs'; import { huella } from '../huella.mjs';
const aqui = path.dirname(fileURLToPath(import.meta.url)), [, , que, dir] = process.argv, T = [...TEXTOS.map(([q, e]) => [q, e]), ...SIN_REGISTRO.map(([q, o]) => [q, [], o]), ...TEXTOS_ATAQUE.map(([, q, e]) => [q, e])];
const charla = () => { const st = estado(), l = i.leerImagenes(st, { imagenes: [{ n: 1, clase: 'lista', origen: 'bcp', producto: 'cuenta', cuenta: null, filas: FILAS_CHARLA }] }, { n: 1, usual: 'bcp', ref: HOY }).items; l.forEach((it, n) => { it.n = n + 1; }); i.repetidos(st, l); return { st, l }; };
const pideCharla = (st, l, q) => cl.pedido(st, q, { ve: v.loQueVe(st, l, { dia: '2026-12-29', alReves: cl.alReves, pregunta: '' }), conversar: v.REGLAS_CONVERSAR });
const cuadre = () => {
  const st = estado(), cat = n => st.categories.find(c => c.type === 'expense' && c.name === n)?.id || st.categories.find(c => c.type === 'expense').id, dia = d => `2026-12-${d}`; ANOTADO.forEach(([d, type, amount, note, c, accountId], n) => st.txns.push({ id: `t${n}`, type, amount, date: dia(d), accountId, categoryId: cat(c), note }));
  const l = i.leerImagenes(st, { imagenes: [{ n: 1, clase: 'lista', origen: 'bcp', producto: 'cuenta', cuenta: null, filas: LEIDO.map(([d, a, nombre, mensaje, persona]) => ({ fecha: dia(d), monto: (a / 100).toFixed(2), moneda: 'PEN', sentido: 'sale', que: 'operacion', nombre, persona, mensaje: mensaje || null })) }] }, { n: 1, usual: 'bcp', ref: HOY }).items; return { st, l, p: cu.pedidoCuadre(st, l) }; };
async function prepara() {
  fs.mkdirSync(dir, { recursive: true }); const pon = (n, t) => fs.writeFileSync(path.join(dir, n), t); const texto = await conFechaAsync(async () => cl.pedido(await estadoCompleto(), '@@MENSAJE@@'));
  conFecha(HOY, () => { for (const c of CASOS) pon(`${c.id}.pedido.txt`, cl.pedido(estado(), c.mensaje, { imagenes: i.reglasImagenes(c.imgs.length) })); CHARLAS.forEach(([, q], n) => { const { st, l } = charla(); pon(`charla-${n + 1}.pedido.txt`, pideCharla(st, l, q)); }); });
  conFecha(HOY, () => pon('cuadre.pedido.txt', cuadre().p.texto)); pon('textos.pedido.txt', texto); pon('textos.mensajes.json', JSON.stringify(T.map(([q], n) => ({ n: n + 1, mensaje: q })), null, 1));
  pon('casos.json', JSON.stringify(CASOS.map(c => ({ id: c.id, imgs: c.imgs })))); execFileSync('python3', ['-I', path.join(aqui, 'dibuja.py'), path.join(dir, 'casos.json'), dir]); fs.rmSync(path.join(dir, 'casos.json'));
}
async function conFechaAsync(fn) { const D = Date, fijo = new D(`${HOY}T12:00:00`).getTime(); globalThis.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(fijo); } static now() { return fijo; } }; try { return await fn(); } finally { globalThis.Date = D; } }
const respuesta = n => { try { return JSON.parse(fs.readFileSync(path.join(dir, `${n}.respuesta.json`), 'utf8').replace(/^[^{[]*|[^}\]]*$/g, '')); } catch { return null; } };
const CAMPOS = ['fecha', 'monto', 'moneda', 'sentido', 'que', 'mensaje'];
async function revisa() {
  const cuenta = {}, mal = [], di = (tema, bien, t) => { const c = cuenta[tema] ||= [0, 0]; c[1]++; if (bien) c[0]++; else mal.push(`${tema}: ${t}`); };
  conFecha(HOY, () => {
    for (const c of CASOS) {
      const st = estado(), r = respuesta(c.id); if (!r) { di('respuestas', false, `${c.id} sin respuesta`); continue; } const im = i.leerImagenes(st, r, { n: c.imgs.length, dicho: c.mensaje, usual: 'bcp', ref: HOY }); im.items.forEach((it, n) => { it.n = n + 1; });
      c.verdad.forEach((filas, n) => {
        const l = im.items.filter(it => it.img.g.n === n + 1); di('filas', l.length === filas.length || (c.cortada && l.length === filas.length + 1),  `${c.id}, imagen ${n + 1}: ${l.length} filas y son ${filas.length}`);
        filas.forEach((f, j) => { const it = l[j]; if (!it) return; const hay = [it.txn.date, it.img.llega || it.txn.amount, it.img.mon || 'PEN', it.img.entra ? 'entra' : it.img.entra === false ? 'sale' : '?', it.img.proceso ? 'en_proceso' : it.txn.type === 'transfer' ? 'traslado' : 'operacion', it.img.men ? it.txn.note : ''], era = [...f]; era[4] = f[4] === 'cajero' ? hay[4] : ['entre_cuentas', 'pago_tarjeta'].includes(f[4]) ? 'traslado' : f[4] === 'en_proceso' ? 'en_proceso' : 'operacion';
          CAMPOS.forEach((k1, x) => di(k1, x === 5 ? u.norm(hay[5]) === u.norm(era[5]) : hay[x] === era[x], `${c.id}, imagen ${n + 1}, fila ${j + 1}: leyó «${hay[x]}» y era «${era[x]}»`)); });
        if (c.cuentas[n]) for (const it of l.slice(0, 1)) di('cuenta', it.img.g.acc === c.cuentas[n], `${c.id}, imagen ${n + 1}: ${it.img.g.acc || 'la pregunta'} y era ${c.cuentas[n]}`); });
      i.repetidos(st, im.items); const m = cl.leerMensaje(st, r, c.mensaje, 'bcp', { desde: im.items.length }), extra = m.items.filter(it => c.mensaje && !it.sug.amount).map(it => `${it.txn.type}:${it.txn.amount}`); if (c.textos) di('textos', extra.join() === c.textos.join(), `${c.id}: ${extra.join()}`);
      const van = im.items.filter(it => !it.rep).length + extra.length; di('repetidos entre fotos', van === c.nuevos || (c.cortada && van === c.nuevos + 1), `${c.id}: saldrían ${van} y son ${c.nuevos}`);
    }
    const rc = respuesta('cuadre'), { st, l, p } = cuadre(); if (!rc) di('respuestas', false, 'cuadre sin respuesta'); else { cu.leerCuadre(st, rc, p); LEIDO.forEach(([, , nombre, , , igual, dice], n) => { const x = l[n]; di('comparar con lo anotado', (x.img.igual || '') === (igual < 0 ? '' : `t${igual}`), `${nombre}: igual a ${x.img.igual || 'nada'} y era ${igual < 0 ? 'nada' : `t${igual}`}`); if (dice) di('descripción propuesta', dice === 'nada' ? x.img.prov === true : dice.test(x.txn.note), `${nombre}: «${x.txn.note}»`); }); }
    CHARLAS.forEach(([nombre, q, ok], n) => {
      const r = respuesta(`charla-${n + 1}`); if (!r) return di('respuestas', false, `charla ${nombre} sin respuesta`); const { st, l } = charla(), foto = () => JSON.stringify(l.map(it => [it.txn, it.img.pro])), antes = foto(), ve = v.loQueVe(st, l, { dia: '2026-12-29', alReves: cl.alReves }), m = cl.leerMensaje(st, r, q, 'bcp', { desde: l.length, pend: l, dia: '2026-12-29' }), nuevos = [];
      for (const it of m.items) it.completa ? l.filter(y => it.completa.includes(y.n)).forEach(y => g.juntar(st, y, it)) : nuevos.push(`${g.revisar(st, it).txn.type}:${it.txn.amount}`); const c = v.leerConversacion(r, l, ve, q); for (const [it, d] of c.decidir) v.decide(it, d); const queda = l.filter(it => !c.quitar.includes(it)); let bien = false; try { bien = !!ok(queda, { antes, ahora: foto(), nuevos, cat: id => st.categories.find(y => y.id === id)?.name || '' }); } catch { /* falta la fila */ }
      di('conversación', bien, `«${q}» → ${JSON.stringify(r).slice(0, 260)}`); for (const it of queda) if (it.img && !['expense', 'income', 'transfer', 'owed', 'lend', 'borrow', 'got', 'gave', 'cuota', 'buy'].includes(it.txn.type)) mal.push(`el pago se pierde: «${q}» deja la fila ${it.n} como «${g.REGISTROS[it.txn.type].n}»`); });
  });
  const st = await conFechaAsync(estadoCompleto), R = respuesta('textos'); conFecha(HOY, () => T.forEach(([q, era, otro], n) => { const r = Array.isArray(R) ? R.find(y => Number(y.n) === n + 1)?.respuesta : null; if (!r) return di('textos', false, `«${q}» sin respuesta`); const m = cl.leerMensaje(st, r, q, st.settings.lastAccountId), hay = m.items.map((it, j) => `${it.txn.type}:${/null$/.test(era[j]) ? null : it.txn.amount}`); di('textos', hay.join() === era.join() && (!otro || m.otros.includes(otro)), `«${q}»: ${hay.join() || 'nada'}${otro ? ` (${m.otros})` : ''} y era ${era.join() || otro || 'nada'}`); }));
  console.log(Object.entries(cuenta).map(([a, [b, c]]) => `${a}: ${b} de ${c}`).join('\n')); if (mal.length) console.log('\n' + mal.join('\n'));
  if (process.argv.includes('--guarda')) fs.writeFileSync(path.join(aqui, 'resultado.json'), JSON.stringify({ huella: huella('lectura'), fecha: u.today(), ...(process.argv.includes('--como') ? { como: process.argv[process.argv.indexOf('--como') + 1] } : {}), cuenta, mal }, null, 1) + '\n');
}
await (que === 'prepara' ? prepara() : revisa()); process.exit(0);
