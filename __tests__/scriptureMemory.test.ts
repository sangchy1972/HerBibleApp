import {
  buildClozeStep,
  buildFirstLetterStep,
  buildOverlayMemoryCard,
  computeMemoryStreak,
  EMPTY_MEMORY_PROGRESS,
  evaluateMemoryMilestones,
  mergeMemoryProgress,
  recordMemoryCompletion,
  tokenizeVerse,
} from '../src/services/scriptureMemory';
import { MEMORY_VERSES } from '../src/constants/memoryVerses';
import { mergeSnapshots } from '../src/services/progressMerge';
import { deepLinkPath, routeForPath } from '../src/navigation/deepLinkRoutes';
import { routeForNotification } from '../src/navigation/notifRoute';

describe('Scripture Memory engine & routing (v1.8.0 A2)', () => {
  it('builds deterministic cloze blanks and choices for English and Chinese verses', () => {
    const en = 'The LORD is my shepherd; I shall not want.';
    const enCloze = buildClozeStep(en, 'seed-en');
    expect(enCloze.answers.length).toBeGreaterThanOrEqual(2);
    expect(enCloze.choices.length).toBeGreaterThanOrEqual(enCloze.answers.length);
    for (const ans of enCloze.answers) {
      expect(enCloze.choices.some(c => c.label === ans)).toBe(true);
    }

    const zh = '耶和华是我的牧者，我必不至缺乏。';
    const zhCloze = buildClozeStep(zh, 'seed-zh');
    expect(zhCloze.answers.length).toBeGreaterThanOrEqual(2);
    for (const ans of zhCloze.answers) {
      expect(zhCloze.choices.some(c => c.label === ans)).toBe(true);
    }
  });

  it('builds first-letter / first-character clues for both Latin and CJK', () => {
    const enClues = buildFirstLetterStep('The LORD is my shepherd.');
    const shepherd = enClues.find(t => t.text === 'shepherd');
    expect(shepherd?.clue).toBe('s______');

    const zhClues = buildFirstLetterStep('耶和华是我的牧者。');
    const firstWord = zhClues.find(t => t.isWord);
    expect(firstWord).toBeDefined();
    expect(firstWord!.clue.startsWith(Array.from(firstWord!.text)[0])).toBe(true);
    expect(firstWord!.clue).toContain('＿');
  });

  it('builds a 1-blank interactive overlay card with 4 unique options', () => {
    const card = buildOverlayMemoryCard(
      'I can do all things through Christ which strengtheneth me.',
      'Philippians 4:13',
      'overlay:1',
    );
    expect(card).not.toBeNull();
    expect(card!.question).toContain('____');
    expect(card!.question).toContain('Philippians 4:13');
    expect(card!.options).toHaveLength(4);
    expect(new Set(card!.options.map(o => o.toLowerCase())).size).toBe(4);
  });

  it('ships all 12 curated memory verses across all 7 supported languages', () => {
    expect(MEMORY_VERSES).toHaveLength(12);
    const langs = ['en', 'zh-Hans', 'zh-Hant', 'es', 'pt', 'de', 'fr'] as const;
    for (const v of MEMORY_VERSES) {
      for (const l of langs) {
        expect(v.ref[l]?.trim().length).toBeGreaterThan(0);
        expect(v.text[l]?.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('computes streaks, milestones, and cloud backup merges without data loss', () => {
    let prog = EMPTY_MEMORY_PROGRESS;
    prog = recordMemoryCompletion(prog, { ref: 'Psalm 23:1', text: 'The LORD is my shepherd.', todayYmd: '2026-11-27' });
    prog = recordMemoryCompletion(prog, { ref: 'John 14:27', text: 'Peace I leave with you.', todayYmd: '2026-11-28' });
    prog = recordMemoryCompletion(prog, { ref: 'Isaiah 41:10', text: 'Fear thou not.', todayYmd: '2026-11-29' });

    expect(computeMemoryStreak(prog.completedDates, '2026-11-29')).toBe(3);
    expect(computeMemoryStreak(prog.completedDates, '2026-11-30')).toBe(3); // 1-day grace
    expect(computeMemoryStreak(prog.completedDates, '2026-12-01')).toBe(0);

    const milestones = evaluateMemoryMilestones(prog, '2026-11-29');
    expect(milestones.find(m => m.id === 'first')?.achieved).toBe(true);
    expect(milestones.find(m => m.id === 'streak3')?.achieved).toBe(true);
    expect(milestones.find(m => m.id === 'five')?.achieved).toBe(false);

    const remote = recordMemoryCompletion(EMPTY_MEMORY_PROGRESS, {
      ref: 'Romans 8:28',
      text: 'All things work together for good.',
      todayYmd: '2026-11-25',
    });
    const mergedDirect = mergeMemoryProgress(prog, remote);
    expect(Object.keys(mergedDirect.mastered)).toHaveLength(4);
    expect(mergedDirect.completedDates).toEqual(['2026-11-25', '2026-11-27', '2026-11-28', '2026-11-29']);

    const { merged } = mergeSnapshots(
      { 'scriptureMemory:v1': JSON.stringify(prog) },
      { 'scriptureMemory:v1': JSON.stringify(remote) },
    );
    expect(Object.keys(JSON.parse(merged['scriptureMemory:v1']).mastered)).toHaveLength(4);
  });

  it('routes herbible://memory, herbible://reading-map, and interactive notification slots cleanly', () => {
    const deps = { hasPlan: () => false, kindByTime: () => 'morning' as const };
    expect(routeForPath(deepLinkPath('herbible://memory?src=overlay'), deps)).toEqual({
      screen: 'ScriptureMemory',
      params: { source: 'overlay' },
    });
    expect(routeForPath(deepLinkPath('herbible://reading-map'), deps)).toEqual({
      screen: 'BibleReadingMap',
    });

    const ctx = {
      now: new Date(2026, 10, 29, 15, 0),
      todayYmd: '2026-11-29',
      todayDay: 10,
      isDone: () => false,
      hasVerse: () => true,
    };
    expect(routeForNotification({ slot: 'memory' }, ctx)).toEqual({
      screen: 'ScriptureMemory',
      params: { source: 'notif' },
    });
    expect(routeForNotification({ slot: 'quiz' }, ctx)).toEqual({
      screen: 'Quiz',
    });
  });

  it('uses localized distractors for non-English/Traditional verses and skips standalone punctuation', () => {
    const esCloze = buildClozeStep('Jehová es mi pastor; nada me faltará.', 'es-short', [], 'es');
    const esLabels = esCloze.choices.map(c => c.label.toLowerCase());
    expect(esLabels).not.toContain('grace');
    expect(esLabels).not.toContain('peace');
    expect(esLabels).not.toContain('light');

    const twCloze = buildClozeStep('耶和華是我的牧者，我必不致缺乏。', 'tw-short', [], 'zh-Hant');
    const twJoined = twCloze.choices.map(c => c.label).join('');
    expect(twJoined).not.toContain('慈爱');
    expect(twJoined).not.toContain('信实');
    expect(twJoined).not.toContain('喜乐');

    const tokens = tokenizeVerse('Peace -- I leave with you’ said the Lord.');
    const wordTexts = tokens.filter(t => t.isWord).map(t => t.text);
    expect(wordTexts).not.toContain('--');
    expect(wordTexts).not.toContain('’');
    expect(wordTexts).toContain('you');
  });
});
