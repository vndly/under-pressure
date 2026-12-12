import {describe, it, expect} from 'vitest'
import {reactive} from 'vue'
import {mount} from '@vue/test-utils'
import HoldButton from '@/components/controls/hold_button.vue'
import IndicatorLamp from '@/components/controls/indicator_lamp.vue'
import DamageControl from '@/components/rooms/damage_control.vue'
import {ROOMS_BOW_TO_STERN, type RoomId, type SystemId} from '@/game/catalog'
import {KESTREL_TRENCH} from '@/game/kestrel_trench_layout'
import {Mission} from '@/game/mission'

/**
 * A reactive mission on the Kestrel trench, as the game screen makes it, so the room follows its changes.
 * @param crewSize The crew size, solo by default.
 */
function reactiveMission(crewSize = 1): Mission {
  return reactive(new Mission({
    layout: KESTREL_TRENCH,
    crewSize: crewSize,
    seed: 1,
  })) as Mission
}

/**
 * Puts the player in a room at once, without the walk.
 * @param mission The mission.
 * @param room Where the player stands.
 */
function placePlayer(mission: Mission, room: RoomId): void {
  mission.crew.destination = room
  mission.crew.position = ROOMS_BOW_TO_STERN.indexOf(room)
}

/**
 * Trips a system's breaker.
 * @param mission The mission.
 * @param system The system cut off.
 */
function trip(mission: Mission, system: SystemId): void {
  mission.breakers.tripped.push({
    system: system,
    puzzleSeed: 1,
  })
}

/**
 * Mounts damage control.
 * @param mission The mission aboard.
 */
function mountRoom(mission: Mission) {
  return mount(DamageControl, {
    props: {
      mission: mission,
    },
  })
}

/**
 * Finds a compartment of the tool rack's cabinet by its name.
 * @param wrapper The mounted room.
 * @param label What pressing it does, such as 'Take the welder'.
 */
function rackButton(wrapper: ReturnType<typeof mountRoom>, label: string) {
  const found = wrapper.get('section[aria-label="Tool rack"]').findAll('button').find((candidate) => candidate.attributes('aria-label') === label)
  if (found === undefined) {
    throw new Error(`No rack button named ${label}`)
  }
  return found
}

/**
 * The damage board's lamps for one room, each read out as its name and state.
 * @param wrapper The mounted room.
 * @param roomName The room's name on the board.
 */
function boardLamps(wrapper: ReturnType<typeof mountRoom>, roomName: string): string[] {
  const entry = wrapper.findAll('.damage-board-room').find((candidate) => candidate.get(':scope > .label-plate').text() === roomName)
  if (entry === undefined) {
    throw new Error(`No board entry for ${roomName}`)
  }
  return entry.findAll('[role="img"]').map((lamp) => lamp.attributes('aria-label') ?? '')
}

/**
 * How full the damage board's gauge glass for one room reads.
 * @param wrapper The mounted room.
 * @param roomName The room's name on the board.
 */
function boardWater(wrapper: ReturnType<typeof mountRoom>, roomName: string): number {
  const entry = wrapper.findAll('.damage-board-room').find((candidate) => candidate.get(':scope > .label-plate').text() === roomName)
  if (entry === undefined) {
    throw new Error(`No board entry for ${roomName}`)
  }
  return Number(entry.get('[role="meter"][aria-label="Water"]').attributes('aria-valuenow'))
}

