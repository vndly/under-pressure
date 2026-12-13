import {describe, it, expect, vi, afterEach} from 'vitest'
import {mount} from '@vue/test-utils'
import StationPanel from '@/components/rooms/station_panel.vue'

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
 * Mounts a panel holding one button.
 * @param dark Whether the panel's system has no power.
 */
function mountPanel(dark?: boolean) {
  return mount(StationPanel, {
    props: {
      title: 'Bilge pump',
      dark: dark,
    },
    slots: {
      default: '<button type="button">Pump</button>',
    },
  })
}

/**
 * A stand-in 2D context that takes every drawing call, handing back pixels where a picture is made from them.
 */
function drawingContext(): CanvasRenderingContext2D {
  const context: object = new Proxy({}, {
    get: (_, property) => (...args: unknown[]) => {
      if (property === 'createImageData') {
        const width = Number(args[0])
        const height = Number(args[1])
        return {
          data: new Uint8ClampedArray(width * height * 4),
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
 * Lets canvases draw and turn into pictures, and lays every panel out at 120 × 80 CSS pixels.
 * @returns The picture addresses freed.
 */
function enableDrawing(): string[] {
  const freed: string[] = []
  let made = 0
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(drawingContext())
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => {
    callback(new Blob(['png']))
  })
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    made++
    return `blob:panel/${made}`
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url: string) => {
    freed.push(url)
  })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(120)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(80)
  // The clock moves on a millisecond each time it is read, so how many frames a painting takes follows from its work
  // alone: on the real clock a busy machine stretched a painting past what a test waits for
  let clock = 0
  vi.spyOn(performance, 'now').mockImplementation(() => {
    clock += 1
    return clock
  })
  return freed
}

/**
 * The panel and the painting module afresh, with nothing painted or kept yet.
 */
async function freshModules() {
  vi.resetModules()
  return {
    panel: (await import('@/components/rooms/station_panel.vue')).default,
    paint: await import('@/components/rooms/panel_paint'),
  }
}

describe('StationPanel', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('should engrave its title on a plate and be named by it', () => {
    const wrapper = mountPanel()

    expect(wrapper.get('h2').text()).toBe('Bilge pump')
    expect(wrapper.get('section').attributes('aria-label')).toBe('Bilge pump')
  })

  it('should show its name plate alone when it has no breaker lamp to set into it', () => {
    const wrapper = mountPanel()
    const plate = wrapper.get('.station-panel-head .label-plate')

    expect(plate.text()).toBe('Bilge pump')
    expect([...plate.element.children].map((child) => child.tagName)).toEqual(['H2'])
  })

  it('should set what it is given for the plate into the name plate, left of the name', () => {
    const wrapper = mount(StationPanel, {
      props: {
        title: 'Bilge pump',
      },
      slots: {
        plate: '<span class="stand-in-lamp" role="img" aria-label="Bilge pump breaker, on"></span>',
      },
    })
    const plate = wrapper.get('.station-panel-head .label-plate')

    expect([...plate.element.children].map((child) => child.tagName)).toEqual([
      'SPAN',
      'H2',
    ])
    expect(plate.get('span').classes()).toContain('stand-in-lamp')
    expect(plate.get('h2').text()).toBe('Bilge pump')
  })

  it('should hold the controls it is given', () => {
    const wrapper = mountPanel()

    expect(wrapper.get('.station-panel-body button').text()).toBe('Pump')
  })

  it('should say nothing about power while it has some', () => {
    const wrapper = mountPanel()

    expect(wrapper.text()).not.toContain('No power')
    expect(wrapper.classes()).not.toContain('is-dark')
  })

  it('should dim while dark, with no words: its breaker lamp says why', async () => {
    const wrapper = mountPanel(true)

    expect(wrapper.classes()).toContain('is-dark')
    expect(wrapper.text()).not.toContain('No power')

    await wrapper.setProps({
      dark: false,
    })

    expect(wrapper.classes()).not.toContain('is-dark')
  })

  describe('worn paint', () => {
    it('should lay its wrinkle paint and its own wear under its rivets once they are painted', async () => {
      enableDrawing()
      const {
        panel,
      } = await freshModules()
      const wrapper = mount(panel, {
        props: {
          title: 'Reactor',
        },
      })

      await vi.waitFor(() => {
        const style = wrapper.get('section').attributes('style') ?? ''
        expect(style).toContain('--panel-texture: url("blob:panel/')
        expect(style).toMatch(/--panel-wear: url\("blob:panel\/\d+"\) 0px 0px \/ 120px 80px no-repeat/)
      })
      wrapper.unmount()
    })

    it('should repaint a resized panel once its size settles, not on every frame of a drag', async () => {
      // The wait for the size to settle on a clock the test moves, so a stalled machine can't stretch the drag past it
      vi.useFakeTimers({
        toFake: [
          'setTimeout',
          'clearTimeout',
        ],
      })
      let made = 0
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(drawingContext())
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => {
        callback(new Blob(['png']))
      })
      vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
        made++
        return `blob:panel/${made}`
      })
      let width = 120
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => width)
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(80)
      const resized: ResizeObserverCallback[] = []
      vi.stubGlobal('ResizeObserver', class {
        /**
         * Keeps the callback, to call it as the panel is resized.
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
      const {
        panel,
      } = await freshModules()
      const wrapper = mount(panel, {
        props: {
          title: 'Reactor',
        },
      })
      await vi.waitFor(() => {
        expect(wrapper.get('section').attributes('style') ?? '').toContain('120px 80px')
      })
      const madeBefore = made

      for (let frame = 1; frame <= 10; frame++) {
        width = 120 + frame * 4
        for (const callback of resized) {
          callback([], {} as ResizeObserver)
        }
        await vi.advanceTimersByTimeAsync(20)
      }
      await vi.advanceTimersByTimeAsync(200)
      await vi.waitFor(() => {
        expect(wrapper.get('section').attributes('style') ?? '').toContain('160px 80px')
      })

      expect(made - madeBefore).toBe(1)
      wrapper.unmount()
      vi.unstubAllGlobals()
    })

    it('should keep its flat paint where the browser cannot draw', async () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(120)
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(80)
      const {
        panel,
      } = await freshModules()
      const wrapper = mount(panel, {
        props: {
          title: 'Reactor',
        },
      })
      await new Promise((resolve) => setTimeout(resolve, 60))

      expect(wrapper.get('section').attributes('style') ?? '').not.toContain('--panel-wear')
      wrapper.unmount()
    })

    it('should let go of its wear when it goes, so its picture is freed once newer ones take its place', async () => {
      const freed = enableDrawing()
      const {
        panel, paint,
      } = await freshModules()
      const wrapper = mount(panel, {
        props: {
          title: 'Reactor',
        },
      })
      let wear = ''
      await vi.waitFor(() => {
        wear = /--panel-wear: url\("([^"]+)"\)/.exec(wrapper.get('section').attributes('style') ?? '')?.[1] ?? ''
        expect(wear).not.toBe('')
      })

      wrapper.unmount()
      for (let i = 0; i < paint.WEAR_PICTURES_KEPT; i++) {
        const hold = await paint.holdWear(20, 20, [], `Panel ${i}`)
        hold.release()
      }
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(freed).toContain(wear)
    })

    it('should keep its wear while it shows, however many newer pictures are painted', async () => {
      const freed = enableDrawing()
      const {
        panel, paint,
      } = await freshModules()
      const wrapper = mount(panel, {
        props: {
          title: 'Reactor',
        },
      })
      let wear = ''
      await vi.waitFor(() => {
        wear = /--panel-wear: url\("([^"]+)"\)/.exec(wrapper.get('section').attributes('style') ?? '')?.[1] ?? ''
        expect(wear).not.toBe('')
      })

      for (let i = 0; i < paint.WEAR_PICTURES_KEPT + 2; i++) {
        const hold = await paint.holdWear(20, 20, [], `Panel ${i}`)
        hold.release()
      }
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(freed).not.toContain(wear)
      wrapper.unmount()
    })
  })
})
