import React, { useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { BTN_RADIUS, CARD_RADIUS, FONTS, ROSE, TXT } from '../constants/theme';
import SilkGround from './home/SilkGround';
import PlanCover from './PlanCover';
import { usePlanCompletion } from '../state/PlanCompletionContext';
import { useFeaturedPlans } from '../state/FeaturedPlansContext';
import { useOnboarding } from '../state/OnboardingContext';
import { buildReadingPlansCard } from '../services/planRecommendations';
import { useT } from '../i18n/useT';

// The post-Amen "what's next" plan card (owner 2026-09-13: once both prayers
// are done she had nothing to do, so the weekly screen now hands her a plan).
// ONE plan, decided by the home card's own model (services/planRecommendations):
// her most recently read active plan — "Continue · Day N of M" — or, with no
// plan in progress, the top personalized suggestion. Same family as the
// Gospel & Psalm cards above it: a 20 Lora 600 title, a silk card with a 60-pt
// cover thumbnail, a rose caps eyebrow over the plan name, and a rose chevron
// pill; the whole card is the target. Renders nothing until the plan summaries
// have loaded (no plan to point at).
const THUMB = 60;

const ymdOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function NextPlanCard({ onOpenPlan, style }: { onOpenPlan: (slug: string) => void; style?: StyleProp<ViewStyle> }) {
  const t = useT();
  const { records } = usePlanCompletion();
  const { summary } = useFeaturedPlans();
  const { answers } = useOnboarding();
  // Frozen at mount like the rest of this screen — a midnight rollover while
  // she lingers must not reshuffle the suggestion under her.
  const [todayYmd] = useState(() => ymdOf(new Date()));
  const model = useMemo(
    () => buildReadingPlansCard({ records, summaries: summary, answers, todayYmd }),
    [records, summary, answers, todayYmd],
  );
  const active = model.active[0] ?? null;
  const plan = active?.plan ?? model.suggested[0] ?? null;
  if (!plan) return null;

  const eyebrow = active
    ? `${t('plan.continue')} · ${t('plan.row.dayOfTotal', { n: Math.min(active.completed + 1, active.total), total: active.total })}`
    : `${t('weekly.plan.suggested')} · ${t('plan.dayCount.other', { n: plan.duration_days || plan.duration })}`;

  // The wrapper (and its top margin) belongs to the card, so a screen with no
  // plan to offer renders no empty gap where the card would have been.
  return (
    <View style={style}>
      <Text style={styles.title} maxFontSizeMultiplier={1.3}>
        {t(active ? 'weekly.plan.titleActive' : 'weekly.plan.titleNew')}
      </Text>
      <TouchableOpacity
        style={styles.card}
        onPress={() => onOpenPlan(plan.slug)}
        activeOpacity={0.88}
        accessibilityRole="button"
        accessibilityLabel={`${eyebrow}. ${plan.title}`}
      >
        <SilkGround />
        {/* The R2 original (noTransform) — already cached from the plan screens,
            so no billable Cloudflare variant; cover-cropped to the square on-device. */}
        <PlanCover cover={plan.cover} slug={plan.slug} width={THUMB} height={THUMB} radius={BTN_RADIUS} noTransform />
        <View style={styles.copy}>
          <Text style={styles.eyebrow} numberOfLines={1} maxFontSizeMultiplier={1.3}>{eyebrow}</Text>
          <Text style={styles.name} numberOfLines={2} maxFontSizeMultiplier={1.3}>{plan.title}</Text>
        </View>
        {/* Decorative — the whole card is the touch target. */}
        <View style={styles.pill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Feather name="chevron-right" size={20} color="#FFFFFF" />
        </View>
      </TouchableOpacity>
    </View>
  );
}

// Values mirror components/GospelPsalmCards so the two sections read as one family.
const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT, marginBottom: 2 },
  card: {
    borderRadius: CARD_RADIUS, overflow: 'hidden', marginTop: 12,
    flexDirection: 'row', alignItems: 'center', gap: 14,
    paddingVertical: 14, paddingLeft: 14, paddingRight: 14,
  },
  copy: { flex: 1, minWidth: 0 },
  eyebrow: {
    fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.8,
    textTransform: 'uppercase', color: ROSE, marginBottom: 5,
  },
  name: { fontSize: 18, lineHeight: 24, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT },
  pill: {
    width: 46, height: 34, borderRadius: BTN_RADIUS, backgroundColor: ROSE,
    alignItems: 'center', justifyContent: 'center',
  },
});
