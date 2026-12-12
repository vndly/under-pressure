import PngEncoderWorker from '@/components/rooms/png_encoder_worker?worker'
import type {EncodeAnswer, EncodeRequest} from '@/components/rooms/png_encoder_worker'

const MOST_WORKERS = 4 // the most background threads the pool starts, however many cores the machine has

/** A piece sent to a background thread, waiting for its picture. */
interface PendingPiece {
  encodeHere: () => Promise<Blob | null> // encodes the piece on the page instead, should its thread fail
  resolve: (blob: Blob | null) => void // hands its picture on
}

/** One background thread and the pieces it has under way. */
interface Encoder {
  worker: Worker // the thread
  pending: Map<number, PendingPiece> // its pieces under way, by id
}

/** A piece sent to a thread, but for the id the pool gives it */
type UnnumberedRequest = EncodeRequest extends infer Request ? Request extends unknown ? Omit<Request, 'id'> : never : never

let encoders: Encoder[] | null = null // the pool, started on the first piece: empty where the browser has no workers
let nextId = 0 // the id the next piece sent to a thread gets

/**
 * Turns a canvas into a PNG picture on the page's own thread, as the browser does it; null where it can't.
 * @param canvas The painted canvas.
 */
function encodeHere(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, 'image/png')
  })
}

/**
 * Turns a piece drawn from a picture into a PNG picture on the page's own thread, through a canvas; null where it
 * can't.
 * @param picture The picture, the piece from its top left corner.
 * @param width The piece's width, in pixels.
 * @param height Its height.
 */
function encodePictureHere(picture: ImageBitmap, width: number, height: number): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx === null) {
    return Promise.resolve(null)
  }
  ctx.drawImage(picture, 0, 0)
  return encodeHere(canvas)
}

/**
 * How many background threads the pool starts: one core is left to the page, at least one thread, at most
 * MOST_WORKERS.
 */
function poolSize(): number {
  const cores = navigator.hardwareConcurrency || 2
  return Math.max(1, Math.min(MOST_WORKERS, cores - 1))
}

/**
 * Stops using a thread that failed, and encodes on the page each piece it still had under way.
 * @param encoder The thread.
 */
function retire(encoder: Encoder): void {
  encoders = (encoders ?? []).filter((other) => other !== encoder)
  encoder.worker.terminate()
  for (const piece of encoder.pending.values()) {
    void piece.encodeHere().then(piece.resolve)
  }
  encoder.pending.clear()
}

/**
 * Starts a background thread that answers its pieces, retired on its first failure; null where it can't start.
 */
function startEncoder(): Encoder | null {
  let worker: Worker
  try {
    worker = new PngEncoderWorker()
  } catch {
    return null
  }
  const encoder: Encoder = {
    worker: worker,
    pending: new Map(),
  }
  worker.onmessage = (event: MessageEvent<EncodeAnswer>) => {
    const piece = encoder.pending.get(event.data.id)
    if (piece === undefined) {
      return
    }
    encoder.pending.delete(event.data.id)
    if (event.data.blob === null) {
      // The thread couldn't encode it: this piece and the rest are encoded on the page
      void piece.encodeHere().then(piece.resolve)
      retire(encoder)
    } else {
      piece.resolve(event.data.blob)
    }
  }
  worker.onerror = () => {
    retire(encoder)
  }
  worker.onmessageerror = () => {
    retire(encoder)
  }
  return encoder
}

/**
 * Starts the pool's threads, or none where the browser lacks workers or the canvas they encode on.
 */
function startPool(): Encoder[] {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || !('convertToBlob' in OffscreenCanvas.prototype)) {
    return []
  }
  const pool: Encoder[] = []
  for (let i = 0; i < poolSize(); i++) {
    const encoder = startEncoder()
    if (encoder === null) {
      break
    }
    pool.push(encoder)
  }
  return pool
}

/**
 * The pool's thread with the fewest pieces under way, starting the pool on the first call; undefined where it has
 * none.
 */
function leastBusy(): Encoder | undefined {
  encoders ??= startPool()
  let best: Encoder | undefined
  for (const encoder of encoders) {
    if (best === undefined || encoder.pending.size < best.pending.size) {
      best = encoder
    }
  }
  return best
}

/**
 * A canvas's pixels, read for a thread to encode; null where they can't be read.
 * @param canvas The painted canvas.
 */
function pixelsOf(canvas: HTMLCanvasElement): ImageData | null {
  try {
    return canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height) ?? null
  } catch {
    return null
  }
}

/**
 * Sends a piece to a thread to be turned into a PNG picture; encoded on the page instead where the thread can't take
 * it or fails.
 * @param encoder The thread.
 * @param piece The piece, but for its id.
 * @param handedOver What the request hands over to the thread: unusable here afterwards.
 * @param here Encodes the piece on the page instead.
 */
function sendToThread(encoder: Encoder, piece: UnnumberedRequest, handedOver: Transferable[], here: () => Promise<Blob | null>): Promise<Blob | null> {
  const id = nextId
  nextId += 1
  return new Promise((resolve) => {
    encoder.pending.set(id, {
      encodeHere: here,
      resolve: resolve,
    })
    const request: EncodeRequest = {
      ...piece,
      id: id,
    }
    try {
      encoder.worker.postMessage(request, handedOver)
    } catch {
      encoder.pending.delete(id)
      void here().then(resolve)
    }
  })
}

/**
 * Turns a canvas into a PNG picture in a background thread where the browser has one, else on the page; null where it
 * can't be made. Keep the canvas until the picture comes: a thread that fails leaves it to be encoded on the page.
 * @param canvas The painted canvas.
 */
export function encodePng(canvas: HTMLCanvasElement): Promise<Blob | null> {
  const encoder = leastBusy()
  const pixels = encoder === undefined ? null : pixelsOf(canvas)
  if (encoder === undefined || pixels === null) {
    return encodeHere(canvas)
  }
  return sendToThread(encoder, {
    width: pixels.width,
    height: pixels.height,
    pixels: pixels.data.buffer,
  }, [pixels.data.buffer], () => encodeHere(canvas))
}

/**
 * Turns a piece drawn on the graphics card, handed over as a picture, into a PNG picture in a background thread where
 * the browser has one, else on the page; null where it can't be made. The thread gets a copy of the picture and reads
 * its pixels itself, sparing the page that work; the picture is kept until the PNG comes, so a thread that fails
 * leaves it to be encoded on the page, then let go.
 * @param picture The piece from its top left corner, premultiplied as the graphics card draws it.
 * @param width The piece's width, in pixels: the picture may be larger, and is cut to it.
 * @param height Its height.
 */
export async function encodePicture(picture: ImageBitmap, width: number, height: number): Promise<Blob | null> {
  let copy: ImageBitmap | null = null
  if (leastBusy() !== undefined) {
    try {
      copy = await createImageBitmap(picture)
    } catch {
      copy = null
    }
  }
  // Picked once the copy is made: a thread that failed meanwhile has left the pool, and would never answer
  const encoder = leastBusy()
  if (encoder === undefined) {
    copy?.close()
  }
  const blob = encoder === undefined || copy === null ?
    await encodePictureHere(picture, width, height) :
    await sendToThread(encoder, {
      width: width,
      height: height,
      picture: copy,
    }, [copy], () => encodePictureHere(picture, width, height))
  picture.close()
  return blob
}
