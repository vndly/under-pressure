import {describe, it, expect} from 'vitest'
import {resolveBalance} from '@/game/balance'
import {Reactor} from '@/game/reactor'

const balance = resolveBalance(1)

describe('Reactor', () => {
  describe('turnPowerValve', () => {
    it('should raise the power clockwise and lower it anticlockwise, within 0 and 1', () => {
      const reactor = new Reactor(balance)
      reactor.power = 0.5

      reactor.turnPowerValve(Math.PI * 2)
      expect(reactor.power).toBeCloseTo(0.5 + balance.powerPerValveTurn)

      // One turn more than the valve's whole range, however far a turn moves it
      const pastTheRange = Math.PI * 2 * (1 / balance.powerPerValveTurn + 1)
      reactor.turnPowerValve(-pastTheRange)
      expect(reactor.power).toBe(0)

      reactor.turnPowerValve(pastTheRange)
      expect(reactor.power).toBe(1)
    })
  })

  describe('output', () => {
    it('should follow the power setting and stop without fuel', () => {
      const reactor = new Reactor(balance)
      reactor.power = 0.5

      expect(reactor.output).toBeCloseTo(balance.reactorMaxOutput / 2)

      reactor.fuel = 0
      expect(reactor.output).toBe(0)
    })
  })

  describe('step', () => {
    it('should burn fuel in proportion to the power', () => {
      const reactor = new Reactor(balance)
      reactor.power = 0.5

      reactor.step(10)

      expect(reactor.fuel).toBeCloseTo(balance.fuelStart - balance.fuelPerSecondAtFullPower * 5)
    })

    it('should build pressure faster at high power', () => {
      const low = new Reactor(balance)
      const high = new Reactor(balance)
      low.power = 0.3
      high.power = 1

      low.step(10)
      high.step(10)

      expect(high.pressure).toBeGreaterThan(low.pressure)
      expect(high.pressure).toBeGreaterThan(balance.pressureStart)
    })

    it('should burst a pipe at full pressure and shut down for a while', () => {
      const reactor = new Reactor(balance)
      reactor.power = 1
      reactor.pressure = 99.99

      expect(reactor.step(0.1)).toBe(true)
      expect(reactor.pressure).toBe(balance.pressureAfterBurst)
      expect(reactor.running).toBe(false)
      expect(reactor.output).toBe(0)

      reactor.step(balance.scramSeconds)
      expect(reactor.running).toBe(true)
    })

    it('should hold past 100 under a raised pressure limit and burst a pipe only at the limit', () => {
      const reactor = new Reactor({
        ...balance,
        pressureLimit: 150,
      })
      reactor.power = 1
      reactor.pressure = 120

      expect(reactor.step(0.1)).toBe(false)
      expect(reactor.pressure).toBeGreaterThan(120)

      reactor.pressure = 149.99
      expect(reactor.step(0.1)).toBe(true)
    })
  })

  describe('vent', () => {
    it('should release pressure whichever way the valve turns', () => {
      const reactor = new Reactor(balance)
      reactor.pressure = 60

      reactor.vent(Math.PI * 2)
      expect(reactor.pressure).toBeCloseTo(60 - balance.ventPerTurn)

      reactor.vent(-Math.PI * 2)
      expect(reactor.pressure).toBeCloseTo(60 - balance.ventPerTurn * 2)

      reactor.vent(Math.PI * 100)
      expect(reactor.pressure).toBe(0)
    })

    it('should say how much pressure it released, never more than there was', () => {
      const reactor = new Reactor(balance)
      reactor.pressure = 60

      expect(reactor.vent(Math.PI)).toBeCloseTo(balance.ventPerTurn / 2)
      expect(reactor.vent(Math.PI * 100)).toBeCloseTo(60 - balance.ventPerTurn / 2)
      expect(reactor.vent(Math.PI)).toBe(0)
    })
  })

  describe('feed', () => {
    it('should turn one unit of methane into fuel after the burn time', () => {
      const reactor = new Reactor(balance)
      reactor.fuel = 50

      expect(reactor.feed(balance.burnSecondsPerUnit / 2)).toBe(false)
      expect(reactor.feed(balance.burnSecondsPerUnit / 2)).toBe(true)
      expect(reactor.fuel).toBe(50 + balance.fuelPerMethane)
    })

    it('should not fill the tanks beyond their capacity', () => {
      const reactor = new Reactor(balance)

      reactor.feed(balance.burnSecondsPerUnit)

      expect(reactor.fuel).toBe(balance.fuelCapacity)
    })
  })
})
