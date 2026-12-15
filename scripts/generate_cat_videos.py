#!/usr/bin/env python3
"""
Gemini Omni 1.2 Flash video generation pipeline for Last Stitch's Yule Cat sprites.

Prepares clean #00FF00 chroma-green reference plates from our approved Cat paintings
and calls POST https://generativelanguage.googleapis.com/v1beta/interactions via
standard HTTPS REST (never embeds or logs GEMINI_API_KEY).
"""

import argparse
import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import av
from PIL import Image, ImageDraw

REPO_ROOT = Path("/home/antigravity/last-stitch")
ASSETS_DIR = REPO_ROOT / "public" / "assets"
SCRATCH_DIR = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/"
    "jetski_remote_agents_3p_devbox/a403ba9d-993b-4fca-b1c4-21920156875c/"
    "scratch/veo_clips"
)
PLATES_DIR = SCRATCH_DIR / "plates"

API_BASE = "https://generativelanguage.googleapis.com/v1beta"
MODEL_ID = "gemini-omni-1.2-flash"

CLIPS: Dict[str, Dict[str, str]] = {
    "gallop": {
        "plate": "plate_side_green.jpg",
        "duration": "4s",
        "prompt": (
            "Animate the exact shaggy dark-furred Yule Cat from the image in a powerful, "
            "fluid side-profile feline hunting gallop facing LEFT, running in place as if "
            "on an invisible treadmill in the center of the frame. Full anatomical rotary "
            "big-cat gallop: flexible spine coiling and stretching, muscular shoulders rolling, "
            "forepaws reaching far forward then pulling under the chest, hind legs driving hard "
            "past the forepaws, bushy tail streaming for balance, head steady and predatory with "
            "glowing amber eye locked forward. Keep the exact hand-painted dry-brush oil/gouache "
            "illustration style from the image. Completely flat, solid, uniform bright chroma-key "
            "green (#00FF00) background with ZERO ground, ZERO floor shadows, ZERO snow, ZERO "
            "scenery, completely locked static side camera with no zoom, no pan, no fade."
        ),
    },
    "stalk": {
        "plate": "plate_side_green.jpg",
        "duration": "4s",
        "prompt": (
            "Animate the exact shaggy dark-furred Yule Cat from the image in a slow, low, "
            "menacing side-profile predatory stalking prowl facing LEFT, walking steadily in "
            "place as if on an invisible treadmill centered in frame. Shoulders rolling heavily "
            "with each deliberate four-beat feline paw step, belly slung low, head lowered and "
            "locked intensely forward with glowing amber eye, bushy tail swaying low. Preserve "
            "exact hand-painted dry-brush oil/gouache illustration style. Completely flat, solid, "
            "uniform bright chroma-key green (#00FF00) background, ZERO floor shadows, ZERO snow, "
            "ZERO camera motion, no zoom, no pan, no fade."
        ),
    },
    "attack": {
        "plate": "plate_side_green.jpg",
        "duration": "4s",
        "prompt": (
            "Animate the exact shaggy dark-furred Yule Cat from the image performing a ferocious "
            "side-profile predator attack facing LEFT while staying centered in frame: starts in a "
            "tense low crouched coil (0-1s), then rears shoulders slightly with jaws opening wide "
            "in a snarl and massive near forepaw pulling high (1-2s), then explodes forward into "
            "a sweeping claw swipe and snapping bite lunge (2-3.2s) before settling back into a "
            "predatory crouch (3.2-4s). Preserve exact hand-painted dry-brush oil/gouache style "
            "and glowing amber eye. Completely flat, solid, uniform bright chroma-key green "
            "(#00FF00) background, ZERO ground shadows, ZERO snow, locked static side camera, "
            "no zoom, no pan."
        ),
    },
    "charge": {
        "plate": "plate_charge_green.jpg",
        "duration": "4s",
        "prompt": (
            "Animate the exact front-facing shaggy dark-furred Yule Cat from the image in a "
            "terrifying head-on bounding gallop charging straight toward the viewer in place "
            "centered in the frame. Alternating massive clawed forepaws reach forward toward the "
            "camera and slam downward in heavy predator bounds, shaggy shoulders heaving, head "
            "held low and menacing with twin glowing amber eyes locked on the viewer and fanged "
            "jaws snarling. Keep the cat centered at consistent size (do not leave frame or fly "
            "past camera). Preserve exact hand-painted dry-brush oil/gouache style. Completely "
            "flat, solid, uniform bright chroma-key green (#00FF00) background, ZERO ground shadows, "
            "ZERO snow, completely locked static front camera, no zoom, no pan."
        ),
    },
}


