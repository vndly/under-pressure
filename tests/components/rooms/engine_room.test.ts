import {describe, it, expect, afterEach} from 'vitest'
import {reactive, ref, type Component} from 'vue'
import {mount, type VueWrapper} from '@vue/test-utils'
import CrankWheel from '@/components/controls/crank_wheel.vue'
import HoldButton from '@/components/controls/hold_button.vue'
import ValveWheel from '@/components/controls/valve_wheel.vue'
import WirePuzzle from '@/components/controls/wire_puzzle.vue'
import {CREW_NAMES} from '@/components/crew/crew_names_key'
import EngineRoom from '@/components/rooms/engine_room.vue'
import type {Balance} from '@/game/balance'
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
 * A reactive solo mission on the Kestrel trench, as the game screen makes it, so the room follows its changes.
 */
function reactiveMission(): Mission {
  return reactive(new Mission({
    layout: KESTREL_TRENCH,
    crewSize: 1,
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
 * Mounts the engine room.
 * @param mission The mission aboard.
 */
function mountRoom(mission: Mission) {
  return mount(EngineRoom, {
    props: {
      mission: mission,
    },
  })
}

/**
 * Finds the power valve, a crank wheel.
 * @param wrapper The mounted room.
 */
function powerValve(wrapper: ReturnType<typeof mountRoom>) {
  const found = wrapper.findAllComponents(CrankWheel).find((candidate) => candidate.props('label') === 'Power valve')
  if (found === undefined) {
    throw new Error('No crank wheel named Power valve')
  }
  return found
}

/**
 * Finds the vent valve, a brass handwheel.
 * @param wrapper The mounted room.
 */
function ventValve(wrapper: ReturnType<typeof mountRoom>) {
  const found = wrapper.findAllComponents(ValveWheel).find((candidate) => candidate.props('label') === 'Vent valve')
  if (found === undefined) {
    throw new Error('No handwheel named Vent valve')
  }
  return found
}

/**
 * The reading a dial's needle shows.
 * @param wrapper The mounted room.
 * @param label The dial's name.
 */
function dialReading(wrapper: ReturnType<typeof mountRoom>, label: string): number {
  return Number(wrapper.get(`[role="meter"][aria-label="${label}"]`).attributes('aria-valuenow'))
}

/**
 * Raises every capacity a gauge's top shows, as a bigger battery, tanks or pipes would.
 * @param mission The mission.
 */
function raiseCapacities(mission: Mission): void {
  Object.assign(mission.balance, {
    batteryCapacity: 150,
    fuelCapacity: 200,
    pressureLimit: 150,
    oxygenCapacity: 150,
    hydraulicsCapacity: 150,
  } satisfies Partial<Balance>)
}

/**
 * A dial's top and the unit it reads in, as assistive technology reads them.
 * @param wrapper The mounted room.
 * @param label The dial's name.
 */
function dialScale(wrapper: ReturnType<typeof mountRoom>, label: string): {
  max: number
  unit: string
} {
  const dial = wrapper.get(`[role="meter"][aria-label="${label}"]`)
  return {
    max: Number(dial.attributes('aria-valuemax')),
    unit: (dial.attributes('aria-valuetext') ?? '').split(' ').slice(1).join(' '),
  }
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

describe('EngineRoom', () => {
  it('should read each gauge in its unit, up to the capacity it shows', () => {
    const mission = reactiveMission()
    raiseCapacities(mission)
    const wrapper = mountRoom(mission)

    expect(dialScale(wrapper, 'Charge')).toEqual({
      max: 150,
      unit: 'kWh',
    })
    expect(dialScale(wrapper, 'Fuel')).toEqual({
      max: 20,
      unit: 't',
    })
    expect(dialScale(wrapper, 'Steam pressure')).toEqual({
      max: 150,
      unit: 'bar',
    })
    expect(dialScale(wrapper, 'Load').unit).toBe('kW')
  })

  it('should raise the reactor power when the power valve turns clockwise', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'engine')
    const wrapper = mountRoom(mission)
    expect(dialReading(wrapper, 'Power')).toBeCloseTo(mission.balance.startPower * 100)

    powerValve(wrapper).vm.$emit('turn', Math.PI * 2)
    await wrapper.vm.$nextTick()

    const power = mission.balance.startPower + mission.balance.powerPerValveTurn
    expect(mission.reactor.power).toBeCloseTo(power)
    expect(dialReading(wrapper, 'Power')).toBeCloseTo(power * 100)
  })

  it('should release steam pressure when the vent valve turns', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'engine')
    mission.reactor.pressure = 60
    const wrapper = mountRoom(mission)

    ventValve(wrapper).vm.$emit('turn', -Math.PI)
    await wrapper.vm.$nextTick()

    const pressure = 60 - mission.balance.ventPerTurn / 2
    expect(mission.reactor.pressure).toBeCloseTo(pressure)
    expect(dialReading(wrapper, 'Steam pressure')).toBeCloseTo(pressure)
  })

  it('should leave the valves alone while the player is in another room', () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)

    powerValve(wrapper).vm.$emit('turn', Math.PI * 2)
    ventValve(wrapper).vm.$emit('turn', Math.PI * 2)

    expect(mission.reactor.power).toBe(mission.balance.startPower)
    expect(mission.reactor.pressure).toBe(mission.balance.pressureStart)
  })

  it('should leave burning methane to the mining room', () => {
    const mission = reactiveMission()
    placePlayer(mission, 'engine')
    const wrapper = mountRoom(mission)

    expect(wrapper.findComponent(HoldButton).exists()).toBe(false)
    expect(wrapper.find('button[aria-label="Burn methane"]').exists()).toBe(false)
    expect(dialReading(wrapper, 'Fuel')).toBeCloseTo(mission.reactor.fuel * mission.tonnesPerFuel)
  })

  it('should show whether the reactor is running, shut down or stopped on two lamps whose plates never change', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    const lamps = () => wrapper.findAll('.engine-lamp').map((lamp) => lamp.attributes('aria-label'))
    expect(lamps()).toEqual([
      'Running, on',
      'Shut down, off',
    ])

    mission.reactor.shutdownSeconds = 3
    await wrapper.vm.$nextTick()
    expect(lamps()).toEqual([
      'Running, off',
      'Shut down, flashing',
    ])

    mission.reactor.shutdownSeconds = 0
    mission.reactor.fuel = 0
    await wrapper.vm.$nextTick()
    expect(lamps()).toEqual([
      'Running, off',
      'Shut down, off',
    ])
    expect(wrapper.get('section[aria-label="Engine"]').text()).not.toContain('Stopped')
  })

  it('should lay the battery breaker\'s wires over the Battery panel only while the battery is disconnected', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    expect(wrapper.findComponent(WirePuzzle).exists()).toBe(false)
    expect(wrapper.find('.engine-breaker').exists()).toBe(false)

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()

    const battery = wrapper.get('section[aria-label="Battery"]')
    expect(battery.get('.engine-breaker .label-plate').text()).toBe('Battery breaker')
    expect(battery.get('.station-panel-body').attributes('inert')).toBeDefined()
    const puzzle = battery.getComponent(WirePuzzle)
    expect(puzzle.props('wireCount')).toBe(mission.wiresPerBreaker)
    expect(puzzle.props('seed')).toBe(mission.grid.disconnectSeed)
    expect(wrapper.findAllComponents(WirePuzzle)).toHaveLength(1)
    for (const panel of [
      'Engine',
      'Steam',
      'Fuel',
    ]) {
      expect(wrapper.get(`section[aria-label="${panel}"]`).findComponent(WirePuzzle).exists()).toBe(false)
    }

    mission.grid.reconnect()
    await wrapper.vm.$nextTick()

    expect(wrapper.findComponent(WirePuzzle).exists()).toBe(false)
    expect(wrapper.find('.engine-breaker').exists()).toBe(false)
    expect(battery.get('.station-panel-body').attributes('inert')).toBeUndefined()
  })

  it('should reconnect the battery when its wires are matched from the engine room', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'engine')
    mission.disconnectBattery()
    const wrapper = mountRoom(mission)

    wrapper.getComponent(WirePuzzle).vm.$emit('solved')
    await wrapper.vm.$nextTick()

    expect(mission.grid.disconnectSeed).toBeNull()
    expect(mission.powered).toBe(true)
    expect(wrapper.findComponent(WirePuzzle).exists()).toBe(false)
    expect(wrapper.get('section[aria-label="Battery"]').classes()).not.toContain('is-dark')
  })

  it('should leave the battery disconnected when its wires are matched while the player is in another room', async () => {
    const mission = reactiveMission()
    mission.disconnectBattery()
    const seed = mission.grid.disconnectSeed
    const wrapper = mountRoom(mission)

    wrapper.getComponent(WirePuzzle).vm.$emit('solved')
    await wrapper.vm.$nextTick()

    expect(mission.grid.disconnectSeed).toBe(seed)
    expect(mission.powered).toBe(false)
    expect(wrapper.findComponent(WirePuzzle).exists()).toBe(true)
  })

  it('should lay new wires when the battery is disconnected again with a new puzzle', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'engine')
    mission.grid.disconnect(11)
    const wrapper = mountRoom(mission)

    wrapper.getComponent(WirePuzzle).vm.$emit('solved')
    mission.grid.disconnect(22)
    await wrapper.vm.$nextTick()

    expect(wrapper.getComponent(WirePuzzle).props('seed')).toBe(22)
  })

  it.each([
    'disconnected',
    'flat',
  ] as const)('should dim every panel and read zero on every gauge while the battery is %s', async (cause) => {
    const mission = reactiveMission()
    mission.reactor.pressure = 60
    mission.grid.load = 1.5
    const wrapper = mountRoom(mission)
    const labels = [
      'Power',
      'Steam pressure',
      'Fuel',
      'Charge',
      'Load',
    ]
    for (const label of labels) {
      expect(dialReading(wrapper, label)).toBeGreaterThan(0)
    }

    if (cause === 'disconnected') {
      mission.disconnectBattery()
    } else {
      mission.grid.blackout = true
    }
    mission.grid.load = 1.5
    await wrapper.vm.$nextTick()

    for (const label of labels) {
      expect(dialReading(wrapper, label)).toBe(0)
    }
    for (const panel of [
      'Engine',
      'Steam',
      'Fuel',
      'Battery',
    ]) {
      expect(wrapper.get(`section[aria-label="${panel}"]`).classes()).toContain('is-dark')
    }
  })

  it('should leave every panel lit while the boat has power', () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)

    for (const panel of [
      'Engine',
      'Steam',
      'Fuel',
      'Battery',
    ]) {
      expect(wrapper.get(`section[aria-label="${panel}"]`).classes()).not.toContain('is-dark')
    }
  })

  it('should mark the room while the battery is disconnected, so phones stack the battery\'s row', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    expect(wrapper.classes()).not.toContain('is-disconnected')

    mission.grid.blackout = true
    await wrapper.vm.$nextTick()
    expect(wrapper.classes()).not.toContain('is-disconnected')

    mission.grid.blackout = false
    mission.disconnectBattery()
    await wrapper.vm.$nextTick()
    expect(wrapper.classes()).toContain('is-disconnected')

    mission.grid.reconnect()
    await wrapper.vm.$nextTick()
    expect(wrapper.classes()).not.toContain('is-disconnected')
  })

  it('should keep the hand valves usable while the battery is disconnected, with no wires on their panels', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'engine')
    mission.reactor.pressure = 60
    const wrapper = mountRoom(mission)

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()

    for (const panel of [
      'Engine',
      'Steam',
    ]) {
      const section = wrapper.get(`section[aria-label="${panel}"]`)
      expect(section.get('.station-panel-body').attributes('inert')).toBeUndefined()
      expect(section.find('.station-panel-foot').exists()).toBe(false)
      expect(section.findComponent(WirePuzzle).exists()).toBe(false)
    }
    powerValve(wrapper).vm.$emit('turn', Math.PI * 2)
    ventValve(wrapper).vm.$emit('turn', -Math.PI)
    expect(mission.reactor.power).toBeCloseTo(mission.balance.startPower + mission.balance.powerPerValveTurn)
    expect(mission.reactor.pressure).toBeCloseTo(60 - mission.balance.ventPerTurn / 2)
  })

  it('should dim every panel in a blackout, leaving the valves working by hand', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'engine')
    const wrapper = mountRoom(mission)

    mission.grid.blackout = true
    await wrapper.vm.$nextTick()

    for (const panel of [
      'Engine',
      'Steam',
      'Fuel',
      'Battery',
    ]) {
      const section = wrapper.get(`section[aria-label="${panel}"]`)
      expect(section.classes('is-dark')).toBe(true)
      expect(section.classes()).toContain('is-dark')
    }
    expect(wrapper.findComponent(WirePuzzle).exists()).toBe(false)
    powerValve(wrapper).vm.$emit('turn', Math.PI * 2)
    expect(mission.reactor.power).toBeCloseTo(mission.balance.startPower + mission.balance.powerPerValveTurn)
  })

  it.each([
    'disconnected',
    'flat',
  ] as const)('should put both reactor lamps out while the battery is %s', async (cause) => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    expect(wrapper.find('[aria-label="Running, on"]').exists()).toBe(true)

    if (cause === 'disconnected') {
      mission.disconnectBattery()
    } else {
      mission.grid.blackout = true
    }
    mission.reactor.shutdownSeconds = 3
    await wrapper.vm.$nextTick()

    expect(wrapper.findAll('.engine-lamp').map((lamp) => lamp.attributes('aria-label'))).toEqual([
      'Running, off',
      'Shut down, off',
    ])
  })

  describe('crewmates', () => {
    it('should pin a crewmate\'s name plate to each wheel they turn', () => {
      const mission = crewOfTwoIn('engine')
      mission.apply(1, {
        kind: 'powerValve',
        radians: 0.3,
      })
      mission.apply(1, {
        kind: 'ventValve',
        radians: 0.3,
      })

      expect(pinsIn(mountForCrew(EngineRoom, mission), 'engine-valve')).toEqual([
        'Ana',
        'Ana',
      ])
    })
  })

  describe('languages', () => {
    afterEach(() => {
      setLanguage(DEFAULT_LANGUAGE)
    })

    it.each(LANGUAGES)('should give every control a name no other control in the room shares, in %s', async (language) => {
      setLanguage(language)
      const mission = reactiveMission()
      damageRoom(mission, 'engine')
      mission.disconnectBattery()
      const wrapper = mountRoom(mission)
      await wrapper.vm.$nextTick()

      const names = controlNames(wrapper)
      expect(names.length).toBeGreaterThan(0)
      expect(names.filter((name) => name.trim() === '')).toEqual([])
      expect(new Set(names).size).toBe(names.length)
    })
  })
})
