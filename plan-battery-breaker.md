# One breaker, on the battery

Tick a box when the step is implemented and verified.

## Goal and scope

When this is done the boat has a single breaker, on the battery, in place of one breaker per system.

- **Overload.** When the load (the energy per second every running system draws at once) stays over the breaker limit for a moment, the battery is disconnected. Every powered system goes dark at once, as in a flat-battery blackout, but the battery keeps its charge and the reactor keeps charging it.
- **Hard hits.** A hard collision or a mine can also disconnect it, by chance.
- **The fix.** Someone in the engine room matches the wires laid over the Battery panel, and everything comes back at once.
- **The ping.** A sonar ping still costs battery charge but no longer counts towards the load, so the sonar is never what causes a disconnect.

Included:
- the simulation, its balance values and crew play's messages;
- every room view, the dev drawer and the sounds;
- the tests, and the docs these changes make untrue.

## Out of scope

- **The flat-battery blackout stays as it is.** It comes when the charge runs out, and systems restart on their own once the battery recharges to 3; there is no puzzle.
- **Nothing eases the load back after a reconnect.** Held jobs aren't released and the thrust doesn't spin up from stop, so the same load may disconnect the battery again (an accepted risk).
- **No lamp tells a disconnected battery from a flat one,** and the solo room strip doesn't light the engine room for a disconnect.
- **Wire colours in a blackout.** The red emergency light and the darker blackout make the wire colours harder to tell apart; this is accepted for now.
- **The breaker limit stays out of the crew's difficulty tweak,** as today.
- **Anything a mixed-version crew loses** beyond recording it in `docs/crew_play.md`.

## Decisions

1. **One breaker, on the battery.** Every per-system breaker, its lamp on the panel's name plate, its wires and its access plate go. So do the damage board's Breaker lamp and the alarm panel's Breaker lamp. Why: the old rule tripped a random busy system, often because of the ping, which most crews want running all the time; one failure and one fix is clearer.
2. **What a disconnect does.**
   - Every powered system stops, exactly as in a flat-battery blackout.
   - Hand controls and hand jobs go on, as they do today.
   - The battery keeps its charge, and the reactor keeps charging it. Why: a slow fix should cost time, not leave the crew with a flat battery as well.
3. **The fix.**
   - A wire puzzle laid over the engine room's Battery panel (its Charge and Load dials), at today's size: crew size + 4 wires.
   - Anyone standing in the engine room can solve it.
   - The wires are the only sign; nothing else tells this blackout from a flat battery. Why: a player may make one wasted walk, which is accepted.
4. **After the fix,** whatever the levers and held buttons ask for comes back at once. Accepted risk; the user will raise it if it shows in play.
5. **The ping still costs charge, but its energy never counts towards the load.** Why: the user wanted the ping to stop being what trips the breaker; any burst would make it the last straw again.
6. **Trip rule: three heavy things at once.** The heavy things are Full thrust, blowing the ballast tanks, the oxygen generator, the hydraulic pump and the mining arm. The goal is clear cause and effect, with blackouts neither rare nor frequent.
   - Breaker limit: 3.8 kW for a solo player (only Full + Rise + a held job disconnects it) and 3.5 kW for a full crew (any three heavy things). Crews of 2 and 3 get values in between.
   - 3.5 rather than 3.4 for a full crew, so half thrust + Rise + the generator (3.43 kW) doesn't count as three.
   - The short grace time before the breaker trips stays as it is (0.4 s solo, 0.2 s for a full crew).
7. **The lights dip as the load passes 2.3 kW,** a fixed value replacing today's 90% of the limit. Each time the load rises past it, the lights flicker once, meaning "one more heavy thing and the boat blacks out".
8. **Hits disconnect by chance.**
   - A mine: 25% solo, rising to 75% for a full crew.
   - A collision of at least 0.6 m/s: 25% per m/s solo, rising to 60% per m/s for a full crew, capped at 100%.
   - Both chances are in the crew's difficulty tweak, as the old breaker trips were. Why: these are today's breaker numbers turned into chances, which keeps today's curve from mild solo to harsh full crew.
9. **Emergency and sound.**
   - A disconnect is an emergency in the engine room ("Battery disconnected"), so the klaxon sounds, but it doesn't light the solo room strip.
   - The fuse blowing plays everywhere, as the whole boat feels it. The breaker closing on a reconnect plays only in the engine room.
   - A disconnect darkens the rooms exactly like a flat battery.
