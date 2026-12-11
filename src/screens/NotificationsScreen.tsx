import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Linking, AppState, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import * as Notifications from 'expo-notifications';
import { ROSE, ROSE_WASH, TXT, TXTSUB, P, FONTS, BTN_RADIUS, INK_06 } from '../constants/theme';
import { useNotifications, formatHHMM, type NotifKey } from '../state/NotificationsContext';
import {
  getInteractiveSlotMode, hydrateInteractiveSlotMode, setInteractiveSlotMode, subscribeInteractiveSlotMode,
} from '../state/interactiveSlotPrefs';
import TimePickerSheet from '../components/TimePickerSheet';
import NotificationSoundSheet from '../components/NotificationSoundSheet';
import WideSwitch from '../components/WideSwitch';
import {
  getNotificationSound,
  hydrateNotificationSound,
  setNotificationSound,
  soundOptionFor,
  subscribeNotificationSound,
  type NotificationSoundId,
} from '../constants/notificationSounds';
import { useT } from '../i18n/useT';
import { ensureNotifeeChannel, exactAlarmAllowed, openExactAlarmSettings } from '../state/notifeeReminders';
import { useUILanguage } from '../state/UILanguageContext';
import { canUseFullScreenIntent, openFullScreenIntentSettings } from '../../modules/expo-overlay-cards';
import { hoursSinceDelivered, isStale } from '../state/notifDelivery';
import { suppressNextHotStart } from '../services/adFrequency';
import type { RootStackScreenProps } from '../navigation/types';
import { tallyRender } from '../services/renderStorm';

// Quiz section removed 2026-05-22 — feature not yet implemented; reviewer-
// safe to hide until the actual quiz flow ships. Restore between morning
// and plan when ready.
const SECTIONS: { key: NotifKey; titleKey: string }[] = [
  { key: 'morning', titleKey: 'notif.section.morning' },
  { key: 'night',   titleKey: 'notif.section.night'   },
  { key: 'plan',    titleKey: 'notif.section.plan'    },
];

