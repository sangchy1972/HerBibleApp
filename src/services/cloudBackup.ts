// Cloud backup & restore of user progress, keyed by Firebase uid.
//
// Storage model: ONE Firestore doc per user — users/{uid} = { schema, updatedAt,
// payload } where payload is the JSON-stringified snapshot of the whitelisted
// AsyncStorage keys (see progressMerge.BACKUP_KEYS). A single string field keeps
// us clear of Firestore's per-field index machinery and keeps ALL merge logic
// client-side in the pure, unit-tested progressMerge module.
//
// Flow:
//   • sign-in with a uid we haven't restored on this install → download doc,
//     merge with local (union/max — never lossy), write changed keys back to
//     AsyncStorage, upload the merged snapshot, then remount the provider tree
//     so every context re-hydrates (deferred to onboarding-finish when the
//     sign-in happened inside onboarding).
//   • app goes to background (and other significant moments) → throttled upload.
//
// The Firestore native module is require-guarded like every other native dep —
// a build without it degrades to a silent no-op.

import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { logEvent, recordError } from './firebase';
import { onAuthChanged } from './firebaseAuth';
import { BACKUP_KEYS, mergeSnapshots, type Snapshot } from './progressMerge';
import { clearDeferredWrites } from './storageBudget';
import { resetNotificationSoundCache } from '../constants/notificationSounds';
import { resetJourneyCache } from '../state/journeyLog';
import { resetOverlayCardsCache } from '../state/overlayCardsPrefs';
import { resetCommentLikesCache } from '../state/verseCommentLikes';

let fsMod: any = null;
let appMod: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  fsMod = require('@react-native-firebase/firestore');
} catch { /* native module not in this build */ }
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  appMod = require('@react-native-firebase/app');
} catch { /* native module not in this build */ }

// Disable Firestore's native LevelDB disk persistence (Crashlytics 62d5042b):
// every offline piece of user state already lives in AsyncStorage (`BACKUP_KEYS`),
// and Firestore is used exclusively for online cloud sync of `users/{uid}`.
// With default `persistence: true`, a full device disk (`No space left on device`)
// causes Firestore's C++ `LevelDbTransaction::Commit()` to trip `HARD_ASSERT` and
// crash the process natively even inside JS `try/catch`. Configuring in-memory
// cache (`persistence: false`) before the first Firestore call eliminates LevelDB
// disk I/O and makes disk-full Firestore assertions impossible on iOS & Android.
let fsReadyPromise: Promise<any> | null = null;
async function getConfiguredFirestore(): Promise<any> {
  if (!fsMod) return null;
  if (!fsReadyPromise) {
    fsReadyPromise = (async () => {
      try {
        if (typeof fsMod.initializeFirestore === 'function' && typeof appMod?.getApp === 'function') {
          return await fsMod.initializeFirestore(appMod.getApp(), { persistence: false });
        }
      } catch {
        /* already initialized or mocked — fall back to getFirestore() below */
      }
      return fsMod.getFirestore();
    })();
  }
  return fsReadyPromise;
}

const SCHEMA = 1;
// Which uid this install has already restored — restore runs once per (install, uid).
const RESTORED_UID_KEY = 'cloudBackup:restoredUid:v1';
const MIN_BACKUP_INTERVAL_MS = 60_000;
// Firestore caps a document at 1 MiB and a too-large setDoc fails silently
// here; the prayer journal has no entry cap (nobody deletes her testimonies),
// so the payload is measured and reported once per session past this.
const PAYLOAD_WARN_BYTES = 700 * 1024;
let payloadWarned = false;
/** UTF-8 size — Firestore's cap is bytes, and a Chinese journal is three
 *  bytes a character, so `payload.length` would never have warned. */
export function utf8Length(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) { n += 4; i++; }
    else n += 3;
  }
  return n;
}

let initialized = false;
let currentUid: string | null = null;

