# Art brief for Gemini: Last Stitch, storybook update

You are making the painted art for a storybook upgrade of **Last Stitch**, a browser game. On Icelandic Christmas Eve, a girl named Sigga runs from the house-sized Yule Cat (Jólakötturinn). She knits new clothes for three farm children before the Cat finds them, and the Yule Lads (Jólasveinar) help her along the way. The tone is a **warm, spooky old picture book**: cozy candlelight against deep blue night. It is not horror. There is no gore, and nobody is ever shown hurt.

You make **still images** directly. For anything that moves, you make **two things**:
1. a still reference image
2. a video prompt that the person will give to a separate video AI, together with that image

That second AI returns a clip on a flat colour background. Claude then removes the background and cuts the clip into sprite frames.

Do not write or change any game code. Deliver image files named exactly as below, plus the video prompts as text.

---

## 1. Style anchor (paste this paragraph into every image prompt)

> Hand-painted gouache and ink illustration in the style of an antique Scandinavian children's storybook (1920s–1950s folk-tale plates). Visible dry-brush strokes and paper grain. Soft, loose edges and no hard digital outlines. The palette is deep night blues (#1c2a44, #2e4566) and snow whites (#e8eef4), with warm candle amber (#f2a640) and peach (#f4b98a) as the only warm light. Red (#c8323a) is reserved for Sigga's knit cap and sweater. Muted, painterly, slightly faded like an old print. Not photographic, not 3D-rendered, not anime, not glossy.

### Reference images to attach to every prompt
The repository is `alexoviedo/yule-cat`, and all of these are under `public/assets/`.
- **Sigga:** `sigga_run_0.png` and `sigga_knit.png`
- **The Cat:** `cat_prowl_a.png`
- **A farm:** `farmhouse.png`
- **The hearth:** `hub_kitchen.jpg`
- **Background painting:** `valley/` (any layer)

### Characters (keep these consistent)
- **Sigga.** About 9 years old, small and determined. She wears a red knit pompom cap, a red wool sweater, dark wool trousers and sheepskin shoes. Her cheeks are rosy and she carries a basket of yarn.
- **The Yule Cat.** Huge, as tall as a house, with shaggy black-grey fur that is lighter on the chest. It has **one glowing amber eye as the brightest thing in any picture** and long whiskers. It is an **original design**: it must not resemble the PBS or any other existing cartoon cat. It is menacing but storybook, never bloody, and its mouth is closed or showing teeth only in a snarl.
- **The Yule Lads.** Thirteen scruffy troll-ish old brothers in rough homespun wool in browns, greys and moss colours. Patched tunics, sheepskin shoes, long tangled beards, big noses and rosy cheeks. They look mischievous, not evil. They are **not** Santa: no red velvet suits and no white fur trim.
- **Grandmother (amma).** A kind, elderly Icelandic woman in a dark dress, a shawl and a traditional tail-cap (skotthúfa).

---

## 2. Storybook frame and interface pieces (still images)

Put these under `public/assets/story/`. "Transparent" means a PNG with an alpha channel and no background.

| File | Size | What it is |
|---|---|---|
| `book_cover.png` | 2400×1350 | A closed, worn leather-bound book lies on a dark wooden table by a hearth, seen from above at about a 30° tilt. Candlelight comes from the right. The **cover centre is a blank tooled panel** with a gold border and **no lettering** (the game draws the title). A ball of red yarn and knitting needles lie beside it, and the Cat's amber eye glints faintly in a frosty window in the background. |
| `book_open.png` | 2400×1350 | The same book lying open, filling about 90% of the frame. **Both pages are blank, aged parchment** with no text or pictures. The table and candle stay at the edges. |
| `paper_tile.jpg` | 1024×1024 | **Seamlessly tiling** aged parchment texture: flat light, no vignette, no stains near the edges. It must tile with no visible seams. |
| `page_frame.png` | 2400×1350, transparent | A thin deckled-edge page border with faint ink corner flourishes. **The middle 90% is fully transparent.** It is overlaid on gameplay, so it must stay subtle. |
| `orn_divider.png` | 1200×200, transparent | A folk-art ink fleuron divider with a small snowflake in the centre. Dark ink on a transparent background. |
| `orn_corner.png` | 400×400, transparent | A corner flourish, drawn for the top-left corner. The game mirrors it for the other corners. |
| `dropcap_frame.png` | 400×400, transparent | A decorative square frame for an initial capital, with knotwork and a small pine sprig. **The middle is empty.** |
| `colophon_end.png` | 1200×600, transparent | An ornament reading **"The End"** inside a wreath of knitting needles, yarn and pine. This is the only piece with lettering, and it must be spelled exactly that way. |

