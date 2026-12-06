import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  Modal,
  Platform,
  Share,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, Ellipse, Line, Path, Polygon, Polyline, RadialGradient, Stop } from 'react-native-svg';
import Animated, {
  Extrapolation,
  FadeIn,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { safeEntering } from '../utils/safeEntering';
import { BG, GREEN_DONE, ROSE, ROSE_WASH, TXT, TXTSUB } from '../constants/theme';
import { useFeaturedPlans } from '../state/FeaturedPlansContext';
import { usePlanCompletion } from '../state/PlanCompletionContext';
import { useTranslation } from '../state/TranslationsContext';
import { bookCodeToSlug, parseVerseRange } from '../constants/bibleBookCode';
import { fetchChapter } from '../services/bibleService';
import type { FullPlan, PlanSection, PlanVerseRef } from '../services/featuredPlansService';
import type { RootStackScreenProps } from '../navigation/types';
import { detailStyles as ds } from './planDetailStyles';
import { cfImage } from '../services/cfImage';
import { PLAN_COVER_CDN_BASE } from '../constants/plansApi';
import { GO_HOST } from '../navigation/deepLinkRoutes';
import { useT } from '../i18n/useT';
import { localeFor } from '../i18n/locale';
import { useUILanguage } from '../state/UILanguageContext';
import { useShare } from '../state/ShareContext';
import { useSheetSurface } from '../state/promptSurface';
import { logEvent } from '../services/firebase';
import { tallyRender } from '../services/renderStorm';

// Unified plan accent: every plan uses luminous brand ROSE for active/selected
// accents and gentle sage GREEN_DONE for completed days.
const PLAN_DONE = GREEN_DONE;
const ROSE_HI = '#F2557E';

// 5-column × 3-row Daily Plan grid geometry (5 + 5 + 4 for 14-day plans).
const GRID_COLS = 5;
const GRID_PAGE_SIZE = 15;

// Bespoke 3D rose-gold sculpted icons bundled as lightweight RGBA WebPs.
const ICON_DAILY_WALK = require('../../assets/plan/icon-daily-walk.webp');
const ICON_SCRIPTURE_BOOK = require('../../assets/plan/icon-scripture-book.webp');

// Full-width detail hero with Cloudflare right-sizing + original-URL fallback.
function HeroCover({ uri, blurRadius }: { uri: string; blurRadius?: number }) {
  const [transformFailed, setTransformFailed] = useState(false);
  const src = transformFailed ? uri : cfImage(uri, Dimensions.get('window').width);
  return (
    <Image
      source={{ uri: src }}
      style={{ width: '100%', height: '100%' }}
      resizeMode="cover"
      blurRadius={blurRadius}
      onError={() => { if (!transformFailed) setTransformFailed(true); }}
    />
  );
}

// Feathery cloud melt transitioning the bottom of the hero or collapsed mist
// header seamlessly into the #FBF7F6 blush-ivory canvas with zero grey scrim.
function CloudFeatherFade({ height, idPrefix }: { height: number; idPrefix: string }) {
  return (
    <View
      pointerEvents="none"
      style={height >= 90 ? ds.heroCloudWrap : ds.collapsedCloudWrap}
    >
      <LinearGradient
        colors={['rgba(251,247,246,0)', 'rgba(251,247,246,0.34)', 'rgba(251,247,246,0.78)', BG]}
        locations={[0, 0.42, 0.78, 1]}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
      />
      <Svg
        width="100%"
        height={height}
        viewBox={`0 0 390 ${height}`}
        preserveAspectRatio="none"
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}
      >
        <Defs>
          <RadialGradient id={`${idPrefix}CloudL`} cx="16%" cy="94%" rx="38%" ry="72%">
            <Stop offset="0%" stopColor={BG} stopOpacity="1" />
            <Stop offset="54%" stopColor={BG} stopOpacity="0.88" />
            <Stop offset="100%" stopColor={BG} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id={`${idPrefix}CloudC`} cx="48%" cy="98%" rx="42%" ry="78%">
            <Stop offset="0%" stopColor={BG} stopOpacity="1" />
            <Stop offset="56%" stopColor={BG} stopOpacity="0.88" />
            <Stop offset="100%" stopColor={BG} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id={`${idPrefix}CloudR`} cx="84%" cy="92%" rx="38%" ry="74%">
            <Stop offset="0%" stopColor={BG} stopOpacity="1" />
            <Stop offset="54%" stopColor={BG} stopOpacity="0.88" />
            <Stop offset="100%" stopColor={BG} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Ellipse cx="62" cy={height * 0.94} rx="148" ry={height * 0.72} fill={`url(#${idPrefix}CloudL)`} />
        <Ellipse cx="188" cy={height * 0.98} rx="164" ry={height * 0.78} fill={`url(#${idPrefix}CloudC)`} />
        <Ellipse cx="328" cy={height * 0.92} rx="148" ry={height * 0.74} fill={`url(#${idPrefix}CloudR)`} />
      </Svg>
    </View>
  );
}

