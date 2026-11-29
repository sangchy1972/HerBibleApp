// End-to-end through MemoryStore with a fake network: the scan creates
// profiles, the welcome series fires on schedule and never twice, old readers
// never get a welcome, and everything decided lands in the send log.
import { runScheduled } from '../src/cron';
import { DEVOTIONAL_ISSUES, type DevotionalLocale } from '../src/devotionals';
import { MemoryStore } from '../src/store';
import type { Env } from '../src/types';

const NOW = Date.UTC(2026, 8, 5, 12, 0, 0);            // 2026-09-05 12:00Z = 09:00 in São Paulo
const DAY = 86_400_000;

function env(): Env {
  return {
    DB: {} as Env['DB'],
    BREVO_API_KEY: 'brevo-key', FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: 'svc@x.iam', private_key: 'unused-in-tests' }),
    WEBHOOK_SECRET: 'wh', PUBLIC_BASE_URL: 'https://email.everlandapps.com', FROM_ADDRESS: 'hello@mail.everlandapps.com',
    REPLY_TO: 'support@everlandapps.com', ASSET_BASE: 'https://covers.everlandapps.com/email', DAILY_SEND_BUDGET: '300',
    WEEKLY_CAP: '2', FIREBASE_PROJECT_ID: 'herbible-d1cc7', WELCOME_PLAN_SLUG: 'overcoming-anxiety',
    IOS_STORE_URL: 'https://apps.apple.com/app/id1', ANDROID_STORE_URL: 'https://play.google.com/store/apps/details?id=x',
    SCAN_LIMIT: '10', MAX_SENDS_PER_RUN: '10', DEVOTIONAL_START_YMD: '2026-09-09', HERO_READY: '0',
  };
}

interface FakeNet {
  docs: { uid: string; updatedAtIso: string; payload: Record<string, unknown> }[];
  auth: Record<string, { email: string; displayName?: string }>;
  sent: { to: string; subject: string; tags: string[]; html: string }[];
  fetch: typeof fetch;
}

function fakeNet(): FakeNet {
  const net: FakeNet = { docs: [], auth: {}, sent: [], fetch: undefined as unknown as typeof fetch };
  net.fetch = (async (url: string, init?: RequestInit) => {
    if (url.startsWith('https://oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }));
    if (url.includes(':runQuery')) {
      const q = JSON.parse(init?.body as string).structuredQuery;
      const since = q.where?.fieldFilter?.value?.timestampValue as string | undefined;
      const rows = net.docs
        .filter(d => !since || Date.parse(d.updatedAtIso) > Date.parse(since))
        .sort((a, b) => Date.parse(a.updatedAtIso) - Date.parse(b.updatedAtIso))
        .slice(0, q.limit)
        .map(d => ({ document: {
          name: `projects/p/databases/(default)/documents/users/${d.uid}`,
          fields: { schema: { integerValue: '1' }, updatedAt: { timestampValue: d.updatedAtIso },
            payload: { stringValue: JSON.stringify(Object.fromEntries(Object.entries(d.payload).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]))) } },
        } }));
      return new Response(JSON.stringify(rows));
    }
    if (url.includes('accounts:lookup')) {
      const uid = JSON.parse(init?.body as string).localId[0] as string;
      const a = net.auth[uid];
      return new Response(JSON.stringify(a ? { users: [{ localId: uid, email: a.email, displayName: a.displayName, emailVerified: true }] } : {}));
    }
    if (url === 'https://api.brevo.com/v3/smtp/email') {
      const b = JSON.parse(init?.body as string);
      net.sent.push({ to: b.to[0].email, subject: b.subject, tags: b.tags ?? [], html: b.htmlContent });
      return new Response(JSON.stringify({ messageId: `<m${net.sent.length}@brevo>` }), { status: 201 });
    }
    throw new Error(`unexpected fetch ${url}`);
  }) as unknown as typeof fetch;
  return net;
}

// Mock the JWT signer: the cron only needs a token string.
jest.mock('../src/firestore', () => {
  const real = jest.requireActual('../src/firestore');
  return { ...real, getAccessToken: async () => 'tok' };
});

const NEW_USER_PAYLOAD = {
  'ui:lang:v1': 'pt', 'auth:signed-up:v1': '1', 'daily-verses:first-launch-date': '2026-09-05',
  'activity:dates': ['2026-09-05'],
  'email:profile:v1': { email: 'ana@example.com', timezone: 'America/Sao_Paulo', country: 'US' },
};