def prepare_plates() -> Dict[str, Path]:
    PLATES_DIR.mkdir(parents=True, exist_ok=True)
    w, h = 1280, 720
    green_bg = (0, 255, 0, 255)

    # 1. Side reference plate from cat_prowl_a.png
    side_src = Image.open(ASSETS_DIR / "cat_prowl_a.png").convert("RGBA")
    sb = side_src.getbbox()
    if sb:
        side_src = side_src.crop(sb)
    target_w = 940
    scale_s = target_w / float(side_src.width)
    target_h = int(round(side_src.height * scale_s))
    if target_h > 500:
        scale_s = 500.0 / float(side_src.height)
        target_w = int(round(side_src.width * scale_s))
        target_h = 500
    side_resized = side_src.resize((target_w, target_h), Image.Resampling.LANCZOS)

    side_canvas = Image.new("RGBA", (w, h), green_bg)
    sx = (w - target_w) // 2
    sy = 595 - target_h
    side_canvas.alpha_composite(side_resized, (sx, sy))
    side_out = PLATES_DIR / "plate_side_green.jpg"
    side_canvas.convert("RGB").save(side_out, quality=96, subsampling=0)

    # 2. Front charge reference plate from cat_charge.png
    chg_src = Image.open(ASSETS_DIR / "cat_charge.png").convert("RGBA")
    cb = chg_src.getbbox()
    if cb:
        chg_src = chg_src.crop(cb)
    chg_h = 535
    scale_c = chg_h / float(chg_src.height)
    chg_w = int(round(chg_src.width * scale_c))
    if chg_w > 960:
        scale_c = 960.0 / float(chg_src.width)
        chg_w = 960
        chg_h = int(round(chg_src.height * scale_c))
    chg_resized = chg_src.resize((chg_w, chg_h), Image.Resampling.LANCZOS)

    chg_canvas = Image.new("RGBA", (w, h), green_bg)
    cx = (w - chg_w) // 2
    cy = (h - chg_h) // 2
    chg_canvas.alpha_composite(chg_resized, (cx, cy))
    chg_out = PLATES_DIR / "plate_charge_green.jpg"
    chg_canvas.convert("RGB").save(chg_out, quality=96, subsampling=0)

    print(f"Prepared plates:\n  - {side_out} ({target_w}x{target_h} @ {(sx, sy)})\n  - {chg_out} ({chg_w}x{chg_h} @ {(cx, cy)})")
    return {"plate_side_green.jpg": side_out, "plate_charge_green.jpg": chg_out}


def http_json(method: str, url: str, api_key: str, payload: Optional[dict] = None, timeout: int = 240) -> dict:
    headers = {"x-goog-api-key": api_key}
    data_bytes = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data_bytes = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data_bytes, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw)
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code} on {method} {url}: {err_body}") from e


def download_uri(uri: str, api_key: str, out_path: Path, timeout: int = 180) -> None:
    if "alt=media" not in uri:
        sep = "&" if "?" in uri else "?"
        uri = f"{uri}{sep}alt=media"
    req = urllib.request.Request(uri, headers={"x-goog-api-key": api_key}, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            out_path.write_bytes(resp.read())
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code} downloading video URI {uri}: {err_body}") from e


def find_video_items(obj: Any) -> List[dict]:
    found: List[dict] = []
    if isinstance(obj, dict):
        if obj.get("type") == "video" and ("data" in obj or "uri" in obj):
            found.append(obj)
        for v in obj.values():
            found.extend(find_video_items(v))
    elif isinstance(obj, list):
        for item in obj:
            found.extend(find_video_items(item))
    return found


