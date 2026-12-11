import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { downloadFullTranslation, getDownloadState, fetchTranslationIndex, fetchChapter } from '../services/bibleService';
import { useUILanguage } from './UILanguageContext';
import { detectDeviceLanguage } from '../i18n/detectDeviceLanguage';
import { EDITIONS, defaultEditionFor, isEditionId, type Edition, type EditionId, type LanguageCode } from '../constants/editions';

// Since 2026-09-14 a "translation" is an EDITION (constants/editions.ts): one
// language can carry several texts (KJV or the Berean Standard Bible for
// English, three Spanish texts, two Portuguese). `current.code` is still the
// language — every consumer keyed by tongue keeps working — and `current.id`
// is the edition, which is what the chapter cache and the CDN path key on.
export type { LanguageCode, EditionId };
export type Translation = Edition;
export const TRANSLATIONS: readonly Translation[] = EDITIONS;

// A translation being downloaded in the background that will become `current`
// the moment its full download completes (auto-swap). Drives the progress row
// in the Language sheet and the "still downloading" notice in the reader.
export interface PendingDownload {
  id: EditionId;
  fetched: number;
  total: number;
  paused: boolean;        // true → stopped by the user (or a network error); resumable
}

interface TranslationsState {
  current: Translation;
  pending: PendingDownload | null;
  // Smart switch. If `id` is fully downloaded → swaps immediately. Otherwise
  // keeps the current translation on screen, downloads `id` in the
  // background, and auto-swaps when it completes. Re-selecting the active
  // edition cancels any in-flight switch.
  setTranslation: (id: EditionId) => void;
  // The user picked an edition in the Bible-versions sheet: remembered per
  // language, so switching the UI language later lands on her choice again.
  chooseEdition: (id: EditionId) => void;
  // Which edition a language opens with: her remembered pick, else the one
  // already on screen if it is that language, else the language's default
  // (the modern text where one exists — constants/editions.ts).
  editionForLanguage: (code: LanguageCode) => EditionId;
  // Pause / resume the in-flight background download (e.g. to avoid burning
  // mobile data). Resume continues from where it left off (downloads are
  // idempotent — already-cached chapters are skipped).
  pauseDownload: () => void;
  resumeDownload: () => void;
}

const TranslationsContext = createContext<TranslationsState | null>(null);

// Default Bible translation follows the device language (shared Intl-first
// detector — the old NativeModules copy here defaulted everyone to KJV under
// the new architecture). A persisted choice overrides on hydrate.

// Last committed edition id, persisted so the Bible stays in lockstep with
// the chosen UI language across app launches. Values written before editions
// existed are language codes — which are exactly the classic editions' ids,
// so an existing reader keeps the text she had; only a fresh install lands on
// a language's modern default.
const CURRENT_KEY = 'bible:current-translation:v1';
// Her edition pick per language ({ es: 'es-bes', … }); read alongside.
const PREF_KEY = 'bible:edition-by-lang:v1';
// Mirror of BibleScreen's last-read pointer — lets a language switch prime the
// exact chapter the user is on before swapping, so the reader updates in
// seconds instead of after the whole (~1,189-chapter) Bible downloads.
const LAST_READ_KEY = 'bible:last-read';
const DEFAULT_READ = { bookSlug: 'genesis', chapter: 1 };

async function getPriorityChapter(): Promise<{ bookSlug: string; chapter: number }> {
  try {
    const raw = await AsyncStorage.getItem(LAST_READ_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      if (v && typeof v.bookSlug === 'string' && typeof v.chapter === 'number') {
        return { bookSlug: v.bookSlug, chapter: v.chapter };
      }
    }
  } catch { /* fall through to default */ }
  return DEFAULT_READ;
}

