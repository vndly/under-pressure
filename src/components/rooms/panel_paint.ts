/**
 * Paints the console panels' worn wrinkle paint into pictures a panel lays under its rivets: the wrinkle tile, shared
 * by every panel, and each panel's own wear. A panel's wear picture is kept for a while after the panel goes, so
 * walking back into a room doesn't paint it again.
 */
import {colorChannels, colorWithAlpha, tokenColor} from '@/components/displays/canvas_support'
import {panelWear, TEXTURE_TILE_SIZE, wornSpans, wrinkleTileSteps, type Chip, type ControlSpot, type PaintSurface, type PanelWear, type Scratch, type Streak} from '@/components/rooms/panel_wear'
import {countPainting, freePieces, PictureShelf, type Piece, type WearHold} from '@/components/rooms/picture_shelf'
import {encodePng} from '@/components/rooms/png_encoder'

export const WEAR_PICTURES_KEPT = 48 // wear pictures kept once no panel shows them, the most recently used first
const MOST_PIXELS_PER_CSS_PIXEL = 1 // sharper screens get the wear at this density: twice as fine took four times as long to paint
const GRIME_STEP = 4 // CSS pixels between grime samples: grime is soft, so it is worked out coarse and smoothed
const SURFACE_PIXELS_PER_CSS_PIXEL = 1 // the rubbed and worn paint is soft, so it is worked out at most this finely
const PIECE_SIZE = 192 // CSS pixels a side, at most, of each piece a wear picture is cut into: making one big picture stalls a frame
const FRAME_SHARE_MS = 8 // the most painting takes of a frame before it waits for the next, so the game never stalls
const FASTER_FRAME_SHARE_MS = 14 // the most it takes while painting faster: nothing is played behind the loading screen

/** Each kind of control the panels hold, by the class of the element that holds it */
const CONTROL_KINDS: [string, ControlSpot['kind']][] = [
  [
    '.valve-wheel',
    'wheel',
  ],
  [
    '.crank-wheel',
    'wheel',
  ],
  [
    '.control-lever',
    'lever',
  ],
  [
    '.hold-button',
    'button',
  ],
  [
    '.ping-button',
    'button',
  ],
  [
    '.tool-cabinet-slot',
    'button',
  ],
]

/** The worn paint's colours, from the tokens */
interface Palette {
  panel: string // the paint
  light: string // light on the paint
  dark: string // shade on it
  steel: string // bare steel through it
  rust: string
  grime: string
}

/** A piece of a picture being painted, in CSS pixels from the picture's top left corner */
export interface PieceArea {
  x: number // its left side
  y: number // its top
  width: number
  height: number
}

const wearPictures = new PictureShelf(WEAR_PICTURES_KEPT) // by panel, size and controls
const textureTiles = new Map<number, Promise<HTMLCanvasElement | null>>() // the wrinkle tile, by pixel density
const texturePictures = new Map<number, Promise<string | null>>() // the wrinkle tile as a picture, by pixel density
let paintings = 0 // paintings under way or waiting their turn
let line: Promise<unknown> = Promise.resolve() // the paintings, one after another
let lesserLine: Promise<unknown> = Promise.resolve() // the lesser paintings, one after another, each joining the line once it stands empty
let emptyLineWaits: (() => void)[] = [] // lesser paintings waiting for the line to stand empty
let sliceStart = 0 // when the painting's share of the current frame began
let frameShare = FRAME_SHARE_MS // the most painting takes of a frame now

/**
 * Paints in turn, one picture after another, sharing each frame's slice of time between them.
 * @param work The painting.
 */
export function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (paintings === 0) {
    sliceStart = performance.now()
  }
  paintings++
  const turn = line.then(work).finally(() => {
    paintings--
    if (paintings === 0) {
      const waits = emptyLineWaits
      emptyLineWaits = []
      for (const wait of waits) {
        wait()
      }
    }
  })
  line = turn.catch(() => undefined)
  return turn
}

/**
 * Paints in a lesser turn: only once no other painting is under way or waiting, one lesser painting at a time, so
 * the panels and walls asked for meanwhile always go first. The parts' wear paints this way.
 * @param work The painting.
 */
