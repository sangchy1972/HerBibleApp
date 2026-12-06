#!/usr/bin/env python3
"""
Smart-crop and compress the curated Jesus illustrations from the source folder
into exact orientation-matched JPEG deliverables for Cloudflare R2:

  1. Mystery Cards (43 unique 1200x800 3:2 landscape postcards):
       OUT_DIR/mystery/<card-id>.jpg
  2. ShareVerse Jesus Art (24 curated entries, orientation-matched):
       OUT_DIR/share/<id>-land.jpg   (1200x800 3:2 for Square 1:1 postcards / scenic)
       OUT_DIR/share/<id>-port.jpg   (1080x1350 4:5 for Portrait/Story/Wallpaper postcards,
                                      or 1080x1920 9:16 for Scenic full-bleed vertical cards)
       OUT_DIR/share/<id>-thumb.jpg  (320x320 top-safe square picker thumbnail)

Also renders two numbered verification contact sheets into --sheets-dir so every
single crop can be visually inspected for head/halo safety before uploading to R2.
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps

DEFAULT_SRC = "/Users/liwencao/Desktop/Effects/备用 images"
DEFAULT_OUT = "/tmp/herbible_jesus_art_v1"

# 1-based index -> (card_id, y_anchor for 3:2 landscape crop)
# y_anchor: 0.0 = top-aligned (protects heads/halos on portrait sources), 0.5 = center.
MYSTERY_MAP: list[tuple[str, int, float]] = [
    ("doubt-1",       22, 0.45),
    ("doubt-2",       15, 0.50),
    ("doubt-3",       28, 0.42),
    ("doubt-4",       41, 0.28),
    ("unanswered-1",  10, 0.50),
    ("unanswered-2",   1, 0.45),
    ("unanswered-3",  56, 0.16),
    ("unanswered-4",  12, 0.50),
    ("lost-1",        19, 0.50),
    ("lost-2",        55, 0.50),
    ("lost-3",        11, 0.45),
    ("lost-4",        39, 0.45),
    ("weary-1",       61, 0.42),
    ("weary-2",       38, 0.22),
    ("weary-3",       52, 0.42),
    ("weary-4",       16, 0.50),
    ("afraid-1",       4, 0.50),
    ("afraid-2",      27, 0.22),
    ("afraid-3",      23, 0.42),
    ("afraid-4",      48, 0.42),
    ("alone-1",       18, 0.42),
    ("alone-2",       29, 0.45),
    ("alone-3",       59, 0.42),
    ("alone-4",       17, 0.45),
    ("unworthy-1",    45, 0.42),
    ("unworthy-2",    35, 0.36),
    ("unworthy-3",    21, 0.22),
    ("unworthy-4",    34, 0.45),
    ("broken-1",       7, 0.14),
    ("broken-2",      25, 0.24),
    ("broken-3",      44, 0.26),
    ("broken-4",      50, 0.24),
    ("lack-1",        14, 0.42),
    ("lack-2",        40, 0.45),
    ("lack-3",        30, 0.42),
    ("lack-4",        60, 0.18),
    ("hopeless-1",    53, 0.28),
    ("hopeless-2",    46, 0.62),
    ("hopeless-3",    62, 0.50),
    ("hopeless-4",     3, 0.58),
    ("weary-5",       31, 0.48),
    ("afraid-5",      63, 0.38),
    ("alone-5",       36, 0.45),
]

# 24 ShareVerse Jesus Art entries (3 pages x 8 tiles).
# (id, mode, land_idx, land_y, port_idx, port_y, thumb_idx, thumb_y)
SHARE_MAP: list[tuple[str, str, int, float, int, float, int, float]] = [
    # Page 1 — Signature Her Bible Picks
    ("j_embrace",       "postcard", 18, 0.42,  9, 0.18, 18, 0.35),
    ("j_shepherd",      "postcard", 38, 0.22,  2, 0.22, 38, 0.25),
    ("j_blossom_pink",  "postcard", 44, 0.26, 44, 0.24, 44, 0.22),
    ("j_bible_lamp",    "postcard", 55, 0.50, 25, 0.28, 55, 0.50),
    ("j_comfort",       "postcard",  1, 0.45, 49, 0.22,  1, 0.40),
    ("j_radiance",      "postcard", 22, 0.45, 35, 0.30, 22, 0.35),
    ("j_star_cross",    "scenic",   46, 0.62, 20, 0.42, 46, 0.52),
    ("j_canyon_light",  "scenic",   12, 0.50,  8, 0.50,  8, 0.50),
    # Page 2 — Blossoms, Mercy & Still Waters
    ("j_blossom_book",  "postcard", 25, 0.24, 54, 0.26, 25, 0.22),
    ("j_blossom_grace", "postcard",  7, 0.14,  7, 0.18,  7, 0.16),
    ("j_blossom_dawn",  "postcard", 60, 0.18, 60, 0.20, 60, 0.18),
    ("j_blossom_reach", "postcard", 50, 0.24, 50, 0.22, 50, 0.20),
    ("j_lift_up",       "postcard", 48, 0.42,  6, 0.18, 48, 0.38),
    ("j_still_waters",  "postcard", 61, 0.42, 42, 0.22, 61, 0.38),
    ("j_night_waters",  "scenic",    4, 0.50, 37, 0.42, 37, 0.38),
    ("j_blue_falls",    "scenic",   16, 0.50, 24, 0.45, 24, 0.45),
    # Page 3 — Morning Clouds, Community & Night Watch
    ("j_blessing",      "postcard", 29, 0.45, 33, 0.18, 29, 0.40),
    ("j_halo_star",     "postcard", 23, 0.42, 21, 0.20, 23, 0.35),
    ("j_child_care",    "postcard", 63, 0.38, 58, 0.18, 63, 0.32),
    ("j_meadow_gold",   "postcard", 14, 0.42, 13, 0.24, 14, 0.38),
    ("j_open_valley",   "postcard", 28, 0.42, 53, 0.25, 28, 0.35),
    ("j_gentle_gaze",   "postcard", 59, 0.42, 32, 0.04, 59, 0.35),
    ("j_emerald_falls", "scenic",   31, 0.48, 26, 0.48, 26, 0.48),
    ("j_star_night",    "scenic",   15, 0.50, 57, 0.42, 57, 0.40),
]


def smart_crop_resize(img: Image.Image, target_w: int, target_h: int, y_anchor: float = 0.5) -> Image.Image:
    """Cover-crop `img` to exact (target_w, target_h) with controlled vertical anchor."""
    if img.mode != "RGB":
        img = img.convert("RGB")
    src_w, src_h = img.size
    target_ratio = target_w / target_h
    src_ratio = src_w / src_h

    if src_ratio > target_ratio:
        # Source is wider -> crop horizontally centered
        crop_h = src_h
        crop_w = int(round(src_h * target_ratio))
        x0 = max(0, (src_w - crop_w) // 2)
        y0 = 0
    else:
        # Source is taller -> crop vertically using y_anchor (0=top, 0.5=center)
        crop_w = src_w
        crop_h = int(round(src_w / target_ratio))
        x0 = 0
        slack = max(0, src_h - crop_h)
        y0 = int(round(slack * max(0.0, min(1.0, y_anchor))))

    cropped = img.crop((x0, y0, x0 + crop_w, y0 + crop_h))
    return cropped.resize((target_w, target_h), Image.Resampling.LANCZOS)


def save_jpeg(img: Image.Image, path: Path, quality: int = 82) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, format="JPEG", quality=quality, optimize=True, progressive=True)
    return path.stat().st_size


def make_contact_sheet(items: list[tuple[str, Path]], out_path: Path, cols: int, cell_w: int, cell_h: int) -> None:
    pad = 12
    label_h = 22
    rows = (len(items) + cols - 1) // cols
    sheet_w = pad + cols * (cell_w + pad)
    sheet_h = pad + rows * (cell_h + label_h + pad)
    canvas = Image.new("RGB", (sheet_w, sheet_h), (24, 21, 28))
    draw = ImageDraw.Draw(canvas)

    for i, (label, img_path) in enumerate(items):
        r, c = divmod(i, cols)
        x = pad + c * (cell_w + pad)
        y = pad + r * (cell_h + label_h + pad)
        with Image.open(img_path) as im:
            thumb = ImageOps.contain(im.convert("RGB"), (cell_w, cell_h), Image.Resampling.LANCZOS)
        ox = x + (cell_w - thumb.width) // 2
        oy = y + (cell_h - thumb.height) // 2
        draw.rectangle([x, y, x + cell_w, y + cell_h], fill=(14, 12, 18))
        canvas.paste(thumb, (ox, oy))
        draw.text((x + 4, y + cell_h + 4), label, fill=(242, 232, 236))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, format="JPEG", quality=84, optimize=True)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=DEFAULT_SRC)
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--sheets-dir", default="")
    args = ap.parse_args()

    src_dir = Path(args.src)
    out_dir = Path(args.out)
    files = sorted(p for p in src_dir.iterdir() if p.suffix.lower() == ".png" and not p.name.startswith("."))
    if len(files) < 63:
        print(f"ERROR: expected >= 63 PNGs in {src_dir}, found {len(files)}", file=sys.stderr)
        return 1

    cache: dict[int, Image.Image] = {}
    def load(idx: int) -> Image.Image:
        if idx not in cache:
            im = Image.open(files[idx - 1])
            im.load()
            cache[idx] = im
        return cache[idx]

    # 1. Process 43 Mystery Card Postcards (1200x800, 3:2)
    mystery_items: list[tuple[str, Path]] = []
    mystery_bytes = 0
    for card_id, idx, y_anchor in MYSTERY_MAP:
        out_path = out_dir / "mystery" / f"{card_id}.jpg"
        im = smart_crop_resize(load(idx), 1200, 800, y_anchor)
        mystery_bytes += save_jpeg(im, out_path, quality=82)
        mystery_items.append((f"{card_id} (#{idx:02d})", out_path))

    # 2. Process 24 ShareVerse Orientation-Matched Artworks
    share_land_items: list[tuple[str, Path]] = []
    share_port_items: list[tuple[str, Path]] = []
    share_bytes = 0
    for art_id, mode, land_idx, land_y, port_idx, port_y, thumb_idx, thumb_y in SHARE_MAP:
        land_path = out_dir / "share" / f"{art_id}-land.jpg"
        port_path = out_dir / "share" / f"{art_id}-port.jpg"
        thumb_path = out_dir / "share" / f"{art_id}-thumb.jpg"

        land_im = smart_crop_resize(load(land_idx), 1200, 800, land_y)
        port_h = 1920 if mode == "scenic" else 1350
        port_im = smart_crop_resize(load(port_idx), 1080, port_h, port_y)
        thumb_im = smart_crop_resize(load(thumb_idx), 320, 320, thumb_y)

        share_bytes += save_jpeg(land_im, land_path, quality=82)
        share_bytes += save_jpeg(port_im, port_path, quality=82)
        share_bytes += save_jpeg(thumb_im, thumb_path, quality=80)

        tag = "SCN" if mode == "scenic" else "PST"
        share_land_items.append((f"{art_id} [{tag}] L#{land_idx:02d}", land_path))
        share_port_items.append((f"{art_id} [{tag}] P#{port_idx:02d}", port_path))

    print(f"Processed 43 mystery postcards -> {mystery_bytes / 1024 / 1024:.2f} MB total ({mystery_bytes // 43 // 1024} KB avg)")
    print(f"Processed 24 share entries (72 files) -> {share_bytes / 1024 / 1024:.2f} MB total")

    if args.sheets_dir:
        sdir = Path(args.sheets_dir)
        make_contact_sheet(mystery_items, sdir / "verify-mystery-43.jpg", cols=7, cell_w=240, cell_h=160)
        make_contact_sheet(share_land_items, sdir / "verify-share-land-24.jpg", cols=6, cell_w=240, cell_h=160)
        make_contact_sheet(share_port_items, sdir / "verify-share-port-24.jpg", cols=6, cell_w=200, cell_h=280)
        print(f"Wrote verification contact sheets to {sdir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