// Bold crisp Back chevron matching the approved frosted-white circular nav control.
function BackChevronIcon() {
  return (
    <Svg width={23} height={23} viewBox="0 0 24 24" fill="none">
      <Polyline
        points="15 18 9 12 15 6"
        stroke={TXT}
        strokeWidth={2.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

// Bold crisp iOS-style Share icon matching the approved frosted-white circular nav control.
function ShareUploadIcon() {
  return (
    <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"
        stroke={TXT}
        strokeWidth={2.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Polyline
        points="16 6 12 2 8 6"
        stroke={TXT}
        strokeWidth={2.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Line
        x1="12"
        y1="2"
        x2="12"
        y2="15"
        stroke={TXT}
        strokeWidth={2.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export default function FeaturedPlanDetail({ route, navigation }: RootStackScreenProps<'FeaturedPlanDetail'>) {
  tallyRender('FeaturedPlanDetail');
  const t = useT();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const { slug } = route.params;

  // select_content (Firebase Recommended) — top of the browse→start→finish plan
  // funnel: fires when the user opens a plan's detail page.
  useEffect(() => { logEvent('select_content', { content_type: 'plan', item_id: slug }); }, [slug]);

  const { getSummary, loadPlan, loadedPlans } = useFeaturedPlans();
  const { isDayComplete, records } = usePlanCompletion();
  const { current: translation } = useTranslation();
  const { lang: uiLang } = useUILanguage();
  const { recordShare } = useShare();
  const summary = getSummary(slug);

  // Lazy-fetch the full plan body (sections, walk titles, verse_wall) once;
  // the bundled summary already powers the hero / stat card / day grid.
  const [plan, setPlan] = useState<FullPlan | null>(loadedPlans[slug] || null);
  const [loadError, setLoadError] = useState(false);

  // Clear local snapshot when language or route slug changes so the matching
  // plan body always loads cleanly (guards deep-link slug swaps in place).
  const planKeyRef = useRef(`${uiLang}:${slug}`);
  useEffect(() => {
    const key = `${uiLang}:${slug}`;
    if (planKeyRef.current === key) return;
    planKeyRef.current = key;
    setLoadError(false);
    setPlan(loadedPlans[slug] || null);
  }, [uiLang, slug, loadedPlans]);

  useEffect(() => {
    if (plan && plan.slug === slug) return;
    let alive = true;
    loadPlan(slug)
      .then((next) => { if (alive) setPlan(next); })
      .catch(() => { if (alive) setLoadError(true); });
    return () => { alive = false; };
  }, [slug, plan, loadPlan]);

  const retryLoad = useCallback(() => {
    setLoadError(false);
    loadPlan(slug).then(setPlan).catch(() => setLoadError(true));
  }, [slug, loadPlan]);

  // Warm the per-chapter fetchChapter cache for every verse_wall reference
  // so tapping into PlanDayWalk renders without a spinner.
  useEffect(() => {
    if (!plan) return;
    const seen = new Set<string>();
    const refs: { bookSlug: string; chapter: number }[] = [];
    for (const day of plan.days) {
      for (const section of day.sections) {
        const verses: PlanVerseRef[] = section.type === 'verse_wall'
          ? section.verses
          : section.type === 'scripture_focus' ? [section.verse] : [];
        for (const v of verses) {
          const bookSlug = bookCodeToSlug(v.bookCode);
          if (!bookSlug) continue;
          const key = `${bookSlug}:${v.chapter}`;
          if (seen.has(key)) continue;
          seen.add(key);
          refs.push({ bookSlug, chapter: v.chapter });
        }
      }
    }
    for (const { bookSlug, chapter } of refs) {
      fetchChapter(translation.id, translation.source, bookSlug, chapter).catch(() => {});
    }
  }, [plan, translation.id, translation.source]);

  // null = no manual selection yet → fall back to the computed default day
  // (first incomplete). A day tap sets it and pins the user's choice.
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  // Day pending an out-of-schedule read confirmation (null = dialog hidden).
  const [confirmDay, setConfirmDay] = useState<number | null>(null);
  useSheetSurface(confirmDay != null);
  // Active 15-day page index for plans longer than 15 days (21 / 30 / 31 / 90d).
  const [manualGridPage, setManualGridPage] = useState<number | null>(null);

  // Reset per-plan selection state if the route slug changes in place.
  useEffect(() => {
    setActiveIdx(null);
    setManualGridPage(null);
  }, [slug]);

  // Scroll-driven collapsing cloud-mist header geometry & animations.
  const heroHeight = Math.round(insets.top + 312);
  const collapsedHeight = Math.round(insets.top + 70);
  const fadeEnd = Math.max(80, heroHeight - collapsedHeight);
  const fadeStart = Math.max(20, fadeEnd - 56);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  const collapsedHeaderStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [fadeStart, fadeEnd], [0, 1], Extrapolation.CLAMP),
  }));

  const heroParallaxStyle = useAnimatedStyle(() => {
    if (reduceMotion) return {};
    const ty = interpolate(scrollY.value, [0, heroHeight], [0, heroHeight * 0.24], Extrapolation.CLAMP);
    const scale = interpolate(scrollY.value, [-120, 0], [1.14, 1], Extrapolation.CLAMP);
    return { transform: [{ translateY: ty }, { scale }] };
  });

  const duration = summary?.duration ?? 0;

  // Day cells: number, honest completion/projected date, walk title, verses.
  const days = useMemo(() => {
    if (duration <= 0) return [];
    const rec = records[slug];
    const startedAt = rec?.firstStartedAt;
    const legacyAnchor = startedAt ? new Date(startedAt) : new Date();
    const dayDates = rec?.dayDates ?? {};
    const doneSet = new Set(rec?.completedDays ?? []);
    const today = new Date();
    const todayStr = today.toDateString();
    const locale = localeFor(uiLang);
    const fromYmd = (ymd: string): Date | null => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
      return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : null;
    };
    let futureOffset = 0;
    return Array.from({ length: duration }, (_, i) => {
      const dayNo = i + 1;
      let d: Date;
      if (doneSet.has(dayNo)) {
        const real = fromYmd(dayDates[dayNo] ?? '');
        d = real ?? new Date(legacyAnchor.getFullYear(), legacyAnchor.getMonth(), legacyAnchor.getDate() + i, 12);
      } else {
        d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + futureOffset, 12);
        futureOffset += 1;
      }
      const content = plan?.days.find(x => x.day === dayNo);
      const verseWall = content?.sections.find(s => s.type === 'verse_wall') as
        Extract<PlanSection, { type: 'verse_wall' }> | undefined;
      return {
        n: dayNo,
        label: d.toLocaleDateString(locale, { month: 'short', day: 'numeric' }),
        isToday: d.toDateString() === todayStr,
        walk: content?.title || t('plan.dayN', { n: dayNo }),
        verses: (verseWall?.verses || []) as PlanVerseRef[],
      };
    });
  }, [duration, plan, uiLang, records, slug, t]);

  // Default selected day = first day not yet completed.
  const defaultIdx = useMemo(() => {
    const done = records[slug]?.completedDays || [];
    for (let i = 0; i < duration; i++) {
      if (!done.includes(i + 1)) return i;
    }
    return Math.max(0, duration - 1);
  }, [records, slug, duration]);

  const selIdx = activeIdx ?? defaultIdx;
  const cur = days[selIdx];
  const todayIdx = useMemo(() => days.findIndex(d => d.isToday), [days]);

  const completedDays = records[slug]?.completedDays || [];
  const hasStarted = completedDays.length > 0;
  const nextUnreadDay = useMemo(() => {
    for (let d = 1; d <= duration; d++) {
      if (!completedDays.includes(d)) return d;
    }
    return null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completedDays.join(','), duration]);

  const totalPages = Math.max(1, Math.ceil(days.length / GRID_PAGE_SIZE));
  const activeGridPage = Math.min(totalPages - 1, manualGridPage ?? Math.floor(selIdx / GRID_PAGE_SIZE));

  const gridRows = useMemo(() => {
    const start = activeGridPage * GRID_PAGE_SIZE;
    const slice = days.slice(start, start + GRID_PAGE_SIZE);
    const rows: Array<Array<{ item: (typeof days)[number]; idx: number } | null>> = [];
    for (let r = 0; r < slice.length; r += GRID_COLS) {
      const row: Array<{ item: (typeof days)[number]; idx: number } | null> = [];
      for (let c = 0; c < GRID_COLS; c++) {
        const item = slice[r + c];
        row.push(item ? { item, idx: start + r + c } : null);
      }
      rows.push(row);
    }
    return rows;
  }, [days, activeGridPage]);

  if (!summary || !cur) {
    return (
      <View style={[ds.screen, { paddingTop: insets.top + 8, paddingHorizontal: 17 }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={ds.navBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
        >
          <BackChevronIcon />
        </TouchableOpacity>
        <Text style={{ marginTop: 18, color: TXTSUB }}>{t('plan.notFound')}</Text>
      </View>
    );
  }

  const ac = ROSE;
  const coverUri = `${PLAN_COVER_CDN_BASE}/${summary.slug}.webp`;
  const collapsedBlur = Platform.OS === 'ios' ? 16 : 8;
  const ctaContinues = hasStarted && nextUnreadDay != null;

  const goToDay = (n: number) => navigation.navigate('PlanDayWalk', { slug, day: n });
  const startActiveDay = () => {
    if (todayIdx >= 0 && selIdx !== todayIdx) {
      setConfirmDay(cur.n);
      return;
    }
    goToDay(cur.n);
  };
  const onCtaPress = () => goToDay(ctaContinues ? nextUnreadDay! : 1);

  const onSharePlan = () => {
    const deepLink = `https://${GO_HOST}/go?to=${encodeURIComponent(`plan/${slug}`)}`;
    const message = `${summary.title}\n\n${t('planDetail.share.openInApp')} ${deepLink}`;
    logEvent('share', { content_type: 'plan', item_id: slug });
    Share.share({ message })
      .then((res) => { if (res.action === Share.sharedAction) recordShare(); })
      .catch(() => {});
  };

  const onVerseTap = (v: PlanVerseRef) => {
    const bookSlug = bookCodeToSlug(v.bookCode);
    if (!bookSlug) return;
    const { start, end } = parseVerseRange(v.verses);
    navigation.navigate('PlanVerseRead', {
      focus: { bookSlug, chapter: v.chapter, verseStart: start, verseEnd: end },
      planSlug: slug,
      day: cur.n,
    });
  };

  const durationText = summary.duration === 1
    ? t('plan.dayCount.one')
    : t('plan.dayCount.other', { n: summary.duration });
  const paceText = summary.minutes
    ? t('planDetail.stat.minValue', { min: summary.minutes })
    : '—';
  const progressFraction = t('planDetail.stat.ofTotal', {
    done: completedDays.length,
    total: summary.duration,
  });
  const categoryLine = summary.secondaryLabel || summary.primaryLabel || '';
  const pageStartDay = activeGridPage * GRID_PAGE_SIZE + 1;
  const pageEndDay = Math.min(days.length, (activeGridPage + 1) * GRID_PAGE_SIZE);

  return (
    <View style={ds.screen}>
      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[ds.scrollContent, { paddingBottom: Math.max(48, insets.bottom + 36) }]}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        {/* ── Full-Bleed Cloud-Feather Hero ─────────────────────────────── */}
        <View style={[ds.heroZone, { height: heroHeight }]}>
          <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, heroParallaxStyle]}>
            <LinearGradient
              colors={[summary.colorPrimary, summary.colorSecondary] as const}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            />
            <HeroCover uri={coverUri} />
          </Animated.View>
          <CloudFeatherFade height={112} idPrefix="hero" />
        </View>

        {/* ── Editorial Body on #FBF7F6 Blush-Ivory Ground ──────────────── */}
        <View style={ds.body}>
          {/* Title + Category Subtitle + Signature Rose Circular Play CTA */}
          <Animated.View entering={safeEntering(FadeIn.duration(220))} style={ds.titleRow}>
            <View style={ds.titleBlock}>
              <Text style={ds.title}>{summary.title}</Text>
              {!!categoryLine && (
                <Text style={ds.categorySub} numberOfLines={1}>{categoryLine}</Text>
              )}
            </View>
            <TouchableOpacity
              style={[ds.playCtaShadow, !plan && { opacity: 0.5 }]}
              onPress={onCtaPress}
              disabled={!plan}
              activeOpacity={0.88}
              accessibilityRole="button"
              accessibilityLabel={t(ctaContinues ? 'plan.continueReading' : 'plan.startReading')}
            >
              <LinearGradient
                colors={[ROSE_HI, ROSE] as const}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={ds.playCtaGrad}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" style={{ marginLeft: 2 }}>
                  <Polygon points="7 4 20 12 7 20 7 4" fill="#FFFFFF" />
                </Svg>
              </LinearGradient>
            </TouchableOpacity>
          </Animated.View>

          {/* Pure Snow-White 3-Column Stat Card (Zero grey shadows/borders) */}
          <Animated.View entering={safeEntering(FadeIn.delay(45).duration(240))} style={ds.statCard}>
            <View style={ds.statCol}>
              <Text
                style={ds.statVal}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
              >
                {durationText}
              </Text>
              <Text style={ds.statLabel} numberOfLines={1}>{t('planDetail.stat.duration')}</Text>
            </View>
            <View style={ds.statCol}>
              <Text
                style={ds.statVal}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
              >
                {paceText}
              </Text>
              <Text style={ds.statLabel} numberOfLines={1}>{t('planDetail.stat.dailyPace')}</Text>
            </View>
            <View style={ds.statCol}>
              <Text
                style={[ds.statVal, ds.statValRose]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
              >
                {progressFraction}
              </Text>
              <Text style={ds.statLabel} numberOfLines={1}>{t('planDetail.stat.completed')}</Text>
            </View>
          </Animated.View>

          {/* Plan Description (+10% Source Serif 4 prose) */}
          {(!!summary.goal || (!!summary.subtitle && summary.subtitle !== summary.goal)) && (
            <Animated.View entering={safeEntering(FadeIn.delay(80).duration(240))}>
              {!!summary.subtitle && summary.subtitle !== summary.goal && (
                <Text style={ds.subtitle}>{summary.subtitle}</Text>
              )}
              {!!summary.goal && <Text style={ds.goal}>{summary.goal}</Text>}
            </Animated.View>
          )}

          {/* ── Daily Plan — Enlarged 5-Column × 3-Row Matrix ──────────── */}
          <Animated.View entering={safeEntering(FadeIn.delay(115).duration(240))} style={ds.sectionBlock}>
            <View style={ds.sectionHead}>
              <Text style={ds.sectionTitle}>{t('plan.dailyPlanLabel')}</Text>
              <Text style={ds.sectionMeta}>
                {t('planDetail.doneCount', { done: completedDays.length, total: summary.duration })}
              </Text>
            </View>

            {totalPages > 1 && (
              <View style={ds.gridPagerRow}>
                <TouchableOpacity
                  style={[ds.gridPagerBtn, activeGridPage === 0 && { opacity: 0.35 }]}
                  disabled={activeGridPage === 0}
                  onPress={() => setManualGridPage(Math.max(0, activeGridPage - 1))}
                  hitSlop={6}
                  activeOpacity={0.75}
                >
                  <Feather name="chevron-left" size={16} color={TXT} />
                </TouchableOpacity>
                <Text style={ds.gridPagerLabel}>{`${pageStartDay}–${pageEndDay}`}</Text>
                <TouchableOpacity
                  style={[ds.gridPagerBtn, activeGridPage >= totalPages - 1 && { opacity: 0.35 }]}
                  disabled={activeGridPage >= totalPages - 1}
                  onPress={() => setManualGridPage(Math.min(totalPages - 1, activeGridPage + 1))}
                  hitSlop={6}
                  activeOpacity={0.75}
                >
                  <Feather name="chevron-right" size={16} color={TXT} />
                </TouchableOpacity>
              </View>
            )}

            <View style={ds.dayGrid}>
              {gridRows.map((row, rowIdx) => (
                <View key={rowIdx} style={ds.dayGridRow}>
                  {row.map((cell, colIdx) => {
                    if (!cell) {
                      return <View key={`sp-${colIdx}`} style={ds.dayCellSpacer} />;
                    }
                    const { item: d, idx } = cell;
                    const sel = idx === selIdx;
                    const done = isDayComplete(slug, d.n);
                    // Completed → solid GREEN_DONE with white check (no selection ring).
                    // Selected incomplete → soft ROSE_WASH fill + crisp ROSE border.
                    // Upcoming → pure snow-white #FFFFFF on #FBF7F6.
                    const bg = done ? PLAN_DONE : sel ? ROSE_WASH : '#FFFFFF';
                    const borderColor = !done && sel ? ROSE : 'transparent';
                    return (
                      <TouchableOpacity
                        key={d.n}
                        onPress={() => setActiveIdx(idx)}
                        style={[ds.dayCell, { backgroundColor: bg, borderColor }]}
                        activeOpacity={0.82}
                        accessibilityRole="button"
                        accessibilityLabel={t('plan.dayN', { n: d.n })}
                        accessibilityState={{ selected: sel }}
                      >
                        {done ? (
                          <MaterialCommunityIcons name="check-bold" size={18} color="#FFFFFF" />
                        ) : (
                          <Text style={[ds.dayCellText, sel && { color: ROSE }]}>{d.n}</Text>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </View>
          </Animated.View>

          {/* ── Calm Daily Reading Block (3D Sculpted Icons on Pure White) ─ */}
          <Animated.View entering={safeEntering(FadeIn.delay(150).duration(240))} style={ds.sectionBlock}>
            <View style={ds.dayHeader}>
              <Text style={ds.sectionTitle}>
                {t('plan.row.dayOfTotal', { n: cur.n, total: summary.duration })}
              </Text>
              {summary.minutes > 0 && (
                <View style={ds.timeBadge}>
                  <Text style={ds.timeBadgeText}>{t('planDetail.dayMin', { min: summary.minutes })}</Text>
                </View>
              )}
            </View>

            {!plan && !loadError && (
              <View style={ds.loading}>
                <ActivityIndicator color={ac} />
              </View>
            )}

            {loadError && (
              <TouchableOpacity style={ds.errorCard} onPress={retryLoad} activeOpacity={0.75}>
                <Feather name="refresh-cw" size={20} color={ac} />
                <Text style={ds.errorText}>{t('plan.loadFailed')}</Text>
              </TouchableOpacity>
            )}

            {plan && (
              <>
                <TouchableOpacity style={ds.walkRow} activeOpacity={0.82} onPress={startActiveDay}>
                  <View style={ds.walkIconSlot}>
                    <Image source={ICON_DAILY_WALK} style={ds.walk3dIcon} resizeMode="contain" />
                  </View>
                  <View style={ds.walkMeta}>
                    <Text style={ds.walkCaption}>{t('plan.dailyWalkCaption')}</Text>
                    <Text style={ds.walkTitle} numberOfLines={2}>{cur.walk}</Text>
                  </View>
                  <Feather name="chevron-right" size={19} color={TXTSUB} />
                </TouchableOpacity>

                {cur.verses.length > 0 && (
                  <View style={ds.verseList}>
                    {cur.verses.map((v, i) => (
                      <TouchableOpacity
                        key={i}
                        style={ds.verseRow}
                        activeOpacity={0.82}
                        onPress={() => onVerseTap(v)}
                      >
                        <View style={ds.verseIconSlot}>
                          <Image source={ICON_SCRIPTURE_BOOK} style={ds.verse3dIcon} resizeMode="contain" />
                        </View>
                        <Text style={ds.verseName}>{v.display}</Text>
                        <Feather name="chevron-right" size={18} color={TXTSUB} />
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </>
            )}
          </Animated.View>
        </View>
      </Animated.ScrollView>

      {/* ── Pinned Collapsed Cloud-Mist Header (Fades in smoothly on scroll) ─ */}
      <Animated.View
        pointerEvents="none"
        style={[ds.collapsedHeader, { height: collapsedHeight }, collapsedHeaderStyle]}
      >
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, transform: [{ scale: 1.18 }] }}>
          <LinearGradient
            colors={[summary.colorPrimary, summary.colorSecondary] as const}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          />
          <HeroCover uri={coverUri} blurRadius={collapsedBlur} />
        </View>
        <CloudFeatherFade height={62} idPrefix="collapsed" />
      </Animated.View>

      {/* ── Always-Pinned Frosted-White Back & Share Controls ────────────── */}
      <View pointerEvents="box-none" style={[ds.floatingNav, { top: insets.top + 8 }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={ds.navBtn}
          hitSlop={8}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
        >
          <BackChevronIcon />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onSharePlan}
          style={ds.navBtn}
          hitSlop={8}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={t('common.share')}
        >
          <ShareUploadIcon />
        </TouchableOpacity>
      </View>

      {/* ── Custom "Not today's reading" confirm dialog (No left, Yes right) ─ */}
      {confirmDay != null && (
        <Modal
          visible
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setConfirmDay(null)}
        >
          <View style={ds.dialogOverlay}>
            <View style={ds.dialogCard}>
              <Text style={ds.dialogBody}>{t('planDetail.dialog.body')}</Text>
              <View style={ds.dialogDivider} />
              <View style={ds.dialogActions}>
                <TouchableOpacity style={ds.dialogBtn} activeOpacity={0.7} onPress={() => setConfirmDay(null)}>
                  <Text style={ds.dialogBtnNo}>{t('planDetail.dialog.no')}</Text>
                </TouchableOpacity>
                <View style={ds.dialogVDivider} />
                <TouchableOpacity
                  style={ds.dialogBtn}
                  activeOpacity={0.7}
                  onPress={() => { const d = confirmDay; setConfirmDay(null); if (d != null) goToDay(d); }}
                >
                  <Text style={ds.dialogBtnYes}>{t('planDetail.dialog.ok')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}
