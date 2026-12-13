/**
 * Paints the bulkhead's worn paint: a room's whole wall for the size it is shown at, plates, seams and rivets
 * included, into pictures laid over the plain plates, as the panels' wear is. The wall's wear is worked out here and
 * drawn on the graphics card a piece at a time, each piece in its own turn in the panels' line, so walking into a room
 * never stalls the game and the room's panels never wait for the whole wall. A wall the bulkhead no longer wants, as
 * the crew turns for another room, is given up. The walls shown most recently are kept, so walking back into a room
 * doesn't paint it again.
 */
import {tokenColor} from '@/components/displays/canvas_support'
import {GRIME_CELL, lowGrime, plateWear, platesIn, type LowGrime, type PlateWear} from '@/components/rooms/bulkhead_wear'
import {breathe, glPieces, inTurn, piecesInTurns, pixelRatio} from '@/components/rooms/panel_paint'
import {PictureShelf, type Piece, type WearHold} from '@/components/rooms/picture_shelf'
import {wallWearOnGl, wearDrawable, type WallColors} from '@/components/rooms/wear_gl'
import {ROOMS_BOW_TO_STERN, type RoomId} from '@/game/catalog'

export const WALLS_KEPT = ROOMS_BOW_TO_STERN.length // walls kept once no bulkhead shows them, the most recently shown last: every room's, so walking back never paints one again

const walls = new PictureShelf(WALLS_KEPT) // by room, size and pixel density

/**
 * Reads the wall's colours from the tokens.
 */
function palette(): WallColors {
  return {
    wall: tokenColor('--color-bulkhead'),
    fresh: tokenColor('--color-steel-dark'),
    light: tokenColor('--color-engraving'),
    dark: tokenColor('--color-plate'),
    steel: tokenColor('--color-bare-steel'),
    rust: tokenColor('--color-rust'),
    grime: tokenColor('--color-grime'),
  }
}

/**
 * Holds a room's worn wall for a size, painting it unless it is kept from before.
 * @param width The wall's width, in CSS pixels.
 * @param height Its height.
 * @param room The room whose wall it is.
 * @param wanted Whether the wall is still wanted: once no hold on it wants it, its painting is given up.
 */
export async function holdWall(width: number, height: number, room: RoomId, wanted: () => boolean = () => true): Promise<WearHold> {
  const ratio = pixelRatio()
  const key = [
    room,
    Math.round(width),
    Math.round(height),
    ratio,
  ].join('|')
  return await walls.hold(key, (stillWanted) => drawWall(width, height, room, ratio, stillWanted), wanted)
}

/**
 * Paints a room's whole wall: works out each plate's wear and the grime at the wall's foot in one turn, then draws
 * the wall on the graphics card a piece at a time, each in a turn of its own. On each piece, layer by layer across
 * every plate, so wear running from one plate onto the next lies in the right order: the paint's shades and its
 * wrinkle, the grime at the wall's foot and in the seams, water streaks, scuffs, chips and rust, then the seams and
 * rivets over all. Null where the browser can't paint, or once the wall is no longer wanted.
 * @param width The wall's width, in CSS pixels.
 * @param height Its height.
 * @param room The room whose wall it is.
 * @param ratio Device pixels per CSS pixel.
 * @param wanted Whether the wall is still wanted.
 */
async function drawWall(
  width: number,
  height: number,
  room: RoomId,
  ratio: number,
  wanted: () => boolean,
): Promise<Piece[] | null> {
  const picture = await inTurn(async () => {
    if (!wanted() || !wearDrawable()) {
      return null
    }
    const wears: PlateWear[] = []
    for (const plate of platesIn(width, height)) {
      await breathe()
      wears.push(plateWear(plate, room, height))
    }
    await breathe()
    // A sample beyond each side, so the smoothing reaches the wall's edges evenly
    const columns = Math.ceil(width / GRIME_CELL) + 2
    const rows = Math.ceil(height / GRIME_CELL) + 2
    const grime: LowGrime[] = []
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        grime.push(lowGrime(room, height, column - 1, row - 1))
      }
    }
    return wallWearOnGl({
      width: width,
      height: height,
      plates: wears,
      grime: grime,
      grimeColumns: columns,
      grimeRows: rows,
      colors: palette(),
    }, ratio)
  })
  if (picture === null) {
    return null
  }
  return await piecesInTurns(width, height, glPieces(picture), wanted, picture.free)
}
