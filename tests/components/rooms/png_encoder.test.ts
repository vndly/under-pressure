import {describe, it, expect, vi, afterEach, type MockInstance} from 'vitest'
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
      expect(request.pixels.byteLength).toBe(30 * 20 * 4)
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
})