// An account switch parked for her answer (owner 2026-09-24: "ask her"). The
// phone was last restored for another uid: until she chooses, nothing is
// restored for the new uid and nothing local is uploaded to it — see
// backupNow's guard and components/AccountSwitchHost.
export type AccountSwitchMode = 'merge' | 'replace';
let pendingSwitch: { uid: string; wasOnboardingDone: boolean } | null = null;
const switchListeners = new Set<(p: { uid: string } | null) => void>();
export function pendingAccountSwitch(): { uid: string } | null {
  return pendingSwitch ? { uid: pendingSwitch.uid } : null;
}
export function onAccountSwitch(fn: (p: { uid: string } | null) => void): () => void {
  switchListeners.add(fn);
  return () => { switchListeners.delete(fn); };
}
function notifySwitch(): void {
  const p = pendingAccountSwitch();
  for (const fn of switchListeners) { try { fn(p); } catch { /* a listener must never break the auth path */ } }
}

/** What a sign-in means for this phone: the latched uid is the one whose
 *  cloud copy was last restored here. Pure (cloudBackupDecision.test). */
export function restoreDecision(latchedUid: string | null | undefined, uid: string): 'upload' | 'first' | 'switch' {
  if (latchedUid === uid) return 'upload';
  return latchedUid ? 'switch' : 'first';
}
let lastBackupAt = 0;
let backupInFlightPromise: Promise<void> | null = null;
let pendingRemount = false;
let remountHandler: (() => void) | null = null;

export function cloudBackupAvailable(): boolean {
  return !!fsMod;
}

// App.tsx registers the provider-tree remount here (bumps the tree's key).
export function setAppRemountHandler(fn: () => void): void {
  remountHandler = fn;
}

// Immediately remount the provider tree so every context re-hydrates cleanly
// from AsyncStorage (e.g. after in-app account deletion wipes local data).
export function triggerAppRemount(): void {
  remountHandler?.();
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('CLOUD_BACKUP_TIMEOUT')), ms)),
  ]);
}

async function userDoc(uid: string) {
  const db = await getConfiguredFirestore();
  return fsMod.doc(db, 'users', uid);
}

async function collectLocal(): Promise<Snapshot> {
  const pairs = await AsyncStorage.multiGet(BACKUP_KEYS);
  const snap: Snapshot = {};
  for (const [k, v] of pairs) if (v != null) snap[k] = v;
  return snap;
}

// Upload the current local snapshot. Throttled unless `force`. Fire-and-forget
// safe — never throws.
export async function backupNow(force = false): Promise<void> {
  // Pinned for the whole upload (review 2026-09-25): the carry read below is
  // a network round trip, and the auth user can change underneath it — the
  // sign-out flush lets Firebase sign out after 3 s, and a sign-in as someone
  // else inside that window would otherwise send THIS user's snapshot to the
  // new account's document. Every Firestore call uses `uid`, and the write is
  // skipped when the user changed or a switch got parked meanwhile.
  if (backupInFlightPromise) {
    if (!force) return;
    try { await backupInFlightPromise; } catch {}
  }
  const uid = currentUid;
  if (!fsMod || !uid || pendingSwitch) return;
  const now = Date.now();
  if (!force && now - lastBackupAt < MIN_BACKUP_INTERVAL_MS) return;
  const run = (async () => {
    try {
      // Never another account's data: the latch is re-read here (not only in
      // the auth handler) so a backgrounding that races the sign-in's own
      // storage read cannot upload what is still the previous user's progress.
      const latched = await AsyncStorage.getItem(RESTORED_UID_KEY);
      if (latched && latched !== uid) return;
      const snap = await collectLocal();
      let carried: Snapshot = {};
      try {
        // 5 s, not 20: a slow read must not eat the sign-out flush — the plain
        // upload is the fallback, exactly as before this read existed.
        const ref = await userDoc(uid);
        const d: any = await withTimeout(fsMod.getDoc(ref), 5000);
        const exists = typeof d.exists === 'function' ? d.exists() : !!d.exists;
        if (exists) {
          const remote = JSON.parse(d.data()?.payload ?? '{}') as Snapshot;
          const known = new Set(BACKUP_KEYS);
          for (const [k, v] of Object.entries(remote)) if (!known.has(k) && typeof v === 'string') carried[k] = v;
        }
      } catch { carried = {}; }
      const payload = JSON.stringify({ ...carried, ...snap });
      const bytes = utf8Length(payload);
      if (bytes > PAYLOAD_WARN_BYTES && !payloadWarned) {
        payloadWarned = true;
        recordError(new Error(`cloud backup payload ${bytes} bytes`), 'cloud_backup_size');
      }
      if (currentUid !== uid || pendingSwitch) return;
      const writeRef = await userDoc(uid);
      await withTimeout(
        fsMod.setDoc(writeRef, {
          schema: SCHEMA,
          updatedAt: fsMod.serverTimestamp(),
          payload,
        }),
        20000,
      );
      lastBackupAt = Date.now();
    } catch { /* offline / rules not set yet — next trigger retries */ }
  })();
  backupInFlightPromise = run;
  try {
    await run;
  } finally {
    if (backupInFlightPromise === run) backupInFlightPromise = null;
  }
}

