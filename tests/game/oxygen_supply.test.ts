import {describe, it, expect} from 'vitest'
import {resolveBalance} from '@/game/balance'
import {OxygenSupply} from '@/game/oxygen_supply'

const balance = resolveBalance(1)

describe('OxygenSupply', () => {
  describe('step', () => {
    it('should drain on its own and faster while fires burn', () => {
      const calm = new OxygenSupply(balance)
      const burning = new OxygenSupply(balance)

      calm.step(10, 0)
      burning.step(10, 1)

      expect(calm.level).toBeCloseTo(100 - balance.oxygenDrainPerSecond * 10)
      expect(burning.level).toBeLessThan(calm.level)
    })

    it('should not drop below 0', () => {
      const oxygen = new OxygenSupply(balance)

      oxygen.step(100_000, 0)

      expect(oxygen.level).toBe(0)
    })
  })

  describe('generate', () => {
    it('should refill up to 100', () => {
      const oxygen = new OxygenSupply(balance)
      oxygen.level = 50

      oxygen.generate(1)
      expect(oxygen.level).toBe(50 + balance.oxygenFillPerSecond)

      oxygen.generate(1000)
      expect(oxygen.level).toBe(100)
    })

    it('should refill up to a raised capacity', () => {
      const oxygen = new OxygenSupply({
        ...balance,
        oxygenCapacity: 150,
      })
      oxygen.level = 50

      oxygen.generate(1000)

      expect(oxygen.level).toBe(150)
    })
  })

  describe('constructor', () => {
    it('should start with the whole of a raised capacity', () => {
      const oxygen = new OxygenSupply({
        ...balance,
        oxygenCapacity: 150,
      })

      expect(oxygen.level).toBe(150)
    })
  })

  describe('generatorDraw', () => {
    it('should cost no more than its plain draw with a full supply, whatever the capacity', () => {
      const oxygen = new OxygenSupply({
        ...balance,
        oxygenCapacity: 150,
      })

      expect(oxygen.generatorDraw).toBeCloseTo(balance.oxygenDraw)
    })

    it('should cost more the later the generator runs', () => {
      const oxygen = new OxygenSupply(balance)
      oxygen.level = 90
      const early = oxygen.generatorDraw

      oxygen.level = 20

      expect(oxygen.generatorDraw).toBeGreaterThan(early)
    })
  })
})
