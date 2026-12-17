# Last Stitch: scene audit, scale rules and art prompts

Scope: every visible element in the road, farm, Yule Lad, midnight and hub scenes, checked for position, scale and lighting plausibility.
Checked from screenshots of the three road stops plus the farm and midnight demos, and from the code. The hub and victory scenes were not re-checked.

## 1. Scale rules (the yardstick)

- **Unit:** 1 world unit is about 0.68 m. Sigga is 1.9 u tall, so she is a roughly 1.3 m child.
- **Road camera:** z = 16.6, FOV 46°. The visible height at depth d is 0.85 × d, so at Sigga's depth (d = 16.6) the screen is 14.1 u tall and Sigga fills 13% of it.
- **Apparent size of a prop** = its height / (16.6 − prop z). A prop at z = −10 looks 0.63× as big as the same prop at z = 0. A prop at z = +4.9 looks 1.4× as big.
- **The Cat is house-sized by design.** It is the one object allowed to break these rules.
- **Target heights (ground to top, in u):**

  | Object | Height | Why |
  |---|---|---|
  | farmhouse / cottage | 4.5 to 5.2 | about 3.5 m |
  | barn | 5 to 6 | about 3.5 to 4 m |
  | chapel | 8 | about 5 m, taller than a house |
  | pine | 9 to 13 | 6 to 9 m, towers over houses |
  | birch | 7 to 9 | about 5 to 6 m |
  | boulder | 1.0 to 1.6 | knee to waist |
  | fence | 1.3 | about 0.9 m |
  | lantern post | 3.0 to 3.4 | about 2.2 m |

## 2. Inventory and verdicts

| # | Element | Where | Found | Verdict |
|---|---|---|---|---|
| 1 | Sky, aurora, moon | z −44 to −24 | Fine. Moonbeam strips are off. | Keep |
| 2 | Mountains, per stop | z −34 | Village (teal hills), birch (blue ridge) and fell (crags) all read as far. | Keep |
| 3 | Valley midground painting (stop 1) | z −20, tiled 3.2× | Small painted trees. Scale is fine. | Keep |
| 4 | Birch midground painting (stop 2) | z −20 | **Trunks were painted cut off at the top edge, so they read as partial foreground trees against the sky.** | **Fixed (interim):** the top 42% now fades into haze. **New art requested, prompt A.** |
| 5 | Fell midground painting (stop 3) | z −20 | **A 5 m monument cairn, repeated every 45 u by the tile.** | **Fixed (interim):** cairn painted out. **New art optional, prompt B.** |
| 6 | Background pines (z −13 to −7) | z −13 | **Only about as tall as the houses.** | **Fixed:** scaled ×1.45 (birch ×1.25). **Better single-tree art requested, prompt C.** |
| 7 | Tree sprites (pine A, pine B, birch) | all | **Ghost blobs and dotted streak lines from background removal. Maroon, dead-looking tops. The birch sprite is a pine and a birch glued together on a blue patch.** | **Fixed (interim):** ghosts and streaks removed, tops recoloured. **Replacement set requested, prompt C.** |
| 8 | Foreground trees (z +4.4 to +5.2) | camera side | **Near-black cut-outs with a hard-edged base. They covered the Cat and Sigga. An amber "warm glow" was applied to them from lamps behind them.** | **Fixed:** lit like the mid-ground trees, no amber, no contact shadow. They fade to 22% while crossing the Cat and Sigga's lane, so they stay as foreground framing without hiding the action. **Better art requested, prompt D.** |
| 9 | Foreground lantern posts (z +3.3) | camera side | Amber halo is baked into the sprite as a visible soft square. | **Prompt E.** Kept for now. |
| 10 | Cairn prop | z −4.6 and +2.9 | **Hourglass-shaped lump that doesn't read as a cairn.** | **Removed. New art requested, prompt F.** |
| 11 | Boulders | z −7 to +3 | Painted white eye-like highlights on the base. | Kept. **Prompt G (optional).** |
| 12 | Fences, grass, drying rack | z −8 to +2.9 | Fine. | Keep |
| 13 | Houses, barn, chapel, ruin | z −10 to −8 | Scale and lighting fine. Warm pools are motivated by their windows. | Keep |
| 14 | Chimney smoke, window lights, lantern flicker | procedural | Fine. | Keep |
| 15 | Road obstacles (fence, drift, eaves, door, stream, snowball, sheep, log sled, pine branch, plank bridge) | z 0 | Sized correctly against Sigga (sheep 1.55 u, snowball 1.3 u, log sled 2.7 u). The sheep slides without legs moving. | Keep. **GIF prompt H for a walking sheep.** |
| 16 | Sigga | z 0 | Correct. | Keep |
| 17 | Yule Cat | z 0 | House-sized by design. It reads correctly against the buildings. | Keep |
| 18 | Farm (farmhouse, gate, child, door light) | farm camera | The door light pool was too hot, which I fixed earlier. Scale reads correctly. | Keep |
| 19 | Midnight corridor (lantern, pines, fence, church glow) | head-on | Nothing is plainly wrong. The side pines are the same cut-outs as item 8 and now share its lighting fix. | Keep |
| 20 | Weather (snow, mist, drift streaks) | overlays | Fine. | Keep |

