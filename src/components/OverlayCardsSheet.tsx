import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, AppState, BackHandler } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Animated from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';
import { useSheetPan, SheetBackdrop } from './shared/sheetPan';
import { useSheetSurface } from '../state/promptSurface';
import { ROSE, ROSE_WASH, TXT, TXTSUB, P, FONTS, BTN_RADIUS, INK_06 } from '../constants/theme';
import WideSwitch from './WideSwitch';
import {
  canDrawOverlays, openOverlaySettings,
  isMiuiDevice, openMiuiPermissionEditor, miuiBackgroundPopupAllowed,
  isIgnoringBatteryOptimizations, openBatteryOptimizationList, openMiuiAutostart,
} from '../../modules/expo-overlay-cards';
import {
  getOverlayCardsEnabled, setOverlayCardsEnabled, subscribeOverlayCardsEnabled,
} from '../state/overlayCardsPrefs';
import {
  getInteractiveSlotMode, hydrateInteractiveSlotMode, setInteractiveSlotMode, subscribeInteractiveSlotMode,
} from '../state/interactiveSlotPrefs';
import { useT } from '../i18n/useT';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// The overlay-cards mini settings sheet (owner 2026-08-16): a permanent entry
// whose PRIMARY job is reminding users who never enabled the daily screen cards
// to turn them on — and, once on, giving them the manual off switch. Two
// permission steps render as status rows: "Appear on top" for everyone, plus
// Xiaomi's own "background pop-up" gate on MIUI devices only.
// Moved out of ProfileScreen 2026-08-22 — the row now lives on Settings.
export default function OverlayCardsSheet({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const pan = useSheetPan(onClose, true);
  // Register with the prompt-surface gate so a nudge can't ambush the sheet.
  useSheetSurface(true);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);
  const enabled = useSyncExternalStore(subscribeOverlayCardsEnabled, getOverlayCardsEnabled);
  const interactiveMode = useSyncExternalStore(subscribeInteractiveSlotMode, getInteractiveSlotMode);
  useEffect(() => { void hydrateInteractiveSlotMode(); }, []);
  const [granted, setGranted] = useState(() => canDrawOverlays());
  const [miuiOk, setMiuiOk] = useState<boolean | null>(() => (isMiuiDevice() ? miuiBackgroundPopupAllowed() : true));
  // Keep-alive (owner 2026-09-16): the unlock listener is a foreground service
  // that OEM battery savers kill. "No restrictions" is readable; Xiaomi's
  // Autostart is not (null → the row reads "Check" and always opens the page).
  const [batteryOk, setBatteryOk] = useState<boolean | null>(() => isIgnoringBatteryOptimizations());
  // All grants happen in system settings — the return foreground is the only
  // moment we can learn the outcome and flip the status rows.
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') {
        setGranted(canDrawOverlays());
        if (isMiuiDevice()) setMiuiOk(miuiBackgroundPopupAllowed());
        setBatteryOk(isIgnoringBatteryOptimizations());
      }
    });
    return () => sub.remove();
  }, []);

  // done: true = on, false = off (rose, tappable), null = unknowable (tappable, "Check").
  const stepRow = (label: string, done: boolean | null, onPress: () => void, last: boolean) => (
    <TouchableOpacity
      style={[styles.stepRow, !last && styles.stepBorder]}
      activeOpacity={done === true ? 1 : 0.7}
      onPress={() => { if (done !== true) onPress(); }}
    >
      <Text style={styles.stepLabel}>{label}</Text>
      <Text style={[styles.stepState, done !== true && { color: ROSE }]}>
        {t(done === true ? 'overlayCards.on' : done === false ? 'overlayCards.off' : 'overlayCards.check')}
      </Text>
      {done !== true && <Feather name="chevron-right" size={18} color={TXTSUB} />}
    </TouchableOpacity>
  );

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <SheetBackdrop onClose={onClose} />
      <GestureDetector gesture={pan.gesture}>
        <Animated.View style={[styles.sheet, { paddingBottom: insets.bottom + 36 }, pan.sheetStyle]}>
          <View style={styles.handle} />
          <Text style={styles.title}>{t('overlayCards.row')}</Text>
          <Text style={styles.desc}>{t('nudge.overlay.body')}</Text>
          <View style={[styles.stepRow, styles.stepBorder]}>
            <Text style={styles.stepLabel}>{t('overlayCards.master')}</Text>
            <WideSwitch value={enabled} onValueChange={setOverlayCardsEnabled} />
          </View>
          <View style={[styles.modeWrap, styles.stepBorder]}>
            <Text style={styles.modeTitle}>{t('notif.interactive.title')}</Text>
            <View style={styles.modeRow}>
              {([
                { id: 'memory' as const, label: t('notif.interactive.memory') },
                { id: 'quiz' as const,   label: t('notif.interactive.quiz') },
              ]).map(opt => {
                const active = interactiveMode === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    activeOpacity={0.85}
                    onPress={() => setInteractiveSlotMode(opt.id)}
                    style={[styles.modePill, active && styles.modePillActive]}
                  >
                    <Text
                      style={[styles.modePillText, active && styles.modePillTextActive]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.9}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          {stepRow(t('overlayCards.stepSaw'), granted, () => { openOverlaySettings(); }, false)}
          {/* miuiOk === null (unknowable) deliberately renders as not-done: the
              worst outcome of that guess is one redundant trip to a page where
              everything is already on. */}
          {isMiuiDevice() && stepRow(t('overlayCards.stepMiui'), miuiOk === true, () => { openMiuiPermissionEditor(); }, false)}
          {/* Keep-alive rows: without "no restrictions" the listener that shows
              the card at unlock is killed within hours on most OEMs; Xiaomi
              additionally needs Autostart or nothing restarts it after a reboot. */}
          {stepRow(t('overlayCards.stepBattery'), batteryOk, () => { openBatteryOptimizationList(); }, !isMiuiDevice())}
          {isMiuiDevice() && stepRow(t('overlayCards.stepAutostart'), null, () => { openMiuiAutostart(); }, true)}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

// Values mirror the Profile sheet family (pickerOverlay/pickerSheet/…) so the
// sheet reads identical wherever it opens from.
const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
    justifyContent: 'flex-end',
    zIndex: 50,
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: P,
    paddingTop: 14,
    paddingBottom: 36,   // overridden inline: + insets.bottom
  },
  handle: {
    width: 50,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: 'rgba(30,27,46,0.16)',
    alignSelf: 'center',
    marginTop: -7,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: TXT,
    marginBottom: 14,
    marginTop: 12,
  },
  desc: { fontSize: 14, lineHeight: 20.5, color: TXTSUB, fontFamily: FONTS.lato, letterSpacing: 0.3, marginBottom: 10 },
  stepRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 15, gap: 8 },
  stepBorder: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(30,27,46,0.05)',
  },
  stepLabel: { flex: 1, fontSize: 15.5, color: TXT, fontFamily: FONTS.lato, letterSpacing: 0.3 },
  stepState: { fontSize: 14, color: TXTSUB, fontWeight: '600' },
  modeWrap: { paddingVertical: 14, gap: 10 },
  modeTitle: { fontSize: 14.5, color: TXT, fontFamily: FONTS.latoBold, fontWeight: '700' },
  modeRow: { flexDirection: 'row', gap: 10 },
  modePill: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: BTN_RADIUS,
    backgroundColor: INK_06,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  modePillActive: { backgroundColor: ROSE_WASH, borderColor: ROSE },
  modePillText: { fontSize: 13.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB },
  modePillTextActive: { color: ROSE },
});