10. **Blocked jobs.** A job that needs power reads "No power: the battery is disconnected" or "No power: the battery is flat".
11. **Dev drawer.** The per-system breaker chips become "Disconnect battery" and "Reconnect battery".
12. **Unchanged:** the Load dial (its red zone starts at the limit), the hand controls' panels, and the welder on its own battery.
13. **A missing puzzle seed in a snapshot means connected.** The snapshot carries `disconnectSeed` only while disconnected, and the restore reads a missing one as null. Why: the crew's database drops nulls, so a copied grid block would leave crewmates disconnected for good after the host reconnects. Older versions' snapshots need no support.
14. **`PowerGrid.step()` loses its burst parameter.** Why: with the ping off the load, nothing else fills it, and the user chose to drop it rather than keep a parameter that is always zero.
15. **The disconnect's emergency is of the `battery` kind,** and `roomsWithEmergencies` leaves this one emergency out. Why: no new alarm lamp, and the solo room strip still stays dark for a disconnect. (Corrected 2026-12-13: the question said it would light the alarm panel's Battery lamp red as a flat battery does; the alarm panel runs on the battery and goes dark with it, so neither ever lights that lamp. The klaxon still sounds for it.)
16. **Go/no-go passed (2026-12-13).** In a real run, a solo boat at Full with Rise thrown and the oxygen generator held disconnects within the grace time; Full + Rise and Full + a job don't. The user chose to go on as planned.
17. **The reconnect carries the solved puzzle's seed.** The host applies `{kind: 'reconnectBattery', seed}` only while `grid.disconnectSeed` equals it. Why: otherwise a second crewmate's late reconnect, after the battery tripped again with new wires, would close the new disconnect unsolved (found by review; the user chose the seed).

## Facts checked in the code

Checked 2026-12-12 at commit 15f47dc, with the oxygen generator already at a flat 1.2 kW (`src/game/balance.ts`).

- **Draws (kW).**
  - Always-on panels and gauges: 0.23 in total.
  - Thrust: Full 1.6; Forward and Reverse 0.8 (`halfThrust` 0.5).
  - Blowing the tanks: 1.2 at full speed, less in proportion. The trim blows at full speed when Rise is thrown from rest, then eases off.
  - Oxygen generator 1.2, mining arm 1.2, hydraulic pump 1.0.
  - Two heavy things draw at most 3.03; three draw at least 3.63. A solo player's three (Full + Rise + the pump) draw at least 4.03.
- **The ping today.** A ping takes 5 of charge at once through `grid.spend()`. Its burst also adds 5 / 0.5 s = 10 kW to the load for half a second (`sonar.burstSeconds`, `sonarPingSeconds`, `src/game/mission.ts` around line 1228). Nothing else reads `burstSeconds` but the crew snapshot.
- **Mining needs the boat nearly still** (`steady` must be true, or the job is blocked with "Too fast to mine"), so the arm rarely stacks with Full thrust.
- **Breakers today.**
  - `src/game/breaker_box.ts` holds the tripped breakers, each a system and a puzzle seed.
  - `Mission.isPowered(system)` = battery live and that system's breaker on.
  - The overload trip picks a random busy system, on the host only (`authority`).
  - Collisions trip `round(speed × collisionBreakersPerSpeed)` breakers in the hit room; a mine trips `round(mineBreakers)`.
  - The reset is the crew action `resetBreaker {system}`, allowed only in the system's room.
- **`PowerGrid.step()`** (`src/game/power_grid.ts`) charges the battery, clears a flat-battery blackout once the charge reaches `blackoutRecovery` (3), and returns true once the load has stayed over the limit for the grace time. `live` is simply `!blackout`.
- **The 14 systems** (`SystemId` in `src/game/catalog.ts`): sonar, control panel, alarm panel, helm, pilot panel, mining arm, hold fuel gauge, damage board, oxygen generator, hydraulic pump, and the reactor, steam, fuel and battery gauges. `SYSTEM_NAMES` and `SYSTEM_ROOMS` serve only the breakers, and the ping's room (`SYSTEM_ROOMS.sonar`).
- **UI.**
  - `src/components/rooms/system_panel.vue` wraps `station_panel.vue` with the breaker lamp (the only user of its `plate` slot) and the wires (in its `cover` slot, or its `foot` slot under hand controls).
  - The engine room's four panels each have their own breaker; phones widen a row whose breaker is tripped (`has-tripped-top-pair` / `has-tripped-bottom-pair`).
  - The damage board shows Fire, Leak, Flood and Breaker lamps per room; the alarm panel has a Breaker lamp.
  - `game_screen.vue` darkens the rooms with `grid.blackout` and dips the lights with `grid.nearOverload`.
