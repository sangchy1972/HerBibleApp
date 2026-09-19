// The False Friends deck's rules — pure, unit-tested (dev-guide §11e).
import type { FalseFriendCard, FalseFriendRecord, FalseFriendsProgress, QuizOption } from '../constants/falseFriends';
import type { MarkupRun } from '../components/bible/lexiconMarkup';

// ── option order (spec §4.2) ─────────────────────────────────────────────────
// `quiz.correct` is the 1611 option on every card: without a shuffle she learns
// to press the second option by card 12. The order is DERIVED from the install
// id and the card id — never stored — so re-renders, rotation, backgrounding
// and review mode all show the same order she first saw.
export function fnv1a32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
export const show1611First = (installId: string, cardId: string): boolean => (fnv1a32(`${installId}:${cardId}`) & 1) === 0;
export function optionOrder(installId: string, cardId: string): [QuizOption, QuizOption] {
  return show1611First(installId, cardId) ? ['option_1611', 'option_modern'] : ['option_modern', 'option_1611'];
}

// ── markdown-lite (spec §2.3): **bold** and *italic* only ────────────────────
// Hebrew runs (pointed, RTL) sit inline in LTR sentences; each is wrapped in a
// first-strong isolate (U+2068 … U+2069) so surrounding punctuation stays put —
// the spec's "single most likely visual bug in the deck".
const HEBREW_RUN = /[֐-׿](?:[֐-׿‏‎ ]*[֐-׿])?/g;
export const isolateHebrew = (s: string): string => s.replace(HEBREW_RUN, m => `⁨${m}⁩`);

export function parseMarkdownLite(src: string): MarkupRun[] {
  const runs: MarkupRun[] = [];
  let b = false, i = false, buf = '';
  const flush = () => { if (buf) { runs.push({ text: isolateHebrew(buf), ...(b ? { b: true } : {}), ...(i ? { i: true } : {}) }); buf = ''; } };
  for (let p = 0; p < src.length; p++) {
    if (src[p] === '*') {
      if (src[p + 1] === '*') { flush(); b = !b; p += 1; continue; }
      flush(); i = !i; continue;
    }
    buf += src[p];
  }
  flush();
  return runs;
}

/** Split a run by script so Hebrew and Greek glyphs can take the system font
 *  (the Latin UI faces carry neither — dev-guide §11c learnt this the hard way). */
export type Script = 'latin' | 'hebrew' | 'greek';
export interface ScriptRun { text: string; script: Script }
// A run never ends in a space: the space between scripts stays Latin.
const SCRIPT_RUN = /([\u0590-\u05FF\u2068](?:[\u0590-\u05FF\u200F\u200E \u2068\u2069]*[\u0590-\u05FF\u2069])?)|([\u0370-\u03FF\u1F00-\u1FFF](?:[\u0370-\u03FF\u1F00-\u1FFF ]*[\u0370-\u03FF\u1F00-\u1FFF])?)/g;
export function splitScripts(text: string): ScriptRun[] {
  const out: ScriptRun[] = [];
  let last = 0;
  // An exec loop rather than matchAll: the plainest regex API the Hermes
  // engine offers, with a zero-length guard so a bad pattern can never spin.
  const re = new RegExp(SCRIPT_RUN.source, 'g');
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const at = m.index;
    if (at > last) out.push({ text: text.slice(last, at), script: 'latin' });
    out.push({ text: m[0], script: m[1] ? 'hebrew' : 'greek' });
    last = at + m[0].length;
    if (m[0].length === 0) re.lastIndex += 1;
  }
  if (last < text.length) out.push({ text: text.slice(last), script: 'latin' });
  return out;
}

// ── the marked verse (spec §7.1) ─────────────────────────────────────────────
export interface HighlightRun { text: string; hl: boolean }
/** Slices `display` by the precomputed ranges. Any bad range → the whole verse
 *  unmarked (the caller logs it); never a throw, never a partial mark. */
export function highlightRuns(display: string, ranges: readonly (readonly number[])[]): HighlightRun[] {
  let last = 0;
  const out: HighlightRun[] = [];
  for (const r of ranges) {
    const s = r[0], e = r[1];
    if (!Number.isInteger(s) || !Number.isInteger(e) || s < last || s >= e || e > display.length) return [{ text: display, hl: false }];
    if (s > last) out.push({ text: display.slice(last, s), hl: false });
    out.push({ text: display.slice(s, e), hl: true });
    last = e;
  }
  if (last < display.length) out.push({ text: display.slice(last), hl: false });
  return out.length ? out : [{ text: display, hl: false }];
}

