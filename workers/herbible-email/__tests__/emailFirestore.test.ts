import { buildJwtClaims, buildScanQuery, firstNameFrom, parseAuthLookup, parseBackupDoc, signJwt } from '../src/firestore';
import { parseWebhookEvent, sendViaBrevo } from '../src/brevo';
import { badgeName, defaultTier, ALL_BADGES, planInfo, welcomePlanSlug } from '../src/data';

describe('firestore parsing', () => {
  test('parseBackupDoc reads the typed envelope', () => {
    const d = parseBackupDoc({
      name: 'projects/herbible-d1cc7/databases/(default)/documents/users/abc123',
      fields: { schema: { integerValue: '1' }, updatedAt: { timestampValue: '2026-09-05T10:00:00.123456Z' }, payload: { stringValue: '{"ui:lang:v1":"de"}' } },
    });
    expect(d).toEqual({ uid: 'abc123', updatedAt: Date.parse('2026-09-05T10:00:00.123456Z'), updatedAtIso: '2026-09-05T10:00:00.123456Z', schema: 1, payload: '{"ui:lang:v1":"de"}' });
    expect(parseBackupDoc({ name: 'x/users/u', fields: { payload: { stringValue: '{}' } } })).toBeNull();   // no updatedAt
    expect(parseBackupDoc(null)).toBeNull();
  });

  test('scan query is incremental and ordered', () => {
    const q = buildScanQuery('2026-09-05T10:00:00Z', 10) as { structuredQuery: Record<string, unknown> };
    expect(q.structuredQuery.limit).toBe(10);
    expect(q.structuredQuery.where).toEqual({ fieldFilter: { field: { fieldPath: 'updatedAt' }, op: 'GREATER_THAN', value: { timestampValue: '2026-09-05T10:00:00Z' } } });
    expect((buildScanQuery(null, 5) as { structuredQuery: Record<string, unknown> }).structuredQuery.where).toBeUndefined();
  });

  test('auth lookup → email, relay flag, first name', () => {
    const u = parseAuthLookup({ users: [{ localId: 'u1', email: 'Ana@PrivateRelay.AppleID.com', emailVerified: true, displayName: 'Ana Sousa', providerUserInfo: [{ providerId: 'apple.com' }] }] }, 'u1');
    expect(u).toMatchObject({ uid: 'u1', email: 'ana@privaterelay.appleid.com', isAppleRelay: true, displayName: 'Ana Sousa', providerIds: ['apple.com'] });
    expect(parseAuthLookup({}, 'u1')).toBeNull();
    expect(firstNameFrom('Ana Sousa')).toBe('Ana');
    expect(firstNameFrom('ana123')).toBeNull();
    expect(firstNameFrom('ana@example.com')).toBeNull();
    expect(firstNameFrom(null)).toBeNull();
  });

  test('JWT claims and RS256 signature verify with the public key', async () => {
    const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
    const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
    const b64 = Buffer.from(pkcs8).toString('base64').match(/.{1,64}/g)!.join('\n');
    const pem = `-----BEGIN PRIVATE KEY-----\n${b64}\n-----END PRIVATE KEY-----\n`;
    const sa = { client_email: 'svc@herbible-d1cc7.iam.gserviceaccount.com', private_key: pem };
    const claims = buildJwtClaims(sa, 1_757_000_000_000);
    expect(claims).toMatchObject({ iss: sa.client_email, aud: 'https://oauth2.googleapis.com/token', iat: 1_757_000_000, exp: 1_757_003_600 });
    const jwt = await signJwt(sa, claims);
    const [h, p, s] = jwt.split('.');
    expect(JSON.parse(Buffer.from(h, 'base64url').toString())).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(JSON.parse(Buffer.from(p, 'base64url').toString()).iss).toBe(sa.client_email);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', pair.publicKey, Buffer.from(s, 'base64url'), new TextEncoder().encode(`${h}.${p}`));
    expect(ok).toBe(true);
  });
});

