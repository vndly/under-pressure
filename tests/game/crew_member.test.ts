import {describe, it, expect} from 'vitest'
import {CrewMember} from '@/game/crew_member'

describe('CrewMember', () => {
  describe('step', () => {
    it('should take the walking time for each room crossed', () => {
      const crew = new CrewMember('control')

      crew.walkTo('mining')
      crew.step(1, 0.6)
      expect(crew.walking).toBe(true)
      expect(crew.room).toBeNull()

      crew.step(0.2, 0.6)
      expect(crew.walking).toBe(false)
      expect(crew.room).toBe('mining')
    })

    it('should turn round halfway when sent back', () => {
      const crew = new CrewMember('control')
      crew.walkTo('damage')
      crew.step(0.9, 0.6)

      crew.walkTo('control')
      crew.step(0.9, 0.6)

      expect(crew.room).toBe('control')
    })
  })

  describe('walkProgress', () => {
    it('should be whole while standing in a room', () => {
      const crew = new CrewMember('control')

      expect(crew.walkProgress).toBe(1)
    })

    it('should grow from nothing to whole over the walk', () => {
      const crew = new CrewMember('control')

      crew.walkTo('maintenance')
      expect(crew.walkProgress).toBe(0)

      crew.step(0.9, 0.6)
      expect(crew.walkProgress).toBeCloseTo(0.5)

      crew.step(0.9, 0.6)
      expect(crew.walkProgress).toBe(1)
    })

    it('should start again from where the walk turns round', () => {
      const crew = new CrewMember('control')
      crew.walkTo('damage')
      crew.step(1.5, 0.6)

      crew.walkTo('pilot')
      expect(crew.walkProgress).toBe(0)

      crew.step(0.45, 0.6)
      expect(crew.walkProgress).toBeCloseTo(0.5)
    })

    it('should keep its share when sent again to the room already walked to', () => {
      const crew = new CrewMember('control')
      crew.walkTo('maintenance')
      crew.step(0.9, 0.6)

      crew.walkTo('maintenance')

      expect(crew.walkProgress).toBeCloseTo(0.5)
    })
  })

  describe('takeTool', () => {
    it('should carry only as many tools as there are slots', () => {
      const crew = new CrewMember('damage')

      expect(crew.takeTool('welder', 1)).toBe(true)
      expect(crew.takeTool('extinguisher', 1)).toBe(false)
      expect(crew.takeTool('welder', 2)).toBe(false)

      crew.returnTool('welder')
      expect(crew.takeTool('extinguisher', 1)).toBe(true)
      expect(crew.tools).toEqual(['extinguisher'])
    })
  })
})