export function inLesserTurn<T>(work: () => Promise<T>): Promise<T> {
  const turn = lesserLine.then(async () => {
    if (paintings > 0) {
      await new Promise<void>((resolve) => {
        emptyLineWaits.push(resolve)
      })
    }
    return await inTurn(work)
  })
  lesserLine = turn.catch(() => undefined)
  return turn
}

/**
 * Lets the painting take more of each frame, while nothing is played, so it finishes sooner; or back to its usual
 * share, which keeps the game smooth.
 * @param on Whether to paint faster.
 */
export function paintFaster(on: boolean): void {
  frameShare = on ? FASTER_FRAME_SHARE_MS : FRAME_SHARE_MS
}

/**
 * Waits for the next frame once the painting has used its slice of this one.
 */
export async function breathe(): Promise<void> {
  if (performance.now() - sliceStart < frameShare) {
    return
  }
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      resolve()
    })
  })
  sliceStart = performance.now()
}

/**
 * Device pixels per CSS pixel for the pictures.
 */
export function pixelRatio(): number {
  return Math.min(MOST_PIXELS_PER_CSS_PIXEL, window.devicePixelRatio || 1)
}

/**
 * The radius of the panels' rounded corners in CSS pixels, half a rem as the panel draws them, which is also how far
 * in its rivets sit; it grows with the browser's font size.
 */
function panelCorner(): number {
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
  return (Number.isFinite(rem) && rem > 0 ? rem : 16) / 2
}

/**
 * Reads the worn paint's colours from the tokens.
 */
function palette(): Palette {
  return {
    panel: tokenColor('--color-panel'),
    light: tokenColor('--color-engraving'),
    dark: tokenColor('--color-plate'),
    steel: tokenColor('--color-bare-steel'),
    rust: tokenColor('--color-rust'),
    grime: tokenColor('--color-grime'),
  }
}

/**
 * Turns a canvas into a picture at a blob: address, encoded in a background thread where the browser has one.
 * @param canvas The painted canvas.
 */
async function pictureOf(canvas: HTMLCanvasElement): Promise<string | null> {
  const blob = await encodePng(canvas)
  return blob === null ? null : URL.createObjectURL(blob)
}

/**
 * A blank canvas of a size in device pixels, with its context, or null where the browser can't paint.
 * @param width Device pixels across.
 * @param height Device pixels down.
 */
export function blankCanvas(width: number, height: number): {canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D} | null {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  // Kept in memory rather than on the graphics card, so turning it into a picture doesn't stall the page
  const ctx = canvas.getContext('2d', {
    willReadFrequently: true,
  })
  return ctx === null ? null : {
    canvas: canvas,
    ctx: ctx,
  }
}

/**
 * Finds a panel's controls by the drawings they are made of, measured from the panel's top left corner in the
 * panel's own CSS pixels, however the room is magnified on screen.
 * @param panel The panel.
 */
export function controlSpots(panel: HTMLElement): ControlSpot[] {
  const box = panel.getBoundingClientRect()
  const magnified = panel.offsetWidth > 0 ? box.width / panel.offsetWidth : 1
  const spots: ControlSpot[] = []
  for (const [
    selector,
    kind,
  ] of CONTROL_KINDS) {
    for (const control of panel.querySelectorAll(selector)) {
      const drawing = control.querySelector('svg') ?? control
      const rect = drawing.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        spots.push({
          kind: kind,
          x: (rect.left - box.left) / magnified,
          y: (rect.top - box.top) / magnified,
          width: rect.width / magnified,
          height: rect.height / magnified,
        })
      }
    }
  }
  return spots
}

/**
 * The wrinkle tile on a canvas, painted once for the screen's pixel density and shared by every panel and the
 * bulkhead; null where the browser can't paint.
 */
export function paintTextureTile(): Promise<HTMLCanvasElement | null> {
  const ratio = pixelRatio()
  let tile = textureTiles.get(ratio)
  if (tile === undefined) {
    tile = countPainting(inTurn(() => drawTexture(ratio)))
    textureTiles.set(ratio, tile)
    // Where it couldn't be painted, a later panel tries again
    void tile.then((canvas) => {
      if (canvas === null) {
        textureTiles.delete(ratio)
      }
    })
  }
  return tile
}

/**
 * The wrinkle tile as a picture, made once for the screen's pixel density and shared by every panel; null where the
 * browser can't paint.
 */
