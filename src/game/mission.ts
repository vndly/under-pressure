/**
 * One mission from start to finish: every system aboard, the seabed, and the rules that tie them together.
 */
import {resolveBalance, RESOURCE_BALANCE, SONAR_SCOPE_RANGES, TOOL_WALK_FACTORS, type Balance} from '@/game/balance'
import {CargoHold} from '@/game/cargo_hold'
import {RESOURCE_NAMES,
  ROOM_IN_SENTENCE,
  ROOMS_BOW_TO_STERN,
  type ResourceKind,
  type RoomId,
  type ToolId} from '@/game/catalog'
import {INPUT_CONTROLS, type ControlId, type ControlTouch, type CrewInput} from '@/game/crew_input'
import {CrewMember} from '@/game/crew_member'
import {FireWatch} from '@/game/fire_watch'
import {Helm, type BallastOrder, type ThrustNotch} from '@/game/helm'
import {Hull} from '@/game/hull'
import {Hydraulics} from '@/game/hydraulics'
import {MissionMap, type DepositLayout, type MapLayout, type MineLayout, type Point} from '@/game/mission_map'
import type {MissionTweaks} from '@/game/mission_tweaks'
import type {MissionSnapshot} from '@/game/mission_snapshot'
import {OxygenSupply} from '@/game/oxygen_supply'
import {PowerGrid} from '@/game/power_grid'
import {Random} from '@/game/random'
import {Reactor} from '@/game/reactor'
import {Sonar} from '@/game/sonar'
import {SubmarineBody, type Collision} from '@/game/submarine_body'

/** Something the crew member keeps doing for as long as they hold a control */
export type HeldAction =
  | {kind: 'oxygen'}
  | {kind: 'hydraulics'}
  | {kind: 'burn'}
  | {kind: 'pump'}
  | {kind: 'weld',
    leakId: number}
  | {kind: 'extinguish',
    fireId: number}
  | {kind: 'extract',
    depositId: number}
  | {kind: 'dump',
    resource: ResourceKind}

/** Why a mission was lost */
export type LossCause = 'oxygen' | 'hull' | 'flooded' | 'stranded'

/** How a mission ended; abandoned when the host's computer left a crew mission */
export type MissionOutcome = {kind: 'docked',
  money: number} | {kind: 'lost',
    cause: LossCause} | {kind: 'abandoned'}

/**
 * Something that happened during a step, for sounds and flashes. What a crew member did carries their index in
 * `member`, so each computer plays its own player's sounds from its own simulation and the rest from the host's.
 */
export type MissionEvent =
  | {kind: 'ping',
    member?: number} // left out when the Auto switch sent it
  | {kind: 'collision',
    speed: number,
    room: RoomId}
  | {kind: 'bump',
    speed: number} // a touch of rock too soft to do harm, in m/s
  | {kind: 'mine',
    room: RoomId}
  | {kind: 'burst'}
  | {kind: 'disconnected'} // the battery's breaker opened
  | {kind: 'leak',
    room: RoomId}
  | {kind: 'fire',
    room: RoomId}
  | {kind: 'sealed',
    leakId: number, // the leak sealed
    member?: number}
  | {kind: 'extinguished',
    fireId: number, // the fire put out
    member?: number}
  | {kind: 'extracted',
    resource: ResourceKind,
    depositId: number, // the deposit taken
    member?: number}
  | {kind: 'burnt',
    member?: number}
  | {kind: 'dumped',
    resource: ResourceKind, // one unit of cargo let out of the hold into the sea
    member?: number}
  | {kind: 'pumped',
    member?: number}
  | {kind: 'vented',
    turn: number, // the part of the vent valve's turn that let steam out, in radians
    pressure: number, // the steam pressure left after it, in bar, which a crewmate on the game's last version still reads
    fullness: number, // that pressure as a share of the pressure that bursts a pipe
    member?: number}
  | {kind: 'turnedDry',
    turn: number, // the part of the vent valve's turn made with no steam left, in radians
    member?: number}
  | {kind: 'footstep',
    foot: 'left' | 'right', // a foot landing on the walk between rooms, on each stride
    member?: number}
  | {kind: 'arrived',
    room: RoomId,
    member?: number}
  | {kind: 'taken',
    tool: ToolId,
    member?: number}
  | {kind: 'returned',
    tool: ToolId,
    member?: number}
  | {kind: 'reconnected', // the battery's breaker closed again
    member?: number}
  | {kind: 'ended',
    outcome: MissionOutcome}

/** What kind of trouble an emergency is */
export type EmergencyKind =
  | 'fire'
  | 'leak'
  | 'shutdown'
  | 'pressure'
  | 'depth'
  | 'oxygen'
  | 'hydraulics'
  | 'flooding'
  | 'water'
  | 'fuel'
  | 'battery'

/** How bad an emergency is: a gauge in its warning zone, or something broken right now */
export type EmergencySeverity = 'warning' | 'critical'

/** A problem waiting for the crew */
export interface Emergency {
  kind: EmergencyKind // what kind of trouble
  severity: EmergencySeverity // how bad it is
  room: RoomId // where it is dealt with
  message: string // what the status panel says
}

/** A deposit and whether the arm has taken it */
export interface Deposit extends DepositLayout {
  extracted: boolean // true once it is in the hold
}

/** A mine and whether it has gone off */
export interface Mine extends MineLayout {
  detonated: boolean // true once it has hit the boat
}

/** What the boat weighs, part by part, against the water it displaces, in tonnes */
export interface BoatWeights {
  emptyBoat: number // the boat itself, crew and tools included, with dry tanks, an empty hold, no fuel and no flood water
  ballast: number // water in the ballast tanks
  fuel: number // fuel in the tanks
  cargo: number // everything in the hold
  cargoByResource: Record<ResourceKind, number> // each resource in the hold
  water: number // flood water in every room together
  waterByRoom: Record<RoomId, number> // flood water standing in each room
  total: number // everything aboard together
  displacement: number // the water the hull displaces: at this weight the boat neither sinks nor rises
  imbalance: number // the total less the displacement: positive while heavy (sinking), negative while light (rising)
  ballastCapacity: number // the most water the ballast tanks hold
  cargoCapacity: number // the most the hold carries
  fuelAtFull: number // what the fuel weighs in full tanks
  waterAtFull: number // the flood water at which the boat is lost
}

/** How to set up a mission */
export interface MissionOptions {
  layout: MapLayout // the seabed
  crewSize: number // sets the balance; 1 is the most forgiving
  tweaks?: MissionTweaks // the crew's tweaks to the balance; standard unless told
  seed: number // drives every random event, so a mission can be replayed
  crewMembers?: number // how many players are aboard, each with a crew member; one unless told
  localMember?: number // the crew member this computer's player works, by index; the first unless told
  authority?: boolean // whether this computer decides what chance brings (fires, leaks, trips, hits) and the end; true unless told
}

const DRY_TURN_MINIMUM = 1e-9 // radians: a vent valve turn's part with no steam left below this is a rounding error, not a turn

/**
 * Runs one mission. The screens call its actions when the player works a control and `step` on every
 * tick; everything else follows from the rules here. Every crew member aboard walks, holds a job and carries a tool of
 * their own; the actions without a crew member named are this computer's player's.
 */
