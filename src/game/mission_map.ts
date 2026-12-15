/**
 * The seabed a mission takes place on, parsed from a hand-drawn character grid.
 */
import type {ResourceKind} from '@/game/catalog'
import type {MessageKey} from '@/language/translate'

/** What the chart calls a charted area: the name of its line in the dictionaries, after `zone.` */
export type ZoneLabel = {[Key in MessageKey]: Key extends `zone.${infer Label}` ? Label : never}[MessageKey]

/** A hand-drawn map: one character per cell, rows from the surface down */
export interface MapLayout {
  name: string // what the mission is called on screen
  cellSize: number // metres each character covers, across and down
  rows: readonly string[] // '.' water, '#' charted rock, '%' rock missing from the chart, '*' mine,
  // 'm' 'n' 'c' 'g' 'p' methane, nickel, cobalt, gold and platinum deposits, 'A' the start, 'B' the destination
  zones: readonly ZoneLayout[] // charted areas where a resource is found, in cells
}

/** A charted resource area, in cells */
export interface ZoneLayout {
  label: ZoneLabel // what the chart calls the area, by its line in the dictionaries
  resource: ResourceKind // what is found there
  column: number // left edge
  row: number // top edge
  columns: number // width
  rows: number // height
}

/** A rectangle in metres */
export interface Area {
  x: number // left edge
  y: number // top edge, as a depth
  width: number // across
  height: number // down
}

/** A charted resource area, in metres */
export interface Zone extends Area {
  label: ZoneLabel // what the chart calls the area, by its line in the dictionaries
  resource: ResourceKind // what is found there
}

/** A point in metres: x across the map, y as a depth */
export interface Point {
  x: number // metres from the map's left edge
  y: number // metres below the surface
}

/** A deposit as the map places it */
export interface DepositLayout extends Point {
  id: number // unique within the map
  resource: ResourceKind // what the arm pulls out of it
}

/** A mine as the map places it */
export interface MineLayout extends Point {
  id: number // unique within the map
}

/** What fills a cell */
export type CellKind = 'water' | 'rock' | 'hiddenRock'

const RESOURCE_SYMBOLS: Record<string, ResourceKind> = {
  m: 'methane',
  n: 'nickel',
  c: 'cobalt',
  g: 'gold',
  p: 'platinum',
}

/**
 * The seabed of one mission: which cells are rock, where the start, destination, mines and deposits are,
 * and the points sonar sees on rock faces.
 */
export class MissionMap {
  readonly name: string // what the mission is called on screen
  readonly cellSize: number // metres per cell
  readonly columns: number // cells across
  readonly rows: number // cells down
  readonly cells: readonly CellKind[] // row by row, from the surface down
  readonly start: Point // where the boat sets off
  readonly destination: Area // where the boat must arrive
  readonly mines: readonly MineLayout[] // every mine
  readonly deposits: readonly DepositLayout[] // every deposit
  readonly zones: readonly Zone[] // charted resource areas

  /**
   * Parses a layout.
   * @param layout The hand-drawn map; every row must be as wide as the first, with one 'A' and at least one 'B'.
   */
  constructor(layout: MapLayout) {
    const firstRow = layout.rows[0]
    if (firstRow === undefined) {
      throw new Error(`Map ${layout.name} has no rows`)
    }
    this.name = layout.name
    this.cellSize = layout.cellSize
    this.columns = firstRow.length
    this.rows = layout.rows.length

    const cells: CellKind[] = []
    const mines: MineLayout[] = []
    const deposits: DepositLayout[] = []
    const destinationCells: Point[] = []
    let start: Point | null = null
    let nextId = 1

    for (let row = 0; row < layout.rows.length; row++) {
      const line = layout.rows[row] ?? ''
      if (line.length !== this.columns) {
        throw new Error(`Map ${layout.name} row ${row} is ${line.length} cells wide, not ${this.columns}`)
      }
      for (let column = 0; column < line.length; column++) {
        const symbol = line.charAt(column)
        const centre = this.cellCentre(column, row)
        const resource = RESOURCE_SYMBOLS[symbol]
        cells.push(symbol === '#' ? 'rock' : symbol === '%' ? 'hiddenRock' : 'water')
        if (symbol === 'A') {
          start = centre
        } else if (symbol === 'B') {
          destinationCells.push(centre)
        } else if (symbol === '*') {
          mines.push({
            id: nextId++,
            x: centre.x,
            y: centre.y,
          })
        } else if (resource !== undefined) {
          deposits.push({
            id: nextId++,
            resource: resource,
            x: centre.x,
            y: centre.y,
          })
        }
      }
    }

    if (start === null) {
      throw new Error(`Map ${layout.name} has no start`)
    }
    if (destinationCells.length === 0) {
      throw new Error(`Map ${layout.name} has no destination`)
    }
    this.cells = cells
    this.start = start
    this.mines = mines
    this.deposits = deposits
    this.destination = this.boundingArea(destinationCells)
    this.zones = layout.zones.map((zone) => ({
      label: zone.label,
      resource: zone.resource,
      x: zone.column * this.cellSize,
      y: zone.row * this.cellSize,
      width: zone.columns * this.cellSize,
      height: zone.rows * this.cellSize,
    }))
  }

  /** The map's width in metres */
  get width(): number {
    return this.columns * this.cellSize
  }

  /** The map's depth in metres */
  get height(): number {
    return this.rows * this.cellSize
  }

  /**
   * What fills a cell; anything off the map counts as charted rock.
   * @param column Cells from the left edge.
   * @param row Cells from the surface.
   */
  cellKind(column: number, row: number): CellKind {
    if (column < 0 || row < 0 || column >= this.columns || row >= this.rows) {
      return 'rock'
    }
    return this.cells[row * this.columns + column] ?? 'rock'
  }

  /**
   * Whether a point is inside rock, charted or not. Above the surface counts as open water.
   * @param x Metres from the left edge.
   * @param y Metres below the surface.
   */
  isSolid(x: number, y: number): boolean {
    const row = y < 0 ? 0 : Math.floor(y / this.cellSize)
    return this.cellKind(Math.floor(x / this.cellSize), row) !== 'water'
  }

  /**
   * Whether a point lies in an area.
   * @param point The point to test.
   * @param area The area.
   */
  static contains(point: Point, area: Area): boolean {
    return point.x >= area.x && point.x <= area.x + area.width && point.y >= area.y && point.y <= area.y + area.height
  }

  /**
   * The centre of a cell, in metres.
   * @param column Cells from the left edge.
   * @param row Cells from the surface.
   */
  private cellCentre(column: number, row: number): Point {
    return {
      x: (column + 0.5) * this.cellSize,
      y: (row + 0.5) * this.cellSize,
    }
  }

  /**
   * The smallest area that covers whole cells around the given cell centres.
   * @param centres Cell centres, at least one.
   */
  private boundingArea(centres: readonly Point[]): Area {
    const half = this.cellSize / 2
    const xs = centres.map((centre) => centre.x)
    const ys = centres.map((centre) => centre.y)
    const left = Math.min(...xs) - half
    const top = Math.min(...ys) - half
    return {
      x: left,
      y: top,
      width: Math.max(...xs) + half - left,
      height: Math.max(...ys) + half - top,
    }
  }
}