export function TranslationsProvider({ children }: { children: React.ReactNode }) {
  const [id, setId] = useState<EditionId>(() => defaultEditionFor(detectDeviceLanguage()));
  const [pending, setPending] = useState<PendingDownload | null>(null);
  const pendingRef = useRef<EditionId | null>(null);
  const prefsRef = useRef<Partial<Record<LanguageCode, EditionId>>>({});
  // Both persisted keys read — the UI-language coupling below must not run
  // before this, or it would march an existing reader off her stored edition
  // onto the language default.
  const [hydrated, setHydrated] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // Abort any in-flight translation download when this provider goes away. It
  // only goes away on the cloud-restore remount (treeEpoch in App.tsx), and
  // without this the dying provider keeps downloading, keeps calling setPending
  // on a dead instance, and the fresh provider immediately starts the SAME
  // download again — two writers racing for one chapter cache, on her data plan.
  useEffect(() => () => { abortRef.current?.abort(); abortRef.current = null; }, []);
  // Monotonic switch token — guards against a rapid second switch whose
  // async download-state lookup resolves out of order with the first.
  const seqRef = useRef(0);
  // Editions confirmed 100% downloaded on disk during this session. Allows
  // `setTranslation(current.id)` on first launch or after an interrupted
  // download to verify `getDownloadState` and finish caching offline chapters.
  const verifiedCompleteRef = useRef<Set<EditionId>>(new Set());
  // True while the user has paused the background download — stops progress
  // callbacks from un-pausing the UI and tells runFullDownload not to clear.
  const pausedRef = useRef(false);

  // Hydrate the last committed edition (overrides the system-detected default
  // if the user has switched before) and her per-language picks.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [stored, prefs] = await Promise.all([AsyncStorage.getItem(CURRENT_KEY), AsyncStorage.getItem(PREF_KEY)]);
        if (cancelled) return;
        if (isEditionId(stored)) setId(stored);
        if (prefs) {
          const parsed = JSON.parse(prefs) as Record<string, unknown>;
          const clean: Partial<Record<LanguageCode, EditionId>> = {};
          for (const [k, v] of Object.entries(parsed)) if (isEditionId(v)) clean[k as LanguageCode] = v;
          prefsRef.current = clean;
        }
      } catch { /* fall back to system-detected default */ }
      if (!cancelled) setHydrated(true);
    })();
    return () => { cancelled = true; };
  }, []);

  // Swap the active edition + persist it. Does NOT touch the background
  // download — that's tracked separately via `pending`.
  const applyCode = useCallback((target: EditionId) => {
    setId(target);
    AsyncStorage.setItem(CURRENT_KEY, target).catch(() => {});
  }, []);

  // Run (or resume) the full background download for `target`. Idempotent —
  // downloadFullTranslation skips already-cached chapters, so resuming just
  // picks up where a pause/abort left off. On completion `pending` clears; if
  // it stops short (user pause or network error) it's left in a resumable
  // `paused` state.
  const runFullDownload = useCallback((target: EditionId, source: string, seq: number) => {
    pausedRef.current = false;
    const ctl = new AbortController();
    abortRef.current = ctl;
    (async () => {
      try {
        await downloadFullTranslation(target, source, (fetched, total) => {
          if (seqRef.current === seq && pendingRef.current === target && !pausedRef.current) {
            setPending({ id: target, fetched, total, paused: false });
          }
        }, ctl.signal);
      } catch { /* aborted or network failure — handled below */ }
      if (seqRef.current !== seq || pendingRef.current !== target) return;
      const st = await getDownloadState(target);
      if (st.status === 'complete') {
        verifiedCompleteRef.current.add(target);
        pendingRef.current = null;
        setPending(null);
      } else {
        // Paused by the user or stopped by a network error → resumable.
        setPending({ id: target, fetched: st.fetched || 0, total: st.total || 0, paused: true });
      }
    })();
  }, []);

  const setTranslation = useCallback((target: EditionId) => {
    const tr = TRANSLATIONS.find(t => t.id === target);
    if (!tr) return;
    if (pendingRef.current === target) return;            // a switch to this is already running
    const seq = ++seqRef.current;                         // invalidate any older in-flight switch
    abortRef.current?.abort();                            // cancel a prior background download
    abortRef.current = null;
    pausedRef.current = false;
    if (target === id && verifiedCompleteRef.current.has(target)) { // already active & verified complete
      pendingRef.current = null;
      setPending(null);
      return;
    }
    // Mark the switch as in-flight immediately (drives the reader's "loading"
    // notice + the Language-sheet progress) and keep the CURRENT translation on
    // screen until the priority chapter is ready.
    pendingRef.current = target;
    setPending({ id: target, fetched: 0, total: 0, paused: false });

    (async () => {
      const st = await getDownloadState(target);
      if (seqRef.current !== seq) return;                 // superseded
      if (st.status === 'complete') {                     // fully cached → instant swap, no download
        verifiedCompleteRef.current.add(target);
        pendingRef.current = null;
        setPending(null);
        applyCode(target);
        return;
      }
      setPending({ id: target, fetched: st.fetched || 0, total: st.total || 0, paused: false });

      // 1) Prime just the chapter the user is reading (+ the index) so the
      //    swap lands in seconds rather than after the whole Bible.
      try {
        const pos = await getPriorityChapter();
        await fetchTranslationIndex(target, tr.source);
        await fetchChapter(target, tr.source, pos.bookSlug, pos.chapter);
      } catch { /* priming failed → swap anyway; the reader fetches on demand */ }
      if (seqRef.current !== seq) return;

      // 2) Swap now. current.id === pending.id from here, so the reader's
      //    "still loading" notice stops; the reader shows the primed chapter.
      applyCode(target);

      // 3) Download the rest in the background for offline use.
      runFullDownload(target, tr.source, seq);
    })();
  }, [id, applyCode, runFullDownload]);

  const pauseDownload = useCallback(() => {
    pausedRef.current = true;
    abortRef.current?.abort();
    abortRef.current = null;
    setPending(p => (p ? { ...p, paused: true } : null));
  }, []);

  const resumeDownload = useCallback(() => {
    const target = pendingRef.current;
    if (!target) return;
    const tr = TRANSLATIONS.find(t => t.id === target);
    if (!tr) return;
    setPending(p => (p ? { ...p, paused: false } : null));
    runFullDownload(target, tr.source, seqRef.current);
  }, [runFullDownload]);

  // Auto-resume a PAUSED download the moment the device returns to Wi-Fi — so a
  // download the user stopped to save mobile data picks itself back up for free.
  // Only resumes when paused (we never auto-pause an active download). Guarded:
  // expo-network is a native module; if it isn't compiled into the running
  // build (e.g. a dev client built before it was added), this silently no-ops
  // and the manual pause/resume buttons still work. Activates after the next
  // native rebuild.
  useEffect(() => {
    let sub: { remove?: () => void } | undefined;
    try {
      // CRITICAL: check the native module with requireOptionalNativeModule
      // (returns null, never throws) BEFORE touching expo-network. expo-network's
      // entry does `requireNativeModule('ExpoNetwork')` at module top level,
      // which throws a FATAL (uncatchable by a normal try around require) when
      // the native side isn't in the running build — e.g. a dev client built
      // before expo-network was added. Gating here means we never load it in
      // that case → no crash. Auto-resume activates after the next native build.
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const core = require('expo-modules-core');
      if (typeof core.requireOptionalNativeModule !== 'function'
          || !core.requireOptionalNativeModule('ExpoNetwork')) {
        return;
      }
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const Network = require('expo-network');
      sub = Network.addNetworkStateListener((state: { type?: string }) => {
        if (state?.type === Network.NetworkStateType?.WIFI && pendingRef.current && pausedRef.current) {
          resumeDownload();
        }
      });
    } catch { /* never crash on the network listener */ }
    return () => { try { sub?.remove?.(); } catch {} };
  }, [resumeDownload]);

  // Bible follows the UI language. Whenever the chosen UI language settles
  // (including after cold-start hydration), make the Bible track it — commits
  // instantly if that translation is already cached, otherwise (re)starts the
  // background download + auto-swap. This is what couples the two (a zh reader
  // never ends up on an English Bible) AND what resumes a download that an app
  // quit interrupted mid-way. setTranslation no-ops when already on target.
  const editionForLanguage = useCallback((code: LanguageCode): EditionId => {
    const pref = prefsRef.current[code];
    if (pref) return pref;
    const cur = TRANSLATIONS.find(t => t.id === id);
    return cur && cur.code === code ? cur.id : defaultEditionFor(code);
  }, [id]);

  const chooseEdition = useCallback((target: EditionId) => {
    const tr = TRANSLATIONS.find(t => t.id === target);
    if (!tr) return;
    // The ref first — the coupling effect below re-runs on the swap and must
    // already see this pick, or it would bounce her back to the old one.
    prefsRef.current = { ...prefsRef.current, [tr.code]: target };
    AsyncStorage.setItem(PREF_KEY, JSON.stringify(prefsRef.current)).catch(() => {});
    setTranslation(target);
  }, [setTranslation]);

  const { lang: uiLang, hydrated: uiHydrated } = useUILanguage();
  useEffect(() => {
    if (uiHydrated && hydrated) setTranslation(editionForLanguage(uiLang));
  }, [uiHydrated, hydrated, uiLang, setTranslation, editionForLanguage]);

  // (The old first-launch prefetch lived here; the UI-language coupling effect
  // above now downloads the active language's Bible on first launch too, so a
  // separate prefetch would just double-fetch the same chapters.)

  const value = useMemo<TranslationsState>(() => ({
    current: TRANSLATIONS.find(t => t.id === id) || TRANSLATIONS[0],
    pending,
    setTranslation,
    chooseEdition,
    editionForLanguage,
    pauseDownload,
    resumeDownload,
  }), [id, pending, setTranslation, chooseEdition, editionForLanguage, pauseDownload, resumeDownload]);

  return <TranslationsContext.Provider value={value}>{children}</TranslationsContext.Provider>;
}

export function useTranslation() {
  const ctx = useContext(TranslationsContext);
  if (!ctx) throw new Error('useTranslation must be used inside TranslationsProvider');
  return ctx;
}
