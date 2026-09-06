// M2 acceptance: 22 emails × 7 locales render clean from the content team's
// fixtures, plus every branch in HANDOFF.md §5's table.
import fixturesJson from '../scripts/fixtures.json';
import { COPY } from '../src/copy';
import { renderEmail, type Rendered, type RenderLinks, type RenderResult, type Vars } from '../src/render';
import { LOCALES, type Locale } from '../src/types';

const fixtures = fixturesJson as unknown as Record<string, Record<string, string>>;
const ASSET = 'https://covers.everlandapps.com/email';
const LINKS: RenderLinks = {
  cta_primary: 'https://everlandapps.com/open?to=home',
  cta_secondary: 'https://everlandapps.com/open?to=plans',
  prefs: 'https://email.everlandapps.com/email/prefs?token=abc',
  pause: 'https://email.everlandapps.com/email/prefs?token=abc&pause=30',
  unsubscribe: 'https://email.everlandapps.com/email/unsubscribe?token=abc&c=habit',
  unsubscribe_mailto: 'unsubscribe@everlandapps.com',
  plan_urls: ['https://everlandapps.com/open?to=plan/1', 'https://everlandapps.com/open?to=plan/2', 'https://everlandapps.com/open?to=plan/3'],
};

// Values the fixtures file does not carry (content slots, recap stats…).
const EXTRA: Vars = {
  theme_hook: '"Nobody would notice if I stopped."', theme_title: 'When you feel invisible',
  theme_subhook: 'Being unseen by people is not the same as being unseen.',
  opening_quote: '"Nobody would notice if I stopped."', empathy_paragraph: 'Maybe you have thought it in a quieter form.',
  scripture_transition: 'There is a woman in Genesis who said something close to this.',
  reflection_paragraph: 'Thou God seest me.', closing_line: 'You are not doing this unwitnessed.',
  greeting: 'Hi Ana,', author_note: 'I wrote this one on a Tuesday I would rather not repeat.',
  invitation: 'Tonight, before you sleep, say the verse once out loud.', sign_off: 'Love,', author_name: 'Ana Costa',
  season_hook: 'For the mothers — and for everyone who mothers', season_title: 'For the mothers, and everyone who mothers',
  season_subhook: 'Seven days of scripture for a complicated week.', season_paragraph_1: 'Mother\'s Day is not a simple day for everyone.',
  season_paragraph_2: 'Scripture does not picture God\'s care as distant.',
  announcement_headline: 'Every plan now reads itself out loud', announcement_short: 'audio for every plan',
  announcement_subhead: 'Listen while you drive.', announcement_body_1: 'Some mornings there is not a free pair of eyes.',
  announcement_body_2: 'It works offline.', announcement_cta: 'Try it on today\'s reading',
  plans_finished: 4, longest_streak: 21, most_read_book: 'Psalms', top_verse_ref: 'Psalm 23:1',
  top_verse_text: 'The LORD is my shepherd; I shall not want.',
  plan_1_days: 5, plan_2_days: 7, plan_3_days: 3,
};

function varsFor(locale: Locale): Vars {
  return { ...(fixtures[locale] ?? fixtures.latin), ...EXTRA };
}

function render(emailId: string, locale: Locale, vars: Vars = varsFor(locale), links: RenderLinks = LINKS): RenderResult {
  return renderEmail({ emailId, locale, userId: 'uid_123', vars, links, assetBase: ASSET, now: new Date(Date.UTC(2026, 8, 5)) });
}

function must(r: RenderResult): Rendered {
  if (r.ok === true) return r;
  throw new Error(`refused: ${r.reason} ${r.missing.join(',')}`);
}

