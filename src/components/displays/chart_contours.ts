/**
 * The seabed's contour lines: the rock's coastline, traced round the rock and rounded off, and the fainter lines
 * inside it, each a set distance from open water. The chart's lines leave out rock missing from the chart; the
 * sonar's take it in, and all the rock off the map's sides, as the hull hits rock there: their lines close round it a
 * map's breadth out and down, past anything the scope shows. The water above the surface counts as open. Lines are
 * in metres and worked out once per map, seabed and distance.
 */
import type {MissionMap, Point} from '@/game/mission_map'

export const COASTLINE_LEVEL = 0.5 // cells from open water: the rock's edge, half way between a rock cell's centre and a water cell's

// Cells the distance field reaches beyond the map's left and right edges and below its floor, so the rock there
// carries on and the lines close off or end out of sight
const FIELD_PADDING = 4

// How far a line may stray when its cell corners are pruned, and how far apart the points it is then rebuilt from lie,
// as shares of a cell
const SIMPLIFY_TOLERANCE = 0.45
const RESAMPLE_SPACING = 0.9

// Rounds of corner cutting that smooth each line
const SMOOTHING_ROUNDS = 3

/** Which rock the lines go round: the charted rock alone, as the chart shows it, or all of it, as sonar hears it */
export type Seabed = 'charted' | 'heard'

/** A line on the chart */
export interface ContourLine {
  points: Point[] // in metres: x across the map, y as a depth
  closed: boolean // whether the last point joins back to the first
}

/** How far each cell is from open water, over the map and its padding */
interface DistanceField {
  values: number[] // cells from open water, row by row; 0 for water
  columns: number // field cells across
  rows: number // field cells down
}

/** The sides of a cell of the field, where a line crosses */
type CellSide = 'top' | 'right' | 'bottom' | 'left'

// For each pattern of a cell's corners above the level (8 top left, 4 top right, 2 bottom right, 1 bottom left),
// the sides the line crosses between; the two saddle patterns, 5 and 10, are settled by the cell's middle
const SIDES_BY_PATTERN: Partial<Record<number, [CellSide, CellSide][]>> = {
  1: [
    [
      'left',
      'bottom',
    ],
  ],
  2: [
    [
      'bottom',
      'right',
    ],
  ],
  3: [
    [
      'left',
      'right',
    ],
  ],
  4: [
    [
      'top',
      'right',
    ],
  ],
  6: [
    [
      'top',
      'bottom',
    ],
  ],
  7: [
    [
      'left',
      'top',
    ],
  ],
  8: [
    [
      'left',
      'top',
    ],
  ],
  9: [
    [
      'top',
      'bottom',
    ],
  ],
  11: [
    [
      'top',
      'right',
    ],
  ],
  12: [
    [
      'left',
      'right',
    ],
  ],
  13: [
    [
      'bottom',
      'right',
    ],
  ],
  14: [
    [
      'left',
      'bottom',
    ],
  ],
}

const fields = new WeakMap<MissionMap, Map<Seabed, DistanceField>>() // each map's distance fields, worked out once per seabed
const linesByMap = new WeakMap<MissionMap, Map<string, ContourLine[]>>() // each map's lines, by seabed and distance from open water

/**
 * The contour lines a distance from open water: the coastline at COASTLINE_LEVEL, lines further inside the rock above it.
 * The same map, seabed and distance give back the same lines, worked out only the first time. Sonar's lines are all
 * closed round the rock, so a fill covers the rock.
 * @param map The seabed.
 * @param level Cells from open water.
 * @param seabed The charted rock alone (the default), or all of it.
 */
export function contourLines(map: MissionMap, level: number, seabed: Seabed = 'charted'): ContourLine[] {
  let byLevel = linesByMap.get(map)
  if (byLevel === undefined) {
    byLevel = new Map()
    linesByMap.set(map, byLevel)
  }
  const key = `${seabed} ${level}`
  const known = byLevel.get(key)
  if (known !== undefined) {
    return known
  }
  const smoothed = traceLevel(map, level, seabed).map((line) => smooth(resample(simplify(line, map.cellSize * SIMPLIFY_TOLERANCE), map.cellSize * RESAMPLE_SPACING), SMOOTHING_ROUNDS))
  const lines = seabed === 'heard' ? smoothed.map((line) => closedRoundRock(map, line)) : smoothed
  byLevel.set(key, lines)
  return lines
}

