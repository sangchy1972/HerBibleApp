# Handoff Spec — Addendum A: Deck II
**Amends `KJV-False-Friends-Handoff-Spec.md` v1.1. Where this addendum and the spec disagree, this addendum wins; everything it does not name still applies.**

> **Revision note.** Two reviews changed this addendum. A data review found that one field it described did not exist, that the builder mis-linked cross-deck references in one direction, and that cross-deck links were stored as ranks, which the spec forbids. A pastoral and lexical review of Deck II then found 15 wrong scope tags, header counts that were whole-word totals rather than archaic-sense counts, five lemma errors, and two unreferenced quotations presented as KJV that are not in the KJV. All of it is fixed in the data and tooling. The deck was re-ranked on the corrected counts, so **83 Deck II cards changed rank**. Finally, 11 cards judged weak traps were cut before launch, leaving **89**. This text describes the final state.

---

## A1. What is new

A second deck of **89 cards**, built with the same pipeline and shipping on the same card component. **The card itself does not change** — same states, same rules, same micro-copy (spec §3). What does change is the layer around the cards: a two-deck index, a hand-off from Deck I's completion screen, and cross-deck links. Those are specified in §A3–§A4, with their new copy.

| File | Deck | Cards |
|---|---|---|
| `KJV-False-Friends-Deck-II.md` | II, authored | 89 |
| `kjv-false-friends-deck2.json` | II, generated | 89 |
| `kjv-false-friends-100.json` | I, **regenerated** — see §A2 | 100 |

Deck II opens at 155 occurrences (*brass*) and ends at 1 (*allege*): 54 `word_level` cards, 35 `verse_level`. **Everywhere spec v1.1 says "100 cards" (§5, §13), read "100 for Deck I, 89 for Deck II".** Never hard-code a deck size; read `card_count`. Deck II has proportionally more verse-level words than Deck I (74/26), because many of its words keep both senses side by side in the KJV.

---

## A2. Schema v2 — applies to both files

Adding fields is a schema change, so both files are bumped to **`version: "2.0"`** (spec §2.1's rule) and now carry an explicit `schema_version: 2`. **The two files have an identical shape** — same envelope keys, same 13 card keys — so one loader reads both without branching on the deck.

**Envelope, new keys**

| Key | Deck I | Deck II | Use |
|---|---|---|---|
| `deck_title` | `"False Friends"` | `"False Friends II"` | Deck picker label. Plain text. |
| `schema_version` | `2` | `2` | Assert on load; refuse a file whose value you don't know. |

**Card, one new key**

- **`related_other_deck`** — an array of **`card_id`s in the other deck**. Never ranks: spec §2.3 forbids rank-keyed links, because §9's retirement loop re-ranks cards. The builder resolves the "Deck I, card 70" references in the copy to `card_id`s at build time and fails the build if one does not resolve. 25 Deck II cards carry links; every Deck I card has `[]` (Deck I was written first and has no forward links).

`card_id`s are unique across both decks — **189 distinct ids**, and this is now enforced in CI (§A6), not just observed. A single progress table keyed on `card_id` therefore holds both decks, but store `deck` alongside it anyway: it costs one column and saves a join when reporting per deck.

---

## A3. How the two decks appear — defaults, founder to confirm

The following are **product defaults chosen so the engineer is not blocked**. Each is marked; any can be overruled without touching the data.

1. **[Default] One sequence, two chapters.** The index lists Deck I 1–100, a divider, then Deck II 1–89. *Alternative:* two separate entries in the app's content menu.
2. **[Default] Deck II is open from the start**, consistent with spec §15.1 (no gating anywhere).
3. **[Default] Progress is shown per deck**, not out of 189: header reads `Deck II · 7 / 89`. Per-deck completion is what §A5's metric compares, and "7 / 189" understates early progress.
4. **[Default] Default entry** is the furthest incomplete card in Deck I; once Deck I is complete, the furthest in Deck II.

**New copy (additions to spec §3.2):**

| Where | Copy |
|---|---|
| Index divider | `False Friends II — 89 more words` |
| Deck I card 100 action button | `Finish deck` *(unchanged)* |
| Deck I completion screen, new button | `Start False Friends II →` *(hidden once Deck II has any progress; shows `Continue False Friends II →` instead)* |
| Cross-deck link chip | `Deck I · carriage` — the deck plus the linked word, **never the rank** |

---

## A4. Cross-deck link behaviour

- Rendered as a tappable chip beneath the `What it meant in 1611` bullets, alongside any same-deck `related` chips. Only visible in `S4_DONE` and in review mode — never earlier, or the chip spoils the quiz.
- **Tap:** pushes the linked card onto the navigation stack. If that card is completed, it opens in review mode (spec §5); if not, it opens at `S0_VERSE` as a normal card, and completing it counts toward its own deck's progress. **Back** returns to the originating card, still at `S4_DONE`.
- It fires `card_view` with the linked card's own `deck` and `card_id`, plus `entry: "cross_link"` (§A5), so link traffic is not confused with sequential progress.
- A link whose target is retired simply does not render. The builder will refuse to build copy that references a missing card, so this only happens if a deck is shipped stale.

---

## A5. Analytics changes

- **Add `deck` to all eight events** (spec §9). This is the discriminator between decks. `deck_version` stays but is a content version, not an identifier — the two decks share `"2.0"` today and will collide again.
- **Add `entry`** to `card_view`: `"sequence"` | `"index"` | `"cross_link"` | `"review"`.
- **`deck_progress` and `deck_completed` fire per deck.** `deck_completed` fires the first time every card of *that* deck is complete. There is no combined completion event.
- `quiz_answered` idempotency is unchanged — keyed on (`install_id`, `card_id`, `content_rev`), which is already unique across decks.

**Deck II watchlist** — the five cards most likely to fail the `chose_modern` test first, because the senses sit closest: *space* (14), *reason* (62), *attendance* (53), *conversant* (69), *consist* (77).

When comparing decks: several Deck II words have fully reversed (*highminded*, *apparently*, *allege*, *emulation*, *denounce*), so a higher average trap rate is **expected but not guaranteed**. If Deck II comes in lower, apply spec §9's order: check the question for telegraphing first, then the options, and only then conclude the words are weaker.

---

## A6. Build and validation

`build_deck.py` now takes named flags. **Deck I must be built first**, because Deck II's links resolve against it:

```
python3 build_deck.py KJV-False-Friends-100.md kjv.txt kjv-false-friends-100.json \
    --deck kjv-false-friends --version 2.0 --title "False Friends"
python3 build_deck.py KJV-False-Friends-Deck-II.md kjv.txt kjv-false-friends-deck2.json \
    --deck kjv-false-friends-2 --version 2.0 --title "False Friends II" \
    --other-deck kjv-false-friends-100.json

python3 validate_deck.py kjv-false-friends-100.json   KJV-False-Friends-100.md     kjv.txt kjv-false-friends-deck2.json
python3 validate_deck.py kjv-false-friends-deck2.json KJV-False-Friends-Deck-II.md kjv.txt kjv-false-friends-100.json
```

This replaces the command lines in spec §16. The fourth argument to the validator switches on the cross-deck checks: `card_id` uniqueness across both decks, every `related_other_deck` id resolving, matching `schema_version`, and the envelope keys present.

**New check — unreferenced quotations.** The validator now also inspects every quotation that carries *no* verse reference. Each must either appear verbatim in the KJV, or be introduced as something else (a modern version, a literal Greek or Hebrew gloss, an idiom). This is the check that would have caught the two fabricated "KJV" quotations in Deck II's first draft, and running it on Deck I found two more (a line of the Apostles' Creed presented as KJV, and a misworded Numbers 7 quotation), now fixed.

