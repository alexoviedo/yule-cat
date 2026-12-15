#!/usr/bin/env python3
"""
Surgically segments public/assets/cat_prowl_a.png (1024x576) into cleanly overlapping,
feathered oil-painted skeletal parts for smooth 60fps 2-bone quadruped animation:
  - torso.png       (shaggy hunched body & shoulders, belly fur overhangs legs)
  - head.png        (frosted silver ruff, tufted ears, glowing eye, upper muzzle)
  - jaw.png         (hinged lower jaw & silver chin beard)
  - tail_base.png   (upper bushy tail segment)
  - tail_tip.png    (lower swaying bushy tail tip)
  - leg_f_upper.png (front shoulder / upper arm)
  - leg_f_lower.png (front forearm & clawed paw)
  - leg_b_upper.png (hind thigh / haunch)
  - leg_b_lower.png (hind hock / shin & paw)
  - swipe_paw.png   (fierce outstretched clawed forepaw from cat_lunge.png for Swipe!)

Every part is exported with exact JSON pivot metadata (cat_rig_meta.json) in normalized
units relative to the 1024x576 source painting so the Three.js rig assembles pixel-perfectly!
"""

import json
import os
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance

SRC_PATH = "/home/antigravity/last-stitch/public/assets/cat_prowl_a.png"
LUNGE_PATH = "/home/antigravity/last-stitch/public/assets/cat_lunge.png"
OUT_DIR = "/home/antigravity/last-stitch/public/assets/cat_rig"
SCRATCH_PREVIEW = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/a403ba9d-993b-4fca-b1c4-21920156875c/scratch/cat_rig_preview.png"
os.makedirs(OUT_DIR, exist_ok=True)


def mute_pink_nose(img: Image.Image) -> Image.Image:
    """Subtly tones down the bright pink nose dot so Sigga's red cap stays the sole red focal point."""
    rgba = img.copy().convert("RGBA")
    px = rgba.load()
    for y in range(296, 330):
        for x in range(84, 114):
            r, g, b, a = px[x, y]
            if a > 30 and r > g + 35 and r > b + 20:
                px[x, y] = (int(r * 0.42 + g * 0.3), int(g * 0.65), int(b * 0.72), a)
    return rgba


def extract_polygon_part(
    src: Image.Image,
    poly: list[tuple[int, int]],
    feather: float = 5.0,
    pivot_src: tuple[int, int] = (0, 0),
    pad: int = 12,
    darken: float = 1.0,
) -> tuple[Image.Image, dict]:
    w, h = src.size
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).polygon(poly, fill=255)
    if feather > 0:
        mask = mask.filter(ImageFilter.GaussianBlur(feather))

    # Multiply source alpha by polygon mask
    part_full = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    src_a = src.getchannel("A")
    combined_a = Image.new("L", (w, h), 0)
    sa_bytes = src_a.tobytes()
    m_bytes = mask.tobytes()
    ca_bytes = bytearray(len(sa_bytes))
    for i in range(len(sa_bytes)):
        ca_bytes[i] = (sa_bytes[i] * m_bytes[i]) // 255
    combined_a = Image.frombytes("L", (w, h), bytes(ca_bytes))

    rgb = src.convert("RGB")
    if darken != 1.0:
        rgb = ImageEnhance.Brightness(rgb).enhance(darken)
    part_full = Image.merge("RGBA", (*rgb.split(), combined_a))

    bbox = part_full.getbbox()
    if not bbox:
        raise RuntimeError("Empty polygon extraction!")
    x0 = max(0, bbox[0] - pad)
    y0 = max(0, bbox[1] - pad)
    x1 = min(w, bbox[2] + pad)
    y1 = min(h, bbox[3] + pad)

    cropped = part_full.crop((x0, y0, x1, y1))
    cw, ch = cropped.size
    px_local = pivot_src[0] - x0
    py_local = pivot_src[1] - y0

    meta = {
        "w": cw,
        "h": ch,
        "srcX": x0,
        "srcY": y0,
        "pivotSrc": [pivot_src[0], pivot_src[1]],
        "pivotLocal": [px_local, py_local],
    }
    return cropped, meta


