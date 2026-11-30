import {
  EMPTY_PREMIUM,
  PREMIUM_GRACE_PER_MONTH,
  TASTE_DURATION_MS,
  TASTE_REQUIRED_STREAK,
  applyClaimTastePass,
  applyUseGraceRestore,
  canClaimTastePass,
  hasPremiumAccess,
  isTastePassActive,
  markTasteExpiredPromptDone,
  remainingGraceRestores,
  sanitizePremiumState,
  shouldShowTasteExpiredPrompt,
  tastePassRemainingMs,
} from '../src/services/premium';

describe('premium entitlement & Taste Pass state machine', () => {
  const T0 = Date.UTC(2026, 10, 15, 10, 0, 0);

  test('only allows claiming 24h Taste Pass once at 7+ day streak when unpaid', () => {
    expect(canClaimTastePass(EMPTY_PREMIUM, TASTE_REQUIRED_STREAK - 1, false, T0)).toBe(false);
    expect(canClaimTastePass(EMPTY_PREMIUM, TASTE_REQUIRED_STREAK, true, T0)).toBe(false);
    expect(canClaimTastePass(EMPTY_PREMIUM, TASTE_REQUIRED_STREAK, false, T0)).toBe(true);

    const claimed = applyClaimTastePass(EMPTY_PREMIUM, T0);
    expect(isTastePassActive(claimed, T0 + 1000)).toBe(true);
    expect(tastePassRemainingMs(claimed, T0 + 3_600_000)).toBe(TASTE_DURATION_MS - 3_600_000);
    expect(hasPremiumAccess(false, claimed, T0 + 1000)).toBe(true);
    expect(canClaimTastePass(claimed, 30, false, T0 + TASTE_DURATION_MS + 1000)).toBe(false);
  });

  test('triggers post-expiry prompt once after 24h ends for unpaid users only', () => {
    const claimed = applyClaimTastePass(EMPTY_PREMIUM, T0);
    expect(shouldShowTasteExpiredPrompt(claimed, false, T0 + TASTE_DURATION_MS - 1)).toBe(false);
    expect(shouldShowTasteExpiredPrompt(claimed, false, T0 + TASTE_DURATION_MS)).toBe(true);
    expect(shouldShowTasteExpiredPrompt(claimed, true, T0 + TASTE_DURATION_MS)).toBe(false);

    const acked = markTasteExpiredPromptDone(claimed);
    expect(shouldShowTasteExpiredPrompt(acked, false, T0 + TASTE_DURATION_MS + 5000)).toBe(false);
    expect(hasPremiumAccess(false, claimed, T0 + TASTE_DURATION_MS)).toBe(false);
    expect(hasPremiumAccess(true, claimed, T0 + TASTE_DURATION_MS)).toBe(true);
  });

  test('tracks monthly Grace Reconnect quota and rolls over on new month', () => {
    expect(remainingGraceRestores(EMPTY_PREMIUM, false, T0)).toBe(0);
    expect(remainingGraceRestores(EMPTY_PREMIUM, true, T0)).toBe(PREMIUM_GRACE_PER_MONTH);

    const after1 = applyUseGraceRestore(EMPTY_PREMIUM, T0);
    expect(remainingGraceRestores(after1, true, T0)).toBe(1);
    const after2 = applyUseGraceRestore(after1, T0);
    expect(remainingGraceRestores(after2, true, T0)).toBe(0);

    // Next calendar month resets quota cleanly.
    const nextMonth = Date.UTC(2026, 11, 2, 10, 0, 0);
    expect(remainingGraceRestores(after2, true, nextMonth)).toBe(PREMIUM_GRACE_PER_MONTH);
  });

  test('sanitizePremiumState handles malformed storage gracefully', () => {
    expect(sanitizePremiumState(null)).toEqual(EMPTY_PREMIUM);
    expect(sanitizePremiumState({ tasteClaimedAt: -5, graceUsedCount: -2 })).toEqual(EMPTY_PREMIUM);
  });
});