export class Mission {
  static readonly STEP_SECONDS = 1 / 30 // the simulation's fixed step
  static readonly PUMP_STROKE_SECONDS = 1 // the pump sounds once per stroke, this often while it is held
  static readonly DISCONNECTED_MESSAGE = 'Battery disconnected' // what the status panel says while the battery's breaker is open
  readonly balance: Balance // the values for this crew size
  readonly crewSize: number // how many players the balance is set for
  readonly map: MissionMap // the seabed
  time = 0 // seconds since the mission started
  crewMembers: CrewMember[] // everyone aboard, a crew member per player
  readonly localMember: number // the crew member this computer's player works, by index
  readonly authority: boolean // whether this computer decides what chance brings and how the mission ends
  onLocalInput: ((input: CrewInput) => void) | null = null // told of every action this computer's player takes
  touches: Partial<Record<ControlId, ControlTouch>> = {} // whose hand last worked each telegraph, wheel and switch
  grid: PowerGrid // battery and load
  reactor: Reactor // power, fuel and steam pressure
  oxygen: OxygenSupply // the air
  hydraulics: Hydraulics // pressure for the helm
  helm: Helm // the thrust and ballast telegraphs, and the water in the tanks
  body: SubmarineBody // position and speed
  hull: Hull // strength, leaks and flooding
  fireWatch: FireWatch // fires aboard
  sonar: Sonar // pings and returns
  cargo: CargoHold // what has been mined
  deposits: Deposit[] // every deposit on the seabed
  mines: Mine[] // every mine in the water
  extractSeconds = 0 // work done on the deposit the arm is on
  extractDepositId: number | null = null // the deposit the arm is on
  extraLoad = 0 // dev drawer only: energy per second added to the draw while the boat has power, to try the breaker; never sent to crewmates
  chartMark: Point // the crew's one pencil mark on the paper chart: where they think the boat is
  outcome: MissionOutcome | null = null // set once the mission is over
  private events: MissionEvent[] = [] // what happened since the screens last asked
  private readonly random: Random // every random roll

  /**
   * Sets up a mission at the start of its map, the whole crew in the control room.
   * @param options The map, crew size, tweaks and seed, and who is aboard.
   */
  constructor(options: MissionOptions) {
    const members = options.crewMembers ?? 1
    const local = options.localMember ?? 0
    if (!Number.isInteger(members) || members < 1 || !Number.isInteger(local) || local < 0 || local >= members) {
      throw new RangeError(`No crew member ${local} in a crew of ${members}`)
    }
    this.crewSize = options.crewSize
    this.balance = resolveBalance(options.crewSize, options.tweaks)
    this.map = new MissionMap(options.layout)
    this.random = new Random(options.seed)
    this.cargo = new CargoHold(this.balance.priceFactor)
    this.crewMembers = Array.from({
      length: members,
    }, () => new CrewMember('control'))
    this.localMember = local
    this.authority = options.authority ?? true
    this.grid = new PowerGrid(this.balance)
    this.reactor = new Reactor(this.balance)
    this.oxygen = new OxygenSupply(this.balance)
    this.hydraulics = new Hydraulics(this.balance)
    this.helm = new Helm(this.balance.ballastStartFill)
    this.body = new SubmarineBody(this.map.start)
    this.hull = new Hull(this.balance)
    this.fireWatch = new FireWatch(this.balance)
    this.sonar = new Sonar(this.balance)
    this.chartMark = {
      x: this.map.start.x,
      y: this.map.start.y,
    }
    this.deposits = this.map.deposits.map((deposit) => ({
      ...deposit,
      extracted: false,
    }))
    this.mines = this.map.mines.map((mine) => ({
      ...mine,
      detonated: false,
    }))
  }

  // ==== Reading the state ====

  /** The crew member this computer's player works */
  get crew(): CrewMember {
    const member = this.crewMembers[this.localMember]
    if (member === undefined) {
      throw new RangeError(`No crew member ${this.localMember}`)
    }
    return member
  }

  /** What this computer's player is holding down, if anything */
  get holding(): HeldAction | null {
    return this.crew.holding
  }

  set holding(action: HeldAction | null) {
    this.crew.holding = action
  }

  /** The room this computer's player stands in, or null while walking */
  get here(): RoomId | null {
    return this.crew.room
  }

  /**
   * A crew member's index aboard, which tags the events they cause.
   * @param member The crew member.
   */
  private indexOf(member: CrewMember): number {
    return this.crewMembers.indexOf(member)
  }

  /** Every tool off the rack, in whoever's hands */
  get toolsOffRack(): ToolId[] {
    return this.crewMembers.flatMap((member) => member.tools)
  }

  /** Tonnes one unit of fuel weighs: the fuel gauges read the fuel by its weight */
  get tonnesPerFuel(): number {
    return this.balance.fuelMassAtFull / 100
  }

  /** What the boat weighs, part by part, against the water it displaces */
  get weights(): BoatWeights {
    const fuelPerLevel = this.tonnesPerFuel
    const ballast = this.helm.actualBallast * this.balance.ballastCapacity
    const fuel = this.reactor.fuel * fuelPerLevel
    const cargo = this.cargo.mass
    const water = this.hull.waterMass
    const total = this.balance.emptyMass + ballast + fuel + cargo + water
    // The hull is sized so the boat starts neutral: full fuel, the tanks at their starting fill and nothing else aboard
    const displacement = this.balance.emptyMass + this.balance.fuelStart * fuelPerLevel
      + this.balance.ballastStartFill * this.balance.ballastCapacity
    return {
      emptyBoat: this.balance.emptyMass,
      ballast: ballast,
      fuel: fuel,
      cargo: cargo,
      cargoByResource: this.cargo.masses,
      water: water,
      waterByRoom: this.hull.waterMasses,
      total: total,
      displacement: displacement,
      imbalance: total - displacement,
      ballastCapacity: this.balance.ballastCapacity,
      cargoCapacity: this.balance.cargoCapacity,
      fuelAtFull: this.balance.fuelCapacity * fuelPerLevel,
      waterAtFull: this.balance.waterMassAtFull,
    }
  }

  /** The boat's total weight in tonnes */
  get mass(): number {
    return this.weights.total
  }

  /** The thrust that reaches the propeller, from -1 (full astern) to 1 (full ahead): none while the boat has no power */
  get propellerThrust(): number {
    return this.powered ? this.helm.actualThrust : 0
  }

  /** Whether the boat is slow enough for the arm to work */
  get steady(): boolean {
    return this.body.speed < this.balance.steadySpeed
  }

  /** How many tools the player can carry */
  get toolSlots(): number {
    return this.balance.toolSlots
  }

  /** Time for this computer's player to walk from one room to the next, longer with a heavy tool in hand and short of air */
  get walkSecondsPerRoom(): number {
    return this.walkSecondsPerRoomFor(this.crew)
  }

  /**
   * Time for a crew member to walk from one room to the next, longer with a heavy tool in hand and short of air.
   * @param member The crew member.
   */
  private walkSecondsPerRoomFor(member: CrewMember): number {
    const factor = Math.max(1, ...member.tools.map((tool) => TOOL_WALK_FACTORS[tool]))
    return this.balance.walkSecondsPerRoom * factor / this.lowOxygenShare(this.balance.lowOxygenWorkSpeed)
  }

  /** How much the crew feels the lack of air: 0 at or above the oxygen's red mark, rising in a straight line to 1 with none left */
  get breathlessness(): number {
    return Math.min(1, Math.max(0, 1 - this.oxygen.level / this.balance.oxygenWarning))
  }

  /** How many wires the puzzle that reconnects the battery has */
  get wiresPerBreaker(): number {
    return Math.round(this.balance.wiresPerBreaker)
  }

  /** Whether the room strip lights the rooms that have an emergency */
  get stripShowsEmergencies(): boolean {
    return this.balance.emergencyLampsOnStrip >= 1
  }

