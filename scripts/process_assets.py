"""Process raw sticker/background illustrations into game-ready PNG assets.

Uses Python standard library + Pillow only.
For character/tile stickers on a pure white (#FFFFFF) background with closed
warm dark-brown outlines, exterior 4-corner BFS flood-fill removes ONLY the
outer background so white wool/highlights inside the character stay untouched.

Usage:
    python scripts/process_assets.py
"""
from collections import deque
from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "assets" / "raw"
RAW_EXTS = (".png", ".jpg", ".jpeg", ".webp")

# (raw_stem, output_rel_path, kind, target_size)
MANIFEST = [
    ("sheep-cloud", "assets/sheep/cloud.png", "sticker", (256, 256)),
    ("sheep-wool", "assets/sheep/wool.png", "sticker", (256, 256)),
    ("sheep-bell", "assets/sheep/bell.png", "sticker", (256, 256)),
    ("sheep-golden", "assets/sheep/golden.png", "sticker", (256, 256)),
    ("sheep-night", "assets/sheep/night.png", "sticker", (256, 256)),
    ("sheep-berry", "assets/sheep/berry.png", "sticker", (256, 256)),
    ("sheep-clover", "assets/sheep/clover.png", "sticker", (256, 256)),
    ("sheep-sun", "assets/sheep/sun.png", "sticker", (256, 256)),
    ("wolf-normal", "assets/wolf/wolf-normal.png", "sticker", (256, 256)),
    ("wolf-hurt", "assets/wolf/wolf-hurt.png", "sticker", (256, 256)),
    ("tile-leaf", "assets/tiles/leaf.png", "sticker", (160, 160)),
    ("tile-apple", "assets/tiles/apple.png", "sticker", (160, 160)),
    ("tile-bell", "assets/tiles/bell.png", "sticker", (160, 160)),
    ("tile-yarn", "assets/tiles/yarn.png", "sticker", (160, 160)),
    ("tile-star", "assets/tiles/star.png", "sticker", (160, 160)),
    ("tile-berry", "assets/tiles/berry.png", "sticker", (160, 160)),
    ("tile-crate", "assets/tiles/crate.png", "sticker", (160, 160)),
    ("tile-ice", "assets/tiles/ice.png", "sticker", (160, 160)),
    ("tile-fence", "assets/tiles/fence.png", "sticker", (160, 160)),
    ("decor-picnic", "assets/decor/picnic.png", "sticker", (192, 192)),
    ("decor-flower", "assets/decor/flower.png", "sticker", (192, 192)),
    ("decor-hay", "assets/decor/hay.png", "sticker", (192, 192)),
    ("decor-chime", "assets/decor/chime.png", "sticker", (192, 192)),
    ("decor-house", "assets/decor/house.png", "sticker", (192, 192)),
    ("npc-shepherd", "assets/npc/shepherd.png", "sticker", (256, 256)),
    ("decor-lantern", "assets/decor/lantern.png", "sticker", (192, 192)),
    ("decor-swing", "assets/decor/swing.png", "sticker", (192, 192)),
    ("decor-fountain", "assets/decor/fountain.png", "sticker", (192, 192)),
    ("map-meadow", "assets/bg/map-meadow.png", "background", (960, 720)),
    ("map-orchard", "assets/bg/map-orchard.png", "background", (960, 720)),
    ("map-forest", "assets/bg/map-forest.png", "background", (960, 720)),
    ("map-starlight", "assets/bg/map-starlight.png", "background", (960, 720)),
    ("wolf-paw", "assets/wolf/wolf-paw.png", "sticker", (384, 384)),
    ("wolf-loom", "assets/wolf/wolf-loom.png", "sticker", (512, 512)),
    ("wolf-smug", "assets/wolf/wolf-smug.png", "sticker", (512, 512)),
    ("wolf-palms", "assets/wolf/wolf-palms.png", "sticker", (448, 448)),
    ("wolf-flee", "assets/wolf/wolf-flee.png", "sticker", (512, 512)),
    ("wolf-walkaway", "assets/wolf/wolf-walkaway.png", "sticker", (512, 512)),
    ("wolf-pasture", "assets/wolf/wolf-pasture.png", "sticker", (256, 256)),
    ("bg-pasture", "assets/bg/pasture-bg.png", "background", (1120, 960)),
    ("bg-orchard", "assets/bg/orchard-bg.png", "background", (1120, 960)),
    ("bg-forest", "assets/bg/forest-bg.png", "background", (1120, 960)),
    ("bg-starlight", "assets/bg/starlight-bg.png", "background", (1120, 960)),
    ("sheep-wheat", "assets/sheep/wheat.png", "sticker", (256, 256)),
    ("sheep-garland", "assets/sheep/garland.png", "sticker", (256, 256)),
    ("sheep-scarf", "assets/sheep/scarf.png", "sticker", (256, 256)),
    ("sheep-ribbon", "assets/sheep/ribbon.png", "sticker", (256, 256)),
]


