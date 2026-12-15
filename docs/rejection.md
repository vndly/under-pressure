# Rejected ideas

Design ideas the user turned down or passed over, so they aren't proposed again. An idea here comes back only when something new defeats the reason it was cut; whoever brings it back names the entry and the new fact. Ideas that are only postponed live in `docs/future.md`, not here.

Each entry: the idea, the date, why it was cut, and what was chosen instead. Grouped by area, newest last.

## Scope

### A cargo quota per mission

- **Date:** 2026-12-05
- **Why cut:** the user wants missions to collect money only, for now.
- **Instead:** the money a mission makes is the value of the cargo sold at the dock; there is no minimum.

## Learning

### Teaching the player: hints on each station, a guided first mission, a how-to-play page

- **Date:** 2026-12-05
- **Why cut:** the user wants no learning or teaching in the prototype "for the moment".
- **Instead:** controls carry only their names and status readouts, the mission starts straight away, and the home screen has no how-to-play page.

### Blocked-control notes that say what to do: "Fetch the welder from damage control", "Too fast: slow down to mine"

- **Date:** 2026-12-08
- **Why cut:** passed over; a note that tells the player what to do is teaching.
- **Instead:** a blocked control's note gives the reason only: "No welder in hand" (or extinguisher, or pump), "Too fast to mine". Since 2026-12-09 the reason is a lamp with a fixed name plate (the Steady lamp), never words; a dead Spray, Weld or Pump button says nothing, the room strip showing the tool in hand.

## Screens and look

### A side cutaway of the whole boat with a walking crew figure

- **Date:** 2026-12-05
- **Why cut:** much more work and smaller controls than one room per screen.
- **Instead:** one room fills the screen, with a strip of the boat to walk between rooms.

### The "modern naval glass" and "industrial diesel" looks

- **Date:** 2026-12-05
- **Why cut:** the user chose the 1960s analog look.
- **Instead:** painted steel panels, cream dials, brass valve wheels, bakelite knobs, phosphor sonar.

### Designing for phones held sideways

- **Date:** 2026-12-05
- **Why cut:** the user chose portrait for phones (and desktop first for the prototype).
- **Instead:** desktop, plus phones held upright down to 360 px wide.

### A hatch drawing on the walking screen

- **Date:** 2026-12-06
- **Why cut:** the user wanted only the "Walking to…" plate between rooms.
- **Instead:** the plate alone, centred.

### A breaker box panel in each room

- **Date:** 2026-12-06
- **Why cut:** the user wanted each system's breaker lamp on that system's own panel, and panels in a row the same height.
- **Instead:** the lamp sits beside each panel's name plate, and the wires appear on the tripped panel; since 2026-12-10 the lamp is set into a larger name plate, left of the name.

### Wires shown in a pop-up opened from the breaker lamp, or under every panel's controls

