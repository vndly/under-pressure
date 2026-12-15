<!-- The mission: the room strip on top, the room the player stands in below, and the pause, leave and end overlays -->
<script setup lang="ts">
import {computed, defineAsyncComponent, inject, markRaw, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, shallowRef, useTemplateRef, watch, type Component} from 'vue'
import {onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter} from 'vue-router'
import {SoundBoard, type BoatMotion} from '@/audio/sound_board'
import {SOUND_BOARD} from '@/audio/sound_board_key'
import LobbyScreen from '@/components/crew/crew_lobby.vue'
import {CREW_NAMES} from '@/components/crew/crew_names_key'
import type {PerformanceViewHandle} from '@/components/dev/performance_view.vue'
import LoadingScreen from '@/components/hud/loading_screen.vue'
import MissionReport from '@/components/hud/mission_report.vue'
import RoomStrip from '@/components/hud/room_strip.vue'
import Bulkhead from '@/components/rooms/bulkhead.vue'
import ControlRoom from '@/components/rooms/control_room.vue'
import DamageControl from '@/components/rooms/damage_control.vue'
import EngineRoom from '@/components/rooms/engine_room.vue'
import MaintenanceRoom from '@/components/rooms/maintenance_room.vue'
import MiningRoom from '@/components/rooms/mining_room.vue'
import {paintFaster} from '@/components/rooms/panel_paint'
import {vWorn} from '@/components/rooms/part_paint'
import {whenPaintingDone} from '@/components/rooms/picture_shelf'
import PilotStation from '@/components/rooms/pilot_station.vue'
import RoomSmoke from '@/components/rooms/room_smoke.vue'
import {ROOMS_BOW_TO_STERN, type RoomId} from '@/game/catalog'
import type {CrewMember} from '@/game/crew_member'
import {crewSizeFromQuery} from '@/game/crew_query'
import {FrameStats} from '@/game/frame_stats'
import {DEFAULT_MAP, isMapId, MAP_LAYOUTS, mapIdFromQuery} from '@/game/map_catalog'
import {Mission, type HeldAction, type MissionEvent, type MissionOptions} from '@/game/mission'
import {translate} from '@/language/translate'
import {normaliseCrewCode} from '@/net/crew_codes'
import type {CrewDatabase, Unsubscribe} from '@/net/crew_database'
import {CREW_DATABASE} from '@/net/crew_database_key'
import {CrewLink} from '@/net/crew_link'
import {CrewLobby, type CrewMatch, type CrewMessage} from '@/net/crew_lobby'
import {playerName} from '@/settings/player_name'

const route = useRoute()
const router = useRouter()
const crewSize = crewSizeFromQuery(route.query.crew)
// The crew's code on a crew's address, /crew/:code; null for solo play
const crewCode = route.name === 'crew' && typeof route.params.code === 'string' ? normaliseCrewCode(route.params.code) : null
const pausable = crewCode === null && crewSize === 1 // only a solo player can pause: a crew can't stop the boat for one of them
const layout = MAP_LAYOUTS[mapIdFromQuery(route.query.map)] // the map the address names, Kestrel trench by default
const openCrewDatabase = crewCode === null ? null : inject(CREW_DATABASE, null) // connects to the crews' database, for crew play

/** The screen of each room */
const ROOM_SCREENS: Record<RoomId, Component> = {
  pilot: PilotStation,
  control: ControlRoom,
  mining: MiningRoom,
  damage: DamageControl,
  maintenance: MaintenanceRoom,
  engine: EngineRoom,
}

const ALARM_GAP_MS = 1500 // the alarm sounds at most this often
const SHAKE_MS = 450 // how long the room shakes after a hit or a creak below the depth limit
const FAINTEST_SHUDDER = 0.2 // how hard a creak just below the depth limit shakes the room, where a hit's shake is 1
const DIP_MS = 300 // how long the lights dip when the draw rises near the breaker limit
const PULSE_MS = 350 // how long the room's blur and dark edges swell on a heartbeat
const START_HOLD_MS = 1000 // how long the lobby reads Starting before a crew's mission shows
const HIDDEN_STEP_MS = 250 // how often a hidden crew tab steps the boat (the host's) and drops the crew's events, as a hidden tab gets no frames
const HIDDEN_STEP_CAP = 1 // the most seconds a hidden host tab simulates at once, as browsers slow its timers to about one a second

/** The dev drawer, loaded only on the dev server so the production build leaves it out */
const DevPanel = import.meta.env.DEV ? defineAsyncComponent(() => import('@/components/dev/dev_panel.vue')) : null

/** The frame loop's readout, loaded only on the dev server so the production build leaves it out */
const PerformanceView = import.meta.env.DEV ? defineAsyncComponent(() => import('@/components/dev/performance_view.vue')) : null
const frameStats = import.meta.env.DEV ? new FrameStats() : null // measures the frame loop for the readout; only on the dev server
const performanceView = useTemplateRef<PerformanceViewHandle>('performanceView')

/**
 * A new mission, made reactive so the rooms follow it: solo with a fresh seed unless told.
 * @param options The mission's map, crew and seed.
 */
function newMission(options: MissionOptions = {
  layout: layout,
  crewSize: crewSize,
  seed: Math.floor(Math.random() * 1_000_000_000),
}): Mission {
  const mission = new Mission(options)
  markRaw(mission.map)
  return reactive(mission) as Mission
}

