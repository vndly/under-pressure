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
