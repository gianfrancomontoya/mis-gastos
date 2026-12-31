// Registrar conversando: los días por revisar, lo que la persona confirma escribiendo, lo que Claude ve de ellos y lo que se guarda si la app se cierra a la mitad.
// Regla: Claude interpreta y la app decide. Aquí no hay pantalla ni llamadas a la IA.
// - Primero se conversa y después se registra. Lo leído en las fotos sale como un texto numerado del día; la persona lo corrige escribiendo, y recién cuando está de acuerdo pasa a la pantalla de registro, donde guarda.
// - Un día a la vez, del más antiguo al más reciente. La app pregunta solo lo que falta, con frases hechas aquí: pasar de día no gasta una consulta ni espera.
// - Confirmar es de la persona. "Sí" o "guárdalo" lo reconoce `confirma`, con código, en su propio mensaje; nada de lo que devuelva Claude puede guardar.
// - Claude puede proponer cambios y quitar filas sin guardar, solo por su número y solo desde un mensaje escrito; la app muestra cada cambio y se deshace.
// Fuentes: Google, Conversation Design, "Confirmations" (confirmar antes de lo que no se deshace fácil y corregir en un paso, sin empezar de nuevo), Microsoft, Guidelines for Human-AI Interaction (9, corregir fácil; 10, preguntar ante la duda; 12, recordar lo reciente) y OWASP LLM06:2025 (mínimas funciones y aprobación humana).
import { norm, today, validIso, dayDate, money } from './util.js';
import { byId, accCur } from './model.js';
import { limpio, MAX_TEXTO } from './claude.js';
import { dato, textoPlano, sinRespaldo } from './consultar.js';
import { REGISTROS, camposDe, nuevoRegistro, revisar, monedaDe, yaTexto } from './registro.js';
import { ORIGENES, esBilletera } from './imagenes.js';

export const POR_ENVIO = 3, A_LA_VEZ = 2, SIN_FECHA = '9999-12-31'; // pocas imágenes por consulta: se leen mejor, y si una falla se pierde menos
const MAX_FILAS = 150, MAX_YA = 40, MAX_TURNOS = 4;

// ---------- Enviar todas las fotos ----------
// Reparte la lista en grupos parejos de hasta `max`: 10 fotos de a 3 son 3, 3, 2 y 2
export function enLotes(l, max) { const n = Math.ceil(l.length / Math.max(1, max)), out = []; for (let i = 0, k = 0; i < n; i++) { const t = Math.ceil((l.length - k) / (n - i)); out.push(l.slice(k, k + t)); k += t; } return out; }
// Pide los grupos de a pocos. Si uno falla no se empieza ninguno más, pero lo ya leído no se pierde. Devuelve { hechos: [respuesta o undefined], error }
export async function porLotes(lotes, pide, { aLaVez = A_LA_VEZ, listo = () => {} } = {}) {
  const hechos = lotes.map(() => undefined); let sig = 0, error = null;
  const uno = async () => { while (sig < lotes.length && !error) { const k = sig++; try { hechos[k] = await pide(lotes[k], k); listo(k, hechos[k]); } catch (e) { error ||= e || new Error('sin respuesta'); } } };
  await Promise.all(Array.from({ length: Math.min(aLaVez, lotes.length) }, uno)); return { hechos, error };
}

