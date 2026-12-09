const enc = new TextEncoder();
export const now = () => Math.floor(Date.now() / 1000);
export const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, '0')).join('');
export const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export async function sha(value) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(value))); }

export async function passwordHash(password, salt = random()) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 200) throw new Error('Use a password of 12–200 characters.');
  // Workers caps a single PBKDF2 call at 100,000 iterations. Chain three
  // domain-separated passes so signup and login work in the deployed runtime.
  let material = enc.encode(password);
  for (let pass = 0; pass < 3; pass++) {
    const key = await crypto.subtle.importKey('raw', material, 'PBKDF2', false, ['deriveBits']);
    material = await crypto.subtle.deriveBits({name: 'PBKDF2', salt: enc.encode(`${salt}:${pass}`), iterations: 100000, hash: 'SHA-256'}, key, 256);
  }
  return `pbkdf2-sha256x3$100000$${salt}$${hex(material)}`;
}

export async function verifyPassword(password, stored) {
  const [name, count, salt, expected] = String(stored || '').split('$');
  if (name !== 'pbkdf2-sha256x3' || count !== '100000' || !salt || !expected) return false;
  try {
    const actual = await passwordHash(password, salt);
    const a = enc.encode(actual), b = enc.encode(stored);
    if (a.length !== b.length) return false;
    let mismatch = 0;
    for (let i = 0; i < a.length; i++) mismatch |= a[i] ^ b[i];
    return mismatch === 0;
  } catch { return false; }
}

export async function encrypt(value, secret, aad) {
  if (!secret || secret.length < 32) throw new Error('Encryption key is not configured.');
  const key = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(secret)), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: enc.encode(aad)}, key, enc.encode(JSON.stringify(value)));
  return `${hex(iv)}:${hex(data)}`;
}

export async function decrypt(value, secret, aad) {
  if (!secret || !value) throw new Error('Missing encrypted connection.');
  const [ivHex, dataHex] = value.split(':');
  const bytes = hexValue => Uint8Array.from(hexValue.match(/.{2}/g) || [], item => parseInt(item, 16));
  const key = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(secret)), 'AES-GCM', false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(
    {name: 'AES-GCM', iv: bytes(ivHex), additionalData: enc.encode(aad)}, key, bytes(dataHex))));
}

export function sessionCookie(value, maxAge = 7 * 86400) {
  return `__Host-apq-session=${value}; Path=/; Max-Age=${maxAge}; Secure; HttpOnly; SameSite=Strict`;
}

export function readCookie(request) {
  return request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-apq-session=([^;]+)/)?.[1] || null;
}

export function requireSameOrigin(request) {
  const origin = request.headers.get('Origin');
  if (origin !== new URL(request.url).origin || request.headers.get('X-APQ-Request') !== '1') {
    throw Object.assign(new Error('Invalid request origin.'), {status: 403});
  }
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) {
    throw Object.assign(new Error('JSON body required.'), {status: 415});
  }
}
