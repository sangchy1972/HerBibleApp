import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Dimensions, BackHandler, ActivityIndicator, Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Feather from '@expo/vector-icons/Feather';
import ViewShot, { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import * as MediaLibrary from 'expo-media-library';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, cancelAnimation } from 'react-native-reanimated';
import {
  ROSE, LAV, GOLD, TXT, TXTSUB, FONTS, CARD_RADIUS, BTN_RADIUS, ROSE_WASH, GOLD_WASH,
} from '../../constants/theme';
import { MilestoneRays, SparkBurst, StaggerReveal } from '../shared/CelebrationMotion';
import Logo from '../shared/Logo';
import { useSheetSurface } from '../../state/promptSurface';
import { useTranslation } from '../../state/TranslationsContext';
import { useT } from '../../i18n/useT';
import { localizeReference } from '../../services/parseReference';
import { ensureGalleryWriteAccess, showGalleryDenied } from '../../services/cardShare';
import { suppressNextHotStart } from '../../services/adFrequency';
import { logEvent } from '../../services/firebase';
import type { PrayerMilestone } from '../../services/prayerMilestones';

// Full-ceremony ritual & milestone overlay for "My Prayers" (Bring It to God).
//
// Rendered as an in-screen absolute-fill View (NOT an RN <Modal>) so it obeys
// dev-guide §2 (zero native-window touch traps on iOS/Android, pointerEvents="box-none"
// on root, dismiss target outside animated wrapper, watchdog snaps entrance into
// place, and useSheetSurface prevents root nudges from landing on top).
//
// Privacy guarantee: shareable testimony/milestone cards NEVER include the
// user's private prayer text — only the celebration title, days waited,
// Scripture promise, date, and Her Bible wordmark.

export type PrayerRitualPayload =
  | { kind: 'lifted'; isThanks: boolean }
  | { kind: 'answered'; daysWaited: number; isThanks: boolean }
  | { kind: 'entrusted'; daysWaited: number }
  | { kind: 'milestone'; milestone: PrayerMilestone };

interface Props {
  payload: PrayerRitualPayload;
  onClose: () => void;
  onToast?: (msg: string) => void;
}

const { width: WIN_W } = Dimensions.get('window');
const SHARE_CARD_W = Math.min(WIN_W - 64, 340);

