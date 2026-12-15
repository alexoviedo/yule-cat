#!/usr/bin/env python3
"""
Processes Sigga's Midnight front-facing sprint GIF (from zip or gif) into a
WebGL1-safe sprite atlas + TypeScript metadata, plus extracts her 3 front-facing
action poses (jump, slide, brace) from sigga_front_actions_raw_*.jpg.
"""

import glob
import io
import json
import os
import zipfile
from collections import deque
from pathlib import Path
from typing import List, Tuple

from PIL import Image, ImageDraw, ImageFilter, ImageSequence

REPO_ROOT = Path("/home/antigravity/last-stitch")
BRAIN_DIR = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/"
    "jetski_remote_agents_3p_devbox/a403ba9d-993b-4fca-b1c4-21920156875c"
)
OUT_DIR = REPO_ROOT / "public" / "assets" / "sigga_front"
TS_META_OUT = REPO_ROOT / "src" / "art" / "siggaFrontMeta.ts"
SCRATCH_QA_DIR = BRAIN_DIR / "scratch" / "veo_clips"

DEFAULT_SIGGA_ZIP = (
    "/home/antigravity/upload/c53fd04e-1d1c-4ef1-a480-1e7f2664960c/"
    "Gemini_Generated_Gif_sigga_front.zip"
)


def chroma_key_sigga_green(img: Image.Image) -> Image.Image:
    """Clean chroma-key for Sigga's red beanie/sweater, warm skin, white pompom, dark pants."""
    rgb = img.convert("RGB")
    w, h = rgb.size
    src = rgb.tobytes()
    out = bytearray(w * h * 4)

    lo = 18.0
    hi = 76.0
    span = hi - lo

    for p in range(w * h):
        si = p * 3
        oi = p * 4
        r = src[si]
        g = src[si + 1]
        b = src[si + 2]
        max_rb = r if r > b else b
        excess = g - max_rb

        if excess >= hi:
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
            out[oi] = r
            out[oi + 1] = ng
            out[oi + 2] = b
            out[oi + 3] = alpha
        else:
            ng = min(g, max_rb + 3) if excess > 6 else g
            out[oi] = r
            out[oi + 1] = ng
            out[oi + 2] = b
            out[oi + 3] = 255

    return Image.frombytes("RGBA", (w, h), bytes(out))