describe('renderEmail — full matrix', () => {
  const ids = Object.keys(COPY.en.emails);
  test('the copy pack still has 22 emails', () => expect(ids).toHaveLength(22));

  for (const locale of LOCALES) {
    for (const emailId of ids) {
      test(`${emailId} / ${locale}`, () => {
        const r = must(render(emailId, locale));
        for (const s of [r.subject, r.preheader, r.html, r.text]) {
          expect(s).not.toMatch(/\{\{|\}\}/);
          expect(s).not.toMatch(/TODO/);
        }
        const brand = COPY[locale].brand;
        expect(r.html).toContain(brand.icon_url);
        expect(r.html).toContain(brand.name);
        expect(r.html).toContain('Everland Technology Limited');
        expect(r.category).toBe(COPY.en.emails[emailId]._category);
        if (r.category === 'transactional') {
          expect(r.headers['List-Unsubscribe']).toBeUndefined();
          expect(r.fromName).toBe(brand.sender_name_tx);
        } else {
          expect(r.headers['List-Unsubscribe']).toContain(LINKS.unsubscribe as string);
          expect(r.headers['List-Unsubscribe']).toContain('mailto:unsubscribe@everlandapps.com');
          expect(r.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
          // hrefs are attribute-escaped: `&` → `&amp;`
          expect(r.html).toContain((LINKS.unsubscribe as string).replace(/&/g, '&amp;'));
          expect(r.html).toContain(LINKS.prefs as string);
          expect(r.fromName).toBe(brand.sender_name_marketing);
        }
        expect(r.html).toContain(LINKS.cta_primary as string);
        expect(r.html).not.toMatch(/<p[^>]*>\s*<\/p>/);         // no empty rows
        expect(r.text.length).toBeGreaterThan(40);
      });
    }
  }
});

describe('renderEmail — branches', () => {
  test('no first name: the greeting loses the name without a stray comma; the named subject variant is skipped', () => {
    const vars = { ...varsFor('en') }; delete vars.first_name;
    const r = must(render('tx_welcome_1', 'en', vars));
    expect(r.html).toContain('Welcome.</h1>');
    expect(r.html).not.toMatch(/Welcome, \.|Hi ,/);
    // Either variant is fine — the named one simply loses its name.
    expect(r.subject).toMatch(/^(Welcome — here's the easiest place to start|Your first three minutes)$/);
    expect(r.subject).not.toContain('Ana');
    // Recap opens with "{{first_name}}, here's what…" → capitalised without the name.
    const recap = must(render('recap_annual', 'en', vars));
    expect(recap.html).toContain('Here&#39;s what 2026 looked like.');
  });

  test('badge_a_earned: one badge → single keys, three → plural keys', () => {
    const one = must(render('badge_a_earned', 'en', { ...varsFor('en'), badge_count: 1 }));
    const three = must(render('badge_a_earned', 'en', { ...varsFor('en'), badge_count: 3 }));
    expect(one.html).toContain('>New badge</p>');
    expect(one.html).toContain('Faithful Thirty</h1>');
    expect(one.preheader).toBe('Read on thirty separate days.');
    expect(three.html).toContain('>New badges</p>');
    expect(three.html).toContain('3 new badges.</h1>');
    expect(three.preheader).toBe('3 new badges on your shelf.');
  });

  test('habit_daily_plan: streak 0 uses streak_note_zero', () => {
    const zero = must(render('habit_daily_plan', 'en', { ...varsFor('en'), streak_days: 0 }));
    const twelve = must(render('habit_daily_plan', 'en', { ...varsFor('en'), streak_days: 12 }));
    expect(zero.html).toContain('Today can be day one.');
    expect(zero.html).not.toContain('day streak');
    expect(twelve.html).toContain('You&#39;re on a 12-day streak.');
    expect(twelve.html).not.toContain('Today can be day one.');
  });

  test('badge_weekly_digest: zero badges swaps p1 for empty_state and still shows the stats', () => {
    const r = must(render('badge_weekly_digest', 'en', { ...varsFor('en'), badge_count: 0 }));
    expect(r.html).toContain('You didn&#39;t earn any badges this week');
    expect(r.html).not.toContain('Here&#39;s what you picked up this week.');
    expect(r.html).toContain('>0</p>');
    expect(r.subject).toMatch(/0 badges|quick look/);
  });

  test('conditional lines vanish whole when their variable is missing', () => {
    const vars = { ...varsFor('en') }; delete vars.milestone_stat_line;
    const r = must(render('badge_s_milestone', 'en', vars));
    expect(r.html).toContain('Only 4% of Her Bible readers');
    expect(r.html).not.toContain('Thirty mornings');
    expect(r.html).not.toMatch(/<p[^>]*>\s*<\/p>/);
  });

  test('a missing REQUIRED variable refuses the send and names the variable', () => {
    const vars = { ...varsFor('en') }; delete vars.day_title;
    expect(render('habit_daily_plan', 'en', vars)).toEqual({ ok: false, reason: 'missing_var', missing: ['day_title'] });
    const noPlan = render('habit_plan_stalled', 'en', { ...varsFor('en'), plan_title: '' });
    expect(noPlan.ok).toBe(false);
    if (noPlan.ok === false) expect(noPlan.missing).toContain('plan_title');
  });

  test('unknown email id is refused', () => {
    expect(render('nope', 'en').ok).toBe(false);
  });

  test('user-controlled values are HTML-escaped in html and left raw in text', () => {
    const r = must(render('tx_welcome_1', 'en', { ...varsFor('en'), first_name: '<img src=x onerror=alert(1)>' }));
    expect(r.html).not.toContain('<img src=x');
    expect(r.html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(r.text).toContain('<img src=x onerror=alert(1)>');
  });

  test('a non-http link never reaches an href', () => {
    const r = must(render('tx_welcome_2', 'en', varsFor('en'), { ...LINKS, cta_secondary: 'javascript:alert(1)' }));
    expect(r.html).not.toContain('javascript:');
    const bad = render('tx_welcome_2', 'en', varsFor('en'), { ...LINKS, cta_primary: 'javascript:alert(1)' });
    expect(bad.ok).toBe(false);
  });

  test('subject variant is stable per (user, email) and splits across users', () => {
    const a = must(render('tx_welcome_2', 'en'));
    const b = must(render('tx_welcome_2', 'en'));
    expect(a.subjectVariant).toBe(b.subjectVariant);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const r = renderEmail({ emailId: 'tx_welcome_2', locale: 'en', userId: `u${i}`, vars: varsFor('en'), links: LINKS, assetBase: ASSET });
      if (r.ok === true) seen.add(r.subjectVariant);
    }
    expect([...seen].sort()).toEqual(['a', 'b']);
  });

  test('plan cards: three titles → three cards, one title → one card', () => {
    const three = must(render('habit_weekly_new_plans', 'en'));
    expect(three.html.match(/class="stack" width="180"/g)).toHaveLength(3);
    expect(three.html).toContain('5 days · about 3 minutes a day');
    const vars = { ...varsFor('en') }; delete vars.plan_2_title; delete vars.plan_3_title;
    const one = must(render('habit_weekly_new_plans', 'en', vars));
    // A lone plan gets the full-width card, not a one-third column.
    expect(one.html).not.toContain('class="stack" width="180"');
    expect(one.html).toContain('When Sleep Won&#39;t Come');
    // The "A · B · C" preheader sheds its empty slots and separators.
    expect(one.preheader).toBe('When Sleep Won\'t Come');
    // tx_welcome_1 recommends a single plan as a full-width card with its eyebrow.
    const welcome = must(render('tx_welcome_1', 'en'));
    expect(welcome.html).toContain('Recommended for your first week');
    expect(welcome.html).toContain('Five Days in Psalms');
  });

  test('hero and badge art render when supplied and are absent otherwise', () => {
    const withArt = must(render('badge_s_milestone', 'en', varsFor('en'), { ...LINKS, badge_image: 'https://covers.everlandapps.com/badges/x.png' }));
    const without = must(render('badge_s_milestone', 'en'));
    expect(withArt.html).toContain('https://covers.everlandapps.com/badges/x.png');
    expect(without.html).not.toContain('width="140"');
    const hero = must(render('content_weekly_devotional', 'en', varsFor('en'), { ...LINKS, hero_image: 'https://covers.everlandapps.com/email/hero/v1/01.jpg', hero_alt: 'Folded cloth in evening light' }));
    expect(hero.html).toContain('hero/v1/01.jpg');
    expect(hero.html).toContain('alt="Folded cloth in evening light"');
  });

  test('the devotional reads as a letter: greeting, aside, invitation panel, signature, easy-out footer', () => {
    const r = must(render('content_weekly_devotional', 'en'));
    expect(r.html).toContain('>Hi Ana,</p>');
    expect(r.html).toContain('I wrote this one on a Tuesday');
    expect(r.html).toContain('background-color:#FFF3F6');                 // the invitation panel
    expect(r.html).toContain('Love,<br><strong');
    expect(r.html).toContain('Ana Costa</strong>');
    expect(r.html).not.toContain('>Ana Costa</p>');                        // never a stray paragraph
    expect(r.html).toContain('unsubscribing is completely fine');
    expect(r.text).toContain('Love,\nAna Costa');
    expect(r.text).toContain('unsubscribing is completely fine');
    // The order is the letter's order.
    const at = (s: string) => r.html.indexOf(s);
    expect(r.html).not.toContain('</h1>');                                 // the subject carries the title
    expect(at('Hi Ana,')).toBeLessThan(at('Nobody would notice'));
    expect(at('Tuesday')).toBeLessThan(at('Genesis') === -1 ? at('say the verse') : at('Genesis'));
    expect(at('say the verse')).toBeLessThan(at('unwitnessed'));
    expect(at('unwitnessed')).toBeLessThan(at('Love,<br>'));
    // Transactional mail keeps its own footer, without the easy-out line.
    expect(must(render('tx_welcome_1', 'en')).html).not.toContain('unsubscribing is completely fine');
  });

  test('the streak-broken mail quotes its verse from vars and still sends without it', () => {
    const withVerse = must(render('habit_streak_broken', 'en', { ...varsFor('en'), verse_text: 'It is of the LORD\'s mercies that we are not consumed.' }));
    const without = must(render('habit_streak_broken', 'en', { ...varsFor('en'), verse_text: undefined }));
    expect(withVerse.html).toContain('Lamentations 3:22');
    expect(without.html).not.toContain('Lamentations 3:22');
  });

  test('locale-specific brand: pt renders Bíblia para Ela, fr falls back to Her Bible', () => {
    const pt = must(render('tx_welcome_1', 'pt'));
    const fr = must(render('tx_welcome_1', 'fr'));
    expect(pt.html).toContain('Bíblia para Ela');
    expect(pt.html).toContain('icon-pt-256.png');
    expect(pt.fromName).toBe('Bíblia para Ela');
    expect(fr.fromName).toBe('Her Bible');
    expect(fr.html).toContain('icon-en-256.png');
  });

  test('text/plain carries the CTA URL and the footer links', () => {
    const r = must(render('habit_streak_risk', 'en'));
    expect(r.text).toContain(`Finish today: ${LINKS.cta_primary}`);
    expect(r.text).toContain(`Unsubscribe: ${LINKS.unsubscribe}`);
    expect(r.text).toContain('Everland Technology Limited');
  });
});
