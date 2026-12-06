import React, { useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation, useIsFocused } from '@react-navigation/native';
import type { NavigationProp } from '@react-navigation/native';
import PromoCard from './shared/PromoCard';
import { usePrayer } from '../state/PrayerContext';
import { useDailyVerses } from '../state/DailyVersesContext';
import { usePrayerBackgrounds } from '../state/PrayerBackgroundsContext';
import { useNudgeCoordinator } from '../state/NudgeCoordinatorContext';
import { NUDGE_PRIORITY } from '../state/nudgePriority';
import { dayNumber } from '../state/backgroundPick';
import { useUILanguage } from '../state/UILanguageContext';
import { localeFor } from '../i18n/locale';
import { useT } from '../i18n/useT';
import { logEvent } from '../services/firebase';
import {
  MISSED_PRAYER_KEY, EMPTY_MISSED_PRAYER, findMakeupTarget, sanitizeMissedPrayer, skipKey,
  type MakeupTarget, type MissedPrayerPersisted,
} from '../services/missedPrayer';
import { ROSE, LAV } from '../constants/theme';
import type { RootStackParamList } from '../navigation/types';

// The missed-prayer card (owner 2026-09-24). After she opens the app: if one
// of the last three days has exactly ONE of its two prayers done, a photo card
// walks her to the missing one — that day is one prayer from complete, and
// "See past days" is otherwise the only way back to it. A day with neither
// prayer is never offered (two make-ups is not one card's job). "Not now"
// asks once more; confirming "Leave it" retires that prayer for good. The
// rules are pure (services/missedPrayer); the card is a strong prompt —
// ignoresBudget, priority 9 — but it still waits its turn behind the recap
// and the first-run tour and never lands on an ad or a sheet (coordinator).
//
// MOUNTED ON THE HOME SCREEN, like QuizPromoHost: the make-up flow starts
// from home, and `useIsFocused` keeps it from arming inside a hidden tab.

function ymdToDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export default function MissedPrayerHost({ todayYmd }: { todayYmd: string }) {
  const t = useT();
  const { lang } = useUILanguage();
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const { recordOn } = usePrayer();
  const { getVerse, todayDay } = useDailyVerses();
  const prayerBg = usePrayerBackgrounds();
  const coord = useNudgeCoordinator();

  // Hydrate once; `null` until the read lands so a showing can never spend
  // itself on the pre-hydration default.
  const [persisted, setPersisted] = useState<MissedPrayerPersisted | null>(null);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(MISSED_PRAYER_KEY)
      .then((raw) => {
        if (!live) return;
        let parsed: unknown = null;
        try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = null; }
        setPersisted(sanitizeMissedPrayer(parsed));
      })
      .catch(() => { if (live) setPersisted(EMPTY_MISSED_PRAYER); });
    return () => { live = false; };
  }, []);
  const persist = (next: MissedPrayerPersisted) => {
    setPersisted(next);
    AsyncStorage.setItem(MISSED_PRAYER_KEY, JSON.stringify(next)).catch(() => {});
  };

  const target = useMemo(
    () => (persisted ? findMakeupTarget(recordOn, todayYmd, persisted.skipped) : null),
    [persisted, recordOn, todayYmd],
  );
  // The verse day that past date maps to — the same arithmetic the week strip
  // uses. Nothing is offered when that day's verse is not on the device.
  const dayFor = (tg: MakeupTarget) => todayDay - (dayNumber(todayYmd) - dayNumber(tg.ymd));
  const verseOk = !!target && dayFor(target) >= 1 && getVerse(dayFor(target), target.kind) != null;
  const eligible = !!persisted && !!target && verseOk && persisted.lastShownYmd !== todayYmd;
  const eligibleRef = useRef(eligible);
  eligibleRef.current = eligible;

  const active = coord.isActive('missedPrayer');
  const isFocused = useIsFocused();
  useEffect(() => {
    if (active) return;
    if (isFocused && eligible) {
      coord.requestSlot({ id: 'missedPrayer', priority: NUDGE_PRIORITY.missedPrayer, ignoresBudget: true, canShow: () => eligibleRef.current });
    } else {
      coord.releaseSlot('missedPrayer');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, eligible, active]);
  const release = coord.releaseSlot;
  useEffect(() => () => release('missedPrayer'), [release]);

  // The showing spends the day the moment it appears (marking on dismiss would
  // let a card she taps past come straight back on the next open). The target
  // is snapshotted for the render: marking flips `eligible` off, and the card
  // must keep drawing what it was granted for.
  const shownRef = useRef<MakeupTarget | null>(null);
  const [stage, setStage] = useState<'ask' | 'confirm'>('ask');
  useEffect(() => {
    if (active && target && !shownRef.current) {
      shownRef.current = target;
      setStage('ask');
      persist({ ...(persisted ?? EMPTY_MISSED_PRAYER), lastShownYmd: todayYmd });
      logEvent('makeup_prompt_view', { kind: target.kind, days_ago: target.daysAgo });
    }
    if (!active) shownRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const tg = shownRef.current;
  if (!active || !tg) return null;

  const dismiss = () => { coord.notifyDismissed('missedPrayer'); coord.releaseSlot('missedPrayer'); };
  const onPray = () => {
    logEvent('makeup_prompt_tap', { kind: tg.kind, days_ago: tg.daysAgo, stage });
    const day = dayFor(tg);
    dismiss();
    // The same 60 ms the other nudges use: navigating in the tick of the
    // dismiss races the Modal's exit and the push can be swallowed.
    setTimeout(() => { try { nav.navigate('PrayerFlow', { kind: tg.kind, day, makeupYmd: tg.ymd }); } catch { /* route may not be mounted */ } }, 60);
  };
  const onLater = () => {
    if (stage === 'ask') {
      logEvent('makeup_prompt_dismiss', { kind: tg.kind, days_ago: tg.daysAgo });
      setStage('confirm');
      return;
    }
    logEvent('makeup_prompt_skip', { kind: tg.kind, days_ago: tg.daysAgo });
    const cur = persisted ?? EMPTY_MISSED_PRAYER;
    persist({ ...cur, skipped: { ...cur.skipped, [skipKey(tg)]: Date.now() } });
    dismiss();
  };

  const dateLabel = ymdToDate(tg.ymd).toLocaleDateString(localeFor(lang), { weekday: 'long', month: 'short', day: 'numeric' });
  const morning = tg.kind === 'morning';
  return (
    <PromoCard
      image={prayerBg.imageFor(tg.kind)}
      onImageError={() => prayerBg.reportImageFailure(tg.kind)}
      accent={morning ? ROSE : LAV}
      eyebrow={dateLabel}
      title={stage === 'ask' ? t('makeupPrompt.title') : t('makeupPrompt.confirmTitle')}
      body={stage === 'ask'
        ? t(morning ? 'makeupPrompt.bodyMorning' : 'makeupPrompt.bodyEvening', { date: dateLabel })
        : t('makeupPrompt.confirmBody')}
      primaryLabel={t(stage === 'ask' ? 'makeupPrompt.cta' : 'makeupPrompt.confirmKeep')}
      onPrimary={onPray}
      secondaryLabel={t(stage === 'ask' ? 'makeupPrompt.later' : 'makeupPrompt.confirmSkip')}
      onSecondary={onLater}
      onRequestClose={onLater}
    />
  );
}
