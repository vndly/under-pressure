import {describe, it, expect} from 'vitest'
import {resolveBalance} from '@/game/balance'
import {RESOURCES, type ResourceKind} from '@/game/catalog'
import {MAP_IDS, MAP_LAYOUTS} from '@/game/map_catalog'
import {MissionMap, type MapLayout, type Point} from '@/game/mission_map'
import {SubmarineBody} from '@/game/submarine_body'

const TINY: MapLayout = {
  name: 'Tiny',
  cellSize: 10,
  rows: [
    'A..*',
    '..%m',
    '##BB',
  ],
  zones: [
    {
      label: 'methaneSeeps',
      resource: 'methane',
      column: 3,
      row: 1,
      columns: 1,
      rows: 1,
    },
  ],
}

const BALANCE = resolveBalance(1) // the rules the boat moves by; the distances below are the same for every crew
const STEP = 2.5 // metres between the boat centres the reachability search tries
const NEIGHBOUR_STEPS: readonly Point[] = [
  {
    x: 1,
    y: 0,
  },
  {
    x: -1,
    y: 0,
  },
  {
    x: 0,
    y: 1,
  },
  {
    x: 0,
    y: -1,
  },
] // the lattice steps the search takes from each place: across and down, both ways

/**
 * Every place, on a STEP-metre lattice, that the boat's centre can get to from the start: its hull clear of rock,
 * below the surface clearance and, unless told, never close enough to a mine to set it off.
 * @param map The seabed.
 * @param avoidMines Whether to keep clear of mines; false for the shape of the caves alone.
 */
function reachableCentres(map: MissionMap, avoidMines = true): Point[] {
  const reachX = SubmarineBody.HALF_LENGTH + BALANCE.mineRadius
  const reachY = SubmarineBody.HALF_HEIGHT + BALANCE.mineRadius
  const columns = Math.floor(map.width / STEP)
  const rows = Math.floor(map.height / STEP)
  const open = (column: number, row: number): boolean => {
    const x = column * STEP
    const y = row * STEP
    return y >= BALANCE.surfaceClearance
      && SubmarineBody.fitsAt(x, y, map)
      && (!avoidMines || map.mines.every((mine) => ((mine.x - x) / reachX) ** 2 + ((mine.y - y) / reachY) ** 2 > 1))
  }
  const start = Math.round(map.start.y / STEP) * columns + Math.round(map.start.x / STEP)
  const seen = new Set([start])
  const queue = [start]
  for (let head = 0; head < queue.length; head++) {
    const index = queue[head] ?? start
    const column = index % columns
    const row = Math.floor(index / columns)
    for (const step of NEIGHBOUR_STEPS) {
      const neighbourColumn = column + step.x
      const neighbourRow = row + step.y
      const neighbour = neighbourRow * columns + neighbourColumn
      if (neighbourColumn < 0 || neighbourColumn >= columns || neighbourRow < 0 || neighbourRow >= rows || seen.has(neighbour) || !open(neighbourColumn, neighbourRow)) {
        continue
      }
      seen.add(neighbour)
      queue.push(neighbour)
    }
  }
  return [...seen].map((index) => ({
    x: (index % columns) * STEP,
    y: Math.floor(index / columns) * STEP,
  }))
}

/**
 * For each cave below the depth limit, the number of separate openings by which the boat can rise out of it above the
 * limit: a cave with two openings is a passage the boat would have to cross below the limit.
 * @param reached The places the boat's centre gets to, from reachableCentres, mines ignored: a mine in a cave's mouth
 * doesn't make it two.
 * @param depthLimit Metres: below it the hull takes damage.
 */
