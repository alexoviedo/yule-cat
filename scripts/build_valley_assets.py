#!/usr/bin/env python3
"""
Upgraded high-craft oil-painted valley asset generator for Last Stitch.
- Extracts REAL oil-painted conifers & winter birch directly from valley_midground_raw
  by luminance/chroma separation against the pale snow slope behind them!
- Samples pure interior roof snow (zero brown timber seam!) for seamless feathered snow skirts.
- Produces 14 grounded, bottom-trimmed RGBA PNGs in public/assets/valley/ with zero air gap.
"""

import glob
import math
import os
import random
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageOps

BRAIN_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/a403ba9d-993b-4fca-b1c4-21920156875c"
ASSETS_DIR = "/home/antigravity/last-stitch/public/assets"
OUT_DIR = os.path.join(ASSETS_DIR, "valley")
SCRATCH_SHEET = os.path.join(BRAIN_DIR, "scratch", "valley_props_sheet.png")
os.makedirs(OUT_DIR, exist_ok=True)


def tight_ground_crop(img: Image.Image, pad_side: int = 8, pad_top: int = 8) -> Image.Image:
    rgba = img.convert("RGBA")
    bbox = rgba.getbbox()
    if not bbox:
        return rgba
    w, h = rgba.size
    x0 = max(0, bbox[0] - pad_side)
    y0 = max(0, bbox[1] - pad_top)
    x1 = min(w, bbox[2] + pad_side)
    y1 = bbox[3]
    return rgba.crop((x0, y0, x1, y1))


def tile_patch(patch: Image.Image, w: int, h: int) -> Image.Image:
    out = Image.new("RGBA", (w, h))
    pw, ph = patch.size
    for y in range(0, h, ph):
        for x in range(0, w, pw):
            out.paste(patch, (x, y))
    return out


def extract_dark_tree_from_midground(
    raw_rgb: Image.Image,
    box: tuple[int, int, int, int],
    luma_hi: int = 128,
    luma_lo: int = 62,
    keep_top_snow: bool = True,
) -> Image.Image:
    """
    Lifts a real oil-painted dark spruce or birch cleanly off both the #FF00FF sky
    AND the bright pale snow slope behind its lower boughs!
    """
    crop = raw_rgb.crop(box).convert("RGBA")
    w, h = crop.size
    src = crop.tobytes()
    out = bytearray(len(src))
    span = float(max(1, luma_hi - luma_lo))

    for idx in range(0, len(src), 4):
        p = idx // 4
        py, px = divmod(p, w)
        r, g, b = src[idx], src[idx + 1], src[idx + 2]

        # 1. Remove magenta sky cleanly + aggressive despill on pine/birch needle tips
        min_rb = r if r < b else b
        mag_ex = min_rb - g
        if mag_ex > 18 and abs(r - b) < 120:
            if mag_ex > 72:
                out[idx : idx + 4] = b"\x00\x00\x00\x00"
                continue
            t = (mag_ex - 18) / 54.0
            a = int((1.0 - t) * 255)
            out[idx] = min(r, g)
            out[idx + 1] = g
            out[idx + 2] = min(b, g + 12)
            out[idx + 3] = a
            continue

        # Clamp any subtle residual pink/purple tint on pine needles & birch twigs
        if mag_ex > 4:
            r = min(r, g)
            b = min(b, g + 12)

        # 2. Below the magenta treeline, lift dark foliage/branches off the bright snow slope
        luma = (r * 30 + g * 59 + b * 11) // 100
        # Radial center bias so neighboring background trees near side edges fade out
        nx = abs((px / float(max(1, w - 1))) - 0.5) * 2.0
        edge_fade = max(0.0, 1.0 - max(0.0, (nx - 0.72) / 0.28))

        if luma >= luma_hi:
            alpha = 0
        elif luma <= luma_lo:
            alpha = 255
        else:
            t = (luma - luma_lo) / span
            alpha = int((1.0 - (t * t * (3.0 - 2.0 * t))) * 255)

        alpha = int(alpha * edge_fade)
        # Keep slight icy highlight tint on branch tips
        if keep_top_snow and py < h * 0.45 and alpha > 30:
            alpha = min(255, int(alpha * 1.25))

        out[idx] = r
        out[idx + 1] = g
        out[idx + 2] = b
        out[idx + 3] = alpha

    return Image.frombytes("RGBA", (w, h), bytes(out))