def strip_heavy_fields(obj: Any) -> Any:
    if isinstance(obj, dict):
        cleaned = {}
        for k, v in obj.items():
            if k == "data" and isinstance(v, str) and len(v) > 256:
                cleaned[k] = f"<redacted {len(v)} chars>"
            else:
                cleaned[k] = strip_heavy_fields(v)
        return cleaned
    if isinstance(obj, list):
        return [strip_heavy_fields(x) for x in obj]
    return obj


def write_raw_contact_sheet(mp4_path: Path, preview_path: Path, cols: int = 4, rows: int = 3) -> None:
    frames: List[Image.Image] = []
    fps = 0.0
    with av.open(str(mp4_path)) as container:
        stream = container.streams.video[0]
        if stream.average_rate:
            fps = float(stream.average_rate)
        for frame in container.decode(video=0):
            frames.append(frame.to_image().convert("RGB"))

    if not frames:
        raise RuntimeError(f"Decoded 0 frames from {mp4_path}")

    n = len(frames)
    w0, h0 = frames[0].size
    print(f"Decoded {mp4_path.name}: {n} frames @ {w0}x{h0}, fps={fps:.2f}, dur={n / (fps or 24):.2f}s")

    total = cols * rows
    indices = [min(n - 1, int(round(i * (n - 1) / max(1, total - 1)))) for i in range(total)]
    thumb_w = 320
    thumb_h = int(round(h0 * thumb_w / float(w0)))
    sheet = Image.new("RGB", (cols * thumb_w, rows * thumb_h), (16, 20, 26))
    draw = ImageDraw.Draw(sheet)

    for idx_pos, fidx in enumerate(indices):
        r = idx_pos // cols
        c = idx_pos % cols
        thumb = frames[fidx].resize((thumb_w, thumb_h), Image.Resampling.LANCZOS)
        px = c * thumb_w
        py = r * thumb_h
        sheet.paste(thumb, (px, py))
        draw.rectangle([px + 4, py + 4, px + 72, py + 22], fill=(0, 0, 0))
        draw.text((px + 8, py + 6), f"f{fidx:03d}", fill=(255, 220, 120))

    sheet.save(preview_path, quality=92)
    print(f"Saved raw contact sheet: {preview_path}")