function deepCaveOpenings(reached: readonly Point[], depthLimit: number): number[] {
  const key = (point: Point) => `${Math.round(point.x / STEP)},${Math.round(point.y / STEP)}`
  const places = new Map(reached.map((point) => [
    key(point),
    point,
  ]))
  const neighbours = (point: Point): Point[] => NEIGHBOUR_STEPS
    .map((step) => places.get(key({
      x: point.x + step.x * STEP,
      y: point.y + step.y * STEP,
    })))
    .filter((neighbour) => neighbour !== undefined)
  // Splits places into groups joined through one another, each grown from a seed by the given test
  const groups = (seeds: readonly Point[], belongs: (point: Point) => boolean): Point[][] => {
    const grouped = new Set<string>()
    const found: Point[][] = []
    for (const seed of seeds) {
      if (grouped.has(key(seed))) {
        continue
      }
      grouped.add(key(seed))
      const group = [seed]
      for (let head = 0; head < group.length; head++) {
        for (const neighbour of neighbours(group[head] ?? seed)) {
          if (belongs(neighbour) && !grouped.has(key(neighbour))) {
            grouped.add(key(neighbour))
            group.push(neighbour)
          }
        }
      }
      found.push(group)
    }
    return found
  }
  const deep = (point: Point) => point.y > depthLimit
  return groups(reached.filter(deep), deep).map((cave) => {
    const openings = new Map<string, Point>()
    for (const place of cave) {
      for (const neighbour of neighbours(place).filter((point) => !deep(point))) {
        openings.set(key(neighbour), neighbour)
      }
    }
    const isOpening = (point: Point) => openings.has(key(point))
    return groups([...openings.values()], isOpening).length
  })
}

