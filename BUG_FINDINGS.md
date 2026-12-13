# Bug Findings

## High

### [a/state-and-lifecycle/crew-presence/disconnect-write-not-rearmed-after-reconnect] A brief connection drop mid-mission ends the crew's mission, or leaves a crewmate's job held for good

- **Location:** `src/net/crew_lobby.ts:306` (`watch`, its one-time `holding` flag); related: `src/net/crew_lobby.ts:350` (`holdSeat`), `src/net/crew_lobby.ts:147` (the only place `online` goes back to true), `src/net/crew_link.ts:196` (`seatsChanged`)
- **Severity:** High
- **Confidence:** Medium
- **Likelihood:** Medium. Every crew mission depends on it, and a Wi-Fi hand-over, a laptop's short sleep or a mobile hotspot blip during a mission of several minutes is common.
- **Defect:** Once the crew sets off, each player's computer asks the database to write `seats/{uid}/online = false` when its connection drops. The database runs that request once and then discards it. Nothing asks again after the connection comes back, and nothing sets `online` back to true until a page reload. As a result:
  - If the host's connection drops briefly, every crewmate's link reads the host's seat as offline and ends its mission as abandoned. The host reconnects and plays on alone, and nobody can rejoin.
  - If a crewmate's connection drops briefly, their seat stays offline for the rest of the mission and no new disconnect write exists. The host released their job once, when the seat first went offline. A job they hold later is never released when they finally close the tab, because nothing marks them offline again (and an unchanged `false` fires no change). That control stays locked under their name for everyone else.
- **Trigger:** In a crew mission, the host's (or a crewmate's) network drops long enough for the server to notice the closed socket, then comes back, for example on a switch between access points or a short laptop sleep.
- **Evidence / verification:**
  - `watch` calls `holdSeat` only while `!holding` and sets `holding = true` for good (crew_lobby.ts:310-316). No code in `src/` listens to `.info/connected` (grep).
  - In the installed SDK (@firebase/database 1.1.5, `dist/index.esm.js`), `onDisconnectPut` sends the request at once while connected (3505-3517). `restoreState_` on reconnect re-sends only requests queued while offline (3962-3965). On a drop, `repoRunOnDisconnectEvents` applies the stored writes and clears them (11133-11148).
  - `seatsChanged` ends a follower's mission as soon as the host's seat reads `online === false` (crew_link.ts:211-219). After that, crew_link.ts:94 ignores every further host state.
  - The in-memory test database has no reconnect step, so the tests can't show this.
  - The lobby already has the matching fix (it retakes the seat), recorded in docs/lessons.md; the mission phase does not.
  - Refutation pass: an independent pass looked for any re-arm or `online: true` write, and for SDK re-sending of acknowledged requests, and found none.
  - Assumption: the server must actually detect the drop. A cleanly closed socket is detected quickly; a silent loss can take about a minute.
- **Suggested fix:** Watch the database's connection state during the mission (add an "on connected" hook to the crew database interface and the in-memory version). On every reconnect, set up the disconnect write again and write `online: true` for this player's seat. On the host, take a crewmate's uid out of its offline set when their seat reads online again (this already happens) so a later drop is released again.

## Medium

### [b/contract-mismatches/sonar/off-map-shown-as-water] The sonar shows open water past the map's sides, where the boat hits rock

