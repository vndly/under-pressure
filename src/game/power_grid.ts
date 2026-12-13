/**
 * The battery and the load on it: what the reactor charges, what the systems draw,
 * and when too much is drawn at once.
 */
import type {Balance} from '@/game/balance'

/**
 * Stores the reactor's energy and pays for every system's draw. An empty battery blacks out every
 * system until it recharges a little; a load above the breaker limit for too long trips the battery's
 * breaker, which disconnects the battery from every system, still charging, until the crew reconnects it.
 */
export class PowerGrid {
  battery: number // stored energy, from 0 to the battery capacity
  blackout = false // true from the moment the battery runs flat until it recharges past the restart level
  load = 0 // energy per second drawn during the last step
  wasted = 0 // energy per second the full battery could not store during the last step
  overloadSeconds = 0 // how long the load has stayed above the breaker limit
  disconnectSeed: number | null = null // the seed of the wire puzzle that reconnects the battery while its breaker is open, null while connected
  private readonly balance: Balance // the mission's balance values

  /**
   * Starts with the battery charged to its starting level.
   * @param balance The mission's balance values.
   */
  constructor(balance: Balance) {
    this.balance = balance
    this.battery = balance.batteryStart
  }

  /** Whether systems can run: the battery isn't blacked out and its breaker is closed */
  get live(): boolean {
    return !this.blackout && this.disconnectSeed === null
  }

  /** Whether the emergency lamps light the rooms: the battery is low but not flat, and connected */
  get emergencyLit(): boolean {
    return this.live && this.battery < this.balance.batteryWarning
  }

  /** Whether the last step's load came near enough to the breaker limit to dip the lights; never while the systems have no power, as nothing draws */
  get nearOverload(): boolean {
    return this.live && this.load >= this.balance.brownoutLoad
  }

  /**
   * Opens the battery's breaker, cutting every system off until the wire puzzle is solved.
   * Returns false, changing nothing, when it is already open.
   * @param seed The seed of the wire puzzle that reconnects it.
   */
  disconnect(seed: number): boolean {
    if (this.disconnectSeed !== null) {
      return false
    }
    this.disconnectSeed = seed
    this.load = 0
    this.overloadSeconds = 0
    return true
  }

  /**
   * Closes the battery's breaker again.
   */
  reconnect(): void {
    this.disconnectSeed = null
  }

  /**
   * Charges the battery, pays for this step's steady draw and checks the load against the breaker limit.
   * While the battery is disconnected it only charges. Returns true when the load has stayed above the limit
   * long enough to trip the breaker.
   * @param seconds The length of the step.
   * @param generation Energy per second the reactor produces.
   * @param draw Energy per second the running systems draw, paid from the battery now.
   */
  step(seconds: number, generation: number, draw: number): boolean {
    const charged = this.battery + generation * seconds
    this.wasted = Math.max(0, charged - this.balance.batteryCapacity) / seconds
    this.battery = Math.min(this.balance.batteryCapacity, charged)
    if (this.blackout && this.battery >= this.balance.blackoutRecovery) {
      this.blackout = false
    }
    if (!this.live) {
      this.load = 0
      this.overloadSeconds = 0
      return false
    }

    const cost = draw * seconds
    if (cost > this.battery) {
      this.battery = 0
      this.blackout = true
      this.load = 0
      this.overloadSeconds = 0
      return false
    }
    this.battery -= cost
    this.load = draw

    if (this.load <= this.balance.breakerLoadLimit) {
      this.overloadSeconds = 0
      return false
    }
    this.overloadSeconds += seconds
    if (this.overloadSeconds < this.balance.overloadGraceSeconds) {
      return false
    }
    this.overloadSeconds = 0
    return true
  }

  /**
   * Pays for a burst of energy at once, such as a sonar ping, which never counts towards the load.
   * Returns false, paying nothing, when the systems have no power or the battery holds too little.
   * @param energy The energy the burst needs.
   */
  spend(energy: number): boolean {
    if (!this.live || this.battery < energy) {
      return false
    }
    this.battery -= energy
    return true
  }
}
