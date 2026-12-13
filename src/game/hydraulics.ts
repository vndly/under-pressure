/**
 * The hydraulic pressure that moves what the helm's telegraphs order: the thrust and the water in the tanks.
 */
import type {Balance} from '@/game/balance'

/**
 * Hydraulic pressure. Moving the thrust and the tanks' water uses it up and it leaks away on its own; the pump in the maintenance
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

  /** How fast the thrust and the tanks can follow the helm's orders, from 0 (frozen) to 1 (full speed) */
  get leverRate(): number {
    if (this.pressure <= 0) {
      return 0
    }
    return this.pressure < this.balance.hydraulicsSlowBelow ? this.balance.slowLeverFactor : 1
  }

  /**
   * Loses pressure for one step.
   * @param seconds The length of the step.
   * @param thrustMoved Whether the thrust moved during the step.
   * @param tonnesMoved The water the ballast tanks took in or let out during the step.
   */
  step(seconds: number, thrustMoved: boolean, tonnesMoved: number): void {
    const loss = (this.balance.hydraulicsLeakPerSecond + (thrustMoved ? this.balance.hydraulicsSteeringDrain : 0)) * seconds
      + tonnesMoved * this.balance.hydraulicsDrainPerTonne
    this.pressure = Math.max(0, this.pressure - loss)
  }

  /**
   * Runs the pump for one step.
   * @param seconds The length of the step.
   */
  pump(seconds: number): void {
    this.pressure = Math.min(this.balance.hydraulicsCapacity, this.pressure + this.balance.hydraulicsPumpPerSecond * seconds)
  }
}