- **The solo room strip** lights every room that has an emergency (`Mission.roomsWithEmergencies`), and today's flat-battery emergency lights the engine room.
- **Crew play across versions.**
  - A crew can mix a tab opened before a deploy with one opened after (`docs/crew_play.md` line 39).
  - An event kind a version doesn't know is never heard: `eventRoom()` returns nothing for it, and the sound board has no case for it.
  - An old snapshot's `tripped` list would simply be ignored. A new snapshot without `burstSeconds` makes an old follower's burst NaN, which only ever compares false.
- **Checked again 2026-12-13 at commit ab57b1b:** every fact above still holds. Today's breaker limit is `scaled(12.5, 11)`, sized for the ping's burst. A reset pushes `{kind: 'restored', system}`, which `reconnected` replaces. The crew's database drops nulls (`src/net/crew_message.ts`). `src/net/input_outbox.ts` mentions "a breaker reset" in a comment. `tests/components/displays/sonar_scope.test.ts` pushes into `mission.breakers.tripped`, and `tests/components/rooms/part_paint.test.ts`'s breaker-wires case names no system. The Battery panel is in the engine room's bottom row and has no controls, only its two dials.
- **Tests that cover breakers** (listed fully under Tests): `tests/game/breaker_box.test.ts`, `power_grid`, `mission` (the `breakers` block and the ping, collision, mine, emergency, wire-count, crew event and authority cases), `crew_input`, `balance`, the room, panel, control, dev panel, sonar scope, sound board and game screen tests.

## What the user sees

1. A full crew runs at Full and throws Rise: the lights flicker once, as the load passes 2.3 kW.
2. Someone starts the oxygen generator. The load passes 3.5 kW and, a fifth of a second later:
   - the fuse blows, heard in every room, and the klaxon sounds;
   - every room goes as dark as with a flat battery, and every powered panel dims;
   - the sonar, thrust, tank blowing and held powered jobs stop.
3. A player walks to the engine room. Wires lie over the Battery panel (no breaker lamp, no words). They match them.
4. The breaker closes (heard in the engine room), the lights come back, and the battery still holds its charge, plus whatever the reactor made meanwhile. The levers and held buttons draw again at once.
5. A solo player sees the same, but only from Full + Rise + a held job; Full + Rise alone or Full + a job never disconnects.
6. A hard collision or a mine sometimes disconnects the battery too, more often the bigger the crew.
7. A ping never moves the Load dial.
8. There are no more breaker lamps on panel name plates, no wires on other panels, no Breaker lamp on the damage board or the alarm panel.

## Phase 1 — The battery's breaker in the power grid

`PowerGrid` can be disconnected and reconnected, and nothing else changes yet.