const mission = shallowRef(newMission())
const missionNumber = ref(1) // counts restarts, so a new mission remounts the room and starts its views afresh
const paused = ref(false)
const loading = ref(true) // whether the loading screen shows: every room's wear being painted, then its bar running out, before the mission starts
const roomsReady = ref<RoomId[]>([]) // the rooms whose wear is painted, while loading
const askingToLeave = ref(false) // whether the Leave the mission? dialog is open
const devOpen = ref(false) // whether the dev drawer is open; only the dev server has one
const shaking = ref(false)
const shakeStrength = ref(1) // how hard the room shakes, where a hit's shake is 1
const dipping = ref(false) // whether the room's lights are dipping
const pulsing = ref(false) // whether the room's blur and dark edges are swelling with a heartbeat
const appSound = inject(SOUND_BOARD, null) // the app's sound board, which outlives the screen; none when mounted alone
const sound = appSound ?? new SoundBoard()
provide(SOUND_BOARD, sound) // the controls play their own feel under the hand on it
let frame = 0 // the pending animation frame
let lastFrameAt = 0 // when the last frame ran, in milliseconds
let unsimulated = 0 // seconds of real time not yet simulated
let shakeTimer = 0 // ends the current shake
let shakeFrame = 0 // the frame that starts the shake asked for, 0 when none is waiting
let dipTimer = 0 // ends the current dip of the lights
let dipFrame = 0 // the frame that starts the dip asked for, 0 when none is waiting
let pulseTimer = 0 // ends the current pulse of the room's blur and dark edges
let pulseFrame = 0 // the frame that starts the pulse asked for, 0 when none is waiting
let wasNearOverload = false // whether the draw was near the breaker limit on the last frame the mission ran, so the lights dip only as it rises
let lastAlarmAt = -Infinity // when the alarm last sounded
let knownEmergencies = new Set<string>() // emergencies already announced, each by its room and message
let answerLeaving: ((leave: boolean) => void) | null = null // lets the navigation waiting on the Leave the mission? dialog go on, or stops it
let loadingRun = 0 // numbers each loading, so one overtaken by a new mission or the screen going stops
let barFull = false // whether the loading screen's bar has run out to the end, this loading
let cardShown = false // whether the loading screen's card has shown, this loading
let onBarFull: (() => void) | null = null // lets the loading waiting for the bar go on once it is full
const crewMatch = shallowRef<CrewMatch | null>(null) // the crew as the database holds it, in crew play
const crewUid = ref('') // this browser's user id in the crews' database, once connected
let crewDatabase: CrewDatabase | null = null // the crews' database, once connected
let crewLobby: CrewLobby | null = null // joins, readies and starts the crew, once connected
let crewMember = 0 // the crew member this browser's player works, once seated
let seated = false // whether this browser holds a seat in the crew
let stopWatchingCrew: Unsubscribe | null = null // stops following the crew
let crewLink: CrewLink | null = null // keeps the mission in step with the crew, once it set off
let crewSetOff = false // whether the crew set off
let onCrewSetOff: (() => void) | null = null // lets the loading waiting for the crew to set off go on
let startAsked = false // whether the host's start is on its way to the database
let readySaid = false // whether this computer told the crew it is ready
let retakingSeat = false // whether this computer is taking its seat again, after its connection dropped in the lobby
let hiddenSteps = 0 // the timer that steps the boat in a hidden host tab
let gone = false // whether the screen has gone, so work still under way stops

/** The crew's names by crew member, for the room strip and the rooms to name crewmates by; empty in solo play */
const crewNames = computed(() => {
  const names: string[] = []
  for (const seat of Object.values(crewMatch.value?.seats ?? {})) {
    names[seat.member] = seat.name
  }
  return names
})
provide(CREW_NAMES, crewNames)

const pausedCard = ref<HTMLElement | null>(null)
const leaveCard = ref<HTMLElement | null>(null)

/** Whether a dialog or the loading screen covers the game, so nothing behind it can be reached */
const covered = computed(() => loading.value || paused.value || askingToLeave.value || mission.value.outcome !== null)

/**
 * Whether the mission waits: while loading, while paused, and while a solo player is asked whether to leave (a crew
 * can't stop)
 */
const halted = computed(() => loading.value || paused.value || (askingToLeave.value && pausable))

// A mission that ends while paused (the dev drawer can end it), or while the player is asked whether to leave, closes
// that dialog, so the report is the only one; the player stays to read it
watch(() => mission.value.outcome, (outcome) => {
  if (outcome !== null) {
    paused.value = false
    answerLeaveQuestion(false)
  }
})

// Asking whether to leave moves the keyboard to the question's card, not a button, so no ring shows; Tab reaches Leave
watch(askingToLeave, async (asking) => {
  if (asking) {
    await nextTick()
    leaveCard.value?.focus()
  }
})

/** Whether the Paused dialog shows: while paused, unless the player is asked whether to leave */
const pausedDialogOpen = computed(() => paused.value && !askingToLeave.value)

// The Paused dialog moves the keyboard to its card whenever it shows, opening again after the question too: not to a
// button, so no ring shows; Tab reaches Resume
watch(pausedDialogOpen, async (open) => {
  if (open) {
    await nextTick()
    pausedCard.value?.focus()
  }
})

/** The screen of the room the player stands in, or null while walking */
const roomScreen = computed(() => {
  const here = mission.value.here
  return here === null ? null : ROOM_SCREENS[here]
})

/**
 * Advances the simulation by the real time passed, then turns its events into sound and shaking, and keeps the sound
 * of the held job going while it gets done.
 * @param now The frame's timestamp in milliseconds.
 */