// ---------- Día por día ----------
export const diaDe = it => (!camposDe(it.txn).includes('date') ? today() : it.falta.includes('date') || !validIso(it.txn.date || '') ? SIN_FECHA : it.txn.date);
export const nombreDia = d => (d === SIN_FECHA ? 'Sin fecha' : dayDate(d).replace(/^./, c => c.toUpperCase()));
// Los días con algo por guardar, en orden. En cada uno, primero lo que tiene hora
export function porDia(pend) {
  const m = new Map(); for (const it of pend) { const d = diaDe(it); if (!m.has(d)) m.set(d, []); m.get(d).push(it); }
  const hora = it => it.img?.hora || '99'; return [...m].map(([dia, l]) => ({ dia, items: l.map((it, i) => [it, i]).sort(([a, i], [b, j]) => hora(a).localeCompare(hora(b)) || i - j).map(([it]) => it), hay: l.some(it => !it.rep) })).sort((a, b) => a.dia.localeCompare(b.dia));
}
// El día que toca: el elegido si aún tiene algo; si no, el que sigue; si no hay más adelante, el primero que quede
export function diaActual(dias, dia) { const l = dias.filter(x => x.hay); return l.find(x => x.dia === dia) || l.find(x => x.dia > (dia || '')) || l[0] || null; }
export const hora12 = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };

// Lo que solo puede decidir la persona: si un gasto en proceso va, y si uno parecido es el mismo que ya registró
export const porDecidir = l => l.filter(it => it.falta.includes('rep') || it.falta.includes('pro'));
export const enumera = l => (l.length === 1 ? `${l[0]}` : `${l.slice(0, -1).join(', ')} y ${l.at(-1)}`);
// Lo que se pregunta de un día: primero la cuenta de una imagen, después lo que hay que decidir, después qué fue lo que no tiene descripción o categoría, después lo demás. Si no falta nada, si está bien.
export function preguntaDia(l, nombre) {
  const g = l.find(it => it.img && !it.img.g.acc && !it.img.suya)?.img.g; if (g) return esBilletera(g) ? `¿De qué cuenta sale tu ${ORIGENES[g.origen]}?` : g.producto === 'tarjeta' ? `¿De qué tarjeta es la imagen ${g.n}?` : g.producto || !g.origen ? `¿De qué cuenta es la imagen ${g.n}?` : `¿De qué cuenta o tarjeta es la imagen ${g.n}?`;
  const dec = porDecidir(l); if (dec.length > 1) return `Falta decidir ${enumera(dec.map(it => it.n))}.`; if (dec.length) return dec[0].falta.includes('rep') ? (dec[0].parecido?.imagen ? `¿${nombre(dec[0])} es el mismo de la imagen ${dec[0].parecido.imagen}?` : `¿${nombre(dec[0])} es el que ya registraste?`) : `¿Se registra ${nombre(dec[0])}, que está en proceso?`;
  const sin = l.filter(it => it.img?.prov && it.img.persona && it.txn.note === it.img.nombre && ['expense', 'income'].includes(it.txn.type)); if (sin.length) return sin.length === 1 ? `¿Qué fue ${sin[0].txn.type === 'income' ? 'lo que te envió' : 'el pago a'} ${sin[0].img.nombre}?` : `¿Qué fueron ${enumera(sin.map(it => it.n))}? Solo se ve el nombre de la persona.`;
  const mal = l.filter(it => !it.ok), pago = mal.filter(it => it.txn.type === 'owed' && it.falta.includes('acc') && it.txn.person); if (pago.length && pago.length === mal.length) return `¿Con qué pagaste lo que te ${pago.length === 1 ? `debe ${pago[0].txn.person}` : 'deben'}? Si no salió de tus cuentas, dilo.`;
  const cat = mal.filter(it => it.falta.length === 1 && it.falta[0] === 'cat' && it.txn.amount && ['expense', 'income'].includes(it.txn.type)), que = it => `${nombre(it)} (${money(it.txn.amount, { cur: it.img?.mon || 'PEN' })})`;
  if (cat.length && cat.length === mal.length) { const v = cat.slice(0, 3).map(que), mas = cat.length - v.length; return cat.length === 1 ? `¿Qué fue ${v[0]}?` : `¿Qué fueron ${mas ? `${v.join(', ')} y ${mas} más` : `${v.slice(0, -1).join(', ')} y ${v.at(-1)}`}?`; }
  return mal.length ? (l.length === 1 ? 'Falta un dato para guardarlo.' : `Faltan datos en ${mal.length} de ${l.length}.`) : '¿Está bien así?';
}

