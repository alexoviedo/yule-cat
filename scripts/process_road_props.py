#!/usr/bin/env python3
"""
Chroma-key, despill, moonlit-harmonize, and zero-bottom-trim the 5 hand-painted
Icelandic road & farmyard props into public/assets/ using pure PIL.
"""
from pathlib import Path
from PIL import Image, ImageFilter

ART_DIR = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/a403ba9d-993b-4fca-b1c4-21920156875c"
)
OUT_DIR = Path("/home/antigravity/last-stitch/public/assets")

TARGETS = [
    ("prop_gatehouse_raw_1797273073438.jpg", "prop_door.png", 512, True),
    ("prop_lychgate_open_raw_1797285369545.jpg", "prop_door_open.png", 512, True),
    ("prop_icicle_arch_raw_1797273072322.jpg", "prop_eaves.png", 512, False),
    ("prop_turf_shed_raw_1797273070875.jpg", "prop_roof.png", 640, False),
    ("prop_stone_fence_raw_1797273069435.jpg", "prop_fence.png", 512, False),
    ("prop_snowdrift_raw_1797273070912.jpg", "prop_snowdrift.png", 512, False),
]


def key_and_grade(src: Path, dst: Path, max_dim: int, preserve_lantern: bool) -> None:
    img = Image.open(src).convert("RGB")
    w, h = img.size
    px = img.load()

    alpha_img = Image.new("L", (w, h))
    apx = alpha_img.load()

    # Pass 1: compute raw alpha from green dominance
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            max_rb = r if r > b else b
            g_exc = (g - max_rb) / 255.0
            if g > 184 and g_exc > 0.18:
                a = 0.0
            else:
                a = 1.0 - max(0.0, min(1.0, (g_exc - 0.07) / 0.17))
            apx[x, y] = int(a * 255.0)

    # Slight feather & contrast cleanup on alpha
    alpha_img = alpha_img.filter(ImageFilter.GaussianBlur(radius=0.6))
    apx = alpha_img.load()

    out = Image.new("RGBA", (w, h))
    opx = out.load()

    min_x, min_y = w, h
    max_x, max_y = -1, -1

    for y in range(h):
        for x in range(w):
            a_raw = apx[x, y] / 255.0
            a = max(0.0, min(1.0, (a_raw - 0.08) / 0.88))
            if a <= 0.01:
                opx[x, y] = (0, 0, 0, 0)
                continue

            r, g, b = px[x, y]
            rf, gf, bf = r / 255.0, g / 255.0, b / 255.0
            max_rb = rf if rf > bf else bf
            g_exc = gf - max_rb

            # Despill green fringe cleanly
            if g_exc > 0.02:
                gf = min(gf, max_rb + 0.02)
            if a < 0.96:
                gf = min(gf, 0.5 * (rf + bf) + 0.01)

            # Moonlit Icelandic Christmas Eve color grade (preserve warm amber lantern!)
            warm = 0.0
            if preserve_lantern:
                w1 = max(0.0, min(1.0, ((rf - bf) - 0.22) * 3.5))
                w2 = max(0.0, min(1.0, (rf - 0.55) * 3.0))
                warm = w1 * w2

            cr = rf * 0.78 + 0.01
            cg = gf * 0.85 + 0.025
            cb = min(1.0, bf * 0.96 + 0.055)

            r_fin = cr * (1.0 - warm) + min(1.0, rf * 1.06) * warm
            g_fin = cg * (1.0 - warm) + min(1.0, gf * 1.02) * warm
            b_fin = cb * (1.0 - warm) + bf * warm

            ai = int(a * 255.0)
            opx[x, y] = (
                max(0, min(255, int(r_fin * 255.0))),
                max(0, min(255, int(g_fin * 255.0))),
                max(0, min(255, int(b_fin * 255.0))),
                ai,
            )

            if ai > 20:
                if x < min_x:
                    min_x = x
                if x > max_x:
                    max_x = x
                if y < min_y:
                    min_y = y
                if y > max_y:
                    max_y = y

    # Tight bounding-box crop with ZERO bottom padding so base sits flush on y = 0 snow
    if max_x >= min_x and max_y >= min_y:
        x0 = max(0, min_x - 4)
        x1 = min(w, max_x + 5)
        y0 = max(0, min_y - 4)
        y1 = min(h, max_y + 1)
        out = out.crop((x0, y0, x1, y1))

    # Soft bottom-edge snow-apron feather so the base melts seamlessly into the moonlit road snow
    cw, ch = out.size
    fade_rows = max(4, int(round(ch * 0.09)))
    fpx = out.load()
    for yy in range(ch - fade_rows, ch):
        t = (ch - 1 - yy) / max(1, fade_rows)
        t_smooth = t * t * (3.0 - 2.0 * t)
        for xx in range(cw):
            r, g, b, a = fpx[xx, yy]
            if a > 0:
                fpx[xx, yy] = (r, g, b, int(a * t_smooth))

    scale = min(1.0, max_dim / max(cw, ch))
    if scale < 1.0:
        out = out.resize(
            (max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))),
            Image.Resampling.LANCZOS,
        )

    dst.parent.mkdir(parents=True, exist_ok=True)
    out.save(dst, optimize=True)
    print(f"Saved {dst.name}: {out.size[0]}x{out.size[1]} (aspect={out.size[0]/out.size[1]:.2f})")


def main() -> None:
    for src_name, dst_name, max_dim, preserve_lantern in TARGETS:
        key_and_grade(ART_DIR / src_name, OUT_DIR / dst_name, max_dim, preserve_lantern)


if __name__ == "__main__":
    main()
