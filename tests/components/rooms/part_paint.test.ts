import {describe, it, expect, vi, afterEach} from 'vitest'
import {defineComponent, h, reactive, ref, withDirectives, type Component} from 'vue'
import {flushPromises, mount} from '@vue/test-utils'
import AnalogDial from '@/components/controls/analog_dial.vue'
import CrankWheel from '@/components/controls/crank_wheel.vue'
import HoldButton from '@/components/controls/hold_button.vue'
import IndicatorLamp from '@/components/controls/indicator_lamp.vue'
import OrderTelegraph from '@/components/controls/order_telegraph.vue'
import PingButton from '@/components/controls/ping_button.vue'
import ValveWheel from '@/components/controls/valve_wheel.vue'
import WirePuzzle from '@/components/controls/wire_puzzle.vue'
import RoomStrip from '@/components/hud/room_strip.vue'
import {inTurn} from '@/components/rooms/panel_paint'
import {holdPartWear, useScreenWear, vWorn} from '@/components/rooms/part_paint'
import ToolCabinet from '@/components/rooms/tool_cabinet.vue'
import {KESTREL_TRENCH} from '@/game/kestrel_trench_layout'
import {Mission} from '@/game/mission'

// The wear is drawn on the graphics card, which the tests can't reach: this stand-in draws a picture wherever a
// canvas can be drawn on, each piece coming back the piece's size in device pixels
vi.mock('@/components/rooms/wear_gl', () => {
  /**
   * A stand-in picture, or null where the browser can't draw.
   * @param ratio Device pixels per CSS pixel.
   */
  const pictureAt = (ratio: number) => document.createElement('canvas').getContext('webgl2') === null ? null : {
    paint: (area: {width: number,
      height: number}) => Promise.resolve({
      picture: {
        close: () => undefined,
      } as unknown as ImageBitmap,
      width: Math.max(1, Math.round(area.width * ratio)),
      height: Math.max(1, Math.round(area.height * ratio)),
    }),
    free: () => undefined,
  }
  return {
    wearDrawable: () => document.createElement('canvas').getContext('webgl2') !== null,
    panelWearOnGl: (_: unknown, __: unknown, ___: unknown, ratio: number) => pictureAt(ratio),
    wallWearOnGl: (_: unknown, ratio: number) => pictureAt(ratio),
    partWearOnGl: (_: unknown, ratio: number) => pictureAt(ratio),
    wrinkleTileOnGl: (ratio: number) => pictureAt(ratio)?.paint({
      width: 256,
      height: 256,
    }) ?? Promise.resolve(null),
  }
})

/**
 * A stand-in 2D context that takes every drawing call, handing back a part drawn opaque in the panels' grey where
 * its pixels are read.
 */
function drawingContext(): CanvasRenderingContext2D {
  const context: object = new Proxy({}, {
    get: (_, property) => (...args: unknown[]) => {
      if (property === 'createImageData' || property === 'getImageData') {
        const width = Number(property === 'createImageData' ? args[0] : args[2])
        const height = Number(property === 'createImageData' ? args[1] : args[3])
        const data = new Uint8ClampedArray(width * height * 4)
        if (property === 'getImageData') {
          for (let index = 0; index < data.length; index += 4) {
            data[index] = 108
            data[index + 1] = 114
            data[index + 2] = 118
            data[index + 3] = 255
          }
        }
        return {
          data: data,
          width: width,
          height: height,
        }
      }
      return context
    },
    set: () => true,
  })
  return context as CanvasRenderingContext2D
}

/**
 * Lets canvases draw and turn into pictures, each at an address of its own, lays every element out 100 CSS pixels
 * square, and lets drawings be drawn away from the page.
 * @returns The addresses made, and each drawing as written out to be drawn away from the page.
 */
function enableDrawing(): {made: string[],
  drawn: string[]} {
  const made: string[] = []
  const drawn: string[] = []
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(drawingContext())
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => {
    callback(new Blob(['png']))
  })
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    const url = `blob:part/${made.length + 1}`
    made.push(url)
    return url
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  vi.spyOn(HTMLImageElement.prototype, 'decode').mockResolvedValue(undefined)
  vi.spyOn(XMLSerializer.prototype, 'serializeToString').mockImplementation((node: Node) => {
    const text = (node as Element).outerHTML
    drawn.push(text)
    return text
  })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 100))
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100)
  // The clock moves on a millisecond each time it is read, so how many frames a painting takes follows from its work
  // alone: on the real clock a busy machine stretched a painting past the frames a test lets go by
  let clock = 0
  vi.spyOn(performance, 'now').mockImplementation(() => {
    clock += 1
    return clock
  })
  return {
    made: made,
    drawn: drawn,
  }
}

