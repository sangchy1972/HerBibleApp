// Firebase ID-token verification (RS256 against Google's published JWKS) —
// the only way the APP talks to this Worker: Settings → "Email preferences"
// opens /email/prefs/open?t=<idToken>, we verify it here and bounce her to
// her own preference page. No Admin SDK, no shared secret, nothing stored.
export interface IdTokenClaims {
  sub: string;
  aud: string;
  iss: string;
  exp: number;
  iat: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  firebase?: { sign_in_provider?: string };
}

export const FIREBASE_JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

interface Jwk extends JsonWebKey { kid?: string }
let jwksCache: { keys: Jwk[]; fetchedAt: number } | null = null;
const JWKS_TTL_MS = 6 * 3_600_000;

function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeJson<T>(part: string): T | null {
  try { return JSON.parse(new TextDecoder().decode(b64urlToBytes(part))) as T; } catch { return null; }
}

async function fetchJwks(fetchImpl: typeof fetch, now: number, force: boolean): Promise<Jwk[]> {
  if (!force && jwksCache && now - jwksCache.fetchedAt < JWKS_TTL_MS) return jwksCache.keys;
  const res = await fetchImpl(FIREBASE_JWKS_URL);
  if (!res.ok) throw new Error(`jwks ${res.status}`);
  const j = await res.json() as { keys?: Jwk[] };
  jwksCache = { keys: j.keys ?? [], fetchedAt: now };
  return jwksCache.keys;
}

export function resetJwksCache(): void { jwksCache = null; }

export async function verifyFirebaseIdToken(
  token: string, projectId: string, fetchImpl: typeof fetch = fetch, now = Date.now(),
): Promise<IdTokenClaims | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const header = decodeJson<{ alg?: string; kid?: string }>(parts[0]);
  const claims = decodeJson<IdTokenClaims>(parts[1]);
  if (!header || !claims || header.alg !== 'RS256' || !header.kid) return null;

  let keys = await fetchJwks(fetchImpl, now, false);
  let jwk = keys.find(k => k.kid === header.kid);
  if (!jwk) {   // key rotation: refetch once
    keys = await fetchJwks(fetchImpl, now, true);
    jwk = keys.find(k => k.kid === header.kid);
    if (!jwk) return null;
  }
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) return null;

  const nowSec = Math.floor(now / 1000);
  if (claims.aud !== projectId) return null;
  if (claims.iss !== `https://securetoken.google.com/${projectId}`) return null;
  if (typeof claims.exp !== 'number' || claims.exp <= nowSec) return null;
  if (typeof claims.iat !== 'number' || claims.iat > nowSec + 300) return null;
  if (!claims.sub) return null;
  return claims;
}