- **Date:** 2026-12-06
- **Why cut:** a pop-up costs an extra tap; the user chose to fix the panel they look at.
- **Instead:** the wires lie over the dead controls, and go under them only where the controls still work by hand (helm levers, engine room valves, the mining room's burn and dump buttons, tool rack).

### One engine gauges breaker, shown on all four engine panels or in a breaker box of its own

- **Date:** 2026-12-06
- **Why cut:** the user wanted the engine room to work like every other room.
- **Instead:** each engine panel's gauges (reactor, steam, fuel, battery) have their own breaker.

### Annunciator windows, and two levels of threshold per alarm

- **Date:** 2026-12-06
- **Why cut:** the user wanted a lamp and a label per alarm; new red thresholds for every gauge would add about six balance values.
- **Instead:** green when clear, amber for a gauge in its warning zone, flashing red when something is broken.

### A separate Ready lamp beside the Ping button

- **Date:** 2026-12-06
- **Why cut:** the user wanted Ping to feel like a real button that shows it is ready.
- **Instead:** the button's rim lights green while a ping is ready.

### Money in the cargo manifest

- **Date:** 2026-12-06
- **Why cut:** the user wanted the manifest to match the load gauge.
- **Instead:** each resource's weight in tonnes, with no worth or money; since 2026-12-08 on a gauge of its own rather than a typed table.

### Reordering only the room strip, not the boat

- **Date:** 2026-12-06
- **Why cut:** the crew marker and walking times would no longer match the strip.
- **Instead:** the new order (control, pilot, engine, maintenance, mining, damage) is the boat's layout from bow to stern, with the bow on the left of the strip; since 2026-12-15, by the user, control, pilot, mining, maintenance, damage, engine, the boat reordered with the strip.

### A top-down map in the control room

- **Date:** 2026-12-06
- **Why cut:** the boat moves only along and down, so a view from above would show it stuck on one line; the user chose to skip it.
- **Instead:** the side-view chart only.

### Other fonts: Jost with Barlow Semi Condensed, Michroma with Sofia Sans Condensed, VT323 with Share Tech Mono

- **Date:** 2026-12-06
- **Why cut:** passed over in the look review (https://claude.ai/artifact/L4D4BZMCFUY3eC8tcggMUo).
- **Instead:** Saira Stencil One for titles and Saira Semi Condensed for plates, bundled with the game. Since 2026-12-10 the game's name is in Stardos Stencil Bold (see "Other game title looks").

### Other panel colours: hammertone blue, control-room teal, red night lighting

- **Date:** 2026-12-06
- **Why cut:** passed over in the look review (https://claude.ai/artifact/L4D4BZMCFUY3eC8tcggMUo).
- **Instead:** haze grey panels and a matching dark grey behind them; since 2026-12-13 the wall behind the rooms is the panels' paint a few shades darker (see "Other room walls in the panels' metal").

### Other screen backgrounds: hull frames with frame numbers, pipe runs, painted cork lining

- **Date:** 2026-12-06
- **Why cut:** passed over in the look review (https://claude.ai/artifact/L4D4BZMCFUY3eC8tcggMUo).
- **Instead:** riveted steel plates laid like brickwork, kept faint (60% strength).

### Other walking markers: a radio-dial needle, lamps along the keel, a route bar under the rooms

- **Date:** 2026-12-06
- **Why cut:** passed over in the look review (https://claude.ai/artifact/L4D4BZMCFUY3eC8tcggMUo).
- **Instead:** a small crew figure that walks along the strip, facing where it is going; since 2026-12-10 no marker on the strip, and a brass rule on the "Walking to…" plate shows how far the walk has got.

### Other ways to show how far a walk has got: keeping the strip's walking figure, brass filling the "Walking to…" plate behind darkened letters, the loading screen's phosphor blocks set into the plate, the plate's letters lighting up left to right

- **Date:** 2026-12-10
- **Why cut:** passed over in the walk progress review (https://claude.ai/artifact/KyTeotRQ8A1nfzDnRz2aL1, round 1).
- **Instead:** a 3 px brass rule that grows along the foot of the "Walking to…" plate, starting again from empty when the walk turns round, with the plate's padding raised to 7 px up and down and 16 px across (10 px under the words), as picked in round 2; the strip's figure is gone.

### Other hold buttons: a mushroom head, a ring of lamps that fills with the job, a telegraph key

- **Date:** 2026-12-06
- **Why cut:** passed over in the look review (https://claude.ai/artifact/L4D4BZMCFUY3eC8tcggMUo).
- **Instead:** a square lamp lens: dark glass at rest, amber when lit, sinking while held.

### Other charts: an Admiralty chart, grease pencil on plotting glass, a pen plotter, an oscilloscope graticule with depth and distance scales, rock filled with horizontal scan lines

- **Date:** 2026-12-06
- **Why cut:** passed over in the look review (https://claude.ai/artifact/L4D4BZMCFUY3eC8tcggMUo) and the room alternatives review (https://claude.ai/artifact/SG4zQaXeY9Vhu2uwvSZWCi).
- **Instead:** a 1980s vector display, green lines on black, with smooth contours: the rock's outline rounded, filled with a faint glow, with two fainter contour lines inside it.
- **Brought back:** 2026-12-10, by the user: the chart table becomes a paper map with no plotter, so the boat is placed by hand from the sonar (see the control room redesign entries).

### Other arm camera views: a detailed floodlit seabed, an engineer's reach plot, pixel art, a green phosphor television, rock drawn as strata lines

- **Date:** 2026-12-06
- **Why cut:** passed over in the look review (https://claude.ai/artifact/L4D4BZMCFUY3eC8tcggMUo) and the room alternatives review (https://claude.ai/artifact/SG4zQaXeY9Vhu2uwvSZWCi).
- **Instead:** a vector monitor in glowing strokes like the chart, with a teardrop submarine and name tags on the deposits. Since 2026-12-10 the mining room has no camera (see the blind mining room entry).

### Always-on notes under panels: the oxygen generator's draw a second, the methane ice in the hold (", feeding…" while burning), the tool in hand

- **Date:** 2026-12-06
- **Why cut:** the user had them taken off.
- **Instead:** the panels show no always-on notes; the notes left appear only while something is wrong. The methane in the hold still shows, by weight, on the mining room's methane gauge, a taken tool still leaves its cabinet door open, and the room strip shows the tool in hand as a drawing. Since 2026-12-09 no notes appear at all: whatever is wrong shows on a lamp with a fixed name plate.

### A blinking submarine on the chart

- **Date:** 2026-12-06
- **Why cut:** the user wanted the submarine on the chart not to blink.
- **Instead:** the submarine holds steady and bright.

### Words on the room strip's Mute and Pause buttons

- **Date:** 2026-12-06
- **Why cut:** the user wanted icons on them.
- **Instead:** a speaker (crossed out while muted) and a pause sign; screen readers and the tooltip still name each button. Since 2026-12-09 both buttons are gone: Escape, P or the browser's back button pause, and sound always plays.

### Other ways to show the tool in hand: the strip's crew figure carrying it, its drawing held up from the screen's bottom corner, a tool badge on the mouse pointer

- **Date:** 2026-12-06
- **Why cut:** passed over in the tool-in-hand review (https://claude.ai/artifact/8mfZ9eNoMacQUwMEu8G1Ff).
- **Instead:** a slot at the right end of the room strip (where the clock was; since 2026-12-09 nothing follows it, the dev server's bug button having moved to the bottom left corner), showing the tool's cabinet drawing, or an empty brass hook with hands empty.

### Other themes: a 1900s steam tunnelling machine, a 2140s probe submarine under a frozen moon's ice, a 1930s airship diving into a gas giant, a 1980s asteroid mining hauler

- **Date:** 2026-12-06
- **Why cut:** the user wants to keep the current theme; passed over in the themes review (https://claude.ai/artifact/8mfZ9eNoMacQUwMEu8G1Ff).
- **Instead:** the 1960s submarine stays.

### The word "Dev" on the room strip's dev drawer button

- **Date:** 2026-12-06
- **Why cut:** the user wanted an icon on it, like Mute and Pause.
- **Instead:** a bug drawing; screen readers and the tooltip name it "Dev tools".

### A mission clock on the room strip

- **Date:** 2026-12-06
- **Why cut:** the user had it taken off.
- **Instead:** the mission time shows only in the end report.

### A "Type a name first" note and a focus ring on the name field

- **Date:** 2026-12-06
- **Why cut:** the user had both taken off.
- **Instead:** the button stays disabled while the field is empty, and the blinking caret shows the field has the keyboard.

### White leak lamps and steady amber breaker lamps on the damage board

- **Date:** 2026-12-06
- **Why cut:** the user wanted every lit lamp on the board red, and the breaker lamp to flash like the fire and leak lamps.
- **Instead:** the fire, leak and breaker lamps all flash red, told apart by their plates.

### The Paused dialog's buttons side by side

- **Date:** 2026-12-06
- **Why cut:** the user wanted them stacked.
- **Instead:** every dialog's buttons stack one above the other at the card's full width.

### Leaving a mission without being asked

- **Date:** 2026-12-06
- **Why cut:** the user wanted every way out of a mission under way to ask first.
- **Instead:** the Paused dialog's button, the browser's back button and any other way out of the app open "Leave the mission?" (Leave, then Stay; since 2026-12-09 a solo player's back button pauses first, and asks once paused); closing or reloading the tab gets the browser's own question, in the built game only. A finished mission leaves at once.

### The label "Leave the mission" on the Paused dialog, and outlined leave buttons

- **Date:** 2026-12-06
- **Why cut:** the user wanted "Leave mission", and both leave buttons red.
- **Instead:** "Leave mission" in the Paused dialog and "Leave" in the question, each with an alarm-red face, brass rim and cream letters.

### Lamps flashing out of step, each from the moment it lit

- **Date:** 2026-12-06
- **Why cut:** the user wanted the damage board's red lamps to flash at the same time.
- **Instead:** every flashing lamp in the game keeps one shared one-second beat, so a lamp lit later flashes in step with the rest.

### Other panel finishes: hammertone (hammered enamel, scratched, grime in the low corners), navy repaint (brushed enamel, chips through to red oxide primer, touch-up patches), the wrinkle finish without damp, the damp boat (sprayed orange-peel enamel, rusting)

- **Date:** 2026-12-07
- **Why cut:** passed over in the panel finish review (https://claude.ai/artifact/HKv48mGmWQYrHWVLYtxdoR); hammertone and navy repaint in its first round, the rest in its second.
- **Instead:** "damp wrinkle", the merge of the last two: crinkle enamel in the same haze grey, edges and corners rubbed to bare steel, chips and scratches round the controls and paint rubbed thin there, rust weeping from the rivets and the bigger chips, water streaks, and grime gathered low.

### Other bulkhead wears: patchwork plates (each plate its own shade in blotchy paint, light wear), a sweating hull (heavy rust and long water streaks from every seam), battle scars (plates dished between their rivets, welded patches over old breaches, dents, heavy scuffs)

- **Date:** 2026-12-07
- **Why cut:** passed over in the bulkhead wear review (https://claude.ai/artifact/FaouFhq5isxcPC3abVDGQ4).
- **Instead:** "panel wear": the panels' damp wrinkle carried onto the bulkhead, each plate worn its own way: crinkle paint, a slightly different shade per plate, rust weeping from rivets and seams, water streaks, chips along the seams, scuffs low and grime gathered at the foot of the wall.

### Panels with hand controls left lit without power, and the oxygen and hydraulic dials reading on

- **Date:** 2026-12-08
- **Why cut:** passed over; the user wants one rule for every powered panel.
- **Instead:** every powered panel dims and shows "No power" while its system has none, the Reactor, Steam, Fuel and Chart table panels included; their hand controls still work, their gauges read 0, the reactor lamp goes out, and the chart still shows its map. Since 2026-12-09 a dark panel says nothing in words: its breaker lamp says why, and the reactor's two lamps both go out. Since 2026-12-10 the chart is paper, on no breaker, and stays lit in a blackout.

### Readouts left working in a blackout: the arm camera and its Steady lamp, or the breaker lamps alone

- **Date:** 2026-12-08
- **Why cut:** passed over; the user wants nothing that uses energy to work without power.
- **Instead:** without power the arm camera's screen goes blank and the Steady lamp goes out, and in a blackout every breaker lamp goes dark, a tripped panel still showing its wires. The arm camera went on 2026-12-10.

### Reason notes under "Make oxygen" and "Pump" while their supply is full, and a "Hands full" note under the tool cabinet

- **Date:** 2026-12-08
- **Why cut:** passed over; the user chose to leave these controls without a note.
- **Instead:** the two buttons and the cabinet's doors are simply disabled; a taken tool still leaves its door open. Since 2026-12-11 the doors no longer shut out a full-handed player: taking another tool puts the one in hand back first.

### "No lithium in the hold" (and the like) under each empty resource's dump button

- **Date:** 2026-12-08
- **Why cut:** the user found the gauge above each dump button already says so, reading 0.
- **Instead:** a dump button with nothing to dump is simply disabled under its empty gauge; a note shows under it only for another reason, such as "Only from the mining room". Since 2026-12-09 no note shows under it for any reason; the Tanks full lamp said why Burn methane was dead with full tanks until the user had it taken off (2026-12-10).

### "No methane in the hold" under the burn button

- **Date:** 2026-12-08
- **Why cut:** the user found the cargo hold's methane gauge already says so, reading 0.
- **Instead:** Burn methane with an empty hold is simply disabled; a note shows under it only for another reason, such as "The tanks are full". Since 2026-12-09 no note shows under it for any reason; the Tanks full lamp said why Burn methane was dead with full tanks until the user had it taken off (2026-12-10).

### The resource's name on each dump button's plate ("Dump lithium")

- **Date:** 2026-12-08
- **Why cut:** the user found the gauge above each button already names what it dumps.
- **Instead:** every dump button's plate reads "Dump"; assistive technology still hears the resource ("Dump nickel").

### A typed manifest of each resource's weight in the cargo hold

- **Date:** 2026-12-08
- **Why cut:** the user wanted a gauge for each resource's weight beside the total.
- **Instead:** the cargo hold shows the load dial, then a gauge per resource on the hold's scale, each over the button that dumps it.

### The fuel gauge moved out of the engine room with the burn button, or the two fuel gauges sharing one breaker

- **Date:** 2026-12-08
- **Why cut:** passed over; the user wanted the fuel gauge in both rooms when the burn button moved to the mining room, each on a breaker of its own like every other panel.
- **Instead:** the engine room keeps its Fuel panel, a gauge alone, and the mining room's Fuel panel has a second fuel gauge on its own breaker ("Hold fuel gauge", reset there) beside the burn button.

### The screen shaking nonstop below the depth limit, harder the deeper

- **Date:** 2026-12-08
- **Why cut:** the player stays below the limit on purpose to mine gold and platinum, and nonstop shaking would make fine controls (arm, wires, crank, welder) hard to use and blur the shake that marks a hit.
- **Instead:** the room shudders once with each hull creak below the limit, faintly just past it and harder the deeper, up to a hit's strength at 100 m below.

### Low-oxygen blur and dark edges over the whole screen, or the blur over the room strip too

- **Date:** 2026-12-08
- **Why cut:** passed over; the strip's room lamps would blur and darken just when the player needs them to find the way.
- **Instead:** below the oxygen gauge's red mark, only the room view under the strip blurs and darkens at its edges; the strip stays sharp.

### Low-oxygen effects that stay steady, or that pulse with gasping breaths

- **Date:** 2026-12-08
- **Why cut:** passed over; breathing is slower to read and sounds close to the oxygen generator's hiss.
- **Instead:** the blur and dark edges swell on each beat of a heartbeat that grows louder and faster as oxygen falls (steady under reduced motion).

### Other wear for the parts beyond the panels and walls: clean parts, the panels' paint wear on every part whatever its material, grime and damp only

- **Date:** 2026-12-08
- **Why cut:** passed over in the wear on every part review (https://claude.ai/artifact/N4BxSr72x7oX4dLoXUFqwa).
- **Instead:** each material worn its own way: paint as the panels (wrinkle, rubbed edges, chips), bakelite rubbed shiny, cream faces and cards yellowed and spotted, black plates chipped to their white core, glass smudged, all with grime; rust and brass tarnish kept almost nil (edges 0.20, chips 0.65, scratches 0.60, grime 0.50, rust 0.05, age 0.30, smudges 0.40, relief 0.60; since 2026-12-09 relief 0.18, and the screens' glass at half of every amount, as set in the wear lab).

### The room strip's hull outline: the rooms set in a steel boat with a rounded bow and a blunt stern

- **Date:** 2026-12-08
- **Why cut:** the user found it took space, above all on phones, where its bow pushed the rooms in.
- **Instead:** the room boxes alone across the strip, each raised off it by a bevel, with the crew figure walking under them (since 2026-12-10 the boxes alone, the figure gone).

### Painting the wear at a lower resolution to cut its painting time

- **Date:** 2026-12-09
- **Why cut:** tried in the wear lab (https://claude.ai/artifact/ExErYt9vZGANRhjZBZ1fMs); the user found it only blurred the wear.
- **Instead:** the amount of wear set for the look (panels 90%, wall 50%, wrinkle paint 30%, screens' glass 50%, the rest as before), always drawn sharp, and a loading screen that paints it before the mission starts.

### A loading screen that paints only the first room, the other five painted in the background during play

- **Date:** 2026-12-09
- **Why cut:** passed over: a quick walk to another room could still catch it half worn.
- **Instead:** the loading screen paints all six rooms before the mission starts.

### Other loading gauges: a lamp per room, a green fill in a slot sunk into the card, a strip of small lamps, a thin rule along the card's foot

- **Date:** 2026-12-09
- **Why cut:** passed over in the loading bar review (https://claude.ai/artifact/4QWGMNuPSgJHR8NzWHNdzJ); the user wanted one bar rather than six lamps.
- **Instead:** a small phosphor screen set into the card with a bar of green blocks.

### Naming the room being painted, a room count ("3 of 6") or a percentage on the loading screen, and a bar that jumps per room

- **Date:** 2026-12-09
- **Why cut:** the user asked to remove the room labels and the percentage, and for the bar to move without jumps.
- **Instead:** the bar alone, gliding towards an estimate of the rooms painted so far; it never jumps or goes back.

### Other loading cards: the cream card titled "Getting the boat ready", that card in plate black, the words on the phosphor screen with no card

- **Date:** 2026-12-11
- **Why cut:** passed over in the loading and joining cards review (https://claude.ai/artifact/KFTqFHXL6Rju4NYWCaq7ro); the cream card didn't match the home screen and the crew lobby.
- **Instead:** option C, "Under the game's name": a plate black card framed in dark brass, holding the phosphor bar above a status line like the lobby's, "Getting the boat ready"; since 2026-12-11 without the game's name over it (below).

### The game's name over the loading screen and the crew lobby

- **Date:** 2026-12-11
- **Why cut:** the user had it taken off both, the joining card included, once option C was built.
- **Instead:** the card alone over the photograph: the loading screen's bar and status line, and the lobby's sonar while joining, then its chart, code and seats, with Leave under the card. Only the home and name screens show the game's name.

### A shorter hold of the full loading bar (100 ms), or keeping today's run-out after the last room

- **Date:** 2026-12-12
- **Why cut:** passed over when planning the faster loading (stage 3); 200 ms is the hold the lessons' guard was set at so the bar is seen full, and today's glide of about 0.35 s after the last room wastes time.
- **Instead:** the bar reaches the end about 0.1–0.15 s after the last room and still shows full for 200 ms; a loading that never showed its card skips the hold.

### A red mark on each cargo gauge that moves with the hold's free space

- **Date:** 2026-12-09
- **Why cut:** passed over; the user wants the same fixed mark on every resource gauge as on the Load gauge.
- **Instead:** each resource gauge marks the hold's last 10% (54–60 t) red, like the Load gauge.

### A dev readout of the frame rate alone, or shown only with the dev drawer open

- **Date:** 2026-12-09
- **Why cut:** passed over; the user wants the fuller readout, always on.
- **Instead:** on the dev server a readout of the frame loop's numbers, as in portal-2d, stays pinned to a corner.

### A message screen for panel notes: in each room for the reasons a tool job won't start, with lamps for the rest; or for every note, with no new lamps

- **Date:** 2026-12-09
- **Why cut:** passed over in the panel messages review (https://claude.ai/artifact/7V8ZAi9e2eCePMNVpmp6S6); the user found words that show up and go away on a panel unrealistic, and chose lamps alone.
- **Instead:** every note on a panel becomes a lamp with a fixed name plate (option C, "Lamps only"). The tool lamps it put on the damage plates went the same day (see the damage plates entry below).

### A fixed damage station on every room's wall, or one that shows up whole while the room has any damage; and tool lamps on the damage plates

- **Date:** 2026-12-09
- **Why cut:** passed over in the damage plates review (https://claude.ai/artifact/7V8ZAi9e2eCePMNVpmp6S6, round 2); the user expects the plates to show up only while there is a fire, a leak or water, and had the lamps saying whether the right tool is in hand taken off.
- **Instead:** a plate shows up for each fire, each leak and the room's water while it lasts, with its red lamp, gauge and job button, and no lamp or note about the tool; the room strip already shows the tool in hand.

### The boat's position on the paper map: none at all, or its last sonar fix

- **Date:** 2026-12-10
- **Why cut:** passed over in the control room redesign; the user wants finding the boat to be a navigation skill, with the player's own help only.
- **Instead:** the map shows no boat; the player moves one grease-pencil mark to where they think it is.

### Plotting on the paper map with a trail of dated marks, or free drawing with an eraser

- **Date:** 2026-12-10
- **Why cut:** passed over; more to build and more clutter.
- **Instead:** one movable pencil mark.

### Navigation aids in the control room: a depth repeater on the gauge panel, a distance-run log

- **Date:** 2026-12-10
- **Why cut:** the user turned down even the depth repeater; the control room gets nothing new, so depth stays at the pilot station and the boat's place comes from the sonar alone.
- **Instead:** no new instrument; the sonar shows no depth scale either.
- **Brought back:** 2026-12-12, by the user in the helm orders review (https://claude.ai/artifact/3C4PVtzYAuBUv9g1gdEQAo, option D), so the control room can order a depth the pilot then catches: true depth lines across the sonar scope, labelled in metres. Still no depth repeater or distance-run log.

### A blind mining room with a lamp per resource for the deposit in reach, or with no In reach lamp

- **Date:** 2026-12-10
- **Why cut:** passed over; a resource lamp would take the choice away from the sonar, and no In reach lamp would leave the miner guessing.
- **Instead:** the arm camera goes; the Extract button and its Steady, In reach and Hold full lamps stay as they are (the Hold full lamp went on 2026-12-12).

### Sonar deposit echoes left unnamed, or without the arm's reach ring

- **Date:** 2026-12-10
- **Why cut:** passed over; the user wanted the arm camera's information carried over to the sonar.
- **Instead:** each deposit echo carries its resource's name, and the scope shows the arm's reach circle.

### A sonar in more than one colour: an amber accent for mines, or a colour per resource

- **Date:** 2026-12-11
- **Why cut:** passed over while scoping the sonar alternatives review; the user kept the 1960s single-colour screen.
- **Instead:** green phosphor only, with the blue-white flash; kinds and resources are told apart by shape, brightness and lettering.

### A mine's danger radius on the sonar, or rock missing from the chart drawn differently there

- **Date:** 2026-12-11
- **Why cut:** passed over while scoping the sonar alternatives review.
- **Instead:** the review tries echoes that dim with distance and an echo for the dock.

### Other sonar pictures: rock drawn as the chart draws it (faint fill, inner contours, glowing edge), solid or outlined; mines as crosses, blips or target brackets; deposits as rings, chemical symbols or lit tags; a rotating sweep, stacked afterglow, a frozen snapshot or a blooming ring; echoes that dim with distance

- **Date:** 2026-12-11
- **Why cut:** passed over in the sonar alternatives review (https://claude.ai/artifact/CWLBAP3pPgm2ueE7cCDHBG, round 1).
- **Instead:** rock as grain, speckled returns along its face new each ping over a faint fill; mines as a ring with spikes; deposits as a triangle on the seabed with the name above, lettered half as large again; today's ring and 5 s fade; and an echo for the dock.

### A blind mining room with the arm, fuel and cargo hold panels side by side in one row

- **Date:** 2026-12-10
- **Why cut:** passed over in the blind rooms review (https://claude.ai/artifact/5B8LMJy3Nf444tfkdwWMZp, round 1); the user sketched their own layout.
- **Instead:** the arm and fuel panels side by side, the cargo hold across the foot with its load beside the five resource gauges.

### Other paper charts and scopes for the blind control room: a pencilled plotting sheet with a scope that lights only the rock faces a ping reaches, a whiteprint copy with a title block

- **Date:** 2026-12-10
- **Why cut:** passed over in the blind rooms review (https://claude.ai/artifact/5B8LMJy3Nf444tfkdwWMZp, round 2).
- **Instead:** option B: a printed hydrographic chart (buff rock, blue shallows, magenta zones, folds and a coffee ring) and a scope that lights the terrain the way the chart draws it, uncharted rock included (since 2026-12-11 the rock as grain along its face).

### A Low charge lamp under the Ping button and a Tanks full lamp under Burn methane

- **Date:** 2026-12-10
- **Why cut:** the user had both lamps taken off the panels.
- **Instead:** Ping with too little charge and Burn methane with full tanks are simply disabled, with no lamp to say why; the battery and fuel gauges show it.

### A Hold full lamp beside the arm's Extract button

- **Date:** 2026-12-12
- **Why cut:** the user had it taken off the arm panel.
- **Instead:** Extract is simply dead while the arm's target won't fit in the hold, with no lamp to say why; the cargo hold's gauges show it. The Steady and In reach lamps stay.

### A "Section along the passage, depths in metres" line under the chart's title

- **Date:** 2026-12-10
- **Why cut:** the user had it taken off the chart.
- **Instead:** the chart carries its title alone.

### Other home screen photograph layouts: title at the top and buttons at the bottom with the corridor left open, a riveted steel panel beside the photograph

- **Date:** 2026-12-10
- **Why cut:** passed over in the home screen background review (https://claude.ai/artifact/NLXdd7M8uMB4vysuF6WZys).
- **Instead:** option B, tuned in its mixer: the photograph fills the screen behind today's centred title and buttons, shaded to 60%, its corners falling off to 60% black, its colour at 85%, cropped 30% from the left.

### Other game title looks: Saira Stencil One in plain cream, Stardos Stencil in clean paint, Stardos Stencil worn and chipped

- **Date:** 2026-12-10
- **Why cut:** passed over in the title look review (https://claude.ai/artifact/JuJvrN8UfZnfWZcndqH6Ug), which matched a picture the user brought of a serif stencil title in worn paint.
- **Instead:** option C: "Under Pressure" in Stardos Stencil Bold capitals, cream paint dulled by grey patches, drips, scratches and grain, with a dark edge and a dark glow.

### A dark oval band behind the game title, and the title left at the bold's own weight

- **Date:** 2026-12-10
- **Why cut:** passed over in the title look review's second round (https://claude.ai/artifact/JuJvrN8UfZnfWZcndqH6Ug).
- **Instead:** option C, tuned in its mixer: the bold thickened by a 0.02em outline in the paint's colour, the edge, drop and glow shadows at full strength, and a soft black blur 0.5em wide behind the whole word.

### Other ways to group the map and Start mission on the home screen: a riveted steel plate holding the name plate and Start, a selector switch (a bakelite knob beside a cream window naming the map)

- **Date:** 2026-12-10
- **Why cut:** passed over in the map selector review (https://claude.ai/artifact/MrWcgci63Rw5M8xDSzCxJc).
- **Instead:** option C, the chart card: the chosen map's chart above its name plate and Start mission, in one dark card rimmed in dark brass; the chart and the plate open the map selector.

### Other map selectors: a cream list card like Settings (a small chart, the name and a green lamp per row), one chart at a time with arrows, position lamps and a "Choose this map" button

- **Date:** 2026-12-10
- **Why cut:** passed over in the map selector review (https://claude.ai/artifact/MrWcgci63Rw5M8xDSzCxJc).
- **Instead:** option F, the chart table: every map's chart at once over a dark shade, the chosen one ringed in brass; a click on a chart chooses it and closes the table.
- **Brought back:** 2026-12-15, by the user: the stacked charts were too small, and they asked for arrows or swiping in a carousel; one chart at a time with arrows and lamps (without the "Choose this map" button) replaced the chart table (see the next entry).

### Smoke from a fire as mood only, or as a warning that leaves everything readable

- **Date:** 2026-12-11
- **Why cut:** passed over while designing the smoke in a burning room; the user wants smoke to cost the player sight, not only set the mood.
- **Instead:** smoke hides the room view in proportion to the fire, down to a floor where everything is still readable with effort. Since the smoke review (2026-12-11), up to 90% of it, with no readability floor.

### Smoke that never covers the fire, leak and water plates, or hides only readouts

- **Date:** 2026-12-11
- **Why cut:** passed over while designing the smoke in a burning room; the user preferred realism, with the whole room smoked in and one readability floor keeping it fair.
- **Instead:** smoke covers the whole room view, plates included, never past the floor. Since 2026-12-11 there is no floor: up to 90% thick.

### Smoke that vanishes the instant a fire is out, or smoke simulated as its own quantity that lingers and drifts between rooms

- **Date:** 2026-12-11
- **Why cut:** passed over while designing the smoke in a burning room; abrupt in one case, a new system to balance in the other.
- **Instead:** the smoke follows the fire's size and clears over a few seconds after it is out.

### Smoke drawn as a still haze, or as a haze with blur

- **Date:** 2026-12-11
- **Why cut:** passed over while designing the smoke in a burning room; a still haze reads as dim light, and a blur is easily mistaken for low air.
- **Instead:** slow drifting billows that gather under the ceiling and creep down as the fire grows, held still under reduced motion.

### Smoke so thick only lamps and shapes show, or panels near-blind while the plates stay readable

- **Date:** 2026-12-11
- **Why cut:** passed over while designing the smoke in a burning room; the user kept the low-air blur's rule that the room stays readable at its worst.
- **Instead:** at its worst (a full-sized fire at 0% oxygen, the low-air blur on too) every label, needle and plate can still be read with effort. Later the same day the user chose 90% thickness reaching the floor in the smoke review, which leaves the fire plate's labels barely readable at a full fire: the floor is dropped, and the plates are not spared.

### Thinner smoke for one player than for a full crew

- **Date:** 2026-12-11
- **Why cut:** passed over while designing the smoke in a burning room; a full crew's fires already grow twice as fast, so bigger crews get more smoke anyway.
- **Instead:** one smoke thickness for every crew size.

### Smoke as rolling haze or as a ceiling layer with a billowing edge

- **Date:** 2026-12-11
- **Why cut:** passed over in the smoke review (https://claude.ai/artifact/R7QgtYAyFFYvtuCW1LVvgE); the user chose the billows.
- **Instead:** option B, "Billows": soft puffs lit from above rolling under the ceiling, thickness 90%, reaching the whole room at a full fire, building over 3 s and clearing over 6 s.

### See-through, haze grey, bakelite and dark steel backgrounds for the home screen's cards

- **Date:** 2026-12-11
- **Why cut:** passed over in the card background review (https://claude.ai/artifact/VKvYCCfaWhBA4ejp5RLTbA); the user didn't like the see-through background and chose plate black.
- **Instead:** option C, "Plate black": the chart card, the Join a crew panel and the crew lobby's card are solid plate black framed in dark brass.

### The word "Crew" on the home card's crew plate

- **Date:** 2026-12-11
- **Why cut:** the user wanted an icon of navy crew people in its place.
- **Instead:** the plate shows three sailors in caps and striped collars, read out as "Crew size".

### Other sonar boat outlines: a cold war hull (straight midbody, cone stern, sail planes), a work boat (viewport, hatch tower, skid, ducted screw, folded arm), a snorkel-era boat (flat deck, stepped sail, periscopes)

- **Date:** 2026-12-11
- **Why cut:** passed over in the sonar boat silhouettes review (https://claude.ai/artifact/2AxBwAQJbg1PwVh71bHBzF, round 1).
- **Instead:** the teardrop (round bow tapering to a cross tail) as the base, with a lower sail, a longer hull and no propeller; its proportions were tuned in round 2.

### Other teardrop proportions: round 1's tall sail with a propeller, a sail a quarter lower on a hull 2.7 m longer, a sail a third lower on a hull 3.6 m longer, the same with tail fins cut down

- **Date:** 2026-12-11
- **Why cut:** passed over in the sonar boat silhouettes review (https://claude.ai/artifact/2AxBwAQJbg1PwVh71bHBzF, round 2); the user set the proportions in its mixer.
- **Instead:** the mixer's `sail 2.2, stretch 2.2, thickness 2.8, tail 2.8`: a low sail, a hull 4 m longer and 2 m slimmer, small tail fins, no propeller.

### Other units on the gauges: fuel by volume, oxygen in kg, pressures in psi, hull strength in MPa, the reactor's power in kW, the load as a share of the breaker limit, and gauges with no unit

- **Date:** 2026-12-12
- **Why cut:** the user wanted a unit on every gauge, a physical one wherever it is honest, so a boat upgrade only raises a gauge's top. Fuel by weight matches what it does to buoyancy; MPa would suggest the hull sets the depth limit, which it doesn't; the power valve is a setting, which a share says best, and its 3 kW at full would sit oddly beside a load reaching 12 kW; the load dial runs past the breaker limit, so a share of it would read over 100%.
- **Instead:** battery and charge in kWh, fuel in tonnes, steam and hydraulic pressure in bar, oxygen in m³, flooding in tonnes of water, load in kW, cargo, buoyancy, speed and depth as before; hull strength and the reactor's power in %.

### Drawing whole rooms on the graphics card with real lighting: a red emergency light, a lamp that swings after a hit, smoke you can see through

- **Date:** 2026-12-12
- **Why cut:** it means rewriting every HTML and SVG room and control; the red emergency light already exists; the smoke hides 90% of a room on purpose, as a hazard.
- **Instead:** only the wear's painting moves to the graphics card (WebGL2).

### A swinging-lamp light overlay, without the graphics card

- **Date:** 2026-12-12
- **Why cut:** passed over.
- **Instead:** no swinging lamp; the room's light stays as it is.

### WebGPU for the wear

- **Date:** 2026-12-12
- **Why cut:** Chrome on Linux offers no WebGPU adapter.
- **Instead:** WebGL2.

### Removing the loading screen entirely, or always showing it

- **Date:** 2026-12-12
- **Why cut:** passed over.
- **Instead (planned):** all six rooms still painted before the mission starts, the card with its bar shown only when painting runs past about 300 ms.

### Wear at the screen's full density, or kept at 1×

- **Date:** 2026-12-12
- **Why cut:** passed over.
- **Instead (planned):** the wear drawn at up to 2 pixels per CSS pixel. Overturned 2026-12-13 for the 1× half: once measured, the user chose to keep the wear at 1× (see "Wear at up to 2× on sharp screens" below).

### Re-tuning the wear for the graphics card, or matching today's wear pixel for pixel

- **Date:** 2026-12-12
- **Why cut:** passed over.
- **Instead (planned):** the same formulas and settings, so the same look, approved side by side with today's.

### Keeping the wear pictures as raw pixels: canvases on the page or an uncompressed format, for all rooms or for the room on screen

- **Date:** 2026-12-12
- **Why cut:** memory: kept for all six rooms they would take about 74 MB at 1× and about 300 MB at 2×, against about 9 MB as PNG, and browsers have already run short of canvases here.
- **Instead:** compressed PNG pictures at blob: addresses, encoded in background threads.

### Painting the wear in the background threads instead of on the graphics card

- **Date:** 2026-12-12
- **Why cut:** passed over after the loading time breakdown; it could save about 2.5–3.5 s of loading (an estimate), but keeps the wear at 1×, as 2× would take about four times as long.
- **Instead (planned):** fix the loading bar's run-out after the last room, then paint the wear on the graphics card (WebGL2), at up to 2×.

### Other room walls in the panels' metal: the panels' own haze grey, a straight grid of larger plates like cabinet fronts, each panel set in a black mounting frame

- **Date:** 2026-12-13
- **Why cut:** passed over in the room wall review (https://claude.ai/artifact/RGxZGYUEG8G52fgP8gaJCS, round 1).
- **Instead:** "shadow steel": the bulkhead in the panels' paint a few shades darker (the panels' shadow grey), plates, rivets and wear as before, so the panels stand forward of it.

### Other big-chart map selectors: keeping the chart table, the neighbours' charts peeking at the sides, a big chart over a strip of all three small, the chart edge to edge (turned sideways on a phone)

- **Date:** 2026-12-15
- **Why cut:** passed over in the bigger charts review (https://claude.ai/artifact/JryoGZq2ZoDEBLDVUU2JQL, round 2).
- **Instead:** option B, side arrows: one chart as wide as the window allows between two round bakelite arrows in brass rims (under it beside the lamps on narrow screens), a lamp per map under it, the arrow keys and a swipe; a click on the chart in view chooses it. No "Choose this map" button.


## Controls

### A helm that moves the boat only while held

- **Date:** 2026-12-05
- **Why cut:** a solo player can't stay at the helm; the boat would stop whenever they left.
- **Instead:** the levers stay where they are set, and the boat keeps going with inertia (since 2026-12-13 the helm's order telegraphs, which stay set the same way).

### Other ping buttons: a bakelite cap in a green glass ring, a cap that is all green lens

- **Date:** 2026-12-06
- **Why cut:** passed over in the room alternatives review (https://claude.ai/artifact/SG4zQaXeY9Vhu2uwvSZWCi); the user wanted no word on the button.
- **Instead:** a round steel cap with a sonar mark, in a ring of 12 lamps that go dark after a ping and relight one by one through the wait.

### Other power valves: colour-coded handwheels (red vent, black power), a handwheel inside a numbered cream scale

- **Date:** 2026-12-06
- **Why cut:** passed over in the room alternatives review (https://claude.ai/artifact/SG4zQaXeY9Vhu2uwvSZWCi).
- **Instead:** a crank wheel: a cast disc with a bakelite spinner handle near its rim.

### The crank wheel on the vent valve too

- **Date:** 2026-12-06
- **Why cut:** the user wanted the crank wheel only on the power valve.
- **Instead:** the vent valve keeps the five-spoke brass handwheel.

### Other tool racks: a shadow board with painted outlines, spring clips on the bulkhead

- **Date:** 2026-12-06
- **Why cut:** passed over in the room alternatives review (https://claude.ai/artifact/SG4zQaXeY9Vhu2uwvSZWCi).
- **Instead:** a red-framed glass cabinet, a door and a drawing for each tool: a welder's hand shield with its electrode holder, a red CO2 extinguisher and a deck piston pump; a taken tool leaves its door open.

### Other extinguishers in the tool cabinet: the red powder one with a gauge

- **Date:** 2026-12-06
- **Why cut:** the user picked the shadow board's red CO2 extinguisher from the room alternatives review (https://claude.ai/artifact/SG4zQaXeY9Vhu2uwvSZWCi).
- **Instead:** the red CO2 extinguisher with its chrome valve and black horn.

### Words in the tool cabinet: "CO2" and fine print on the extinguisher's label, a hanging inspection tag, a name plate under each door

- **Date:** 2026-12-06
- **Why cut:** the user wants the drawings to speak for themselves.
- **Instead:** the extinguisher's label shows only a fire, it has no tag, and the cabinet has no plates.

### Other ways to work the pump: a handle dragged up and down, or press, let go, press again

- **Date:** 2026-12-06
- **Why cut:** the handle was cut for a button that pumps like a pump; press, let go, press again was chosen at first, then the user wanted the pump to work like welding.
- **Instead:** the pump works for as long as its button is held.

### Other pump tools: a semi-rotary wing pump, a stirrup pump, a diaphragm pump

- **Date:** 2026-12-06
- **Why cut:** passed over in the pump review (https://claude.ai/artifact/Cq5psSQLcdygVwptyu27wf).
- **Instead:** a deck piston pump: a brass barrel on a cast foot, a T-handle and a coiled hose, hanging on a hook.

### Tool cabinet doors opening away from each other

- **Date:** 2026-12-06
- **Why cut:** the user wanted every door to open from the same side.
- **Instead:** all three doors are hinged on the right.

### A carried pump that uses energy, with its own breaker on the cabinet panel or sharing the welder's

- **Date:** 2026-12-06
- **Why cut:** the user chose a pump worked by hand, like the extinguisher.
- **Instead:** the pump uses no energy and has no breaker.

### Dropping the P key once the Pause button goes

- **Date:** 2026-12-09
- **Why cut:** passed over; the user kept P with Escape.
- **Instead:** P and Escape toggle pause, and the browser's back button opens the Paused dialog.

### The Paused dialog's Leave mission leaving without asking

- **Date:** 2026-12-09
- **Why cut:** passed over; the user keeps the "Leave the mission?" question.
- **Instead:** back opens the Paused dialog, and its Leave mission button still asks first.

### Other sonar zoom controls: a smooth knurled knob over a cream scale, In and Out push buttons with a lamp per range, scrolling or pinching the scope with the range printed on the glass

- **Date:** 2026-12-11
- **Why cut:** passed over in the sonar zoom review (https://claude.ai/artifact/GBTeWNbqDPDyZu3udd8VRV, round 1).
- **Instead:** a stepped range switch: a bakelite pointer knob clicking between engraved stops on a dark plate, under the Auto switch.

### Range switch variations: the scope jumping to the new range, a green lamp lit by the chosen stop, each range ring printing its distance

- **Date:** 2026-12-11
- **Why cut:** passed over in the sonar zoom review (https://claude.ai/artifact/GBTeWNbqDPDyZu3udd8VRV, round 2).
- **Instead:** option B, "Glide": the picture eases to the new range in 350 ms; stops at 50, 100, 150 and 200 m.

### The range switch as each player's own view

- **Date:** 2026-12-11
- **Why cut:** passed over; crewmates in the control room would see the knob in different places.
- **Instead:** the switch is part of the boat, like the Auto switch: shared in crew play, showing whose hand last turned it.

## Rules

### Heat and steam pressure as two gauges

- **Date:** 2026-12-05
- **Why cut:** the same chore twice on one lever: a gauge that climbs with power and someone brings down.
- **Instead:** one steam pressure gauge, vented by hand.

### All repairs done in the damage control room

- **Date:** 2026-12-05
- **Why cut:** it cancels the pressure of walking to where the damage is.
- **Instead:** fires, leaks and breakers are dealt with in the room where they happen; damage control keeps the tool rack and the damage board.

### Overfilling the battery trips breakers

- **Date:** 2026-12-05
- **Why cut:** a full battery tripping unrelated systems feels arbitrary to players.
- **Instead:** overfilling wastes energy; breakers trip when too many systems draw power at the same moment, and collisions and mine hits trip breakers in the room that got hit.

### Keeping the fixed bilge pump in damage control, with one bilge shared by the whole boat

- **Date:** 2026-12-06
- **Why cut:** the user wants a leak to need two players at once, one welding and one pumping where the leak is, since multiplayer is the main way to play.
- **Instead:** each leak floods its own room, and the pump is a third tool in the cabinet, carried to the flooded room.

### A solo player carrying more than one tool

- **Date:** 2026-12-06
- **Why cut:** the user wants every player to carry one tool at a time, so changing tools costs a walk to the cabinet.
- **Instead:** one tool each at every crew size; a solo player welds first, then walks back to change the welder for the pump.

### No welding while a room's water is above a set line, for every crew or only bigger ones

- **Date:** 2026-12-06
- **Why cut:** the user never wants welding blocked; a solo player could get stuck changing tools while the water rises.
- **Instead:** welding is slower the deeper the room's water, less so with one player.

### Standing water tripping the room's breakers or slowing anyone walking through

- **Date:** 2026-12-06
- **Why cut:** passed over for a single effect of water in its room.
- **Instead:** deep water slows welding.

### Water spilling into the rooms beside it past a set level

- **Date:** 2026-12-06
- **Why cut:** the user wanted each room's water kept in that room, which is simpler to read and balance.
- **Instead:** water stays in the room its leak let it into.

### A carried pump that always outpaces an open leak, or never keeps up with one

- **Date:** 2026-12-06
- **Why cut:** passed over; the user wanted pumping to hold an open leak steady with a full crew and gain on it alone.
- **Instead:** with a full crew one person pumping only just gains on the largest breach (faster on a smaller one) while another welds; a solo player's pumping gains on it. On 2026-12-12 the user found a full crew's pump too slow beside welding and the extinguisher: it now gains steadily on the largest breach (2 water a second against 1.1) and still loses on a mine's two. The same day the user found it still slow and doubled it at every crew size (8 alone, 4 for a full crew), so one pump gains even on a mine's two breaches (4 against 2.2). Then the user found the leaks too slow and pumping still long: the largest breach lets in 1.2 a second at every crew size (the most a lone player can still beat a full crew's mine with; 1.65, half as much again, flooded the boat), and the pump tripled (24 alone, 12 for a full crew), then, a bit too fast, came down by 30% (16.8 alone, 8.4 for a full crew).
- **Brought back:** 2026-12-12, by the user, to try it: a carried pump that outpaces any open leak at every crew size, even at 0% oxygen; only welding stops the water.

### A full crew's largest breach letting in half as much again (1.65 a second), with a faster full-crew weld or without a lone player's mine promise

- **Date:** 2026-12-12
- **Why cut:** passed over; at 1.65 a lone player sent to a full crew's mine floods the boat while welding, and only cutting the full crew's weld from 9 s to 5 s, or dropping the promise that one player can always save the boat, would fix it.
- **Instead:** the largest breach lets in 1.2 a second at every crew size, the most that race allows, and welding is unchanged.

### Other ways to show a room's water: a sight-glass plate, water drawn rising in the room

- **Date:** 2026-12-06
- **Why cut:** passed over in the pump review (https://claude.ai/artifact/Cq5psSQLcdygVwptyu27wf).
- **Instead:** a water plate beside the fire and leak plates, with a depth meter and the Pump button.

### A flooding alarm per room, or water shown only on the damage board

- **Date:** 2026-12-06
- **Why cut:** passed over; the user wanted each room's water seen where it is and the alarm to follow the losing rule.
- **Instead:** each room shows its water level beside its fire and leak plates, the damage board shows every room's level, and the flooding alarm follows the water in all rooms together.

### Pausing with a crew bigger than one

- **Date:** 2026-12-06
- **Why cut:** the user wants pausing for a solo player only: a crew can't stop the boat for one of them.
- **Instead:** a crew of 2 or more can't pause (since 2026-12-09 no one has a Pause button): P and Escape do nothing, and hiding the tab doesn't pause; the browser's back button asks before leaving the mission, which runs on while it asks.

### Other ways to run ballast

- **Date:** 2026-12-07
- **Why cut:** passed over when the Pitch lever was swapped for ballast; the user chose physical realism each time.
- **Instead:** for each question, the choice made, over the ones passed over:
  - Drift: every weight change (cargo, fuel burnt, leaks, ballast) moves the depth, over a boat that holds depth through small imbalances, and over only water (ballast and leaks) sinking it.
  - The lever: its position is how full the tanks are, over a flood / hold / blow valve, and over a depth order with automatic trim.
  - Tank size: fully blown tanks lift a full hold plus about the flooding alarm's worth of water, over tanks that always lift everything, and over tanks that can't lift a full hold.
  - Reading neutral: a gauge centred at neutral, light to one side and heavy to the other, over a rise and sink rate gauge, and over no gauge in the Heading gauge's place.
  - Cost: blowing uses energy and flooding is free (both use hydraulic pressure), over both using energy, and over hydraulic pressure only.
  - Sluggishness: all weight counts, ballast included, so a trimmed boat with a full hold moves like an empty one, over only cargo, flood water and fuel counting, and over ballast counting at half weight.
  - Mining: the boat may rest on the seabed while the arm works, over resting that wears the hull, and over hovering only.
  - Solo: an out-of-trim boat drifts slower and the tanks move faster, over bigger tanks solo, and over the same ballast for every crew.
- **Brought back:** 2026-12-12, by the user, for helm orders a crew can call out: a notched ballast lever (Dive, Level, Rise) whose Level holds the depth with an automatic trim, so weight changes no longer drift the boat while the trim can make up for them (see the next entry).

### Other notched helms: Level that only shuts the tanks, a slow trim, an exact stop, a depth dial, other notches, names, gauges and trim costs

- **Date:** 2026-12-12
- **Why cut:** passed over while grilling the notched helm; the user wants helm orders a crew can call out and carry out, with some skill left in catching a depth.
- **Instead:** for each question, the choice made, over the ones passed over:
  - Level: holds the depth with an automatic trim, limited only by the tanks, hydraulic pressure and the power to blow, over Level shutting the tanks so weight still drifts the boat, and over a trim slow enough that a sudden load or leak pulls the boat down for a while.
  - Reaching a depth: Dive and Rise at a steady rate, with Level holding where the boat comes to rest so it must be thrown early, over Level stopping the boat dead, and over a depth dial the boat goes to by itself.
  - Thrust: Astern (half astern), Stop, Ahead (half) and Full (renamed Reverse, Stop, Forward, Full the same day: see the thrust names entry), over Reverse at full astern, and over five notches with a Full astern.
  - Gauges: a tank fill gauge in the buoyancy gauge's place and a Trim lamp (the lamp cut once built, the same day: see the next entry), over keeping the buoyancy gauge with the lamp, and over the tank gauge with no lamp.
  - Trim cost: hydraulic pressure and power by the water moved, over the flat drain while the tanks move, and over a free trim at Level.
  - Ballast names: Dive, Level, Rise, over Down, Level, Up, and over Flood, Hold, Blow.
- **Brought back:** 2026-12-15, by the user: five thrust notches with a Full astern (Full, Reverse, Stop, Forward, Full), and the ballast telegraph likewise five (Full, Dive, Level, Rise, Full), either Full at 2.25 m/s against Dive and Rise's 1.5, with the ballast tanks grown from 120 t to 150 t so a solo boat has the room to flood for it.

### Other depth cues on the sonar: none, ticks on the centre line, level lines fixed to the boat

- **Date:** 2026-12-12
- **Why cut:** passed over in the helm orders review (https://claude.ai/artifact/3C4PVtzYAuBUv9g1gdEQAo); the user wants the control room to order a true depth ("level at 250").
- **Instead:** true depth lines across the scope that scroll as the boat dives (option D), and Dive and Rise at 1.5 m/s with a 3 s stopping time, from its mixer.

### A brass pointer on the notched thrust lever, and a Trim lamp at the helm

- **Date:** 2026-12-12
- **Why cut:** the user had both removed from the notched helm once built; the pointer showed the thrust lagging its notch, and the lamp warned while the water holding the boat level neared empty or full and flashed while the trim couldn't hold.
- **Instead:** notched levers with no pointer, and only the Hydraulics lamp under them; the speed, Tanks and depth gauges show what the thrust and the trim have done. Since 2026-12-13 the levers are order telegraphs, still with nothing showing the thrust lagging its order.

### Other names for the thrust lever's notches: Astern, Stop, Ahead, Full and others

- **Date:** 2026-12-12
- **Why cut:** the user wanted words a player without a navy glossary understands; Astern is jargon, and Ahead beside Full doesn't say which is faster.
- **Instead:** Reverse, Stop, Forward, Full. Passed over: Astern · Stop · Ahead · Full (the first build), Reverse · Stop · Slow · Fast, Reverse · Stop · Forward · Fast, Back · Stop · Slow · Full, Reverse · Stop · Half · Full, Back · Stop · Go · Fast, and Reverse · Idle · Cruise · Full.

### Other kinds of helm control: order telegraph dials, one gated quadrant plate, a thrust lever lying on its side, rotary selector knobs

- **Date:** 2026-12-12
- **Why cut:** passed over in the helm levers review (https://claude.ai/artifact/MiTMDUdexJrsusziMqGErb, round 1); the user likes today's vertical quadrant levers best and wants only their handle and details varied, not another kind of control.
- **Instead:** the two notched quadrant levers stay; a second round varies their handles and the plate around the notches.
- **Brought back:** 2026-12-13, by the user, from a game's engine order telegraph: order telegraph dials for thrust and ballast are being tried in the helm telegraph review (https://claude.ai/artifact/JLRgoUbit3TKBiDnRkqXua); see the next entry.

### Other helm telegraphs: a half-moon face, a backlit black face, one twin dial for both orders

- **Date:** 2026-12-13
- **Why cut:** passed over in the helm telegraph review (https://claude.ai/artifact/JLRgoUbit3TKBiDnRkqXua, round 1); the user took the classic telegraph as the base.
- **Instead:** option B, a round cream face per order with an open V handle and the ball knob past the rim, with a second round turning the thrust sectors to span the top half and the ballast sectors the right half, without the word "order" on the face.

### The ballast telegraph with Dive at the top

- **Date:** 2026-12-13
- **Why cut:** passed over in the helm telegraph review (https://claude.ai/artifact/JLRgoUbit3TKBiDnRkqXua, round 2); the user took Rise at the top, so the handle points the way the boat goes.
- **Instead:** option B: thrust sectors spanning the top half, ballast sectors down the right half with Rise up, Level right and Dive down, each dial's name in its empty half; a third round makes the handle's frame the width and shape of the segment it points at.

### A narrow V frame on the telegraph handle

- **Date:** 2026-12-13
- **Why cut:** passed over in the helm telegraph review (https://claude.ai/artifact/JLRgoUbit3TKBiDnRkqXua, round 3); the user wanted the frame as wide as the segment it points at.
- **Instead:** option B, a frame outlining the whole segment from the inner ring to the rim; a fourth round varies its colour and shrinks the thrust dial's lettering.

### Other colours for the telegraph handle's frame: steel grey, signal red, black bakelite, telegraph green

- **Date:** 2026-12-13
- **Why cut:** passed over in the helm telegraph review (https://claude.ai/artifact/JLRgoUbit3TKBiDnRkqXua, round 4); grey didn't stand out on the cream face, and the user chose brass.
- **Instead:** option C, a polished brass frame edged in black, with the thrust dial's lettering at 11.5 against the ballast dial's 14.

### Other handles on the quadrant levers: today's bar grip, a wide T-grip with finger ridges, a toothed slot with a brass latch, a different grip per lever, a cream scale card

- **Date:** 2026-12-12
- **Why cut:** passed over in the helm levers review (https://claude.ai/artifact/MiTMDUdexJrsusziMqGErb, round 2); the user took the ball knob as the base for the next round.
- **Instead:** a round bakelite ball knob on both levers, with a third round varying its details.

### Details on the helm's ball knob: a brass collar, a cream index band, a knob on a brass stem, a flattened knob, a red ballast knob

- **Date:** 2026-12-12
- **Why cut:** passed over in the helm levers review (https://claude.ai/artifact/MiTMDUdexJrsusziMqGErb, round 3, mixer included); the user chose the plain ball knob.
- **Instead:** option A, a plain round bakelite knob of the same size on both levers, with nothing added; since 2026-12-13 the same knob turns the order telegraphs' handles.

### A light boat as fast as its weight allows

- **Date:** 2026-12-07
- **Why cut:** with its tanks blown it outran the 8 m/s speed dial (about 10.6 m/s ahead, 15 m/s rising for a crew) and could hit rock far harder than before.
- **Instead:** lightness makes the boat at most a quarter quicker ahead (7.5 m/s), and weight drives it up or down no faster than 2.5 m/s. Passed over: a speed dial widened to 0–20 m/s with the physics left alone, and leaving the needle stuck at 8.

### Cargo size (volume) beside its weight

- **Date:** 2026-12-07
- **Why cut:** nothing uses it yet; volumes tracked without a rule would be made-up numbers to keep in step.
- **Instead:** cargo has a weight only, and the hold is capped by weight. Passed over: a volume per resource tracked as data only, and a hold that fills by volume or weight, whichever runs out first.

### A breach's size shown by name ("Crack", "Leak", "Breach"), with the "Welded" gauge kept

- **Date:** 2026-12-07
- **Why cut:** passed over; three named steps say less than a gauge, and the fire plate already shows a hazard's size as a gauge that shrinks while it is dealt with.
- **Instead:** a leak's plate shows its size on a "Size" gauge, larger the harder the hit, that shrinks to nothing as it is welded.

### Fixed breach sizes for leaks no hit caused

- **Date:** 2026-12-07
- **Why cut:** passed over; going far below the depth limit would cost no more per leak than going just below it.
- **Instead:** a mine always opens the largest breach, and a seam opened by depth is larger the farther below the limit the boat is.

### Every resource burnable into fuel, with fuel sets in place of the metals: Methane, Tar, Thorium, Uranium; Methane, Coal, Oil, Uranium; Methane, Bitumen, Monazite, Pitchblende; Methane, Tar, Uranium, Gold

- **Date:** 2026-12-08
- **Why cut:** the user changed plans: methane alone is mined to be turned into fuel, so it stays a choice worth making. Uranium also can't be burnt, and one reactor can't run on both gas and uranium. Passed over in the resources review (https://claude.ai/artifact/2wVMswCFH87kjcxJtw9iTt).
- **Instead:** methane stays the cheapest resource and the only fuel; the dearer ones are to be precious minerals or elements found in the ocean.

### Other seabed resources: silver, palladium, tellurium, rare earths, diamonds, precious coral, pearls, germanium, indium, ambergris, amber, zircon, garnet, electrum, copper, nickel, zinc, wreck treasure, bullion

- **Date:** 2026-12-08
- **Why cut:** passed over when picking the resources to replace manganese and cobalt.
- **Instead:** Methane, Lithium, Gold, Platinum and Uranium; only methane burns into fuel.
- **Brought back:** 2026-12-12, by the user: nickel, with cobalt back too, takes the place of lithium and uranium (see "Lithium and uranium as seabed resources").

### Low oxygen sparing the walk to maintenance, or not slowing walks at all

- **Date:** 2026-12-08
- **Why cut:** passed over; one walk that ignores the slowdown reads as a bug, and the user wants moving around to cost more too.
- **Instead:** below the oxygen gauge's red mark every walk slows, more the lower it goes; the oxygen generator keeps its full speed.

### Low-oxygen slowdowns that may make an emergency unwinnable, or a fixed half speed with the tools retuned

- **Date:** 2026-12-08
- **Why cut:** passed over; the user keeps "no emergency is beyond repair" even at 0% oxygen.
- **Instead:** the slowdown's floor is set so that, at 0% oxygen, the extinguisher still beats a fire's growth, the pump still gains on the largest breach and the longest walk still reaches the generator in time, held by tests.

### One low-oxygen slowdown for every job, or dropping the pump's guarantee at low oxygen for bigger crews

- **Date:** 2026-12-08
- **Why cut:** passed over; a full crew's pump only just gains on the largest breach, so one shared limit would leave a full crew barely slowed, and dropping the guarantee would let one player lose the boat to that breach.
- **Instead:** the pump has its own low-oxygen limit, gentler the bigger the crew; walking, welding and the extinguisher share another.
- **Changed:** 2026-12-12, the full crew's pump went from 1.2 to 2 water a second, so at the shared 60% it would still gain on the largest breach (1.2 against 1.1): the reason for the pump's own limit no longer holds.
- **Brought back:** 2026-12-12, by the user: the pump slows to 60% at 0% oxygen like walking, welding and the extinguisher, one shared limit; the guarantee stays, as one pump still gains on the largest breach.

### Low oxygen slowing the hydraulic pump button, the mining arm, the crank wheel or a breaker's wires

- **Date:** 2026-12-08
- **Why cut:** passed over; the user keeps the slowdown to hard physical work.
- **Instead:** only walking, welding, pumping and putting out fires slow down.

### Shaky hands at low oxygen: drags on dials, levers, the crank and the wire puzzle wobbling

- **Date:** 2026-12-08
- **Why cut:** passed over; like nonstop depth shaking, it would spoil the fine controls.
- **Instead:** low oxygen blurs and darkens the room view, muffles the sound and slows hard work; fires also grow more slowly.

### Emergency lighting for a shut-down reactor or an empty fuel tank

- **Date:** 2026-12-09
- **Why cut:** passed over; both soon drain the battery below its warning mark, which already lights the amber.
- **Instead:** the room view is washed in dim amber below the battery's warning mark, and the lights dip when the draw nears the breaker limit; since 2026-12-09 the strip and the room view are lit red instead.

### A room's lights knocked out by a collision or a mine, with a lighting breaker per room

- **Date:** 2026-12-09
- **Why cut:** passed over; it adds a breaker to every room and overlaps the breakers a hit already trips.
- **Instead:** the room view is washed in dim amber below the battery's warning mark, and the lights dip when the draw nears the breaker limit; since 2026-12-09 the strip and the room view are lit red instead.

### A manual "rig for red" switch, with a power draw for the lights and phosphor screens reading better in red

- **Date:** 2026-12-09
- **Why cut:** passed over; without its own draw the lights save nothing, and with one the saving is the only reason to switch, a chore rather than a choice.
- **Instead:** the room view is washed in dim amber below the battery's warning mark, and the lights dip when the draw nears the breaker limit; since 2026-12-09 the strip and the room view are lit red instead.

### Red light for surfacing at night, and dark running to keep away patrolling animals

- **Date:** 2026-12-09
- **Why cut:** passed over; both wait on features that don't exist (surfacing, animals).
- **Instead:** the room view is washed in dim amber below the battery's warning mark, and the lights dip when the draw nears the breaker limit; since 2026-12-09 the strip and the room view are lit red instead.

### A blackout that leaves the amber on, or brings the room back to normal light

- **Date:** 2026-12-09
- **Why cut:** passed over; leaving the amber on breaks the rule that nothing using energy works without power, and normal light would make a flat battery look brighter than a low one.
- **Instead:** a blackout puts the amber out and darkens the room view further; since 2026-12-09 the red light goes out and the strip and the room view go darker.

### Lamps and screens lifted above the emergency light, or only walls and panel faces darkened

- **Date:** 2026-12-09
- **Why cut:** passed over; lifting them needs a z-index, which once put a wire puzzle over the Paused dialog, and darkening part by part touches many components and can't spare the lamps inside panels.
- **Instead:** one see-through wash over the whole room view, under which lamps and screens dim with the room; since 2026-12-09 the wash is a red light that covers the room strip too.

### Emergency light as a faint amber tint laid over the room, or the room greyed before the red light

- **Date:** 2026-12-09
- **Why cut:** passed over in the emergency light mixer (https://claude.ai/artifact/TRaFHqW2EQMM1dJrma1xRp); the user wanted the room to really look lit by the classic submarine red light.
- **Instead:** red light multiplied into the room strip and the room view, with darker edges.

### The room strip kept out of the emergency light

- **Date:** 2026-12-09
- **Why cut:** passed over in the emergency light mixer (https://claude.ai/artifact/TRaFHqW2EQMM1dJrma1xRp); the user wanted the light on the strip's room buttons too.
- **Instead:** one light layer over the strip and the room view, under the dialogs.

### Wire colours kept apart under the emergency light, by a stripe or letter on each wire or by a less red light

- **Date:** 2026-12-09
- **Why cut:** passed over; a cue would change the puzzle in normal light too, and a less red light would undo the tuned look.
- **Instead:** under the red light some wires look alike and are placed by trial and error, a wrong try costing nothing.

### Pings as often as their echoes last, or a longer range with rarer pings

- **Date:** 2026-12-10
- **Why cut:** passed over; pinging nonstop would undo the blind control room, and rarer pings would make steering near rock too hard.
- **Instead:** echoes still fade after about 4 s, but the next ping waits about 10 s, so the scope is dark most of the time.
- **Brought back:** 2026-12-10, by the user in the blind rooms review (https://claude.ai/artifact/5B8LMJy3Nf444tfkdwWMZp, round 2): echoes fade after 5 s and the next ping waits 5 s, with the range cut to 100 m, so the small range keeps the control room blind instead of dark gaps.
- **Changed:** 2026-12-11, by the user while planning the sonar's range switch: pings reach 200 m, so the switch's widest stops show real seabed. Passed over: a ping reaching as far as the switch's stop, keeping 100 m with a dark band round the picture at the wide stops, and stops only up to 100 m.

### The welder drawing the boat's power, behind a breaker on the tool rack

- **Date:** 2026-12-12
- **Why cut:** the user wants no tool to need the boat's energy or battery.
- **Instead:** the welder runs on its own battery, which never runs out, so a tripped breaker or a blackout never stops welding; the tool rack has no breaker, and a ping while welding no longer adds to the load that trips one.

### The oxygen generator drawing more power the emptier the supply, and other flat rates for it

- **Date:** 2026-12-12
- **Why cut:** the user found the rising cost confusing, as nothing on the boat shows it; of the flat rates, 0.8 kW made the air cheaper than before and 1.6 kW made everyday top-ups dearer.
- **Instead:** a flat 1.2 kW while the generator runs, like the arm, so a refill from half costs what it did and one from empty costs less.

### A breaker on every system, tripped at random among the busy ones, and keeping them for collisions and mines

- **Date:** 2026-12-12
- **Why cut:** the user found the ping, which most crews want running all the time, tripping a random busy system arbitrary, and wanted everything to fail and be fixed at once.
- **Instead:** one breaker, on the battery: a load over the limit (or, by chance, a hard hit) disconnects it, blacking out every powered system while it keeps its charge, until someone matches its wires on the engine room's Battery panel. Collisions and mines still bring fires, leaks and flooding.

### A lamp telling a disconnected battery from a flat one

- **Date:** 2026-12-12
- **Why cut:** the user accepted that a player may make one wasted walk to the engine room; what comes before each blackout (the lights dipping, or the red emergency light) already hints at which it is.
- **Instead:** the puzzle's wires over the battery panel, there only while the battery is disconnected, are the sign.

### Easing the load back after the battery reconnects: the blackout releasing every powered job, and the thrust spinning back up from stop

- **Date:** 2026-12-12
- **Why cut:** the user accepted the risk that the same load trips the battery again straight after the fix, and will raise it if it shows in play.
- **Instead:** reconnecting brings back whatever the levers and held buttons ask for (the helm's order telegraphs since 2026-12-13).

### The solo room strip lighting the engine room's lamp while the battery is disconnected

- **Date:** 2026-12-12
- **Why cut:** passed over; a solo player reads the blackout from what came before it, like a crew, and may make one wasted walk.
- **Instead:** no room strip lamp for a disconnected battery.

### Lithium and uranium as seabed resources

- **Date:** 2026-12-12
- **Why cut:** the user swapped them out for nickel and cobalt.
- **Instead:** Methane, Nickel, Cobalt, Gold and Platinum, cheapest first; each takes the price, weight, extraction time and seabed places of the slot it fills (nickel lithium's, cobalt gold's, gold platinum's, platinum uranium's), so the balance is unchanged and the charts' zones are renamed to match. Only methane burns into fuel.

## Sound

### Other takes of the game's sounds and of the new footsteps

- **Date:** 2026-12-07
- **Why cut:** passed over in the sound review (https://claude.ai/artifact/My7xr2UfidPcQKhqbdDFBE).
- **Instead:** for each sound, the take picked, over the ones passed over ("the old sound" is the one the game had before):
  - Footsteps: hobnailed boots on diamond plate with the hull's echo, over rubber soles on a steel deck plate, work boots on open steel grating, and light steps on a hollow catwalk.
  - Hatch on arrival: the old sound, over a door dogged shut by its wheel (picked first, then dropped the same day) and a hatch dropping with the hull booming.
  - Sonar ping: a low ping with long hull echoes, over a sharp transducer chirp.
  - Alarm bell: a klaxon horn's two blasts, over a ship's bell struck three times.
  - Hull creak: the frames groaning in a long stretch, over rivets popping.
  - Docked tune: the old sound, over a vibraphone's rising chord and a harbour horn.
  - Boat lost tune: the old sound, over a low bell tolling twice and the hull groaning as it sinks.
  - Lever notch: a steel ball detent's snick, over a soft bakelite detent.
  - Lever stop: a clunk on a rubber stop, over a steel gate's clack.
  - Hitting rock: a heavy clang through the hull, over the hull scraping along rock.
  - Mine blast: the old sound, over a blast with rattling fittings and a pressure wave with gurgling.
  - Crank ratchet: the old sound, over an oiled pawl's tick and a coarse cast-iron clack.
  - Venting steam: the old sound, over a whistling jet and a blow-down roar.
  - Pipe burst: a bang and a screaming steam jet, over water hammer then a steam roar.
  - Methane ice burnt: the old sound, over a burner's whoomph and a hopper door with the ice rattling in. Since 2026-12-12 a whoomph of flame per unit, over a burner's hiss and roar while the button is held: the old low thud was a 70 Hz tone that the user's speakers didn't play at all.
  - Oxygen generator: the old sound, over a fizzing oxygen candle and a chuffing compressor.
  - Hydraulic pump: a rotary vane pump's whine, over a hand wobble pump.
  - Arm cutting: a hydraulic ram grinding, over a diamond saw's shriek.
  - Deposit freed: the claw clamping shut with its hydraulics sighing, over the rock cracking free into the hopper.
  - Cabinet door: a glass panel sliding in its runner, over a steel door on a magnetic catch.
  - Welder knock: a heavy box on a rubber mat, over the electrode holder rattling on its hook.
  - Extinguisher knock: a full cylinder bumping with a slosh, over the brass nozzle clinking its bracket.
  - Pump knock: the hose slapping and the iron foot thudding, over the plunger rod clattering.
  - Fire catches: the old sound, over a whump of flame with crackle and wiring arcing before it catches.
  - Leak opens: the old sound, over a seam popping with a thin jet and a plate giving with water gushing in.
  - Welding: the old sound, over a gas torch's roar and a sputtering stick welder.
  - Leak sealed: the arc snapping off and the seam ticking as it cools, over hammer taps on the weld.
  - Spraying: the old sound, over an icy CO2 blast and a pumped water jet.
  - Fire out: a last puff with the embers hissing out, over the lever let go with the cylinder set down.
  - Pump stroke: a plunger's squelch, a slosh and a valve's clack, over a piston knock with a gulp.
  - Breaker trips: a fuse blowing with a pop and a fizz, over a contactor's clunk with the hum sagging.
  - Wire seated: the old sound, over a plug's firm thock and a spring clip snapping shut.
  - Wire refused: the old sound, over a spark with a sizzle and a dull double bonk.
  - Breaker closes: the old sound, over a knife switch slammed home and a rotary switch with relays.

### Bubbling in the oxygen generator's and the hydraulic pump's sounds

- **Date:** 2026-12-08
- **Why cut:** the user had the bubbles taken off both buttons' sounds; the oxygen generator's take kept from the sound review had gas bubbling through water, and the pump's had its oil gurgling with air.
- **Instead:** the oxygen generator hums with a faint hiss of gas; the hydraulic pump's vanes whine over its motor's hum and the swish of the oil.

### Keeping the M key to mute once the sound button goes

- **Date:** 2026-12-09
- **Why cut:** passed over; the user removed muting altogether.
- **Instead:** sound is always on; there is no mute.

### Other takes of the boat's running sounds, the soft bump, the button press and the lobby's signals

- **Date:** 2026-12-11
- **Why cut:** passed over in the sound bench's round 2 (https://claude.ai/artifact/My7xr2UfidPcQKhqbdDFBE).
- **Instead:** for each sound, the take picked, over the ones passed over:
  - Reactor running: a steam plant's rumble, feed pump thrum and faint steam hiss, over a turbo-generator's whine over the mains hum and a transformer's 50 Hz hum alone.
  - Propeller: water churned by the blades, beating faster with thrust and hissing near full, over the shaft and reduction gears' whine and a soft low churn.
  - Water past the hull: a dark rush with the hull's low modes ringing faintly, over a brightening rush and a dull flow with bubbles popping past.
  - Soft bump: a low knock and the hull grating along stone, over a dull thud and a knock with gravel rattling down the hull.
  - Button press: a bakelite key going down and coming back up, over a teleprinter key and a relay's clack.
  - Lobby signals: soft blips like a scope's, over intercom chimes and an engine telegraph's bells.
  - The running sounds as loud in every room (the bench's starting point), over the reactor and the propeller three times as loud in the engine room.

### Other sounds for the vent valve turned with no steam left: silence, a dry spindle squeal, a packing gland creak, a brass whine, an empty pipe rattle

- **Date:** 2026-12-15
- **Why cut:** passed over in the vent valve squeak bench (https://claude.ai/artifact/21qknfBXccj7BNmq1B48Uj). The bench had silence (the game's sound until then), a raspy squeal rising and chattering with the turning speed, a low door-like creak of the stem in its packing, a thin ringing whine with the steel room's echo, and a faint dry breath with the gland ticking loose.
- **Instead:** option C, "Thread chirps": a short dry chirp every 20° or so that the wheel turns past empty.

## Map

### A new generated map each run

- **Date:** 2026-12-05
- **Why cut:** harder to keep fair; some runs would be too easy or too hard.
- **Instead:** one hand-built map, Kestrel trench.

### Rewording the spec's "the richer the resource, the deeper its zone" to "the richer, the riskier"

- **Date:** 2026-12-08
- **Why cut:** passed over; the user wants the map to bear the spec out as written, where cobalt sat above manganese.
- **Instead:** Kestrel trench was redrawn so cobalt lies deeper than manganese (see the next entry); since the resources changed (2026-12-08), gold and lithium hold those places; since they changed again (2026-12-12), cobalt and nickel.

### Other Kestrel trench layouts: today's (cobalt on the ridge above the manganese basin), both resources in the basin with the ridge bare

- **Date:** 2026-12-08
- **Why cut:** passed over in the map layout review (https://claude.ai/artifact/Q97jegTQLNQX72RMi2mPTb); today's layout broke "the richer, the deeper", and the bare ridge left one place fewer to mine and one manganese deposit fewer.
- **Instead:** "swap, with ledges on the ridge": cobalt on the basin floor (413 m), manganese on five ledges down the ridge's lower sides (313–363 m), made by widening the ridge's foot a step a row; the mine at its west foot moved up to the ridge's side, five deposits each as before. One more cell of rock fills the corner at the top of the west steps, so the chart's coastline stays within half a cell of the rock. Since the resources changed (2026-12-08), gold sits on the basin floor and lithium on the ledges.

### Dropping "and more crowded" from the spec, or adding hazards so each richer zone is more crowded

- **Date:** 2026-12-08
- **Why cut:** passed over; the user chose to leave the spec's "the richer the resource, the deeper and more crowded its zone" as it is, though the manganese ridge holds fewer mines and hidden rocks than the methane seeps.
- **Instead:** the spec and the map stay as they are; only "the richer, the deeper" is held by a test. Since the resources changed (2026-12-08, 2026-12-12), the ridge holds nickel.

### Moving the cobalt in the basin's east slot one cell west

- **Date:** 2026-12-08
- **Why cut:** passed over; the user is happy for that deposit to be a hard pick, reachable only from straight above, about 42 m away against the arm's 45 m reach.
- **Instead:** the deposit stays in its one-cell slot between hidden rock and the ridge's foot; since the resources changed (2026-12-08, 2026-12-12), it is cobalt.

### Reshaping the Manganese ridge zone so its chart label sits over open water

- **Date:** 2026-12-08
- **Why cut:** passed over; the label runs over the ridge's lines and its corner mark meets the Cobalt basin's, but it reads well.
- **Instead:** the zone's box stays as drawn, its label above its top-left corner; since the resources changed (2026-12-08, 2026-12-12), the chart calls these the Nickel ridge and the Cobalt basin.

### Other panel titles: stencilled on the steel, a screwed brass plate, a black strip across the panel's top, red embossed label tape

- **Date:** 2026-12-10
- **Why cut:** passed over in the panel titles review (https://claude.ai/artifact/7dYdVDc5ZWD2X1A3VgFM6g); the user chose a larger black plate with the breaker lamp set into it.
- **Instead:** option F, "Lamp in the plate": each panel's name on a larger black plate, its breaker lamp set into the plate's left end; a panel with no breaker shows the plate alone.

### Simpler submarine favicons: a bare hull-and-sail silhouette, with a periscope, on a dark badge, in phosphor on the scope, with one porthole

- **Date:** 2026-12-10
- **Why cut:** passed over in the favicon review (https://claude.ai/artifact/6shnAaS7qpM44x7pMK5n5k); the user wanted a green sonar circle in place of a submarine.
- **Instead:** a green sonar circle, option D "Sweep trail" of the second round.

### Other sonar favicons: ring and sweep line alone, two rings and a centre dot, a sweep with a bright contact, a crosshair with a contact, a dark sweep on a lit green disc

- **Date:** 2026-12-10
- **Why cut:** passed over in the favicon review's second round (https://claude.ai/artifact/6shnAaS7qpM44x7pMK5n5k); the user chose the sweep with its trail.
- **Instead:** option D, "Sweep trail": a dark scope disc with a phosphor ring, a sweep line from the centre to the upper right and a faint wedge trailing it. Since the third round (2026-12-10), option C, "Range rings", replaces it.

### Other realistic sonar favicons: a glowing sweep alone, range rings with echoes in the afterglow, a cast-iron bezel with bearing ticks, a full scope with bezel, rings and echoes

- **Date:** 2026-12-10
- **Why cut:** passed over in the favicon review's third round (https://claude.ai/artifact/6shnAaS7qpM44x7pMK5n5k), which asked for a more realistic sonar circle; the user chose the range rings.
- **Instead:** option C, "Range rings": a shaded scope face with a bright phosphor rim, two faint range rings and a crosshair, and a glowing sweep line whose trail fades smoothly behind it.

### Petrel grotto's deep tunnel, which no crew survives: filling it with no link in its place, or keeping it unchanged as a dare

- **Date:** 2026-12-11
- **Why cut:** passed over; the user wants the route from the platinum pit to the platinum basin and then to the dock to work, without the hull giving out.
- **Instead:** a link above the depth limit, from the gold chamber (the cobalt chamber since 2026-12-12) to the east shaft: option C of the Petrel grotto link review (see the next entry).

### Other links from Petrel grotto's gold chamber to the east shaft: a low one at 400–425 m in the creak band, a wide one two cells high, the low one with the deep tunnel kept as a dare, the wide one with a hidden sag in its roof

- **Date:** 2026-12-11
- **Why cut:** passed over in the Petrel grotto link review (https://claude.ai/artifact/3mTYUrcXhg8PrhMfe9nKqE); the user chose the high link.
- **Instead:** option C, "High link": the deep tunnel filled in, and a 250 m tunnel one cell high at 350–375 m, clear of the creak band, from the gold chamber's east end into the east shaft. Since 2026-12-12 it is the cobalt chamber, and the platinum pit and basin hold gold.

## Multiplayer

### Two players on the same job: their progress adding up, or the second player's button dead

- **Date:** 2026-12-11
- **Why cut:** progress adding up breaks the crew-size balance, which assumes one pair of hands per job; a dead button doesn't tell the player that someone else is pressing it.
- **Instead:** one player per job; a job a crewmate holds shows its button pushed in, and it can't be pressed again.

### Starting a crew mission short-handed: a host's Start now button, or no preset crew size with the host always starting

- **Date:** 2026-12-11
- **Why cut:** passed over; the user wants the simplest lobby.
- **Instead:** the host picks the number of players, and the mission starts by itself once exactly that many have joined and loaded.

### Solo play through the lobby, as a crew of one

- **Date:** 2026-12-11
- **Why cut:** passed over; solo would need a network and a sign-in for nothing.
- **Instead:** Start mission stays offline as before; crew play is a separate path.

### Showing crewmates only on the room strip, or on the strip with their job named

- **Date:** 2026-12-11
- **Why cut:** passed over; the strip alone doesn't point at the control a crewmate is working.
- **Instead:** a name tag for each crewmate on the room strip, plus a floating label over the control a crewmate works in the room being viewed.

### Drop-outs: any drop ending the match, a dropped player's tool going back to the rack, another player taking over as host

- **Date:** 2026-12-11
- **Why cut:** passed over; ending the match on any drop is harsh on flaky connections, and taking over as host is too much work for a prototype.
- **Instead:** the mission ends for everyone if the host drops; a crewmate who drops leaves their crew member idle, keeping its tool, and can rejoin.

### Other ways into crew play on the home screen: Solo and Crew tabs on the card, a separate Crew play dialog

- **Date:** 2026-12-11
- **Why cut:** passed over in the crew play review (https://claude.ai/artifact/AUymf1mGjQrGGmWkwXjKT6); the user chose the crew size on the card.
- **Instead:** option C, "Crew size on the card": keys 1 to 4 under the map's plate, 1 starting a solo mission as before and 2 to 4 creating a crew, with a Join a crew panel (code field and open crews) beside the card, below it on phones.

### Other lobbies: today's loading card with a code and a bar per player, a phosphor screen listing the crew

- **Date:** 2026-12-11
- **Why cut:** passed over in the crew play review (https://claude.ai/artifact/AUymf1mGjQrGGmWkwXjKT6); the user chose the seats on the chart card.
- **Instead:** option B, "Seats on the chart card": over the home screen's photograph, the map's chart, the crew's code with Copy, and a seat per player with a lamp (dark empty, amber loading, green ready).

### Other crewmate marks on the room strip: name plates hanging under the room and sliding along a walk, lettered lamps in the room's box

- **Date:** 2026-12-11
- **Why cut:** passed over in the crew play review (https://claude.ai/artifact/AUymf1mGjQrGGmWkwXjKT6); the user chose names in the room's box.
- **Instead:** option C, "Names in the room, dashed while walking": a crewmate's name plate in their room's box, moved to the destination at once and dashed until they arrive.

### Other marks on a control a crewmate works: a paper lockout tag, a floating phosphor callout

- **Date:** 2026-12-11
- **Why cut:** passed over in the crew play review (https://claude.ai/artifact/AUymf1mGjQrGGmWkwXjKT6); the user chose the engraved name plate.
- **Instead:** option A, "Name plate on the control": an engraved plate with the crewmate's colour stripe, pinned to the control's top-right corner.

### Every sound of the mission heard all over the boat

- **Date:** 2026-12-11
- **Why cut:** the user wanted a room's sounds, such as the sonar's ping, heard only by a player standing in that room.
- **Instead:** a sound of one room plays only there; only what the whole boat feels (hits, mines, a burst pipe, the klaxon, the hull's creak, the mission's end) plays anywhere, and the player's own doings always.

### The map's name plate with a drop-down arrow under the home screen's chart

- **Date:** 2026-12-11
- **Why cut:** the user cut it: it looked like a drop-down, and clicking the chart already opens the map selector. The note naming a bigger crew's balance (`?crew=`) went with it.
- **Instead:** the chart alone, which prints the map's name, opens the selector.

### The dev bug button standing apart, beside the readout

- **Date:** 2026-12-11
- **Why cut:** the user wanted the button inside the readout's frame.
- **Instead:** one bakelite housing in the bottom left corner, the square bug button at its left and the phosphor readout to its right. The button's brass rim went too (2026-12-11): the user wanted it without the yellow border.

### A sonar range slider and pay that follows difficulty in a crew's Tweak dialog

- **Date:** 2026-12-11
- **Why cut:** passed over when the crew tweaks were planned.
- **Instead:** the Tweak dialog holds difficulty, starting fuel, starting battery and hold size; a ping's reach and the cargo's prices stay as the balance sets them.

### "No open crews right now" under Join a crew, and a Join pressable before the code is whole

- **Date:** 2026-12-11
- **Why cut:** the user cut the line, and wanted Join enabled only once four characters are typed, joining on the fourth.
- **Instead:** no line while no crew gathers; typing a code's fourth character joins, and Join, enabled only for a whole code, tries it again.

### The lobby's map and crew size plate, its "Code" label and Copy button, and "Waiting for N more"

- **Date:** 2026-12-11
- **Why cut:** the user cut them.
- **Instead:** the code alone on its plate, which copies it when tapped (the status line reads "Code copied" for a moment); the status line stays empty while seats wait.

### The host's tweaks listed in the crew lobby ("Difficulty +10, fuel 200%, battery 150%, hold 200%")

- **Date:** 2026-12-11
- **Why cut:** the user had it removed from the lobby.
- **Instead:** the lobby says nothing of the tweaks; only the host sees them, in the Tweak dialog on the home screen.

### Other cards while joining a crew: "Joining crew HF7M" alone on the card, the code plate with a flashing amber lamp, the code plate over a phosphor bar with a light running along it

- **Date:** 2026-12-11
- **Why cut:** passed over in the loading and joining cards review (https://claude.ai/artifact/KFTqFHXL6Rju4NYWCaq7ro); the status line alone looked too plain.
- **Instead:** option C, "Sonar sweeping for the crew": a small round sonar scope sweeping beside the crew's code on its plate, "Joining crew" under the code.

### A gauge glass of each room's water on the damage board

- **Date:** 2026-12-12
- **Why cut:** the user wanted four lamps per room instead of three lamps and a water bar.
- **Instead:** a Flood lamp, lit while the room holds any water, between the Leak and Breaker lamps; each room's depth meter still shows how much.

### "Pressure", "Boiler" or "Reactor" for the control room's steam gauge

- **Date:** 2026-12-12
- **Why cut:** passed over; "Pressure" doesn't say which (hydraulics read in bar too), a nuclear boat has no boiler, and "Reactor" would name the engine room's Power dial's reading.
- **Instead:** "Steam", one word like the indicators' other gauges, matching the Steam alarm lamp beside it; the engine room's gauge, on its Steam panel, keeps "Steam pressure".

### Wear at up to 2× on sharp screens (option C of the side-by-side page)

- **Date:** 2026-12-13
- **Why cut:** the user chose the safest, smallest and fastest option: on the measurement laptop 2× made loading about 1 s longer (6.3 s against 5.2 s at 1×), took four times the pictures' memory, and stood further from today's look.
- **Instead:** the wear drawn on the graphics card at 1× (option B), as sharp as today's on a retina screen.

### Sonar grain specks sized in metres: today's 1.2–2.6 m squares, half size, half size twice as many, a third the size three times as many

- **Date:** 2026-12-13
- **Why cut:** passed over in the sonar grain review (https://claude.ai/artifact/A9WqfV9bygK2pbovcnz44h, round 1); specks sized in metres grow when the range switch closes in, so the grain turns to coarse squares at 50 m.
- **Instead:** specks sized in screen pixels, the same at every range: 1 to 2.5 CSS pixels across, 20 round each point of the edge (option E, set in the mixer from its 1–2 px and 14 per point).
- **Changed:** 2026-12-13, by the user after measuring in Chrome: 12 specks per point instead of 20, since 20 pushed the slowest frames with a ping's picture lit at the 200 m range to 18.5 ms, past the 16.7 ms a frame gets at 60 fps (12 per point: 11.9 ms; before the change: 7.7 ms).

## Language

### Taking only the browser's first language, falling back to English when it isn't Spanish or French

- **Date:** 2026-12-15
- **Why cut:** passed over; it ignores a player's stated second choice (a browser listing German, then French, would get English).
- **Instead:** the browser's languages walked in order, the first Spanish, French or English one winning (any regional variant falling back to neutral Spanish or French), English when none matches; the player can't change it.
- **Changed:** 2026-12-15, by the user: the player can choose the language in the settings; the browser's languages, walked as above, decide only until they do.

### Translating the game's name and the maps' names

- **Date:** 2026-12-15
- **Why cut:** passed over; the user keeps them as proper names.
- **Instead:** "Under Pressure", "Kestrel trench", "Petrel grotto" and "Harrier warren" stay in English in every language.

### Addressing the player formally in Spanish and French (usted, vous)

- **Date:** 2026-12-15
- **Why cut:** passed over; stiffer and longer for a game, and longer text fits the console's plates worse.
- **Instead:** the informal tú and tu.
