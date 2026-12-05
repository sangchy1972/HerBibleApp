// Persistence + edition defaults for Parallel / Compare Versions in BibleScreen.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { EDITIONS, editionById, isEditionId, type Edition, type EditionId } from '../constants/editions';

export const PARALLEL_PREFS_KEY = 'bible:parallel:v1';
export const PARALLEL_PREVIEW_KEY = 'bible:parallel-preview:v1';

export interface ParallelPrefs {
  enabled: boolean;
  secondaryId: EditionId | null;
}

const DEFAULT_PREFS: ParallelPrefs = { enabled: false, secondaryId: null };

export async function loadParallelPrefs(): Promise<ParallelPrefs> {
  try {
    const raw = await AsyncStorage.getItem(PARALLEL_PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<{ enabled: unknown; secondaryId: unknown }>;
    return {
      enabled: parsed.enabled === true,
      secondaryId: isEditionId(parsed.secondaryId) ? parsed.secondaryId : null,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export async function saveParallelPrefs(prefs: ParallelPrefs): Promise<void> {
  await AsyncStorage.setItem(PARALLEL_PREFS_KEY, JSON.stringify(prefs)).catch(() => {});
}

export async function loadParallelPreviewChapter(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(PARALLEL_PREVIEW_KEY);
    return raw && raw.includes(':') ? raw : null;
  } catch {
    return null;
  }
}

export async function saveParallelPreviewChapter(chapterKey: string): Promise<void> {
  await AsyncStorage.setItem(PARALLEL_PREVIEW_KEY, chapterKey).catch(() => {});
}

/**
 * Pick a sensible default secondary edition when the user enables Parallel
 * Compare for the first time (or switches primary to match their current
 * secondary): pairs modern↔classic within the same language when available,
 * otherwise pairs with Berean Standard Bible (`en-bsb`) or KJV (`en`).
 */
export function defaultSecondaryEdition(primary: Edition): EditionId {
  const sibling = EDITIONS.find(e => e.code === primary.code && e.id !== primary.id);
  if (sibling) return sibling.id;
  return primary.id === 'en-bsb' ? 'en' : 'en-bsb';
}

/** Short pill label rendered beside each parallel verse in the reader. */
export function editionShortLabel(id: EditionId): string {
  switch (id) {
    case 'en-bsb': return 'BSB';
    case 'en': return 'KJV';
    case 'zh-Hans': return '和合本';
    case 'zh-Hant': return '和合本';
    case 'de': return 'LUT 1912';
    case 'fr': return 'LSG 1910';
    case 'es-pddpt': return 'PDT';
    case 'es-ntbt': return 'NTBT';
    case 'es-bes': return 'BES';
    case 'es': return 'RV1909';
    case 'pt-blivre': return 'Bíblia Livre';
    case 'pt': return 'Almeida';
    default: return editionById(id).edition;
  }
}
