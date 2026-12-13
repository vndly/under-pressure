import {describe, it, expect} from 'vitest'
import {COASTLINE_LEVEL, contourLines, type ContourLine} from '@/components/displays/chart_contours'
import {HARRIER_WARREN} from '@/game/harrier_warren_layout'
import {KESTREL_TRENCH} from '@/game/kestrel_trench_layout'
import {MissionMap, type Point} from '@/game/mission_map'
import {PETREL_GROTTO} from '@/game/petrel_grotto_layout'

/**
 * A small map of open water with the start and the dock in its top row, and the given rows of seabed under it.
 * @param seabed Rows of cells under the top row, as wide as it: '.' water, '#' charted rock, '%' rock missing from the chart.
 */
function smallMap(seabed: string[]): MissionMap {
  return new MissionMap({
    name: 'Test',
    cellSize: 10,
    rows: [
      'A........B',
      ...seabed,
    ],
    zones: [],
  })
}

/**
 * How far a point lies from the nearest edge between a charted rock cell and a cell that isn't, in metres.
 * @param map The seabed.
 * @param point The point, in metres.
 */
function distanceToRockEdge(map: MissionMap, point: Point): number {
  const cell = map.cellSize
  const isRock = (column: number, row: number): boolean => row >= 0 && map.cellKind(column, row) === 'rock'
  let nearest = Infinity
  for (let row = 0; row < map.rows; row++) {
    for (let column = 0; column < map.columns; column++) {
      if (!isRock(column, row)) {
        continue
      }
      // Each side of the rock cell that faces something else, as a segment
      const sides: [number, number, number, number, boolean][] = [
        [
          column,
          row,
          column + 1,
          row,
          !isRock(column, row - 1),
        ],
        [
          column,
          row + 1,
          column + 1,
          row + 1,
          row + 1 < map.rows && !isRock(column, row + 1),
        ],
        [
          column,
          row,
          column,
          row + 1,
          column > 0 && !isRock(column - 1, row),
        ],
        [
          column + 1,
          row,
          column + 1,
          row + 1,
          column + 1 < map.columns && !isRock(column + 1, row),
        ],
      ]
      for (const [
        fromColumn,
        fromRow,
        toColumn,
        toRow,
        facesWater,
      ] of sides) {
        if (!facesWater) {
          continue
        }
        const x = Math.max(fromColumn * cell, Math.min(toColumn * cell, point.x))
        const y = Math.max(fromRow * cell, Math.min(toRow * cell, point.y))
        nearest = Math.min(nearest, Math.hypot(point.x - x, point.y - y))
      }
    }
  }
  return nearest
}

/**
 * The lines that show on the map: a small map's water floor carries on below it, and the line along that floor stays out of sight.
 * @param map The seabed.
 * @param lines The lines.
 */
function linesOnMap(map: MissionMap, lines: ContourLine[]): ContourLine[] {
  return lines.filter((line) => line.points.some((point) => point.y <= map.height))
}

/**
 * Every point of some lines that falls on the map.
 * @param map The seabed.
 * @param lines The lines.
 */
function pointsOnMap(map: MissionMap, lines: ContourLine[]): Point[] {
  return lines.flatMap((line) => line.points).filter((point) => point.x >= 0 && point.x <= map.width && point.y >= 0 && point.y <= map.height)
}

/**
 * Whether a point lies inside some lines, each closed and filled even-odd, as the sonar scope fills them.
 * @param lines The lines.
 * @param point The point, in metres.
 */
function insideLines(lines: ContourLine[], point: Point): boolean {
  let inside = false
  for (const line of lines) {
    line.points.forEach((from, index) => {
      const to = line.points[(index + 1) % line.points.length]
      if (to !== undefined && from.y > point.y !== to.y > point.y && point.x < from.x + ((point.y - from.y) / (to.y - from.y)) * (to.x - from.x)) {
        inside = !inside
      }
    })
  }
  return inside
}

