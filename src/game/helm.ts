/**
 * The helm's two order telegraphs: thrust (Full astern, Reverse, Stop, Forward, Full ahead) and ballast (Full dive, Dive,
 * Level, Rise, Full rise), and the automatic trim that moves water in and out of the ballast tanks to carry out the ballast telegraph's order.
 */
import type {Balance} from '@/game/balance'

/** The thrust telegraph's orders, left to right across its face */
export const THRUST_NOTCHES = [
  'fullAstern',
  'astern',
  'stop',
  'ahead',
  'full',
] as const

/** An order of the thrust telegraph */
export type ThrustNotch = (typeof THRUST_NOTCHES)[number]

/** The ballast telegraph's orders, bottom to top down its face: turned down it dives, turned up it rises */
export const BALLAST_ORDERS = [
  'fullDive',
  'dive',
  'level',
  'rise',
  'fullRise',
] as const

/** An order of the ballast telegraph, which the trim carries out */
export type BallastOrder = (typeof BALLAST_ORDERS)[number]

/** Each order's name, engraved on its segment of the telegraph: both ends of a telegraph read Full */
export const NOTCH_NAMES: Record<ThrustNotch | BallastOrder, string> = {
  fullAstern: 'Full',
  astern: 'Reverse',
  stop: 'Stop',
  ahead: 'Forward',
  full: 'Full',
  fullDive: 'Full',
  dive: 'Dive',
  level: 'Level',
  rise: 'Rise',
  fullRise: 'Full',
}

/** Each order's name as assistive technology reads it, telling apart the two ends that both read Full */
export const NOTCH_SPOKEN_NAMES: Record<ThrustNotch | BallastOrder, string> = {
  fullAstern: 'Full astern',
  astern: 'Reverse',
  stop: 'Stop',
  ahead: 'Forward',
  full: 'Full ahead',
  fullDive: 'Full dive',
  dive: 'Dive',
  level: 'Level',
  rise: 'Rise',
  fullRise: 'Full rise',
}

/** The boat as the trim sees it at the start of a step */
export interface TrimView {
  depth: number // metres below the surface
  velocityY: number // m/s, positive diving
  mass: number // the boat's total weight, in tonnes
  displacement: number // the weight of the water the hull displaces, in tonnes
}

/** What the hydraulics and the power let the helm do this step */
export interface HelmDrive {
  leverRate: number // how fast the hydraulics move the thrust and the tanks, from 0 (frozen) to 1 (full speed)
  canBlow: boolean // whether the tanks may be blown: it takes power, flooding them doesn't
}

/** What the helm did in one step */
export interface HelmStep {
  thrustMoved: boolean // whether the thrust moved towards its notch
  tonnesMoved: number // water the tanks took in or let out
  blowShare: number // how hard the tanks were blown, from 0 to 1 (full speed)
}

/**
 * The telegraphs the pilot sets, the thrust the hydraulics have actually moved to, and the water in the tanks. They stay
 * where they are set, so the boat keeps its course and its depth while the pilot is elsewhere. On Dive or Rise the trim
 * dives or climbs the boat at a steady rate, faster at either Full; on Level it stops the boat, then holds the depth it has come to rest at,
 * making up for every change of weight as far as the tanks, the hydraulics and the power let it.
 */
export class Helm {
  thrustNotch: ThrustNotch = 'stop' // where the thrust telegraph is set
  ballastOrder: BallastOrder = 'level' // where the ballast telegraph is set
  actualThrust = 0 // where the hydraulics have got the thrust to, from -1 (full astern) to 1 (full ahead)
  actualBallast: number // how full the tanks really are, from 0 (empty) to 1 (full)
  heldDepth: number | null = null // the depth Level holds, once the boat has come to rest; null until it has

  /**
   * Starts on Stop and Level, with the tanks at a fill.
   * @param ballast How full the tanks are, from 0 to 1.
   */
  constructor(ballast: number) {
    this.actualBallast = ballast
  }

  /**
   * Sets the thrust telegraph.
   * @param notch The notch.
   */
  setThrust(notch: ThrustNotch): void {
    this.thrustNotch = notch
  }