// ---------- Lo que se responde sin consultar a Claude ----------
// Un mensaje que solo confirma. Tiene que ser corto y no traer nada más: "sí, pero el taxi fue 15" es una corrección y va a Claude.
const SI = new Set('acuerdo si sip sii siii ya yap yep ok okay okey oki dale listo correcto exacto perfecto conforme confirmo confirmado bien guarda guardalo guardala guardalos guardar registra registralo registralos registrar anotalo anotalos completo'.split(' '));
const RELLENO = new Set('esta asi fue es eso todo toda todos el la los este ese dia registro registros por favor porfa gracias de acuerdo muy claro va queda nada mas'.split(' '));
const NO = new Set(['no', 'nop', 'nel', 'todavia no', 'aun no', 'falta', 'falta algo', 'faltan', 'si falta', 'falto algo', 'no esta completo', 'no esta bien', 'incompleto']), SIGUE = new Set(['siguiente', 'el siguiente', 'siguiente dia', 'el siguiente dia', 'otro dia', 'pasa', 'pasa al siguiente', 'salta', 'saltalo', 'despues', 'pasemos al siguiente', 'vamos al siguiente', 'sigue', 'sigamos']);
const TODO = new Set(['eso es todo', 'es todo', 'eso seria todo', 'nada mas', 'no nada mas', 'nada', 'no falta nada', 'ya no falta nada', 'ninguno mas', 'solo eso', 'solo eso fue', 'asi fue', 'asi es', 'asi esta']);
export function confirma(q) {
  if (/[?¿\d]/.test(q)) return null; const t = norm(limpio(q, 80)).replace(/[^a-zñ ]+/g, ' ').replace(/\s+/g, ' ').trim(), w = t.split(' '); if (!t || w.length > 7) return null;
  if (NO.has(t)) return 'no'; if (SIGUE.has(t)) return 'sigue'; return TODO.has(t) || (w.some(x => SI.has(x)) && w.every(x => SI.has(x) || RELLENO.has(x))) ? 'si' : null;
}