export function paintTexture(): Promise<string | null> {
  const ratio = pixelRatio()
  let picture = texturePictures.get(ratio)
  if (picture === undefined) {
    picture = countPainting(paintTextureTile().then((tile) => tile === null ? null : pictureOf(tile)))
    texturePictures.set(ratio, picture)
    // Where it couldn't be painted, a later panel tries again
    void picture.then((url) => {
      if (url === null) {
        texturePictures.delete(ratio)
      }
    })
  }
  return picture
}

/**
 * Paints the wrinkle tile: light where the paint catches the light, shade where it doesn't, clear elsewhere.
 * @param ratio Device pixels per CSS pixel.
 */
async function drawTexture(ratio: number): Promise<HTMLCanvasElement | null> {
  const size = Math.round(TEXTURE_TILE_SIZE * ratio)
  const surface = blankCanvas(size, size)
  if (surface === null) {
    return null
  }
  const steps = wrinkleTileSteps(size)
  let step = steps.next()
  while (!step.done) {
    await breathe()
    step = steps.next()
  }
  const tones = step.value
  const [
    lightRed,
    lightGreen,
    lightBlue,
  ] = colorChannels(tokenColor('--color-engraving'))
  const [
    darkRed,
    darkGreen,
    darkBlue,
  ] = colorChannels(tokenColor('--color-plate'))
  const image = surface.ctx.createImageData(size, size)
  for (let i = 0; i < tones.length; i++) {
    const tone = tones[i] ?? 0
    const lit = tone > 0
    image.data[i * 4] = lit ? lightRed : darkRed
    image.data[i * 4 + 1] = lit ? lightGreen : darkGreen
    image.data[i * 4 + 2] = lit ? lightBlue : darkBlue
    image.data[i * 4 + 3] = Math.min(235, Math.abs(tone) * 255)
  }
  surface.ctx.putImageData(image, 0, 0)
  return surface.canvas
}

/**
 * Holds a panel's wear picture for its size and controls, painting it unless it is kept from before.
 * @param width The panel's width, in CSS pixels.
 * @param height Its height.
 * @param controls Where its controls are.
 * @param name Names the panel, so each panel wears its own way.
 */
export async function holdWear(width: number, height: number, controls: ControlSpot[], name: string): Promise<WearHold> {
  const ratio = pixelRatio()
  const corner = panelCorner()
  const key = [
    name,
    width,
    height,
    ratio,
    corner,
    ...controls.map((spot) => [
      spot.kind,
      spot.x,
      spot.y,
      spot.width,
      spot.height,
    ].map((part) => typeof part === 'number' ? Math.round(part) : part).join(',')),
  ].join('|')
  return await wearPictures.hold(key, async () => {
    // Out of turn: the next painting goes on while the browser makes this one's pictures
    const pieces = await inTurn(() => drawWear(width, height, controls, name, corner, ratio))
    return pieces === null ? null : await piecesReady(pieces)
  })
}

/**
 * The areas a picture is cut into, each at most PIECE_SIZE CSS pixels a side, row by row.
 * @param width The picture's width, in CSS pixels.
 * @param height Its height.
 */
function pieceAreas(width: number, height: number): PieceArea[] {
  const areas: PieceArea[] = []
  for (let y = 0; y < height; y += PIECE_SIZE) {
    for (let x = 0; x < width; x += PIECE_SIZE) {
      areas.push({
        x: x,
        y: y,
        width: Math.min(PIECE_SIZE, width - x),
        height: Math.min(PIECE_SIZE, height - y),
      })
    }
  }
  return areas
}

/**
 * Paints one piece of a picture on its own canvas at once, then turns it into a picture, which the browser does away
 * from the page, so the pieces asked for one after another are made side by side; null where the browser can't paint.
 * @param area The piece's area of the picture, in CSS pixels.
 * @param ratio Device pixels per CSS pixel.
 * @param paint Paints the picture, in CSS pixels, onto the piece's canvas moved so it shows its own part.
 */
async function paintPiece(area: PieceArea, ratio: number, paint: (ctx: CanvasRenderingContext2D, area: PieceArea) => void): Promise<Piece | null> {
  const piece = blankCanvas(area.width * ratio, area.height * ratio)
  if (piece === null) {
    return null
  }
  piece.ctx.setTransform(ratio, 0, 0, ratio, -area.x * ratio, -area.y * ratio)
  paint(piece.ctx, area)
  const url = await pictureOf(piece.canvas)
  return url === null ? null : {
    url: url,
    ...area,
  }
}

