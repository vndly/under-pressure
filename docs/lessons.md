# Lessons

Every bug fixed in this project, whoever found it, and every slip against a decision or a project rule, turned into a rule that stops the same kind of mistake. A review finding counts once it is confirmed. A new case of an existing rule sharpens that rule and adds its date instead of adding an entry.

Each entry: the rule, then one line on what broke and one on what now guards it, then the dates it happened. Grouped by area.

## Code

### Simulation

#### Gate on power only what actually draws power

- **Bug:** holding "Burn methane" during a blackout with empty tanks did nothing, so a boat with methane aboard could never recover. Again when a tripped helm breaker laid its wires over the helm levers, which the mission lets the player set without power: a panel's breaker wires go over its controls only when every control on it needs that power.
- **Guard:** `tests/game/mission.test.ts`, "jobs done by hand"; `tests/components/rooms/pilot_station.test.ts`, "should keep the telegraphs usable while the battery is disconnected" (since 2026-12-13 only the engine room's Battery panel, which holds no controls, carries wires).
- **Seen:** 2026-12-05, 2026-12-06

#### Test a value that changes with crew size at every crew size, and with a crew's tweaks at their extremes, and choose rounding near a threshold on purpose

- **Bug:** a crew of two got the solo-only room-strip lamps and both tools, because 1.67 rounded up to 2 and 0.67 passed a 0.5 threshold. Again when the breaker overload test ran for a full crew only: a solo player could never trip a breaker by drawing too much, since the most one player draws stayed under the solo limit and a ping's burst ended before the grace ran out; caught by review. A rule the spec promises must be reachable by one player too. Again when the difficulty tweak scaled both a mine's breaches and the weld time: from +50 a full crew's mine flooded the boat before the first breach could be welded; caught by review and shown by running the mine repair test at +50 and +100. A tweak that scales a hazard leaves alone the repair that races it. Again when Full dive asked the trim for 2.25 m/s: weight pulls a small crew's boat more gently, so a solo boat's tanks were full at 1.6 m/s; caught by running Full at every crew size. An order the helm offers must be reachable at every crew size.
- **Guard:** `tests/game/mission.test.ts`, "should light the room strip for a solo crew only", "should let every player carry one tool at a time, whatever the crew size" (every crew carries one tool since 2026-12-06) and "should disconnect a solo boat at full thrust while the tanks blow and the oxygen generator runs, …" (since 2026-12-13 a ping never counts towards the draw; the trip rule is held at every crew size by `tests/game/balance.test.ts`, "battery breaker"); `tests/game/mission.test.ts`, "should let a whole crew save the boat from a mine at the hardest difficulty: …", and `tests/game/balance.test.ts`, "should keep every race the crew must win winnable, at every crew size and difficulty"; `tests/game/helm.test.ts`, "should dive and climb faster at either Full, at every crew size".
- **Seen:** 2026-12-05, 2026-12-07, 2026-12-11, 2026-12-15

#### End a held job when its work runs out, so a control that vanishes under the finger never stays held

- **Bug:** the carried pump stayed held after it pumped a room dry and its plate vanished under the player's finger, so water coming back into that room would have been pumped with no press; caught by a test before it shipped. The first fix let go whenever the water ran out, even with a leak still refilling the room and the plate still under the finger; caught by review: a job ends when its control leaves the screen, not when its work pauses.
- **Guard:** `tests/game/mission.test.ts`, "should let go once the room is pumped dry, so new water isn't pumped without a press" and "should keep pumping against an open leak, however often it catches up with the water".
- **Seen:** 2026-12-06

#### A fixed control that stands for one of several things keeps showing the one its held job works on until the job ends

- **Bug:** a fixed Leak plate (a damage station tried on 2026-12-09, since replaced by plates that show up, one per leak) showed the room's largest leak on every frame, so while one leak was welded below another the plate jumped to the other: its gauge froze, its button went dark under the finger and the weld went on out of sight. The arm's one Extract button did the same when the drifting boat brought another deposit nearer mid-extract, and could even die and cancel the job. Both caught by review. Again the other way round: once the deposit being extracted drifted out of reach with another in reach, the button stood for the other one and stayed pressed, while the held job still named the first, blocked: nothing was extracted, the lamp went dark and crewmates saw the arm held; caught by review. When the control's thing changes under the finger anyway, the held job follows it.
- **Guard:** the arm keeps the deposit being extracted while it is in reach (`armTarget` in `src/game/mission.ts`); `tests/game/mission.test.ts`, "should keep aiming at the deposit being extracted while it stays in reach, though another comes nearer", fails without it. Each step turns a held Extract to the arm's target once its deposit leaves reach (`aimArm`); "should turn a held Extract to the deposit left in reach once the one being extracted drifts out of reach" fails without it. Each leak has its own plate again, so no leak plate changes leaks under the finger.
- **Seen:** 2026-12-09, 2026-12-13

#### Compute anything shown on a bounded dial within the dial's range, in every direction of travel; when a change raises what the simulation can reach, check every dial that shows it

- **Bug:** the heading dial read "90° down" while the boat went astern level, because the angle of travel was about ±180°. Again when ballast made a light boat quicker without a limit: it could reach about 15 m/s on a speed dial that stops at 8, and hit rock that hard; caught by review.
- **Guard:** the dial clamps every reading to its scale (`src/components/controls/analog_dial.vue`); `tests/components/controls/analog_dial.test.ts`, "should stop the needle at the ends of the scale when the reading is off it" (the buoyancy dial that once checked it gave way to the Tanks dial on 2026-12-12). A light boat is capped at 7.5 m/s ahead and 2.5 m/s up or down: `tests/game/submarine_body.test.ts`, "should go at most a quarter quicker ahead, …" and "should rise no faster than the top vertical speed, however light"; `tests/game/mission.test.ts`, "should never hit rock faster than the speed dial reads, however light the boat, at any crew size".
- **Seen:** 2026-12-05, 2026-12-07

#### Keep what the game must remember in the mission, never in a room's view: a room's view is made afresh on every visit

- **Bug:** the chart's plotted track lived in the chart's view, so it started over each time the player walked into the control room and showed only the way since the last visit; caught by review.
- **Guard:** the mission keeps the player's pencil mark on the paper chart and the sonar's Auto switch (`chartMark` and `sonar.auto` in `src/game/mission.ts`; the plotted track went with the chart table on 2026-12-10); `tests/game/mission.test.ts`, "should move the pencil mark only from the control room, and keep it while the player is away".
- **Seen:** 2026-12-07

#### Put every number that sets how hard the game is in `src/game/balance.ts`, gauge red lines and shoves included

- **Slip:** the hull gauge's red line (30) was written into the control room and a mine's shove (1.5 m/s) into the mission, against the rule that every balancing value lives in one file; caught by review.
- **Guard:** `hullWarning` and `mineShoveSpeed` in `src/game/balance.ts`; `tests/components/rooms/control_room.test.ts`, "should mark the hull gauge red below the hull warning"; `tests/game/mission.test.ts`, "should set off a mine the boat runs into, …" checks the shove.
- **Seen:** 2026-12-07

#### When a balancing value changes, rewrite every test name, bound, fixture, comment and doc that states its old feel or a limit measured against it

- **Slip:** raising a full crew's pump from 1.2 to 2 water a second left a test named "about steady" passing by 0.5 under bounds set for the old rate, a comment's "fails from about 1.2" measured with the old pump, and two reasons in the spec and the rejection log that no longer held; caught by review. Again when the pump tripled: a crew-play test set a room's water to a plain 30 that the faster pump emptied before its run ended, and only the game and room tests had been run; caught by review.
- **Guard:** search the value's name and its old number across `src/`, `tests/` and `docs/`, re-measure any threshold a comment quotes, and run every test folder that builds a mission (`tests/game`, `tests/components`, `tests/net`), as a fixture's plain number can lean on a rate it never names; `tests/net/snapshot_follower.test.ts`, "should sound each stroke of the player's pump once, …" now sizes its water from the pump rate; `tests/game/mission.test.ts`, "should gain steadily on an open leak for one person pumping in a full crew, …" fails at the old rate, and "should gain even on two open largest breaches …" holds the mine's two-breach claim (one pump lost on two until the user doubled it, the same day).
- **Seen:** 2026-12-12

#### When several crew members work in one step, a job checked at the step's start checks again for what it takes before taking it

- **Bug:** with a crew of several, one crew member's dump and another's burn of the last unit of methane could finish on the same step: both were cleared to work at the step's start, so the burn fed a full unit of fuel the hold no longer had, or the dump sounded for a unit already gone. Caught by review.
- **Guard:** the burn feeds only while methane is aboard and the dump tells only of a unit it truly let out (`work` and `dump` in `src/game/mission.ts`); `tests/game/mission.test.ts`, "should take the last unit of methane once when one crew member's dump and another's burn finish on the same step", both orders.
- **Seen:** 2026-12-11

#### Copy the mission's data through JSON, never `structuredClone`: the game screen keeps the mission inside Vue's reactive wrapper, which can't be cloned

- **Bug:** the mission's snapshot copied its parts with `structuredClone`, which throws on the reactive wrapper the game screen keeps every mission in, so the first snapshot taken in the game would have failed. Caught by review.
- **Guard:** `snapshot` and `restore` copy through JSON (`src/game/mission.ts`); `tests/game/mission.test.ts`, "should take and restore a snapshot through the reactive wrapper the game screen keeps the mission in".
- **Seen:** 2026-12-11

#### When one computer's mission takes on another's state, carry across by hand everything that depends on the moment: where the player stood, clocks whose crossings sound, and a walk's end

- **Bug:** the crew follower applied the player's unconfirmed actions again from the walk it kept, so a lever set or a tool taken just before walking off snapped back until the host confirmed it; a walk it didn't apply again left the held job held; applying a pump hold again reset the pump's clock, and the host's lagging clock replaced it, so strokes sounded twice or not at all; and the host, standing a crewmate in the room they were still walking to, never told their arrival. All caught by review. Again the other way round: a crewmate back after a reload kept the fresh mission's start in the control room as "their own walk", so they stood there while the host had them elsewhere; found in the playtest. What the player hasn't done yet is no walk of theirs to keep.
- **Guard:** `src/net/snapshot_follower.ts` takes the player's place from the host's first state unless they already acted (`tests/net/snapshot_follower.test.ts`, "should stand a returning player where the host last saw them, …"), stands the player where each action's message says before applying it, lets go of the job for each walk and keeps its own pump clock while pumping; `src/net/host_relay.ts` tells the arrival itself. `tests/net/snapshot_follower.test.ts`, "should keep a tool taken and a lever set just before walking off, …", "should let go of the job held on walking off, …" and "should sound each stroke of the player's pump once, …"; `tests/net/host_relay.test.ts`, "should tell the arrival of a crew member it still saw walking, …".
- **Seen:** 2026-12-11

#### Merge a control's repeated actions into one message only where applying the merge equals applying each in turn, and never past a later message

- **Bug:** the crew outbox added up wheel turns by their signed sum: a vent valve rocked back and forth sent a zero turn although venting counts each turn's size, a power valve turned past its end and back landed elsewhere on the host, and a turn merged into one waiting behind another control's message let the host confirm the earlier turn before applying it, so the valve snapped back. All caught by review.
- **Guard:** `src/net/input_outbox.ts` adds vent turns by size, sends the power valve's waiting turn before one the other way, and joins a wheel turn only to the newest message waiting; `tests/net/input_outbox.test.ts`, "should add up the size of each vent valve turn, …", "should send the power valve's waiting turn before a turn the other way, …" and "should not add a wheel turn to one waiting behind a later message, …".
- **Seen:** 2026-12-11

#### Make a stand-in for an outside service do what the service's code does, not what its summary says, and refuse what it refuses; make the adapter to the real service turn each of its outcomes into the interface's, failures included

- **Bug:** the in-memory database standing in for Firebase in the tests read lists back by the docs' "more than half" rule while the SDK's code uses "highest under twice the keys" and leaves holes, not nulls; it ran a transaction again after its update gave up, where Firebase stops at once, so racing joins could pass in tests and be refused live; and it quietly dropped undefined fields and non-finite numbers that Firebase throws on. All caught by review against the SDK's source. Again the other way round: the Firebase adapter let a transaction's rejection through where the interface reports it as not committed (the value kept changing, or a write of the same browser overtook it, a dropped connection's included), so a start or leave would have thrown; caught by review.
- **Guard:** `src/net/memory_database.ts`; `src/net/firebase_database.ts` turns the SDK's `maxretry` and `set` rejections into a transaction that didn't commit (no automated test: none reaches Firebase); `tests/net/memory_database.test.ts`, "should hand back a list as a list, and a record keyed by whole numbers as a list with holes …", "should give up at once when the update returns undefined, …" and "should refuse a write holding %s, as Firebase does".
- **Seen:** 2026-12-11

#### Decide a write that depends on what others may change in the same transaction as the check, and read whether it committed

- **Bug:** leaving the lobby read the crew's status, then removed the seat in a separate write, so a leave racing the host's start could take a seat from a crew that had set off; and a join ignored whether its transaction committed, so it could report a seat never written. Both caught by review.
- **Guard:** `leave` and `join` in `src/net/crew_lobby.ts`; `tests/net/crew_lobby.test.ts`, "should never leave a crew that set off short of a seat, …" and "should fail rather than seat a joiner whose seat the database never wrote".
- **Seen:** 2026-12-11

#### Decide what opening a crew's address again does for every status and role: Back, a reload and a bookmark all bring a player there

- **Bug:** a host going Back onto their crew's address after the mission, or reloading during it, took their held seat back and started the whole mission again alone, with authority, overwriting the crew's state; a crewmate reopening a finished crew rebuilt it too. Caught by review.
- **Guard:** the game screen reads the crew before taking the seat and sends home a host whose crew set off and anyone whose crew finished (`joinCrew` in `src/components/screens/game_screen.vue`); `tests/components/screens/game_screen.test.ts`, "should send %s home rather than start the crew's mission again".
- **Seen:** 2026-12-11

#### A database's disconnect write fires once: when the connection comes back, set it up again and put back what it removed

- **Bug:** a crewmate's connection dropping for a moment in the lobby ran their disconnect write, which took their seat away, and nothing took it again once they were back, so they waited in a lobby without a seat that someone else could take; suspected by review, then shown by a test. The first fix took the seat back, but a second drop while it was doing so came and went unseen, as the watch skipped it while busy and nothing changed afterwards; caught by review. Recheck the last state once busy work ends: a skipped event never comes again. Then a loading overtaken by the seat coming back as another crew member still recorded that it had said ready, so a later retake said ready for a mission still being painted; caught by review, shown by a test. Work an overtaken run finishes must not record anything for the new one.
- **Bug:** the same gap in the mission: the disconnect write marking a seat offline ran once, and nothing set it up again or marked the seat online when the connection came back, so a crewmate's job held after a moment's drop was never let go when they left for good, and the host's moment's drop ended every crewmate's mission at once. Found by review. Any reader that ends something on another's presence must allow for a drop that comes back. Then the seat taken back after a reconnect was written online even when the player had left while it was under way; caught by review. Work a listener starts must check it is still wanted before it writes, as stopping the listener doesn't stop the work. And the server may run a dead connection's disconnect write after the player is back on a new one, with no reconnect left to answer it; caught by review. Repair presence from what the player reads of their own seat, not only on the reconnect. That repair first marked the seat online while the reconnect was still setting its disconnect write up again, so a connection dying for good in between left it online; caught by review. Mark presence only once the write that takes it back is set up.
- **Guard:** the game screen takes its seat again when the crew it follows no longer holds it, ready again if it was, or goes home with the reason when the seat was taken (`retakeSeat` in `src/components/screens/game_screen.vue`); `tests/components/screens/game_screen.test.ts`, "should take its seat again, ready, after its connection dropped in the lobby, …" and "should go home with the reason when its seat, lost to a dropped connection, was taken meanwhile" "should take its seat again after a second drop that came while it was still taking it back" and "should not say it is ready for a mission it is still painting, …". In the mission, the lobby's watch marks the seat online and sets its disconnect write up again on every reconnect (`watch` in `src/net/crew_lobby.ts`), and a crewmate's computer waits 15 s for an offline host (`HOST_GRACE_MS` in `src/net/crew_link.ts`); `tests/net/crew_lobby.test.ts`, "should mark a seat online again, and offline on its next drop, …", and `tests/net/crew_link.test.ts`, "should play on when the host comes back in time, …" and "should let go again of the job of a crew member who came back and dropped out once more"; `tests/net/crew_lobby.test.ts`, "should not mark the seat online again for a player who left while it was still being taken back" , "should mark its seat online again when an offline mark lands while it is connected" and "should not mark the seat online before its disconnect write is set up again after a reconnect". The in-memory database drops a connection as Firebase does: its listeners hear first, then its disconnect writes run.
- **Seen:** 2026-12-11, 2026-12-13

#### Never wait on an outside service's answer without a time limit: a request sent just before the connection drops can be forgotten

- **Bug:** the Firebase SDK forgets the answer to a disconnect write set up just before the connection drops, so a join or a seat taken back would have waited forever; found by review in the SDK's source, shown by a test with a stand-in that never answers. The first fix gave up after 30 s but left the crew or seat it had just written, so others saw a crew with no host or a lobby that could never start; caught by review. When giving up, undo what the attempt already wrote.
- **Guard:** the lobby asks again after 5 s, up to six times, then says the crews can't be reached (`onDisconnect` in `src/net/crew_lobby.ts`); `tests/net/crew_lobby.test.ts`, "should ask again when no answer comes, …" and "should give up, saying the crews can't be reached, once no answer ever comes" and "should give up a crew it made, once its disconnect write never gets an answer", each checking nothing is left behind.
- **Seen:** 2026-12-11

#### Order a host's own reaction to a crewmate after the actions that crewmate already sent, and number a returning player's actions above their old ones

- **Bug:** the crew link released a dropped crewmate's job the moment their seat went offline, before the actions they had sent were applied, so a hold sent just before dropping out stayed held for good; a crewmate's own mission, ended as abandoned when the host left, never handed its end over to play, as it is no one's own event; and a player back in the same crew numbered actions from 1 again, below what the host had already confirmed, so their first actions snapped back. All caught by review.
- **Guard:** `src/net/crew_link.ts` releases at the next step, after the queued actions, and hands over the abandoned end; `src/net/snapshot_follower.ts` numbers from the clock. `tests/net/crew_link.test.ts`, "should let go of the job a crew member held down just before dropping out, …" and "should end every crew member's mission as abandoned when the host drops out"; `tests/net/snapshot_follower.test.ts`, "should number a returning player's actions above every number of their earlier visit, …".
- **Seen:** 2026-12-11

#### A crewmate's action that answers one state of the host's, such as a solved puzzle, names that state, and the host refuses it once the state has moved on

- **Bug:** the battery's reconnect named nothing, so a second crewmate's reconnect for the same wires, arriving after the battery had tripped again with new wires, would have closed the new disconnect unsolved. Caught by review.
- **Guard:** the reconnect carries the solved puzzle's seed and `apply` in `src/game/mission.ts` refuses it unless the battery is still disconnected with that seed; `tests/game/mission.test.ts`, "should refuse a reconnect for a puzzle solved before the battery tripped again", fails with the check removed.
- **Seen:** 2026-12-13

#### Check every field of what another computer sends before the game acts on it, a crew in the shared database included, for its range as well as its type; never rename or re-mean a field another version may still read, and match an own sound the host may also report by what it is about, never by counting

- **Bug:** the host checked only the kind of a crewmate's action, so a hold naming no job, from another version of the game, would have thrown inside the host's game loop and stopped everyone's mission; and over a link whose delay jumps about, a host state could set a job's work back after the player's own mission finished it, so "sealed", "fire out" or "ore taken" played twice, or past its end before the player's got there, so it never played. Both found by review, the second shown by a test with random delays.
- **Guard:** `isCrewInput` in `src/game/crew_input.ts`, used by `src/net/crew_link.ts`; `src/net/snapshot_follower.ts` plays a seal, fire out or deposit taken once per leak, fire or deposit id, whichever side tells of it first, and cargo let out or burnt from the host alone (a first fix counting ends per kind went stale after one the host told of first, and lost or delayed later ones; caught by review the same day). `tests/game/crew_input.test.ts`; `tests/net/crew_link.test.ts`, "should apply nothing of a crewmate's message holding %s, …"; `tests/net/snapshot_follower.test.ts`, "should sound %s as often as it happened, over a link whose delay jumps about" and "should not play again the player's own job end that the host told of before a reload". Again when the vent event's steam pressure was renamed to its share of the bursting pressure: a crew mixing a tab opened before a deploy with one opened after would have played a vent at a NaN volume, which throws in Web Audio and stops that player's frame loop for good; caught by review. The event now carries the old field beside the new one, and the sound board counts a missing share as none (`tests/audio/sound_board.test.ts`, "should hiss at a finite volume for a vent an older version of the game sent, …"; `tests/game/mission.test.ts`, "should report the part of a turn that let steam out, with the pressure left and its share …"). Again when the user renamed the resources, which the crew's actions and the host's state name: the crew play doc still said only the helm's levers went dead across versions, while the hold's weights read as not a number and some sonar names "undefined"; caught by review. A rename the user asks for still goes in `docs/crew_play.md`'s version line, with what the other-version player sees. Again when a crew read from the database had only its crew size's type checked: a lobby crew of a billion seats would have hung every visitor's list of open crews, and one of 2.5 seats let a player join a mission that could never be built; caught by review. A crew now reads as none unless it has 2 to 4 seats, and a seat outside the crew is left out (`parseMatch` in `src/net/crew_lobby.ts`; `tests/net/crew_lobby.test.ts`, "should read a crew whose size isn't a whole number from 2 to 4 as no crew" and "should leave out seats whose crew member is outside the crew"). The first fix filtered the seats only where crews are read, while the join still read them all: a player whose own seat was planted outside the crew got it back, never saw it in the crew, and took it back again without end; caught by review. Every reader of the same record applies the same check (`parseSeats`; "should seat a joiner in place of their own seat outside the crew, …"). Again when the words on screen moved into the language files: looking up a line for a room, tool or resource id another version of the game sent would have thrown and blanked that screen, where the old name tables showed nothing; caught by review. A lookup built from a received id reads as its key when no dictionary holds it (`translate` in `src/language/translate.ts`; `tests/language/translate.test.ts`, "should read a key no dictionary holds as the key, …").
- **Seen:** 2026-12-11, 2026-12-12, 2026-12-13, 2026-12-15

#### Time every way a map offers against the hazard that wears on it: a passage below the depth limit must not join two openings above it

- **Bug:** Petrel grotto's tunnel ran 550 m below the depth limit from the platinum pit to the basin, a way across the chart drawn and offered as a route, but the depth broke the hull before any crew got through, even solo at top speed; found in the playtest.
- **Guard:** the tunnel is filled in and a low tunnel from the gold chamber joins the east shaft above the limit (`src/game/petrel_grotto_layout.ts`); `tests/game/mission_map.test.ts`, "should never make the boat cross below the depth limit: every cave below it opens to shallower water in one place", for every map.
- **Seen:** 2026-12-11

#### When the game starts steering a value back to a remembered target, set the target wherever anything else sets the value outright

- **Bug:** the helm's automatic trim holds the depth the boat came to rest at on Level, but the dev drawer's Depth slider still only moved the boat, so the trim dragged it back to the old depth at 1.5 m/s; caught by review.
- **Guard:** the slider sets the held depth with the boat (`src/components/dev/dev_panel.vue`); `tests/components/dev/dev_panel.test.ts`, "should leave the boat at the depth its slider set, the trim holding it there on Level".
- **Seen:** 2026-12-12

#### Warn on what would last, not on a swing the game makes on purpose

- **Bug:** the Trim lamp went amber whenever the tanks neared full, which every solo dive takes them to for a moment, so the warning lit on every dive; found in the browser check.
- **Guard:** the lamp read the water that would hold the boat level, not the water a dive had in the tanks, with a test that a dive left it dark; both went with the lamp, which the user removed the same day, so no code holds this rule now.
- **Seen:** 2026-12-12

### Interface

#### Compare a pointer's angle with a control's stops the short way round the circle, never by plain subtraction

- **Bug:** the turning code the range switch and the order telegraphs share picked the stop nearest the pointer by the plain difference of angles, which jump from 180° to -180° at six o'clock; the ballast telegraph's Dive sits just above six o'clock, so a drag towards Dive that ran on past the bottom flipped it to Rise; caught by review.
- **Guard:** `src/components/controls/stepped_turning.ts` measures each stop's distance the short way round; `tests/components/controls/order_telegraph.test.ts`, "should keep Dive when a drag down its right half runs on past six o'clock, the nearest order taken round the circle", fails without it.
- **Seen:** 2026-12-13

#### A new state that holds the game must be checked against every way the other holds are set, not only the keys

- **Bug:** the loading screen blocked P and Escape, but hiding the tab while loading still paused the built game, opening the Paused dialog over the loading screen with the keys that close it blocked. Caught by review.
- **Guard:** `tests/components/screens/game_screen.test.ts`, "should not pause when the tab goes into the background while loading, in the built game".
- **Seen:** 2026-12-09

#### Hold a finished state on screen for a moment before closing what shows it: a state reached and closed in the same frame is never drawn

- **Bug:** the loading screen's bar told the game it was full on the very frame it filled, and the game closed the screen before that frame was drawn, so the player never saw the bar full. Caught by a test before it shipped. Again when the sonar's Auto switch pinged in the very step the wait ended, so the ping button's ring of lamps never showed its last lamp; found by the user.
- **Guard:** the bar shows full for 200 ms before it says so, counted from when its card shows (`src/components/hud/loading_screen.vue`; since 2026-12-13 the card shows only past 300 ms, and a loading done before it skips the bar); `tests/components/screens/game_screen.test.ts`, "should hold the mission behind the loading screen until its bar is full", fails without the wait. The Auto switch waits for the sonar to stand ready 0.4 s (`sonarAutoHoldSeconds` in `src/game/balance.ts`); `tests/game/mission.test.ts`, "should hold the sonar ready a moment before the Auto switch pings again, …" and "… after its power comes back …" (the hold starts over while the ring is dark, a gap caught by review), fail without the wait.
- **Seen:** 2026-12-09, 2026-12-12

#### Give a worn drawing CSS corners that match its shape, as a worn box round it cuts it out by them

- **Bug:** each lamp on the loading screen's cream card sat in a pale square: the card's wear leaves out every worn drawing inside it by the drawing's box and corners, and the round lamp's drawing had square ones.
- **Guard:** the lamp's drawing has round corners (`indicator_lamp.vue`); checked in Chrome, no automated test (happy-dom lays out no CSS).
- **Seen:** 2026-12-09

#### Key each row of a list, and each thing remembered as already announced, by something only it has, never by text two can share

- **Bug:** the status panel keyed its emergencies by their message, so two leaks in one room (a mine opens two from a crew of three) shared a key, and when the list changed at both ends at once it showed a third leak row; caught by review. Again when the control room's panel was renamed Indicators, like the pilot station's: the game screen remembered the alarms it had sounded by message alone, so the second Indicators breaker tripping would have sounded no alarm while the first was out; caught by a test before it shipped. The dev drawer's breaker chips, named by system alone, also showed two identical Indicators buttons; caught by review. Before giving a system a name another already has, check every place that tells systems apart by name.
- **Guard:** the status panel's list is gone since 2026-12-09, when every note on a panel became a lamp; the alarm lamps beside it say what is wrong, one lamp per kind (`src/components/rooms/control_room.vue`). The game screen remembers each alarm by its room and message. Its test and the dev drawer's for breakers whose systems shared a name went on 2026-12-13 with the per-system breakers.
- **Seen:** 2026-12-07, 2026-12-10

#### When one state of a control overrides another, let it override the look too, not only what a press does

- **Bug:** a damage plate's Spray, Weld or Pump button a crewmate held showed lit and pushed in, but faded like a dead button: the crewmate carries the one tool, so the job was also dead for the player, and the dead look stayed on top; caught by review.
- **Guard:** a crewmate's hold drops the dead look (`src/components/controls/hold_button.vue`); `tests/components/controls/hold_button.test.ts`, "should show a crewmate's hold lit at full brightness, though the job is dead for the player, …", and `tests/components/rooms/room_hazards.test.ts`, "should show a fire a crewmate sprays on its Spray button, pushed in and lit at full brightness, …".
- **Seen:** 2026-12-11

#### When a control starts showing in a new state of a screen, check the answer to its press shows in that state too

- **Bug:** the crew lobby's code plate, newly shown while the crew is being joined, copied the code on a tap, but the status line kept saying "Joining crew", as the joining branch came before the "Code copied" one; caught by review.
- **Guard:** `tests/components/crew/crew_lobby.test.ts`, "should copy the crew's code while joining too, saying so for a moment before it says it is joining again".
- **Seen:** 2026-12-11

#### Give every button a name no other control in the same room shares, plates and assistive technology alike

- **Bug:** once a damage station stood on every room's wall (tried on 2026-12-09), its water plate's button and maintenance's hydraulic pump button were both named "Pump" in one room, so assistive technology heard two Pump buttons and a test pressing "Pump" pumped water instead of pressure. Caught by a test before it shipped. Again when the plates went back to one per leak: two leaks in a room gave two buttons both named "Weld leak"; caught by review. Controls of the same kind need telling apart too.
- **Guard:** the damage plates' buttons are named for their job ("Spray fire", "Weld leak", "Pump water") while their plates keep the short verb, so water in maintenance never shows two Pump buttons, and the Weld buttons are numbered while a room has more than one leak (`src/components/rooms/room_hazards.vue`); `tests/components/rooms/room_hazards.test.ts`, "should number the Weld buttons while the room has more than one leak, …"; `tests/components/rooms/room_hazards.test.ts`, "should show the room's water after its fires and leaks, …", and `tests/components/rooms/maintenance_room.test.ts`, "should pump hydraulic pressure while its button is held".
- **Seen:** 2026-12-09

#### Disable a control whenever its action would do nothing, and show why next to it with a lamp whose name plate never changes

- **Bug:** Ping stayed clickable with less charge than one ping, and clicking it did nothing. Again when the engine room's "N methane ice in the hold" note was cut: it was the only thing saying why Burn methane was disabled with an empty hold; caught by review. Before cutting a note, check whether it is a disabled control's only reason. The lesson was logged that day, but the reason went back under the button only on 2026-12-08, found on a read-through of this file: logging a bug doesn't fix it, so fix the code in the same change.
- **Guard:** `tests/components/rooms/control_room.test.ts`, "should not offer a ping the battery cannot pay for"; `tests/components/rooms/mining_room.test.ts`, "should not burn methane while the tanks are full, with no lamp or note to say why" (the burn button moved there on 2026-12-08); the exceptions below by "should not dump a resource the hold has none of, leaving its gauge at 0 to say why" and "should not burn methane while the hold has none, leaving its gauge at 0 to say why". Since 2026-12-09 the reason is a lamp, never words that show up and go away: the user found those unrealistic on a panel (`docs/rejection.md`).
- **Exception:** the name form's button, disabled right under its empty field, has no note: the user had "Type a name first" taken off (2026-12-06). "Make oxygen" and "Pump" while their supply is full have no note either: the user chose to leave them so (2026-12-08); the tool cabinet's doors no longer shut out a full-handed player, a press swapping the tool in hand (2026-12-11). Nor do the cargo hold's dump buttons with nothing to dump, nor Burn methane with no methane aboard: the cargo hold's gauge reads 0, and the user had "No X in the hold" taken off both (2026-12-08). Nor do the Spray, Weld and Pump buttons without their tool in hand: the user had the tool lamps taken off (2026-12-09), and the room strip shows the tool in hand. Nor do Ping with too little charge and Burn methane with full tanks: the user had the Low charge and Tanks full lamps taken off (2026-12-10); the battery and fuel gauges show why. Nor does Extract while its target won't fit in the hold: the user had the Hold full lamp taken off (2026-12-12), and the cargo hold's gauges show why.
- **Seen:** 2026-12-05, 2026-12-06, 2026-12-08

#### While a dialog is open, make everything behind it unreachable and move focus into it, onto its card rather than a button, and keep it there when the part holding it goes out of reach; show one dialog at a time; close it on Escape wherever focus is

- **Bug:** Tab reached the room buttons behind the Paused dialog, and Enter started a walk while paused. Again when a mission ended from the dev drawer while paused: the Paused dialog stayed open under the report, its Resume button dead but still reachable by Tab. Again when the settings dialog listened for Escape on itself only: a click on its background moved focus to the page, and Escape then did nothing; caught by review. A dialog listens for Escape on the window. Again when the Paused dialog put the keyboard on Resume: opened with a key, the button showed a focus ring the user didn't want; the card (tabindex -1, no ring) takes the keyboard instead, and Tab reaches the buttons. Again when the map selector's arrow keys slid the focused chart into an inert slide: the browser dropped the keyboard to the page, outside the dialog, and Enter did nothing; caught by review. A part that goes out of reach under the keyboard (inert, hidden or disabled) hands it on to what replaces it, or to the card.
- **Guard:** `tests/components/screens/game_screen.test.ts`, "should put the strip and the room out of reach while the Paused dialog is open", "… once the report shows" and "should close the Paused dialog when the mission ends while paused, leaving the report alone"; `tests/components/settings/settings_dialog.test.ts`, "should close on Escape after a click on its background took the keyboard out of the field"; the card taking the keyboard by "should go back to the Paused dialog on Stay, still paused, with the keyboard on its card rather than a button", `tests/components/hud/mission_report.test.ts`, "should take the keyboard on its card, so no button shows a focus ring when it opens" and `tests/components/maps/map_selector.test.ts`, "should ring the chosen map and mark it pressed, the keyboard on the dialog rather than a chart", "should carry the keyboard from the chart in view to the next one an arrow key shows, keeping it in the dialog" and "should hand the keyboard back to the dialog when the arrow it pressed goes dead at an end".
- **Seen:** 2026-12-05, 2026-12-06, 2026-12-11, 2026-12-15

#### Unlock audio on a tap's release as well as on a press, and resume a suspended context on every gesture

- **Bug:** phones don't count the start of a touch as a gesture, so a sound context made on it stayed suspended for the whole game.
- **Guard:** `tests/audio/sound_board.test.ts`, "should resume a context the browser started suspended, on a later gesture".
- **Seen:** 2026-12-05

#### Focus a field before selecting its text: selecting alone doesn't move the keyboard

- **Bug:** the settings dialog selected the current name with `select()` only, so the keyboard stayed behind the dialog; caught by a test before it shipped.
- **Guard:** `tests/components/settings/name_form.test.ts`, "should start from a given name, selected so typing replaces it".
- **Seen:** 2026-12-06

#### Let a decoration laid over a control ignore the pointer

- **Bug:** the room strip's crew figure overlapped the bottom 5 px of the room buttons and took the clicks there, so clicking the room it was passing did not turn the walk round.
- **Guard:** `pointer-events: none` on `.room-strip-crew` in `src/components/hud/room_strip.vue`; no automated test (checked in the browser: the point under the figure's head belongs to the button). The figure is gone since 2026-12-10; the same rule now guards the wear laid over drawings' controls (`.part-wear` in `src/components/rooms/wear_pieces.vue`).
- **Seen:** 2026-12-06

#### Give every powered panel its dark state, and put each readout on it out explicitly: dimming the panel doesn't put a lamp out

- **Bug:** the ping button's ring kept relighting through the sonar's wait after the sonar lost its power or the battery could no longer pay for a ping, promising a ping that couldn't come. Again, found by an audit of the spec: the Reactor, Steam, Fuel and Chart table panels never dimmed or said "No power", the reactor lamp stayed lit, and the oxygen and hydraulic dials read on under their dimmed panels. A panel with hand controls goes dark too; only its hand controls keep working. Again the same day: the arm camera kept drawing the seabed, the Steady lamp kept lighting, and every breaker lamp stayed lit green through a blackout.
- **Guard:** `tests/components/rooms/control_room.test.ts`, "should keep the ping button's lamps dark through the wait once the sonar loses its power", "… while the battery can't pay for the next ping" and "should put the Auto lamp out while the sonar has no power, the switch still up"; `tests/components/rooms/engine_room.test.ts`, "should dim every panel in a blackout, leaving the valves working by hand" and "should put both reactor lamps out while the battery is %s"; `tests/components/rooms/pilot_station.test.ts`, "should put the Hydraulics lamp out while the helm has no power, …"; `tests/components/rooms/maintenance_room.test.ts`, "should read zero on both dials in a blackout"; `tests/components/rooms/mining_room.test.ts`, "should put the Steady lamp out while the arm has no power, …", "should darken the arm, its lamps out and its button dead, …" and "should dim the fuel panel in a blackout, leaving the burn and dump buttons working by hand". The breaker lamps went on 2026-12-13, with the per-system breakers.
- **Seen:** 2026-12-06, 2026-12-08

#### After every await, check that what was picked before it still stands: the screen before it navigates, a thread before it is sent work; and forget a cached connection that failed

- **Bug:** the Join panel's lookup and the home screen's Create crew went on to their crew after the player had already gone elsewhere, holding up the mission they chose with a Leave question; the panel also kept a failed connection, so its "Try again" never tried again. Both caught by review.
- **Guard:** a `gone` flag checked after the awaits, and a connection promise cleared on failure (`src/components/crew/join_panel.vue`, `src/components/screens/home_screen.vue`); `tests/components/crew/join_panel.test.ts`, "should not go to a crew whose code was looked up after the panel has gone" and "should try the crews' database again after it couldn't be reached, …"; `tests/components/screens/home_screen.test.ts`, "should not go to a crew created after the home screen has gone".
- **Bug:** the encoder pool's picture entry picked its thread, then waited for the picture's copy; a thread that failed meanwhile left the pool, and the piece sent to it waited forever, as a stopped thread drops its messages. Caught by review before it shipped.
- **Guard:** the thread is picked once the copy is made (`encodePicture` in `src/components/rooms/png_encoder.ts`); `tests/components/rooms/png_encoder.test.ts`, "should encode the picture on the page when its thread fails while the picture is being copied", hangs without it.
- **Seen:** 2026-12-11, 2026-12-12

#### Take a one-off message off the history entry once it is shown: Back and a reload bring the entry's state back

- **Bug:** the reason a crew turned the player down, handed to the home screen in its history entry, showed again on going Back to the home screen or reloading it; caught by review.
- **Guard:** the home screen takes it off the entry as it reads it (`takeCrewMessage` in `src/components/screens/home_screen.vue`); `tests/components/screens/home_screen.test.ts`, "should show why the player is back only once, …".
- **Seen:** 2026-12-11

#### A navigation held for the player's answer ends the moment a newer navigation starts, even one that stays on the same screen

- **Bug:** the "Leave the mission?" question held a back-button navigation. Going forward onto the mission again ran no leave check, so the question stayed open on a navigation that had already been replaced. Leave then did nothing, and Stay wound the tab's history so the next back press was lost. Caught by review. Let a superseded navigation go on (the router drops it), never stop it: stopping winds the history back.
- **Guard:** `tests/components/screens/game_screen.test.ts`, "should drop the question once the browser goes forward to the mission again, and ask afresh on the next back".
- **Seen:** 2026-12-06

#### A screen that reads its address once must get a fresh instance for every address, and ask before giving up a mission for another one

- **Bug:** the router reused the game screen between two crews' or maps' addresses and between its solo and crew routes. The screen reads its crew, map and crew size only when it is created, so a jump through the tab's history kept the old mission or lobby under the new address. Between two addresses of the same route only the update guard ran, so a fix that only remounted would have dropped a running mission without asking. Caught by review.
- **Guard:** the app keys its router view by the full address (`src/app.vue`), and the game screen's update guard asks the leave question for another address (`src/components/screens/game_screen.vue`); `tests/components/screens/game_screen.test.ts`, "should ask before going to another mission's address, …" and "should leave a mission of one's own for a crew's address once the player answers Leave, …".
- **Seen:** 2026-12-13

#### Keep CSS animations in step by setting their start time on the page's timeline, never with a delay worked out from the clock

- **Bug:** the first attempt to make the lamps flash together gave each one a negative delay from `performance.now()`. Each animation really starts on a later frame, so lamps lit at different moments drifted 30–50 ms apart. Caught in the browser before it shipped.
- **Guard:** the lamp sets `startTime = 0` on its flash (`src/components/controls/indicator_lamp.vue`); `tests/components/controls/indicator_lamp.test.ts`, "should flash in step with every other flashing lamp, however late it starts"; checked in the browser: four lamps lit at four moments share one phase.
- **Seen:** 2026-12-06

#### When an effect starts on the next frame, record what was asked for at once and count the queued one as already running

- **Bug:** the room's shake set its strength only in the frame callback that starts it, so a hit and a depth creak in the same frame queued two shakes and the creak's faint one overwrote the hit's full one; caught by review.
- **Guard:** `shake` in `src/components/screens/game_screen.vue` sets the strength when asked and keeps the waiting frame, which its guard counts as a shake going; `tests/components/screens/game_screen.test.ts`, "should keep a hit's full shake when the hull creaks below the limit in the same frame".
- **Seen:** 2026-12-08

#### Size a fixed-width text column, or anything set beside text, for the widest value it can show, not the one on screen

- **Bug:** the dev readout's columns were 14 characters wide, so a frame time of 100 ms or more ("Frame 100.0 ms") would have run straight into the "Step" label beside it. Caught in the browser before it shipped.
- **Guard:** the readout always puts a space between its columns, whatever the first one holds (`src/components/dev/performance_view.vue`); `tests/components/dev/performance_view.test.ts`, "should keep a space between the columns for the longest frame time", checks 1000 ms, the longest gap a sample keeps. In the lobby, below 30rem the sonar sits above the code (`src/components/crew/crew_lobby.vue`), checked in frames 320 and 360 px wide with "WWWW", as happy-dom lays out no CSS. Again on 2026-12-09, when the columns were laid out anew 15 characters wide on the assumption that 999.9 ms was the longest: a sample keeps gaps of exactly 1000 ms; caught by review. Again when the crew lobby, while joining, set the code's plate beside the sonar, sized by "HF7M": a code of wide letters ("WWWW", 211 px) overflowed the card on a 360 px phone; caught by review and measured for every letter a code can hold. Again on 2026-12-12, when the thrust lever's notches were renamed Reverse and Forward: the lever's engraved names were sized for Astern, so Forward ran past the quadrant plate's left edge; caught in the browser and measured for every name, set at 9 px; since 2026-12-13 the orders sit on the helm's order telegraphs, the thrust's at 11.5 so Forward fits its 45° segment, engraved along the arc only where a name fits there (`src/components/controls/order_telegraph.vue`).
- **Seen:** 2026-12-09, 2026-12-11, 2026-12-12

#### When a change alters what a component shows, search every test for that text and its classes, not only the component's own tests

- **Slip:** the dev readout's new layout dropped the padding after its labels; its own tests were updated, but a game screen test still looked for "FPS   60" and failed, unseen until the next change ran it.
- **Guard:** the game screen test reads the readout by its new class and spacing (`tests/components/screens/game_screen.test.ts`, "should show the frame loop's readout on the dev server, …"); before a run scoped to a few files, search `tests/` for the changed text and classes.
- **Seen:** 2026-12-09

#### On a canvas a finger can pan, act on a tap only where the finger lifts, and never on a touch the browser cancels

- **Bug:** on narrow screens the paper chart pans sideways under a swipe, but it moved the player's pencil mark on every press, so each swipe to pan the chart threw the mark to where the finger landed; caught by review.
- **Guard:** a finger places the mark only where it lifts, and a cancelled touch leaves it alone (`src/components/displays/paper_chart.vue`); `tests/components/displays/paper_chart.test.ts`, "should place the mark where a finger lifts, but leave it where it was when the finger pans the chart instead".
- **Seen:** 2026-12-10

#### Follow one pointer at a time on a part that drags: a second finger's press, move and lift leave the drag alone

- **Bug:** the map selector's swipe took a second finger's press as a new press, so a tap with another finger while one swiped left the row shifted and could show another map on its lift; caught by review.
- **Guard:** a press from another pointer while one is down is ignored (`src/components/maps/map_selector.vue`); `tests/components/maps/map_selector.test.ts`, "should follow only the first finger of a swipe, a second finger's tap moving nothing".
- **Seen:** 2026-12-15

#### Block the browser's touch gestures only on the form of a part that takes them: a still picture lets a swipe scroll the page

- **Bug:** the paper chart's `touch-action: none` stayed on its still pictures in the map selector and on the home screen's card, so a swipe that started on a chart could not scroll a page too tall for the screen; caught by review before it shipped.
- **Guard:** `.paper-chart-sheet.is-still` sets `touch-action: auto` (`src/components/displays/paper_chart.vue`); no automated test (happy-dom applies no touch gestures).
- **Seen:** 2026-12-10

#### When typing starts a lookup on its own, drop the answer for a value the player has since changed, and look up the new one

- **Bug:** the Join panel's code field looked a code up as its fourth character was typed, but a last character corrected while the lookup was still out was never looked up (a lookup already running turned it away), and the old code's answer then showed "No crew with that code" under the corrected code, or took the player to the old code's crew; caught by review.
- **Guard:** the lookup drops its answer when the code changed meanwhile and looks the new one up once it ends (`joinByCode` in `src/components/crew/join_panel.vue`); `tests/components/crew/join_panel.test.ts`, "should look up the code as corrected while the last one was still being looked up, …".
- **Seen:** 2026-12-11

#### A control that builds a screen again counts as leaving it: hold it shut while work under way there would be given up

- **Bug:** choosing a language in the settings builds the home screen again, which the screen's crew creation read as the player going elsewhere, so a crew still being created when the player switched language was made and given up at once; caught by review.
- **Guard:** the home screen's Settings button is disabled while a crew is created (`src/components/screens/home_screen.vue`); `tests/components/screens/home_screen.test.ts`, "should hold the settings shut while a crew is being created, …".
- **Seen:** 2026-12-15

### Layout

#### Gate any narrow-screen adjustment on the same breakpoint as the layout (64rem), so desktop never changes

- **Bug:** the chart's labels shrank on desktop windows 1025–1240 px wide, because the font scaled with the canvas width. Again when the paper chart that replaced it first lettered at a size scaled with its width, which would have shrunk its labels on the same windows; caught before it shipped, on reading this rule.
- **Guard:** the paper chart letters at one size and, below 64rem, keeps its width and pans sideways (`src/components/displays/paper_chart.vue`); `tests/components/displays/paper_chart.test.ts`, "should letter at one size, however wide the sheet".
- **Seen:** 2026-12-06, 2026-12-10

#### Layer things inside a room by page order, never with a z-index

- **Bug:** a tripped panel's wire puzzle, lifted with `z-index: 1` over its dimmed controls, showed on top of the Paused dialog and the end report.
- **Guard:** `.station-panel-cover` in `src/components/rooms/station_panel.vue` is positioned with no z-index; no automated test (checked in the browser with the game paused).
- **Seen:** 2026-12-06

#### Clip anything that moves past the screen's edges, or the page grows scroll bars while it moves, and paint what it uncovers as what it moves over

- **Bug:** the room's shake moved it up to 6 px past the window's edges, so the page showed scroll bars on every hit and on each depth shudder; found by the user once the shudder made it frequent. Again when the wall behind the rooms was painted lighter than the page: each shake uncovered a strip of the page's dark grey along the room's edges; caught by review.
- **Guard:** `overflow: hidden` on `.game-screen` in `src/components/screens/game_screen.vue`, and its background in the wall's paint; no automated test, since happy-dom does no layout (checked in the browser: the page overflowed 6 px across and 17 px down while shuddering before the fix, and not at all after; with the room held mid-shake, the screen behind it reads the wall's grey, not the page's).
- **Seen:** 2026-12-08, 2026-12-13

#### Size the margin a moving picture wraps round in by the biggest picture that crosses it, on the narrowest screen, with a frame's drift to spare

- **Bug:** the smoke's billows came round from one side of the room to the other once they had drifted a fifth of the room's width past its edge, but they are sized by the room's height, so on a phone held upright the biggest ones vanished at one edge and popped in at the other while still in sight; caught by review.
- **Guard:** the overhang is at least 0.6 of the biggest billow's size (`billowsAt` in `src/components/rooms/smoke_billows.ts`); `tests/components/rooms/smoke_billows.test.ts`, "should bring a billow round to the other side only once it has drifted wholly out of sight, on a phone too".
- **Seen:** 2026-12-11

#### Let grid children shrink below their content, or one wide item pushes the screen sideways

- **Bug:** a fire card was 1 px too wide on a 360 px phone, so the room scrolled sideways.
- **Guard:** `.room > * { min-width: 0; }` in `src/assets/styles.css`; no automated test (checked by eye at 360 px).
- **Seen:** 2026-12-06

#### Never size a flex item's width from a height it gets by stretching: fix the width and let only the height stretch

- **Bug:** the phone tool slot, stretched to the rooms' height with its width set by `aspect-ratio` (from `height: auto`, then from `height: 100%`), grew to 306×408 px and squeezed the six rooms to 8 px each; caught in the browser before it shipped.
- **Guard:** the slot keeps a fixed width and stretches only in height (`src/components/hud/room_strip.vue`); no automated test, since happy-dom does no layout (checked at 360, 412 and 640 px: slot and rooms both 55.5 px tall).
- **Seen:** 2026-12-09

#### When a control or its name plate gets less width, or a note goes under one, check it at the narrowest width of each layout: a 360 px phone and a 1025 px desktop

- **Bug:** a tripped breaker's wires, moved from a full-width breaker box into half-width panels, shrank to 18×13 px touch spots on phones in damage control and the engine room. Again when the alarm lamps took the right of the status panel's row: its eight gauges shrank on desktops narrower than about 1340 px and cut "Steam pressure" and "Hydraulics" to an ellipsis. Again when the burn button got its reason under it: in the button's 4.5rem phone column it wrapped to four lines and pushed the engine room 13 px past a 360×778 screen; caught in the browser before it shipped. Again when the engine room's Reactor and Steam panels learned to go dark: their "No power" plate, pinned to the panel's top right, lay over the breaker lamp in a 161 px phone panel, as the Battery panel's already did; caught by review and measured in the browser. Again when the damage station's plates went side by side on phones: "Extinguisher" ran past its plate's third of the screen; caught in the browser before it shipped. Again when the alarm panel's column was sized to its lamps: a tripped Alarms breaker's wires, which take the panel's width, would have shrunk to about 9rem; caught by review. Again in crew play: three crewmates' name plates in the control room's box on the room strip pushed the room's name out and ran over the next box; suspected by review, seen in Chrome. Again when the gear that opens a crew's tweaks joined the home screen's row of crew keys: the row ran 28 px past a 360 px phone card's padding; measured in Chrome before it shipped. Check the most a box can hold, not the one case first in mind. Again when the helm's levers gave way to order telegraphs: the levers' drawings filled a box that shrank, but each telegraph took a fixed 12rem, so at 1025 px the pair ran 85 px past the Helm panel; caught in the browser.
- **Guard:** the room strip's name keeps 4rem and the plates shrink to their first letters, clipped inside the box (`src/components/hud/room_strip.vue`), checked in Chrome at 1030 and 1920 px with three long names, and at 360 px with three initials under one box. `tests/components/rooms/engine_room.test.ts`, "should mark the room while the battery is disconnected, so phones stack the battery's row"; checked by eye at 360 px (39×29 px spots), when each panel had a breaker. Damage control's tool rack has spanned the room's width since its pump panel went (2026-12-06), and has had no breaker or wires since 2026-12-12. The status panel sets its gauges in two rows of four while it is too narrow for eight (a container query in `src/components/rooms/control_room.vue`); checked at 1025 and 1280 px with no plate cut short. The burn button has sat in the mining room's full-width Fuel panel since 2026-12-08 (`src/components/rooms/mining_room.vue`), and the engine room's Fuel panel holds its gauge alone; checked at 360×778: the engine room ends at 721 px. The alarm panel's column is a fixed 15rem (`src/components/rooms/control_room.vue`). The "No power" plate went on 2026-12-09: a dark panel says nothing in words. A damage station's three plates sat side by side on phones, and "Extinguisher" was cut short in a third of a 360 px phone until its tool plate took smaller letters; both went on 2026-12-09, when the plates went back to showing up one per hazard, full width on phones. Below 64rem the home screen's crew keys and gear shrink to 2.375rem (`src/components/screens/home_screen.vue`); measured at 360 px: the row ends 4 px inside the card's padding. Each helm telegraph takes its size as a most and shrinks with the panel (`src/components/rooms/pilot_station.vue`, `src/components/controls/order_telegraph.vue`), checked in Chrome in frames 360, 1025 and 1400 px wide.
- **Seen:** 2026-12-06, 2026-12-08, 2026-12-09, 2026-12-10, 2026-12-11, 2026-12-13

#### Give a room's own width cap to wide screens only: a scoped rule on the room's root beats the shared narrow-screen cap

- **Bug:** the mining room capped its width at 76rem on its scoped root, which outranks the shared `.room` rule's 40rem on narrow screens, so on tablets the mining room alone spread past every other room's column; caught by review.
- **Guard:** the mining room's narrow-screen block sets its width back to 40rem (`src/components/rooms/mining_room.vue`); checked in Chrome, no automated test (happy-dom lays out no CSS).
- **Seen:** 2026-12-10

#### Centre a screen's contents in its full-height box with `safe center`, so contents taller than the window spill downwards, where they scroll; and let that box grow with them, so its background scrolls along

- **Bug:** the home screen's chart card made its contents about 530 px tall, and `place-content: center` in its full-height grid spilled them above the top of shorter desktop windows (or zoomed ones), where the title could not be scrolled to; caught by review before it shipped. Again when the Join a crew panel made the home screen taller than a short phone: the photograph, sized to the window, stopped where the page began to scroll; suspected by review, seen in Chrome in a 360 × 560 frame.
- **Guard:** `.home-main` uses `place-content: safe center` (`src/components/screens/home_screen.vue`); the photograph's screens are grids at least the window's height (`.photo-screen` in `src/assets/styles.css`); no automated test (happy-dom lays out no CSS).
- **Seen:** 2026-12-10, 2026-12-11

### Displays

#### On a round screen, fit text by the narrowest width its letters span, and leave out text that can't fit

- **Bug:** the sonar's depth labels were placed by the rim's width at their line, so near the top of the scope, where the circle narrows above the line, the rim cut off their first figures; found in the browser check.
- **Guard:** each label is placed by the rim at whichever edge of its letters lies farther from the centre, and left out past the rim (`drawDepthLines` in `src/components/displays/sonar_scope.vue`); `tests/components/displays/sonar_scope.test.ts`, "should mark the true depths across the scope at the %i m range, …".
- **Seen:** 2026-12-12

#### Draw a display's world past the map's edges by the rule the simulation uses there, unless the display clips to the map

- **Bug:** the sonar's seabed copied the map's edge column 100 m outward and counted everything beyond as water, while collisions count everything off the map as rock, so the scope showed open water behind the boat at the start where the hull hits rock; found by the bug review.
- **Bug, again:** the first fix ended the sonar's coastline at the surface past the field's sides, so the scope, closing every line, filled the water instead of the rock; caught by review. A filled outline must close round what it fills: change where a line ends, and check which side the fill falls on.
- **Guard:** the seabed sonar hears counts every column off the map as rock, and its lines close round that rock a map's breadth out (`isFieldRock`, `traceLevel` and `closedRoundRock` in `src/components/displays/chart_contours.ts`); the paper chart, which clips to the map, keeps its own; `tests/components/displays/chart_contours.test.ts`, "should run the Kestrel trench's coastline as sonar hears it along both edges of the map wherever the water reaches them, …" and "should close every line of %s's coastline as sonar hears it round the rock, …".
- **Seen:** 2026-12-13

#### Read a token colour in any format before blending it: the build rewrites opaque rgba() as hex

- **Bug:** in the look review's preview, two arm camera designs drew solid red and solid green, because a colour helper read only rgba() and the production build had turned the tokens into hex.
- **Guard:** `colorWithAlpha` and `mixColors` in `src/components/displays/canvas_support.ts`; `tests/components/displays/canvas_support.test.ts`, "should read a colour the build wrote as hex, short or long".
- **Seen:** 2026-12-06

#### Multiply every coordinate of a drawing made to scale by the scale

- **Bug:** the arm camera's sail had its base at 5 px instead of 5 m above the hull's centre line, so stray light lines showed inside the hull, and on a narrow camera the sail would float off it.
- **Guard:** the arm camera went on 2026-12-10; the sonar scope draws the boat and the arm's reach in metres times its scale (`src/components/displays/sonar_scope.vue`); `tests/components/displays/sonar_scope.test.ts`, "should circle the arm's reach round the boat, to the scope's scale".
- **Seen:** 2026-12-06

#### Cull a display's work by what it shows, not by how far its data reaches: when the two part, every filter tied to one must follow the view

- **Bug:** the sonar scope picked its rock grain by the ping's reach, which then also set the rim; once the range switch let the rim close in to 50 m and the ping reach 200 m, every frame of a ping's picture laid out and blurred up to 16 times the specks it showed, all clipped away. Caught by review.
- **Guard:** the scope filters its specks by the range it shows this frame (`range` in the scope's drawing state, `src/components/displays/sonar_scope.vue`); `tests/components/displays/sonar_scope.test.ts`, "should lay out only the specks within the scope's range, though the ping reaches farther".
- **Seen:** 2026-12-11

#### Place what stands on a drawn line by the line exactly as drawn, every nudge included

- **Bug:** the arm camera's deposits could float up to a metre above the rough seabed or sink into it, because their placement ignored how far each outline point was nudged across. Again when the sonar scope replaced the camera: its deposit rings floated half a cell above the seabed's line, drawn at the deposits' cell centres while the line runs along the cells' feet; caught in the browser before it shipped.
- **Guard:** the sonar stands a deposit's triangle on the seabed's line under it (`echoPlace` in `src/components/displays/sonar_scope.vue`); `tests/components/displays/sonar_scope.test.ts`, "should stand each deposit's triangle on the seabed's line under it, its name centred above".
- **Seen:** 2026-12-06, 2026-12-10

#### Skip a canvas frame while the canvas has no size: one error ends a display's frames for good

- **Bug:** the sonar scope drew a circle of radius −2 when its canvas was 0 px wide; the browser threw, and as each frame asks for the next only after drawing, the scope froze until the room was left. Seen when a browser check swapped out the page.
- **Guard:** `tests/components/displays/sonar_scope.test.ts`, "should draw nothing while it has no size, and draw again once it has one".
- **Seen:** 2026-12-06

#### Spread canvas work done while the game runs over frames, cut a big painting into pieces, and time it in the browser at a 2× pixel density

- **Bug:** the panels' worn paint was worked out pixel by pixel in one go as a room opened, then turned into one big picture: entering the control room stalled the game for about half a second at 1× and over a second at 2×. A canvas draws lazily, so everything drawn on a big one was paid for at once when it was turned into a picture (`toBlob`), 36–80 ms. Again with the bulkhead's worn wall, painted on one whole-screen canvas: waiting between plates didn't help, because the browser held the drawing back and did it all at once, 60–100 ms at 2×. Both caught in the browser before they shipped. Slicing the code doesn't slice the drawing: cut big paintings into pieces turned into pictures.
- **Guard:** `src/components/rooms/panel_paint.ts` waits for the next frame whenever painting has used 8 ms of it, and draws each piece of at most 192 CSS pixels at once on the graphics card (`src/components/rooms/wear_gl.ts`, since 2026-12-13; before, the soft wear was worked out once per CSS pixel on the page), handing it to the encoder pool to be turned into a picture; the bulkhead paints through the same pieces (`src/components/rooms/bulkhead_paint.ts`). Tests in `tests/components/rooms/panel_paint.test.ts` and `tests/components/rooms/bulkhead_paint.test.ts` (the wrinkle tile's test of working out a few rows a step went with the tile, now drawn on the graphics card, 2026-12-13); checked in the browser at 2×: no painting step over 12 ms, and a 1920×1002 wall painted in about 2 s with no frame over 17 ms.
- **Seen:** 2026-12-07

#### Let background canvas work give way: skip work a newer request overtakes, give up work nothing wants any more or that can no longer succeed, and put the many small paintings behind the few that matter

- **Bug:** a window drag queued a full painting of the panels for every size it passed through, so the right one came seconds late. Then the bulkhead's wall held the panels' painting line for its whole 2 s, so a room's panels waited behind it on arrival, and a wall the crew had turned away from still painted in full. Again when every part (dial, wheel, plate) got its own wear: parts mount before their panel, so on a room's first visit all of them queued ahead of the panels. Again when the pieces of a picture began to be turned into pictures side by side: a piece that couldn't be made no longer stopped the painting, so the rest of a whole wall was painted and thrown away, just when canvases ran short. All caught by review. Again (2026-12-13) when the wear moved to the graphics card: without WebGL2 every panel, wall and part still read its drawing and worked its wear out before finding it couldn't be drawn, and as nothing was kept, again on every room entry; caught by review.
- **Guard:** a resized panel or wall repaints once its size has held for 200 ms (`src/components/rooms/station_panel.vue`, `src/components/rooms/bulkhead.vue`); the wall paints each piece in a turn of its own, a frame apart, so panels go between its pieces, and gives up when no hold on it still wants it (`piecesInTurns` in `src/components/rooms/panel_paint.ts`, the wants in `src/components/rooms/picture_shelf.ts`); parts paint in lesser turns that join the line only once it stands empty (`inLesserTurn` in `src/components/rooms/panel_paint.ts`); a picture paints no more pieces once one of them couldn't be made (`startPiece` there); no panel, wall or part works its wear out while the graphics card can't draw it (`wearDrawable` in `src/components/rooms/wear_gl.ts`, asked first in `panel_paint.ts`, `bulkhead_paint.ts` and `part_paint.ts`). Tests in `tests/components/rooms/station_panel.test.ts`, `tests/components/rooms/bulkhead.test.ts`, `tests/components/rooms/bulkhead_paint.test.ts` and `tests/components/rooms/part_paint.test.ts`, "should let the panels and walls paint first, …"; "should paint no more of a panel once a piece can't be turned into a picture" and "… of a wall …" in `tests/components/rooms/panel_paint.test.ts` and `tests/components/rooms/bulkhead_paint.test.ts`. `tests/components/rooms/part_paint.test.ts`, "should not read a part where the browser can't draw its wear, …".
- **Seen:** 2026-12-07, 2026-12-08, 2026-12-09

#### Tie a painted picture to what it was painted from: check that still holds when the painting reads it, and record it when the picture is done, not when it is asked for

- **Bug:** a part's wear was kept under the name and size it had when asked for, but drawn from the part as it stood when its turn came, so a tool cabinet door opened meanwhile could leave its open shape kept under "shut". A resized screen took its new size as soon as its repaint began, so every frame until the new wear was done drew the old size's smudges out of place. Both caught by review. Again when the battery's wire puzzle kept its wear under its wire count alone: the wear reads each terminal band's material from its colour, so every later puzzle with the same count showed stains placed for the first one's colours, such as cream ageing on a band now red; caught by review. A part's wear name holds everything drawn in it that can change, colours included.
- **Guard:** each part's painting gives up when its name or size has changed since it was asked for, and a screen draws its wear only at the size it was painted for (`src/components/rooms/part_paint.ts`); `tests/components/rooms/part_paint.test.ts`, "should keep no picture under a box's old name …" and "should draw no wear on a resized screen until its new wear is painted, …". The wire puzzle's wear is named by its terminals' order too (`src/components/controls/wire_puzzle.vue`); `tests/components/controls/wire_puzzle.test.ts`, "should keep its wear under a name of its own for each order of the terminals, …".
- **Seen:** 2026-12-08, 2026-12-13

#### Leave out of a painted background only what paints itself, never a drawing that moves over it

- **Bug:** the room strip's wear cut a hole for every drawing on it, the walking crew figure's included, so a bare patch stayed where the figure first stood; caught by review.
- **Guard:** a worn box leaves out only what wears its own way (`[data-worn]` and screens, in `src/components/rooms/part_paint.ts`); `tests/components/rooms/part_paint.test.ts`, "should leave out of a box only what wears its own way, …".
- **Seen:** 2026-12-08

#### Fill a worn part with its material's token, flat; draw any shading over it in a part the wear leaves out

- **Bug:** the helm lever's new ball knob was filled with a gradient from the bakelite-light token to the bakelite token, and the wear reads each pixel's material from its nearest token colour: the colours in between lie nearer brass, panel paint and lamp glass, so about nine tenths of the knob would have worn as steel, paint and glass; caught by review.
- **Guard:** the knob's body is flat `--color-bakelite`, its shading a separate circle in the drawing's `leftOut`; since 2026-12-13 the knob sits on the helm's order telegraphs (`src/components/controls/order_telegraph.vue`), whose brass frame is flat `--color-brass` too; `tests/components/controls/order_telegraph.test.ts`, "should give the knob a flat bakelite body and the frame flat brass, the knob's shading in a part the wear leaves out".
- **Seen:** 2026-12-12

#### A cache that frees the least recently used counts letting go as use

- **Bug:** the panels' wear pictures were reordered only when taken, so a picture shown until a room was left was freed before pictures painted later but long out of sight, and walking back repainted it; caught by review.
- **Guard:** `release` in `src/components/rooms/picture_shelf.ts` moves the picture to the end of the line; `tests/components/rooms/panel_paint.test.ts`, "should free last the picture a panel showed until just now…".
- **Seen:** 2026-12-07

#### Line a drawing up with CSS in the CSS's own unit: a rem is not always 16 px

- **Bug:** the panels' wear put the rust blooms and the corner wear 8 px in, while the panel draws its rivets and corners at 0.5rem, so a larger browser font size moved the rivets off their rust; caught by review.
- **Guard:** the wear takes the panel's corner as half the root font size (`src/components/rooms/panel_paint.ts`); `tests/components/rooms/panel_wear.test.ts`, "should weep rust from the rivets wherever they sit…"; `tests/components/rooms/panel_paint.test.ts`, "should draw again when the root font size changes…".
- **Seen:** 2026-12-07

#### Key a canvas drawn only on change by its picture's pixel size too: resizing the picture to a new pixel density clears it

- **Bug:** the paper chart drew again only when its size on the page or the mark changed, so zooming the browser, or moving to a screen of another pixel density, cleared its picture and left it blank; caught by review.
- **Guard:** the chart keys its drawing on its picture's pixel size as well (`src/components/displays/paper_chart.vue`); `tests/components/displays/paper_chart.test.ts`, "should draw again once the screen's pixel density changes, as resizing the picture clears it".
- **Seen:** 2026-12-10

### Audio

#### Make a level fed by repeated input die away over the time between inputs, so it doesn't depend on how often they come

- **Bug:** the vent valve's hiss rose to its loudest at any turning speed: each turn restarted a 20 ms rise and the fade began only after it, so turns reported every 17 ms left it no time to die away. A first fix still started the fade 30 ms after each turn, which tied the loudness to the frame rate. Caught by rendering the sounds offline and measuring them before they shipped.
- **Guard:** `tests/audio/sound_board.test.ts`, "should hold the hiss at a loudness that follows the turning's speed, however often the turns come".
- **Seen:** 2026-12-06

#### Set an audio setting's value right after cancelling its scheduled changes: cancelling can drop it back to its default, full volume for a gain

- **Bug:** each new vent hiss began at full volume, a click, because cancelling the scheduled volume changes also dropped the silence the loop started from, leaving the gain at its default of 1. Caught by rendering the sounds offline before they shipped.
- **Guard:** `tests/audio/sound_board.test.ts`, "should start each hiss from silence, setting its volume again after clearing what was scheduled".
- **Seen:** 2026-12-06

#### Move an audio setting with a glide (setTargetAtTime) when a later change may have to take over: a ramp still under way overrides what is scheduled before its end

- **Bug:** letting go of the mining arm within 0.45 s left its motor climbing to full pitch as it faded: the spin-down was scheduled before the spin-up's ramp ended, so the ramp won; caught by review.
- **Guard:** `tests/audio/sound_board.test.ts`, "should spin the arm's motor up so its spin-down can take over at any moment, leaving no ramp scheduled to override it".
- **Seen:** 2026-12-06

#### Give a low-pass or high-pass filter's resonance (Q) in dB: Web Audio reads it so for those two types, unlike the others

- **Bug:** the low-oxygen muffling filter was given a Q of 0.707 for a flat edge, the usual linear value, but Web Audio read it as 0.707 dB, a linear Q of about 1.09, which adds a bump of about 1.7 dB below the cutoff; caught by review before it shipped. A flat edge is 20 × log10(√½), about -3 dB.
- **Guard:** `tests/audio/sound_board.test.ts`, "should give the muffling a flat edge, its resonance set in dB as Web Audio reads a low-pass filter's".
- **Seen:** 2026-12-09

#### Give every sound something above 150 Hz: laptop and phone speakers don't play deep bass, so a sound made of low tones alone goes unheard

- **Bug:** a unit of methane burning sounded only a 70 Hz pure tone, which the user's speakers didn't play, so burning methane made no sound at all; found by the user.
- **Guard:** `tests/audio/sound_board.test.ts`, "should reach above 150 Hz for the %s event, where small speakers still play", for every mission event.
- **Seen:** 2026-12-12

#### Never leave the frame loop alone to stop a looping sound: a hidden tab stops animation frames but not sound

- **Bug:** a held job's sound would have played on in a background tab, because only the frame loop told it to stop; caught by review.
- **Guard:** `tests/components/screens/game_screen.test.ts`, "should stop the sound of a held job when the tab goes into the background, where frames stop but sound plays on".
- **Seen:** 2026-12-06

### Tests

#### Check a rule across every seed on the pure function, not by mounting a component per case

- **Bug:** the wire puzzle test mounted 500 puzzles to check the terminals never match the wires' order; it took about 5.5 s, past the 5 s limit, so every full run, verify and deploy failed.
- **Guard:** the layout lives in `src/components/controls/wire_layout.ts`; `tests/components/controls/wire_layout.test.ts` checks 5,000 layouts in milliseconds, and the component test keeps a 40-puzzle check that the box shows that layout.
- **Seen:** 2026-12-06

#### Don't take happy-dom's word for what a hidden tab does: real browsers stop animation frames there, but not the network, so drain on a timer whatever the network fills

- **Bug:** the dev-server change to the tab-hidden pause was described, and tested, as the game "keeping running" in the background; happy-dom keeps firing frames, but a real browser stops them, so the mission only waits without the Paused dialog. Again in crew play: a crewmate's hidden tab kept taking the host's states, whose events piled up with no frame to play them, and would all have played at once when the tab showed again; caught by review.
- **Guard:** the comment on the visibility handler in `src/components/screens/game_screen.vue` and the test "should not pause when the tab goes into the background on the dev server" say only what the game does, not what the browser does with frames. A hidden crew tab drops the crew link's events on a timer (`keepSteppingWhileHidden`); `tests/components/screens/game_screen.test.ts`, "should drop the crew's sounds that came while a crewmate's tab was hidden, …", holds frames back while hidden, as a browser does.
- **Seen:** 2026-12-06, 2026-12-11

#### Unmount every app a test mounts: the apps share the one router, so one left mounted follows later navigations

- **Bug:** the app tests left their apps mounted. Once the game screen asked before leaving, the leftover game screens held up the next test's navigation until it timed out after 5 s.
- **Guard:** `enableAutoUnmount(afterEach)` in `tests/app.test.ts`; the game screen tests unmount theirs in `afterEach`.
- **Seen:** 2026-12-06

#### A test of what happens midway through some work waits until the work has started, counts the work started rather than finished, and is shown to fail without the behaviour it is named for

- **Bug:** two wall-painting tests acted after a fixed number of frames, while the shared wrinkle tile was still painting and before the wall had a single piece: "should give up a wall nothing wants any more, …" checked that nothing more was painted when nothing had been, and "should let a room's panels paint between the pieces of a wall" passed even with the wall painted in one turn. Caught by review. Again when the empty-hold note under Burn methane went: "should drop the reason once methane can be burned" started with that note, so it now checked a note going away that had never shown; caught by review. When a change hides something, check every test that waits for it to go. Again when parts stopped holding the painting line while their pictures were made: "should keep no picture under a box's old name …" had held the line with another part's unfinished picture, which no longer holds it, and once reworked it still passed with the name check removed, because its painting waited a frame and the box's own repaint overtook it; caught by running it against the check broken on purpose. When a change moves what holds a line or a turn, rerun each test that leans on it against src broken on purpose. Again when the wear's pictures began to be encoded in background threads: "should give up a wall nothing wants any more, …" counted the wall's finished pictures as the pieces it had started, which held only while a stubbed `toBlob` finished a picture the instant it began; one more wait before a picture's address left a piece started before the give-up finishing after it, and the test failed with the give-up working. Caught by the test's run.
- **Guard:** both tests let frames go until the wall's first piece exists, assert that some but not all of its pieces were painted when they act, and were each run against src broken on purpose (the wall in one turn, the `wanted` checks skipped, pieces not freed), failing every time (`tests/components/rooms/bulkhead_paint.test.ts`). The box test holds the line with a painting of its own and stands the clock still, so its painting never waits a frame; it fails with the name check removed (`tests/components/rooms/part_paint.test.ts`). The burn test starts with Burn methane dead with full tanks and asserts it before the fuel drops (`tests/components/rooms/mining_room.test.ts`, "should offer to burn methane once the tanks have room"). The give-up test now counts the pieces drawn when the wall is let go of (by the stand-in for the graphics card, since 2026-12-13: an encoding now starts a few promise turns after its piece is drawn), and still fails with the `wanted` check skipped.
- **Seen:** 2026-12-08, 2026-12-09, 2026-12-12

#### A test that runs frames or timers by hand drives the clock too: work timed by the real clock behaves differently on a busy machine

- **Bug:** a bulkhead painting test ran a fixed number of frames on the real clock, then awaited the painting. The painting waits a frame whenever 8 ms have passed, so on a busy machine it needed more frames than the test ran, and the test hung until its 5 s limit in about one full run in four, which can block a deploy. Again in the part painting tests, which let six frames go on the real clock and failed under a full run's load. Again in the window-drag tests, which spaced sizes 20 ms apart on real timers against a 200 ms settle time, so a stalled worker could see a drag end midway; caught by review.
- **Guard:** the test's frame helper moves `performance.now` 1 ms per read (`frameByFrame` in `tests/components/rooms/bulkhead_paint.test.ts`), as the tests that check the painting is spread over frames already did; reproduced with a 3 ms stall per painting step: it timed out before, passed in 252 ms after. The same holds for timers: the window-drag tests now fake `setTimeout` and `clearTimeout` and move time themselves (`tests/components/rooms/bulkhead.test.ts`, `tests/components/rooms/station_panel.test.ts`); with real timers a 250 ms stall let the 200 ms settle time run out mid-drag. The part painting tests now move the clock the same way (`enableDrawing` in `tests/components/rooms/part_paint.test.ts`): once parts stopped holding the line while their pictures were made, they failed in two full runs out of four on a busy machine, and passed four out of four after. The station panel tests too (`enableDrawing` in `tests/components/rooms/station_panel.test.ts`): their wait for a panel's wear ran out under a full run's load.
- **Seen:** 2026-12-08, 2026-12-09

#### A test that waits for a held job to end must check the mission didn't end it: the end of a mission lets go of every job

- **Bug:** the repair test's helper waited for the pump to let go and took the full crew's mission ending (oxygen gone while the mine's fire burned) for a room pumped dry, so it failed later on water still standing there, far from the cause. Caught by the test's first run.
- **Guard:** `holdUntilDone` in `tests/game/mission.test.ts` throws with the outcome when the mission ends during the job.
- **Seen:** 2026-12-07

#### Place a test's boat by the hull's size, not by a depth worked out for today's hull

- **Bug:** the seabed bounce test put the boat's centre at 292 m over a floor at 300 m, meaning its keel 2 m up; once the hull was made 10 m tall instead of 12, the keel sat 3 m up and the boat no longer reached the floor in the test's step.
- **Guard:** the test places the centre at 298 m less the hull's half height (`tests/game/submarine_body.test.ts`, "should bounce off the seabed and report the impact").
- **Seen:** 2026-12-11

## Working

#### "No hints" means no how-to text anywhere, short notes under controls and button labels included

- **Slip:** added lines such as "Clockwise for more power, more fuel and more steam" after the user chose no learning or teaching; removed the same night. Again on the new bilge pump button ("Each press pumps for a second"), caught before it shipped: a new control gets no how-to line either; only its blocker shows. Again on the maintenance buttons' plates, "Hold to make oxygen" and "Hold to pump", caught by the user: the plates came off, and a button's name says what it does, never how to work it. Again in two blocked-control notes, "Fetch the welder from damage control" and "Too fast: slow down to mine", found by an audit of the spec: a blocker says what is wrong, never what to do.
- **Guard:** `docs/rejection.md`, "Teaching the player"; `tests/components/rooms/maintenance_room.test.ts`, "should show no name plate on either button, only name them for assistive technology"; `tests/game/mission.test.ts`, "should explain why a held action is blocked".
- **Seen:** 2026-12-05, 2026-12-06, 2026-12-08

#### After rewriting tests, compare their names with the last commit's: every test gone must be one meant to go; and a test whose setup changed must still fail without the behaviour it is named for

- **Slip:** a script that replaced the reactor lamp's test cut from it to the next line starting `it(`, which skipped the `it.each` tests in between and deleted two of them; another cut ran one test past its target in the mining room. Caught by comparing each changed test file's test names with the last commit's before reporting. Again when the per-system breakers gave way to one battery breaker: "should draw nothing from the battery while pumping" kept the tanks from blowing by disconnecting the battery instead of tripping the helm's breaker, which stopped every draw, so the test could no longer fail if the pump drew power. Caught by review.
- **Guard:** a cut ends at a test named in full, and every changed test file's names are compared with `git show HEAD:<file>` before the work is reported. A test whose setup is rewritten is run once against src broken on purpose; the pumping test now holds the tanks still with no hydraulic pressure, the battery connected, and fails with the pump drawing (`tests/game/mission.test.ts`).
- **Seen:** 2026-12-09, 2026-12-13

#### Check every fact a doc or log line, or a question to the user, states against the code before writing it

- **Slip:** the rejection log's entry for the cut panel notes said the methane ice count still shows in the mining room's cargo hold; the manifest shows weight, not a count. Caught by review. Again in `docs/specs.md`: an audit against the code found eight claims it didn't bear out, among them a red flat-battery alarm no one can see (the flat battery cuts the alarm panel's power too) and a largest breach that "needs" two players, which one player handles alone in a test. Then the rewrite itself promised gaps in the chart's track where the chart had no power, while the track joins those stretches with a straight line; caught by review. Again, found by a second audit: "the richer the resource, the deeper its zone" while the map put cobalt above manganese, a depth dial that "turns red" at the limit (its red arc is fixed), and an arm camera that names only deposits within reach (it names every one in view). Again in a question to the user on the low-oxygen layer's place in the room: it said one lighting test assertion stood in the way of one order, having read only one of the two assertions on the light layer's neighbours, so the answer had to be asked again. Read every assertion a question leans on. Again in a question on speeding up the wear pictures: it blamed reading each picture back from the graphics card, measured on a benchmark's own canvases, while the game's painting canvases already live in memory, so the option picked was what the code already did. A benchmark speaks for the code only where it builds what the code builds: check the code's own setup before carrying a benchmark's cause over to it. Again in comments: four said solo play never downloads the Firebase SDK, while the home screen's Join panel loads it on every visit to list the open crews; caught by review. When a later step adds a caller, recheck every comment that says who calls. Again in the crew play spec: a fact check found seven claims the code didn't bear out, among them "every other sound plays on every computer" (a control's feel plays only under the hand working it) and a host dropping out ending the mission "for everyone" (the host's own runs on); write the doc from the code's branches, not from the plan's summary. Again in a question to the user and the plan it fed: the battery's disconnect was said to light the alarm panel's Battery lamp red "as a flat battery does", but the alarm panel runs on the battery and goes dark with it, so neither ever lights that lamp; caught by a test rewrite. Before naming what a lamp or gauge shows, check what powers the panel it sits on. Again in the spec line on the reconnect: it said held buttons draw again at once, but a held button lets go as soon as its job is blocked, as in any blackout; caught by review. Read the controls' own handling of a blocked job, not only the mission's, before saying what the player's hands still hold.
- **Guard:** this rule; `tests/game/mission_map.test.ts`, "should lay every dearer resource deeper than all of a cheaper one, …", holds the map to the spec's rule.
- **Seen:** 2026-12-06, 2026-12-07, 2026-12-08, 2026-12-09, 2026-12-11, 2026-12-13

#### When a new pick replaces an earlier one, search the logs and the spec for the old pick and fix every line that still names it

- **Slip:** the rejection log still said the 1960s underwater TV won the arm camera's look, and that the tool cabinet held two tools, after later reviews swapped the TV for the vector monitor and added the pump. Caught on a read-through of the log. Again when the player was let choose the language: the spec was fixed, but the rejection log's language entry still said the player can't change it; caught by review. A dated entry gets a Changed line rather than a rewrite.
- **Guard:** this rule; no automated test.
- **Seen:** 2026-12-08, 2026-12-15

#### Log a design idea the user turns down in `docs/rejection.md` in the same turn, an artifact's options included

- **Slip:** the wear lab's lower-resolution option was turned down by the user (it only blurred the wear) and not logged until the plan that followed.
- **Guard:** this rule.
- **Seen:** 2026-12-09

#### No `!` assertions, tests included: handle the miss instead

- **Slip:** wrote `items[0]!` in the simulation tests instead of using the value a call returned or a helper that throws.
- **Guard:** `AGENTS.md`, TypeScript rules.
- **Seen:** 2026-12-05

#### Every new colour starts as a token, shadows and scrims included

- **Slip:** wrote `rgba()` shadows and a dialog scrim straight into components.
- **Guard:** `AGENTS.md`, UI rules.
- **Seen:** 2026-12-05

#### Check a phone layout in a frame truly 360 px wide, never a headless Chrome window

- **Slip:** headless Chrome won't make a window narrower than 500 px, so "360 px" screenshots in the room alternatives review were 500 px pages shrunk to fit, and its virtual clock can capture a canvas before its font loads.
- **Guard:** phone checks load the game in an iframe 360 px wide (or the Chrome tool), as the 2026-12-06 port of the picked designs did.
- **Seen:** 2026-12-06
