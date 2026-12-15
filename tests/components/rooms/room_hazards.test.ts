import {describe, it, expect, afterEach} from 'vitest'
import {reactive, ref} from 'vue'
import {mount, type VueWrapper} from '@vue/test-utils'
import HoldButton from '@/components/controls/hold_button.vue'
import {CREW_NAMES} from '@/components/crew/crew_names_key'
import RoomHazards from '@/components/rooms/room_hazards.vue'
import {ROOMS_BOW_TO_STERN, type RoomId} from '@/game/catalog'
import {KESTREL_TRENCH} from '@/game/kestrel_trench_layout'
import {Mission} from '@/game/mission'
import {DEFAULT_LANGUAGE, LANGUAGES, setLanguage} from '@/language/language'

/**
 * A reactive crew of two's mission as crew member 0's computer sees it, both standing in a room.
 * @param room Where both stand.
 */
function crewOfTwoIn(room: RoomId): Mission {
  const mission = reactive(new Mission({
    layout: KESTREL_TRENCH,
    crewSize: 2,
    seed: 1,
    crewMembers: 2,
    localMember: 0,
  })) as Mission
  for (const member of mission.crewMembers) {
    member.destination = room
    member.position = ROOMS_BOW_TO_STERN.indexOf(room)
  }
  return mission
}

/**
 * A reactive solo mission on the Kestrel trench, as the game screen makes it, so the list follows its changes.
 * The player is put in the pilot station, where the tests start their fires and leaks.
 */