describe('chart_contours', () => {
  describe('contourLines', () => {
    it('should run the Kestrel trench\'s coastline past both edges of the chart, ending out of sight below its floor', () => {
      const map = new MissionMap(KESTREL_TRENCH)
      const lines = contourLines(map, COASTLINE_LEVEL)

      expect(lines.length).toBeGreaterThan(0)
      for (const line of lines) {
        const first = line.points[0]
        const last = line.points[line.points.length - 1]
        expect(line.closed || (first !== undefined && last !== undefined && first.y > map.height && last.y > map.height)).toBe(true)
      }
      const xs = lines.flatMap((line) => line.points.map((point) => point.x))
      expect(Math.min(...xs)).toBeLessThan(0)
      expect(Math.max(...xs)).toBeGreaterThan(map.width)
    })

    it('should keep the Kestrel trench\'s coastline within half a cell of the charted rock\'s edge', () => {
      const map = new MissionMap(KESTREL_TRENCH)
      const points = pointsOnMap(map, contourLines(map, COASTLINE_LEVEL))

      expect(points.length).toBeGreaterThan(100)
      for (const point of points) {
        expect(distanceToRockEdge(map, point)).toBeLessThanOrEqual(map.cellSize / 2)
      }
    })

    it('should go round a block of charted rock alone, rounding its corners', () => {
      const map = smallMap([
        '..........',
        '...####...',
        '...####...',
        '...####...',
        '..........',
      ])

      const lines = linesOnMap(map, contourLines(map, COASTLINE_LEVEL))

      expect(lines).toHaveLength(1)
      expect(lines[0]?.closed).toBe(true)
      const xs = lines[0]?.points.map((point) => point.x) ?? []
      const ys = lines[0]?.points.map((point) => point.y) ?? []
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(30)
      expect(Math.max(...xs)).toBeLessThanOrEqual(70)
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(20)
      expect(Math.max(...ys)).toBeLessThanOrEqual(50)
      // A rounded corner keeps clear of the block's square corner
      expect(lines[0]?.points.some((point) => point.x === 30 && point.y === 20)).toBe(false)
    })

    it('should leave rock missing from the chart off every line', () => {
      const map = smallMap([
        '..........',
        '...%%%%...',
        '...%%%%...',
        '...%%%%...',
        '..........',
      ])

      expect(linesOnMap(map, contourLines(map, COASTLINE_LEVEL))).toEqual([])
      expect(linesOnMap(map, contourLines(map, 1.5))).toEqual([])
    })

    it('should go round rock missing from the chart too on the seabed sonar hears, leaving the chart\'s lines as they were', () => {
      const map = smallMap([
        '..........',
        '...%%%%...',
        '...%%%%...',
        '...%%%%...',
        '..........',
      ])

      // The rock heard off the map's sides makes a line of its own along its edges
      const heard = linesOnMap(map, contourLines(map, COASTLINE_LEVEL, 'heard')).filter((line) => line.points.every((point) => point.x > 0 && point.x < map.width))
      expect(heard).toHaveLength(1)
      expect(heard[0]?.closed).toBe(true)
      expect(linesOnMap(map, contourLines(map, COASTLINE_LEVEL))).toEqual([])
    })

    it('should run the Kestrel trench\'s coastline as sonar hears it along both edges of the map wherever the water reaches them, as the hull hits rock there', () => {
      const map = new MissionMap(KESTREL_TRENCH)
      const points = contourLines(map, COASTLINE_LEVEL, 'heard').flatMap((line) => line.points)
      const edges = [
        {
          column: 0,
          x: 0,
        },
        {
          column: map.columns - 1,
          x: map.width,
        },
      ]

      for (const edge of edges) {
        const waterRows = Array.from({
          length: map.rows,
        }, (_, row) => row).filter((row) => map.cellKind(edge.column, row) === 'water')
        expect(waterRows.length).toBeGreaterThan(0)
        for (const row of waterRows) {
          const depth = (row + 0.5) * map.cellSize
          expect(map.isSolid(edge.x === 0 ? -1 : map.width + 1, depth)).toBe(true)
          expect(points.some((point) => Math.abs(point.x - edge.x) <= map.cellSize / 2 && Math.abs(point.y - depth) <= map.cellSize / 2)).toBe(true)
        }
      }
    })

    it.each([
      KESTREL_TRENCH,
      PETREL_GROTTO,
      HARRIER_WARREN,
    ])('should close every line of $name\'s coastline as sonar hears it round the rock, off the map\'s sides as far as the scope sees', (layout) => {
      const map = new MissionMap(layout)
      const lines = contourLines(map, COASTLINE_LEVEL, 'heard')

      expect(lines.every((line) => line.closed)).toBe(true)
      const start = map.start
      expect(insideLines(lines, start)).toBe(false)
      for (const depth of [
        10,
        start.y,
        map.height - 10,
      ]) {
        expect(insideLines(lines, {
          x: -200,
          y: depth,
        })).toBe(true)
        expect(insideLines(lines, {
          x: map.width + 200,
          y: depth,
        })).toBe(true)
      }
      // Every cell's centre, rock inside and water outside, but where the smoothed line cuts a corner
      for (let row = 0; row < map.rows; row++) {
        for (let column = 0; column < map.columns; column++) {
          const centre = {
            x: (column + 0.5) * map.cellSize,
            y: (row + 0.5) * map.cellSize,
          }
          const nearEdge = Array.from({
            length: 9,
          }, (_, i) => map.isSolid(centre.x + ((i % 3) - 1) * map.cellSize, centre.y + (Math.floor(i / 3) - 1) * map.cellSize)).some((solid) => solid !== map.isSolid(centre.x, centre.y))
          if (!nearEdge) {
            expect(insideLines(lines, centre)).toBe(map.isSolid(centre.x, centre.y))
          }
        }
      }
    })

    it('should draw the lines further from open water inside the rock, clear of its edge', () => {
      const map = new MissionMap(KESTREL_TRENCH)
      const points = pointsOnMap(map, contourLines(map, 1.5))

      expect(points.length).toBeGreaterThan(0)
      for (const point of points) {
        expect(map.isSolid(point.x, point.y)).toBe(true)
        expect(distanceToRockEdge(map, point)).toBeGreaterThan(map.cellSize * 0.4)
      }
    })

    it('should work out the lines of a map once, giving the same lines back after', () => {
      const map = new MissionMap(KESTREL_TRENCH)

      expect(contourLines(map, COASTLINE_LEVEL)).toBe(contourLines(map, COASTLINE_LEVEL))
      expect(contourLines(map, 1.5)).not.toBe(contourLines(map, COASTLINE_LEVEL))
    })
  })
})
