import {describe, it, expect} from 'vitest'
import {COASTLINE_LEVEL, contourLines} from '@/components/displays/chart_contours'
import {GRAIN_PATTERNS, GRAIN_SPREAD, grainSpecks} from '@/components/displays/sonar_grain'
import {HARRIER_WARREN} from '@/game/harrier_warren_layout'
import {KESTREL_TRENCH} from '@/game/kestrel_trench_layout'
import {MissionMap} from '@/game/mission_map'
import {PETREL_GROTTO} from '@/game/petrel_grotto_layout'

describe('grainSpecks', () => {
  it('should give back the same specks for the same map and pattern', () => {
    const map = new MissionMap(KESTREL_TRENCH)

    expect(grainSpecks(map, 0)).toBe(grainSpecks(map, 0))
    expect(grainSpecks(new MissionMap(KESTREL_TRENCH), 1)).toEqual(grainSpecks(map, 1))
  })

  it('should give every pattern its own specks, the pattern counted round from the ping\'s number', () => {
    const map = new MissionMap(KESTREL_TRENCH)
    const patterns = Array.from({
      length: GRAIN_PATTERNS,
    }, (_, pattern) => grainSpecks(map, pattern))

    for (let i = 0; i < patterns.length; i++) {
      for (let j = i + 1; j < patterns.length; j++) {
        expect(patterns[i]).not.toEqual(patterns[j])
      }
    }
    expect(grainSpecks(map, GRAIN_PATTERNS + 1)).toBe(grainSpecks(map, 1))
  })

  it('should scatter 20 specks round each point of the edge, each 1 to 2.5 CSS pixels across', () => {
    const map = new MissionMap(KESTREL_TRENCH)
    const points = contourLines(map, COASTLINE_LEVEL, 'heard').reduce((count, line) => count + line.points.length, 0)

    for (let pattern = 0; pattern < GRAIN_PATTERNS; pattern++) {
      const specks = grainSpecks(map, pattern)
      expect(specks).toHaveLength(points * 20)
      expect(Math.min(...specks.map((speck) => speck.size))).toBeGreaterThanOrEqual(1)
      expect(Math.max(...specks.map((speck) => speck.size))).toBeLessThanOrEqual(2.5)
    }
  })

  it.each([
    KESTREL_TRENCH,
    PETREL_GROTTO,
    HARRIER_WARREN,
  ])('should scatter every speck of $name round the rock\'s edge as sonar hears it, at one of four brightnesses', (layout) => {
    const map = new MissionMap(layout)
    const edge = contourLines(map, COASTLINE_LEVEL, 'heard').flatMap((line) => line.points)

    for (let pattern = 0; pattern < GRAIN_PATTERNS; pattern++) {
      const specks = grainSpecks(map, pattern)
      expect(specks.length).toBeGreaterThan(edge.length)
      // Every fortieth speck, to keep the search quick
      for (const speck of specks.filter((_, index) => index % 40 === 0)) {
        const nearest = Math.min(...edge.map((point) => Math.hypot(point.x - speck.x, point.y - speck.y)))
        expect(nearest).toBeLessThanOrEqual(GRAIN_SPREAD)
        expect([
          0,
          1,
          2,
          3,
        ]).toContain(speck.brightness)
        expect(speck.size).toBeGreaterThan(0)
      }
    }
  })
})
