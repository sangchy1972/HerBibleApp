// Deep-link URL → destination, as a pure function so every entry point is a
// unit test: the widget's `herbible://…`, the overlay cards, and the email
// Worker's `https://email.everlandapps.com/go?to=…` (a Universal Link / App
// Link on installed devices, the bounce page otherwise — both carry the same
// `to`, so both land in the same place).
import type { RootStackParamList } from './types';

export type DeepLinkDest = { screen: keyof RootStackParamList; params?: object };

export const APP_SCHEME = 'herbible';
export const GO_HOST = 'email.everlandapps.com';
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// The path the link names, without scheme/host/query — or null when the URL
// is not ours (a Firebase magic link, an unrelated https page).
export function deepLinkPath(url: string): string | null {
  const u = String(url ?? '').trim();
  if (u.startsWith(`${APP_SCHEME}://`)) {
    return u.slice(APP_SCHEME.length + 3).split(/[?#]/)[0].replace(/^\/+|\/+$/g, '');
  }
  const m = /^https?:\/\/([^/?#]+)(\/[^?#]*)?(\?[^#]*)?/i.exec(u);
  if (!m || m[1].toLowerCase() !== GO_HOST) return null;
  if ((m[2] ?? '/').replace(/\/+$/, '') !== '/go') return null;
  const to = /(?:^\?|&)to=([^&]*)/.exec(m[3] ?? '')?.[1];
  try { return decodeURIComponent(to ?? '').replace(/^\/+|\/+$/g, ''); } catch { return ''; }
}

export interface RouteDeps {
  // Bundled plan summaries — an unknown or not-yet-known slug must never reach
  // FeaturedPlanDetail (its summary is read without a guard).
  hasPlan: (slug: string) => boolean;
  // PrayerFlow REQUIRES a kind; a link without one picks by time of day.
  kindByTime: () => 'morning' | 'evening';
}

export function routeForPath(path: string | null, deps: RouteDeps): DeepLinkDest | null {
  if (path === null) return null;
  const p = path.toLowerCase();
  if (p === '' || p === 'home' || p === 'verse-of-day') return { screen: 'Tabs' };
  if (p === 'prayer') return { screen: 'PrayerFlow', params: { kind: deps.kindByTime() } };
  if (p === 'quiz') return { screen: 'Quiz' };
  if (p === 'memory' || p === 'scripture-memory') return { screen: 'ScriptureMemory', params: { source: 'overlay' } };
  if (p === 'reading-map' || p === 'bible-map') return { screen: 'BibleReadingMap' };
  if (p === 'badges') return { screen: 'Achievement' };
  if (p === 'plans' || p === 'plan') return { screen: 'Tabs', params: { screen: 'plan', params: { tab: 'explore' } } };
  if (p.startsWith('plan/')) {
    const slug = p.slice(5);
    if (SLUG_RE.test(slug) && deps.hasPlan(slug)) return { screen: 'FeaturedPlanDetail', params: { slug } };
    return { screen: 'Tabs', params: { screen: 'plan', params: { tab: 'explore' } } };
  }
  return null;
}
