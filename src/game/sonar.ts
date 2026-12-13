/**
 * The active sonar: pings, and the returns they leave on the scope.
 */
import type {Balance} from '@/game/balance'
import type {ResourceKind} from '@/game/catalog'
import type {Area, DepositLayout, Point} from '@/game/mission_map'

/** Where and when an echo lights up */
interface Echo extends Point {
  appearsAt: number // mission time at which the ping's ring reaches it and it lights up
}

/** A mine's echo */
export interface MineReturn extends Echo {
  kind: 'mine' // a mine echoed
}

/** A deposit's echo, which tells what the deposit is */
export interface DepositReturn extends Echo {
  kind: 'deposit' // a deposit echoed
  resource: ResourceKind // what the deposit is
}

/** The dock's echo: its whole area, from its top left corner */
export interface DockReturn extends Echo {
  kind: 'dock' // the dock echoed
  width: number // metres across
  height: number // metres down
}

/** One echo on the scope; the seabed itself shows from the ping's ring, not as echoes */
export type SonarReturn = MineReturn | DepositReturn | DockReturn

/** Where and when the last ping went out */
export interface Ping extends Point {
  time: number // mission time it went out
  number: number // how many pings the sonar has sent, this one included
}

/**
 * Sends pings that light up the seabed, mines, deposits and the dock in range for a few seconds.
 * Each ping costs a burst of energy and the sonar needs a moment before the next. Its Auto switch has it ping again
 * once it has stood ready a moment, and its range switch sets how far round the boat the scope shows.
 */
export class Sonar {
  cooldown = 0 // seconds before the sonar can ping again
  readySeconds: number // seconds the sonar has stood ready, with power and charge for a ping, since it last couldn't
  lastPing: Ping | null = null // the latest ping, for drawing its ring
  pingCount = 0 // pings sent this mission
  returns: SonarReturn[] = [] // echoes still glowing or about to light up
  auto = false // the Auto switch: thrown up, the sonar pings again once it has stood ready a moment
  scopeRange: number // the range switch: metres from the boat to the scope's rim
  private readonly balance: Balance // the mission's balance values

  /**
   * Starts ready to ping, its ping button's ring already full.
   * @param balance The mission's balance values.
   */
  constructor(balance: Balance) {
    this.balance = balance
    this.readySeconds = balance.sonarAutoHoldSeconds
    this.scopeRange = balance.sonarScopeStart
  }

  /** Whether a ping can go out now */
  get ready(): boolean {
    return this.cooldown <= 0
  }

  /** Whether the Auto switch may ping: the sonar has stood ready long enough for its ping button's ring to show full */
  get autoDue(): boolean {
    return this.ready && this.readySeconds >= this.balance.sonarAutoHoldSeconds
  }

  /**
   * Sends a ping from a point: every mine and deposit in range, and the dock, echo once the ring reaches them.
   * The caller has paid for it.
   * @param time The mission time.
   * @param origin Where the boat is.
   * @param mines Mines still in the water.
   * @param deposits Deposits still on the seabed.
   * @param dock Where the boat must arrive; it echoes once the ring reaches its nearest edge.
   */
  ping(time: number, origin: Point, mines: readonly Point[], deposits: readonly DepositLayout[], dock: Area): void {
    this.cooldown = this.balance.sonarCooldown
    this.readySeconds = 0
    this.pingCount++
    this.lastPing = {
      x: origin.x,
      y: origin.y,
      time: time,
      number: this.pingCount,
    }
    /**
     * When the ring reaches a point in range, or null when the point is out of range.
     * @param point The point.
     */
    const reached = (point: Point): number | null => {
      const distance = Math.hypot(point.x - origin.x, point.y - origin.y)
      return distance <= this.balance.sonarRange ? time + distance / this.balance.sonarRingSpeed : null
    }
    const echoes: SonarReturn[] = []
    for (const mine of mines) {
      const appearsAt = reached(mine)
      if (appearsAt !== null) {
        echoes.push({
          kind: 'mine',
          x: mine.x,
          y: mine.y,
          appearsAt: appearsAt,
        })
      }
    }
    for (const deposit of deposits) {
      const appearsAt = reached(deposit)
      if (appearsAt !== null) {
        echoes.push({
          kind: 'deposit',
          resource: deposit.resource,
          x: deposit.x,
          y: deposit.y,
          appearsAt: appearsAt,
        })
      }
    }
    const dockAppearsAt = reached({
      x: Math.max(dock.x, Math.min(dock.x + dock.width, origin.x)),
      y: Math.max(dock.y, Math.min(dock.y + dock.height, origin.y)),
    })
    if (dockAppearsAt !== null) {
      echoes.push({
        kind: 'dock',
        x: dock.x,
        y: dock.y,
        width: dock.width,
        height: dock.height,
        appearsAt: dockAppearsAt,
      })
    }
    this.returns = [
      ...this.returns,
      ...echoes,
    ]
  }

  /**
   * Counts down the cooldown, counts up the time stood ready once the cooldown is over, and drops faded returns.
   * The time stood ready starts over while a ping couldn't go out, as the ping button's ring is dark then.
   * @param seconds The length of the step.
   * @param time The mission time after the step.
   * @param canFire Whether the sonar has power and the battery can pay for a ping.
   */
  step(seconds: number, time: number, canFire: boolean): void {
    if (!canFire) {
      this.readySeconds = 0
    } else if (this.ready) {
      this.readySeconds += seconds
    }
    this.cooldown = Math.max(0, this.cooldown - seconds)
    if (this.returns.length > 0) {
      this.returns = this.returns.filter((echo) => time - echo.appearsAt < this.balance.sonarFadeSeconds)
    }
  }
}
