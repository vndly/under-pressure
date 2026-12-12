# Paint the wear on the graphics card with WebGL2, at up to 2×

Tick a box when the step is implemented and verified.
Stage 3 of 3, after stage-2-loading-time-breakdown.md

## Goal and scope

When this stage is done, the worn paint ("wear") on panels, walls and every other part is worked out and drawn on the graphics card with WebGL2, using the same formulas and settings as today's processor painter. The processor painter is deleted. On high-density screens the wear is drawn at up to 2 pixels per CSS pixel, so it is sharp on retina screens. The loading screen's card appears only when painting runs past about 300 ms. The wear still reaches the page as PNG pictures at blob: addresses, encoded by stage 1's background threads, so nothing that shows the pictures changes.

Whole plan: shorten the loading screen and make the wear sharper by moving its painting onto the graphics card, in three measured stages. The user can stop after any of them.

## Out of scope

- WebGPU: not shipped in Chrome or Firefox on Linux (as of Nov 2025), and it gives no adapter on the measurement laptop.
- Drawing whole rooms on the graphics card, realistic lighting, a lamp that swings after a hit, and see-through smoke. All passed over and logged in `docs/rejection.md` by stage 1.
- Removing the loading screen entirely.
- The causes stage 2 found outside the wear painter, unless stage 2's go/no-go moved one of them here.
- A processor fallback painter. Without WebGL2, the rooms show plain, unworn paint.

## Decisions

