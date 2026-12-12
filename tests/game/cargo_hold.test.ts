import {describe, it, expect} from 'vitest'
import {RESOURCE_BALANCE} from '@/game/balance'
import {CargoHold} from '@/game/cargo_hold'

describe('CargoHold', () => {
  it('should add up the mass and value of what is aboard', () => {
    const cargo = new CargoHold(1)

    cargo.add('gold')
    cargo.add('methane')

    expect(cargo.mass).toBe(RESOURCE_BALANCE.gold.mass + RESOURCE_BALANCE.methane.mass)
    expect(cargo.value).toBe(RESOURCE_BALANCE.gold.value + RESOURCE_BALANCE.methane.value)
  })

  it('should sell each resource for its price times the price factor', () => {
    const cargo = new CargoHold(3)

    cargo.add('gold')
    cargo.add('gold')
    cargo.add('platinum')

    expect(cargo.worthOf('gold')).toBe(2 * RESOURCE_BALANCE.gold.value * 3)
    expect(cargo.worthOf('methane')).toBe(0)
    expect(cargo.value).toBe((2 * RESOURCE_BALANCE.gold.value + RESOURCE_BALANCE.platinum.value) * 3)
  })

  it('should give the weight of each resource aboard', () => {
    const cargo = new CargoHold(1)

    cargo.add('gold')
    cargo.add('gold')
    cargo.add('platinum')

    expect(cargo.massOf('gold')).toBe(RESOURCE_BALANCE.gold.mass * 2)
    expect(cargo.masses).toEqual({
      methane: 0,
      nickel: 0,
      cobalt: 0,
      gold: RESOURCE_BALANCE.gold.mass * 2,
      platinum: RESOURCE_BALANCE.platinum.mass,
    })
  })

  describe('fits', () => {
    it('should refuse a unit that would go over the capacity', () => {
      const cargo = new CargoHold(1)
      cargo.add('gold')

      expect(cargo.fits('gold', RESOURCE_BALANCE.gold.mass * 2)).toBe(true)
      expect(cargo.fits('gold', RESOURCE_BALANCE.gold.mass * 2 - 1)).toBe(false)
    })
  })

  describe('remove', () => {
    it('should take a unit out only when there is one', () => {
      const cargo = new CargoHold(1)
      cargo.add('methane')

      expect(cargo.remove('methane')).toBe(true)
      expect(cargo.remove('methane')).toBe(false)
      expect(cargo.units.methane).toBe(0)
    })
  })
})
