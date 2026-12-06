import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  areAdsRemoved,
  setTempAdFreeUntil,
  subscribeAdsRemoved,
} from '../services/ads';
import {
  EMPTY_PREMIUM,
  applyClaimTastePass,
  applyUseGraceRestore,
  canClaimTastePass,
  hasPremiumAccess,
  isTastePassActive,
  loadPremiumState,
  markTasteExpiredPromptDone,
  remainingGraceRestores,
  savePremiumState,
  shouldShowTasteExpiredPrompt,
  tastePassRemainingMs,
  type PremiumPersisted,
} from '../services/premium';
import { usePrayer } from './PrayerContext';
import { logEvent } from '../services/firebase';

export type PaywallSource =
  | 'profile'
  | 'parallel'
  | 'night'
  | 'affirmations'
  | 'grace'
  | 'taste_expired'
  | 'ad_prompt';

interface PremiumContextValue {
  /** True only when the user holds a paid IAP subscription or lifetime unlock. */
  isPaid: boolean;
  /** True when EITHER paid OR an active 24h Taste of Premium pass is running. */
  hasPremium: boolean;
  /** True while the earned 24h Taste of Premium pass is active. */
  tasteActive: boolean;
  /** Remaining ms on an active Taste pass (0 if inactive). */
  tasteRemainingMs: number;
  /** True when a free user reached a 7-day streak and can claim their 24h pass. */
  canClaimTaste: boolean;
  /** True once the 24h Taste pass expired and the gentle upgrade prompt is pending. */
  tasteExpiredUnseen: boolean;
  /** Remaining instant Grace Reconnects this calendar month (Premium only). */
  graceRestoresLeft: number;
  claimTastePass: () => Promise<boolean>;
  dismissTasteExpired: () => void;
  consumeGraceRestore: () => boolean;
}

const Ctx = createContext<PremiumContextValue | null>(null);

export function PremiumProvider({ children }: { children: React.ReactNode }) {
  const { currentStreak, maxStreak } = usePrayer();
  const [isPaid, setIsPaid] = useState<boolean>(() => areAdsRemoved());
  const [state, setState] = useState<PremiumPersisted>(EMPTY_PREMIUM);
  const stateRef = useRef<PremiumPersisted>(EMPTY_PREMIUM);
  stateRef.current = state;
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);
  readyRef.current = ready;
  const [now, setNow] = useState<number>(() => Date.now());

  // Hydrate persisted taste-pass & grace quota state once on mount (retries
  // transient storage errors so a failed read never flashes canClaimTaste or
  // overwrites tasteClaimedAt with EMPTY_PREMIUM).
  useEffect(() => {
    let live = true;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const load = async (attempt: number): Promise<void> => {
      let loaded: PremiumPersisted;
      try { loaded = await loadPremiumState(); } catch {
        if (live && attempt < 2) retry = setTimeout(() => { void load(attempt + 1); }, 1500);
        return;
      }
      if (!live) return;
      stateRef.current = loaded;
      setState(loaded);
      setTempAdFreeUntil(loaded.tasteExpiresAt);
      readyRef.current = true;
      setReady(true);
    };
    void load(0);
    return () => { live = false; if (retry) clearTimeout(retry); };
  }, []);

  // Stay strictly in sync with IAP purchase/restore events from services/ads.
  useEffect(() => {
    setIsPaid(areAdsRemoved());
    return subscribeAdsRemoved(() => setIsPaid(areAdsRemoved()));
  }, []);

  // Re-evaluate expiry on foreground & once per minute while a taste pass is active.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setNow(Date.now());
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (state.tasteExpiresAt <= now) return undefined;
    const ms = Math.min(60_000, Math.max(1000, state.tasteExpiresAt - now + 250));
    const t = setTimeout(() => setNow(Date.now()), ms);
    return () => clearTimeout(t);
  }, [state.tasteExpiresAt, now]);

  const bestStreak = Math.max(currentStreak, maxStreak);
  const tasteActive = isTastePassActive(state, now);
  const hasPremium = hasPremiumAccess(isPaid, state, now);
  const canClaimTaste = ready && canClaimTastePass(state, bestStreak, isPaid, now);
  const tasteExpiredUnseen = ready && shouldShowTasteExpiredPrompt(state, isPaid, now);
  const graceRestoresLeft = ready ? remainingGraceRestores(state, hasPremium, now) : 0;

  const claimTastePass = useCallback(async (): Promise<boolean> => {
    if (!readyRef.current) return false;
    const ts = Date.now();
    const cur = stateRef.current;
    if (!canClaimTastePass(cur, bestStreak, isPaid, ts)) return false;
    const next = applyClaimTastePass(cur, ts);
    stateRef.current = next;
    setState(next);
    setNow(ts);
    setTempAdFreeUntil(next.tasteExpiresAt);
    await savePremiumState(next);
    logEvent('premium_taste_claimed', { streak: bestStreak });
    return true;
  }, [bestStreak, isPaid]);

  const dismissTasteExpired = useCallback(() => {
    if (!readyRef.current) return;
    setState((prev) => {
      const next = markTasteExpiredPromptDone(prev);
      stateRef.current = next;
      void savePremiumState(next);
      return next;
    });
  }, []);

  const consumeGraceRestore = useCallback((): boolean => {
    if (!readyRef.current) return false;
    const ts = Date.now();
    const cur = stateRef.current;
    const premiumNow = hasPremiumAccess(isPaid, cur, ts);
    if (remainingGraceRestores(cur, premiumNow, ts) <= 0) return false;
    const next = applyUseGraceRestore(cur, ts);
    stateRef.current = next;
    setState(next);
    void savePremiumState(next);
    logEvent('grace_reconnect_used', { kind: 'premium_instant' });
    return true;
  }, [isPaid]);

  const value = useMemo<PremiumContextValue>(() => ({
    isPaid,
    hasPremium,
    tasteActive,
    tasteRemainingMs: tastePassRemainingMs(state, now),
    canClaimTaste,
    tasteExpiredUnseen,
    graceRestoresLeft,
    claimTastePass,
    dismissTasteExpired,
    consumeGraceRestore,
  }), [
    isPaid, hasPremium, tasteActive, state, now,
    canClaimTaste, tasteExpiredUnseen, graceRestoresLeft,
    claimTastePass, dismissTasteExpired, consumeGraceRestore,
  ]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const FALLBACK: PremiumContextValue = {
  isPaid: false,
  hasPremium: false,
  tasteActive: false,
  tasteRemainingMs: 0,
  canClaimTaste: false,
  tasteExpiredUnseen: false,
  graceRestoresLeft: 0,
  claimTastePass: async () => false,
  dismissTasteExpired: () => {},
  consumeGraceRestore: () => false,
};

export function usePremium(): PremiumContextValue {
  return useContext(Ctx) ?? FALLBACK;
}