- **Location:** `src/components/displays/chart_contours.ts:157` (`isFieldRock` copies the edge column into the padding); related: `src/components/displays/chart_contours.ts:232` (`valueAt` counts past the field's sides as water), `src/game/mission_map.ts:171` (`cellKind` counts off the map as rock), `src/components/displays/sonar_scope.vue:126` (`drawSeabed`, not clipped to the map)
- **Severity:** Medium
- **Confidence:** High
- **Likelihood:** Medium. Every map starts the boat in column 1, about 15 m of hull from the left edge, and the scope's starting range of 100 m shows past it on every ping. A collision needs the player to go astern or steer along an edge.
- **Defect:** For collisions, everything off the map counts as rock. The contour field the sonar draws instead copies the edge column four cells (100 m) outward and treats everything beyond that as water. Where the edge column is water (Kestrel rows 0-9 and the right edge in rows 0-10, the same in Harrier, and Petrel's right edge in rows 8-10), the scope shows open water where the boat will collide. Where the edge column is rock, the scope draws a made-up rock face 100 m past the edge with water beyond it, visible at the 200 m range. The paper chart clips to the map and hides this, but the scope does not clip.
- **Trigger:** Start a Kestrel trench mission and ping. The scope shows about 60 m of water astern. Go astern: the hull hits rock the scope never showed.
- **Evidence / verification:** A scratch test in a copy of the repository found that `map.isSolid(-1, startDepth)` is true, while the sonar coastline (`contourLines(map, COASTLINE_LEVEL, 'heard')`) has no point within 30 m of the start depth anywhere left of the boat. Refutation pass: no other edge drawing or clip exists in sonar_scope.vue (its only clips are the scope circle and the ping ring).
- **Suggested fix:** For the sonar's seabed, count every column off the map as rock, matching collisions: fill the padding with rock and treat past the field's sides as rock. Keep the chart's look by limiting the change to the sonar's seabed or by keeping the chart's clip. Add a test that the sonar coastline runs along x = 0 where column 0 is water.

### [b/validation-and-coercion/crew-lobby/crew-size-unbounded] A crew record with an out-of-range crew size hangs every visitor's Join panel or breaks the crew's mission

- **Location:** `src/net/crew_lobby.ts:418` (`parseMatch` only checks `typeof crewSize === 'number'`); related: `src/components/crew/join_panel.vue:178` (`v-for="seat in match.crewSize"`), `src/components/crew/crew_lobby.vue:96`, `src/components/screens/game_screen.vue:656` (`crewMembers: match.crewSize`), `src/game/mission.ts:217` (throws for a crew member outside the crew), `src/net/crew_lobby.ts:450` (seat `member` not bounded either)
- **Severity:** Medium
- **Confidence:** High
- **Likelihood:** Low. Only a client that writes a malformed record on purpose (the rules let any signed-in user write) or a garbled write triggers it, but one record affects every visitor.
- **Defect:** The crew size read from the database is never limited to a whole number from 2 to 4, and seat numbers are never limited to the crew size.
  - A lobby crew with `crewSize: 1e9` makes the home screen's Join panel, which lists every open crew, render a billion seat pips. The tab of anyone who opens the home screen hangs. A value above 2^32-1 makes the render throw instead.
  - `2.5` passes the "seats taken < crew size" check, so a player can join. Then `new Mission` throws a RangeError inside the crew watch, the mission is never built, and the player is stuck in the lobby.
- **Trigger:** Any signed-in client writes `prod/matches/XXXX` with `status: 'lobby'` and `crewSize: 1e9` (or 2.5).
- **Evidence / verification:** A scratch test showed `CrewLobby.parseMatch` returning `crewSize` 1000000000 unchanged. Vue's `renderList` (runtime-core.esm-bundler.js:3435-3447) builds one vnode per count for any non-negative integer. The Mission constructor throws for a member outside the crew (mission.ts:217-220). Refutation pass: nothing clamps the value between parsing and rendering. A crew size of 0 is narrower than first claimed: it refuses every joiner as full, so it only hits a player who already holds a seat. docs/crew_play.md trusts clients on cheating, not to keep every visitor's screen working, and the same parser already validates tweaks.
- **Suggested fix:** In `parseMatch`, treat a crew as unreadable (return null) unless `crewSize` is an integer from 2 to 4, and drop seats whose `member` is not an integer from 0 to `crewSize - 1`.

### [d/mixed-version-operation/crew-snapshot/unvalidated-state-nan-freezes-frame-loop] A host state from another game version stops a crewmate's game loop for good

- **Location:** `src/net/crew_link.ts:249` (`parsePayload` checks only that `state` exists); related: `src/game/mission.ts:1140` (`this.cargo.units = state.cargo`), `src/game/submarine_body.ts:70` (`displacement / mass`), `src/components/screens/game_screen.vue:212` and `:232` (`tick` has no try/catch and asks for the next frame only at its end), `src/audio/sound_board.ts:653` (`run`), `src/audio/sound_board.ts:165` (`runningLoudness`), `src/audio/sound_loop.ts` (`start`, `fadeTo`, `steer`)
- **Severity:** Medium
- **Confidence:** High
- **Likelihood:** Low. It needs a crew that mixes a tab opened before a deploy that changed the state's shape with one opened after. docs/crew_play.md lists such changes on 2026-12-12 and 2026-12-13.
- **Defect:** docs/crew_play.md says a crew mixing two versions means "nothing crashes", but this path does crash.
  - A host state whose hold names resources this version doesn't know (or lacks ones it does) makes the follower's hold weight NaN. The boat's weight, then its velocities and its speed, all become NaN.
  - The frame loop passes that speed to the sound board. `Math.max(0, NaN)` is NaN and `NaN <= 0` is false, so the water sound goes on to `AudioParam.setTargetAtTime(NaN, ...)`. Web Audio types that value as a finite float, so the call throws a TypeError.
  - The throw escapes `tick` before it asks for the next animation frame, so the crewmate's game stops stepping, sounding and animating for the rest of the mission.
  - The same unguarded path exists through the breathlessness muffle, the heartbeat and the work sounds' pressure.
- **Trigger:** A crew whose host runs one version and a crewmate another, with different resource names in the hold. The cargo shape changed on 2026-12-12.
- **Evidence / verification:** A scratch test in a copy of the repository restored a follower from a host state whose cargo had the old keys (lithium, uranium), stepped once, and read `weights.total = NaN` and `body.speed = NaN`. The AudioParam throw is browser behaviour that the tests (which have no Web Audio) can't run. Refutation pass: no finite check exists in src/game, src/audio or the game screen. The sound board is skipped only before the first gesture unlocks sound.
- **Suggested fix:** Check the host state's shape before restoring it, at least the hold's keys against the known resources (a missing one counts as 0, an unknown one is dropped), and any other numeric field the follower uses. Independently, have the sound board treat any non-finite level as 0 before it reaches an AudioParam, so one bad number can never stop the frame loop. Correct the "nothing crashes" line in docs/crew_play.md if any part stays unguarded.

### [a/concurrency/crew-lobby/host-sets-off-on-tentative-transaction] The host can start its mission on a start the database later refuses, while the crew stays in the lobby

- **Location:** `src/net/firebase_database.ts:103` (`runTransaction` with the default `applyLocally: true`); related: `src/net/crew_lobby.ts:269` (`start`), `src/net/crew_lobby.ts:310` (`watch` arms `holdSeat` on the first `playing` it sees), `src/components/screens/game_screen.vue:631` (`crewChanged` sets `crewSetOff` once and never undoes it), `src/components/screens/game_screen.vue:548` (`setOffWithCrew` never re-checks the status)
- **Severity:** Medium
- **Confidence:** Medium
- **Likelihood:** Low. A crewmate must leave, un-ready or drop within the one network round trip of the host's start.
- **Defect:** When the host's start transaction first runs, the SDK puts the tentative `status: 'playing'` into the host's local copy and fires the host's crew watch before the server answers. The game screen takes that as the crew having set off, and the watch cancels the lobby's "remove the crew when the host disconnects" write. If the server then rejects the start because the seats changed, the transaction reruns, finds the crew no longer startable, gives up, and the local status goes back to `lobby`. Nothing undoes `crewSetOff` or the cancelled disconnect write. After the 1 s hold, the host's mission runs while the database and every crewmate still say `lobby`. A later start then sets off crewmates onto a host mission that has been running, whose crew list was fixed at the false start. If the host closes the tab, the lobby is never removed.
- **Trigger:** The last crewmate presses Ready, and another crewmate presses Leave, or their connection drops, within the same round trip.
- **Evidence / verification:** In the installed SDK, `runTransaction` defaults `applyLocally` to true (index.esm.js:13904), and `repoStartTransaction` raises local events with the tentative value (11332-11333). An abort reverts it (11536-11560). The in-memory test database writes only on commit (memory_database.ts:403-434), which hides this. Refutation pass: `setOffWithCrew` checks only the loading run, unmount, the database and that a crew exists. The `false` returned by `start()` is discarded (game_screen.vue:639).
- **Suggested fix:** Pass `{applyLocally: false}` to `runTransaction` in the Firebase adapter, so watchers see only committed values. Also have the screen wait for a committed `playing` (or for `start()` to return true on the host) before setting off.

## Low

### [b/resource-and-configuration-parity/part-wear/wire-puzzle-wear-key-ignores-layout] Later battery-reconnect puzzles show wear painted for the first puzzle's terminal colours

- **Location:** `src/components/controls/wire_puzzle.vue:74` (wear named `wires-${wireCount}`); related: `src/components/controls/wire_puzzle.vue:364` (the terminal bands, coloured by the seeded layout, are part of the worn drawing), `src/components/rooms/part_paint.ts:160` (cache key: name, size, pixel ratio), `src/components/rooms/part_wear.ts` (each mark's material read from the colour drawn)
- **Severity:** Low
- **Confidence:** Medium
- **Likelihood:** Medium. The wire count is fixed per crew size, so every disconnect after the first in a session reuses the first one's wear.
- **Defect:** The wear is worked out from the drawing as drawn, including the coloured terminal bands. Each band's material is read from its colour: white reads as dial cream and gets age stains, while red, yellow and green read as lit lamps. The cache key leaves out the terminal order, which changes with every puzzle's seed. A later puzzle shows stains and marks placed for the earlier puzzle's colours, such as cream ageing on a band that is now red.
- **Trigger:** Solve a battery-reconnect puzzle, then have the battery disconnect again in the same session (same crew size).
- **Evidence / verification:** Traced from the wear name through `holdPartWear`'s key to the shared picture cache, which outlives missions. Self-refutation: the puzzle is remounted per seed (engine_room.vue:133), but the name watch and the key are unchanged, so it joins the cached picture.
- **Suggested fix:** Put the terminal order in the wear's name, for example `wires-${wireCount}-${layout.terminals.join('-')}`, or leave the bands out of the worn parts.

### [a/logic-errors/mining-arm/held-extract-stalls-when-target-leaves-reach] Holding Extract stops working without letting go when the deposit drifts out of reach and another is in reach

- **Location:** `src/game/mission.ts:394` (`armTarget` falls back to the nearest deposit); related: `src/game/mission.ts:544` (the held deposit blocked as "Out of reach"), `src/game/mission.ts:605` (`sameJob` treats any extract as the arm's one job), `src/components/rooms/mining_room.vue:79` (the button's `disabled` follows the new target), `src/components/controls/hold_button.vue:145` (a hold ends only when the button turns disabled)
- **Severity:** Low
- **Confidence:** Medium
- **Likelihood:** Low. The held deposit must sit within a few metres of the 45 m reach while the boat drifts below the steady-speed limit, with a second deposit in reach.
- **Defect:** The held job names deposit X. Once X drifts out of reach, the arm's target becomes another deposit Y in reach. The Extract button now stands for Y, which nothing blocks, so it stays enabled and pressed. Meanwhile the mission still holds X, which is blocked, so nothing is extracted, the button's lamp goes dark, and crewmates see the arm as held by this player. The spec says holding the one Extract button pulls the target free.
- **Trigger:** In the mining room, hold Extract on a deposit near the edge of reach while the boat still drifts (vertical drift from a weight imbalance, or coasting after Stop), with a second deposit in reach, such as Kestrel's `m.m` shelves 50 m apart.
- **Evidence / verification:** Traced `armTarget`, the blocker, `workingFor` and the room's binding. Refutation pass: nothing releases or re-aims a hold that went out of reach. Holds clear only on completion, a walk, the end or an explicit release.
- **Suggested fix:** Make the arm's one job follow the arm's target: when the held extract's deposit leaves reach, either release the hold or re-aim it at `armTarget`, and keep `isHolding` and `holderOf` consistent with that choice.

### [b/contract-mismatches/hold-buttons/release-ends-whatever-job-is-held] Letting go of one hold button stops the job of another button still held

- **Location:** `src/components/rooms/room_hazards.vue:108`; related: `src/components/rooms/mining_room.vue:83`, `:112`, `:147`, `src/components/rooms/maintenance_room.vue:51`, `:78` (all `@hold-end="mission.release()"`), `src/game/mission.ts:698` (`release` clears whatever job is held), `src/components/controls/hold_button.vue:179` (`@blur="endHold"`)
- **Severity:** Low
- **Confidence:** High
- **Likelihood:** Low. It needs two buttons held at once: two fingers on a touch screen, or a key held on one and the mouse on another.
- **Defect:** Each hold button tells the mission "release" when it comes up, without saying which job. A player holds one job at a time, so pressing button B while A is down moves the job to B. When A comes up, its release clears B. B stays pushed in (and announced as pressed) but does nothing until it is lifted and pressed again.
- **Trigger:**
  - Touch: one finger on "Dump iron", a second on "Dump gold", lift the first.
  - Mixed input: hold Space on one button and mouse-press another. The pointerdown starts B, then the focus move blurs A, which releases B. Browsers that don't focus buttons on click (Safari) don't show this variant.
- **Evidence / verification:** Traced from the button's `endHold` to the room's `mission.release()` to `act('release')`, which sets `holding = null` unconditionally. Refutation pass: no handler stops the focus move, and nothing compares the released job with the button's job.
- **Suggested fix:** Have each button release only its own job, for example `if (mission.isHolding(action)) mission.release()`, or give `release` the job to check.

### [a/state-and-lifecycle/game-screen/route-reuse-keeps-old-mission] Jumping through history between two missions or crews keeps the old one on screen under the new address

- **Location:** `src/components/screens/game_screen.vue:39` (crew size, crew code and map read once at setup); related: `src/components/screens/game_screen.vue:831` (`onBeforeRouteUpdate` only closes the leave question), `src/app.vue:56` (`<RouterView>` with no key), `src/router.ts:17`
- **Severity:** Low
- **Confidence:** High
- **Likelihood:** Low. Another screen always sits between two game addresses in history, so it needs a jump of two or more entries (the Back button's history menu, or `history.go`).
- **Defect:** vue-router reuses the same game screen when only the address's code or query changes, and between the two routes that both show it. The screen never rereads them. A jump from `/crew/BBBB` back to `/crew/AAAA` keeps crew BBBB's lobby or mission under AAAA's address, with no pause or leave question; a reload then opens crew AAAA. The same holds between `/play?map=x` and `/play?map=y`. From `/play` to `/crew/X`, the solo mission stays at the crew's address after the leave question, the crew is never joined, and later leaves no longer ask.
- **Trigger:** Home → `/crew/AAAA` → Leave → home → join `/crew/BBBB`, then pick `/crew/AAAA` from the Back button's history menu.
- **Evidence / verification:** vue-router 5.6.1's RouterView renders the view component with no key (dist/RouterView-CuTPa8eW.js:112-119), so Vue patches the existing instance. The screen has no watcher on the route's params or query. Refutation pass confirmed both.
- **Suggested fix:** Give the router view a key from the route's full path in `app.vue` (or from the route name plus code and query), so a different mission or crew address mounts a fresh screen, which runs its own leave and cleanup.

### [a/user-interface-state/range-switch/wheel-steps-per-event] A trackpad scroll over the sonar's Range switch jumps it end to end

- **Location:** `src/components/controls/range_switch.vue:172` (`onWheel` steps one stop per wheel event)
- **Severity:** Low
- **Confidence:** Medium
- **Likelihood:** Low. It affects players scrolling with a trackpad over the switch.
- **Defect:** Every wheel event with any vertical movement moves the knob one stop, whatever its size. A mouse wheel sends one event per notch, but one trackpad swipe with its momentum sends dozens of small events, so the range runs from one end to the other and the middle stops are hard to hit. The handler also blocks the room view's own scrolling while the pointer passes over the switch. In crew play every stop is sent to the host as its own action.
- **Trigger:** In the control room, two-finger scroll on a trackpad over the Range switch.
- **Evidence / verification:** The handler is `if (event.deltaY === 0) return; event.preventDefault(); turnTo(index.value + Math.sign(event.deltaY))`, with no accumulation and no check on `deltaMode`. Its comment promises "a stop for each notch of the wheel". Self-refutation: no throttling exists upstream in `turnTo`.
- **Suggested fix:** Add up `deltaY` (converted by `deltaMode`) and step once each time it passes a notch's worth, about 100 px or one line, resetting after a short pause.

### [a/concurrency/wear-painting/joins-abandoned-wall-painting] Switching rooms back and forth quickly can leave a room's wall plain until the next room change or resize

- **Location:** `src/components/rooms/picture_shelf.ts:138` (`hold` joins an entry still in the cache); related: `src/components/rooms/panel_paint.ts:438` (after giving up, the painting still awaits its started pieces before resolving null), `src/components/rooms/bulkhead.vue:133` (a null result replaces the shown wall with plain plates)
- **Severity:** Low
- **Confidence:** Medium
- **Likelihood:** Low. The wall must not already be cached at the current size (after a resize), and the player must return to the room within the few tens of milliseconds the last pieces take to encode.
- **Defect:** A wall painting that nobody wants any more gives up at its next piece, but stays in the picture cache while it waits for its started pieces. A new request for the same wall in that window joins it and gets nothing. The bulkhead then drops the wall it was showing and shows plain plates. Nothing paints again until the room or the size changes.
- **Trigger:** Resize the window, then press two room keys almost together so the view leaves a room and comes back to it while its wall is being painted.
- **Evidence / verification:** Traced the give-up path (`if (!wanted() || pieces.failed) return false`, then `freePieces(await piecesReady(pieces)); return null`) against `hold`, which only checks whether the key is present. A joiner's own "wanted" is pushed after the painting's last check has run. Self-refutation: the bulkhead's turn check passes because the joiner is the newest turn.
- **Suggested fix:** Mark a cache entry once its painting gives up, and have `hold` treat a marked entry as missing and paint afresh. Or have the bulkhead schedule another paint when the newest turn comes back empty.

### [a/concurrency/crew-lobby/own-ready-write-aborts-seat-retake] A seat retake in the lobby can be cut short by the player's own Ready and send them home

- **Location:** `src/components/screens/game_screen.vue:673` (`retakeSeat`); related: `src/components/screens/game_screen.vue:537` (`setOffWithCrew` writes Ready), `src/net/crew_lobby.ts:161` (the join transaction on `seats`), `src/net/firebase_database.ts:109` (an overtaken transaction becomes "not committed")
- **Severity:** Low
- **Confidence:** Low
- **Likelihood:** Low. It needs three things in one round trip: the lobby connection drops and comes back, the rooms finish painting, and another crewmate changes the seats.
- **Defect:** In the SDK, a write by the same browser under a running transaction's path marks that transaction to abort if the server answers it as stale. A retake's join transaction on `seats` can be overtaken this way by the player's own Ready write to `seats/{uid}/ready`. The adapter then reports it as not committed, with a server value that lacks the seat. `join` throws "Could not take a seat", and `retakeSeat` sends the player home with "Could not reach the crews" although the crew is open.
- **Trigger:** The player's lobby connection drops and returns while their rooms are still painting. The painting finishes while the retake is in flight, and another crewmate changes the seats at the same moment.
- **Evidence / verification:** `repoAbortTransactions` marks a sent transaction `SENT_NEEDS_ABORT` with reason `set` (index.esm.js:11677-11683). A `datastale` answer turns that into an abort (repoSendTransactionQueue). An `ok` answer still commits, which narrows the trigger to a concurrent seat change. Assumptions: the timing of three independent events, and that the retake runs on the cached seats and is sent at once.
- **Suggested fix:** Don't write Ready while a retake is under way: queue it, as `readySaid` already allows, and send it after the retake. Or retry the join once when the transaction comes back overtaken.

### [b/validation-and-coercion/crew-address/invalid-code-reported-unreachable] A crew address with a character the database refuses says the crews can't be reached

- **Location:** `src/components/screens/game_screen.vue:41` (the code from the address is normalised but never checked); related: `src/net/crew_lobby.ts:87` (`path`), `src/components/screens/game_screen.vue:607` (`joinCrew`'s catch-all)
- **Severity:** Low
- **Confidence:** High
- **Likelihood:** Low. Only hand-typed or mangled addresses reach it; the Join panel's code field validates codes.
- **Defect:** Opening `/crew/AB.C`, or a code with `#`, `$`, `[` or `]`, makes the database's path check throw. The catch-all sends the player home with "Could not reach the crews. Try again." when the right answer is that no crew has that code. Retrying can never help.
- **Trigger:** Open `/crew/AB.C`.
- **Evidence / verification:** The code goes through `normaliseCrewCode` only (spaces removed, upper case), never `isCrewCode`, then into `ref()` via `CrewLobby.path`. Self-refutation: nothing between the route and `ref()` rejects those characters.
- **Suggested fix:** Check the normalised code with `isCrewCode` before connecting, and send the player home with the "no crew with that code" message when it fails.

## Summary

By severity: High (1 finding), Medium (4 findings), Low (8 findings).

By confidence: High (6 findings), Medium (6 findings), Low (1 finding).

| Severity | High | Medium | Low |
| --- | --- | --- | --- |
| Critical | 0 | 0 | 0 |
| High | 0 | 1 | 0 |
| Medium | 3 | 1 | 0 |
| Low | 3 | 4 | 1 |

By Likelihood: High (0 findings), Medium (3 findings), Low (10 findings).