- **WebGL2, one path.** It runs in every current browser, the development machine (Linux) included, where WebGPU does not. The processor painter goes, so there is one wear implementation to keep.
- **Same look, approved side by side.** The same formulas and wear-lab settings (`FINISH` and `PART_FINISH` in the wear modules), ported. The graphics card computes in 32-bit floats, so the grain may differ slightly. The user approves old and new side by side at 1× and 2× before the processor painter is deleted. Matching pixel for pixel and re-tuning were both turned down.
- **Up to 2×.** The wear is drawn at `min(2, devicePixelRatio)` pixels per CSS pixel. Full density and staying at 1× were turned down.
- **Kept wear stays compressed PNG.** The graphics card draws each piece, and stage 1's encoder pool turns it into a PNG. Raw pixels for six rooms would be about 300 MB at 2×.
- **Loading card only when slow.** All six rooms are still painted before the mission starts, so no room is ever seen half worn. The photograph still covers the rooms while they paint, but the card with its bar shows only once painting has run past about 300 ms. A loading that never showed its card skips the bar's 200 ms hold at full.
- **No WebGL2 means no wear.** Without a WebGL2 context, or after losing it, rooms show their plain paint, as they do today when the browser can't paint (the shelf's `null` pieces).
- **The bar's run-out fix joins Phase 5** (settled 2026-12-12). Stage 2 decided to fix it before stage 3, as its own change; it isn't in the code yet, and Phase 5 edits the same files and tests. Chosen over doing it first on its own, and over dropping it.
- **The bar glides faster, the 200 ms hold stays** (settled 2026-12-12). A loading that shows its card has its bar reach the end about 0.1–0.15 s after the last room (today about 0.35 s), then hold full for 200 ms, as the lessons' guard asks. Chosen over a 100 ms hold and over today's glide (logged in `docs/rejection.md`).
- **Today's wear is captured, then replaced outright** (settled 2026-12-12). The comparison page is a static artifact and can't run the old painter, so in Phase 1, before anything is routed, today's pictures are captured from the running app at 1× into the scratchpad. Phase 2 then replaces the processor drawing in place, with no switch back. A rejection in Phase 3 means reverting Phase 2's routing by hand. Chosen over a dev-server-only switch that kept the old painter reachable until Phase 4.
- **The encoder pool takes raw pixels** (settled 2026-12-12; replaced the same day, below). `encodePng` takes a 2D canvas and reads it back; the graphics card hands back raw pixels. A pixels entry in `png_encoder.ts` sends them straight to a thread, with a 2D canvas only as the fallback where there are no threads. Chosen over copying each piece into a 2D canvas first, which copies every piece twice.
- **The encoder pool takes GPU pictures instead** (decided 2026-12-12, during Phase 1). Measured on the Chart panel (1545×560), main-thread time counting blocked waits: today's painter 119 ms at 1×; WebGL2 with raw pixels 52 ms at 1× and 106 ms at 2×, nearly all of it Chrome copying each piece's pixels from the GPU process into the page, even with asynchronous readback. In a test of 27 pieces of 384×384, handing each over as an `ImageBitmap` that the encoder thread copies and encodes took 3 ms of main thread (wall 55 ms) against 83 ms (wall 88 ms) for raw pixels. A picture entry in `png_encoder.ts` replaces the pixels entry; a copy of the picture stays on the page, so a failed thread can still encode it there. Chosen over keeping raw pixels (a narrow pass at 2×) and stopping.
- **Go after Phase 1, then a pause** (decided 2026-12-12). Measured with the picture handover, median of five, Chrome 159 on the measurement laptop, main-thread time as Chrome's task time including blocked waits: Chart panel (1545×560, no controls) today 119 ms wall / 119 ms main thread at 1×; WebGL2 54 / 22 ms at 1× and 78 / 19 ms at 2×. Sonar panel (1289×518, one control) today 131 / 122 ms at 1×; WebGL2 39 / 12 ms at 1× and 62 / 13 ms at 2×. The look matches today's at 1× (mean difference 0.3/255 over the panel's paint, 0.01% of pixels over 8/255), and at 2× the same marks come out sharper. No console errors; a forced context loss gives no picture and painting resumes once Chrome restores it. The user paused the stage here, to resume Phase 2 in a new session.
- **Marks are drawn as triangles** (decided 2026-12-12, from Phase 1). Blooms are quads faded from their centre in the shader; streaks are bands down their length with opacity exact at each band's corners; chips are fans from their centre; scratches are strips with round ends. Edges are smoothed by multisampling (up to 16 samples; 4, 8 and 16 cost the same here). The panel's grime is worked out every 4 CSS pixels into a small texture and smoothed over, as today. Chosen over signed-distance shapes and over keeping 2D canvas marks.

## Facts checked in the code

Read 2026-12-12.

- **The cap.** `MOST_PIXELS_PER_CSS_PIXEL = 1` in `src/components/rooms/panel_paint.ts`. Its comment says twice as fine took four times as long to paint.
- **Pieces.** Pictures are painted in pieces of at most 192 CSS pixels, through `paintPiece`, `paintPieces` and `piecesInTurns` in `panel_paint.ts`, then turned into PNGs by `pictureOf` (after stage 1, by the encoder pool).
- **Who paints what:**
  - panels: `panel_wear.ts` (the plan: chips, streaks, scratches from a seeded random; per-pixel wrinkle tile and rubbed surface) and `panel_paint.ts` (drawing);
  - walls: `bulkhead_wear.ts` (plates, rivets, smears, rust; seeded per room) and `bulkhead_paint.ts`;
  - parts: `part_wear.ts` (reads a part's drawing as pixels to find each material and its edges, then marks and noise) and `part_paint.ts` (rasterises the part's SVG through a blob, an image decode and `drawImage`; holds the `v-worn` directive and the screen-glass wear).
- **Size of the drawing work.** About 120k fills and 78k strokes, plus 3.1k `drawImage` calls (measured 2026-12-12, one loading).
- **Time the graphics card could remove,** measured 2026-12-12 on Chrome 159, Linux, Intel UHD 620:
  - wear maths, 0.92 s;
  - rasterising, 1.17 s;
  - canvas calls, 0.28 s;
  - part of the painting-side JS.

  Estimated about 3.5–4 s of the 8.5–8.9 s loading, before stage 1.
- **Correction 2026-12-12, from stage 2's Findings** (traced, after stage 1, loading 7.69 s untraced): wear maths about 2.0 s, the painting side's JS about 1.4 s, and the canvas flush and pixel read-back 1.4 s. That is about 5.6 s traced in all, with JS that has no script frame. Stage 3 would remove most of it. What it keeps is about 3.2 s traced (about 2.8 s untraced, estimate).
- **The measurement laptop has WebGL2** (ANGLE on Mesa Intel UHD 620); `navigator.gpu.requestAdapter()` returns null.
- **Tests can't run WebGL.** They run in happy-dom, so the shader output is checked in the browser.
- **Correction 2026-12-12: the encoder takes a canvas.** `encodePng(canvas: HTMLCanvasElement)` in `png_encoder.ts` reads the canvas's pixels with a 2D `getImageData`, and encodes on the page with `toBlob` where there are no threads. It has no entry for raw pixels.
- **Correction 2026-12-12: stage 2's bar fix isn't in the code.** `FINISH_CATCH_UP = 10` in `src/components/hud/loading_gauge.ts` runs the bar out in about half a second after the last room, and `FULL_HOLD = 200` in `loading_screen.vue` holds it full. `tests/components/hud/loading_gauge.test.ts`, "should reach the end soon after the last room is done, and never before", allows up to 0.8 s.

## What the user sees

1. On a fast machine, starting a mission shows the home screen's photograph for a moment, then the control room, already worn. There is no loading card.
2. On a slower machine, the loading card with its phosphor bar appears after about 300 ms and behaves as today.
3. On a retina laptop or a phone, the chips, scratches and wrinkle paint are as sharp as the text beside them.
4. The wear looks as it does today: the same rust, grime and chips in the same places.
5. In a browser without WebGL2, the rooms show their plain paint.

## Phase 1 — Prototype one panel

One panel's wear, drawn by WebGL2 into pieces and encoded by the pool, next to today's version, with its time measured.

- [x] **Capture today's wear.** Before anything is routed, run the dev server and, at devicePixelRatio 1, save today's wear pictures into the scratchpad for Phase 3's option A: a panel (the control room's largest), a wall plate, a dial, a lever, a plate, a button and a screen's glass.
- [x] **Picture entry.** In `src/components/rooms/png_encoder.ts`, add an entry that takes a piece as an `ImageBitmap` and its size, and hands a copy of it to a thread, which draws and encodes it; the page encodes it through a 2D canvas where there are no threads or the thread fails. It replaces the raw-pixels entry. `encodePng` keeps its signature. Cases in `tests/components/rooms/png_encoder.test.ts`, the raw-pixels ones replaced.
- [x] **WebGL2 context.** Add `src/components/rooms/wear_gl.ts`. It makes one shared WebGL2 context on an `OffscreenCanvas` (or a detached canvas), compiles shaders, and hands a drawn piece over as an `ImageBitmap` for the encoder pool's picture entry. Handle `webglcontextlost` by returning `null` pieces.
- [x] **Port one panel.** Port the control room's largest panel's wear:
  - the wrinkle tile and rubbed surface as fragment shaders;
  - the chips, streaks and scratches planned by `panelWear` (unchanged, on the processor), drawn as triangles.

  This decided how marks are drawn (see Decisions).