/**
 * A line of sonar's seabed closed round the rock beyond it. Its open ends lie at the surface past the field's sides,
 * where the rock off the map carries on: each end runs on along the surface a map's breadth out, its points as close
 * as the line's own so the grain follows it, then down past the floor, and the two join under the map.
 * @param map The seabed.
 * @param line The line, closed or open.
 */
function closedRoundRock(map: MissionMap, line: ContourLine): ContourLine {
  const first = line.points[0]
  const last = line.points[line.points.length - 1]
  if (line.closed || first === undefined || last === undefined) {
    return line
  }
  const margin = Math.max(map.width, map.height)
  const bottom = map.height + margin
  /**
   * Where the surface beyond an end stops: a margin past the map's side nearer the end.
   * @param end The end.
   */
  const beyond = (end: Point): Point => ({
    x: end.x < map.width / 2 ? -margin : map.width + margin,
    y: end.y,
  })
  const outward = resample({
    points: [
      last,
      beyond(last),
    ],
    closed: false,
  }, map.cellSize * RESAMPLE_SPACING).points
  const inward = resample({
    points: [
      beyond(first),
      first,
    ],
    closed: false,
  }, map.cellSize * RESAMPLE_SPACING).points
  return {
    points: [
      ...line.points,
      ...outward.slice(1),
      {
        x: beyond(last).x,
        y: bottom,
      },
      {
        x: beyond(first).x,
        y: bottom,
      },
      ...inward.slice(0, -1),
    ],
    closed: true,
  }
}

/**
 * Whether a cell of the field is rock of the seabed traced: the map's floor carries on into the padding below, and
 * above the surface is open water. Off the map's sides, the chart's edge columns carry on, as the chart shows only
 * the map; sonar hears all of it as rock, as the hull hits it.
 * @param map The seabed.
 * @param column The field's column, the padding included.
 * @param row The field's row.
 * @param seabed The charted rock alone, or all of it.
 */
function isFieldRock(map: MissionMap, column: number, row: number, seabed: Seabed): boolean {
  if (row < 0) {
    return false
  }
  const offSide = column < FIELD_PADDING || column >= FIELD_PADDING + map.columns
  if (offSide && seabed === 'heard') {
    return true
  }
  const mapColumn = Math.max(0, Math.min(map.columns - 1, column - FIELD_PADDING))
  const kind = map.cellKind(mapColumn, Math.min(map.rows - 1, row))
  return kind === 'rock' || (seabed === 'heard' && kind === 'hiddenRock')
}

/**
 * How far every cell of the map and its padding is from open water, in cells, worked out once per map and seabed.
 * Rock is never counted further than its depth in cells plus one, as the surface above is open water too.
 * @param map The seabed.
 * @param seabed The charted rock alone, or all of it.
 */
function distanceField(map: MissionMap, seabed: Seabed): DistanceField {
  let bySeabed = fields.get(map)
  if (bySeabed === undefined) {
    bySeabed = new Map()
    fields.set(map, bySeabed)
  }
  const known = bySeabed.get(seabed)
  if (known !== undefined) {
    return known
  }
  const columns = map.columns + FIELD_PADDING * 2
  const rows = map.rows + FIELD_PADDING
  const water: [number, number][] = []
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      if (!isFieldRock(map, column, row, seabed)) {
        water.push([
          column,
          row,
        ])
      }
    }
  }
  const values: number[] = []
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      if (!isFieldRock(map, column, row, seabed)) {
        values.push(0)
        continue
      }
      let nearest = row + 1
      for (const [
        waterColumn,
        waterRow,
      ] of water) {
        nearest = Math.min(nearest, Math.hypot(waterColumn - column, waterRow - row))
      }
      values.push(nearest)
    }
  }
  const field: DistanceField = {
    values: values,
    columns: columns,
    rows: rows,
  }
  bySeabed.set(seabed, field)
  return field
}

/**
 * Traces the field where it crosses a level, cell by cell, and joins the pieces into lines through the cells' centres.
 * Below the field's floor counts as rock. Beyond its sides counts as water on the chart's seabed, so its lines close
 * or end below the floor; on sonar's, the field's side columns carry on, as all rock there, so its lines end at the
 * surface beyond the field's sides, for `contourLines` to close round the rock.
 * @param map The seabed.
 * @param level Cells from open water.
 * @param seabed The charted rock alone, or all of it.
 */
