import {describe, it, expect, vi, afterEach} from 'vitest'
import {ROOMS_BOW_TO_STERN} from '@/game/catalog'

const drawn = vi.hoisted(() => ({
  pieces: 0, // pieces the stand-in for the graphics card has drawn, over every test
  walls: [] as unknown[], // the walls handed to the stand-in for the graphics card, over every test
}))

// The wear is drawn on the graphics card, which the tests can't reach: this stand-in draws a picture wherever a
// canvas can be drawn on, each piece coming back the piece's size in device pixels
vi.mock('@/components/rooms/wear_gl', () => {
  /**
   * A stand-in picture, or null where the browser can't draw.
   * @param ratio Device pixels per CSS pixel.
   */
  const pictureAt = (ratio: number) => document.createElement('canvas').getContext('webgl2') === null ? null : {
    paint: (area: {width: number,
      height: number}) => {
      drawn.pieces++
      return Promise.resolve({
        picture: {
          close: () => undefined,
        } as unknown as ImageBitmap,
        width: Math.max(1, Math.round(area.width * ratio)),
        height: Math.max(1, Math.round(area.height * ratio)),
      })
    },
    free: () => undefined,
  }
  return {
    wearDrawable: () => document.createElement('canvas').getContext('webgl2') !== null,
    panelWearOnGl: (_: unknown, __: unknown, ___: unknown, ratio: number) => pictureAt(ratio),
    wallWearOnGl: (wall: unknown, ratio: number) => {
      drawn.walls.push(wall)
      return pictureAt(ratio)
    },
    partWearOnGl: (_: unknown, ratio: number) => pictureAt(ratio),
    wrinkleTileOnGl: (ratio: number) => pictureAt(ratio)?.paint({
      width: 256,
      height: 256,
    }) ?? Promise.resolve(null),
  }
})

const MOST_FRAMES = 200 // the most frames a test lets go by waiting for a painting to get somewhere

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
    const url = `blob:wall/${made.length + 1}`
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
 * The painting modules afresh, with nothing painted or kept yet.
 */
async function freshPaint() {
  vi.resetModules()
  return await import('@/components/rooms/bulkhead_paint')
}

/**
 * Runs frames by hand: each frame the test lets go by calls the callbacks asked for since the last. The clock moves
 * on a millisecond each time it is read, so how many frames a painting takes follows from its work alone: on the
 * real clock a busy machine stretched the painting past the frames a test let go by, and the test then waited for a
 * frame that never came.
 * @returns Lets the given number of frames go by, a few promise turns apart so paintings move on between them.
 */
function frameByFrame(): (count: number) => Promise<void> {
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
  return async (count) => {
    for (let i = 0; i < count; i++) {
      for (let tick = 0; tick < 20; tick++) {
        await Promise.resolve()
      }
      for (const frame of frames.splice(0)) {
        frame(clock)
      }
    }
  }
}

/**
 * Lets frames go one at a time until something has happened, or until MOST_FRAMES have gone by.
 * @param letFramesGo Lets frames go by, as frameByFrame gives it.
 * @param happened Whether it has happened.
 */
async function letFramesGoUntil(letFramesGo: (count: number) => Promise<void>, happened: () => boolean): Promise<void> {
  for (let frame = 0; frame < MOST_FRAMES && !happened(); frame++) {
    await letFramesGo(1)
  }
}

/**
 * The pieces a wall's background layers show, as their addresses.
 * @param layers The layers.
 */
