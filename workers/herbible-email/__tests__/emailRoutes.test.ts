// The public surface: one-click unsubscribe without login, the preference
// centre round trip, the deep-link bounce, and the ESP webhook side effects.
import { handleRequest } from '../src/routes';
import { MemoryStore } from '../src/store';
import type { Env } from '../src/types';

const NOW = Date.UTC(2026, 8, 5, 12, 0, 0);
const ENV = {
  WEBHOOK_SECRET: 'wh-secret', PUBLIC_BASE_URL: 'https://email.everlandapps.com',
  IOS_STORE_URL: 'https://apps.apple.com/app/id1', ANDROID_STORE_URL: 'https://play.google.com/store/apps/details?id=x',
} as unknown as Env;

async function seed(store: MemoryStore) {
  await store.upsertProfile({
    user_id: 'u1', email: 'ana@example.com', locale: 'pt', timezone: 'America/Sao_Paulo', unsubscribe_token: 'tok-ana',
    consent_marketing: 'granted', consent_habit: 'true', consent_badge: 'true', is_apple_relay: 0,
  }, NOW);
  await store.logSend({ id: 's1', user_id: 'u1', email_id: 'habit_daily_plan', locale: 'pt', subject_variant: 'a', category: 'habit', scheduled_at: NOW, sent_at: NOW, esp_message_id: '<m1>', status: 'sent', suppressed_reason: null, idempotency_key: null, local_ymd: '2026-09-05' });
}

const req = (path: string, init?: RequestInit) => new Request(`https://email.everlandapps.com${path}`, init);

describe('universal / app links', () => {
  test('the AASA names the app and only /go', async () => {
    const res = await handleRequest(req('/.well-known/apple-app-site-association'), ENV, new MemoryStore(), NOW);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    const body = await res.json();
    expect(body.applinks.details[0].appID).toBe('Y9Z8TLR3NT.com.holy.bible.kjv.audio.prayer');
    expect(body.applinks.details[0].components[0]['/']).toBe('/go');
  });
  test('assetlinks needs the signing fingerprint; garbage is dropped', async () => {
    expect((await handleRequest(req('/.well-known/assetlinks.json'), ENV, new MemoryStore(), NOW)).status).toBe(404);
    const fp = Array(32).fill('AB').join(':');
    const res = await handleRequest(req('/.well-known/assetlinks.json'), { ...ENV, ANDROID_CERT_SHA256: ` ${fp.toLowerCase()} , nonsense` } as Env, new MemoryStore(), NOW);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body[0].target).toEqual({ namespace: 'android_app', package_name: 'com.holy.bible.kjv.audio.prayer', sha256_cert_fingerprints: [fp] });
  });
  test('the bounce page keeps the plan slug in the deep link', async () => {
    const html = await (await handleRequest(req('/go?to=plan%2Fovercoming-anxiety&l=en'), ENV, new MemoryStore(), NOW)).text();
    expect(html).toContain('herbible://plan/overcoming-anxiety');
    const bad = await (await handleRequest(req('/go?to=plan%2F..%2Fx&l=en'), ENV, new MemoryStore(), NOW)).text();
    expect(bad).toContain('herbible://plan"');
  });
});