  /**
   * Sets the ballast telegraph. A new order lets go of the depth Level held.
   * @param order The notch.
   */
  setBallast(order: BallastOrder): void {
    if (order !== this.ballastOrder) {
      this.heldDepth = null
    }
    this.ballastOrder = order
  }

  /**
   * The thrust the telegraph's order asks for, from -1 (full astern) to 1 (full ahead).
   * @param balance The mission's balance values.
   */
  thrustFor(balance: Balance): number {
    switch (this.thrustNotch) {
      case 'fullAstern':
        return -1
      case 'astern':
        return -balance.halfThrust
      case 'ahead':
        return balance.halfThrust
      case 'full':
        return 1
      default:
        return 0
    }
  }

  /**
   * Moves the thrust towards its notch and the tanks towards the fill the trim wants, for one step.
   * @param seconds The length of the step.
   * @param balance The mission's balance values.
   * @param boat The boat as it is at the start of the step.
   * @param drive What the hydraulics and the power allow.
   */
  step(seconds: number, balance: Balance, boat: TrimView, drive: HelmDrive): HelmStep {
    const thrustBefore = this.actualThrust
    this.actualThrust = Helm.approach(this.actualThrust, this.thrustFor(balance), balance.leverSpeed * drive.leverRate * seconds)

    const capacity = balance.ballastCapacity
    const water = this.actualBallast * capacity
    const wanted = water + this.wantedChange(balance, boat)
    let reachable = Math.min(capacity, Math.max(0, wanted))
    if (!drive.canBlow) {
      reachable = Math.max(reachable, water)
    }
    if (drive.leverRate <= 0) {
      reachable = water
    }
    const fullSpeed = balance.ballastFillPerSecond * capacity * seconds
    const moved = Helm.approach(water, reachable, fullSpeed * drive.leverRate) - water
    this.actualBallast = (water + moved) / capacity
    return {
      thrustMoved: this.actualThrust !== thrustBefore,
      tonnesMoved: Math.abs(moved),
      blowShare: moved < 0 ? -moved / fullSpeed : 0,
    }
  }

  /**
   * The water, in tonnes, the trim wants in the tanks beyond what they hold now: enough to bring the boat's vertical
   * speed to the order within the trim's stopping time, against the drag. Positive floods, negative blows.
   * @param balance The mission's balance values.
   * @param boat The boat.
   */
  private wantedChange(balance: Balance, boat: TrimView): number {
    const target = this.targetSpeed(balance, boat)
    const acceleration = (target - boat.velocityY) / balance.trimStoppingSeconds
    // The boat's weight pulls it no harder than its top vertical speed allows, so the trim asks for no more
    const pullLimit = balance.maxVerticalSpeed * balance.verticalDrag
    const pull = Math.max(-pullLimit, Math.min(pullLimit, acceleration + balance.verticalDrag * boat.velocityY))
    const imbalance = (pull * boat.mass) / balance.sinkAcceleration
    return imbalance - (boat.mass - boat.displacement)
  }

  /**
   * The vertical speed the ballast telegraph's order asks for, positive diving. On Level the boat is stopped first; once it
   * has come to rest, that depth is held, the boat sent back to it whenever it strays.
   * @param balance The mission's balance values.
   * @param boat The boat.
   */
  private targetSpeed(balance: Balance, boat: TrimView): number {
    switch (this.ballastOrder) {
      case 'fullDive':
        return balance.fullDiveRate
      case 'dive':
        return balance.diveRate
      case 'rise':
        return -balance.diveRate
      case 'fullRise':
        return -balance.fullDiveRate
      default:
        if (this.heldDepth === null && Math.abs(boat.velocityY) < balance.trimSettleSpeed) {
          this.heldDepth = boat.depth
        }
        if (this.heldDepth === null) {
          return 0
        }
        return Math.max(-balance.diveRate, Math.min(balance.diveRate, (this.heldDepth - boat.depth) * balance.trimHoldPerMetre))
    }
  }

  /**
   * Moves a value towards a target by at most a given amount.
   * @param value Where it is.
   * @param target Where it should get to.
   * @param reach The most it may move.
   */
  private static approach(value: number, target: number, reach: number): number {
    if (Math.abs(target - value) <= reach) {
      return target
    }
    return value + Math.sign(target - value) * reach
  }
}
