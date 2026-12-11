import React from 'react';
import { Modal, View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { ROSE, GOLD, TXT, TXTSUB, BG, P, BTN_RADIUS, FONTS } from '../constants/theme';
import { useT } from '../i18n/useT';
import { useUILanguage } from '../state/UILanguageContext';
import { localeFor } from '../i18n/locale';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSheetSurface } from '../state/promptSurface';
import {
  AnimatedProgressBar,
  CelebrationBadgeHero,
  CelebrationConfetti,
  StaggerReveal,
} from './shared/CelebrationMotion';
import BadgeIcon from './BadgeIcon';

// "Well Done" moment after Mark-as-Complete in the Bible reader.
// Conditionally mounted by caller (`{wellDone && <ChapterDoneCelebration ... />}`)
// per dev-guide §2 rules 1 & 5 so no hidden Modal window can strand on iOS.
// Elevates automatically to a golden "Book Completed!" milestone ceremony
// (full-screen confetti + golden rays + 100% shimmering bar) when the user
// finishes the final unread chapter of any of the 66 books.
const VERSES = [
  { refKey: 'wellDone.r1', textKey: 'wellDone.v1' },
  { refKey: 'wellDone.r2', textKey: 'wellDone.v2' },
  { refKey: 'wellDone.r3', textKey: 'wellDone.v3' },
  { refKey: 'wellDone.r4', textKey: 'wellDone.v4' },
  { refKey: 'wellDone.r5', textKey: 'wellDone.v5' },
] as const;

export default function ChapterDoneCelebration({
  visible,
  onClose,
  bookName,
  readCount,
  totalChapters,
  bookCompleted = false,
}: {
  visible: boolean;
  onClose: () => void;
  bookName?: string;
  readCount?: number;
  totalChapters?: number;
  bookCompleted?: boolean;
}) {
  useSheetSurface(visible);
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();

  if (!visible) return null;

  const pick = VERSES[new Date().getDate() % VERSES.length];
  const dateLine = new Date().toLocaleDateString(localeFor(lang), { year: 'numeric', month: 'long', day: 'numeric' });
  const accent = bookCompleted ? GOLD : ROSE;
  const hasBookStats = Boolean(bookName && totalChapters && totalChapters > 0 && typeof readCount === 'number');
  const pct = hasBookStats ? Math.min(100, Math.round((readCount! / totalChapters!) * 100)) : 0;
  const prevPct = hasBookStats ? Math.max(0, Math.round(((readCount! - 1) / totalChapters!) * 100)) : 0;

  return (
    <Modal visible transparent={false} animationType="fade" onRequestClose={onClose}>
      <View style={[styles.root, { paddingTop: Math.max(40, insets.top + 16), paddingBottom: Math.max(insets.bottom, 16) + 22 }]}>
        <CelebrationConfetti active />

        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.center}
          style={{ flex: 1, width: '100%' }}
        >
          <CelebrationBadgeHero size={bookCompleted ? 172 : 154} delay={40}>
            <BadgeIcon
              id="scripture.first"
              iconKey={bookCompleted ? 'award' : 'book-open'}
              rarity={bookCompleted ? 'legendary' : 'rare'}
              size={bookCompleted ? 156 : 140}
              shine
            />
          </CelebrationBadgeHero>

          <StaggerReveal delay={170} distance={18} spring style={styles.textBlock}>
            <Text style={styles.title}>
              {bookCompleted ? t('wellDone.bookCompleteTitle') : t('wellDone.title')}
            </Text>
            <Text style={[styles.subtitle, { marginTop: 12 }]}>{t('wellDone.subtitle')}</Text>

            {hasBookStats && (
              <View style={styles.bookProgressWrap}>
                <Text style={[styles.bookProgressLabel, bookCompleted && { color: GOLD }]}>
                  {t('wellDone.bookProgress', { book: bookName!, read: readCount!, total: totalChapters! })}
                </Text>
                <AnimatedProgressBar
                  pct={pct}
                  prevPct={prevPct}
                  delay={320}
                  duration={820}
                  color={accent}
                  height={9}
                  shimmer
                  style={styles.bookProgressBar}
                />
              </View>
            )}

            <Text style={styles.verseRef}>{t(pick.refKey)}</Text>
            <Text style={styles.verseText}>{t(pick.textKey)}</Text>
            <Text style={styles.date}>{dateLine}</Text>
          </StaggerReveal>
        </ScrollView>

        <StaggerReveal delay={340} distance={16} style={{ width: '100%', paddingTop: 12 }}>
          <TouchableOpacity onPress={onClose} activeOpacity={0.9} style={[styles.cta, { backgroundColor: ROSE }]}>
            <Text style={styles.ctaText}>{t('wellDone.return')}</Text>
          </TouchableOpacity>
        </StaggerReveal>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG, paddingHorizontal: P + 8, paddingBottom: 34, paddingTop: 40 },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 12 },
  stage: {
    width: 220,
    height: 170,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medal: {
    width: 108, height: 108, borderRadius: 54, backgroundColor: ROSE,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: ROSE,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 6,
  },
  medalRing: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 54, borderWidth: 5, borderColor: 'rgba(230,63,105,0.22)',
    transform: [{ scale: 1.18 }],
  },
  textBlock: { alignItems: 'center', marginTop: 14, width: '100%' },
  title: {
    fontSize: 32, color: TXT, textAlign: 'center',
    fontFamily: FONTS.loraBold, fontWeight: '600',
  },
  divider: {
    width: 148, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(30,27,46,0.22)',
    marginTop: 14, marginBottom: 14,
  },
  subtitle: {
    fontSize: 18.5, color: TXT, textAlign: 'center',
    fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.4,
  },
  bookProgressWrap: {
    width: '86%',
    alignItems: 'center',
    marginTop: 16,
  },
  bookProgressLabel: {
    fontSize: 14,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    letterSpacing: 0.3,
    marginBottom: 7,
  },
  bookProgressBar: {
    width: '100%',
  },
  verseRef: {
    fontSize: 15, color: TXTSUB, marginTop: 18,
    fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.5,
  },
  verseText: {
    fontSize: 18, lineHeight: 28, color: TXT, textAlign: 'center',
    fontFamily: FONTS.lora, marginTop: 8, paddingHorizontal: 10,
  },
  date: {
    fontSize: 15, color: TXTSUB, marginTop: 16,
    fontFamily: FONTS.lato, letterSpacing: 0.4,
  },
  cta: {
    height: 54, borderRadius: BTN_RADIUS, backgroundColor: ROSE,
    alignItems: 'center', justifyContent: 'center',
  },
  ctaText: { color: '#FFFFFF', fontSize: 18, fontFamily: FONTS.sansBold, fontWeight: '700', letterSpacing: 0.4 },
});
