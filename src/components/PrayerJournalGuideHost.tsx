import React from 'react';
import { useT } from '../i18n/useT';
import { CARD_RADIUS } from '../constants/theme';
import { usePrayerJournalGuide } from '../state/PrayerJournalGuideContext';
import SpotlightCoach from './shared/SpotlightCoach';

// The prayer-journal guide's overlay — copy and routing only; the scrim/bubble
// machinery is shared/SpotlightCoach. Root-mounted so the scrim covers the
// tab bar. One step, over the home screen's "My Prayers" card.
//
// The hole is INTERACTIVE: the card it frames opens the journal, and a
// highlighted control that swallows her tap is the dead-tap failure dev-guide
// §2 is about. A tap through the hole pushes the journal, home blurs, and the
// trigger ends the step (`left_home`) — the step succeeding, not a bail.
//
// The bold span in the body is the card's own label (`prayerJournal.title`),
// passed in as {name} so every language reuses it character for character.

const PAD = 6;

export default function PrayerJournalGuideHost() {
  const guide = usePrayerJournalGuide();
  if (guide.stage === 'idle') return null;
  return <CardStep />;
}

function CardStep() {
  const t = useT();
  const guide = usePrayerJournalGuide();
  return (
    <SpotlightCoach
      focused={guide.homeFocused}
      measure={guide.measureCard}
      pad={PAD}
      radius={CARD_RADIUS + PAD}
      title={t('prayerHomeGuide.title')}
      body={t('prayerHomeGuide.body', { name: t('prayerJournal.title') })}
      primaryLabel={t('prayerHomeGuide.cta')}
      skipLabel={t('prayerHomeGuide.gotIt')}
      interactiveHole
      onArmed={guide.noteArmed}
      onPrimary={() => {
        guide.finish('open');
        // Mirrors the streak guide's hand-off: push as the scrim tail is still
        // fading so the tap feels instant.
        setTimeout(() => guide.openJournal(), 120);
      }}
      onSkip={() => guide.finish('got_it')}
      onUnmeasurable={() => guide.finish('anchor_unmeasurable')}
    />
  );
}
