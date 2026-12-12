# Find out where the rest of the loading time goes

Tick a box when the step is implemented and verified.
Stage 2 of 3, after stage-1-background-png-encoding.md, before stage-3-webgl-wear.md

## Goal and scope

Before a mission starts, the game paints every room's worn paint ("wear") behind a loading screen. Moving the wear onto the graphics card (stage 3) would remove only about half of that time. The other 3–4 s on the measurement laptop is spent elsewhere: building each room, style and layout, reading the parts' SVG drawings, and time no one has yet explained. When this stage is done, that time is broken down by cause in a recorded table, with a list of candidate fixes, each with its expected saving. This stage measures and records; it changes no game code.

Whole plan: shorten the loading screen and make the wear sharper by moving its painting onto the graphics card (WebGL2), in three measured stages. The user can stop after any of them.

## Out of scope

- Fixing any cause found. Each fix is its own decision, made after this stage (see Open decisions).
- The graphics-card painter (stage 3).
- The production build's timings beyond one comparison run.
- Crew play's lobby loading, except noting whether it differs.

## Decisions

- **Measure before building the graphics-card painter.** The graphics card cannot remove this time, and it is about as large as what the graphics card can remove.
- **Each stage is measured, and the user can stop after any of them.**
- **No game code changes in this stage.** Probes and scratch configs live outside the repository's tracked files.
- **Traces are scripted, not taken by hand** (settled 2026-12-12). Claude's Chrome tools can't drive DevTools' Performance panel. A scratch Node script in the scratchpad starts a separate Chrome 159 window over the DevTools protocol (fresh profile, no extensions, the player's name set in its storage), records the same trace events DevTools records, CPU samples included, and saves trace files that open in DevTools. A second script sums the causes. Each room's end is marked in the trace by an injected watcher on the loading screen's "Rooms ready" counter. No game code changes. Chosen over the user recording the traces by hand.
- **The baseline is re-timed untraced first** (settled 2026-12-12). Stage 1's quiet-machine time was not recorded, and the 8.5–8.9 s figure predates stage 1. The same script times three untraced loadings, and their median becomes the baseline for the 20% tracing-slowdown check.
- **Traces are taken in two passes** (settled 2026-12-12). With CPU samples on, a trace slowed the loading by about 45% (11.6–12.0 s against 8.15–8.21 s untraced), over the 20% limit; without them, by 5–11%. Three light traces without samples give the breakdown by cause. Two sampled traces only split JS time into the wear painter, Vue and other JS; that split is applied to the light traces as fractions and marked as an estimate. Chosen over dropping the split, or keeping the heavy traces.
- **The baseline was re-timed on a quieter machine** (settled 2026-12-12). A tab in the user's own Chrome kept about a quarter of a core busy, and the untraced loading drifted from 7.70 to 8.2 s. The user closed it, and the baseline and every trace were then taken in the same quiet conditions.
- **Next: fix the bar's run-out, then stage 3** (decided 2026-12-12, after Phase 2). Of the 7.69 s loading, about 5.6 s traced is the wear painter on the main thread, which stage 3 removes for the most part. What stage 3 keeps is about 3.2 s traced (about 2.8 s untraced, estimate), over the 1.5 s go-straight line, and no single cause outweighs stage 3's saving. The largest cause it keeps is the bar running out and holding full after the last room (about 0.55 s), so that is fixed first, as its own change (candidate fix 5), then stage 3 starts. Chosen over going straight to stage 3, painting the wear in the background threads instead of on the graphics card (logged in `docs/rejection.md`), and stopping the plan.
- **The 10% check covers unexplained time** (settled 2026-12-12). Idle counts as a cause, so the causes always add up to the total. The check is instead that main-thread time matching none of the listed causes ("other") stays under 10% of the loading time.

## Facts checked in the code

Read and measured 2026-12-12, on the dev server: Chrome 159 on Linux, i7-8650U, Intel UHD 620, 1920×966 at devicePixelRatio 1, quiet machine, before stage 1.

- **Correction 2026-12-12: stage 1 is done.** PNG encoding now runs in background threads where the browser allows. The figures below predate it, and its quiet-machine time was not recorded (it saved about 0.5 s on a busy machine).

- **How loading works.** `src/components/screens/game_screen.vue` stands the crew in each room bow to stern, mounting it. It waits for `whenPaintingDone()` (`src/components/rooms/picture_shelf.ts`), marks the room ready, then starts in the control room once the bar of `src/components/hud/loading_screen.vue` has shown full for 200 ms.
- **Total:** 8.5–8.9 s. Rooms took about 1.8 s (control), 1.2 (pilot), 1.2 (engine), 0.85 (maintenance), 1.1 (mining) and 1.3 (damage control). The bar's glide and its 200 ms hold add about 0.75 s.
- **Sampled JS profiler over the 7.56 s painting window:**