// Download + merge + apply. Returns true when anything on-device changed
// (i.e. the UI needs a re-hydration). Only marks the uid restored on success,
// so an offline failure retries on the next launch/sign-in.
async function restoreAndMerge(uid: string, wasOnboardingDone: boolean): Promise<void> {
  const snapDoc: any = await withTimeout(fsMod.getDoc(await userDoc(uid)), 20000);
  const exists = typeof snapDoc.exists === 'function' ? snapDoc.exists() : !!snapDoc.exists;
  const remote: Snapshot = exists ? (JSON.parse(snapDoc.data()?.payload ?? '{}') as Snapshot) : {};
  const local = await collectLocal();
  const { merged, changedKeys } = mergeSnapshots(local, remote);
  if (changedKeys.length) {
    clearDeferredWrites();
    await AsyncStorage.multiSet(changedKeys.map(k => [k, merged[k]] as [string, string]));
  }
  await AsyncStorage.setItem(RESTORED_UID_KEY, uid);

  if (changedKeys.length) {
    if (changedKeys.includes('overlayCards:enabled:v1')) resetOverlayCardsCache();
    if (changedKeys.includes('journey:v1')) resetJourneyCache();
    if (changedKeys.includes('notif:sound:v1')) resetNotificationSoundCache();
    requestRemount(wasOnboardingDone);
  }
  void backupNow(true);
}

// The other answer to an account switch: this phone takes the new account's
// own copy and nothing else. Every backed-up key becomes the remote value or
// is removed — except the device's onboarding-done flag, which is about THIS
// phone, not an account (re-running onboarding for a sign-in would be wrong).
// Same remount-before-upload rule as the merge.
const KEEP_ON_REPLACE = new Set(['onboarding:done:v1']);
async function restoreReplace(uid: string, wasOnboardingDone: boolean): Promise<void> {
  const snapDoc: any = await withTimeout(fsMod.getDoc(await userDoc(uid)), 20000);
  const exists = typeof snapDoc.exists === 'function' ? snapDoc.exists() : !!snapDoc.exists;
  const remote: Snapshot = exists ? (JSON.parse(snapDoc.data()?.payload ?? '{}') as Snapshot) : {};
  const local = await collectLocal();
  const toSet = BACKUP_KEYS.filter(k => typeof remote[k] === 'string' && remote[k] !== local[k]).map(k => [k, remote[k]] as [string, string]);
  const toRemove = BACKUP_KEYS.filter(k => typeof remote[k] !== 'string' && local[k] != null && !KEEP_ON_REPLACE.has(k));
  clearDeferredWrites();
  const extraGraceKeys = await AsyncStorage.getAllKeys()
    .then(keys => keys.filter(k => k.startsWith('graceWalk:v1:')))
    .catch(() => [] as string[]);
  const extraTransient = ['quiz:session:v1', 'bible:parallel-preview:v1', ...extraGraceKeys];
  if (toSet.length) await AsyncStorage.multiSet(toSet);
  const allRemovals = Array.from(new Set([...toRemove, ...extraTransient]));
  if (allRemovals.length) await AsyncStorage.multiRemove(allRemovals);
  // Reset module-level caches BEFORE remounting the provider tree, otherwise
  // JS module singletons outlive `treeEpoch++` and leak Account A's milestones
  // or preferences into Account B's session and cloud backup.
  resetJourneyCache();
  resetOverlayCardsCache();
  resetCommentLikesCache();
  resetNotificationSoundCache();
  await AsyncStorage.setItem(RESTORED_UID_KEY, uid);
  requestRemount(wasOnboardingDone);
  void backupNow(true);
}

