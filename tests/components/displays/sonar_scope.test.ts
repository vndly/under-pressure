import {describe, it, expect, vi, afterEach, beforeEach} from 'vitest'
import {reactive} from 'vue'
import {enableAutoUnmount, mount} from '@vue/test-utils'
import SonarScope from '@/components/displays/sonar_scope.vue'
import {ROOMS_BOW_TO_STERN, type ResourceKind} from '@/game/catalog'
import {KESTREL_TRENCH} from '@/game/kestrel_trench_layout'
import {Mission} from '@/game/mission'
import {SubmarineBody} from '@/game/submarine_body'
import {DEFAULT_LANGUAGE, setLanguage} from '@/language/language'

/** A call made on the drawing context */
interface CanvasCall {
  method: string // the method called
  args: unknown[] // what it was called with
}

/**
 * A reactive solo mission on the Kestrel trench, as the game screen makes it, with the player in the control room.
 */
function reactiveMission(): Mission {
  const mission = reactive(new Mission({
    layout: KESTREL_TRENCH,
    crewSize: 1,
    seed: 1,
  })) as Mission
  mission.crew.destination = 'control'
  mission.crew.position = ROOMS_BOW_TO_STERN.indexOf('control')
  return mission
}

/**
 * A stand-in 2D context that takes every drawing call and records it, and every setting as a call to `set <name>`.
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
 * Lets canvases draw, recording every call, and lays them out square, 240 CSS pixels a side unless told otherwise.
 * @param size The canvas's width and height, in CSS pixels.
 */
function enableDrawing(size = 240): CanvasCall[] {
  const calls: CanvasCall[] = []
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(recordingContext(calls))
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(size)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(size)
  return calls
}

const SCALE = (240 / 2 - 2) / 100 // CSS pixels per metre on the 240 px scope, whose range starts at 100 m

/**
 * Mounts the scope of a mission.
 * @param mission The mission whose sonar it is.
 */