def add_snow_skirt(
    canvas: Image.Image,
    snow_tex: Image.Image,
    x0: int,
    x1: int,
    base_y: int,
    height: int = 40,
    rng: random.Random | None = None,
) -> Image.Image:
    """Paints a smooth pure-snow foundation berm along the base so structures seat into the ground."""
    rng = rng or random.Random(42)
    w, h = canvas.size
    smask = Image.new("L", (w, h), 0)
    sd = ImageDraw.Draw(smask)
    span = max(1, x1 - x0)
    steps = max(5, span // 32)
    for i in range(steps + 1):
        cx = x0 + int((i / steps) * span) + rng.randint(-8, 8)
        rx = rng.randint(int(height * 0.85), int(height * 1.5))
        ry = rng.randint(int(height * 0.42), int(height * 0.78))
        cy = base_y - int(ry * 0.32) + rng.randint(-3, 3)
        sd.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=rng.randint(215, 248))

    smask = smask.filter(ImageFilter.GaussianBlur(3.4))
    spx = smask.load()
    for y in range(max(0, base_y - 16), h):
        t = max(0.0, 1.0 - (y - (base_y - 16)) / 16.0)
        for x in range(w):
            spx[x, y] = int(spx[x, y] * t)

    s_fill = tile_patch(snow_tex, w, h)
    out = canvas.copy()
    out.paste(s_fill, (0, 0), smask)
    return out


