# Autopilot: webgl-wear

Status: finished
Prepared 2026-12-12 23:58 · project `/home/max/Repositories/atomic/overpressure` · last commit `49b7726` Improvements
Plan: `stage-3-webgl-wear.md`
Baseline commands: `timeout 600 npm run lint`, `timeout 900 npm test`, `timeout 900 npm run build` (each run separately, so one failure doesn't hide the others)
Launch: `cd '/home/max/Repositories/atomic/overpressure' && systemd-inhibit --what=idle:sleep:handle-lid-switch --who=autopilot --why='autopilot: webgl-wear' claude '/common:autopilot autopilot-webgl-wear.md' --permission-mode bypassPermissions --chrome --disallowedTools "AskUserQuestion,Bash(git commit),Bash(git commit *),Bash(git push),Bash(git push *),Bash(git pull),Bash(git pull *),Bash(git fetch),Bash(git fetch *),Bash(git branch *),Bash(git switch *),Bash(git checkout -b *),Bash(git checkout -B *),Bash(git merge *),Bash(git rebase *),Bash(git remote *),Bash(git tag *),Bash(git -C *),Bash(sudo *)"`
Backup check job: none

## Report

**Outcome: finished with boxes open.** Phases 2 and 3 are done as far as the run could take them. Phase 3's approval, the Go/no-go after it, and Phases 4–6 wait for you.

**What changed** (all uncommitted, nothing staged):
- The wear on panels, walls and every part is now drawn on the graphics card with WebGL2 (`src/components/rooms/wear_gl.ts`). Panels, walls (plates, seams, rivets, grime, wrinkle) and parts are all drawn there, and parts read their materials and edge distances in shaders. The rest is routed through it: `panel_paint.ts`, `bulkhead_paint.ts`, `part_paint.ts`, and `part_wear.ts`, where parts' marks are still placed from a 1× copy.
- Sharp screens now get the wear at up to 2 device pixels per CSS pixel. The cap in `panel_paint.ts` went from 1 to 2.
- Without WebGL2 no wear is worked out at all, and rooms keep their plain paint. This was fixed after review.
- Tests:
  - New: `tests/components/rooms/wear_gl.test.ts`, covering no WebGL2 and a lost then restored context.
  - New in `panel_paint.test.ts`: a 2× density test, replacing the 1× one as the plan decided.
  - New in `part_paint.test.ts`: a test that parts aren't read when the wear can't be drawn.
  - Changed: the four painter test files stand in for the graphics card. Two timing tests count differently, and both still fail against code broken on purpose.
- Docs: `AGENTS.md` (the rooms line) and `docs/lessons.md` (two guards updated, one rule sharpened).
- Measured on this machine, 1600×900 window, one loading each:
  - Loading took 7.7 s with today's painter at 1×, 5.2 s on the graphics card at 1×, and 6.3 s at 2×.
  - At 1× every capture is within 1/255 of today's on average, and no pixel is more than 32/255 off.
- Checks: `npm test` passed (90 files, 1341 tests). `npm run build` passed. Lint is clean on the project; my scratch folder trips it, so lint with `--ignore-pattern 'autopilot-webgl-wear-scratch/**'` or delete the folder.

**How to test it by hand:**
1. Run `npm run dev` and start a solo mission (`/play`). Every room should look worn as before, and loading should be shorter.
2. On a retina screen, or with DevTools set to device pixel ratio 2, the chips and scratches should be as sharp as the text.
3. Open the comparison page, https://claude.ai/artifact/W7SH9iASgyTqMvNAgiKoxm, and pick A, B or C. Flip mode and the magnifier help spot differences.

**Boxes left unticked:**
- 3.2 Verify, your approval of the look. It's a manual test. The Go/no-go after Phase 3 waits on it.
- Phases 4–6, all marked `Skip (autopilot)`: outside this run.
- Done when: nothing ticked.
  - "Without WebGL2… rooms show plain paint and loading still finishes" is only partly shown. Tests cover no WebGL2 and a context lost between paintings, but not a context lost in the middle of a loading.
  - Lint, tests and build pass now, but Phases 4–6 will change code.

**Decided by autopilot:**
- Without WebGL2 no wear is worked out at all: the review fix, recorded in the plan's Decisions.

**Review findings left unfixed** (all unverified suspicions):
1. A browser whose off-page canvas gives no WebGL2 while a page canvas would (maybe Safari 16.x) gets no wear, because there is no retry.
2. First use compiles 8 shader programs, and a wall builds all its marks in one painting step. That may exceed the lessons' 12 ms per step guard; I didn't time it.
3. A worn box wider than the graphics card's largest texture at 2× gets no wear. The likely case is the room strip, on a GPU limited to 4096 px in a window over 2048 CSS px wide.

**Audit:** no test skipped or loosened. The 1× test was replaced as planned, and one frame bound was tightened. No secrets. Every changed file is accounted for.

**Noticed, not fixed:**
- In your Chrome profile `Default`, the dev app at localhost:5199 now has the player name "Tester". The name screen asked for one during the Claude in Chrome check.
- The scratch folder `autopilot-webgl-wear-scratch/` (captures, scripts, the throwaway Chrome profile, the page) is untracked. Delete it when you no longer need the captures.

## Run rules

- **Scope:** Phases 2 and 3 only, then Finish. The user: "build phases 2 and 3, then stop". Phases 4–6 are marked `Skip (autopilot)` in the plan and are never attempted. Phase 3's page is built and published; its approval (Phase 3's Verify box) is a manual test left for the user, and the Go/no-go after Phase 3 is not decided by the run.
- **Hard limits (kept as listed by the user, one lifted):** the run never commits, creates branches, pushes or touches any remote; never deploys or publishes, except the one private comparison artifact of Phase 3 (lifted by the user: "Yes, that private page only"); never sends messages or emails; never spends money or calls paid services beyond this session; never creates, changes or deletes anything outside the project root (installs into the project are fine, global installs are not); never changes Claude Code's settings, permissions or hooks (`.claude/settings*.json` included), or network, proxy, DNS or firewall settings; never reads, prints, changes, creates or rotates secrets, keys or tokens; never uses `sudo`. Staging (`git add`) is the only git write, as the skill says.
- **Publishing:** only the Phase 3 comparison page, through the claude-artifacts tools (read the `guide` tool's pages topic first), private to the user, never shared. Record its link in the plan's Decisions; leave the approval date for the user.
- **Scratch folder:** captures, scripts, the throwaway Chrome profile and the comparison page go in `autopilot-webgl-wear-scratch/` in the project root (untracked, never staged; an untracked `autopilot-*` path, so resumes accept it). Not the session scratchpad: it lives outside the project and is lost by a new session.
- **Browser:** Claude in Chrome in Chrome profile `Default` (named "Mauricio"; connection tested during preparation). Plus a scripted Chrome: a Node 24 script in the scratch folder (built-in WebSocket, no installs, nothing downloaded) launches `google-chrome` with `--remote-debugging-port` and `--user-data-dir=autopilot-webgl-wear-scratch/chrome-profile`, and over the DevTools protocol sets the viewport to 1600×900 and devicePixelRatio 1 or 2, saves wear pictures and screenshots to the scratch folder, and collects console messages. The user's own profile is never driven by the script. **Never close, stop, kill or restart the user's open Chrome instance** (user: "make sure you don't close the current chrome instance while you are running the work"): no `pkill`/`killall` on chrome, no stopping by name; the scripted Chrome is stopped only by the process ID the run logged for it, after checking that its command line still holds the throwaway `--user-data-dir`. In Claude in Chrome, close only the tabs the run opened, never the window or the last tab of another group. Log the scripted Chrome's process ID and command line as a background process; stop it by that ID. Steps using a browser: Phase 2's re-capture (scripted Chrome, before any routing), Phase 2's Verify (scripted Chrome at 1 and 2, and Claude in Chrome for a look at 1), Phase 3's build (WebGL2 pictures at 1× and 2× from the scripted Chrome). Dev server: `npm run dev -- --port 5199` in the background, logged, stopped by its process ID.
- **Credentials, services, sign-ins:** none needed. A solo mission (`/play`) needs no sign-in or database.
- **Manual tests:** Phase 2's Chrome check is replaced by the automated scripted-Chrome screenshots and console check written into its Verify box. Phase 3's Verify (the user's approval) is left for later.
- **Decisions settled while preparing** (written into the plan's Decisions): the 1× panel test is replaced by the 2× test ("Replace it with the 2× test"); parts' marks are placed from a 1× processor copy of materials and edge distances ("Keep a 1× processor copy"); walls and parts take the wrinkle tile as a GL texture; code the routing leaves unused is removed in Phase 2 only where lint or the type check flags it, the rest waits for Phase 4; captures live in the scratch folder; 2× checks use the scripted Chrome ("Scripted Chrome, throwaway profile"); baseline is lint, all tests and build ("Lint, all tests, build").
- **Project rules that still apply in Phase 2:** fix lines in `AGENTS.md`, `docs/lessons.md` and other docs that Phase 2's changes make untrue (for example the lessons guard naming wear once per CSS pixel), and add a lessons rule for any bug fixed. `delta-review` once per phase on only that phase's files (Phase 3 changes no repository file, so it has none).
- **Stage 2's Findings were re-read** while preparing: stage 2 changed no room code, so nothing in Phase 2's files moved.

## Log
- 2026-12-12 23:57 · Start (fresh run). Tree clean but for the brief and the plan. Claude in Chrome answered (no tab group yet). Baseline: `npm run lint` exit 0, `npm test` 89 files / 1337 tests passed, `npm run build` exit 0 — no failing test, lint or type error before the run.
- 2026-12-12 23:57 · Backup check scheduled (job e4a8b634). Step 2.1 (re-capture today's wear) started: expects to create only files in autopilot-webgl-wear-scratch/ (capture script, throwaway Chrome profile, pictures).
- 2026-12-12 23:57 · Background process: dev server, pid 435110 `node /home/max/Repositories/atomic/overpressure/node_modules/.bin/vite --port 5199 --strictPort` (parent sh pid 435109).
- 2026-12-12 23:58 · Background process: scripted Chrome, pid 435811 `/opt/google/chrome/chrome --remote-debugging-port=9333 --user-data-dir=/home/max/Repositories/atomic/overpressure/autopilot-webgl-wear-scratch/chrome-profile …` (throwaway profile).
- 2026-12-13 00:01 · Step 2.1 ticked: today's wear captured at 1× (1600×900) into autopilot-webgl-wear-scratch/captures/today-1x/ — 6 rooms, the sonar and chart panels, dial, plate, ping button, sonar glass, a bare stretch of wall (room hidden) and the thrust lever; loading 7.7 s; no console errors or warnings. Scripts: cdp.mjs, launch.mjs, capture.mjs. No repository file changed.
- 2026-12-13 00:05 · Steps 2.2–2.4 (panels, walls, parts) started together, as they share one piece drawer: expect to change src/components/rooms/wear_gl.ts, panel_paint.ts, bulkhead_paint.ts, part_paint.ts, part_wear.ts, and tests/components/rooms/panel_paint.test.ts, bulkhead_paint.test.ts, part_paint.test.ts, station_panel.test.ts (stand-in for the graphics card where the drawing moved).
- 2026-12-13 00:15 · Steps 2.2 Panels, 2.3 Walls, 2.4 Parts ticked. Changed: src/components/rooms/wear_gl.ts (piece drawer, walls, parts: materials and jump-flooded edge distances in shaders), panel_paint.ts, bulkhead_paint.ts, part_paint.ts, part_wear.ts (marks-only reading); tests/components/rooms/panel_paint.test.ts, bulkhead_paint.test.ts, part_paint.test.ts, station_panel.test.ts (stand-in for the graphics card; the wall give-up test counts pieces drawn instead of encodings started; the panel spread test's clock moves 8 ms a read and asserts more than 2 frames — both checked failing against code broken on purpose). Checks: room tests 297/298 pass (the failing one is the 1× test the plan replaces in 2.6); type check and lint clean; scripted Chrome at 1×: no console errors, loading 4.7 s (7.7 s before), every capture within 1/255 mean of today's, no pixel over 32/255 off. Staged.
- 2026-12-13 00:15 · Step 2.5 (raise the cap) started with step 2.6's panel test written first: expect to change src/components/rooms/panel_paint.ts and tests/components/rooms/panel_paint.test.ts.
- 2026-12-13 00:15 · Step 2.5 ticked: MOST_PIXELS_PER_CSS_PIXEL = 2 in src/components/rooms/panel_paint.ts, comment updated; the panel test "should paint at twice the density … and no finer" (at 2 and 3 device pixels per CSS pixel) replaced the 1× test in tests/components/rooms/panel_paint.test.ts, failed at the old cap (60x40 pieces), passes now; room tests 299/299. Staged. Step 2.6 (unit tests) started: expect to create tests/components/rooms/wear_gl.test.ts.
- 2026-12-13 00:16 · Step 2.6 ticked: created tests/components/rooms/wear_gl.test.ts ("should give no pieces where WebGL2 is missing, so the plain paint shows", "should give no pieces once the context is lost, and paint again once it is restored" — the second fails with the loss check removed); the 2× panel test went in with step 2.5. Lint and test type check clean. Staged.
- 2026-12-13 00:17 · Docs made untrue by the routing fixed (part of steps 2.2–2.5): AGENTS.md (rooms line: wear_gl.ts drawing at up to 2×; part_wear.ts places the marks), docs/lessons.md (the painting-pieces guard; the wall give-up test's count). Staged. delta-review started on Phase 2's files.
- 2026-12-13 00:18 · While the review runs: scripted Chrome capture at 2× into autopilot-webgl-wear-scratch/captures/gl-2x/ — no console errors or warnings, loading 6.3 s, wear sharp and in place (lever, dial checked by eye).
- 2026-12-13 00:27 · delta-review of Phase 2 (base HEAD · no untracked files under the paths · lens: none · full tier · 1 candidate → 0 refuted, 0 demoted, 1 confirmed). Fixed (Warning, performance): without WebGL2 every panel, wall and part still read its drawing and worked its wear out before learning it couldn't draw it, again on every room entry → `wearDrawable()` in wear_gl.ts asked first in panel_paint.ts, bulkhead_paint.ts, part_paint.ts; test first ("should not read a part where the browser can't draw its wear, …" in part_paint.test.ts, failed before, passes after); stand-ins in the four painter tests answer wearDrawable; docs/lessons.md give-way rule sharpened. Room tests 302/302, test type check and lint clean. Staged.
- 2026-12-13 00:27 · Review findings left unfixed (unverified suspicions): (1) wear_gl.ts newContext: a browser whose OffscreenCanvas gives no WebGL2 while a page canvas would (possibly Safari 16.x) gets no wear — no retry on a page canvas; (2) first painter use compiles 8 programs and a wall builds all its marks in one painting step, possibly over the lessons' 12 ms per step guard — not timed; (3) a worn box wider than the graphics card's largest texture at 2× (room strip, GPU limit 4096, window over 2048 CSS px) gets no wear; (4) the three adapted timing/density tests were flagged for review — their reasons are in the plan's Decisions and the log above.
- 2026-12-13 00:27 · Step 2.7 (Verify) started.
- 2026-12-13 00:29 · Step 2.7 Verify ticked; Phase 2 finished. Room tests 22 files / 302 tests passed; `npm run build` exit 0. Scripted Chrome on the dev server: all six rooms captured at devicePixelRatio 1 and 2 (captures/gl-1x, captures/gl-2x), each looked at: wear shows on panels, walls and parts; console over both loadings: no errors or warnings. Loading 5.2 s at 1×, 6.3 s at 2× (today's painter 7.7 s at 1×, same window). 1× captures within 1/255 mean of today's, no pixel over 32/255 off. Claude in Chrome (profile Default): /play on localhost:5199 loaded the control room worn, no console errors after a reload; my tab closed. Note: the name screen there needed a name, so "Tester" is now saved as the player name for localhost:5199 in that profile.
- 2026-12-13 00:29 · Step 3.1 (build the comparison) started: files only in autopilot-webgl-wear-scratch/ (build_page.py, page_template.html, page/); no repository file.
- 2026-12-13 00:30 · Background process: preview server, pid 457440 `python3 -m http.server 5288 --bind 127.0.0.1 --directory page` (in autopilot-webgl-wear-scratch/).
- 2026-12-13 00:35 · Step 3.1 ticked: comparison page built from the final captures (autopilot-webgl-wear-scratch/build_page.py, page_template.html → page/: 42 lossless WebP captures, fonts from Google Fonts), previewed in the scripted Chrome at 1440×900 and 390×844 (no console problems; fixed the flip keys showing outside Flip and frames wider than their pictures), published privately: https://claude.ai/artifact/W7SH9iASgyTqMvNAgiKoxm — link recorded in the plan's Decisions with the approval date left blank. No repository file changed. Preview server (pid 457440) stopped.
- 2026-12-13 00:35 · Step 3.2 (Verify: the user approves the look) left for the user — a manual test. The Go/no-go after Phase 3 waits on it and is not decided. Phase 3 changed no repository file, so no delta-review. Phase 3 finished as far as the run can take it.
- 2026-12-13 00:35 · Finish started: audit, then a full lint and test run as the project's rules ask after code changes.
- 2026-12-13 00:38 · Finish: audit clean; full lint (project, without the scratch folder) clean, npm test 90 files / 1341 tests passed, build passed earlier this phase; Done when items checked, none ticked (see Report). Background processes stopped (dev server 435110/435109, scripted Chrome 435811, preview server 457440). Changes unstaged. Backup check job deleted. Status: finished.