describe('brevo', () => {
  test('sendViaBrevo posts the transactional payload and returns the message id', async () => {
    let captured: { url: string; init: RequestInit } | null = null;
    const fakeFetch = (async (url: string, init: RequestInit) => {
      captured = { url, init };
      return new Response(JSON.stringify({ messageId: '<abc@smtp-relay.mailin.fr>' }), { status: 201 });
    }) as unknown as typeof fetch;
    const r = await sendViaBrevo('key', {
      toEmail: 'ana@example.com', toName: 'Ana', fromName: 'Her Bible', fromEmail: 'hello@mail.everlandapps.com', replyTo: 'support@everlandapps.com',
      subject: 'Hi', html: '<p>x</p>', text: 'x', headers: { 'List-Unsubscribe': '<https://u>' }, tags: ['tx_welcome_1'],
    }, fakeFetch);
    expect(r.messageId).toBe('<abc@smtp-relay.mailin.fr>');
    const c = captured as unknown as { url: string; init: RequestInit };
    expect(c.url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((c.init.headers as Record<string, string>)['api-key']).toBe('key');
    const body = JSON.parse(c.init.body as string);
    expect(body).toMatchObject({ sender: { name: 'Her Bible', email: 'hello@mail.everlandapps.com' }, to: [{ email: 'ana@example.com', name: 'Ana' }], replyTo: { email: 'support@everlandapps.com' }, subject: 'Hi', headers: { 'List-Unsubscribe': '<https://u>' }, tags: ['tx_welcome_1'] });
  });

  test('a non-2xx response throws with the status', async () => {
    const fakeFetch = (async () => new Response('{"message":"Key not found"}', { status: 401 })) as unknown as typeof fetch;
    await expect(sendViaBrevo('bad', { toEmail: 'a@b.c', fromName: 'x', fromEmail: 'x@y.z', replyTo: 'r@y.z', subject: 's', html: 'h', text: 't' }, fakeFetch)).rejects.toThrow(/401/);
  });

  test('webhook events map to our vocabulary', () => {
    expect(parseWebhookEvent({ event: 'delivered', 'message-id': '<m1>', email: 'A@B.C', ts_event: 1_757_000_000 })).toMatchObject({ kind: 'delivered', messageId: '<m1>', email: 'a@b.c', at: 1_757_000_000_000 });
    expect(parseWebhookEvent({ event: 'unique_opened', messageId: 'm2' })?.kind).toBe('opened');
    expect(parseWebhookEvent({ event: 'click', link: 'https://x' })).toMatchObject({ kind: 'clicked', link: 'https://x' });
    expect(parseWebhookEvent({ event: 'hard_bounce' })?.kind).toBe('hard_bounce');
    expect(parseWebhookEvent({ event: 'spam' })?.kind).toBe('complaint');
    expect(parseWebhookEvent({ event: 'unsubscribed' })?.kind).toBe('unsubscribed');
    expect(parseWebhookEvent({ event: 'whatever' })?.kind).toBe('other');
    expect(parseWebhookEvent('nope')).toBeNull();
  });
});

describe('reference data', () => {
  test('the welcome plan exists in every locale and is five days', () => {
    const slug = welcomePlanSlug('overcoming-anxiety');
    expect(slug).toBe('overcoming-anxiety');
    for (const l of ['en', 'es', 'pt', 'fr', 'de', 'zh-Hans', 'zh-Hant'] as const) {
      const p = planInfo(l, slug);
      expect(p?.days).toBe(5);
      expect(p?.title.length).toBeGreaterThan(3);
      expect(p?.cover).toMatch(/covers\.everlandapps\.com\/v1\/covers\/overcoming-anxiety\.webp$/);
    }
    expect(welcomePlanSlug('does-not-exist')).not.toBe('does-not-exist');
  });
  test('badges: 72 with names in every locale and a rarity-based default tier', () => {
    expect(ALL_BADGES).toHaveLength(72);
    expect(badgeName('prayer.first', 'pt')).toBe('Primeira Luz');
    expect(badgeName('prayer.first', 'zh-Hant')).toBe('初次禱告');
    expect(badgeName('nope', 'en')).toBeNull();
    const tiers = ALL_BADGES.map(defaultTier);
    expect(tiers.filter(t => t === 'S').length).toBeGreaterThan(0);
    expect(tiers.filter(t => t === 'C').length).toBeGreaterThan(0);
    for (const b of ALL_BADGES) expect(b.image).toMatch(/^https:\/\/covers\.everlandapps\.com\/v1\/badges\/.+\.png$/);
  });
});
