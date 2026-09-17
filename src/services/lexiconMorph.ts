// Morphology codes → the one line the lexicon card shows under the word.
//
// Old Testament: the CrossWire KJV tags verbs with Strong's parsing numbers
// ("TH8804" = Qal Perfect, constants/hebrewTenseCodes). New Testament: every
// word carries a Robinson code ("N-NSM", "V-IAI-3S", "T-NSM") — decoded here.
// Unknown pieces fall back to the raw code rather than to nothing, so a
// future code never produces a blank line.
import { HEBREW_TENSE_CODES } from '../constants/hebrewTenseCodes';

const ROBINSON_POS: Record<string, string> = {
  N: 'noun', V: 'verb', T: 'definite article', A: 'adjective', ADV: 'adverb', CONJ: 'conjunction', PREP: 'preposition',
  PRT: 'particle', P: 'personal pronoun', R: 'relative pronoun', D: 'demonstrative pronoun', I: 'interrogative pronoun',
  F: 'reflexive pronoun', C: 'reciprocal pronoun', X: 'indefinite pronoun', Q: 'correlative pronoun', K: 'correlative pronoun',
  S: 'possessive pronoun', COND: 'conditional particle', INJ: 'interjection', HEB: 'Hebrew word', ARAM: 'Aramaic word',
};
const CASE: Record<string, string> = { N: 'nominative', G: 'genitive', D: 'dative', A: 'accusative', V: 'vocative' };
const NUMBER: Record<string, string> = { S: 'singular', P: 'plural' };
const GENDER: Record<string, string> = { M: 'masculine', F: 'feminine', N: 'neuter' };
const TENSE: Record<string, string> = { P: 'present', I: 'imperfect', F: 'future', A: 'aorist', X: 'perfect', Y: 'pluperfect', R: 'perfect' };
const VOICE: Record<string, string> = { A: 'active', M: 'middle', P: 'passive', E: 'middle or passive', D: 'middle deponent', O: 'passive deponent', N: 'middle or passive deponent', Q: 'impersonal active', X: 'no voice' };
const MOOD: Record<string, string> = { I: 'indicative', S: 'subjunctive', O: 'optative', M: 'imperative', N: 'infinitive', P: 'participle', R: 'imperative' };
const PERSON: Record<string, string> = { '1': '1st person', '2': '2nd person', '3': '3rd person' };

function robinsonNoun(code: string, base: string): string {
  // N-NSM / A-GPF / T-DSN / P-1GS (personal pronoun with person)
  const m = /^([A-Z]+)-(?:([123])?)([NGDAV])?([SP])?([MFN])?/.exec(code);
  if (!m) return base;
  const parts = [base];
  if (m[2]) parts.push(PERSON[m[2]]);
  if (m[3]) parts.push(CASE[m[3]]);
  if (m[4]) parts.push(NUMBER[m[4]]);
  if (m[5]) parts.push(GENDER[m[5]]);
  return parts.join(', ');
}

function robinsonVerb(code: string): string {
  // V-IAI-3S / V-2AAI-3S (second aorist) / V-PAP-NSM (participle with case) / V-PAN (infinitive)
  const m = /^V-(2)?([PIFAXYR])([AMPEDONQX])([ISOMNPR])(?:-([123])([SP]))?(?:-([NGDAV])([SP])([MFN]))?/.exec(code);
  if (!m) return `verb ${code.slice(2)}`;
  const parts = ['verb'];
  parts.push(`${m[1] ? 'second ' : ''}${TENSE[m[2]] ?? m[2]}`);
  parts.push(VOICE[m[3]] ?? m[3]);
  parts.push(MOOD[m[4]] ?? m[4]);
  if (m[5]) parts.push(`${PERSON[m[5]]} ${NUMBER[m[6]]}`);
  if (m[7]) parts.push(`${CASE[m[7]]} ${NUMBER[m[8]]} ${GENDER[m[9]]}`);
  return parts.join(', ');
}

/** One Robinson code → "noun, nominative, singular, masculine". */
export function describeRobinson(code: string): string {
  const head = code.split('-')[0];
  if (head === 'V') return robinsonVerb(code);
  const base = ROBINSON_POS[head] ?? head.toLowerCase();
  return robinsonNoun(code, base);
}

/** "TH8804" → "Qal Perfect" (verb form) — or null for the Kethiv/Qere text notes. */
export function describeHebrewTense(code: string): string | null {
  const n = Number(code.replace(/^TH0*/, ''));
  if (!Number.isFinite(n)) return null;
  if (n >= 8675 && n <= 8678) return null;             // textual notes, not forms
  const name = HEBREW_TENSE_CODES[n];
  return name ? `verb, ${name}` : null;
}

/**
 * The form line for a tagged phrase. `morph` is the tuple's third slot:
 * "TH8804" (OT verb), "" (OT non-verb), or one Robinson code per Strong number
 * ("T-NSM N-NSM"); `ids` are the phrase's numbers, `primary` the chosen one.
 */
export function describeForm(morph: string, ids: string[], primary: string): string | null {
  if (!morph) return null;
  const codes = morph.split(' ').filter(Boolean);
  if (codes[0]?.startsWith('TH')) return describeHebrewTense(codes[0]);
  const at = ids.indexOf(primary);
  const code = codes[at >= 0 && at < codes.length ? at : codes.length - 1];
  return code ? describeRobinson(code) : null;
}
