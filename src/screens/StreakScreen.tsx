import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import LottieView from 'lottie-react-native';
import { ROSE, ROSE_WASH, GOLD, TXT, TXTSUB, P, FONTS, CARD_RADIUS } from '../constants/theme';
import {
  AnimatedProgressBar,
  MilestoneRays,
  RollingNumber,
  StaggerReveal,
} from '../components/shared/CelebrationMotion';
import { DAYS } from '../constants/data';
import { useT } from '../i18n/useT';
import { useUILanguage, type UILanguageCode } from '../state/UILanguageContext';
import { localeFor } from '../i18n/locale';

// Lato — non-title body sans. Two weights bundled (400 / 700); prior
// Medium (500) usages collapse onto Regular.
const LATO_REG = 'Lato_400Regular';
const LATO_BOLD = 'Lato_700Bold';
import DayCircle from '../components/shared/DayCircle';
import FireFlame from '../components/shared/FireFlame';
import { usePrayer } from '../state/PrayerContext';
import { usePremium } from '../state/PremiumContext';
import { prayerKindAt } from '../state/prayerClock';
import GraceReconnectSheet from '../components/GraceReconnectSheet';
import { useIsFocused } from '@react-navigation/native';
import { useStreakGuide } from '../state/StreakGuideContext';
import type { RootStackScreenProps } from '../navigation/types';

// Animated hero flame (user's FireStreak Lottie, extracted from dotLottie to
// plain JSON). Replaces the static FireFlame SVG for the BIG flame only —
// the small milestone/day-circle flames stay on the lightweight SVG.
// Source comp is 500×690, so width = height × 0.725 keeps its aspect.
const LOTTIE_FIRE = require('../../assets/lottie/fire-streak.json');

function splitDate(s: string): string {
  return s.split(',').map(p => p.trim()).filter(Boolean).join('\n');
}