function addressesOf(layers: string | null): string[] {
  return [...(layers ?? '').matchAll(/url\("([^"]+)"\)/g)].map((match) => match[1] ?? '')
}

describe('bulkhead_paint', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('holdWall', () => {
    it('should give no wall where the browser cannot draw, so the bulkhead keeps its plain plates', async () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
      const {
        holdWall,
      } = await freshPaint()

      const hold = await holdWall(600, 400, 'control')

      expect(hold.layers).toBeNull()
      hold.release()
    })

    it('should paint the whole wall in pieces at most 192 CSS pixels a side, laid edge to edge', async () => {
      enableDrawing()
      const {
        holdWall,
      } = await freshPaint()

      const hold = await holdWall(400, 300, 'engine')

      expect(hold.layers?.split(', ').map((layer) => layer.replace(/url\("[^"]+"\) /, ''))).toEqual([
        '0px 0px / 192px 192px no-repeat',
        '192px 0px / 192px 192px no-repeat',
        '384px 0px / 16px 192px no-repeat',
        '0px 192px / 192px 108px no-repeat',
        '192px 192px / 192px 108px no-repeat',
        '384px 192px / 16px 108px no-repeat',
      ])
      hold.release()
    })

    it('should paint the wall in the bulkhead\'s paint, a few shades darker than the panels, with its fresher plates in the darker steel', async () => {
      enableDrawing()
      const tokens = {
        '--color-bulkhead': 'rgba(66, 71, 75, 1)',
        '--color-steel-dark': 'rgba(86, 92, 96, 1)',
        '--color-background': 'rgba(32, 34, 37, 1)',
        '--color-panel': 'rgba(108, 114, 118, 1)',
      }
      for (const [
        name,
        value,
      ] of Object.entries(tokens)) {
        document.documentElement.style.setProperty(name, value)
      }
      const {
        holdWall,
      } = await freshPaint()

      try {
        const hold = await holdWall(300, 200, 'pilot')

        expect(drawn.walls.at(-1)).toMatchObject({
          colors: {
            wall: tokens['--color-bulkhead'],
            fresh: tokens['--color-steel-dark'],
          },
        })
        hold.release()
      } finally {
        for (const name of Object.keys(tokens)) {
          document.documentElement.style.removeProperty(name)
        }
      }
    })

    it('should paint a room\'s wall once for its size, and again for a new size or another room', async () => {
      const {
        made,
      } = enableDrawing()
      const {
        holdWall,
      } = await freshPaint()

      const first = await holdWall(150, 100, 'control')
      const again = await holdWall(150, 100, 'control')
      const taller = await holdWall(150, 120, 'control')
      const elsewhere = await holdWall(150, 100, 'engine')

      expect(again.layers).toBe(first.layers)
      expect(taller.layers).not.toBe(first.layers)
      expect(elsewhere.layers).not.toBe(first.layers)
      // One piece for each wall painted
      expect(made).toHaveLength(3)
      for (const hold of [
        first,
        again,
        taller,
        elsewhere,
      ]) {
        hold.release()
      }
    })

    it('should keep the walls shown most recently once let go, freeing the oldest past its limit', async () => {
      const {
        freed,
      } = enableDrawing()
      const {
        holdWall,
        WALLS_KEPT,
      } = await freshPaint()

      const oldest = await holdWall(150, 100, 'control')
      oldest.release()
      // Past the limit by one: as many more walls as are kept, each at a height of its own
      for (let i = 1; i <= WALLS_KEPT; i++) {
        const hold = await holdWall(150, 100 + i, 'pilot')
        hold.release()
      }
      // Freed once its pieces are in hand
      await new Promise((resolve) => {
        setTimeout(resolve, 0)
      })

      expect(freed).toEqual(addressesOf(oldest.layers))
    })

    it('should keep every room\'s wall once let go, so walking round the whole boat never paints a wall twice', async () => {
      const {
        made,
      } = enableDrawing()
      const {
        holdWall,
      } = await freshPaint()

      for (let round = 0; round < 2; round++) {
        for (const room of ROOMS_BOW_TO_STERN) {
          const hold = await holdWall(150, 100, room)
          hold.release()
        }
      }

      // One piece for each room's wall, painted on the first round only
      expect(made).toHaveLength(ROOMS_BOW_TO_STERN.length)
    })

    it('should turn a wall\'s pieces into pictures side by side, not each waiting for the one before, laid in their places', async () => {
      const answers: BlobCallback[] = []
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(drawingContext())
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => {
        answers.push(callback)
      })
      let count = 0
      vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
        count++
        return `blob:wall/${count}`
      })
      const letFramesGo = frameByFrame()
      const {
        holdWall,
      } = await freshPaint()

      const wall = holdWall(400, 300, 'engine')
      // The wrinkle tile is turned into a picture only for the panels, so every answer asked for is the wall's
      await letFramesGoUntil(letFramesGo, () => answers.length === 6)
      for (const answer of [...answers].reverse()) {
        answer(new Blob(['png']))
      }
      const hold = await wall

      expect(addressesOf(hold.layers)).toEqual([
        'blob:wall/6',
        'blob:wall/5',
        'blob:wall/4',
        'blob:wall/3',
        'blob:wall/2',
        'blob:wall/1',
      ])
      hold.release()
    })

    it('should paint no more of a wall once a piece can\'t be turned into a picture', async () => {
      enableDrawing()
      let asked = 0
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => {
        asked++
        callback(null)
      })
      const letFramesGo = frameByFrame()
      const {
        holdWall,
      } = await freshPaint()

      const wall = holdWall(1000, 600, 'engine')
      await letFramesGo(MOST_FRAMES)

      expect((await wall).layers).toBeNull()
      // Twenty-four pieces in all, the first of which failed
      expect(asked).toBeLessThan(6 * 4)
    })

    it('should let a room\'s panels paint between the pieces of a wall, rather than wait for the whole wall', async () => {
      const {
        made,
      } = enableDrawing()
      const letFramesGo = frameByFrame()
      vi.resetModules()
      const {
        holdWall,
      } = await import('@/components/rooms/bulkhead_paint')
      const {
        holdWear,
      } = await import('@/components/rooms/panel_paint')

      const order: string[] = []
      const wall = holdWall(1000, 600, 'engine').then((hold) => {
        order.push('wall')
        return hold
      })
      // Asked for once the wall's first piece is painted, past the wrinkle tile and the plates' wear, which go first
      await letFramesGoUntil(letFramesGo, () => made.length > 0)
      let madeWhenPanelDone: string[] = []
      const panel = holdWear(40, 30, [], 'Reactor').then((hold) => {
        order.push('panel')
        madeWhenPanelDone = [...made]
        return hold
      })
      await letFramesGo(200)
      const [
        wallHold,
        panelHold,
      ] = await Promise.all([
        wall,
        panel,
      ])
      const wallPieces = addressesOf(wallHold.layers)
      const wallPiecesWhenPanelDone = madeWhenPanelDone.filter((address) => wallPieces.includes(address))

      expect(order).toEqual([
        'panel',
        'wall',
      ])
      expect(wallPieces).toHaveLength(6 * 4)
      // The panel went between the wall's pieces: some were painted before it, some after
      expect(wallPiecesWhenPanelDone.length).toBeGreaterThan(0)
      expect(wallPiecesWhenPanelDone.length).toBeLessThan(6 * 4)
      wallHold.release()
      panelHold.release()
    })

    it('should give up a wall nothing wants any more, painting no more of it, and paint it afresh when asked again', async () => {
      const {
        made,
        freed,
      } = enableDrawing()
      const letFramesGo = frameByFrame()
      const {
        holdWall,
      } = await freshPaint()
      const drawnBefore = drawn.pieces

      let wanted = true
      const givenUp = holdWall(1000, 600, 'mining', () => wanted)
      // Let go of once its first piece is painted, so it is given up part way through its pieces
      await letFramesGoUntil(letFramesGo, () => made.length > 0)
      wanted = false
      // Counted as started once drawn: a piece drawn just before the wall was let go of is encoded, and gets its
      // address, a moment after
      const startedWhenGivenUp = drawn.pieces - drawnBefore
      // Frames enough for the rest of the wall, were it still painted
      await letFramesGo(MOST_FRAMES)
      const hold = await givenUp

      expect(hold.layers).toBeNull()
      expect(startedWhenGivenUp).toBeGreaterThan(0)
      expect(startedWhenGivenUp).toBeLessThan(6 * 4)
      expect(made).toHaveLength(startedWhenGivenUp)
      expect([...freed].sort()).toEqual([...made].sort())

      const again = holdWall(1000, 600, 'mining')
      await letFramesGo(200)
      expect(addressesOf((await again).layers)).toHaveLength(6 * 4)
    })

    it('should go on painting a wall a newer hold still wants, though the hold that asked for it first has moved on', async () => {
      enableDrawing()
      const letFramesGo = frameByFrame()
      const {
        holdWall,
      } = await freshPaint()

      const first = holdWall(1000, 600, 'pilot', () => false)
      const second = holdWall(1000, 600, 'pilot', () => true)
      await letFramesGo(200)

      expect(addressesOf((await second).layers)).toHaveLength(6 * 4)
      expect((await first).layers).toBe((await second).layers)
    })

    it('should spread a big wall\'s painting over several frames, so walking into a room never stalls the game', async () => {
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
        holdWall,
      } = await freshPaint()

      let painted = false
      const painting = holdWall(1600, 900, 'mining').then((hold) => {
        painted = true
        return hold
      })
      let framesGone = 0
      for (let i = 0; i < 4000 && !painted; i++) {
        for (let tick = 0; tick < 20; tick++) {
          await Promise.resolve()
        }
        for (const frame of frames.splice(0)) {
          frame(clock)
          framesGone++
        }
      }
      const hold = await painting

      expect(addressesOf(hold.layers)).toHaveLength(9 * 5)
      expect(framesGone).toBeGreaterThan(5)
      hold.release()
    })
  })
})
