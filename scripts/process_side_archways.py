#!/usr/bin/env python3
"""
Chroma-key, moonlit-harmonize, and segment the 3/4 side-profile Icicle Archway
and Stone & Timber Gatehouse into pixel-aligned back/front depth-sandwich PNGs
so Sigga and the Cat genuinely pass THROUGH them on the sideways Road.
"""
from pathlib import Path
from PIL import Image, ImageFilter

ART_DIR = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/a403ba9d-993b-4fca-b1c4-21920156875c"
)
OUT_DIR = Path("/home/antigravity/last-stitch/public/assets")


def key_image(src: Path, max_dim: int, preserve_lantern: bool) -> Image.Image:
    img = Image.open(src).convert("RGB")
    w, h = img.size
    px = img.load()

    alpha_img = Image.new("L", (w, h))
    apx = alpha_img.load()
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
            if gf - max_rb > 0.02:
                gf = min(gf, max_rb + 0.02)
            if a < 0.96:
                gf = min(gf, 0.5 * (rf + bf) + 0.01)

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

    if max_x >= min_x and max_y >= min_y:
        out = out.crop((max(0, min_x - 4), max(0, min_y - 4), min(w, max_x + 5), min(h, max_y + 1)))

    # Soft bottom-edge snow-apron feather
    cw, ch = out.size
    fade_rows = max(4, int(round(ch * 0.08)))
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
    return out


def split_arch_side(img: Image.Image) -> tuple[Image.Image, Image.Image]:
    """
    Segment 3/4 side-profile icicle archway into pixel-aligned back & front layers:
    - back: far-left timber post + far-left snowy basalt stone base + left brace
    - front: overhead snow-laden crossbeam + hanging icicles + near-right timber post & stone base
    """
    w, h = img.size
    px = img.load()
    back = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    front = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    bpx, fpx = back.load(), front.load()

    for y in range(h):
        yf = y / max(1, h - 1)
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            xf = x / max(1, w - 1)
            # Far-left post + stone pile (below beam) + top cap of far-left post
            is_back = (xf < 0.34 and yf > 0.30) or (xf < 0.21)
            if is_back:
                bpx[x, y] = (r, g, b, a)
            else:
                fpx[x, y] = (r, g, b, a)
    return back, front


def split_gate_side(img: Image.Image) -> tuple[Image.Image, Image.Image]:
    """
    Segment 3/4 side-profile stone & timber gatehouse into pixel-aligned back & front layers:
    - back: left/far stone wall + far inner post + archway snow floor (below overhead lintel)
    - front: entire snow-laden pitched gable roof + glowing amber lantern + near-right post & stone pier
    """
    w, h = img.size
    px = img.load()
    back = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    front = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    bpx, fpx = back.load(), front.load()

    for y in range(h):
        yf = y / max(1, h - 1)
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            xf = x / max(1, w - 1)
            # Below the overhead lintel (yf > 0.47) and left of the near-right pier (xf < 0.56) -> back layer!
            is_back = yf > 0.47 and xf < 0.56
            if is_back:
                bpx[x, y] = (r, g, b, a)
            else:
                fpx[x, y] = (r, g, b, a)
    return back, front


def main() -> None:
    arch = key_image(ART_DIR / "prop_arch_side_raw_1797274301970.jpg", 560, False)
    arch_back, arch_front = split_arch_side(arch)
    arch_back.save(OUT_DIR / "prop_eaves_side_back.png", optimize=True)
    arch_front.save(OUT_DIR / "prop_eaves_side_front.png", optimize=True)
    print(f"Saved prop_eaves_side_back/front: {arch.size[0]}x{arch.size[1]} (aspect={arch.size[0]/arch.size[1]:.2f})")

    gate = key_image(ART_DIR / "prop_gate_side_raw_1797274289144.jpg", 560, True)
    gate_back, gate_front = split_gate_side(gate)
    gate_back.save(OUT_DIR / "prop_gate_side_back.png", optimize=True)
    gate_front.save(OUT_DIR / "prop_gate_side_front.png", optimize=True)
    print(f"Saved prop_gate_side_back/front: {gate.size[0]}x{gate.size[1]} (aspect={gate.size[0]/gate.size[1]:.2f})")


if __name__ == "__main__":
    main()
