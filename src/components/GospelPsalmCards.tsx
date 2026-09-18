import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { BTN_RADIUS, CARD_RADIUS, FONTS, ROSE, TXT } from '../constants/theme';
import SilkGround from './home/SilkGround';
import { useGospelsPsalms, type Slot } from '../state/GospelsPsalmsContext';
import { useTranslation } from '../state/TranslationsContext';
import { localizeBookName } from '../constants/bibleBookNames';
import { gpGospelHeroUrl, gpPsalmHeroUrl } from '../constants/gpHeroImages';
import { useT } from '../i18n/useT';

// Home-screen entry for the 89-day Gospels & Psalms plan.
//
// Third cut (owner 2026-09-06 evening): the full-bleed painting banners were
// "too different from TouchPoints", so the section now speaks the same
// language as that card — the plan title ("89-Day Gospel & Psalm Reading Plan") sits ABOVE the cards in
// the TouchPoints title face (20 Lora 600), and each slot is a compact silk
// card: the day's art as a small rounded thumbnail on the left, a rose caps
// eyebrow (MORNING / EVENING) over the reading, and a rose chevron button on
// the right that turns green with a check once the slot is done. Same
// radius, same ground (SilkGround), same type — one family with TouchPoints.
//
// Layout stability rule carried over: the structure renders from the FIRST
// frame (reading blank to a space while the store hydrates) so nothing below
// ever shifts and Android touch regions never go stale.
const GREEN = '#3FAE6A';
const THUMB = 60;

function SlotCard({ slot, done, eyebrow, doneLabel, reading, art, onPress }: {
  slot: Slot; done: boolean; eyebrow: string; doneLabel: string; reading: string; art: string | null; onPress: () => void;
}) {
  // Art failure (offline first run, CDN hiccup) leaves the slot-tinted tile;
  // reset when the day rolls and the url changes.
  const [artBroken, setArtBroken] = useState(false);
  useEffect(() => { setArtBroken(false); }, [art]);
  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.88} accessibilityRole="button" accessibilityLabel={`${eyebrow}. ${reading}`}>
      <SilkGround />
      <View style={[styles.thumb, slot === 'evening' && styles.thumbEvening]}>
        {art != null && !artBroken && (
          <Image source={{ uri: art }} style={StyleSheet.absoluteFillObject} resizeMode="cover" onError={() => setArtBroken(true)} />
        )}
      </View>
      <View style={styles.copy}>
        <Text style={styles.eyebrow} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {eyebrow}{done ? <Text style={styles.eyebrowDone}>{`  ·  ${doneLabel}`}</Text> : null}
        </Text>
        <Text style={styles.reading} numberOfLines={2} maxFontSizeMultiplier={1.3}>{reading}</Text>
      </View>
      {/* Decorative — the whole card is the touch target. */}
      <View style={[styles.pill, done && styles.pillDone]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Feather name={done ? 'check' : 'chevron-right'} size={20} color="#FFFFFF" />
      </View>
    </TouchableOpacity>
  );
}

export default function GospelPsalmCards({ onOpen }: { onOpen: (slot: Slot) => void }) {
  const t = useT();
  const { current: translation } = useTranslation();
  const { ready, morning, evening, planComplete, total } = useGospelsPsalms();

  const gospelBook = localizeBookName(translation.code, morning.today.gospel.bookSlug, morning.today.gospel.bookName);
  const psalmBook = localizeBookName(translation.code, 'psalms', 'Psalms');
  const mReading = !ready ? ' '
    : `${gospelBook} ${morning.today.gospel.chapter} · ${psalmBook} ${morning.today.morningPsalm.chapter}`;
  const eReading = !ready ? ' '
    : `${psalmBook} ${evening.today.eveningPsalm.chapter}`;

  return (
    <View>
      {/* Owner 2026-09-12: the title names the plan and its length so the two
          cards read as a reading plan, not a pair of daily verses. */}
      <Text style={styles.title} maxFontSizeMultiplier={1.3}>{t('gp.planTitle', { n: total })}</Text>
      {ready && planComplete && <Text style={styles.completeNote}>{t('gp.planComplete')}</Text>}
      <SlotCard
        slot="morning"
        done={ready && (morning.doneToday || morning.complete)}
        eyebrow={t('gp.morning')}
        doneLabel={morning.complete ? t('gp.slotComplete') : t('gp.doneToday')}
        reading={mReading}
        art={ready ? gpGospelHeroUrl(morning.today.gospel) : null}
        onPress={() => onOpen('morning')}
      />
      <SlotCard
        slot="evening"
        done={ready && (evening.doneToday || evening.complete)}
        eyebrow={t('gp.evening')}
        doneLabel={evening.complete ? t('gp.slotComplete') : t('gp.doneToday')}
        reading={eReading}
        art={ready ? gpPsalmHeroUrl(evening.today.eveningPsalm) : null}
        onPress={() => onOpen('evening')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // The section title, in the TouchPoints title face, centred above the cards
  // (owner 2026-09-18); its plan-complete caption sits centred under it.
  title: { fontSize: 20, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT, marginBottom: 2, textAlign: 'center' },
  completeNote: { fontSize: 12.5, color: GREEN, fontFamily: FONTS.latoBold, letterSpacing: 0.4, marginTop: 4, textAlign: 'center' },
  card: {
    borderRadius: CARD_RADIUS, overflow: 'hidden', marginTop: 12,
    flexDirection: 'row', alignItems: 'center', gap: 14,
    paddingVertical: 14, paddingLeft: 14, paddingRight: 14,
  },
  thumb: { width: THUMB, height: THUMB, borderRadius: BTN_RADIUS, overflow: 'hidden', backgroundColor: '#F3B7CC' },
  thumbEvening: { backgroundColor: '#C7BCEA' },
  copy: { flex: 1, minWidth: 0 },
  eyebrow: {
    fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.8,
    textTransform: 'uppercase', color: ROSE, marginBottom: 5,
  },
  eyebrowDone: { color: GREEN },
  reading: { fontSize: 18, lineHeight: 24, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT },
  pill: {
    width: 46, height: 34, borderRadius: BTN_RADIUS, backgroundColor: ROSE,
    alignItems: 'center', justifyContent: 'center',
  },
  pillDone: { backgroundColor: GREEN },
});
