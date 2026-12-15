import {describe, it, expect, afterEach} from 'vitest'
import {reactive, ref} from 'vue'
import {mount, type VueWrapper} from '@vue/test-utils'
import HoldButton from '@/components/controls/hold_button.vue'
import {CREW_NAMES} from '@/components/crew/crew_names_key'
import MaintenanceRoom from '@/components/rooms/maintenance_room.vue'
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
 * Mounts the maintenance room.
 * @param mission The mission aboard.
 */
function mountRoom(mission: Mission) {
  return mount(MaintenanceRoom, {
    props: {
      mission: mission,
    },
  })
}

/**
 * Finds a hold button by its name.
 * @param wrapper The mounted room.
 * @param label The button's name.
 */
function holdButton(wrapper: ReturnType<typeof mountRoom>, label: string) {
  const found = wrapper.findAllComponents(HoldButton).find((candidate) => candidate.props('label') === label)
  if (found === undefined) {
    throw new Error(`No button named ${label}`)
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

describe('MaintenanceRoom', () => {
  it('should read each gauge in its unit, up to the capacity it shows', () => {
    const mission = reactiveMission()
    raiseCapacities(mission)
    const wrapper = mountRoom(mission)

    expect(dialScale(wrapper, 'Oxygen')).toEqual({
      max: 150,
      unit: 'm³',
    })
    expect(dialScale(wrapper, 'Hydraulic pressure')).toEqual({
      max: 150,
      unit: 'bar',
    })
  })

  it('should make oxygen while its button is held, lit, and stop on release', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'maintenance')
    mission.oxygen.level = 50
    const wrapper = mountRoom(mission)
    const button = holdButton(wrapper, 'Make oxygen')
    expect(button.props('disabled')).toBe(false)

    button.vm.$emit('hold-start')
    run(mission, 1)
    await wrapper.vm.$nextTick()

    expect(mission.oxygen.level).toBeGreaterThan(54)
    expect(button.props('lit')).toBe(true)

    button.vm.$emit('hold-end')
    await wrapper.vm.$nextTick()

    expect(mission.holding).toBeNull()
    expect(button.props('lit')).toBe(false)
  })

  it('should pump hydraulic pressure while its button is held', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'maintenance')
    mission.hydraulics.pressure = 40
    const wrapper = mountRoom(mission)

    holdButton(wrapper, 'Pump').vm.$emit('hold-start')
    run(mission, 1)
    await wrapper.vm.$nextTick()

    expect(mission.hydraulics.pressure).toBeGreaterThan(47)
    expect(Number(wrapper.get('[role="meter"][aria-label="Hydraulic pressure"]').attributes('aria-valuenow'))).toBeCloseTo(mission.hydraulics.pressure)
  })

  it('should show no name plate on either button, only name them for assistive technology', () => {
    const wrapper = mountRoom(reactiveMission())

    for (const label of [
      'Make oxygen',
      'Pump',
    ]) {
      const button = holdButton(wrapper, label)
      expect(button.get('button').attributes('aria-label')).toBe(label)
      expect(button.find('.label-plate').exists()).toBe(false)
    }
    expect(wrapper.text()).not.toContain('Hold to')
  })

  it('should not run either machine while its gauge is full', () => {
    const mission = reactiveMission()
    placePlayer(mission, 'maintenance')
    const wrapper = mountRoom(mission)

    expect(holdButton(wrapper, 'Make oxygen').props('disabled')).toBe(true)
    expect(holdButton(wrapper, 'Pump').props('disabled')).toBe(true)
  })

  it('should not run either machine while the player is in another room', () => {
    const mission = reactiveMission()
    mission.oxygen.level = 50
    mission.hydraulics.pressure = 40
    const wrapper = mountRoom(mission)

    expect(holdButton(wrapper, 'Make oxygen').props('disabled')).toBe(true)
    expect(holdButton(wrapper, 'Pump').props('disabled')).toBe(true)
  })

  it('should darken both panels and block both machines while the battery is disconnected, with no wires and no breaker lamp', async () => {
    const mission = reactiveMission()
    placePlayer(mission, 'maintenance')
    mission.oxygen.level = 50
    mission.hydraulics.pressure = 40
    const wrapper = mountRoom(mission)
    expect(holdButton(wrapper, 'Make oxygen').props('disabled')).toBe(false)
    expect(holdButton(wrapper, 'Pump').props('disabled')).toBe(false)

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()

    expect(holdButton(wrapper, 'Make oxygen').props('disabled')).toBe(true)
    expect(holdButton(wrapper, 'Pump').props('disabled')).toBe(true)
    expect(wrapper.get('section[aria-label="Oxygen generator"]').classes()).toContain('is-dark')
    expect(wrapper.get('section[aria-label="Hydraulic pump"]').classes()).toContain('is-dark')
    expect(wrapper.find('.station-panel-cover').exists()).toBe(false)
    expect(wrapper.find('.station-panel-foot').exists()).toBe(false)
    expect(wrapper.find('[aria-label*="breaker"], [aria-label*="Breaker"]').exists()).toBe(false)
  })

  it('should read zero on both dials while the battery is disconnected, and the levels again once it is reconnected', async () => {
    const mission = reactiveMission()
    mission.oxygen.level = 70
    mission.hydraulics.pressure = 60
    const wrapper = mountRoom(mission)

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()

    expect(dialReading(wrapper, 'Oxygen')).toBe(0)
    expect(dialReading(wrapper, 'Hydraulic pressure')).toBe(0)

    mission.grid.reconnect()
    await wrapper.vm.$nextTick()

    expect(dialReading(wrapper, 'Oxygen')).toBe(70)
    expect(dialReading(wrapper, 'Hydraulic pressure')).toBe(60)
  })

  it('should read zero on both dials in a blackout', async () => {
    const mission = reactiveMission()
    mission.oxygen.level = 70
    mission.hydraulics.pressure = 60
    const wrapper = mountRoom(mission)

    mission.grid.blackout = true
    await wrapper.vm.$nextTick()

    expect(dialReading(wrapper, 'Oxygen')).toBe(0)
    expect(dialReading(wrapper, 'Hydraulic pressure')).toBe(0)
  })

  it('should show no note under the oxygen generator, however empty the supply', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    mission.oxygen.level = 50
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).not.toContain('a second')
    expect(wrapper.find('.room-note').exists()).toBe(false)
  })

  it('should show the oxygen generator a crewmate runs pushed in, with their name plate, and not take the player\'s press', async () => {
    const mission = crewOfTwoIn('maintenance')
    mission.oxygen.level = 50
    mission.apply(1, {
      kind: 'hold',
      action: {
        kind: 'oxygen',
      },
    })
    const wrapper = mount(MaintenanceRoom, {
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

    const button = holdButton(wrapper, 'Make oxygen')
    expect(button.props('heldBy')).toEqual({
      member: 1,
      name: 'Ana',
    })
    expect(button.get('.hold-button-holder').text()).toBe('Ana')
    expect(holdButton(wrapper, 'Pump').props('heldBy')).toBeNull()
    await button.get('button').trigger('pointerdown', {
      pointerId: 1,
      button: 0,
    })
    expect(mission.crew.holding).toBeNull()
  })

  describe('languages', () => {
    afterEach(() => {
      setLanguage(DEFAULT_LANGUAGE)
    })

    it.each(LANGUAGES)('should give every control a name no other control in the room shares, in %s', async (language) => {
      setLanguage(language)
      const mission = reactiveMission()
      damageRoom(mission, 'maintenance')
      const wrapper = mountRoom(mission)
      await wrapper.vm.$nextTick()

      const names = controlNames(wrapper)
      expect(names.length).toBeGreaterThan(0)
      expect(names.filter((name) => name.trim() === '')).toEqual([])
      expect(new Set(names).size).toBe(names.length)
    })
  })
})
