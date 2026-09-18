import React, { useRef } from 'react';
import { useT } from '../i18n/useT';
import { useLexiconGuide } from '../state/LexiconGuideContext';
import SpotlightCoach from './shared/SpotlightCoach';

// The word-study spotlight (step one of the lexicon guide): copy and routing
// only; the scrim/bubble machinery is shared/SpotlightCoach.
//
// Root-mounted like BibleGuideHost so the scrim covers the tab bar. The hole
// is INTERACTIVE — the long-press she is invited to make has to reach the
// verse — and what it opens (LexiconSheet, a Modal) paints over us, so the
// context ends this step the moment the sheet opens (noteSheetOpened). One
// button: "Got it" dismisses; a plain tap in the hole opens the verse toolbar
// under the scrim, which BibleScreen reports and the context ends the step on.

export default function LexiconGuideHost() {
  const guide = useLexiconGuide();
  if (guide.stage !== 'word' || !guide.target) return null;
  return <WordStep key={guide.epoch} />;
}

function WordStep() {
  const t = useT();
  const guide = useLexiconGuide();
  const word = guide.target?.text ?? '';
  // The 30 s watchdog also arrives through onUnmeasurable; once the hole has
  // been on screen it is a timeout, not a placement failure — no fallback toast.
  const armedRef = useRef(false);
  return (
    <SpotlightCoach
      focused={guide.focused}
      measure={guide.measureTarget}
      pad={8}
      radius={16}
      interactiveHole
      title={t('lexiconGuide.word.title')}
      body={t('lexiconGuide.word.body', { word })}
      primaryLabel={t('lexiconGuide.gotIt')}
      onPrimary={() => guide.dismiss('got_it')}
      onSkip={() => guide.dismiss('back')}
      onArmed={() => { armedRef.current = true; guide.noteArmed(); }}
      onUnmeasurable={() => guide.dismiss(armedRef.current ? 'timeout' : 'anchor_unmeasurable')}
    />
  );
}