  /** Where the boat is against its depth limit */
  get depthState(): 'safe' | 'near' | 'below' {
    const limit = this.balance.depthLimit
    if (this.body.depth > limit) {
      return 'below'
    }
    return this.body.depth > limit * (1 - this.balance.depthWarningShare) ? 'near' : 'safe'
  }

  /** Deposits still on the seabed within the arm's reach */
  get depositsInReach(): Deposit[] {
    return this.deposits.filter((deposit) => !deposit.extracted && this.distanceTo(deposit) <= this.balance.armReach)
  }

  /**
   * The deposit the arm's one Extract button works on: the one being extracted while it stays in reach, though another
   * comes nearer, else the nearest in reach, or null while none is
   */
  get armTarget(): Deposit | null {
    const inReach = this.depositsInReach
    // The arm is one: whoever holds its button, it keeps to the deposit being extracted
    const held = this.crewMembers.map((member) => member.holding).find((action) => action?.kind === 'extract')
    const worked = held?.kind === 'extract' ? inReach.find((deposit) => deposit.id === held.depositId) : undefined
    if (worked !== undefined) {
      return worked
    }
    let nearest: Deposit | null = null
    for (const deposit of inReach) {
      if (nearest === null || this.distanceTo(deposit) < this.distanceTo(nearest)) {
        nearest = deposit
      }
    }
    return nearest
  }

  /** Every problem waiting for the crew, the most urgent kinds first */
  get emergencies(): Emergency[] {
    const list: Emergency[] = []
    for (const fire of this.fireWatch.fires) {
      list.push({
        kind: 'fire',
        severity: 'critical',
        room: fire.room,
        message: `Fire in ${ROOM_IN_SENTENCE[fire.room]}`,
      })
    }
    for (const leak of this.hull.leaks) {
      list.push({
        kind: 'leak',
        severity: 'critical',
        room: leak.room,
        message: `Leak in ${ROOM_IN_SENTENCE[leak.room]}`,
      })
    }
    if (this.depthState === 'below') {
      list.push(this.emergency('depth', 'critical', 'pilot', 'Below the depth limit'))
    }
    if (this.reactor.shutdownSeconds > 0) {
      list.push(this.emergency('shutdown', 'critical', 'engine', 'Engine shut down'))
    }
    if (this.reactor.pressure >= this.balance.pressureWarning) {
      list.push(this.emergency('pressure', 'warning', 'engine', 'Steam pressure high'))
    }
    if (this.oxygen.level < this.balance.oxygenWarning) {
      list.push(this.emergency('oxygen', 'warning', 'maintenance', 'Oxygen low'))
    }
    if (this.hull.flood >= this.balance.floodWarning) {
      list.push(this.emergency('flooding', 'warning', 'damage', 'Flooding'))
    }
    for (const room of ROOMS_BOW_TO_STERN) {
      if (this.hull.water[room] > 0) {
        list.push(this.emergency('water', 'warning', room, `Water in ${ROOM_IN_SENTENCE[room]}`))
      }
    }
    if (this.grid.disconnectSeed !== null) {
      list.push(this.emergency('battery', 'critical', 'engine', Mission.DISCONNECTED_MESSAGE))
    }
    if (this.grid.blackout) {
      list.push(this.emergency('battery', 'critical', 'engine', 'Battery flat: every system is off'))
    } else if (this.grid.battery < this.balance.batteryWarning) {
      list.push(this.emergency('battery', 'warning', 'engine', 'Battery low'))
    }
    if (this.reactor.fuel < this.balance.fuelWarning) {
      list.push(this.emergency('fuel', 'warning', 'mining', 'Fuel low'))
    }
    if (this.hydraulics.pressure < this.balance.hydraulicsSlowBelow) {
      list.push(this.emergency('hydraulics', 'warning', 'maintenance', 'Hydraulic pressure low'))
    }
    if (this.depthState === 'near') {
      list.push(this.emergency('depth', 'warning', 'pilot', 'Near the depth limit'))
    }
    return list
  }

  /** Rooms with at least one emergency, but for the disconnected battery, which the wires on the Battery panel alone tell of */
  get roomsWithEmergencies(): Set<RoomId> {
    return new Set(this.emergencies
      .filter((emergency) => emergency.message !== Mission.DISCONNECTED_MESSAGE)
      .map((emergency) => emergency.room))
  }

  /** Whether the boat's systems have power: the battery is connected and not flat */
  get powered(): boolean {
    return this.grid.live
  }

  /**
   * Why a held action can't work right now for this computer's player, or null when it can.
   * @param action The action to check.
   */
  blocker(action: HeldAction): string | null {
    return this.blockerFor(this.crew, action)
  }

  /**
   * Why a held action can't work right now for a crew member, or null when it can.
   * @param member The crew member holding it.
   * @param action The action to check.
   */
  private blockerFor(member: CrewMember, action: HeldAction): string | null {
    if (this.outcome !== null) {
      return 'The mission is over'
    }
    switch (action.kind) {
      case 'oxygen':
        return Mission.roomBlocker(member, 'maintenance') ?? this.powerBlocker
          ?? (this.oxygen.level >= this.balance.oxygenCapacity ? 'The supply is full' : null)
      case 'hydraulics':
        return Mission.roomBlocker(member, 'maintenance') ?? this.powerBlocker
          ?? (this.hydraulics.pressure >= this.balance.hydraulicsCapacity ? 'The pressure is full' : null)
      case 'pump': {
        const room = member.room
        if (room === null) {
          return 'Walking between rooms'
        }
        return Mission.toolBlocker(member, 'pump') ?? (this.hull.water[room] <= 0 ? 'The room is dry' : null)
      }
      case 'burn':
        if (this.cargo.units.methane <= 0) {
          return 'No methane in the hold'
        }
        return Mission.roomBlocker(member, 'mining')
          ?? (this.reactor.fuel >= this.balance.fuelCapacity ? 'The tanks are full' : null)
      case 'dump':
        if (this.cargo.units[action.resource] <= 0) {
          return `No ${RESOURCE_NAMES[action.resource].toLowerCase()} in the hold`
        }
        return Mission.roomBlocker(member, 'mining')
      case 'weld': {
        const leak = this.hull.leaks.find((candidate) => candidate.id === action.leakId)
        if (leak === undefined) {
          return 'Sealed'
        }
        return Mission.roomBlocker(member, leak.room) ?? Mission.toolBlocker(member, 'welder')
      }
      case 'extinguish': {
        const fire = this.fireWatch.fires.find((candidate) => candidate.id === action.fireId)
        if (fire === undefined) {
          return 'Out'
        }
        return Mission.roomBlocker(member, fire.room) ?? Mission.toolBlocker(member, 'extinguisher')
      }
      case 'extract': {
        const deposit = this.deposits.find((candidate) => candidate.id === action.depositId)
        if (deposit === undefined || deposit.extracted) {
          return 'Already taken'
        }
        return Mission.roomBlocker(member, 'mining') ?? this.powerBlocker
          ?? (this.distanceTo(deposit) > this.balance.armReach ? 'Out of reach' : null)
          ?? (this.steady ? null : 'Too fast to mine')
          ?? (this.cargo.fits(deposit.resource, this.balance.cargoCapacity) ? null : 'The hold is full')
      }
    }
  }

  /** This computer's player's held action, while nothing blocks it so it gets its work done; null otherwise */
  get working(): HeldAction | null {
    return this.workingFor(this.crew)
  }