- [x] **Measure.** In Chrome, time painting that panel at 1× and 2×, old painter against new.
- [x] **Verify.** The new panel's time at 2× is below the old one's at 1×, and it looks the same by eye in a side-by-side screenshot. If not, stop and report: see Go/no-go.

## Phase 2 — Port every painter

Panels, walls and parts are all painted by WebGL2 at up to 2×. The processor drawing is replaced in place; today's look survives only as the pictures captured at this phase's start.

- [ ] **Re-capture today's wear.** Before anything is routed, capture today's wear again as in Phase 1's capture step (dev server, devicePixelRatio 1, viewport 1600×900, the same seven items), into the scratchpad, for Phase 3's option A: Phase 1's captures sat in a temporary folder, and the wear may have changed during the pause.
- [ ] **Panels.** Route `src/components/rooms/panel_paint.ts`'s panel wear and wrinkle texture through `wear_gl.ts`, keeping `piecesInTurns`, `inTurn` and the give-up rules.
- [ ] **Walls.** Route `src/components/rooms/bulkhead_paint.ts` through `wear_gl.ts`, keeping its piece-per-turn painting.
- [ ] **Parts.** Route `src/components/rooms/part_paint.ts` through `wear_gl.ts`:
  - the part's drawing, still rasterised from its SVG, is uploaded as a texture;
  - material reading and edge distances are done in shaders;
  - `v-worn`, the drawings' `<image>` pieces and the screens' glass keep receiving the same `Piece` lists.
