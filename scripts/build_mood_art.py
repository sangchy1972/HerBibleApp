#!/usr/bin/env python3
"""Cut the nine clay mood faces from the owner's white-background renders.

    python3 scripts/build_mood_art.py <dir-with-9-jpgs> [--out assets/mood] [--sheet contact.png]
Outputs assets/mood/<mood>.webp (quality 92, ≤ 40 KB each, 512²).

What it guarantees (owner 2026-09-24, after the first cut clipped the art):
  * NOTHING is cropped — every output canvas is the same square, sized so the
    widest-reaching extras (sparkles, halo, clouds, steam) of ALL nine fit.
  * The FACE is the same size in every file: the inscribed circle of the main
    body is measured per image and scaled to one diameter; the praying hands
    (no circle) are scaled by height instead — 1.19× the face diameter, with
    their BOTTOM on the face circle's bottom so the extra height grows upward
    (owner 2026-09-24: the hands are the point of that tile). Faces are
    centred, so the app can draw the files at one size and the faces line up.
  * The white background becomes alpha by flood fill from the border only,
    so eye whites, clouds and steam puffs survive; the 1–2 px blend fringe is
    un-whitened and feathered.
Mapping file → mood is by dominant hue and printed; check the contact sheet.
"""
import sys, os, glob, colorsys, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

MOODS = ['angry', 'weak', 'anxious', 'fearful', 'faithful', 'sad', 'calm', 'happy', 'blessed']
FACE_D = 620          # face diameter on the working canvas
HANDS_H = 1.19        # praying hands: height relative to the face diameter (1.08 × 1.10, owner 2026-09-24)
# Per-tile size tweaks about the face centre, after normalisation (owner's eye,
# 2026-09-24): the blessed face reads a touch large next to its halo and hearts.
SIZE_TWEAK = {'blessed': 0.90}
OUT_PX = 512          # shipped square
MARGIN = 14

def classify(im):
    """Dominant hue of the non-white pixels → mood id (heuristic, verified by eye)."""
    small = im.convert('RGB').resize((96, 96))
    a = np.asarray(small).reshape(-1, 3).astype(float)
    keep = a.min(axis=1) < 235
    a = a[keep]
    r, g, b = a.mean(axis=0) / 255
    h, s, v = colorsys.rgb_to_hsv(r, g, b)
    h *= 360
    if s < 0.16 and 60 < h < 110: return 'weak'
    if s < 0.2 and h < 30: return 'faithful'
    if 60 <= h < 130: return 'weak'
    if 260 <= h < 320: return 'calm'
    if 215 <= h < 240 and s < 0.3: return 'fearful'
    if 195 <= h < 260: return 'sad'
    if 36 <= h < 60: return 'happy'
    if 25 <= h < 36: return 'anxious'
    return 'angry' if s > 0.52 else 'blessed'

def propagate(seed, allowed, max_iters):
    """Binary propagation: grow `seed` through `allowed` (4-connected)."""
    cur = seed & allowed
    for _ in range(max_iters):
        nb = cur.copy()
        nb[1:, :] |= cur[:-1, :]; nb[:-1, :] |= cur[1:, :]
        nb[:, 1:] |= cur[:, :-1]; nb[:, :-1] |= cur[:, 1:]
        nb &= allowed
        if np.array_equal(nb, cur): break
        cur = nb
    return cur