| # | Stage | Time |
|---|---|---|
| 1 | Wear maths | 0.92 s |
| 2 | Painting-side JS | 1.53 s |
| 3 | Canvas calls as issued | about 0.28 s |
| 4 | Rasterising inside `toBlob` | 1.17 s |
| 5 | `getImageData` | under 0.04 s |
| 6 | Vue and other JS | about 0.33 s |
| 7 | No JS on the stack | 3.28 s |

  The 3.28 s with no JS on the stack splits into PNG encoding (about 0.8 s, an estimate), measured idle (0.66 s) and about 1.8 s not attributed: style, layout, paint, garbage collection and SVG parsing are suspected, unverified.
- **Part drawings:** 97 of them go through an SVG blob, then an image decode, then `drawImage`. Their decodes summed to about 0.25–0.4 s of waiting.
- **Under load from another process,** the total doubled, with one to three stalls of about 1 s where no frame came while the main thread was free. Cause unknown.

## Phase 1 — Trace a loading

A Chrome performance trace of a solo loading on a quiet machine, with every millisecond of the window attributed to a cause.

- [x] **Time an untraced baseline.** Run `npm run dev -- --port 5199` in the background. With the scratch script, time three untraced loadings of `http://localhost:5199/play`, from navigation to the loading screen leaving, after one warm-up loading. Record the median here as the baseline.
  - Measured 2026-12-12, dev server, page 1920×966 at devicePixelRatio 1: 7.62, 7.70, 7.72 s; re-timed after the user closed a busy tab (see Decisions): 7.67, 7.69, 7.90 s, and 7.64, 7.77 s between traces. **Baseline: 7.69 s** (8.5–8.9 s before stage 1). Rooms were ready at about 2.0, 3.0, 4.0, 4.8, 5.8 and 6.9 s; the loading screen was shown from about 0.2 s.