def keep_main_component(rgba: Image.Image) -> Image.Image:
    w, h = rgba.size
    ds = 2
    sw, sh = w // ds, h // ds
    small_a = rgba.getchannel("A").resize((sw, sh), Image.Resampling.NEAREST)
    dilated = small_a.filter(ImageFilter.MaxFilter(5))
    apx = dilated.load()

    visited = bytearray(sw * sh)
    best: List[int] = []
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
                cx, cy = cur % sw, cur // sw
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < sw and 0 <= ny < sh:
                        nidx = ny * sw + nx
                        if not visited[nidx] and apx[nx, ny] > 12:
                            visited[nidx] = 1
                            q.append(nidx)
            if len(comp) > len(best):
                best = comp

    if not best:
        return rgba

    keep_s = Image.new("L", (sw, sh), 0)
    kpx = keep_s.load()
    for idx in best:
        kpx[idx % sw, idx // sw] = 255
    keep_f = keep_s.filter(ImageFilter.MaxFilter(3)).resize((w, h), Image.Resampling.NEAREST)
    r_ch, g_ch, b_ch, a_ch = rgba.split()
    a_b = bytearray(a_ch.tobytes())
    k_b = keep_f.tobytes()
    for i in range(len(a_b)):
        if k_b[i] == 0:
            a_b[i] = 0
    return Image.merge("RGBA", (r_ch, g_ch, b_ch, Image.frombytes("L", (w, h), bytes(a_b))))


def extract_components_lr(sheet_rgba: Image.Image, expected_count: int = 3) -> List[Image.Image]:
    """2D connected-component extraction sorted left-to-right."""
    w, h = sheet_rgba.size
    ds = 2
    sw, sh = w // ds, h // ds
    small_a = sheet_rgba.getchannel("A").resize((sw, sh), Image.Resampling.NEAREST)
    dilated = small_a.filter(ImageFilter.MaxFilter(5))
    apx = dilated.load()

    visited = bytearray(sw * sh)
    comps = []
    for y in range(sh):
        for x in range(sw):
            idx = y * sw + x
            if visited[idx] or apx[x, y] <= 12:
                continue
            q = deque([idx])
            visited[idx] = 1
            pts = []
            minx = miny = 10**9
            maxx = maxy = 0
            while q:
                cur = q.popleft()
                pts.append(cur)
                cx, cy = cur % sw, cur // sw
                if cx < minx: minx = cx
                if cx > maxx: maxx = cx
                if cy < miny: miny = cy
                if cy > maxy: maxy = cy
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < sw and 0 <= ny < sh:
                        nidx = ny * sw + nx
                        if not visited[nidx] and apx[nx, ny] > 12:
                            visited[nidx] = 1
                            q.append(nidx)
            if len(pts) > 250:
                comps.append((len(pts), (minx + maxx) * 0.5, minx, miny, maxx, maxy, pts))

    comps.sort(key=lambda c: c[0], reverse=True)
    top = comps[:expected_count]
    top.sort(key=lambda c: c[1])

    sprites: List[Image.Image] = []
    for _, _, x0, y0, x1, y1, pts in top:
        mask_s = Image.new("L", (sw, sh), 0)
        mpx = mask_s.load()
        for idx in pts:
            mpx[idx % sw, idx // sw] = 255
        mask_f = mask_s.filter(ImageFilter.MaxFilter(3)).resize((w, h), Image.Resampling.NEAREST)
        pad = 6
        bx0 = max(0, x0 * ds - pad)
        by0 = max(0, y0 * ds - pad)
        bx1 = min(w, (x1 + 1) * ds + pad)
        by1 = min(h, (y1 + 1) * ds + pad)
        crop_rgba = sheet_rgba.crop((bx0, by0, bx1, by1))
        crop_mask = mask_f.crop((bx0, by0, bx1, by1))
        r_ch, g_ch, b_ch, a_ch = crop_rgba.split()
        a_b = bytearray(a_ch.tobytes())
        m_b = crop_mask.tobytes()
        for i in range(len(a_b)):
            if m_b[i] == 0:
                a_b[i] = 0
        cleaned = Image.merge("RGBA", (r_ch, g_ch, b_ch, Image.frombytes("L", crop_rgba.size, bytes(a_b))))
        bb = cleaned.getbbox()
        sprites.append(cleaned.crop(bb) if bb else cleaned)
    return sprites


def process_sigga_run(zip_path: Path) -> dict:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    SCRATCH_QA_DIR.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(zip_path, "r") as zf:
        cands = [
            i for i in zf.infolist()
            if not i.is_dir()
            and not i.filename.startswith("__MACOSX")
            and not os.path.basename(i.filename).startswith("._")
            and i.filename.lower().endswith(".gif")
        ]
        raw = zf.read(max(cands, key=lambda c: c.file_size).filename)

    im = Image.open(io.BytesIO(raw))
    all_frames = [fr.convert("RGBA").convert("RGB") for fr in ImageSequence.Iterator(im)]

    # Optimal 11-frame seamless left+right sprint cycle [16..27) (pose_d = 0.33!)
    start_i, end_i = 16, 27
    selected = [keep_main_component(chroma_key_sigga_green(fr)) for fr in all_frames[start_i:end_i]]
    frame_count = len(selected)

    # Native-res crop box centered cleanly on Sigga's torso: 200x320 (4x3 atlas = 800x960)
    cx0, cy0, cx1, cy1 = 226, 22, 426, 342
    cell_w, cell_h = cx1 - cx0, cy1 - cy0
    ground_y_src = 330
    ground_y_cell = ground_y_src - cy0
    ground_offset_ratio = (cell_h - ground_y_cell) / float(cell_h)

    cols = 4
    rows = (frame_count + cols - 1) // cols
    atlas_w, atlas_h = cols * cell_w, rows * cell_h
    atlas = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))
    qa = Image.new("RGB", (atlas_w, atlas_h), (19, 34, 52))
    dr = ImageDraw.Draw(qa)

    # Footsteps at f18 (idx 2, viewer-right boot) and f24 (idx 8, viewer-left boot)
    footstep_frames = [2, 8]

    for i, fr in enumerate(selected):
        cell = fr.crop((cx0, cy0, cx1, cy1))
        col, row = i % cols, i // cols
        px, py = col * cell_w, row * cell_h
        atlas.paste(cell, (px, py))

        bg = Image.new("RGBA", (cell_w, cell_h), (19, 34, 52, 255))
        bg.alpha_composite(cell)
        qa.paste(bg.convert("RGB"), (px, py))
        dr.line([(px, py + ground_y_cell), (px + cell_w - 1, py + ground_y_cell)], fill=(90, 160, 210), width=1)
        lbl = f"#{i:02d} (f{start_i + i:02d})" + (" [STEP]" if i in footstep_frames else "")
        dr.rectangle([px + 4, py + 4, px + 140, py + 22], fill=(8, 14, 22))
        dr.text((px + 8, py + 7), lbl, fill=(255, 225, 130))

    atlas_path = OUT_DIR / "sigga_front_run_atlas.png"
    atlas.save(atlas_path, optimize=True)
    qa_path = SCRATCH_QA_DIR / "sigga_front_qa_sheet.png"
    qa.save(qa_path)
    print(f"Saved Sigga front run atlas: {atlas_path} ({atlas_w}x{atlas_h}, {cols}x{rows}, {frame_count} frames)")
    print(f"Saved Sigga QA sheet: {qa_path}")

    meta = {
        "atlasUrl": "/assets/sigga_front/sigga_front_run_atlas.png",
        "atlasWidth": atlas_w,
        "atlasHeight": atlas_h,
        "cols": cols,
        "rows": rows,
        "cellWidth": cell_w,
        "cellHeight": cell_h,
        "frameCount": frame_count,
        "groundOffsetRatio": round(ground_offset_ratio, 6),
        "footstepFrames": footstep_frames,
    }
    TS_META_OUT.write_text(
        f"""// Auto-generated by scripts/process_sigga_front.py — do not hand-edit.

export interface SiggaFrontAtlasMeta {{
  atlasUrl: string;
  atlasWidth: number;
  atlasHeight: number;
  cols: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  frameCount: number;
  groundOffsetRatio: number;
  footstepFrames: number[];
}}

export const SIGGA_FRONT_RUN_META: SiggaFrontAtlasMeta = {json.dumps(meta, indent=2)};
"""
    )
    print(f"Saved TS metadata: {TS_META_OUT}")
    return meta


