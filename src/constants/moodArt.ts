// The nine clay mood faces, keyed by mood id — shared by the check-in grid
// and the Activity timeline so a mood row shows the face she tapped.
//
// Cut by scripts/build_mood_art.py from the owner's white-background renders
// (2026-09-24, after the first cut clipped the art): every file is the same
// 512² square, NOTHING is cropped (the canvas fits the widest-reaching
// decorations of all nine — halo, hearts, clouds, sparkles), and the FACE is
// the same diameter in every file, centred. So the face is a fixed fraction
// of the file's side: draw a file at face / MOOD_ART_FACE_FRACTION and the
// face comes out `face` wide, decorations spilling around it.
export const MOOD_ART_FACE_FRACTION = 620 / 905;   // the pipeline's face diameter / canvas side
export const MOOD_ART: Record<string, number> = {
  angry: require('../../assets/mood/angry.png'),
  weak: require('../../assets/mood/weak.png'),
  anxious: require('../../assets/mood/anxious.png'),
  fearful: require('../../assets/mood/fearful.png'),
  faithful: require('../../assets/mood/faithful.png'),
  sad: require('../../assets/mood/sad.png'),
  calm: require('../../assets/mood/calm.png'),
  happy: require('../../assets/mood/happy.png'),
  blessed: require('../../assets/mood/blessed.png'),
};
