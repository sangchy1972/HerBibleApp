// The nine luminous silk-porcelain mochi mood faces, keyed by mood id — shared
// by the check-in grid, Home TodayMoodCard, DayDetailSheet, and Activity
// timeline so a mood row shows the face she tapped.
//
// Every file is a 512² transparent WebP (≤ 33 KB each) with NOTHING cropped
// (halo, hearts, sprout, lightning, praying hands, olive sprig, teardrop all
// fit cleanly inside the canvas) and the mochi body normalised to the exact
// same width and centre across all nine. Draw a file at
// `face / MOOD_ART_FACE_FRACTION` and the face body lands `face` wide while
// decorations float naturally around it.
export const MOOD_ART_FACE_FRACTION = 356 / 460;   // normalised mochi body width / canvas side
export const MOOD_ART: Record<string, number> = {
  angry: require('../../assets/mood/angry.webp'),
  weak: require('../../assets/mood/weak.webp'),
  anxious: require('../../assets/mood/anxious.webp'),
  fearful: require('../../assets/mood/fearful.webp'),
  faithful: require('../../assets/mood/faithful.webp'),
  sad: require('../../assets/mood/sad.webp'),
  calm: require('../../assets/mood/calm.webp'),
  happy: require('../../assets/mood/happy.webp'),
  blessed: require('../../assets/mood/blessed.webp'),
};