**Phrase highlights.** Six cards highlight a phrase rather than the bare headword, by design, and are allowlisted: Deck I `ghost` (*gave up the ghost*), `tables` (*writing table*), `feebleminded` (*comfort the feebleminded*); Deck II `wise` (*in no wise*), `wit` (*do you to wit*), `person` (*respecter of persons*).

**Current state:** both decks pass all checks. Deck I: 100 cards, 158 referenced and 152 unreferenced quotations. Deck II: 89 cards, 139 referenced and 127 unreferenced. Every referenced quotation matches the KJV character for character; every unreferenced one is either KJV text or explicitly marked as not.

---

## A7. Retirement and replacement across two decks

Spec §9 retires cards that fail the metric and promotes a replacement. With two decks:

- **One shared replacement pool**, listed at the end of the Deck II content file: 24 vetted words. It supersedes Deck I's original reserve list — 34 of those 46 words shipped in Deck II and 4 more were cut. The 11 cards retired before launch are deliberately *not* in the pool.
- A retired card's replacement goes into **the same deck** as the retired card, takes a **new `card_id`**, and the deck is re-ranked and rebuilt. `card_id`s of all other cards are untouched.
- If the retired card is the target of any cross-deck link, the builder will refuse to build the linking deck until the copy is edited. That is intended: a broken link is a content decision, not a silent drop.

---

## A8. Reader integration scope

Spec §6 and §14.1 scoped v1 reader highlighting to Deck I's 74 `word_level` cards. **With Deck II this becomes 128** (74 + 54). No new engineering: the same match-and-flag logic over a longer word list. The verse-level tagging project (spec §6) grows from 26 words to 61.

---

## A9. Legal — decisions for the founder, not engineering

Measured exposure to modern-version quotation (spec §10.2), both decks:

| | Names a version (ESV/NIV/CSB/NASB) | Unattributed quoted phrase after *"Modern versions read…"* |
|---|---|---|
| Deck I | 6 cards (1, 5, 7, 10, 13, 19) | 81 cards |
| Deck II | 0 cards | 85 cards |

Card 10 appears in both Deck I columns, so Deck I has 86 distinct cards with some exposure; across both decks, 171.

The short phrases (two to eight words) are mostly the plain English of the underlying text and shared by several translations; some are distinctive to one. **Whether 166 unattributed phrases may ship unreviewed is a legal risk decision for the founder.** It is not settled by this addendum, and spec §13's sign-off box stays unchecked until it is. Two workable positions:

1. **Ship after a content pass:** keep generic renderings, paraphrase distinctive ones. Engineering is not blocked; the pass regenerates the JSON.
2. **Ship without any modern phrase:** replace every *"Modern versions read '…'"* with a paraphrase. Zero exposure, slightly weaker cards.

The remote flag in spec §10.2 covers only the six named Deck I cards, not the unattributed phrases.