  /**
   * The held action of a crew member, by index, while nothing blocks it so it gets its work done; null otherwise, and
   * for an index no crew member has.
   * @param index The crew member, by index.
   */
  workingAt(index: number): HeldAction | null {
    const member = this.crewMembers[index]
    return member === undefined ? null : this.workingFor(member)
  }

  /**
   * A crew member's held action, while nothing blocks it so it gets its work done; null otherwise.
   * @param member The crew member.
   */
  private workingFor(member: CrewMember): HeldAction | null {
    const held = member.holding
    return held !== null && this.blockerFor(member, held) === null ? held : null
  }

  /**
   * The crew member holding down a job, by index, or null while no one is. A job is one control: a fire, a leak or a
   * resource's dump button each have their own, the arm has one button whatever its target, and the pump works the
   * water of the room it is held in.
   * @param action The job.
   * @param room The room its control is in, for the pump; this computer's player's room unless told.
   */
  holderOf(action: HeldAction, room: RoomId | null = this.here): number | null {
    const index = this.crewMembers.findIndex((member) => member.holding !== null
      && Mission.sameJob(member.holding, member.room, action, room))
    return index === -1 ? null : index
  }

  /**
   * Whether two held actions work the same control.
   * @param first One action.
   * @param firstRoom Where the first is held.
   * @param second The other action.
   * @param secondRoom Where the second is held.
   */
  private static sameJob(first: HeldAction, firstRoom: RoomId | null, second: HeldAction, secondRoom: RoomId | null): boolean {
    switch (second.kind) {
      case 'weld':
        return first.kind === 'weld' && first.leakId === second.leakId
      case 'extinguish':
        return first.kind === 'extinguish' && first.fireId === second.fireId
      case 'dump':
        return first.kind === 'dump' && first.resource === second.resource
      case 'pump':
        return first.kind === 'pump' && firstRoom !== null && firstRoom === secondRoom
      default:
        return first.kind === second.kind
    }
  }

  /**
   * Whether this computer's player is holding down a given action.
   * @param action The action to compare with the one held.
   */
  isHolding(action: HeldAction): boolean {
    const held = this.holding
    if (held === null || held.kind !== action.kind) {
      return false
    }
    switch (action.kind) {
      case 'weld':
        return held.kind === 'weld' && held.leakId === action.leakId
      case 'extinguish':
        return held.kind === 'extinguish' && held.fireId === action.fireId
      case 'extract':
        return held.kind === 'extract' && held.depositId === action.depositId
      case 'dump':
        return held.kind === 'dump' && held.resource === action.resource
      default:
        return true
    }
  }

  /**
   * Hands over everything that happened since the last call.
   */
  takeEvents(): MissionEvent[] {
    const taken = this.events
    this.events = []
    return taken
  }

  // ==== Player actions ====

  /**
   * Applies an action at the controls for a crew member, wherever its player sits. Returns false when it did nothing:
   * the crew member isn't where the control is, the control won't take it, or the mission is over.
   * @param index The crew member, by index.
   * @param input The action.
   */
  apply(index: number, input: CrewInput): boolean {
    const member = this.crewMembers[index]
    if (member === undefined || this.outcome !== null) {
      return false
    }
    const done = this.act(index, member, input)
    const control = INPUT_CONTROLS[input.kind]
    if (done && control !== undefined) {
      this.touches[control] = {
        member: index,
        time: this.time,
      }
    }
    return done
  }

  /**
   * Applies an action for this computer's player and tells whoever listens for them.
   * @param input The action.
   */
  private actLocally(input: CrewInput): boolean {
    const done = this.apply(this.localMember, input)
    this.onLocalInput?.(input)
    return done
  }

  /**
   * Does what an action asks of a crew member.
   * @param index The crew member's index.
   * @param member The crew member.
   * @param input The action.
   */
  private act(index: number, member: CrewMember, input: CrewInput): boolean {
    switch (input.kind) {
      case 'walk':
        member.holding = null
        member.walkTo(input.room)
        return true
      case 'hold': {
        // A job takes one pair of hands: a control a crewmate holds stays theirs
        const holder = this.holderOf(input.action, member.room)
        if (holder !== null && this.crewMembers[holder] !== member) {
          return false
        }
        member.holding = input.action
        member.pumpSeconds = 0
        return true
      }
      case 'release':
        member.holding = null
        return true
      case 'powerValve':
        if (!Mission.isIn(member, 'engine')) {
          return false
        }
        this.reactor.turnPowerValve(input.radians)
        return true
      case 'ventValve':
        return Mission.isIn(member, 'engine') && this.vent(index, input.radians)
      case 'thrust':
        if (!Mission.isIn(member, 'pilot')) {
          return false
        }
        this.helm.setThrust(input.notch)
        return true
      case 'ballast':
        if (!Mission.isIn(member, 'pilot')) {
          return false
        }
        this.helm.setBallast(input.order)
        return true
      case 'ping':
        return Mission.isIn(member, 'control') && this.sendPing(index)
      case 'sonarAuto':
        if (!Mission.isIn(member, 'control')) {
          return false
        }
        this.sonar.auto = input.on
        return true
      case 'sonarScope':
        if (!Mission.isIn(member, 'control') || !SONAR_SCOPE_RANGES.includes(input.range)) {
          return false
        }
        this.sonar.scopeRange = input.range
        return true
      case 'chartMark':
        if (!Mission.isIn(member, 'control')) {
          return false
        }
        this.chartMark = {
          x: Math.min(this.map.width, Math.max(0, input.point.x)),
          y: Math.min(this.map.height, Math.max(0, input.point.y)),
        }
        return true
      case 'reconnectBattery':
        if (!Mission.isIn(member, 'engine') || this.grid.disconnectSeed !== input.seed) {
          return false
        }
        this.grid.reconnect()
        this.events.push({
          kind: 'reconnected',
          member: index,
        })
        return true
      case 'takeTool': {
        // The rack holds one of each tool, so a tool in anyone's hands isn't there to take
        if (!Mission.isIn(member, 'damage') || this.toolsOffRack.includes(input.tool)) {
          return false
        }
        // Full hands put back the tool taken first, to make room for this one
        const swapped = member.tools.length >= this.toolSlots ? member.tools[0] : undefined
        if (swapped !== undefined) {
          member.returnTool(swapped)
          this.events.push({
            kind: 'returned',
            tool: swapped,
            member: index,
          })
        }
        if (!member.takeTool(input.tool, this.toolSlots)) {
          return false
        }
        this.events.push({
          kind: 'taken',
          tool: input.tool,
          member: index,
        })
        return true
      }
      case 'returnTool':
        if (!Mission.isIn(member, 'damage') || !member.tools.includes(input.tool)) {
          return false
        }
        member.returnTool(input.tool)
        this.events.push({
          kind: 'returned',
          tool: input.tool,
          member: index,
        })
        return true
    }
  }

  /**
   * Walks to a room, letting go of whatever was held.
   * @param room Where to go.
   */
  walkTo(room: RoomId): void {
    this.actLocally({
      kind: 'walk',
      room: room,
    })
  }

  /**
   * Stands this computer's player in a room at once, letting go of whatever was held, with no walk and no arrival. For
   * the loading screen, which stands them in every room in turn before the mission starts, so each room's wear is
   * painted; no one else is told.
   * @param room Where to stand.
   */
  standIn(room: RoomId): void {
    if (this.outcome !== null) {
      return
    }
    this.crew.holding = null
    this.crew.destination = room
    this.crew.position = ROOMS_BOW_TO_STERN.indexOf(room)
  }

  /**
   * Starts holding a control down; it works on every step until released, whenever nothing blocks it. A control a
   * crewmate holds can't be held as well.
   * @param action What the control does.
   */
  hold(action: HeldAction): void {
    this.actLocally({
      kind: 'hold',
      action: action,
    })
  }

