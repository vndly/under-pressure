# Crew play: decisions, measurements and risks

What crew play was built on and why, as decided while building it (2026-12-11). How it plays is in `docs/specs.md`; where its code lives is in `AGENTS.md`.

## Decisions

- **Firebase Realtime Database, not Firestore**, project `atomic-prototype`, the default instance in europe-west1. Lower latency, billed by data rather than per write, and it removes a closed tab's seat on its own (disconnect writes).
- **The host's computer decides every disagreement.** Every computer runs the mission so a player's own actions show at once; only the host decides what chance brings and how the mission ends, and publishes its whole state 5 times a second. The others send their actions and follow that state. No host migration: the host leaving ends the mission for the rest of the crew.
- **Anonymous sign-in, kept in the browser's lasting storage in the built game**, so a reload rejoins the same seat; **per tab on the dev server**, so each tab is its own player for testing on one machine (which also means closing a dev tab can't be rejoined, only a reload).
- **Trusted clients:** the rules let any signed-in user read and write a root's `matches`, indexed by `status`. Cheating protection was left out on purpose. The rules file replaces the whole database's rules on every deploy.
- **A `dev` root on the dev server and a `prod` root in the built game**, both on the live database, so dev crews never show in the real open crews list and a friend's dev server can share the `dev` root.
- **The Firebase SDK loads only by dynamic `import()`:** the home screen's Join panel (which signs every visitor in to list the open crews) and a crew's address load it; the main bundle, a solo mission opened at its address and the tests never do. The tests use the in-memory database behind the same interface.
- **A hidden host tab steps the boat on a timer** (every 250 ms, at most 1 s at once), as browsers stop animation frames in background tabs; every hidden crew tab drops the crew's events on the same timer, so none pile up to play at once.

## The network core

- **Database layout**, under the `dev` or `prod` root: `{root}/matches/{CODE}` holds `host` (user id), `hostName`, `map`, `crewSize`, `tweaks` (`difficulty`, `fuel`, `battery`, `hold`; a crew without them, or with garbled ones, plays standard), `seed`, `status` (`lobby`, `playing` or `ended`), `createdAt`, `seats/{uid}` (`name`, `member`, `ready`, `online`), `inputs/{uid}/{pushId}` and `snapshot`. One tree per crew, so it goes as a whole.
- **Codes:** 4 characters from `ACEFGHJKMNPQRTUVWXY34679`, leaving out those misread aloud or at a glance (O, D, I, L, S, B, Z and their digits); typed codes lose their spaces and go upper case. A code is claimed by a transaction that fails if the crew exists, retried a few times.
- **Seats and the start:** the host is crew member 0; each joiner gets the lowest member no one plays, in the join transaction, and a browser that already holds a seat always gets it back. The host sets off once exactly the chosen number of seats are taken and every one is ready; there is no early start.
- **Inputs go to the host.** A crewmate's presses (walk, hold, release, ping, Auto switch, range switch, battery reconnect, take and return tool) go at once; the helm's telegraphs, wheels and the chart mark go about 10 times a second, as per-movement writes would flood the database. Telegraphs and the mark send their latest value; wheel turns add up: the vent valve's by size, as it vents whichever way it turns, the power valve's only while they go the same way, as the power stops at its ends; and a turn joins only the newest message waiting, so the host never confirms a turn it hasn't applied.
- **Each message carries a number and where the sender stood.** Numbers start from the clock in milliseconds, so a player back in the same crew numbers above the host's old confirmations. The host first stands that crew member where the message says, then applies it, as each player owns their own walk and the host mustn't refuse an action because its copy of that player is still walking.
- **A crewmate's computer keeps its own walk.** On each host state it keeps its player's walk (but on the first, before they did anything, which finds them where the host last saw them), takes everything else from the host, then applies again the actions the host hasn't confirmed, each from where the player stood, throwing away the events that makes; while the player pumps, it keeps its own pump clock. So a telegraph just turned or a walk under way never snaps back, and every pump stroke and arrival sounds once.
- **Sounds play once on every computer.** Each event a crew member causes names them (`member`). A crewmate's computer plays from its own mission only its player's events, and everything else from the host's last ~2 s of numbered events. A leak sealed, a fire put out and a deposit taken play once per leak, fire or deposit, from whichever side tells of it first, as a host state can set a job's work back after the player's own mission finished it; cargo let out or burnt plays from the host alone, a round trip late, as only the host's state keeps the hold.
- **Presence:** in the lobby a player's dropped connection removes their seat, and the host's the whole crew; once the crew sets off, a dropped connection marks the seat offline instead. Leaving is one transaction on the crew: it frees the seat only while the crew still gathers, else marks it offline, so a leave racing the start never leaves a crew short. Balance stays at the starting crew size.

## Measured (2026-12-11)

- A non-host tab following the host ran at 60 fps with 0.33 ms mission steps.
- The host's published state is 1.6–2.1 KB (crews of 2 to 4): about 110 MB of download an hour for 4 players, roughly 90 hours of play a month on the free 10 GB. Watch the Firebase console's usage page.

## Risks

- A crewmate's actions show 200 to 500 ms late on the others' screens, and a gauge two players work at once can snap back; accepted for playtests.
- A crewmate's computer more than about 2 s behind the host loses sounds, never state, as the host keeps only its last ~2 s of events and the database hands out only its latest state.
- A hidden host tab runs slower if the browser throttles its timers harder than once a second (Chrome does after a few minutes hidden); hosts should keep the tab in front.
- A lost network, rather than a closed tab, can take up to a minute to show a player offline.
- A player whose tab goes into the background while in the lobby stops painting the rooms, so the crew waits for them.
- Finished and abandoned crews stay in the database; only a lobby the host leaves is removed.
- No crew carries the game's version, so a tab opened before a deploy can crew with one opened after. Each side refuses the other's actions it can't read, so nothing crashes, but a change to what a control sends silently disables that control for the other-version player: since 2026-12-12, when the helm's levers became notched, the helm's controls (its telegraphs since 2026-12-13, which send the same orders) do nothing for them and show where they were put, not where the host has them; and since 2026-12-12, when lithium and uranium gave way to nickel and cobalt, the dump buttons of the resources one side lacks do nothing, the other-version player's hold weights read as not a number and some deposits on their sonar are named "undefined". Since 2026-12-13, when the per-system breakers gave way to one breaker on the battery, a crewmate on the other version can't reconnect the battery (each side refuses the other's reset or reconnect), and the other version's disconnect and reconnect sounds go unheard.
