import { useEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { useLexiconGuide } from '../state/LexiconGuideContext';
import { useBibleGuide } from '../state/BibleGuideContext';
import { useNudgeCoordinator } from '../state/NudgeCoordinatorContext';
import { NUDGE_PRIORITY } from '../state/nudgePriority';
import { lexiconGuideWordEligible } from '../state/lexiconGuide';

// Takes the coordinator slot for the word-study guide (the popup, then the
// spotlight) and starts it once a tagged chapter has settled on screen.
// Hosted by BibleScreen; renders nothing. Same shape as BibleGuideTrigger —
// the comments there explain each guard.
//
// `tagged`: the screen found a target word in the first verse.
// `blocked`: the drawer, the player, the verse toolbar or the sheet is up.

// A tagged chapter sits still for a moment before the spotlight arms — the
// chapter's own scroll restore would otherwise be measured mid-motion.
const SETTLE_MS = 1500;

export default function LexiconGuideTrigger({ tagged, blocked }: { tagged: boolean; blocked: boolean }) {
  const guide = useLexiconGuide();
  const reader = useBibleGuide();
  const coord = useNudgeCoordinator();
  const isFocused = useIsFocused();

  const setFocused = guide.setFocused;
  useEffect(() => {
    setFocused(isFocused);
    return () => setFocused(false);
  }, [isFocused, setFocused]);

  // The reader tour ran this session → the spotlight waits for a later visit.
  // Seven bubbles in one sitting is a lecture, not a guide.
  const [readerRan, setReaderRan] = useState(false);
  useEffect(() => { if (reader.stage !== 'idle') setReaderRan(true); }, [reader.stage]);

  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!(tagged && isFocused)) { setSettled(false); return; }
    const tm = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(tm);
  }, [tagged, isFocused]);

  const eligible = guide.ready && guide.stage === 'idle' && settled && lexiconGuideWordEligible(guide.persisted, {
    tagged,
    readerGuideIdle: reader.stage === 'idle',
    readerGuideSeen: reader.seen && !readerRan,
    shownThisSession: guide.shownThisSession,
    blocked,
  }, Date.now());
  const eligibleRef = useRef(eligible);
  eligibleRef.current = eligible;

  const active = coord.isActive('lexiconGuide');

  const requestedRef = useRef(false);
  const startedRef = useRef(false);
  useEffect(() => {
    if (active) {
      // Granted, but the reader stopped being eligible in the same beat (a
      // verse tapped, narration started) and nothing has started: hand the
      // slot back now rather than hold it with nothing on screen.
      if (!eligible && !startedRef.current) {
        requestedRef.current = false;
        coord.notifyDismissed('lexiconGuide');
        coord.releaseSlot('lexiconGuide');
      }
      return;
    }
    if (isFocused && eligible) {
      requestedRef.current = true;
      coord.requestSlot({
        id: 'lexiconGuide',
        priority: NUDGE_PRIORITY.lexiconGuide,
        canShow: () => eligibleRef.current,
        // The complement of the "no prompt on the reader" rule, exactly like
        // bibleGuide: this teaches the reader, so the reader is the only place
        // it can run.
        surfaceRoutes: ['bible'],
        // A feature tutorial with three lifetime shows on a day-paced cadence —
        // the per-open budget must not be able to eat one of them.
        ignoresBudget: true,
      });
    } else if (requestedRef.current) {
      requestedRef.current = false;
      coord.releaseSlot('lexiconGuide');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, eligible, active]);

  useEffect(() => {
    if (active && !startedRef.current && guide.stage === 'idle' && eligibleRef.current && isFocused) {
      // begin() re-checks the caps itself; a refusal must hand the slot back at
      // once, or it would sit granted with nothing on screen.
      if (guide.begin()) { startedRef.current = true; return; }
      requestedRef.current = false;
      coord.notifyDismissed('lexiconGuide');
      coord.releaseSlot('lexiconGuide');
      return;
    }
    if (startedRef.current && guide.stage === 'idle') {
      startedRef.current = false;
      requestedRef.current = false;
      coord.notifyDismissed('lexiconGuide');
      coord.releaseSlot('lexiconGuide');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, guide.stage, isFocused]);

  // Unmount MUST release, or a slot granted to a screen that no longer exists
  // silences every later blocking prompt for the session.
  const releaseOnUnmount = coord.releaseSlot;
  useEffect(() => () => releaseOnUnmount('lexiconGuide'), [releaseOnUnmount]);

  return null;
}