function tick(now: number): void {
  frameStats?.recordFrame(now)
  const current = mission.value
  simulate(current, now, 0.25)
  for (const event of takeEvents(current)) {
    if (!withinEarshot(current, event)) {
      continue
    }
    sound.play(event)
    if (event.kind === 'collision' || event.kind === 'mine' || event.kind === 'burst') {
      shake(1)
    }
  }
  const running = !halted.value && current.outcome === null
  sound.work(running ? jobsWithinEarshot(current) : [], current.hydraulics.pressure / current.balance.hydraulicsCapacity)
  sound.run(running ? boatMotion(current) : null)
  // Short of air every sound is muffled, paused or not; the heart beats only while the mission runs
  const breathlessness = current.breathlessness
  sound.breathe(breathlessness)
  if (running) {
    if (sound.heartbeat(breathlessness)) {
      pulse()
    }
    // Below the depth limit the hull's every creak shudders the room
    if (sound.creak(current.depthState) && current.depthState === 'below') {
      shake(shudderStrength(current))
    }
    announceEmergencies(current, now)
    // The lights dip as the draw rises past the dip mark, one heavy draw short of the breaker limit, not on every frame it stays there
    const nearOverload = current.grid.nearOverload
    if (nearOverload && !wasNearOverload) {
      dip()
    }
    wasNearOverload = nearOverload
  }
  frame = requestAnimationFrame(tick)
}

/**
 * What the boat's running sounds follow: the reactor's power while it runs, the thrust reaching the propeller, the
 * boat's speed against the top speed full thrust drives it to, and whether the player stands in the engine room.
 * @param current The mission.
 */
function boatMotion(current: Mission): BoatMotion {
  const balance = current.balance
  return {
    reactor: current.reactor.running ? current.reactor.power : 0,
    thrust: Math.abs(current.propellerThrust),
    speed: Math.min(1, current.body.speed * balance.horizontalDrag / balance.thrustAcceleration),
    inEngineRoom: current.here === 'engine',
  }
}

/**
 * Advances the simulation by the real time passed since the last call, while the mission runs; in crew play, the
 * crew's actions that arrived go in before each step.
 * @param current The mission.
 * @param now The time in milliseconds.
 * @param cap The most seconds simulated at once, so a long wait doesn't run the boat ahead in a lump.
 */
function simulate(current: Mission, now: number, cap: number): void {
  const elapsed = Math.min(cap, (now - lastFrameAt) / 1000)
  lastFrameAt = now
  if (halted.value || current.outcome !== null) {
    return
  }
  unsimulated += elapsed
  while (unsimulated >= Mission.STEP_SECONDS) {
    const stepStart = frameStats === null ? 0 : performance.now()
    crewLink?.beforeStep()
    current.step(Mission.STEP_SECONDS)
    frameStats?.recordStep(performance.now() - stepStart)
    unsimulated -= Mission.STEP_SECONDS
  }
}

/**
 * The events to play since the last call: the mission's own, or in crew play what the crew link hands over.
 * @param current The mission.
 */
function takeEvents(current: Mission): MissionEvent[] {
  return crewLink === null ? current.takeEvents() : crewLink.takeEvents()
}

/**
 * The room nearest a crew member: the one they stand in, or while walking the one they are passing.
 * @param member The crew member.
 */
function nearestRoom(member: CrewMember): RoomId | undefined {
  return ROOMS_BOW_TO_STERN[Math.round(member.position)]
}

/**
 * Whether the player hears an event: their own always; a crewmate's footsteps only near the player's room; what the
 * whole boat feels anywhere, even while walking; anything else only while standing in the room it happens in.
 * @param current The mission.
 * @param event The event.
 */
function withinEarshot(current: Mission, event: MissionEvent): boolean {
  if ('member' in event && event.member === current.localMember) {
    return true
  }
  if (event.kind === 'footstep') {
    const walker = event.member === undefined ? undefined : current.crewMembers[event.member]
    return walker !== undefined && nearestRoom(walker) === nearestRoom(current.crew)
  }
  const room = eventRoom(current, event)
  return room === null || room === current.here
}

/**
 * The room an event happens in, or null for one the whole boat feels: a hit or a soft bump, a mine, a pipe bursting,
 * the battery's breaker blowing, the mission's end. A job done in any room happens where the crew member doing it stands.
 * @param current The mission.
 * @param event The event, other than a footstep.
 */
function eventRoom(current: Mission, event: Exclude<MissionEvent, {kind: 'footstep'}>): RoomId | null {
  switch (event.kind) {
    case 'collision':
    case 'bump':
    case 'mine':
    case 'burst':
    case 'disconnected':
    case 'ended':
      return null
    case 'ping':
      return 'control'
    case 'leak':
    case 'fire':
    case 'arrived':
      return event.room
    case 'extracted':
    case 'burnt':
    case 'dumped':
      return 'mining'
    case 'vented':
    case 'turnedDry':
    case 'reconnected':
      return 'engine'
    case 'taken':
    case 'returned':
      return 'damage'
    case 'sealed':
    case 'extinguished':
    case 'pumped': {
      // Every job carries who did it; one that somehow doesn't is heard everywhere rather than lost
      const worker = event.member === undefined ? undefined : current.crewMembers[event.member]
      return worker === undefined ? null : nearestRoom(worker) ?? null
    }
  }
}

/**
 * The jobs getting done that the player hears at work: their own, and those of crewmates standing in their room.
 * @param current The running mission.
 */
function jobsWithinEarshot(current: Mission): HeldAction['kind'][] {
  const here = current.here
  return current.crewMembers.flatMap((member, index) => {
    const heard = index === current.localMember || (here !== null && member.room === here)
    const job = heard ? current.workingAt(index) : null
    return job === null ? [] : [job.kind]
  })
}