---

## 3. Story illustrations (still images)

Put these under `public/assets/story/`. Each is a **vignette plate**: the painting fades out at irregular, brushy edges into a **transparent** background, like a plate printed on a book page. Size 1600×1100, with **no text** in the image.

| File | Scene |
|---|---|
| `ill_frontispiece.png` | The Yule Cat towers over a snowy valley at night. Its single amber eye glows above tiny turf farms with lit windows, and there is a faint aurora. |
| `ill_legend.png` | A farm family by candlelight knits and sews new clothes, with children holding up new mittens and socks. Through the window, the Cat's eye watches the dark. |
| `ill_amma.png` | Amma teaches young Sigga to knit beside a peat fire, both smiling. Sigga's red cap is on a hook. |
| `ill_setting_out.png` | Sigga steps out of a turf-house door into the blue night with a lantern and a basket of yarn. A path winds toward three distant lit farms. |
| `ill_ch1_brekka.png` | Brekka Homestead, a timber farmhouse. The boy Jónas sits on the doorstep in an old, patched coat, looking sad and cold. |
| `ill_ch2_hlid.png` | Hlíð Turf-Farm, a grass-roofed turf house. The girl Katrín peers out of a round window with frost around it. |
| `ill_ch3_skogar.png` | Skógar Millhouse, with a frozen waterwheel. The small boy Einar sits by the mill wheel hugging his knees. |
| `ill_saved.png` | A farm child in a brand-new red-and-cream knitted sweater laughs in a warm, lit doorway while Sigga waves goodbye. |
| `ill_hidden.png` | A farm child, safe indoors, peeks out from behind wooden shutters as the Cat's shadow passes outside. Nobody is hurt and the mood is relief. |
| `ill_midnight.png` | A small white church on a hill with a ringing bell tower and warm windows. Sigga runs up the path, and the Cat's eye glows huge behind the hill. |
| `ill_dawn.png` | Peach and rose dawn over the valley. Sigga and three children in new clothes stand by the church door, while far away a tiny Cat slinks back toward the mountains. |
| `ill_home_safe.png` | This is the "caught" ending, and it must not show the Cat catching anyone. Sigga sits safely at home, wrapped in a quilt by the hearth, with amma beside her. A huge amber eye glints in the frosty window. The mood is "the story will be told again". |

---

## 4. The 13 Yule Lads

### 4a. Portraits (still images)
Put these under `public/assets/lads/`, one file per lad. Each is 1024×1536, transparent, **full body, standing on nothing**.
- **Pose:** three-quarter view facing slightly left.
- **Lighting:** soft candle light from the right.
- **Size:** all thirteen at the **same height on the canvas**, feet at the bottom edge with 40 px clear.
- **Character:** each lad's prank must be readable from his silhouette and prop.

| File | Icelandic / English | Look and prop |
|---|---|---|
| `lad_01_stekkjarstaur.png` | Stekkjarstaur, Sheep-Cote Clod | Stiff wooden peg legs, wobbling, reaching for a ewe's udder; holds a milk pail. |
| `lad_02_giljagaur.png` | Giljagaur, Gully Gawk | Crouched in a snowy gully, slurping froth off a milk bucket, with a foam moustache. |
| `lad_03_stufur.png` | Stúfur, Stubby | Very short, scraping burnt crust from a frying pan. |
| `lad_04_thvorusleikir.png` | Þvörusleikir, Spoon-Licker | Rail-thin, licking a long wooden spoon. |
| `lad_05_pottaskefill.png` | Pottaskefill, Pot-Scraper | Hugging a big iron pot and scraping it with his fingers. |
| `lad_06_askasleikir.png` | Askasleikir, Bowl-Licker | Peeking out from under a bed frame, holding a lidded wooden bowl (askur). |
| `lad_07_hurdaskellir.png` | Hurðaskellir, Door-Slammer | Mid-slam of a small wooden door, grinning, with a burst of snow. |
| `lad_08_skyrgamur.png` | Skyrgámur, Skyr-Gobbler | Big-bellied, gulping skyr from a wooden tub, with white smears on his beard. |
| `lad_09_bjugnakraekir.png` | Bjúgnakrækir, Sausage-Swiper | Agile, dangling from a rafter with one arm, a string of sausages in the other. |
| `lad_10_gluggagaegir.png` | Gluggagægir, Window-Peeper | Nose pressed to a frosty window frame, eyes wide. |
| `lad_11_gattathefur.png` | Gáttaþefur, Doorway-Sniffer | An enormous nose, sniffing the air at a doorway, eyes closed in bliss. |
| `lad_12_ketkrokur.png` | Ketkrókur, Meat-Hook | Holding a long pole with an iron hook, a leg of smoked lamb on it. |
| `lad_13_kertasnikir.png` | Kertasníkir, Candle-Stealer | Holding a lit tallow candle close, its warm glow on his face, a few more candles tucked in his belt. |

