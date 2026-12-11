// HTTP surface (HANDOFF §6 minus /events — data path C reads the backup doc):
//   GET  /health
//   GET  /go?to=&l=                      deep-link bounce page
//   GET  /email/prefs?token=             preference centre (no login)
//   POST /email/prefs                    save toggles / pause
//   GET  /email/unsubscribe?token=&c=    one click, effective immediately
//   POST /email/unsubscribe?token=&c=    Gmail / Yahoo One-Click (RFC 8058)
//   POST /webhooks/brevo?k=              delivery / open / click / bounce / spam
//   POST /admin/test-send?k=&to=&email=&l= one real send to any address (owner smoke)
//   GET  /admin/esp-events?k=&email=|messageId= Brevo's delivery events for one address
import { BrevoError, fetchEspEvents, parseWebhookEvent, sendViaBrevo } from './brevo';
import { buildDevotionalJobs, buildWelcomeJobs } from './candidates';
import { normalizeLocale } from './copy';
import { COPY } from './copy';
import { DEVOTIONAL_EMAIL_ID, DEVOTIONAL_ISSUES } from './devotionals';
import { firstNameFrom } from './firestore';
import { verifyFirebaseIdToken } from './idtoken';
import { mintLinkCode, verifyLinkCode } from './linkcode';
import { renderEmail } from './render';
import { isValidTimeZone, localParts } from './schedule';
import { goPage, invalidLinkPage, prefsPage, unsubscribedPage } from './pages';
import { MemoryStore, newId, type ConsentRow, type ProfileRow, type Store } from './store';
import type { Env, Locale } from './types';

const DAY = 86_400_000;
type Channel = 'habit' | 'badge' | 'marketing';