/**
 * Sounds the alarm when an emergency appears that wasn't there before. Depth is left to the hull's
 * creaking, which would otherwise sound the alarm over and over while the boat hovers near its limit.
 * @param current The running mission.
 * @param now The frame's timestamp in milliseconds.
 */
function announceEmergencies(current: Mission, now: number): void {
  // Keyed by room as well as message, so the same message in two rooms counts as two
  const emergencies = new Set(current.emergencies.filter((emergency) => emergency.kind !== 'depth').map((emergency) => `${emergency.room}: ${emergency.message}`))
  const fresh = [...emergencies].some((emergency) => !knownEmergencies.has(emergency))
  knownEmergencies = emergencies
  if (fresh && now - lastAlarmAt >= ALARM_GAP_MS) {
    lastAlarmAt = now
    sound.alarm()
  }
}

/**
 * How hard a creak shakes the room below the depth limit: faintly just below it, as hard as a hit where depth opens
 * the largest seams.
 * @param current The running mission.
 */
function shudderStrength(current: Mission): number {
  const balance = current.balance
  const share = Math.min(1, Math.max(0, (current.body.depth - balance.depthLimit) / balance.depthLeakFullSizeBelow))
  return FAINTEST_SHUDDER + (1 - FAINTEST_SHUDDER) * share
}

/**
 * Shakes the room for a moment, unless a harder shake is still going.
 * @param strength How hard, where a hit's shake is 1.
 */
function shake(strength: number): void {
  // A shake asked for earlier in this frame counts as going, so a creak can't weaken a hit in the same frame
  if ((shaking.value || shakeFrame !== 0) && strength < shakeStrength.value) {
    return
  }
  shakeStrength.value = strength
  shaking.value = false
  window.clearTimeout(shakeTimer)
  cancelAnimationFrame(shakeFrame)
  shakeFrame = requestAnimationFrame(() => {
    shakeFrame = 0
    shaking.value = true
    shakeTimer = window.setTimeout(() => {
      shaking.value = false
    }, SHAKE_MS)
  })
}

/**
 * Dips the room's lights for a moment, starting the dip again if one is still going.
 */
function dip(): void {
  dipping.value = false
  window.clearTimeout(dipTimer)
  cancelAnimationFrame(dipFrame)
  dipFrame = requestAnimationFrame(() => {
    dipFrame = 0
    dipping.value = true
    dipTimer = window.setTimeout(() => {
      dipping.value = false
    }, DIP_MS)
  })
}

/**
 * Swells the room's blur and dark edges for a moment with a heartbeat, starting the swell again if one is still going.
 */
function pulse(): void {
  pulsing.value = false
  window.clearTimeout(pulseTimer)
  cancelAnimationFrame(pulseFrame)
  pulseFrame = requestAnimationFrame(() => {
    pulseFrame = 0
    pulsing.value = true
    pulseTimer = window.setTimeout(() => {
      pulsing.value = false
    }, PULSE_MS)
  })
}

/**
 * Pauses or resumes the mission; does nothing for a crew bigger than one.
 */
function togglePause(): void {
  if (pausable && mission.value.outcome === null) {
    mission.value.release()
    paused.value = !paused.value
  }
}

/**
 * Opens or shuts the dev drawer; does nothing outside the dev server.
 */
function toggleDev(): void {
  if (DevPanel !== null) {
    devOpen.value = !devOpen.value
  }
}

/**
 * Waits for the next frame.
 */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      resolve()
    })
  })
}

/**
 * Paints every room's wear before the mission starts, behind the loading screen: stands the crew in each room bow to
 * stern, counting it ready once its wear is painted, then in the control room, where the mission starts once the
 * loading screen's bar is full, or at once if its card hasn't shown yet. The painting takes more of each frame
 * meanwhile, as nothing is played.
 */
async function load(): Promise<void> {
  const run = ++loadingRun
  loading.value = true
  roomsReady.value = []
  barFull = false
  cardShown = false
  onBarFull = null
  paintFaster(true)
  // Every room, then back to the control room, whose kept pictures show at once
  const rooms: RoomId[] = [
    ...ROOMS_BOW_TO_STERN,
    'control',
  ]
  for (const room of rooms) {
    mission.value.standIn(room)
    // The room's parts ask for their wear on the frame after they are laid out, so the wait starts once they have
    await nextTick()
    await nextFrame()
    await nextFrame()
    await whenPaintingDone()
    if (run !== loadingRun) {
      return
    }
    if (!roomsReady.value.includes(room)) {
      roomsReady.value = [
        ...roomsReady.value,
        room,
      ]
    }
  }
  paintFaster(false)
  if (crewCode !== null) {
    await setOffWithCrew(crewCode, run)
    return
  }
  // A card that has shown makes the mission wait for its bar to run out to the end, so the player sees it full
  if (cardShown && !barFull) {
    await new Promise<void>((resolve) => {
      onBarFull = resolve
    })
  }
  if (run !== loadingRun) {
    return
  }
  loading.value = false
}

/**
 * In crew play, once the rooms are painted: says this computer is ready, waits for the crew to set off, holds the
 * lobby's Starting on screen a moment, then links the mission to the crew and starts it.
 * @param code The crew's code.
 * @param run The loading this belongs to.
 */
