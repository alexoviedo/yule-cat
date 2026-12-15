#!/usr/bin/env python3
"""
High-craft asset processing pipeline for Last Stitch.
- Extracts soft anti-aliased alpha mattes with chroma spill suppression (zero halos)
  from #FF00FF (magenta) and #00FF00 (green) oil-painted plates.
- Detects, crops, and foot-baseline-aligns Sigga's 4 run frames and 4 action poses.
- Generates mirror-blended seamless panoramic tiles for sky, mountains, midground, and snow road.
- Saves optimized RGBA PNGs into public/assets/.
"""

import os
import glob
from PIL import Image, ImageFilter, ImageEnhance, ImageOps, ImageDraw

BRAIN_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/a403ba9d-993b-4fca-b1c4-21920156875c"
OUT_DIR = "/home/antigravity/last-stitch/public/assets"
os.makedirs(OUT_DIR, exist_ok=True)


def find_latest(prefix: str) -> str:
    matches = sorted(glob.glob(os.path.join(BRAIN_DIR, f"{prefix}_*.jpg")))
    if not matches:
        matches = sorted(glob.glob(os.path.join(BRAIN_DIR, f"{prefix}_*.png")))
    if not matches:
        raise FileNotFoundError(f"Could not find generated image with prefix {prefix}")
    return matches[-1]


def chroma_key_magenta(img: Image.Image, lo: int = 24, hi: int = 104, keep_warm_pink: bool = False) -> Image.Image:
    """Removes #FF00FF magenta background while preserving wispy fur, needles, and cool slate tones."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    src = rgba.tobytes()
    out = bytearray(len(src))

    span = float(max(1, hi - lo))
    for i in range(0, len(src), 4):
        r = src[i]
        g = src[i + 1]
        b = src[i + 2]

        min_rb = r if r < b else b
        excess = min_rb - g
        rb_diff = abs(r - b)
        if keep_warm_pink and r > b + 40:
            excess -= (r - b) // 2

        if excess >= hi and rb_diff < 105:
            out[i] = 0
            out[i + 1] = 0
            out[i + 2] = 0
            out[i + 3] = 0
        elif excess > lo and rb_diff < 120:
            t = (excess - lo) / span
            if t > 1.0:
                t = 1.0
            alpha_f = 1.0 - (t * t * (3.0 - 2.0 * t))
            alpha = int(alpha_f * 255.0)
            # Cleanly remove any magenta/lavender cast on translucent snow & fur edges
            nr = min(r, g)
            nb = min(b, g + 14)
            out[i] = nr
            out[i + 1] = g
            out[i + 2] = nb
            out[i + 3] = alpha
        else:
            if excess > 10 and rb_diff < 85:
                nr = min(r, g + 4)
                nb = min(b, g + 18)
                out[i] = nr
                out[i + 1] = g
                out[i + 2] = nb
            else:
                out[i] = r
                out[i + 1] = g
                out[i + 2] = b
            out[i + 3] = 255

    return Image.frombytes("RGBA", (w, h), bytes(out))


def chroma_key_green(img: Image.Image, lo: int = 24, hi: int = 96) -> Image.Image:
    """Removes #00FF00 green background cleanly while preserving crimson red, skin tones, and white pompom."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    src = rgba.tobytes()
    out = bytearray(len(src))

    span = float(max(1, hi - lo))
    for i in range(0, len(src), 4):
        r = src[i]
        g = src[i + 1]
        b = src[i + 2]

        max_rb = r if r > b else b
        excess = g - max_rb

        if excess >= hi:
            out[i] = 0
            out[i + 1] = 0
            out[i + 2] = 0
            out[i + 3] = 0
        elif excess > lo:
            t = (excess - lo) / span
            if t > 1.0:
                t = 1.0
            alpha_f = 1.0 - (t * t * (3.0 - 2.0 * t))
            alpha = int(alpha_f * 255.0)
            ng = min(g, max_rb)
            out[i] = r
            out[i + 1] = ng
            out[i + 2] = b
            out[i + 3] = alpha
        else:
            ng = min(g, max_rb + 4) if excess > 6 else g
            out[i] = r
            out[i + 1] = ng
            out[i + 2] = b
            out[i + 3] = 255

    return Image.frombytes("RGBA", (w, h), bytes(out))


