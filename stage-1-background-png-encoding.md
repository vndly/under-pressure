# Encode the wear pictures in background threads

Tick a box when the step is implemented and verified.
Stage 1 of 3, before stage-2-loading-time-breakdown.md

## Goal and scope

The worn paint ("wear") on every panel, wall and part is painted on small canvases, then turned into PNG pictures that the page shows. Today that PNG encoding runs largely on the page's main thread. When this stage is done, each piece's pixels are handed to a small pool of background threads (Web Workers), which encode the PNG and send it back. Everything that shows the pictures stays unchanged. A browser without workers, or a worker that fails, falls back to today's main-thread encoding. This stage also logs the design ideas passed over while planning.

Whole plan: shorten the loading screen and make the wear sharper by moving its painting onto the graphics card (WebGL2), in three measured stages. The user can stop after any of them.

## Out of scope

- Moving any wear maths or drawing onto the graphics card (stage 3).
- Finding out what the rest of the loading time is (stage 2).
- Showing the pictures as canvases on the page instead of image addresses: rejected, because it would keep raw pixels for six rooms (see Decisions).
- Raising the wear above 1 pixel per CSS pixel (stage 3).
- Lighting: a graphics-card renderer for whole rooms, a lamp that swings after a hit, and smoke you can see through. All passed over, and logged in Phase 1.
- The unexplained one-second stalls seen while another process loaded the machine. Noted here, not investigated.

## Decisions

- **Kept wear stays compressed PNG at blob: addresses.** Kept for all six rooms, the pictures are about 9 MB at 1×. As raw pixels they would be about 74 MB at 1× and about 300 MB at 2× (estimate: 4 bytes a pixel). Browsers have already run short of canvases in this codebase (`docs/lessons.md`, "Let background canvas work give way").
- **Encoding moves to background threads, not away.** All four ways the pictures are used then stay as they are:
  - panels' CSS background layers (`station_panel.vue`);
  - the wall's layers (`bulkhead.vue`);
  - boxes worn with `v-worn` (inline `background-image`);
  - SVG `<image href>` inside the drawings' moving groups, and screens drawing the pictures onto their canvas (`part_paint.ts`).
- **This stage stands on its own and is measured.** Stage 3's graphics-card painter reuses the same encoder pool to turn its output into PNGs, so it is built first.
- **Pool size:** at most 4 threads, and never more than `navigator.hardwareConcurrency - 1` (at least 1). This choice changes nothing else.
- **Fallback:** where `Worker` or `OffscreenCanvas.convertToBlob` is missing, or a worker errors, the piece is encoded with `canvas.toBlob` on the main thread, as today.
- **Pieces stay at most 192 CSS pixels.** The existing turns, give-up rules and painting order are unchanged.

## Facts checked in the code

Read and measured 2026-12-12.

- **One choke point.** Every wear picture goes through `pictureOf(canvas)` in `src/components/rooms/panel_paint.ts` (`canvas.toBlob(..., 'image/png')` then `URL.createObjectURL`). Callers:
  - `paintPiece`, used by `paintPieces` (parts, via `part_paint.ts`) and `piecesInTurns` (walls, via `bulkhead_paint.ts`; panels);
  - `paintTexture`, the wrinkle tile.
- **Painting canvases are CPU-backed.** They are made with `willReadFrequently: true` (`blankCanvas` in `panel_paint.ts`), so `getImageData` on them is cheap: 175 calls took 0.03–0.04 s in all.
- **Tests stub the encoding.** `tests/components/rooms/panel_paint.test.ts` and `tests/components/rooms/part_paint.test.ts` stub `HTMLCanvasElement.prototype.toBlob`. happy-dom has no real `Worker` or `OffscreenCanvas` (unverified for this happy-dom version; check before relying on it).
- **Vite can build workers.** It supports `?worker` imports, and `vite/client` types are already in `tsconfig.app.json` and `src/env.d.ts`.
- **Measurement machine.** Chrome 159 on Linux, i7-8650U (4 cores, 8 threads), Intel UHD 620. Dev server, window 1920×966, devicePixelRatio 1. Measured on a quiet machine:

