import {describe, it, expect} from 'vitest'
import {estimateLoaded, followEstimate, type GaugeMotion} from '@/components/hud/loading_gauge'

const FRAME = 1 / 60 // seconds a frame
const ROOM_SECONDS = [
  2.09,
  1.18,
  1.27,
  0.91,
  1.52,
  1.19,
] // how long each room took to paint, as measured in the browser on the dev server

/** The bar, frame by frame, through a load */
interface LoadRun {
  positions: number[] // the bar's place at each frame
  doneAtFrame: number // the frame on which the last room was done
}

/**
 * Runs the bar through a load whose rooms take the given times, and on for a while after.
 * @param roomSeconds How long each room takes to paint.
 * @param frame Seconds a frame.
 */
function runLoad(roomSeconds: readonly number[], frame = FRAME): LoadRun {
  const ends = roomSeconds.reduce<number[]>((list, seconds) => [
    ...list,
    (list.at(-1) ?? 0) + seconds,
  ], [])
  const loadSeconds = ends.at(-1) ?? 0
  let motion: GaugeMotion = {
    position: 0,
    velocity: 0,
  }
  const positions: number[] = []
  let doneAtFrame = -1
  for (let i = 0; i * frame < loadSeconds + 3; i++) {
    const time = i * frame
    const roomsDone = ends.filter((end) => time >= end).length
    if (roomsDone === roomSeconds.length && doneAtFrame < 0) {
      doneAtFrame = i
    }
    motion = followEstimate(motion, estimateLoaded(roomsDone, roomSeconds.length, time - (ends[roomsDone - 1] ?? 0)), frame)
    positions.push(motion.position)
  }
  return {
    positions: positions,
    doneAtFrame: doneAtFrame,
  }
}

describe('loading_gauge', () => {
  describe('estimateLoaded', () => {
    it('should start empty and be full once every room is done', () => {
      expect(estimateLoaded(0, 6, 0)).toBe(0)
      expect(estimateLoaded(6, 6, 0)).toBe(1)
    })

    it('should creep into the room under way without ever reaching its end', () => {
      const early = estimateLoaded(2, 6, 0.2)
      const later = estimateLoaded(2, 6, 1)
      const muchLater = estimateLoaded(2, 6, 60)

      expect(early).toBeGreaterThan(2 / 6)
      expect(later).toBeGreaterThan(early)
      expect(muchLater).toBeLessThan(3 / 6)
    })
  })

  describe('followEstimate', () => {
    it('should fill the bar through a load without a jump and without moving back', () => {
      const {
        positions,
      } = runLoad(ROOM_SECONDS)
      const moves = positions.slice(1).map((position, i) => position - (positions[i] ?? 0))

      expect(Math.min(...moves)).toBeGreaterThanOrEqual(0)
      // A jump per room would move a sixth of the bar at once, or what the creep left of it, 0.05 or more
      expect(Math.max(...moves)).toBeLessThan(0.02)
    })

    it('should reach the end soon after the last room is done, and never before', () => {
      const {
        positions,
        doneAtFrame,
      } = runLoad(ROOM_SECONDS)
      const fullAtFrame = positions.indexOf(1)

      expect(Math.max(...positions.slice(0, doneAtFrame))).toBeLessThan(1)
      expect(fullAtFrame).toBeGreaterThan(doneAtFrame)
      expect((fullAtFrame - doneAtFrame) * FRAME).toBeLessThan(0.8)
    })

    it('should reach the end within 0.15 s of the last room being done', () => {
      const {
        positions,
        doneAtFrame,
      } = runLoad(ROOM_SECONDS)

      expect((positions.indexOf(1) - doneAtFrame) * FRAME).toBeLessThanOrEqual(0.15)
    })

    it('should still reach the end when every room is done at once', () => {
      const {
        positions,
        doneAtFrame,
      } = runLoad([
        0.01,
        0.01,
        0.01,
        0.01,
        0.01,
        0.01,
      ])

      expect((positions.indexOf(1) - doneAtFrame) * FRAME).toBeLessThan(1)
    })

    it('should stay steady through slow frames, never past the end nor backwards', () => {
      const {
        positions,
      } = runLoad(ROOM_SECONDS, 0.25)
      const moves = positions.slice(1).map((position, i) => position - (positions[i] ?? 0))

      expect(Math.min(...moves)).toBeGreaterThanOrEqual(0)
      expect(Math.max(...positions)).toBe(1)
    })
  })
})
