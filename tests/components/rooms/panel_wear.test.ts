import {describe, it, expect} from 'vitest'
import {panelWear, type ControlSpot, type PanelWear, type Scratch} from '@/components/rooms/panel_wear'

const WIDTH = 600 // a panel's size, as the engine room's lays out on a desktop
const HEIGHT = 260
const CORNER = 8 // the panel's corner radius, half a rem at the browser's usual 16 px

const WHEEL: ControlSpot = {
  kind: 'wheel',
  x: 140,
  y: 40,
  width: 140,
  height: 140,
}

const LEVER: ControlSpot = {
  kind: 'lever',
  x: 420,
  y: 40,
  width: 40,
  height: 180,
}

const NAMES = [
  'Reactor',
  'Steam',
  'Fuel',
  'Battery',
  'Helm',
  'Sonar',
]

/**
 * Points along a scratch, its ends included.
 * @param scratch The scratch.
 */
function pointsAlong(scratch: Scratch): {x: number,
  y: number}[] {
  const points: {x: number,
    y: number}[] = []
  for (let step = 0; step <= 10; step++) {
    const t = step / 10
    if (scratch.shape === 'arc') {
      const angle = scratch.start + (scratch.end - scratch.start) * t
      points.push({
        x: scratch.x + Math.cos(angle) * scratch.radius,
        y: scratch.y + Math.sin(angle) * scratch.radius,
      })
    } else {
      const along = 1 - t
      points.push({
        x: along * along * scratch.x1 + 2 * along * t * scratch.bendX + t * t * scratch.x2,
        y: along * along * scratch.y1 + 2 * along * t * scratch.bendY + t * t * scratch.y2,
      })
    }
  }
  return points
}

/**
 * How far a point is from a control's box, 0 inside it.
 * @param x Across.
 * @param y Down.
 * @param spot The control.
 */
function distanceToControl(x: number, y: number, spot: ControlSpot): number {
  const dx = Math.max(spot.x - x, 0, x - (spot.x + spot.width))
  const dy = Math.max(spot.y - y, 0, y - (spot.y + spot.height))
  return Math.hypot(dx, dy)
}

/**
 * Every panel the tests wear, with a wheel and a lever.
 */
function wornPanels(): PanelWear[] {
  return NAMES.map((name) => panelWear(WIDTH, HEIGHT, [
    WHEEL,
    LEVER,
  ], name, CORNER))
}