async function setOffWithCrew(code: string, run: number): Promise<void> {
  const lobby = crewLobby
  if (lobby === null) {
    return
  }
  await lobby.setReady(code, true).catch(() => undefined)
  // A loading overtaken meanwhile, as when the seat came back as another crew member, speaks for a mission gone
  if (run !== loadingRun) {
    return
  }
  readySaid = true
  if (!crewSetOff) {
    await new Promise<void>((resolve) => {
      onCrewSetOff = resolve
    })
  }
  await new Promise<void>((resolve) => {
    window.setTimeout(resolve, START_HOLD_MS)
  })
  const match = crewMatch.value
  if (run !== loadingRun || gone || crewDatabase === null || match === null) {
    return
  }
  crewLink = new CrewLink({
    database: crewDatabase,
    path: lobby.path(code),
    mission: mission.value,
    host: match.host,
    seats: match.seats,
  })
  crewLink.start()
  if (document.hidden) {
    keepSteppingWhileHidden(true)
  }
  lastFrameAt = performance.now()
  loading.value = false
}

/**
 * Connects to the crews' database and takes a seat in the crew, then follows it: the first news of the crew builds its
 * mission and paints its rooms behind the lobby, and on the host's computer each change may set the crew off. A join
 * turned down, a crew the host closed, and a crew that can't be taken up again (one that finished, or one its host
 * left, as no one else can run it) send the player home with the reason for the Join panel.
 * @param code The crew's code.
 */
async function joinCrew(code: string): Promise<void> {
  try {
    if (openCrewDatabase === null) {
      throw new Error('No crews\' database was provided')
    }
    const database = await openCrewDatabase()
    const lobby = new CrewLobby(database)
    crewDatabase = database
    crewLobby = lobby
    crewUid.value = database.uid
    // Checked before taking the seat, as taking a held seat back marks it online for the crew
    const found = await lobby.find(code)
    if (found !== null && (found.status === 'ended' || (found.status !== 'lobby' && found.host === database.uid))) {
      sendHome('started')
      return
    }
    const result = await lobby.join(code, playerName.value ?? '')
    if (!result.joined) {
      sendHome(result.reason)
      return
    }
    seated = true
    crewMember = result.member
    if (gone) {
      void lobby.leave(code).catch(() => undefined)
      return
    }
    stopWatchingCrew = lobby.watch(code, (match) => {
      crewChanged(code, match)
    })
  } catch {
    sendHome('unreachable')
  }
}

/**
 * Follows the crew: the first news builds the mission, the crew setting off lets the loading go on, and on the host's
 * computer a crew all in and ready is set off.
 * @param code The crew's code.
 * @param match The crew, or null once it is gone.
 */
function crewChanged(code: string, match: CrewMatch | null): void {
  if (match === null) {
    if (loading.value) {
      sendHome('closed')
    }
    return
  }
  const first = crewMatch.value === null
  crewMatch.value = match
  if (first) {
    buildCrewMission(match)
  }
  // A dropped connection in the lobby takes the seat away, and nothing gives it back on its own
  if (match.status === 'lobby' && seated && match.seats[crewUid.value] === undefined && !retakingSeat) {
    void retakeSeat(code)
  }
  if (match.status !== 'lobby' && !crewSetOff) {
    crewSetOff = true
    onCrewSetOff?.()
    onCrewSetOff = null
  }
  if (match.host === crewUid.value && CrewLobby.canStart(match) && !startAsked && crewLobby !== null) {
    startAsked = true
    void crewLobby.start(code).catch(() => false).finally(() => {
      startAsked = false
    })
  }
}

/**
 * Builds the crew's mission for this browser's crew member, the host's with authority, and paints its rooms behind the
 * lobby.
 * @param match The crew.
 */
function buildCrewMission(match: CrewMatch): void {
  mission.value = newMission({
    layout: MAP_LAYOUTS[isMapId(match.map) ? match.map : DEFAULT_MAP],
    crewSize: match.crewSize,
    tweaks: match.tweaks,
    seed: match.seed,
    crewMembers: match.crewSize,
    localMember: crewMember,
    authority: match.host === crewUid.value,
  })
  missionNumber.value += 1
  readySaid = false
  void load()
}

/**
 * Takes this browser's seat again after its connection dropped in the lobby and took it away: ready again if it was,
 * or, should the seat come back as another crew member's, with the mission built afresh for that one; a crew that
 * filled up or set off meanwhile sends the player home with the reason.
 * @param code The crew's code.
 */
async function retakeSeat(code: string): Promise<void> {
  const lobby = crewLobby
  const match = crewMatch.value
  if (lobby === null || match === null) {
    return
  }
  retakingSeat = true
  try {
    const result = await lobby.join(code, playerName.value ?? '')
    if (gone) {
      return
    }
    if (!result.joined) {
      seated = false
      sendHome(result.reason)
      return
    }
    if (result.member !== crewMember) {
      crewMember = result.member
      buildCrewMission(crewMatch.value ?? match)
    } else if (readySaid) {
      await lobby.setReady(code, true)
    }
  } catch {
    seated = false
    sendHome('unreachable')
  } finally {
    retakingSeat = false
  }
  // The connection may have dropped again meanwhile, taking the seat once more while this one was under way: the crew
  // as last seen says so, as no later change may come to tell it
  const latest = crewMatch.value
  if (!gone && seated && latest !== null && latest.status === 'lobby' && latest.seats[crewUid.value] === undefined) {
    void retakeSeat(code)
  }
}

/**
 * Leaves the crew's address for the home screen, with the reason the player is back for the Join panel to put in words.
 * @param message The reason.
 */
function sendHome(message: CrewMessage): void {
  if (gone) {
    return
  }
  void router.replace({
    name: 'home',
    state: {
      crewMessage: message,
    },
  })
}