/**
 * Paints a picture a piece at a time, each at most PIECE_SIZE CSS pixels a side, a frame apart when need be, starting
 * each piece's picture as it goes: painting a whole panel and turning it into one picture at once stalls the game. Done
 * once every piece is painted, its pictures still being made: piecesReady waits for them, out of the painting's turn.
 * @param width The picture's width, in CSS pixels.
 * @param height Its height.
 * @param ratio Device pixels per CSS pixel.
 * @param paint Paints the picture, in CSS pixels, onto a piece's canvas moved so it shows its own part, the area it
 * shows.
 */
export async function paintPieces(width: number, height: number, ratio: number, paint: (ctx: CanvasRenderingContext2D, area: PieceArea) => void): Promise<PiecesUnderWay> {
  const pieces = noPiecesYet()
  for (const area of pieceAreas(width, height)) {
    await breathe()
    if (pieces.failed) {
      break
    }
    startPiece(pieces, area, ratio, paint)
  }
  return pieces
}

/** Pieces of a picture being turned into pictures, each while the next is painted */
export interface PiecesUnderWay {
  pending: Promise<Piece | null>[] // in the order they are laid
  failed: boolean // whether one couldn't be made: the picture is lost, so no more of it is painted
}

/**
 * No pieces under way yet.
 */
export function noPiecesYet(): PiecesUnderWay {
  return {
    pending: [],
    failed: false,
  }
}

/**
 * Paints a piece and starts turning it into a picture, not waiting for it: the next piece is painted meanwhile.
 * @param pieces The pieces under way, which it joins.
 * @param area The piece's area of the picture, in CSS pixels.
 * @param ratio Device pixels per CSS pixel.
 * @param paint Paints the picture, as paintPiece takes it.
 */
function startPiece(pieces: PiecesUnderWay, area: PieceArea, ratio: number, paint: (ctx: CanvasRenderingContext2D, area: PieceArea) => void): void {
  const piece = paintPiece(area, ratio, paint)
  pieces.pending.push(piece)
  void piece.then((made) => {
    if (made === null) {
      pieces.failed = true
    }
  }, () => {
    pieces.failed = true
  })
}

/**
 * Waits for the pieces under way; null, freeing the others, where any of them couldn't be made.
 * @param underWay The pieces under way.
 */
export async function piecesReady(underWay: PiecesUnderWay): Promise<Piece[] | null> {
  const pieces = await Promise.all(underWay.pending)
  const ready = pieces.filter((piece): piece is Piece => piece !== null)
  if (ready.length < pieces.length) {
    freePieces(ready)
    return null
  }
  return ready
}

/** What a piece's turn leaves: the turn of the piece after it, or whether the picture is done (false: given up) */
type PieceStep = boolean | {next: Promise<PieceStep>}

/**
 * Paints a big picture a piece at a time, as paintPieces does, but each piece in a turn of its own: paintings asked for
 * meanwhile, such as a room's panels, go between its pieces instead of waiting for the whole picture. Gives up,
 * freeing what it has painted, once nothing wants the picture.
 * @param width The picture's width, in CSS pixels.
 * @param height Its height.
 * @param ratio Device pixels per CSS pixel.
 * @param paint Paints the picture, in CSS pixels, onto a piece's canvas moved so it shows its own part, the area it
 * shows.
 * @param wanted Whether the picture is still wanted.
 */
export async function piecesInTurns(
  width: number,
  height: number,
  ratio: number,
  paint: (ctx: CanvasRenderingContext2D, area: PieceArea) => void,
  wanted: () => boolean,
): Promise<Piece[] | null> {
  const areas = pieceAreas(width, height)
  const pieces = noPiecesYet()
  /**
   * Paints one piece in a turn of its own. The next piece's turn is queued before this one ends, behind any painting
   * asked for meanwhile, so the line never stands idle between pieces, which would start a fresh slice of the frame.
   * @param index The piece's place among the areas.
   */
  const turnOf = (index: number): Promise<PieceStep> => inTurn(async () => {
    await breathe()
    const area = areas[index]
    if (area === undefined) {
      return true
    }
    // Given up once nothing wants it, or once a piece of it couldn't be made
    if (!wanted() || pieces.failed) {
      return false
    }
    startPiece(pieces, area, ratio, paint)
    return {
      next: turnOf(index + 1),
    }
  })
  let step = await turnOf(0)
  while (typeof step !== 'boolean') {
    step = await step.next
  }
  if (!step) {
    freePieces(await piecesReady(pieces))
    return null
  }
  return await piecesReady(pieces)
}