/** Her answer to the parked switch. Resolves false when the cloud copy could
 *  not be reached (offline) — the switch stays parked and the next auth
 *  replay (every launch) asks again. */
export async function resolveAccountSwitch(mode: AccountSwitchMode): Promise<boolean> {
  const p = pendingSwitch;
  if (!p || p.uid !== currentUid) { pendingSwitch = null; notifySwitch(); return true; }
  try {
    if (mode === 'merge') await restoreAndMerge(p.uid, p.wasOnboardingDone);
    else await restoreReplace(p.uid, p.wasOnboardingDone);
  } catch {
    return false;
  }
  logEvent('cloud_restore_switch_resolved', { mode });
  pendingSwitch = null;
  notifySwitch();
  return true;
}

// Remount immediately when the app is past onboarding; otherwise hold it until
// OnboardingFlow.finishAll → flushPendingRemount(), so the user is never thrown
// out of a flow she's mid-way through. `wasOnboardingDone` is the flag as it
// stood BEFORE the restore (the restored flag says nothing about this session).
function requestRemount(wasOnboardingDone: boolean): void {
  if (wasOnboardingDone) remountHandler?.();
  else pendingRemount = true;
}

// Called by OnboardingFlow.finishAll after onboarding state is persisted.
export async function flushPendingRemount(): Promise<void> {
  if (!pendingRemount) return;
  pendingRemount = false;
  // finishAll just completed onboarding. AsyncStorage requests are FIFO, so
  // awaiting this write guarantees finish()'s own done-flag + answers writes
  // (queued earlier) have landed before the tree re-hydrates — the remount can
  // never bounce the user back into onboarding.
  try { await AsyncStorage.setItem('onboarding:done:v1', '1'); } catch {}
  remountHandler?.();
}

// Remove the user's cloud copy (account deletion). Must run BEFORE the Firebase
// auth user is deleted — the security rules require an authenticated uid.
export async function deleteCloudBackup(): Promise<void> {
  if (!fsMod || !currentUid) return;
  try { await withTimeout(fsMod.deleteDoc(await userDoc(currentUid)), 20000); } catch { /* best effort */ }
  try { await AsyncStorage.removeItem(RESTORED_UID_KEY); } catch {}
}

// Wire auth + AppState. Called once from App launch; safe to call again (e.g.
// if a future refactor moves it into a remounting component).
export function initCloudBackup(): void {
  if (initialized || !fsMod) return;
  initialized = true;

  onAuthChanged(async (user) => {
    currentUid = user?.uid ?? null;
    if (!currentUid) { if (pendingSwitch) { pendingSwitch = null; notifySwitch(); } return; }
    try {
      const restoredUid = await AsyncStorage.getItem(RESTORED_UID_KEY);
      const decision = restoreDecision(restoredUid, currentUid);
      if (decision === 'upload') { backupNow(); return; }
      const wasOnboardingDone = (await AsyncStorage.getItem('onboarding:done:v1')) === '1';
      if (decision === 'switch') {
        // An install that already restored uid A is now signed in as B. She
        // decides (owner 2026-09-24): AccountSwitchHost asks whether this
        // phone's progress joins B or B starts from B's own copy — nothing
        // merges or uploads until she answers (AuthContext.signOut uploaded
        // A's last session to A's document first, so either answer starts
        // from a complete copy).
        logEvent('cloud_restore_switch', {});
        pendingSwitch = { uid: currentUid, wasOnboardingDone };
        notifySwitch();
        return;
      }
      await restoreAndMerge(currentUid, wasOnboardingDone);
    } catch { /* offline — retry next auth event / launch */ }
  });

  // Session-end snapshot: 'background' on iOS (never 'inactive', which fires
  // 50-500ms earlier on every lock/Control Center swipe and races iOS file-lock
  // suspension inside Firestore's LevelDbTransaction::Commit — Crashlytics 62d5042b).
  AppState.addEventListener('change', (s) => {
    if (s === 'background' || (Platform.OS !== 'ios' && s === 'inactive')) backupNow();
  });
}