function traceLevel(map: MissionMap, level: number, seabed: Seabed): ContourLine[] {
  const field = distanceField(map, seabed)
  const cellSize = map.cellSize
  /**
   * The field's value at a cell corner.
   * @param column The field's column.
   * @param row The field's row.
   */
  const valueAt = (column: number, row: number): number => {
    if (row < 0) {
      return 0
    }
    if (row >= field.rows) {
      return level + 1
    }
    if (column < 0 || column >= field.columns) {
      if (seabed === 'charted') {
        return 0
      }
      return field.values[row * field.columns + Math.max(0, Math.min(field.columns - 1, column))] ?? 0
    }
    return field.values[row * field.columns + column] ?? 0
  }
  const points = new Map<string, Point>() // where the field crosses the level on each edge between two corners
  /**
   * The point where the level crosses the edge between two corners, named so neighbouring cells share it.
   * @param fromColumn The first corner's column.
   * @param fromRow The first corner's row.
   * @param toColumn The second corner's column.
   * @param toRow The second corner's row.
   */
  const crossing = (fromColumn: number, fromRow: number, toColumn: number, toRow: number): string => {
    const key = `${fromColumn},${fromRow}:${toColumn},${toRow}`
    if (!points.has(key)) {
      const from = valueAt(fromColumn, fromRow)
      const to = valueAt(toColumn, toRow)
      const share = to === from ? 0.5 : (level - from) / (to - from)
      points.set(key, {
        x: (fromColumn + (toColumn - fromColumn) * share - FIELD_PADDING + 0.5) * cellSize,
        y: (fromRow + (toRow - fromRow) * share + 0.5) * cellSize,
      })
    }
    return key
  }
  const neighbours = new Map<string, string[]>() // the points each point is joined to
  /**
   * Joins two points with a piece of line.
   * @param from One point.
   * @param to The other.
   */
  const join = (from: string, to: string): void => {
    neighbours.set(from, [
      ...neighbours.get(from) ?? [],
      to,
    ])
    neighbours.set(to, [
      ...neighbours.get(to) ?? [],
      from,
    ])
  }
  for (let row = -1; row < field.rows; row++) {
    for (let column = -1; column < field.columns; column++) {
      const topLeft = valueAt(column, row)
      const topRight = valueAt(column + 1, row)
      const bottomRight = valueAt(column + 1, row + 1)
      const bottomLeft = valueAt(column, row + 1)
      const pattern = (topLeft > level ? 8 : 0) + (topRight > level ? 4 : 0) + (bottomRight > level ? 2 : 0) + (bottomLeft > level ? 1 : 0)
      const sides: Record<CellSide, () => string> = {
        top: () => crossing(column, row, column + 1, row),
        right: () => crossing(column + 1, row, column + 1, row + 1),
        bottom: () => crossing(column, row + 1, column + 1, row + 1),
        left: () => crossing(column, row, column, row + 1),
      }
      let pairs = SIDES_BY_PATTERN[pattern] ?? []
      if (pattern === 5 || pattern === 10) {
        const middleAbove = (topLeft + topRight + bottomRight + bottomLeft) / 4 > level
        const cutsTopLeft = pattern === 5 ? middleAbove : !middleAbove
        pairs = cutsTopLeft
          ? [
            [
              'left',
              'top',
            ],
            [
              'bottom',
              'right',
            ],
          ]
          : [
            [
              'top',
              'right',
            ],
            [
              'left',
              'bottom',
            ],
          ]
      }
      for (const [
        first,
        second,
      ] of pairs) {
        join(sides[first](), sides[second]())
      }
    }
  }
  return joinPieces(neighbours, points)
}

/**
 * Follows the joined points into lines: first from every loose end, then round every loop left.
 * @param neighbours The points each point is joined to.
 * @param points Where each point is.
 */
function joinPieces(neighbours: Map<string, string[]>, points: Map<string, Point>): ContourLine[] {
  const visited = new Set<string>()
  const lines: ContourLine[] = []
  /**
   * Walks from a point along points not yet visited, as far as the line goes.
   * @param start The point to start from.
   */
  const follow = (start: string): ContourLine => {
    const keys = [start]
    visited.add(start)
    let current = start
    for (;;) {
      const next = (neighbours.get(current) ?? []).find((candidate) => !visited.has(candidate))
      if (next === undefined) {
        break
      }
      visited.add(next)
      keys.push(next)
      current = next
    }
    return {
      points: keys.map((key) => points.get(key) ?? {
        x: 0,
        y: 0,
      }),
      closed: keys.length > 2 && (neighbours.get(current) ?? []).includes(start),
    }
  }
  for (const [
    key,
    joined,
  ] of neighbours) {
    if (joined.length === 1 && !visited.has(key)) {
      lines.push(follow(key))
    }
  }
  for (const key of neighbours.keys()) {
    if (!visited.has(key)) {
      lines.push(follow(key))
    }
  }
  return lines.filter((line) => line.points.length > 1)
}