/**
 * Paints a panel's wear: grime, then the paint rubbed and worn through, then rust and water streaks, chips and
 * scratches; clear where the paint is untouched, so the wrinkle and the paint show through.
 * @param width The panel's width, in CSS pixels.
 * @param height Its height.
 * @param controls Where its controls are.
 * @param name Names the panel.
 * @param corner The radius of the panel's rounded corners, in CSS pixels.
 * @param ratio Device pixels per CSS pixel.
 */
async function drawWear(
  width: number,
  height: number,
  controls: ControlSpot[],
  name: string,
  corner: number,
  ratio: number,
): Promise<PiecesUnderWay | null> {
  const wear = panelWear(width, height, controls, name, corner)
  const colors = palette()
  const grime = await grimeOf(wear, width, height, colors)
  const surface = await surfaceOf(wear, controls, width, height, ratio, colors)
  if (grime === null || surface === null) {
    return null
  }
  const tones: Record<Streak['tone'], string> = {
    rust: colors.rust,
    washed: colors.light,
    stain: colors.grime,
  }
  return await paintPieces(width, height, ratio, (ctx) => {
    // Both worked out coarser than the picture, so smoothed as they are laid on
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'low'
    ctx.drawImage(grime, 0, 0, grime.width * GRIME_STEP, grime.height * GRIME_STEP)
    ctx.drawImage(surface, 0, 0, width, height)
    for (const bloom of wear.blooms) {
      const glow = ctx.createRadialGradient(bloom.x, bloom.y, 1, bloom.x, bloom.y, bloom.radius)
      glow.addColorStop(0, colorWithAlpha(colors.rust, bloom.alpha))
      glow.addColorStop(1, colorWithAlpha(colors.rust, 0))
      ctx.fillStyle = glow
      ctx.fillRect(bloom.x - bloom.radius, bloom.y - bloom.radius, bloom.radius * 2, bloom.radius * 2)
    }
    for (const streak of wear.streaks) {
      drawStreak(ctx, streak, tones[streak.tone])
    }
    for (const chip of wear.chips) {
      drawChip(ctx, chip, colors)
    }
    for (const scratch of wear.scratches) {
      drawScratch(ctx, scratch, colors)
    }
  })
}

/**
 * Works the grime out coarse, one point every GRIME_STEP CSS pixels, as a small canvas to be smoothed over the panel;
 * null where the browser can't paint.
 * @param wear The panel's wear.
 * @param width The panel's width, in CSS pixels.
 * @param height Its height.
 * @param colors The worn paint's colours.
 */
async function grimeOf(wear: PanelWear, width: number, height: number, colors: Palette): Promise<HTMLCanvasElement | null> {
  const across = Math.ceil(width / GRIME_STEP)
  const down = Math.ceil(height / GRIME_STEP)
  const coarse = blankCanvas(across, down)
  if (coarse === null) {
    return null
  }
  const [
    red,
    green,
    blue,
  ] = colorChannels(colors.grime)
  const image = coarse.ctx.createImageData(across, down)
  for (let row = 0; row < down; row++) {
    await breathe()
    for (let column = 0; column < across; column++) {
      const offset = (row * across + column) * 4
      image.data[offset] = red
      image.data[offset + 1] = green
      image.data[offset + 2] = blue
      image.data[offset + 3] = wear.grimeAt(column * GRIME_STEP, row * GRIME_STEP) * 255
    }
  }
  coarse.ctx.putImageData(image, 0, 0)
  return coarse.canvas
}

/**
 * Works out the paint rubbed smooth and thin round the controls, and worn through to the steel there and along the
 * edges, point by point only where the paint may be worn, at most once per CSS pixel, as a canvas to be smoothed over
 * the panel; null where the browser can't paint.
 * @param wear The panel's wear.
 * @param controls Where the panel's controls are.
 * @param width The panel's width, in CSS pixels.
 * @param height Its height.
 * @param ratio Device pixels per CSS pixel.
 * @param colors The worn paint's colours.
 */
