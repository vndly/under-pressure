import {describe, it, expect} from 'vitest'
import {clampCrewSize, MAX_CREW, resolveBalance, TOOL_WALK_FACTORS} from '@/game/balance'
import type {Balance} from '@/game/balance'
import {hazardFactor, STANDARD_TWEAKS, TWEAK_RANGES, type MissionTweaks} from '@/game/mission_tweaks'

/**
 * Tweaks standard but for the ones given.
 * @param changed The tweaks that differ from the standard.
 */
function tweaked(changed: Partial<MissionTweaks>): MissionTweaks {
  return {
    ...STANDARD_TWEAKS,
    ...changed,
  }
}

/** Every crew size, each at the mildest, the standard and the hardest difficulty */
function everyCrewAndDifficulty(): Balance[] {
  const difficulties = [
    TWEAK_RANGES.difficulty.min,
    TWEAK_RANGES.difficulty.standard,
    TWEAK_RANGES.difficulty.max,
  ]
  return Array.from({
    length: MAX_CREW,
  }, (_, i) => difficulties.map((difficulty) => resolveBalance(i + 1, tweaked({
    difficulty: difficulty,
  })))).flat()
}

/**
 * The energy per second each held job on the boat's power draws: the oxygen generator, the hydraulic pump and the mining arm.
 * @param balance The crew's balance values.
 */
function heldJobDraws(balance: Balance): number[] {
  return [
    balance.oxygenDraw,
    balance.hydraulicPumpDraw,
    balance.armDraw,
  ]
}

/**
 * The energy per second each heavy thing draws: full thrust, blowing the tanks at full speed and the held jobs.
 * @param balance The crew's balance values.
 */
function heavyDraws(balance: Balance): number[] {
  return [
    balance.thrustDraw,
    balance.blowDraw,
    ...heldJobDraws(balance),
  ]
}

/**
 * The energy per second the boat's panels draw all the time, with nothing running.
 * @param balance The crew's balance values.
 */
function alwaysOnDraw(balance: Balance): number {
  return balance.controlPanelDraw
    + balance.alarmPanelDraw
    + balance.pilotPanelDraw
    + balance.damageBoardDraw
    + 4 * balance.engineGaugeDraw
    + balance.holdFuelGaugeDraw
}

