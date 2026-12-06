import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, InteractionManager, BackHandler } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROSE, TXT, TXTSUB, FONTS, BTN_RADIUS } from '../constants/theme';
import { useSheetPan, SheetBackdrop } from './shared/sheetPan';
import { useNudgeCoordinator } from '../state/NudgeCoordinatorContext';
import { NUDGE_PRIORITY } from '../state/nudgePriority';
import { useAuth } from '../state/AuthContext';
import { useT } from '../i18n/useT';
import { readEmailProfile, setEmailConsent, SOFT_ASK_PENDING_KEY, SOFT_ASK_SHOWN_KEY } from '../services/emailProfile';
import { backupNow } from '../services/cloudBackup';
import { logEvent } from '../services/firebase';

// The email soft-ask (spec §2, owner 2026-09-05 "d" — approved): ONE sheet,
// offered on an app open after her first-ever plan day, only to a signed-in
// reader who has not already said yes. Shown once in a lifetime; "Not now"
// burns it the same as "Yes" — an ask that keeps coming back is a nag.
// Nudge-coordinated (priority 45: after the guides and mood check-in, before
// the login prompt), evaluated out of the cold-start window, swipe-dismissible.
export default function EmailSoftAskHost() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const coord = useNudgeCoordinator();
  const { user } = useAuth();
  const [eligible, setEligible] = useState(false);

  useEffect(() => {
    if (!user) { setEligible(false); return; }
    let alive = true;
    const timer = setTimeout(() => {
      InteractionManager.runAfterInteractions(async () => {
        try {
          const [pending, shown, profile] = await Promise.all([
            AsyncStorage.getItem(SOFT_ASK_PENDING_KEY),
            AsyncStorage.getItem(SOFT_ASK_SHOWN_KEY),
            readEmailProfile(),
          ]);
          if (!alive) return;
          const c = profile.consent;
          // Never ask someone who already said yes — or who already said no.
          if (pending === '1' && shown !== '1' && c?.habit !== true && c?.marketing !== 'denied') setEligible(true);
        } catch { /* storage hiccup → no ask this open */ }
      });
    }, 3000);
    return () => { alive = false; clearTimeout(timer); };
  }, [user]);

  // Capture the stable callbacks, NOT `coord` (memoized on activeId — keying
  // on it releases the slot one frame after it is granted; see
  // WidgetInstallHost).
  const requestSlot = coord.requestSlot;
  const release = coord.releaseSlot;
  useEffect(() => {
    if (!eligible) { release('emailSoftAsk'); return; }
    requestSlot({ id: 'emailSoftAsk', priority: NUDGE_PRIORITY.emailSoftAsk, canShow: () => true });
  }, [eligible, requestSlot, release]);
  useEffect(() => () => release('emailSoftAsk'), [release]);

  const granted = eligible && coord.isActive('emailSoftAsk');

  // Burn on DISPLAY so a force-quit cannot hand out the ask twice.
  const burned = useRef(false);
  useEffect(() => {
    if (!granted || burned.current) return;
    burned.current = true;
    AsyncStorage.setItem(SOFT_ASK_SHOWN_KEY, '1').catch(() => {});
    logEvent('email_soft_ask_shown');
  }, [granted]);

  const dismiss = useCallback(() => {
    setEligible(false);
    coord.notifyDismissed('emailSoftAsk');
  }, [coord]);

  const later = useCallback(() => {
    logEvent('email_soft_ask', { accepted: 0 });
    dismiss();
  }, [dismiss]);

  const accept = useCallback(() => {
    logEvent('email_soft_ask', { accepted: 1 });
    setEmailConsent({ marketing: 'granted', habit: true, badge: true }, 'soft_ask_after_first_plan')
      .then(() => backupNow(true))
      .catch(() => {});
    dismiss();
  }, [dismiss]);

  const { gesture, sheetStyle } = useSheetPan(later, granted);
  const laterRef = useRef(later);
  laterRef.current = later;
  useEffect(() => {
    if (!granted) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      laterRef.current();
      return true;
    });
    return () => sub.remove();
  }, [granted]);

  if (!granted) return null;
  return (
    <View style={[StyleSheet.absoluteFillObject, { zIndex: 60, elevation: 60 }]} pointerEvents="box-none">
      <SheetBackdrop onClose={later} />
      <GestureDetector gesture={gesture}>
        <Animated.View style={[styles.sheet, { paddingBottom: insets.bottom + 18 }, sheetStyle]}>
          <View style={styles.handle} />
          <View style={styles.iconRing}>
            <Feather name="mail" size={26} color="#FFFFFF" />
          </View>
          <Text style={styles.title} maxFontSizeMultiplier={1.3}>{t('emailSoftAsk.title')}</Text>
          <Text style={styles.body} maxFontSizeMultiplier={1.3}>{t('emailSoftAsk.body')}</Text>
          <TouchableOpacity onPress={accept} activeOpacity={0.9} style={styles.cta} accessibilityRole="button">
            <Text style={styles.ctaText} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t('emailSoftAsk.cta')}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={later} hitSlop={10} style={styles.later} accessibilityRole="button">
            <Text style={styles.laterText}>{t('emailSoftAsk.later')}</Text>
          </TouchableOpacity>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26, borderTopRightRadius: 26,
    paddingHorizontal: 24, paddingTop: 12,
    alignItems: 'center',
  },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: '#E5DEE4', marginBottom: 18 },
  iconRing: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: ROSE,
    alignItems: 'center', justifyContent: 'center', marginBottom: 16,
  },
  title: { fontSize: 20, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT, textAlign: 'center', marginBottom: 8 },
  body: { fontSize: 15, lineHeight: 22, fontFamily: FONTS.lato, color: TXTSUB, textAlign: 'center', marginBottom: 20, paddingHorizontal: 6 },
  cta: {
    alignSelf: 'stretch', height: 52, borderRadius: BTN_RADIUS, backgroundColor: ROSE,
    alignItems: 'center', justifyContent: 'center',
  },
  ctaText: { color: '#FFFFFF', fontSize: 17.5, fontWeight: '700', fontFamily: FONTS.latoBold, letterSpacing: 0.3 },
  later: { marginTop: 12, paddingVertical: 8, paddingHorizontal: 12 },
  laterText: { fontSize: 14.5, color: TXTSUB, fontWeight: '700', fontFamily: FONTS.latoBold },
});