def draw_glowing_window(
    canvas: Image.Image,
    x: int,
    y: int,
    ww: int,
    wh: int,
    panes_x: int = 2,
    panes_y: int = 2,
) -> None:
    w, h = canvas.size
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    cx = x + ww // 2
    cy = y + wh // 2
    rad = int(max(ww, wh) * 1.45)
    gd.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=(255, 196, 78, 128))
    glow = glow.filter(ImageFilter.GaussianBlur(max(5, rad // 3)))
    canvas.alpha_composite(glow)

    d = ImageDraw.Draw(canvas)
    d.rectangle([x, y, x + ww, y + wh], fill=(255, 212, 98, 255))
    d.rectangle([x + 3, y + 3, x + ww - 3, y + wh // 2], fill=(255, 240, 168, 255))
    d.rectangle([x, y, x + ww, y + wh], outline=(24, 20, 18, 255), width=3)
    for i in range(1, panes_x):
        mx = x + (ww * i) // panes_x
        d.line([(mx, y), (mx, y + wh)], fill=(24, 20, 18, 255), width=3)
    for j in range(1, panes_y):
        my = y + (wh * j) // panes_y
        d.line([(x, my), (x + ww, my)], fill=(24, 20, 18, 255), width=3)


def main() -> None:
    print("Building 14 high-craft grounded Icelandic valley assets...")
    farm_src = Image.open(os.path.join(ASSETS_DIR, "farmhouse.png")).convert("RGBA")
    church_src = Image.open(os.path.join(ASSETS_DIR, "church.png")).convert("RGBA")
    mtn_src = Image.open(os.path.join(ASSETS_DIR, "valley_mountains.png")).convert("RGBA")
    mid_raw_path = sorted(glob.glob(os.path.join(BRAIN_DIR, "valley_midground_raw_*.jpg")))[-1]
    mid_raw = Image.open(mid_raw_path).convert("RGB")

    fw, fh = farm_src.size
    # Pure interior timber planks & pure interior roof snow (ZERO dark border seam!)
    timber = farm_src.crop((int(fw * 0.66), int(fh * 0.56), int(fw * 0.76), int(fh * 0.72))).convert("RGBA")
    dark_timber = ImageEnhance.Brightness(timber).enhance(0.76)
    pure_snow = farm_src.crop((int(fw * 0.42), int(fh * 0.28), int(fw * 0.57), int(fh * 0.39))).convert("RGBA")
    # Make snow patch softly mirror-seamless so tiling has ZERO seams
    snow_tile = Image.new("RGBA", (pure_snow.width * 2, pure_snow.height))
    snow_tile.paste(pure_snow, (0, 0))
    snow_tile.paste(ImageOps.mirror(pure_snow), (pure_snow.width, 0))
    cool_snow = ImageEnhance.Brightness(snow_tile).enhance(0.90)

    # Pure dark volcanic basalt patch from mountains
    raw_stone = mtn_src.crop((140, 350, 320, 490)).convert("RGBA")
    stone_tile = Image.new("RGBA", (raw_stone.width * 2, raw_stone.height))
    stone_tile.paste(raw_stone, (0, 0))
    stone_tile.paste(ImageOps.mirror(raw_stone), (raw_stone.width, 0))
    dark_stone = ImageEnhance.Brightness(stone_tile).enhance(0.72)

    generated: list[tuple[str, Image.Image]] = []

    # 1. Grounded Farmhouse (tight zero-gap bottom snow skirt!)
    farm_grounded = tight_ground_crop(farm_src, pad_side=4, pad_top=6)
    fg_a = farm_grounded.getchannel("A")
    fg_px = fg_a.load()
    fgw, fgh = farm_grounded.size
    for y in range(max(0, fgh - 12), fgh):
        t = (fgh - 1 - y) / 11.0
        for x in range(fgw):
            fg_px[x, y] = int(fg_px[x, y] * (0.35 + 0.65 * t))
    farm_grounded.putalpha(fg_a)
    farm_grounded.save(os.path.join(OUT_DIR, "farmhouse_grounded.png"))
    generated.append(("farmhouse_grounded", farm_grounded))

    # 2. Grounded Hillside Chapel
    chapel = tight_ground_crop(church_src, pad_side=4, pad_top=6)
    chapel = chapel.resize((420, int(420 * chapel.height / chapel.width)), Image.Resampling.LANCZOS)
    chapel.save(os.path.join(OUT_DIR, "bldg_chapel.png"))
    generated.append(("bldg_chapel", chapel))

    # 3. Icelandic Turf-Roofed Baðstofa Cottage
    rng = random.Random(101)
    cottage = Image.new("RGBA", (540, 320), (0, 0, 0, 0))
    sod_mask = Image.new("L", (540, 320), 0)
    ImageDraw.Draw(sod_mask).polygon([(195, 118), (448, 134), (508, 286), (195, 294)], fill=255)
    cottage.paste(tile_patch(dark_stone, 540, 320), (0, 0), sod_mask)

    roof_mask = Image.new("L", (540, 320), 0)
    ImageDraw.Draw(roof_mask).polygon([(46, 206), (144, 102), (452, 124), (512, 224), (478, 232), (222, 206)], fill=255)
    cottage.paste(tile_patch(snow_tile, 540, 320), (0, 0), roof_mask.filter(ImageFilter.GaussianBlur(1.5)))

    gable_mask = Image.new("L", (540, 320), 0)
    ImageDraw.Draw(gable_mask).polygon([(66, 202), (146, 118), (224, 202), (224, 296), (66, 296)], fill=255)
    cottage.paste(tile_patch(timber, 540, 320), (0, 0), gable_mask)

    d = ImageDraw.Draw(cottage)
    d.rectangle([344, 84, 374, 136], fill=(32, 40, 48, 255))
    d.rounded_rectangle([338, 78, 380, 92], radius=4, fill=(195, 212, 224, 255))
    d.line([(54, 206), (144, 106), (234, 206)], fill=(210, 224, 236, 255), width=10)
    d.rectangle([126, 226, 166, 294], fill=(20, 17, 15, 255), outline=(64, 52, 42, 255), width=3)
    draw_glowing_window(cottage, 80, 226, 32, 36, 2, 2)
    draw_glowing_window(cottage, 178, 226, 30, 36, 2, 2)
    draw_glowing_window(cottage, 132, 152, 26, 28, 2, 2)
    draw_glowing_window(cottage, 304, 224, 52, 44, 2, 2)

    cottage = add_snow_skirt(cottage, cool_snow, 36, 514, 306, height=42, rng=rng)
    cottage = tight_ground_crop(cottage, pad_side=6, pad_top=6)
    cottage.save(os.path.join(OUT_DIR, "bldg_turf_cottage.png"))
    generated.append(("bldg_turf_cottage", cottage))

    # 4. Weathered Gambrel Hay Barn with Firewood & Glowing Windows
    rng = random.Random(202)
    barn = Image.new("RGBA", (520, 440), (0, 0, 0, 0))
    bmask = Image.new("L", (520, 440), 0)
    ImageDraw.Draw(bmask).polygon([(84, 206), (132, 118), (222, 68), (312, 118), (444, 198), (444, 412), (84, 412)], fill=255)
    barn.paste(tile_patch(dark_timber, 520, 440), (0, 0), bmask)

    brmask = Image.new("L", (520, 440), 0)
    ImageDraw.Draw(brmask).polygon([(64, 212), (124, 112), (222, 54), (374, 84), (464, 198), (322, 202), (222, 74), (136, 124)], fill=255)
    barn.paste(tile_patch(snow_tile, 520, 440), (0, 0), brmask.filter(ImageFilter.GaussianBlur(1.4)))

    dr = ImageDraw.Draw(barn)
    dr.rectangle([160, 266, 274, 410], fill=(22, 19, 16, 255), outline=(66, 54, 44, 255), width=4)
    dr.line([(217, 266), (217, 410)], fill=(48, 38, 30, 255), width=4)
    for x1, y1, x2, y2 in [(164, 272, 214, 404), (214, 272, 164, 404), (220, 272, 270, 404), (270, 272, 220, 404)]:
        dr.line([(x1, y1), (x2, y2)], fill=(54, 42, 32, 255), width=6)
    draw_glowing_window(barn, 196, 156, 46, 52, 2, 2)
    draw_glowing_window(barn, 344, 274, 54, 48, 2, 2)
    for row in range(3):
        for col in range(5):
            lx = 328 + col * 19 + (row % 2) * 8
            ly = 388 - row * 14
            dr.ellipse([lx, ly, lx + 16, ly + 13], fill=(92, 68, 48, 255), outline=(32, 24, 18, 255), width=2)

    barn = add_snow_skirt(barn, cool_snow, 54, 472, 422, height=44, rng=rng)
    barn = tight_ground_crop(barn, pad_side=6, pad_top=6)
    barn.save(os.path.join(OUT_DIR, "bldg_hay_barn.png"))
    generated.append(("bldg_hay_barn", barn))

    # 5. Painterly Basalt Stone Sheepfold Ruin (NO cartoon black outlines — pure rocky texture + soft shading!)
    rng = random.Random(303)
    ruin = Image.new("RGBA", (420, 200), (0, 0, 0, 0))
    rmask = Image.new("L", (420, 200), 0)
    ImageDraw.Draw(rmask).polygon([
        (28, 186), (36, 128), (64, 108), (110, 96), (148, 114), (176, 78),
        (238, 72), (276, 106), (312, 126), (356, 112), (390, 138), (398, 186)
    ], fill=255)
    ruin.paste(tile_patch(dark_stone, 420, 200), (0, 0), rmask.filter(ImageFilter.GaussianBlur(1.2)))
    sm = Image.new("L", (420, 200), 0)
    smd = ImageDraw.Draw(sm)
    smd.polygon([(56, 110), (112, 92), (154, 112), (116, 124)], fill=235)
    smd.polygon([(170, 82), (238, 66), (278, 96), (222, 104)], fill=242)
    smd.polygon([(316, 122), (356, 108), (392, 134), (344, 140)], fill=225)
    ruin.paste(tile_patch(snow_tile, 420, 200), (0, 0), sm.filter(ImageFilter.GaussianBlur(2.2)))
    ruin = add_snow_skirt(ruin, cool_snow, 20, 404, 192, height=34, rng=rng)
    ruin = tight_ground_crop(ruin, pad_side=4, pad_top=4)
    ruin.save(os.path.join(OUT_DIR, "bldg_stone_ruin.png"))
    generated.append(("bldg_stone_ruin", ruin))

    # 6. Icelandic Drying Rack (Hjallur) with Painterly Twisted Yarn Hanks
    rng = random.Random(404)
    rack = Image.new("RGBA", (320, 250), (0, 0, 0, 0))
    rkm = Image.new("L", (320, 250), 0)
    rkd = ImageDraw.Draw(rkm)
    for px in (54, 158, 262):
        rkd.polygon([(px - 10, 236), (px - 7, 52), (px + 9, 52), (px + 12, 236)], fill=255)
    rkd.polygon([(26, 66), (294, 62), (294, 82), (26, 84)], fill=255)
    rkd.polygon([(38, 118), (284, 114), (284, 128), (38, 132)], fill=255)
    rack.paste(tile_patch(timber, 320, 250), (0, 0), rkm)
    # Softly textured hanging twisted wool skeins (no flat solid pills!)
    dr = ImageDraw.Draw(rack)
    for hx, base_col, dark_col in [
        (88, (206, 194, 174, 240), (144, 132, 116, 220)),
        (120, (162, 46, 54, 240), (104, 28, 34, 220)),
        (194, (198, 186, 166, 240), (138, 126, 112, 220)),
        (228, (176, 134, 68, 240), (118, 86, 40, 220)),
    ]:
        for s in range(7):
            ox = rng.randint(-7, 7)
            len_y = rng.randint(58, 76)
            dr.line([(hx + ox, 76), (hx + ox + rng.randint(-4, 5), 76 + len_y // 2), (hx + ox + rng.randint(-3, 4), 76 + len_y)], fill=base_col if s % 2 == 0 else dark_col, width=4)
    rsm = Image.new("L", (320, 250), 0)
    ImageDraw.Draw(rsm).rounded_rectangle([24, 54, 296, 72], radius=8, fill=240)
    rack.paste(tile_patch(snow_tile, 320, 250), (0, 0), rsm.filter(ImageFilter.GaussianBlur(1.4)))
    rack = add_snow_skirt(rack, cool_snow, 28, 292, 242, height=30, rng=rng)
    rack = tight_ground_crop(rack, pad_side=4, pad_top=4)
    rack.save(os.path.join(OUT_DIR, "prop_drying_rack.png"))
    generated.append(("prop_drying_rack", rack))

    # 7. Flickering Timber Roadside Lantern Post
    lantern = Image.new("RGBA", (180, 320), (0, 0, 0, 0))
    lm = Image.new("L", (180, 320), 0)
    ld = ImageDraw.Draw(lm)
    ld.polygon([(74, 308), (78, 42), (98, 42), (104, 308)], fill=255)
    ld.polygon([(74, 54), (154, 48), (154, 68), (74, 72)], fill=255)
    ld.polygon([(92, 108), (132, 64), (120, 64), (86, 98)], fill=255)
    lantern.paste(tile_patch(timber, 180, 320), (0, 0), lm)
    glow = Image.new("RGBA", (180, 320), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([88, 44, 180, 148], fill=(255, 202, 82, 165))
    lantern.alpha_composite(glow.filter(ImageFilter.GaussianBlur(14)))
    dr = ImageDraw.Draw(lantern)
    dr.line([(138, 64), (138, 82)], fill=(24, 24, 28, 255), width=3)
    dr.polygon([(126, 82), (150, 82), (144, 74), (132, 74)], fill=(22, 24, 28, 255))
    dr.rectangle([128, 82, 148, 112], fill=(255, 232, 134, 255), outline=(22, 24, 28, 255), width=3)
    dr.rectangle([132, 88, 144, 104], fill=(255, 250, 214, 255))
    lsm = Image.new("L", (180, 320), 0)
    ImageDraw.Draw(lsm).rounded_rectangle([72, 36, 158, 54], radius=6, fill=240)
    lantern.paste(tile_patch(snow_tile, 180, 320), (0, 0), lsm.filter(ImageFilter.GaussianBlur(1.2)))
    lantern = add_snow_skirt(lantern, cool_snow, 44, 136, 314, height=28, rng=random.Random(505))
    lantern = tight_ground_crop(lantern, pad_side=4, pad_top=4)
    lantern.save(os.path.join(OUT_DIR, "prop_lantern_post.png"))
    generated.append(("prop_lantern_post", lantern))

    # 8. Icelandic Stacked Trail Cairn (Varða — rocky basalt texture, no cartoon outlines!)
    cairn = Image.new("RGBA", (180, 210), (0, 0, 0, 0))
    stones_polys = [
        [(32, 188), (42, 158), (136, 156), (148, 188)],
        [(44, 160), (54, 130), (126, 128), (134, 158)],
        [(56, 132), (62, 104), (118, 102), (124, 130)],
        [(64, 104), (72, 76), (108, 78), (114, 102)],
        [(74, 78), (80, 50), (100, 52), (106, 76)],
    ]
    for i, poly in enumerate(stones_polys):
        sm = Image.new("L", (180, 210), 0)
        ImageDraw.Draw(sm).polygon(poly, fill=255)
        shade = 0.72 + (i % 2) * 0.16
        cairn.paste(ImageEnhance.Brightness(tile_patch(dark_stone, 180, 210)).enhance(shade), (0, 0), sm.filter(ImageFilter.GaussianBlur(1.0)))
    csm = Image.new("L", (180, 210), 0)
    ImageDraw.Draw(csm).ellipse([72, 42, 108, 62], fill=240)
    ImageDraw.Draw(csm).ellipse([48, 122, 96, 138], fill=210)
    cairn.paste(tile_patch(snow_tile, 180, 210), (0, 0), csm.filter(ImageFilter.GaussianBlur(1.8)))
    cairn = add_snow_skirt(cairn, cool_snow, 24, 158, 200, height=28, rng=random.Random(606))
    cairn = tight_ground_crop(cairn, pad_side=4, pad_top=4)
    cairn.save(os.path.join(OUT_DIR, "prop_cairn.png"))
    generated.append(("prop_cairn", cairn))

    # 9, 10, 11. REAL OIL-PAINTED SPRUCE PINES & FROST BIRCH EXTRACTED FROM valley_midground_raw!!
    real_pine_1 = extract_dark_tree_from_midground(mid_raw, (148, 345, 266, 586), luma_hi=132, luma_lo=68)
    real_pine_2 = extract_dark_tree_from_midground(mid_raw, (1182, 310, 1316, 578), luma_hi=128, luma_lo=64)
    real_birch = extract_dark_tree_from_midground(mid_raw, (1094, 330, 1206, 588), luma_hi=140, luma_lo=66)

    # Compose Pine Cluster A (3 layered real oil-painted evergreens!)
    pine_a = Image.new("RGBA", (340, 340), (0, 0, 0, 0))
    p_left = real_pine_1.resize((130, 235), Image.Resampling.LANCZOS)
    p_mid = real_pine_2.resize((165, 315), Image.Resampling.LANCZOS)
    p_right = ImageOps.mirror(real_pine_1).resize((115, 205), Image.Resampling.LANCZOS)
    pine_a.alpha_composite(p_left, (22, 92))
    pine_a.alpha_composite(p_right, (200, 122))
    pine_a.alpha_composite(p_mid, (86, 14))
    pine_a = add_snow_skirt(pine_a, cool_snow, 34, 304, 334, height=30, rng=random.Random(701))
    pine_a = tight_ground_crop(pine_a, pad_side=6, pad_top=6)
    pine_a.save(os.path.join(OUT_DIR, "prop_pine_a.png"))
    generated.append(("prop_pine_a", pine_a))

    # Compose Pine Cluster B (2 asymmetric evergreens)
    pine_b = Image.new("RGBA", (280, 320), (0, 0, 0, 0))
    pine_b.alpha_composite(real_pine_1.resize((155, 285), Image.Resampling.LANCZOS), (24, 22))
    pine_b.alpha_composite(ImageOps.mirror(real_pine_2).resize((120, 225), Image.Resampling.LANCZOS), (138, 82))
    pine_b = add_snow_skirt(pine_b, cool_snow, 32, 248, 314, height=28, rng=random.Random(702))
    pine_b = tight_ground_crop(pine_b, pad_side=6, pad_top=6)
    pine_b.save(os.path.join(OUT_DIR, "prop_pine_b.png"))
    generated.append(("prop_pine_b", pine_b))

    # Real oil-painted frost birch
    birch_c = Image.new("RGBA", (220, 320), (0, 0, 0, 0))
    birch_c.alpha_composite(real_birch.resize((170, 295), Image.Resampling.LANCZOS), (24, 14))
    birch_c = add_snow_skirt(birch_c, cool_snow, 44, 176, 314, height=24, rng=random.Random(808))
    birch_c = tight_ground_crop(birch_c, pad_side=6, pad_top=6)
    birch_c.save(os.path.join(OUT_DIR, "prop_birch.png"))
    generated.append(("prop_birch", birch_c))

    # 12. Craggy Volcanic Basalt Outcrop (12-point organic rock silhouette + feathered base + snow pillow!)
    boulder = Image.new("RGBA", (280, 175), (0, 0, 0, 0))
    bm = Image.new("L", (280, 175), 0)
    ImageDraw.Draw(bm).polygon([
        (20, 162), (32, 126), (56, 94), (88, 66), (124, 48), (160, 56),
        (194, 46), (222, 76), (246, 108), (260, 162)
    ], fill=255)
    bm = bm.filter(ImageFilter.GaussianBlur(1.6))
    # Feather bottom 30px of rock mask into transparency so dark basalt never shows a flat horizontal bottom edge!
    bmpx = bm.load()
    for y in range(132, 175):
        t = max(0.0, 1.0 - (y - 132) / 34.0)
        for x in range(280):
            bmpx[x, y] = int(bmpx[x, y] * t * t)
    boulder.paste(tile_patch(dark_stone, 280, 175), (0, 0), bm)
    sm = Image.new("L", (280, 175), 0)
    ImageDraw.Draw(sm).polygon([
        (56, 96), (88, 62), (126, 44), (160, 54), (196, 44), (224, 78), (186, 90), (128, 82), (82, 98)
    ], fill=238)
    boulder.paste(tile_patch(snow_tile, 280, 175), (0, 0), sm.filter(ImageFilter.GaussianBlur(2.2)))
    boulder = add_snow_skirt(boulder, cool_snow, 14, 266, 168, height=34, rng=random.Random(909))
    boulder = tight_ground_crop(boulder, pad_side=4, pad_top=4)
    boulder.save(os.path.join(OUT_DIR, "prop_boulder.png"))
    generated.append(("prop_boulder", boulder))

    # 13. Weathered Split-Rail Pasture Fence
    pf = Image.new("RGBA", (480, 160), (0, 0, 0, 0))
    pfm = Image.new("L", (480, 160), 0)
    pfd = ImageDraw.Draw(pfm)
    for px, tilt in [(42, -3), (144, 4), (248, -2), (352, 5), (442, -4)]:
        pfd.polygon([(px - 7, 152), (px - 5 + tilt, 44), (px + 7 + tilt, 44), (px + 8, 152)], fill=255)
    pfd.polygon([(18, 66), (464, 72), (464, 88), (18, 82)], fill=255)
    pfd.polygon([(20, 110), (460, 104), (460, 120), (20, 126)], fill=255)
    pf.paste(tile_patch(dark_timber, 480, 160), (0, 0), pfm)
    pfsm = Image.new("L", (480, 160), 0)
    ImageDraw.Draw(pfsm).polygon([(16, 58), (464, 64), (464, 74), (16, 68)], fill=235)
    pf.paste(tile_patch(snow_tile, 480, 160), (0, 0), pfsm.filter(ImageFilter.GaussianBlur(1.2)))
    pf = add_snow_skirt(pf, cool_snow, 14, 466, 156, height=24, rng=random.Random(1010))
    pf = tight_ground_crop(pf, pad_side=4, pad_top=4)
    pf.save(os.path.join(OUT_DIR, "prop_bg_fence.png"))
    generated.append(("prop_bg_fence", pf))

    # 14. Moody Dark Tundra Grass & Wind-Bent Winter Reeds (clean slate/charcoal palette!)
    grass = Image.new("RGBA", (220, 115), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grass)
    rg = random.Random(1111)
    for _ in range(38):
        bx = rg.randint(36, 184)
        by = 106
        h_blade = rg.randint(28, 74)
        lean = rg.randint(-26, 32)
        shade = rg.randint(18, 38)
        col = (shade, shade + 10, shade + 18, 225)
        gd.line([(bx, by), (bx + lean // 2, by - h_blade // 2), (bx + lean, by - h_blade)], fill=col, width=2)
    grass = add_snow_skirt(grass, cool_snow, 24, 196, 112, height=22, rng=rg)
    grass = tight_ground_crop(grass, pad_side=4, pad_top=4)
    grass.save(os.path.join(OUT_DIR, "prop_grass.png"))
    generated.append(("prop_grass", grass))

    # Render updated contact sheet
    cols = 4
    rows = (len(generated) + cols - 1) // cols
    cell_w, cell_h = 300, 240
    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), (18, 32, 46, 255))
    sd = ImageDraw.Draw(sheet)
    for idx, (label, im) in enumerate(generated):
        r_i, c_i = divmod(idx, cols)
        ox, oy = c_i * cell_w, r_i * cell_h
        ground_y = oy + cell_h - 32
        sd.line([(ox + 12, ground_y), (ox + cell_w - 12, ground_y)], fill=(120, 165, 190, 180), width=2)
        scale = min((cell_w - 28) / max(1, im.width), (cell_h - 62) / max(1, im.height))
        nw, nh = max(1, int(im.width * scale)), max(1, int(im.height * scale))
        sheet.alpha_composite(im.resize((nw, nh), Image.Resampling.LANCZOS), (ox + (cell_w - nw) // 2, ground_y - nh))
        sd.text((ox + 12, oy + 8), label, fill=(246, 214, 130, 255))

    sheet.save(SCRATCH_SHEET)
    print(f"Saved {len(generated)} upgraded valley assets + contact sheet!")


if __name__ == "__main__":
    main()
