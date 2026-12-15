import {describe, it, expect, vi, afterEach, beforeEach} from 'vitest'
import {defineComponent, h, nextTick, reactive} from 'vue'
import {enableAutoUnmount, mount} from '@vue/test-utils'
import PaperChart from '@/components/displays/paper_chart.vue'
import {resolveBalance} from '@/game/balance'
import {catalogMap} from '@/game/map_catalog'
import {KESTREL_TRENCH} from '@/game/kestrel_trench_layout'
import {Mission} from '@/game/mission'
import type {Point} from '@/game/mission_map'
import {DEFAULT_LANGUAGE, setLanguage} from '@/language/language'

/** A call made on the drawing context */
interface CanvasCall {
  method: string // the method called
  args: unknown[] // what it was called with
}

const WIDTH = 320 // CSS pixels across the sheet in these tests
const MARGIN = 55 // metres of paper round the section, as the chart draws it

/**
 * A reactive solo mission on the Kestrel trench, as the game screen makes it, with the player in the control room.
 */
function reactiveMission(): Mission {
  return reactive(new Mission({
    layout: KESTREL_TRENCH,
    crewSize: 1,
    seed: 1,
  })) as Mission
}

/**
 * A stand-in 2D context that takes every drawing call and records it.
 * @param calls Where the calls are recorded.
 */
function recordingContext(calls: CanvasCall[]): CanvasRenderingContext2D {
  const context: object = new Proxy({}, {
    get: (_, property) => (...args: unknown[]) => {
      calls.push({
        method: String(property),
        args: args,
      })
      return context
    },
    set: (_, property, value) => {
      calls.push({
        method: `set ${String(property)}`,
        args: [value],
      })
      return true
    },
  })
  return context as CanvasRenderingContext2D
}

/**
 * Lets canvases draw, recording every call, and lays them out WIDTH CSS pixels across.
 * @param height The sheet's height in CSS pixels.
 */
function enableDrawing(height = 100): CanvasCall[] {
  const calls: CanvasCall[] = []
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(recordingContext(calls))
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(WIDTH)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height)
  return calls
}

/**
 * Mounts the chart of a mission, as the control room shows it: the mission's map and pencil mark, the mark moved in
 * the mission.
 * @param mission The mission whose chart it is.
 */
function mountChart(mission: Mission) {
  return mount(defineComponent({
    render: () => h(PaperChart, {
      map: mission.map,
      depthLimit: mission.balance.depthLimit,
      mark: mission.chartMark,
      onMoveMark: (point: Point) => mission.moveChartMark(point),
    }),
  }))
}

/**
 * Mounts a still picture of a map's chart, as the map selector shows it.
 */
function mountStillChart() {
  return mount(PaperChart, {
    props: {
      map: catalogMap('petrel'),
      depthLimit: resolveBalance(1).depthLimit,
    },
  })
}

/**
 * Runs the next animation frame, forgetting the calls made before it.
 * @param calls The recorded calls.
 */
function drawFrame(calls: CanvasCall[]): void {
  calls.length = 0
  vi.advanceTimersToNextFrame()
}

/**
 * The words the last frame lettered.
 * @param calls The recorded calls.
 */
function lettering(calls: CanvasCall[]): unknown[] {
  return calls.filter((call) => call.method === 'fillText').map((call) => call.args[0])
}

/**
 * CSS pixels per metre on the WIDTH-pixel sheet.
 * @param mission The mission whose chart it is.
 */
function sheetScale(mission: Mission): number {
  return WIDTH / (mission.map.width + MARGIN * 2)
}

