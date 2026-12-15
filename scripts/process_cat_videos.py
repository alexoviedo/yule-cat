#!/usr/bin/env python3
"""
Video / GIF -> Three.js Sprite Atlas processor for Last Stitch's Yule Cat.

Processes all 4 Yule Cat animation clips (gallop, stalk, attack, charge) from
zipped/standalone GIFs or MP4s using pure Pillow + stdlib (zero numpy):
  - Adaptive corner green-screen sampling + smoothstep chroma-key + dark-fur despill
  - Connected-component mask pruning to eliminate stray background specks
  - Seamless stride-loop detection & cross-clip scale/groundline registration
  - Packs all 4 clips into WebGL1-safe RGBA sprite atlases (<= 2048x2048)
  - Extracts per-frame glowing amber eye anchors (single for side clips, dual L/R for charge)
  - Exports src/art/catVideoMeta.ts + public/assets/cat_video/cat_clips_meta.json + QA sheets
"""

import argparse
import io
import json
import os
import zipfile
from collections import deque
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageFilter, ImageSequence

try:
    import av  # type: ignore
except ImportError:
    av = None

REPO_ROOT = Path("/home/antigravity/last-stitch")
ATLAS_OUT_DIR = REPO_ROOT / "public" / "assets" / "cat_video"
TS_META_OUT = REPO_ROOT / "src" / "art" / "catVideoMeta.ts"
SCRATCH_QA_DIR = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/"
    "jetski_remote_agents_3p_devbox/a403ba9d-993b-4fca-b1c4-21920156875c/"
    "scratch/veo_clips"
)

DEFAULT_SOURCES = {
    "gallop": "/home/antigravity/upload/122b15af-abc0-4c45-860b-1b78144472f1/Gemini_Generated_Gif_y7obdxy7obdxy7ob.zip",
    "stalk": "/home/antigravity/upload/0184a127-2f98-4eaa-9d67-c98d34172780/Gemini_Generated_Gif_cat_stalk.zip",
    "attack": "/home/antigravity/upload/0184a127-2f98-4eaa-9d67-c98d34172780/Gemini_Generated_Gif_cat_attack.zip",
    "charge": "/home/antigravity/upload/0184a127-2f98-4eaa-9d67-c98d34172780/Gemini_Generated_Gif_cat_charge.zip",
}


def load_frames_from_source(src_path: Path) -> List[Image.Image]:
    """Loads full RGB frames from .zip (containing .gif/.mp4), .gif, or .mp4."""
    suffix = src_path.suffix.lower()

    if suffix == ".zip":
        with zipfile.ZipFile(src_path, "r") as zf:
            candidates = [
                info
                for info in zf.infolist()
                if not info.is_dir()
                and not info.filename.startswith("__MACOSX")
                and not os.path.basename(info.filename).startswith("._")
                and info.filename.lower().endswith((".gif", ".mp4", ".webm", ".mov"))
            ]
            if not candidates:
                raise FileNotFoundError(f"No GIF or video entry found inside {src_path}")
            entry = max(candidates, key=lambda c: c.file_size)
            raw_bytes = zf.read(entry.filename)
            inner_ext = Path(entry.filename).suffix.lower()
            print(f"Extracted {entry.filename} ({len(raw_bytes)} bytes) from {src_path.name}")
            if inner_ext == ".gif":
                return _decode_gif_bytes(raw_bytes)
            return _decode_video_bytes(raw_bytes)

    if suffix == ".gif":
        return _decode_gif_bytes(src_path.read_bytes())

    return _decode_video_file(src_path)


def _decode_gif_bytes(raw_bytes: bytes) -> List[Image.Image]:
    im = Image.open(io.BytesIO(raw_bytes))
    frames: List[Image.Image] = []
    for frame in ImageSequence.Iterator(im):
        frames.append(frame.convert("RGBA").convert("RGB"))
    return frames


def _decode_video_file(path: Path) -> List[Image.Image]:
    if av is None:
        raise RuntimeError("PyAV ('av') is not installed to decode MP4/WebM files.")
    frames: List[Image.Image] = []
    with av.open(str(path)) as container:
        for frame in container.decode(video=0):
            frames.append(frame.to_image().convert("RGB"))
    return frames


