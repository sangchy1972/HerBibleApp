// The app-wide type floor (owner 2026-09-29: "把字号下限设置为 12"). Every
// `fontSize` in src — stylesheet, inline, scaleFont(), the coach bubble's
// ts() — is at least MIN_FONT_SIZE, and every text that may shrink itself
// (`adjustsFontSizeToFit`) keeps its rendered size on the floor too. A
// smaller size fails here, not in a screenshot three releases later.
import fs from 'node:fs';
import path from 'node:path';
import { MIN_FONT_SIZE } from '../src/constants/theme';

const SRC = path.join(__dirname, '..', 'src');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|jsx?)$/.test(name)) out.push(p);
  }
  return out;
}

const NUMBER = '([0-9]+(?:\\.[0-9]+)?)';
const PATTERNS = [
  new RegExp(`fontSize\\s*[:=]\\s*\\{?\\s*${NUMBER}`, 'g'),   // fontSize: 12 / fontSize={12}
  new RegExp(`scaleFont\\(\\s*${NUMBER}`, 'g'),                // inline sizes on iOS
  new RegExp(`\\bts\\(\\s*${NUMBER}\\s*\\)`, 'g'),             // SpotlightCoach's bubble scale
];

function sizesBelowFloor(): string[] {
  const hits: string[] = [];
  for (const file of walk(SRC)) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      for (const re of PATTERNS) {
        re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(line))) {
          const v = Number(m[1]);
          if (v < MIN_FONT_SIZE) hits.push(`${path.relative(SRC, file)}:${i + 1} → ${m[0].trim()}`);
        }
      }
    });
  }
  return hits;
}

describe('type floor', () => {
  it(`is ${MIN_FONT_SIZE}`, () => {
    expect(MIN_FONT_SIZE).toBe(12);
  });

  it('no fontSize in src is below the floor', () => {
    expect(sizesBelowFloor()).toEqual([]);
  });

  // The shrink floors are checked by hand against the style each text uses
  // (the pairing is not mechanical): a scale under 0.8 needs a face of 15+.
  it('no self-shrinking text can go under the floor', () => {
    const hits: string[] = [];
    for (const file of walk(SRC)) {
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, i) => {
        const m = /minimumFontScale=\{\s*([0-9.]+)\s*\}/.exec(line);
        if (!m) return;
        const scale = Number(m[1]);
        // Known pairings (fontSize × scale must be ≥ MIN_FONT_SIZE):
        //   TabBar label 12 × 1; QuizOptionButton 16.5 (compact) × 0.85;
        //   BibleScreen drawerPill / bookName 15 × 0.8; ProfileScreen
        //   removeAdsHero 21 × 0.8, removeAdsBtn 14 × 0.86, statNum 22 × 0.6;
        //   LanguageBibleSheet dialog buttons 15 × 0.8.
        const face = /statNum/.test(lines.slice(Math.max(0, i - 2), i + 1).join(' ')) ? 22
          : /removeAdsHero/.test(lines.slice(Math.max(0, i - 4), i + 1).join(' ')) ? 21
          : /removeAdsBtnText/.test(lines.slice(Math.max(0, i - 4), i + 1).join(' ')) ? 14
          : /QuizOptionButton/.test(file) ? 16.5
          : /TabBar/.test(file) ? 12
          : 15;
        if (face * scale < MIN_FONT_SIZE - 0.01) hits.push(`${path.relative(SRC, file)}:${i + 1} → ${face} × ${scale}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