function secretMatches(provided: string | null, expected: string | undefined): boolean {
  if (!expected || !provided) return false;
  const enc = new TextEncoder();
  const a = enc.encode(provided);
  const b = enc.encode(expected);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function html(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}

// The owner's smoke send: render exactly what the cron would render for a
// throwaway reader and hand it to Brevo. Nothing is logged — the profile lives
// in a MemoryStore for the length of the request — so mail-tester.com or a
// fresh Gmail can be hit any number of times without touching D1.
async function testSend(url: URL, env: Env, now: number, fetchImpl: typeof fetch): Promise<Response> {
  if (!env.BREVO_API_KEY) return json({ error: 'not_configured' }, 503);
  const to = (url.searchParams.get('to') ?? '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return json({ error: 'bad_to' }, 400);
  const emailId = url.searchParams.get('email') ?? 'tx_welcome_1';
  const locale = normalizeLocale(url.searchParams.get('l'));
  const store = new MemoryStore();
  await store.upsertProfile({
    user_id: 'test-send', email: to, first_name: url.searchParams.get('name') || 'Ana', locale, timezone: 'UTC',
    signed_up_at: now, consent_marketing: 'granted', consent_habit: 'true', consent_badge: 'true',
  }, now);
  const profile = (await store.getProfile('test-send')) as ProfileRow;
  const ctx = { now, profile, local: localParts(new Date(now), 'UTC'), store, baseUrl: env.PUBLIC_BASE_URL };
  const jobs = emailId === DEVOTIONAL_EMAIL_ID
    ? await buildDevotionalJobs({ ...ctx, issue: DEVOTIONAL_ISSUES[Number(url.searchParams.get('week') ?? 1) - 1] ?? DEVOTIONAL_ISSUES[0], assetBase: env.ASSET_BASE, heroReady: env.HERO_READY === '1' })
    : emailId === 'tx_welcome_1'
      ? await buildWelcomeJobs({ ...ctx, welcomePlanSlug: env.WELCOME_PLAN_SLUG })
      : [];
  const job = jobs[0];
  if (!job) return json({ error: 'unknown_email', supported: ['tx_welcome_1', DEVOTIONAL_EMAIL_ID] }, 400);
  const rendered = renderEmail({ emailId: job.emailId, locale, userId: profile.user_id, vars: job.vars, links: job.links, assetBase: env.ASSET_BASE, now: new Date(now) });
  if (rendered.ok === false) return json({ error: rendered.reason, missing: rendered.missing }, 500);
  try {
    const { messageId } = await sendViaBrevo(env.BREVO_API_KEY, {
      toEmail: to, toName: profile.first_name ?? undefined,
      fromName: rendered.fromName, fromEmail: env.FROM_ADDRESS, replyTo: env.REPLY_TO,
      // A time stamp in the subject keeps repeated review sends out of one Gmail
      // thread — otherwise Gmail folds the unchanged part as "trimmed content".
      subject: `${rendered.subject} · ${new Date(now).toISOString().slice(11, 16)}`,
      html: rendered.html, text: rendered.text,
      headers: rendered.headers, tags: [job.emailId, locale, 'test-send'],
    }, fetchImpl);
    return json({ ok: true, messageId, to, emailId: job.emailId, locale, subject: rendered.subject });
  } catch (e) {
    // Owner-only endpoint: the ESP's own words are the diagnosis, plus the
    // SHAPE of the key (never its value) — an SMTP key pasted where an API
    // key belongs, or a stray space, is the usual story.
    const k = env.BREVO_API_KEY;
    return json({
      error: 'esp_error', message: String((e as Error).message ?? e).slice(0, 300),
      key: { prefix: k.slice(0, 8), length: k.length, trimmedLength: k.trim().length },
    }, 502);
  }
}

function localeOf(profile: ProfileRow | null, url: URL): Locale {
  return normalizeLocale(url.searchParams.get('l') ?? profile?.locale);
}

async function recordConsent(store: Store, profile: ProfileRow, channel: Channel, action: 'granted' | 'revoked', source: string, request: Request, now: number, textShown: string | null): Promise<void> {
  const row: ConsentRow = {
    id: newId(), user_id: profile.user_id, created_at: now, channel, action, source,
    consent_text_shown: textShown, consent_text_version: COPY[normalizeLocale(profile.locale)]._meta.version,
    ip: request.headers.get('cf-connecting-ip'), user_agent: request.headers.get('user-agent'),
  };
  await store.appendConsent(row);
}

async function applyUnsubscribe(store: Store, profile: ProfileRow, c: string, request: Request, now: number, source: string): Promise<void> {
  const channels: Channel[] = c === 'habit' || c === 'badge' || c === 'marketing' ? [c] : ['habit', 'badge', 'marketing'];
  const patch: Partial<ProfileRow> = { consent_updated_at: now };
  for (const ch of channels) {
    if (ch === 'habit') patch.consent_habit = 'false';
    if (ch === 'badge') patch.consent_badge = 'false';
    if (ch === 'marketing') patch.consent_marketing = 'denied';
    await recordConsent(store, profile, ch, 'revoked', source, request, now, null);
  }
  await store.upsertProfile({ user_id: profile.user_id, ...patch }, now);
}

export async function handleRequest(request: Request, env: Env, store: Store, now = Date.now(), fetchImpl: typeof fetch = fetch): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (path === '/health') return new Response('ok', { status: 200 });

  // Lightweight edge country detection for accurate US ad-ladder routing
  // (replaces locale-only proxy on clients). Zero D1 reads, zero PII.
  if (path === '/geo' && request.method === 'GET') {
    const cf = (request as Request & { cf?: { country?: string } }).cf;
    const raw = (cf?.country ?? request.headers.get('cf-ipcountry') ?? '').trim().toUpperCase();
    const country = /^[A-Z]{2}$/.test(raw) && raw !== 'XX' && raw !== 'T1' ? raw : null;
    return json({ country }, 200);
  }

  // Universal Links (iOS) / App Links (Android): an installed app opens
  // /go?to=… straight from the mail client; everything else on this host
  // stays a web page. The Android file needs the Play App Signing
  // certificate's SHA-256 (ANDROID_CERT_SHA256, comma-separated) — until it
  // is set the file 404s and Android falls back to the bounce page.
  if (path === '/.well-known/apple-app-site-association' && request.method === 'GET') {
    const appID = 'Y9Z8TLR3NT.com.holy.bible.kjv.audio.prayer';
    return json({ applinks: { apps: [], details: [{ appID, paths: ['/go', '/go?*'], components: [{ '/': '/go', '?': { to: '?*' } }] }] } });
  }
  if (path === '/.well-known/assetlinks.json' && request.method === 'GET') {
    const prints = (env.ANDROID_CERT_SHA256 ?? '').split(',').map(s => s.trim().toUpperCase()).filter(s => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
    if (!prints.length) return new Response('not configured', { status: 404 });
    return json([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'com.holy.bible.kjv.audio.prayer', sha256_cert_fingerprints: prints } }]);
  }

  // App → preference centre, in two hops so the Firebase ID token never
  // travels in a URL:
  //   1. POST /email/prefs/link   Authorization: Bearer <ID token>  → { url }
  //      (verified against Google's JWKS; the url carries a 10-minute HMAC
  //      code bound to her uid — see linkcode.ts)
  //   2. GET  /email/prefs/open?c=<code>&l=&tz=  → profile ensured → 302 to
  //      her tokenised page. Works before the cron has ever seen her.
  if (path === '/email/prefs/link' && request.method === 'POST') {
    const auth = request.headers.get('authorization') ?? '';
    const idToken = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const claims = await verifyFirebaseIdToken(idToken, env.FIREBASE_PROJECT_ID, fetchImpl, now).catch(() => null);
    if (!claims) return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
    const code = await mintLinkCode(env.WEBHOOK_SECRET, { uid: claims.sub, email: (claims.email ?? '').toLowerCase(), name: claims.name ?? null }, now);
    const l = normalizeLocale(url.searchParams.get('l'));
    const tz = url.searchParams.get('tz') ?? '';
    const open = `${env.PUBLIC_BASE_URL}/email/prefs/open?c=${encodeURIComponent(code)}&l=${encodeURIComponent(l)}&tz=${encodeURIComponent(tz)}`;
    return new Response(JSON.stringify({ url: open }), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }

  if (path === '/email/prefs/open' && request.method === 'GET') {
    const locale = normalizeLocale(url.searchParams.get('l'));
    const claims = await verifyLinkCode(env.WEBHOOK_SECRET, url.searchParams.get('c') ?? '', now);
    if (!claims) return html(invalidLinkPage(locale), 401);
    let profile = await store.getProfile(claims.uid);
    if (!profile) {
      const tz = url.searchParams.get('tz');
      await store.upsertProfile({
        user_id: claims.uid, email: claims.email,
        is_apple_relay: claims.email.endsWith('@privaterelay.appleid.com') ? 1 : 0,
        first_name: firstNameFrom(claims.name), locale, timezone: isValidTimeZone(tz) ? (tz as string) : 'UTC',
        signed_up_at: now,
      }, now);
      profile = await store.getProfile(claims.uid);
    }
    if (!profile) return html(invalidLinkPage(locale), 500);
    return new Response(null, { status: 302, headers: { location: `/email/prefs?token=${encodeURIComponent(profile.unsubscribe_token)}`, 'cache-control': 'no-store' } });
  }

  if (path === '/go' && request.method === 'GET') {
    const to = (url.searchParams.get('to') ?? 'home').slice(0, 80);
    const locale = normalizeLocale(url.searchParams.get('l'));
    return html(goPage(locale, to, { ios: env.IOS_STORE_URL, android: env.ANDROID_STORE_URL }));
  }

  if (path === '/email/unsubscribe' && (request.method === 'GET' || request.method === 'POST')) {
    const token = url.searchParams.get('token') ?? '';
    const profile = token ? await store.getProfileByToken(token) : null;
    const locale = localeOf(profile, url);
    if (!profile) return request.method === 'POST' ? new Response('not found', { status: 404 }) : html(invalidLinkPage(locale), 404);
    const c = url.searchParams.get('c') ?? 'all';
    await applyUnsubscribe(store, profile, c, request, now, request.method === 'POST' ? 'one_click' : 'unsubscribe_link');
    if (request.method === 'POST') return new Response('unsubscribed', { status: 200 });
    return html(unsubscribedPage(locale, token));
  }

  if (path === '/email/prefs' && request.method === 'GET') {
    const token = url.searchParams.get('token') ?? '';
    const profile = token ? await store.getProfileByToken(token) : null;
    const locale = localeOf(profile, url);
    if (!profile) return html(invalidLinkPage(locale), 404);
    let pausedNow = false;
    if (url.searchParams.get('pause') === '30') {
      await store.upsertProfile({ user_id: profile.user_id, paused_until: now + 30 * DAY }, now);
      profile.paused_until = now + 30 * DAY;
      pausedNow = true;
    }
    return html(prefsPage(locale, token, {
      habit: profile.consent_habit === 'true', badge: profile.consent_badge === 'true',
      marketing: profile.consent_marketing === 'granted', pausedUntil: profile.paused_until,
    }, { saved: pausedNow, pausedNow }));
  }

  if (path === '/email/prefs' && request.method === 'POST') {
    // urlencoded only (our own form + RFC 8058 One-Click); parsed by hand so
    // the Worker never depends on a FormData implementation.
    const form = new URLSearchParams(await request.text());
    const token = String(form.get('token') ?? '');
    const profile = token ? await store.getProfileByToken(token) : null;
    const locale = localeOf(profile, url);
    if (!profile) return html(invalidLinkPage(locale), 404);
    const p = COPY[locale].prefs;
    const want = { habit: form.get('habit') === '1', badge: form.get('badge') === '1', marketing: form.get('marketing') === '1' };
    const had = { habit: profile.consent_habit === 'true', badge: profile.consent_badge === 'true', marketing: profile.consent_marketing === 'granted' };
    const labels: Record<Channel, string> = { habit: p.habit_label, badge: p.badge_label, marketing: p.marketing_label };
    for (const ch of ['habit', 'badge', 'marketing'] as Channel[]) {
      if (want[ch] !== had[ch]) await recordConsent(store, profile, ch, want[ch] ? 'granted' : 'revoked', 'preference_center', request, now, labels[ch]);
    }
    const pause = form.get('pause') === '30';
    await store.upsertProfile({
      user_id: profile.user_id,
      consent_habit: want.habit ? 'true' : 'false',
      consent_badge: want.badge ? 'true' : 'false',
      consent_marketing: want.marketing ? 'granted' : 'denied',
      consent_updated_at: now,
      paused_until: pause ? now + 30 * DAY : null,
    }, now);
    return html(prefsPage(locale, token, { ...want, pausedUntil: pause ? now + 30 * DAY : null }, { saved: true }));
  }

  if (path === '/admin/esp-events' && request.method === 'GET') {
    if (!secretMatches(url.searchParams.get('k'), env.WEBHOOK_SECRET)) return new Response('forbidden', { status: 403 });
    if (!env.BREVO_API_KEY) return json({ error: 'not_configured' }, 503);
    try {
      return json(await fetchEspEvents(env.BREVO_API_KEY, { email: url.searchParams.get('email') ?? undefined, messageId: url.searchParams.get('messageId') ?? undefined }, fetchImpl));
    } catch (e) {
      return json({ error: 'esp_error', message: e instanceof BrevoError ? e.message : String((e as Error).message ?? e) }, 502);
    }
  }

  if (path === '/admin/test-send' && request.method === 'POST') {
    if (!secretMatches(url.searchParams.get('k'), env.WEBHOOK_SECRET)) return new Response('forbidden', { status: 403 });
    return testSend(url, env, now, fetchImpl);
  }

  if (path === '/webhooks/brevo' && request.method === 'POST') {
    if (!secretMatches(url.searchParams.get('k'), env.WEBHOOK_SECRET)) return new Response('forbidden', { status: 403 });
    let body: unknown;
    try { body = await request.json(); } catch { return new Response('bad json', { status: 400 }); }
    const events = Array.isArray(body) ? body : [body];
    for (const raw of events) {
      const ev = parseWebhookEvent(raw);
      if (!ev) continue;
      const send = ev.messageId ? await store.updateSendByEspId(ev.messageId, {}) : null;
      const profile = send ? await store.getProfile(send.user_id) : ev.email ? await store.getProfileByEmail(ev.email) : null;
      switch (ev.kind) {
        case 'delivered':
          if (ev.messageId && send?.status !== 'bounced') await store.updateSendByEspId(ev.messageId, { status: 'delivered' });
          break;
        case 'proxy_open':
          if (ev.messageId && send?.status !== 'bounced') await store.updateSendByEspId(ev.messageId, { status: 'delivered' });
          break;
        case 'opened':
        case 'clicked':
          if (ev.messageId && ev.kind === 'opened' && send?.status !== 'bounced') await store.updateSendByEspId(ev.messageId, { status: 'delivered' });
          if (profile) await store.upsertProfile({ user_id: profile.user_id, last_engaged_at: ev.at, sunset_state: 'active' }, now);
          break;
        case 'hard_bounce':
        case 'blocked':
          if (ev.messageId) await store.updateSendByEspId(ev.messageId, { status: 'bounced' });
          // Apple relay bounces are NOT permanent (she may re-enable forwarding).
          if (profile && !profile.is_apple_relay) await store.upsertProfile({ user_id: profile.user_id, hard_bounced: 1 }, now);
          break;
        case 'complaint':
          if (profile) {
            await store.upsertProfile({ user_id: profile.user_id, complained: 1, consent_habit: 'false', consent_badge: 'false', consent_marketing: 'denied', consent_updated_at: now }, now);
            for (const ch of ['habit', 'badge', 'marketing'] as Channel[]) await recordConsent(store, profile, ch, 'revoked', 'spam_complaint', request, now, null);
          }
          break;
        case 'unsubscribed':
          if (profile) await applyUnsubscribe(store, profile, 'all', request, now, 'esp_unsubscribe');
          break;
        default:
          break;
      }
    }
    return new Response('ok', { status: 200 });
  }

  return new Response('Not found', { status: 404 });
}