describe('PaperChart', () => {
  enableAutoUnmount(afterEach)

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        'requestAnimationFrame',
        'cancelAnimationFrame',
      ],
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    setLanguage(DEFAULT_LANGUAGE)
  })

  it('should print the zones, the depth limit, the start and the dock in Spanish, the map\'s name left in English', () => {
    setLanguage('es')
    const calls = enableDrawing()
    const mission = reactiveMission()
    const canvas = mountChart(mission).get('canvas')

    drawFrame(calls)

    expect(lettering(calls)).toEqual(expect.arrayContaining([
      'Fuentes de metano',
      'Fumarolas de oro',
      `Límite de profundidad ${mission.balance.depthLimit} m`,
      'Salida',
      'Muelle',
      'KESTREL TRENCH',
    ]))
    expect(lettering(calls)).not.toContain('Methane seeps')
    expect(canvas.attributes('aria-label')).toBe('Carta de Kestrel trench, con tu marca')
  })

  it('should print the dock and the start in French', () => {
    setLanguage('fr')
    const calls = enableDrawing()
    mountChart(reactiveMission())

    drawFrame(calls)

    expect(lettering(calls)).toEqual(expect.arrayContaining([
      'Quai',
      'Départ',
      'Suintements de méthane',
    ]))
  })

  it('should be an image named after the map, shaped like it with its paper margin, that the keyboard reaches', () => {
    const mission = reactiveMission()
    const canvas = mountChart(mission).get('canvas')

    expect(canvas.attributes('role')).toBe('img')
    expect(canvas.attributes('aria-label')).toBe('Chart of Kestrel trench, with your mark')
    expect(canvas.attributes('tabindex')).toBe('0')
    expect(canvas.element.style.aspectRatio).toBe(`${mission.map.width + MARGIN * 2} / ${mission.map.height + MARGIN * 2}`)
  })

  it('should keep running its frames where canvases cannot draw', () => {
    mountChart(reactiveMission())

    expect(() => {
      vi.advanceTimersToNextFrame()
      vi.advanceTimersToNextFrame()
    }).not.toThrow()
  })

  it('should print the depths, the zones, the depth limit, the start, the dock and the title', () => {
    const calls = enableDrawing()
    const mission = reactiveMission()
    mountChart(mission)

    drawFrame(calls)

    expect(lettering(calls)).toEqual(expect.arrayContaining([
      '100',
      'Methane seeps',
      `Depth limit ${mission.balance.depthLimit} m`,
      'Start',
      'Dock',
      'KESTREL TRENCH',
    ]))
  })

  it('should print the title from the map\'s top left corner, a little in from the neat line', () => {
    const calls = enableDrawing()
    const mission = reactiveMission()
    mountChart(mission)

    drawFrame(calls)

    const titleIndex = calls.findIndex((call) => call.method === 'fillText' && call.args[0] === 'KESTREL TRENCH')
    const title = calls[titleIndex]
    const alignment = calls.slice(0, titleIndex).filter((call) => call.method === 'set textAlign').pop()
    const corner = MARGIN * sheetScale(mission)
    expect(alignment?.args[0]).toBe('left')
    expect(title?.args[1]).toBeGreaterThan(corner + 5)
    expect(title?.args[1]).toBeLessThan(corner + 25)
    expect(title?.args[2]).toBeGreaterThan(corner + 20)
    expect(title?.args[2]).toBeLessThan(corner + 50)
  })

  it('should letter at one size, however wide the sheet', () => {
    /**
     * Every font the sheet letters with at a width.
     * @param width The sheet's width in CSS pixels.
     */
    const fontsAt = (width: number): unknown[] => {
      const calls = enableDrawing()
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width)
      const wrapper = mountChart(reactiveMission())
      drawFrame(calls)
      wrapper.unmount()
      vi.restoreAllMocks()
      return calls.filter((call) => call.method === 'set font').map((call) => call.args[0])
    }

    const narrow = fontsAt(960)
    expect(narrow.length).toBeGreaterThan(0)
    expect(fontsAt(1560)).toEqual(narrow)
  })

  it('should stay printed in a blackout, as paper needs no power', () => {
    const calls = enableDrawing()
    const mission = reactiveMission()
    mission.grid.battery = 0
    mission.grid.blackout = true
    mountChart(mission)

    drawFrame(calls)

    expect(lettering(calls)).toContain('Methane seeps')
  })

  it('should draw the player\'s mark where the mission keeps it, and no boat', () => {
    const calls = enableDrawing()
    const mission = reactiveMission()
    mission.moveChartMark({
      x: 600,
      y: 300,
    })
    mountChart(mission)

    drawFrame(calls)

    const scale = sheetScale(mission)
    const ring = calls.find((call) => call.method === 'arc' && call.args[2] === 13)
    expect(ring?.args[0]).toBeCloseTo((MARGIN + 600) * scale)
    expect(ring?.args[1]).toBeCloseTo((MARGIN + 300) * scale)
    expect(calls.some((call) => call.method === 'bezierCurveTo')).toBe(false)
  })

  it('should draw again only once its size or the mark has changed', async () => {
    const calls = enableDrawing()
    const mission = reactiveMission()
    mountChart(mission)

    drawFrame(calls)
    drawFrame(calls)
    expect(lettering(calls)).toEqual([])

    mission.moveChartMark({
      x: 700,
      y: 200,
    })
    await nextTick()
    drawFrame(calls)
    expect(lettering(calls)).not.toEqual([])
  })

  it('should draw again once the screen\'s pixel density changes, as resizing the picture clears it', () => {
    const calls = enableDrawing()
    const density = vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(1)
    mountChart(reactiveMission())
    drawFrame(calls)

    density.mockReturnValue(2)
    drawFrame(calls)

    expect(lettering(calls)).not.toEqual([])
  })

  describe('as a still picture, with no mark', () => {
    it('should be an image named after the map alone, that the keyboard passes by', () => {
      const canvas = mountStillChart().get('canvas')

      expect(canvas.attributes('aria-label')).toBe('Chart of Petrel grotto')
      expect(canvas.attributes('tabindex')).toBeUndefined()
      expect(canvas.attributes('aria-keyshortcuts')).toBeUndefined()
    })

    it('should lay the sheet out 1200 pixels across and shrink it to its box, lettering and all, with no mark', () => {
      const calls = enableDrawing()
      mountStillChart()

      drawFrame(calls)

      const shrink = calls.find((call) => call.method === 'scale')
      expect(shrink?.args).toEqual([
        WIDTH / 1200,
        WIDTH / 1200,
      ])
      expect(lettering(calls)).toContain('PETREL GROTTO')
      expect(calls.some((call) => call.method === 'arc' && call.args[2] === 13)).toBe(false)
    })

    it('should draw again once it shows another map', async () => {
      const calls = enableDrawing()
      const wrapper = mountStillChart()
      drawFrame(calls)

      await wrapper.setProps({
        map: catalogMap('harrier'),
      })
      drawFrame(calls)

      expect(lettering(calls)).toContain('HARRIER WARREN')
    })

    it('should move no mark under a press or a key', async () => {
      const wrapper = mountStillChart()
      const canvas = wrapper.get('canvas')

      await canvas.trigger('pointerdown', {
        pointerType: 'mouse',
      })
      await canvas.trigger('pointerup', {
        pointerType: 'mouse',
      })
      await canvas.trigger('keydown', {
        key: 'ArrowRight',
      })

      expect(wrapper.emitted('moveMark')).toBeUndefined()
    })
  })

  it('should move the mark a cell with each arrow key, and four cells with Shift held', async () => {
    const mission = reactiveMission()
    const canvas = mountChart(mission).get('canvas')
    const start = {
      ...mission.chartMark,
    }

    await canvas.trigger('keydown', {
      key: 'ArrowRight',
    })
    await canvas.trigger('keydown', {
      key: 'ArrowDown',
      shiftKey: true,
    })

    expect(mission.chartMark).toEqual({
      x: start.x + 25,
      y: start.y + 100,
    })
  })

  it('should place the mark where a finger lifts, but leave it where it was when the finger pans the chart instead', async () => {
    const mission = reactiveMission()
    const canvas = mountChart(mission).get('canvas')
    vi.spyOn(canvas.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, WIDTH, 100))
    const scale = sheetScale(mission)
    const touchAt = (x: number, y: number) => ({
      pointerType: 'touch',
      clientX: 10 + (MARGIN + x) * scale,
      clientY: 20 + (MARGIN + y) * scale,
    })
    const start = {
      ...mission.chartMark,
    }

    await canvas.trigger('pointerdown', touchAt(900, 300))
    await canvas.trigger('pointermove', touchAt(950, 300))
    await canvas.trigger('pointercancel', touchAt(950, 300))
    expect(mission.chartMark).toEqual(start)

    await canvas.trigger('pointerdown', touchAt(400, 100))
    expect(mission.chartMark).toEqual(start)
    await canvas.trigger('pointerup', touchAt(400, 100))
    expect(mission.chartMark.x).toBeCloseTo(400)
    expect(mission.chartMark.y).toBeCloseTo(100)
  })

  it('should put the mark where the chart is pressed, and follow the pointer until it lets go', async () => {
    const mission = reactiveMission()
    const canvas = mountChart(mission).get('canvas')
    vi.spyOn(canvas.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, WIDTH, 100))
    const scale = sheetScale(mission)
    const at = (x: number, y: number) => ({
      clientX: 10 + (MARGIN + x) * scale,
      clientY: 20 + (MARGIN + y) * scale,
    })

    await canvas.trigger('pointerdown', at(400, 100))
    expect(mission.chartMark.x).toBeCloseTo(400)
    expect(mission.chartMark.y).toBeCloseTo(100)

    await canvas.trigger('pointermove', at(800, 300))
    expect(mission.chartMark.x).toBeCloseTo(800)

    await canvas.trigger('pointerup', at(800, 300))
    await canvas.trigger('pointermove', at(1200, 300))
    expect(mission.chartMark.x).toBeCloseTo(800)
  })
})
