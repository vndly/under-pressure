/**
 * A mission's whole state as plain data, so the host's computer can hand it to the rest of the crew. Lists and fields
 * that may be empty or missing are optional: the database the crew shares drops empty lists, empty records and nulls.
 */
import type {ResourceKind, RoomId, ToolId} from '@/game/catalog'
import type {ControlId, ControlTouch} from '@/game/crew_input'
import type {HeldAction, MissionOutcome} from '@/game/mission'
import type {Point} from '@/game/mission_map'
import type {Fire} from '@/game/fire_watch'
import type {BallastOrder, ThrustNotch} from '@/game/helm'
import type {TrippedBreaker} from '@/game/breaker_box'
import type {Leak} from '@/game/hull'
import type {Ping, SonarReturn} from '@/game/sonar'

/** One crew member's state */
export interface CrewMemberSnapshot {
  position: number // the index of a room from the bow, fractional while walking
  destination: RoomId // the room they are in or walking to
  legRooms: number // rooms the walk under way spans
  tools?: ToolId[] // tools in hand
  holding?: HeldAction | null // the job held down
  pumpSeconds: number // how long their pump has run since it was last pressed
  dumpSeconds: number // time spent on the current unit of cargo let out
  dumpResource?: ResourceKind | null // the resource being let out
  footfalls: number // feet landed on the walk under way
  lastStride: number // the change of step the last foot landed on
}

/** A mission's whole state */
export interface MissionSnapshot {
  time: number // seconds since the mission started
  random: number // the random sequence's state
  crew: CrewMemberSnapshot[] // every crew member, in order
  touches?: Partial<Record<ControlId, ControlTouch>> // whose hand last worked each lever, wheel and switch
  grid: {
    battery: number,
    blackout: boolean,
    load: number,
    wasted: number,
    overloadSeconds: number,
  }
  tripped?: TrippedBreaker[] // tripped breakers, in the order they tripped
  reactor: {
    power: number,
    fuel: number,
    pressure: number,
    shutdownSeconds: number,
    burnSeconds: number,
  }
  oxygen: number // the air left
  hydraulics: number // the helm's hydraulic pressure
  helm: {
    thrustNotch: ThrustNotch,
    ballastOrder: BallastOrder,
    actualThrust: number,
    actualBallast: number,
    heldDepth?: number | null, // missing while Level holds no depth yet
    trimShort: boolean,
  }
  body: {
    x: number,
    y: number,
    velocityX: number,
    velocityY: number,
  }
  hull: {
    strength: number,
    water: Record<RoomId, number>,
    leaks?: Leak[],
    nextLeakId: number,
  }
  fireWatch: {
    fires?: Fire[],
    smoke: Record<RoomId, number>,
    nextFireId: number,
  }
  sonar: {
    cooldown: number,
    burstSeconds: number,
    lastPing?: Ping | null,
    pingCount: number,
    returns?: SonarReturn[],
    auto: boolean,
    scopeRange: number, // the range switch's stop, in metres
  }
  cargo: Record<ResourceKind, number> // units of each resource in the hold
  extracted?: number[] // the deposits the arm has taken, by id
  detonated?: number[] // the mines gone off, by id
  extractSeconds: number // work done on the deposit the arm is on
  extractDepositId?: number | null // the deposit the arm is on
  chartMark: Point // the crew's pencil mark on the chart
  outcome?: MissionOutcome | null // how the mission ended, once it has
}