// ── the licence fallback (spec §10.2) ────────────────────────────────────────
// Six explanations quote ESV / NIV / CSB / NASB by name. Until the owner has
// the licences (or paraphrases), a remote flag drops exactly those sentences —
// the cards ship, the naming sentences do not.
const MODERN_VERSION = /\b(ESV|NIV|CSB|NASB|NKJV|NLT)\b/;
export function stripModernVersionSentences(text: string): string {
  // Sentences end at . ! ? possibly followed by closing quotes / asterisks /
  // brackets, then whitespace. No lookbehind — Hermes-safe.
  const parts: string[] = [];
  let buf = '';
  for (const tok of text.split(/(\s+)/)) {
    buf += tok;
    if (/[.!?]["”’*)\]]*\s+$/.test(buf)) { parts.push(buf.trim()); buf = ''; }
  }
  if (buf.trim()) parts.push(buf.trim());
  const kept = parts.filter(p => !MODERN_VERSION.test(p));
  return (kept.length ? kept : parts).join(' ').trim();
}

// ── the card's state machine (spec §3) ───────────────────────────────────────
export type CardStage = 'S0' | 'S1' | 'S2' | 'S3' | 'S4';
export const NEXT_STAGE: Record<CardStage, CardStage | null> = { S0: 'S1', S1: 'S2', S2: 'S3', S3: 'S4', S4: null };

/** Where a card opens: a completed card in review (everything shown, quiz
 *  read-only); an answered-but-unfinished card fast-forwards to S2 with the
 *  stored answer (never re-askable); anything else at S0. A stored answer
 *  under an older content_rev is discarded (completion kept). */
export function resumeStage(rec: FalseFriendRecord | undefined, rev: string): { stage: CardStage; answered: QuizOption | null; review: boolean } {
  const answered = rec?.answered && rec.rev === rev ? rec.answered : null;
  if (rec?.completed) return { stage: 'S4', answered, review: true };
  if (answered) return { stage: 'S2', answered, review: false };
  return { stage: 'S0', answered: null, review: false };
}

// ── progress ─────────────────────────────────────────────────────────────────
/** "Continue where you left off": the lowest-ranked unfinished card. */
export function nextCardId(cards: readonly FalseFriendCard[], progress: FalseFriendsProgress): string | null {
  for (const c of cards) if (!progress[c.id]?.completed) return c.id;
  return null;
}

export interface DeckStats { completed: number; total: number; modernChosen: number; done: boolean }
export function deckStats(cards: readonly FalseFriendCard[], progress: FalseFriendsProgress): DeckStats {
  let completed = 0, modernChosen = 0;
  for (const c of cards) {
    const r = progress[c.id];
    if (r?.completed) completed += 1;
    if (r?.answered === 'option_modern') modernChosen += 1;
  }
  return { completed, total: cards.length, modernChosen, done: cards.length > 0 && completed >= cards.length };
}

/** An answer is final and stored once per content_rev; a second tap (an
 *  interruption replayed) changes nothing — the analytics idempotency key. */
export function recordAnswer(progress: FalseFriendsProgress, id: string, option: QuizOption, rev: string, at: number): FalseFriendsProgress {
  const cur = progress[id];
  if (cur?.answered && cur.rev === rev) return progress;
  return { ...progress, [id]: { ...cur, answered: option, rev, at } };
}
export function recordCompleted(progress: FalseFriendsProgress, id: string, at: number): FalseFriendsProgress {
  const cur = progress[id];
  if (cur?.completed) return progress;
  return { ...progress, [id]: { ...cur, completed: true, at: cur?.at ?? at } };
}

/** Cloud-backup merge: completion is sticky; of two answers the earlier one
 *  stands (the first commitment is the one that was measured). */
export function mergeFalseFriendsProgress(local: FalseFriendsProgress | null | undefined, remote: FalseFriendsProgress | null | undefined): FalseFriendsProgress {
  const out: FalseFriendsProgress = {};
  const ids = new Set([...Object.keys(local ?? {}), ...Object.keys(remote ?? {})]);
  for (const id of ids) {
    const l = local?.[id], r = remote?.[id];
    if (!l || typeof l !== 'object') { if (r) out[id] = r; continue; }
    if (!r || typeof r !== 'object') { out[id] = l; continue; }
    const first = l.answered && r.answered ? ((l.at ?? Infinity) <= (r.at ?? Infinity) ? l : r) : (l.answered ? l : r);
    out[id] = {
      ...(first.answered ? { answered: first.answered, rev: first.rev, at: first.at } : {}),
      ...(l.completed || r.completed ? { completed: true } : {}),
      ...(!first.answered && (l.at ?? r.at) != null ? { at: l.at ?? r.at } : {}),
    };
  }
  return out;
}