def make_seamless_offset_tile(img: Image.Image, out_w: int, out_h: int) -> Image.Image:
    """
    Creates a 100% seamless horizontally tiling panorama WITHOUT mirror-symmetry Rorschach seams!
    Crops an overlapping strip from the left edge and smoothly alpha-crossfades it across the right edge.
    """
    overlap = int(out_w * 0.24)
    src = img.resize((out_w + overlap, out_h), Image.Resampling.LANCZOS).convert("RGBA")
    main = src.crop((0, 0, out_w, out_h))
    seam_patch = src.crop((out_w, 0, out_w + overlap, out_h))

    # Build smooth left-to-right fade mask (255 on far left -> 0 at x=overlap)
    grad = Image.new("L", (overlap, out_h))
    gpx = grad.load()
    for x in range(overlap):
        t = x / float(max(1, overlap - 1))
        # Smoothstep falloff from 1 -> 0
        a = int((1.0 - (t * t * (3.0 - 2.0 * t))) * 255)
        for y in range(out_h):
            gpx[x, y] = a

    # Blend seam_patch over the left edge of main so x=0 matches x=out_w seamlessly!
    blended_left = Image.composite(seam_patch, main.crop((0, 0, overlap, out_h)), grad)
    main.paste(blended_left, (0, 0))
    return main.convert(img.mode)


