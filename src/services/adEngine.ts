// ─────────────────────────────────────────────────────────────────────────────
// Android interstitial request engine — ad-request spec v1.0 (2026-08-05).
//
// Resident from ads init: a 1s ticker keeps a 2-slot cache warm at all times.
// EVERY request decision re-runs the full determination — layer (new / blended
// / old user), region (US / T2 / WW), unit selection — from live state; nothing
// about a previous determination is cached, so a user who crosses a boundary
// mid-session (2nd paid event lands, day rolls over) is re-routed on the very
// next cycle with no seams.
//
// LAYERS (adLadders.planLayers is the pure source of truth):
//   imps < 2            newbie(5s) + probe(20s, 3 no-fills → day breaker)
//                       + region net, ALWAYS requesting (3s)
//   imps ≥ 2, day ≤ 2   newbie(5s) + primary(30s, 6 → day breaker)
//                       + secondary(3s, first send ≥3s after primary's)
//                       + net only while cache = 0
//   imps ≥ 2, day ≥ 3   same minus newbie
//
// MONEY: stored values are RAW per-impression USD; comparisons against ladder
// floors multiply by 1000 at the boundary (inside adLadders). Confirmed by the
// owner: two impressions of $0.10/$0.08 → target $117 eCPM → splash_6 ($120).
//
// CIRCUIT BREAKERS are per-unit, per-local-day. Only REAL no-fill counts —
// a network/timeout error retries the same unit with backoff and never trips a
// breaker (owner-confirmed), or one subway tunnel would kill the probe and
// primary for the rest of the day. A window move that lands on a NEW unit is
// unaffected by the old unit's breaker.
//
// SHOW priority — and cache keep/cancel priority — is by floor, highest first;
// the newbie unit (backend-dynamic floor) sits between real floors and the
// no-floor nets; no-floor is always last. Show timing itself stays owned by
// adFrequency.ts + the global gap in constants/adPacing, unchanged.
//
// LIVE UNITS ONLY, dev builds included (owner decision 2026-08-05; the ladder
// has no test-id equivalents). Debug devices must be registered as AdMob test
// devices — that keeps live unit ids but serves test creatives.
//
// v1.1 EXPLORE LAYER (owner 2026-10-02: "上探只有一次和一层"): ladder users also
// request the tier one rung ABOVE the primary every 20 s. Three real no-fills
// COOL it down (5 → 15 → 45 → 60 min, reset at midnight) instead of tripping it
// for the day — exploration keeps coming back. Price comparison (比价) lives in
// adLadders.planLayers + adTierStats: an explore fill is shown first by floor,
// and the explore tier becomes the primary once its recent requests prove it
// fills (≥ 4 outcomes, ≥ 50 %), one rung per plan; `ad_tier_promote` logs it.
//
// iOS is deliberately untouched: it keeps the previous controller/preload
// paths in ads.ts / usInterstitial.ts until its own unit set arrives.
// ─────────────────────────────────────────────────────────────────────────────

import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { logEvent } from './firebase';
import {
  setInterstitialVisible,
  noteInterstitialShown,
  revertInterstitialShown,
  isInterstitialVisible,
  msSinceLastInterstitial,
} from './interstitialVisibility';
import { firstOpenGateActive, gateSignalFill, gateSignalError } from './firstOpenAdGate';
import { onAdPaid, normalizeValue } from './adRevenue';
import { deviceRegion } from './deviceRegion';
import { currentMinAdIntervalMs, type AdPlacement } from '../constants/adPacing';
import {
  classifyRegion, planLayers, priorityOf, NEWBIE_UNIT, DAY_START_MULT, type AdUnit, type Region,
} from './adLadders';
import { adValueState, recordPaidValue } from './adValueStore';
import { recordTierOutcome, resetTierStats, tierStats } from './adTierStats';
import { dayStartAnchorValue } from './adValueStore';
import { tryShowPreloadedInterstitial } from './adPreloader';