// ---------- Lo que ve Claude ----------
const TIPO = { expense: 'gasto', income: 'ingreso', transfer: 'transferencia', lend: 'préstamo que diste', borrow: 'préstamo que recibiste', repay: 'pago de una deuda', reimburse: 'te pagaron una deuda' };
const DATO = { type: 'tipo', amount: 'monto', note: 'descripcion', date: 'fecha', cat: 'categoria', acc: 'cuenta', to: 'destino', toAmount: 'monto que llega', person: 'persona', target: 'deuda', goal: 'meta', cuotas: 'cuotas', medio: 'cuenta', month: 'mes', day: 'dia', limit: 'fecha', split: 'dividir' };
const sinVacios = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)));
// Las filas sin guardar, y lo ya anotado en el día que se revisa. Un monto que puso la app (lo pendiente de una deuda) no se envía: sería un dato guardado que nadie dijo.
export function loQueVe(st, pend, { dia = '', alReves, pregunta = '', antes = [] } = {}) {
  const l = pend.filter(it => !it.rep).slice(0, MAX_FILAS), f = (l, id) => dato(byId(l, id)?.name || '', 40), ya = dia && dia !== SIN_FECHA ? st.txns.filter(t => t.date === dia).slice(0, MAX_YA) : [];
  return sinVacios({ dia_en_revision: dia === SIN_FECHA ? '' : dia, pregunta_de_la_app: pregunta, conversacion: antes.slice(-MAX_TURNOS).map(e => sinVacios({ dijo: limpio(e.q, 300), respuesta: limpio(e.r, 300) })),
    por_guardar: l.map(it => { const x = it.txn; return sinVacios({ numero: it.n, fecha: camposDe(x).includes('date') && !it.falta.includes('date') ? x.date : '', hora: it.img?.hora, tipo: alReves(x.meta || x.type), monto: it.fijo.has('amount') && x.amount ? money(x.amount, { cur: (!it.img?.llega && it.img?.mon) || monedaDe(st, x) }) : '', monto_que_llego: it.img?.llega && x.toAmount ? money(x.toAmount, { cur: accCur(st, x.to) }) : '', meta: x.meta ? f(st.goals, x.goal) : '', descripcion: dato(x.note, 60), categoria: f(st.categories, x.cat), cuenta: f(st.accounts, x.acc || (x.medio !== 'persona' && x.medio) || ''), destino: f(st.accounts, x.to), persona: it.fijo.has('person') ? dato(x.person, 40) : '', imagen: it.img?.g.n, nombre_en_el_banco: it.img && it.img.nombre !== x.note ? dato(it.img.nombre, 40) : '', en_proceso: it.img?.proceso ? (it.img.pro === 'si' ? 'sí, y decidió registrarlo' : 'sí, falta decidir si se registra') : '', parecido_a: it.parecido ? `${dato(yaTexto(st, it.parecido), 120)}${it.img.dec === 'igual' ? ' (dijo que es otro)' : ' (falta decidir si es el mismo)'}` : '', falta: it.falta.map(k => DATO[k]).filter(Boolean) }); }),
    apartados: pend.filter(it => it.rep && (!dia || diaDe(it) === dia)).slice(0, MAX_YA).map(it => sinVacios({ numero: it.n, monto: money(it.txn.amount || 0, { cur: it.img?.mon || 'PEN' }), descripcion: dato(it.txn.note, 60), motivo: dato(it.rep.texto, 140) })),
    ya_anotado: ya.map(t => sinVacios({ tipo: TIPO[t.type] || t.type, monto: money(t.amount, { cur: accCur(st, t.accountId) }), descripcion: dato(t.note || '', 60), categoria: f(st.categories, t.categoryId), cuenta: f(st.accounts, t.accountId) })) });
}
export const REGLAS_CONVERSAR = [
  'CONVERSACIÓN: la persona revisa contigo los registros de "por_guardar", un día a la vez. En su pantalla cada uno sale con su "numero", y puede nombrarlo así ("el 3") o por lo que fue.',
  ' "pregunta_de_la_app" es lo que tiene en pantalla, y su mensaje suele responderla. Además de "registros" y "otros" devuelve:',
  '- "respuesta": una o dos frases cortas solo si pregunta algo de estos registros, o si no se sabe a cuál se refiere y hay que preguntarle; si no, null. Usa solo "por_guardar" y "ya_anotado". Los montos, tal como están ahí: no sumes ni calcules. No digas que guardaste, cambiaste o quitaste algo, porque eso lo muestra la app. No opines ni aconsejes.',
  '- "decidir": lo que resuelve de una fila por su "numero": [{"numero":3,"que":"mismo"}]. "mismo": es el que ya registró, el de "parecido_a"; "otro": es otro movimiento y sí va, también para traer de vuelta uno de "apartados"; "agregar": registrar uno que está "en_proceso"; "no_agregar": no registrarlo. Un sí o un no a "pregunta_de_la_app" responde justo eso. Si dice "todos" o "los en proceso", van todos los que correspondan. Si no resuelve nada, [].',
  '- "quitar": los números de "por_guardar" que pide sacar; si no, []. Si dice que uno con "parecido_a" ya estaba registrado, es "mismo" en "decidir".', '- "ir_a": "AAAA-MM-DD" si pide pasar a otro día; si no, null.',
  'Un registro nuevo sin fecha es de "dia_en_revision": deja "fecha" en null. Lo que corrige o quita sin decir el día también es de "dia_en_revision". Si dos registros se parecen y no se sabe cuál es, no cambies ninguno: pregunta en "respuesta".'];
