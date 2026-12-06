// Achievement badge art — CDN location + naming rule.
//
// **The APK ships WITHOUT any badge PNGs.** On first visit to the
// Achievement screen the client pulls every badge from this public R2 path
// into a local cache (see services/badgeImageService.ts), then renders from
// disk forever after (offline-safe). Until a badge's bytes land, BadgeIcon
// shows the per-rarity gradient medallion placeholder.
//
// Hosted on the same public R2 bucket as plan covers
// (covers.everlandapps.com), under a path-versioned `/v2/badges` prefix.
// v2 (2026-12) upgrades all 72 badges to the vivid-gloss 3D rose-gold /
// champagne-gold hexagonal medallion family with canonical filenames (the legacy
// v1 filename swap between milestone.fullYear and plan.speed10in30 is retired).
export const BADGE_CDN_BASE = 'https://covers.everlandapps.com/v2/badges';

// Filename for a badge id: lowercase the dots away so the on-disk / on-CDN
// name is filesystem- and URL-clean. The achievement id is the source of
// truth; the `.`→`-` swap is purely cosmetic.
//   'prayer.first'      → 'prayer-first.png'
//   'scripture.read25'  → 'scripture-read25.png'
//   'milestone.crown'   → 'milestone-crown.png'
export function badgeFileName(id: string): string {
  return `${id.replace(/\./g, '-')}.png`;
}

export function badgeUrl(id: string): string {
  return `${BADGE_CDN_BASE}/${badgeFileName(id)}`;
}
