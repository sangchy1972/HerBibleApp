// The renderer (HANDOFF.md §5): (email_id, locale, vars) → {subject, preheader,
// html, text, headers}. Pure — no I/O — so all 22 × 7 combinations and every
// branch in the spec's table are exercised by __tests__/emailRender.test.ts.
//
// Block order is the KEY ORDER of the email in copy/{locale}.json. Each key maps
// to a layout block by name; keys the spec calls conditional (rarity_note …)
// vanish entirely when their variable is absent; a required variable that is
// absent makes the whole render refuse (`missing_var`) so the caller logs a
// suppression instead of mailing a `{{placeholder}}`.
import { COPY } from './copy';
import { escapeHtml, safeUrl, unescapeHtml } from './escape';
import { fnv1a32 } from './hash';
import * as L from './layout';
import type { Block } from './layout';
import type { Category, CopyEmail, Locale } from './types';

export type Vars = Record<string, string | number | null | undefined>;

export interface RenderLinks {
  cta_primary?: string;
  cta_secondary?: string;
  prefs?: string;
  pause?: string;
  unsubscribe?: string;
  unsubscribe_mailto?: string;
  hero_image?: string;
  hero_alt?: string;
  badge_image?: string;
  plan_urls?: string[];
  plan_covers?: string[];
}

export interface RenderInput {
  emailId: string;
  locale: Locale;
  userId: string;
  vars: Vars;
  links: RenderLinks;
  assetBase: string;
  now?: Date;
}

export interface Rendered {
  ok: true;
  emailId: string;
  locale: Locale;
  category: Category;
  priority: number;
  subject: string;
  subjectVariant: string;
  preheader: string;
  html: string;
  text: string;
  fromName: string;
  headers: Record<string, string>;
}
export interface RenderRefused { ok: false; reason: 'unknown_email' | 'missing_var'; missing: string[] }
export type RenderResult = Rendered | RenderRefused;

const VAR_RE = /\{\{(\w+)\}\}/g;

// Blocks the spec lets us drop silently when their data is missing (§6
// "条件渲染") — everything else is required.
const OPTIONAL_KEYS = new Set([
  'rarity_note', 'stat_line', 'badge_note', 'percentile_line', 'streak_note', 'thanks_line',
  'most_read_label', 'top_verse_label', 'card_meta', 'card_eyebrow', 'cta_secondary',
]);
const PARAGRAPH_KEYS = new Set(['p1', 'p2', 'p3', 'body', 'transition', 'plans_intro', 'list_intro']);
const CLOSING_KEYS = new Set(['closing', 'signoff']);
const META_KEYS = new Set(['rarity_note', 'stat_line', 'badge_note', 'streak_note', 'percentile_line', 'thanks_line']);
const SKIP_KEYS = new Set(['preheader', 'preheader_single', 'preheader_plural', 'verse_text', 'fallback_link_label', 'card_eyebrow', 'card_meta', 'author_name']);

// Stat tiles: which variables sit behind stat_1_label … stat_n_label.
const STAT_VARS: Record<string, string[]> = {
  badge_weekly_digest: ['days_read', 'verses_read', 'badge_count'],
  recap_annual: ['days_read', 'verses_read', 'plans_finished', 'badge_count', 'longest_streak'],
};

function normalizeVars(vars: Vars): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) {
    if (v === null || v === undefined) continue;
    const s = typeof v === 'number' ? String(v) : String(v).trim();
    if (s !== '') out[k] = s;
  }
  return out;
}

// HTML mode escapes the copy's literal text as well as the variables: copy is
// trusted, but an ampersand or angle bracket in a translation must still land
// as text, never as markup.
function fill(tpl: string, vars: Record<string, string>, html: boolean): { out: string; missing: string[] } {
  const missing: string[] = [];
  const enc = (s: string) => (html ? escapeHtml(s) : s);
  let out = '';
  let last = 0;
  for (const m of tpl.matchAll(VAR_RE)) {
    out += enc(tpl.slice(last, m.index));
    const v = vars[m[1]];
    if (v === undefined) missing.push(m[1]);
    else out += enc(v);
    last = (m.index ?? 0) + m[0].length;
  }
  out += enc(tpl.slice(last));
  return { out, missing };
}