/**
 * Keeps a crew's mission going on a timer while the tab is hidden, as a hidden tab gets no animation frames, and lets
 * the frames take over again once it shows. The host's tab steps the boat; every tab takes the crew link's events and
 * drops them, so the host's still reach the crew, and none waits to play all at once when the tab shows again.
 * @param hidden Whether the tab is hidden.
 */
function keepSteppingWhileHidden(hidden: boolean): void {
  window.clearInterval(hiddenSteps)
  hiddenSteps = 0
  const link = crewLink
  if (link === null) {
    return
  }
  if (!hidden) {
    link.takeEvents()
    return
  }
  hiddenSteps = window.setInterval(() => {
    if (link.isHost) {
      simulate(mission.value, performance.now(), HIDDEN_STEP_CAP)
    }
    link.takeEvents()
  }, HIDDEN_STEP_MS)
}

/**
 * Notes that the loading screen's card has shown, so the loading waits for its bar to show full.
 */
function showCard(): void {
  cardShown = true
}

/**
 * Notes that the loading screen's bar is full, so the loading waiting for it starts the mission.
 */
function fillBar(): void {
  barFull = true
  onBarFull?.()
  onBarFull = null
}

/**
 * Starts the mission over, after loading again.
 */
function playAgain(): void {
  mission.value = newMission()
  missionNumber.value += 1
  paused.value = false
  knownEmergencies = new Set()
  wasNearOverload = false
  void load()
}

/**
 * Leaves for the start screen; a mission still under way asks first.
 */
function leave(): void {
  void router.push({
    name: 'home',
    query: route.query,
  })
}

/**
 * Closes the Leave the mission? dialog and lets the navigation waiting on it go on, or stops it.
 * @param leave Whether the player chose to leave.
 */
function answerLeaveQuestion(leave: boolean): void {
  const answer = answerLeaving
  answerLeaving = null
  askingToLeave.value = false
  answer?.(leave)
}

/**
 * Stays in the mission; asked from the Paused dialog, that dialog opens again.
 */
function stay(): void {
  answerLeaveQuestion(false)
}

/**
 * Leaving a mission still under way, by any route (the Paused dialog's button, the browser's back button, a link, a
 * jump through the tab's history to another mission's address), waits for the player to confirm it; a finished
 * mission leaves at once. A solo player's mission that runs pauses instead, staying on the mission: going back opens
 * the Paused dialog, and asks only once it is open.
 * @returns Whether to leave, at once or once the player answers.
 */
function confirmLeaving(): boolean | Promise<boolean> {
  // Leaving a crew's lobby asks nothing
  if (mission.value.outcome !== null || (crewCode !== null && loading.value)) {
    return true
  }
  if (pausable && !paused.value && !loading.value && !askingToLeave.value) {
    togglePause()
    return false
  }
  // A newer navigation takes the place of one still waiting. Letting the old one go on has the router drop it as
  // superseded; stopping it would also wind the tab's history back, away from the screen shown
  answerLeaving?.(true)
  mission.value.release()
  askingToLeave.value = true
  return new Promise<boolean>((resolve) => {
    answerLeaving = resolve
  })
}

onBeforeRouteLeave(confirmLeaving)

// Another mission's address (another crew, map or crew size) shows on the same screen, so the router only updates it:
// the app mounts a fresh screen for it, keyed by the address, once this one is left. Going back or forward onto this
// mission's own address while the question waits supersedes the navigation the question holds: the question closes,
// as above
onBeforeRouteUpdate((to, from) => {
  if (to.fullPath !== from.fullPath) {
    return confirmLeaving()
  }
  answerLeaveQuestion(true)
  return true
})

/**
 * Keyboard shortcuts: 1–6 walk to a room, P or Escape pauses (a solo player only), and on the dev
 * server ` (backtick) opens or shuts the dev drawer. While loading, and while the player is asked whether to leave,
 * rooms and pausing wait; while asked, Escape stays.
 * @param event The key press.
 */
function onKeydown(event: KeyboardEvent): void {
  sound.unlock()
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
    return
  }
  const room = ROOMS_BOW_TO_STERN[Number(event.key) - 1]
  if (/^[1-6]$/.test(event.key) && room !== undefined && !loading.value && !paused.value && !askingToLeave.value) {
    mission.value.walkTo(room)
  } else if (event.key === 'Escape' && askingToLeave.value) {
    stay()
  } else if ((event.key === 'p' || event.key === 'P' || event.key === 'Escape') && !loading.value && !askingToLeave.value) {
    togglePause()
  } else if (event.key === '`') {
    toggleDev()
  }
}

/**
 * Lets sound start on the first click or tap, as browsers require a gesture: a mouse counts on press,
 * a finger only on release.
 */
function onPointerGesture(): void {
  sound.unlock()
}

/**
 * Pauses when the tab goes into the background, except for a crew bigger than one, which can't pause, on the dev
 * server, and while loading, when the mission waits anyway. None of these opens the Paused dialog: the browser stops the frames while the tab is hidden, so the
 * mission waits there and goes on when the tab is back. Either way the held job's sound stops, and the frames start
 * it again when the tab is back.
 */
function onVisibilityChange(): void {
  // Sound plays on in a hidden tab with no frames to stop it, so the held job's and the boat's running sounds stop here
  if (document.hidden) {
    sound.work([])
    sound.run(null)
  }
  if (pausable && document.hidden && !loading.value && mission.value.outcome === null && !import.meta.env.DEV) {
    mission.value.release()
    paused.value = true
  }
  keepSteppingWhileHidden(document.hidden)
}

