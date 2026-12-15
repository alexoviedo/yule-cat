#!/usr/bin/env python3
"""
Builds unbroken oil-painted anatomy textures specifically designed for continuous
GPU multi-bone vertex skinning (ZERO rigid cutout hinges / South Park seams!):
  - body_continuous.png : Unbroken torso + shoulders + haunches + full bushy tail (legs trimmed cleanly under belly fur)
  - leg_front_skin.png  : Full-length continuous oil-painted front leg (shoulder -> elbow -> forearm -> paw) normalized vertically
  - leg_hind_skin.png   : Full-length continuous oil-painted hind leg (haunch -> stifle -> hock -> paw) normalized vertically
  - claw_slash.png      : Sweeping painterly dry-brush frost/amber claw-arc VFX for Swipe strikes

Also preserves head.png & jaw.png in public/assets/cat_rig/.
"""

import os
import random
from PIL import Image, ImageDraw, ImageFilter

SRC_PATH = "/home/antigravity/last-stitch/public/assets/cat_prowl_a.png"
OUT_DIR = "/home/antigravity/last-stitch/public/assets/cat_rig"
SCRATCH_PREVIEW = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/a403ba9d-993b-4fca-b1c4-21920156875c/scratch/cat_skin_parts.png"
os.makedirs(OUT_DIR, exist_ok=True)


def mute_pink_nose(img: Image.Image) -> Image.Image:
    rgba = img.copy().convert("RGBA")
    px = rgba.load()
    for y in range(296, 330):
        for x in range(84, 114):
            r, g, b, a = px[x, y]
            if a > 30 and r > g + 35 and r > b + 20:
                px[x, y] = (int(r * 0.42 + g * 0.3), int(g * 0.65), int(b * 0.72), a)
    return rgba