// Format an ISO 'YYYY-MM-DD' as "Mon DD, YYYY"; em-dash when no streak yet.
function formatStreakStart(iso: string | null, lang: UILanguageCode): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString(localeFor(lang), {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}

// Levels + names live in constants/streakLevels — shared with StreakDailyHost
// (which keys them off currentStreak rather than this screen's totalComplete).
import { streakLevel, LEVEL_INFO } from '../constants/streakLevels';

function flameSizeForLevel(level: number) {
  // Floor raised (0.55→0.78, 0.72→0.86) so the low-streak flame isn't dwarfed
  // by the 74px streak number beside it; still grows with the level.
  const s = level >= 5 ? 1.12 : level >= 4 ? 1.0 : level >= 3 ? 0.92 : level >= 2 ? 0.86 : 0.78;
  return Math.round(172 * s);
}

export default function StreakScreen({ navigation }: RootStackScreenProps<'Streak'>) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const { mDone, eDone, totalComplete, currentStreak, maxStreak, firstPrayedDate, wasCompleteOn, markDone } = usePrayer();
  const { hasPremium, graceRestoresLeft, consumeGraceRestore } = usePremium();
  const [info, setInfo] = useState(false);
  const [showGrace, setShowGrace] = useState(false);

  // ── Rookie streak guide, step 2 ──────────────────────────────────────────
  // This screen owns the milestone card the guide spotlights, the focus flag
  // that gates its overlay, and the way from its final CTA into a prayer flow.
  const guide = useStreakGuide();
  const isFocused = useIsFocused();
  const milestoneCardRef = useRef<View>(null);
  const setStreakFocused = guide.setStreakFocused;
  useEffect(() => {
    setStreakFocused(isFocused);
    return () => setStreakFocused(false);
  }, [isFocused, setStreakFocused]);
  useEffect(() => {
    guide.registerMilestoneMeasurer(milestoneCardRef);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setStartPrayer = guide.setStartPrayerHandler;
  useEffect(() => {
    setStartPrayer((kind) => navigation.navigate('PrayerFlow', { kind }));
  }, [setStartPrayer, navigation]);
  // Backing out (gesture, header chevron) while step 2 is up ends the guide —
  // a stage armed under some other screen is a stuck scrim waiting to happen.
  // The final CTA is safe: it dismisses BEFORE it navigates.
  useEffect(() => {
    if (!isFocused && guide.stage === 'step2') guide.dismiss('left_streak');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, guide.stage]);
  // Headline number = total days at 100 % progress. Flame level scales with it.
  const lvl = streakLevel(totalComplete);
  const next = LEVEL_INFO[lvl].next;
  const remaining = Math.max(0, next - totalComplete);

  // Build the current week's date keys (Sun → Sat) so the day row reflects
  // the same record source as the headline streak number.
  const today = new Date();
  const TODAY_IDX = today.getDay();
  const weekKeys = (() => {
    const sunday = new Date(today);
    sunday.setDate(today.getDate() - TODAY_IDX);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(sunday);
      d.setDate(sunday.getDate() + i);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    });
  })();
  const completeThisWeek = weekKeys.filter(k => wasCompleteOn(k)).length;
  const yesterdayYmd = (() => {
    const d = new Date(today);
    d.setDate(today.getDate() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  const canGraceReconnect = totalComplete > 0 && currentStreak === 0 && !wasCompleteOn(yesterdayYmd);

  // Mirrors PlanProgressCard 1:1 per user — same bg / radius as the
  // home-screen "Plans In Progress" card; flat (no shadow, no border) like
  // every standing card app-wide (per user — elevation read as a grey frame).
  const card = {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
          <Text style={styles.backArrow}>‹</Text>
        </TouchableOpacity>
        {/* Was "DAY STREAK"; renamed to match the big-number label below
            since both describe the lifetime `totalComplete`, not an active
            streak. The legitimate streak number lives in the "Max streak"
            stat further down the page. */}
        <Text style={styles.headerTitle}>{t('streak.daysPrayed')}</Text>
        <TouchableOpacity onPress={() => setInfo(v => !v)} style={styles.headerBtn}>
          <Text style={styles.infoIcon}>ⓘ</Text>
        </TouchableOpacity>
      </View>

      {info && (
        <TouchableOpacity style={styles.infoOverlay} onPress={() => setInfo(false)} activeOpacity={1}>
          <TouchableOpacity activeOpacity={1} style={styles.infoCard}>
            {/* hitSlop 10 → 18: the 32-px ✕ was genuinely hard to hit (per
                user) — effective touch target now ≈ 68×68, comfortably above
                the 48-px Android minimum. */}
            <TouchableOpacity onPress={() => setInfo(false)} hitSlop={18} style={styles.infoClose}>
              <Feather name="x" size={20} color={TXT} />
            </TouchableOpacity>
            <Text style={styles.infoTitle}>{t('streak.info.title')}</Text>
            <Text style={styles.infoBody}>{t('streak.info.body1')}</Text>
            <Text style={[styles.infoBody, { marginTop: 14 }]}>{t('streak.info.body2')}</Text>
          </TouchableOpacity>
        </TouchableOpacity>
      )}

      <ScrollView showsVerticalScrollIndicator={false}>
        <StaggerReveal delay={0} distance={18} scaleFrom={0.85} spring style={styles.flameSection}>
          <View style={styles.flameStage}>
            <MilestoneRays size={220} color={GOLD} haloColor="rgba(240,179,58,0.16)" style={StyleSheet.absoluteFillObject} />
            <LottieView
              source={LOTTIE_FIRE}
              autoPlay
              loop
              style={{
                width: Math.round(flameSizeForLevel(lvl) * 0.725),
                height: flameSizeForLevel(lvl),
              }}
            />
          </View>
          <View style={styles.streakNumRow}>
            <RollingNumber
              value={totalComplete}
              from={Math.max(0, totalComplete - Math.min(totalComplete, 18))}
              duration={640}
              delay={120}
              style={styles.streakNum}
            />
            <Text style={styles.streakLabel}>{t('streak.daysPrayedTwoLine')}</Text>
          </View>
        </StaggerReveal>

        <StaggerReveal delay={90} distance={16} style={styles.statsRow}>
          <View style={styles.statItem}>
            <View style={styles.statValueWrap}>
              <Text style={styles.statValueDate}>{splitDate(formatStreakStart(firstPrayedDate, lang))}</Text>
            </View>
            <Text style={styles.statLabel}>{t('streak.stat.started')}</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <View style={styles.statValueWrap}>
              <Text style={styles.statValue}>{t(LEVEL_INFO[lvl].nameKey)}</Text>
            </View>
            <Text style={styles.statLabel}>{t('streak.stat.prayerStreak')}</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <View style={styles.statValueWrap}>
              <Text style={styles.statValueXL}>{maxStreak}</Text>
            </View>
            <Text style={styles.statLabel}>{t('streak.stat.maxStreak')}</Text>
          </View>
        </StaggerReveal>

        {/* This Week */}
        <StaggerReveal delay={170} distance={16} style={styles.sectionPad}>
          <View style={[card, styles.weekCard]}>
            <View style={styles.weekHeader}>
              <Text style={styles.weekTitle}>{t('streak.thisWeek')}</Text>
              <Text style={styles.weekSub}>{t('streak.thisWeek.count', { n: completeThisWeek })}</Text>
            </View>
            <View style={styles.weekDays}>
              {DAYS.map((d, i) => {
                const isToday = i === TODAY_IDX;
                const done = wasCompleteOn(weekKeys[i]);
                const half = isToday && (mDone || eDone) && !(mDone && eDone);
                return <DayCircle key={d} label={d} done={done} half={half} isToday={isToday} morning={true} />;
              })}
            </View>
          </View>
        </StaggerReveal>

        <StaggerReveal delay={250} distance={16} style={styles.sectionPad}>
          <View ref={milestoneCardRef} collapsable={false} style={[card, styles.milestoneCard]}>
            <View style={styles.milestoneRow}>
              <View style={styles.milestoneFlame}>
                <FireFlame size={40} />
                <Text style={styles.milestoneDays}>{totalComplete}</Text>
              </View>

              <View style={styles.milestoneMiddle}>
                <Text style={styles.milestoneMoreDays}>{t('streak.milestone.moreDays', { n: remaining })}</Text>
                <AnimatedProgressBar
                  pct={Math.min(100, (totalComplete / next) * 100)}
                  prevPct={0}
                  delay={340}
                  duration={800}
                  color={ROSE}
                  trackColor="rgba(30,27,46,0.08)"
                  height={7}
                  shimmer
                  style={{ width: '100%' }}
                />
                <Text style={styles.milestoneCaption}>{t('streak.milestone.unlock')}</Text>
              </View>

              <View style={styles.milestoneFlame}>
                <FireFlame size={40} opacity={0.55} />
                <Text style={[styles.milestoneDays, { color: TXTSUB }]}>{next}</Text>
              </View>
            </View>
          </View>
        </StaggerReveal>

        {/* Gentle Grace Reconnect card when a returning reader missed yesterday */}
        {canGraceReconnect && (
          <StaggerReveal delay={290} distance={14} style={styles.sectionPad}>
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => setShowGrace(true)}
              style={styles.graceCard}
            >
              <View style={styles.graceIcon}>
                <Feather name="sunrise" size={20} color={ROSE} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.graceTitle}>{t('graceReconnect.card.title')}</Text>
                <Text style={styles.graceSub}>{t('graceReconnect.card.sub')}</Text>
              </View>
              <Feather name="chevron-right" size={18} color={ROSE} />
            </TouchableOpacity>
          </StaggerReveal>
        )}

        {/* Footer */}
        <StaggerReveal delay={330} distance={14} style={styles.footerCard}>
          <Text style={styles.footerTitle}>{t('streak.footer.title')}</Text>
          <Text style={styles.footerBody}>{t('streak.footer.body')}</Text>
        </StaggerReveal>

        <View style={{ height: 146 }} />
      </ScrollView>

      {showGrace && (
        <GraceReconnectSheet
          hasPremium={hasPremium}
          graceRestoresLeft={graceRestoresLeft}
          onPrayNow={() => {
            setShowGrace(false);
            navigation.navigate('PrayerFlow', { kind: prayerKindAt() });
          }}
          onInstantRestore={() => {
            if (consumeGraceRestore()) {
              markDone('morning', yesterdayYmd);
              markDone('evening', yesterdayYmd);
            }
            setShowGrace(false);
          }}
          onUpgrade={() => {
            setShowGrace(false);
            navigation.navigate('RemoveAds', { source: 'grace' });
          }}
          onClose={() => setShowGrace(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    // Slightly cooler / grayer than the theme BG (#FBF7F6) per user — the
    // large warm flame above makes the page read as "peachy" with the
    // standard rose-leaning off-white, so this screen drops the red bias
    // to land at a more neutral gray-white.
    backgroundColor: '#F6F4F3',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: P,
    paddingBottom: 9,
  },
  headerBtn: {
    // 39×41 read visibly egg-shaped on the ⓘ button (per user) — locked to a
    // true circle.
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.7)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backArrow: { fontSize: 26, color: TXT, lineHeight: 32 },
  infoIcon: { fontSize: 19, color: TXT },
  headerTitle: {                                                                 // mirrors PlanScreen.heading ("My Plans") 1:1 per user
    fontSize: 25.31,
    fontWeight: '600',
    color: TXT,
    fontFamily: FONTS.loraBold,
  },
  infoOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 5,
    backgroundColor: 'rgba(30,27,46,0.45)',
    alignItems: 'stretch',
    justifyContent: 'center',
    padding: 25,
  },
  infoCard: {
    maxHeight: '88%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 24,
    paddingTop: 30,                                                              // 50 → 30 (-20 px top margin per user)
    paddingBottom: 28,
  },
  infoClose: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(30,27,46,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoTitle: {                                                                   // Lora 600 per user
    fontSize: 21,
    fontWeight: '600',
    fontFamily: FONTS.loraBold,
    color: TXT,
    marginBottom: 14,
  },
  infoBody: {
    fontSize: 16,                    // +10% from 14.5
    fontFamily: LATO_REG, letterSpacing: 0.4,
    lineHeight: 23.4,                                                            // 26 → 23.4 (-10 % per user)
    color: TXTSUB,
  },
  flameSection: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: -1,                                                           // 7 → -1 (-8 px to the row below per user)
  },
  flameStage: {
    width: 220,
    minHeight: 170,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Big numeral + two-line "Days\nPrayed" caption sit side-by-side, left
  // numeral / right caption (left-aligned), vertically centred.
  streakNumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 5,
  },
  streakNum: {
    fontSize: 74,
    fontWeight: '700',
    color: TXT,
    lineHeight: 77,
  },
  streakLabel: {                                                                 // 13 → 13.65 (+5 % per user). Left-aligned, wraps to two lines via \n in the JSX.
    fontSize: 13.65,
    fontWeight: '700',
    color: TXT,
    letterSpacing: 2.4,
    textAlign: 'left',
    lineHeight: 17,
  },
  // Stats row: +5 px above (between "DAY STREAK" label and these stats),
  //            +6 px below (between these stats and the white THIS WEEK card).
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: P,
    paddingTop: 35,                  // 30 → 35 (+5 px)
    paddingBottom: 27,                // 21 → 27 (+6 px)
    gap: 9,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  // Fixed-height wrap so single-line values vertically center against the two-line date.
  statValueWrap: {
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 7,
  },
  statValue: {                                                                   // Lora 600 per user
    fontSize: 19,
    fontWeight: '600',
    fontFamily: FONTS.loraBold,
    color: TXT,
    textAlign: 'center',
  },
  statValueXL: {                                                                 // Lora 600 per user
    fontSize: 23,
    fontWeight: '600',
    fontFamily: FONTS.loraBold,
    color: TXT,
    textAlign: 'center',
  },
  statValueDate: {                                                               // Lora 600 per user
    fontSize: 16,
    fontWeight: '600',
    fontFamily: FONTS.loraBold,
    color: TXT,
    textAlign: 'center',
    lineHeight: 22,
  },
  statLabel: {                       // "Streak started" / "Prayer streak" / "Max streak": +10% from 12
    fontSize: 13,
    fontFamily: LATO_REG,
    color: TXTSUB,
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  statDivider: {
    width: 1,
    backgroundColor: 'rgba(30,27,46,0.10)',
  },
  sectionPad: {
    paddingHorizontal: P,
    paddingTop: 5,
    paddingBottom: 12,                                                           // 22 → 12 (-10 px between the two cards per user)
  },
  weekCard: {
    padding: 20,
    paddingTop: 16,                                                              // 20 → 16 (-4 px gap from card top to "This Week" per user)
    paddingBottom: 20,
    // Both cards locked to the same height so the home / milestone rhythm
    // matches per user. Tall enough to comfortably fit the 7-day circle row
    // + header in week-card AND the flame / progress / caption stack in
    // milestone-card.
    minHeight: 135,                                                              // 150 → 135 (-10 % per user; matches milestoneCard so the stack stays even)
    justifyContent: 'space-between',
  },
  weekHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,                                                            // 23 → 14 — header sat too far from the SU–SA row per user
  },
  weekTitle: {                                                                   // 16 → 19.2 (+20 % per user). Lora 600.
    fontSize: 19.2,
    fontWeight: '600',
    color: TXT,
    fontFamily: FONTS.loraBold,
  },
  weekSub: {
    fontSize: 12,
    color: TXTSUB,
    letterSpacing: 0.3,
  },
  weekDays: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  milestoneCard: {
    padding: 19,
    paddingHorizontal: 14,
    minHeight: 135,                                                              // 150 → 135 (-10 %), stays equal to weekCard per user
    justifyContent: 'center',
  },
  // Bare flames now hug the edges; the middle column expands to fill
  // whatever's left, giving the progress bar and caption full width.
  milestoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,                            // 15 → 8 (flames are smaller without circles)
  },
  milestoneFlame: {
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
    width: 44,                         // fixed slot so the row balances symmetrically
  },
  milestoneDays: {
    fontSize: 18,
    fontFamily: LATO_BOLD, letterSpacing: 0.4,
    color: TXT,
  },
  milestoneMiddle: {
    flex: 1,
    alignItems: 'center',
    gap: 7,
  },
  milestoneMoreDays: {                                                           // matches weekTitle size per user (19.2 Lora 600)
    fontSize: 19.2,
    fontWeight: '600',
    fontFamily: FONTS.loraBold,
    color: TXT,
    textAlign: 'center',
  },
  milestoneTrack: {
    width: '100%',
    height: 7,
    borderRadius: 6,
    backgroundColor: 'rgba(30,27,46,0.08)',
    overflow: 'hidden',
  },
  milestoneFill: {
    height: '100%',
    borderRadius: 6,
  },
  milestoneCaption: {
    fontSize: 14,
    fontFamily: LATO_REG, letterSpacing: 0.4,
    color: TXTSUB,
    textAlign: 'center',
    lineHeight: 20,
  },
  footerCard: {
    paddingHorizontal: P + 10,                                                   // +10 px both sides per user (so the two lines sit further from the screen edges)
    paddingTop: 19,                                                              // 29 → 19 (-10 px top margin per user)
    paddingBottom: 19,
  },
  footerTitle: {                                                                 // medium-dark grey per user (between TXT and TXTSUB), centered
    fontSize: 16.56,
    fontFamily: LATO_REG, letterSpacing: 0.5,
    color: 'rgba(30,27,46,0.78)',
    marginBottom: 9,
    textAlign: 'center',
  },
  footerBody: {                                                                  // centered per user
    fontSize: 14,
    fontFamily: LATO_REG, letterSpacing: 0.4,
    color: TXTSUB,
    lineHeight: 20.7,
    textAlign: 'center',
  },
  graceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS + 4,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1.2,
    borderColor: `${ROSE}33`,
  },
  graceIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: ROSE_WASH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  graceTitle: {
    fontSize: 16,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
  },
  graceSub: {
    marginTop: 2,
    fontSize: 13,
    fontFamily: LATO_REG,
    color: TXTSUB,
    lineHeight: 18,
  },
});