- [x] **Take traces.** With the scratch script, record three light traces of the same loading (DevTools' timeline events, no CPU samples, screenshots off, advanced paint instrumentation off), from navigation to the mission showing, and two sampled traces for the JS split (see Decisions). Keep the median light trace in the scratchpad, not the repository.
  - Light categories: DevTools' timeline events, plus `v8.execute`, `blink` and `mojom`, without which the canvas flush, the picture addresses and microtasks went unexplained (found with one exploratory trace with many more categories). Light traces 8.46, 8.76 and 8.87 s (median 8.76 s, +14% over the baseline). Sampled traces 11.15 and 11.25 s, each in a fresh Chrome, since a second sampled trace in the same Chrome hung.
- [x] **Attribute the time.** From the median trace's Bottom-up and Main thread views, sum per room:
  - Vue mounting and patching;
  - Recalculate Style and Layout;
  - Paint, Composite and Rasterize;
  - garbage collection;
  - SVG parsing and image decode;
  - the wear painter's own JS;
  - idle.
  - Summed by the scratch analyser from each main-thread event's own time, with rooms cut at the loading screen's "Rooms ready" counter. Two causes outside this list came out large and are counted on their own: the canvas flush and pixel read-back, and registering the pictures' addresses. See Findings.
- [x] **Compare a production build.** Run `npm run build` and `npm run preview -- --port 5198`, and take one trace the same way.
  - Untraced 7.38, 7.45, 7.58 s (median 7.45 s); traced 8.24 s (+10.6%). The JS split came from two sampled traces of a source-mapped copy of the same build (`vite build --sourcemap`, into the scratchpad, code identical but for file hashes), served in its place, since Vite allows one preview server per project.
- [x] **Verify.** In both builds, main-thread time matching none of the listed causes is under 10% of the loading time, and the traced total is within 20% of the untraced baseline. Close the Chrome windows and stop both servers by their process ids.
  - Unexplained: 0.56 s of 8.76 s (6.4%) in dev, 0.50 s of 8.24 s (6.1%) in production. Traced against untraced: +14% dev, +10.6% production. Every server was stopped, and each trace Chrome closed itself.

## Phase 2 — Record findings and candidate fixes

This file holds a findings table and a list of fixes, each with its expected saving.

- [x] **Findings table.** Add a "Findings" section at the end of this file:
  - a numbered table of cause, time in dev, time in the production build, and the room where it is largest;
  - the date and machine.
- [x] **Candidate fixes.** For each cause over 0.3 s, list one or more fixes with:
  - the files they would touch;
  - the expected saving;
  - whether stage 3's graphics-card painter would remove the cause anyway.
- [x] **Verify.** Each candidate names a measured cause from the table, and nothing in the list is a guess presented as a fact (estimates are marked as estimates).

## Tests

- Scripted (Chrome 159 over the DevTools protocol): three untraced timings, three dev-server traces and one production-build trace of a solo loading on a quiet machine.
- No automated tests: this stage changes no code.

## Risks

- **A noisy machine skews the numbers.** Other processes running tests or lint doubled the time in an earlier measurement. Check the machine is quiet (no test runs or builds) before each trace.
- **Tracing slows the run.** Compare the traced total with the untraced baseline timed in Phase 1; if it is over 20% slower, take lighter traces.
- **Hot reload can serve mixed code.** Another session editing files meanwhile could serve changed code between runs. Trace on a clean working tree, or on the production build.

## Done when

- [x] Three dev traces and one production trace are taken on a quiet machine.
- [x] The Findings table attributes the loading time to causes, leaving under 10% of it unexplained.
- [x] Every cause over 0.3 s has at least one candidate fix with its expected saving.

## Go/no-go points

- If the non-wear time turns out under 1.5 s, stage 3 alone brings loading near the 300 ms goal on fast machines. Go straight to stage 3.
- If one cause outweighs everything the graphics card would save, fix it first. Stage 3's value is then mostly the 2× sharpness, and the user should confirm it is still wanted.

## Findings

Measured 2026-12-12: Chrome 159 on Linux, i7-8650U, Intel UHD 620, page 1920×966 at devicePixelRatio 1, quiet machine (the user closed a busy tab first). Dev: median of three light traces (8.76 s traced, 7.69 s untraced). Production: one light trace (8.24 s traced, 7.45 s untraced). Times are main-thread seconds from navigation to the loading screen leaving, as traced, so they run about 14% (dev) and 11% (production) above untraced. Traces and scripts are in the scratchpad (`trace/light-2.json`, `trace/prod-1.json`, `trace/run.mjs`, `trace/analyze.mjs`).

| # | Cause | Dev | Production | Largest in |
|---|---|---|---|---|
| 1 | Wear painter's JS: wear maths (`part_wear.ts`, `panel_wear.ts`, `bulkhead_wear.ts`) | 2.05 s (estimate) | 2.01 s (estimate) | control, 0.88 s of wear JS in all |
| 2 | Wear painter's JS: painting side (`panel_paint.ts`, `part_paint.ts`, `bulkhead_paint.ts`, issuing canvas calls), colour strings included | 1.49 s (estimate) | 1.32 s (estimate) | control (wear JS as a whole) |
| 3 | Of which colour strings (`colorChannels`, `rgbaText` in `canvas_support.ts`) | 0.38 s (estimate) | 0.22 s (estimate) | control (wear JS as a whole) |
| 4 | Canvas flush and pixel read-back: the processor canvases rasterising their queued drawing at the end of each frame (about 1.2 s) and on `getImageData` before the hand-off to the encoder threads | 1.40 s | 1.39 s | even, 0.21–0.26 s per room |
| 5 | JS tasks with no script frame in the samples (engine and native work inside the painter's tasks; not identified) | 0.67 s (estimate) | 0.62 s (estimate) | control, 0.22 s |
| 6 | Idle, nearly all after the last room: the bar running out and its 200 ms hold | 0.73 s (0.56 s after the last room) | 0.64 s (0.51 s) | after the last room |
| 7 | Tasks with nothing inside them in the trace (unexplained) | 0.56 s (6.4%) | 0.50 s (6.1%) | control, 0.11 s |
| 8 | Paint, composite and the rendering lifecycle | 0.37 s | 0.33 s | control, 0.11 s |
| 9 | Registering the pictures' blob: addresses | 0.29 s | 0.28 s | control, 0.09 s |
| 10 | Vue mounting and patching | 0.26 s | 0.20 s | control and startup, 0.05 s each |
| 11 | Recalculate Style and Layout | 0.32 s | 0.29 s | control, 0.07 s |
| 12 | SVG parsing and image decode | 0.18 s | 0.18 s | control, 0.05 s |
| 13 | Resource fetches (module and picture loads) | 0.17 s | 0.18 s | control, 0.04 s |
| 14 | Garbage collection | 0.17 s | 0.18 s | control, 0.06 s |
| 15 | Canvas displays (chart contours, sonar) | 0.11 s | 0.11 s | control, 0.09 s |
| 16 | Other JS | 0.01 s | 0.01 s | — |

- **The main thread is saturated while rooms paint.** Idle inside the six rooms totals under 0.2 s, so a saving on the main thread shortens the loading almost one for one.
- **Off the main thread, in parallel:** the encoder threads were busy 2.81 s in all, the GPU process's main thread 3.10 s and the renderer's thread pool (image decoding) 1.18 s (dev, sampled trace). None of them holds up the loading while the main thread is saturated.
- **Per room (dev, wall time):** startup 0.21 s (production 0.10 s), control 2.07, pilot 1.16, engine 1.26, maintenance 0.84, mining 1.16, damage control 1.29, after the last room 0.78 s.
- **Estimates:** rows 1–3 and 5 split the traced JS time by the shares of CPU samples in two sampled traces per build (production through source maps); the samples inflate the run, so the shares are estimates.
- **Not counted:** the stalls of about 1 s seen under load (Facts) were not reproduced on the quiet machine; a second sampled trace in the same Chrome hung, cause unknown.

### Candidate fixes

1. **Wear maths (row 1, about 2.0 s).**
   - Stage 3's graphics-card painter removes it.
   - Or paint the pieces in the encoder threads, on `OffscreenCanvas`, with the maths beside them. Files: `panel_paint.ts`, `panel_wear.ts`, `part_wear.ts`, `part_paint.ts`, `bulkhead_paint.ts`, `bulkhead_wear.ts`, `png_encoder.ts`, `png_encoder_worker.ts`. Expected saving (estimate): rows 1, 2, 4 and most of 5 (about 5.6 s traced) move off the main thread, shared by up to 4 threads, so the loading could fall by about 2.5–3.5 s. Parts' SVG drawings would still be rasterised on the main thread (whether a worker can decode an SVG picture is unverified). Stage 3 would replace this painter, so it competes with stage 3 for the loading time, not for the 2× sharpness (2× would take about four times as long).
2. **Painting-side JS (row 2, about 1.4 s).**
   - Stage 3 removes most of it: no more processor fills, strokes or colour strings.
   - Or, without stage 3, keep each colour as numbers and build its `rgba()` text once per colour, not per mark. Files: `src/components/displays/canvas_support.ts` and the wear painters calling it. Expected saving (estimate): 0.2–0.35 s (row 3). Stage 3 would remove it anyway.
3. **Canvas flush and read-back (row 4, 1.4 s).**
   - Stage 3 removes the processor rasterising, but its read-back of the graphics card's pixels for the encoder threads stays, at a cost not measured.
   - Or fix 1's thread painting moves it off the main thread (same files and saving, counted there).
4. **JS tasks with no script frame (row 5, about 0.65 s).** Not identified; await and promise overhead per piece is a guess. Candidate: paint several pieces per turn, with fewer awaits. Files: `panel_paint.ts` (its turns), `picture_shelf.ts`. Expected saving: unknown, measure first. Stage 3 would likely remove most of it, as it lives in the painter's tasks (estimate).
5. **Idle after the last room (row 6, about 0.55 s).** The bar runs out to the end and holds full for 200 ms after the last room is painted. Candidate: let the bar arrive with the last room, and shorten its hold at full. Files: `src/components/hud/loading_gauge.ts`, `src/components/hud/loading_screen.vue`. Expected saving (estimate): 0.3–0.5 s. Stage 3 skips the hold only when its card never shows; on this laptop painting would still run past 300 ms, so the hold would stay (estimate).
6. **Unexplained tasks (row 7, about 0.55 s).** Many small tasks with nothing inside them in the trace, spread over every room. Candidate: fewer, larger turns (as in fix 4). Expected saving: unknown. Stage 3 would remove part of it (estimate).
7. **Paint, composite and lifecycle (row 8, about 0.35 s).** The rooms are rendered behind the loading screen while they paint. Candidate: keep them laid out but not painted while loading (`visibility: hidden` on the room view). File: `src/components/screens/game_screen.vue`. Expected saving (estimate): up to 0.2 s. Stage 3 would not remove it.
8. **Recalculate Style and Layout (row 11, 0.32 s dev, 0.29 s production).** Each picture that arrives changes a box's inline background layers, so the page restyles as pieces land (a likely cause, not verified). Candidate: set a box's wear layers once, when all its pieces are ready. Files: `part_paint.ts` (the `v-worn` directive), `src/components/rooms/station_panel.vue`, `src/components/rooms/bulkhead.vue`. Expected saving (estimate): up to 0.15 s. Stage 3 would not remove it, as it lays the pictures the same way.
