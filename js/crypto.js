// Cifrado local con WebCrypto.
// - Una clave de datos (DEK) AES-GCM 256 aleatoria cifra todo tu historial.
// - La DEK se guarda envuelta (cifrada) con una clave derivada de tu PIN (PBKDF2-SHA256).
// - Cambiar el PIN solo vuelve a envolver la DEK; los datos no se re-cifran.
// - Sin el PIN, lo guardado en el teléfono es ilegible.
export const KDF_ITER = 600000;          // recomendación OWASP para PBKDF2-SHA256
const AAD = new TextEncoder().encode('mis-gastos/v1');
const enc = new TextEncoder(), dec = new TextDecoder();

export const b64 = {
  from(buf) { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); },
  to(str) { const s = atob(str); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; },
};
const rand = n => crypto.getRandomValues(new Uint8Array(n));

async function pbkdf2(secret, salt, iter, usages) {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter },
    base, { name: 'AES-GCM', length: 256 }, false, usages);
}

// Envuelve la clave de datos con un secreto: el PIN o el código de recuperación
async function wrap(secret, raw) {
  const salt = rand(16), wiv = rand(12), kek = await pbkdf2(secret, salt, KDF_ITER, ['wrapKey', 'unwrapKey']);
  const wrapped = await crypto.subtle.wrapKey('raw', raw, kek, { name: 'AES-GCM', iv: wiv, additionalData: AAD });
  return { v: 1, kdf: 'PBKDF2-SHA256', iter: KDF_ITER, salt: b64.from(salt), wiv: b64.from(wiv), wrapped: b64.from(wrapped) };
}
async function unwrap(secret, meta, extractable) {
  const kek = await pbkdf2(secret, b64.to(meta.salt), meta.iter, ['wrapKey', 'unwrapKey']);
  return crypto.subtle.unwrapKey('raw', b64.to(meta.wrapped), kek, { name: 'AES-GCM', iv: b64.to(meta.wiv), additionalData: AAD },
    { name: 'AES-GCM', length: 256 }, extractable, ['encrypt', 'decrypt']);
}

// Crea la bóveda: devuelve { meta (para guardar), dek (para usar en memoria) }
export async function createVault(pin) {
  const meta = await wrap(pin, await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']));
  return { meta, dek: await unwrap(pin, meta, false) };
}
// Lanza error si el PIN es incorrecto (la autenticación de AES-GCM falla).
export async function unlockVault(pin, meta) { return unwrap(pin, meta, false); }
// `from` abre la clave (el PIN actual con `meta`, o un código con su copia en `meta.rec`) y `newPin` la vuelve a cerrar.
export async function changePin(from, newPin, meta) {
  const newMeta = await wrap(newPin, await unwrap(from, meta, true));
  return { meta: newMeta, dek: await unwrap(newPin, newMeta, false) };
}

// ---------- Código de recuperación ----------
// 16 caracteres al azar (80 bits; NIST SP 800-63B-4 pide 64 o más), sin I, L, O ni U para que no se confundan al copiarlos.
// Se muestra una sola vez: la app guarda solo una copia de la clave envuelta con él, o su huella en la versión de Claude.
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const newCode = () => [...rand(16)].map(b => ABC[b & 31]).join('').match(/.{4}/g).join('-');
export const plainCode = t => String(t).toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
export async function wrapWithCode(pin, code, meta) { return wrap(plainCode(code), await unwrap(pin, meta, true)); }

export async function encryptJson(key, obj) {
  const iv = rand(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD }, key, enc.encode(JSON.stringify(obj)));
  return { iv: b64.from(iv), ct: b64.from(ct) };
}
export async function decryptJson(key, box) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.to(box.iv), additionalData: AAD }, key, b64.to(box.ct));
  return JSON.parse(dec.decode(pt));
}

// Respaldo: archivo independiente cifrado con su propia contraseña.
export async function makeBackup(password, state) {
  const salt = rand(16);
  const key = await pbkdf2(password, salt, KDF_ITER, ['encrypt', 'decrypt']);
  const box = await encryptJson(key, state);
  return JSON.stringify({ app: 'mis-gastos', type: 'respaldo-cifrado', v: 1, kdf: 'PBKDF2-SHA256', iter: KDF_ITER,
    salt: b64.from(salt), createdAt: new Date().toISOString(), ...box });
}
export async function openBackup(password, text) {
  let f;
  try { f = JSON.parse(text); } catch { throw new Error('El archivo no es un respaldo de Mis Gastos.'); }
  if (!f || f.app !== 'mis-gastos' || f.type !== 'respaldo-cifrado') throw new Error('El archivo no es un respaldo de Mis Gastos.');
  if (![f.salt, f.iv, f.ct].every(x => typeof x === 'string' && /^[A-Za-z0-9+/]+=*$/.test(x)) || typeof f.iter !== 'number' || f.iter < 100000 || f.iter > 10000000) throw new Error('Respaldo dañado.');
  const key = await pbkdf2(password, b64.to(f.salt), f.iter, ['encrypt', 'decrypt']);
  try { return { state: await decryptJson(key, f), createdAt: Number.isNaN(Date.parse(f.createdAt)) ? new Date().toISOString() : new Date(f.createdAt).toISOString() }; }
  catch { throw new Error('Contraseña incorrecta o archivo dañado.'); }
}
