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

## Facts checked in the code

Read and measured 2026-12-12, on the dev server: Chrome 159 on Linux, i7-8650U, Intel UHD 620, 1920×966 at devicePixelRatio 1, quiet machine, before stage 1.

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

- [ ] **Take traces.** Run `npm run dev -- --port 5199` in the background. Open a new Chrome tab at `http://localhost:5199/play` and record a full DevTools Performance trace (with screenshots off, and "Enable advanced paint instrumentation" off) from navigation to the mission showing. Take three traces; keep the median one in the scratchpad, not the repository.
- [ ] **Attribute the time.** From the median trace's Bottom-up and Main thread views, sum per room:
  - Vue mounting and patching;
  - Recalculate Style and Layout;
  - Paint, Composite and Rasterize;
  - garbage collection;
  - SVG parsing and image decode;
  - the wear painter's own JS;
  - idle.
- [ ] **Compare a production build.** Run `npm run build` and `npm run preview -- --port 5198`, and take one trace the same way.
- [ ] **Verify.** The attributed causes sum to within 10% of the measured loading time in both builds. Close the tabs and stop both servers by their process ids.

## Phase 2 — Record findings and candidate fixes

This file holds a findings table and a list of fixes, each with its expected saving.

- [ ] **Findings table.** Add a "Findings" section at the end of this file:
  - a numbered table of cause, time in dev, time in the production build, and the room where it is largest;
  - the date and machine.
- [ ] **Candidate fixes.** For each cause over 0.3 s, list one or more fixes with:
  - the files they would touch;
  - the expected saving;
  - whether stage 3's graphics-card painter would remove the cause anyway.
- [ ] **Verify.** Each candidate names a measured cause from the table, and nothing in the list is a guess presented as a fact (estimates are marked as estimates).

## Tests

- Manual (Chrome): three dev-server traces and one production-build trace of a solo loading on a quiet machine.
- No automated tests: this stage changes no code.

## Risks

- **A noisy machine skews the numbers.** Other processes running tests or lint doubled the time in an earlier measurement. Check the machine is quiet (no test runs or builds) before each trace.
- **Tracing slows the run.** Compare the traced total with an untraced run of 8.5–8.9 s (or stage 1's new figure); if it is over 20% slower, take lighter traces.
- **Hot reload can serve mixed code.** Another session editing files meanwhile could serve changed code between runs. Trace on a clean working tree, or on the production build.

## Open decisions

- **Which fixes to make, and when.** Decided after Phase 2, from the measured savings. Options:
  - Fix the large ones before stage 3. This gives the most loading time back soonest, but may touch room components stage 3 also changes.
  - Go straight to stage 3. The graphics-card painter comes sooner, and the loading stays at about 4 s on the measurement laptop.
  - Stop the plan. The wear stays at 1× and the loading time stays where it is.
  - Recommendation: fix any single cause over 0.5 s that stage 3 would not remove, then start stage 3.

## Done when

- [ ] Three dev traces and one production trace are taken on a quiet machine.
- [ ] The Findings table attributes the loading time to causes within 10% of the measured total.
- [ ] Every cause over 0.3 s has at least one candidate fix with its expected saving.

## Go/no-go points

- If the non-wear time turns out under 1.5 s, stage 3 alone brings loading near the 300 ms goal on fast machines. Go straight to stage 3.
- If one cause outweighs everything the graphics card would save, fix it first. Stage 3's value is then mostly the 2× sharpness, and the user should confirm it is still wanted.