describe('DamageControl', () => {
  it('should hand a tool over from the rack and take it back', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'damage')
    const wrapper = mountRoom(mission)
    expect(wrapper.text()).not.toContain('In hand')

    await rackButton(wrapper, 'Take the welder').trigger('click')

    expect(mission.crew.tools).toEqual(['welder'])
    expect(wrapper.text()).not.toContain('In hand')

    await rackButton(wrapper, 'Put back the welder').trigger('click')

    expect(mission.crew.tools).toEqual([])
    expect(rackButton(wrapper, 'Take the welder').exists()).toBe(true)
  })

  it.each([
    1,
    2,
    3,
    4,
  ])('should hand over one tool at a time, a press on another swapping it for the one in hand, with a crew of %i', async (crewSize) => {
    const mission = reactiveMission(crewSize)
    placePlayer(mission, 'damage')
    const wrapper = mountRoom(mission)

    await rackButton(wrapper, 'Take the pump').trigger('click')

    expect(mission.crew.tools).toEqual(['pump'])
    expect(rackButton(wrapper, 'Take the welder').attributes('disabled')).toBeUndefined()
    expect(rackButton(wrapper, 'Take the extinguisher').attributes('disabled')).toBeUndefined()

    await rackButton(wrapper, 'Take the extinguisher').trigger('click')

    expect(mission.crew.tools).toEqual(['extinguisher'])
    expect(rackButton(wrapper, 'Take the pump').classes('is-taken')).toBe(false)
    expect(rackButton(wrapper, 'Put back the extinguisher').classes('is-taken')).toBe(true)
  })

  it('should leave the door of a tool a crewmate took open on an empty compartment, out of the player\'s reach', async () => {
    const mission = reactive(new Mission({
      layout: KESTREL_TRENCH,
      crewSize: 2,
      seed: 1,
      crewMembers: 2,
      localMember: 0,
    })) as Mission
    for (const member of mission.crewMembers) {
      member.destination = 'damage'
      member.position = ROOMS_BOW_TO_STERN.indexOf('damage')
    }
    expect(mission.apply(1, {
      kind: 'takeTool',
      tool: 'welder',
    })).toBe(true)
    const wrapper = mountRoom(mission)

    const welder = rackButton(wrapper, 'Take the welder')
    expect(welder.classes('is-taken')).toBe(true)
    expect(welder.find('.tool-cabinet-door.is-open').exists()).toBe(true)
    expect(welder.find('.tool-cabinet-tool').exists()).toBe(false)
    expect(welder.attributes('disabled')).toBeDefined()
    await welder.trigger('click')
    expect(mission.crew.tools).toEqual([])
    expect(rackButton(wrapper, 'Take the pump').attributes('disabled')).toBeUndefined()

    mission.apply(1, {
      kind: 'returnTool',
      tool: 'welder',
    })
    await wrapper.vm.$nextTick()
    expect(rackButton(wrapper, 'Take the welder').classes('is-taken')).toBe(false)
    expect(rackButton(wrapper, 'Take the welder').attributes('disabled')).toBeUndefined()
  })

  it('should not hand over a tool while the player is in another room', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)

    await rackButton(wrapper, 'Take the welder').trigger('click')

    expect(mission.crew.tools).toEqual([])
    expect(rackButton(wrapper, 'Take the welder').exists()).toBe(true)
  })

  it('should keep no pump of its own: the pump is a tool on the rack', () => {
    const wrapper = mountRoom(reactiveMission())

    expect(wrapper.findAll('section').map((panel) => panel.attributes('aria-label'))).toEqual([
      'Damage board',
      'Tool rack',
    ])
    expect(wrapper.find('[aria-label="Flooding"]').exists()).toBe(false)
    expect(wrapper.findComponent(HoldButton).exists()).toBe(false)
  })

  it('should carry no breaker on the tool rack, as the welder runs on its own battery', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'damage')
    mission.grid.blackout = true
    const wrapper = mountRoom(mission)

    const rack = wrapper.get('section[aria-label="Tool rack"]')
    expect(rack.findComponent(IndicatorLamp).exists()).toBe(false)
    expect(rack.classes()).not.toContain('is-dark')
    await rackButton(wrapper, 'Take the welder').trigger('click')
    expect(mission.crew.tools).toEqual(['welder'])
  })

  it('should light each room\'s fire, leak and breaker lamps on the board', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    expect(boardLamps(wrapper, 'Engine room')).toEqual([
      'Fire, off',
      'Leak, off',
      'Breaker, off',
    ])

    mission.fireWatch.ignite('engine')
    mission.hull.openLeak('mining')
    trip(mission, 'helm')
    await wrapper.vm.$nextTick()

    expect(boardLamps(wrapper, 'Engine room')).toEqual([
      'Fire, flashing',
      'Leak, off',
      'Breaker, off',
    ])
    expect(boardLamps(wrapper, 'Mining room')).toEqual([
      'Fire, off',
      'Leak, flashing',
      'Breaker, off',
    ])
    expect(boardLamps(wrapper, 'Pilot station')).toEqual([
      'Fire, off',
      'Leak, off',
      'Breaker, flashing',
    ])
  })

  it('should flash every lit lamp on the board red, fire, leak and breaker alike', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)

    mission.fireWatch.ignite('engine')
    mission.hull.openLeak('engine')
    trip(mission, 'reactorGauges')
    await wrapper.vm.$nextTick()

    const lamps = wrapper.findAllComponents(IndicatorLamp).filter((lamp) => lamp.element.closest('.damage-board') !== null)
    expect(lamps).toHaveLength(ROOMS_BOW_TO_STERN.length * 3)
    expect(lamps.filter((lamp) => lamp.props('state') === 'blink')).toHaveLength(3)
    expect(new Set(lamps.map((lamp) => lamp.props('color')))).toEqual(new Set(['red']))
  })

  it('should show each room\'s water in its gauge glass on the board', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    expect(boardWater(wrapper, 'Maintenance')).toBe(0)

    mission.hull.water.maintenance = 24.4
    mission.hull.water.mining = 7
    await wrapper.vm.$nextTick()

    expect(boardWater(wrapper, 'Maintenance')).toBe(24)
    expect(boardWater(wrapper, 'Mining room')).toBe(7)
    expect(boardWater(wrapper, 'Engine room')).toBe(0)
    expect(wrapper.findAll('.damage-board-water').map((water) => (water.element as HTMLElement).style.getPropertyValue('--water-level'))).toEqual([
      '0%',
      '0%',
      '0%',
      '24.4%',
      '7%',
      '0%',
    ])
  })

  it('should list the rooms bow first, as the board and the room strip draw the boat', () => {
    const wrapper = mountRoom(reactiveMission())

    expect(wrapper.findAll('.damage-board-room > .damage-board-name').map((plate) => plate.text())).toEqual([
      'Control room',
      'Pilot station',
      'Engine room',
      'Maintenance',
      'Mining room',
      'Damage control',
    ])
    expect(wrapper.findAll('.damage-board-room > .damage-board-short').map((plate) => plate.text())).toEqual([
      'Control',
      'Pilot',
      'Engine',
      'Maint.',
      'Mining',
      'Damage',
    ])
  })

  it('should keep the board dark while it has no power', async () => {
    const mission = reactiveMission()
    mission.fireWatch.ignite('engine')
    mission.hull.water.engine = 30
    const wrapper = mountRoom(mission)

    trip(mission, 'damageBoard')
    await wrapper.vm.$nextTick()

    expect(boardLamps(wrapper, 'Engine room')).toEqual([
      'Fire, off',
      'Leak, off',
      'Breaker, off',
    ])
    expect(boardWater(wrapper, 'Engine room')).toBe(0)
    expect(wrapper.get('section[aria-label="Damage board"]').classes()).toContain('is-dark')
  })
})