def _decode_video_bytes(raw_bytes: bytes) -> List[Image.Image]:
    if av is None:
        raise RuntimeError("PyAV ('av') is not installed to decode MP4/WebM files.")
    frames: List[Image.Image] = []
    with av.open(io.BytesIO(raw_bytes)) as container:
        for frame in container.decode(video=0):
            frames.append(frame.to_image().convert("RGB"))
    return frames


def sample_corner_green(img: Image.Image) -> Tuple[int, int, int]:
    w, h = img.size
    rs = gs = bs = cnt = 0
    for cx, cy in [(4, 4), (w - 12, 4), (4, h - 12), (w - 12, h - 12)]:
        for y in range(cy, cy + 8):
            for x in range(cx, cx + 8):
                r, g, b = img.getpixel((x, y))
                if g > max(r, b) + 30:
                    rs += r
                    gs += g
                    bs += b
                    cnt += 1
    if cnt == 0:
        return (12, 246, 22)
    return (rs // cnt, gs // cnt, bs // cnt)


def chroma_key_green_gif(img: Image.Image) -> Image.Image:
    """
    Removes bright chroma-key green background with smoothstep matte edges,
    cool dark-fur edge decontamination (zero neon green halos on midnight-blue valley),
    and 2D connected-component speck pruning.
    """
    bg_r, bg_g, bg_b = sample_corner_green(img)
    rgb = img.convert("RGB")
    w, h = rgb.size
    src = rgb.tobytes()
    out = bytearray(w * h * 4)

    lo = 14.0
    hi = 70.0
    span = hi - lo

    for p in range(w * h):
        si = p * 3
        oi = p * 4
        r = src[si]
        g = src[si + 1]
        b = src[si + 2]

        max_rb = r if r > b else b
        excess = g - max_rb

        if excess >= hi or (abs(r - bg_r) < 32 and abs(g - bg_g) < 28 and abs(b - bg_b) < 32):
            out[oi] = 0
            out[oi + 1] = 0
            out[oi + 2] = 0
            out[oi + 3] = 0
        elif excess > lo:
            t = (excess - lo) / span
            if t > 1.0:
                t = 1.0
            alpha_f = 1.0 - (t * t * (3.0 - 2.0 * t))
            alpha = int(alpha_f * 255.0)
            ng = max_rb if g > max_rb else g
            dr = int(r * 0.78)
            dg = int(ng * 0.80)
            db = int(min(255, b * 0.94))
            edge_w = 1.0 - alpha_f
            out[oi] = int(r * alpha_f + dr * edge_w)
            out[oi + 1] = int(ng * alpha_f + dg * edge_w)
            out[oi + 2] = int(b * alpha_f + db * edge_w)
            out[oi + 3] = alpha
        else:
            ng = min(g, max_rb + 2) if excess > 5 else g
            out[oi] = r
            out[oi + 1] = ng
            out[oi + 2] = b
            out[oi + 3] = 255

    keyed = Image.frombytes("RGBA", (w, h), bytes(out))
    return _keep_main_component(keyed)


def _keep_main_component(rgba: Image.Image) -> Image.Image:
    """Keeps the main Cat connected component (+ whiskers via 2x dilation) and clears stray specks."""
    w, h = rgba.size
    ds = 2
    sw, sh = w // ds, h // ds
    small_a = rgba.getchannel("A").resize((sw, sh), Image.Resampling.NEAREST)
    dilated = small_a.filter(ImageFilter.MaxFilter(5))
    apx = dilated.load()

    visited = bytearray(sw * sh)
    best_pixels: List[int] = []

    for y in range(sh):
        for x in range(sw):
            idx = y * sw + x
            if visited[idx] or apx[x, y] <= 12:
                continue
            q = deque([idx])
            visited[idx] = 1
            comp: List[int] = []
            while q:
                cur = q.popleft()
                comp.append(cur)
                cx = cur % sw
                cy = cur // sw
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < sw and 0 <= ny < sh:
                        nidx = ny * sw + nx
                        if not visited[nidx] and apx[nx, ny] > 12:
                            visited[nidx] = 1
                            q.append(nidx)
            if len(comp) > len(best_pixels):
                best_pixels = comp

    if not best_pixels:
        return rgba

    keep_small = Image.new("L", (sw, sh), 0)
    kpx = keep_small.load()
    for idx in best_pixels:
        kpx[idx % sw, idx // sw] = 255

    keep_full = keep_small.filter(ImageFilter.MaxFilter(3)).resize((w, h), Image.Resampling.NEAREST)
    r_ch, g_ch, b_ch, a_ch = rgba.split()
    a_bytes = bytearray(a_ch.tobytes())
    k_bytes = keep_full.tobytes()
    for i in range(len(a_bytes)):
        if k_bytes[i] == 0:
            a_bytes[i] = 0
    cleaned_a = Image.frombytes("L", (w, h), bytes(a_bytes))
    return Image.merge("RGBA", (r_ch, g_ch, b_ch, cleaned_a))


def detect_side_eye_and_bounds(
    rgba: Image.Image,
    head_left_frac: float = 0.42,
) -> Tuple[Tuple[int, int, int, int], float, float]:
    w, h = rgba.size
    px = rgba.tobytes()
    minx, miny, maxx, maxy = w, h, 0, 0
    eye_xs = eye_ys = eye_ws = 0.0

    for y in range(h):
        row_off = y * w * 4
        for x in range(w):
            o = row_off + x * 4
            a = px[o + 3]
            if a < 40:
                continue
            if x < minx:
                minx = x
            if x > maxx:
                maxx = x
            if y < miny:
                miny = y
            if y > maxy:
                maxy = y
            r, g, b = px[o], px[o + 1], px[o + 2]
            if x < w * head_left_frac and r > 165 and g > 90 and b < 90 and (r - b) > 90:
                wt = float(r - b) * (a / 255.0)
                eye_xs += x * wt
                eye_ys += y * wt
                eye_ws += wt

    if maxx < minx:
        return (0, 0, w - 1, h - 1), w * 0.2, h * 0.45

    ex = eye_xs / eye_ws if eye_ws > 0 else minx + (maxx - minx) * 0.12
    ey = eye_ys / eye_ws if eye_ws > 0 else miny + (maxy - miny) * 0.42
    return (minx, miny, maxx, maxy), ex, ey


def detect_dual_eyes_and_bounds(
    rgba: Image.Image,
) -> Tuple[Tuple[int, int, int, int], float, float, float, float]:
    w, h = rgba.size
    px = rgba.tobytes()
    minx, miny, maxx, maxy = w, h, 0, 0
    lxs = lys = lws = 0.0
    rxs = rys = rws = 0.0

    for y in range(h):
        row_off = y * w * 4
        for x in range(w):
            o = row_off + x * 4
            a = px[o + 3]
            if a < 40:
                continue
            if x < minx:
                minx = x
            if x > maxx:
                maxx = x
            if y < miny:
                miny = y
            if y > maxy:
                maxy = y
            r, g, b = px[o], px[o + 1], px[o + 2]
            if 65 < y < 220 and r > 165 and g > 90 and b < 92 and (r - b) > 85:
                wt = float(r - b) * (a / 255.0)
                if x < w * 0.5:
                    lxs += x * wt
                    lys += y * wt
                    lws += wt
                else:
                    rxs += x * wt
                    rys += y * wt
                    rws += wt

    if maxx < minx:
        return (0, 0, w - 1, h - 1), w * 0.46, h * 0.44, w * 0.54, h * 0.44

    cx = (minx + maxx) * 0.5
    lx = lxs / lws if lws > 0 else cx - 25.0
    ly = lys / lws if lws > 0 else miny + (maxy - miny) * 0.38
    rx = rxs / rws if rws > 0 else cx + 25.0
    ry = rys / rws if rws > 0 else miny + (maxy - miny) * 0.38
    return (minx, miny, maxx, maxy), lx, ly, rx, ry


def process_side_clip(
    clip_name: str,
    src_path: Path,
    frame_range: Tuple[int, int],
    crop_box: Tuple[int, int, int, int],
    cell_size: Tuple[int, int],
    cols: int,
    ground_y_src: int,
    strides_per_loop: int,
    world_scale: float = 1.0,
    per_frame_ground_lock: bool = False,
    paw_plant_override: Optional[List[int]] = None,
) -> dict:
    """Packs a side-profile clip (gallop, stalk, or attack) into a WebGL1-safe sprite atlas."""
    ATLAS_OUT_DIR.mkdir(parents=True, exist_ok=True)
    SCRATCH_QA_DIR.mkdir(parents=True, exist_ok=True)

    raw_frames = load_frames_from_source(src_path)
    start_i, end_i = frame_range
    selected_raw = raw_frames[start_i:end_i]
    frame_count = len(selected_raw)
    print(f"[{clip_name}] Keying {frame_count} frames [{start_i:02d}..{end_i:02d})...")
    selected = [chroma_key_green_gif(fr) for fr in selected_raw]

    cx0, cy0, cx1, cy1 = crop_box
    crop_w = cx1 - cx0
    crop_h = cy1 - cy0
    cell_w, cell_h = cell_size
    scale_x = cell_w / float(crop_w)
    scale_y = cell_h / float(crop_h)

    rows = (frame_count + cols - 1) // cols
    atlas_w = cols * cell_w
    atlas_h = rows * cell_h
    assert atlas_w <= 2048 and atlas_h <= 2048, f"{clip_name} atlas {atlas_w}x{atlas_h} exceeds 2048px"

    atlas = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))
    qa_sheet = Image.new("RGB", (atlas_w, atlas_h), (19, 34, 52))
    qa_draw = ImageDraw.Draw(qa_sheet)

    bboxes: List[Tuple[int, int, int, int]] = []
    raw_eyes: List[Tuple[float, float]] = []
    for fr in selected:
        bb, ex, ey = detect_side_eye_and_bounds(fr)
        bboxes.append(bb)
        raw_eyes.append((ex, ey))

    ground_y_cell = int(round((ground_y_src - cy0) * scale_y))
    ground_offset_ratio = (cell_h - ground_y_cell) / float(cell_h)
    max_y1 = max(b[3] for b in bboxes)

    paw_plant_frames: List[int] = list(paw_plant_override) if paw_plant_override is not None else []
    frame_meta_list: List[dict] = []

    for i, fr in enumerate(selected):
        bb = bboxes[i]
        # Optional per-frame vertical ground lock (ideal for stalk walk where paws stay on snow)
        dy_shift = (ground_y_src - bb[3]) if per_frame_ground_lock else 0
        f_cy0 = cy0 - dy_shift
        f_cy1 = cy1 - dy_shift

        # Safe crop with transparent padding if shifted outside source bounds
        canvas = Image.new("RGBA", (crop_w, crop_h), (0, 0, 0, 0))
        src_x0 = max(0, cx0)
        src_y0 = max(0, f_cy0)
        src_x1 = min(fr.width, cx1)
        src_y1 = min(fr.height, f_cy1)
        patch = fr.crop((src_x0, src_y0, src_x1, src_y1))
        canvas.paste(patch, (src_x0 - cx0, src_y0 - f_cy0))

        cell_img = canvas if (crop_w == cell_w and crop_h == cell_h) else canvas.resize((cell_w, cell_h), Image.Resampling.LANCZOS)

        col = i % cols
        row = i // cols
        px = col * cell_w
        py = row * cell_h
        atlas.paste(cell_img, (px, py))

        ex_cell = (raw_eyes[i][0] - cx0) * scale_x
        ey_cell = (raw_eyes[i][1] - f_cy0) * scale_y
        eye_nx = (ex_cell / float(cell_w)) - 0.5
        eye_ny = 1.0 - (ey_cell / float(cell_h))

        prev_y1 = bboxes[(i - 1) % frame_count][3]
        cur_y1 = bb[3]
        if paw_plant_override is None:
            is_planted = cur_y1 >= max_y1 - 2 and (cur_y1 >= prev_y1 or prev_y1 < max_y1 - 2 or i == 0)
            if is_planted and (not paw_plant_frames or (i - paw_plant_frames[-1]) >= 4):
                paw_plant_frames.append(i)
        else:
            is_planted = i in paw_plant_frames

        frame_meta_list.append(
            {
                "index": i,
                "srcFrame": start_i + i,
                "eyeNX": round(eye_nx, 5),
                "eyeNY": round(eye_ny, 5),
                "pawYBottomPx": int(round((cur_y1 - f_cy0) * scale_y)),
                "planted": is_planted,
            }
        )

        # QA sheet composite on dark midnight blue
        cell_bg = Image.new("RGBA", (cell_w, cell_h), (19, 34, 52, 255))
        cell_bg.alpha_composite(cell_img)
        qa_sheet.paste(cell_bg.convert("RGB"), (px, py))
        qa_draw.line([(px, py + ground_y_cell), (px + cell_w - 1, py + ground_y_cell)], fill=(90, 150, 195), width=1)
        ex_i = int(round(px + ex_cell))
        ey_i = int(round(py + ey_cell))
        qa_draw.ellipse([ex_i - 9, ey_i - 9, ex_i + 9, ey_i + 9], outline=(255, 200, 50), width=2)
        qa_draw.line([(ex_i - 12, ey_i), (ex_i + 12, ey_i)], fill=(255, 220, 90), width=1)
        qa_draw.line([(ex_i, ey_i - 12), (ex_i, ey_i + 12)], fill=(255, 220, 90), width=1)
        lbl = f"#{i:02d} (f{start_i + i:02d}) y={cur_y1}" + (" [PLANT]" if i in paw_plant_frames else "")
        qa_draw.rectangle([px + 5, py + 5, px + 185, py + 23], fill=(8, 14, 22))
        qa_draw.text((px + 9, py + 8), lbl, fill=(255, 225, 130))

    atlas_path = ATLAS_OUT_DIR / f"cat_{clip_name}_atlas.png"
    atlas.save(atlas_path, optimize=True)
    qa_path = SCRATCH_QA_DIR / f"{clip_name}_qa_sheet.png"
    qa_sheet.save(qa_path)

    print(
        f"[{clip_name}] Saved {atlas_path.name} ({atlas_w}x{atlas_h}, {cols}x{rows}, "
        f"{frame_count} frames, groundOffset={ground_offset_ratio:.5f}, plants={paw_plant_frames})"
    )

    return {
        "clip": clip_name,
        "atlasUrl": f"/assets/cat_video/cat_{clip_name}_atlas.png",
        "atlasWidth": atlas_w,
        "atlasHeight": atlas_h,
        "cols": cols,
        "rows": rows,
        "cellWidth": cell_w,
        "cellHeight": cell_h,
        "frameCount": frame_count,
        "sourceRange": [start_i, end_i],
        "stridesPerLoop": strides_per_loop,
        "worldScale": round(world_scale, 4),
        "groundOffsetRatio": round(ground_offset_ratio, 6),
        "pawPlantFrames": paw_plant_frames,
        "frames": frame_meta_list,
    }


