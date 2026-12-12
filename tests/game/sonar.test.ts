import {describe, it, expect} from 'vitest'
import {resolveBalance} from '@/game/balance'
import type {Area} from '@/game/mission_map'
import {Sonar} from '@/game/sonar'

const balance = resolveBalance(1)

// A dock far off to the east, out of every ping's way unless a test means to reach it
const FAR_DOCK: Area = {
  x: 5000,
  y: 0,
  width: 100,
  height: 100,
}

describe('Sonar', () => {
  describe('ping', () => {
    it('should echo off mines and deposits within range, lighting up as the ring reaches them, each deposit telling its resource', () => {
      const sonar = new Sonar(balance)

      sonar.ping(10, {
        x: 150,
        y: 50,
      }, [
        {
          x: 200,
          y: 50,
        },
      ], [
        {
          id: 1,
          resource: 'gold',
          x: 150,
          y: 80,
        },
        {
          id: 2,
          resource: 'platinum',
          x: 150,
          y: 50 + balance.sonarRange + 1,
        },
      ], FAR_DOCK)

      expect(sonar.returns).toHaveLength(2)
      const mine = sonar.returns.find((echo) => echo.kind === 'mine')
      expect(mine?.appearsAt).toBeCloseTo(10 + 50 / balance.sonarRingSpeed)
      const deposit = sonar.returns.find((echo) => echo.kind === 'deposit')
      expect(deposit?.kind === 'deposit' ? deposit.resource : null).toBe('gold')
      expect(deposit?.appearsAt).toBeCloseTo(10 + 30 / balance.sonarRingSpeed)
      expect(sonar.ready).toBe(false)
    })

    it('should echo off the dock once the ring reaches its nearest edge, and not while it lies out of range', () => {
      const sonar = new Sonar(balance)
      const dock: Area = {
        x: 200,
        y: 20,
        width: 100,
        height: 75,
      }

      sonar.ping(10, {
        x: 150,
        y: 50,
      }, [], [], dock)

      expect(sonar.returns).toHaveLength(1)
      const echo = sonar.returns[0]
      expect(echo?.kind).toBe('dock')
      expect(echo?.kind === 'dock' ? echo.width : null).toBe(100)
      expect(echo?.kind === 'dock' ? echo.height : null).toBe(75)
      expect(echo?.x).toBe(200)
      expect(echo?.y).toBe(20)
      expect(echo?.appearsAt).toBeCloseTo(10 + 50 / balance.sonarRingSpeed)

      sonar.cooldown = 0
      sonar.ping(20, {
        x: 200 - balance.sonarRange - 1,
        y: 50,
      }, [], [], dock)
      expect(sonar.returns.filter((candidate) => candidate.appearsAt >= 20)).toHaveLength(0)
    })

    it('should number its pings, counting from one', () => {
      const sonar = new Sonar(balance)
      const origin = {
        x: 150,
        y: 50,
      }

      sonar.ping(0, origin, [], [], FAR_DOCK)
      expect(sonar.lastPing?.number).toBe(1)

      sonar.cooldown = 0
      sonar.ping(5, origin, [], [], FAR_DOCK)
      expect(sonar.lastPing?.number).toBe(2)
    })
  })

  describe('step', () => {
    it('should fade returns and be ready again after the cooldown', () => {
      const sonar = new Sonar(balance)
      sonar.ping(0, {
        x: 150,
        y: 50,
      }, [], [], FAR_DOCK)

      sonar.step(balance.sonarCooldown, balance.sonarCooldown, true)
      expect(sonar.ready).toBe(true)

      sonar.step(1, balance.sonarFadeSeconds + 1, true)
      expect(sonar.returns).toHaveLength(0)
    })
  })
})