| # | Measurement | Value |
|---|---|---|
| 1 | Solo loading screen, navigation to mission | 8.5–8.9 s |
| 2 | Wear pieces made | 761 (18.4 MP, 9.2 MB of PNG, largest 192×192) |
| 3 | PNG encoding | about 0.75–0.85 s (estimate from re-encoding the same pieces); about half of it on the main thread |
| 4 | `createObjectURL` and colour strings | about 0.6 s |
| 5 | Rasterising the deferred canvas drawing inside `toBlob` | 1.17 s |
| 6 | Waiting between frames | not the bottleneck: removing every wait gave the same total |

- **Expected saving, unverified:** about 0.6–0.8 s of main-thread time.

## What the user sees

1. Starting a solo mission shows the same loading screen ("Getting the boat ready", the phosphor bar), for a shorter time if the saving holds.
2. Every room shows the same wear, pixel for pixel: the same PNGs, made elsewhere.
3. In a crew lobby, each seat's amber "painting" lamp turns green sooner.

## Phase 1 — Log the passed-over ideas

`docs/rejection.md` records every design option the user passed over while planning this work.

- [ ] **Log the ideas.** Add entries dated 2026-12-12 to `docs/rejection.md`, in its format (idea, date, why cut, what was chosen instead), under "Screens and look":
  - **Drawing whole rooms on the graphics card with real lighting** (a red emergency light, a lamp that swings after a hit, smoke you can see through). Why cut: it means rewriting every HTML/SVG room and control; the red emergency light already exists; the smoke hides 90% of a room on purpose, as a hazard. Instead: only the wear moves to the graphics card.
  - **A swinging-lamp light overlay, without the graphics card.** Why cut: passed over.
  - **WebGPU.** Why cut: no adapter in Chrome on Linux. Instead: WebGL2.
  - **Removing the loading screen entirely, or always showing it.** Instead: the card shows only when painting runs past about 300 ms.
  - **Wear at the screen's full density, or kept at 1×.** Instead: up to 2×.
  - **Re-tuning the wear, or matching it pixel for pixel.** Instead: the same look, approved side by side.
  - **Keeping the pictures as raw pixels** (canvases on the page or an uncompressed format), for all rooms or for the room on screen. Why cut: memory, about 300 MB at 2×. Instead: compressed PNG, encoded in background threads.
- [ ] **Verify.** Re-read the new entries against the file's header rules. Each has a date, why it was cut, and what was chosen instead.

## Phase 2 — The encoder pool

A tested module turns a piece's pixels into a PNG blob: in a background thread where it can, on the main thread otherwise.

- [ ] **Worker file.** Add `src/components/rooms/png_encoder_worker.ts`. It receives `{id, width, height, pixels}` (an `ArrayBuffer`, transferred), puts the pixels on an `OffscreenCanvas`, calls `convertToBlob({type: 'image/png'})` and posts back `{id, blob}`, or `{id, blob: null}` on failure. Follow the house style: JSDoc on every function, no semicolons, full names.
- [ ] **Pool module.** Add `src/components/rooms/png_encoder.ts`, exporting `encodePng(canvas: HTMLCanvasElement): Promise<Blob | null>`.
  - It reads the canvas's pixels with `getImageData` and transfers the buffer to the least busy worker.
  - It starts at most 4 workers (and at most `hardwareConcurrency - 1`, at least 1), lazily, on the first call. The worker is imported with `import PngEncoderWorker from '@/components/rooms/png_encoder_worker?worker'`.
  - It falls back to `canvas.toBlob(..., 'image/png')` where `Worker` or `OffscreenCanvas` is missing, or a worker errors. After a worker error, the pool stops using that worker.
- [ ] **Tests.** Add `tests/components/rooms/png_encoder.test.ts`, with a stubbed `Worker` class that answers messages. Cases:
  - "should encode on a background thread where workers exist";
  - "should fall back to the main thread where workers are missing";
  - "should fall back to the main thread for a piece whose worker failed";
  - "should start no more workers than the machine has cores to spare, and at most 4";
  - "should answer each piece with its own picture when several are under way".