/**
 * Waits for the frame a painting starts on and for the painting itself.
 */
async function letPaint(): Promise<void> {
  for (let frame = 0; frame < 6; frame++) {
    await new Promise((resolve) => {
      requestAnimationFrame(resolve)
    })
    await flushPromises()
  }
}

/** A drawn part, where its fixed wear goes, and the moving part that carries its own */
interface WornDrawing {
  name: string
  component: Component
  props: Record<string, unknown>
  before?: string // the element the fixed wear lies just before, under it
  moving?: string // the moving part, its own wear inside it, last
  transform?: string // undoes the moving part's group, so its wear lines up with the drawing
}

const DRAWINGS: WornDrawing[] = [
  {
    name: 'gauge',
    component: AnalogDial,
    props: {
      value: 40,
      min: 0,
      max: 100,
      label: 'Steam',
    },
    before: '.analog-dial-needle',
  },
  {
    name: 'helm telegraph',
    component: OrderTelegraph,
    props: {
      modelValue: 1,
      orders: [
        'Reverse',
        'Stop',
        'Forward',
        'Full',
      ],
      label: 'Thrust',
      layout: 'across',
    },
    before: '.order-telegraph-handle',
    moving: '.order-telegraph-handle',
  },
  {
    name: 'valve wheel',
    component: ValveWheel,
    props: {
      label: 'Vent valve',
    },
    before: '.valve-wheel-spinner',
    moving: '.valve-wheel-spinner',
  },
  {
    name: 'crank wheel',
    component: CrankWheel,
    props: {
      label: 'Power valve',
    },
    before: '.crank-wheel-spinner',
    moving: '.crank-wheel-spinner',
    transform: 'translate(50 50) scale(0.9090909) translate(-50 -50)',
  },
  {
    name: 'hold button',
    component: HoldButton,
    props: {
      label: 'Pump',
    },
    before: '.hold-button-lens',
    moving: '.hold-button-lens',
  },
  {
    name: 'ping button',
    component: PingButton,
    props: {
      ready: true,
      cooldown: 0,
      cooldownSeconds: 4,
    },
    before: '.ping-button-cap',
    moving: '.ping-button-cap',
  },
  {
    name: 'lamp',
    component: IndicatorLamp,
    props: {
      state: 'on',
      color: 'red',
      label: 'Fire',
    },
    before: '.indicator-lamp-light',
  },
  {
    name: 'breaker wires',
    component: WirePuzzle,
    props: {
      wireCount: 3,
      seed: 1,
    },
  },
]

