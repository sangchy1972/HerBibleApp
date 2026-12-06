import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AnimatedIllustration from '../components/shared/AnimatedIllustration';
import Feather from '@expo/vector-icons/Feather';
import { ROSE, LAV, TXT, TXTSUB, P, FONTS, CARD_RADIUS, BTN_RADIUS } from '../constants/theme';
import { usePrayers } from '../state/PrayersContext';
import { useUILanguage } from '../state/UILanguageContext';
import { useTranslation } from '../state/TranslationsContext';
import { fetchChapter } from '../services/bibleService';
import { localizeReference } from '../services/parseReference';
import {
  bySegment, nextCheckIn, checkInSince, isThanks, daysOpen,
  type PrayerEntry, type PrayerStatus, type AnswerKind,
} from '../services/prayerJournal';
import { logEvent } from '../services/firebase';
import SavedToast, { useToast } from '../components/shared/SavedToast';
import PrayerComposeSheet from '../components/prayer/PrayerComposeSheet';
import PrayerDetailSheet from '../components/prayer/PrayerDetailSheet';
import PrayerResolveSheet from '../components/prayer/PrayerResolveSheet';
import PrayerCheckInCard from '../components/prayer/PrayerCheckInCard';
import PrayerRitualSheet, { type PrayerRitualPayload } from '../components/prayer/PrayerRitualSheet';
import { prayerDateLabel } from '../components/prayer/prayerFormat';
import {
  PRAYER_MILESTONES,
  evaluatePrayerMilestones,
  loadSeenPrayerMilestones,
  markPrayerMilestonesSeen,
  newlyUnlockedPrayerMilestones,
  type PrayerMilestone,
} from '../services/prayerMilestones';
import { GOLD, GOLD_WASH, ROSE_WASH } from '../constants/theme';
import type { RootStackScreenProps } from '../navigation/types';
import { useT } from '../i18n/useT';

// "My Prayers" (handoff §4.2): three segments — Still praying · God answered ·
// In His hands — with NO counts beside them, one gentle check-in card at most,
// a "Bring something to God" button, and one line at the bottom about
// privacy. Cards borrow ReflectionsScreen's shapes. No search, no ad slot;
// the route is in adFrequency's EXCLUDED list so coming and going never
// counts toward the navigation interstitial.

const SEGMENTS: readonly PrayerStatus[] = ['praying', 'answered', 'entrusted'];
const SEG_KEY: Record<PrayerStatus, string> = { praying: 'prayerJournal.seg.praying', answered: 'prayerJournal.seg.answered', entrusted: 'prayerJournal.seg.entrusted' };
const EMPTY_KEY: Record<PrayerStatus, string> = { praying: 'prayerJournal.empty.praying', answered: 'prayerJournal.empty.answered', entrusted: 'prayerJournal.empty.entrusted' };
const EMPTY_ICON: Record<PrayerStatus, keyof typeof Feather.glyphMap> = { praying: 'sunrise', answered: 'sun', entrusted: 'feather' };
// Handoff §9.4 — none of these shift under any of the seven editions.
const EMPTY_VERSE: Record<PrayerStatus, { ref: string; slug: string; chapter: number; verse: number }> = {
  praying: { ref: 'Luke 18:1', slug: 'luke', chapter: 18, verse: 1 },
  answered: { ref: '1 Samuel 7:12', slug: 'i-samuel', chapter: 7, verse: 12 },
  entrusted: { ref: '1 Peter 5:7', slug: 'i-peter', chapter: 5, verse: 7 },
};
const KIND_KEY: Record<AnswerKind, string> = { as_asked: 'prayerResolve.kind.asAsked', differently: 'prayerResolve.kind.differently', changed_me: 'prayerResolve.kind.changedMe' };

/** The empty state's verse, through the same chapter cache the reader uses. */
function useVerseSnippet(status: PrayerStatus): { ref: string; text: string } | null {
  const { current } = useTranslation();
  const [out, setOut] = useState<{ ref: string; text: string } | null>(null);
  useEffect(() => {
    let live = true;
    const v = EMPTY_VERSE[status];
    setOut(null);
    fetchChapter(current.id, current.source, v.slug, v.chapter)
      .then((ch) => {
        if (!live) return;
        const text = ch.verses.find(x => x.verse === v.verse)?.text?.trim();
        if (text) setOut({ ref: localizeReference(current.code, v.ref), text });
      })
      .catch(() => {});
    return () => { live = false; };
  }, [status, current.id, current.source, current.code]);
  return out;
}

