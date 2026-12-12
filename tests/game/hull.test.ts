import {describe, it, expect} from 'vitest'
import {resolveBalance} from '@/game/balance'
import {Hull} from '@/game/hull'

const balance = resolveBalance(1)

describe('Hull', () => {
  it('should give the weight of the water standing in each room', () => {
    const hull = new Hull(balance)
    hull.water.engine = 10
    hull.water.mining = 5

    expect(hull.waterMassIn('engine')).toBeCloseTo(0.1 * balance.waterMassAtFull)
    expect(hull.waterMasses.mining).toBeCloseTo(0.05 * balance.waterMassAtFull)
    expect(hull.waterMasses.control).toBe(0)
    expect(hull.waterMass).toBeCloseTo(0.15 * balance.waterMassAtFull)
  })

  describe('step', () => {
    it('should let each leak flood its own room, the flood level being every room\'s water together', () => {
      const hull = new Hull(balance)
      hull.openLeak('engine')
      hull.openLeak('engine')
      hull.openLeak('pilot')

      hull.step(10, 100, 0.99)

      expect(hull.water.engine).toBeCloseTo(balance.floodPerLeakPerSecond * 20)
      expect(hull.water.pilot).toBeCloseTo(balance.floodPerLeakPerSecond * 10)
      expect(hull.water.control).toBe(0)
      expect(hull.flood).toBeCloseTo(balance.floodPerLeakPerSecond * 30)
      expect(hull.waterMass).toBeGreaterThan(0)
    })

    it('should let water in through a leak in proportion to its size, less as welding shrinks it', () => {
      const hull = new Hull(balance)
      const leak = hull.openLeak('engine', 0.5)

      hull.step(10, 100, 0.99)
      expect(hull.water.engine).toBeCloseTo(balance.floodPerLeakPerSecond * 0.5 * 10)

      leak.size = 0.25
      hull.step(10, 100, 0.99)
      expect(hull.water.engine).toBeCloseTo(balance.floodPerLeakPerSecond * 0.75 * 10)
    })

    it('should let no more water in once the boat is full', () => {
      const hull = new Hull(balance)
      hull.water.engine = 99.5
      hull.openLeak('pilot')

      hull.step(10, 100, 0.99)

      expect(hull.flood).toBeCloseTo(100)
      expect(hull.water.pilot).toBeCloseTo(0.5)
    })

    it('should weaken the hull below the depth limit, faster the deeper it goes', () => {
      const shallow = new Hull(balance)
      const slightlyDeep = new Hull(balance)
      const veryDeep = new Hull(balance)

      shallow.step(1, balance.depthLimit, 0.99)
      slightlyDeep.step(1, balance.depthLimit + 10, 0.99)
      veryDeep.step(1, balance.depthLimit + 100, 0.99)

      expect(shallow.strength).toBe(100)
      expect(slightlyDeep.strength).toBeLessThan(100)
      expect(veryDeep.strength).toBeLessThan(slightlyDeep.strength)
    })

    it('should open a seam below the depth limit when the roll comes up, larger the farther below', () => {
      const hull = new Hull(balance)
      const halfway = balance.depthLimit + balance.depthLeakFullSizeBelow / 2

      expect(hull.step(1, halfway, 0)).toBeCloseTo(0.5)
      expect(hull.step(1, balance.depthLimit + 1, 0)).toBe(balance.smallestLeakSize)
      expect(hull.step(1, balance.depthLimit + balance.depthLeakFullSizeBelow * 3, 0)).toBe(1)
      expect(hull.step(1, halfway, 0.99)).toBeNull()
      expect(hull.step(1, balance.depthLimit - 10, 0)).toBeNull()
    })
  })

  describe('openLeak', () => {
    it('should open the largest breach unless told its size, and keep a size between the smallest and the largest', () => {
      const hull = new Hull(balance)

      expect(hull.openLeak('engine').size).toBe(1)
      expect(hull.openLeak('engine', 0.6).size).toBe(0.6)
      expect(hull.openLeak('engine', 0).size).toBe(balance.smallestLeakSize)
      expect(hull.openLeak('engine', 3).size).toBe(1)
    })
  })

  describe('weld', () => {
    it('should seal the largest breach after the weld time, shrinking it as it goes', () => {
      const hull = new Hull(balance)
      const leak = hull.openLeak('engine')

      expect(hull.weld(leak.id, balance.weldSeconds / 2)).toBe(false)
      expect(leak.size).toBeCloseTo(0.5)
      expect(hull.weld(leak.id, balance.weldSeconds / 2)).toBe(true)
      expect(hull.leaks).toHaveLength(0)
    })

    it('should seal a smaller breach sooner, in proportion to its size', () => {
      const hull = new Hull(balance)
      const leak = hull.openLeak('engine', 0.4)

      expect(hull.weld(leak.id, balance.weldSeconds * 0.3)).toBe(false)
      expect(hull.weld(leak.id, balance.weldSeconds * 0.11)).toBe(true)
    })

    it('should weld slower the deeper the water in the leak\'s room, at half speed at the half-speed level', () => {
      const hull = new Hull(balance)
      const leak = hull.openLeak('engine')
      hull.water.engine = balance.weldHalfSpeedWater
      hull.water.pilot = 100

      expect(hull.weld(leak.id, balance.weldSeconds)).toBe(false)
      expect(leak.size).toBeCloseTo(0.5)
      expect(hull.weld(leak.id, balance.weldSeconds)).toBe(true)
    })

    it('should never stop welding, however deep the water', () => {
      const hull = new Hull(balance)
      const leak = hull.openLeak('engine')
      hull.water.engine = 100

      hull.weld(leak.id, 1)

      expect(leak.size).toBeLessThan(1)
    })

    it('should ignore a leak that is already sealed', () => {
      expect(new Hull(balance).weld(99, 10)).toBe(false)
    })
  })

  describe('pump', () => {
    it('should pump water out of the given room only, never below 0', () => {
      const hull = new Hull(balance)
      hull.water.engine = 40
      hull.water.pilot = 10

      hull.pump('engine', 1)
      expect(hull.water.engine).toBeCloseTo(40 - balance.pumpPerSecond)
      expect(hull.water.pilot).toBe(10)

      hull.pump('engine', 100)
      expect(hull.water.engine).toBe(0)
      expect(hull.flood).toBe(10)
    })
  })
})
