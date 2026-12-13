/**
 * The sonar's grain: specks of echo scattered round the rock's edge as sonar hears it, thinning away from the edge,
 * the way a rock face returns a ping. A few fixed patterns take turns, one per ping, so the grain stirs each ping
 * without ever changing between runs. Specks lie in metres but are sized in CSS pixels, so the grain stays as fine
 * at every range; they are worked out once per map and pattern.
 */
import {COASTLINE_LEVEL, contourLines} from '@/components/displays/chart_contours'
import type {MissionMap} from '@/game/mission_map'
import {Random} from '@/game/random'

export const GRAIN_PATTERNS = 3 // patterns taking turns, one per ping
export const GRAIN_SPREAD = 22 // metres a speck may lie from the edge
const SPECKS_PER_POINT = 20 // specks scattered round each point of the edge
const SMALLEST_SPECK = 1 // CSS pixels across
const SPECK_SIZE_RANGE = 1.5 // CSS pixels a speck may be larger than the smallest
const BRIGHTNESSES = 4 // steps of brightness, 0 the faintest

/** One speck of echo */
export interface Speck {
  x: number // its centre, in metres across the map
  y: number // its centre, as a depth
  size: number // CSS pixels across, the same at every range
  brightness: number // from 0, the faintest, to BRIGHTNESSES - 1
}

const patternsByMap = new WeakMap<MissionMap, Map<number, Speck[]>>() // each map's specks, by pattern

/**
 * The specks of one pattern, worked out the first time they are asked for. Most lie close to the edge, and the
 * farther one lies, the fainter it tends to be; the specks on open water's side are left for the drawing to clip.
 * @param map The seabed.
 * @param pattern Any whole number, counted round the patterns, such as a ping's number.
 */
export function grainSpecks(map: MissionMap, pattern: number): Speck[] {
  const index = ((pattern % GRAIN_PATTERNS) + GRAIN_PATTERNS) % GRAIN_PATTERNS
  let byPattern = patternsByMap.get(map)
  if (byPattern === undefined) {
    byPattern = new Map()
    patternsByMap.set(map, byPattern)
  }
  const known = byPattern.get(index)
  if (known !== undefined) {
    return known
  }
  const random = new Random(index * 977 + 1)
  const specks: Speck[] = []
  for (const line of contourLines(map, COASTLINE_LEVEL, 'heard')) {
    for (const point of line.points) {
      for (let i = 0; i < SPECKS_PER_POINT; i++) {
        // The product of two draws keeps most specks near the edge
        const distance = random.next() * random.next() * GRAIN_SPREAD
        const angle = random.next() * Math.PI * 2
        const size = SMALLEST_SPECK + random.next() * SPECK_SIZE_RANGE
        const fading = 1 - distance / (GRAIN_SPREAD * 1.1)
        specks.push({
          x: point.x + Math.cos(angle) * distance,
          y: point.y + Math.sin(angle) * distance,
          size: size,
          brightness: Math.min(BRIGHTNESSES - 1, Math.floor(random.next() * BRIGHTNESSES * fading)),
        })
      }
    }
  }
  byPattern.set(index, specks)
  return specks
}