- [ ] **Raise the cap.** Set `MOST_PIXELS_PER_CSS_PIXEL` to 2 in `panel_paint.ts`, updating its comment.
- [ ] **Unit tests.** Add tests with WebGL stubbed:
  - `tests/components/rooms/wear_gl.test.ts`:
    - "should give no pieces where WebGL2 is missing, so the plain paint shows";
    - "should give no pieces once the context is lost, and paint again once it is restored";
  - in `tests/components/rooms/panel_paint.test.ts`, "should paint at twice the density on a screen of 2 or more device pixels per CSS pixel, and no finer".

  Keep every existing painter test passing; adapt a stub only where the code it stubs moved, without weakening any assertion.
- [ ] **Verify.**
  - Run the targeted test files under `tests/components/rooms/`, then `npm run build`.
  - In Chrome, check every room at devicePixelRatio 1 and 2 (DevTools device toolbar): the wear shows and the console shows no errors.

## Phase 3 — Side-by-side approval

The user has approved the new wear's look.

- [ ] **Build the comparison.** Build an artifact page in the scratchpad (not the repository). It shows, for a panel, a wall plate, a dial, a lever, a plate, a button and a screen's glass:
  - today's wear at 1× (option A), from the pictures captured at Phase 2's start;
  - the WebGL2 wear at 1× (option B);
  - the WebGL2 wear at 2× (option C).

  Label the options, give one-line captions, mark B and C as the recommendation, and use the project's own styles and sizes. Publish it.
- [ ] **Verify.** The user approves the look, or names what to change. Record the artifact's link and the approval date in Decisions above.

## Phase 4 — Delete the processor painter

Only the WebGL2 path is left.

- [ ] **Remove the old code.** Remove from `panel_paint.ts`, `bulkhead_paint.ts` and `part_paint.ts` the processor-side drawing, and the per-pixel loops that the shaders replaced in `panel_wear.ts`, `bulkhead_wear.ts` and `part_wear.ts`. Keep the mark planning (seeded chips, streaks, rivets and the like), which the shaders draw from.
- [ ] **Remove dead tests.** Remove the tests of the deleted per-pixel functions only. For each one removed, name in the report the shader-path test or browser check that now covers its behaviour. No test of a kept behaviour is deleted.
- [ ] **Verify.** `npm run lint`, `npm test` and `npm run build` pass, and a search for the removed function names in `src/` finds nothing.

## Phase 5 — The loading card only when slow

A loading that finishes within about 300 ms never shows the card.

- [ ] **Faster run-out.** In `src/components/hud/loading_gauge.ts`, make the bar reach the end about 0.1–0.15 s after the last room is done, never before it, still without a jump. Add to `tests/components/hud/loading_gauge.test.ts`: "should reach the end within 0.15 s of the last room being done".
- [ ] **Delay the card.**
  - In `src/components/hud/loading_screen.vue`, show the photograph at once but the card (phosphor bar and status line) only after 300 ms.
  - In `src/components/screens/game_screen.vue`, if every room is painted before the card shows, start the mission without waiting for the bar's 200 ms hold at full.
  - Keep the lesson's guard: a card that has shown still holds full for 200 ms.
- [ ] **Tests.**
  - In `tests/components/hud/loading_screen.test.ts`: "should show the card only once loading has run past 300 ms".
  - In `tests/components/screens/game_screen.test.ts`: "should start the mission without the bar's hold when every room was painted before the card showed".
  - Keep "should hold the mission behind the loading screen until its bar is full" passing for a loading that runs past 300 ms.
- [ ] **Verify.** Run the three test files. In Chrome, check a fast loading (no card) and a slow one: throttle the CPU 6× in DevTools and check the card shows, fills, reaches the end soon after the last room and shows full for a moment.

## Phase 6 — Docs and final checks

The docs describe the new painter and loading, and the project checks pass.

- [ ] **Spec.** In `docs/specs.md`:
  - update the loading screen paragraph: the card shows only past about 300 ms, and a loading that never showed the card skips the hold;
  - note that without WebGL2 the rooms show plain paint.
- [ ] **AGENTS.md.** In `AGENTS.md`'s layout, describe the `components/rooms/` line's wear as worked out and drawn on the graphics card with WebGL2 (`wear_gl.ts`), then encoded into PNG pictures by the encoder pool. Remove wording the deletion made untrue.
- [ ] **Lessons and crew notes.**
  - In `docs/lessons.md`, update the guards that name removed functions or the 1× cap.
  - In `docs/crew_play.md`, check whether a background tab still stops painting under WebGL2, and update its line if not.
