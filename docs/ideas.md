## Todo

- Forward thrust: reverse, stop, normal, fast
- Ballast: same idea? What happens to the mining and burning fuel?

---

- what does the fuel gauge measures? percentage or liters?
- show depth in sonar so the navigator and pilot can agree
- apocalypse review
- improve map selector to see the map bigger
- why the label says "Running\*"?
- nickel and cobalt?
- create new maps (create labyrinth map)
- how to make the rooms more balanced so there is the same amount of work to do in each of them
- translate the game to spanish and french
- **More seabed hazards (thermal vents, silt clouds, brine pools, rockfalls)** (_Barotrauma_, _Subnautica_, _Hadal_, _In Other Waters_) — Hot vents that shove the boat up and spike steam, kicked-up silt that temporarily blinds sonar, dense brine layers that abruptly shift buoyancy, and unstable cave roofs shaken down by blasts or heavy pings. What about animals. What about eathquakes (screen shake) that cause rockfalls?
- **Non-mining objectives & side salvage** (_Hadal_, _Barotrauma_, _Darkwater_, _Sortie_, _Wreck Runners_, _Blacktide Salvage_) — Optional wrecks, black-box recoveries, freight deliveries, or stranded escape pods along the route that pay bonuses or add unique weight and power demands.

---

## Moonshot

**Build a headless lab where bot crews play millions of missions**

- Because the simulation repeats exactly from a seed and doesn't need the UI, it can run in Node workers at thousands of times real speed.
- Use scripted bots and machine-learning bots to tune every balance value for every crew size. Each change would show its effect as a chart: win rate, cargo value and where boats were lost.
- Turn the hand-written fairness tests into checks over very large numbers of runs. Bot crews would also play every commit and report how the balance moved.

**Generate oceans and prove each one fair**

- Generated maps were cut because some runs would be unfair. The bot lab answers that: a map ships only if bots win it at every crew size within a chosen difficulty range, and fail it often enough to be interesting.
- Bring in the ocean ideas from your future list: currents, patrolling animals, magnetic pockets, surfacing for a position fix, and moving sideways, with a top-down sonar view.
- Sideways movement removes the reason the top-down map was cut (the boat would look stuck on one line).
- Add real ocean physics. Thermoclines bend sound, which creates sonar shadow zones where a boat can hide. Seasons change the water.
- Offer real seabed data as special maps, such as the Puerto Rico Trench or a Norwegian fjord, drawn in the same paper-chart style.

**Better rendering and sound**

- Move the wear painting onto the graphics card (WebGPU). The loading screen would disappear, the wear would be sharper, and the room could be lit realistically: real red emergency light, a lamp that swings after a hit, smoke you can see through.
- Derive sounds from the models: hull creaks from real stress, leaks heard from the direction of the right bulkhead, and machinery that sounds wrong just before it fails.

---

## Purchasing improvements

If a mission is completed, the cargo can be sold.

- Increase size of cargo
- Improve hull to allow to go deeper
- Improve fuel tanks (to go longer)
- Improve batteries (max energy capacity)
- Improve sonar (uses less energy, higher range)
- Improve engine
- Improve oxygen pump
- Improve hydraulic pump
- Improve battery
- Improve tools (extinguisher, pump, welder)
- Increase fuel capacity
- Faster travel between rooms
- Use less energy in some systems
- Automation (a small pump in every room that slowly drains its water on its own, auto-oxygen)
- Better cooling
- Faster mining
- Buy an automatic crew member
- Repair the boath from the previous mission
- Increase max depth (to be able to play some missions)