def cutout(im):
    """RGB on white → RGBA, background removed by border flood fill (numpy:
    PIL's floodfill is pure Python and took minutes per 1280² render)."""
    rgb = np.asarray(im.convert('RGB')).astype(np.int16)
    h, w = rgb.shape[:2]
    whiteish = rgb.min(axis=2) >= 246
    # Coarse fill at 1/4 scale on a conservative block-min mask (a block is
    # white only if every pixel in it is), so thin gaps never leak …
    k = 4
    H, W = h // k, w // k
    blocks = whiteish[:H * k, :W * k].reshape(H, k, W, k).all(axis=(1, 3))
    seed = np.zeros_like(blocks); seed[0, :] = seed[-1, :] = seed[:, 0] = seed[:, -1] = True
    bg_small = propagate(seed, blocks, H * W)
    # … then refine at full resolution: upsample and grow a few pixels into
    # the white pixels the block test left out at the object boundary.
    bg = np.zeros((h, w), dtype=bool)
    bg[:H * k, :W * k] = np.kron(bg_small, np.ones((k, k), dtype=bool))
    edge = np.zeros_like(bg); edge[0, :] = edge[-1, :] = edge[:, 0] = edge[:, -1] = True
    bg = propagate(bg | edge, whiteish, 2 * k + 4)
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    # Blend fringe: object pixels touching the background were composited over
    # white by the renderer — recover their coverage from whiteness and
    # un-blend the colour, then feather one pixel.
    bg_img = Image.fromarray((bg * 255).astype(np.uint8), 'L')
    band = np.asarray(bg_img.filter(ImageFilter.MaxFilter(5))) > 0
    band &= ~bg
    mn = rgb.min(axis=2)
    cov = np.clip((255 - mn) / (255 - 200), 0, 1)            # whiteness → coverage
    a = alpha.astype(float) / 255
    a[band] = cov[band]
    a3 = a[..., None]
    out = np.where(band[..., None] & (a3 > 0.02), np.clip((rgb - (1 - a3) * 255) / np.maximum(a3, 0.02), 0, 255), rgb)
    out = out.astype(np.uint8)
    alpha_img = Image.fromarray((a * 255).astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(0.8))
    res = Image.fromarray(out, 'RGB').convert('RGBA')
    res.putalpha(alpha_img)
    return res

def largest_component(mask):
    """Bounding box + pixel set of the largest 4-connected True region (BFS)."""
    h, w = mask.shape
    seen = np.zeros_like(mask, dtype=bool)
    best = None
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not seen[y, x]:
                stack = [(y, x)]; seen[y, x] = True; pts = []
                while stack:
                    cy, cx = stack.pop(); pts.append((cy, cx))
                    for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                        if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True; stack.append((ny, nx))
                if best is None or len(pts) > len(best): best = pts
    ys = [p[0] for p in best]; xs = [p[1] for p in best]
    return min(xs), min(ys), max(xs), max(ys)