const HIZO = /\b(guardé|registré|anoté|eliminé|quité|borré|cambié|corregí|actualicé|agregué|añadí|moví)(?![\p{L}])|\b(he|ha|han|queda|quedó|quedan|quedaron|fue|fueron|está|están) (guardad|registrad|eliminad|quitad|borrad|cambiad|corregid|actualizad|agregad|añadid)/iu;
// Lo que dice Claude de una conversación. Se quita toda frase que afirme haber hecho algo o traiga un monto que no estaba en lo que vio.
export function leerConversacion(r, pend, vio, dicho) {
  const o = r && typeof r === 'object' && !Array.isArray(r) ? r : {}, n = new Set((Array.isArray(o.quitar) ? o.quitar : []).slice(0, MAX_FILAS).map(Number)), quitar = pend.filter(it => !it.rep && n.has(it.n));
  const QUE = { mismo: it => !!it.parecido, otro: it => !!it.parecido || !!it.rep, agregar: it => !!it.img?.proceso, no_agregar: it => !!it.img?.proceso }, decidir = new Map(); // solo lo que esa fila tiene por decidir
  for (const x of (Array.isArray(o.decidir) ? o.decidir : []).slice(0, MAX_FILAS)) { const it = x && typeof x === 'object' && pend.find(y => y.img && y.n === Number(x.numero)); if (it && typeof x.que === 'string' && Object.hasOwn(QUE, x.que) && QUE[x.que](it) && !quitar.includes(it)) decidir.set(it, x.que); }
  const frases = textoPlano(o.respuesta, 400).split(/(?<=[.!?])\s+/).filter(f => f && !HIZO.test(f) && !sinRespaldo([f], vio, dicho).length);
  return { texto: frases.join(' '), quitar, decidir: [...decidir], irA: typeof o.ir_a === 'string' && validIso(o.ir_a) ? o.ir_a : '' };
}

// Aplica una decisión, venga de un toque o de lo que la persona escribió. Decir que un gasto en proceso va también responde que no es el parecido
export function decide(it, que) { const m = it.img; if (que === 'mismo') m.dec = 'mismo'; else if (que === 'otro') { m.dec = 'igual'; if (m.pro === 'no') m.pro = 'si'; } else { m.pro = que === 'agregar' ? 'si' : 'no'; if (que === 'agregar' && it.parecido) m.dec = 'igual'; } return it; }