/**
 * Drops the points of a run that keep within a distance of the straight line between its ends (Douglas–Peucker),
 * so the cell corners go and only the shape stays.
 * @param points The run, its ends kept.
 * @param tolerance How far a dropped point may lie from the line, in metres.
 */
function prune(points: Point[], tolerance: number): Point[] {
  const first = points[0]
  const last = points[points.length - 1]
  if (points.length < 3 || first === undefined || last === undefined) {
    return points
  }
  const dx = last.x - first.x
  const dy = last.y - first.y
  const length = Math.hypot(dx, dy)
  let farthest = 0
  let farthestAt = 0
  for (let i = 1; i < points.length - 1; i++) {
    const point = points[i]
    if (point === undefined) {
      continue
    }
    const distance = length === 0 ? Math.hypot(point.x - first.x, point.y - first.y) : Math.abs(dx * (first.y - point.y) - dy * (first.x - point.x)) / length
    if (distance > farthest) {
      farthest = distance
      farthestAt = i
    }
  }
  if (farthest <= tolerance) {
    return [
      first,
      last,
    ]
  }
  const before = prune(points.slice(0, farthestAt + 1), tolerance)
  const after = prune(points.slice(farthestAt), tolerance)
  return [
    ...before.slice(0, -1),
    ...after,
  ]
}

/**
 * A line with the points it doesn't need dropped.
 * @param line The line.
 * @param tolerance How far a dropped point may lie from the line left, in metres.
 */
function simplify(line: ContourLine, tolerance: number): ContourLine {
  if (!line.closed) {
    return {
      points: prune(line.points, tolerance),
      closed: false,
    }
  }
  const first = line.points[0]
  if (first === undefined) {
    return line
  }
  return {
    points: prune([
      ...line.points,
      first,
    ], tolerance).slice(0, -1),
    closed: true,
  }
}

/**
 * A line rebuilt from points spread evenly along it, so the smoothing rounds every stretch alike.
 * @param line The line.
 * @param spacing The most metres between two points.
 */
function resample(line: ContourLine, spacing: number): ContourLine {
  const spread: Point[] = []
  const count = line.points.length
  const segments = line.closed ? count : count - 1
  for (let i = 0; i < segments; i++) {
    const from = line.points[i]
    const to = line.points[(i + 1) % count]
    if (from === undefined || to === undefined) {
      continue
    }
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / spacing))
    for (let step = 0; step < steps; step++) {
      spread.push({
        x: from.x + ((to.x - from.x) * step) / steps,
        y: from.y + ((to.y - from.y) * step) / steps,
      })
    }
  }
  const last = line.points[count - 1]
  if (!line.closed && last !== undefined) {
    spread.push(last)
  }
  return {
    points: spread,
    closed: line.closed,
  }
}

/**
 * A line with its corners cut, round after round (Chaikin): each stretch keeps its middle half. An open line keeps its ends.
 * @param line The line.
 * @param rounds How many times to cut the corners.
 */
function smooth(line: ContourLine, rounds: number): ContourLine {
  let points = line.points
  for (let round = 0; round < rounds; round++) {
    const cut: Point[] = []
    const count = points.length
    const segments = line.closed ? count : count - 1
    const first = points[0]
    if (!line.closed && first !== undefined) {
      cut.push(first)
    }
    for (let i = 0; i < segments; i++) {
      const from = points[i]
      const to = points[(i + 1) % count]
      if (from === undefined || to === undefined) {
        continue
      }
      cut.push({
        x: from.x * 0.75 + to.x * 0.25,
        y: from.y * 0.75 + to.y * 0.25,
      }, {
        x: from.x * 0.25 + to.x * 0.75,
        y: from.y * 0.25 + to.y * 0.75,
      })
    }
    const last = points[count - 1]
    if (!line.closed && last !== undefined) {
      cut.push(last)
    }
    points = cut
  }
  return {
    points: points,
    closed: line.closed,
  }
}
