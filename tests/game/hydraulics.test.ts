import {describe, it, expect} from 'vitest'
import {resolveBalance} from '@/game/balance'
import {Hydraulics} from '@/game/hydraulics'

const balance = resolveBalance(1)

describe('Hydraulics', () => {
  describe('step', () => {
    it('should leak on its own, and drain faster while the thrust moves and by the water the tanks move', () => {
      const idle = new Hydraulics(balance)
      const steering = new Hydraulics(balance)
      const trimming = new Hydraulics(balance)

      idle.step(1, false, 0)
      steering.step(1, true, 0)
      trimming.step(1, false, 10)

      expect(idle.pressure).toBeCloseTo(100 - balance.hydraulicsLeakPerSecond)
      expect(steering.pressure).toBeCloseTo(100 - balance.hydraulicsLeakPerSecond - balance.hydraulicsSteeringDrain)
      expect(trimming.pressure).toBeCloseTo(100 - balance.hydraulicsLeakPerSecond - 10 * balance.hydraulicsDrainPerTonne)
    })
  })

  describe('leverRate', () => {
    it('should slow the helm at low pressure and freeze it at none', () => {
      const hydraulics = new Hydraulics(balance)

      expect(hydraulics.leverRate).toBe(1)

      hydraulics.pressure = balance.hydraulicsSlowBelow - 1
      expect(hydraulics.leverRate).toBe(balance.slowLeverFactor)

      hydraulics.pressure = 0
      expect(hydraulics.leverRate).toBe(0)
    })
  })

  describe('pump', () => {
    it('should refill up to 100', () => {
      const hydraulics = new Hydraulics(balance)
      hydraulics.pressure = 10

      hydraulics.pump(1)
      expect(hydraulics.pressure).toBe(10 + balance.hydraulicsPumpPerSecond)

      hydraulics.pump(100)
      expect(hydraulics.pressure).toBe(100)
    })

    it('should start at and refill up to a raised capacity', () => {
      const hydraulics = new Hydraulics({
        ...balance,
        hydraulicsCapacity: 150,
      })
      expect(hydraulics.pressure).toBe(150)
      hydraulics.pressure = 10

      hydraulics.pump(1000)

      expect(hydraulics.pressure).toBe(150)
    })
  })
})
