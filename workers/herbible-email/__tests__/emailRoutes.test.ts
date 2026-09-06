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
