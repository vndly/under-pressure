# How the wear is painted

Why the rooms' worn paint is worked out and drawn as it is: the decisions, measured costs and known limits. Taken from the plan that moved the painting onto the graphics card (finished 2026-12-13).

## Decisions

- **WebGL2, one path.** `wear_gl.ts` works out and draws the wear of panels, walls and parts; the processor painter is gone, so there is one wear implementation. WebGPU was passed over: not shipped in Chrome or Firefox on Linux (as of Nov 2025), and it gives no adapter on the measurement laptop (ANGLE on Mesa, Intel UHD 620).
- **No fallback painter.** Without a WebGL2 context, or once it is lost, the rooms show their plain, unworn paint, and loading still finishes. `wearDrawable()` is asked first, so nothing reads a drawing or plans its wear when it couldn't be drawn.
- **Same formulas, same settings.** The shaders port the wear modules' formulas and the wear lab's amounts (`FINISH` in `panel_wear.ts`, `PART_FINISH` in `part_wear.ts`). The graphics card computes in 32-bit floats; at 1× the look matched the old painter to a mean of 0.3/255 over a panel's paint, 0.01% of pixels over 8/255. Approved side by side on 2026-12-13: https://claude.ai/artifact/W7SH9iASgyTqMvNAgiKoxm
- **Planning stays on the processor.** The wear modules still plan the seeded marks (chips, scratches, streaks, blooms, a wall's plates, rivets and low grime), and the shaders draw from them. A part's marks are placed from a copy of its drawing read at 1× (`partMarksSteps`), so they sit where they always did at any density; the shaders read materials and edge distances again for the drawn pixels.
- **Marks are triangles.** Blooms are quads faded from their centre in the shader, streaks bands down their length, chips fans from their centre, scratches strips with round ends; edges smoothed by multisampling. The panel's grime is worked out every 4 CSS pixels into a small texture and smoothed.
- **Pieces go to the encoder as pictures.** Each drawn piece is handed over as an `ImageBitmap` that an encoder thread copies and encodes into a PNG (`encodePicture` in `png_encoder.ts`); a copy stays on the page, so a failed thread can still encode it there. Raw pixels were tried first and cut: Chrome copying each piece's pixels from the GPU process into the page took 83 ms of main thread for 27 pieces of 384×384, against 3 ms as pictures.
- **Kept wear stays compressed PNG** at blob: addresses: about 9 MB for six rooms at 1×, against about 74 MB as raw pixels.
- **Once per CSS pixel on every screen.** 2× was built and turned down at the side-by-side: loading about 1 s longer (6.3 s against 5.2 s), four times the pictures' memory, and further from the old look (logged in `docs/rejection.md`). The drawing code still takes any density (`MOST_PIXELS_PER_CSS_PIXEL` in `panel_paint.ts`).
- **The loading card only when slow.** Every room is still painted before the mission starts. The photograph shows at once; the card with its bar only once loading has run past 300 ms. A loading done before the card showed starts the mission at once; a card that has shown holds its full bar 200 ms, counted from when the card shows.
- **The bar's run-out is an even glide.** Once every room is done the bar covers what is left in at most 0.12 s, at a constant speed never slower than it was going (`loading_gauge.ts`). A spring stiff enough to end within 0.15 s moved 0.026 of the bar a frame, past the 0.02 the no-jump tests allow; the glide moves at most 0.015 on the measured room times, more when the last room paints much faster than the others.

## Measured

Chrome 159 on Linux, i7-8650U, Intel UHD 620, dev server, page 1920×966 at 1×, navigation to the loading screen leaving:

| # | When | Loading |
| :--- | :--- | :--- |
| 1 | Before moving PNG encoding to threads | 8.5–8.9 s |
| 2 | With PNG encoding in threads | 7.69 s median |
| 3 | Wear on the graphics card, 2026-12-13 | 3.56 s median (3.48, 3.56, 3.61 s) |

On that laptop the card still shows (about 0.53 s after navigation): even a second loading with every picture kept takes about 1.6 s. A loading under 300 ms is checked only by the game screen's test.

## Known limits

- **Tests can't run WebGL.** They run in happy-dom with WebGL stubbed, so the shaders' look is checked in the browser only; `wear_gl.test.ts` covers a missing WebGL2 and a lost context.
- **A background tab stops painting**, as the loading and the painter wait on animation frames (see `docs/crew_play.md`).