function varsIn(tpl: string): string[] {
  return Array.from(tpl.matchAll(VAR_RE), m => m[1]);
}

// "Welcome, {{first_name}}." → "Welcome."   "{{first_name}}, here's …" → "Here's …"
// Only used when the reader has no name on file; never leaves a stray comma.
function dropName(tpl: string): string {
  let s = tpl
    .replace(/\s*[,，、]\s*\{\{first_name\}\}/g, '')
    .replace(/\{\{first_name\}\}\s*[,，、]\s*/g, '')
    .replace(/\{\{first_name\}\}/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (/^[a-zà-ÿ]/.test(s)) s = s[0].toUpperCase() + s.slice(1);
  return s;
}

// Resolve the copy's key list for THIS send: single/plural, streak-zero and
// empty-state twins collapse to their base key so the block mapper never sees
// a suffix. Order is preserved.
function resolveEntries(email: CopyEmail, v: Record<string, string>): [string, string][] {
  const badgeCount = v.badge_count !== undefined ? Number(v.badge_count) : NaN;
  const plural = badgeCount > 1;
  const digestEmpty = badgeCount === 0;
  const streakZero = v.streak_days !== undefined && Number(v.streak_days) === 0;
  const entries: [string, string][] = [];
  for (const [key, raw] of Object.entries(email)) {
    if (key.startsWith('_') || typeof raw !== 'string') continue;
    if (key.endsWith('_plural')) { if (plural) entries.push([key.slice(0, -7), raw]); continue; }
    if (key.endsWith('_single')) { if (!plural) entries.push([key.slice(0, -7), raw]); continue; }
    if (plural && typeof email[`${key}_plural`] === 'string') continue;   // base key superseded
    if (key === 'streak_note_zero') { if (streakZero) entries.push(['streak_note', raw]); continue; }
    if (key === 'streak_note' && streakZero) continue;
    if (key === 'empty_state') { if (digestEmpty) entries.push(['p1', raw]); continue; }
    if (key === 'p1' && digestEmpty && typeof email.empty_state === 'string') continue;
    entries.push([key, raw]);
  }
  return entries;
}

export function renderEmail(input: RenderInput): RenderResult {
  const pack = COPY[input.locale];
  const email = pack?.emails[input.emailId];
  if (!email) return { ok: false, reason: 'unknown_email', missing: [] };

  const brand = pack.brand;
  const common = pack.common;
  const category = email._category;
  const isTx = category === 'transactional';
  const now = input.now ?? new Date();
  const v: Record<string, string> = { brand_name: brand.name, year: String(now.getUTCFullYear()), ...normalizeVars(input.vars) };
  const hasName = v.first_name !== undefined;
  const missing = new Set<string>();

  // A string that needs the reader's name when we have none: drop the name
  // (spec: never render "Hi ,"). The bare greeting itself gets the no-name twin.
  const prep = (key: string, tpl: string): string => {
    if (hasName || !tpl.includes('{{first_name}}')) return tpl;
    if (tpl === common.greeting) return common.greeting_no_name;
    return dropName(tpl);
  };

  const entries = resolveEntries(email, v).map(([k, t]) => [k, prep(k, t)] as [string, string]);
  const byKey = new Map(entries);

  // Subject: among the variants whose variables all exist, pick by stable hash.
  const subjects = entries.filter(([k]) => /^subject_[a-z]$/.test(k));
  const usable = subjects.filter(([, t]) => varsIn(t).every(n => v[n] !== undefined));
  if (!usable.length) {
    const need = new Set<string>();
    for (const [, t] of subjects) for (const n of varsIn(t)) if (v[n] === undefined) need.add(n);
    return { ok: false, reason: 'missing_var', missing: [...(need.size ? need : new Set(['subject_a']))] };
  }
  const pick = usable[fnv1a32(`${input.userId}:${input.emailId}`) % usable.length];
  const subjectVariant = pick[0].slice('subject_'.length);
  const subject = fill(pick[1], v, false).out;

  // The preheader is a list-ish preview line ("A · B · C"); a week with fewer
  // plans than slots must not refuse the whole send, so missing tokens drop
  // out along with their separators instead of counting as missing.
  const preTpl = byKey.get('preheader') ?? '';
  const preheader = fill(preTpl, v, false).out
    .replace(/(\s*[·•—,]\s*){2,}/g, ' · ')
    .replace(/^\s*[·•—,]\s*|\s*[·•—,]\s*$/g, '')
    .trim();

  const sparkle = `${input.assetBase}/brand/sparkle-56.png`;
  const blocks: Block[] = [];
  let cardsDone = false, listDone = false, statsDone = false, badgeArtDone = false;

  const html = (tpl: string, required: boolean): string | null => {
    const r = fill(tpl, v, true);
    if (r.missing.length) { if (required) r.missing.forEach(n => missing.add(n)); return null; }
    return r.out;
  };
  const text = (tpl: string): string => fill(tpl, v, false).out;
  const pair = (tpl: string, required: boolean): { h: string; t: string } | null => {
    const h = html(tpl, required);
    return h === null ? null : { h, t: text(tpl) };
  };

  const heroUrl = safeUrl(input.links.hero_image);
  if (heroUrl) blocks.push(L.heroImage(heroUrl, escapeHtml(input.links.hero_alt ?? '')));

  for (const [key, tpl] of entries) {
    if (/^subject_/.test(key) || SKIP_KEYS.has(key)) continue;

    if (key === 'hero_eyebrow' || key === 'eyebrow') {
      const p = pair(tpl, true); if (p) blocks.push(L.eyebrow(p.h));
      continue;
    }
    if (key === 'h1' || key === 'hero_title') {
      const badgeArt = safeUrl(input.links.badge_image);
      if (category === 'badge' && badgeArt && !badgeArtDone) {
        badgeArtDone = true;
        blocks.push(L.badgeImage(badgeArt, escapeHtml(text(common.alt_badge))));
      }
      const p = pair(tpl, true); if (p) blocks.push(L.h1(p.h));
      continue;
    }
    if (key === 'opening_quote') {
      const p = pair(tpl, true); if (p) blocks.push(L.pullQuote(p.h));
      continue;
    }
    if (key === 'verse_ref') {
      // Text from the copy's own {{verse_text}} key when it has one (required),
      // otherwise from vars (optional — habit_streak_broken quotes a fixed ref).
      const textTpl = typeof email.verse_text === 'string' ? (email.verse_text as string) : '{{verse_text}}';
      const required = typeof email.verse_text === 'string';
      const ref = pair(tpl, required); const vt = pair(textTpl, required);
      if (ref && vt) blocks.push(L.verse(vt.h, ref.h, sparkle));
      continue;
    }
    // The devotional's letter furniture (02-voice-revision): greeting → … →
    // aside → … → invitation panel → closing → sign-off over the author's name.
    if (key === 'greeting') {
      const p = pair(tpl, true); if (p) blocks.push(L.greetingLine(p.h));
      continue;
    }
    if (key === 'author_note') {
      const p = pair(tpl, true); if (p) blocks.push(L.authorNote(p.h));
      continue;
    }
    if (key === 'invitation') {
      const p = pair(tpl, true); if (p) blocks.push(L.callout(p.h));
      continue;
    }
    if (key === 'sign_off') {
      const nameTpl = byKey.get('author_name');
      const p = pair(tpl, true); const n = nameTpl ? pair(nameTpl, true) : null;
      if (p) blocks.push(n ? L.signature(p.h, n.h) : L.closingLine(p.h));
      continue;
    }
    if (PARAGRAPH_KEYS.has(key)) {
      const p = pair(tpl, true); if (p) blocks.push(L.paragraph(p.h));
      if (key === 'list_intro' && !listDone) { listDone = true; pushList(); }
      if (key === 'plans_intro' && !cardsDone) { cardsDone = true; pushCards(); }
      continue;
    }
    if (CLOSING_KEYS.has(key)) {
      const p = pair(tpl, true); if (p) blocks.push(L.closingLine(p.h));
      continue;
    }
    if (key === 'cta_primary') {
      const url = safeUrl(input.links.cta_primary);
      if (!url) { missing.add('cta_primary_url'); continue; }
      const hint = common.cta_opens_app ? fill(common.cta_opens_app, v, true).out : undefined;
      const p = pair(tpl, true); if (p) blocks.push(L.ctaPrimary(p.h, url, hint));
      if (typeof email.fallback_link_label === 'string') {
        const f = pair(email.fallback_link_label as string, false);
        if (f) blocks.push(L.finePrint([f.h, url]));
      }
      continue;
    }
    if (key === 'cta_secondary') {
      const url = safeUrl(input.links.cta_secondary);
      if (!url) continue;                                   // optional by design
      const p = pair(tpl, false); if (p) blocks.push(L.ctaSecondary(p.h, url));
      continue;
    }
    if (META_KEYS.has(key)) {
      const p = pair(tpl, false); if (p) blocks.push(L.metaLine(p.h));
      continue;
    }
    if (key === 'note') {
      const p = pair(tpl, true); if (p) blocks.push(L.finePrint([p.h]));
      continue;
    }
    if (/^list_\d+_title$/.test(key)) { if (!listDone) { listDone = true; pushList(); } continue; }
    if (/^list_\d+_desc$/.test(key)) continue;
    if (/^stat_\d+_label$/.test(key)) { if (!statsDone) { statsDone = true; pushStats(); } continue; }
    if (key === 'most_read_label') {
      if (v.most_read_book !== undefined) {
        const p = pair(`${tpl}: {{most_read_book}}`, false); if (p) blocks.push(L.metaLine(p.h));
      }
      continue;
    }
    if (key === 'top_verse_label') {
      if (v.top_verse_text !== undefined && v.top_verse_ref !== undefined) {
        const p = pair(tpl, false); if (p) blocks.push(L.metaLine(p.h));
        blocks.push(L.verse(escapeHtml(v.top_verse_text), escapeHtml(v.top_verse_ref), sparkle));
      }
      continue;
    }
    // Any other user-facing key is a paragraph — copy authors add prose keys
    // more often than layout kinds, and a paragraph is the safe default.
    const p = pair(tpl, true); if (p) blocks.push(L.paragraph(p.h));
  }
  if (!cardsDone && (byKey.has('card_eyebrow') || byKey.has('card_meta'))) pushCards();

  function pushList(): void {
    const items: { title: string; desc: string }[] = [];
    for (let i = 1; i <= 6; i++) {
      const t = byKey.get(`list_${i}_title`); if (!t) break;
      const d = byKey.get(`list_${i}_desc`) ?? '';
      const tt = pair(t, true); const dd = pair(d, true);
      if (tt && dd) items.push({ title: tt.h, desc: dd.h });
    }
    if (items.length) blocks.push(L.listItems(items));
  }

  function pushStats(): void {
    const names = STAT_VARS[input.emailId] ?? [];
    const stats: { value: string; label: string }[] = [];
    for (let i = 1; i <= 8; i++) {
      const label = byKey.get(`stat_${i}_label`); if (!label) break;
      const name = names[i - 1];
      const value = name ? v[name] : undefined;
      if (value === undefined) { missing.add(name ?? `stat_${i}`); continue; }
      const lp = pair(label, true); if (lp) stats.push({ value: escapeHtml(value), label: lp.h });
    }
    if (stats.length) blocks.push(L.statRow(stats));
  }

  function pushCards(): void {
    cardsDone = true;
    const metaTpl = byKey.get('card_meta');
    const cards: L.PlanCard[] = [];
    // The copy decides the card mode: a `card_eyebrow` key means ONE
    // recommended plan (tx_welcome_1); otherwise up to three plan_N cards.
    const single = byKey.has('card_eyebrow') || v.plan_1_title === undefined;
    if (!single) {
      for (let i = 1; i <= 3; i++) {
        const title = v[`plan_${i}_title`]; if (title === undefined) break;
        const days = v[`plan_${i}_days`];
        const meta = metaTpl && days !== undefined ? fill(metaTpl, { ...v, plan_total_days: days }, true).out : undefined;
        cards.push({
          title: escapeHtml(title), meta,
          url: safeUrl(input.links.plan_urls?.[i - 1]) ?? undefined,
          cover: safeUrl(input.links.plan_covers?.[i - 1]) ?? undefined,
        });
      }
    } else if (v.plan_title !== undefined) {
      const eyebrowTpl = byKey.get('card_eyebrow');
      const meta = metaTpl ? html(metaTpl, false) : null;
      cards.push({
        title: escapeHtml(v.plan_title),
        eyebrow: eyebrowTpl ? html(eyebrowTpl, false) ?? undefined : undefined,
        meta: meta ?? undefined,
        url: safeUrl(input.links.plan_urls?.[0]) ?? safeUrl(input.links.cta_primary) ?? undefined,
      });
    }
    if (cards.length) blocks.push(L.planCards(cards));
  }

  if (missing.size) return { ok: false, reason: 'missing_var', missing: [...missing] };

  // Footer + headers.
  const reasonKey = isTx ? 'footer_reason_transactional'
    : category === 'habit' ? 'footer_reason_habit'
    : category === 'badge' ? 'footer_reason_badge'
    : 'footer_reason_marketing';
  const companyParts = [brand.company_legal_name, brand.company_address].filter(s => s && !s.startsWith('TODO'));
  const footerLinks = isTx ? {} : {
    prefs: safeUrl(input.links.prefs) ?? undefined,
    pause: safeUrl(input.links.pause) ?? undefined,
    unsubscribe: safeUrl(input.links.unsubscribe) ?? undefined,
  };
  const foot = L.footer({
    reason: fill(common[reasonKey], v, true).out,
    // Non-transactional mail says out loud that leaving is fine (voice revision).
    easyOut: !isTx && common.footer_easy_out ? fill(common.footer_easy_out, v, true).out : undefined,
    company: escapeHtml(companyParts.join(', ')),
    links: footerLinks,
    labels: { prefs: escapeHtml(common.footer_prefs), pause: escapeHtml(common.footer_pause), unsubscribe: escapeHtml(common.footer_unsubscribe) },
  });

  const body = [
    L.masthead(escapeHtml(brand.icon_url), escapeHtml(brand.name)),
    L.cardOpen(),
    ...blocks.filter(b => b.html.includes('<tr><td><img')).map(b => b.html),   // full-bleed hero rows
    L.contentOpen(),
    ...blocks.filter(b => !b.html.includes('<tr><td><img')).map(b => b.html),
    L.contentClose(),
    L.cardClose(),
  ].join('\n');

  const page = L.shell({
    locale: input.locale, subject: escapeHtml(subject), preheader: escapeHtml(preheader),
    assetBase: input.assetBase, body, footer: foot.html,
  });
  const plain = unescapeHtml(
    [brand.name, ...blocks.map(b => b.text).filter(Boolean), '', foot.text].join('\n\n').replace(/\n{3,}/g, '\n\n'),
  );

  const headers: Record<string, string> = {};
  if (!isTx && input.links.unsubscribe) {
    const parts = [`<${input.links.unsubscribe}>`];
    if (input.links.unsubscribe_mailto) parts.push(`<mailto:${input.links.unsubscribe_mailto}>`);
    headers['List-Unsubscribe'] = parts.join(', ');
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }

  return {
    ok: true,
    emailId: input.emailId, locale: input.locale, category, priority: email._priority,
    subject, subjectVariant, preheader, html: page, text: plain,
    fromName: isTx ? brand.sender_name_tx : brand.sender_name_marketing,
    headers,
  };
}
