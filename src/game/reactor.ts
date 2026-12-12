/**
 * The reactor: its power setting, the fuel it burns and the steam pressure it builds.
 */
import type {Balance} from '@/game/balance'

/**
 * Turns fuel into energy at the power valve's setting. Power builds steam pressure, which the crew vents
 * by hand; if it reaches the pressure limit a pipe bursts and the reactor shuts down for a while.
 */
export class Reactor {
  power: number // the power valve's setting, from 0 to 1
  fuel: number // fuel left in the tanks
  pressure: number // steam pressure in bar, from 0 to the pressure limit
  shutdownSeconds = 0 // seconds left before the reactor restarts after a burst
  burnSeconds = 0 // seconds spent feeding the current unit of methane
  private readonly balance: Balance // the mission's balance values

  /**
   * Starts at the mission's starting power, fuel and pressure.
   * @param balance The mission's balance values.
   */
  constructor(balance: Balance) {
    this.balance = balance
    this.power = balance.startPower
    this.fuel = balance.fuelStart
    this.pressure = balance.pressureStart
  }

  /** Whether the reactor is producing energy */
  get running(): boolean {
    return this.shutdownSeconds <= 0 && this.fuel > 0 && this.power > 0
  }

  /** Energy per second the reactor produces now */
  get output(): number {
    return this.running ? this.power * this.balance.reactorMaxOutput : 0
  }

  /**
   * Turns the power valve; clockwise raises the power.
   * @param radians The turn, positive clockwise.
   */
  turnPowerValve(radians: number): void {
    const change = (radians / (Math.PI * 2)) * this.balance.powerPerValveTurn
    this.power = Math.min(1, Math.max(0, this.power + change))
  }

  /**
   * Turns the vent valve, releasing steam pressure whichever way it turns. Returns the pressure released, which is
   * less than the turn's worth once the pressure runs out.
   * @param radians The turn.
   */
  vent(radians: number): number {
    const released = Math.min(this.pressure, (Math.abs(radians) / (Math.PI * 2)) * this.balance.ventPerTurn)
    this.pressure -= released
    return released
  }

  /**
   * Burns fuel and builds pressure for one step. Returns true when a pipe burst this step.
   * @param seconds The length of the step.
   */
  step(seconds: number): boolean {
    if (this.shutdownSeconds > 0) {
      this.shutdownSeconds = Math.max(0, this.shutdownSeconds - seconds)
    }
    const running = this.running
    if (running) {
      this.fuel = Math.max(0, this.fuel - this.balance.fuelPerSecondAtFullPower * this.power * seconds)
    }
    const rise = running ? this.balance.pressureRiseAtFullPower * this.power * this.power : 0
    this.pressure = Math.max(0, this.pressure + (rise - this.balance.pressureBleedPerSecond) * seconds)
    if (this.pressure < this.balance.pressureLimit) {
      return false
    }
    this.pressure = this.balance.pressureAfterBurst
    this.shutdownSeconds = this.balance.scramSeconds
    return true
  }

  /**
   * Feeds methane into the reactor for one step. Returns true when a whole unit has burnt,
   * which the caller takes out of the hold.
   * @param seconds The length of the step.
   */
  feed(seconds: number): boolean {
    this.burnSeconds += seconds
    if (this.burnSeconds < this.balance.burnSecondsPerUnit) {
      return false
    }
    this.burnSeconds = 0
    this.fuel = Math.min(this.balance.fuelCapacity, this.fuel + this.balance.fuelPerMethane)
    return true
  }
}