  /**
   * Lets go of the held control.
   */
  release(): void {
    this.actLocally({
      kind: 'release',
    })
  }

  /**
   * Turns the power valve in the engine room.
   * @param radians The turn, positive clockwise (more power).
   */
  turnPowerValve(radians: number): void {
    this.actLocally({
      kind: 'powerValve',
      radians: radians,
    })
  }

  /**
   * Turns the vent valve in the engine room, releasing steam pressure.
   * @param radians The turn.
   */
  turnVentValve(radians: number): void {
    this.actLocally({
      kind: 'ventValve',
      radians: radians,
    })
  }

  /**
   * Sets the thrust telegraph at the helm.
   * @param notch The notch.
   */
  setThrust(notch: ThrustNotch): void {
    this.actLocally({
      kind: 'thrust',
      notch: notch,
    })
  }

  /**
   * Sets the ballast telegraph at the helm.
   * @param order The notch: the order the trim carries out.
   */
  setBallast(order: BallastOrder): void {
    this.actLocally({
      kind: 'ballast',
      order: order,
    })
  }

  /**
   * Sends a sonar ping from the control room. Returns false when it couldn't go out.
   */
  ping(): boolean {
    return this.actLocally({
      kind: 'ping',
    })
  }

  /**
   * Throws the sonar's Auto switch, in the control room.
   * @param on Up, so the sonar pings again the moment it can; down, so it waits for the ping button.
   */
  setSonarAuto(on: boolean): void {
    this.actLocally({
      kind: 'sonarAuto',
      on: on,
    })
  }

  /**
   * Turns the sonar's range switch, in the control room.
   * @param range Metres from the boat to the scope's rim: one of the switch's stops.
   */
  setSonarScope(range: number): void {
    this.actLocally({
      kind: 'sonarScope',
      range: range,
    })
  }

  /**
   * Moves the pencil mark on the paper chart, in the control room; the paper ends at the map's edges.
   * @param point Where the player puts it, in metres.
   */
  moveChartMark(point: Point): void {
    this.actLocally({
      kind: 'chartMark',
      point: point,
    })
  }

  /**
   * Reconnects the battery once the wires on the Battery panel are matched; the player must be in the engine room, and
   * the battery still disconnected with the puzzle they solved.
   * @param seed The seed of the wire puzzle solved.
   */
  reconnectBattery(seed: number): void {
    this.actLocally({
      kind: 'reconnectBattery',
      seed: seed,
    })
  }

  /**
   * Takes a tool from the rack in damage control, first putting back the one in hand if the hands are full. Returns
   * false when it couldn't be taken.
   * @param tool The tool.
   */
  takeTool(tool: ToolId): boolean {
    return this.actLocally({
      kind: 'takeTool',
      tool: tool,
    })
  }

  /**
   * Puts a tool back on the rack in damage control.
   * @param tool The tool.
   */
  returnTool(tool: ToolId): void {
    this.actLocally({
      kind: 'returnTool',
      tool: tool,
    })
  }

  /**
   * Lets steam out through the vent valve, and tells of the part of the turn made with none left. Like the power
   * valve's, any turn works the wheel, so it always returns true, whether or not steam came out.
   * @param member The index of the crew member turning it.
   * @param radians The turn.
   */
  private vent(member: number, radians: number): boolean {
    const released = this.reactor.vent(radians)
    const venting = (released / this.balance.ventPerTurn) * Math.PI * 2
    if (released > 0) {
      this.events.push({
        kind: 'vented',
        turn: venting,
        pressure: this.reactor.pressure,
        fullness: this.reactor.pressure / this.balance.pressureLimit,
        member: member,
      })
    }
    // A turn that let out all it could still leaves a rounding error's worth over, which isn't a dry turn
    const dry = Math.abs(radians) - venting
    if (dry > DRY_TURN_MINIMUM) {
      this.events.push({
        kind: 'turnedDry',
        turn: dry,
        member: member,
      })
    }
    return true
  }

  /**
   * Sends a ping out, if the sonar has power, is ready and the battery can pay for it. Returns false when it couldn't.
   * @param member The index of the crew member who pressed the button; left out when the Auto switch sends it.
   */
  private sendPing(member?: number): boolean {
    if (!this.powered || !this.sonar.ready) {
      return false
    }
    if (!this.grid.spend(this.balance.sonarPingEnergy)) {
      return false
    }
    this.sonar.ping(
      this.time,
      this.body,
      this.mines.filter((mine) => !mine.detonated),
      this.deposits.filter((deposit) => !deposit.extracted),
      this.map.destination,
    )
    this.events.push(member === undefined
      ? {
        kind: 'ping',
      }
      : {
        kind: 'ping',
        member: member,
      })
    return true
  }

  // ==== Carrying the mission between computers ====

