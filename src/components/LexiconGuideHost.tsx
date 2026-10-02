import React, { useEffect, useRef } from 'react';
import { useT } from '../i18n/useT';
import { useLexiconGuide } from '../state/LexiconGuideContext';
import SpotlightCoach from './shared/SpotlightCoach';
import PromoCard from './shared/PromoCard';

// The word-study guide's two faces (owner 2026-10-02): the popup card, then
// the spotlight. Copy and routing only; the card is shared/PromoCard, the
// scrim/bubble machinery shared/SpotlightCoach.
//
// Root-mounted like BibleGuideHost so the scrim covers the tab bar. The hole
// is INTERACTIVE — the long-press she is invited to make has to reach the
// verse — and what it opens (LexiconSheet, a Modal) paints over us, so the
// context ends the guide the moment the sheet opens (noteSheetOpened). One
// button: "Got it" dismisses; a plain tap in the hole opens the verse toolbar
// under the scrim, which BibleScreen reports and the context ends the step on.

// The open book under a sunrise — art the app already ships (the Bible
// progress card), so the popup costs no new bytes.
const BOOK_ART = require('../../assets/bible_progress_book.jpg');

export default function LexiconGuideHost() {
  const guide = useLexiconGuide();
  if (guide.stage === 'popup') return <PopupStep key={`popup-${guide.epoch}`} />;
  if (guide.stage !== 'word' || !guide.target) return null;
  return <WordStep key={guide.epoch} />;
}

function PopupStep() {
  const t = useT();
  const guide = useLexiconGuide();
  // The show burns when the card is on screen, not when the slot was granted.
  const shown = guide.notePopupShown;
  useEffect(() => { shown(); }, [shown]);
  return (
    <PromoCard
      image={BOOK_ART}
      eyebrow={t('lexiconGuide.popup.eyebrow')}
      title={t('lexiconGuide.popup.title')}
      body={t('lexiconGuide.popup.body')}
      primaryLabel={t('lexiconGuide.popup.cta')}
      onPrimary={guide.showMe}
      secondaryLabel={t('lexiconGuide.popup.later')}
      onSecondary={() => guide.dismiss('not_now')}
      onRequestClose={() => guide.dismiss('back')}
    />
  );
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
      onArmed={() => { armedRef.current = true; }}
      onUnmeasurable={() => guide.dismiss(armedRef.current ? 'timeout' : 'anchor_unmeasurable')}
    />
  );
}
