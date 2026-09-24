import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Image, useWindowDimensions } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Animated, {
  Easing, useSharedValue, useAnimatedStyle, withDelay, withSequence, withSpring, withTiming,
  useReducedMotion,
} from 'react-native-reanimated';
import { type Mood } from '../MoodEmoji';
import { MOOD_ART_FACE_FRACTION } from '../../constants/moodArt';

// Grid order mirrors the owner's artwork sheet row by row (NOT the old
// slider's heavy→radiant ramp): the faithful praying-hands sit at the centre
// of the nine, exactly as designed.
const MOOD_ORDER: Mood[] = ['angry', 'weak', 'anxious', 'fearful', 'faithful', 'sad', 'calm', 'happy', 'blessed'];
import { useT } from '../../i18n/useT';
import { ROSE, TXT, TXTSUB, FONTS, CARD_RADIUS, BTN_RADIUS, INK_10 } from '../../constants/theme';

// The mood-input surface (owner redesign 2026-09-06): the rainbow slider gave
// way to a full 3×3 grid of the new clay-style mood avatars — she taps how she
// feels. Shared by the daily full-screen check-in and the day-detail editor so
// both look and behave identically.
//
// Entrance choreography (owner: title first, then the nine faces one by one,
// everything inside 3 seconds): title fades up over ~0.5s, then each avatar
// pops in with a small spring, staggered so the last one lands ≈2.9s. With
// the OS reduce-motion switch on, everything renders instantly (house rule).
//
// The 9 avatars are bundled (assets/mood/*.webp, 512² each, ≤ 40 KB a file),
// cut by scripts/build_mood_art.py: same face diameter in every file, face
// centred, nothing cropped — so the decorations (halo, hearts, clouds,
// sparkles) reach well beyond the face. The tile draws each file LARGER than
// its ring (face / MOOD_ART_FACE_FRACTION) with overflow visible, so the face
// fills the ring and the decorations float into the gutters instead of being
// clipped (owner 2026-09-24: the previous cut lost the steam, the halo and
// the clouds at the tile edges).
const AVATAR: Record<Mood, ReturnType<typeof require>> = {
  angry: require('../../../assets/mood/angry.webp'),
  weak: require('../../../assets/mood/weak.webp'),
  anxious: require('../../../assets/mood/anxious.webp'),
  fearful: require('../../../assets/mood/fearful.webp'),
  faithful: require('../../../assets/mood/faithful.webp'),
  sad: require('../../../assets/mood/sad.webp'),
  calm: require('../../../assets/mood/calm.webp'),
  happy: require('../../../assets/mood/happy.webp'),
  blessed: require('../../../assets/mood/blessed.webp'),
};

const TITLE_MS = 500;          // title beat
const STAGGER_MS = 250;        // avatar i enters at TITLE_MS + i*STAGGER
const POP_MS = 420;            // each avatar's own pop duration
// Last avatar starts at 500 + 8×250 = 2500 and lands by ~2920ms — inside 3s.

interface Props {
  dateLabel: string;
  title: string;
  saveLabel: string;
  initialMood?: Mood;
  initialNote?: string;
  onSave: (mood: Mood, note: string) => void;
  /** A face was tapped (before Save) — the check-in uses it to start pulling that mood's verse early. */
  onPick?: (mood: Mood) => void;
  onClose?: () => void;
  /** Skip the title / avatar entrance choreography — the day-detail editor
   *  opens on a tap to fix a typo, where the daily ritual's 3 s procession
   *  is noise. The daily sheet leaves it off. */
  instant?: boolean;
}