def feather_bottom_edge(img: Image.Image, feather_ratio: float = 0.14) -> Image.Image:
    """Softly feathers the bottom border of a sprite so it dissolves into snow mist rather than hard-clipping."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    band = max(4, int(h * feather_ratio))
    alpha = rgba.getchannel("A")
    apx = alpha.load()
    for y in range(h - band, h):
        t = (h - 1 - y) / float(max(1, band - 1))
        factor = t * t * (3.0 - 2.0 * t)
        for x in range(w):
            apx[x, y] = int(apx[x, y] * factor)
    rgba.putalpha(alpha)
    return rgba


def extract_horizontal_sprites(sheet_rgba: Image.Image, expected_count: int = 4) -> list[Image.Image]:
    """
    2D connected-component extraction on downsampled alpha mask so poses whose
    bounding boxes overlap horizontally (e.g. jump hand above slide hand) are
    separated with 100% pixel-perfect isolation!
    """
    w, h = sheet_rgba.size
    ds = 2
    sw, sh = w // ds, h // ds
    small_a = sheet_rgba.getchannel("A").resize((sw, sh), Image.Resampling.NEAREST)
    # Dilate 1px so tiny disconnected whiskers/yarn attach to their character
    small_a = small_a.filter(ImageFilter.MaxFilter(3))
    apx = small_a.load()

    visited = bytearray(sw * sh)
    components: list[tuple[int, int, int, int, int, list[int]]] = []

    for y in range(sh):
        row_off = y * sw
        for x in range(sw):
            idx = row_off + x
            if visited[idx] or apx[x, y] <= 36:
                continue
            # BFS flood fill
            queue = [idx]
            visited[idx] = 1
            head = 0
            min_x = max_x = x
            min_y = max_y = y
            sum_x = 0
            while head < len(queue):
                cur = queue[head]
                head += 1
                cy, cx = divmod(cur, sw)
                sum_x += cx
                if cx < min_x: min_x = cx
                if cx > max_x: max_x = cx
                if cy < min_y: min_y = cy
                if cy > max_y: max_y = cy
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < sw and 0 <= ny < sh:
                        nidx = ny * sw + nx
                        if not visited[nidx] and apx[nx, ny] > 36:
                            visited[nidx] = 1
                            queue.append(nidx)
            if len(queue) > 220:
                components.append((len(queue), sum_x // len(queue), min_x, min_y, max_x, max_y, queue))

    # Keep the expected_count largest character bodies and sort left-to-right by X centroid
    components.sort(key=lambda c: c[0], reverse=True)
    main_comps = sorted(components[:expected_count], key=lambda c: c[1])

    frames: list[Image.Image] = []
    for _, _, min_x, min_y, max_x, max_y, pixels in main_comps:
        # Build isolated mask for ONLY this connected character!
        comp_mask_small = Image.new("L", (sw, sh), 0)
        cmpx = comp_mask_small.load()
        for p in pixels:
            cy, cx = divmod(p, sw)
            cmpx[cx, cy] = 255
        comp_mask_small = comp_mask_small.filter(ImageFilter.MaxFilter(3))
        comp_mask_full = comp_mask_small.resize((w, h), Image.Resampling.NEAREST)

        x0 = max(0, min_x * ds - 4)
        y0 = max(0, min_y * ds - 4)
        x1 = min(w, (max_x + 1) * ds + 4)
        y1 = min(h, (max_y + 1) * ds + 4)

        sub_img = sheet_rgba.crop((x0, y0, x1, y1))
        sub_mask = comp_mask_full.crop((x0, y0, x1, y1))
        isolated = Image.new("RGBA", sub_img.size, (0, 0, 0, 0))
        isolated.paste(sub_img, (0, 0), sub_mask)
        bbox = isolated.getbbox()
        if bbox:
            isolated = isolated.crop(bbox)
        frames.append(isolated)

    return frames


def normalize_frame(frame: Image.Image, size: int = 384, pad_bottom: int = 24, max_h_ratio: float = 0.84) -> Image.Image:
    """Places a cropped sprite into a uniform square aligned cleanly to the boot ground baseline."""
    fw, fh = frame.size
    max_h = int(size * max_h_ratio)
    max_w = int(size * 0.88)
    scale = min(max_w / max(1, fw), max_h / max(1, fh))
    nw = max(1, int(round(fw * scale)))
    nh = max(1, int(round(fh * scale)))
    resized = frame.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    px = (size - nw) // 2
    py = size - pad_bottom - nh
    canvas.paste(resized, (px, max(4, py)), resized)
    return canvas


def build_kitbashed_props(farmhouse_rgba: Image.Image, midground_rgba: Image.Image) -> None:
    """
    Samples real oil-painted weathered timber planks and snow crust directly from
    farmhouse_raw and valley_midground_raw so road obstacles match the hero art seamlessly!
    """
    fw, fh = farmhouse_rgba.size
    # Sample weathered dark timber patch from right wall of farmhouse
    timber_patch = farmhouse_rgba.crop((int(fw * 0.65), int(fh * 0.56), int(fw * 0.78), int(fh * 0.75))).convert("RGBA")
    # Sample painterly snow crust from farmhouse roof
    snow_patch = farmhouse_rgba.crop((int(fw * 0.36), int(fh * 0.28), int(fw * 0.62), int(fh * 0.44))).convert("RGBA")

    def tile_patch(patch: Image.Image, w: int, h: int) -> Image.Image:
        out = Image.new("RGBA", (w, h))
        pw, ph = patch.size
        for y in range(0, h, ph):
            for x in range(0, w, pw):
                out.paste(patch, (x, y))
        return out

    # 1. Weathered Snowy Timber Fence (320x220)
    fence = Image.new("RGBA", (320, 220), (0, 0, 0, 0))
    t_fill = tile_patch(timber_patch, 320, 220)
    s_fill = tile_patch(snow_patch, 320, 220)
    mask = Image.new("L", (320, 220), 0)
    d = ImageDraw.Draw(mask)
    for px in (44, 152, 260):
        d.polygon([(px - 14, 212), (px - 11, 56), (px + 13, 52), (px + 16, 212)], fill=255)
    d.polygon([(14, 88), (308, 82), (308, 112), (14, 118)], fill=255)
    d.polygon([(16, 148), (306, 150), (306, 176), (16, 174)], fill=255)
    fence.paste(t_fill, (0, 0), mask)
    # Snow caps on top rail & posts
    smask = Image.new("L", (320, 220), 0)
    sd = ImageDraw.Draw(smask)
    sd.rounded_rectangle([14, 72, 308, 94], radius=10, fill=230)
    for px in (44, 152, 260):
        sd.ellipse([px - 18, 42, px + 18, 66], fill=245)
    smask = smask.filter(ImageFilter.GaussianBlur(1.5))
    fence.paste(s_fill, (0, 0), smask)
    fence.save(os.path.join(OUT_DIR, "prop_fence.png"))

    # 2. Grounded Timber Barn-Eave Archway with Painted Icicles (384x320 — posts reach into the snow!)
    eaves = Image.new("RGBA", (384, 320), (0, 0, 0, 0))
    t_e = tile_patch(timber_patch, 384, 320)
    s_e = tile_patch(snow_patch, 384, 320)
    emask = Image.new("L", (384, 320), 0)
    ed = ImageDraw.Draw(emask)
    # Heavy overhead beam + sturdy weathered timber side support posts grounded in the snow!
    ed.polygon([(10, 22), (374, 16), (378, 86), (6, 90)], fill=255)
    ed.polygon([(14, 80), (46, 80), (48, 314), (10, 314)], fill=255)
    ed.polygon([(338, 78), (370, 78), (374, 314), (336, 314)], fill=255)
    # Diagonal timber knee braces
    ed.polygon([(40, 86), (82, 86), (40, 128)], fill=255)
    ed.polygon([(344, 84), (302, 84), (344, 126)], fill=255)
    eaves.paste(t_e, (0, 0), emask)
    # Thick snow drift atop beam + icicles hanging down in the slide gap
    imask = Image.new("L", (384, 320), 0)
    idraw = ImageDraw.Draw(imask)
    idraw.polygon([(6, 18), (376, 10), (378, 48), (190, 54), (6, 46)], fill=245)
    # Snow piles banking at the base of the timber posts
    idraw.ellipse([0, 286, 68, 320], fill=235)
    idraw.ellipse([316, 286, 384, 320], fill=235)
    icicles = [
        (68, 74), (102, 96), (138, 82), (176, 104),
        (212, 92), (248, 106), (284, 84), (316, 76)
    ]
    for ix, ilen in icicles:
        idraw.polygon([(ix - 8, 82), (ix + 8, 82), (ix + 1, 82 + ilen)], fill=235)
    imask = imask.filter(ImageFilter.GaussianBlur(1.0))
    eaves.paste(ImageEnhance.Brightness(s_e).enhance(1.18), (0, 0), imask)
    eaves.save(os.path.join(OUT_DIR, "prop_eaves.png"))

    # 3. Snowy Icelandic Turf Shed Roof (440x240) — climbable with Mittens
    roof = Image.new("RGBA", (440, 240), (0, 0, 0, 0))
    t_r = tile_patch(timber_patch, 440, 240)
    s_r = tile_patch(snow_patch, 440, 240)
    rmask = Image.new("L", (440, 240), 0)
    rd = ImageDraw.Draw(rmask)
    rd.polygon([(26, 76), (414, 72), (422, 232), (18, 232)], fill=255)
    roof.paste(t_r, (0, 0), rmask)
    rsmask = Image.new("L", (440, 240), 0)
    rsd = ImageDraw.Draw(rsmask)
    rsd.polygon([(8, 82), (48, 40), (392, 38), (432, 82), (414, 96), (22, 98)], fill=250)
    rsmask = rsmask.filter(ImageFilter.GaussianBlur(1.4))
    roof.paste(s_r, (0, 0), rsmask)
    cd = ImageDraw.Draw(roof)
    for cy in (108, 146, 184):
        cd.rounded_rectangle([20, cy, 56, cy + 12], radius=4, fill=(212, 162, 78, 235))
    roof.save(os.path.join(OUT_DIR, "prop_roof.png"))

    # 4. Heavy Weathered Barn Gate Door with grounded frame posts (256x320)
    door = Image.new("RGBA", (256, 320), (0, 0, 0, 0))
    t_d = tile_patch(timber_patch, 256, 320)
    s_d = tile_patch(snow_patch, 256, 320)
    dmask = Image.new("L", (256, 320), 0)
    dd = ImageDraw.Draw(dmask)
    dd.rounded_rectangle([42, 32, 214, 310], radius=6, fill=255)
    door.paste(ImageEnhance.Brightness(t_d).enhance(1.12), (0, 0), dmask)
    dr = ImageDraw.Draw(door)
    dr.line([(50, 44), (206, 298)], fill=(38, 28, 22, 225), width=16)
    dr.line([(206, 44), (50, 298)], fill=(38, 28, 22, 225), width=16)
    dr.rectangle([42, 76, 98, 92], fill=(20, 22, 26, 240))
    dr.rectangle([42, 236, 98, 252], fill=(20, 22, 26, 240))
    dr.ellipse([176, 162, 198, 184], fill=(242, 192, 82, 255))
    ds_mask = Image.new("L", (256, 320), 0)
    dsd = ImageDraw.Draw(ds_mask)
    dsd.rounded_rectangle([36, 20, 220, 46], radius=10, fill=240)
    dsd.ellipse([24, 292, 232, 320], fill=220)
    door.paste(s_d, (0, 0), ds_mask.filter(ImageFilter.GaussianBlur(1.4)))
    door.save(os.path.join(OUT_DIR, "prop_door.png"))

    # 5. Seamless non-mirrored oil-painted snow road texture sampled straight from valley_midground_raw!
    mw, mh = midground_rgba.size
    snow_strip = midground_rgba.crop((0, int(mh * 0.68), mw, mh)).convert("RGB")
    snow_seamless = make_seamless_offset_tile(snow_strip, 1400, 384)
    snow_seamless.save(os.path.join(OUT_DIR, "snow_ground.jpg"), quality=92)


def main() -> None:
    print("Processing Last Stitch oil-painted assets...")

    # 1. Yule Cat plates (magenta chroma key + spill suppression + soft lower feather on lunge)
    for name, out_name, size, do_feather in [
        ("cat_prowl_raw", "cat_prowl_a.png", (1024, 576), False),
        ("cat_prowl_stride_raw", "cat_prowl_b.png", (1024, 576), False),
        ("cat_lunge_raw", "cat_lunge.png", (1024, 576), True),
        ("cat_charge_raw", "cat_charge.png", (896, 672), True),
    ]:
        src = Image.open(find_latest(name))
        matted = chroma_key_magenta(src, lo=24, hi=104, keep_warm_pink=False)
        resized = matted.resize(size, Image.Resampling.LANCZOS)
        if do_feather:
            resized = feather_bottom_edge(resized, 0.14)
        resized.save(os.path.join(OUT_DIR, out_name))
        print(f"  saved {out_name}")

    # 2. Farmhouse & Midnight Church
    farm_src = Image.open(find_latest("farmhouse_raw"))
    farm_matted = chroma_key_magenta(farm_src, lo=24, hi=104)
    farm_matted.resize((896, 672), Image.Resampling.LANCZOS).save(os.path.join(OUT_DIR, "farmhouse.png"))
    print("  saved farmhouse.png")

    church_src = Image.open(find_latest("church_raw"))
    church_matted = chroma_key_magenta(church_src, lo=24, hi=104)
    church_matted.resize((672, 896), Image.Resampling.LANCZOS).save(os.path.join(OUT_DIR, "church.png"))
    print("  saved church.png")

    # 3. Farmhouse Kitchen Hub
    hub_src = Image.open(find_latest("hub_kitchen_raw")).convert("RGB")
    hub_src.resize((1280, 720), Image.Resampling.LANCZOS).save(os.path.join(OUT_DIR, "hub_kitchen.jpg"), quality=92)
    print("  saved hub_kitchen.jpg")

    # 4. Seamless NON-MIRRORED Panoramic Parallax Layers (zero Rorschach symmetry!)
    sky_src = Image.open(find_latest("valley_sky_raw")).convert("RGB")
    make_seamless_offset_tile(sky_src, 1408, 640).save(os.path.join(OUT_DIR, "valley_sky.jpg"), quality=92)
    print("  saved valley_sky.jpg")

    mtn_src = Image.open(find_latest("valley_mountains_raw"))
    mtn_matted = chroma_key_magenta(mtn_src, lo=24, hi=104)
    make_seamless_offset_tile(mtn_matted, 1600, 576).save(os.path.join(OUT_DIR, "valley_mountains.png"))
    print("  saved valley_mountains.png")

    mid_src = Image.open(find_latest("valley_midground_raw"))
    mid_matted = chroma_key_magenta(mid_src, lo=24, hi=104)
    make_seamless_offset_tile(mid_matted, 1600, 576).save(os.path.join(OUT_DIR, "valley_midground.png"))
    print("  saved valley_midground.png")

    # 5. Sigga Run Cycle & Action Poses
    run_src = Image.open(find_latest("sigga_run_sheet_raw"))
    run_matted = chroma_key_green(run_src, lo=24, hi=96)
    run_frames = extract_horizontal_sprites(run_matted, 4)
    for idx, f in enumerate(run_frames):
        norm = normalize_frame(f, size=384, pad_bottom=22, max_h_ratio=0.82)
        norm.save(os.path.join(OUT_DIR, f"sigga_run_{idx}.png"))
        print(f"  saved sigga_run_{idx}.png")

    act_src = Image.open(find_latest("sigga_actions_sheet_raw"))
    act_matted = chroma_key_green(act_src, lo=24, hi=96)
    act_frames = extract_horizontal_sprites(act_matted, 4)
    act_names = ["sigga_jump.png", "sigga_slide.png", "sigga_brace.png", "sigga_knit.png"]
    for idx, (f, out_n) in enumerate(zip(act_frames, act_names)):
        h_ratio = 0.64 if idx in (1, 2) else 0.84
        pad_b = 14 if idx == 1 else 22
        norm = normalize_frame(f, size=384, pad_bottom=pad_b, max_h_ratio=h_ratio)
        norm.save(os.path.join(OUT_DIR, out_n))
        print(f"  saved {out_n}")

    # 6. Waiting & Saved Child sprites
    base_child = normalize_frame(act_frames[3], size=384, pad_bottom=22, max_h_ratio=0.76)
    cw, ch = base_child.size
    child_clean = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    child_clean.paste(base_child.crop((0, 0, int(cw * 0.66), ch)), (int(cw * 0.16), 0))
    child_clean = ImageOps.mirror(child_clean)

    _, _, _, a_ch = child_clean.split()
    gray_rgb = ImageOps.grayscale(child_clean.convert("RGB"))
    wait_r = Image.eval(gray_rgb, lambda v: int(v * 0.72))
    wait_g = Image.eval(gray_rgb, lambda v: int(v * 0.84))
    wait_b = Image.eval(gray_rgb, lambda v: min(255, int(v * 0.98)))
    Image.merge("RGBA", (wait_r, wait_g, wait_b, a_ch)).save(os.path.join(OUT_DIR, "child_waiting.png"))

    saved_rgb = ImageEnhance.Color(child_clean.convert("RGB")).enhance(1.25)
    saved_rgb = ImageEnhance.Brightness(saved_rgb).enhance(1.08)
    Image.merge("RGBA", (*saved_rgb.split(), a_ch)).save(os.path.join(OUT_DIR, "child_saved.png"))
    print("  saved child_waiting.png & child_saved.png")

    build_kitbashed_props(farm_matted, mid_matted)
    print("  saved prop_fence.png, prop_eaves.png, prop_roof.png, prop_door.png, snow_ground.jpg")
    print("All assets processed successfully!")


if __name__ == "__main__":
    main()