def process_sigga_actions() -> None:
    matches = sorted(glob.glob(str(BRAIN_DIR / "sigga_front_actions_raw_*.jpg")))
    if not matches:
        print("No sigga_front_actions_raw_*.jpg found; skipping action poses.")
        return
    src_path = Path(matches[-1])
    sheet = chroma_key_sigga_green(Image.open(src_path))
    poses = extract_components_lr(sheet, expected_count=3)
    if len(poses) != 3:
        raise RuntimeError(f"Expected 3 poses in {src_path.name}, found {len(poses)}")

    names = ["sigga_front_jump.png", "sigga_front_slide.png", "sigga_front_brace.png"]
    # Normalize each onto a crisp 320x320 bottom-grounded RGBA canvas so outstretched arms never shrink torso!
    target_heights = [258, 224, 240]
    qa = Image.new("RGB", (320 * 3, 320), (19, 34, 52))
    dr = ImageDraw.Draw(qa)

    for idx, (sp, fname, th) in enumerate(zip(poses, names, target_heights)):
        scale = th / float(sp.height)
        tw = int(round(sp.width * scale))
        if tw > 304:
            scale = 304.0 / float(sp.width)
            tw = 304
            th = int(round(sp.height * scale))
        resized = sp.resize((tw, th), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (320, 320), (0, 0, 0, 0))
        cx = (320 - tw) // 2
        # Anchor boots right at groundline y=308 (same 12px bottom offset as run atlas!)
        cy = 308 - th
        canvas.alpha_composite(resized, (cx, max(4, cy)))
        out_p = OUT_DIR / fname
        canvas.save(out_p, optimize=True)
        print(f"Saved {out_p} ({tw}x{th})")

        bg = Image.new("RGBA", (320, 320), (19, 34, 52, 255))
        bg.alpha_composite(canvas)
        qa.paste(bg.convert("RGB"), (idx * 320, 0))
        dr.line([(idx * 320, 308), ((idx + 1) * 320 - 1, 308)], fill=(90, 160, 210), width=1)
        dr.rectangle([idx * 320 + 4, 4, idx * 320 + 160, 22], fill=(8, 14, 22))
        dr.text((idx * 320 + 8, 7), fname.replace(".png", ""), fill=(255, 225, 130))

    qa_out = SCRATCH_QA_DIR / "sigga_front_actions_qa.png"
    qa.save(qa_out)
    print(f"Saved front actions QA: {qa_out}")


def main() -> int:
    process_sigga_run(Path(DEFAULT_SIGGA_ZIP))
    process_sigga_actions()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