export default function MoodInputCard({
  dateLabel, title, saveLabel, initialMood, initialNote, onSave, onPick, onClose, instant = false,
}: Props) {
  const t = useT();
  const { width } = useWindowDimensions();
  // Daily check-in starts with NOTHING selected — the pick must be hers, not a
  // default (the old slider pre-parked on 'blessed' for the same reason, but a
  // grid can do better: no selection at all until she taps). The day-detail
  // editor still opens on the entry being edited.
  const [mood, setMood] = useState<Mood | null>(initialMood ?? null);
  const [note, setNote] = useState(initialNote ?? '');
  const [noteFocused, setNoteFocused] = useState(false);
  const reduceMotion = useReducedMotion() || instant;

  // Grid geometry: three columns inside the sheet's 22px side padding.
  // Cell width drives avatar size so SE → Pro Max all hold three across.
  const cellW = useMemo(() => Math.floor((width - 44 - 2 * 12) / 3), [width]);
  // `avatarSize` is the FACE diameter; the drawn file is 1.54× that (see the
  // header note). 0.74 of the cell keeps the widest decorations (the halo's
  // hearts reach 0.75 face-diameters from the centre) clear of the neighbour's
  // on every width from SE to Pro Max.
  const avatarSize = Math.min(84, Math.round(cellW * 0.74));

  // Title-first entrance.
  const titleP = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (reduceMotion) return;
    titleP.value = withTiming(1, { duration: TITLE_MS, easing: Easing.out(Easing.cubic) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const titleStyle = useAnimatedStyle(() => ({
    opacity: titleP.value,
    transform: [{ translateY: (1 - titleP.value) * 10 }],
  }));

  return (
    <View>
      <View style={styles.topRow}>
        <Text style={styles.date}>{dateLabel}</Text>
        {onClose ? (
          <TouchableOpacity onPress={onClose} hitSlop={10} style={styles.closeBtn}>
            <Feather name="x" size={20} color={TXT} />
          </TouchableOpacity>
        ) : <View style={{ width: 34 }} />}
      </View>

      <Animated.Text style={[styles.title, titleStyle]}>{title}</Animated.Text>

      <View style={styles.grid}>
        {MOOD_ORDER.map((m, i) => (
          <MoodTile
            key={m}
            mood={m}
            index={i}
            label={t(`mood.label.${m}`)}
            selected={mood === m}
            dimmed={mood !== null && mood !== m}
            size={avatarSize}
            cellW={cellW}
            reduceMotion={reduceMotion}
            onPress={() => { setMood(m); onPick?.(m); }}
          />
        ))}
      </View>

      <View style={styles.divider} />
      {/* The note is a real field now (owner 2026-09-24): a white box with a
          hairline that turns rose on focus, so it reads as "type here" on the
          cream sheet instead of as body copy. The counter appears only near
          the 280 limit so the row never jitters. */}
      <View style={styles.noteLabelRow}>
        <Text style={styles.noteLabel}>{t('moodCheckIn.input.noteLabel')}</Text>
        {note.length >= 200 && (
          <Text style={[styles.noteCount, note.length >= 280 && styles.noteCountMax]}>{note.length}/280</Text>
        )}
      </View>
      <View style={[styles.noteBox, noteFocused && styles.noteBoxFocused]}>
        <TextInput
          style={styles.note}
          value={note}
          onChangeText={setNote}
          onFocus={() => setNoteFocused(true)}
          onBlur={() => setNoteFocused(false)}
          placeholder={t('moodCheckIn.input.notePlaceholder')}
          placeholderTextColor={TXTSUB}
          multiline
          maxLength={280}
          textAlignVertical="top"
        />
      </View>

      {/* Save waits for a pick — a grid has no honest default. */}
      <TouchableOpacity
        style={[styles.saveBtn, mood === null && styles.saveBtnDisabled]}
        activeOpacity={0.9}
        disabled={mood === null}
        onPress={() => mood !== null && onSave(mood, note)}
      >
        <Text style={[styles.saveText, mood === null && styles.saveTextDisabled]}>{saveLabel}</Text>
      </TouchableOpacity>
    </View>
  );
}

function MoodTile({ mood, index, label, selected, dimmed, size, cellW, reduceMotion, onPress }: {
  mood: Mood; index: number; label: string; selected: boolean; dimmed: boolean;
  size: number; cellW: number; reduceMotion: boolean; onPress: () => void;
}) {
  // Staggered pop-in, then a jelly squeeze on every selection tap.
  const enter = useSharedValue(reduceMotion ? 1 : 0);
  const squeeze = useSharedValue(1);
  useEffect(() => {
    if (reduceMotion) return;
    enter.value = withDelay(
      TITLE_MS + index * STAGGER_MS,
      withSpring(1, { damping: 13, stiffness: 160, mass: 0.7 }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    if (!selected || reduceMotion) return;
    squeeze.value = withSequence(
      withTiming(1.12, { duration: 110, easing: Easing.out(Easing.quad) }),
      withSpring(1, { damping: 9, stiffness: 170, mass: 0.6 }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);
  // Watchdog: a dropped spring must never leave a face invisible — snap in
  // shortly after the full choreography window (same idiom as the verse step).
  useEffect(() => {
    if (reduceMotion) return;
    const wd = setTimeout(() => { enter.value = 1; }, TITLE_MS + 8 * STAGGER_MS + POP_MS + 600);
    return () => clearTimeout(wd);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const st = useAnimatedStyle(() => ({
    opacity: enter.value,
    transform: [{ scale: (0.5 + enter.value * 0.5) * squeeze.value }],
  }));

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} style={[styles.cell, { width: cellW }]} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }}>
      <Animated.View style={[styles.tileInner, st]}>
        <View style={[
          styles.avatarRing,
          { width: size + 14, height: size + 14, borderRadius: (size + 14) / 2 },
          selected && styles.avatarRingOn,
        ]}>
          {/* Drawn larger than the ring and centred on it: the face (a fixed
              fraction of the file) lands exactly `size` wide inside the ring,
              the decorations overflow around it. */}
          <Image
            source={AVATAR[mood]}
            style={{
              position: 'absolute',
              width: size / MOOD_ART_FACE_FRACTION, height: size / MOOD_ART_FACE_FRACTION,
              left: (size + 14 - size / MOOD_ART_FACE_FRACTION) / 2, top: (size + 14 - size / MOOD_ART_FACE_FRACTION) / 2,
              opacity: dimmed ? 0.45 : 1,
            }}
            resizeMode="contain"
          />
        </View>
        {/* Capped: at the OS 1.3× text step a 9-character DE/PT label ellipsised on
            a 320 pt screen (review 2026-09-24). */}
        <Text style={[styles.tileLabel, selected && styles.tileLabelOn]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{label}</Text>
      </Animated.View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  // Every text size here is +8 % over the first cut (owner 2026-09-24: 字体都太小).
  date: { fontSize: 14, fontWeight: '700', letterSpacing: 1.2, color: TXTSUB, textTransform: 'uppercase' },
  closeBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(30,27,46,0.06)' },
  title: {
    fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT,
    fontSize: 29, lineHeight: 37, marginTop: 10,
  },
  grid: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between',
    // The decorations overflow ~15 pt above each ring (halo, sparkles): the
    // row gap and the top margin keep them off the labels and the title.
    rowGap: 24, marginTop: 32, overflow: 'visible',
  },
  cell: { alignItems: 'center', overflow: 'visible' },
  tileInner: { alignItems: 'center', overflow: 'visible' },
  avatarRing: {
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2.5, borderColor: 'transparent',
    overflow: 'visible',
  },
  avatarRingOn: { borderColor: ROSE, backgroundColor: 'rgba(230,63,105,0.07)' },
  tileLabel: {
    marginTop: 6, fontSize: 14.5, color: TXTSUB,
    fontFamily: FONTS.lato, letterSpacing: 0.3,
  },
  tileLabelOn: { color: TXT, fontFamily: FONTS.latoBold, fontWeight: '700' },
  divider: { height: 1, backgroundColor: 'rgba(30,27,46,0.08)', marginTop: 22, marginBottom: 14 },
  noteLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  noteLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 1.2, color: TXTSUB, textTransform: 'uppercase' },
  noteCount: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: TXTSUB },
  noteCountMax: { color: ROSE },
  noteBox: {
    backgroundColor: '#FFFFFF', borderRadius: CARD_RADIUS, borderWidth: 1, borderColor: INK_10,
    paddingHorizontal: 14, paddingVertical: 12,
  },
  noteBoxFocused: { borderColor: ROSE },
  // Lato has no italic face in the bundle (Android would synthesize or drop
  // it) — upright in the field; the quote styling stays on the review text.
  note: {
    minHeight: 96, maxHeight: 176, fontSize: 16, lineHeight: 24, color: TXT, fontFamily: FONTS.lato, letterSpacing: 0.4,
    padding: 0,
  },
  saveBtn: {
    marginTop: 22, backgroundColor: ROSE, height: 52, borderRadius: BTN_RADIUS,   // 26 predated the BTN_RADIUS rule
    alignItems: 'center', justifyContent: 'center',
  },
  saveBtnDisabled: { backgroundColor: 'rgba(30,27,46,0.10)' },
  saveText: { color: '#FFFFFF', fontSize: 19.5, fontWeight: '700', letterSpacing: 0.3 },
  saveTextDisabled: { color: TXTSUB },
});
