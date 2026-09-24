#!/usr/bin/env python3
"""Build a False Friends deck JSON from its authored markdown.

Usage:
  python3 build_deck.py MD KJV OUT --deck ID --version V --title TITLE [--other-deck OTHER.json]

  kjv.txt is a plain-text KJV with '### <Book>' headers and '[c:v] text' lines.
  --other-deck is required when the copy contains cross-deck references
  ("Deck I, card 70" / "Deck II, card 34"); those are resolved to the other
  deck's stable card_ids, never stored as ranks.

Never edit the JSON by hand: rerunning this script discards such edits.
"""
import re, sys, json, hashlib, argparse

SCHEMA_VERSION = 2
CROSS = re.compile(r"Deck (?:I|II), card (\d+)")   # cross-deck refs; kept out of `related`

def load_kjv(path):
    book, D = None, {}
    for line in open(path, encoding="utf-8"):
        if line.startswith("### "):
            book = line[4:].strip()
        m = re.match(r"\[(\d+):(\d+)\] (.*)", line)
        if m:
            D[f"{book} {m.group(1)}:{m.group(2)}"] = m.group(3).strip()
    return D

ROMAN = {"1": "I", "2": "II", "3": "III"}
def kjv_key(ref):
    ref = ref.strip().replace("Psalm ", "Psalms ").replace("Revelation ", "Revelation of John ")
    ref = re.sub(r"^Jude (\d+)$", r"Jude 1:\1", ref)
    m = re.match(r"^([123])\s+(.*)$", ref)
    return ROMAN[m.group(1)] + " " + m.group(2) if m else ref

def slug(word):
    return re.sub(r"[^a-z0-9]+", "-", word.split(" / ")[0].strip().lower()).strip("-")

def build(md_path, kjv_path, deck, version, title, other=None):
    D, md = load_kjv(kjv_path), open(md_path, encoding="utf-8").read()
    other_rank2id = {c["rank"]: c["card_id"] for c in other["cards"]} if other else {}
    blocks = [b for b in re.split(r"\n---\n", md) if re.match(r"\s*## \d+ · ", b)]
    rank2slug = {int(re.match(r"\s*## (\d+) · ", b).group(1)): slug(re.match(r"\s*## \d+ · (.+?)\n", b).group(1))
                 for b in blocks}
    cards = []
    for b in blocks:
        h = re.match(r"\s*## (\d+) · (.+?)\n\*\*(.+?)\*\*\n", b)
        rank, word, meta = int(h.group(1)), h.group(2).strip(), h.group(3)
        count = re.search(r"([≈]?\d+) occurrence", meta).group(1)
        ref = re.search(r"> \*\*(.+?) \(KJV\)\*\*", b).group(1)
        quote = re.search(r"> \*\*.+? \(KJV\)\*\*\n> \"(.+?)\"\n", b, re.S).group(1)
        disp = quote.replace("**", "")
        ranges = []
        for g in re.finditer(r"\*\*(.+?)\*\*", quote):
            start = len(quote[:g.start()].replace("**", ""))
            ranges.append([start, start + len(g.group(1))])
        q = re.search(r"\*\*Quick Quiz\*\*\n> (.+?)\n> \*\*A\.\*\* (.+?)\n> \*\*B\.\*\* (.+?) ✅", b, re.S)
        expl = re.sub(r"\n", " ", re.search(r"✅\n\n(.+?)\n\n\*\*What it meant in 1611\*\*", b, re.S).group(1)).strip()
        bullets = [re.sub(r"\n", " ", x).strip()
                   for x in re.findall(r"^- (.+)$", b.split("**What it meant in 1611**")[1], re.M)]
        quiz = {"question": re.sub(r"\*", "", q.group(1)).strip(),
                "option_modern": re.sub(r"\*", "", q.group(2)).strip(),
                "option_1611": re.sub(r"\*", "", q.group(3)).strip(),
                "correct": "option_1611"}
        copy = expl + " " + " ".join(bullets)
        cross_ranks = sorted({int(n) for n in CROSS.findall(copy)})
        if cross_ranks and not other:
            sys.exit(f"card {rank}: cross-deck references found but no --other-deck given")
        missing = [n for n in cross_ranks if n not in other_rank2id]
        if missing:
            sys.exit(f"card {rank}: cross-deck rank(s) {missing} not found in the other deck")
        rev = hashlib.sha1("|".join([expl, quiz["question"], quiz["option_modern"],
                                     quiz["option_1611"], *bullets]).encode()).hexdigest()[:8]
        full = D[kjv_key(ref)]
        cards.append({
            "card_id": rank2slug[rank], "rank": rank, "word": word,
            "kjv_occurrences": count,
            "count_is_estimate": count.startswith("≈") or "in this sense" in meta,
            "sense_scope": "word_level" if "`W`" in meta else "verse_level",
            "anchor": {"ref": ref, "display_text": disp, "full_verse": full,
                       "display_is_full_verse": disp == full, "highlight_ranges": ranges},
            "quiz": quiz, "explanation": expl, "sense_1611_bullets": bullets,
            "related": sorted({rank2slug[int(n)] for n in re.findall(r"card (\d+)", CROSS.sub("", copy))}),
            "related_other_deck": sorted({other_rank2id[n] for n in cross_ranks}),
            "content_rev": rev})
    cards.sort(key=lambda c: c["rank"])
    return {"deck": deck, "deck_title": title, "version": version, "schema_version": SCHEMA_VERSION,
            "card_count": len(cards),
            "source_text": "King James Version (1611; 1769 standard spelling)",
            "markup": {"fields_with_markdown_lite": ["explanation", "sense_1611_bullets"],
                       "grammar": "**bold** and *italic* only; no links, lists or headings",
                       "plain_text_fields": ["word", "deck_title", "quiz.question", "quiz.option_modern",
                                             "quiz.option_1611", "anchor.display_text", "anchor.full_verse"]},
            "cards": cards}

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("md"); ap.add_argument("kjv"); ap.add_argument("out")
    ap.add_argument("--deck", required=True); ap.add_argument("--version", required=True)
    ap.add_argument("--title", required=True); ap.add_argument("--other-deck")
    a = ap.parse_args()
    other = json.load(open(a.other_deck, encoding="utf-8")) if a.other_deck else None
    doc = build(a.md, a.kjv, a.deck, a.version, a.title, other)
    json.dump(doc, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"wrote {a.out}: {doc['card_count']} cards, "
          f"{sum(1 for c in doc['cards'] if c['related_other_deck'])} with cross-deck links")