def run_generation(
    clip_name: str,
    api_key: str,
    plate_path: Optional[Path],
    prompt: str,
    duration: str,
    prev_id: Optional[str] = None,
) -> Path:
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    mp4_path = SCRATCH_DIR / f"{clip_name}.mp4"
    meta_path = SCRATCH_DIR / f"{clip_name}.meta.json"
    preview_path = SCRATCH_DIR / f"{clip_name}_raw_preview.jpg"

    if prev_id:
        body: Dict[str, Any] = {
            "model": MODEL_ID,
            "previous_interaction_id": prev_id,
            "input": prompt,
            "response_format": {
                "type": "video",
                "duration": duration,
                "resolution": "720p",
                "aspect_ratio": "16:9",
            },
            "store": True,
        }
        print(f"Submitting edit interaction for '{clip_name}' (prev={prev_id})...")
    else:
        assert plate_path is not None
        img_b64 = base64.b64encode(plate_path.read_bytes()).decode("ascii")
        body = {
            "model": MODEL_ID,
            "input": [
                {
                    "type": "image",
                    "data": img_b64,
                    "mime_type": "image/jpeg",
                },
                {
                    "type": "text",
                    "text": prompt,
                },
            ],
            "response_format": {
                "type": "video",
                "duration": duration,
                "resolution": "720p",
                "aspect_ratio": "16:9",
            },
            "store": True,
        }
        print(f"Submitting image-to-video interaction for '{clip_name}' ({plate_path.name}, {duration})...")

    # Zero automatic retries on POST to prevent duplicate charges
    t0 = time.time()
    resp = http_json("POST", f"{API_BASE}/interactions", api_key, payload=body, timeout=240)
    inter_id = resp.get("id", "")
    status = str(resp.get("status", "")).lower()
    print(f"Initial response in {time.time() - t0:.1f}s: id={inter_id}, status={status}")

    poll_count = 0
    while status in ("in_progress", "pending", "running", "processing", "queued") and poll_count < 40:
        poll_count += 1
        time.sleep(5)
        resp = http_json("GET", f"{API_BASE}/interactions/{inter_id}", api_key, timeout=60)
        status = str(resp.get("status", "")).lower()
        print(f"  Poll {poll_count}/40: status={status}")

    meta = {
        "clip": clip_name,
        "id": resp.get("id"),
        "status": resp.get("status"),
        "usage": resp.get("usage"),
        "prompt": prompt,
        "response_summary": strip_heavy_fields(resp),
    }
    meta_path.write_text(json.dumps(meta, indent=2))

    if status in ("failed", "cancelled", "error"):
        raise RuntimeError(f"Interaction {inter_id} failed with status={status}: {meta_path}")

    videos = find_video_items(resp)
    if not videos:
        # Try explicit GET once if initial completed payload omitted media
        if inter_id:
            resp2 = http_json("GET", f"{API_BASE}/interactions/{inter_id}", api_key, timeout=60)
            videos = find_video_items(resp2)
            meta["response_summary"] = strip_heavy_fields(resp2)
            meta_path.write_text(json.dumps(meta, indent=2))
        if not videos:
            raise RuntimeError(f"No video output found in response for '{clip_name}'. Inspect {meta_path}")

    vid = videos[0]
    if "data" in vid and vid["data"]:
        raw_bytes = base64.b64decode(vid["data"])
        mp4_path.write_bytes(raw_bytes)
        print(f"Wrote {mp4_path} ({len(raw_bytes)} bytes from inline base64)")
    elif "uri" in vid and vid["uri"]:
        download_uri(vid["uri"], api_key, mp4_path)
        print(f"Downloaded {mp4_path} ({mp4_path.stat().st_size} bytes from URI)")
    else:
        raise RuntimeError(f"Video item had neither data nor uri: {strip_heavy_fields(vid)}")

    write_raw_contact_sheet(mp4_path, preview_path)
    return mp4_path


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate green-screen Yule Cat clips via Gemini Omni 1.2 Flash.")
    parser.add_argument("--clip", choices=list(CLIPS.keys()), help="Single clip name to generate")
    parser.add_argument("--all", action="store_true", help="Generate all 4 clips")
    parser.add_argument("--plates-only", action="store_true", help="Only generate green-screen reference plates")
    parser.add_argument("--edit", choices=list(CLIPS.keys()), help="Edit an existing clip via previous_interaction_id")
    parser.add_argument("--prev-id", help="Previous interaction ID (defaults to reading <clip>.meta.json)")
    parser.add_argument("--prompt", help="Custom override prompt")
    args = parser.parse_args()

    plates = prepare_plates()
    if args.plates_only:
        return 0

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        print("ERROR: GEMINI_API_KEY environment variable is required.", file=sys.stderr)
        return 2

    if args.edit:
        clip = args.edit
        prev_id = args.prev_id
        if not prev_id:
            meta_file = SCRATCH_DIR / f"{clip}.meta.json"
            if not meta_file.exists():
                print(f"ERROR: No --prev-id provided and {meta_file} does not exist.", file=sys.stderr)
                return 2
            prev_id = json.loads(meta_file.read_text()).get("id")
        if not prev_id:
            print("ERROR: Could not resolve previous_interaction_id.", file=sys.stderr)
            return 2
        prompt = args.prompt or CLIPS[clip]["prompt"]
        run_generation(clip, api_key, None, prompt, CLIPS[clip]["duration"], prev_id=prev_id)
        return 0

    targets: List[str]
    if args.all:
        targets = ["gallop", "stalk", "attack", "charge"]
    elif args.clip:
        targets = [args.clip]
    else:
        parser.print_help()
        return 1

    for name in targets:
        cfg = CLIPS[name]
        prompt = args.prompt if (args.prompt and len(targets) == 1) else cfg["prompt"]
        run_generation(name, api_key, plates[cfg["plate"]], prompt, cfg["duration"])

    return 0


if __name__ == "__main__":
    sys.exit(main())