**Rule going forward:** a prop in front of the lane (z > 0) must be lit like the background and must not cover the lane; a prop behind the lane (z < 0) must be at least as tall as its type's real height; no light colour may come from a source that is not in the picture.

## 3. Art prompts (still images)

Common requirements for all of them, so they fit the game:

> Hand-painted gouache and dry-brush, deep blue night, cool moon and aurora light from the upper left, visible brush strokes, no outlines, not realistic, warm spooky picture book. Side elevation at eye height, no top-down view. The subject stands on a flat, evenly lit chroma-green #00FF00 background with no shadow on it (use magenta #FF00FF if the subject contains green). Keep the subject crisp and avoid soft glow outside its edge, since the edge will be keyed. Output a PNG at the pixel size given. No text.

### A. Birch grove midground layer (stop 2)
> Seamless horizontally tileable panorama, 1600×576 px, a snowy rolling hillside at night with a sparse grove of birch trees. **Every trunk must be completely visible from its snowy base to its crown: no trunk may be cut off by the top, left or right edge.** The tallest birch crown reaches only about 55% up the image height. The top 40% of the picture is empty sky (flat green #00FF00, to be keyed). Trees are pale white bark with dark marks, bare branches, slightly blue shadows, snow drifts in front. The left and right edges must match exactly so it tiles with no visible seam.

### B. Fell midground layer, no monument (stop 3, optional)
> Seamless horizontally tileable panorama, 1600×576 px, an open Icelandic fell at night: gentle snow slopes with scattered dark rocks of various sizes (none taller than 4% of the image), no cairn, no monument and no landmark that would be noticeable when repeated. The top 20% is flat green #00FF00 sky. Left and right edges must match exactly.

### C. Tree set, background (one sprite sheet or one image per tree)
> Six separate single trees on one 2048×1024 sheet, each fully visible and separated by green gaps: three tall spruce (one slender, one wide, one with a snow-heavy bough) 400×900 px each, and three birch (one single trunk, one with two stems, one young) 300×650 px each. Each spruce is a single tree, **not a cluster**, with a natural pointed green-black top (no red or purple dead tips) and a small snow mound at its base. Birch have white bark, dark marks and bare branches. No stray specks, no dotted lines, and no ghost shapes beside the trees.

### D. Foreground trees (close to camera, seen at the edges of the screen)
> Three close-range foreground trees, each 800×1100 px, on separate green backgrounds: (1) a big spruce trunk and lower boughs, cropped by the image edge on the right, with moonlit snow on the upper boughs; (2) a single thick birch with a few low bare branches, full tree visible; (3) a heavy snow-laden spruce bough hanging in from the top-left corner. **Lit with the same cool moonlight as the mid-ground, with a thin cool rim light on the moon side and no warm or amber light anywhere.** Not black silhouettes: show bark and needle colour in deep blue-green. Visible brush strokes, no outlines.

### E. Lantern post, no halo
> A wooden roadside post with a small iron lantern hanging from an arm at the top, a snow cap on the post, and a small snow mound at the base, 360×640 px. The lantern glass is lit warm yellow, but **draw no glow, halo or light spill around it** (the glow is added in the game). Same night colours, hand-painted.

### F. Trail cairn
> A waist-high trail cairn of five flat dark stones stacked in a narrowing pile with snow on the ledges and a small snow mound at its base, 300×330 px. Looks like a hand-stacked pile, not a cone or hourglass. Hand-painted, moonlit from the upper left.

### G. Boulders (optional)
> Three separate boulders, 500×300 px each, dark grey-blue stone with snow on the top and moss patches, moonlit from the upper left, resting in a small snow drift. No white spots or glints painted on the stone.

## 4. Animated element (for a gif-to-frames tool)

### H. Walking sheep (replaces the sliding sheep on the road)
Reference still first (ask the image AI for this, then feed it to the gif tool):
> A thick-wool Icelandic sheep seen exactly from the side, facing left, standing on all four legs, cream wool with a dark face and legs, 700×560 px, hand-painted dry-brush, moonlit from the upper left, no outline, flat chroma-green #00FF00 background.

Gif/video prompt for that still:
> The sheep walks in place at a calm pace, facing left, **camera completely locked, side view, no zoom, no pan**. The body stays at the same height in the frame; only the legs step and the head nods slightly. One seamless walk loop of 8 steps, 24 fps, 2 seconds, so the last frame matches the first. The background stays flat green #00FF00 with no shadow or ground. Keep the wool texture and brush strokes consistent in every frame.

Hand back a 2 s clip. I will key out the green, extract about 12 to 16 frames and build the walk cycle with the same pipeline as the Cat atlas.

## 5. What I changed in code and art while preparing this

- Foreground trees: lit consistently, no amber, no contact-shadow block, and they ghost to 22% over Sigga and the Cat.
- Cairn prop removed from all vignettes.
- Pine and birch sprites cleaned (ghost shapes, dotted streaks, maroon tops).
- Birch midground: the trunk tops fade into haze instead of being cut.
- Fell midground: the monument cairn is painted out.
- Background pines and birches scaled up (×1.45 and ×1.25).

## 6. Obstacle and prop sprite check (camera perspective)

The road camera is a flat side view at eye height, so every sprite on the lane must show its **side face standing on the ground**.

| Sprite | Verdict |
|---|---|
| `prop_pine_branch` | **Removed from play.** It is a whole tree whose trunk base floated in mid-air above the road (the "partial tree"). The low-overhead obstacle now uses the timber eaves arch. Label reads "Low beam ahead". New art optional: a fallen birch trunk resting on two boulders at head height (prompt I). |
| `prop_frozen_stream` | **Doesn't fit.** It is a cut-away cross-section (earth layer under the ice) rather than a surface seen from eye level. Prompt J. |
| `prop_plank_bridge` | Acceptable: reads as a footbridge, but it stands on dry snow with no water. Fine while it sits next to the stream. |
| `prop_log_sled`, `prop_snowball`, `prop_sheep`, `prop_sled_ride`, `prop_snowdrift`, `prop_fence`, `prop_trail_cairn`, `prop_lantern_post` | Side view, grounded. Keep. |
| `prop_gate_side_*`, `prop_eaves_side_*` | Side/three-quarter pieces used on the road and at the farm. Keep. |
| `prop_door`, `prop_door_open`, `prop_eaves`, `prop_roof` | Front-facing. Used only in the head-on midnight charge (and `prop_roof` for the rooftop run). Keep. |
| `fg_spruce_right`, `fg_spruce_bough` | Cropped at the image edge, so they only work fixed at a screen edge. Not used. |

### I. Fallen trunk overhang (optional replacement for the pine branch)
> Side elevation at eye height: a fallen birch trunk about 3.5 m long resting across two snow-covered boulders, so its underside is at head height of a small child (about 1.3 m) with clear space beneath it. The trunk is level, with a few snow-laden twigs. Show the full object, standing on a small snow mound at each end, 640×300 px. Hand-painted night colours, cool moonlight from the upper left, flat green #00FF00 background.

### J. Frozen stream crossing
> Side view at eye height of a narrow frozen stream crossing a snowy path: a low flat strip of dark blue-grey ice with snowy banks on both sides and a few frozen reeds, seen almost edge-on (no cut-away, no cross-section, no earth layer), 560×110 px. Hand-painted night colours, cool moonlight, flat green #00FF00 background.
