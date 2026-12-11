import React, { useEffect, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, ActivityIndicator,
  Modal, Image, Dimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import Animated, {
  FadeInRight, Easing, useSharedValue, useAnimatedStyle, withTiming, runOnJS,
} from 'react-native-reanimated';
import { safeEntering } from '../utils/safeEntering';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { ROSE, ROSE_WASH, LAV, TXT, TXTSUB, P, FONTS, BTN_RADIUS, CARD_RADIUS, INK_06 } from '../constants/theme';
import Logo from '../components/shared/Logo';
import type { RootStackScreenProps } from '../navigation/types';
import { useT } from '../i18n/useT';
import { initIap, fetchPrices, purchasePlan, restorePurchases, lastPurchaseError } from '../services/iap';
import { fallbackPricesForRegion } from '../services/iapDisplay';
import { deviceRegion } from '../services/deviceRegion';
import { usePremium } from '../state/PremiumContext';
import { useSheetSurface } from '../state/promptSurface';

// The store's reason, appended as a technical token after the translated body
// ("…try again in a moment. (item-unavailable)") — what support needs to hear.
const withStoreCode = (body: string): string => { const c = lastPurchaseError(); return c ? `${body} (${c})` : body; };
import { logEvent } from '../services/firebase';

// Same gift art the onboarding trial sheet uses.
const GIFT_BOX = require('../../assets/paywall/gift-box.png');
const REWARD_GIFT_CLAY = require('../../assets/reward-gift.png');
const TRIAL_SHEET_H = Math.round(Dimensions.get('window').height * 0.56);

type PlanId = 'lifetime' | 'annual' | 'monthly';

interface Plan {
  id: PlanId;
  label: string;
  priceLine: string;
  bestValue?: boolean;
  hint?: string;
}

// Real prices come from the StoreKit / Play Billing product IDs. These are
// just display strings until the IAP layer is wired up. Prices are
// region-fixed (NT$) for now — they'll come from the store metadata once
// IAP is wired, with no need for ad-hoc translation.
//
// `labelKey` / `hintKey` are i18n keys consumed at render time so the
// plan tier renders in the active UI language.
type PlanRow = {
  id: PlanId;
  labelKey: string;
  priceKey: string;
  hintKey?: string;
  bestValue?: boolean;
  pct?: number; // for annual.hint {pct} substitution
};
const PLANS: PlanRow[] = [
  { id: 'lifetime', labelKey: 'paywall.plan.lifetime', priceKey: 'paywall.plan.lifetime.priceLine', hintKey: 'paywall.plan.lifetime.hint', bestValue: true },
  { id: 'annual',   labelKey: 'paywall.plan.annual',   priceKey: 'paywall.plan.annual.priceLine',   hintKey: 'paywall.plan.annual.hint',   pct: 58 },
  { id: 'monthly',  labelKey: 'paywall.plan.monthly',  priceKey: 'paywall.plan.monthly.priceLine' },
];

// Region-appropriate fallback display prices, only shown until (or if) the
// store answers with real localized prices via fetchPrices().
const getFallbackPrices = () => fallbackPricesForRegion(deviceRegion());

export default function RemoveAdsScreen({ navigation, route }: RootStackScreenProps<'RemoveAds'>) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { tasteActive, tasteRemainingMs, canClaimTaste, claimTastePass } = usePremium();
  const source = route.params?.source ?? (route.params?.proactive ? 'ad_prompt' : 'profile');
  const [selected, setSelected] = useState<PlanId>(source === 'night' || source === 'parallel' ? 'annual' : 'lifetime');
  const [prices, setPrices] = useState<Record<PlanId, string>>(getFallbackPrices);
  const [busy, setBusy] = useState(false);

  const sourceHintKey =
    source === 'night' ? 'paywall.context.night'
    : source === 'parallel' ? 'paywall.context.parallel'
    : source === 'grace' ? 'paywall.context.grace'
    : source === 'taste_expired' ? 'paywall.context.tasteExpired'
    : null;
  const tasteHoursLeft = Math.max(1, Math.ceil(tasteRemainingMs / 3_600_000));

  const onClaimTaste = async () => {
    const ok = await claimTastePass();
    if (ok) {
      Alert.alert(
        t('paywall.taste.claimedTitle'),
        t('paywall.taste.claimedBody'),
        [{ text: t('common.continue'), onPress: () => navigation.goBack() }],
      );
    }
  };

  // ── The 7-day-trial sheet, offered when the paywall is CLOSED ─────────────
  // Day one's rhythm, reproduced here (owner 2026-08-08): paywall → close →
  // one last soft pitch. It runs for BOTH ways in, the proactive post-ad prompt
  // and the Profile banner, so the manual path gets it too.
  const [showTrial, setShowTrial] = useState(false);
  useSheetSurface(showTrial);
  const closePaywall = () => {
    if (showTrial) { navigation.goBack(); return; }   // already offered → leave
    setShowTrial(true);
  };
  const declineTrial = () => { setShowTrial(false); navigation.goBack(); };
  // Slide-up + swipe-down dismiss (project rule: EVERY bottom sheet). Same
  // geometry and thresholds as the onboarding trial sheet so the two read as
  // one surface.
  // The sheet grows by the bottom inset rather than paying it out of its
  // fixed height — otherwise the CTA, the last child of a flex-end sheet, is
  // what gets pushed under the Android nav bar (review 2026-09-24).
  const trialInset = Math.max(insets.bottom, 12);
  const trialSheetH = TRIAL_SHEET_H + trialInset;
  const trialDragY = useSharedValue(trialSheetH);
  const trialClosing = useSharedValue(false);
  useEffect(() => {
    if (showTrial) {
      trialClosing.value = false;
      trialDragY.value = trialSheetH;
      trialDragY.value = withTiming(0, { duration: 420, easing: Easing.out(Easing.cubic) });
      const wd = setTimeout(() => { if (!trialClosing.value) trialDragY.value = 0; }, 800);
      return () => clearTimeout(wd);
    }
    trialClosing.value = false;
    trialDragY.value = trialSheetH;
    return undefined;
  }, [showTrial, trialDragY, trialClosing, trialSheetH]);
  const trialPan = Gesture.Pan()
    .activeOffsetY(12)
    .onUpdate((e) => {
      'worklet';
      if (e.translationY > 0) trialDragY.value = e.translationY;
    })
    .onEnd((e) => {
      'worklet';
      if (e.translationY > 120 || e.velocityY > 800) {
        trialClosing.value = true;
        trialDragY.value = withTiming(trialSheetH, { duration: 240 }, (f) => { if (f) runOnJS(declineTrial)(); });
      } else {
        trialDragY.value = withTiming(0, { duration: 220 });
      }
    });
  const trialSheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: trialDragY.value }] }));

  const onTrial = async () => {
    if (busy) return;
    setBusy(true);
    logEvent('paywall_buy_tap', { plan: 'annual', source: 'trial' });
    try {
      const outcome = await purchasePlan('annual');
      if (outcome === 'purchased') {
        setShowTrial(false);
        Alert.alert(
          t('paywall.alert.success.title'),
          t('paywall.alert.success.body'),
          [{ text: t('common.continue'), onPress: () => navigation.goBack() }],
        );
      } else if (outcome === 'pending') {
        Alert.alert(t('paywall.alert.pending.title'), t('paywall.alert.pending.body'));
      } else if (outcome === 'error' || outcome === 'unavailable') {
        Alert.alert(t('paywall.alert.error.title'), withStoreCode(t('paywall.alert.error.body')));
      }
    } finally {
      setBusy(false);
    }
  };

  // Localized store prices (StoreKit / Play Billing). initIap() is idempotent —
  // normally already connected from App launch, this is just the safety call.
  useEffect(() => {
    let alive = true;
    (async () => {
      await initIap();
      const p = await fetchPrices();
      if (alive && Object.keys(p).length) setPrices(prev => ({ ...prev, ...p }));
    })();
    return () => { alive = false; };
  }, []);

  const onSubscribe = async () => {
    if (busy) return;
    setBusy(true);
    // The paywall's own conversion step (2026-10-02): `remove_ads_prompt`
    // counted 329 users a week with nothing after it.
    logEvent('paywall_buy_tap', { plan: selected, source: 'screen' });
    try {
      const outcome = await purchasePlan(selected);
      if (outcome === 'purchased') {
        Alert.alert(
          t('paywall.alert.success.title'),
          t('paywall.alert.success.body'),
          [{ text: t('common.continue'), onPress: () => navigation.goBack() }],
        );
      } else if (outcome === 'pending') {
        Alert.alert(t('paywall.alert.pending.title'), t('paywall.alert.pending.body'));
      } else if (outcome === 'error' || outcome === 'unavailable') {
        Alert.alert(t('paywall.alert.error.title'), withStoreCode(t('paywall.alert.error.body')));
      }
      // 'cancelled' → user closed the store sheet; no alert.
    } finally {
      setBusy(false);
    }
  };

  const onRestore = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const restored = await restorePurchases();
      if (restored) {
        Alert.alert(
          t('paywall.alert.restore.done.title'),
          t('paywall.alert.restore.done.body'),
          [{ text: t('common.continue'), onPress: () => navigation.goBack() }],
        );
      } else {
        Alert.alert(t('paywall.alert.restore.none.title'), t('paywall.alert.restore.none.body'));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 6 }]}>
      <View style={styles.topRow}>
        <TouchableOpacity onPress={closePaywall} hitSlop={12} style={styles.closeBtn}>
          <Feather name="x" size={20} color={TXT} />
        </TouchableOpacity>
        <TouchableOpacity onPress={onRestore} hitSlop={10}>
          <Text style={styles.restore}>{t('common.restore')}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 130 }]}
      >
        <View style={styles.titleRow}>
          <Logo size={64} />
          <Text style={styles.title}>{t('paywall.title')}</Text>
        </View>
        {sourceHintKey && (
          <View style={styles.contextPill}>
            <Feather name="star" size={14} color={ROSE} />
            <Text style={styles.contextPillText}>{t(sourceHintKey)}</Text>
          </View>
        )}
        <Text style={styles.body}>{t('paywall.body')}</Text>

        {tasteActive && (
          <View style={styles.tasteBanner}>
            <Feather name="clock" size={16} color={LAV} />
            <Text style={styles.tasteBannerText}>{t('paywall.taste.active', { hours: tasteHoursLeft })}</Text>
          </View>
        )}

        {canClaimTaste && !tasteActive && (
          <TouchableOpacity style={styles.tasteClaimCard} activeOpacity={0.85} onPress={() => { void onClaimTaste(); }}>
            <Image source={REWARD_GIFT_CLAY} style={styles.tasteClaimImg} resizeMode="contain" />
            <View style={{ flex: 1 }}>
              <Text style={styles.tasteClaimTitle}>{t('paywall.taste.offerTitle')}</Text>
              <Text style={styles.tasteClaimSub}>{t('paywall.taste.offerSub')}</Text>
            </View>
            <Feather name="chevron-right" size={18} color={ROSE} />
          </TouchableOpacity>
        )}

        <View style={styles.featureRow}>
          <Feature label={t('paywall.feature.noAds')} />
          <Feature label={t('paywall.feature.parallel')} />
          <Feature label={t('paywall.feature.nightSanctuary')} />
          <Feature label={t('paywall.feature.future')} />
        </View>

        {selected === 'annual' && (
          <View style={styles.timelineCard}>
            <Text style={styles.timelineTitle}>{t('paywall.timeline.title')}</Text>
            <TimelineStep icon="unlock" title={t('paywall.timeline.day1.title')} sub={t('paywall.timeline.day1.sub')} />
            <TimelineStep icon="bell" title={t('paywall.timeline.day5.title')} sub={t('paywall.timeline.day5.sub')} />
            <TimelineStep icon="star" title={t('paywall.timeline.day7.title')} sub={t('paywall.timeline.day7.sub', { price: prices.annual })} isLast />
          </View>
        )}

        <View style={styles.planList}>
          {PLANS.map(p => (
            <TouchableOpacity
              key={p.id}
              activeOpacity={0.85}
              onPress={() => setSelected(p.id)}
              style={[styles.planCard, selected === p.id && styles.planCardActive]}
            >
              <View style={styles.planRadio}>
                {selected === p.id && <View style={styles.planRadioDot} />}
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.planHeaderRow}>
                  <Text style={styles.planLabel}>{t(p.labelKey)}</Text>
                  {p.bestValue && (
                    <View style={styles.badgeBest}>
                      <Text style={styles.badgeBestText}>{t('paywall.badge.bestValue')}</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.planPrice}>{t(p.priceKey, { price: prices[p.id] })}</Text>
                {p.hintKey && (
                  <Text style={styles.planHint}>{t(p.hintKey, { pct: p.pct ?? 0 })}</Text>
                )}
              </View>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.disclaimer}>{t('paywall.disclaimer')}</Text>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <TouchableOpacity onPress={onSubscribe} activeOpacity={0.85} style={[styles.cta, busy && styles.ctaBusy]} disabled={busy}>
          {busy
            ? <ActivityIndicator color="#FFFFFF" />
            : <Text style={styles.ctaText}>{t('common.continue')}</Text>}
        </TouchableOpacity>
        <View style={styles.legalRow}>
          <TouchableOpacity onPress={() => navigation.navigate('Policy', { id: 'terms' })}><Text style={styles.legal}>{t('paywall.terms')}</Text></TouchableOpacity>
          <Text style={styles.legalSep}>·</Text>
          <TouchableOpacity onPress={() => navigation.navigate('Policy', { id: 'privacy' })}><Text style={styles.legal}>{t('paywall.privacy')}</Text></TouchableOpacity>
        </View>
      </View>

      {/* Free-trial offer sheet — conditionally mounted (dev-guide §2 rule 1). */}
      {showTrial && (
      <Modal visible transparent animationType="none" onRequestClose={declineTrial} statusBarTranslucent>
        <View style={styles.trialOverlay}>
          <TouchableOpacity style={styles.trialBackdrop} activeOpacity={1} onPress={declineTrial} />
          <GestureDetector gesture={trialPan}>
            <Animated.View style={[styles.trialSheet, { maxHeight: Math.round(Dimensions.get('window').height * 0.86), paddingBottom: trialInset + 22 }, trialSheetStyle]}>
              <View style={styles.trialHandle} />
              <TouchableOpacity onPress={declineTrial} hitSlop={12} style={styles.trialClose}>
                <Feather name="x" size={20} color={TXTSUB} />
              </TouchableOpacity>
              <ScrollView bounces={false} showsVerticalScrollIndicator={false} style={{ flexShrink: 1 }}>
                <Image source={GIFT_BOX} style={styles.trialGiftImg} resizeMode="contain" />
                <Text style={styles.trialTitle}>{t('obTrial.title')}</Text>
                {(['b1', 'b2', 'b3'] as const).map((k) => (
                  <View key={k} style={styles.trialBenefitRow}>
                    <Feather name="check" size={18} color={ROSE} />
                    <Text style={styles.trialBenefitText}>{t(`obTrial.${k}`)}</Text>
                  </View>
                ))}
                <Text style={styles.trialPriceLine}>{t('obTrial.priceLine', { price: prices.annual })}</Text>
              </ScrollView>
              <TouchableOpacity onPress={onTrial} activeOpacity={0.85} style={[styles.cta, busy && styles.ctaBusy]} disabled={busy}>
                {busy
                  ? <ActivityIndicator color="#FFFFFF" />
                  : <Text style={styles.ctaText}>{t('obTrial.cta')}</Text>}
              </TouchableOpacity>
            </Animated.View>
          </GestureDetector>
        </View>
      </Modal>
      )}
    </View>
  );
}