// ── Cadence constants (owner-confirmed) ──────────────────────────────────────
const TICK_MS = 1000;
const CACHE_TARGET = 2;
const NEWBIE_GAP_MS = 5000;        // newbie: retry 5s after a no-fill
const NET_GAP_MS = 3000;           // nets + extra no-floor + secondary loop
const PROBE_GAP_MS = 20_000;       // probe: one attempt per 20s
const PRIMARY_GAP_MS = 30_000;     // primary: one attempt per 30s
const SECONDARY_AFTER_PRIMARY_MS = 3000;   // secondary first send ≥3s after primary's
const PROBE_BREAKER = 3;           // consecutive REAL no-fills → out for the day
const PRIMARY_BREAKER = 6;
const EXPLORE_GAP_MS = 20_000;     // explore: one attempt per 20s (the probe's cadence)
const EXPLORE_STRIKES = 3;         // consecutive REAL no-fills → a cool-down, never the day
const EXPLORE_COOLDOWN_MIN = [5, 15, 45, 60];   // per strike-out today, capped at the last
// v1.1 DAY-START ANCHOR (owner 2026-10-02): a user's eCPM decays through a day
// and recovers overnight, so the day's FIRST upward probe aims at yesterday's
// peak × DAY_START_MULT instead of the rung above the decayed primary. It stays
// aimed there until that unit fills enough to be promoted, strikes out into a
// cool-down, or this window passes — then exploration is the usual rung above.
const DAY_START_ANCHOR_MS = 30 * 60_000;
// Anti-waterfall (owner 2026-10-02: a clean 100 → 80 → 60 sequence reads as a
// multi-call waterfall to Google and gets throttled): every layer's gap is
// jittered ±25 %, the due requests of a cycle go out in RANDOM order, and the
// secondary follows the primary's first send by a random 3–6 s, not a fixed 3.
const GAP_JITTER = 0.25;
const SECONDARY_AFTER_PRIMARY_JITTER_MS = 3000;
const EXPIRY_MS = 50 * 60 * 1000;  // evict before AdMob's ~1h expiry
// The global floor lives in ONE place (constants/adPacing, day-tiered:
// 90s Day 1 / 60s Day 2 / 45s Day 3+).
const BREAKER_KEY = 'adEngine:day:v1';
// Once-ever-per-install latch: has this install ever SHOWN an interstitial?
// Drives the buy-side value exclusion below — see FIRST-AD VALUE EXCLUSION.
const FIRST_AD_KEY = 'adEngine:firstAd:v1';

// Callers' placements (constants/adPacing) + the engine's own onboarding one.
type Placement = AdPlacement | 'onboarding_first';

interface Deps {
  Interstitial: any;
  AdEventType: any;
  isAdsRemoved: () => boolean;
}

interface UnitState {
  inFlight: boolean;
  /** Consecutive REAL no-fills (breaker counter — probe/primary only). */
  noFill: number;
  /** Consecutive errors of any kind (network backoff exponent). */
  attempts: number;
  /** Explore strike-outs today — indexes EXPLORE_COOLDOWN_MIN. */
  cooldowns: number;
  nextAt: number;
  /** Cache went full while this was in flight → drop the result on arrival. */
  abandoned: boolean;
}

interface Slot { unit: AdUnit; ad: any; loadedAt: number }

let deps: Deps | null = null;
let started = false;
let epoch = 0;
let ticker: ReturnType<typeof setInterval> | null = null;
let day = '';
let tripped = new Set<string>();               // unit names, reset at local midnight
const units = new Map<string, UnitState>();    // keyed by unit name
let cache: Slot[] = [];
let lastShownAt = 0;
let showing = false;
// A show opportunity that found the cache empty and asked to wait for the
// next fill (the hot-start ad over the resume splash — owner 2026-09-16: "the
// ad often never opens on the loading page"). After a long time away every
// cached ad has been evicted (EXPIRY_MS) and the ticker was asleep, so the
// opportunity used to die on an empty cache while the fill it had just
// requested landed seconds later. Consumed by the first LOADED inside the
// window; the window, the foreground check and the interval floor still apply
// at that moment. One slot: a newer opportunity replaces an older one.
let pendingShow: { placement: Placement; until: number } | null = null;
let lastPrimarySentAt = 0;
let secondaryAfterPrimaryMs = SECONDARY_AFTER_PRIMARY_MS;
let routeLogged = false;
// Day-start anchor: armed at the day roll, consumed by the explore unit's fate.
let dayAnchorArmedAt = 0;
let dayAnchorUnit = '';

function jittered(ms: number): number {
  return Math.round(ms * (1 - GAP_JITTER + Math.random() * 2 * GAP_JITTER));
}

function dayAnchorEcpm(): number {
  if (dayAnchorArmedAt === 0) return 0;
  if (Date.now() - dayAnchorArmedAt > DAY_START_ANCHOR_MS) { settleDayAnchor('expired'); return 0; }
  return dayStartAnchorValue() * 1000 * DAY_START_MULT;
}

