import {describe, it, expect, vi, afterEach, type Mock, type MockInstance} from 'vitest'
import type {EncodeAnswer, EncodeRequest} from '@/components/rooms/png_encoder_worker'

const started: FakeWorker[] = [] // every stand-in thread started, in order

/** A stand-in background thread that keeps the pieces it is sent and answers them when told. */
class FakeWorker {
  onmessage: ((event: MessageEvent<EncodeAnswer>) => void) | null = null // the pool's ear for answers
  onerror: (() => void) | null = null // the pool's ear for the thread failing
  onmessageerror: (() => void) | null = null // the pool's ear for an answer that can't be read
  received: EncodeRequest[] = [] // the pieces sent to it, in order
  terminated = false // whether the pool stopped it

  /**
   * Counts itself among the threads started.
   */
  constructor() {
    started.push(this)
  }

  /**
   * Keeps a piece sent to it.
   * @param request The piece.
   */
  postMessage(request: EncodeRequest): void {
    this.received.push(request)
  }

  /**
   * Stops it.
   */
  terminate(): void {
    this.terminated = true
  }

  /**
   * Answers a piece.
   * @param id The piece's id.
   * @param blob Its picture, or null for a failure.
   */
  answer(id: number, blob: Blob | null): void {
    this.onmessage?.(new MessageEvent('message', {
      data: {
        id: id,
        blob: blob,
      },
    }))
  }

  /**
   * Fails, as a thread whose script won't load or that crashed.
   */
  fail(): void {
    this.onerror?.()
  }
}

/**
 * The stand-in thread started in that order, failing the test where there is none.
 * @param index Its place among the threads started.
 */
function workerAt(index: number): FakeWorker {
  const worker = started[index]
  if (worker === undefined) {
    throw new Error(`No thread number ${index} was started`)
  }
  return worker
}

/**
 * The first piece a stand-in thread was sent, failing the test where it was sent none.
 * @param worker The thread.
 */
function firstRequest(worker: FakeWorker): EncodeRequest {
  const request = worker.received[0]
  if (request === undefined) {
    throw new Error('The thread was sent no piece')
  }
  return request
}

/**
 * Gives the page background threads and a machine with this many cores, canvases whose pixels can be read, and an
 * encoding on the page that answers with a picture of its own.
 * @param cores The machine's cores.
 * @returns The picture the page's own encoding gives, and the encoding's spy.
 */
function enableThreads(cores: number): {here: Blob,
  encodeHere: MockInstance<HTMLCanvasElement['toBlob']>} {
  started.length = 0
  vi.stubGlobal('Worker', FakeWorker)
  vi.spyOn(navigator, 'hardwareConcurrency', 'get').mockReturnValue(cores)
  const context = {
    getImageData: (_: number, __: number, width: number, height: number) => new ImageData(width, height),
    drawImage: () => undefined,
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  const here = new Blob(['encoded on the page'])
  const encodeHere = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => {
    callback(here)
  })
  return {
    here: here,
    encodeHere: encodeHere,
  }
}

/**
 * A canvas of a size in pixels.
 * @param width Pixels across.
 * @param height Pixels down.
 */
function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/**
 * The pixels a piece sent to a thread holds, failing the test where it was sent as a picture.
 * @param request The piece.
 */
function pixelsSent(request: EncodeRequest): ArrayBuffer {
  if (!('pixels' in request)) {
    throw new Error('The piece was sent as a picture, not as pixels')
  }
  return request.pixels
}

/**
 * The picture a piece sent to a thread holds, failing the test where it was sent as pixels.
 * @param request The piece.
 */
function pictureSent(request: EncodeRequest): ImageBitmap {
  if (!('picture' in request)) {
    throw new Error('The piece was sent as pixels, not as a picture')
  }
  return request.picture
}

/**
 * A stand-in picture drawn on the graphics card, and the spy that tells whether it was let go.
 * @param name Tells it from its copies.
 */
