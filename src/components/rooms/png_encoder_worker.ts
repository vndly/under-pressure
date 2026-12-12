/** A piece sent to a background thread to be turned into a PNG picture: its pixels, or a picture to draw them from. */
export type EncodeRequest = {
  id: number // tells the piece's answer from the others under way
  width: number // pixels across
  height: number // pixels down
  pixels: ArrayBuffer // the piece's pixels, four bytes each (red, green, blue, alpha), row by row, transferred
} | {
  id: number // tells the piece's answer from the others under way
  width: number // pixels across
  height: number // pixels down
  picture: ImageBitmap // the piece from its top left corner, cut to its width and height, transferred
}

/** A background thread's answer to a piece: its PNG picture, or null where it couldn't be made. */
export interface EncodeAnswer {
  id: number // the piece's id, as asked
  blob: Blob | null // the PNG picture, or null on failure
}

/** The thread's own side of its messages: the page's types know only a window, whose postMessage asks for an origin. */
interface WorkerScope {
  onmessage: ((event: MessageEvent<EncodeRequest>) => void) | null // hears each piece
  postMessage(message: EncodeAnswer): void // answers it
}

/**
 * Turns a piece's pixels, or the picture it is drawn from, into a PNG picture on a canvas of its own; null where the
 * thread can't.
 * @param request The piece's pixels or picture, and its size.
 */
async function encode(request: EncodeRequest): Promise<Blob | null> {
  try {
    const canvas = new OffscreenCanvas(request.width, request.height)
    const ctx = canvas.getContext('2d')
    if (ctx === null) {
      return null
    }
    if ('picture' in request) {
      ctx.drawImage(request.picture, 0, 0)
      request.picture.close()
    } else {
      ctx.putImageData(new ImageData(new Uint8ClampedArray(request.pixels), request.width, request.height), 0, 0)
    }
    return await canvas.convertToBlob({
      type: 'image/png',
    })
  } catch {
    return null
  }
}

const scope = self as unknown as WorkerScope

scope.onmessage = (event) => {
  void encode(event.data).then((blob) => {
    scope.postMessage({
      id: event.data.id,
      blob: blob,
    })
  })
}