- [ ] **Verify.** `npx vitest run tests/components/rooms/png_encoder.test.ts` passes; `npm run build` type-checks and builds the worker chunk (check `dist/assets/` for a separate worker file).

## Phase 3 — Wire the pool into the painters

Every wear picture is encoded through the pool, and nothing that shows pictures changes.

- [ ] **Use the pool.** In `src/components/rooms/panel_paint.ts`, change `pictureOf` to `await encodePng(canvas)`, then `URL.createObjectURL(blob)`. Keep its signature, so `paintPiece`, `paintTexture` and their callers stay unchanged.
- [ ] **Existing tests.** Run `npx vitest run tests/components/rooms/panel_paint.test.ts tests/components/rooms/part_paint.test.ts tests/components/rooms/bulkhead_paint.test.ts tests/components/rooms/station_panel.test.ts tests/components/rooms/bulkhead.test.ts tests/components/rooms/picture_shelf.test.ts`. They stub `toBlob`, which the main-thread fallback still calls under happy-dom. Fix any failure by repairing the code, never by weakening a test.
- [ ] **Docs.**
  - In `AGENTS.md`'s layout, add `png_encoder.ts` and `png_encoder_worker.ts` to the `components/rooms/` line ("the pool of background threads that turns the painted pieces into PNG pictures").
  - In `docs/lessons.md`, update the guard that says pieces are "turned into pictures" on the page, if its wording becomes untrue.
- [ ] **Project checks.** Run `npm run lint:fix` and fix what remains, then `npm test` and `npm run build`. Then run the `delta-review` skill on the changed files, and re-run the targeted tests if it applies fixes.
- [ ] **Verify in the browser.**
  - Run `npm run dev -- --port 5199` in the background and open a new Chrome tab at `http://localhost:5199/play`.
  - Measure navigation-to-mission three times on a quiet machine, and compare with the 8.5–8.9 s baseline.
  - Walk every room and check that the wear shows on panels, walls, plates, buttons, dials, levers, the tool cabinet and the screens' glass. The console shows no errors.
  - In DevTools' Sources/Threads, check that the worker threads are running.
  - Close the tab and stop the server.
  - Record the measured times in the Go/no-go section below.

## Tests

- Unit: `tests/components/rooms/png_encoder.test.ts`, the five cases in Phase 2.
- Regression: the existing painter and shelf tests listed in Phase 3, unchanged.
- Project checks: `npm run lint:fix`, `npm test`, `npm run build`, then `delta-review`.
- Manual (Chrome, dev server): loading time, three runs; the wear visible in every room; no console errors; workers present.

## Risks

- **The saving may be small or nothing.** PNG encoding was already partly off the main thread. Notice it in the Phase 3 timing; see Go/no-go.
- **Copying pixels costs something.** `getImageData` plus the transfer per piece should be small (canvases are CPU-backed; measured 0.03 s for 175 reads). Unverified at 761 pieces.
- **Browser support is unverified:** `OffscreenCanvas.convertToBlob` in a worker, in every target browser (Safari in particular). The fallback covers a missing API, not a slow one.
- **The worker might not bundle.** A `?worker` import with the `@` alias might not resolve in the production build. Notice it in the `npm run build` check.
- **Paint order could shift.** Pictures could finish in a different order than today. The shelf awaits each piece by its own promise, so order should not matter; the existing shelf tests guard it.

## Done when

- [ ] `docs/rejection.md` lists the passed-over ideas from Phase 1.
- [ ] Every wear picture is encoded in a worker where the browser has one, and on the main thread otherwise.
- [ ] `tests/components/rooms/png_encoder.test.ts` passes, and so do the existing painter tests, unchanged.
- [ ] `npm run lint`, `npm test` and `npm run build` pass.
- [ ] Every room's wear shows in Chrome, with no console errors.
- [ ] The loading time is measured three times and recorded below.
- [ ] `AGENTS.md` names the two new files.

## Go/no-go points

- **Measured loading time after this stage:** _(record here)_.
- If the saving is under about 0.3 s, keep the pool anyway: stage 3 needs it. Stage 2's investigation then matters more.
- If workers make the loading slower, keep the module but encode on the main thread by default, and reconsider before stage 3.
