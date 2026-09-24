import React, { useEffect, useRef } from 'react';
import { AppState, InteractionManager } from 'react-native';
import { useUILanguage } from '../state/UILanguageContext';
import { useDailyVerses } from '../state/DailyVersesContext';
import { useFeaturedPlans } from '../state/FeaturedPlansContext';
import { usePrayerBackgrounds } from '../state/PrayerBackgroundsContext';
import { runAudioPrefetch, runSecondaryPrefetch } from '../services/startupPrefetch'
import { prefetchArt } from '../services/puzzleArtCache';
import { prefetchAllTopics, prefetchTopicPages } from '../services/topicsService';
import { dayNumberOf, featuredTopicIds } from '../constants/topics';
import { useQuiz } from '../state/QuizContext';
import { puzzleView } from '../state/quizProgress';
import { useStories } from '../state/StoriesContext';
import { prefetchStory } from '../services/storiesService';
import { warmMoodVerses } from '../services/moodVerses';
import { warmPersonalBanners } from '../services/personalBanners';
import { purgeStaleBibleCache } from '../services/bibleService';
import { logEvent } from '../services/firebase';
import { useTranslation } from '../state/TranslationsContext';
import { isLaunchOverlayUp } from '../state/promptSurface';
import { QUIZ_ART_COUNT, LAST_ART_TILES, FIRST_ART_ID, artworkAt, } from '../constants/quizArt';

// Quietly warms the content the user is bound to reach soon (prayer-flow
// narration + timestamps, plan covers + detail bodies) so slow-network users
// don't land on blank cards / a greyed-out Listen button. Null render — pure
// side-effect, mounted once inside the provider tree.
//
// Scheduling is deliberately conservative so it can NEVER cause an ANR / crash
// on a low-end device:
//   • Gated on `appReady` (navigator finished its first render) AND
//     PrayerBackgrounds being hydrated — i.e. phases 1-2 (verse-card image +
//     prayer music, owned by PrayerBackgroundsContext) are already underway,
//     so we layer phases 3-4 on top in order rather than all at once.
//   • Then handed to InteractionManager.runAfterInteractions + a short delay,
//     so it starts only after the launch animations settle and after the
//     Firebase / AdMob init in App's effect has had room to run.
//   • runStartupPrefetch itself is sequential native I/O, fire-and-forget.

// How many Explore "Featured" plans to pre-warm (covers + detail bodies).
// Mirrors PlanScreen's `summary.slice(0, 5)` carousel, +1 of headroom. Kept
// small on purpose — pulling all ~113 covers at launch would be wasteful.
const FEATURED_COUNT = 6;

// WAVE A (audio) — short delay so narration starts DURING the splash screen, but
// still lets the critical first fetches (daily-verse data + backgrounds manifest)
// grab the radio first. Deliberately NOT behind runAfterInteractions (that would
// wait until the launch animation settles, i.e. past the splash).
const AUDIO_DEFER_MS = 400;
// WAVE B (secondary) — well past first render, so plan covers/details never
// compete with the launch frame, SDK init, or the audio warm-up.
const SECONDARY_DEFER_MS = 1200;
// WAVE C (puzzle art) — after the secondary wave has had its turn; also re-runs
// the moment a painting is finished so the next board is already on disk.
const PUZZLE_DEFER_MS = 2600;
// WAVE D (topic pages, owner 2026-09-16) — the home card's chips for today and
// tomorrow once the puzzle art is on its way, then the WHOLE language set at
// low priority (≈4 MB once per language per content version, two fetches at
// a time, foreground only). A sweep cut short by a backgrounding resumes on
// the next return; a completed one costs later launches a single storage read.
const TOPICS_FEATURED_DEFER_MS = 3400;
const TOPICS_ALL_DEFER_MS = 12_000;
// WAVE E ("Her Story", dev-guide §11d) — the current story's article and
// photo, and the next one's on the eve of its opening; foreground only.
const STORIES_DEFER_MS = 5000;
// WAVE F (mood verses, dev-guide §4) — the next card of every mood's deck for
// the edition she reads: ≤9 chapter reads (~3.4 KB each), cache hits after day
// one, so the verse behind "How are you feeling today?" types in at once.
// 7 s: after the puzzle art (2.6 s), the featured topic pages (3.4 s) and the
// story (5 s) have had the radio, before the 4 MB topics sweep at 12 s.
const MOOD_VERSES_DEFER_MS = 7000;
// WAVE H (personal banners, dev-guide §10 — owner 2026-09-24) — the chapters
// behind today's and tomorrow's 15 hourly banners for a reader with
// onboarding answers: ≤30 chapter reads through the reader's own cache, hits
// after day one, one storage read and out for a reader without answers. The
// Notifee bake reads the cache ONLY (it also runs headless), so this wave is
// what lets her verses reach the tray at all. 9 s: after wave F's nine reads
// at 7 s, before the 4 MB topics sweep at 12 s.
const PERSONAL_BANNERS_DEFER_MS = 9000;
// WAVE G (Bible cache sweep, dev-guide §12) — rows keyed under a superseded
// CORPUS_COMMIT tag: every bump re-keyed bible:ch/idx/dl/commentary and left
// the old rows behind (5–8 MB per downloaded edition, forever, and bible:ch is
// outside storageBudget's self-heal on purpose). Disk only, once per process;
// a beat after the topics sweep at 12 s has queued its first fetches.
const BIBLE_PURGE_DEFER_MS = 13_000;