async function surfaceOf(
  wear: PanelWear,
  controls: ControlSpot[],
  width: number,
  height: number,
  ratio: number,
  colors: Palette,
): Promise<HTMLCanvasElement | null> {
  const fineness = Math.min(ratio, SURFACE_PIXELS_PER_CSS_PIXEL)
  const pixelWidth = Math.max(1, Math.round(width * fineness))
  const pixelHeight = Math.max(1, Math.round(height * fineness))
  const layer = blankCanvas(pixelWidth, pixelHeight)
  if (layer === null) {
    return null
  }
  // Laid in this order, each over the ones before
  const layers = [
    colorChannels(colors.panel),
    colorChannels(colors.light),
    colorChannels(colors.dark),
    colorChannels(colors.steel),
  ]
  const image = layer.ctx.createImageData(pixelWidth, pixelHeight)
  for (let py = 0; py < pixelHeight; py++) {
    await breathe()
    const y = (py + 0.5) / fineness
    for (const [
      from,
      to,
    ] of wornSpans(y, width, height, controls)) {
      const last = Math.min(pixelWidth, Math.ceil(to * fineness))
      for (let px = Math.max(0, Math.floor(from * fineness)); px < last; px++) {
        paintPixel(image.data, py * pixelWidth + px, wear.surfaceAt((px + 0.5) / fineness, y), layers)
      }
    }
  }
  layer.ctx.putImageData(image, 0, 0)
  return layer.canvas
}

/**
 * Lays a worn point's coverages, in order, into one pixel of a picture.
 * @param pixels The picture's pixels.
 * @param index The pixel's place in the picture.
 * @param worn How the paint there is worn.
 * @param layers The colours of the panel's paint, light, shade and bare steel, as channels.
 */
function paintPixel(pixels: Uint8ClampedArray, index: number, worn: PaintSurface, layers: [number, number, number, number][]): void {
  const coverages = [
    worn.rub,
    worn.sheen,
    worn.rim,
    worn.bare,
  ]
  let red = 0
  let green = 0
  let blue = 0
  let alpha = 0
  for (let i = 0; i < layers.length; i++) {
    const coverage = coverages[i] ?? 0
    const color = layers[i]
    if (coverage > 0 && color !== undefined) {
      red = color[0] * coverage + red * (1 - coverage)
      green = color[1] * coverage + green * (1 - coverage)
      blue = color[2] * coverage + blue * (1 - coverage)
      alpha = coverage + alpha * (1 - coverage)
    }
  }
  if (alpha > 0) {
    pixels[index * 4] = red / alpha
    pixels[index * 4 + 1] = green / alpha
    pixels[index * 4 + 2] = blue / alpha
    pixels[index * 4 + 3] = alpha * 255
  }
}

/**
 * Paints a streak running down the paint, wide at its source and fading away.
 * @param ctx The wear canvas, in CSS pixels.
 * @param streak The streak.
 * @param color Its colour.
 */
export function drawStreak(ctx: CanvasRenderingContext2D, streak: Streak, color: string): void {
  const {
    x, y, length, width, drift,
  } = streak
  const fading = ctx.createLinearGradient(x, y, x, y + length)
  fading.addColorStop(0, colorWithAlpha(color, streak.alpha))
  fading.addColorStop(0.35, colorWithAlpha(color, streak.alpha * 0.6))
  fading.addColorStop(1, colorWithAlpha(color, 0))
  ctx.fillStyle = fading
  ctx.beginPath()
  ctx.moveTo(x - width / 2, y)
  ctx.quadraticCurveTo(x - width / 2 + drift, y + length * 0.5, x + drift - width * 0.15, y + length)
  ctx.lineTo(x + drift + width * 0.15, y + length)
  ctx.quadraticCurveTo(x + width / 2 + drift, y + length * 0.5, x + width / 2, y)
  ctx.closePath()
  ctx.fill()
}

/**
 * Traces a chip's irregular outline.
 * @param ctx The wear canvas, in CSS pixels.
 * @param chip The chip.
 * @param size Its reach from the centre.
 * @param drop How far below the chip's centre to trace it.
 */