  /** The mission's whole state as plain data, for the rest of the crew to restore */
  get snapshot(): MissionSnapshot {
    // Copied through JSON, which reads through the reactive wrapper the game screen keeps the mission in, where
    // structuredClone throws; the snapshot goes through JSON to the rest of the crew anyway
    const copy = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)) as T)
    return {
      time: this.time,
      random: this.random.state,
      crew: this.crewMembers.map((member) => ({
        position: member.position,
        destination: member.destination,
        legRooms: member.legRooms,
        tools: [...member.tools],
        holding: copy(member.holding),
        pumpSeconds: member.pumpSeconds,
        dumpSeconds: member.dumpSeconds,
        dumpResource: member.dumpResource,
        footfalls: member.footfalls,
        lastStride: member.lastStride,
      })),
      touches: copy(this.touches),
      grid: {
        battery: this.grid.battery,
        blackout: this.grid.blackout,
        load: this.grid.load,
        wasted: this.grid.wasted,
        overloadSeconds: this.grid.overloadSeconds,
        disconnectSeed: this.grid.disconnectSeed,
      },
      reactor: {
        power: this.reactor.power,
        fuel: this.reactor.fuel,
        pressure: this.reactor.pressure,
        shutdownSeconds: this.reactor.shutdownSeconds,
        burnSeconds: this.reactor.burnSeconds,
      },
      oxygen: this.oxygen.level,
      hydraulics: this.hydraulics.pressure,
      helm: {
        thrustNotch: this.helm.thrustNotch,
        ballastOrder: this.helm.ballastOrder,
        actualThrust: this.helm.actualThrust,
        actualBallast: this.helm.actualBallast,
        heldDepth: this.helm.heldDepth,
      },
      body: {
        x: this.body.x,
        y: this.body.y,
        velocityX: this.body.velocityX,
        velocityY: this.body.velocityY,
      },
      hull: {
        strength: this.hull.strength,
        water: copy(this.hull.water),
        leaks: copy(this.hull.leaks),
        nextLeakId: this.hull.nextLeakId,
      },
      fireWatch: {
        fires: copy(this.fireWatch.fires),
        smoke: copy(this.fireWatch.smoke),
        nextFireId: this.fireWatch.nextFireId,
      },
      sonar: {
        cooldown: this.sonar.cooldown,
        lastPing: copy(this.sonar.lastPing),
        pingCount: this.sonar.pingCount,
        returns: copy(this.sonar.returns),
        auto: this.sonar.auto,
        scopeRange: this.sonar.scopeRange,
      },
      cargo: copy(this.cargo.units),
      extracted: this.deposits.filter((deposit) => deposit.extracted).map((deposit) => deposit.id),
      detonated: this.mines.filter((mine) => mine.detonated).map((mine) => mine.id),
      extractSeconds: this.extractSeconds,
      extractDepositId: this.extractDepositId,
      chartMark: copy(this.chartMark),
      outcome: copy(this.outcome),
    }
  }

  /**
   * Takes on another computer's state of the same mission, written into the systems already aboard so whatever shows
   * them keeps up. Lists, records and values the snapshot leaves out count as empty.
   * @param snapshot The state to take on.
   */
  restore(snapshot: MissionSnapshot): void {
    const state = JSON.parse(JSON.stringify(snapshot)) as MissionSnapshot
    this.time = state.time
    this.random.state = state.random
    state.crew.forEach((saved, index) => {
      const member = this.crewMembers[index] ?? new CrewMember(saved.destination)
      member.position = saved.position
      member.destination = saved.destination
      member.legRooms = saved.legRooms
      member.tools = saved.tools ?? []
      member.holding = saved.holding ?? null
      member.pumpSeconds = saved.pumpSeconds
      member.dumpSeconds = saved.dumpSeconds
      member.dumpResource = saved.dumpResource ?? null
      member.footfalls = saved.footfalls
      member.lastStride = saved.lastStride
      this.crewMembers[index] = member
    })
    this.crewMembers.length = state.crew.length
    this.touches = state.touches ?? {}
    Object.assign(this.grid, state.grid)
    // The shared database drops nulls, so a connected battery comes without a puzzle seed
    this.grid.disconnectSeed = state.grid.disconnectSeed ?? null
    Object.assign(this.reactor, state.reactor)
    this.oxygen.level = state.oxygen
    this.hydraulics.pressure = state.hydraulics
    Object.assign(this.helm, state.helm)
    // The shared database drops nulls, so a helm that holds no depth yet comes without one
    this.helm.heldDepth = state.helm.heldDepth ?? null
    Object.assign(this.body, state.body)
    this.hull.strength = state.hull.strength
    this.hull.water = state.hull.water
    this.hull.leaks = state.hull.leaks ?? []
    this.hull.nextLeakId = state.hull.nextLeakId
    this.fireWatch.fires = state.fireWatch.fires ?? []
    this.fireWatch.smoke = state.fireWatch.smoke
    this.fireWatch.nextFireId = state.fireWatch.nextFireId
    this.sonar.cooldown = state.sonar.cooldown
    this.sonar.lastPing = state.sonar.lastPing ?? null
    this.sonar.pingCount = state.sonar.pingCount
    this.sonar.returns = state.sonar.returns ?? []
    this.sonar.auto = state.sonar.auto
    this.sonar.scopeRange = state.sonar.scopeRange
    this.cargo.units = state.cargo
    const extracted = new Set(state.extracted ?? [])
    for (const deposit of this.deposits) {
      deposit.extracted = extracted.has(deposit.id)
    }
    const detonated = new Set(state.detonated ?? [])
    for (const mine of this.mines) {
      mine.detonated = detonated.has(mine.id)
    }
    this.extractSeconds = state.extractSeconds
    this.extractDepositId = state.extractDepositId ?? null
    this.chartMark = state.chartMark
    this.outcome = state.outcome ?? null
  }

  // ==== Simulation ====

  /**
   * Advances the mission by one step.
   * @param seconds The length of the step; Mission.STEP_SECONDS keeps it deterministic.
   */
  step(seconds: number): void {
    if (this.outcome !== null) {
      return
    }
    const timeBefore = this.time
    this.time += seconds
    for (const member of this.crewMembers) {
      this.walk(member, timeBefore, seconds)
    }
    this.aimArm()

    // Steady draws: the panels always on, the thrust, the tanks blowing and the held jobs that run on the boat's power
    const jobs = this.crewMembers.flatMap((member) => {
      const action = this.workingFor(member)
      return action === null
        ? []
        : [
          {
            member: member,
            action: action,
          },
        ]
    })
    const before = this.weights
    const helmStep = this.helm.step(seconds, this.balance, {
      depth: this.body.depth,
      velocityY: this.body.velocityY,
      mass: before.total,
      displacement: before.displacement,
    }, {
      leverRate: this.hydraulics.leverRate,
      canBlow: this.powered,
    })
    // Blowing the tanks takes power, the harder the more; flooding them only opens their vents
    const thrust = this.propellerThrust
    let draw = Math.abs(thrust) * this.balance.thrustDraw + helmStep.blowShare * this.balance.blowDraw
    if (this.powered) {
      draw += this.idleDraw + this.extraLoad
    }
    for (const job of jobs) {
      draw += this.actionDraw(job.action)
    }

    // A computer without authority leaves everything chance decides, and the mission's end, to the host's
    if (this.reactor.step(seconds) && this.authority) {
      this.events.push({
        kind: 'burst',
      })
      this.startFire('engine')
      this.openLeak('engine', this.balance.burstLeakSize)
    }
    if (this.grid.step(seconds, this.reactor.output, draw) && this.authority) {
      this.disconnectBattery()
    }
    // Jobs done by hand go on through a blackout; anything on the boat's power needs the battery
    for (const job of jobs) {
      if (!Mission.needsPower(job.action) || this.grid.live) {
        this.work(job.member, job.action, seconds)
      }
    }

    const weights = this.weights
    const collision = this.body.step(seconds, thrust, weights.total, weights.displacement, this.map, this.balance)
    if (collision !== null && this.authority) {
      if (collision.speed >= this.balance.collisionMinimumSpeed) {
        this.collide(collision)
      } else if (collision.speed >= this.balance.bumpMinimumSpeed) {
        this.events.push({
          kind: 'bump',
          speed: collision.speed,
        })
      }
    }
    if (this.authority) {
      this.checkMines()
    }

    const seam = this.hull.step(seconds, this.body.depth, this.authority ? this.random.next() : 1)
    if (seam !== null && this.authority) {
      const room = this.random.pick(ROOMS_BOW_TO_STERN)
      if (room !== undefined) {
        this.openLeak(room, seam)
      }
    }
    const spreading = this.authority ? this.random : null
    for (const room of this.fireWatch.step(seconds, spreading, this.lowOxygenShare(this.balance.lowOxygenFireGrowth))) {
      this.events.push({
        kind: 'fire',
        room: room,
      })
    }
    this.oxygen.step(seconds, this.fireWatch.totalSize)
    this.hydraulics.step(seconds, helmStep.thrustMoved, helmStep.tonnesMoved)
    this.sonar.step(seconds, this.time, this.powered && this.grid.battery >= this.balance.sonarPingEnergy)
    // Thrown up, the Auto switch pings once the sonar has stood ready a moment, while anyone stands in the control room, as by hand
    if (this.authority && this.sonar.auto && this.sonar.autoDue && this.crewMembers.some((member) => Mission.isIn(member, 'control'))) {
      this.sendPing()
    }
    if (this.authority) {
      this.checkOutcome()
    }
  }

  /** What the panels and gauges that are always on draw per second, together */
  private get idleDraw(): number {
    return this.balance.controlPanelDraw
      + this.balance.alarmPanelDraw
      + this.balance.pilotPanelDraw
      + this.balance.holdFuelGaugeDraw
      + this.balance.damageBoardDraw
      + 4 * this.balance.engineGaugeDraw
  }

  /**
   * Energy per second a held action draws while it works.
   * @param action The action.
   */
  private actionDraw(action: HeldAction): number {
    switch (action.kind) {
      case 'oxygen':
        return this.balance.oxygenDraw
      case 'hydraulics':
        return this.balance.hydraulicPumpDraw
      case 'extract':
        return this.balance.armDraw
      case 'weld':
      case 'burn':
      case 'dump':
      case 'extinguish':
      case 'pump':
        return 0
    }
  }

  /**
   * Whether a held action runs on the boat's power, rather than by hand or, welding, on the welder's own battery.
   * @param action The action.
   */
  private static needsPower(action: HeldAction): boolean {
    switch (action.kind) {
      case 'oxygen':
      case 'hydraulics':
      case 'extract':
        return true
      case 'weld':
      case 'burn':
      case 'dump':
      case 'extinguish':
      case 'pump':
        return false
    }
  }

  /**
   * The share of its normal speed something runs at for how breathless the crew is: all of it above the oxygen's red
   * mark, down to its share with no oxygen left.
   * @param shareAtZero Its share of normal speed with no oxygen left.
   */
  private lowOxygenShare(shareAtZero: number): number {
    return 1 - this.breathlessness * (1 - shareAtZero)
  }

  /**
   * Does one step of a held action's work.
   * @param member The crew member holding it.
   * @param action The action, already checked to be unblocked.
   * @param seconds The length of the step.
   */
  private work(member: CrewMember, action: HeldAction, seconds: number): void {
    switch (action.kind) {
      case 'oxygen':
        this.oxygen.generate(seconds)
        return
      case 'hydraulics':
        this.hydraulics.pump(seconds)
        return
      case 'pump':
        this.pump(member, seconds * this.lowOxygenShare(this.balance.lowOxygenWorkSpeed))
        return
      case 'burn':
        // A crewmate's dump earlier in the step may have let the last unit go
        if (this.cargo.units.methane > 0 && this.reactor.feed(seconds)) {
          this.cargo.remove('methane')
          this.events.push({
            kind: 'burnt',
            member: this.indexOf(member),
          })
        }
        return
      case 'dump':
        this.dump(member, action.resource, seconds)
        return
      case 'weld':
        if (this.hull.weld(action.leakId, seconds * this.lowOxygenShare(this.balance.lowOxygenWorkSpeed))) {
          member.holding = null
          this.events.push({
            kind: 'sealed',
            leakId: action.leakId,
            member: this.indexOf(member),
          })
        }
        return
      case 'extinguish':
        if (this.fireWatch.extinguish(action.fireId, seconds * this.lowOxygenShare(this.balance.lowOxygenWorkSpeed))) {
          member.holding = null
          this.events.push({
            kind: 'extinguished',
            fireId: action.fireId,
            member: this.indexOf(member),
          })
        }
        return
      case 'extract':
        this.extract(member, action.depositId, seconds)
    }
  }

  /**
   * Keeps the arm's one held job on the arm's target: once the deposit being extracted drifts out of reach while
   * another is in reach, the Extract button under the finger stands for that one, so the hold works on it from then on.
   * With none in reach the hold is left alone: the button dies and lets go.
   */
  private aimArm(): void {
    const target = this.armTarget
    if (target === null) {
      return
    }
    for (const member of this.crewMembers) {
      if (member.holding?.kind === 'extract' && member.holding.depositId !== target.id) {
        member.holding = {
          kind: 'extract',
          depositId: target.id,
        }
      }
    }
  }

  /**
   * Walks a crew member on for one step: their feet land, a walk lets go of the job held, and an arrival is told.
   * @param member The crew member.
   * @param timeBefore The mission clock at the start of the step.
   * @param seconds The length of the step.
   */
  private walk(member: CrewMember, timeBefore: number, seconds: number): void {
    const wasWalking = member.walking
    if (wasWalking) {
      this.landFeet(member, timeBefore)
    } else {
      member.footfalls = 0
    }
    member.step(seconds, this.walkSecondsPerRoomFor(member))
    if (member.walking) {
      member.holding = null
    } else if (wasWalking) {
      this.events.push({
        kind: 'arrived',
        room: member.destination,
        member: this.indexOf(member),
      })
    }
  }

  /**
   * Lands a foot on each stride a walk takes during this step: a walk changes step on the mission clock and
   * strides on every other change, so the feet fall at a steady pace, the first one as soon as a walk sets off on a
   * stride.
   * @param member The crew member walking.
   * @param timeBefore The mission clock at the start of the step.
   */
  private landFeet(member: CrewMember, timeBefore: number): void {
    const last = Math.floor(this.time * CrewMember.STEPS_PER_SECOND)
    for (let change = Math.floor(timeBefore * CrewMember.STEPS_PER_SECOND); change <= last; change++) {
      if (change % 2 === 0 && change > member.lastStride) {
        member.lastStride = change
        this.events.push({
          kind: 'footstep',
          foot: member.footfalls % 2 === 0 ? 'left' : 'right',
          member: this.indexOf(member),
        })
        member.footfalls++
      }
    }
  }

  /**
   * Pumps water out of the room a crew member stands in for one step, sounding at the start of each stroke. Lets go
   * once the room is dry with no leak left to refill it, as its water plate then leaves the screen under the
   * player's finger, so water coming back later isn't pumped without a new press.
   * @param member The crew member pumping.
   * @param seconds The length of the step.
   */
  private pump(member: CrewMember, seconds: number): void {
    const room = member.room
    if (room === null) {
      return
    }
    const strokesBefore = Math.ceil(member.pumpSeconds / Mission.PUMP_STROKE_SECONDS)
    member.pumpSeconds += seconds
    if (Math.ceil(member.pumpSeconds / Mission.PUMP_STROKE_SECONDS) > strokesBefore) {
      this.events.push({
        kind: 'pumped',
        member: this.indexOf(member),
      })
    }
    this.hull.pump(room, seconds)
    if (this.hull.water[room] <= 0 && !this.hull.leaks.some((leak) => leak.room === room)) {
      member.holding = null
    }
  }

  /**
   * Works the arm on a deposit for one step, loading it into the hold once it comes free.
   * @param member The crew member holding the arm's button.
   * @param depositId The deposit, already checked to be in reach.
   * @param seconds The length of the step.
   */
  private extract(member: CrewMember, depositId: number, seconds: number): void {
    const deposit = this.deposits.find((candidate) => candidate.id === depositId)
    if (deposit === undefined) {
      return
    }
    if (this.extractDepositId !== depositId) {
      this.extractDepositId = depositId
      this.extractSeconds = 0
    }
    this.extractSeconds += seconds
    if (this.extractSeconds < this.extractTime(deposit.resource)) {
      return
    }
    deposit.extracted = true
    this.cargo.add(deposit.resource)
    this.extractDepositId = null
    this.extractSeconds = 0
    member.holding = null
    this.events.push({
      kind: 'extracted',
      resource: deposit.resource,
      depositId: deposit.id,
      member: this.indexOf(member),
    })
  }

  /**
   * Lets cargo out of the hold for one step, one unit each time the dump's time per unit has passed. Work on a unit
   * carries over between a crew member's presses of the same resource's button.
   * @param member The crew member holding the dump button.
   * @param resource The resource let out, already checked to be aboard.
   * @param seconds The length of the step.
   */
  private dump(member: CrewMember, resource: ResourceKind, seconds: number): void {
    if (member.dumpResource !== resource) {
      member.dumpResource = resource
      member.dumpSeconds = 0
    }
    member.dumpSeconds += seconds
    if (member.dumpSeconds < this.balance.dumpSecondsPerUnit) {
      return
    }
    member.dumpSeconds = 0
    // A crewmate's burn earlier in the step may have taken the last unit
    if (!this.cargo.remove(resource)) {
      return
    }
    this.events.push({
      kind: 'dumped',
      resource: resource,
      member: this.indexOf(member),
    })
  }

  /**
   * Seconds the arm needs to pull a resource free.
   * @param resource The resource.
   */
  extractTime(resource: ResourceKind): number {
    return RESOURCE_BALANCE[resource].extractSeconds * this.balance.extractTimeMultiplier
  }

  /**
   * Applies a hit against rock: hull damage, maybe a leak as large as the hit is hard, maybe a fire, and maybe, the
   * likelier the harder the hit, a disconnected battery.
   * @param collision The hit.
   */
  private collide(collision: Collision): void {
    const room = Mission.roomAt(collision.offset)
    const speed = collision.speed
    this.hull.damage(speed * this.balance.collisionDamagePerSpeed)
    this.events.push({
      kind: 'collision',
      speed: speed,
      room: room,
    })
    if (this.random.chance(speed * this.balance.collisionLeakChancePerSpeed)) {
      this.openLeak(room, speed / this.balance.collisionLeakFullSizeSpeed)
    }
    if (speed >= this.balance.collisionFireSpeed) {
      this.startFire(room)
    }
    if (this.random.chance(Math.min(1, speed * this.balance.collisionDisconnectChancePerSpeed))) {
      this.disconnectBattery()
    }
  }

  /**
   * Sets off every mine the hull has touched.
   */
  private checkMines(): void {
    const reachX = SubmarineBody.HALF_LENGTH + this.balance.mineRadius
    const reachY = SubmarineBody.HALF_HEIGHT + this.balance.mineRadius
    for (const mine of this.mines) {
      if (mine.detonated) {
        continue
      }
      const dx = mine.x - this.body.x
      const dy = mine.y - this.body.y
      if ((dx / reachX) ** 2 + (dy / reachY) ** 2 > 1) {
        continue
      }
      mine.detonated = true
      this.mineBlast(Mission.roomAt(Math.max(-SubmarineBody.HALF_LENGTH, Math.min(SubmarineBody.HALF_LENGTH, dx))))
      // The blast shoves the boat away from the mine
      const distance = Math.hypot(dx, dy) || 1
      this.body.velocityX -= (dx / distance) * this.balance.mineShoveSpeed
      this.body.velocityY -= (dy / distance) * this.balance.mineShoveSpeed
    }
  }

  /**
   * Applies a mine's blast against one room: hull damage, leaks (each the largest breach), a fire, and maybe a
   * disconnected battery.
   * @param room The room nearest the mine.
   */
  mineBlast(room: RoomId): void {
    this.hull.damage(this.balance.mineHullDamage)
    this.events.push({
      kind: 'mine',
      room: room,
    })
    for (let i = 0; i < Math.round(this.balance.mineLeaks); i++) {
      this.openLeak(room, 1)
    }
    this.startFire(room)
    if (this.random.chance(Math.min(1, this.balance.mineDisconnectChance))) {
      this.disconnectBattery()
    }
  }

  /**
   * Ends the mission once the boat is lost or has reached its destination.
   */
  private checkOutcome(): void {
    let outcome: MissionOutcome | null = null
    if (this.hull.strength <= 0) {
      outcome = Mission.loss('hull')
    } else if (this.hull.flood >= 100) {
      outcome = Mission.loss('flooded')
    } else if (this.oxygen.level <= 0) {
      outcome = Mission.loss('oxygen')
    } else if (this.reactor.fuel <= 0 && this.grid.battery <= 0 && this.cargo.units.methane <= 0) {
      outcome = Mission.loss('stranded')
    } else if (MissionMap.contains(this.body, this.map.destination)) {
      outcome = {
        kind: 'docked',
        money: this.cargo.value,
      }
    }
    if (outcome !== null) {
      this.end(outcome)
    }
  }

  /**
   * Ends the mission with an outcome and reports it; a mission already over keeps its outcome.
   * @param outcome How it ended.
   */
  end(outcome: MissionOutcome): void {
    if (this.outcome !== null) {
      return
    }
    this.outcome = outcome
    for (const member of this.crewMembers) {
      member.holding = null
    }
    this.events.push({
      kind: 'ended',
      outcome: outcome,
    })
  }

  /**
   * Opens the battery's breaker, cutting every system off until someone in the engine room matches its wires, and
   * reports it. Does nothing while it is already open.
   */
  disconnectBattery(): void {
    if (this.grid.disconnectSeed !== null) {
      return
    }
    this.grid.disconnect(this.random.integer(1, 1_000_000))
    this.events.push({
      kind: 'disconnected',
    })
  }

  /**
   * Opens a leak and reports it.
   * @param room Where the water comes in.
   * @param size How wide the breach is, where 1 is the largest; the largest unless told.
   */
  openLeak(room: RoomId, size = 1): void {
    this.hull.openLeak(room, size)
    this.events.push({
      kind: 'leak',
      room: room,
    })
  }

  /**
   * Starts or feeds a fire and reports it.
   * @param room Where it burns.
   */
  startFire(room: RoomId): void {
    this.fireWatch.ignite(room)
    this.events.push({
      kind: 'fire',
      room: room,
    })
  }

  /**
   * Whether a crew member stands in a room.
   * @param member The crew member.
   * @param room The room an action belongs to.
   */
  private static isIn(member: CrewMember, room: RoomId): boolean {
    return member.room === room
  }

  /**
   * Why an action can't be done from where a crew member is, or null when they are in its room.
   * @param member The crew member.
   * @param room The room the action belongs to.
   */
  private static roomBlocker(member: CrewMember, room: RoomId): string | null {
    return member.room === room ? null : `Only from ${ROOM_IN_SENTENCE[room]}`
  }

  /** Why a system on the boat's power can't run, or null when it has power */
  private get powerBlocker(): string | null {
    if (this.grid.disconnectSeed !== null) {
      return 'No power: the battery is disconnected'
    }
    return this.grid.live ? null : 'No power: the battery is flat'
  }

  /**
   * Why a tool job can't start, or null when the tool is in a crew member's hand.
   * @param member The crew member.
   * @param tool The tool the job needs.
   */
  private static toolBlocker(member: CrewMember, tool: ToolId): string | null {
    return member.tools.includes(tool) ? null : `No ${tool} in hand`
  }

  /**
   * An emergency that isn't tied to one leak or fire.
   * @param kind The kind of trouble.
   * @param severity How bad it is.
   * @param room Where it is dealt with.
   * @param message What the status panel says.
   */
  private emergency(kind: EmergencyKind, severity: EmergencySeverity, room: RoomId, message: string): Emergency {
    return {
      kind: kind,
      severity: severity,
      room: room,
      message: message,
    }
  }

  /**
   * Distance from the boat's centre to a point.
   * @param point The point.
   * @param point.x Metres from the left edge.
   * @param point.y Metres below the surface.
   */
  private distanceTo(point: {x: number,
    y: number}): number {
    return Math.hypot(point.x - this.body.x, point.y - this.body.y)
  }

  /**
   * The room at a point along the hull.
   * @param offset Metres from the boat's centre, positive towards the bow.
   */
  static roomAt(offset: number): RoomId {
    const share = (SubmarineBody.HALF_LENGTH - offset) / (SubmarineBody.HALF_LENGTH * 2)
    const index = Math.min(ROOMS_BOW_TO_STERN.length - 1, Math.max(0, Math.floor(share * ROOMS_BOW_TO_STERN.length)))
    return ROOMS_BOW_TO_STERN[index] ?? 'control'
  }

  /**
   * A lost mission's outcome.
   * @param cause Why it was lost.
   */
  private static loss(cause: LossCause): MissionOutcome {
    return {
      kind: 'lost',
      cause: cause,
    }
  }
}