def main() -> None:
    src = mute_pink_nose(Image.open(SRC_PATH).convert("RGBA"))
    parts_meta: dict[str, dict] = {"sourceSize": [src.width, src.height]}

    # 1. TORSO (hunched dark shaggy shoulders, back, chest, belly fur overhanging leg sockets)
    torso_poly = [
        (215, 365), (212, 162), (288, 102), (508, 76), (696, 98),
        (778, 168), (788, 286), (758, 368), (692, 378), (618, 376),
        (536, 376), (452, 372), (372, 376), (294, 382),
    ]
    torso_img, parts_meta["torso"] = extract_polygon_part(
        src, torso_poly, feather=6.5, pivot_src=(480, 260)
    )
    torso_img.save(os.path.join(OUT_DIR, "torso.png"))

    # 2. HEAD (sculpted frosted silver ruff, ears, glowing eye, upper snout — excludes lower jaw below mouth line)
    head_poly = [
        (70, 326), (74, 212), (96, 124), (176, 118), (274, 152),
        (338, 240), (344, 344), (274, 388), (204, 388), (176, 346),
        (166, 324), (124, 332),
    ]
    head_img, parts_meta["head"] = extract_polygon_part(
        src, head_poly, feather=5.0, pivot_src=(256, 264)
    )
    # Paint dark mouth-interior cavity tucked behind the upper fangs so opening jaw reveals dark throat!
    mouth_bg = Image.new("RGBA", head_img.size, (0, 0, 0, 0))
    hx0 = parts_meta["head"]["srcX"]
    hy0 = parts_meta["head"]["srcY"]
    ImageDraw.Draw(mouth_bg).ellipse(
        [124 - hx0, 322 - hy0, 168 - hx0, 344 - hy0],
        fill=(22, 12, 16, 230),
    )
    mouth_bg = mouth_bg.filter(ImageFilter.GaussianBlur(2.0))
    head_final = Image.alpha_composite(mouth_bg, head_img)
    head_final.save(os.path.join(OUT_DIR, "head.png"))

    # 3. LOWER JAW (chin beard + lower fangs pivoting cleanly at mouth corner (168, 326))
    jaw_poly = [
        (100, 326), (172, 316), (192, 344), (182, 396), (118, 396), (98, 350)
    ]
    jaw_img, parts_meta["jaw"] = extract_polygon_part(
        src, jaw_poly, feather=3.0, pivot_src=(168, 326)
    )
    jaw_img.save(os.path.join(OUT_DIR, "jaw.png"))

    # 4. TAIL (2 overlapping bushy segments for silky S-curve wave!)
    tail_base_poly = [
        (734, 168), (804, 182), (878, 282), (866, 348), (796, 336), (734, 248)
    ]
    tb_img, parts_meta["tail_base"] = extract_polygon_part(
        src, tail_base_poly, feather=6.0, pivot_src=(756, 212)
    )
    tb_img.save(os.path.join(OUT_DIR, "tail_base.png"))

    tail_tip_poly = [
        (802, 276), (938, 286), (1002, 336), (994, 396), (864, 386), (794, 332)
    ]
    tt_img, parts_meta["tail_tip"] = extract_polygon_part(
        src, tail_tip_poly, feather=6.0, pivot_src=(834, 314)
    )
    tt_img.save(os.path.join(OUT_DIR, "tail_tip.png"))

    # 5. FRONT LEG (2 articulated segments from the crisp neutral standing front leg x=346..466!)
    # Upper front shoulder/arm: shoulder pivot (408, 326) -> elbow pivot (412, 412)
    f_upper_poly = [
        (356, 294), (464, 296), (466, 424), (366, 424)
    ]
    fu_img, parts_meta["leg_f_upper"] = extract_polygon_part(
        src, f_upper_poly, feather=6.0, pivot_src=(408, 326)
    )
    fu_img.save(os.path.join(OUT_DIR, "leg_f_upper.png"))

    # Lower front forearm + clawed paw: elbow pivot (412, 412) -> paw sole y=510
    f_lower_poly = [
        (366, 392), (458, 392), (456, 516), (344, 516), (344, 456)
    ]
    fl_img, parts_meta["leg_f_lower"] = extract_polygon_part(
        src, f_lower_poly, feather=5.0, pivot_src=(412, 412)
    )
    fl_img.save(os.path.join(OUT_DIR, "leg_f_lower.png"))

    # 6. HIND LEG (2 articulated segments from the crisp neutral standing hind leg x=686..836!)
    # Upper hind thigh/haunch: hip pivot (738, 326) -> hock/knee pivot (786, 416)
    b_upper_poly = [
        (676, 304), (794, 304), (824, 426), (714, 426), (674, 368)
    ]
    bu_img, parts_meta["leg_b_upper"] = extract_polygon_part(
        src, b_upper_poly, feather=6.0, pivot_src=(738, 326)
    )
    bu_img.save(os.path.join(OUT_DIR, "leg_b_upper.png"))

    # Lower hind shin + paw: hock pivot (786, 416) -> paw sole y=510
    b_lower_poly = [
        (742, 394), (830, 394), (834, 516), (722, 516), (724, 456)
    ]
    bl_img, parts_meta["leg_b_lower"] = extract_polygon_part(
        src, b_lower_poly, feather=5.0, pivot_src=(786, 416)
    )
    bl_img.save(os.path.join(OUT_DIR, "leg_b_lower.png"))

    # 7. FIERCE SWIPE CLAWED FOREPAW (extracted cleanly from cat_lunge.png for smooth Swipe attack!)
    lunge_src = Image.open(LUNGE_PATH).convert("RGBA")
    swipe_poly = [
        (268, 312), (552, 260), (618, 360), (508, 492), (312, 524), (274, 428)
    ]
    sp_img, parts_meta["swipe_paw"] = extract_polygon_part(
        lunge_src, swipe_poly, feather=6.0, pivot_src=(536, 318)
    )
    sp_img.save(os.path.join(OUT_DIR, "swipe_paw.png"))

    with open(os.path.join(OUT_DIR, "cat_rig_meta.json"), "w") as f:
        json.dump(parts_meta, f, indent=2)

    # Render an assembly verification sheet on dark midnight slate to verify zero seams!
    preview = Image.new("RGBA", (1024, 576), (18, 32, 46, 255))
    draw_order = [
        ("tail_tip", tt_img),
        ("tail_base", tb_img),
        ("leg_b_lower", bl_img),
        ("leg_b_upper", bu_img),
        ("leg_f_lower", fl_img),
        ("leg_f_upper", fu_img),
        ("torso", torso_img),
        ("jaw", jaw_img),
        ("head", head_final),
    ]
    for name, im in draw_order:
        m = parts_meta[name]
        preview.alpha_composite(im, (m["srcX"], m["srcY"]))
    preview.save(SCRATCH_PREVIEW)
    print("Saved 10 skeletal Cat parts + cat_rig_meta.json + assembly preview!")


if __name__ == "__main__":
    main()