def process_charge_clip(
    src_path: Path,
    frame_range: Tuple[int, int],
    crop_box: Tuple[int, int, int, int],
    cols: int = 5,
    ground_y_src: int = 348,
) -> dict:
    """Packs the front-facing Midnight Charge clip with dual left/right eye tracking & paw slams."""
    ATLAS_OUT_DIR.mkdir(parents=True, exist_ok=True)
    SCRATCH_QA_DIR.mkdir(parents=True, exist_ok=True)

    raw_frames = load_frames_from_source(src_path)
    start_i, end_i = frame_range
    selected_raw = raw_frames[start_i:end_i]
    frame_count = len(selected_raw)
    print(f"[charge] Keying {frame_count} frames [{start_i:02d}..{end_i:02d})...")
    selected = [chroma_key_green_gif(fr) for fr in selected_raw]

    cx0, cy0, cx1, cy1 = crop_box
    cell_w = cx1 - cx0
    cell_h = cy1 - cy0
    rows = (frame_count + cols - 1) // cols
    atlas_w = cols * cell_w
    atlas_h = rows * cell_h
    assert atlas_w <= 2048 and atlas_h <= 2048, f"charge atlas {atlas_w}x{atlas_h} exceeds 2048px"

    atlas = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))
    qa_sheet = Image.new("RGB", (atlas_w, atlas_h), (19, 34, 52))
    qa_draw = ImageDraw.Draw(qa_sheet)

    ground_y_cell = ground_y_src - cy0
    ground_offset_ratio = (cell_h - ground_y_cell) / float(cell_h)

    # Frame indices inside [11..28): f18 -> idx 7 (right paw slam), f27 -> idx 16 (left paw slam)
    paw_plant_frames = [7, 16]
    frame_meta_list: List[dict] = []

    for i, fr in enumerate(selected):
        bb, lx, ly, rx, ry = detect_dual_eyes_and_bounds(fr)
        cell_img = fr.crop((cx0, cy0, cx1, cy1))

        col = i % cols
        row = i // cols
        px = col * cell_w
        py = row * cell_h
        atlas.paste(cell_img, (px, py))

        lx_c = lx - cx0
        ly_c = ly - cy0
        rx_c = rx - cx0
        ry_c = ry - cy0

        frame_meta_list.append(
            {
                "index": i,
                "srcFrame": start_i + i,
                "eyeLNX": round((lx_c / float(cell_w)) - 0.5, 5),
                "eyeLNY": round(1.0 - (ly_c / float(cell_h)), 5),
                "eyeRNX": round((rx_c / float(cell_w)) - 0.5, 5),
                "eyeRNY": round(1.0 - (ry_c / float(cell_h)), 5),
                "pawYBottomPx": int(bb[3] - cy0),
                "planted": i in paw_plant_frames,
            }
        )

        cell_bg = Image.new("RGBA", (cell_w, cell_h), (19, 34, 52, 255))
        cell_bg.alpha_composite(cell_img)
        qa_sheet.paste(cell_bg.convert("RGB"), (px, py))
        qa_draw.line([(px, py + ground_y_cell), (px + cell_w - 1, py + ground_y_cell)], fill=(90, 150, 195), width=1)
        for ex_c, ey_c in ((lx_c, ly_c), (rx_c, ry_c)):
            ex_i = int(round(px + ex_c))
            ey_i = int(round(py + ey_c))
            qa_draw.ellipse([ex_i - 8, ey_i - 8, ex_i + 8, ey_i + 8], outline=(255, 200, 50), width=2)
        lbl = f"#{i:02d} (f{start_i + i:02d}) y={bb[3]}" + (" [SLAM]" if i in paw_plant_frames else "")
        qa_draw.rectangle([px + 5, py + 5, px + 175, py + 23], fill=(8, 14, 22))
        qa_draw.text((px + 9, py + 8), lbl, fill=(255, 225, 130))

    atlas_path = ATLAS_OUT_DIR / "cat_charge_atlas.png"
    atlas.save(atlas_path, optimize=True)
    qa_path = SCRATCH_QA_DIR / "charge_qa_sheet.png"
    qa_sheet.save(qa_path)

    print(
        f"[charge] Saved {atlas_path.name} ({atlas_w}x{atlas_h}, {cols}x{rows}, "
        f"{frame_count} frames, groundOffset={ground_offset_ratio:.5f})"
    )

    return {
        "clip": "charge",
        "atlasUrl": "/assets/cat_video/cat_charge_atlas.png",
        "atlasWidth": atlas_w,
        "atlasHeight": atlas_h,
        "cols": cols,
        "rows": rows,
        "cellWidth": cell_w,
        "cellHeight": cell_h,
        "frameCount": frame_count,
        "sourceRange": [start_i, end_i],
        "stridesPerLoop": 2,
        "worldScale": 1.0,
        "groundOffsetRatio": round(ground_offset_ratio, 6),
        "pawPlantFrames": paw_plant_frames,
        "frames": frame_meta_list,
    }