def measure(rgba, mood):
    """(cx, cy, size) in full-res px: the face's inscribed-circle centre and
    diameter, or the hands' bbox centre and height."""
    scale = 4
    small = rgba.resize((rgba.width // scale, rgba.height // scale), Image.LANCZOS)
    m = np.asarray(small.split()[3]) > 128
    mimg = Image.fromarray((m * 255).astype(np.uint8), 'L')
    if mood == 'faithful':
        # Peel thin extras (sparkles) with a light erosion, then take the biggest
        # body. The anchor is its BOTTOM edge (cy = bottom), not its centre.
        er = mimg.filter(ImageFilter.MinFilter(7))
        x0, y0, x1, y1 = largest_component(np.asarray(er) > 0)
        pad = 3
        return ((x0 + x1) / 2 * scale, (y1 + 1 + pad) * scale, (y1 - y0 + 1 + 2 * pad) * scale)
    # Inscribed circle: erode until one region remains — the last survivors
    # sit at the circle's centre, the count is its radius.
    cur = mimg; r = 0; last = None
    while True:
        arr = np.asarray(cur) > 0
        if arr.sum() == 0: break
        last = arr; r += 1
        cur = cur.filter(ImageFilter.MinFilter(3))
    ys, xs = np.nonzero(last)
    # A 3×3 min filter erodes by SQUARES: the largest square inside a disk of
    # radius R has half-side R/√2, so the survivor count is R/√2 — scale back.
    return (xs.mean() * scale, ys.mean() * scale, 2 * r * math.sqrt(2) * scale)

def main():
    src = sys.argv[1]
    out_dir = 'assets/mood'; sheet = None
    args = sys.argv[2:]
    for i, a in enumerate(args):
        if a == '--out': out_dir = args[i + 1]
        if a == '--sheet': sheet = args[i + 1]
    files = sorted(glob.glob(os.path.join(src, '*.jpg')) + glob.glob(os.path.join(src, '*.png')), key=os.path.getmtime, reverse=True)[:9]
    items = {}
    for f in files:
        im = Image.open(f)
        mood = classify(im)
        if mood in items: raise SystemExit(f'two files classified as {mood}: {items[mood]["file"]} and {f}')
        rgba = cutout(im)
        cx, cy, size = measure(rgba, mood)
        s = (FACE_D * (HANDS_H if mood == 'faithful' else 1.0)) / size * SIZE_TWEAK.get(mood, 1.0)
        bbox = rgba.getbbox()
        # Distance of the art's edges from the CANVAS centre after placement
        # (the hands' anchor sits FACE_D/2 below the centre).
        off = (FACE_D / 2) / s if mood == 'faithful' else 0
        reach = max(abs(bbox[0] - cx), abs(bbox[2] - cx), abs(bbox[1] - (cy - off)), abs(bbox[3] - (cy - off))) * s
        items[mood] = dict(file=f, rgba=rgba, cx=cx, cy=cy, s=s, reach=reach)
        print(f'{mood:9s} ← {os.path.basename(f)}  size={size:.0f}px  scale={s:.3f}  reach={reach:.0f}')
    missing = [m for m in MOODS if m not in items]
    if missing: raise SystemExit(f'unmapped moods: {missing}')
    side = int(math.ceil(2 * (max(it['reach'] for it in items.values()) + MARGIN)))
    print(f'canvas {side}px, face {FACE_D}px = {FACE_D / side:.0%} of the side')
    os.makedirs(out_dir, exist_ok=True)
    tiles = []
    for mood in MOODS:
        it = items[mood]
        rgba = it['rgba']; s = it['s']
        scaled = rgba.resize((round(rgba.width * s), round(rgba.height * s)), Image.LANCZOS)
        canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
        # Faces: centre on the canvas centre. Hands: their bottom edge on the
        # face circle's bottom (centre + FACE_D/2), so they grow upward.
        anchor_y = side / 2 + (FACE_D / 2 if mood == 'faithful' else 0)
        canvas.alpha_composite(scaled, (round(side / 2 - it['cx'] * s), round(anchor_y - it['cy'] * s)))
        final = canvas.resize((OUT_PX, OUT_PX), Image.LANCZOS)
        # WebP with alpha at quality 92 (owner 2026-09-24: crisp, but ≤ 40 KB a
        # file — lossless PNG was 1.2 MB for the set). 512² is 346 px of face
        # at the grid's 115 pt draw on a 3× phone, with room to spare.
        path = os.path.join(out_dir, f'{mood}.webp')
        final.save(path, 'WEBP', quality=92, method=6, exact=True)
        if os.path.getsize(path) > 40 * 1024:
            final.save(path, 'WEBP', quality=88, method=6, exact=True)
        print(f'wrote {path} {os.path.getsize(path) // 1024} KB')
        tiles.append((mood, final))
    if sheet:
        cell = 300
        sh = Image.new('RGB', (cell * 3, cell * 3 + 0), (248, 245, 240))
        d = ImageDraw.Draw(sh)
        for i, (mood, img) in enumerate(tiles):
            x, y = (i % 3) * cell, (i // 3) * cell
            t = img.resize((cell - 20, cell - 20), Image.LANCZOS)  # noqa
            d.rectangle([x + 10, y + 10, x + cell - 10, y + cell - 10], outline=(200, 190, 180))
            sh.alpha_composite(t.convert('RGBA'), (x + 10, y + 10)) if sh.mode == 'RGBA' else sh.paste(t, (x + 10, y + 10), t)
            d.text((x + 16, y + 14), mood, fill=(60, 50, 50))
        sh.save(sheet)
        print('sheet', sheet)

if __name__ == '__main__':
    main()