/**
 * Has the browser check with the player before the tab is closed or reloaded while the mission is under way. The
 * browser asks in its own words, as a page can't show its own dialog then. Not on the dev server, so its reloads go
 * through at once.
 * @param event The browser's warning that the page is about to go.
 */
function onBeforeUnload(event: BeforeUnloadEvent): void {
  if (mission.value.outcome === null && !(crewCode !== null && loading.value) && !import.meta.env.DEV) {
    event.preventDefault()
    event.returnValue = '' // browsers older than Chrome 119 ask only when this is set
  }
}

onMounted(() => {
  if (frameStats !== null) {
    frameStats.onSample = (sample) => {
      performanceView.value?.show(sample)
    }
  }
  lastFrameAt = performance.now()
  frame = requestAnimationFrame(tick)
  // A crew's mission is built, and its rooms painted, once the crew is known
  if (crewCode === null) {
    void load()
  } else {
    void joinCrew(crewCode)
  }
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('pointerdown', onPointerGesture)
  window.addEventListener('pointerup', onPointerGesture)
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('beforeunload', onBeforeUnload)
})

onBeforeUnmount(() => {
  gone = true
  loadingRun++
  onCrewSetOff = null
  stopWatchingCrew?.()
  crewLink?.dispose()
  keepSteppingWhileHidden(false)
  if (crewCode !== null && seated) {
    void crewLobby?.leave(crewCode).catch(() => undefined)
  }
  paintFaster(false)
  cancelAnimationFrame(frame)
  window.clearTimeout(shakeTimer)
  window.clearTimeout(dipTimer)
  cancelAnimationFrame(dipFrame)
  window.clearTimeout(pulseTimer)
  cancelAnimationFrame(pulseFrame)
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('pointerdown', onPointerGesture)
  window.removeEventListener('pointerup', onPointerGesture)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('beforeunload', onBeforeUnload)
  answerLeaving?.(false) // a navigation still waiting on the dialog would otherwise never end
  // The app's board plays on for the screens after the mission, its loops stopped; a board of the screen's own goes
  if (appSound === null) {
    sound.close()
  } else {
    sound.hush()
  }
})
</script>

<template>
  <div class="game-screen">
    <!-- The strip and the room play their controls' own sounds, so the app's button press leaves them alone -->
    <RoomStrip :mission="mission" :inert="covered" data-own-sounds />
    <main class="game-room" data-own-sounds :class="{'is-shaking': shaking}" :style="{'--shake-strength': shakeStrength, '--breathlessness': mission.breathlessness}" :inert="covered">
      <!-- The wall of the room the crew is in or walking to, so the next room's wall is painted during the walk -->
      <Bulkhead class="game-room-bulkhead" :room="mission.crew.destination" />
      <div class="game-room-view">
        <component :is="roomScreen" v-if="roomScreen !== null" :key="`${missionNumber}-${mission.here}`" :mission="mission" />
        <div v-else class="game-corridor">
          <!-- How far the walk has got: a brass rule along the plate's foot that grows from the left, hidden from
               assistive technology, which the words already tell where the player is going -->
          <p v-worn class="label-plate game-corridor-plate">
            {{ translate(`game.walkingTo.${mission.crew.destination}`) }}
            <span class="game-corridor-rule" :style="{'--walk-progress': mission.crew.walkProgress}" aria-hidden="true" />
          </p>
        </div>
      </div>
      <!-- A burning room's smoke, over the room and under the blur and dark edges by page order -->
      <RoomSmoke :mission="mission" />
      <!-- Short of air the room blurs and darkens at its edges, under the room's light by page order -->
      <div
        class="game-room-breath"
        :class="{'is-breathless': mission.breathlessness > 0, 'is-pulsing': pulsing}"
        aria-hidden="true"
      />
    </main>
    <!-- The room's light, laid over the strip and the room by page order: red on a low battery, dark while the boat has no power; the
         loading screen and the dialogs come after it, so it never lights them -->
    <div
      class="game-room-light"
      :class="{'is-emergency': mission.grid.emergencyLit, 'is-blackout': !mission.grid.live, 'is-dipping': dipping}"
      aria-hidden="true"
    />
    <LoadingScreen v-if="loading && crewCode === null" :ready="roomsReady" @card="showCard" @full="fillBar" />
    <LobbyScreen v-if="loading && crewCode !== null" :code="crewCode" :match="crewMatch" :uid="crewUid" @leave="leave" />
    <div v-if="pausedDialogOpen" class="dialog" role="dialog" aria-modal="true" aria-labelledby="game-paused-title">
      <div ref="pausedCard" v-worn="'paused'" class="dialog-card" tabindex="-1">
        <h2 id="game-paused-title" class="dialog-title">{{ translate('game.paused') }}</h2>
        <div class="dialog-actions">
          <button v-worn type="button" class="push-button" @click="togglePause">{{ translate('game.resume') }}</button>
          <button v-worn type="button" class="push-button is-danger" @click="leave">{{ translate('game.leaveMission') }}</button>
        </div>
      </div>
    </div>
    <div v-if="askingToLeave" class="dialog" role="dialog" aria-modal="true" aria-labelledby="game-leave-title">
      <div ref="leaveCard" v-worn="'leave'" class="dialog-card" tabindex="-1">
        <h2 id="game-leave-title" class="dialog-title">{{ translate('game.leaveQuestion') }}</h2>
        <!-- Stay comes last, where the Paused dialog's Leave mission was, so a double click there stays -->
        <div class="dialog-actions">
          <button v-worn type="button" class="push-button is-danger" @click="answerLeaveQuestion(true)">{{ translate('game.leave') }}</button>
          <button v-worn type="button" class="push-button" @click="stay">{{ translate('game.stay') }}</button>
        </div>
      </div>
    </div>
    <MissionReport
      v-if="mission.outcome !== null"
      :mission="mission"
      :outcome="mission.outcome"
      :crew="crewCode !== null"
      @play-again="playAgain"
      @leave="leave"
    />
    <component :is="DevPanel" v-if="DevPanel !== null && devOpen" :mission="mission" @close="devOpen = false" />
    <component :is="PerformanceView" v-if="PerformanceView !== null" ref="performanceView" @toggle-dev="toggleDev" />
  </div>