describe('admin test-send', () => {
  const SEND_ENV = {
    ...ENV, BREVO_API_KEY: 'brevo-key', FROM_ADDRESS: 'hello@mail.everlandapps.com', REPLY_TO: 'support@everlandapps.com',
    ASSET_BASE: 'https://covers.everlandapps.com/email', WELCOME_PLAN_SLUG: 'overcoming-anxiety', DEVOTIONAL_START_YMD: '2026-09-09',
  } as unknown as Env;
  const brevo = () => {
    const sent: { to: string; subject: string; tags: string[]; html: string }[] = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      if (url !== 'https://api.brevo.com/v3/smtp/email') throw new Error(`unexpected fetch ${url}`);
      const b = JSON.parse(init?.body as string);
      sent.push({ to: b.to[0].email, subject: b.subject, tags: b.tags, html: b.htmlContent });
      return new Response(JSON.stringify({ messageId: '<t1@brevo>' }), { status: 201 });
    }) as unknown as typeof fetch;
    return { sent, fetchImpl };
  };

  test('esp-events proxies Brevo\'s event log for one address behind the same key', async () => {
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      expect(url).toBe('https://api.brevo.com/v3/smtp/statistics/events?limit=50&email=a%40b.co');
      expect((init?.headers as Record<string, string>)['api-key']).toBe('brevo-key');
      return new Response(JSON.stringify({ events: [{ event: 'blocked', reason: 'account not validated' }] }));
    }) as unknown as typeof fetch;
    const res = await handleRequest(req('/admin/esp-events?k=wh-secret&email=a@b.co'), SEND_ENV, new MemoryStore(), NOW, fetchImpl);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ events: [{ event: 'blocked', reason: 'account not validated' }] });
    expect((await handleRequest(req('/admin/esp-events?k=nope&email=a@b.co'), SEND_ENV, new MemoryStore(), NOW, fetchImpl)).status).toBe(403);
  });

  test('the wrong key is a 403 and nothing is sent', async () => {
    const net = brevo();
    const res = await handleRequest(req('/admin/test-send?k=nope&to=a@b.co', { method: 'POST' }), SEND_ENV, new MemoryStore(), NOW, net.fetchImpl);
    expect(res.status).toBe(403);
    expect(net.sent).toHaveLength(0);
  });

  test('welcome #1 and the first devotional go to the given address, rendered like the cron would, without a log row', async () => {
    const net = brevo();
    const store = new MemoryStore();
    const w = await handleRequest(req('/admin/test-send?k=wh-secret&to=Owner@Example.com&l=pt', { method: 'POST' }), SEND_ENV, store, NOW, net.fetchImpl);
    expect(w.status).toBe(200);
    expect(await w.json()).toMatchObject({ ok: true, messageId: '<t1@brevo>', to: 'owner@example.com', emailId: 'tx_welcome_1', locale: 'pt' });
    const d = await handleRequest(req('/admin/test-send?k=wh-secret&to=owner@example.com&email=content_weekly_devotional&l=en&name=Li', { method: 'POST' }), SEND_ENV, store, NOW, net.fetchImpl);
    expect(d.status).toBe(200);
    expect(net.sent.map(s => s.tags)).toEqual([['tx_welcome_1', 'pt', 'test-send'], ['content_weekly_devotional', 'en', 'test-send']]);
    expect(net.sent[0].html).toContain('Bíblia para Ela');
    expect(net.sent[1].html).toContain('>Hi Li,</p>');
    expect(net.sent[1].html).not.toContain('Ana Costa');
    expect(store.sends).toHaveLength(0);
    const bad = await handleRequest(req('/admin/test-send?k=wh-secret&to=not-an-email', { method: 'POST' }), SEND_ENV, store, NOW, net.fetchImpl);
    expect(bad.status).toBe(400);
    const missing = await handleRequest(req('/admin/test-send?k=wh-secret&to=a@b.co', { method: 'POST' }), { ...SEND_ENV, BREVO_API_KEY: '' } as Env, store, NOW, net.fetchImpl);
    expect(missing.status).toBe(503);
  });
});

describe('unsubscribe', () => {
  test('GET one click turns the category off, logs consent, and confirms in her language', async () => {
    const store = new MemoryStore(); await seed(store);
    const res = await handleRequest(req('/email/unsubscribe?token=tok-ana&c=habit'), ENV, store, NOW);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('Inscrição cancelada.');
    expect(body).toContain('Bíblia para Ela');
    const p = await store.getProfile('u1');
    expect(p).toMatchObject({ consent_habit: 'false', consent_badge: 'true', consent_marketing: 'granted', consent_updated_at: NOW });
    expect(store.consents).toEqual([expect.objectContaining({ user_id: 'u1', channel: 'habit', action: 'revoked', source: 'unsubscribe_link' })]);
  });

  test('POST (Gmail One-Click) needs no page and revokes everything for c=all', async () => {
    const store = new MemoryStore(); await seed(store);
    const res = await handleRequest(req('/email/unsubscribe?token=tok-ana&c=all', { method: 'POST', body: 'List-Unsubscribe=One-Click', headers: { 'content-type': 'application/x-www-form-urlencoded' } }), ENV, store, NOW);
    expect(res.status).toBe(200);
    expect(await store.getProfile('u1')).toMatchObject({ consent_habit: 'false', consent_badge: 'false', consent_marketing: 'denied' });
    expect(store.consents.map(c => c.channel).sort()).toEqual(['badge', 'habit', 'marketing']);
    expect(store.consents[0].source).toBe('one_click');
  });

  test('an unknown token is a 404 page, never a change', async () => {
    const store = new MemoryStore(); await seed(store);
    const res = await handleRequest(req('/email/unsubscribe?token=nope&l=de'), ENV, store, NOW);
    expect(res.status).toBe(404);
    expect(await res.text()).toContain('Dieser Link ist ungültig');
    expect((await store.getProfile('u1'))?.consent_habit).toBe('true');
  });
});