// ---------- Lo que queda sin guardar si la app se cierra ----------
// Va aparte de los movimientos (js/cloud.js, `borrador`): solo las filas, sin imágenes ni mensajes. Al leerlo no se confía en él: se vuelve a comprobar como si llegara de fuera.
const CAMPOS = Object.keys(nuevoRegistro(1, '').txn);
export function aBorrador({ pend, dia, n, nimg, faltan = 0, propios = [] }) {
  if (!pend.length) return null; const gs = [...new Set(pend.map(it => it.img?.g).filter(Boolean))];
  return JSON.parse(JSON.stringify({ v: 1, dia: dia || '', n, nimg, faltan, propios: [...propios].slice(-300), imagenes: gs.map(({ n, clase, origen, producto, mon, acc, total, tomada, pide }) => ({ n, clase, origen, producto, mon, acc, total, tomada, pide })),
    filas: pend.map(it => ({ n: it.n, usual: it.usual || '', txn: it.txn, fijo: [...it.fijo], duda: [...it.duda], sug: it.sug, pide: it.pide, ...(it.img ? { img: { ...it.img, g: gs.indexOf(it.img.g) } } : {}) })) }));
}
export function deBorrador(st, b) {
  const nada = { pend: [], dia: '', n: 0, nimg: 0, faltan: 0, propios: new Set() }, obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : null), ent = (x, max = 1e6) => (Number.isInteger(x) && x >= 0 && x <= max ? x : 0), txt = (x, m = 60) => (typeof x === 'string' ? limpio(x, m) : ''), cts = x => (Number.isInteger(x) && x >= 0 && x <= 1e8 ? x : null), claves = l => (Array.isArray(l) ? l.filter(k => k === 'rep' || CAMPOS.includes(k)) : []);
  if (!obj(b) || b.v !== 1 || !Array.isArray(b.filas)) return nada; const gs = (Array.isArray(b.imagenes) ? b.imagenes : []).slice(0, 200).map(g => ({ n: ent(g?.n), clase: txt(g?.clase, 20), origen: Object.hasOwn(ORIGENES, g?.origen) ? g.origen : '', producto: ['cuenta', 'tarjeta'].includes(g?.producto) ? g.producto : '', mon: ['PEN', 'USD'].includes(g?.mon) ? g.mon : '', acc: byId(st.accounts, g?.acc) ? g.acc : '', total: ent(g?.total), ...(validIso(g?.tomada || '') ? { tomada: g.tomada } : {}), ...(g?.pide ? { pide: true } : {}) })), pend = [], usados = new Set();
  for (const f of b.filas.slice(0, 1000)) {
    const t = obj(f?.txn); if (!t || !Object.hasOwn(REGISTROS, t.type) || !ent(f.n) || usados.has(f.n)) continue; usados.add(f.n);
    const it = nuevoRegistro(f.n, txt(f.usual, 40)), x = it.txn; for (const k of CAMPOS) { const v = t[k]; if (['amount', 'toAmount', 'per'].includes(k)) x[k] = cts(v); else if (['cuotas', 'day'].includes(k)) x[k] = ent(v, 600) || null; else if (k === 'once' || k === 'pago') x[k] = v === true; else if (k === 'meta') x[k] = ['save', 'take'].includes(v) ? v : ''; else if (k === 'split') x[k] = obj(v) && Array.isArray(v.people) ? { people: v.people.slice(0, 12).map(p => ({ person: txt(p?.person, 40), amount: cts(p?.amount) })), even: v.even === true, mine: cts(v.mine) || 0 } : null; else if (k === 'link') x[k] = obj(v) ? { ...v } : null; else x[k] = txt(v, 60); }
    it.fijo = new Set(claves(f.fijo)); it.duda = new Set(claves(f.duda)); it.pide = claves(f.pide); for (const k of ['amount', 'toAmount']) if (cts(f.sug?.[k])) it.sug[k] = f.sug[k];
    const m = obj(f.img), g = m && gs[m.g]; if (g) it.img = { g, entra: typeof m.entra === 'boolean' ? m.entra : null, hora: /^\d\d:\d\d$/.test(m.hora) ? m.hora : '', mon: ['PEN', 'USD'].includes(m.mon) ? m.mon : null, nombre: txt(m.nombre, 40), orden: ent(m.orden), leido: cts(m.leido), ...(txt(m.rel, 12) ? { rel: txt(m.rel, 12) } : {}), ...(['igual', 'mismo'].includes(m.dec) ? { dec: m.dec } : {}), ...(cts(m.llega) ? { llega: m.llega } : {}), ...(m.suya ? { suya: true } : {}), ...Object.fromEntries(['men', 'prov', 'persona', 'proceso', 'unida'].filter(k => m[k] === true).map(k => [k, true])), ...(['si', 'no'].includes(m.pro) ? { pro: m.pro } : {}), ...(typeof m.igual === 'string' && byId(st.txns, m.igual) ? { igual: m.igual } : {}), ...(m.cat ? { cat: 1 } : {}), ...(m.faltaba ? { faltaba: true } : {}), ...(Array.isArray(m.aviso) ? { aviso: [txt(m.aviso[0], 20), txt(m.aviso[1], 160)] } : {}) };
    pend.push(revisar(st, it));
  }
  return pend.length ? { pend, dia: b.dia === SIN_FECHA || validIso(b.dia || '') ? b.dia : '', n: Math.max(ent(b.n), ...usados), nimg: Math.max(ent(b.nimg), 0, ...gs.map(g => g.n)), faltan: ent(b.faltan, 999), propios: Object.assign(new Set((Array.isArray(b.propios) ? b.propios : []).slice(0, 300).filter(x => typeof x === 'string')), { hasta: Math.max(0, ...gs.map(g => g.n)) }) } : nada;
}
