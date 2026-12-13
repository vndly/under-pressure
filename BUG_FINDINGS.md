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