type ResolveTarget = { prayer: PrayerEntry; mode: 'answered' | 'entrusted'; fromCheckIn?: boolean };

export default function PrayerJournalScreen({ navigation, route }: RootStackScreenProps<'PrayerJournal'>) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { lang } = useUILanguage();
  const { ready: prayersReady, prayers, resolvePrayer, reopenPrayer, checkIn, removePrayer } = usePrayers();
  const { toast, show: showToast } = useToast(2200);

  const [segment, setSegment] = useState<PrayerStatus>(route.params?.segment ?? 'praying');
  useEffect(() => {
    if (route.params?.segment) setSegment(route.params.segment);
  }, [route.params?.segment]);
  const [composeOpen, setComposeOpen] = useState(false);
  const [editing, setEditing] = useState<PrayerEntry | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [resolveFor, setResolveFor] = useState<ResolveTarget | null>(null);
  const [checkInHidden, setCheckInHidden] = useState(false);
  const [ritualQueue, setRitualQueue] = useState<PrayerRitualPayload[]>([]);
  const seenMilestonesRef = useRef<Set<string> | null>(null);

  useEffect(() => { logEvent('prayer_journal_open', { from: route.params?.from ?? 'profile' }); }, [route.params?.from]);
  useEffect(() => {
    if (!prayersReady) return;
    let live = true;
    loadSeenPrayerMilestones().then((seen) => {
      if (!live) return;
      // Silently absorb pre-existing earned milestones on first upgrade so a
      // veteran user isn't bombarded on screen mount (gated on prayersReady so
      // an unhydrated [] never leaves seenMilestonesRef empty and re-fires all 6).
      if (seen.size === 0 && prayers.length > 0) {
        const baseline = evaluatePrayerMilestones(prayers);
        const set = new Set<string>(baseline);
        seenMilestonesRef.current = set;
        if (baseline.length > 0) void markPrayerMilestonesSeen(baseline);
      } else {
        seenMilestonesRef.current = seen;
      }
    }).catch(() => { seenMilestonesRef.current = new Set(); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prayersReady]);

  const earnedMilestoneIds = useMemo(() => new Set(evaluatePrayerMilestones(prayers)), [prayers]);

  const queueRitualAndMilestones = (primary: PrayerRitualPayload, nextPrayers: readonly PrayerEntry[]) => {
    const seen = seenMilestonesRef.current ?? new Set<string>();
    const unlocked = newlyUnlockedPrayerMilestones(nextPrayers, seen);
    if (unlocked.length > 0) {
      for (const m of unlocked) seen.add(m.id);
      seenMilestonesRef.current = seen;
      void markPrayerMilestonesSeen(unlocked.map(m => m.id));
    }
    const items: PrayerRitualPayload[] = [
      primary,
      ...unlocked.map((milestone): PrayerRitualPayload => ({ kind: 'milestone', milestone })),
    ];
    setRitualQueue(q => [...q, ...items]);
  };

  const list = useMemo(() => bySegment(prayers, segment), [prayers, segment]);
  const viewing = viewingId ? prayers.find(p => p.id === viewingId) ?? null : null;
  const dueCheckIn = segment === 'praying' && !checkInHidden ? nextCheckIn(prayers) : null;
  const emptyVerse = useVerseSnippet(segment);

  // After marking answered / entrusted: switch to that segment and scroll to
  // the card — from the card's own onLayout in its NEW segment (a y cached
  // from the old segment would be stale; review 2026-09-25).
  const scrollRef = useRef<ScrollView>(null);
  const scrollToId = useRef<string | null>(null);

  const onResolveSave = (r: { date: string; answerKind?: AnswerKind; note: string }) => {
    if (!resolveFor) return;
    const { prayer, mode, fromCheckIn } = resolveFor;
    const waited = daysOpen(prayer, r.date);
    resolvePrayer(prayer.id, { status: mode, date: r.date, answerKind: r.answerKind, note: r.note });
    if (fromCheckIn) logEvent('prayer_checkin', { choice: mode, round: prayer.checkIns?.length ?? 0 });
    else logEvent('prayer_resolve', { status: mode, answer_kind: r.answerKind ?? 'none', has_note: r.note.trim() ? 1 : 0, days_open: waited });
    setResolveFor(null);
    setViewingId(null);
    scrollToId.current = prayer.id;
    setSegment(mode);
    const simulated = prayers.map(p => (p.id === prayer.id ? { ...p, status: mode, resolvedAt: r.date } : p));
    const primary: PrayerRitualPayload = mode === 'answered'
      ? { kind: 'answered', daysWaited: waited, isThanks: isThanks(prayer) }
      : { kind: 'entrusted', daysWaited: waited };
    queueRitualAndMilestones(primary, simulated);
  };
  const onReopen = (p: PrayerEntry) => {
    logEvent('prayer_reopen', { from: p.status });
    reopenPrayer(p.id);
    setViewingId(null);
    setSegment('praying');
    showToast(t('prayerDetail.reopen.toast'));
  };
  const onDelete = (p: PrayerEntry) => {
    logEvent('prayer_delete', { status: p.status });
    removePrayer(p.id);
    setViewingId(null);
  };

  const card = (p: PrayerEntry) => {
    const thanks = isThanks(p);
    const label = thanks ? t('prayerJournal.thanksOn', { date: prayerDateLabel(p.resolvedAt ?? p.savedAt, lang) })
      : p.status === 'answered' ? t('prayerJournal.answeredOn', { date: prayerDateLabel(p.resolvedAt ?? p.savedAt, lang) })
      : p.status === 'entrusted' ? t('prayerJournal.entrustedOn', { date: prayerDateLabel(p.resolvedAt ?? p.savedAt, lang) })
      : t('prayerJournal.startedOn', { date: prayerDateLabel(p.savedAt, lang) });
    const accent = p.status === 'entrusted' ? LAV : ROSE;
    const answeredLead = p.status === 'answered' && !thanks && !!p.answerNote;
    return (
      <TouchableOpacity
        key={p.id}
        style={styles.card}
        activeOpacity={0.85}
        onPress={() => setViewingId(p.id)}
        onLayout={(e) => {
          if (scrollToId.current !== p.id) return;
          scrollToId.current = null;
          const y = e.nativeEvent.layout.y;
          requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true }));
        }}
        accessibilityRole="button"
      >
        <View style={styles.cardHead}>
          <Text style={[styles.date, { color: accent }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{label}</Text>
          {!!p.forWhom && <Text style={styles.forWhom} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t('prayerJournal.forWhom', { name: p.forWhom })}</Text>}
        </View>
        {(answeredLead || thanks) && (
          <Text style={styles.serif} numberOfLines={4} maxFontSizeMultiplier={1.3}>{thanks ? p.text : p.answerNote}</Text>
        )}
        {answeredLead && !!p.answerKind && (
          <Text style={[styles.kind, { color: accent }]} maxFontSizeMultiplier={1.3}>{t(KIND_KEY[p.answerKind])}</Text>
        )}
        {!thanks && (
          <Text style={[styles.body, answeredLead && styles.bodyQuiet]} numberOfLines={answeredLead ? 2 : 5} maxFontSizeMultiplier={1.3}>{p.text}</Text>
        )}
        {p.status === 'entrusted' && !!p.answerNote && (
          <Text style={[styles.body, styles.bodyQuiet]} numberOfLines={3} maxFontSizeMultiplier={1.3}>{p.answerNote}</Text>
        )}
        {!!p.verseRef && !!p.verseText && (
          <View style={styles.versePreview}>
            <Text style={styles.verseRef} maxFontSizeMultiplier={1.3}>{p.verseRef}</Text>
            <Text style={styles.verseText} numberOfLines={3} maxFontSizeMultiplier={1.3}>{p.verseText}</Text>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={10} accessibilityRole="button">
          <Feather name="chevron-left" size={28} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.title} maxFontSizeMultiplier={1.2}>{t('prayerJournal.title')}</Text>
        <View style={styles.backBtn} />
      </View>

      <View style={styles.segments}>
        {SEGMENTS.map(s => {
          const on = s === segment;
          const accent = s === 'entrusted' ? LAV : ROSE;
          return (
            <TouchableOpacity key={s} onPress={() => setSegment(s)} style={[styles.segBtn, on && { backgroundColor: accent }]} activeOpacity={0.85} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[styles.segText, on && styles.segTextOn]} numberOfLines={2} maxFontSizeMultiplier={1.2}>{t(SEG_KEY[s])}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView ref={scrollRef} contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 150 }]} showsVerticalScrollIndicator={false}>
        {/* Milestone shelf — earned keepsake stones (tappable to replay/share).
            Never displays a count of still-open prayers. */}
        {earnedMilestoneIds.size > 0 && (
          <View style={styles.milestoneCard}>
            <View style={styles.milestoneHead}>
              <Text style={styles.milestoneHeading} numberOfLines={1}>{t('prayerMilestone.shelfTitle')}</Text>
              <Text style={styles.milestoneSub}>{`${earnedMilestoneIds.size} / ${PRAYER_MILESTONES.length}`}</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.milestoneRow}>
              {PRAYER_MILESTONES.map((m: PrayerMilestone) => {
                const earned = earnedMilestoneIds.has(m.id);
                return (
                  <TouchableOpacity
                    key={m.id}
                    activeOpacity={earned ? 0.85 : 1}
                    disabled={!earned}
                    onPress={() => setRitualQueue(q => [...q, { kind: 'milestone', milestone: m }])}
                    style={[styles.milestonePill, !earned && styles.milestonePillLocked]}
                  >
                    <View
                      style={[
                        styles.milestoneIcon,
                        { backgroundColor: earned ? (m.accent === GOLD ? GOLD_WASH : ROSE_WASH) : 'rgba(30,27,46,0.06)' },
                      ]}
                    >
                      <Feather name={m.icon} size={18} color={earned ? m.accent : TXTSUB} />
                    </View>
                    <Text
                      style={[styles.milestoneName, !earned && styles.milestoneNameLocked]}
                      numberOfLines={2}
                    >
                      {t(m.titleKey)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        {dueCheckIn && (
          <PrayerCheckInCard
            prayer={dueCheckIn}
            since={checkInSince(dueCheckIn)}
            onContinue={() => { logEvent('prayer_checkin', { choice: 'continue', round: dueCheckIn.checkIns?.length ?? 0 }); checkIn(dueCheckIn.id); }}
            onAnswered={() => setResolveFor({ prayer: dueCheckIn, mode: 'answered', fromCheckIn: true })}
            onEntrust={() => setResolveFor({ prayer: dueCheckIn, mode: 'entrusted', fromCheckIn: true })}
            onDismiss={() => { logEvent('prayer_checkin', { choice: 'dismiss', round: dueCheckIn.checkIns?.length ?? 0 }); setCheckInHidden(true); }}
          />
        )}
        {list.length === 0 ? (
          <View style={styles.empty}>
            <AnimatedIllustration name="journal_empty" size={136} />
            <Text style={styles.emptyText} maxFontSizeMultiplier={1.3}>{t(EMPTY_KEY[segment])}</Text>
            {emptyVerse && (
              <View style={styles.emptyVerse}>
                <Text style={styles.emptyVerseText} maxFontSizeMultiplier={1.3}>{emptyVerse.text}</Text>
                <Text style={styles.emptyVerseRef} maxFontSizeMultiplier={1.3}>{emptyVerse.ref}</Text>
              </View>
            )}
          </View>
        ) : list.map(card)}
        <Text style={styles.privacy} maxFontSizeMultiplier={1.3}>{t('prayerJournal.privacy')}</Text>
      </ScrollView>

      <View style={[styles.fabWrap, { paddingBottom: Math.max(insets.bottom, 12) + 12 }]} pointerEvents="box-none">
        <TouchableOpacity onPress={() => setComposeOpen(true)} style={styles.fab} activeOpacity={0.9} accessibilityRole="button">
          <Feather name="plus" size={18} color="#FFFFFF" />
          <Text style={styles.fabText} numberOfLines={1} maxFontSizeMultiplier={1.2}>{t('prayerJournal.add')}</Text>
        </TouchableOpacity>
      </View>

      {viewing && !resolveFor && !editing && (
        <PrayerDetailSheet
          prayer={viewing}
          onClose={() => setViewingId(null)}
          onAnswered={() => setResolveFor({ prayer: viewing, mode: 'answered' })}
          onEntrust={() => setResolveFor({ prayer: viewing, mode: 'entrusted' })}
          onEditAnswer={() => setResolveFor({ prayer: viewing, mode: 'answered' })}
          onReopen={() => onReopen(viewing)}
          onEdit={() => setEditing(viewing)}
          onDelete={() => onDelete(viewing)}
        />
      )}
      {resolveFor && (
        <PrayerResolveSheet mode={resolveFor.mode} prayer={resolveFor.prayer} onClose={() => setResolveFor(null)} onSave={onResolveSave} />
      )}
      {(composeOpen || editing) && (
        <PrayerComposeSheet
          mode={editing && isThanks(editing) ? 'thanks' : 'request'}
          source="journal"
          existing={editing ?? undefined}
          onClose={() => { setComposeOpen(false); setEditing(null); }}
          onSaved={(savedEntry) => {
            if (!editing) {
              const thanks = isThanks(savedEntry);
              setSegment(thanks ? 'answered' : 'praying');
              const simulated = prayers.some(p => p.id === savedEntry.id) ? prayers : [savedEntry, ...prayers];
              queueRitualAndMilestones({ kind: 'lifted', isThanks: thanks }, simulated);
            }
          }}
        />
      )}
      {ritualQueue.length > 0 && (
        <PrayerRitualSheet
          payload={ritualQueue[0]}
          onClose={() => setRitualQueue(q => q.slice(1))}
          onToast={showToast}
        />
      )}
      <SavedToast text={toast} bottom={insets.bottom + 96} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FBF7F6' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: P, paddingBottom: 10 },
  backBtn: { width: 40, height: 40, alignItems: 'flex-start', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '600', color: TXT, fontFamily: FONTS.loraBold },
  segments: { flexDirection: 'row', gap: 8, paddingHorizontal: P, paddingBottom: 12 },
  // Two lines allowed: 'Gott hat geantwortet' / 'Dieu a répondu' never fit one
  // third of a 320 pt screen on a single line (review 2026-09-25).
  segBtn: { flex: 1, minHeight: 38, borderRadius: 999, backgroundColor: 'rgba(30,27,46,0.06)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 6 },
  segText: { fontSize: 13, lineHeight: 16, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT, letterSpacing: 0.2, textAlign: 'center' },
  segTextOn: { color: '#FFFFFF' },
  scroll: { padding: P, gap: 14 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10 },
  date: { flexShrink: 1, fontSize: 12, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase' },
  forWhom: { flexShrink: 1, fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB },
  serif: { fontSize: 18.5, lineHeight: 29, color: TXT, fontFamily: FONTS.merriweather, marginBottom: 8 },
  kind: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.4, marginBottom: 8 },
  body: { fontSize: 17, lineHeight: 25, color: TXT },
  bodyQuiet: { fontSize: 15, lineHeight: 22, color: TXTSUB, marginTop: 2 },
  versePreview: { backgroundColor: 'rgba(230,63,105,0.06)', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, marginTop: 12 },
  verseRef: { fontSize: 12, fontWeight: '700', color: ROSE, letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 6 },
  verseText: { fontSize: 15, lineHeight: 23, color: TXT, fontFamily: FONTS.merriweather },
  empty: { alignItems: 'center', paddingTop: 28, paddingHorizontal: 8, gap: 12 },
  emptyText: { fontSize: 16, lineHeight: 24, color: TXTSUB, textAlign: 'center', fontFamily: FONTS.lato },
  emptyVerse: { marginTop: 6, backgroundColor: '#FFFFFF', borderRadius: CARD_RADIUS, padding: 18, alignSelf: 'stretch' },
  emptyVerseText: { fontSize: 17, lineHeight: 27, color: TXT, fontFamily: FONTS.merriweather, textAlign: 'center' },
  emptyVerseRef: { fontSize: 12.5, fontWeight: '700', color: ROSE, letterSpacing: 1, textTransform: 'uppercase', textAlign: 'center', marginTop: 10 },
  privacy: { fontSize: 12.5, lineHeight: 18, color: TXTSUB, textAlign: 'center', marginTop: 10, paddingHorizontal: 12 },
  fabWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  fab: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: ROSE, borderRadius: BTN_RADIUS, paddingHorizontal: 20, height: 50, maxWidth: '90%' },
  fabText: { flexShrink: 1, color: '#FFFFFF', fontSize: 15.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.4 },
  milestoneCard: { backgroundColor: '#FFFFFF', borderRadius: CARD_RADIUS, paddingVertical: 14, paddingHorizontal: 14 },
  milestoneHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  milestoneHeading: { fontSize: 15.5, fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT },
  milestoneSub: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE },
  milestoneRow: { gap: 10, paddingRight: 4 },
  milestonePill: { width: 92, alignItems: 'center', backgroundColor: '#FBF7F6', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 6 },
  milestonePillLocked: { opacity: 0.45 },
  milestoneIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  milestoneName: { fontSize: 12, lineHeight: 15, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT, textAlign: 'center' },
  milestoneNameLocked: { color: TXTSUB, fontFamily: FONTS.lato, fontWeight: '400' },
});