function pictureOf(name: string): {picture: ImageBitmap,
  close: Mock} {
  const close = vi.fn()
  const picture = {
    name: name,
    width: 384,
    height: 384,
    close: close,
  }
  return {
    picture: picture,
    close: close,
  }
}

/**
 * Lets the page copy pictures, each copy a stand-in of its own.
 * @returns The copies made, in order.
 */
function enableCopies(): ImageBitmap[] {
  const copies: ImageBitmap[] = []
  vi.stubGlobal('createImageBitmap', () => {
    const copy = pictureOf(`copy ${copies.length}`).picture
    copies.push(copy)
    return Promise.resolve(copy)
  })
  return copies
}

/**
 * The encoder module afresh, with no thread started yet.
 */
async function freshEncoder() {
  vi.resetModules()
  return await import('@/components/rooms/png_encoder')
}

describe('png_encoder', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  describe('encodePng', () => {
    it('should encode on a background thread where workers exist', async () => {
      const {
        here,
        encodeHere,
      } = enableThreads(8)
      const encoder = await freshEncoder()
      const picture = encoder.encodePng(canvasOf(30, 20))
      const request = firstRequest(workerAt(0))
      expect(request.width).toBe(30)
      expect(request.height).toBe(20)
      expect(pixelsSent(request).byteLength).toBe(30 * 20 * 4)
      const made = new Blob(['encoded in the thread'])
      workerAt(0).answer(request.id, made)
      const blob = await picture
      expect(blob).toBe(made)
      expect(blob).not.toBe(here)
      expect(encodeHere).not.toHaveBeenCalled()
    })

    it('should fall back to the main thread where workers are missing', async () => {
      const {
        here,
      } = enableThreads(8)
      vi.stubGlobal('Worker', undefined)
      const encoder = await freshEncoder()
      expect(await encoder.encodePng(canvasOf(30, 20))).toBe(here)
      expect(started).toHaveLength(0)
    })

    it('should fall back to the main thread for a piece whose worker failed', async () => {
      const {
        here,
      } = enableThreads(3)
      const encoder = await freshEncoder()
      const answeredNothing = encoder.encodePng(canvasOf(30, 20))
      const crashed = encoder.encodePng(canvasOf(40, 20))
      expect(started).toHaveLength(2)
      workerAt(0).answer(firstRequest(workerAt(0)).id, null)
      workerAt(1).fail()
      expect(await answeredNothing).toBe(here)
      expect(await crashed).toBe(here)
      expect(workerAt(0).terminated).toBe(true)
      expect(workerAt(1).terminated).toBe(true)
      // With both threads stopped, a later piece is encoded on the page, and no thread is sent it
      expect(await encoder.encodePng(canvasOf(50, 20))).toBe(here)
      expect(workerAt(0).received).toHaveLength(1)
      expect(workerAt(1).received).toHaveLength(1)
      expect(started).toHaveLength(2)
    })

    it('should start no more workers than the machine has cores to spare, and at most 4', async () => {
      const cases = [
        {
          cores: 1,
          threads: 1,
        },
        {
          cores: 3,
          threads: 2,
        },
        {
          cores: 16,
          threads: 4,
        },
      ]
      for (const machine of cases) {
        enableThreads(machine.cores)
        const encoder = await freshEncoder()
        expect(started).toHaveLength(0)
        void encoder.encodePng(canvasOf(10, 10))
        void encoder.encodePng(canvasOf(10, 10))
        expect(started).toHaveLength(machine.threads)
        vi.restoreAllMocks()
      }
    })

    it('should answer each piece with its own picture when several are under way', async () => {
      enableThreads(4)
      const encoder = await freshEncoder()
      const widths = [
        10,
        20,
        30,
        40,
      ]
      const pictures = widths.map((width) => encoder.encodePng(canvasOf(width, 10)))
      // The pieces are spread over the three threads, the least busy taking the next
      expect(started.map((worker) => worker.received.length)).toEqual([
        2,
        1,
        1,
      ])
      const made = new Map<number, Blob>()
      for (const worker of [...started].reverse()) {
        for (const request of [...worker.received].reverse()) {
          const blob = new Blob([`piece ${request.width} wide`])
          made.set(request.width, blob)
          worker.answer(request.id, blob)
        }
      }
      const answers = await Promise.all(pictures)
      widths.forEach((width, i) => {
        expect(answers[i]).toBe(made.get(width))
      })
    })
  })

  describe('encodePicture', () => {
    it('should hand a copy of the picture to a background thread, letting the page\'s go once encoded', async () => {
      const {
        encodeHere,
      } = enableThreads(8)
      const copies = enableCopies()
      const encoder = await freshEncoder()
      const {
        picture,
        close,
      } = pictureOf('drawn')
      const encoded = encoder.encodePicture(picture, 300, 200)
      await vi.waitFor(() => {
        expect(workerAt(0).received).toHaveLength(1)
      })
      const request = firstRequest(workerAt(0))
      expect(request.width).toBe(300)
      expect(request.height).toBe(200)
      expect(pictureSent(request)).toBe(copies[0])
      expect(close).not.toHaveBeenCalled()
      const made = new Blob(['encoded in the thread'])
      workerAt(0).answer(request.id, made)
      expect(await encoded).toBe(made)
      expect(close).toHaveBeenCalled()
      expect(encodeHere).not.toHaveBeenCalled()
    })

    it('should encode the picture on the page where workers are missing', async () => {
      const {
        here,
      } = enableThreads(8)
      vi.stubGlobal('Worker', undefined)
      enableCopies()
      const encoder = await freshEncoder()
      const {
        picture,
        close,
      } = pictureOf('drawn')
      expect(await encoder.encodePicture(picture, 300, 200)).toBe(here)
      expect(started).toHaveLength(0)
      expect(close).toHaveBeenCalled()
    })

    it('should encode the picture on the page when its thread fails', async () => {
      const {
        here,
      } = enableThreads(8)
      enableCopies()
      const encoder = await freshEncoder()
      const {
        picture,
        close,
      } = pictureOf('drawn')
      const encoded = encoder.encodePicture(picture, 300, 200)
      await vi.waitFor(() => {
        expect(workerAt(0).received).toHaveLength(1)
      })
      workerAt(0).fail()
      expect(await encoded).toBe(here)
      expect(workerAt(0).terminated).toBe(true)
      expect(close).toHaveBeenCalled()
    })

    it('should encode the picture on the page when its thread fails while the picture is being copied', async () => {
      const {
        here,
      } = enableThreads(2)
      const copies: ((copy: ImageBitmap) => void)[] = []
      vi.stubGlobal('createImageBitmap', () => new Promise<ImageBitmap>((resolve) => {
        copies.push(resolve)
      }))
      const encoder = await freshEncoder()
      const first = encoder.encodePicture(pictureOf('first').picture, 300, 200)
      const second = encoder.encodePicture(pictureOf('second').picture, 300, 200)
      copies[0]?.(pictureOf('first copy').picture)
      await vi.waitFor(() => {
        expect(workerAt(0).received).toHaveLength(1)
      })
      // The only thread fails on the first picture while the second is still being copied
      workerAt(0).answer(firstRequest(workerAt(0)).id, null)
      expect(await first).toBe(here)
      copies[1]?.(pictureOf('second copy').picture)
      expect(await second).toBe(here)
      expect(workerAt(0).received).toHaveLength(1)
    })

    it('should encode the picture on the page where it can\'t be copied for a thread', async () => {
      const {
        here,
      } = enableThreads(8)
      vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('no copy')))
      const encoder = await freshEncoder()
      expect(await encoder.encodePicture(pictureOf('drawn').picture, 300, 200)).toBe(here)
      expect(workerAt(0).received).toHaveLength(0)
    })

    it('should give no picture where the page can\'t paint it and has no workers', async () => {
      enableThreads(8)
      vi.stubGlobal('Worker', undefined)
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
      const encoder = await freshEncoder()
      expect(await encoder.encodePicture(pictureOf('drawn').picture, 300, 200)).toBeNull()
    })
  })
})
