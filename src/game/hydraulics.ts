/**
 * The hydraulic pressure that moves the helm's levers.
 */
import type {Balance} from '@/game/balance'

/**
 * Hydraulic pressure. Steering uses it up and it leaks away on its own; the pump in the maintenance
 * room refills it. Low pressure slows the helm, and none freezes it.
 */
export class Hydraulics {
  pressure: number // in bar, from 0 to the hydraulic capacity
  private readonly balance: Balance // the mission's balance values

  /**
   * Starts at full pressure.
   * @param balance The mission's balance values.
   */
  constructor(balance: Balance) {
    this.balance = balance
    this.pressure = balance.hydraulicsCapacity
  }

  /** How fast the helm's levers can move, from 0 (frozen) to 1 (full speed) */
  get leverRate(): number {
    if (this.pressure <= 0) {
      return 0
    }
    return this.pressure < this.balance.hydraulicsSlowBelow ? this.balance.slowLeverFactor : 1
  }

  /**
   * Loses pressure for one step.
   * @param seconds The length of the step.
   * @param steering Whether a helm lever moved during the step.
   */
  step(seconds: number, steering: boolean): void {
    const loss = this.balance.hydraulicsLeakPerSecond + (steering ? this.balance.hydraulicsSteeringDrain : 0)
    this.pressure = Math.max(0, this.pressure - loss * seconds)
  }

  /**
   * Runs the pump for one step.
   * @param seconds The length of the step.
   */
  pump(seconds: number): void {
    this.pressure = Math.min(this.balance.hydraulicsCapacity, this.pressure + this.balance.hydraulicsPumpPerSecond * seconds)
  }
}
