/**
 * Turning a stepped control by hand, shared by the range switch and the order telegraphs: dragging round its centre
 * turns it to the stop nearest the pointer, scrolling or the arrow keys step it, Home and End jump to its ends. It
 * never rests between two stops; the control decides what each turn sounds like.
 */
import {ref, type Ref} from 'vue'

/** A point or size in a drawing's own units */
export interface DrawingPoint {
  x: number // across the drawing
  y: number // down the drawing
}

/** What a stepped control needs to be turned */
export interface SteppedTurningOptions {
  drawing: Readonly<Ref<SVGSVGElement | null>> // the drawing the pointer takes hold of
  viewOrigin: DrawingPoint // the top left corner of the drawing's view box
  viewWidth: number // the view box's width, which the drawing fills across
  centre: DrawingPoint // the point the control turns round
  angles: () => readonly number[] // each stop's angle, clockwise from twelve o'clock in degrees, by its place
  index: () => number // the place of the stop it is on
  turnTo: (index: number) => void // turns it to the stop at a place; one past either end must leave it at the end
}

/** Whether the hand last worked the control, and the handlers to bind to its drawing and its focusable wrapper */
export interface SteppedTurning {
  byPointer: Ref<boolean> // whether the hand, not the keyboard, last worked it: its focus ring stays hidden
  onPointerDown: (event: PointerEvent) => void // takes hold of it, turning it at once to the stop nearest the pointer
  onPointerMove: (event: PointerEvent) => void // turns it after the pointer holding it
  onPointerEnd: (event: PointerEvent) => void // lets go when that pointer is lifted, cancelled or loses its capture
  onWheel: (event: WheelEvent) => void // turns it a stop for each notch of the wheel scrolled over it
  onKeydown: (event: KeyboardEvent) => void // steps it with the arrow keys, jumps it with Home and End
}

// Places for the keys that step or jump the control, given the place it is on and the last place
const KEY_PLACES: Record<string, (current: number, last: number) => number> = {
  ArrowRight: (current) => current + 1,
  ArrowUp: (current) => current + 1,
  ArrowLeft: (current) => current - 1,
  ArrowDown: (current) => current - 1,
  Home: () => 0,
  End: (_, last) => last,
}

/**
 * Lets a stepped control be turned by the pointer, the wheel and the keys.
 * @param options Its drawing, the point it turns round, its stops' angles and how to turn it.
 */
export function useSteppedTurning(options: SteppedTurningOptions): SteppedTurning {
  const draggingPointer = ref<number | null>(null) // the pointer turning it, if any
  const byPointer = ref(false)

  /**
   * Turns it to the stop nearest the pointer's angle round its centre.
   * @param event The pointer.
   */
  function turnToPointer(event: PointerEvent): void {
    const bounds = options.drawing.value?.getBoundingClientRect()
    if (bounds === undefined || bounds.width === 0) {
      return
    }
    const unit = bounds.width / options.viewWidth
    const x = event.clientX - bounds.left - (options.centre.x - options.viewOrigin.x) * unit
    const y = event.clientY - bounds.top - (options.centre.y - options.viewOrigin.y) * unit
    const degrees = Math.atan2(x, -y) * 180 / Math.PI
    // How far a stop is from the pointer the short way round, so a stop near six o'clock stays nearest as the pointer
    // crosses from 180° to -180°
    const apart = (angle: number): number => Math.abs(((angle - degrees) % 360 + 540) % 360 - 180)
    const angles = options.angles()
    let nearest = 0
    angles.forEach((angle, i) => {
      if (apart(angle) < apart(angles[nearest] ?? angle)) {
        nearest = i
      }
    })
    options.turnTo(nearest)
  }

  /**
   * Takes hold of it, turning it at once to the stop nearest the pointer.
   * @param event The pointer going down.
   */
  function onPointerDown(event: PointerEvent): void {
    if (draggingPointer.value !== null || event.button !== 0) {
      return
    }
    byPointer.value = true
    options.drawing.value?.setPointerCapture(event.pointerId)
    draggingPointer.value = event.pointerId
    turnToPointer(event)
  }

  /**
   * Turns it after the pointer holding it.
   * @param event The pointer moving.
   */
  function onPointerMove(event: PointerEvent): void {
    if (event.pointerId === draggingPointer.value) {
      turnToPointer(event)
    }
  }

  /**
   * Lets go of it when the pointer holding it is lifted, cancelled or loses its capture.
   * @param event The pointer.
   */
  function onPointerEnd(event: PointerEvent): void {
    if (event.pointerId === draggingPointer.value) {
      draggingPointer.value = null
    }
  }

  /**
   * Turns it a stop for each notch of the wheel scrolled over it: down to the next place, up to the one before.
   * @param event The wheel.
   */
  function onWheel(event: WheelEvent): void {
    if (event.deltaY === 0) {
      return
    }
    event.preventDefault()
    byPointer.value = true
    options.turnTo(options.index() + Math.sign(event.deltaY))
  }

  /**
   * Steps or jumps it with the arrow, Home and End keys, bringing back the focus ring.
   * @param event The key.
   */
  function onKeydown(event: KeyboardEvent): void {
    const placeFor = KEY_PLACES[event.key]
    byPointer.value = false
    if (placeFor === undefined) {
      return
    }
    event.preventDefault()
    options.turnTo(placeFor(options.index(), options.angles().length - 1))
  }

  return {
    byPointer: byPointer,
    onPointerDown: onPointerDown,
    onPointerMove: onPointerMove,
    onPointerEnd: onPointerEnd,
    onWheel: onWheel,
    onKeydown: onKeydown,
  }
}
