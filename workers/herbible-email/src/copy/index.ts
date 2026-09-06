// The seven copy packs, bundled into the Worker (≈160KB, well under the 1MB
// script limit — spec §5 "文案包放哪"). Changing copy = edit JSON + deploy.
// `scripts/validate.py` (and the jest mirror in __tests__/emailCopy.test.ts)
// guarantees the six translations keep the master's key + variable structure.
import en from '../../copy/en.json';
import es from '../../copy/es.json';
import pt from '../../copy/pt.json';
import fr from '../../copy/fr.json';
import de from '../../copy/de.json';
import zhHans from '../../copy/zh-Hans.json';
import zhHant from '../../copy/zh-Hant.json';
import type { CopyPack, Locale } from '../types';

export const COPY: Record<Locale, CopyPack> = {
  en: en as unknown as CopyPack,
  es: es as unknown as CopyPack,
  pt: pt as unknown as CopyPack,
  fr: fr as unknown as CopyPack,
  de: de as unknown as CopyPack,
  'zh-Hans': zhHans as unknown as CopyPack,
  'zh-Hant': zhHant as unknown as CopyPack,
};

// The app's `uilang` values are exactly our locale codes, but the profile may
// also carry a device/browser tag (pt-BR, zh-TW, es-419…) from older builds, so
// resolve generously and never throw — English is the documented fallback.
export function normalizeLocale(input: string | null | undefined): Locale {
  const raw = (input ?? '').trim();
  if (!raw) return 'en';
  if ((COPY as Record<string, CopyPack>)[raw]) return raw as Locale;
  const lower = raw.toLowerCase().replace('_', '-');
  if (lower.startsWith('zh')) {
    return /hant|tw|hk|mo/.test(lower) ? 'zh-Hant' : 'zh-Hans';
  }
  const base = lower.split('-')[0];
  return (['en', 'es', 'pt', 'fr', 'de'].includes(base) ? base : 'en') as Locale;
}
