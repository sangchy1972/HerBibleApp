// TouchPoints — topic pages ("I'm wondering about…"). Data contract:
// docs/handoff-topic-tags-engineering.md. The 161-topic index is bundled
// (topicsIndex.ts, generated); each topic PAGE is one CDN JSON per language
// with the verse text already inlined, built by scripts/build_topics.mjs and
// uploaded by scripts/upload_topics_r2.sh. Path-versioned: re-cut content
// goes to /v2 together with TOPICS_CDN_BASE — never overwrite v1 keys.
import { TOPICS_INDEX, type TopicIndexEntry } from './topicsIndex';
export { TOPICS_INDEX, type TopicIndexEntry };
import { englishBookName, localizeBookName } from './bibleBookNames';
import type { UILanguageCode } from '../state/UILanguageContext';

export const TOPICS_CDN_BASE = 'https://verses.everlandapps.com/topics/v1';
export const TOPIC_PAGE_VERSION = 1;

export function topicPageUrl(lang: UILanguageCode, id: string): string {
  return `${TOPICS_CDN_BASE}/${lang}/${encodeURIComponent(id)}.json`;
}

export interface TopicScripture {
  book: string;      // corpus slug
  chapter: number;   // numbering of THIS language's edition
  from: number;
  to: number;
  text: string;
  note?: string;
}
export interface TopicQuestion {
  id: string;
  q: string;
  scriptures: TopicScripture[];
  answer: string;
  takeaway: string;
}
export interface TopicPage {
  v: number;
  lang: string;
  topic: string;
  title: string;
  intro: string | null;
  questions: TopicQuestion[];
  related: string[];
  verses: TopicScripture[];
}

const BY_ID = new Map(TOPICS_INDEX.map(t => [t.id, t]));
export const GUIDED_TOPICS: readonly TopicIndexEntry[] = TOPICS_INDEX.filter(t => t.guided);
export const QUESTIONS_PER_GUIDE = 5;

export function topicEntry(id: string): TopicIndexEntry | null {
  return BY_ID.get(id) ?? null;
}

export function topicName(id: string, lang: UILanguageCode): string {
  const t = BY_ID.get(id);
  return t ? (t.names[lang] || t.names.en) : id;
}

// Absolute day count of a local YYYY-MM-DD (DST-immune UTC math — the same
// trick the prayer backgrounds use).
export function dayNumberOf(d: Date = new Date()): number {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
}

// The home card's chips: a window over the guided topics that slides three
// places a day, so the row is fresh every morning and every topic gets its
// turn (guided topics only — a chip must open a page with something to say).
export function featuredTopicIds(dayNumber: number, count = 9): string[] {
  const ids = GUIDED_TOPICS.map(t => t.id);
  if (!ids.length) return [];
  const n = Math.min(count, ids.length);
  const start = ((dayNumber * 3) % ids.length + ids.length) % ids.length;
  return Array.from({ length: n }, (_, i) => ids[(start + i) % ids.length]);
}

// "Psalm 23:1–3" in the reader's own book names (localizeBookName has no
// English map on purpose; English falls through to the canonical names).
export function formatRef(lang: UILanguageCode, s: { book: string; chapter: number; from: number; to: number }): string {
  const name = localizeBookName(lang, s.book, englishBookName(s.book));
  return `${name} ${s.chapter}:${s.from}${s.to > s.from ? `–${s.to}` : ''}`;
}

// Chips list for the all-topics screen: localized name, locale-aware sort.
export function sortedTopics(lang: UILanguageCode, entries: readonly TopicIndexEntry[] = TOPICS_INDEX): TopicIndexEntry[] {
  const collator = new Intl.Collator(lang === 'zh-Hans' ? 'zh-Hans' : lang === 'zh-Hant' ? 'zh-Hant' : lang, { sensitivity: 'base' });
  return [...entries].sort((a, b) => collator.compare(a.names[lang] || a.names.en, b.names[lang] || b.names.en));
}

export function filterTopics(lang: UILanguageCode, query: string, entries: readonly TopicIndexEntry[] = TOPICS_INDEX): TopicIndexEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...entries];
  return entries.filter(t => (t.names[lang] || '').toLowerCase().includes(q) || t.names.en.toLowerCase().includes(q) || t.id.includes(q));
}
