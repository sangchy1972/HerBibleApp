// The three tiny pages the Worker serves: preference centre, unsubscribe
// confirmation, and the /go deep-link bounce. All copy comes from
// copy/{locale}.json → prefs / common / brand; nothing user-facing lives here.
import { escapeHtml } from './escape';
import { COPY } from './copy';
import type { Locale } from './types';

const CSS = `
  :root { color-scheme: light dark; }
  body { margin:0; background:#FDF4F7; font:16px/1.55 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; color:#3D3E52; }
  .wrap { max-width:520px; margin:0 auto; padding:32px 20px 56px; }
  .brand { display:flex; align-items:center; gap:9px; font:700 12.5px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; letter-spacing:.16em; text-transform:uppercase; color:#16172A; margin-bottom:18px; }
  .brand img { width:26px; height:26px; }
  .card { background:#fff; border-radius:20px; padding:28px 26px; }
  h1 { margin:0 0 10px; font:600 26px/1.3 'Iowan Old Style','Palatino Linotype',Palatino,'Book Antiqua',Baskerville,Georgia,serif; color:#16172A; }
  p { margin:0 0 16px; }
  label.row { display:flex; gap:12px; align-items:flex-start; padding:12px 0; border-top:1px solid #F0E6EA; cursor:pointer; }
  label.row:first-of-type { border-top:0; }
  label.row input { margin-top:5px; width:18px; height:18px; accent-color:#DE2A5C; }
  label.row b { display:block; color:#16172A; font-weight:600; }
  label.row span { font-size:14px; color:#8A8794; }
  .btn { display:inline-block; margin-top:18px; background:#DE2A5C; color:#fff; text-decoration:none; border:0; border-radius:999px; padding:14px 30px; font:600 16px/1 inherit; cursor:pointer; }
  .link { display:block; margin-top:16px; color:#8A8794; font-size:14px; }
  .note { background:#FCE7EE; border-radius:12px; padding:10px 14px; color:#C8214C; font-size:14px; margin-bottom:14px; }
  .stores a { display:inline-block; margin:10px 10px 0 0; color:#DE2A5C; font-weight:600; }
  @media (prefers-color-scheme: dark) {
    body { background:#12131F; color:#C9C5D8; } .card { background:#1C1D2E; } h1, .brand, label.row b { color:#ECEAF4; }
    label.row { border-color:#32334A; } .note { background:#262740; color:#F6B5D0; }
  }
`;

function fillBrand(s: string, brandName: string): string {
  return escapeHtml(s.replace(/\{\{brand_name\}\}/g, brandName));
}

function shell(locale: Locale, title: string, body: string): string {
  const brand = COPY[locale].brand;
  return `<!DOCTYPE html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title><style>${CSS}</style></head><body><div class="wrap">
<div class="brand"><img src="${escapeHtml(brand.icon_url)}" alt=""><span>${escapeHtml(brand.name)}</span></div>
<div class="card">${body}</div></div></body></html>`;
}

export interface PrefsState { habit: boolean; badge: boolean; marketing: boolean; pausedUntil: number | null }

export function prefsPage(locale: Locale, token: string, state: PrefsState, opts: { saved?: boolean; pausedNow?: boolean } = {}): string {
  const p = COPY[locale].prefs;
  const brandName = COPY[locale].brand.name;
  const cb = (name: string, on: boolean, label: string, desc: string) =>
    `<label class="row"><input type="checkbox" name="${name}" value="1"${on ? ' checked' : ''}><div><b>${escapeHtml(label)}</b><span>${escapeHtml(desc)}</span></div></label>`;
  const paused = state.pausedUntil != null && state.pausedUntil > Date.now();
  return shell(locale, p.title, `
<h1>${escapeHtml(p.title)}</h1>
<p>${fillBrand(p.intro, brandName)}</p>
${opts.saved ? `<div class="note">${escapeHtml(p.saved)}</div>` : ''}
<form method="post" action="/email/prefs">
<input type="hidden" name="token" value="${escapeHtml(token)}">
${cb('habit', state.habit, p.habit_label, p.habit_desc)}
${cb('badge', state.badge, p.badge_label, p.badge_desc)}
${cb('marketing', state.marketing, p.marketing_label, p.marketing_desc)}
<label class="row"><input type="checkbox" name="pause" value="30"${paused ? ' checked' : ''}><div><b>${escapeHtml(p.pause_label)}</b></div></label>
<button class="btn" type="submit">${escapeHtml(p.save)}</button>
</form>
<a class="link" href="/email/unsubscribe?token=${encodeURIComponent(token)}&c=all">${escapeHtml(p.unsubscribe_all)}</a>`);
}

export function unsubscribedPage(locale: Locale, token: string): string {
  const p = COPY[locale].prefs;
  return shell(locale, p.unsubscribed_title, `
<h1>${escapeHtml(p.unsubscribed_title)}</h1>
<p>${escapeHtml(p.unsubscribed_body)}</p>
<a class="link" href="/email/prefs?token=${encodeURIComponent(token)}">${escapeHtml(p.resubscribe)}</a>`);
}

export function invalidLinkPage(locale: Locale): string {
  const p = COPY[locale].prefs;
  return shell(locale, p.invalid_title, `<h1>${escapeHtml(p.invalid_title)}</h1><p>${escapeHtml(p.invalid_body)}</p>`);
}

// Deep-link bounce: try the app's scheme, then offer the stores. The target is
// whitelisted so an email link can never open an arbitrary URL.
const GO_TARGETS: Record<string, string> = {
  home: '', 'verse-of-day': 'verse-of-day', prayer: 'prayer', quiz: 'quiz', plans: 'plan', badges: 'badges',
};
// The slug travels with the link: the app opens THAT plan's page (owner
// 2026-09-06), and an unknown slug degrades to the Explore tab app-side.
export function deepLinkFor(to: string): string {
  const m = /^plan\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(to);
  if (m) return `herbible://plan/${m[1]}`;
  if (to.startsWith('plan/')) return 'herbible://plan';
  const path = GO_TARGETS[to];
  return `herbible://${path ?? ''}`;
}

export function goPage(locale: Locale, to: string, stores: { ios: string; android: string }): string {
  const p = COPY[locale].prefs;
  const c = COPY[locale].common;
  const brandName = COPY[locale].brand.name;
  const link = deepLinkFor(to);
  return shell(locale, p.go_title.replace(/\{\{brand_name\}\}/g, brandName), `
<h1>${fillBrand(p.go_title, brandName)}</h1>
<p>${escapeHtml(p.go_body)}</p>
<div class="stores"><a href="${escapeHtml(stores.ios)}">${escapeHtml(c.footer_ios)}</a><a href="${escapeHtml(stores.android)}">${escapeHtml(c.footer_android)}</a></div>
<a class="btn" href="${escapeHtml(link)}">${fillBrand(c.btn_open_app, brandName)}</a>
<script>setTimeout(function(){ window.location.href = ${JSON.stringify(link)}; }, 50);</script>`);
}