</template>

<style scoped>
.game-screen {
  /* The room's light is laid over the whole screen, the strip and the room */
  position: relative;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  height: 100%;
  height: 100dvh;
  /* A shaking room moves past the screen's edges; clip it so the page never grows scroll bars */
  overflow: hidden;
  /* The edges a shaking room uncovers show the wall's paint, not a dark band beside it */
  background: var(--color-bulkhead);
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
}

/* Taps on buttons act at once, without waiting to see if they are a double-tap zoom */
.game-screen button {
  touch-action: manipulation;
}

/* The room in front of its bulkhead; the bulkhead stays put while the room scrolls, and jolts with it */
.game-room {
  position: relative;
  overflow: hidden;
  background: var(--color-background);
}

.game-room-bulkhead {
  position: absolute;
  inset: 0;
}

/* Comes after the bulkhead in the page, so it is drawn over it */
.game-room-view {
  position: relative;
  height: 100%;
  overflow: auto;
}

/* Lets the heartbeat's swell be animated as a number the blur and the dark edges both follow */
@property --breath-pulse {
  syntax: '<number>';
  inherits: false;
  initial-value: 0;
}

/* Short of air, the room blurs and darkens at its edges: stays put while the room scrolls, lets every click through,
   and swells by --breath-pulse on each heartbeat */
.game-room-breath {
  --breath-level: calc(var(--breathlessness, 0) * (1 + var(--breath-pulse)));

  position: absolute;
  inset: 0;
  pointer-events: none;
}

/* The blur, only while short of air, capped so panel text still reads at its worst */
.game-room-breath.is-breathless {
  backdrop-filter: blur(calc(var(--breath-level) * 0.08rem));
}

/* The dark closing in from the edges, deeper the less air is left */
.game-room-breath::before {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at center, transparent 45%, var(--color-breathless-shade) 100%);
  opacity: min(1, var(--breath-level));
  content: '';
}

.game-room-breath.is-pulsing {
  animation: game-breath-pulse 0.35s ease-out;
}

@keyframes game-breath-pulse {
  from {
    --breath-pulse: 0.4;
  }

  to {
    --breath-pulse: 0;
  }
}

/* The room's light over the strip and the room: stays put while the room scrolls or shakes, as the lamps are fixed to
   the hull, and lets every click through to the controls under it */
.game-room-light {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

/* The emergency lamps' red while the battery is low, multiplied into the colours under it: cream and steel turn red,
   shadows stay black. The blend is set only here, as it costs compositing every frame even over a see-through layer;
   the blackout and the dip look the same without it */
.game-room-light.is-emergency {
  background: var(--color-emergency-light);
  mix-blend-mode: multiply;
}

/* The screen's edges fall into shadow, out of the emergency lamps' reach */
.game-room-light.is-emergency::before {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at 50% 42%, transparent 38%, var(--color-emergency-shade) 100%);
  content: '';
}

/* A blackout puts the emergency lamps out too */
.game-room-light.is-blackout {
  background: var(--color-blackout);
}

/* The lights flicker down for a moment as the draw nears the breaker limit; at rest the dip shows nothing, so reduced
   motion, which cuts the animation short, leaves no flash */
.game-room-light::after {
  position: absolute;
  inset: 0;
  background: var(--color-light-dip);
  opacity: 0;
  content: '';
}

.game-room-light.is-dipping::after {
  animation: game-light-dip 0.3s linear;
}

@keyframes game-light-dip {
  0%,
  100% {
    opacity: 0;
  }

  15% {
    opacity: 1;
  }

  35% {
    opacity: 0.35;
  }

  55% {
    opacity: 0.8;
  }
}

/* A hit against the hull jolts the whole room, and below the depth limit each creak shudders it, harder the deeper */
.game-room.is-shaking {
  animation: game-shake 0.45s linear;
}

@keyframes game-shake {
  0%,
  100% {
    transform: translate(0, 0);
  }

  20% {
    transform: translate(calc(-0.375rem * var(--shake-strength)), calc(0.25rem * var(--shake-strength)));
  }

  40% {
    transform: translate(calc(0.375rem * var(--shake-strength)), calc(-0.25rem * var(--shake-strength)));
  }

  60% {
    transform: translate(calc(-0.25rem * var(--shake-strength)), calc(-0.125rem * var(--shake-strength)));
  }

  80% {
    transform: translate(calc(0.25rem * var(--shake-strength)), calc(0.125rem * var(--shake-strength)));
  }
}

/* Between rooms: the passageway, nothing to work */
.game-corridor {
  display: grid;
  place-content: center;
  height: 100%;
}

/* Roomier than a control's plate, as it stands alone on the wall, with the rule under the words */
.game-corridor-plate {
  position: relative;
  padding: 0.4375rem 1rem 0.625rem;
  font-size: 1.125rem;
}

.game-corridor-rule {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 0.1875rem;
  background: var(--color-brass);
  transform: scaleX(var(--walk-progress));
  transform-origin: left;
}
</style>