- [x] **Disconnected state.** In `src/game/power_grid.ts`:
  - Add `disconnectSeed: number | null` (the wire puzzle's seed while disconnected, null while connected).
  - `live` becomes `!blackout && disconnectSeed === null`.
  - Add `disconnect(seed)`, which returns false when already disconnected, and `reconnect()`.
  - While disconnected, `step()` still charges the battery (and records waste) but draws nothing, sets the load and overload time to 0 and returns false.
  - `emergencyLit` and `nearOverload` follow `live`.
  - Update the class's doc comment.
- [x] **Tests.** In `tests/game/power_grid.test.ts`, test that:
  - a disconnected grid charges but draws nothing;
  - it keeps its charge through the disconnect;
  - it isn't live;
  - it reconnects;
  - a second disconnect is refused;
  - `spend()` refuses while disconnected.
- [x] **Verify.** `npx vitest run tests/game/power_grid.test.ts` passes.

## Phase 2 — The simulation and crew play

The mission disconnects and reconnects the battery by the new rules, with no per-system breakers left. The room views don't compile until Phase 3; Vitest runs without type-checking, so the game and network tests verify this phase.

- [x] **Balance.** In `src/game/balance.ts`:
  - `breakerLoadLimit: scaled(3.8, 3.5)`.
  - Replace `brownoutLoadShare` with `brownoutLoad: 2.3` (a load in kW).
  - Remove `sonarPingSeconds`.
  - Replace `collisionBreakersPerSpeed` with `collisionDisconnectChancePerSpeed: scaled(0.25, 0.6)` and `mineBreakers` with `mineDisconnectChance: scaled(0.25, 0.75)`, in `WORSE_WHEN_HIGHER` in their places.
  - Reword that list's doc comment ("trip breakers" → "disconnect the battery").
  - Keep `wiresPerBreaker`.
- [x] **The ping off the load.** Remove `burstSeconds` from `src/game/sonar.ts`, the mission's burst sum, the snapshot (`src/game/mission_snapshot.ts`) and the restore, and `PowerGrid.step()`'s burst parameter (its tests pass their load as draw). A ping still pays its 5 of charge through `grid.spend()`.
- [x] **No per-system breakers.**
  - Delete `src/game/breaker_box.ts` and `tests/game/breaker_box.test.ts`, and remove `Mission.breakers`, `tripBreaker`, `tripBreakersIn` and `resetBreaker(system)`.
  - Replace `isPowered(system)` with a `powered` getter (the battery is live).
  - Replace `actionSystem(action)` with a check of whether a held action needs the boat's power (oxygen, hydraulics, extract).
  - Turn the per-system idle draws into the always-on total.
  - Remove `SystemId`, `SYSTEMS`, `SYSTEM_ROOMS` and `SYSTEM_NAMES` from `src/game/catalog.ts` if nothing else needs them. The ping's room becomes `'control'`.
- [x] **Disconnecting.**
  - When `grid.step()` reports an overload and this computer has authority, call `grid.disconnect(random seed)`.
  - In `collide()`, disconnect with chance `min(1, speed × collisionDisconnectChancePerSpeed)`; in `mineBlast()`, with `min(1, mineDisconnectChance)`. Host only, as the old trips were.
  - A successful disconnect pushes the event `{kind: 'disconnected'}`.
  - Add `Mission.disconnectBattery()` for the dev drawer.
- [x] **Reconnecting.**
  - New crew action `{kind: 'reconnectBattery', seed}`, applied only from a crew member in the engine room while the battery is disconnected with that puzzle seed. It reconnects and pushes `{kind: 'reconnected', member}`.
  - Public `Mission.reconnectBattery(seed)` sends it like the other actions.
  - In `src/game/crew_input.ts`, replace `resetBreaker` with `reconnectBattery` in the type and in `isCrewInput`, which checks the seed is a finite number.
  - Test that a reconnect with a stale seed is refused.
- [x] **Emergencies and blockers.**
  - Replace the `breaker` emergency kind with a critical emergency of the `battery` kind in the engine room, "Battery disconnected", while disconnected. Leave this one emergency out of `roomsWithEmergencies`, so it never lights the solo room strip.
  - The flat-battery emergency stays.
  - The power blocker reads "No power: the battery is disconnected" when disconnected, else the flat-battery message as today.
- [x] **Snapshot.** Add an optional `disconnectSeed` to the snapshot's `grid` block, left out while connected, and drop `tripped`. The restore takes the grid block as today, then sets `disconnectSeed` to the snapshot's value or null. Fix the "breaker reset" comment in `src/net/input_outbox.ts`.
- [x] **Tests.** Rewrite or replace:
  - In `tests/game/balance.test.ts`:
    - a solo player's Full + Rise + any held job goes over the limit;
    - Full + Rise, and Full + any job, stay under it and pass 2.3 kW;
    - for a full crew, any three heavy things go over the limit and any two stay under;
    - half thrust + Rise + the generator stays under for every crew size;
    - the dip mark sits above every single heavy thing plus the always-on panels;
    - the difficulty tweak scales the two disconnect chances and leaves the limit alone, at its extremes.
  - In `tests/game/mission.test.ts`:
    - the `breakers` block becomes a `battery breaker` block: an overload disconnects on the host and not on a follower without authority; everything goes dark; the charge is kept and keeps charging; reconnecting is allowed only in the engine room, reports who did it, and restores power;
    - a ping never adds to the load;
    - Full + Rise + the generator disconnects a solo boat in a real run, and Full + Rise doesn't;
    - collisions and mines disconnect by their chance, with a seeded random;
    - the emergency, the blocker wording and the solo strip leaving out the disconnect;
    - the wire count;
    - the crew `reconnected` event and the authority cases;
    - a snapshot without `disconnectSeed` restores as connected, so a host's reconnect reaches a follower.
  - In `tests/game/crew_input.test.ts`: `reconnectBattery` is valid, and an old `resetBreaker` is refused.
- [x] **Verify.** `npx vitest run tests/game tests/net` passes.

## Phase 3 — Room views, sounds and the dev drawer

Every screen shows the single breaker, and the project builds again. Use the `frontend-design` skill for these changes.

- [x] **Panels.**
  - Delete `src/components/rooms/system_panel.vue` and `tests/components/rooms/system_panel.test.ts`.
  - Every panel that used it becomes a `StationPanel` that dims with `!mission.powered`: control room, pilot station, mining room, maintenance and damage control.
  - Remove `station_panel.vue`'s `plate` slot, which nothing uses any more, and fix its comments.
- [x] **Engine room** (`src/components/rooms/engine_room.vue`):
  - The Battery panel's `cover` slot holds a "Battery breaker" name plate and the `WirePuzzle` (keyed and seeded by `grid.disconnectSeed`, `mission.wiresPerBreaker` wires) while disconnected. Solving it calls `mission.reconnectBattery(seed)` with the puzzle's seed.
  - Gauges read 0 while unpowered.
  - Drop the top-row phone class; keep the bottom-row one, driven by the disconnect.
  - Update the header comment.
- [x] **Damage board and alarms.**
  - `damage_control.vue` shows three lamps per room (Fire, Leak, Flood), with its CSS comment updated.
  - `control_room.vue`'s alarm list loses its Breaker lamp.
- [x] **Game screen** (`src/components/screens/game_screen.vue`):
  - The rooms darken while `!grid.live`.
  - `eventRoom()` returns null for `disconnected`, so it is heard everywhere, and `'engine'` for `reconnected`; the ping's room is `'control'`.
  - The light dip reads the new `nearOverload`.
- [x] **Sounds.** In `src/audio/sound_board.ts`, `disconnected` plays the fuse blowing and `reconnected` the breaker closing.
- [x] **Dev drawer.** In `src/components/dev/dev_panel.vue`, replace the Breakers section with "Disconnect battery" and "Reconnect battery" buttons.
- [x] **Sonar scope.** `src/components/displays/sonar_scope.vue` reads `mission.powered`.
- [x] **Tests.** Update:
  - the room tests: control room, pilot station, mining room, maintenance room, damage control and engine room. The engine room's wires and reconnect, and the damage board's three lamps, are tested; the other rooms are tested dimming on a disconnect;
  - `station_panel`, `indicator_lamp` (its "Sonar breaker" label example), `part_paint` (its breaker-wires wear case, if it names a system);
  - `dev_panel` (the two buttons), `sonar_scope`;
  - `sound_board` (the two events);
  - `game_screen` (darkening on a disconnect, the dip, and the alarm case for a breaker in another room becoming the disconnect).
- [x] **Verify.** `npm run lint:fix`, then `npx vitest run tests/components tests/audio`, then `npm run build`, all pass.

## Phase 4 — Docs

The docs describe the single breaker.

- [x] **Spec.** In `docs/specs.md`, update:
  - "Power and breakers", including:
    - how the battery disconnects (the three-heavy-things rule, the ping off the load, the hit chances);
    - the fix;
    - the charge kept and still charging;
    - the dip at 2.3 kW;
  - collisions and mines;
  - "dealt with where they happen";
  - the panel name plates;
  - the sonar's Auto switch line ("trip breakers");
  - the alarm panel;
  - the engine room's panels and the Load dial's red zone;
  - the mining room's Fuel panel;
  - the damage board's three lamps;
  - the sounds;
  - the difficulty tweak;
  - the solo room strip lamps.
- [x] **Crew play doc.** In `docs/crew_play.md`:
  - "breaker reset" becomes "battery reconnect";
  - the version line (line 39) says that across a deploy, a crewmate on the other version can't reconnect the battery, and that the other version's disconnect and reconnect sounds go unheard.
- [x] **Project file.** In `AGENTS.md`, the rooms line drops "the panel of a powered system (its breaker lamp and the wires that reset it)" and says the engine room's Battery panel carries the battery breaker's wires; check every other line against the change.
- [x] **Verify.** Re-read each changed doc line against the code; `grep -rn "breaker" docs/specs.md docs/crew_play.md AGENTS.md` shows only lines about the battery's breaker.

## Phase 5 — Whole check

The whole change is checked together, in the tests, the build and the browser.

- [x] **Checks.** `npm run lint:fix`, every test file touching power, breakers, the panels or the sonar, and `npm run build` pass.
- [ ] **Browser** (Chrome, `npm run dev` on its own port):
  - start a solo mission and press "Disconnect battery" in the dev drawer: every room darkens, the panels dim, and no other panel shows wires;
  - in the engine room the wires cover the Battery panel; match them and power returns with the charge kept;
  - run at Full, throw Rise, then hold the oxygen generator: the battery disconnects;
  - the console has no errors.
  - Close the tab and stop the server.
- [ ] **Verify.** Run the `delta-review` skill on every file changed, and re-run the affected tests after any fix it applies.

## Tests

- **Unit, `tests/game/power_grid.test.ts`:** disconnect and reconnect; charging while disconnected; no draw; the charge kept; `spend()` refused; a second disconnect refused.
- **Unit, `tests/game/balance.test.ts`:** the stack rules per crew size, the dip mark, and the disconnect chances under the extreme tweaks.
- **Unit, `tests/game/mission.test.ts`:**
  - overload disconnect on the host only;
  - the ping off the load;
  - a real Full + Rise + generator run disconnecting solo, and Full + Rise not;
  - seeded collision and mine chances;
  - reconnecting only in the engine room;
  - the emergency, the blocker and the strip;
  - the snapshot round trip with `disconnectSeed`, and a reconnect reaching a follower through the null-dropping database;
  - crew events and authority.
- **Unit, `tests/game/crew_input.test.ts`:** `reconnectBattery` valid; `resetBreaker` refused.
- **Component tests:**
  - the engine room's wires and reconnect;
  - dimming in every room;
  - the damage board's three lamps and the alarm panel without a Breaker lamp;
  - the dev drawer's two buttons;
  - the sonar scope unpowered;
  - the game screen's dark rooms, dip and klaxon;
  - the sound board's two events.
- **Deleted with their code:** `tests/game/breaker_box.test.ts`, `tests/components/rooms/system_panel.test.ts`.
- **Manual (Chrome):** as in Phase 5.

## Risks

- **The tanks' draw varies.** Blowing draws 1.2 kW only at full speed. If the trim eases off before the grace time ends, Full + Rise + a job might not disconnect. The real-run mission test in Phase 2 catches this; if it fails, ask the user before moving the limit.
- **The same load can trip the battery again straight after the fix** (accepted). Watch for it in the browser check and mention it in the report if seen.
- **Wires in the dark.** The wires over the Battery panel are read under the blackout's light, which is darker than the emergency red. Check them in the browser; this is accepted until the user says otherwise.
- **Mixed-version crews.** Across a deploy, a crewmate on the other version can't reconnect the battery, and the two sides' breaker sounds go unheard. No crash was found in the code (unknown event kinds are dropped, a missing burst compares false), but this is unverified in a real mixed crew.
- **Removing `SystemId` may reach further than mapped.** If a file not listed here uses it, stop and keep the smallest piece needed rather than spreading the change.

## Interactions with other planned features

- **The wear on the graphics card** (done 2026-12-13; why it is built so in `docs/wear_painting.md`) keeps today's wear formulas. Panel wear is worked out from each panel's size, controls and name plate, and this plan takes the breaker lamps off the name plates and the wires off most panels. Its side-by-side comparison is over, so the order of the two no longer matters.
- **`stage-1-background-png-encoding.md` and `stage-2-loading-time-breakdown.md`:** no interaction.

## Done when

- [ ] No per-system breaker, breaker lamp, or wires on any panel but the engine room's Battery panel remains in the code or on screen.
- [ ] An overload over 3.8 kW (solo) or 3.5 kW (full crew), held past the grace time, disconnects the battery on the host; the charge is kept and keeps charging.
- [ ] A ping never changes the load.
- [ ] Matching the wires in the engine room reconnects the battery, for any crew member there.
- [ ] Collisions and mines disconnect by their chances, scaled by difficulty.
- [ ] The lights dip as the load passes 2.3 kW.
- [ ] The damage board shows three lamps per room and the alarm panel has no Breaker lamp.
- [ ] `npm run lint:fix`, the affected tests and `npm run build` pass; the browser check passes with no console errors.
- [ ] `docs/specs.md`, `docs/crew_play.md` and `AGENTS.md` match the code.

## Go/no-go points

- If the real-run test shows that Full + Rise + a held job doesn't disconnect a solo boat (the trim eases off within the grace time), stop and ask the user whether to lower the limit or lengthen the stack, before Phase 3.