function settleDayAnchor(result: 'fill' | 'cooldown' | 'promoted' | 'expired'): void {
  if (dayAnchorArmedAt === 0) return;
  const unit = dayAnchorUnit;
  dayAnchorArmedAt = 0;
  dayAnchorUnit = '';
  if (unit) logEvent('ad_day_anchor', { unit, result });
}

const adsOff = () => !deps || deps.isAdsRemoved();

function ymd(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Install day, hydrated from the SAME key adFrequency owns ('ads:firstLaunchYmd')
// but read independently — importing installDayIndex from adFrequency would
// close an ads → adEngine → adFrequency → ads module cycle. Until the read
// lands (or on a genuinely fresh install, before adFrequency writes the key)
// this reports day 0, which errs toward the NEW-user flow — the safe direction.
let installYmd = '';

// ── FIRST-AD VALUE EXCLUSION (owner 2026-08-13) ──────────────────────────────
// `ad_impression_custom` is the BUY-SIDE event: Google Ads tracks it (by exact
// name, with the value/currency params) for value bidding, Android first. The
// owner wants the very FIRST impression of a fresh install to contribute NO
// value to that event — day-0 first-ad revenue is noise for tROAS; the campaign
// should optimize toward users who keep generating revenue, not one-and-done
// installs.
//
// Scope decisions, all deliberate:
//   • The event still FIRES for that impression — placement/unit/floor stay, so
//     our own per-placement analysis keeps seeing it. Only value/currency/
//     precision are omitted (a `value_omitted` param marks why, for DebugView).
//     If the conversion COUNT should also exclude it one day, that is a
//     one-line change in the PAID handler.
//   • Everything else still sees the real money: the reserved `ad_impression`
//     (native SDK, we couldn't intercept it anyway), Total_Ads_Revenue_001 and
//     the AdLTV tiers (onAdPaid), and the ladder's own bookkeeping
//     (recordPaidValue). GA4 revenue metrics stay truthful — ONLY the buy-side
//     event excludes the first ad.
//   • "First" = first interstitial this install ever PRESENTED, decided at SHOW
//     time by tagging the ad object (`__firstOpenAd`), not at PAID time — PAID
//     can arrive after dismiss and out of order, and the tag rides the exact ad
//     it belongs to. The latch burns at show: if that show() throws, or its
//     PAID never arrives, no later ad is suppressed — erring toward REPORTING a
//     value, never toward suppressing a veteran's second ad.
//   • A reinstall wipes AsyncStorage, so a reinstalled user counts as new. That
//     matches the UA meaning of "new user".
//
// null = storage not read yet. A show that lands in that window (practically
// impossible — hydration is ms, the first fill is seconds) is remembered and
// burns the latch on hydration WITHOUT suppressing anything: same safe
// direction as above.
let firstAdShownEver: boolean | null = null;
let showBeforeHydration = false;
function dayIndexSync(): number {
  if (!installYmd) return 0;
  const a = new Date(installYmd + 'T00:00:00').getTime();
  const b = new Date(ymd() + 'T00:00:00').getTime();
  if (isNaN(a) || isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

function stateOf(name: string): UnitState {
  let s = units.get(name);
  if (!s) { s = { inFlight: false, noFill: 0, attempts: 0, cooldowns: 0, nextAt: 0, abandoned: false }; units.set(name, s); }
  return s;
}

function isNetworkError(e: any): boolean {
  const s = String(e?.code ?? e?.message ?? '').toLowerCase();
  return s.includes('network') || s.includes('timeout') || s.includes('offline');
}
/** Network backoff: 5s, 10s, 20s, 40s… capped 60s, ±20% jitter. */
function netBackoff(attempt: number): number {
  const base = Math.min(5000 * 2 ** Math.max(0, attempt - 1), 60_000);
  return Math.round(base * (0.8 + Math.random() * 0.4));
}

function currentRegion(): Region {
  const iso = deviceRegion();
  return classifyRegion(iso === 'US', iso);
}

function persistBreakers(): void {
  AsyncStorage.setItem(BREAKER_KEY, JSON.stringify({ day, tripped: [...tripped] })).catch(() => {});
}

function evictExpired(): void {
  if (cache.length === 0) return;
  const now = Date.now();
  const keep: Slot[] = [];
  for (const s of cache) {
    if (now - s.loadedAt >= EXPIRY_MS) { try { s.ad.__cleanup?.(); } catch {} }
    else keep.push(s);
  }
  cache = keep;
}

function teardownAll(): void {
  epoch += 1;
  for (const s of cache) { try { s.ad.__cleanup?.(); } catch {} }
  cache = [];
  for (const s of units.values()) { s.inFlight = false; s.abandoned = false; }
}

function ensureDay(): void {
  const today = ymd();
  if (day === today) return;
  day = today;
  tripped = new Set();
  for (const s of units.values()) { s.noFill = 0; s.attempts = 0; s.cooldowns = 0; s.nextAt = 0; }
  resetTierStats();
  // The new day's first upward probe aims high (see DAY-START ANCHOR).
  dayAnchorArmedAt = Date.now();
  dayAnchorUnit = '';
  persistBreakers();
}

// ── The desired-request planner, re-run every cycle ─────────────────────────
interface Desired {
  unit: AdUnit;
  gapMs: number;
  breakerLimit: number | null;
  /** 'probe' | 'primary' get request-level analytics; the fast loops don't. */
  kind: 'newbie' | 'probe' | 'primary' | 'secondary' | 'net' | 'extra' | 'explore';
}

// The primary the last plan settled on — a change that came from the price
// comparison is logged once (ad_tier_promote), not every second.
let lastPlannedPrimary = '';

function desiredRequests(): Desired[] {
  const region = currentRegion();
  const vs = adValueState();
  const anchor = dayAnchorEcpm();
  const plan = planLayers(region, dayIndexSync(), vs.imps, vs.last3, tierStats, anchor);
  if (anchor > 0 && plan.explore) dayAnchorUnit = plan.explore.name;
  const primaryName = plan.primary?.name ?? '';
  if (primaryName !== lastPlannedPrimary) {
    if (plan.promotedFrom && plan.primary) {
      const r = tierStats.fillRate(plan.primary.name);
      logEvent('ad_tier_promote', { from: plan.promotedFrom.name, to: plan.primary.name, floor: plan.primary.floor, rate: Math.round(r.rate * 100), n: r.n });
      if (plan.primary.name === dayAnchorUnit) settleDayAnchor('promoted');
    }
    lastPlannedPrimary = primaryName;
  }
  const out: Desired[] = [];
  const seen = new Set<string>();
  const pushUnique = (d: Desired) => {
    if (seen.has(d.unit.name)) return;
    seen.add(d.unit.name);
    out.push(d);
  };
  if (plan.newbie) pushUnique({ unit: NEWBIE_UNIT, gapMs: NEWBIE_GAP_MS, breakerLimit: null, kind: 'newbie' });
  if (plan.probe) pushUnique({ unit: plan.probe, gapMs: PROBE_GAP_MS, breakerLimit: PROBE_BREAKER, kind: 'probe' });
  if (plan.primary) pushUnique({ unit: plan.primary, gapMs: PRIMARY_GAP_MS, breakerLimit: PRIMARY_BREAKER, kind: 'primary' });
  if (plan.explore) pushUnique({ unit: plan.explore, gapMs: EXPLORE_GAP_MS, breakerLimit: null, kind: 'explore' });
  // Push non-delayed safety nets BEFORE secondary so when low-eCPM users map
  // secondary + extraNoFloor + net to the same no-floor unit (SPLASH_0/WW_0),
  // it is deduplicated cleanly and never stalled behind secondary's 3s delay.
  if (plan.extraNoFloor) pushUnique({ unit: plan.extraNoFloor, gapMs: NET_GAP_MS, breakerLimit: null, kind: 'extra' });
  if (plan.netAlwaysOn || cache.length === 0) {
    pushUnique({ unit: plan.net, gapMs: NET_GAP_MS, breakerLimit: null, kind: 'net' });
  }
  if (plan.secondary) pushUnique({ unit: plan.secondary, gapMs: NET_GAP_MS, breakerLimit: null, kind: 'secondary' });
  return out;
}

// ── Request lifecycle ────────────────────────────────────────────────────────
function cacheFull(): boolean { return cache.length >= CACHE_TARGET; }
function isCached(name: string): boolean { return cache.some(s => s.unit.name === name); }

/** Cache just went full → the lowest-priority in-flight request is abandoned:
 *  its result is dropped on arrival and it is not re-issued while full. (The
 *  RN library has no cancel API — owner-accepted.) */
function abandonLowestInFlight(): void {
  let lowest: { name: string; prio: number } | null = null;
  for (const d of desiredRequests()) {
    const s = units.get(d.unit.name);
    if (!s?.inFlight || s.abandoned) continue;
    const prio = priorityOf(d.unit);
    if (!lowest || prio < lowest.prio) lowest = { name: d.unit.name, prio };
  }
  if (lowest) stateOf(lowest.name).abandoned = true;
}

function attachPaid(ad: any, unit: AdUnit): void {
  try {
    if (!deps?.AdEventType?.PAID) return;
    let paidSeen = false;
    ad.addAdEventListener(deps.AdEventType.PAID, (e: any) => {
      try {
        if (paidSeen) return;
        paidSeen = true;
        const v = normalizeValue(e?.value);      // RAW per-impression USD
        // ⑤-1 atomic write-back: window, count, max, ltv — one update, so the
        // very next opportunity reads a consistent snapshot.
        recordPaidValue(v);
        // The buy-side event (owner: it must carry TRUE revenue, so it fires on
        // PAID, not on show — value arrives seconds after the impression).
        // EXCEPT the install's first-ever shown ad (owner 2026-08-13): the event
        // still fires, but with no value/currency — Google Ads must see zero
        // value on day-0 first impressions. See FIRST-AD VALUE EXCLUSION above.
        logEvent('ad_impression_custom', {
          format: 'interstitial',
          placement: (ad.__placement as string) ?? 'pending',
          unit: unit.name,
          floor: unit.floor,
          ...(ad.__firstOpenAd
            ? { value_omitted: 'first_open_ad' }
            : {
                value: v,
                currency: String(e?.currency ?? ''),
                precision: String(e?.precision ?? ''),
              }),
        });
        // The shared ILAR funnel (Total_Ads_Revenue_001 / AdLTV tiers).
        onAdPaid({
          value: e?.value, currency: e?.currency, precision: e?.precision,
          format: 'interstitial', adUnitName: unit.name,
        });
      } catch { /* never throw out of an ad callback */ }
    });
  } catch { /* older client without PAID — ads still serve */ }
}

function request(d: Desired): void {
  if (adsOff() || !deps?.Interstitial) return;
  const s = stateOf(d.unit.name);
  if (s.inFlight || isCached(d.unit.name)) return;
  if (Date.now() < s.nextAt) return;
  if (d.breakerLimit != null && tripped.has(d.unit.name)) return;
  const allowUpgrade = (d.kind === 'probe' || d.kind === 'primary' || d.kind === 'explore')
    && cache.some(x => priorityOf(x.unit) === 0);
  if (s.abandoned && cacheFull() && !allowUpgrade) return;
  s.abandoned = false;

  let ad: any;
  try { ad = deps.Interstitial.createForAdRequest(d.unit.id, {}); } catch { return; }
  const myEpoch = epoch;
  const subs: Array<() => void> = [];
  const cleanup = () => { subs.forEach(u => { try { u(); } catch {} }); };
  ad.__cleanup = cleanup;
  s.inFlight = true;
  if (d.kind === 'primary') {
    lastPrimarySentAt = Date.now();
    secondaryAfterPrimaryMs = SECONDARY_AFTER_PRIMARY_MS + Math.round(Math.random() * SECONDARY_AFTER_PRIMARY_JITTER_MS);
  }

  try {
    subs.push(ad.addAdEventListener(deps.AdEventType.LOADED, () => {
      const st = stateOf(d.unit.name);
      st.inFlight = false;
      if (myEpoch !== epoch) { cleanup(); return; }
      st.noFill = 0; st.attempts = 0; st.nextAt = Date.now() + jittered(d.gapMs);
      recordTierOutcome(d.unit.name, true);
      if (d.kind === 'explore' && d.unit.name === dayAnchorUnit) logEvent('ad_day_anchor', { unit: d.unit.name, result: 'fill' });
      // Full-cache arrivals only bump the WORST slot if they beat it — so a
      // probe fill racing in behind two quick net fills still lands (the net
      // gets evicted), while a net arriving behind two ladder fills is simply
      // dropped. `abandoned` alone doesn't matter here: if a slot has freed up
      // since the flag was set, a fill in hand is worth keeping.
      if (cacheFull()) {
        const worst = [...cache].sort((a, b) => priorityOf(a.unit) - priorityOf(b.unit))[0];
        if (worst && priorityOf(d.unit) > priorityOf(worst.unit)) {
          cache = cache.filter(x => x !== worst);
          try { worst.ad.__cleanup?.(); } catch {}
        } else {
          st.abandoned = false;
          cleanup();
          // Dropped for priority — but the cache is FULL, so the first-open
          // loading gate can still show right now (swarm 2026-08-22).
          if (firstOpenGateActive()) gateSignalFill();
          return;
        }
      }
      st.abandoned = false;
      cache.push({ unit: d.unit, ad, loadedAt: Date.now() });
      if (cacheFull()) abandonLowestInFlight();
      // First-open loading gate: signal AFTER the cache holds the fill, so
      // the gate's immediate show attempt cannot race an empty cache.
      if (firstOpenGateActive()) gateSignalFill();
      // A show opportunity is waiting for exactly this fill.
      if (pendingShow) {
        const p = pendingShow;
        pendingShow = null;
        if (Date.now() <= p.until) engineOnShowOpportunity(p.placement);
      }
    }));
    subs.push(ad.addAdEventListener(deps.AdEventType.ERROR, (e: any) => {
      const st = stateOf(d.unit.name);
      st.inFlight = false;
      cleanup();
      if (myEpoch !== epoch) return;
      // After show() an ERROR is a PRESENT refused (onAdFailedToShowFullScreen
      // Content), not a load miss: the show path's own listener resets the
      // engine — it must not count as a strike toward this unit's breaker.
      if (ad.__showing) return;
      st.attempts += 1;
      if (isNetworkError(e)) {
        // Connectivity — backoff, retry the SAME unit, never counts toward a
        // breaker (owner-confirmed).
        st.nextAt = Date.now() + Math.max(d.gapMs, netBackoff(st.attempts));
        if (firstOpenGateActive()) gateSignalError('network');
        return;
      }
      st.nextAt = Date.now() + jittered(d.gapMs);
      if (firstOpenGateActive()) gateSignalError('nofill');
      recordTierOutcome(d.unit.name, false);
      if (d.kind === 'explore') {
        // A cool-down, never the day: the rung above is worth asking again later.
        st.noFill += 1;
        if (st.noFill >= EXPLORE_STRIKES) {
          const mins = EXPLORE_COOLDOWN_MIN[Math.min(st.cooldowns, EXPLORE_COOLDOWN_MIN.length - 1)];
          st.cooldowns += 1;
          st.noFill = 0;
          st.nextAt = Date.now() + mins * 60_000;
          logEvent('ad_breaker', { unit: d.unit.name, kind: 'explore', strikes: EXPLORE_STRIKES, cooldown_min: mins });
          if (d.unit.name === dayAnchorUnit) settleDayAnchor('cooldown');
        }
        return;
      }
      if (d.breakerLimit != null) {
        st.noFill += 1;
        if (st.noFill >= d.breakerLimit) {
          tripped.add(d.unit.name);
          persistBreakers();
          logEvent('ad_breaker', { unit: d.unit.name, kind: d.kind, strikes: st.noFill });
        }
      }
    }));
    // PAID at creation, NOT in `subs`: it must survive the CLOSED cleanup —
    // some mediation adapters deliver revenue after dismiss.
    attachPaid(ad, d.unit);
    ad.load();
    // Request observability for the SLOW layers only (20s/30s pacing, breaker
    // bounded). The secondary/newbie/net loops run every 3-5s on no-fill —
    // logging those would flood analytics for zero insight.
    if (d.kind === 'probe' || d.kind === 'primary' || d.kind === 'explore') {
      logEvent('ad_request', { unit: d.unit.name, kind: d.kind, floor: d.unit.floor });
    }
  } catch { s.inFlight = false; }
}

function pump(): void {
  if (adsOff()) return;
  ensureDay();
  evictExpired();
  const full = cacheFull();
  // When the 2-slot cache is full: if every cached ad already has a real floor
  // (> 0), stop requesting to keep Show Rate high. If a $0 no-floor filler is
  // sitting in cache, still let slow high-floor layers (probe/primary/explore,
  // already cadence- and breaker-bounded) request and upgrade that $0 slot on
  // fill so net+secondary can never starve primary/explore/dayAnchor.
  const hasZeroFloorSlot = full && cache.some(s => priorityOf(s.unit) === 0);
  if (full && !hasZeroFloorSlot) return;
  const now = Date.now();
  const desired = desiredRequests();
  const primaryDesired = desired.find(x => x.kind === 'primary');
  // Random dispatch order within the cycle (anti-waterfall, see GAP_JITTER).
  for (let i = desired.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [desired[i], desired[j]] = [desired[j], desired[i]];
  }
  for (const d of desired) {
    if (full && d.kind !== 'probe' && d.kind !== 'primary' && d.kind !== 'explore') continue;
    // Secondary waits for the primary's first send (+3s, owner-confirmed) —
    // unless the primary is breaker-tripped or absent, in which case it runs on
    // its own ("熔断后当日剩余时间只跑副层 + 安全网").
    if (d.kind === 'secondary') {
      const primaryBlocked = !primaryDesired || tripped.has(primaryDesired.unit.name);
      if (!primaryBlocked && (lastPrimarySentAt === 0 || now < lastPrimarySentAt + secondaryAfterPrimaryMs)) continue;
    }
    request(d);
  }
}

// ── Public API ───────────────────────────────────────────────────────────────
export async function startAdEngine(injected: Deps): Promise<void> {
  if (started || !injected.Interstitial) return;
  started = true;
  deps = injected;
  try {
    const [rawBreakers, rawInstall, rawFirstAd] = await Promise.all([
      AsyncStorage.getItem(BREAKER_KEY).catch(() => null),
      AsyncStorage.getItem('ads:firstLaunchYmd').catch(() => null),
      AsyncStorage.getItem(FIRST_AD_KEY).catch(() => null),
    ]);
    if (rawInstall) installYmd = rawInstall;
    firstAdShownEver = rawFirstAd === '1';
    if (!firstAdShownEver && showBeforeHydration) {
      // A show slipped through before this read finished: burn the latch WITHOUT
      // having suppressed it (safe direction — see the block comment above).
      firstAdShownEver = true;
      AsyncStorage.setItem(FIRST_AD_KEY, '1').catch(() => {});
    }
    const p = rawBreakers ? JSON.parse(rawBreakers) : null;
    if (p && p.day === ymd() && Array.isArray(p.tripped)) {
      day = p.day;
      tripped = new Set(p.tripped.filter((x: unknown) => typeof x === 'string'));
    }
  } catch { /* fresh day state */ }
  ensureDay();
  if (!routeLogged) {
    routeLogged = true;
    logEvent('ads_route', { region: currentRegion(), path: 'engine' });
  }
  pump();
  if (ticker == null) {
    ticker = setInterval(() => {
      if (AppState.currentState && AppState.currentState !== 'active') return;
      pump();
    }, TICK_MS);
  }
}

/** Torn down when the user buys remove-ads. */
export function stopAdEngine(): void {
  if (ticker != null) { clearInterval(ticker); ticker = null; }
  teardownAll();
  showing = false;
  setInterstitialVisible(false);
  started = false;
}

export function isAdEngineActive(): boolean {
  return started && !adsOff();
}

/** The app came to the foreground: drop what AdMob would refuse to show
 *  (~1h expiry, evicted at 50 min) and request replacements NOW, not on the
 *  next ticker beat — a hot-start opportunity is 0.6–2.2 s away. */
export function engineOnForeground(): void {
  if (!isAdEngineActive()) return;
  try { ensureDay(); evictExpired(); pump(); } catch { /* never throw from an AppState handler */ }
}

/**
 * Show the highest-priority cached ad. Timing gates (which placements fire,
 * the day tiers, nav counting) all stay in adFrequency.ts — this only enforces
 * foreground + the global floor (constants/adPacing). `bypassInterval` is for the one-time
 * onboarding show, which still SETS lastShownAt so the next regular ad keeps
 * its distance.
 */
/** Drop a show opportunity still waiting for its fill (ads.cancelPendingFillWait). */
export function engineCancelPendingShow(): void { pendingShow = null; }

/** Shared R5 first-ad value-exclusion latch so official SDK preloader shows on
 *  Android share the exact same single install-level flag as adEngine. */
export function consumeFirstOpenAdFlag(): boolean {
  if (firstAdShownEver === false) {
    firstAdShownEver = true;
    AsyncStorage.setItem(FIRST_AD_KEY, '1').catch(() => {});
    return true;
  }
  if (firstAdShownEver === null) {
    showBeforeHydration = true;
  }
  return false;
}

export function engineOnShowOpportunity(placement: Placement, bypassInterval = false, waitForFillMs = 0): boolean {
  if (adsOff()) return false;
  ensureDay();
  if (showing || isInterstitialVisible()) return false;
  if (AppState.currentState !== 'active') return false;
  const minGap = currentMinAdIntervalMs();
  if (!bypassInterval && (Date.now() - lastShownAt < minGap || msSinceLastInterstitial() < minGap)) return false;
  evictExpired();
  if (cache.length === 0) {
    // Official Google Mobile Ads InterstitialAdPreloader fast-path: if the JS
    // high-floor ladder cache is currently empty, immediately serve a warm fill
    // from Google's native SDK preloader buffer (0ms wait) while pumping the ladder.
    if (tryShowPreloadedInterstitial(placement, {
      bypassInterval,
      onShown: () => { lastShownAt = Date.now(); },
    })) {
      pendingShow = null;
      pump();
      return true;
    }
    pump();
    // Nothing cached: optionally let the next fill inside the window carry
    // this opportunity (hot start only — a natural break like Amen has
    // moved on by the time a late fill lands).
    pendingShow = waitForFillMs > 0 ? { placement, until: Date.now() + waitForFillMs } : null;
    return false;
  }
  pendingShow = null;

  cache.sort((a, b) => priorityOf(b.unit) - priorityOf(a.unit));
  const slot = cache.shift()!;
  slot.ad.__placement = placement;      // read back by the PAID handler
  // FIRST-AD VALUE EXCLUSION: tag the install's first-ever shown ad; its PAID
  // handler will omit value/currency from the buy-side event. Latch burns HERE,
  // at show — see the block comment at the top of the file for why.
  if (consumeFirstOpenAdFlag()) {
    slot.ad.__firstOpenAd = true;
  }
  let offOpened = () => {};
  let offClosed = () => {};
  let offError = () => {};
  // PAID stays bound (attached at creation) — a post-dismiss PAID must land.
  const cleanup = () => {
    try { offOpened(); } catch {}
    try { offClosed(); } catch {}
    try { offError(); } catch {}
    try { slot.ad.__cleanup?.(); } catch {}
  };
  let opened = false;
  let prevSharedShown = 0;
  try {
    // A presentation REFUSED after show() arrives as ERROR, never as CLOSED
    // (the bridge's show() promise resolves before the SDK decides). Until
    // 2026-09-28 nothing reset `showing` then: every later opportunity was
    // refused until the day rolled, and the shared visible flag lied for 45 s.
    // The ad is spent either way — drop it, refill.
    offError = slot.ad.addAdEventListener(deps!.AdEventType.ERROR, () => {
      try {
        showing = false;
        setInterstitialVisible(false);
        if (!opened) revertInterstitialShown(prevSharedShown);
        logEvent('ad_show_failed', { placement, path: 'engine', unit: slot.unit.name });
        cleanup();
        for (const s of units.values()) s.abandoned = false;
        pump();
      } catch { /* never throw out of an ad callback */ }
    });
    slot.ad.__showing = true;
    offOpened = slot.ad.addAdEventListener(deps!.AdEventType.OPENED, () => {
      try { opened = true; lastShownAt = Date.now(); noteInterstitialShown(); } catch {}
    });
    offClosed = slot.ad.addAdEventListener(deps!.AdEventType.CLOSED, () => {
      try {
        showing = false;
        setInterstitialVisible(false);
        cleanup();
        // The cache lost a slot; abandoned flags no longer apply.
        for (const s of units.values()) s.abandoned = false;
        pump();
      } catch { /* never throw out of an ad callback */ }
    });
    showing = true;
    setInterstitialVisible(true, placement);
    // Stamped here AND in OPENED. OPENED is the accurate moment, but if the SDK
    // ever drops it the shared clock would believe no ad had shown and every
    // trigger gated on it (adFrequency's churn rule) would fire again immediately.
    // The OPENED stamp lands microseconds later and simply wins; if show fails
    // or is refused before OPENED, roll the shared clock back cleanly.
    prevSharedShown = noteInterstitialShown();
    const r = slot.ad.show();
    if (r && typeof r.then === 'function') {
      r.then(() => {}).catch(() => {
        showing = false;
        setInterstitialVisible(false);
        if (!opened) revertInterstitialShown(prevSharedShown);
        cleanup();
        pump();
      });
    }
    return true;
  } catch {
    showing = false;
    setInterstitialVisible(false);
    if (!opened) revertInterstitialShown(prevSharedShown);
    cleanup();
    pump();
    return false;
  }
}