function mountScope(mission: Mission) {
  return mount(SonarScope, {
    props: {
      mission: mission,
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
 * How many lines the last frame traced: the seabed's outlines take hundreds, the scope's own marks a handful.
 * @param calls The recorded calls.
 */
function linesTraced(calls: CanvasCall[]): number {
  return calls.filter((call) => call.method === 'lineTo').length
}

/**
 * The radius of the dashed circle the last frame drew round the boat for the arm's reach, in CSS pixels.
 * @param calls The recorded calls.
 */
function armReachCircle(calls: CanvasCall[]): number {
  // The arm's reach is the arc drawn after the dash of 4 on, 4 off is set
  const dashed = calls.findIndex((call) => call.method === 'setLineDash' && JSON.stringify(call.args[0]) === '[4,4]')
  const circle = calls.slice(dashed).find((call) => call.method === 'arc' && call.args[0] === 0 && call.args[1] === 0)
  if (dashed < 0 || circle === undefined) {
    throw new Error('No arm\'s reach circle drawn')
  }
  return Number(circle.args[2])
}

/**
 * Moves the boat right over the first deposit of a resource, 20 m above it, held still.
 * @param mission The mission.
 * @param resource The resource.
 */
function hoverOver(mission: Mission, resource: ResourceKind): void {
  const deposit = mission.deposits.find((candidate) => candidate.resource === resource)
  if (deposit === undefined) {
    throw new Error(`No ${resource} on the map`)
  }
  mission.body.x = deposit.x
  mission.body.y = deposit.y - 20
}

describe('SonarScope', () => {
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

  it('should name a deposit by its resource, and itself, in Spanish', () => {
    setLanguage('es')
    const calls = enableDrawing()
    const mission = reactiveMission()
    hoverOver(mission, 'gold')
    const canvas = mountScope(mission).get('canvas')

    expect(mission.ping()).toBe(true)
    mission.time += 0.2
    drawFrame(calls)

    expect(calls.some((call) => call.method === 'fillText' && call.args[0] === 'Oro')).toBe(true)
    expect(calls.some((call) => call.method === 'fillText' && call.args[0] === 'Gold')).toBe(false)
    expect(canvas.attributes('aria-label')).toBe('Pantalla del sonar')
  })

  it('should name the dock in French', () => {
    setLanguage('fr')
    const calls = enableDrawing()
    const mission = reactiveMission()
    const dock = mission.map.destination
    mission.body.x = dock.x - 40
    mission.body.y = dock.y + 20
    mountScope(mission)

    expect(mission.ping()).toBe(true)
    mission.time += 0.2
    drawFrame(calls)

    expect(calls.some((call) => call.method === 'fillText' && call.args[0] === 'Quai')).toBe(true)
  })

  it('should be an image named as the sonar scope', () => {
    const canvas = mountScope(reactiveMission()).get('canvas')

    expect(canvas.attributes('role')).toBe('img')
    expect(canvas.attributes('aria-label')).toBe('Sonar scope')
  })

  it('should draw nothing while it has no size, and draw again once it has one', () => {
    const calls: CanvasCall[] = []
    const recording = recordingContext(calls)
    // A browser refuses an arc with a negative radius, as a real context does
    const strict = new Proxy(recording, {
      get: (target, property, receiver) => property === 'arc'
        ? (x: number, y: number, radius: number, startAngle: number, endAngle: number) => {
          if (radius < 0) {
            throw new DOMException('The radius provided is negative.', 'IndexSizeError')
          }
          target.arc(x, y, radius, startAngle, endAngle)
        }
        : Reflect.get(target, property, receiver),
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(strict)
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(0)
    const height = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(0)
    mountScope(reactiveMission())

    expect(() => {
      drawFrame(calls)
    }).not.toThrow()
    expect(calls.some((call) => call.method === 'arc')).toBe(false)

    width.mockReturnValue(240)
    height.mockReturnValue(240)
    drawFrame(calls)
    expect(calls.some((call) => call.method === 'arc')).toBe(true)
  })

  it('should keep running its frames where canvases cannot draw', () => {
    const mission = reactiveMission()
    mountScope(mission)
    mission.ping()

    expect(() => {
      vi.advanceTimersToNextFrame()
      vi.advanceTimersToNextFrame()
    }).not.toThrow()
  })

  it('should show the boat on the scope only while the sonar has power', async () => {
    const calls = enableDrawing()
    const mission = reactiveMission()
    const wrapper = mountScope(mission)

    drawFrame(calls)
    expect(calls.some((call) => call.method === 'bezierCurveTo')).toBe(true)

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()
    drawFrame(calls)

    expect(calls.some((call) => call.method === 'bezierCurveTo')).toBe(false)
  })

  it('should light the seabed once the ping\'s ring sweeps out, and fade it out before the next ping', () => {
    const calls = enableDrawing()
    const mission = reactiveMission()
    hoverOver(mission, 'gold')
    mountScope(mission)

    expect(mission.ping()).toBe(true)
    drawFrame(calls)
    const marksOnly = linesTraced(calls)

    mission.time += 0.1
    drawFrame(calls)
    expect(linesTraced(calls)).toBeGreaterThan(marksOnly + 50)

    // The farthest echo lights up once the ring has swept out the whole range, and fades from then
    mission.time += mission.balance.sonarFadeSeconds + mission.balance.sonarRange / mission.balance.sonarRingSpeed
    drawFrame(calls)
    expect(linesTraced(calls)).toBe(marksOnly)
  })

  it('should name each deposit by its resource once the ring reaches it', () => {
    const calls = enableDrawing()
    const mission = reactiveMission()
    hoverOver(mission, 'gold')
    mountScope(mission)

    expect(mission.ping()).toBe(true)
    drawFrame(calls)
    expect(calls.some((call) => call.method === 'fillText' && call.args[0] === 'Gold')).toBe(false)

    mission.time += 0.2
    drawFrame(calls)
    expect(calls.some((call) => call.method === 'fillText' && call.args[0] === 'Gold')).toBe(true)
  })

  it('should stand each deposit\'s triangle on the seabed\'s line under it, its name centred above', () => {
    const calls = enableDrawing()
    const mission = reactiveMission()
    hoverOver(mission, 'gold')
    mountScope(mission)
    const deposit = mission.deposits.find((candidate) => candidate.resource === 'gold')
    if (deposit === undefined) {
      throw new Error('No gold on the map')
    }

    expect(mission.ping()).toBe(true)
    mission.time += 0.2
    drawFrame(calls)

    const seabed = (deposit.y + mission.map.cellSize / 2 - mission.body.y) * SCALE
    const corner = calls.find((call) => call.method === 'moveTo' && call.args[0] === -5 && Math.abs(Number(call.args[1]) - seabed) < 0.01)
    expect(corner).toBeDefined()
    expect(calls.some((call) => call.method === 'lineTo' && call.args[0] === 5 && Math.abs(Number(call.args[1]) - seabed) < 0.01)).toBe(true)
    const name = calls.find((call) => call.method === 'fillText' && call.args[0] === 'Gold')
    expect(name?.args[1]).toBe(0)
    expect(Number(name?.args[2])).toBeLessThan(seabed - 9)
    expect(calls.some((call) => call.method === 'arc' && call.args[2] === 6)).toBe(false)
  })

  it('should mark each mine as a ring with six spikes', () => {
    const calls = enableDrawing()
    const mission = reactiveMission()
    const mine = mission.mines[0]
    if (mine === undefined) {
      throw new Error('No mine on the map')
    }
    mission.body.x = mine.x - 40
    mission.body.y = mine.y
    mountScope(mission)

    expect(mission.ping()).toBe(true)
    mission.time += 0.2
    drawFrame(calls)

    const x = 40 * SCALE
    const ring = calls.find((call) => call.method === 'arc' && Math.abs(Number(call.args[0]) - x) < 0.01 && call.args[1] === 0)
    const ringRadius = Number(ring?.args[2])
    expect(ringRadius).toBeGreaterThan(3)
    const spikes = calls.filter((call) => call.method === 'moveTo' && Math.abs(Math.hypot(Number(call.args[0]) - x, Number(call.args[1])) - ringRadius) < 0.01)
    expect(spikes).toHaveLength(6)
    expect(calls.some((call) => call.method === 'lineTo' && Math.abs(Number(call.args[0]) - x) < 0.01 && Math.abs(Number(call.args[1])) < 0.01)).toBe(false)
  })

  it('should outline the dock, named, once the ring reaches its edge', () => {
    const calls = enableDrawing()
    const mission = reactiveMission()
    const dock = mission.map.destination
    mission.body.x = dock.x - 40
    mission.body.y = dock.y + 20
    mountScope(mission)

    expect(mission.ping()).toBe(true)
    drawFrame(calls)
    expect(calls.some((call) => call.method === 'fillText' && call.args[0] === 'Dock')).toBe(false)

    mission.time += 0.2
    drawFrame(calls)
    expect(calls.some((call) => call.method === 'fillText' && call.args[0] === 'Dock')).toBe(true)
    const outline = calls.find((call) => call.method === 'strokeRect')
    expect(outline?.args.map((arg) => Number(Number(arg).toFixed(3)))).toEqual([
      Number((40 * SCALE).toFixed(3)),
      Number((-20 * SCALE).toFixed(3)),
      Number((dock.width * SCALE).toFixed(3)),
      Number((dock.height * SCALE).toFixed(3)),
    ])
  })

  it.each([
    [
      240,
      18,
    ],
    [
      480,
      30,
    ],
  ])('should letter names on a %i px scope at %i px', (size, lettering) => {
    const calls = enableDrawing(size)
    const mission = reactiveMission()
    mountScope(mission)

    drawFrame(calls)

    // The names' font is set last, after the depths' smaller one
    const font = calls.filter((call) => call.method === 'set font').at(-1)
    expect(String(font?.args[0])).toMatch(new RegExp(`^${lettering}px `))
  })

  it('should speckle the rock along its edge with another pattern each ping, gone once the picture fades', () => {
    const calls = enableDrawing()
    const mission = reactiveMission()
    hoverOver(mission, 'gold')
    mountScope(mission)
    /**
     * Where the last frame drew its specks.
     */
    const specks = (): string[] => calls.filter((call) => call.method === 'rect').map((call) => call.args.join(','))

    expect(mission.ping()).toBe(true)
    mission.time += 0.1
    drawFrame(calls)
    const first = specks()
    expect(first.length).toBeGreaterThan(100)

    mission.time += mission.balance.sonarFadeSeconds
    drawFrame(calls)
    expect(specks()).toHaveLength(0)

    mission.sonar.cooldown = 0
    expect(mission.ping()).toBe(true)
    mission.time += 0.1
    drawFrame(calls)
    expect(specks().length).toBeGreaterThan(100)
    expect(specks()).not.toEqual(first)
  })

  it('should lay out only the specks within the scope\'s range, though the ping reaches farther', () => {
    const calls = enableDrawing()
    const mission = reactiveMission()
    hoverOver(mission, 'gold')
    mission.sonar.scopeRange = 50
    mountScope(mission)
    const radius = 240 / 2 - 2
    const scale = radius / 50

    expect(mission.ping()).toBe(true)
    mission.time += 1
    drawFrame(calls)

    const specks = calls.filter((call) => call.method === 'rect').map((call) => call.args.map(Number))
    expect(specks.length).toBeGreaterThan(0)
    const farthest = Math.max(...specks.map(([
      x = 0,
      y = 0,
      size = 0,
    ]) => Math.max(Math.abs(x + size / 2), Math.abs(y + size / 2))))
    expect(farthest).toBeLessThanOrEqual(radius + 0.01)
    expect(mission.balance.sonarRange * scale).toBeGreaterThan(radius)
  })

  it('should draw the grain\'s specks a pixel or two across, the same at every range', () => {
    const calls = enableDrawing()
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000)
    const mission = reactiveMission()
    hoverOver(mission, 'gold')
    mountScope(mission)
    const radius = 240 / 2 - 2
    /**
     * The sizes of the specks drawn once the picture has eased to a range, in CSS pixels.
     * @param range Metres from the boat to the rim.
     */
    const speckSizes = (range: number): number[] => {
      mission.sonar.scopeRange = range
      drawFrame(calls)
      clock.mockReturnValue(performance.now() + 1000) // past the picture's glide to the new range
      drawFrame(calls)
      expect(armReachCircle(calls)).toBeCloseTo((mission.balance.armReach / range) * radius, 2)
      return calls.filter((call) => call.method === 'rect').map((call) => Number(call.args[2]))
    }

    expect(mission.ping()).toBe(true)
    mission.time += 1
    const closest = speckSizes(50)
    const widest = speckSizes(200)

    expect(closest.length).toBeGreaterThan(0)
    expect(widest.length).toBeGreaterThan(0)
    for (const size of [
      ...closest,
      ...widest,
    ]) {
      expect(size).toBeGreaterThanOrEqual(1)
      expect(size).toBeLessThanOrEqual(2.5)
    }
  })

  it('should circle the arm\'s reach round the boat, to the scope\'s scale', () => {
    const calls = enableDrawing()
    const mission = reactiveMission()
    mountScope(mission)

    drawFrame(calls)

    const radius = 240 / 2 - 2
    const reach = (mission.balance.armReach / mission.sonar.scopeRange) * radius
    expect(armReachCircle(calls)).toBeCloseTo(reach, 2)
  })

  it('should draw the boat to the size of the hull that meets the rock', () => {
    const calls = enableDrawing()
    const mission = reactiveMission()
    mountScope(mission)

    drawFrame(calls)

    // The boat is the outline drawn after the last scaling, in units of that scale
    const scaling = calls.map((call) => call.method).lastIndexOf('scale')
    const size = Number(calls[scaling]?.args[0])
    const ends = calls.slice(scaling).filter((call) => [
      'moveTo',
      'lineTo',
      'bezierCurveTo',
      'quadraticCurveTo',
    ].includes(call.method)).map((call) => ({
      x: Number(call.args[call.args.length - 2]) * size / SCALE,
      y: Number(call.args[call.args.length - 1]) * size / SCALE,
    }))
    expect(scaling).toBeGreaterThanOrEqual(0)
    expect(Math.max(...ends.map((end) => end.x))).toBeCloseTo(SubmarineBody.HALF_LENGTH, 2)
    expect(Math.max(...ends.map((end) => end.y))).toBeCloseTo(SubmarineBody.HALF_HEIGHT, 0)
  })

  it.each([
    [
      50,
      10,
    ],
    [
      100,
      25,
    ],
    [
      150,
      25,
    ],
    [
      200,
      50,
    ],
  ])('should mark the true depths across the scope at the %i m range, every %i m, labelled by the rim and level with them', (range, step) => {
    const calls = enableDrawing()
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    const mission = reactiveMission()
    mission.sonar.scopeRange = range
    mission.body.y = 212
    mountScope(mission)
    drawFrame(calls)
    drawFrame(calls)

    const radius = 240 / 2 - 2
    const labels = calls.filter((call) => call.method === 'fillText' && String(call.args[0]).endsWith(' m'))
    const depths = labels.map((call) => Number.parseInt(String(call.args[0]), 10))
    // Every depth within the range gets a line; each gets its label but where the rim leaves its letters no room
    const lines = calls.filter((call) => call.method === 'moveTo' && call.args[0] === -radius && call.args[1] !== 0)
    const shallowest = Math.ceil((212 - range) / step) * step
    const deepest = Math.floor((212 + range) / step) * step
    expect(lines).toHaveLength((deepest - shallowest) / step + 1)
    expect(depths.length).toBeGreaterThanOrEqual(lines.length - 2)
    expect(depths[0]).toBeLessThanOrEqual(shallowest + step)
    expect(depths.at(-1)).toBeGreaterThanOrEqual(deepest - step)
    // The depths are lettered at 15 px on the 240 px scope, whose names take 18
    const size = 15
    depths.forEach((depth, index) => {
      expect(depth % step).toBe(0)
      // Each label sits just above its line, the line's depth from the boat's to the scope's scale
      const label = labels[index]
      const x = Number(label?.args[1])
      const y = Number(label?.args[2])
      expect(y).toBeLessThanOrEqual((depth - 212) * (radius / range))
      expect(y).toBeGreaterThan((depth - 212) * (radius / range) - 6)
      // Clear of the rim from the foot of its letters to their top, where the scope may be narrower still
      const farthest = Math.max(Math.abs(y), Math.abs(y - size))
      expect(x).toBeGreaterThanOrEqual(-Math.sqrt(Math.max(0, radius * radius - farthest * farthest)))
    })
  })

  it('should mark no depths while the sonar has no power', () => {
    const calls = enableDrawing()
    const mission = reactiveMission()
    mission.disconnectBattery()
    mountScope(mission)
    drawFrame(calls)

    expect(calls.some((call) => call.method === 'fillText')).toBe(false)
  })

  it('should ease the picture to the range the switch is turned to, slowing as it arrives, and hold it there', () => {
    const calls = enableDrawing()
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000)
    const mission = reactiveMission()
    mountScope(mission)
    const radius = 240 / 2 - 2
    const reachAt = (range: number): number => (mission.balance.armReach / range) * radius

    drawFrame(calls)
    expect(armReachCircle(calls)).toBeCloseTo(reachAt(100), 2)

    mission.sonar.scopeRange = 200
    drawFrame(calls)
    expect(armReachCircle(calls)).toBeCloseTo(reachAt(100), 2)

    clock.mockReturnValue(1000 + 175)
    drawFrame(calls)
    const halfway = armReachCircle(calls)
    expect(halfway).toBeLessThan(reachAt(100))
    expect(halfway).toBeGreaterThan(reachAt(200))
    // Past half its time, it is most of the way: it slows as it arrives
    expect(halfway).toBeLessThan((reachAt(100) + reachAt(200)) / 2)

    clock.mockReturnValue(1000 + 350)
    drawFrame(calls)
    expect(armReachCircle(calls)).toBeCloseTo(reachAt(200), 2)

    clock.mockReturnValue(1000 + 5000)
    drawFrame(calls)
    expect(armReachCircle(calls)).toBeCloseTo(reachAt(200), 2)
  })

  it('should jump to the new range at once for a player who asked for less motion', () => {
    const calls = enableDrawing()
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: true,
    } as MediaQueryList)
    const mission = reactiveMission()
    mountScope(mission)

    mission.sonar.scopeRange = 50
    drawFrame(calls)

    expect(armReachCircle(calls)).toBeCloseTo((mission.balance.armReach / 50) * (240 / 2 - 2), 2)
  })
})
