import {describe, it, expect, afterEach} from 'vitest'
import {formatTweak, hazardFactor, parseTweaks, STANDARD_TWEAKS} from '@/game/mission_tweaks'
import {DEFAULT_LANGUAGE, setLanguage} from '@/language/language'

describe('mission tweaks', () => {
  describe('parseTweaks', () => {
    it('should keep tweaks that are on their sliders as they are', () => {
      const tweaks = {
        difficulty: -30,
        fuel: 150,
        battery: 120,
        hold: 50,
      }

      expect(parseTweaks(tweaks)).toEqual(tweaks)
    })

    it('should make missing or garbled tweaks standard', () => {
      expect(parseTweaks(null)).toEqual(STANDARD_TWEAKS)
      expect(parseTweaks('hard')).toEqual(STANDARD_TWEAKS)
      expect(parseTweaks([50])).toEqual(STANDARD_TWEAKS)
      expect(parseTweaks({
        difficulty: 'hard',
        fuel: Number.NaN,
        battery: null,
        hold: Number.POSITIVE_INFINITY,
      })).toEqual(STANDARD_TWEAKS)
    })

    it('should keep each tweak on its slider, on a step', () => {
      expect(parseTweaks({
        difficulty: 999,
        fuel: 0,
        battery: 1000,
        hold: 154,
      })).toEqual({
        difficulty: 100,
        fuel: 50,
        battery: 150,
        hold: 150,
      })
    })
  })

  describe('hazardFactor', () => {
    it('should leave hazards alone at 0, make them half as bad again at +50, twice as bad at +100 and half as bad at -100', () => {
      expect(hazardFactor(0)).toBe(1)
      expect(hazardFactor(50)).toBe(1.5)
      expect(hazardFactor(100)).toBe(2)
      expect(hazardFactor(-100)).toBe(0.5)
      expect(hazardFactor(-50)).toBeCloseTo(1 / 1.5)
    })
  })

  describe('formatTweak', () => {
    afterEach(() => {
      setLanguage(DEFAULT_LANGUAGE)
    })

    it('should sign the difficulty and give the rest in percent', () => {
      expect(formatTweak('difficulty', 50)).toBe('+50')
      expect(formatTweak('difficulty', 0)).toBe('0')
      expect(formatTweak('difficulty', -20)).toBe('-20')
      expect(formatTweak('fuel', 150)).toBe('150%')
    })

    it('should put a no-break space before the percent sign in French', () => {
      setLanguage('fr')

      expect(formatTweak('difficulty', 50)).toBe('+50')
      expect(formatTweak('fuel', 150)).toBe('150\u00a0%')
    })
  })
})