describe('preference centre', () => {
  test('GET shows the current toggles; POST saves them and logs only the changes', async () => {
    const store = new MemoryStore(); await seed(store);
    const page = await (await handleRequest(req('/email/prefs?token=tok-ana'), ENV, store, NOW)).text();
    expect(page).toContain('Preferências de e-mail');
    expect((page.match(/checked/g) ?? []).length).toBe(3);

    const form = new URLSearchParams({ token: 'tok-ana', habit: '1', pause: '30' }).toString();
    const res = await handleRequest(req('/email/prefs', { method: 'POST', body: form, headers: { 'content-type': 'application/x-www-form-urlencoded' } }), ENV, store, NOW);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Salvo. Suas preferências estão atualizadas.');
    expect(await store.getProfile('u1')).toMatchObject({ consent_habit: 'true', consent_badge: 'false', consent_marketing: 'denied', paused_until: NOW + 30 * 86_400_000 });
    expect(store.consents.map(c => `${c.channel}:${c.action}`).sort()).toEqual(['badge:revoked', 'marketing:revoked']);
    expect(store.consents[0].consent_text_shown).toBeTruthy();
  });

  test('the footer "pause 30 days" link pauses on GET', async () => {
    const store = new MemoryStore(); await seed(store);
    await handleRequest(req('/email/prefs?token=tok-ana&pause=30'), ENV, store, NOW);
    expect((await store.getProfile('u1'))?.paused_until).toBe(NOW + 30 * 86_400_000);
  });
});

describe('deep-link bounce', () => {
  test('/go renders the app link, the stores, and never an arbitrary URL', async () => {
    const store = new MemoryStore();
    const body = await (await handleRequest(req('/go?to=plan/overcoming-anxiety&l=es'), ENV, store, NOW)).text();
    expect(body).toContain('herbible://plan');
    expect(body).toContain('https://apps.apple.com/app/id1');
    expect(body).toContain('Abriendo Biblia para Ella');
    const evil = await (await handleRequest(req('/go?to=https://evil.example'), ENV, store, NOW)).text();
    expect(evil).not.toContain('evil.example');
    expect(evil).toContain('herbible://');
  });
});

describe('webhook', () => {
  test('rejects a missing or wrong secret', async () => {
    const store = new MemoryStore(); await seed(store);
    expect((await handleRequest(req('/webhooks/brevo', { method: 'POST', body: '{}' }), ENV, store, NOW)).status).toBe(403);
    expect((await handleRequest(req('/webhooks/brevo?k=wrong', { method: 'POST', body: '{}' }), ENV, store, NOW)).status).toBe(403);
  });

  test('delivered / opened / spam / hard bounce update the log and the profile', async () => {
    const store = new MemoryStore(); await seed(store);
    const post = (events: unknown) => handleRequest(req('/webhooks/brevo?k=wh-secret', { method: 'POST', body: JSON.stringify(events), headers: { 'content-type': 'application/json' } }), ENV, store, NOW);
    expect((await post({ event: 'delivered', 'message-id': '<m1>', email: 'ana@example.com' })).status).toBe(200);
    expect(store.sends[0].status).toBe('delivered');
    await post([{ event: 'opened', 'message-id': '<m1>', email: 'ana@example.com', ts_event: 1_757_000_000 }]);
    expect((await store.getProfile('u1'))?.last_engaged_at).toBe(1_757_000_000_000);
    await post({ event: 'hard_bounce', 'message-id': '<m1>', email: 'ana@example.com' });
    expect((await store.getProfile('u1'))?.hard_bounced).toBe(1);
    expect(store.sends[0].status).toBe('bounced');
    await post({ event: 'spam', email: 'ana@example.com' });
    expect((await store.getProfile('u1'))).toMatchObject({ complained: 1, consent_marketing: 'denied', consent_habit: 'false' });
  });

  test('an Apple relay bounce is not a permanent block', async () => {
    const store = new MemoryStore(); await seed(store);
    await store.upsertProfile({ user_id: 'u1', is_apple_relay: 1 }, NOW);
    await handleRequest(req('/webhooks/brevo?k=wh-secret', { method: 'POST', body: JSON.stringify({ event: 'hard_bounce', 'message-id': '<m1>' }) }), ENV, store, NOW);
    expect((await store.getProfile('u1'))?.hard_bounced).toBe(0);
    expect(store.sends[0].status).toBe('bounced');
  });
});

describe('edge geo endpoint', () => {
  test('GET /geo returns country code from cf-ipcountry header', async () => {
    const store = new MemoryStore();
    const res = await handleRequest(req('/geo', { headers: { 'cf-ipcountry': 'US' } }), ENV, store, NOW);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ country: 'US' });
  });

  test('GET /geo returns null when country header is missing or XX', async () => {
    const store = new MemoryStore();
    const res = await handleRequest(req('/geo', { headers: { 'cf-ipcountry': 'XX' } }), ENV, store, NOW);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ country: null });
  });
});