export default function PrefetchManager({ appReady }: { appReady: boolean }) {
  const { lang } = useUILanguage();
  const { todayDay } = useDailyVerses();
  const { summary, loadPlan } = useFeaturedPlans();
  const { loaded: backgroundsLoaded } = usePrayerBackgrounds();
  const { progress: quizProgress } = useQuiz();

  // ── WAVE A: today's prayer narration — as early as the splash screen ───────
  // Gated ONLY on today's verse + language (available very early), NOT on
  // appReady / backgroundsLoaded, so the audio the user is most likely to tap
  // first is already downloading behind the loading overlay. Downloads are
  // native + sequential (one clip at a time), so this never janks launch.
  const audioDone = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!todayDay || !lang) return;
    const key = `${lang}:${todayDay}`;
    if (audioDone.current.has(key)) return;
    audioDone.current.add(key);

    let cancelled = false;
    const t = setTimeout(() => {
      if (!cancelled) void runAudioPrefetch({ todayDay, uiLang: lang });
    }, AUDIO_DEFER_MS);

    return () => { cancelled = true; clearTimeout(t); };
  }, [todayDay, lang]);

  // ── WAVE B: plan covers + detail bodies — deferred past first render ────────
  const secondaryDone = useRef<Set<string>>(new Set());
  const secondaryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!appReady || !backgroundsLoaded) return;   // wait for first frame + phases 1-2 underway
    if (summary.length === 0) return;              // bundled summary not ready
    if (secondaryDone.current.has(lang)) return;
    secondaryDone.current.add(lang);

    let cancelled = false;
    const featuredSlugs = summary.slice(0, FEATURED_COUNT).map((p) => p.slug);

    const handle = InteractionManager.runAfterInteractions(() => {
      secondaryTimer.current = setTimeout(() => {
        if (cancelled) return;
        void runSecondaryPrefetch({ featuredSlugs, loadPlan });
      }, SECONDARY_DEFER_MS);
    });

    return () => {
      cancelled = true;
      handle.cancel?.();
      if (secondaryTimer.current) clearTimeout(secondaryTimer.current);
    };
  }, [appReady, backgroundsLoaded, summary, lang, loadPlan]);

  // ── WAVE C: the puzzle painting in progress + the next one ─────────────────
  // Keyed on the painting index, not the language: the files are the same in
  // every language, and finishing a painting must warm the next board at once.
  // The bundled first painting has nothing to fetch.
  const paintingIndex = puzzleView(quizProgress.completedSets, QUIZ_ART_COUNT, LAST_ART_TILES).paintingIndex;
  const puzzleDone = useRef<Set<number>>(new Set());
  useEffect(() => {
    if (!appReady || !backgroundsLoaded) return;
    if (puzzleDone.current.has(paintingIndex)) return;
    puzzleDone.current.add(paintingIndex);
    // Both sizes of the painting in progress and the next one, mirrored to
    // disk (services/puzzleArtCache) while she is still on the home screen —
    // the board then renders a local file, never a live CDN fetch.
    const arts = [paintingIndex, paintingIndex + 1]
      .filter(i => i >= 0 && i < QUIZ_ART_COUNT)
      .map(i => artworkAt(i))
      .filter(a => a.id !== FIRST_ART_ID);
    if (arts.length === 0) return;
    let cancelled = false;
    const t = setTimeout(() => { if (!cancelled) void prefetchArt(arts); }, PUZZLE_DEFER_MS);
    return () => { cancelled = true; clearTimeout(t); };
  }, [appReady, backgroundsLoaded, paintingIndex]);

  // ── WAVE D: topic pages — the chips she sees, then the whole language ──────
  const topicsDone = useRef<Set<string>>(new Set());   // languages whose sweep completed
  useEffect(() => {
    if (!appReady || !backgroundsLoaded) return;
    if (topicsDone.current.has(lang)) return;
    let cancelled = false;
    let sweepTimer: ReturnType<typeof setTimeout> | null = null;
    const today = dayNumberOf();
    const featured = [...new Set([...featuredTopicIds(today), ...featuredTopicIds(today + 1)])];
    const sweep = () => {
      if (cancelled) return;
      void prefetchAllTopics(lang).then(complete => { if (complete) topicsDone.current.add(lang); });
    };
    const t = setTimeout(() => {
      if (cancelled) return;
      void prefetchTopicPages(lang, featured).finally(() => {
        if (cancelled) return;
        sweepTimer = setTimeout(sweep, TOPICS_ALL_DEFER_MS - TOPICS_FEATURED_DEFER_MS);
      });
    }, TOPICS_FEATURED_DEFER_MS);
    // Resume an interrupted sweep on the next foreground (prefetchAllTopics
    // de-duplicates a sweep already running).
    const sub = AppState.addEventListener('change', s => {
      if (s !== 'active' || cancelled || topicsDone.current.has(lang)) return;
      if (sweepTimer) clearTimeout(sweepTimer);
      sweepTimer = setTimeout(sweep, TOPICS_ALL_DEFER_MS);
    });
    return () => { cancelled = true; clearTimeout(t); if (sweepTimer) clearTimeout(sweepTimer); sub.remove(); };
  }, [appReady, backgroundsLoaded, lang]);

  // ── WAVE E: the story she will see on the home card ────────────────────────
  const stories = useStories();
  const currentId = stories.current?.id ?? null;
  const nextEve = stories.position.daysLeft <= 1;
  const storiesRef = useRef(stories);
  storiesRef.current = stories;
  useEffect(() => {
    if (!appReady || !backgroundsLoaded || !stories.ready || !currentId) return;
    const t = setTimeout(() => {
      if (AppState.currentState !== 'active') return;
      const s = storiesRef.current;
      if (s.current) prefetchStory(lang, s.current);
      const next = s.index.pieces[s.position.current];
      if (next && nextEve) prefetchStory(lang, next);
    }, STORIES_DEFER_MS);
    return () => clearTimeout(t);
  }, [appReady, backgroundsLoaded, lang, stories.ready, currentId, nextEve]);

  // ── WAVE F: the next mood-verse cards ──────────────────────────────────────
  const { current: translation } = useTranslation();
  const moodWarmDone = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!appReady || !backgroundsLoaded || moodWarmDone.current.has(translation.id)) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (moodWarmDone.current.has(translation.id) || AppState.currentState !== 'active') return;
        // The launch overlay can still be up (first-open ad gate holds it up to
        // 12 s): nine reads under the loading ad's own request is not worth
        // it — re-armed by the next foreground event or, simply, next launch.
        if (isLaunchOverlayUp()) return;
        moodWarmDone.current.add(translation.id);
        warmMoodVerses(translation).catch(() => {});
      }, MOOD_VERSES_DEFER_MS);
    };
    arm();
    // Backgrounded at the 4.6 s mark → try again on the next return.
    const sub = AppState.addEventListener('change', s => { if (s === 'active') arm(); });
    return () => { if (timer) clearTimeout(timer); sub.remove(); };
  }, [appReady, backgroundsLoaded, translation]);

  // ── WAVE H: the chapters behind her hourly banners ─────────────────────────
  // Gated like Wave F: foreground only, never under the launch overlay (the
  // first-open ad gate can hold it up to 12 s), once per process per language
  // (the banners are baked per UI language), re-armed by the next foreground.
  // The edition is read from storage inside, as the bake reads it.
  const bannersWarmDone = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!appReady || !backgroundsLoaded || bannersWarmDone.current.has(lang)) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (bannersWarmDone.current.has(lang) || AppState.currentState !== 'active' || isLaunchOverlayUp()) return;
        bannersWarmDone.current.add(lang);
        warmPersonalBanners(lang).catch(() => {});
      }, PERSONAL_BANNERS_DEFER_MS);
    };
    arm();
    const sub = AppState.addEventListener('change', s => { if (s === 'active') arm(); });
    return () => { if (timer) clearTimeout(timer); sub.remove(); };
  }, [appReady, backgroundsLoaded, lang]);

  // ── WAVE G: sweep the Bible cache of superseded corpus tags ────────────────
  // Gated like Wave F: foreground only, never under the launch overlay (the
  // first-open ad gate can hold it up to 12 s), re-armed by the next foreground.
  const purgeDone = useRef(false);
  useEffect(() => {
    if (!appReady || !backgroundsLoaded || purgeDone.current) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (purgeDone.current || AppState.currentState !== 'active' || isLaunchOverlayUp()) return;
        purgeDone.current = true;
        purgeStaleBibleCache()
          .then(rows => { if (rows > 0) logEvent('bible_cache_purged', { rows }); })
          .catch(() => {});
      }, BIBLE_PURGE_DEFER_MS);
    };
    arm();
    const sub = AppState.addEventListener('change', s => { if (s === 'active') arm(); });
    return () => { if (timer) clearTimeout(timer); sub.remove(); };
  }, [appReady, backgroundsLoaded]);

  return null;
}