function Feature({ label }: { label: string }) {
  return (
    <View style={styles.feature}>
      <View style={styles.featureCheck}><Feather name="check" size={14} color="#FFFFFF" /></View>
      <Text style={styles.featureLabel}>{label}</Text>
    </View>
  );
}

function TimelineStep({
  icon, title, sub, isLast,
}: {
  icon: keyof typeof Feather.glyphMap;
  title: string;
  sub: string;
  isLast?: boolean;
}) {
  return (
    <View style={styles.tlRow}>
      <View style={styles.tlRail}>
        <View style={styles.tlDot}>
          <Feather name={icon} size={13} color="#FFFFFF" />
        </View>
        {!isLast && <View style={styles.tlLine} />}
      </View>
      <View style={[styles.tlBody, !isLast && { paddingBottom: 12 }]}>
        <Text style={styles.tlStepTitle}>{title}</Text>
        <Text style={styles.tlStepSub}>{sub}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FBF7F6' },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: P,
  },
  closeBtn: {
    width: 38, height: 38, borderRadius: 19,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(30,27,46,0.06)',
  },
  restore: { color: ROSE, fontSize: 16, fontWeight: '700', paddingHorizontal: 6 },

  // Extra paddingTop now that the hero placeholder is gone — gives the
  // title some breathing room below the close button instead of butting
  // straight up against it.
  scroll: { paddingHorizontal: P + 4, paddingTop: 28 },

  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 14,
  },
  title: {
    flex: 1,                                                                     // wraps to 2 lines next to the 64-px logo on small phones
    fontSize: 22,                                                                // 26.6 → 22 (-17 %) per user — sits comfortably next to the logo and matches the page's overall weight
    fontWeight: '600',                                                           // 700 → 600 to keep Lora bold rendering on Android (loraBold + 700 falls back to system sans)
    fontFamily: FONTS.loraBold,
    color: TXT,
    lineHeight: 28,                                                              // 34 → 28 to keep proportional to the new 22-px size
  },
  body: { fontSize: 15, lineHeight: 22, color: TXTSUB, marginBottom: 18 },       // 16 → 15 — slightly tighter so the page settles, since title is now smaller too

  contextPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 7,
    backgroundColor: ROSE_WASH,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    marginBottom: 12,
  },
  contextPillText: {
    fontSize: 13,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    flexShrink: 1,
  },
  tasteBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(134,107,192,0.12)',
    borderRadius: CARD_RADIUS,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 14,
  },
  tasteBannerText: {
    flex: 1,
    fontSize: 13.5,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: LAV,
  },
  tasteClaimCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: `${ROSE}40`,
  },
  tasteClaimImg: { width: 30, height: 34 },
  tasteClaimTitle: {
    fontSize: 15,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
  },
  tasteClaimSub: {
    fontSize: 13,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    marginTop: 2,
  },
  timelineCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS + 2,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: INK_06,
  },
  timelineTitle: {
    fontSize: 15.5,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    marginBottom: 12,
  },
  tlRow: { flexDirection: 'row', gap: 12 },
  tlRail: { alignItems: 'center', width: 26 },
  tlDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: ROSE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tlLine: {
    width: 2,
    flex: 1,
    minHeight: 16,
    backgroundColor: `${ROSE}33`,
    marginVertical: 3,
  },
  tlBody: { flex: 1, paddingTop: 2 },
  tlStepTitle: {
    fontSize: 14.5,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: TXT,
  },
  tlStepSub: {
    fontSize: 13,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    marginTop: 2,
    lineHeight: 18,
  },

  featureRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 22,
  },
  feature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: `${ROSE}14`,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
  },
  featureCheck: {
    width: 18, height: 18, borderRadius: 9,
    backgroundColor: ROSE,
    alignItems: 'center', justifyContent: 'center',
  },
  featureLabel: { fontSize: 14, color: ROSE, fontWeight: '700' },

  planList: { gap: 12, marginBottom: 18 },
  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderWidth: 2,
    borderColor: 'rgba(30,27,46,0.08)',
  },
  planCardActive: { borderColor: ROSE, backgroundColor: `${ROSE}0A` },
  planRadio: {
    width: 22, height: 22, borderRadius: 11,
    borderWidth: 2, borderColor: ROSE,
    alignItems: 'center', justifyContent: 'center',
  },
  planRadioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: ROSE },
  planHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  planLabel: { fontSize: 19.85, fontWeight: '600', color: TXT, fontFamily: FONTS.loraBold },        // matches ProfileScreen.sectionTitle (My Notes / Faith Achievement) 1:1
  planPrice: { fontSize: 14, color: TXTSUB, marginTop: 4 },
  planHint:  { fontSize: 13, color: ROSE, fontWeight: '600', marginTop: 4 },
  badgeBest: {
    backgroundColor: ROSE,
    paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10,
  },
  badgeBestText: { fontSize: 12, color: '#FFFFFF', fontWeight: '700', letterSpacing: 0.4 },

  disclaimer: { fontSize: 12, lineHeight: 18, color: TXTSUB, textAlign: 'center', paddingHorizontal: 8 },

  footer: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    paddingHorizontal: P + 4, paddingTop: 12,
    backgroundColor: '#FBF7F6',
    borderTopWidth: 1, borderTopColor: 'rgba(30,27,46,0.06)',
  },
  cta: {
    // Mirrors PrayerScreen.startBtn — same primary-CTA radius as "Start Morning Prayer".
    height: 47.06,
    borderRadius: BTN_RADIUS,
    backgroundColor: ROSE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaBusy: { opacity: 0.7 },
  ctaText: { color: '#FFFFFF', fontSize: 18, fontWeight: '700', letterSpacing: 0.3 },
  legalRow: {
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    gap: 10, marginTop: 12,
  },
  legal: { color: TXTSUB, fontSize: 13, fontWeight: '500' },
  legalSep: { color: TXTSUB, fontSize: 13 },

  // Trial sheet — geometry copied from OnboardingFlow's so the two pitches are
  // the same surface in two places.
  trialOverlay: { flex: 1, justifyContent: 'flex-end' },
  trialBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(20,16,28,0.42)' },
  trialSheet: {
    minHeight: TRIAL_SHEET_H,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22, borderTopRightRadius: 22,
    paddingHorizontal: 24, paddingBottom: 22,
  },
  trialHandle: {
    alignSelf: 'center', width: 42, height: 4.5, borderRadius: 3,
    backgroundColor: 'rgba(30,27,46,0.18)', marginTop: 10, marginBottom: 4,
  },
  trialClose: {
    position: 'absolute', top: 16, right: 16, zIndex: 2,
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: 'rgba(30,27,46,0.06)', alignItems: 'center', justifyContent: 'center',
  },
  trialGiftImg: { width: 96, height: 96, marginTop: 8, marginBottom: 14 },
  trialTitle: { fontSize: 28, fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT, marginBottom: 16 },
  trialBenefitRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 13 },
  trialBenefitText: { flex: 1, fontSize: 16, color: TXT, fontFamily: FONTS.lato, letterSpacing: 0.4 },
  trialPriceLine: {
    fontSize: 14, color: TXTSUB, fontFamily: FONTS.lato, letterSpacing: 0.4,
    textAlign: 'center', marginTop: 16, marginBottom: 12,
  },
});
