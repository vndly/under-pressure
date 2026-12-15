import {describe, it, expect, afterEach} from 'vitest'
import {reactive, ref} from 'vue'
import {enableAutoUnmount, mount, type VueWrapper} from '@vue/test-utils'
import {CREW_NAMES} from '@/components/crew/crew_names_key'
import AnalogDial from '@/components/controls/analog_dial.vue'
import HoldButton from '@/components/controls/hold_button.vue'
import WirePuzzle from '@/components/controls/wire_puzzle.vue'
import MiningRoom from '@/components/rooms/mining_room.vue'
import {RESOURCE_BALANCE, type Balance} from '@/game/balance'
import {RESOURCE_NAMES, RESOURCES, ROOMS_BOW_TO_STERN, type RoomId} from '@/game/catalog'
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
 * Stops the boat in open water just above the first two methane deposits of the shelf, within the arm's reach of both.
 * @param mission The mission.
 */
function hoverOverMethane(mission: Mission): void {
  mission.body.x = 137.5
  mission.body.y = 230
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
 * Mounts the mining room.
 * @param mission The mission aboard.
 */
function mountRoom(mission: Mission) {
  return mount(MiningRoom, {
    props: {
      mission: mission,
    },
  })
}

/**
 * What the arm panel's lamps read out, Steady and In reach, in that order.
 * @param wrapper The mounted room.
 */
function armLamps(wrapper: ReturnType<typeof mountRoom>): string[] {
  return wrapper.findAll('section[aria-label="Robotic arm"] .mining-status [role="img"]').map((lamp) => lamp.attributes('aria-label') ?? '')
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
 * Finds a hold button by its name.
 * @param wrapper The mounted room.
 * @param label The button's name.
 */
function holdButton(wrapper: ReturnType<typeof mountRoom>, label: string) {
  const found = wrapper.findAllComponents(HoldButton).find((candidate) => candidate.props('label') === label)
  if (found === undefined) {
    throw new Error(`No hold button named ${label}`)
  }
  return found
}

/**
 * The arm's Extract buttons.
 * @param wrapper The mounted room.
 */
function extractButtons(wrapper: ReturnType<typeof mountRoom>) {
  return wrapper.findAllComponents(HoldButton).filter((button) => button.props('label').startsWith('Extract'))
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

describe('MiningRoom', () => {
  enableAutoUnmount(afterEach)

  it('should read each gauge in its unit, up to the capacity it shows', () => {
    const mission = reactiveMission()
    raiseCapacities(mission)
    const wrapper = mountRoom(mission)

    expect(dialScale(wrapper, 'Fuel')).toEqual({
      max: 20,
      unit: 't',
    })
  })

  it('should show no view outside, with its Extract button dead and its In reach lamp dark while nothing is within reach', () => {
    const mission = reactiveMission()
    placePlayer(mission, 'mining')
    const wrapper = mountRoom(mission)

    expect(wrapper.find('canvas').exists()).toBe(false)
    expect(extractButtons(wrapper)).toHaveLength(1)
    expect(holdButton(wrapper, 'Extract').props('disabled')).toBe(true)
    expect(armLamps(wrapper)).toEqual([
      'Steady, on',
      'In reach, off',
    ])
    expect(wrapper.find('.room-note').exists()).toBe(false)
  })

  it('should offer one Extract button, for the nearest deposit within reach, and light the In reach lamp', () => {
    const mission = reactiveMission()
    placePlayer(mission, 'mining')
    hoverOverMethane(mission)
    const wrapper = mountRoom(mission)

    expect(mission.depositsInReach).toHaveLength(2)
    expect(extractButtons(wrapper).map((button) => button.props('label'))).toEqual(['Extract'])
    expect(holdButton(wrapper, 'Extract').props('disabled')).toBe(false)
    expect(armLamps(wrapper)).toEqual([
      'Steady, on',
      'In reach, on',
    ])
  })

  it('should pull the arm\'s target into the hold while Extract is held, then let go, leaving the button for the next deposit', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'mining')
    hoverOverMethane(mission)
    const wrapper = mountRoom(mission)
    const target = mission.armTarget

    const button = holdButton(wrapper, 'Extract')
    button.vm.$emit('hold-start')
    await wrapper.vm.$nextTick()
    expect(button.props('lit')).toBe(true)
    expect(mission.holding).toEqual({
      kind: 'extract',
      depositId: target?.id,
    })

    run(mission, mission.extractTime('methane') + 0.1)
    await wrapper.vm.$nextTick()

    expect(mission.outcome).toBeNull()
    expect(mission.cargo.units.methane).toBe(1)
    expect(mission.holding).toBeNull()
    expect(holdButton(wrapper, 'Extract').props('lit')).toBe(false)
    expect(holdButton(wrapper, 'Extract').props('disabled')).toBe(false)
    expect(mission.armTarget?.id).not.toBe(target?.id)
    expect(dialReading(wrapper, 'Methane')).toBe(RESOURCE_BALANCE.methane.mass)
  })

  it('should block the arm while the boat is moving too fast, its Steady lamp dark', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'mining')
    hoverOverMethane(mission)
    const wrapper = mountRoom(mission)

    mission.body.velocityX = mission.balance.steadySpeed + 1
    await wrapper.vm.$nextTick()

    expect(armLamps(wrapper)).toEqual([
      'Steady, off',
      'In reach, on',
    ])
    expect(holdButton(wrapper, 'Extract').props('disabled')).toBe(true)
    expect(wrapper.find('.room-note').exists()).toBe(false)
  })

  it('should block the arm while the player is in another room', () => {
    const mission = reactiveMission()
    hoverOverMethane(mission)
    const wrapper = mountRoom(mission)

    expect(holdButton(wrapper, 'Extract').props('disabled')).toBe(true)
  })

  it('should block the arm once its target won\'t fit in the hold, with no lamp to say why', () => {
    const mission = reactiveMission()
    placePlayer(mission, 'mining')
    hoverOverMethane(mission)
    mission.cargo.units.platinum = mission.balance.cargoCapacity / RESOURCE_BALANCE.platinum.mass
    const wrapper = mountRoom(mission)

    expect(holdButton(wrapper, 'Extract').props('disabled')).toBe(true)
    expect(armLamps(wrapper)).toEqual([
      'Steady, on',
      'In reach, on',
    ])
  })

  it('should darken the arm, its lamps out and its button dead, with no words, while it has no power', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'mining')
    hoverOverMethane(mission)
    mission.cargo.units.platinum = mission.balance.cargoCapacity / RESOURCE_BALANCE.platinum.mass
    const wrapper = mountRoom(mission)
    const dark = [
      'Steady, off',
      'In reach, off',
    ]

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()

    expect(wrapper.get('section[aria-label="Robotic arm"]').classes()).toContain('is-dark')
    expect(armLamps(wrapper)).toEqual(dark)
    expect(holdButton(wrapper, 'Extract').props('disabled')).toBe(true)
    expect(wrapper.find('.room-note').exists()).toBe(false)

    mission.grid.reconnect()
    mission.grid.blackout = true
    await wrapper.vm.$nextTick()

    expect(armLamps(wrapper)).toEqual(dark)
    expect(holdButton(wrapper, 'Extract').props('disabled')).toBe(true)
  })

  it('should put the Steady lamp out while the arm has no power, however still the boat', async () => {
    const mission = reactiveMission()
    hoverOverMethane(mission)
    const wrapper = mountRoom(mission)
    expect(wrapper.find('[aria-label="Steady, on"]').exists()).toBe(true)

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[aria-label="Steady, off"]').exists()).toBe(true)

    mission.grid.reconnect()
    mission.grid.blackout = true
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[aria-label="Steady, off"]').exists()).toBe(true)
  })

  it('should show the load and a gauge of each resource\'s weight in tonnes, each on the hold\'s scale, and no money', () => {
    const mission = reactiveMission()
    mission.cargo.units.cobalt = 2
    mission.cargo.units.gold = 1
    mission.cargo.units.platinum = 1
    const wrapper = mountRoom(mission)

    const cargo = wrapper.get('section[aria-label="Cargo hold"]')
    expect(cargo.findAll('[role="meter"]').map((dial) => dial.attributes('aria-label'))).toEqual([
      'Load',
      ...RESOURCES.map((resource) => RESOURCE_NAMES[resource]),
    ])
    for (const dial of cargo.findAll('[role="meter"]')) {
      expect(dial.attributes('aria-valuemax')).toBe(String(mission.balance.cargoCapacity))
    }
    expect(dialReading(wrapper, 'Load')).toBe(mission.cargo.mass)
    expect(dialReading(wrapper, 'Methane')).toBe(0)
    expect(dialReading(wrapper, 'Cobalt')).toBe(2 * RESOURCE_BALANCE.cobalt.mass)
    expect(dialReading(wrapper, 'Gold')).toBe(RESOURCE_BALANCE.gold.mass)
    expect(dialReading(wrapper, 'Platinum')).toBe(RESOURCE_BALANCE.platinum.mass)
    expect(cargo.text()).not.toContain('$')
  })

  it('should mark the hold\'s last share red on the load gauge and on every resource\'s gauge alike', () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)

    const dials = wrapper.get('section[aria-label="Cargo hold"]').findAllComponents(AnalogDial)

    expect(dials).toHaveLength(RESOURCES.length + 1)
    for (const dial of dials) {
      expect(dial.props('dangerAbove')).toBe(mission.balance.cargoCapacity * (1 - mission.balance.cargoWarningShare))
      expect(dial.findAll('.analog-dial-redline')).toHaveLength(1)
    }
  })

  it('should engrave "Dump" under each gauge, each button still named for its resource', () => {
    const wrapper = mountRoom(reactiveMission())

    const stowages = wrapper.findAll('.mining-stowage')
    expect(stowages.map((stowage) => stowage.get('.hold-button .label-plate').text())).toEqual(RESOURCES.map(() => 'Dump'))
    expect(stowages.map((stowage) => stowage.get('.hold-button-press').attributes('aria-label'))).toEqual(RESOURCES.map((resource) => `Dump ${RESOURCE_NAMES[resource].toLowerCase()}`))
  })

  it('should not dump a resource the hold has none of, leaving its gauge at 0 to say why', () => {
    const mission = reactiveMission()
    placePlayer(mission, 'mining')
    mission.cargo.units.gold = 1
    const wrapper = mountRoom(mission)

    expect(holdButton(wrapper, 'Dump gold').props('disabled')).toBe(false)
    expect(holdButton(wrapper, 'Dump platinum').props('disabled')).toBe(true)
    expect(dialReading(wrapper, 'Platinum')).toBe(0)
    expect(wrapper.find('.mining-stowage .room-note').exists()).toBe(false)
  })

  it('should dump a resource while its button is held, lightening the load', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'mining')
    mission.cargo.units.gold = 2
    const wrapper = mountRoom(mission)
    const button = holdButton(wrapper, 'Dump gold')

    button.vm.$emit('hold-start')
    await wrapper.vm.$nextTick()
    expect(button.props('lit')).toBe(true)

    run(mission, mission.balance.dumpSecondsPerUnit + 0.1)
    await wrapper.vm.$nextTick()

    expect(mission.cargo.units.gold).toBe(1)
    expect(dialReading(wrapper, 'Gold')).toBe(RESOURCE_BALANCE.gold.mass)
    expect(dialReading(wrapper, 'Load')).toBe(RESOURCE_BALANCE.gold.mass)
  })

  it('should block dumping while the player is in another room', () => {
    const mission = reactiveMission()
    mission.cargo.units.gold = 1
    const wrapper = mountRoom(mission)

    expect(holdButton(wrapper, 'Dump gold').props('disabled')).toBe(true)
    expect(wrapper.find('.mining-stowage .room-note').exists()).toBe(false)
  })

  it('should not burn methane while the hold has none, leaving its gauge at 0 to say why', () => {
    const mission = reactiveMission()
    placePlayer(mission, 'mining')
    mission.reactor.fuel = 50
    const wrapper = mountRoom(mission)

    expect(holdButton(wrapper, 'Burn methane').props('disabled')).toBe(true)
    expect(dialReading(wrapper, 'Methane')).toBe(0)
    expect(wrapper.text()).not.toMatch(/\d+ methane in the hold/)
  })

  it('should not burn methane while the tanks are full, with no lamp or note to say why', () => {
    const mission = reactiveMission()
    placePlayer(mission, 'mining')
    mission.cargo.units.methane = 1
    mission.reactor.fuel = mission.balance.fuelCapacity
    const wrapper = mountRoom(mission)

    expect(holdButton(wrapper, 'Burn methane').props('disabled')).toBe(true)
    expect(wrapper.find('[aria-label^="Tanks full"]').exists()).toBe(false)
    expect(wrapper.find('.room-note').exists()).toBe(false)
  })

  it('should offer to burn methane once the tanks have room', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'mining')
    mission.cargo.units.methane = 1
    mission.reactor.fuel = mission.balance.fuelCapacity
    const wrapper = mountRoom(mission)
    expect(holdButton(wrapper, 'Burn methane').props('disabled')).toBe(true)

    mission.reactor.fuel = 50
    await wrapper.vm.$nextTick()

    expect(holdButton(wrapper, 'Burn methane').props('disabled')).toBe(false)
  })

  it('should feed methane into the reactor while held, the fuel gauge rising, then let go once the hold is empty', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'mining')
    mission.cargo.units.methane = 1
    mission.reactor.fuel = 50
    const wrapper = mountRoom(mission)
    expect(dialReading(wrapper, 'Fuel')).toBeCloseTo(50 * mission.tonnesPerFuel)

    await wrapper.get('button[aria-label="Burn methane"]').trigger('pointerdown', {
      pointerId: 1,
    })
    expect(wrapper.text()).not.toMatch(/\d+ methane in the hold/)
    expect(wrapper.text()).not.toContain('feeding')
    expect(holdButton(wrapper, 'Burn methane').props('lit')).toBe(true)

    run(mission, mission.balance.burnSecondsPerUnit + 0.1)
    await wrapper.vm.$nextTick()

    expect(mission.cargo.units.methane).toBe(0)
    expect(dialReading(wrapper, 'Fuel')).toBeGreaterThan((50 + mission.balance.fuelPerMethane - 1) * mission.tonnesPerFuel)
    expect(mission.holding).toBeNull()
    expect(holdButton(wrapper, 'Burn methane').props('disabled')).toBe(true)
  })

  it('should read zero on the fuel gauge and dim the arm and fuel panels while the battery is disconnected, leaving the burn and dump buttons working by hand with no wires', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'mining')
    mission.reactor.fuel = 50
    mission.cargo.units.methane = 1
    const wrapper = mountRoom(mission)

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()

    const fuel = wrapper.get('section[aria-label="Fuel"]')
    expect(dialReading(wrapper, 'Fuel')).toBe(0)
    expect(fuel.classes('is-dark')).toBe(true)
    expect(wrapper.get('section[aria-label="Robotic arm"]').classes('is-dark')).toBe(true)
    expect(wrapper.get('section[aria-label="Cargo hold"]').classes('is-dark')).toBe(false)
    for (const body of wrapper.findAll('.station-panel-body')) {
      expect(body.attributes('inert')).toBeUndefined()
    }
    expect(wrapper.findComponent(WirePuzzle).exists()).toBe(false)
    expect(wrapper.find('.station-panel-foot').exists()).toBe(false)
    expect(wrapper.find('[aria-label*="breaker"], [aria-label*="Breaker"]').exists()).toBe(false)
    expect(holdButton(wrapper, 'Burn methane').props('disabled')).toBe(false)
    expect(holdButton(wrapper, 'Dump methane').props('disabled')).toBe(false)
  })

  it('should dim the fuel panel in a blackout, leaving the burn and dump buttons working by hand', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'mining')
    mission.reactor.fuel = 50
    mission.cargo.units.methane = 1
    const wrapper = mountRoom(mission)

    mission.grid.blackout = true
    await wrapper.vm.$nextTick()

    const fuel = wrapper.get('section[aria-label="Fuel"]')
    expect(fuel.classes('is-dark')).toBe(true)
    expect(dialReading(wrapper, 'Fuel')).toBe(0)
    expect(holdButton(wrapper, 'Burn methane').props('disabled')).toBe(false)
    expect(holdButton(wrapper, 'Dump methane').props('disabled')).toBe(false)
  })

  it('should show methane a crewmate burns on the Burn methane button, with their name plate', () => {
    const mission = crewOfTwoIn('mining')
    mission.cargo.units.methane = 2
    mission.reactor.fuel = 10
    mission.apply(1, {
      kind: 'hold',
      action: {
        kind: 'burn',
      },
    })
    const wrapper = mount(MiningRoom, {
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

    expect(holdButton(wrapper, 'Burn methane').props('heldBy')).toEqual({
      member: 1,
      name: 'Ana',
    })
    expect(holdButton(wrapper, 'Burn methane').get('.hold-button-holder').text()).toBe('Ana')
  })

  describe('languages', () => {
    afterEach(() => {
      setLanguage(DEFAULT_LANGUAGE)
    })

    it('should name each dump button for its resource in Spanish, its plate the verb alone', () => {
      setLanguage('es')
      const wrapper = mountRoom(reactiveMission())

      const dumps = wrapper.findAll('.mining-stowage .hold-button button').map((button) => button.attributes('aria-label'))
      expect(dumps).toEqual([
        'Arrojar metano',
        'Arrojar níquel',
        'Arrojar cobalto',
        'Arrojar oro',
        'Arrojar platino',
      ])
      expect(wrapper.findAll('.mining-stowage .hold-button .label-plate').map((plate) => plate.text())).toEqual(Array(5).fill('Arrojar'))
    })

    it.each(LANGUAGES)('should give every control a name no other control in the room shares, in %s', async (language) => {
      setLanguage(language)
      const mission = reactiveMission()
      damageRoom(mission, 'mining')
      const wrapper = mountRoom(mission)
      await wrapper.vm.$nextTick()

      const names = controlNames(wrapper)
      expect(names.length).toBeGreaterThan(0)
      expect(names.filter((name) => name.trim() === '')).toEqual([])
      expect(new Set(names).size).toBe(names.length)
    })
  })
})
