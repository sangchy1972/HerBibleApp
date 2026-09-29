import { useEffect, useRef, useState } from 'react';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { usePrayerJournalGuide } from '../state/PrayerJournalGuideContext';
import { PRAYER_JOURNAL_GUIDE_SETTLE_MS } from '../state/prayerJournalGuide';
import { useNudgeCoordinator } from '../state/NudgeCoordinatorContext';
import { NUDGE_PRIORITY } from '../state/nudgePriority';
import type { RootStackParamList } from '../navigation/types';

// Coordinator glue for the prayer-journal guide, hosted by PrayerScreen (the
// spotlight is over this screen's "My Prayers" card). Renders nothing.
//
// Same shape as StreakGuideTrigger: request the slot while eligible + focused
// (+ settled), begin() once when granted, release when the guide ends. Routed
// through the coordinator so it can never stack on the streak guide that the
// same first prayer fires, the mood sheet, a badge, or the first-run tour.

const ID = 'prayerJournalGuide' as const;

export default function PrayerJournalGuideTrigger() {
  const guide = usePrayerJournalGuide();
  const coord = useNudgeCoordinator();
  const isFocused = useIsFocused();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const setHomeFocused = guide.setHomeFocused;
  useEffect(() => {
    setHomeFocused(isFocused);
    return () => setHomeFocused(false);
  }, [isFocused, setHomeFocused]);

  // The bubble's CTA opens the journal — registered here because the host
  // lives above the navigator and has no navigation of its own.
  const setOpenJournal = guide.setOpenJournalHandler;
  useEffect(() => {
    setOpenJournal(() => navigation.navigate('PrayerJournal', { segment: 'praying', from: 'guide' }));
  }, [setOpenJournal, navigation]);

  // Leaving home while the step is up ends it: a tap on the card through the
  // interactive hole pushes the journal (that IS the step succeeding), a
  // notification tap or deep link lands elsewhere — either way nothing stays
  // armed under the next screen.
  useEffect(() => {
    if (!isFocused && guide.stage === 'card') guide.finish('left_home');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, guide.stage]);

  // Settle: the request waits SETTLE_MS after focus, so the TabSection
  // entrances have landed before the reveal measures the card, and the ask
  // never sits on the heels of the prayer flow's own exit.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!isFocused) { setSettled(false); return; }
    const tm = setTimeout(() => setSettled(true), PRAYER_JOURNAL_GUIDE_SETTLE_MS);
    return () => clearTimeout(tm);
  }, [isFocused]);

  const eligible = guide.eligibleNow && settled;
  const eligibleRef = useRef(eligible);
  eligibleRef.current = eligible;

  const active = coord.isActive(ID);

  useEffect(() => {
    if (active) return;   // never disturb a live grant
    if (isFocused && eligible) {
      coord.requestSlot({
        id: ID,
        priority: NUDGE_PRIORITY.prayerJournalGuide,
        canShow: () => eligibleRef.current,
        // A once-ever feature tutorial the owner wants delivered at a precise
        // moment — the per-open budget must not push it behind a promo.
        ignoresBudget: true,
      });
    } else {
      coord.releaseSlot(ID);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, eligible, active]);

  // Granted → begin (once per grant), only while home is really focused (a
  // grant can land in the frame a tab switch blurs the screen). begin() runs
  // its own re-check; a refusal hands the slot back at once — a granted slot
  // with nothing on screen would silence every later prompt.
  const startedRef = useRef(false);
  useEffect(() => {
    if (active && !startedRef.current && guide.stage === 'idle' && isFocused) {
      if (guide.begin()) { startedRef.current = true; return; }
      coord.notifyDismissed(ID);
      coord.releaseSlot(ID);
      return;
    }
    if (startedRef.current && guide.stage === 'idle') {
      startedRef.current = false;
      coord.notifyDismissed(ID);
      coord.releaseSlot(ID);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, guide.stage, isFocused]);

  // Unmount MUST release (the tab tree swap on a notifications-off evening
  // unmounts every home-hosted trigger — see StreakGuideTrigger). `releaseSlot`
  // pinned, not `coord`: the context value is memoized on activeId.
  const releaseOnUnmount = coord.releaseSlot;
  useEffect(() => () => releaseOnUnmount(ID), [releaseOnUnmount]);

  return null;
}
