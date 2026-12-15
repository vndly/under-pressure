import {describe, it, expect} from 'vitest'
import {MAX_CREW, resolveBalance} from '@/game/balance'
import {FireWatch} from '@/game/fire_watch'
import {Random} from '@/game/random'

const balance = resolveBalance(1)

describe('FireWatch', () => {
  describe('ignite', () => {
    it('should start one fire per room and feed it when the room catches fire again', () => {
      const watch = new FireWatch(balance)

      watch.ignite('engine')
      watch.ignite('engine')

      expect(watch.fires).toHaveLength(1)
      expect(watch.fires[0]?.size).toBeCloseTo(balance.fireStartIntensity * 2)
    })
  })

  describe('step', () => {
    it('should grow a fire left alone until fully grown', () => {
      const watch = new FireWatch(balance)
      watch.ignite('engine')

      watch.step(10, new Random(1))
      expect(watch.totalSize).toBeCloseTo(balance.fireStartIntensity + balance.fireGrowthPerSecond * 10)

      watch.step(1000, new Random(1))
      expect(watch.totalSize).toBe(1)
    })

    it('should grow a fire more slowly by the growth share it is given', () => {
      const watch = new FireWatch(balance)
      watch.ignite('engine')

      watch.step(10, new Random(1), 0.4)

      expect(watch.totalSize).toBeCloseTo(balance.fireStartIntensity + balance.fireGrowthPerSecond * 10 * 0.4)
    })

    it('should spread a fully grown fire as often whatever its growth share', () => {
      /**
       * The step on which a full crew's fully grown fire first spreads.
       * @param growthShare The share of its normal growth.
       */
      const firstSpread = (growthShare: number): number => {
        const watch = new FireWatch(resolveBalance(MAX_CREW))
        const random = new Random(5)
        watch.ignite('damage').size = 1
        for (let i = 0; i < 2000; i++) {
          if (watch.step(1, random, growthShare).length > 0) {
            return i
          }
        }
        throw new Error('The fire never spread')
      }

      expect(firstSpread(0.4)).toBe(firstSpread(1))
    })

    it('should never spread for a solo crew', () => {
      const watch = new FireWatch(balance)
      watch.ignite('engine').size = 1

      for (let i = 0; i < 1000; i++) {
        watch.step(1, new Random(i))
      }

      expect(watch.fires).toHaveLength(1)
    })

    it('should spread a fully grown fire to a neighbouring room for a full crew', () => {
      const watch = new FireWatch(resolveBalance(MAX_CREW))
      const random = new Random(5)
      watch.ignite('engine')

      let spreadTo: string[] = []
      for (let i = 0; i < 2000 && spreadTo.length === 0; i++) {
        spreadTo = watch.step(1, random)
      }

      expect(spreadTo).toEqual(['damage'])
    })
  })

  describe('extinguish', () => {
    it('should shrink a fire until it is out', () => {
      const watch = new FireWatch(balance)
      const fire = watch.ignite('engine')

      expect(watch.extinguish(fire.id, 0.1)).toBe(false)
      expect(watch.extinguish(fire.id, 10)).toBe(true)
      expect(watch.fires).toHaveLength(0)
    })
  })

  describe('smoke', () => {
    /**
     * Steps the fires a tenth of a second at a time.
     * @param watch The fires.
     * @param seconds How long to step them for.
     */
    function stepFor(watch: FireWatch, seconds: number): void {
      for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += 0.1) {
        watch.step(0.1, new Random(1))
      }
    }

    it('should start every room clear', () => {
      const watch = new FireWatch(balance)

      expect(Object.values(watch.smoke).every((smoke) => smoke === 0)).toBe(true)
    })

    it('should thicken the smoke in a burning room until it matches the fire over the build time', () => {
      const watch = new FireWatch(balance)
      const fire = watch.ignite('engine')

      stepFor(watch, 0.5)
      expect(watch.smoke.engine).toBeGreaterThan(0)
      expect(watch.smoke.engine).toBeLessThan(fire.size * 0.5)

      stepFor(watch, balance.smokeBuildSeconds - 0.5)
      expect(watch.smoke.engine).toBeGreaterThan(fire.size * 0.9)
      expect(watch.smoke.engine).toBeLessThanOrEqual(fire.size)
      expect(watch.smoke.pilot).toBe(0)
    })

    it('should clear the smoke over the clear time once the fire is out', () => {
      const watch = new FireWatch(balance)
      const fire = watch.ignite('engine')
      watch.step(1000, new Random(1))
      expect(watch.smoke.engine).toBeCloseTo(1)

      watch.extinguish(fire.id, Infinity)
      stepFor(watch, balance.smokeClearSeconds / 2)
      expect(watch.smoke.engine).toBeGreaterThan(0.1)

      stepFor(watch, balance.smokeClearSeconds / 2)
      expect(watch.smoke.engine).toBeLessThan(0.06)

      stepFor(watch, balance.smokeClearSeconds)
      expect(watch.smoke.engine).toBe(0)
    })

    it('should let the smoke thin out with a fire being put out, more slowly than the fire shrinks', () => {
      const watch = new FireWatch(balance)
      const fire = watch.ignite('engine')
      watch.step(1000, new Random(1))

      watch.extinguish(fire.id, 1)
      watch.step(1, new Random(1))

      expect(watch.smoke.engine).toBeLessThan(1)
      expect(watch.smoke.engine).toBeGreaterThan(fire.size)
    })
  })
})