export function traceChip(ctx: CanvasRenderingContext2D, chip: Chip, size: number, drop: number): void {
  const count = chip.corners.length
  ctx.beginPath()
  for (let i = 0; i <= count; i++) {
    const angle = (i / count) * Math.PI * 2
    const reach = size * (chip.corners[i % count] ?? 1)
    const localX = Math.cos(angle) * reach
    const localY = Math.sin(angle) * reach * chip.squash
    const pointX = chip.x + localX * Math.cos(chip.turn) - localY * Math.sin(chip.turn)
    const pointY = chip.y + drop + localX * Math.sin(chip.turn) + localY * Math.cos(chip.turn)
    if (i === 0) {
      ctx.moveTo(pointX, pointY)
    } else {
      ctx.lineTo(pointX, pointY)
    }
  }
  ctx.closePath()
}

/**
 * Paints a chip: a hole in the paint, lit on its lower lip and shaded under its upper one, showing bare steel, or
 * only an older, darker coat where it is tiny; a rusted chip weeps rust down the paint.
 * @param ctx The wear canvas, in CSS pixels.
 * @param chip The chip.
 * @param colors The worn paint's colours.
 */
function drawChip(ctx: CanvasRenderingContext2D, chip: Chip, colors: Palette): void {
  traceChip(ctx, chip, chip.size, 0.5)
  ctx.fillStyle = colorWithAlpha(colors.light, 0.35)
  ctx.fill()
  traceChip(ctx, chip, chip.size, 0)
  ctx.fillStyle = colorWithAlpha(colors.dark, 0.6)
  ctx.fill()
  traceChip(ctx, chip, chip.size * 0.86, Math.min(0.6, chip.size * 0.2))
  const shallow = chip.size < 1.5 && !chip.rusty
  if (shallow) {
    ctx.fillStyle = colorWithAlpha(colors.dark, 0.35)
  } else {
    ctx.fillStyle = colorWithAlpha(chip.rusty ? colors.rust : colors.steel, 0.95)
  }
  ctx.fill()
  if (chip.size > 1.8 && !chip.rusty) {
    traceChip(ctx, chip, chip.size * 0.5, 0.3)
    ctx.fillStyle = colorWithAlpha(colors.steel, 0.85)
    ctx.fill()
  }
  if (chip.rusty && chip.weep > 0) {
    drawStreak(ctx, {
      x: chip.x,
      y: chip.y + chip.size * 0.6,
      length: chip.weep,
      width: chip.size * 0.9,
      drift: 0,
      tone: 'rust',
      alpha: 0.35,
    }, colors.rust)
  }
}

/**
 * Traces a scratch.
 * @param ctx The wear canvas, in CSS pixels.
 * @param scratch The scratch.
 */
export function traceScratch(ctx: CanvasRenderingContext2D, scratch: Scratch): void {
  ctx.beginPath()
  if (scratch.shape === 'arc') {
    ctx.arc(scratch.x, scratch.y, scratch.radius, scratch.start, scratch.end, scratch.end < scratch.start)
  } else {
    ctx.moveTo(scratch.x1, scratch.y1)
    ctx.quadraticCurveTo(scratch.bendX, scratch.bendY, scratch.x2, scratch.y2)
  }
}

/**
 * Paints a scratch: a bright line where the paint is cut, with its dark groove just above; a light one only scuffs
 * the paint.
 * @param ctx The wear canvas, in CSS pixels.
 * @param scratch The scratch.
 * @param colors The worn paint's colours.
 */
function drawScratch(ctx: CanvasRenderingContext2D, scratch: Scratch, colors: Palette): void {
  ctx.lineCap = 'round'
  ctx.save()
  ctx.translate(0, -0.45)
  traceScratch(ctx, scratch)
  ctx.strokeStyle = colorWithAlpha(colors.dark, scratch.deep ? 0.32 : 0.14)
  ctx.lineWidth = scratch.deep ? 0.8 : 0.6
  ctx.stroke()
  ctx.restore()
  traceScratch(ctx, scratch)
  ctx.strokeStyle = scratch.deep ? colorWithAlpha(colors.steel, 0.7) : colorWithAlpha(colors.light, 0.22)
  ctx.lineWidth = scratch.deep ? 0.7 : 0.6
  ctx.stroke()
}
