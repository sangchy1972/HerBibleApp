// Short-lived, single-purpose "open my preferences" codes. The app never puts
// its Firebase ID token in a URL: it POSTs the token in an Authorization
// header to /email/prefs/link, gets back a URL carrying this HMAC code (10
// minutes, bound to the uid), and opens THAT in the in-app browser. A code in
// a browser history or an access log can only open one preference page for
// ten minutes; it cannot read or write anything on Firebase.
export interface LinkClaims { uid: string; email: string; name: string | null; exp: number }

const TTL_MS = 10 * 60_000;

function b64url(bytes: Uint8Array | string): string {
  const arr = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  let s = '';
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function mintLinkCode(secret: string, claims: Omit<LinkClaims, 'exp'>, now = Date.now()): Promise<string> {
  const payload = b64url(JSON.stringify({ ...claims, exp: now + TTL_MS }));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), new TextEncoder().encode(payload));
  return `${payload}.${b64url(new Uint8Array(sig))}`;
}

export async function verifyLinkCode(secret: string, code: string, now = Date.now()): Promise<LinkClaims | null> {
  const parts = code.split('.');
  if (parts.length !== 2) return null;
  let ok = false;
  try {
    ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromB64url(parts[1]), new TextEncoder().encode(parts[0]));
  } catch { return null; }
  if (!ok) return null;
  let claims: LinkClaims;
  try { claims = JSON.parse(new TextDecoder().decode(fromB64url(parts[0]))) as LinkClaims; } catch { return null; }
  if (!claims?.uid || typeof claims.exp !== 'number' || claims.exp < now) return null;
  return claims;
}
