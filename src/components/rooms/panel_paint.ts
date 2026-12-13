/**
 * Paints the console panels' worn wrinkle paint into pictures a panel lays under its rivets: the wrinkle tile, shared
 * by every panel, and each panel's own wear, drawn on the graphics card a piece at a time and turned into PNG pictures
 * by the encoder pool. A panel's wear picture is kept for a while after the panel goes, so walking back into a room
 * doesn't paint it again. Holds the painting line every wear painting takes its turns in.
 */
import {colorWithAlpha, tokenColor} from '@/components/displays/canvas_support'
import {panelWear, type Chip, type ControlSpot, type Scratch, type Streak} from '@/components/rooms/panel_wear'
import {countPainting, freePieces, PictureShelf, type Piece, type WearHold} from '@/components/rooms/picture_shelf'
import {encodePicture} from '@/components/rooms/png_encoder'
import {panelWearOnGl, wearDrawable, wrinkleTileOnGl, type GlPicture} from '@/components/rooms/wear_gl'

export const WEAR_PICTURES_KEPT = 48 // wear pictures kept once no panel shows them, the most recently used first
const MOST_PIXELS_PER_CSS_PIXEL = 1 // sharper screens get the wear at this density: twice as fine made loading about a second longer and took four times the pictures' memory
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

/** Draws a piece of a picture at once, then turns it into a PNG picture; null where it can't be made */
export type PieceMaker = (area: PieceArea) => Promise<Blob | null>

const wearPictures = new PictureShelf(WEAR_PICTURES_KEPT) // by panel, size and controls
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
 * Cuts a picture drawn on the graphics card into pieces as they are asked for, each drawn at once and handed to the
 * encoder pool to be turned into a PNG picture.
 * @param picture The picture.
 */
export function glPieces(picture: GlPicture): PieceMaker {
  return async (area) => {
    const piece = await picture.paint(area)
    return piece === null ? null : await encodePicture(piece.picture, piece.width, piece.height)
  }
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
 * The wrinkle tile as a picture, made once for the screen's pixel density and shared by every panel; null where the
 * browser can't paint.
 */
export function paintTexture(): Promise<string | null> {
  const ratio = pixelRatio()
  let picture = texturePictures.get(ratio)
  if (picture === undefined) {
    const drawn = inTurn(() => wrinkleTileOnGl(ratio, tokenColor('--color-engraving'), tokenColor('--color-plate')))
    // Out of turn: the next painting goes on while the browser makes the picture
    picture = countPainting(drawn.then(async (piece) => {
      const blob = piece === null ? null : await encodePicture(piece.picture, piece.width, piece.height)
      return blob === null ? null : URL.createObjectURL(blob)
    }))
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
 * Draws one piece of a picture at once, then turns it into a picture, which the browser does away from the page, so
 * the pieces asked for one after another are made side by side; null where the browser can't paint.
 * @param area The piece's area of the picture, in CSS pixels.
 * @param make Draws the piece and turns it into a PNG picture.
 */
async function paintPiece(area: PieceArea, make: PieceMaker): Promise<Piece | null> {
  const blob = await make(area)
  return blob === null ? null : {
    url: URL.createObjectURL(blob),
    ...area,
  }
}

/**
 * Paints a picture a piece at a time, each at most PIECE_SIZE CSS pixels a side, a frame apart when need be, starting
 * each piece's picture as it goes: painting a whole panel and turning it into one picture at once stalls the game. Done
 * once every piece is drawn, its pictures still being made: piecesReady waits for them, out of the painting's turn.
 * @param width The picture's width, in CSS pixels.
 * @param height Its height.
 * @param make Draws a piece, the area it shows, and turns it into a PNG picture.
 */
export async function paintPieces(width: number, height: number, make: PieceMaker): Promise<PiecesUnderWay> {
  const pieces = noPiecesYet()
  for (const area of pieceAreas(width, height)) {
    await breathe()
    if (pieces.failed) {
      break
    }
    startPiece(pieces, area, make)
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
 * Draws a piece and starts turning it into a picture, not waiting for it: the next piece is drawn meanwhile.
 * @param pieces The pieces under way, which it joins.
 * @param area The piece's area of the picture, in CSS pixels.
 * @param make Draws the piece and turns it into a PNG picture.
 */
function startPiece(pieces: PiecesUnderWay, area: PieceArea, make: PieceMaker): void {
  const piece = paintPiece(area, make)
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
 * freeing what it has painted, once nothing wants the picture. Done once every piece is drawn, or once it gave up.
 * @param width The picture's width, in CSS pixels.
 * @param height Its height.
 * @param make Draws a piece, the area it shows, and turns it into a PNG picture.
 * @param wanted Whether the picture is still wanted.
 * @param drawn Called once no more pieces will be drawn, before their pictures are made.
 */
export async function piecesInTurns(
  width: number,
  height: number,
  make: PieceMaker,
  wanted: () => boolean,
  drawn: () => void = () => undefined,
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
    startPiece(pieces, area, make)
    return {
      next: turnOf(index + 1),
    }
  })
  let step = await turnOf(0)
  while (typeof step !== 'boolean') {
    step = await step.next
  }
  drawn()
  if (!step) {
    freePieces(await piecesReady(pieces))
    return null
  }
  return await piecesReady(pieces)
}

/**
 * Paints a panel's wear on the graphics card: grime, then the paint rubbed and worn through, then rust and water
 * streaks, chips and scratches; clear where the paint is untouched, so the wrinkle and the paint show through. Null
 * where the browser can't paint.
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
  if (!wearDrawable()) {
    return null
  }
  const wear = panelWear(width, height, controls, name, corner)
  await breathe()
  const picture = panelWearOnGl(wear, width, height, ratio, palette())
  if (picture === null) {
    return null
  }
  try {
    return await paintPieces(width, height, glPieces(picture))
  } finally {
    picture.free()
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
