import React, { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation, useIsFocused } from '@react-navigation/native';
import type { NavigationProp } from '@react-navigation/native';
import PromoCard from './shared/PromoCard';
import { useGospelsPsalms } from '../state/GospelsPsalmsContext';
import { useTranslation } from '../state/TranslationsContext';
import { usePrayerBackgrounds } from '../state/PrayerBackgroundsContext';
import { useNudgeCoordinator } from '../state/NudgeCoordinatorContext';
import { NUDGE_PRIORITY } from '../state/nudgePriority';
import { dayNumber } from '../state/backgroundPick';
import { isNarrationPlaying } from '../services/narrationState';
import { useT } from '../i18n/useT';
import { logEvent } from '../services/firebase';
import {
  BEDTIME_KEY, EMPTY_BEDTIME, bedtimeShouldShow, afterBedtimeShown, afterBedtimeDismiss, afterBedtimeTake,
  nightKey, tonightsPsalm, sanitizeBedtime, type BedtimePersisted,
} from '../services/bedtimePsalm';
import { LAV } from '../constants/theme';
import type { RootStackParamList } from '../navigation/types';

// "A Psalm before sleep" (owner 2026-09-24). Between 21:00 and 00:59 a photo
// card offers tonight's Psalm — the evening slot's psalm of the Gospels &
// Psalms plan — in the reader with the lights low; where the edition has
// narration it is read aloud and stops on its own after 15 minutes. Once per
// night; three "Not tonight" in a row rest it for two weeks. A budgeted promo
// one notch below the quiz card (nudgePriority), so it never crowds a reward
// or an ask, and never while chapter narration is already playing.

export default function BedtimePsalmHost({ todayYmd, hour }: { todayYmd: string; hour: number }) {
  const t = useT();
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const gp = useGospelsPsalms();
  const { current: translation } = useTranslation();
  const prayerBg = usePrayerBackgrounds();
  const coord = useNudgeCoordinator();

  const [persisted, setPersisted] = useState<BedtimePersisted | null>(null);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(BEDTIME_KEY)
      .then((raw) => {
        if (!live) return;
        let parsed: unknown = null;
        try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = null; }
        setPersisted(sanitizeBedtime(parsed));
      })
      .catch(() => { if (live) setPersisted(EMPTY_BEDTIME); });
    return () => { live = false; };
  }, []);
  const persist = (next: BedtimePersisted) => {
    setPersisted(next);
    AsyncStorage.setItem(BEDTIME_KEY, JSON.stringify(next)).catch(() => {});
  };

  const audio = !!translation.audio;
  const psalm = tonightsPsalm(gp.evening, dayNumber(todayYmd));
  const eligible = !!persisted && bedtimeShouldShow(persisted, todayYmd, hour) && !isNarrationPlaying();
  const eligibleRef = useRef(eligible);
  eligibleRef.current = eligible;

  const active = coord.isActive('bedtimePsalm');
  const isFocused = useIsFocused();
  useEffect(() => {
    if (active) return;
    if (isFocused && eligible) {
      coord.requestSlot({ id: 'bedtimePsalm', priority: NUDGE_PRIORITY.bedtimePsalm, canShow: () => eligibleRef.current });
    } else {
      coord.releaseSlot('bedtimePsalm');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, eligible, active]);
  const release = coord.releaseSlot;
  useEffect(() => () => release('bedtimePsalm'), [release]);

  // Spend the night the moment the card appears (QuizPromoHost's rule).
  const markedRef = useRef(false);
  useEffect(() => {
    if (active && !markedRef.current) {
      markedRef.current = true;
      persist(afterBedtimeShown(persisted ?? EMPTY_BEDTIME, nightKey(todayYmd, hour)));
      logEvent('bedtime_prompt_view', { chapter: psalm.chapter, audio: audio ? 1 : 0 });
    }
    if (!active) markedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  if (!active) return null;

  const dismiss = () => { coord.notifyDismissed('bedtimePsalm'); coord.releaseSlot('bedtimePsalm'); };
  const onTake = () => {
    logEvent('bedtime_prompt_tap', { chapter: psalm.chapter, audio: audio ? 1 : 0 });
    persist(afterBedtimeTake(persisted ?? EMPTY_BEDTIME));
    dismiss();
    setTimeout(() => {
      try {
        nav.navigate('Tabs', {
          screen: 'bible',
          params: {
            focus: { bookSlug: 'psalms', chapter: psalm.chapter, verseStart: psalm.vStart ?? 1, verseEnd: psalm.vEnd ?? 200 },
            bedtime: true,
          },
        });
      } catch { /* route may not be mounted */ }
    }, 60);
  };
  const onLater = () => {
    logEvent('bedtime_prompt_dismiss', { chapter: psalm.chapter });
    persist(afterBedtimeDismiss(persisted ?? EMPTY_BEDTIME, todayYmd));
    dismiss();
  };

  return (
    <PromoCard
      image={prayerBg.imageFor('evening')}
      onImageError={() => prayerBg.reportImageFailure('evening')}
      accent={LAV}
      eyebrow={t('bedtime.eyebrow')}
      title={t('bedtime.title')}
      body={t(audio ? 'bedtime.body' : 'bedtime.bodyRead')}
      primaryLabel={t(audio ? 'bedtime.cta' : 'bedtime.ctaRead')}
      onPrimary={onTake}
      secondaryLabel={t('bedtime.later')}
      onSecondary={onLater}
    />
  );
}