function reactiveMission(): Mission {
  const mission = reactive(new Mission({
    layout: KESTREL_TRENCH,
    crewSize: 1,
    seed: 1,
  })) as Mission
  placePlayer(mission, 'pilot')
  return mission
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
 * Runs a mission for a while.
 * @param mission The mission.
 * @param seconds How long.
 */
function run(mission: Mission, seconds: number): void {
  for (let time = 0; time < seconds; time += Mission.STEP_SECONDS) {
    mission.step(Mission.STEP_SECONDS)
  }
}

/**
 * Mounts the damage list of the pilot station.
 * @param mission The mission aboard.
 */
function mountHazards(mission: Mission) {
  return mount(RoomHazards, {
    props: {
      mission: mission,
      room: 'pilot',
    },
  })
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

describe('RoomHazards', () => {
  it('should show nothing while the room is undamaged, whatever burns elsewhere', () => {
    const mission = reactiveMission()
    mission.fireWatch.ignite('engine')
    mission.hull.openLeak('engine')

    const wrapper = mountHazards(mission)

    expect(wrapper.find('ul').exists()).toBe(false)
  })

  it('should list the fires before the leaks, each with its job', () => {
    const mission = reactiveMission()
    mission.hull.openLeak('pilot')
    mission.fireWatch.ignite('pilot')

    const wrapper = mountHazards(mission)

    const items = wrapper.findAll('li')
    expect(items.map((item) => item.find('[role="img"]').attributes('aria-label'))).toEqual([
      'Fire, flashing',
      'Leak, flashing',
    ])
    expect(wrapper.findAllComponents(HoldButton).map((button) => button.props('label'))).toEqual([
      'Spray fire',
      'Weld leak',
    ])
    expect(wrapper.findAll('.hold-button .label-plate').map((plate) => plate.text())).toEqual([
      'Spray',
      'Weld',
    ])
  })

  it('should show how big a fire has grown', () => {
    const mission = reactiveMission()
    mission.fireWatch.ignite('pilot')

    const wrapper = mountHazards(mission)

    const meter = wrapper.get('meter.is-extinguish').element as HTMLMeterElement
    expect(meter.value).toBeCloseTo(mission.balance.fireStartIntensity)
  })

  it('should block the job, with no words and no tool lamp, while its tool is not in hand', () => {
    const mission = reactiveMission()
    mission.fireWatch.ignite('pilot')

    const wrapper = mountHazards(mission)

    expect(wrapper.getComponent(HoldButton).props('disabled')).toBe(true)
    expect(wrapper.findAll('[role="img"]').map((lamp) => lamp.attributes('aria-label'))).toEqual(['Fire, flashing'])
    expect(wrapper.text()).not.toContain('in hand')
  })

  it('should block the job while the player stands in another room', () => {
    const mission = reactiveMission()
    placePlayer(mission, 'engine')
    mission.crew.tools.push('extinguisher')
    mission.fireWatch.ignite('pilot')

    const wrapper = mountHazards(mission)

    expect(wrapper.getComponent(HoldButton).props('disabled')).toBe(true)
  })

  it('should spray the fire while the button is held, lit, and stop on release', async () => {
    const mission = reactiveMission()
    mission.crew.tools.push('extinguisher')
    const fire = mission.fireWatch.ignite('pilot')
    const wrapper = mountHazards(mission)
    const button = wrapper.getComponent(HoldButton)
    expect(button.props('disabled')).toBe(false)

    button.vm.$emit('hold-start')
    await wrapper.vm.$nextTick()

    expect(mission.isHolding({
      kind: 'extinguish',
      fireId: fire.id,
    })).toBe(true)
    expect(button.props('lit')).toBe(true)

    button.vm.$emit('hold-end')
    await wrapper.vm.$nextTick()

    expect(mission.holding).toBeNull()
    expect(button.props('lit')).toBe(false)
  })

  it('should show each leak\'s size, larger for a larger breach', () => {
    const mission = reactiveMission()
    mission.hull.openLeak('pilot', 0.3)
    mission.hull.openLeak('pilot', 0.9)

    const wrapper = mountHazards(mission)

    expect(wrapper.findAll('meter.is-weld').map((meter) => (meter.element as HTMLMeterElement).value)).toEqual([
      0.3,
      0.9,
    ])
    expect(wrapper.findAll('.room-hazards-gauge').map((gauge) => gauge.text())).toEqual([
      'Size',
      'Size',
    ])
  })

  it('should shrink a leak\'s size as it is welded, and take it off the list once shut, leaving the water it let in', async () => {
    const mission = reactiveMission()
    mission.crew.tools.push('welder')
    mission.hull.openLeak('pilot')
    const wrapper = mountHazards(mission)
    expect((wrapper.get('meter.is-weld').element as HTMLMeterElement).value).toBe(1)

    wrapper.getComponent(HoldButton).vm.$emit('hold-start')
    run(mission, mission.balance.weldSeconds / 2)
    await wrapper.vm.$nextTick()

    const meter = wrapper.get('meter.is-weld').element as HTMLMeterElement
    expect(meter.value).toBeGreaterThan(0.4)
    expect(meter.value).toBeLessThan(0.6)

    run(mission, mission.balance.weldSeconds / 2 + 0.2)
    await wrapper.vm.$nextTick()

    expect(mission.outcome).toBeNull()
    expect(mission.hull.leaks).toHaveLength(0)
    expect(mission.holding).toBeNull()
    expect(wrapper.find('meter.is-weld').exists()).toBe(false)
    expect(wrapper.findAll('li').map((item) => item.find('[role="img"]').attributes('aria-label'))).toEqual(['Water, flashing'])
  })

  it('should number the Weld buttons while the room has more than one leak, so no two share a name', async () => {
    const mission = reactiveMission()
    mission.hull.openLeak('pilot', 0.3)
    mission.hull.openLeak('pilot', 0.9)
    const wrapper = mountHazards(mission)

    expect(wrapper.findAllComponents(HoldButton).map((button) => button.props('label'))).toEqual([
      'Weld leak 1',
      'Weld leak 2',
    ])
    expect(wrapper.findAll('.hold-button .label-plate').map((plate) => plate.text())).toEqual([
      'Weld',
      'Weld',
    ])

    mission.hull.leaks.splice(0, 1)
    await wrapper.vm.$nextTick()
    expect(wrapper.findAllComponents(HoldButton).map((button) => button.props('label'))).toEqual(['Weld leak'])
  })

  it('should show the room\'s water after its fires and leaks, with how deep it stands', () => {
    const mission = reactiveMission()
    mission.hull.water.pilot = 25
    mission.hull.water.engine = 50
    mission.hull.openLeak('pilot')
    mission.fireWatch.ignite('pilot')

    const wrapper = mountHazards(mission)

    expect(wrapper.findAll('li').map((item) => item.find('[role="img"]').attributes('aria-label'))).toEqual([
      'Fire, flashing',
      'Leak, flashing',
      'Water, flashing',
    ])
    expect(wrapper.findAllComponents(HoldButton).map((button) => button.props('label'))).toEqual([
      'Spray fire',
      'Weld leak',
      'Pump water',
    ])
    const meter = wrapper.get('meter.is-pump').element as HTMLMeterElement
    expect(meter.value).toBeCloseTo(0.25)
  })

  it('should block pumping, with no words, while the pump is not in hand', () => {
    const mission = reactiveMission()
    mission.crew.tools.push('welder')
    mission.hull.water.pilot = 25

    const wrapper = mountHazards(mission)

    expect(wrapper.getComponent(HoldButton).props('disabled')).toBe(true)
    expect(wrapper.text()).not.toContain('in hand')
  })

  it('should pump while the button is held, and take the water off the list once the room is dry', async () => {
    const mission = reactiveMission()
    mission.crew.tools.push('pump')
    mission.hull.water.pilot = mission.balance.pumpPerSecond * 2
    const wrapper = mountHazards(mission)
    const button = wrapper.getComponent(HoldButton)
    expect(button.props('disabled')).toBe(false)

    button.vm.$emit('hold-start')
    run(mission, 1)
    await wrapper.vm.$nextTick()

    expect(button.props('lit')).toBe(true)
    expect((wrapper.get('meter.is-pump').element as HTMLMeterElement).value).toBeCloseTo(mission.balance.pumpPerSecond / 100, 1)

    run(mission, 1.2)
    await wrapper.vm.$nextTick()

    expect(mission.outcome).toBeNull()
    expect(mission.hull.water.pilot).toBe(0)
    expect(mission.holding).toBeNull()
    expect(wrapper.find('ul').exists()).toBe(false)
  })

  it('should put the fire out while Spray is held, then let go and take its plate off', async () => {
    const mission = reactiveMission()
    mission.crew.tools.push('extinguisher')
    mission.fireWatch.ignite('pilot')
    const wrapper = mountHazards(mission)

    wrapper.getComponent(HoldButton).vm.$emit('hold-start')
    run(mission, mission.balance.fireStartIntensity / mission.balance.extinguishPerSecond * 2)
    await wrapper.vm.$nextTick()

    expect(mission.outcome).toBeNull()
    expect(mission.fireWatch.fires).toHaveLength(0)
    expect(mission.holding).toBeNull()
    expect(wrapper.find('ul').exists()).toBe(false)
  })

  it('should weld only the leak pressed: once it is shut, the next is left for a new press', async () => {
    const mission = reactiveMission()
    mission.crew.tools.push('welder')
    mission.hull.openLeak('pilot', 0.3)
    mission.hull.openLeak('pilot', 0.3)
    const wrapper = mountHazards(mission)

    wrapper.getComponent(HoldButton).vm.$emit('hold-start')
    run(mission, mission.balance.weldSeconds)
    await wrapper.vm.$nextTick()

    expect(mission.outcome).toBeNull()
    expect(mission.hull.leaks.map((leak) => leak.size)).toEqual([0.3])
    expect(mission.holding).toBeNull()

    run(mission, 1)
    expect(mission.hull.leaks.map((leak) => leak.size)).toEqual([0.3])
  })

  it('should keep Weld live in a blackout, as the welder runs on its own battery', async () => {
    const mission = reactiveMission()
    mission.crew.tools.push('welder')
    mission.hull.openLeak('pilot')
    const wrapper = mountHazards(mission)

    mission.grid.blackout = true
    await wrapper.vm.$nextTick()
    expect(wrapper.getComponent(HoldButton).props('disabled')).toBe(false)
  })

  it('should show a fire a crewmate sprays on its Spray button, pushed in and lit at full brightness, with their name plate', () => {
    const mission = crewOfTwoIn('pilot')
    mission.startFire('pilot')
    const fire = mission.fireWatch.fires[0]
    if (fire === undefined) {
      throw new Error('The test expects a fire')
    }
    mission.crewMembers[1]?.tools.push('extinguisher')
    mission.apply(1, {
      kind: 'hold',
      action: {
        kind: 'extinguish',
        fireId: fire.id,
      },
    })
    const wrapper = mount(RoomHazards, {
      props: {
        mission: mission,
        room: 'pilot',
      },
      global: {
        provide: {
          [CREW_NAMES]: ref([
            'Sam',
            'Ana',
          ]),
        },
      },
    })

    const spray = wrapper.findAllComponents(HoldButton).find((button) => button.props('label') === 'Spray fire')
    expect(spray?.props('heldBy')).toEqual({
      member: 1,
      name: 'Ana',
    })
    // Lit at full brightness, not faded like a dead button, though the player has no extinguisher to spray with
    expect(spray?.classes()).toEqual(expect.arrayContaining([
      'is-held',
      'is-lit',
    ]))
    expect(spray?.classes()).not.toContain('is-disabled')
  })

  describe('languages', () => {
    afterEach(() => {
      setLanguage(DEFAULT_LANGUAGE)
    })

    it('should number the Weld buttons in French while the room has more than one leak', () => {
      setLanguage('fr')
      const mission = reactiveMission()
      mission.hull.openLeak('pilot')
      mission.hull.openLeak('pilot')

      const wrapper = mountHazards(mission)

      expect(wrapper.findAllComponents(HoldButton).map((button) => button.props('label'))).toEqual([
        'Souder la fuite 1',
        'Souder la fuite 2',
      ])
      expect(wrapper.findAll('.hold-button .label-plate').map((plate) => plate.text())).toEqual([
        'Souder',
        'Souder',
      ])
    })

    it.each(LANGUAGES)('should give every control a name no other control in the room shares, in %s', async (language) => {
      setLanguage(language)
      const mission = reactiveMission()
      damageRoom(mission, 'pilot')
      const wrapper = mountHazards(mission)
      await wrapper.vm.$nextTick()

      const names = controlNames(wrapper)
      expect(names.length).toBeGreaterThan(0)
      expect(names.filter((name) => name.trim() === '')).toEqual([])
      expect(new Set(names).size).toBe(names.length)
    })
  })
})