describe('balance', () => {
  describe('resolveBalance', () => {
    it('should give the solo values to a crew of one', () => {
      const balance = resolveBalance(1)

      expect(balance.oxygenDrainPerSecond).toBe(0.15)
      expect(balance.breakerLoadLimit).toBe(3.8)
    })

    it('should give the full-crew values to a full crew', () => {
      const balance = resolveBalance(MAX_CREW)

      expect(balance.oxygenDrainPerSecond).toBeCloseTo(0.45)
      expect(balance.breakerLoadLimit).toBe(3.5)
    })

    it('should make a bigger crew face a harder mission', () => {
      const solo = resolveBalance(1)
      const pair = resolveBalance(2)
      const full = resolveBalance(MAX_CREW)

      expect(pair.oxygenDrainPerSecond).toBeGreaterThan(solo.oxygenDrainPerSecond)
      expect(pair.oxygenDrainPerSecond).toBeLessThan(full.oxygenDrainPerSecond)
      expect(pair.mineHullDamage).toBeGreaterThan(solo.mineHullDamage)
      expect(pair.breakerLoadLimit).toBeLessThan(solo.breakerLoadLimit)
    })

    it('should keep unscaled values the same for every crew', () => {
      expect(resolveBalance(1).depthLimit).toBe(resolveBalance(MAX_CREW).depthLimit)
    })
  })

  describe('ballast', () => {
    it('should let fully blown tanks lift a full hold and the flooding alarm\'s water, and leave room to flood', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const balance = resolveBalance(crewSize)

        const lift = balance.ballastStartFill * balance.ballastCapacity
        const room = (1 - balance.ballastStartFill) * balance.ballastCapacity

        expect(lift).toBeGreaterThanOrEqual(balance.cargoCapacity + (balance.floodWarning / 100) * balance.waterMassAtFull)
        expect(room).toBeGreaterThan(balance.fuelMassAtFull)
      }
    })
  })

  describe('battery breaker', () => {
    it('should disconnect a solo player only for full thrust, blowing the tanks and a held job at once', () => {
      const balance = resolveBalance(1)
      const always = alwaysOnDraw(balance)

      for (const job of heldJobDraws(balance)) {
        expect(always + balance.thrustDraw + balance.blowDraw + job).toBeGreaterThan(balance.breakerLoadLimit)
        expect(always + balance.thrustDraw + job).toBeLessThan(balance.breakerLoadLimit)
        expect(always + balance.thrustDraw + job).toBeGreaterThanOrEqual(balance.brownoutLoad)
      }
      expect(always + balance.thrustDraw + balance.blowDraw).toBeLessThan(balance.breakerLoadLimit)
      expect(always + balance.thrustDraw + balance.blowDraw).toBeGreaterThanOrEqual(balance.brownoutLoad)
    })

    it('should disconnect a full crew for any three heavy draws at once, and never for two', () => {
      const balance = resolveBalance(MAX_CREW)
      const always = alwaysOnDraw(balance)
      const heavy = heavyDraws(balance)

      for (let i = 0; i < heavy.length; i++) {
        for (let j = i + 1; j < heavy.length; j++) {
          const pair = (heavy[i] ?? 0) + (heavy[j] ?? 0)
          expect(always + pair).toBeLessThan(balance.breakerLoadLimit)
          for (let k = j + 1; k < heavy.length; k++) {
            expect(always + pair + (heavy[k] ?? 0)).toBeGreaterThan(balance.breakerLoadLimit)
          }
        }
      }
    })

    it('should never disconnect for two heavy draws, nor half thrust, blowing the tanks and the oxygen generator, at every crew size', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const balance = resolveBalance(crewSize)
        const always = alwaysOnDraw(balance)
        const twoBiggest = [...heavyDraws(balance)].sort((a, b) => b - a).slice(0, 2).reduce((sum, draw) => sum + draw, 0)

        expect(always + twoBiggest).toBeLessThan(balance.breakerLoadLimit)
        expect(always + balance.halfThrust * balance.thrustDraw + balance.blowDraw + balance.oxygenDraw).toBeLessThan(balance.breakerLoadLimit)
      }
    })

    it('should dip the lights for any two heavy draws but never for one alone, at every crew size', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const balance = resolveBalance(crewSize)
        const always = alwaysOnDraw(balance)
        const heavy = heavyDraws(balance)

        expect(always + Math.max(...heavy)).toBeLessThan(balance.brownoutLoad)
        const twoSmallest = [...heavy].sort((a, b) => a - b).slice(0, 2).reduce((sum, draw) => sum + draw, 0)
        expect(always + twoSmallest).toBeGreaterThanOrEqual(balance.brownoutLoad)
      }
    })
  })

  describe('repairs', () => {
    it('should let one pump take water out faster than the largest breach lets it in, at every crew size', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const balance = resolveBalance(crewSize)

        expect(balance.pumpPerSecond).toBeGreaterThan(balance.floodPerLeakPerSecond)
      }
    })

    it('should let the extinguisher put out a fire faster than it grows, at every crew size', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const balance = resolveBalance(crewSize)

        expect(balance.extinguishPerSecond).toBeGreaterThan(balance.fireGrowthPerSecond)
      }
    })

    it('should let one pump gain on the largest breach with no oxygen left, at every crew size', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const balance = resolveBalance(crewSize)

        expect(balance.pumpPerSecond * balance.lowOxygenWorkSpeed).toBeGreaterThan(balance.floodPerLeakPerSecond)
      }
    })

    it('should let the extinguisher put out a fire faster than it grows with no oxygen left, at every crew size', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const balance = resolveBalance(crewSize)

        // The fire's full growth, as the harder case, though a starved fire grows more slowly
        expect(balance.extinguishPerSecond * balance.lowOxygenWorkSpeed).toBeGreaterThan(balance.fireGrowthPerSecond)
      }
    })

    it('should let the farthest walk to the oxygen generator arrive before the air runs out, at every crew size', () => {
      const farthestRooms = 3 // from the control room to maintenance
      const heaviestTool = Math.max(...Object.values(TOOL_WALK_FACTORS))
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const balance = resolveBalance(crewSize)
        const slowestWalk = farthestRooms * balance.walkSecondsPerRoom * heaviestTool / balance.lowOxygenWorkSpeed
        // From the red mark, the crew breathing and one fully grown fire burning
        const airLeft = balance.oxygenWarning / (balance.oxygenDrainPerSecond + balance.oxygenPerFirePerSecond)

        expect(slowestWalk).toBeLessThan(airLeft)
      }
    })

    it('should open every breach between the smallest and the largest, the smallest still letting water in', () => {
      const balance = resolveBalance(1)

      expect(balance.smallestLeakSize).toBeGreaterThan(0)
      expect(balance.burstLeakSize).toBeGreaterThanOrEqual(balance.smallestLeakSize)
      expect(balance.burstLeakSize).toBeLessThanOrEqual(1)
    })
  })

  describe('tweaks', () => {
    it('should leave the balance as it is with the standard tweaks', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        expect(resolveBalance(crewSize, STANDARD_TWEAKS)).toEqual(resolveBalance(crewSize))
      }
    })

    it('should make every hazard half as bad again at +50 and half as bad at -100, leaving the rest alone', () => {
      const standard = resolveBalance(3)
      const harder = resolveBalance(3, tweaked({
        difficulty: 50,
      }))
      const milder = resolveBalance(3, tweaked({
        difficulty: -100,
      }))

      expect(harder.oxygenDrainPerSecond).toBeCloseTo(standard.oxygenDrainPerSecond * 1.5)
      expect(harder.mineHullDamage).toBeCloseTo(standard.mineHullDamage * 1.5)
      expect(harder.extractTimeMultiplier).toBeCloseTo(standard.extractTimeMultiplier * 1.5)
      expect(harder.collisionFireSpeed).toBeCloseTo(standard.collisionFireSpeed / 1.5)
      expect(milder.fireGrowthPerSecond).toBeCloseTo(standard.fireGrowthPerSecond / 2)
      for (const balance of [
        harder,
        milder,
      ]) {
        expect(balance.priceFactor).toBe(standard.priceFactor)
        expect(balance.breakerLoadLimit).toBe(standard.breakerLoadLimit)
        expect(balance.pumpPerSecond).toBe(standard.pumpPerSecond)
        expect(balance.floodPerLeakPerSecond).toBe(standard.floodPerLeakPerSecond)
        expect(balance.extinguishPerSecond).toBe(standard.extinguishPerSecond)
        expect(balance.weldSeconds).toBe(standard.weldSeconds)
        expect(balance.mineLeaks).toBe(standard.mineLeaks)
        expect(balance.steadySpeed).toBe(standard.steadySpeed)
        expect(balance.fuelStart).toBe(standard.fuelStart)
      }
    })

    it('should scale the chances a hit disconnects the battery at the extreme difficulties, leaving the breaker limit alone', () => {
      const standard = resolveBalance(3)
      for (const difficulty of [
        TWEAK_RANGES.difficulty.min,
        TWEAK_RANGES.difficulty.max,
      ]) {
        const factor = hazardFactor(difficulty)
        const balance = resolveBalance(3, tweaked({
          difficulty: difficulty,
        }))

        expect(balance.collisionDisconnectChancePerSpeed).toBeCloseTo(standard.collisionDisconnectChancePerSpeed * factor)
        expect(balance.mineDisconnectChance).toBeCloseTo(standard.mineDisconnectChance * factor)
        expect(balance.breakerLoadLimit).toBe(standard.breakerLoadLimit)
        expect(balance.brownoutLoad).toBe(standard.brownoutLoad)
      }
    })

    it('should set off with the fuel and charge asked for, the tanks and the battery growing to hold more', () => {
      const less = resolveBalance(2, tweaked({
        fuel: 50,
        battery: 50,
      }))
      const more = resolveBalance(2, tweaked({
        fuel: 150,
        battery: 150,
      }))

      expect(less.fuelStart).toBe(50)
      expect(less.fuelCapacity).toBe(100)
      expect(less.batteryStart).toBe(40)
      expect(less.batteryCapacity).toBe(100)
      expect(more.fuelStart).toBe(150)
      expect(more.fuelCapacity).toBe(150)
      expect(more.batteryStart).toBe(120)
      expect(more.batteryCapacity).toBe(120)
    })

    it('should size the hold as asked, the ballast tanks growing with a bigger one only', () => {
      const smaller = resolveBalance(2, tweaked({
        hold: 50,
      }))
      const bigger = resolveBalance(2, tweaked({
        hold: 200,
      }))

      expect(smaller.cargoCapacity).toBe(30)
      expect(smaller.ballastCapacity).toBe(150)
      expect(bigger.cargoCapacity).toBe(120)
      expect(bigger.ballastCapacity).toBe(300)
    })

    it('should let fully blown tanks lift a full hold and the flooding alarm\'s water, and leave room to flood as the fuel burns, at every hold and fuel', () => {
      for (const hold of [
        TWEAK_RANGES.hold.min,
        TWEAK_RANGES.hold.max,
      ]) {
        for (const fuel of [
          TWEAK_RANGES.fuel.min,
          TWEAK_RANGES.fuel.max,
        ]) {
          const balance = resolveBalance(MAX_CREW, tweaked({
            hold: hold,
            fuel: fuel,
          }))

          const lift = balance.ballastStartFill * balance.ballastCapacity
          const room = (1 - balance.ballastStartFill) * balance.ballastCapacity

          expect(lift).toBeGreaterThanOrEqual(balance.cargoCapacity + (balance.floodWarning / 100) * balance.waterMassAtFull)
          expect(room).toBeGreaterThan(balance.fuelMassAtFull * balance.fuelStart / 100)
        }
      }
    })

    it('should keep every race the crew must win winnable, at every crew size and difficulty', () => {
      const farthestRooms = 3 // from the control room to maintenance
      const heaviestTool = Math.max(...Object.values(TOOL_WALK_FACTORS))
      for (const balance of everyCrewAndDifficulty()) {
        const slowestWalk = farthestRooms * balance.walkSecondsPerRoom * heaviestTool / balance.lowOxygenWorkSpeed
        const airLeft = balance.oxygenWarning / (balance.oxygenDrainPerSecond + balance.oxygenPerFirePerSecond)

        expect(balance.pumpPerSecond * balance.lowOxygenWorkSpeed).toBeGreaterThan(balance.floodPerLeakPerSecond)
        expect(balance.extinguishPerSecond * balance.lowOxygenWorkSpeed).toBeGreaterThan(balance.fireGrowthPerSecond)
        expect(slowestWalk).toBeLessThan(airLeft)
      }
    })
  })

  describe('clampCrewSize', () => {
    it('should keep crew sizes between one and a full crew', () => {
      expect(clampCrewSize(0)).toBe(1)
      expect(clampCrewSize(2.4)).toBe(2)
      expect(clampCrewSize(99)).toBe(MAX_CREW)
      expect(clampCrewSize(Number.NaN)).toBe(1)
    })
  })
})