describe('MissionMap', () => {
  it('should place the start, destination, mines, deposits and zones in metres', () => {
    const map = new MissionMap(TINY)

    expect(map.start).toEqual({
      x: 5,
      y: 5,
    })
    expect(map.destination).toEqual({
      x: 20,
      y: 20,
      width: 20,
      height: 10,
    })
    expect(map.mines).toEqual([
      {
        id: 1,
        x: 35,
        y: 5,
      },
    ])
    expect(map.deposits).toEqual([
      {
        id: 2,
        resource: 'methane',
        x: 35,
        y: 15,
      },
    ])
    expect(map.zones[0]).toEqual({
      label: 'methaneSeeps',
      resource: 'methane',
      x: 30,
      y: 10,
      width: 10,
      height: 10,
    })
    expect(map.width).toBe(40)
    expect(map.height).toBe(30)
  })

  describe('isSolid', () => {
    it('should treat charted and uncharted rock as solid, and water, mines and deposits as open', () => {
      const map = new MissionMap(TINY)

      expect(map.isSolid(5, 25)).toBe(true)
      expect(map.isSolid(25, 15)).toBe(true)
      expect(map.isSolid(15, 15)).toBe(false)
      expect(map.isSolid(35, 5)).toBe(false)
      expect(map.isSolid(35, 15)).toBe(false)
    })

    it('should treat everything beyond the map edges as rock, but not above the surface', () => {
      const map = new MissionMap(TINY)

      expect(map.isSolid(-1, 5)).toBe(true)
      expect(map.isSolid(41, 5)).toBe(true)
      expect(map.isSolid(5, 31)).toBe(true)
      expect(map.isSolid(15, -5)).toBe(false)
    })
  })

  describe('cellKind', () => {
    it('should tell charted rock from rock the chart is missing', () => {
      const map = new MissionMap(TINY)

      expect(map.cellKind(0, 2)).toBe('rock')
      expect(map.cellKind(2, 1)).toBe('hiddenRock')
      expect(map.cellKind(1, 1)).toBe('water')
    })
  })

  it('should refuse a map with rows of different widths', () => {
    expect(() => new MissionMap({
      ...TINY,
      rows: [
        'A..B',
        '..',
      ],
    })).toThrow('row 1')
  })

  it('should refuse a map without a start or a destination', () => {
    expect(() => new MissionMap({
      ...TINY,
      rows: ['...B'],
    })).toThrow('no start')
    expect(() => new MissionMap({
      ...TINY,
      rows: ['A...'],
    })).toThrow('no destination')
  })

  describe.each(MAP_IDS.map((id) => MAP_LAYOUTS[id]))('$name', (layout) => {
    it('should parse with deposits of every resource and a start in open water', () => {
      const map = new MissionMap(layout)
      const resources = new Set(map.deposits.map((deposit) => deposit.resource))

      expect(resources).toEqual(new Set([
        'methane',
        'nickel',
        'cobalt',
        'gold',
        'platinum',
      ]))
      expect(map.isSolid(map.start.x, map.start.y)).toBe(false)
      expect(map.mines.length).toBeGreaterThan(5)
    })

    it('should start the boat as on Kestrel trench, the seabed 37.5 m under it, so the first ping shows rock', () => {
      const map = new MissionMap(layout)
      const kestrel = new MissionMap(MAP_LAYOUTS.kestrel)
      const seabedBelow = (from: MissionMap) => {
        let depth = from.start.y
        while (!from.isSolid(from.start.x, depth)) {
          depth += 0.5
        }
        return depth - from.start.y
      }

      expect(map.start).toEqual(kestrel.start)
      expect(seabedBelow(map)).toBeCloseTo(37.5, 0)
      expect(seabedBelow(map)).toBeLessThan(BALANCE.sonarRange)
    })

    it('should lay every dearer resource deeper than all of a cheaper one, the cobalt above the depth limit and the gold and platinum below it', () => {
      const map = new MissionMap(layout)
      const depths = RESOURCES.map((resource) => map.deposits.filter((deposit) => deposit.resource === resource).map((deposit) => deposit.y))

      for (let i = 1; i < depths.length; i++) {
        expect(Math.min(...(depths[i] ?? []))).toBeGreaterThan(Math.max(...(depths[i - 1] ?? [])))
      }
      const depthLimit = resolveBalance(1).depthLimit
      expect(map.deposits.filter((deposit) => deposit.resource === 'cobalt').every((deposit) => deposit.y < depthLimit)).toBe(true)
      expect(map.deposits.filter((deposit) => deposit.resource === 'gold').every((deposit) => deposit.y > depthLimit)).toBe(true)
      expect(map.deposits.filter((deposit) => deposit.resource === 'platinum').every((deposit) => deposit.y > depthLimit)).toBe(true)
    })

    it('should rest every deposit on rock, with open water above it, inside a zone of its own resource', () => {
      const map = new MissionMap(layout)

      for (const deposit of map.deposits) {
        const column = Math.floor(deposit.x / map.cellSize)
        const row = Math.floor(deposit.y / map.cellSize)
        expect(map.cellKind(column, row + 1)).not.toBe('water')
        expect(map.cellKind(column, row - 1)).toBe('water')
        expect(map.zones.some((zone) => zone.resource === deposit.resource && MissionMap.contains(deposit, zone))).toBe(true)
      }
    })

    it('should keep five deposits each of methane, nickel and cobalt, four of gold and two of platinum', () => {
      const map = new MissionMap(layout)
      const count = (resource: ResourceKind) => map.deposits.filter((deposit) => deposit.resource === resource).length

      expect(RESOURCES.map(count)).toEqual([
        5,
        5,
        5,
        4,
        2,
      ])
    })

    it('should let the boat reach the dock and come within the arm\'s reach of every deposit without setting off a mine', () => {
      const map = new MissionMap(layout)
      const reached = reachableCentres(map)

      expect(reached.some((centre) => MissionMap.contains(centre, map.destination))).toBe(true)
      for (const deposit of map.deposits) {
        expect(reached.some((centre) => Math.hypot(centre.x - deposit.x, centre.y - deposit.y) <= BALANCE.armReach), `${deposit.resource} at ${deposit.x}, ${deposit.y}`).toBe(true)
      }
    })

    it('should never make the boat cross below the depth limit: every cave below it opens to shallower water in one place', () => {
      const map = new MissionMap(layout)
      const openings = deepCaveOpenings(reachableCentres(map, false), BALANCE.depthLimit)

      expect(openings.length).toBeGreaterThan(0)
      expect(openings.every((count) => count === 1), `openings of each cave: ${openings.join(', ')}`).toBe(true)
    })
  })
})