### 4b. Idle loops (animation)
For each lad, write a video prompt (spec in section 6) built from his portrait. The loop is **2–3 seconds** and shows his signature gesture with small motion, ending in the same pose it starts in:
- Spoon-Licker licks his spoon.
- Door-Slammer's door swings and slams.
- Candle-Stealer's candle flickers while he grins.

Keep the feet planted and the camera locked. Name the clips `lad_XX_name_idle.mp4`.

---

## 5. Gameplay animations (match the in-game camera)

These appear on the road beside Sigga, so they **must match the side-view camera**:
- The camera is level at about 3 m height and 16.6 m from the action, with a vertical field of view of about 46°.
- Characters are shown in **pure side profile** at eye level, not from above.
- Light comes from the upper right.
- Each figure's ground line is the **bottom row** of the frame.
- Scale is about 150–200 px per game unit. Sigga is about 1.6 units tall and a Yule Lad is about 1.4.

| Clip | Subject | Motion |
|---|---|---|
| `sigga_catch_breath` | Sigga, side profile, **facing left** | She slows from a jog, bends with her hands on her knees and pants (visible breath), then straightens up. 2.5 s. Must loop back to an upright standing pose. |
| `prank_pot_roll` | Pottaskefill, side profile, facing left | Bowls a big iron pot so it rolls left along the ground. Show only his throw (the pot is a separate sprite). 1.5 s. |
| `prank_door_slam` | Hurðaskellir behind a small wooden gate, side view | Leaps up and slams the gate shut, with a snow puff. 1.5 s. |
| `prank_hook_snag` | Ketkrókur, side profile, facing right | Reaches a hooked pole forward, snags something and yanks it back, chuckling. 2 s. |

Also as **still** images, transparent PNGs in side view:
- `prank_pot.png` (500×500): the iron pot, round and rollable.
- `prank_gate.png` (800×700): a small wooden gate, closed.

---

## 6. Video prompt spec (include all of these in every video prompt)

- **Background:**
  - A perfectly flat, evenly lit, pure chroma green (#00FF00) backdrop filling the whole frame.
  - No floor, horizon, gradient, vignette, shadow, reflection, snow or particles on it.
  - Use **pure magenta (#FF00FF)** instead whenever the subject has green in it (the Gully Gawk's mossy tunic, pine sprigs). Say so in the prompt.
- **Camera:** fully locked, with no pan, zoom, shake or cuts.
- **Subject:** stays in place, centred, never leaves the frame or gets cropped, and is lit the same way as the reference still.
- **Loop:** the last frame matches the first.
- **Style:** the same painted gouache look as the reference image. Do not turn it into 3D or photoreal.
- **Format:** 2–4 seconds, 24 fps or higher, at least 1024 px on the short side.

The person will hand each prompt, plus its reference still, to the video AI, then give Claude the clips. Claude keys out the background, removes the colour fringe and slices the frames. That uses the repo's existing `scripts/process_cat_videos.py` pipeline, so you do not need to do it.

---

## 7. Rules for every image

- **Lettering:** none anywhere except "The End" on the colophon.
- **Transparency:** transparent PNGs have clean alpha with no halos, and figures are not cropped by the canvas edge.
- **Perspective:** illustrations in sections 3 and 4a are book plates and can use any natural storybook angle. Section 5 art **must** use the side-view camera above.
- **Consistency:** Sigga, the Cat and the lads look the same across every image. Reuse the reference images every time.
- **Tone:** no gore, no blood, and no child in danger. Moments with the Cat show tension, never harm.

## 8. What to deliver
1. All still images, named exactly as above, in the folders listed (`public/assets/story/` and `public/assets/lads/`). Section 5 stills can go in `public/assets/lads/` or a new `public/assets/anim/` folder.
2. A text file `docs/storybook_video_prompts.md` with every video prompt: the 13 lad idle loops plus the 4 gameplay clips, each one naming the still it uses.
3. A short list of any image you were not happy with.

### Priority if time runs short
1. Section 2 (frame and interface), plus `ill_frontispiece`, `ill_dawn` and `ill_home_safe`
2. The 13 lad portraits
3. The remaining story illustrations
4. All animation prompts