def mask_and_crop(src: Image.Image, poly: list[tuple[int, int]], feather: float = 6.0, pad: int = 8) -> tuple[Image.Image, tuple[int, int]]:
    w, h = src.size
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).polygon(poly, fill=255)
    if feather > 0:
        mask = mask.filter(ImageFilter.GaussianBlur(feather))

    sa = src.getchannel("A").tobytes()
    mb = mask.tobytes()
    ca = bytes((sa[i] * mb[i]) // 255 for i in range(len(sa)))
    full = Image.merge("RGBA", (*src.convert("RGB").split(), Image.frombytes("L", (w, h), ca)))
    bbox = full.getbbox()
    x0 = max(0, bbox[0] - pad)
    y0 = max(0, bbox[1] - pad)
    x1 = min(w, bbox[2] + pad)
    y1 = min(h, bbox[3] + pad)
    return full.crop((x0, y0, x1, y1)), (x0, y0)


def main() -> None:
    src = mute_pink_nose(Image.open(SRC_PATH).convert("RGBA"))

    # 1. CONTINUOUS UNBROKEN BODY + FULL BUSHY TAIL (1024x576 cropped tightly around torso+tail!)
    # Excludes only the 4 dangling legs below the shaggy belly line (y ~ 372) and the head snout left of x=220.
    body_tail_poly = [
        (216, 366), (212, 162), (288, 96), (510, 72), (710, 96),
        (792, 168), (866, 266), (998, 294), (1006, 404), (860, 396),
        (778, 356), (702, 376), (602, 374), (470, 374), (356, 382), (274, 384)
    ]
    body_img, (bx0, by0) = mask_and_crop(src, body_tail_poly, feather=6.5, pad=6)
    body_img.save(os.path.join(OUT_DIR, "body_continuous.png"))
    print(f"body_continuous.png: size={body_img.size}, origin=({bx0}, {by0})")

    # 2. CONTINUOUS FULL-LENGTH FRONT LEG (shoulder y=292 down to paw sole y=512, aligned cleanly vertically!)
    # Cropped cleanly from the vertical neutral standing near front leg (x=344..468, y=288..514)
    front_leg_poly = [
        (360, 292), (464, 292), (466, 420), (454, 514), (344, 514), (344, 456), (366, 412)
    ]
    fleg_raw, (fx0, fy0) = mask_and_crop(src, front_leg_poly, feather=5.5, pad=4)
    # Feather top 26px of shoulder smoothly so it blends invisibly into the dark torso coat!
    fa = fleg_raw.getchannel("A")
    fpx = fa.load()
    fw, fh = fleg_raw.size
    for y in range(min(30, fh)):
        t = y / 30.0
        for x in range(fw):
            fpx[x, y] = int(fpx[x, y] * (t * t))
    fleg_raw.putalpha(fa)
    # Normalize into clean 180x260 canvas with shoulder center at (96, 26) and paw sole at y=252!
    fleg_norm = Image.new("RGBA", (180, 260), (0, 0, 0, 0))
    scale_f = 242.0 / fh
    fnw, fnh = int(fw * scale_f), int(fh * scale_f)
    fleg_norm.alpha_composite(fleg_raw.resize((fnw, fnh), Image.Resampling.LANCZOS), ((180 - fnw) // 2, 254 - fnh))
    fleg_norm.save(os.path.join(OUT_DIR, "leg_front_skin.png"))
    print(f"leg_front_skin.png: size={fleg_norm.size}")

    # 3. CONTINUOUS FULL-LENGTH HIND LEG (haunch y=300 down to paw sole y=512, normalized vertically!)
    hind_leg_poly = [
        (676, 304), (796, 304), (830, 412), (832, 514), (722, 514), (724, 454), (734, 408), (682, 370)
    ]
    hleg_raw, (hx0, hy0) = mask_and_crop(src, hind_leg_poly, feather=5.5, pad=4)
    ha = hleg_raw.getchannel("A")
    hpx = ha.load()
    hw, hh = hleg_raw.size
    for y in range(min(30, hh)):
        t = y / 30.0
        for x in range(hw):
            hpx[x, y] = int(hpx[x, y] * (t * t))
    hleg_raw.putalpha(ha)
    hleg_norm = Image.new("RGBA", (196, 260), (0, 0, 0, 0))
    scale_h = 242.0 / hh
    hnw, hnh = int(hw * scale_h), int(hh * scale_h)
    hleg_norm.alpha_composite(hleg_raw.resize((hnw, hnh), Image.Resampling.LANCZOS), ((196 - hnw) // 2, 254 - hnh))
    hleg_norm.save(os.path.join(OUT_DIR, "leg_hind_skin.png"))
    print(f"leg_hind_skin.png: size={hleg_norm.size}")

    # 4. PAINTERLY DRY-BRUSH CLAW SLASH ARC VFX (for Swipe strikes!)
    slash = Image.new("RGBA", (320, 320), (0, 0, 0, 0))
    sd = ImageDraw.Draw(slash)
    rng = random.Random(777)
    for claw_i, r_off in enumerate([-32, -10, 12, 34]):
        pts = []
        for s in range(28):
            t = s / 27.0
            ang = -1.25 + t * 2.15
            rad = 108 + r_off + math.sin(t * 3.14) * 18
            px = 185 - math.cos(ang) * rad
            py = 165 + math.sin(ang) * rad
            pts.append((px, py))
        # Glowing frost-white & amber-edged dry brush claw streak
        for k in range(len(pts) - 1):
            t = k / float(len(pts) - 1)
            thick = max(1, int(math.sin(t * 3.14159) * (10 if claw_i in (1, 2) else 7)))
            alpha = int(math.sin(t * 3.14159) * 235)
            col = (242, 248, 255, alpha) if claw_i % 2 == 0 else (255, 224, 134, alpha)
            sd.line([pts[k], pts[k + 1]], fill=col, width=thick)
    slash = slash.filter(ImageFilter.GaussianBlur(1.4))
    slash.save(os.path.join(OUT_DIR, "claw_slash.png"))

    # Preview composite
    prev = Image.new("RGBA", (1100, 420), (18, 30, 44, 255))
    b_thumb = body_img.resize((520, int(520 * body_img.height / body_img.width)), Image.Resampling.LANCZOS)
    prev.alpha_composite(b_thumb, (20, 40))
    prev.alpha_composite(fleg_norm, (565, 80))
    prev.alpha_composite(hleg_norm, (760, 80))
    prev.alpha_composite(slash.resize((160, 160), Image.Resampling.LANCZOS), (930, 120))
    prev.save(SCRATCH_PREVIEW)
    print("Saved unbroken GPU-skinning Cat textures + preview!")


import math
if __name__ == "__main__":
    main()