export default function NotificationsScreen({ navigation }: RootStackScreenProps<'Notifications'>) {
  tallyRender('NotificationsScreen');
  const insets = useSafeAreaInsets();
  const { settings, setEnabled, setSchedule } = useNotifications();
  const [editing, setEditing] = useState<NotifKey | null>(null);
  // OS-level permission state. null = not checked yet (don't flash the banner
  // before we know). false = the device blocks notifications, so NONE of these
  // reminders can actually be delivered no matter what the toggles say.
  const [permGranted, setPermGranted] = useState<boolean | null>(null);
  // Android 12+: may this app ring at an EXACT time? Denied by default from
  // Android 14 — without it reminders slide in Doze (state/notifTrigger.ts).
  const [alarmOk, setAlarmOk] = useState<boolean | null>(null);
  // Android 14+: may our fixed reminders take the whole screen (the call-style
  // verse over the lock screen, owner 2026-09-23)? null = unknown / not Android.
  const [fsiOk, setFsiOk] = useState<boolean | null>(null);
  // Whole hours since a reminder last reached the phone, only once that is
  // long enough to mean the phone is blocking us (state/notifDelivery).
  const [staleHours, setStaleHours] = useState<number | null>(null);
  const interactiveMode = useSyncExternalStore(subscribeInteractiveSlotMode, getInteractiveSlotMode);
  const notifSound = useSyncExternalStore(subscribeNotificationSound, getNotificationSound);
  const [showSoundSheet, setShowSoundSheet] = useState(false);
  const { lang } = useUILanguage();
  useEffect(() => {
    void hydrateInteractiveSlotMode();
    void hydrateNotificationSound();
  }, []);
  const t = useT();

  const onSelectSound = useCallback((id: NotificationSoundId) => {
    void setNotificationSound(id).then(() => ensureNotifeeChannel(lang));
  }, [lang]);

  const refreshPermission = useCallback(() => {
    Notifications.getPermissionsAsync()
      .then(p => {
        setPermGranted(p.granted);
        // The stale verdict needs the OS permission ON (2026-09-24 review):
        // with it off the silence is the bell-off banner's story, and a rose
        // battery coach under it would send her to the wrong settings page.
        if (Platform.OS === 'android' && p.granted) {
          hoursSinceDelivered()
            .then(h => setStaleHours(isStale(h) ? Math.floor(h as number) : null))
            .catch(() => setStaleHours(null));
        } else {
          setStaleHours(null);
        }
      })
      .catch(() => { setPermGranted(null); setStaleHours(null); });
    if (Platform.OS === 'android') {
      exactAlarmAllowed().then(setAlarmOk).catch(() => setAlarmOk(null));
      setFsiOk(canUseFullScreenIntent());
    }
  }, []);

  // One brand-specific line under the generic battery advice: Samsung's
  // Sleeping-apps list and MIUI's Autostart are the two switches that actually
  // silence us on those phones, and neither is on the generic battery page.
  const oemHint = useMemo(() => {
    if (Platform.OS !== 'android') return null;
    const c = (Platform as unknown as { constants?: { Manufacturer?: unknown; Brand?: unknown } }).constants;
    const brand = `${String(c?.Manufacturer ?? '')} ${String(c?.Brand ?? '')}`.toLowerCase();
    if (brand.includes('samsung')) return t('notif.reliability.samsung');
    if (brand.includes('xiaomi') || brand.includes('redmi') || brand.includes('poco')) return t('notif.reliability.xiaomi');
    return null;
  }, [t]);

  // OEM background-restriction escape hatch. Samsung (Sleeping apps), Xiaomi
  // (MIUI/HyperOS autostart + battery saver), Huawei, OPPO/vivo (ColorOS) etc.
  // each kill or defer background work on top of stock Android — which silences
  // or delays our scheduled reminders even though everything is wired correctly.
  // The Play-safe remedy is to send the user to the battery-optimization list so
  // they can mark Her Bible "unrestricted". ACTION_IGNORE_BATTERY_OPTIMIZATION_
  // SETTINGS (the list, not the direct REQUEST_ dialog) is allowed without the
  // restricted permission. sendIntent is Android-only; fall back to the app's
  // own settings page if the OEM doesn't expose that screen.
  const openBatterySettings = useCallback(() => {
    if (Platform.OS !== 'android') { Linking.openSettings().catch(() => {}); return; }
    suppressNextHotStart();
    Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS')
      .catch(() => Linking.openSettings().catch(() => {}));
  }, []);

  // Check on mount, again every time the screen regains focus, and whenever the
  // app returns to the foreground — so flipping the OS switch in Settings and
  // coming back instantly clears the banner without a manual refresh.
  useEffect(() => {
    refreshPermission();
    const navSub = navigation.addListener('focus', refreshPermission);
    const appSub = AppState.addEventListener('change', s => {
      if (s === 'active') refreshPermission();
    });
    return () => { navSub(); appSub.remove(); };
  }, [navigation, refreshPermission]);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={10}>
          <Feather name="chevron-left" size={26} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.title}>{t('notif.title')}</Text>
        <View style={styles.backBtn} />
      </View>
      <View style={styles.divider} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 20 }]}
      >
        {/* OS-permission banner. When the phone blocks notifications, the
            in-app toggles are cosmetic — nothing can be delivered — so we
            surface that plainly and give a one-tap route into system Settings
            to actually turn the OS notification permission on. */}
        {permGranted === false && (
          <TouchableOpacity
            style={styles.banner}
            activeOpacity={0.85}
            onPress={() => { if (Platform.OS === 'android') suppressNextHotStart(); Linking.openSettings().catch(() => {}); }}
          >
            <Feather name="bell-off" size={20} color={ROSE} style={{ marginTop: 1 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.bannerTitle}>{t('notif.permBanner.title')}</Text>
              <Text style={styles.bannerBody}>{t('notif.permBanner.body')}</Text>
              <View style={styles.bannerCtaRow}>
                <Text style={styles.bannerCta}>{t('common.openSettings')}</Text>
                <Feather name="chevron-right" size={16} color={ROSE} />
              </View>
            </View>
          </TouchableOpacity>
        )}

        {/* Exact-alarm grant (Android 12+, denied by default from 14). Without
            it every scheduled reminder falls back to WorkManager and can wait
            for the phone to wake — the banner is the route to the system page,
            and the foreground re-sync re-arms everything exactly once granted. */}
        {alarmOk === false && (
          <TouchableOpacity
            style={styles.banner}
            activeOpacity={0.85}
            onPress={() => { if (Platform.OS === 'android') suppressNextHotStart(); void openExactAlarmSettings(); }}
          >
            <Feather name="clock" size={20} color={ROSE} style={{ marginTop: 1 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.bannerTitle}>{t('notif.alarmBanner.title')}</Text>
              <Text style={styles.bannerBody}>{t('notif.alarmBanner.body')}</Text>
              <View style={styles.bannerCtaRow}>
                <Text style={styles.bannerCta}>{t('notif.alarmBanner.cta')}</Text>
                <Feather name="chevron-right" size={16} color={ROSE} />
              </View>
            </View>
          </TouchableOpacity>
        )}

        {/* Full-screen reminders (Android 14+, owner 2026-09-23). The four fixed
            daily reminders carry a full-screen intent that turns the screen on
            over the keyguard like a call; from Android 14 that needs the user's
            own toggle, and until she flips it the OS shows plain banners. */}
        {fsiOk === false && (
          <TouchableOpacity
            style={styles.banner}
            activeOpacity={0.85}
            onPress={() => { if (Platform.OS === 'android') suppressNextHotStart(); void openFullScreenIntentSettings(); }}
          >
            <Feather name="smartphone" size={20} color={ROSE} style={{ marginTop: 1 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.bannerTitle}>{t('notif.fsiBanner.title')}</Text>
              <Text style={styles.bannerBody}>{t('notif.fsiBanner.body')}</Text>
              <View style={styles.bannerCtaRow}>
                <Text style={styles.bannerCta}>{t('notif.fsiBanner.cta')}</Text>
                <Feather name="chevron-right" size={16} color={ROSE} />
              </View>
            </View>
          </TouchableOpacity>
        )}

        {/* OEM background-restriction helper (Android only). Even with the OS
            permission granted, Samsung/Xiaomi/Huawei/OPPO/vivo background limits
            can delay or drop reminders — surface a one-tap route to mark the app
            "unrestricted" so the pull-back flow actually fires on time. */}
        {Platform.OS === 'android' && (
          <TouchableOpacity
            // Once no reminder has reached the phone for 30+ hours the card
            // turns rose and leads with the count: at that point it is no
            // longer guidance, it is the diagnosis.
            style={staleHours != null ? styles.banner : styles.reliabilityCard}
            activeOpacity={0.85}
            onPress={openBatterySettings}
          >
            <Feather name="battery-charging" size={20} color={ROSE} style={{ marginTop: 1 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.bannerTitle}>
                {staleHours != null ? t('notif.reliability.stale.title', { n: staleHours }) : t('notif.reliability.title')}
              </Text>
              <Text style={styles.bannerBody}>{t('notif.reliability.body')}</Text>
              {oemHint != null && <Text style={styles.bannerBody}>{oemHint}</Text>}
              <View style={styles.bannerCtaRow}>
                <Text style={styles.bannerCta}>{t('notif.reliability.cta')}</Text>
                <Feather name="chevron-right" size={16} color={ROSE} />
              </View>
            </View>
          </TouchableOpacity>
        )}

        {SECTIONS.map(s => {
          const cfg = settings[s.key];
          return (
            <View key={s.key} style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>{t(s.titleKey)}</Text>
              </View>
              <View style={styles.sectionBody}>
                <View style={styles.row}>
                  <Text style={styles.rowLabel}>{t('notif.row.activated')}</Text>
                  <WideSwitch
                    value={cfg.enabled}
                    onValueChange={(v) => {
                      // setEnabled runs the permission flow; refresh our banner
                      // state afterward so granting/denying reflects immediately.
                      void setEnabled(s.key, v).finally(refreshPermission);
                    }}
                  />
                </View>
                <View style={styles.rowDivider} />
                <TouchableOpacity
                  onPress={() => setEditing(s.key)}
                  style={styles.row}
                  activeOpacity={0.7}
                  disabled={!cfg.enabled}
                >
                  <Text style={[styles.rowLabel, !cfg.enabled && { color: TXTSUB }]}>{t('notif.row.schedule')}</Text>
                  <Text style={[styles.rowValue, !cfg.enabled && { color: TXTSUB }]}>
                    {formatHHMM(cfg.hour, cfg.minute)}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })}

        {/* Reminder sound picker (PRD-1: gentle harp / peace chime / piano). */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{t('notifSound.sectionTitle')}</Text>
          </View>
          <View style={styles.sectionBody}>
            <TouchableOpacity
              onPress={() => setShowSoundSheet(true)}
              style={styles.row}
              activeOpacity={0.7}
            >
              <Text style={styles.rowLabel}>{t('notifSound.rowLabel')}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={styles.rowValue}>{t(soundOptionFor(notifSound).labelKey)}</Text>
                <Feather name="chevron-right" size={18} color={TXTSUB} />
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* Interactive prompt preference (v1.8.0 A2): switches BOTH the daily
            interactive notification and the Android launcher overlay card
            between Scripture Memory (default) and Bible Quiz. */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{t('notif.interactive.title')}</Text>
          </View>
          <View style={[styles.sectionBody, styles.interactiveBody]}>
            <Text style={styles.interactiveDesc}>{t('notif.interactive.desc')}</Text>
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
        </View>

        {/* Other notifications — always-on extras (daily devotionals + win-back),
            shown read-only on the next screen. */}
        <TouchableOpacity
          style={styles.otherEntry}
          activeOpacity={0.7}
          onPress={() => navigation.navigate('OtherNotifications')}
        >
          <Text style={styles.otherEntryLabel}>{t('notif.other.entry')}</Text>
          <Feather name="chevron-right" size={20} color={TXTSUB} />
        </TouchableOpacity>
      </ScrollView>

      {editing && (
        <TimePickerSheet
          key={editing}
          initialHour={settings[editing].hour}
          initialMinute={settings[editing].minute}
          title={t('notif.sheet.scheduleTitle', { section: t(SECTIONS.find(s => s.key === editing)?.titleKey ?? '') })}
          // 18:00 boundary — night reminders live in the evening window, the
          // morning one before it; the plan reminder stays unconstrained.
          minHour={editing === 'night' ? 18 : 0}
          maxHour={editing === 'morning' ? 17 : 23}
          onConfirm={(h, m) => { setSchedule(editing, h, m); setEditing(null); }}
          onClose={() => setEditing(null)}
        />
      )}

      {showSoundSheet && (
        <NotificationSoundSheet
          selected={notifSound}
          onSelect={onSelectSound}
          onClose={() => setShowSoundSheet(false)}
        />
      )}
    </View>
  );
}

// Lora throughout, per design. NOTE (project memory): FONTS.loraBold must pair
// with fontWeight '600' — at '700' Android drops Lora and falls back to system
// sans. Regular copy uses FONTS.lora with the default weight.
const LORA = { fontFamily: FONTS.lora } as const;
const LORA_BOLD = { fontFamily: FONTS.loraBold, fontWeight: '600' as const };

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FBF7F6' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: P,
    paddingBottom: 14,
  },
  backBtn: { width: 40, height: 40, alignItems: 'flex-start', justifyContent: 'center' },
  title: { ...LORA_BOLD, fontSize: 22, color: TXT },
  divider: { height: 1, backgroundColor: 'rgba(30,27,46,0.08)' },
  scroll: { paddingTop: 4 },

  // Permission banner.
  banner: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    marginHorizontal: P,
    marginTop: 12,
    marginBottom: 10,
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(230,63,105,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(230,63,105,0.22)',
  },
  bannerTitle: { ...LORA_BOLD, fontSize: 16, color: TXT },
  bannerBody: { ...LORA, fontSize: 14, lineHeight: 20, color: TXTSUB, marginTop: 3 },
  bannerCtaRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 8 },
  bannerCta: { ...LORA_BOLD, fontSize: 14, color: ROSE },
  // Same visual language as the permission banner but in a calmer neutral tint —
  // it's helpful guidance, not an error state.
  reliabilityCard: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    marginHorizontal: P,
    marginTop: 12,
    marginBottom: 10,
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(30,27,46,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(30,27,46,0.10)',
  },

  section: { marginBottom: 6 },
  sectionHeader: {
    backgroundColor: 'rgba(30,27,46,0.04)',
    paddingHorizontal: P,
    paddingVertical: 14,
  },
  sectionTitle: { ...LORA_BOLD, fontSize: 18, color: TXT },
  sectionBody: { backgroundColor: '#FFFFFF' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: P,
    paddingVertical: 18,
  },
  rowDivider: { height: 1, marginHorizontal: P, backgroundColor: 'rgba(30,27,46,0.06)' },
  rowLabel: { ...LORA, fontSize: 17, color: TXT },
  rowValue: { ...LORA_BOLD, fontSize: 17, color: TXT },
  otherEntry: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#FFFFFF', paddingHorizontal: P, paddingVertical: 18, marginTop: 6,
  },
  otherEntryLabel: { ...LORA_BOLD, fontSize: 17, color: TXT },
  interactiveBody: { paddingHorizontal: P, paddingVertical: 14, gap: 12 },
  interactiveDesc: { fontSize: 13.5, fontFamily: FONTS.lato, color: TXTSUB, lineHeight: 20 },
  modeRow: { flexDirection: 'row', gap: 10 },
  modePill: {
    flex: 1,
    paddingVertical: 10,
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
