import { resetJwksCache, verifyFirebaseIdToken, FIREBASE_JWKS_URL } from '../src/idtoken';
import { handleRequest } from '../src/routes';
import { MemoryStore } from '../src/store';
import type { Env } from '../src/types';

const PROJECT = 'herbible-d1cc7';
const NOW = Date.UTC(2026, 8, 5, 12, 0, 0);

function b64url(input: string | ArrayBuffer): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
  return Buffer.from(bytes).toString('base64url');
}

async function makeSigner() {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'kid-1', use: 'sig', alg: 'RS256' };
  const sign = async (claims: Record<string, unknown>, kid = 'kid-1') => {
    const h = b64url(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' }));
    const p = b64url(JSON.stringify(claims));
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${h}.${p}`));
    return `${h}.${p}.${b64url(sig)}`;
  };
  const fetchImpl = (async (url: string) => {
    if (url === FIREBASE_JWKS_URL) return new Response(JSON.stringify({ keys: [jwk] }));
    throw new Error(`unexpected ${url}`);
  }) as unknown as typeof fetch;
  return { sign, fetchImpl };
}

const goodClaims = (over: Record<string, unknown> = {}) => ({
  sub: 'uid-9', aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`,
  iat: NOW / 1000 - 10, exp: NOW / 1000 + 3000, email: 'Ana@Example.com', email_verified: true, name: 'Ana Sousa', ...over,
});

describe('verifyFirebaseIdToken', () => {
  beforeEach(() => resetJwksCache());

  test('accepts a well-formed token signed by a published key', async () => {
    const { sign, fetchImpl } = await makeSigner();
    const claims = await verifyFirebaseIdToken(await sign(goodClaims()), PROJECT, fetchImpl, NOW);
    expect(claims).toMatchObject({ sub: 'uid-9', email: 'Ana@Example.com' });
  });

  test('rejects wrong audience, wrong issuer, expiry, unknown key, and a tampered payload', async () => {
    const { sign, fetchImpl } = await makeSigner();
    expect(await verifyFirebaseIdToken(await sign(goodClaims({ aud: 'other' })), PROJECT, fetchImpl, NOW)).toBeNull();
    expect(await verifyFirebaseIdToken(await sign(goodClaims({ iss: 'https://evil' })), PROJECT, fetchImpl, NOW)).toBeNull();
    expect(await verifyFirebaseIdToken(await sign(goodClaims({ exp: NOW / 1000 - 1 })), PROJECT, fetchImpl, NOW)).toBeNull();
    expect(await verifyFirebaseIdToken(await sign(goodClaims(), 'kid-unknown'), PROJECT, fetchImpl, NOW)).toBeNull();
    const t = await sign(goodClaims());
    const [h, , s] = t.split('.');
    const forged = `${h}.${b64url(JSON.stringify(goodClaims({ sub: 'someone-else' })))}.${s}`;
    expect(await verifyFirebaseIdToken(forged, PROJECT, fetchImpl, NOW)).toBeNull();
    expect(await verifyFirebaseIdToken('garbage', PROJECT, fetchImpl, NOW)).toBeNull();
  });
});

describe('app → preference centre (two hops)', () => {
  const ENV = { FIREBASE_PROJECT_ID: PROJECT, PUBLIC_BASE_URL: 'https://email.everlandapps.com', WEBHOOK_SECRET: 'hmac-secret', IOS_STORE_URL: 'https://a', ANDROID_STORE_URL: 'https://p' } as unknown as Env;
  const link = (token: string, q = 'l=pt&tz=America/Sao_Paulo') =>
    new Request(`https://email.everlandapps.com/email/prefs/link?${q}`, { method: 'POST', headers: { authorization: `Bearer ${token}` } });

  test('POST /email/prefs/link swaps a valid ID token for a coded URL; GET /open creates the profile and bounces', async () => {
    resetJwksCache();
    const { sign, fetchImpl } = await makeSigner();
    const store = new MemoryStore();
    const res = await handleRequest(link(await sign(goodClaims())), ENV, store, NOW, fetchImpl);
    expect(res.status).toBe(200);
    const { url } = await res.json() as { url: string };
    expect(url).toMatch(/^https:\/\/email\.everlandapps\.com\/email\/prefs\/open\?c=[A-Za-z0-9_.-]+&l=pt&tz=America%2FSao_Paulo$/);
    expect(url).not.toContain('eyJhbGciOiJSUzI1NiI');   // never the ID token itself
    expect(store.profiles.size).toBe(0);               // the link hop creates nothing

    const open = await handleRequest(new Request(url), ENV, store, NOW + 60_000, fetchImpl);
    expect(open.status).toBe(302);
    const p = await store.getProfile('uid-9');
    expect(p).toMatchObject({ email: 'ana@example.com', first_name: 'Ana', locale: 'pt', timezone: 'America/Sao_Paulo', consent_marketing: 'pending' });
    expect(open.headers.get('location')).toBe(`/email/prefs?token=${encodeURIComponent(p!.unsubscribe_token)}`);
    // Second visit: same profile, no duplicate; locale stays the app's.
    const again = await handleRequest(new Request(url.replace('l=pt', 'l=en')), ENV, store, NOW + 120_000, fetchImpl);
    expect(again.status).toBe(302);
    expect(store.profiles.size).toBe(1);
    expect((await store.getProfile('uid-9'))?.locale).toBe('pt');
  });

  test('a bad ID token is 401 on the link hop; an expired or forged code is refused on open', async () => {
    resetJwksCache();
    const { sign, fetchImpl } = await makeSigner();
    const store = new MemoryStore();
    expect((await handleRequest(link('nope'), ENV, store, NOW, fetchImpl)).status).toBe(401);
    expect((await handleRequest(new Request('https://email.everlandapps.com/email/prefs/link', { method: 'POST' }), ENV, store, NOW, fetchImpl)).status).toBe(401);

    const { url } = await (await handleRequest(link(await sign(goodClaims())), ENV, store, NOW, fetchImpl)).json() as { url: string };
    const expired = await handleRequest(new Request(url), ENV, store, NOW + 11 * 60_000, fetchImpl);
    expect(expired.status).toBe(401);
    const forged = await handleRequest(new Request(url.replace(/c=[^&]+/, 'c=abc.def')), ENV, store, NOW, fetchImpl);
    expect(forged.status).toBe(401);
    expect(await forged.text()).toContain('Este link não é válido');
    expect(store.profiles.size).toBe(0);
  });
});
