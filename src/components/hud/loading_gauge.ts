/**
 * How the loading screen's bar moves. Painting only tells when a whole room is done, so the bar follows an estimate
 * (the rooms done, plus a creep into the room under way) on a critically damped spring that never moves backwards: a
 * room finishing early speeds the bar up rather than making it jump. Once every room is done, the bar glides on to the
 * end at an even speed, getting there soon after.
 */

const CATCH_UP = 4 // the spring's stiffness, in radians a second: how quickly the bar closes in on the estimate
const RUN_OUT_SECONDS = 0.12 // once every room is done, the bar glides to the end in at most this long
const CREEP = 0.8 // how far into the share of the room under way the estimate creeps before that room is done
const CREEP_SECONDS = 1 // the time the creep takes to cover about two thirds of that way
const STEP_SECONDS = 1 / 240 // the longest step the spring is moved in, so a slow frame can't shake it
const FULL = 0.998 // a bar this far along counts as full, and is shown full

/** The bar's place and speed */
export interface GaugeMotion {
  position: number // how much of the bar is filled, from 0 to 1
  velocity: number // how fast it fills, in bars a second; never below 0
}

/**
 * How much of the load is likely done: the rooms done, plus a creep into the room under way that slows as it nears
 * most of that room's share, never reaching it.
 * @param roomsDone The rooms whose wear is painted.
 * @param rooms Every room to paint.
 * @param secondsIntoRoom How long the room under way has been painting.
 * @returns From 0 to 1; 1 once every room is done.
 */
export function estimateLoaded(roomsDone: number, rooms: number, secondsIntoRoom: number): number {
  if (roomsDone >= rooms) {
    return 1
  }
  return (roomsDone + CREEP * (1 - Math.exp(-Math.max(0, secondsIntoRoom) / CREEP_SECONDS))) / rooms
}

/**
 * Moves the bar towards the estimate on a critically damped spring; once every room is done, on to the end at an even
 * speed, never slower than it was going, so it gets there within RUN_OUT_SECONDS. The bar never moves backwards nor
 * past the end, and shows full once it is nearly there.
 * @param motion The bar's place and speed.
 * @param estimate Where the bar is headed, from 0 to 1.
 * @param seconds The time gone since the last move.
 * @returns The bar's new place and speed.
 */
export function followEstimate(motion: GaugeMotion, estimate: number, seconds: number): GaugeMotion {
  let position = motion.position
  let velocity = motion.velocity
  if (estimate >= 1) {
    // The speed is set by what is left on the first move after the last room, then kept, so the glide is even
    velocity = Math.max(velocity, (1 - position) / RUN_OUT_SECONDS)
    position = Math.min(1, position + velocity * Math.max(0, seconds))
  } else {
    let left = Math.max(0, seconds)
    while (left > 0 && position < 1) {
      const step = Math.min(STEP_SECONDS, left)
      velocity = Math.max(0, velocity + (CATCH_UP * CATCH_UP * (estimate - position) - 2 * CATCH_UP * velocity) * step)
      position = Math.min(1, position + velocity * step)
      left -= step
    }
  }
  if (estimate >= 1 && position >= FULL) {
    return {
      position: 1,
      velocity: 0,
    }
  }
  return {
    position: position,
    velocity: position >= 1 ? 0 : velocity,
  }
}