- [ ] **Project checks.** Run `npm run lint:fix`, `npm test` and `npm run build`, then the `delta-review` skill on every file changed in this stage, and re-run the targeted tests if it applies fixes.
- [ ] **Verify in the browser.**
  - Run `npm run dev -- --port 5199`. In a new tab, measure navigation-to-mission three times on a quiet machine, and compare with the stage 1 and stage 2 figures.
  - Play a solo mission through a hit and a fire, checking the wear stays put under the shake and the smoke.
  - Close the tab and stop the server.

## Tests

- Unit (Vitest, happy-dom, WebGL stubbed):
  - `tests/components/rooms/wear_gl.test.ts` (missing WebGL2, lost context);
  - `tests/components/rooms/png_encoder.test.ts` (the pixels entry);
  - `tests/components/hud/loading_gauge.test.ts` (run-out within 0.15 s);
  - `tests/components/rooms/panel_paint.test.ts` (2× cap);
  - `tests/components/hud/loading_screen.test.ts` (card after 300 ms);
  - `tests/components/screens/game_screen.test.ts` (no hold when the card never showed, the existing hold test for slow loadings).
- Regression: every existing test under `tests/components/rooms/` that covers kept behaviour.
- Project checks: `npm run lint:fix`, `npm test`, `npm run build`, `delta-review`.
- Manual (Chrome):
  - every room at 1× and 2×;
  - a fast and a 6× CPU-throttled loading;
  - loading time, three runs;
  - a mission through a hit and a fire;
  - no console errors.
- Approval: the side-by-side artifact, approved by the user.

## Risks

- **Marks may be hard to port.** Chips, scratches and streaks are 2D canvas paths with thousands of fills and strokes. Drawn as triangles they may look different at the edges. Phase 1's prototype and Phase 3's approval catch it early.
- **The 32-bit float noise may differ visibly.** Integer hashes in the shader (rather than float ones) keep it close; check in Phase 3.
- **Readback and encoding may eat the gain.** Reading each piece back from the graphics card, then PNG encoding at 2×, could cost back much of the saving: encoding four times the pixels is unverified. Notice it in Phase 1's measurement.
- **The context may be lost on weak or mobile GPUs.** Handled by plain paint, but a loss mid-loading must not hang the loading. Covered by the lost-context test.
- **Phones may run short of memory at 2×,** with pictures shown and decoded. Check on a phone or with DevTools' memory panel at 2× in the largest room (the control room).
- **Unverified:** that WebGL2 painting brings a typical laptop's loading under 300 ms. On the measurement laptop the other 2.8 s or so found in stage 2 remain (estimate, before the bar fix), so the card will still show there unless stage 2's fixes landed.

## Interactions with other planned features

- `stage-1-background-png-encoding.md` builds `src/components/rooms/png_encoder.ts`, which this stage's painter uses to turn pieces into PNGs.
- `stage-2-loading-time-breakdown.md` may lead to fixes in room components before this stage. Re-read its Findings before Phase 2, as they may touch the same files.

## Done when

- [ ] The user approved the side-by-side artifact, and its link is recorded in Decisions.
- [ ] Panels, walls and parts are painted by WebGL2 at up to 2×, and the processor painter's drawing code is gone.
- [ ] Without WebGL2, or after losing the context, rooms show plain paint and loading still finishes.
- [ ] A loading that finishes within about 300 ms shows no card; a slower one shows the card as before.
- [ ] `npm run lint`, `npm test` and `npm run build` pass.
- [ ] `docs/specs.md`, `AGENTS.md`, `docs/lessons.md` and `docs/crew_play.md` match the code.
- [ ] The loading time is measured three times and recorded below.

## Go/no-go points

- **After Phase 1.** If the WebGL2 panel at 2× isn't faster than the processor one at 1×, the speed promise fails. Ask the user whether 2× sharpness alone justifies the rest, or stop and keep stage 1's gain.
- **After Phase 3.** If the user rejects the look and the fix needs re-tuning, stop. Re-tuning was turned down, so it needs a new decision. Stopping here means reverting Phase 2's routing by hand, as no switch back is kept.
- **Measured loading time after this stage:** _(record here)_.