describe('runScheduled', () => {
  test('a new reader gets welcome #1 on the first scan and never again', async () => {
    const store = new MemoryStore();
    const net = fakeNet();
    net.docs.push({ uid: 'u1', updatedAtIso: '2026-09-05T11:50:00Z', payload: NEW_USER_PAYLOAD });

    const r1 = await runScheduled(env(), store, { fetchImpl: net.fetch, now: NOW });
    expect(r1.errors).toEqual([]);
    expect(r1).toMatchObject({ scanned: 1, created: 1, sent: 1 });
    expect(net.sent).toHaveLength(1);
    expect(net.sent[0]).toMatchObject({ to: 'ana@example.com', tags: ['tx_welcome_1', 'pt'] });
    expect(net.sent[0].html).toContain('Bíblia para Ela');
    expect(net.sent[0].html).toContain('overcoming-anxiety');
    const p = await store.getProfile('u1');
    expect(p).toMatchObject({ email: 'ana@example.com', locale: 'pt', timezone: 'America/Sao_Paulo', country_code: 'US', consent_marketing: 'granted', consent_habit: 'true' });
    expect(await store.getState('scan:since')).toBe('2026-09-05T11:50:00Z');
    expect(await store.budgetSent('2026-09-05')).toBe(1);

    // Same doc touched again later: profile updates, no second welcome.
    net.docs[0].updatedAtIso = '2026-09-05T11:58:00Z';
    const r2 = await runScheduled(env(), store, { fetchImpl: net.fetch, now: NOW + 60_000 });
    expect(r2).toMatchObject({ scanned: 1, created: 0, sent: 0 });
    expect(net.sent).toHaveLength(1);
  });

  test('older builds without the email hint are looked up in Firebase Auth; strict regions start pending', async () => {
    const store = new MemoryStore();
    const net = fakeNet();
    net.auth.u2 = { email: 'Claire@Example.com', displayName: 'Claire Dubois' };
    net.docs.push({ uid: 'u2', updatedAtIso: '2026-09-05T11:50:00Z', payload: { 'ui:lang:v1': 'fr', 'auth:signed-up:v1': '1', 'daily-verses:first-launch-date': '2026-09-04' } });
    const r = await runScheduled(env(), store, { fetchImpl: net.fetch, now: NOW });
    expect(r.errors).toEqual([]);
    const p = await store.getProfile('u2');
    expect(p).toMatchObject({ email: 'claire@example.com', first_name: 'Claire', locale: 'fr', timezone: 'UTC', consent_marketing: 'pending', consent_habit: 'pending' });
    expect(net.sent[0].subject).toMatch(/Claire|Bienvenue|premières/i);
  });

  test('a long-time reader seen for the first time gets NO welcome', async () => {
    const store = new MemoryStore();
    const net = fakeNet();
    net.docs.push({ uid: 'u3', updatedAtIso: '2026-09-05T11:50:00Z', payload: { ...NEW_USER_PAYLOAD, 'daily-verses:first-launch-date': '2026-06-01' } });
    const r = await runScheduled(env(), store, { fetchImpl: net.fetch, now: NOW });
    expect(r).toMatchObject({ created: 1, sent: 0 });
    expect((await store.getProfile('u3'))?.signed_up_at).toBe(Date.UTC(2026, 5, 1));
  });

  test('welcome #2 fires at 09:00 local on day 2 unless a plan was started; #3 on day 5', async () => {
    const store = new MemoryStore();
    const net = fakeNet();
    const signedUp = NOW - 2 * DAY - 3_600_000;
    await store.upsertProfile({ user_id: 'u4', email: 'a@x.com', locale: 'en', timezone: 'America/Sao_Paulo', signed_up_at: signedUp, consent_marketing: 'granted', consent_habit: 'true', consent_badge: 'true' }, NOW - 2 * DAY);
    await store.logSend({ id: '1', user_id: 'u4', email_id: 'tx_welcome_1', locale: 'en', subject_variant: 'a', category: 'transactional', scheduled_at: signedUp, sent_at: signedUp, esp_message_id: null, status: 'sent', suppressed_reason: null, idempotency_key: 'u4:welcome1', local_ymd: '2026-09-03' });
    await store.upsertProfile({ user_id: 'u5', email: 'b@x.com', locale: 'en', timezone: 'America/Sao_Paulo', signed_up_at: signedUp, plan_started: 1 }, NOW - 2 * DAY);
    await store.logSend({ id: '2', user_id: 'u5', email_id: 'tx_welcome_1', locale: 'en', subject_variant: 'a', category: 'transactional', scheduled_at: signedUp, sent_at: signedUp, esp_message_id: null, status: 'sent', suppressed_reason: null, idempotency_key: 'u5:welcome1', local_ymd: '2026-09-03' });

    // 08:00 local: nothing.
    const early = await runScheduled(env(), store, { fetchImpl: net.fetch, now: NOW - 3_600_000 });
    expect(early.sent + early.suppressed).toBe(0);
    // 09:00 local: u4 gets #2, u5's #2 is suppressed (already started a plan) and logged as such.
    const nine = await runScheduled(env(), store, { fetchImpl: net.fetch, now: NOW });
    expect(nine.errors).toEqual([]);
    expect(net.sent.map(s => s.to)).toEqual(['a@x.com']);
    expect(net.sent[0].tags[0]).toBe('tx_welcome_2');
    const u5 = store.sends.find(s => s.user_id === 'u5' && s.email_id === 'tx_welcome_2');
    expect(u5).toMatchObject({ status: 'suppressed', suppressed_reason: 'already_started_plan', idempotency_key: 'u5:welcome2' });
    // 09:30 local, same day: nothing repeats.
    const again = await runScheduled(env(), store, { fetchImpl: net.fetch, now: NOW + 30 * 60_000 });
    expect(again.sent + again.suppressed).toBe(0);
    // Day 5 at 09:00: #3 for both.
    const day5 = await runScheduled(env(), store, { fetchImpl: net.fetch, now: NOW + 3 * DAY });
    expect(day5.sent).toBe(2);
    expect(net.sent.slice(1).map(s => s.tags[0])).toEqual(['tx_welcome_3', 'tx_welcome_3']);
  });

  test('an exhausted daily allowance holds the mail and logs why', async () => {
    const store = new MemoryStore();
    const net = fakeNet();
    await store.budgetIncrement('2026-09-05', 300);
    net.docs.push({ uid: 'u6', updatedAtIso: '2026-09-05T11:50:00Z', payload: NEW_USER_PAYLOAD });
    const r = await runScheduled(env(), store, { fetchImpl: net.fetch, now: NOW });
    expect(r.sent).toBe(0);
    expect(net.sent).toHaveLength(0);
    expect(store.sends[0]).toMatchObject({ email_id: 'tx_welcome_1', status: 'suppressed', suppressed_reason: 'daily_budget' });
  });

  const WED = Date.UTC(2026, 8, 9, 15, 0, 0);            // Wed 2026-09-09 12:00 in São Paulo
  const reader = (uid: string, patch: Partial<Parameters<MemoryStore['upsertProfile']>[0]>) => ({
    user_id: uid, email: `${uid}@x.com`, locale: 'en', timezone: 'America/Sao_Paulo', signed_up_at: WED - 20 * DAY,
    consent_marketing: 'granted' as const, consent_habit: 'true' as const, consent_badge: 'true' as const, ...patch,
  });

  test('the devotional goes out Wednesday noon local, one issue a week, never twice; no consent → logged, not mailed', async () => {
    const store = new MemoryStore();
    const net = fakeNet();
    await store.upsertProfile(reader('d1', { first_name: 'Ana', locale: 'pt' }), WED - 20 * DAY);
    await store.upsertProfile(reader('d2', { locale: 'fr', consent_marketing: 'pending' }), WED - 20 * DAY);
    const w1pt = DEVOTIONAL_ISSUES[0].locales.pt as DevotionalLocale;

    const tuesday = await runScheduled(env(), store, { fetchImpl: net.fetch, now: WED - DAY });
    const early = await runScheduled(env(), store, { fetchImpl: net.fetch, now: WED - 5 * 60_000 });   // 11:55
    expect(tuesday.sent + tuesday.suppressed + early.sent + early.suppressed).toBe(0);

    const wed = await runScheduled(env(), store, { fetchImpl: net.fetch, now: WED });
    expect(wed.errors).toEqual([]);
    expect(net.sent).toHaveLength(1);
    expect(net.sent[0]).toMatchObject({ to: 'd1@x.com', tags: ['content_weekly_devotional', 'pt'] });
    expect(net.sent[0].html).toContain(w1pt.verse_ref);
    expect(net.sent[0].html).not.toContain('Ana Costa');
    expect(net.sent[0].html).toContain(w1pt.greeting.replace('{{first_name}}', 'Ana'));
    expect(net.sent[0].html).not.toMatch(/\{\{|\}\}/);
    expect(store.sends.find(s => s.user_id === 'd2')).toMatchObject({
      email_id: 'content_weekly_devotional', status: 'suppressed', suppressed_reason: 'no_consent', idempotency_key: 'd2:devotional:W01:2026-09-09',
    });

    const again = await runScheduled(env(), store, { fetchImpl: net.fetch, now: WED + 5 * 60_000 });
    expect(again.sent + again.suppressed).toBe(0);
    const nextWeek = await runScheduled(env(), store, { fetchImpl: net.fetch, now: WED + 7 * DAY });
    expect(nextWeek.sent).toBe(1);
    expect(store.sends.filter(s => s.user_id === 'd1' && s.status === 'sent').map(s => s.idempotency_key))
      .toEqual(['d1:devotional:W01', 'd1:devotional:W02']);
  });

  test('a devotional the Wednesday allowance could not carry is retried Thursday, and the window closes after', async () => {
    const store = new MemoryStore();
    const net = fakeNet();
    await store.upsertProfile(reader('d3', {}), WED - 20 * DAY);
    await store.budgetIncrement('2026-09-09', 300);
    const wed = await runScheduled(env(), store, { fetchImpl: net.fetch, now: WED });
    expect(wed.suppressed).toBe(1);
    expect(store.sends[0]).toMatchObject({ suppressed_reason: 'daily_budget', idempotency_key: 'd3:devotional:W01:2026-09-09' });
    const thu = await runScheduled(env(), store, { fetchImpl: net.fetch, now: WED + DAY });
    expect(thu.sent).toBe(1);
    expect(net.sent[0].tags[0]).toBe('content_weekly_devotional');
    // A reader still unserved on Friday waits for next week's issue.
    await store.upsertProfile(reader('d4', {}), WED - 20 * DAY);
    const fri = await runScheduled(env(), store, { fetchImpl: net.fetch, now: WED + 2 * DAY });
    expect(fri.sent + fri.suppressed).toBe(0);
  });

  test('a reader without a first name gets the generic greeting, never "Hi ,"', async () => {
    const store = new MemoryStore();
    const net = fakeNet();
    await store.upsertProfile(reader('d5', { first_name: null }), WED - 20 * DAY);
    await runScheduled(env(), store, { fetchImpl: net.fetch, now: WED });
    expect(net.sent[0].html).toContain('>Hi there,</p>');
    expect(net.sent[0].html).not.toMatch(/Hi ,|Hi\s*,<\/p>/);
  });

  test('SEND_ALLOWLIST leaves every other reader untouched; lifting it lets the welcome catch up at nine', async () => {
    const store = new MemoryStore();
    const net = fakeNet();
    net.docs.push({ uid: 'a1', updatedAtIso: '2026-09-05T11:50:00Z', payload: NEW_USER_PAYLOAD });
    const gated = await runScheduled({ ...env(), SEND_ALLOWLIST: 'owner@example.com' }, store, { fetchImpl: net.fetch, now: NOW });
    expect(gated).toMatchObject({ scanned: 1, created: 1, sent: 0, suppressed: 0 });
    expect(store.sends).toHaveLength(0);
    expect(net.sent).toHaveLength(0);
    // Two days on, 09:00 local, gate open: welcome #1 arrives (alone).
    const open = await runScheduled(env(), store, { fetchImpl: net.fetch, now: NOW + 2 * DAY });
    expect(open.sent).toBe(1);
    expect(net.sent.map(s => s.tags[0])).toEqual(['tx_welcome_1']);
  });

  test('without its secrets the run does nothing but say so', async () => {
    const store = new MemoryStore();
    const r = await runScheduled({ ...env(), BREVO_API_KEY: '' }, store, { fetchImpl: fakeNet().fetch, now: NOW });
    expect(r.errors[0]).toMatch(/not_configured/);
    expect(store.sends).toHaveLength(0);
  });

  test('a Firestore failure is reported and the cursor stays put', async () => {
    const store = new MemoryStore();
    const broken = (async () => { throw new Error('boom'); }) as unknown as typeof fetch;
    const r = await runScheduled(env(), store, { fetchImpl: broken, now: NOW });
    expect(r.errors[0]).toMatch(/scan: boom/);
    expect(await store.getState('scan:since')).toBeNull();
  });

  test('reuses distinctTimezones once per run and batches same-day devotional zones into one query', async () => {
    const store = new MemoryStore();
    const net = fakeNet();
    // Both zones are on Wednesday 2026-09-09 inside the 12:00-20:59 window at 18:00 UTC.
    const wedUtc18 = Date.UTC(2026, 8, 9, 18, 0, 0);
    await store.upsertProfile(reader('z1', { timezone: 'America/Sao_Paulo' }), wedUtc18 - 20 * DAY);      // 15:00 Wed
    await store.upsertProfile(reader('z2', { timezone: 'America/New_York' }), wedUtc18 - 20 * DAY);       // 14:00 Wed
    await store.upsertProfile(reader('z3', { timezone: 'Europe/London' }), wedUtc18 - 20 * DAY);          // 19:00 Wed

    let tzCalls = 0;
    let devotionalBatchCalls = 0;
    const origTz = store.distinctTimezones.bind(store);
    const origProfiles = store.profilesInTimezones.bind(store);
    store.distinctTimezones = async () => { tzCalls++; return origTz(); };
    store.profilesInTimezones = async (zones, limit, notDecided) => {
      if (notDecided) devotionalBatchCalls++;
      return origProfiles(zones, limit, notDecided);
    };

    const r = await runScheduled(env(), store, { fetchImpl: net.fetch, now: wedUtc18 });
    expect(r.errors).toEqual([]);
    expect(r.sent).toBe(3);
    expect(tzCalls).toBe(1);
    expect(devotionalBatchCalls).toBe(1);
  });
});
