import {describe, it, expect, afterEach} from 'vitest'
import {reactive} from 'vue'
import {mount, type VueWrapper} from '@vue/test-utils'
import HoldButton from '@/components/controls/hold_button.vue'
import IndicatorLamp from '@/components/controls/indicator_lamp.vue'
import DamageControl from '@/components/rooms/damage_control.vue'
import {ROOMS_BOW_TO_STERN, type RoomId} from '@/game/catalog'
import {KESTREL_TRENCH} from '@/game/kestrel_trench_layout'
import {Mission} from '@/game/mission'
import {DEFAULT_LANGUAGE, LANGUAGES, setLanguage} from '@/language/language'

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
 * Cuts the boat's power, the way a test names it.
 * @param mission The mission.
 * @param cut 'blackout' to run the battery flat, 'disconnect' to open the battery's breaker.
 */
function cutPower(mission: Mission, cut: 'blackout' | 'disconnect'): void {
  if (cut === 'blackout') {
    mission.grid.blackout = true
  } else {
    mission.disconnectBattery()
  }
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
 * Every control's name in a mounted room, as assistive technology reads it.
 * @param wrapper The mounted room.
 */
function controlNames(wrapper: VueWrapper): string[] {
  return wrapper.findAll('button, [role="button"], [role="switch"], [role="slider"]').map((control) => control.attributes('aria-label') ?? '')
}

/**
 * Sets a fire, two leaks and standing water in a room, so its damage plates' buttons show beside its own controls.
 * @param mission The mission.
 * @param room The room.
 */
function damageRoom(mission: Mission, room: RoomId): void {
  mission.fireWatch.ignite(room)
  mission.hull.openLeak(room)
  mission.hull.openLeak(room)
  mission.hull.water[room] = 25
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

  it.each([
    'blackout',
    'disconnect',
  ] as const)('should carry no lamp on the tool rack and hand tools over without power (%s), as the welder runs on its own battery', async (cut) => {
    const mission = reactiveMission()
    placePlayer(mission, 'damage')
    cutPower(mission, cut)
    const wrapper = mountRoom(mission)

    const rack = wrapper.get('section[aria-label="Tool rack"]')
    expect(rack.findComponent(IndicatorLamp).exists()).toBe(false)
    expect(rack.classes()).not.toContain('is-dark')
    await rackButton(wrapper, 'Take the welder').trigger('click')
    expect(mission.crew.tools).toEqual(['welder'])
  })

  it('should light each room\'s fire, leak and flood lamps on the board, three to a room with no Breaker lamp', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    expect(boardLamps(wrapper, 'Engine room')).toEqual([
      'Fire, off',
      'Leak, off',
      'Flood, off',
    ])

    mission.fireWatch.ignite('engine')
    mission.hull.openLeak('mining')
    mission.hull.water.maintenance = 0.5
    await wrapper.vm.$nextTick()

    expect(boardLamps(wrapper, 'Engine room')).toEqual([
      'Fire, flashing',
      'Leak, off',
      'Flood, off',
    ])
    expect(boardLamps(wrapper, 'Mining room')).toEqual([
      'Fire, off',
      'Leak, flashing',
      'Flood, off',
    ])
    expect(boardLamps(wrapper, 'Maintenance')).toEqual([
      'Fire, off',
      'Leak, off',
      'Flood, flashing',
    ])
    expect(boardLamps(wrapper, 'Pilot station')).toEqual([
      'Fire, off',
      'Leak, off',
      'Flood, off',
    ])
  })

  it('should flash every lit lamp on the board red, fire, leak and flood alike', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)

    mission.fireWatch.ignite('engine')
    mission.hull.openLeak('engine')
    mission.hull.water.engine = 10
    await wrapper.vm.$nextTick()

    const lamps = wrapper.findAllComponents(IndicatorLamp).filter((lamp) => lamp.element.closest('.damage-board') !== null)
    expect(lamps).toHaveLength(ROOMS_BOW_TO_STERN.length * 3)
    expect(lamps.filter((lamp) => lamp.props('state') === 'blink')).toHaveLength(3)
    expect(new Set(lamps.map((lamp) => lamp.props('color')))).toEqual(new Set(['red']))
  })

  it('should light a room\'s flood lamp while it has any water, and put it out once pumped dry', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    expect(boardLamps(wrapper, 'Maintenance')).toContain('Flood, off')

    mission.hull.water.maintenance = 0.01
    await wrapper.vm.$nextTick()
    expect(boardLamps(wrapper, 'Maintenance')).toContain('Flood, flashing')
    expect(boardLamps(wrapper, 'Mining room')).toContain('Flood, off')

    mission.hull.water.maintenance = 0
    await wrapper.vm.$nextTick()
    expect(boardLamps(wrapper, 'Maintenance')).toContain('Flood, off')
  })

  it('should carry no gauge glass on the board, the flood lamp standing for each room\'s water', () => {
    const wrapper = mountRoom(reactiveMission())

    expect(wrapper.get('.damage-board').find('[role="meter"]').exists()).toBe(false)
  })

  it('should list the rooms bow first, as the board and the room strip draw the boat', () => {
    const wrapper = mountRoom(reactiveMission())

    expect(wrapper.findAll('.damage-board-room > .damage-board-name').map((plate) => plate.text())).toEqual([
      'Control room',
      'Pilot station',
      'Mining room',
      'Maintenance',
      'Damage control',
      'Engine room',
    ])
    expect(wrapper.findAll('.damage-board-room > .damage-board-short').map((plate) => plate.text())).toEqual([
      'Control',
      'Pilot',
      'Mining',
      'Maint.',
      'Damage',
      'Engine',
    ])
  })

  it.each([
    'blackout',
    'disconnect',
  ] as const)('should keep the board dark while it has no power (%s)', async (cut) => {
    const mission = reactiveMission()
    mission.fireWatch.ignite('engine')
    mission.hull.openLeak('engine')
    mission.hull.water.engine = 30
    const wrapper = mountRoom(mission)
    expect(boardLamps(wrapper, 'Engine room')).toEqual([
      'Fire, flashing',
      'Leak, flashing',
      'Flood, flashing',
    ])

    cutPower(mission, cut)
    await wrapper.vm.$nextTick()

    expect(boardLamps(wrapper, 'Engine room')).toEqual([
      'Fire, off',
      'Leak, off',
      'Flood, off',
    ])
    expect(wrapper.get('section[aria-label="Damage board"]').classes()).toContain('is-dark')
  })

  describe('languages', () => {
    afterEach(() => {
      setLanguage(DEFAULT_LANGUAGE)
    })

    it('should name the board\'s rooms from the shared room names in French', () => {
      setLanguage('fr')
      const wrapper = mountRoom(reactiveMission())

      expect(wrapper.findAll('.damage-board-name').map((plate) => plate.text())).toContain('Salle machines')
    })

    it.each(LANGUAGES)('should give every control a name no other control in the room shares, in %s', async (language) => {
      setLanguage(language)
      const mission = reactiveMission()
      damageRoom(mission, 'damage')
      const wrapper = mountRoom(mission)
      await wrapper.vm.$nextTick()

      const names = controlNames(wrapper)
      expect(names.length).toBeGreaterThan(0)
      expect(names.filter((name) => name.trim() === '')).toEqual([])
      expect(new Set(names).size).toBe(names.length)
    })
  })
})