// Pictures are kept by name and size from one test to the next, so each test wears parts of its own names
describe('part_paint', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('holdPartWear', () => {
    it('should paint a part\'s wear once for its name and size, and again for a new size', async () => {
      enableDrawing()
      const read = vi.fn(() => Promise.resolve(document.createElement('canvas')))

      const first = await holdPartWear('Fuel plate once', 60, 20, read)
      const again = await holdPartWear('Fuel plate once', 60, 20, read)
      const wider = await holdPartWear('Fuel plate once', 80, 20, read)

      expect(read).toHaveBeenCalledTimes(2)
      expect(again.pieces).toEqual(first.pieces)
      expect(wider.pieces).not.toEqual(first.pieces)
    })

    it('should let the panels and walls paint first, so a room\'s panels never wait behind the parts on them', async () => {
      enableDrawing()
      const order: string[] = []
      let unblock: () => void = () => undefined
      const blocked = new Promise<void>((resolve) => {
        unblock = resolve
      })
      // A painting under way holds the line while the part and then a panel ask for their turns
      const running = inTurn(async () => {
        await blocked
      })
      const part = holdPartWear('Part asking first', 60, 20, () => {
        order.push('part')
        return Promise.resolve(document.createElement('canvas'))
      })
      await flushPromises()
      const panel = inTurn(() => {
        order.push('panel')
        return Promise.resolve()
      })

      unblock()
      await Promise.all([
        running,
        part,
        panel,
      ])

      expect(order).toEqual([
        'panel',
        'part',
      ])
    })

    it('should let the next part paint while a part\'s pictures are still being made, so the line never waits on the browser', async () => {
      enableDrawing()
      const answers: BlobCallback[] = []
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => {
        answers.push(callback)
      })
      let secondRead = false

      const first = holdPartWear('Part made slowly', 60, 20, () => Promise.resolve(document.createElement('canvas')))
      const second = holdPartWear('Part after it', 60, 20, () => {
        secondRead = true
        return Promise.resolve(document.createElement('canvas'))
      })
      await vi.waitFor(() => {
        expect(answers.length).toBeGreaterThan(0)
      })
      await vi.waitFor(() => {
        expect(secondRead).toBe(true)
      })

      // The first part's picture was still being made when the second part was read
      await vi.waitFor(() => {
        expect(answers).toHaveLength(2)
      })
      for (const answer of answers) {
        answer(new Blob(['png']))
      }
      expect((await first).pieces).toHaveLength(1)
      expect((await second).pieces).toHaveLength(1)
    })

    it('should not read a part where the browser can\'t draw its wear, sparing work that would come to nothing', async () => {
      enableDrawing()
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
      const read = vi.fn(() => Promise.resolve(document.createElement('canvas')))

      const hold = await holdPartWear('Part with no graphics card', 60, 20, read)

      expect(hold.pieces).toBeNull()
      expect(read).not.toHaveBeenCalled()
    })

    it('should give no picture where the part can\'t be drawn', async () => {
      enableDrawing()

      const hold = await holdPartWear('Undrawable', 60, 20, () => Promise.resolve(null))

      expect(hold.pieces).toBeNull()
    })
  })

  describe('useDrawingWear', () => {
    it.each(DRAWINGS)('should lay the $name\'s wear in its drawing under its moving parts, each moving part\'s inside it', async (drawing) => {
      enableDrawing()
      const wrapper = mount(drawing.component, {
        props: drawing.props,
      })

      await letPaint()

      const layers = wrapper.findAll('svg .part-wear')
      expect(layers.length).toBe(drawing.moving === undefined ? 1 : 2)
      expect(layers[0]?.findAll('image').length).toBeGreaterThan(0)
      if (drawing.before !== undefined) {
        expect(layers[0]?.element.nextElementSibling?.matches(drawing.before)).toBe(true)
      }
      if (drawing.moving !== undefined) {
        const inside = wrapper.get(drawing.moving).element.lastElementChild
        expect(inside?.classList.contains('part-wear')).toBe(true)
        expect(inside?.getAttribute('transform') ?? undefined).toBe(drawing.transform)
      }
      wrapper.unmount()
    })

    it('should leave the needle, the light and the wires out of what is worn, as they come and go', async () => {
      const {
        drawn,
      } = enableDrawing()
      const dial = mount(AnalogDial, {
        props: {
          value: 40,
          min: 0,
          max: 100,
          label: 'Depth',
        },
      })
      const lamp = mount(IndicatorLamp, {
        props: {
          state: 'on',
          color: 'amber',
          label: 'Steam',
        },
      })
      const wires = mount(WirePuzzle, {
        props: {
          wireCount: 2,
          seed: 3,
        },
      })

      await letPaint()

      expect(drawn.length).toBeGreaterThanOrEqual(3)
      expect(drawn.some((text) => text.includes('M 50 10.5'))).toBe(false)
      expect(drawn.some((text) => text.includes('r="5.5"'))).toBe(false)
      expect(drawn.some((text) => text.includes('<path d="M'))).toBe(false)
      dial.unmount()
      lamp.unmount()
      wires.unmount()
    })

    it('should wear each tool cabinet compartment its own way, again once its door opens', async () => {
      const {
        made,
      } = enableDrawing()
      const wrapper = mount(ToolCabinet, {
        props: {
          inHand: [],
        },
      })
      await letPaint()
      expect(wrapper.findAll('.tool-cabinet-drawing').every((drawing) => drawing.find('.part-wear').exists())).toBe(true)
      const before = made.length

      await wrapper.setProps({
        inHand: ['welder'],
      })
      await letPaint()

      expect(made.length).toBeGreaterThan(before)
      wrapper.unmount()
    })

    it('should wear the room strip\'s tool-in-hand window', async () => {
      enableDrawing()
      const wrapper = mount(RoomStrip, {
        props: {
          mission: reactive(new Mission({
            layout: KESTREL_TRENCH,
            crewSize: 1,
            seed: 1,
          })) as Mission,
        },
      })

      await letPaint()

      expect(wrapper.find('.room-strip-hand-drawing .part-wear').exists()).toBe(true)
      wrapper.unmount()
    })

    it('should leave a drawing as it is where the browser can\'t draw', async () => {
      enableDrawing()
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
      const wrapper = mount(ValveWheel, {
        props: {
          label: 'Seized valve',
        },
      })

      await letPaint()

      expect(wrapper.find('.part-wear').exists()).toBe(false)
      wrapper.unmount()
    })
  })

  describe('vWorn', () => {
    /**
     * Mounts a plate worn by the directive.
     * @param background The plate's background colour, or none.
     * @param name The name it wears by.
     */
    function mountPlate(background: string, name: string) {
      return mount(defineComponent({
        props: {
          name: {
            type: String,
            required: true,
          },
        },
        setup: (props) => () => withDirectives(h('span', {
          class: 'label-plate',
          style: {
            backgroundColor: background,
          },
        }, 'Fuel'), [
          [
            vWorn,
            props.name,
          ],
        ]),
      }), {
        props: {
          name: name,
        },
        // On the page, as its computed style is read there
        attachTo: document.body,
      })
    }

    it('should lay a box\'s wear among its backgrounds, under its contents, from its border\'s outer edge', async () => {
      enableDrawing()
      const wrapper = mountPlate('rgba(22, 23, 22, 1)', 'Fuel plate')

      await letPaint()

      const style = (wrapper.element as HTMLElement).style
      expect(style.backgroundImage).toContain('blob:part/')
      expect(style.backgroundRepeat).toBe('no-repeat')
      expect(style.backgroundOrigin).toBe('border-box')
      expect(style.backgroundColor).toBe('rgba(22, 23, 22, 1)')
      wrapper.unmount()
    })

    it('should leave out of a box only what wears its own way, never a drawing laid over it such as the crew figure', async () => {
      enableDrawing()
      const calls: string[] = []
      const context: object = new Proxy(drawingContext(), {
        get: (target, property, receiver) => {
          calls.push(String(property))
          return Reflect.get(target, property, receiver) as unknown
        },
      })
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as CanvasRenderingContext2D)
      const wrapper = mount({
        render: () => withDirectives(h('header', {
          style: {
            backgroundColor: 'rgba(66, 71, 75, 1)',
          },
        }, [
          h('svg', {
            class: 'figure',
          }),
          h('span', {
            'data-worn': '',
          }),
        ]), [
          [
            vWorn,
            'strip with a figure',
          ],
        ]),
      }, {
        attachTo: document.body,
      })

      await letPaint()

      // The box's own shape, then one hole: the worn span's, not the figure's
      expect(calls.filter((call) => call === 'roundRect').length).toBe(2)
      wrapper.unmount()
    })

    it('should keep no picture under a box\'s old name when the box changed before its turn to paint came', async () => {
      const {
        made,
      } = enableDrawing()
      // Frames run only when the test says, and pictures are made only when it lets them
      let frames: FrameRequestCallback[] = []
      vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
        frames.push(callback)
        return frames.length
      })
      vi.stubGlobal('cancelAnimationFrame', () => undefined)
      const held: (() => void)[] = []
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => {
        held.push(() => {
          callback(new Blob(['png']))
        })
      })
      /**
       * Runs the frames asked for so far, then what they set going.
       */
      const nextFrame = async (): Promise<void> => {
        const due = frames
        frames = []
        for (const callback of due) {
          callback(performance.now())
        }
        await flushPromises()
      }
      /**
       * Lets every painting finish, frame by frame.
       */
      const finish = async (): Promise<void> => {
        for (let step = 0; step < 200 && (held.length > 0 || frames.length > 0); step++) {
          for (const release of held.splice(0)) {
            release()
          }
          await nextFrame()
        }
      }
      // The clock stands still, so the plate's painting never waits for a frame, where its repaint would overtake it
      vi.spyOn(performance, 'now').mockReturnValue(0)
      // A painting under way holds the line until the test lets it go
      let unblock: () => void = () => undefined
      const running = inTurn(() => new Promise<void>((resolve) => {
        unblock = resolve
      }))
      const plate = mountPlate('rgba(66, 71, 75, 1)', 'room-engine-away')
      await nextFrame()
      await nextFrame()

      // The crew arrives while the plate waits its turn; its turn comes before its repaint's frame
      await plate.setProps({
        name: 'room-engine-here',
      })
      unblock()
      await running
      await flushPromises()
      await finish()
      const before = made.length
      await plate.setProps({
        name: 'room-engine-away',
      })
      await finish()

      expect(made.length).toBeGreaterThan(before)
      plate.unmount()
      vi.unstubAllGlobals()
    })

    it('should leave a box with no background as it is', async () => {
      enableDrawing()
      const wrapper = mountPlate('', 'Bare plate')

      await letPaint()

      expect((wrapper.element as HTMLElement).style.backgroundImage).toBe('')
      wrapper.unmount()
    })

    it('should wear a box again once it is named anew, as a room button does when the crew arrives', async () => {
      enableDrawing()
      const wrapper = mountPlate('rgba(66, 71, 75, 1)', 'room-pilot-away')
      await letPaint()
      const before = (wrapper.element as HTMLElement).style.backgroundImage

      await wrapper.setProps({
        name: 'room-pilot-here',
      })
      await letPaint()

      expect((wrapper.element as HTMLElement).style.backgroundImage).not.toBe(before)
      wrapper.unmount()
    })
  })

  describe('useScreenWear', () => {
    it('should draw the glass\'s wear over the picture once painted for the screen\'s size, and not at another size', async () => {
      enableDrawing()
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(120)
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(80)
      vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true)
      vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(120)
      let drawWear: ReturnType<typeof useScreenWear> = () => undefined
      const wrapper = mount({
        setup: () => {
          const screen = ref<HTMLCanvasElement | null>(null)
          drawWear = useScreenWear(screen, 'chart')
          return () => h('canvas', {
            ref: screen,
          })
        },
      })
      await letPaint()
      const drawImage = vi.fn()
      const ctx = {
        save: vi.fn(),
        restore: vi.fn(),
        drawImage: drawImage,
      } as unknown as CanvasRenderingContext2D

      drawWear(ctx, 120, 80)
      expect(drawImage).toHaveBeenCalled()
      drawImage.mockClear()
      drawWear(ctx, 200, 80)
      expect(drawImage).not.toHaveBeenCalled()
      wrapper.unmount()
    })

    it('should work the glass\'s smudges out on a quarter-size copy, as they are soft, yet lay them at the screen\'s full size', async () => {
      enableDrawing()
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(160)
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(100)
      const worked: string[] = []
      const getImageData = vi.fn((...args: number[]) => {
        worked.push(`${args[2] ?? 0}x${args[3] ?? 0}`)
        return {
          data: new Uint8ClampedArray((args[2] ?? 0) * (args[3] ?? 0) * 4).fill(255),
          width: args[2] ?? 0,
          height: args[3] ?? 0,
        }
      })
      const context = drawingContext()
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(new Proxy(context, {
        get: (target, property, receiver) => property === 'getImageData' ? getImageData : Reflect.get(target, property, receiver),
      }))
      const pieces: string[] = []
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, callback: BlobCallback) {
        pieces.push(`${this.width}x${this.height}`)
        callback(new Blob(['png']))
      })
      const wrapper = mount({
        setup: () => {
          const screen = ref<HTMLCanvasElement | null>(null)
          useScreenWear(screen, 'chart worked coarse')
          return () => h('canvas', {
            ref: screen,
          })
        },
      })

      await letPaint()

      expect(worked).toEqual(['40x25'])
      expect(pieces).toEqual(['160x100'])
      wrapper.unmount()
    })

    it('should draw no wear on a resized screen until its new wear is painted, not the old size\'s out of place', async () => {
      enableDrawing()
      let width = 140
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(90)
      vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true)
      vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(140)
      const resized: ResizeObserverCallback[] = []
      vi.stubGlobal('ResizeObserver', class {
        /**
         * Keeps the callback, to call it as the screen is resized.
         * @param callback Called on every resize.
         */
        constructor(callback: ResizeObserverCallback) {
          resized.push(callback)
        }

        /** Watches nothing: the test calls the callback itself */
        observe(): void {}

        /** Stops nothing */
        disconnect(): void {}
      })
      let drawWear: ReturnType<typeof useScreenWear> = () => undefined
      const wrapper = mount({
        setup: () => {
          const screen = ref<HTMLCanvasElement | null>(null)
          drawWear = useScreenWear(screen, 'arm camera resized')
          return () => h('canvas', {
            ref: screen,
          })
        },
      })
      await letPaint()
      // The new size's pictures are held back, so the painting stays under way
      const held: (() => void)[] = []
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => {
        held.push(() => {
          callback(new Blob(['png']))
        })
      })
      width = 220
      for (const callback of resized) {
        callback([], {} as ResizeObserver)
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 250)
      })
      await letPaint()
      const drawImage = vi.fn()
      const ctx = {
        save: vi.fn(),
        restore: vi.fn(),
        drawImage: drawImage,
      } as unknown as CanvasRenderingContext2D

      expect(held.length).toBeGreaterThan(0)
      drawWear(ctx, 220, 90)
      expect(drawImage).not.toHaveBeenCalled()

      while (held.length > 0) {
        held.shift()?.()
        await letPaint()
      }
      drawWear(ctx, 220, 90)
      expect(drawImage).toHaveBeenCalled()
      wrapper.unmount()
      vi.unstubAllGlobals()
    })
  })
})