export default function PrayerRitualSheet({ payload, onClose, onToast }: Props) {
  useSheetSurface(true);
  const insets = useSafeAreaInsets();
  const t = useT();
  const { current: translation } = useTranslation();
  const [sharing, setSharing] = useState(false);
  const shotRef = useRef<ViewShot | null>(null);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  const dim = useSharedValue(0);
  useEffect(() => {
    dim.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) });
    const wd = setTimeout(() => { dim.value = 1; }, 800);
    return () => { clearTimeout(wd); cancelAnimation(dim); };
  }, [dim]);
  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));

  const isMilestone = payload.kind === 'milestone';
  const isAnswered = payload.kind === 'answered';
  const isEntrusted = payload.kind === 'entrusted';
  const showRays = isAnswered || isMilestone;

  const accent = isMilestone
    ? payload.milestone.accent
    : isAnswered
      ? GOLD
      : isEntrusted
        ? LAV
        : ROSE;

  const iconName: keyof typeof Feather.glyphMap = isMilestone
    ? payload.milestone.icon
    : isAnswered
      ? 'sun'
      : isEntrusted
        ? 'feather'
        : 'sunrise';

  const eyebrow = isMilestone
    ? t('prayerRitual.milestone.eyebrow')
    : isAnswered
      ? t('prayerRitual.answered.eyebrow')
      : isEntrusted
        ? t('prayerRitual.entrusted.eyebrow')
        : t(payload.isThanks ? 'prayerRitual.thanks.eyebrow' : 'prayerRitual.lifted.eyebrow');

  const title = isMilestone
    ? t(payload.milestone.titleKey)
    : isAnswered
      ? t(payload.isThanks ? 'prayerRitual.thanks.title' : 'prayerRitual.answered.title')
      : isEntrusted
        ? t('prayerRitual.entrusted.title')
        : t(payload.isThanks ? 'prayerRitual.thanks.title' : 'prayerRitual.lifted.title');

  const subtitle = isMilestone
    ? t(payload.milestone.subtitleKey)
    : isAnswered
      ? (payload.daysWaited >= 1 && !payload.isThanks
        ? t('prayerRitual.answered.days', { n: payload.daysWaited })
        : t('prayerRitual.answered.sub'))
      : isEntrusted
        ? t('prayerRitual.entrusted.sub')
        : t('prayerRitual.lifted.sub');

  const rawRef = isMilestone
    ? payload.milestone.verseRef
    : isAnswered
      ? '1 Samuel 7:12'
      : isEntrusted
        ? '1 Peter 5:7'
        : 'Philippians 4:6';
  const verseRef = localizeReference(translation.code, rawRef);
  const verseBody = isMilestone
    ? t(payload.milestone.verseKey)
    : isAnswered
      ? t('prayerRitual.answered.verse')
      : isEntrusted
        ? t('prayerRitual.entrusted.verse')
        : t('prayerRitual.lifted.verse');

  const canShare = isAnswered || isMilestone;
  const gradientColors: [string, string, string] = isAnswered || (isMilestone && accent === GOLD)
    ? ['#FFF9EE', '#FCE8C8', '#F9DCE5']
    : isEntrusted || (isMilestone && accent === LAV)
      ? ['#F6F2FC', '#E7DDF8', '#F8EBF2']
      : ['#FFF5F8', '#FCE0EA', '#F3E8FA'];

  const handleShare = async () => {
    if (sharing || !shotRef.current) return;
    setSharing(true);
    try {
      const uri = await captureRef(shotRef, { format: 'jpg', quality: 0.92, width: 1080 });
      suppressNextHotStart();
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'image/jpeg', dialogTitle: title });
        logEvent('prayer_ritual_share', { kind: payload.kind, mode: 'sheet' });
      } else {
        const ok = await ensureGalleryWriteAccess();
        if (!ok) {
          showGalleryDenied({
            failTitle: t('prayerRitual.shareError'),
            tryAgain: t('common.tryAgain'),
            openSettings: t('common.openSettings'),
            cancel: t('common.cancel'),
          });
        } else {
          await MediaLibrary.saveToLibraryAsync(uri);
          onToast?.(t('prayerRitual.savedCard'));
          logEvent('prayer_ritual_share', { kind: payload.kind, mode: 'save' });
        }
      }
    } catch {
      Alert.alert(t('prayerRitual.shareError'), t('common.tryAgain'));
    } finally {
      setSharing(false);
    }
  };

  return (
    <View style={[styles.root, { paddingBottom: Math.max(insets.bottom, 16) + 12 }]} pointerEvents="box-none">
      {/* Dismiss target OUTSIDE animated wrapper (dev-guide §2 rule 3). */}
      <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
      <Animated.View style={[styles.backdrop, dimStyle]} pointerEvents="none" />

      <View style={styles.centerWrap} pointerEvents="box-none">
        {showRays && (
          <View style={styles.raysWrap} pointerEvents="none">
            <MilestoneRays size={320} color={accent} style={{ opacity: 0.28 }} />
          </View>
        )}

        <StaggerReveal delay={40} distance={24} spring style={styles.cardShell}>
          {/* Off-screen-ready capture area: privacy-safe keepsake card */}
          <ViewShot ref={shotRef} options={{ format: 'jpg', quality: 0.92 }}>
            <LinearGradient
              colors={gradientColors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[styles.keepsake, { width: SHARE_CARD_W }]}
            >
              <View style={styles.iconStage}>
                <SparkBurst triggerKey={1} color={accent} size={136} />
                <View style={[styles.medallion, { backgroundColor: accent === GOLD ? GOLD_WASH : ROSE_WASH, borderColor: `${accent}55` }]}>
                  <Feather name={iconName} size={34} color={accent} />
                </View>
              </View>

              <Text style={[styles.eyebrow, { color: accent }]} numberOfLines={1}>
                {eyebrow.toUpperCase()}
              </Text>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.subtitle}>{subtitle}</Text>

              <View style={styles.verseBox}>
                <Text style={styles.verseText}>{verseBody}</Text>
                <Text style={[styles.verseRef, { color: accent }]}>{verseRef}</Text>
              </View>

              <View style={styles.brandRow}>
                <Logo size={20} />
                <Text style={styles.brandLabel}>HER BIBLE</Text>
              </View>
            </LinearGradient>
          </ViewShot>

          <View style={[styles.actions, { width: SHARE_CARD_W }]}>
            {canShare && (
              <TouchableOpacity
                style={[styles.secondaryBtn, { borderColor: `${accent}44` }]}
                activeOpacity={0.85}
                onPress={() => { void handleShare(); }}
                disabled={sharing}
              >
                {sharing ? (
                  <ActivityIndicator color={accent} size="small" />
                ) : (
                  <>
                    <Feather name="share-2" size={17} color={accent} />
                    <Text style={[styles.secondaryBtnText, { color: accent }]}>{t('prayerRitual.shareBtn')}</Text>
                  </>
                )}
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: accent === GOLD ? ROSE : accent }]}
              activeOpacity={0.88}
              onPress={onClose}
            >
              <Text style={styles.primaryBtnText}>{t('prayerRitual.continue')}</Text>
            </TouchableOpacity>
          </View>
        </StaggerReveal>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 80,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(20, 14, 28, 0.58)',
  },
  centerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  raysWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardShell: {
    alignItems: 'center',
  },
  keepsake: {
    borderRadius: CARD_RADIUS + 6,
    paddingHorizontal: 24,
    paddingTop: 26,
    paddingBottom: 20,
    alignItems: 'center',
  },
  iconStage: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  medallion: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontSize: 12.5,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    letterSpacing: 1.1,
    marginBottom: 6,
  },
  title: {
    fontSize: 23,
    lineHeight: 30,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 8,
    fontSize: 14.5,
    lineHeight: 21,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    textAlign: 'center',
  },
  verseBox: {
    marginTop: 18,
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderRadius: CARD_RADIUS,
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignSelf: 'stretch',
    alignItems: 'center',
  },
  verseText: {
    fontSize: 15,
    lineHeight: 23,
    fontFamily: FONTS.merriweather,
    color: TXT,
    textAlign: 'center',
  },
  verseRef: {
    marginTop: 8,
    fontSize: 13,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  brandRow: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    opacity: 0.72,
  },
  brandLabel: {
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: TXT,
  },
  actions: {
    marginTop: 14,
    gap: 10,
  },
  secondaryBtn: {
    height: 46,
    borderRadius: BTN_RADIUS,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryBtnText: {
    fontSize: 16,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
  },
  primaryBtn: {
    height: 50,
    borderRadius: BTN_RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 17.5,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
});