describe('panel_wear', () => {
  describe('panelWear', () => {
    it('should wear the same panel the same way every time', () => {
      const first = panelWear(WIDTH, HEIGHT, [WHEEL], 'Reactor', CORNER)
      const second = panelWear(WIDTH, HEIGHT, [WHEEL], 'Reactor', CORNER)

      expect(second.chips).toEqual(first.chips)
      expect(second.scratches).toEqual(first.scratches)
      expect(second.streaks).toEqual(first.streaks)
      expect(second.field).toEqual(first.field)
    })

    it('should wear each panel its own way', () => {
      const reactor = panelWear(WIDTH, HEIGHT, [WHEEL], 'Reactor', CORNER)
      const steam = panelWear(WIDTH, HEIGHT, [WHEEL], 'Steam', CORNER)

      expect(steam.chips).not.toEqual(reactor.chips)
    })

    it('should keep every chip, scratch and streak inside the panel', () => {
      for (const wear of wornPanels()) {
        for (const chip of wear.chips) {
          expect(chip.x).toBeGreaterThanOrEqual(0)
          expect(chip.x).toBeLessThanOrEqual(WIDTH)
          expect(chip.y).toBeGreaterThanOrEqual(0)
          expect(chip.y).toBeLessThanOrEqual(HEIGHT)
        }
        for (const scratch of wear.scratches) {
          for (const point of pointsAlong(scratch)) {
            expect(point.x).toBeGreaterThanOrEqual(0)
            expect(point.x).toBeLessThanOrEqual(WIDTH)
            expect(point.y).toBeGreaterThanOrEqual(0)
            expect(point.y).toBeLessThanOrEqual(HEIGHT)
          }
        }
        for (const streak of wear.streaks) {
          expect(streak.x).toBeGreaterThanOrEqual(0)
          expect(streak.x).toBeLessThanOrEqual(WIDTH)
          expect(streak.y).toBeGreaterThanOrEqual(0)
          expect(streak.y + streak.length).toBeLessThanOrEqual(HEIGHT)
        }
      }
    })

    it('should run every streak downwards, with rust weeping from the rivets', () => {
      const wear = panelWear(WIDTH, HEIGHT, [WHEEL], 'Reactor', CORNER)

      expect(wear.streaks.length).toBeGreaterThan(0)
      expect(wear.streaks.every((streak) => streak.length > 0)).toBe(true)
      expect(wear.blooms.map((bloom) => [
        bloom.x,
        bloom.y,
      ])).toEqual([
        [
          8,
          8,
        ],
        [
          WIDTH - 8,
          8,
        ],
        [
          8,
          HEIGHT - 8,
        ],
        [
          WIDTH - 8,
          HEIGHT - 8,
        ],
      ])
    })

    it('should weep rust from the rivets wherever they sit, half a rem in, at a bigger font size too', () => {
      const wear = panelWear(WIDTH, HEIGHT, [WHEEL], 'Reactor', 10)

      expect(wear.blooms.map((bloom) => [
        bloom.x,
        bloom.y,
      ])).toEqual([
        [
          10,
          10,
        ],
        [
          WIDTH - 10,
          10,
        ],
        [
          10,
          HEIGHT - 10,
        ],
        [
          WIDTH - 10,
          HEIGHT - 10,
        ],
      ])
    })

    it('should scratch round a wheel as it turns: every arc centred on the wheel', () => {
      const wear = panelWear(WIDTH, HEIGHT, [WHEEL], 'Reactor', CORNER)
      const arcs = wear.scratches.filter((scratch) => scratch.shape === 'arc')

      expect(arcs.length).toBeGreaterThan(0)
      for (const arc of arcs) {
        expect(arc.x).toBe(WHEEL.x + WHEEL.width / 2)
        expect(arc.y).toBe(WHEEL.y + WHEEL.height / 2)
        expect(arc.radius).toBeGreaterThan(WHEEL.width / 2)
      }
    })

    it('should scratch beside a lever mostly along its travel, up and down', () => {
      let byLever = 0
      let upAndDown = 0
      for (const name of NAMES) {
        const wear = panelWear(WIDTH, HEIGHT, [LEVER], name, CORNER)
        for (const scratch of wear.scratches) {
          if (scratch.shape === 'curve' && distanceToControl(scratch.x1, scratch.y1, LEVER) < 12) {
            byLever++
            if (Math.abs(scratch.y2 - scratch.y1) > Math.abs(scratch.x2 - scratch.x1)) {
              upAndDown++
            }
          }
        }
      }

      expect(byLever).toBeGreaterThan(0)
      expect(upAndDown / byLever).toBeGreaterThan(0.8)
    })

    it('should knock most chips out by the controls and along the edges', () => {
      let near = 0
      let total = 0
      for (const wear of wornPanels()) {
        for (const chip of wear.chips) {
          total++
          const byEdge = Math.min(chip.x, WIDTH - chip.x, chip.y, HEIGHT - chip.y) < 18
          const byControl = distanceToControl(chip.x, chip.y, WHEEL) < 32 || distanceToControl(chip.x, chip.y, LEVER) < 32
          if (byEdge || byControl) {
            near++
          }
        }
      }

      expect(total).toBeGreaterThan(0)
      expect(near / total).toBeGreaterThan(0.8)
    })

    it('should leave a panel with no size untouched', () => {
      const wear = panelWear(0, 0, [WHEEL], 'Reactor', CORNER)

      expect(wear.chips).toEqual([])
      expect(wear.scratches).toEqual([])
      expect(wear.streaks).toEqual([])
      expect(wear.blooms).toEqual([])
    })
  })
})
