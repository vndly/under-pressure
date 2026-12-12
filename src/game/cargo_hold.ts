/**
 * The cargo hold: what the arm has brought aboard, what it weighs and what it will sell for.
 */
import {RESOURCE_BALANCE} from '@/game/balance'
import {RESOURCES, type ResourceKind} from '@/game/catalog'

/**
 * Counts the units of each resource aboard. Cargo adds weight, which sinks the boat unless its ballast makes up for it.
 */
export class CargoHold {
  units: Record<ResourceKind, number> = {
    methane: 0,
    nickel: 0,
    cobalt: 0,
    gold: 0,
    platinum: 0,
  } // units of each resource aboard
  readonly priceFactor: number // multiplies every resource's price, which grows with the crew's size

  /**
   * Makes an empty hold.
   * @param priceFactor Multiplies every resource's price at the destination.
   */
  constructor(priceFactor: number) {
    this.priceFactor = priceFactor
  }

  /** Tonnes of cargo aboard */
  get mass(): number {
    return RESOURCES.reduce((sum, resource) => sum + this.massOf(resource), 0)
  }

  /** Tonnes of each resource aboard */
  get masses(): Record<ResourceKind, number> {
    return {
      methane: this.massOf('methane'),
      nickel: this.massOf('nickel'),
      cobalt: this.massOf('cobalt'),
      gold: this.massOf('gold'),
      platinum: this.massOf('platinum'),
    }
  }

  /** What the cargo sells for at the destination */
  get value(): number {
    return RESOURCES.reduce((sum, resource) => sum + this.worthOf(resource), 0)
  }

  /**
   * What the units of one resource aboard sell for at the destination.
   * @param resource The resource.
   */
  worthOf(resource: ResourceKind): number {
    return this.units[resource] * RESOURCE_BALANCE[resource].value * this.priceFactor
  }

  /**
   * Whether one more unit fits under a weight limit.
   * @param resource The resource to load.
   * @param capacity The most tonnes the hold carries.
   */
  fits(resource: ResourceKind, capacity: number): boolean {
    return this.mass + RESOURCE_BALANCE[resource].mass <= capacity
  }

  /**
   * Tonnes of one resource aboard.
   * @param resource The resource.
   */
  massOf(resource: ResourceKind): number {
    return this.units[resource] * RESOURCE_BALANCE[resource].mass
  }

  /**
   * Loads one unit.
   * @param resource The resource loaded.
   */
  add(resource: ResourceKind): void {
    this.units[resource] += 1
  }

  /**
   * Unloads one unit. Returns false when there was none.
   * @param resource The resource taken out.
   */
  remove(resource: ResourceKind): boolean {
    if (this.units[resource] <= 0) {
      return false
    }
    this.units[resource] -= 1
    return true
  }
}
