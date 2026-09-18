// Original-language lexicon (owner 2026-09-17): the pure pieces — morphology
// decoding, the full-entry markup parser, the key-number search and the
// phrase → primary Strong's number rule.

jest.mock('react-native', () => ({
  Platform: { OS: 'android', select: (o: Record<string, unknown>) => o.android ?? o.default },
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
  PixelRatio: { get: () => 3 },
}));

import { describeRobinson, describeHebrewTense, describeForm } from '../src/services/lexiconMorph';
import { parseLexiconMarkup } from '../src/components/bible/lexiconMarkup';
import { searchLexiconIndex } from '../src/services/lexiconService';
import { primaryStrongs, parseLexiconRef, humanizePos, type LexiconIndexRow } from '../src/constants/lexicon';

describe('Robinson codes', () => {
  it('decodes nouns, articles and pronouns', () => {
    expect(describeRobinson('N-NSM')).toBe('noun, nominative, singular, masculine');
    expect(describeRobinson('T-DSF')).toBe('definite article, dative, singular, feminine');
    expect(describeRobinson('P-1GS')).toBe('personal pronoun, 1st person, genitive, singular');
    expect(describeRobinson('A-GPN')).toBe('adjective, genitive, plural, neuter');
    expect(describeRobinson('CONJ')).toBe('conjunction');
    expect(describeRobinson('PREP')).toBe('preposition');
  });
  it('decodes verbs, second aorists and participles', () => {
    expect(describeRobinson('V-IAI-3S')).toBe('verb, imperfect, active, indicative, 3rd person singular');
    expect(describeRobinson('V-2AAI-3S')).toBe('verb, second aorist, active, indicative, 3rd person singular');
    expect(describeRobinson('V-PAP-NSM')).toBe('verb, present, active, participle, nominative singular masculine');
    expect(describeRobinson('V-PAN')).toBe('verb, present, active, infinitive');
  });
  it('never returns an empty line for an unknown code', () => {
    expect(describeRobinson('ZZ-QQ')).toBe('zz');
    expect(describeRobinson('V-ZZZ')).toBe('verb ZZZ');
  });
});

describe('Hebrew parsing codes', () => {
  it('names the stem and conjugation', () => {
    expect(describeHebrewTense('TH8804')).toBe('verb, Qal Perfect');
    expect(describeHebrewTense('TH8686')).toBe('verb, Hiphil Imperfect');
    expect(describeHebrewTense('TH8755')).toBe('verb, Peel Imperfect');
  });
  it('treats Kethiv / Qere notes and unknown numbers as no form', () => {
    expect(describeHebrewTense('TH8675')).toBeNull();
    expect(describeHebrewTense('TH9999')).toBeNull();
  });
});

describe('describeForm', () => {
  it('OT verb: the one Strong code applies to the phrase', () => {
    expect(describeForm('TH8804', ['H853', 'H1254'], 'H1254')).toBe('verb, Qal Perfect');
  });
  it('NT: the code aligned with the chosen number', () => {
    expect(describeForm('T-NSM N-NSM', ['G3588', 'G3056'], 'G3056')).toBe('noun, nominative, singular, masculine');
    expect(describeForm('T-NSM N-NSM', ['G3588', 'G3056'], 'G3588')).toBe('definite article, nominative, singular, masculine');
  });
  it('no morphology → null', () => {
    expect(describeForm('', ['H7225'], 'H7225')).toBeNull();
  });
});

describe('primaryStrongs / refs', () => {
  it('skips the article and the object marker, keeps the content word', () => {
    expect(primaryStrongs(['G3588', 'G3056'])).toBe('G3056');
    expect(primaryStrongs(['H853', 'H1254'])).toBe('H1254');
    expect(primaryStrongs(['H853'])).toBe('H853');
    expect(primaryStrongs(['H7225'])).toBe('H7225');
  });
  it('parses the build\'s ref format', () => {
    expect(parseLexiconRef('genesis 1:1')).toEqual({ slug: 'genesis', chapter: 1, verse: 1 });
    expect(parseLexiconRef('i-samuel 17:4')).toEqual({ slug: 'i-samuel', chapter: 17, verse: 4 });
    expect(parseLexiconRef('Genesis 1')).toBeNull();
  });
});

describe('parseLexiconMarkup', () => {
  it('splits bold, italic and refs into runs', () => {
    const runs = parseLexiconMarkup('<b>λόγος</b>, -ου\n1. <b>a word</b>: <ref r="matthew 8:8">Mat.8:8</ref>, <i>al.</i>');
    expect(runs).toEqual([
      { text: 'λόγος', b: true }, { text: ', -ου\n1. ' }, { text: 'a word', b: true }, { text: ': ' },
      { text: 'Mat.8:8', ref: 'matthew 8:8' }, { text: ', ' }, { text: 'al.', i: true },
    ]);
  });
  it('tolerates stray closing tags and plain text', () => {
    expect(parseLexiconMarkup('plain')).toEqual([{ text: 'plain' }]);
    expect(parseLexiconMarkup('</b>x')).toEqual([{ text: 'x' }]);
  });
});

describe('searchLexiconIndex', () => {
  const rows: LexiconIndexRow[] = [
    ['H3056', 'יָלַד', 'ya.lad', 'to bear', 12, 'bear'],
    ['G3056', 'λόγος', 'logos', 'word', 341, 'word'],
    ['G3057', 'λόγχη', 'logchē', 'spear', 1, 'spear'],
    ['G26', 'ἀγάπη', 'agapē', 'love', 114, 'love'],
    ['G25', 'ἀγαπάω', 'agapaō', 'to love', 143, 'love'],
  ];
  it('a number matches exactly first, then by prefix, optionally by language', () => {
    expect(searchLexiconIndex(rows, 'G3056').map(r => r[0])).toEqual(['G3056']);
    expect(searchLexiconIndex(rows, 'G305').map(r => r[0])).toEqual(['G3056', 'G3057']);
    expect(searchLexiconIndex(rows, '3056').map(r => r[0])).toEqual(['G3056', 'H3056']);
    expect(searchLexiconIndex(rows, 'h 3056').map(r => r[0])).toEqual(['H3056']);
  });
  it('text matches transliteration, lemma, gloss and rendering — prefixes before substrings', () => {
    expect(searchLexiconIndex(rows, 'logos').map(r => r[0])).toEqual(['G3056']);
    expect(searchLexiconIndex(rows, 'λόγ').map(r => r[0])).toEqual(['G3056', 'G3057']);
    expect(searchLexiconIndex(rows, 'love').map(r => r[0])).toEqual(['G26', 'G25']);
    expect(searchLexiconIndex(rows, 'ove').map(r => r[0])).toEqual(['G26', 'G25']);
  });
  it('an empty query returns nothing', () => {
    expect(searchLexiconIndex(rows, '  ')).toEqual([]);
  });
});

describe('humanizePos', () => {
  it('decodes the raw STEP codes v1 shipped for function words and leaves prose alone', () => {
    expect(humanizePos('p')).toBe('pronoun');
    expect(humanizePos('t')).toBe('article');
    expect(humanizePos('relp')).toBe('relative particle');
    expect(humanizePos('inj')).toBe('interjection');
    expect(humanizePos('noun, feminine')).toBe('noun, feminine');
    expect(humanizePos('name, masculine (person)')).toBe('name, masculine (person)');
    expect(humanizePos('')).toBe('');
    expect(humanizePos(undefined)).toBe('');
  });
});