def find_raw(stem: str):
    for ext in RAW_EXTS:
        candidate = RAW_DIR / f"{stem}{ext}"
        if candidate.is_file():
            return candidate
    return None


def color_dist(a, b) -> float:
    return ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2) ** 0.5


def remove_exterior_background(img: Image.Image, tol_hard=28.0, tol_soft=56.0) -> Image.Image:
    """Remove only the exterior background connected to image borders."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    # Check if image already has meaningful transparency
    corners = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
    if sum(1 for c in corners if c[3] < 20) >= 3:
        return rgba

    # Estimate background RGB from corner median
    rs = sorted(c[0] for c in corners)
    gs = sorted(c[1] for c in corners)
    bs = sorted(c[2] for c in corners)
    bg = (rs[1], gs[1], bs[1])

    visited = bytearray(w * h)
    removed = bytearray(w * h)
    queue = deque()

    def push(x, y):
        idx = y * w + x
        if visited[idx]:
            return
        visited[idx] = 1
        d = color_dist(px[x, y], bg)
        if d <= tol_hard:
            removed[idx] = 1
            queue.append((x, y))

    for x in range(w):
        push(x, 0)
        push(x, h - 1)
    for y in range(h):
        push(0, y)
        push(w - 1, y)

    while queue:
        cx, cy = queue.popleft()
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                push(nx, ny)

    # First pass: clear fully removed exterior pixels
    for y in range(h):
        for x in range(w):
            if removed[y * w + x]:
                r, g, b, _ = px[x, y]
                px[x, y] = (r, g, b, 0)

    # Second pass: soft anti-alias feather ONLY on pixels adjacent to removed exterior
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if removed[idx]:
                continue
            touches_bg = False
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if 0 <= nx < w and 0 <= ny < h and removed[ny * w + nx]:
                    touches_bg = True
                    break
            if touches_bg:
                r, g, b, a = px[x, y]
                d = color_dist((r, g, b), bg)
                if d < tol_soft:
                    alpha = int(max(0, min(255, (d - tol_hard) / (tol_soft - tol_hard) * 255)))
                    px[x, y] = (r, g, b, min(a, alpha))

    return rgba


def fit_square_sticker(img: Image.Image, target_size, pad_ratio=0.07) -> Image.Image:
    rgba = remove_exterior_background(img)
    alpha = rgba.split()[3]
    bbox = alpha.point(lambda v: 255 if v > 12 else 0).getbbox()
    if bbox:
        rgba = rgba.crop(bbox)
    cw, ch = rgba.size
    side = max(cw, ch)
    pad = int(round(side * pad_ratio))
    canvas_side = side + pad * 2
    canvas = Image.new("RGBA", (canvas_side, canvas_side), (0, 0, 0, 0))
    canvas.paste(rgba, ((canvas_side - cw) // 2, (canvas_side - ch) // 2), rgba)
    resized = canvas.resize(target_size, Image.Resampling.LANCZOS)
    return resized


def fit_background(img: Image.Image, target_size) -> Image.Image:
    rgb = img.convert("RGB")
    tw, th = target_size
    sw, sh = rgb.size
    target_ratio = tw / th
    src_ratio = sw / sh
    if src_ratio > target_ratio:
        nw = int(round(sh * target_ratio))
        left = (sw - nw) // 2
        rgb = rgb.crop((left, 0, left + nw, sh))
    else:
        nh = int(round(sw / target_ratio))
        top = (sh - nh) // 2
        rgb = rgb.crop((0, top, sw, top + nh))
    return rgb.resize(target_size, Image.Resampling.LANCZOS)


def main():
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    processed = []
    skipped = []
    for stem, out_rel, kind, size in MANIFEST:
        src = find_raw(stem)
        if not src:
            skipped.append(stem)
            continue
        out_path = ROOT / out_rel
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with Image.open(src) as im:
            result = fit_square_sticker(im, size) if kind == "sticker" else fit_background(im, size)
            result.save(out_path, format="PNG", optimize=True)
        processed.append((src.name, out_rel, size))
        print(f"OK   {src.name} -> {out_rel} ({size[0]}x{size[1]})")

    print(f"\nProcessed: {len(processed)}, Missing raw: {len(skipped)}")
    if skipped:
        print("Waiting for raw files in assets/raw/: " + ", ".join(skipped))


if __name__ == "__main__":
    main()
