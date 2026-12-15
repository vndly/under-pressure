import {describe, it, expect, afterEach} from 'vitest'
import {reactive, ref, type Component} from 'vue'
import {mount, type VueWrapper} from '@vue/test-utils'
import AnalogDial from '@/components/controls/analog_dial.vue'
import OrderTelegraph from '@/components/controls/order_telegraph.vue'
import WirePuzzle from '@/components/controls/wire_puzzle.vue'
import {CREW_NAMES} from '@/components/crew/crew_names_key'
import PilotStation from '@/components/rooms/pilot_station.vue'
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
 * Mounts a room on a crew's mission, the crew named Sam and Ana.
 * @param room The room's view.
 * @param mission The mission.
 */
function mountForCrew(room: Component, mission: Mission) {
  return mount(room, {
    props: {
      mission: mission,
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
}

/**
 * The crewmates' name plates pinned to the room's controls, each as the box it is pinned to and the name.
 * @param wrapper The mounted room.
 * @param host The class of the box round the control.
 */
function pinsIn(wrapper: VueWrapper, host: string): string[] {
  return wrapper.findAll(`.${host}`).flatMap((box) => box.findAll('.crew-pin').map((pin) => pin.text()))
}

/**
 * A reactive solo mission on the Kestrel trench, as the game screen makes it, so the station follows its changes.
 * The player is put at the helm.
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
 * Mounts the pilot station.
 * @param mission The mission aboard.
 */
function mountStation(mission: Mission) {
  return mount(PilotStation, {
    props: {
      mission: mission,
    },
  })
}

/**
 * Finds a helm telegraph by its name.
 * @param wrapper The mounted station.
 * @param label The telegraph's name.
 */
function telegraph(wrapper: ReturnType<typeof mountStation>, label: string) {
  const found = wrapper.findAllComponents(OrderTelegraph).find((candidate) => candidate.props('label') === label)
  if (found === undefined) {
    throw new Error(`No telegraph named ${label}`)
  }
  return found
}

/**
 * The reading a dial's needle shows.
 * @param wrapper The mounted station.
 * @param label The dial's name.
 */
function dialReading(wrapper: ReturnType<typeof mountStation>, label: string): number {
  return Number(wrapper.get(`[role="meter"][aria-label="${label}"]`).attributes('aria-valuenow'))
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

describe('PilotStation', () => {
  it('should set the thrust from its telegraph, Full astern to Full ahead across its top half, Stop at the start', async () => {
    const mission = reactiveMission()
    const wrapper = mountStation(mission)
    const thrust = telegraph(wrapper, 'Thrust')
    expect(thrust.props('layout')).toBe('across')
    expect(thrust.props('orders')).toEqual([
      'Full',
      'Reverse',
      'Stop',
      'Forward',
      'Full',
    ])
    expect(thrust.props('spokenOrders')).toEqual([
      'Full astern',
      'Reverse',
      'Stop',
      'Forward',
      'Full ahead',
    ])
    expect(thrust.props('modelValue')).toBe(2)

    thrust.vm.$emit('update:modelValue', 4)
    await wrapper.vm.$nextTick()
    expect(mission.helm.thrustNotch).toBe('full')
    expect(telegraph(wrapper, 'Thrust').props('modelValue')).toBe(4)

    thrust.vm.$emit('update:modelValue', 1)
    expect(mission.helm.thrustNotch).toBe('astern')

    thrust.vm.$emit('update:modelValue', 0)
    expect(mission.helm.thrustNotch).toBe('fullAstern')
  })

  it('should give the ballast telegraph its orders, Full dive at the bottom to Full rise at the top down its right half, Level at the start', async () => {
    const mission = reactiveMission()
    const wrapper = mountStation(mission)
    const ballast = telegraph(wrapper, 'Ballast')
    expect(ballast.props('layout')).toBe('down')
    expect(ballast.props('orders')).toEqual([
      'Full',
      'Dive',
      'Level',
      'Rise',
      'Full',
    ])
    expect(ballast.props('spokenOrders')).toEqual([
      'Full dive',
      'Dive',
      'Level',
      'Rise',
      'Full rise',
    ])
    expect(ballast.props('modelValue')).toBe(2)

    ballast.vm.$emit('update:modelValue', 1)
    await wrapper.vm.$nextTick()
    expect(mission.helm.ballastOrder).toBe('dive')
    expect(telegraph(wrapper, 'Ballast').props('modelValue')).toBe(1)

    ballast.vm.$emit('update:modelValue', 0)
    expect(mission.helm.ballastOrder).toBe('fullDive')

    ballast.vm.$emit('update:modelValue', 3)
    expect(mission.helm.ballastOrder).toBe('rise')

    ballast.vm.$emit('update:modelValue', 4)
    expect(mission.helm.ballastOrder).toBe('fullRise')
  })

  it('should leave the telegraphs alone while the player is in another room', () => {
    const mission = reactiveMission()
    placePlayer(mission, 'engine')
    const wrapper = mountStation(mission)

    telegraph(wrapper, 'Thrust').vm.$emit('update:modelValue', 3)
    telegraph(wrapper, 'Ballast').vm.$emit('update:modelValue', 0)

    expect(mission.helm.thrustNotch).toBe('stop')
    expect(mission.helm.ballastOrder).toBe('level')
  })

  it('should read the water in the ballast tanks, from empty to their capacity', async () => {
    const mission = reactiveMission()
    const wrapper = mountStation(mission)
    expect(wrapper.find('[role="meter"][aria-label="Buoyancy"]').exists()).toBe(false)
    expect(wrapper.find('[role="meter"][aria-label="Heading"]').exists()).toBe(false)
    expect(dialReading(wrapper, 'Tanks')).toBeCloseTo(mission.balance.ballastStartFill * mission.balance.ballastCapacity)

    mission.helm.actualBallast = 0.25
    await wrapper.vm.$nextTick()
    expect(dialReading(wrapper, 'Tanks')).toBeCloseTo(0.25 * mission.balance.ballastCapacity)

    const dial = wrapper.findAllComponents(AnalogDial).find((candidate) => candidate.props('label') === 'Tanks')
    expect(dial?.props('min')).toBe(0)
    expect(dial?.props('max')).toBe(mission.balance.ballastCapacity)
  })

  it('should light the Hydraulics lamp amber while low pressure slows the telegraphs and flash it red while none sticks them', async () => {
    const mission = reactiveMission()
    const wrapper = mountStation(mission)
    const lamp = () => wrapper.get('section[aria-label="Helm"] [aria-label^="Hydraulics"]')
    expect(lamp().attributes('aria-label')).toBe('Hydraulics, off')

    mission.hydraulics.pressure = mission.balance.hydraulicsSlowBelow / 2
    await wrapper.vm.$nextTick()
    expect(lamp().attributes('aria-label')).toBe('Hydraulics, on')
    expect(lamp().get('.indicator-lamp-light').attributes('style')).toContain('--color-lamp')

    mission.hydraulics.pressure = 0
    await wrapper.vm.$nextTick()
    expect(lamp().attributes('aria-label')).toBe('Hydraulics, flashing')
    expect(lamp().get('.indicator-lamp-light').attributes('style')).toContain('--color-alarm')
    expect(wrapper.text()).not.toContain('hydraulic pressure')
  })

  it('should put the Hydraulics lamp out while the helm has no power, however low the pressure', async () => {
    const mission = reactiveMission()
    const wrapper = mountStation(mission)

    mission.hydraulics.pressure = 0
    mission.disconnectBattery()
    await wrapper.vm.$nextTick()

    expect(wrapper.get('section[aria-label="Helm"] [aria-label="Hydraulics, off"]').classes()).toContain('is-off')
  })

  it('should read the depth and light the depth lamp near and below the limit', async () => {
    const mission = reactiveMission()
    const wrapper = mountStation(mission)
    expect(dialReading(wrapper, 'Depth')).toBeCloseTo(mission.body.depth)
    expect(wrapper.find('[aria-label="Depth limit, off"]').exists()).toBe(true)

    mission.body.y = mission.balance.depthLimit - 5
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[aria-label="Depth limit, on"]').exists()).toBe(true)

    mission.body.y = mission.balance.depthLimit + 5
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[aria-label="Depth limit, flashing"]').exists()).toBe(true)
  })

  it('should drop the gauges to zero and darken them without power', async () => {
    const mission = reactiveMission()
    mission.body.y = mission.balance.depthLimit + 5
    mission.body.velocityX = 3
    const wrapper = mountStation(mission)
    expect(dialReading(wrapper, 'Speed')).toBeGreaterThan(0)

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()

    expect(dialReading(wrapper, 'Speed')).toBe(0)
    expect(dialReading(wrapper, 'Depth')).toBe(0)
    expect(dialReading(wrapper, 'Tanks')).toBe(0)
    expect(wrapper.find('[aria-label="Depth limit, off"]').exists()).toBe(true)
    expect(wrapper.get('section[aria-label="Indicators"]').classes()).toContain('is-dark')
  })

  it('should darken both panels while the battery is disconnected, and light them again once it is reconnected', async () => {
    const mission = reactiveMission()
    const wrapper = mountStation(mission)
    const panels = () => wrapper.findAll('section.station-panel')
    expect(panels().map((panel) => panel.attributes('aria-label'))).toEqual([
      'Helm',
      'Indicators',
    ])
    expect(panels().filter((panel) => panel.classes('is-dark'))).toHaveLength(0)

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()
    expect(panels().filter((panel) => panel.classes('is-dark'))).toHaveLength(2)

    mission.grid.reconnect()
    await wrapper.vm.$nextTick()
    expect(panels().filter((panel) => panel.classes('is-dark'))).toHaveLength(0)
  })

  it('should keep the telegraphs usable while the battery is disconnected', async () => {
    const mission = reactiveMission()
    const wrapper = mountStation(mission)

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()
    telegraph(wrapper, 'Thrust').vm.$emit('update:modelValue', 4)
    telegraph(wrapper, 'Ballast').vm.$emit('update:modelValue', 1)
    await wrapper.vm.$nextTick()

    expect(wrapper.get('section[aria-label="Helm"] .station-panel-body').attributes('inert')).toBeUndefined()
    expect(mission.helm.thrustNotch).toBe('full')
    expect(mission.helm.ballastOrder).toBe('dive')
  })

  it('should show no wires and no breaker lamp on either panel while the battery is disconnected, its controls left open', async () => {
    const mission = reactiveMission()
    const wrapper = mountStation(mission)

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()

    expect(wrapper.findComponent(WirePuzzle).exists()).toBe(false)
    expect(wrapper.find('.station-panel-cover').exists()).toBe(false)
    expect(wrapper.find('.station-panel-foot').exists()).toBe(false)
    expect(wrapper.find('[aria-label*="breaker"], [aria-label*="Breaker"]').exists()).toBe(false)
    for (const body of wrapper.findAll('.station-panel-body')) {
      expect(body.attributes('inert')).toBeUndefined()
    }
  })

  describe('crewmates', () => {
    it('should pin a crewmate\'s name plate to a telegraph they set, for a moment after their hand leaves it', async () => {
      const mission = crewOfTwoIn('pilot')
      mission.apply(1, {
        kind: 'thrust',
        notch: 'ahead',
      })
      const wrapper = mountForCrew(PilotStation, mission)

      expect(pinsIn(wrapper, 'pilot-telegraph')).toEqual(['Ana'])
      expect(wrapper.findAll('.pilot-telegraph')[0]?.find('.crew-pin').exists()).toBe(true)

      mission.time += 1
      await wrapper.vm.$nextTick()
      expect(pinsIn(wrapper, 'pilot-telegraph')).toEqual(['Ana'])

      mission.time += 1
      await wrapper.vm.$nextTick()
      expect(pinsIn(wrapper, 'pilot-telegraph')).toEqual([])
    })

    it('should pin no plate for the player\'s own hand on a telegraph', () => {
      const mission = crewOfTwoIn('pilot')
      mission.setBallast('dive')

      expect(pinsIn(mountForCrew(PilotStation, mission), 'pilot-telegraph')).toEqual([])
    })
  })

  describe('languages', () => {
    afterEach(() => {
      setLanguage(DEFAULT_LANGUAGE)
    })

    it('should engrave the helm\'s orders in Spanish and read out which end each Full is', () => {
      setLanguage('es')
      const wrapper = mountStation(reactiveMission())

      const thrust = telegraph(wrapper, 'Empuje')
      expect(thrust.props('orders')).toEqual([
        'Toda',
        'Atrás',
        'Stop',
        'Avante',
        'Toda',
      ])
      expect(thrust.props('spokenOrders')).toEqual([
        'Atrás toda',
        'Atrás',
        'Stop',
        'Avante',
        'Avante toda',
      ])
      expect(telegraph(wrapper, 'Lastre').props('spokenOrders')).toEqual([
        'Bajar al máximo',
        'Bajar',
        'Nivel',
        'Subir',
        'Subir al máximo',
      ])
    })

    it.each(LANGUAGES)('should give every control a name no other control in the room shares, in %s', async (language) => {
      setLanguage(language)
      const mission = reactiveMission()
      damageRoom(mission, 'pilot')
      const wrapper = mountStation(mission)
      await wrapper.vm.$nextTick()

      const names = controlNames(wrapper)
      expect(names.length).toBeGreaterThan(0)
      expect(names.filter((name) => name.trim() === '')).toEqual([])
      expect(new Set(names).size).toBe(names.length)
    })
  })
})
