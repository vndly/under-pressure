import {describe, it, expect, vi, afterEach} from 'vitest'
import {controlSpots} from '@/components/rooms/panel_paint'
import type {ControlSpot} from '@/components/rooms/panel_wear'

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

const WHEEL: ControlSpot = {
  kind: 'wheel',
  x: 10,
  y: 10,
  width: 20,
  height: 20,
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
 * Lets canvases draw and turn into pictures, each picture at an address of its own.
 * @returns The addresses made and freed.
 */
function enableDrawing(): {made: string[],
  freed: string[]} {
  const made: string[] = []
  const freed: string[] = []
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(drawingContext())
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => {
    callback(new Blob(['png']))
  })
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    const url = `blob:panel/${made.length + 1}`
    made.push(url)
    return url
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url: string) => {
    freed.push(url)
  })
  return {
    made: made,
    freed: freed,
  }
}

/**
 * Lays an element out at a box on screen.
 * @param element The element.
 * @param left Its left side.
 * @param top Its top.
 * @param width Its width.
 * @param height Its height.
 */
function layOut(element: Element, left: number, top: number, width: number, height: number): void {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(left, top, width, height))
}

/**
 * The pieces background layers show, as their addresses, in the order they are laid.
 * @param layers The layers.
 */
function addressesOf(layers: string | null): string[] {
  return [...(layers ?? '').matchAll(/url\("([^"]+)"\)/g)].map((match) => match[1] ?? '')
}

/**
 * The painting module afresh, with nothing painted or kept yet.
 */
async function freshPaint() {
  vi.resetModules()
  return await import('@/components/rooms/panel_paint')
}

describe('panel_paint', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('controlSpots', () => {
    it('should find a panel\'s wheels, telegraphs and buttons by their drawings, measured from the panel\'s corner', () => {
      const panel = document.createElement('section')
      panel.innerHTML = `
        <div class="valve-wheel"><svg class="wheel-drawing"></svg><span>Vent valve</span></div>
        <div class="order-telegraph"><svg class="telegraph-drawing"></svg></div>
        <div class="hold-button"><svg class="button-drawing"></svg></div>
        <div class="analog-dial"><svg class="dial-drawing"></svg></div>
      `
      Object.defineProperty(panel, 'offsetWidth', {
        value: 600,
      })
      layOut(panel, 100, 50, 600, 260)
      layOut(panel.querySelector('.wheel-drawing') ?? panel, 240, 90, 140, 140)
      layOut(panel.querySelector('.telegraph-drawing') ?? panel, 520, 70, 160, 150)
      layOut(panel.querySelector('.button-drawing') ?? panel, 600, 100, 60, 60)

      expect(controlSpots(panel)).toEqual([
        {
          kind: 'wheel',
          x: 140,
          y: 40,
          width: 140,
          height: 140,
        },
        {
          kind: 'wheel',
          x: 420,
          y: 20,
          width: 160,
          height: 150,
        },
        {
          kind: 'button',
          x: 500,
          y: 50,
          width: 60,
          height: 60,
        },
      ])
    })

    it('should measure in the panel\'s own pixels while the room is drawn magnified', () => {
      const panel = document.createElement('section')
      panel.innerHTML = '<div class="crank-wheel"><svg class="crank-drawing"></svg></div>'
      Object.defineProperty(panel, 'offsetWidth', {
        value: 300,
      })
      layOut(panel, 0, 0, 600, 400)
      layOut(panel.querySelector('.crank-drawing') ?? panel, 100, 60, 200, 200)

      expect(controlSpots(panel)).toEqual([
        {
          kind: 'wheel',
          x: 50,
          y: 30,
          width: 100,
          height: 100,
        },
      ])
    })

    it('should leave out a control that is not laid out', () => {
      const panel = document.createElement('section')
      panel.innerHTML = '<div class="ping-button"><svg class="ping-drawing"></svg></div>'
      layOut(panel, 0, 0, 300, 200)

      expect(controlSpots(panel)).toEqual([])
    })
  })

  describe('breathe', () => {
    it('should let the painting take 14 ms of each frame while painting faster, and 8 ms otherwise', async () => {
      const frames: FrameRequestCallback[] = []
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback: FrameRequestCallback) => {
        frames.push(callback)
        return frames.length
      })
      let clock = 0
      vi.spyOn(performance, 'now').mockImplementation(() => clock)
      const {
        breathe,
        inTurn,
        paintFaster,
      } = await freshPaint()
      /**
       * Whether a painting waits for the next frame once it has taken some time of its frame.
       * @param spent Milliseconds of the frame it has taken.
       */
      const waitsAfter = (spent: number): Promise<boolean> => inTurn(async () => {
        clock += spent
        const breath = breathe()
        const waits = frames.length > 0
        for (const frame of frames.splice(0)) {
          frame(clock)
        }
        await breath
        return waits
      })

      expect(await waitsAfter(7)).toBe(false)
      expect(await waitsAfter(9)).toBe(true)
      paintFaster(true)
      expect(await waitsAfter(13)).toBe(false)
      expect(await waitsAfter(15)).toBe(true)
      paintFaster(false)
      expect(await waitsAfter(9)).toBe(true)
    })
  })

  describe('paintTexture', () => {
    it('should give no picture where the browser cannot draw, so the panel keeps its flat paint', async () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)

      const {
        paintTexture,
      } = await freshPaint()

      expect(await paintTexture()).toBeNull()
    })

    it('should paint the wrinkle tile once and hand the same picture to every panel', async () => {
      const {
        made,
      } = enableDrawing()
      const {
        paintTexture,
      } = await freshPaint()

      const first = await paintTexture()
      const second = await paintTexture()

      expect(first).toBe('blob:panel/1')
      expect(second).toBe(first)
      expect(made).toHaveLength(1)
    })

    it('should count the wrinkle tile as painting until its picture is made', async () => {
      enableDrawing()
      const frames: FrameRequestCallback[] = []
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback: FrameRequestCallback) => {
        frames.push(callback)
        return frames.length
      })
      let clock = 0
      vi.spyOn(performance, 'now').mockImplementation(() => {
        clock += 1
        return clock
      })
      const {
        paintTexture,
      } = await freshPaint()
      const {
        whenPaintingDone,
      } = await import('@/components/rooms/picture_shelf')
      /**
       * Lets the promises waiting go on, then runs the frames asked for so far.
       */
      const nextFrame = async (): Promise<void> => {
        for (let tick = 0; tick < 20; tick++) {
          await Promise.resolve()
        }
        for (const frame of frames.splice(0)) {
          frame(clock)
        }
      }

      let painted = false
      void paintTexture().then(() => {
        painted = true
      })
      let done = false
      void whenPaintingDone().then(() => {
        done = true
      })
      for (let i = 0; i < 2000 && !painted; i++) {
        expect(done).toBe(false)
        await nextFrame()
      }
      for (let i = 0; i < 3; i++) {
        await nextFrame()
      }

      expect(painted).toBe(true)
      expect(done).toBe(true)
    })
  })

  describe('holdWear', () => {
    it('should give no picture where the browser cannot draw', async () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
      const {
        holdWear,
      } = await freshPaint()

      const hold = await holdWear(40, 30, [WHEEL], 'Undrawable')

      expect(hold.layers).toBeNull()
      hold.release()
    })

    it('should draw a panel\'s wear once for its size, and again for a new size', async () => {
      const {
        made,
      } = enableDrawing()
      const {
        holdWear,
      } = await freshPaint()

      const first = await holdWear(40, 30, [WHEEL], 'Reactor')
      const again = await holdWear(40, 30, [WHEEL], 'Reactor')
      const resized = await holdWear(48, 30, [WHEEL], 'Reactor')

      expect(first.layers).toBe('url("blob:panel/1") 0px 0px / 40px 30px no-repeat')
      expect(again.layers).toBe(first.layers)
      expect(resized.layers).toBe('url("blob:panel/2") 0px 0px / 48px 30px no-repeat')
      expect(made).toHaveLength(2)
      first.release()
      again.release()
      resized.release()
    })

    it('should draw again when the root font size changes, as the panel\'s corners and rivets move with it', async () => {
      const {
        made,
      } = enableDrawing()
      const {
        holdWear,
      } = await freshPaint()

      await holdWear(40, 30, [WHEEL], 'Fuel')
      document.documentElement.style.fontSize = '20px'
      await holdWear(40, 30, [WHEEL], 'Fuel')
      document.documentElement.style.removeProperty('font-size')

      expect(made).toHaveLength(2)
    })

    it('should draw again when the panel\'s controls have moved', async () => {
      const {
        made,
      } = enableDrawing()
      const {
        holdWear,
      } = await freshPaint()

      await holdWear(40, 30, [WHEEL], 'Steam')
      await holdWear(40, 30, [
        {
          ...WHEEL,
          x: 14,
        },
      ], 'Steam')

      expect(made).toHaveLength(2)
    })

    it('should spread a big panel\'s painting over several frames, so entering a room never stalls the game', async () => {
      enableDrawing()
      const frames: FrameRequestCallback[] = []
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback: FrameRequestCallback) => {
        frames.push(callback)
        return frames.length
      })
      // Each step of the painting takes a frame's share: the graphics card draws a piece in a moment, so at a
      // millisecond a step a panel of two pieces would fit in one frame whether or not its painting gives way
      let clock = 0
      vi.spyOn(performance, 'now').mockImplementation(() => {
        clock += 8
        return clock
      })
      const {
        holdWear,
      } = await freshPaint()

      let painted = false
      const painting = holdWear(300, 120, [WHEEL], 'Big panel').then((hold) => {
        painted = true
        return hold
      })
      let framesGone = 0
      for (let i = 0; i < 2000 && !painted; i++) {
        for (let tick = 0; tick < 20; tick++) {
          await Promise.resolve()
        }
        for (const frame of frames.splice(0)) {
          frame(clock)
          framesGone++
        }
      }
      const hold = await painting

      // A frame after working the wear out and one before each piece: a painting that gave way only once makes two
      expect(framesGone).toBeGreaterThan(2)
      expect(hold.layers).toBe([
        'url("blob:panel/1") 0px 0px / 192px 120px no-repeat',
        'url("blob:panel/2") 192px 0px / 108px 120px no-repeat',
      ].join(', '))
      hold.release()
    })

    it.each([
      2,
      3,
    ])('should paint the wear once per CSS pixel on a sharp screen, keeping the work a quarter as big (%i)', async (density) => {
      const sizes: string[] = []
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(drawingContext())
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, callback: BlobCallback) {
        sizes.push(`${this.width}x${this.height}`)
        callback(new Blob(['png']))
      })
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:panel/1')
      vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(density)
      const {
        holdWear,
      } = await freshPaint()

      const hold = await holdWear(60, 40, [WHEEL], `Sharp screen ${density}`)

      expect(sizes).toEqual(['60x40'])
      expect(hold.layers).toBe('url("blob:panel/1") 0px 0px / 60px 40px no-repeat')
      hold.release()
    })

    it('should cut a big panel\'s wear into pieces at most 192 CSS pixels a side, laid edge to edge, so making each never stalls a frame', async () => {
      const made: string[] = []
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(drawingContext())
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, callback: BlobCallback) {
        made.push(`${this.width}x${this.height}`)
        callback(new Blob(['png']))
      })
      let count = 0
      vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
        count++
        return `blob:panel/${count}`
      })
      const {
        holdWear,
      } = await freshPaint()

      const hold = await holdWear(500, 300, [WHEEL], 'Chart table')

      expect(made).toEqual([
        '192x192',
        '192x192',
        '116x192',
        '192x108',
        '192x108',
        '116x108',
      ])
      expect(hold.layers).toBe([
        'url("blob:panel/1") 0px 0px / 192px 192px no-repeat',
        'url("blob:panel/2") 192px 0px / 192px 192px no-repeat',
        'url("blob:panel/3") 384px 0px / 116px 192px no-repeat',
        'url("blob:panel/4") 0px 192px / 192px 108px no-repeat',
        'url("blob:panel/5") 192px 192px / 192px 108px no-repeat',
        'url("blob:panel/6") 384px 192px / 116px 108px no-repeat',
      ].join(', '))
      hold.release()
    })

    it('should turn a panel\'s pieces into pictures side by side, not each waiting for the one before, laid in their places', async () => {
      const answers: BlobCallback[] = []
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(drawingContext())
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => {
        answers.push(callback)
      })
      let count = 0
      vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
        count++
        return `blob:panel/${count}`
      })
      const {
        holdWear,
      } = await freshPaint()

      const hold = holdWear(500, 300, [WHEEL], 'Chart table')
      await vi.waitFor(() => {
        expect(answers).toHaveLength(6)
      })
      // The last asked for is the first ready
      for (const answer of [...answers].reverse()) {
        answer(new Blob(['png']))
      }

      const done = await hold

      expect(addressesOf(done.layers)).toEqual([
        'blob:panel/6',
        'blob:panel/5',
        'blob:panel/4',
        'blob:panel/3',
        'blob:panel/2',
        'blob:panel/1',
      ])
      done.release()
    })

    it('should give no picture where one piece can\'t be turned into a picture, freeing the pieces that could', async () => {
      const {
        made, freed,
      } = enableDrawing()
      let asked = 0
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => {
        asked++
        callback(asked === 3 ? null : new Blob(['png']))
      })
      const {
        holdWear,
      } = await freshPaint()

      const hold = await holdWear(500, 300, [WHEEL], 'Chart table')

      expect(hold.layers).toBeNull()
      expect(made.length).toBeGreaterThan(0)
      expect([...freed].sort()).toEqual([...made].sort())
    })

    it('should let the next panel paint while a panel\'s pictures are still being made, so the line never waits on the browser', async () => {
      const answers: BlobCallback[] = []
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(drawingContext())
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => {
        answers.push(callback)
      })
      let count = 0
      vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
        count++
        return `blob:panel/${count}`
      })
      const {
        holdWear,
      } = await freshPaint()

      const first = holdWear(100, 100, [], 'Panel made slowly')
      const second = holdWear(100, 100, [], 'Panel after it')
      // One piece each: the second panel's is asked for though the first panel's isn't made yet
      await vi.waitFor(() => {
        expect(answers).toHaveLength(2)
      })
      for (const answer of answers) {
        answer(new Blob(['png']))
      }

      expect(addressesOf((await first).layers)).toHaveLength(1)
      expect(addressesOf((await second).layers)).toHaveLength(1)
    })

    it('should paint no more of a panel once a piece can\'t be turned into a picture', async () => {
      enableDrawing()
      let asked = 0
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => {
        asked++
        callback(null)
      })
      const {
        holdWear,
      } = await freshPaint()

      const hold = await holdWear(500, 300, [WHEEL], 'Chart table')

      expect(hold.layers).toBeNull()
      // Six pieces in all, the first of which failed
      expect(asked).toBeLessThan(6)
    })

    it('should free last the picture a panel showed until just now, however long ago it was painted', async () => {
      const {
        freed,
      } = enableDrawing()
      const {
        holdWear, WEAR_PICTURES_KEPT,
      } = await freshPaint()

      const shownLongest = await holdWear(20, 20, [], 'Shown longest')
      for (let i = 0; i < WEAR_PICTURES_KEPT - 1; i++) {
        const hold = await holdWear(20, 20, [], `Panel ${i}`)
        hold.release()
      }
      shownLongest.release()
      const oneMore = await holdWear(20, 20, [], 'One more')
      oneMore.release()
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(freed).toEqual(['blob:panel/2'])
    })

    it('should keep the pictures of panels left behind, freeing the oldest only past its limit and never one in use', async () => {
      const {
        made, freed,
      } = enableDrawing()
      const {
        holdWear, WEAR_PICTURES_KEPT,
      } = await freshPaint()

      const kept = await holdWear(20, 20, [], 'Panel in use')
      for (let i = 0; i < WEAR_PICTURES_KEPT + 2; i++) {
        const hold = await holdWear(20, 20, [], `Panel ${i}`)
        hold.release()
      }
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(made).toHaveLength(WEAR_PICTURES_KEPT + 3)
      expect(freed).toEqual([
        'blob:panel/2',
        'blob:panel/3',
        'blob:panel/4',
      ])
      expect(kept.layers).toContain('blob:panel/1')
      expect(freed).not.toContain('blob:panel/1')
      kept.release()
    })
  })
})
