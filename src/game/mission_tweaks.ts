/**
 * The tweaks a crew's host sets before a mission, to make the next one harder or easier than the balance sets it:
 * how hard every hazard hits, and how much fuel, charge and hold the boat sets off with.
 */
import {translate} from '@/language/translate'

/** A crew's tweaks to the balance; the standard values leave it as it is */
export interface MissionTweaks {
  difficulty: number // from -100 (every hazard half as bad) through 0 (as the balance sets it) to +100 (twice as bad)
  fuel: number // the fuel the boat sets off with, in percent of the standard load
  battery: number // the charge the boat sets off with, in percent of the standard charge
  hold: number // the cargo hold's size, in percent of the standard hold
}

/** The values a tweak's slider runs through, and the one that leaves the balance as it is */
export interface TweakRange {
  min: number // the slider's lowest value
  max: number // the slider's highest value
  step: number // the slider moves by this much
  standard: number // the value that leaves the balance as it is
}

/** Each tweak's slider */
export const TWEAK_RANGES: Record<keyof MissionTweaks, TweakRange> = {
  difficulty: {
    min: -100,
    max: 100,
    step: 10,
    standard: 0,
  },
  fuel: {
    min: 50,
    max: 200,
    step: 10,
    standard: 100,
  },
  battery: {
    min: 50,
    max: 150,
    step: 10,
    standard: 100,
  },
  hold: {
    min: 50,
    max: 200,
    step: 10,
    standard: 100,
  },
}

/** The tweaks that leave the balance as it is */
export const STANDARD_TWEAKS: Readonly<MissionTweaks> = {
  difficulty: TWEAK_RANGES.difficulty.standard,
  fuel: TWEAK_RANGES.fuel.standard,
  battery: TWEAK_RANGES.battery.standard,
  hold: TWEAK_RANGES.hold.standard,
}

/** The tweaks in the order the dialog lists them */
export const TWEAK_KEYS: readonly (keyof MissionTweaks)[] = [
  'difficulty',
  'fuel',
  'battery',
  'hold',
]

/**
 * Tweaks read from somewhere the game doesn't control, such as the browser's storage or the crews' database: each
 * value kept on its slider, on a step, and a missing or garbled one standard.
 * @param value What was read.
 */
export function parseTweaks(value: unknown): MissionTweaks {
  const record = value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  return {
    difficulty: clampTweak('difficulty', record.difficulty),
    fuel: clampTweak('fuel', record.fuel),
    battery: clampTweak('battery', record.battery),
    hold: clampTweak('hold', record.hold),
  }
}

/**
 * One tweak's value kept on its slider, on a step; standard when it isn't a number.
 * @param key The tweak.
 * @param value What was read for it.
 */
function clampTweak(key: keyof MissionTweaks, value: unknown): number {
  const range = TWEAK_RANGES[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return range.standard
  }
  const stepped = range.min + Math.round((value - range.min) / range.step) * range.step
  return Math.min(range.max, Math.max(range.min, stepped))
}

/**
 * How many times as bad every hazard is: 1 + difficulty / 100 above 0, so +50 makes them half as bad again and +100
 * twice as bad, and the same in reverse below 0, so -100 makes them half as bad.
 * @param difficulty From -100 to +100.
 */
export function hazardFactor(difficulty: number): number {
  return difficulty >= 0 ? 1 + difficulty / 100 : 1 / (1 - difficulty / 100)
}

/**
 * One tweak's value as the dialog shows it, in the game's language: difficulty signed, the rest in percent.
 * @param key The tweak.
 * @param value Its value.
 */
export function formatTweak(key: keyof MissionTweaks, value: number): string {
  if (key === 'difficulty') {
    return value > 0 ? `+${value}` : String(value)
  }
  return translate('tweak.percent', {
    value: value,
  })
}
