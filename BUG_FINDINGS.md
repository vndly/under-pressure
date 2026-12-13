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
