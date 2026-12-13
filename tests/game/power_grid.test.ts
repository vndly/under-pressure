import {describe, it, expect} from 'vitest'
import {resolveBalance} from '@/game/balance'
import {PowerGrid} from '@/game/power_grid'

const balance = resolveBalance(1)

describe('PowerGrid', () => {
  describe('step', () => {
    it('should charge the battery with what the reactor makes, less what the systems draw', () => {
      const grid = new PowerGrid(balance)

      grid.step(1, 3, 1)

      expect(grid.battery).toBeCloseTo(balance.batteryStart + 2)
      expect(grid.load).toBe(1)
    })

    it('should waste what a full battery cannot store, without tripping anything', () => {
      const grid = new PowerGrid(balance)
      grid.battery = balance.batteryCapacity

      const tripped = grid.step(1, 3, 0)

      expect(grid.battery).toBe(balance.batteryCapacity)
      expect(grid.wasted).toBeCloseTo(3)
      expect(tripped).toBe(false)
    })

    it('should black out when the battery cannot pay, and restart once it recharges', () => {
      const grid = new PowerGrid(balance)
      grid.battery = 0.5

      grid.step(1, 0, 2)
      expect(grid.blackout).toBe(true)
      expect(grid.live).toBe(false)
      expect(grid.battery).toBe(0)

      grid.step(1, balance.blackoutRecovery - 1, 0)
      expect(grid.blackout).toBe(true)

      grid.step(1, 1, 0)
      expect(grid.blackout).toBe(false)
    })

    it('should trip the breaker only after the load stays above the limit for the grace time', () => {
      const grid = new PowerGrid(balance)
      const overload = balance.breakerLoadLimit + 1
      const step = balance.overloadGraceSeconds / 3

      expect(grid.step(step, 0, overload)).toBe(false)
      expect(grid.step(step, 0, overload)).toBe(false)
      expect(grid.step(step * 1.01, 0, overload)).toBe(true)
    })

    it('should forget a short overload once the load drops', () => {
      const grid = new PowerGrid(balance)
      const overload = balance.breakerLoadLimit + 1
      const step = balance.overloadGraceSeconds * 0.6

      grid.step(step, 0, overload)
      grid.step(step, 0, 0)

      expect(grid.step(step, 0, overload)).toBe(false)
    })
  })

  describe('disconnect', () => {
    it('should cut the systems off while keeping the charge', () => {
      const grid = new PowerGrid(balance)
      const charge = grid.battery

      expect(grid.disconnect(7)).toBe(true)

      expect(grid.disconnectSeed).toBe(7)
      expect(grid.live).toBe(false)
      expect(grid.blackout).toBe(false)
      expect(grid.battery).toBe(charge)
    })

    it('should go on charging the battery while drawing nothing, and never trip', () => {
      const grid = new PowerGrid(balance)
      grid.disconnect(7)
      const charge = grid.battery

      const tripped = grid.step(1, 2, balance.breakerLoadLimit + 1)

      expect(grid.battery).toBeCloseTo(charge + 2)
      expect(grid.load).toBe(0)
      expect(grid.overloadSeconds).toBe(0)
      expect(tripped).toBe(false)
    })

    it('should waste what a full battery cannot store while disconnected', () => {
      const grid = new PowerGrid(balance)
      grid.battery = balance.batteryCapacity
      grid.disconnect(7)

      grid.step(1, 3, 1)

      expect(grid.wasted).toBeCloseTo(3)
    })

    it('should refuse a second disconnect, keeping the first puzzle', () => {
      const grid = new PowerGrid(balance)
      grid.disconnect(7)

      expect(grid.disconnect(9)).toBe(false)
      expect(grid.disconnectSeed).toBe(7)
    })

    it('should forget an overload under way', () => {
      const grid = new PowerGrid(balance)
      grid.step(balance.overloadGraceSeconds / 2, 0, balance.breakerLoadLimit + 1)

      grid.disconnect(7)

      expect(grid.load).toBe(0)
      expect(grid.overloadSeconds).toBe(0)
      expect(grid.nearOverload).toBe(false)
    })
  })

  describe('reconnect', () => {
    it('should power the systems again with the charge kept, drawing at once', () => {
      const grid = new PowerGrid(balance)
      grid.disconnect(7)
      grid.step(1, 2, 0)
      const charge = grid.battery

      grid.reconnect()

      expect(grid.disconnectSeed).toBeNull()
      expect(grid.live).toBe(true)
      expect(grid.battery).toBe(charge)
      grid.step(1, 0, 1)
      expect(grid.battery).toBeCloseTo(charge - 1)
      expect(grid.load).toBe(1)
    })
  })

  describe('emergencyLit', () => {
    it('should light the emergency lamps below the warning mark, and not at it', () => {
      const grid = new PowerGrid(balance)

      grid.battery = balance.batteryWarning - 1
      expect(grid.emergencyLit).toBe(true)

      grid.battery = balance.batteryWarning
      expect(grid.emergencyLit).toBe(false)
    })

    it('should put the emergency lamps out in a blackout', () => {
      const grid = new PowerGrid(balance)
      grid.battery = 0.5

      grid.step(1, 0, 2)

      expect(grid.blackout).toBe(true)
      expect(grid.emergencyLit).toBe(false)
    })

    it('should put the emergency lamps out while the battery is disconnected, however low', () => {
      const grid = new PowerGrid(balance)
      grid.battery = balance.batteryWarning - 1

      grid.disconnect(7)

      expect(grid.emergencyLit).toBe(false)
    })
  })

  describe('nearOverload', () => {
    it('should be near overload once the load reaches the dip mark', () => {
      const grid = new PowerGrid(balance)
      const mark = balance.brownoutLoad

      grid.step(0.01, 0, mark)
      expect(grid.nearOverload).toBe(true)

      grid.step(0.01, 0, mark - 0.01)
      expect(grid.nearOverload).toBe(false)

      grid.battery = 0.01
      grid.step(1, 0, mark)
      expect(grid.blackout).toBe(true)
      expect(grid.nearOverload).toBe(false)
    })
  })

  describe('spend', () => {
    it('should pay for a burst only when the battery holds enough', () => {
      const grid = new PowerGrid(balance)
      grid.battery = 4

      expect(grid.spend(5)).toBe(false)
      expect(grid.battery).toBe(4)
      expect(grid.spend(3)).toBe(true)
      expect(grid.battery).toBe(1)
    })

    it('should refuse to pay during a blackout', () => {
      const grid = new PowerGrid(balance)
      grid.blackout = true

      expect(grid.spend(1)).toBe(false)
    })

    it('should refuse to pay while the battery is disconnected, keeping its charge', () => {
      const grid = new PowerGrid(balance)
      const charge = grid.battery
      grid.disconnect(7)

      expect(grid.spend(1)).toBe(false)
      expect(grid.battery).toBe(charge)
    })
  })
})