def write_metadata_outputs(clips_meta: Dict[str, dict]) -> None:
    json_path = ATLAS_OUT_DIR / "cat_clips_meta.json"
    json_path.write_text(json.dumps(clips_meta, indent=2))
    print(f"Saved JSON metadata: {json_path}")

    ts_content = f"""// Auto-generated by scripts/process_cat_videos.py — do not hand-edit.

export interface CatAtlasFrameMeta {{
  index: number;
  srcFrame: number;
  eyeNX: number;
  eyeNY: number;
  pawYBottomPx: number;
  planted: boolean;
}}

export interface CatAtlasClipMeta {{
  clip: string;
  atlasUrl: string;
  atlasWidth: number;
  atlasHeight: number;
  cols: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  frameCount: number;
  sourceRange: [number, number];
  stridesPerLoop: number;
  worldScale: number;
  groundOffsetRatio: number;
  pawPlantFrames: number[];
  frames: CatAtlasFrameMeta[];
}}

export interface CatChargeFrameMeta {{
  index: number;
  srcFrame: number;
  eyeLNX: number;
  eyeLNY: number;
  eyeRNX: number;
  eyeRNY: number;
  pawYBottomPx: number;
  planted: boolean;
}}

export interface CatChargeClipMeta {{
  clip: string;
  atlasUrl: string;
  atlasWidth: number;
  atlasHeight: number;
  cols: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  frameCount: number;
  sourceRange: [number, number];
  stridesPerLoop: number;
  worldScale: number;
  groundOffsetRatio: number;
  pawPlantFrames: number[];
  frames: CatChargeFrameMeta[];
}}

export const CAT_GALLOP_META: CatAtlasClipMeta = {json.dumps(clips_meta["gallop"], indent=2)};

export const CAT_STALK_META: CatAtlasClipMeta = {json.dumps(clips_meta["stalk"], indent=2)};

export const CAT_ATTACK_META: CatAtlasClipMeta = {json.dumps(clips_meta["attack"], indent=2)};

export const CAT_CHARGE_META: CatChargeClipMeta = {json.dumps(clips_meta["charge"], indent=2)};
"""
    TS_META_OUT.write_text(ts_content)
    print(f"Saved TypeScript metadata: {TS_META_OUT}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Process all 4 Yule Cat GIFs into Three.js sprite atlases.")
    parser.add_argument("--gallop", default=DEFAULT_SOURCES["gallop"])
    parser.add_argument("--stalk", default=DEFAULT_SOURCES["stalk"])
    parser.add_argument("--attack", default=DEFAULT_SOURCES["attack"])
    parser.add_argument("--charge", default=DEFAULT_SOURCES["charge"])
    args = parser.parse_args()

    # 1. GALLOP: 17-frame seamless 2-stride loop [06..23), native 560x280 -> 3x6 (1680x1680)
    gallop_meta = process_side_clip(
        clip_name="gallop",
        src_path=Path(args.gallop),
        frame_range=(6, 23),
        crop_box=(48, 32, 608, 312),
        cell_size=(560, 280),
        cols=3,
        ground_y_src=304,
        strides_per_loop=2,
        world_scale=1.0,
        per_frame_ground_lock=False,
        paw_plant_override=[0, 9],
    )

    # 2. STALK: 22-frame full 4-beat walk cycle [01..23), cropped to 520x260 (matches gallop torso scale!)
    #    resized cleanly to 512x256 -> 4x6 (2048x1536), per-frame ground-locked so paws never float/jitter!
    stalk_meta = process_side_clip(
        clip_name="stalk",
        src_path=Path(args.stalk),
        frame_range=(1, 23),
        crop_box=(64, 43, 584, 303),
        cell_size=(512, 256),
        cols=4,
        ground_y_src=295,
        strides_per_loop=1,
        world_scale=1.0,
        per_frame_ground_lock=True,
        paw_plant_override=[5, 16],
    )

    # 3. ATTACK: 24-frame full choreography [04..28) (crouch -> snarl windup -> leaping swipe/bite -> landing)
    #    cropped to 600x300 (fits full whipped tail y=18..304) -> 512x256 in 4x6 (2048x1536), worldScale=1.07
    attack_meta = process_side_clip(
        clip_name="attack",
        src_path=Path(args.attack),
        frame_range=(4, 28),
        crop_box=(24, 12, 624, 312),
        cell_size=(512, 256),
        cols=4,
        ground_y_src=302,
        strides_per_loop=1,
        world_scale=1.07,
        per_frame_ground_lock=False,
        paw_plant_override=[8, 21],
    )

    # 4. CHARGE: 17-frame seamless alternating left/right head-on bound [11..28),
    #    native 384x320 -> 5x4 (1920x1280) with dual glowing eye tracking!
    charge_meta = process_charge_clip(
        src_path=Path(args.charge),
        frame_range=(11, 28),
        crop_box=(128, 36, 512, 356),
        cols=5,
        ground_y_src=348,
    )

    write_metadata_outputs(
        {
            "gallop": gallop_meta,
            "stalk": stalk_meta,
            "attack": attack_meta,
            "charge": charge_meta,
        }
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
