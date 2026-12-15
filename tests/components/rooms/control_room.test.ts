import {describe, it, expect, afterEach} from 'vitest'
import {reactive, ref, type Component} from 'vue'
import {enableAutoUnmount, mount, type VueWrapper} from '@vue/test-utils'
import AnalogDial from '@/components/controls/analog_dial.vue'
import WirePuzzle from '@/components/controls/wire_puzzle.vue'
import {CREW_NAMES} from '@/components/crew/crew_names_key'
import PaperChart from '@/components/displays/paper_chart.vue'
import SonarScope from '@/components/displays/sonar_scope.vue'
import ControlRoom from '@/components/rooms/control_room.vue'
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
 * Mounts the control room with the player standing in it.
 * @param mission The mission aboard.
 */
function mountRoom(mission: Mission) {
  placePlayer(mission, 'control')
  return mount(ControlRoom, {
    props: {
      mission: mission,
    },
  })
}

/**
 * What every alarm lamp on the alarm panel reads out, in panel order.
 * @param wrapper The mounted room.
 */
function alarmLamps(wrapper: ReturnType<typeof mountRoom>): string[] {
  return wrapper.findAll('section[aria-label="Alarms"] .control-alarms [role="img"]').map((lamp) => lamp.attributes('aria-label') ?? '')
}

/**
 * The alarm lamps showing a warning or an alarm, as they read out.
 * @param wrapper The mounted room.
 */
function soundingAlarms(wrapper: ReturnType<typeof mountRoom>): string[] {
  return alarmLamps(wrapper).filter((name) => !name.endsWith(', clear'))
}

/**
 * The sonar's ping button, found by its name.
 * @param wrapper The mounted room.
 */
function pingButton(wrapper: ReturnType<typeof mountRoom>) {
  return wrapper.get('button[aria-label="Ping"]')
}

/**
 * How many lamps round the ping button are lit.
 * @param wrapper The mounted room.
 */
function litPingLamps(wrapper: ReturnType<typeof mountRoom>): number {
  return pingButton(wrapper).findAll('.ping-button-lamp.is-lit').length
}

/**
 * Runs the mission on for a while at its fixed step.
 * @param mission The mission.
 * @param seconds How long to run it.
 */
function runFor(mission: Mission, seconds: number): void {
  for (let i = 0; i < Math.round(seconds / Mission.STEP_SECONDS); i++) {
    mission.step(Mission.STEP_SECONDS)
  }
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

describe('ControlRoom', () => {
  enableAutoUnmount(afterEach)

  it('should read each gauge in its unit, up to the capacity it shows', () => {
    const mission = reactiveMission()
    raiseCapacities(mission)
    const wrapper = mountRoom(mission)

    expect(dialScale(wrapper, 'Battery')).toEqual({
      max: 150,
      unit: 'kWh',
    })
    expect(dialScale(wrapper, 'Fuel')).toEqual({
      max: 20,
      unit: 't',
    })
    expect(dialScale(wrapper, 'Steam')).toEqual({
      max: 150,
      unit: 'bar',
    })
    expect(dialScale(wrapper, 'Oxygen')).toEqual({
      max: 150,
      unit: 'm³',
    })
    expect(dialScale(wrapper, 'Hydraulics')).toEqual({
      max: 150,
      unit: 'bar',
    })
    expect(dialScale(wrapper, 'Hull')).toEqual({
      max: 100,
      unit: '%',
    })
    expect(dialScale(wrapper, 'Flooding')).toEqual({
      max: mission.balance.waterMassAtFull,
      unit: 't',
    })
  })

  it('should read the flooding gauge as the water\'s weight, red from the flood level that lights the alarm', () => {
    const mission = reactiveMission()
    mission.hull.water.engine = 50
    const wrapper = mountRoom(mission)

    const flooding = wrapper.findAllComponents(AnalogDial).find((dial) => dial.props('label') === 'Flooding')
    if (flooding === undefined) {
      throw new Error('No flooding gauge')
    }
    expect(flooding.props('value')).toBeCloseTo(mission.balance.waterMassAtFull / 2)
    expect(flooding.props('dangerAbove')).toBeCloseTo(mission.balance.floodWarning / 100 * mission.balance.waterMassAtFull)
  })

  it('should show the chart and the sonar scope of the mission', () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)

    const chart = wrapper.getComponent(PaperChart)
    expect(chart.props('map')).toBe(mission.map)
    expect(chart.props('depthLimit')).toBe(mission.balance.depthLimit)
    expect(chart.props('mark')).toEqual(mission.chartMark)
    expect(wrapper.getComponent(SonarScope).props('mission')).toBe(mission)
  })

  it('should send a ping, paying for it, and wait for the sonar to be ready again', async () => {
    const mission = reactiveMission()
    const battery = mission.grid.battery
    const wrapper = mountRoom(mission)
    expect(pingButton(wrapper).attributes('disabled')).toBeUndefined()
    expect(litPingLamps(wrapper)).toBe(12)

    await pingButton(wrapper).trigger('click')

    expect(mission.sonar.lastPing).not.toBeNull()
    expect(mission.grid.battery).toBeCloseTo(battery - mission.balance.sonarPingEnergy)
    expect(pingButton(wrapper).attributes('disabled')).toBeDefined()
    expect(litPingLamps(wrapper)).toBe(0)
  })

  it('should relight the ping button\'s lamps through the sonar\'s wait, then offer the next ping', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    await pingButton(wrapper).trigger('click')

    // A little over a third of the wait relights a third of the twelve lamps
    runFor(mission, mission.balance.sonarCooldown * 0.35)
    await wrapper.vm.$nextTick()

    expect(litPingLamps(wrapper)).toBe(4)
    expect(pingButton(wrapper).attributes('disabled')).toBeDefined()

    runFor(mission, mission.balance.sonarCooldown)
    await wrapper.vm.$nextTick()

    expect(litPingLamps(wrapper)).toBe(12)
    expect(pingButton(wrapper).attributes('disabled')).toBeUndefined()
  })

  it('should keep the ping button\'s lamps dark through the wait once the sonar loses its power', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    await pingButton(wrapper).trigger('click')
    runFor(mission, 0.5)

    mission.disconnectBattery()
    runFor(mission, 1.5)
    await wrapper.vm.$nextTick()

    expect(mission.sonar.cooldown).toBeGreaterThan(0)
    expect(litPingLamps(wrapper)).toBe(0)
  })

  it('should keep the ping button\'s lamps dark through the wait while the battery can\'t pay for the next ping', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    await pingButton(wrapper).trigger('click')
    runFor(mission, 2)

    mission.grid.battery = mission.balance.sonarPingEnergy - 1
    await wrapper.vm.$nextTick()

    expect(mission.sonar.cooldown).toBeGreaterThan(0)
    expect(litPingLamps(wrapper)).toBe(0)
  })

  it('should show no breaker lamp and no wires on any of its panels, connected or not: the battery\'s breaker is in the engine room', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    expect(wrapper.find('[aria-label*="breaker" i]').exists()).toBe(false)

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[aria-label*="breaker" i]').exists()).toBe(false)
    expect(wrapper.findComponent(WirePuzzle).exists()).toBe(false)
  })

  it('should not ping and should dim the sonar while the battery is disconnected, and ping again once it is reconnected', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()

    const sonar = wrapper.get('section[aria-label="Sonar"]')
    expect(pingButton(wrapper).attributes('disabled')).toBeDefined()
    expect(litPingLamps(wrapper)).toBe(0)
    expect(sonar.classes()).toContain('is-dark')
    await pingButton(wrapper).trigger('click')
    expect(mission.sonar.lastPing).toBeNull()

    mission.grid.reconnect()
    await wrapper.vm.$nextTick()

    expect(sonar.classes()).not.toContain('is-dark')
    expect(litPingLamps(wrapper)).toBe(12)
    await pingButton(wrapper).trigger('click')
    expect(mission.sonar.lastPing).not.toBeNull()
  })

  it.each([
    'in a blackout',
    'while the battery is disconnected',
  ])('should keep the paper chart lit and readable %s, as it needs no power', async (cut) => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)

    if (cut === 'in a blackout') {
      mission.grid.blackout = true
    } else {
      mission.disconnectBattery()
    }
    await wrapper.vm.$nextTick()

    const chart = wrapper.get('section[aria-label="Chart"]')
    expect(chart.classes('is-dark')).toBe(false)
    expect(chart.findComponent(PaperChart).exists()).toBe(true)
  })

  it('should throw the Auto switch both ways, lighting its green lamp while it is up', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    const autoSwitch = wrapper.get('button[role="switch"][aria-label="Auto"]')
    expect(autoSwitch.attributes('aria-checked')).toBe('false')
    expect(wrapper.find('[role="img"][aria-label="Auto, off"]').exists()).toBe(true)

    await autoSwitch.trigger('click')
    expect(mission.sonar.auto).toBe(true)
    expect(autoSwitch.attributes('aria-checked')).toBe('true')
    expect(wrapper.find('[role="img"][aria-label="Auto, on"]').exists()).toBe(true)

    await autoSwitch.trigger('click')
    expect(mission.sonar.auto).toBe(false)
    expect(wrapper.find('[role="img"][aria-label="Auto, on"]').exists()).toBe(false)
  })

  it('should turn the range switch from stop to stop, the scope showing as far round the boat as it says', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    const rangeSwitch = wrapper.get('[role="slider"][aria-label="Range"]')
    expect(rangeSwitch.attributes('aria-valuetext')).toBe('100 metres')

    await rangeSwitch.trigger('keydown', {
      key: 'ArrowRight',
    })
    expect(mission.sonar.scopeRange).toBe(150)
    expect(rangeSwitch.attributes('aria-valuetext')).toBe('150 metres')

    await rangeSwitch.trigger('keydown', {
      key: 'Home',
    })
    expect(mission.sonar.scopeRange).toBe(50)
    expect(rangeSwitch.attributes('aria-valuetext')).toBe('50 metres')
  })

  it('should put the Auto lamp out while the sonar has no power, the switch still up', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    await wrapper.get('button[role="switch"][aria-label="Auto"]').trigger('click')

    mission.grid.blackout = true
    await wrapper.vm.$nextTick()

    expect(mission.sonar.auto).toBe(true)
    expect(wrapper.find('[role="img"][aria-label="Auto, off"]').exists()).toBe(true)
  })

  it('should ping again on its own once the sonar has stood ready a moment, while Auto is up', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    await wrapper.get('button[role="switch"][aria-label="Auto"]').trigger('click')

    runFor(mission, 0.1)
    const first = mission.sonar.lastPing?.time
    expect(first).toBeDefined()
    runFor(mission, mission.balance.sonarCooldown + mission.balance.sonarAutoHoldSeconds + 0.1)

    expect(mission.sonar.lastPing?.time).toBeGreaterThan(first ?? Infinity)
  })

  it('should read the status gauges from the mission', () => {
    const mission = reactiveMission()
    mission.grid.battery = 64
    mission.hull.strength = 72
    const wrapper = mountRoom(mission)

    expect(dialReading(wrapper, 'Battery')).toBe(64)
    expect(dialReading(wrapper, 'Hull')).toBe(72)
    expect(dialReading(wrapper, 'Oxygen')).toBe(100)
  })

  it('should lay out the status gauges from the hull to the cargo', () => {
    const wrapper = mountRoom(reactiveMission())

    expect(wrapper.findAll('.control-gauges [role="meter"]').map((dial) => dial.attributes('aria-label'))).toEqual([
      'Hull',
      'Fuel',
      'Steam',
      'Battery',
      'Oxygen',
      'Hydraulics',
      'Flooding',
      'Cargo',
    ])
  })

  it('should mark the hull gauge red below the hull warning', () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)

    const hull = wrapper.findAllComponents(AnalogDial).find((dial) => dial.props('label') === 'Hull')
    if (hull === undefined) {
      throw new Error('No hull gauge')
    }
    expect(hull.props('dangerBelow')).toBe(mission.balance.hullWarning)
  })

  it('should mark the last tenth of the cargo gauge red, as the cargo hold\'s gauge does', () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)

    const cargo = wrapper.findAllComponents(AnalogDial).find((dial) => dial.props('label') === 'Cargo')
    if (cargo === undefined) {
      throw new Error('No cargo gauge')
    }
    expect(cargo.props('max')).toBe(mission.balance.cargoCapacity)
    expect(cargo.props('dangerAbove')).toBeCloseTo(mission.balance.cargoCapacity * 0.9)
    expect(cargo.props('dangerBelow')).toBeUndefined()
  })

  it('should show every alarm lamp green while nothing is wrong', () => {
    const wrapper = mountRoom(reactiveMission())

    expect(alarmLamps(wrapper)).toEqual([
      'Fire, clear',
      'Leak, clear',
      'Flooding, clear',
      'Depth, clear',
      'Engine, clear',
      'Steam, clear',
      'Battery, clear',
      'Fuel, clear',
      'Oxygen, clear',
      'Hydraulics, clear',
    ])
  })

  it('should flash red for something broken and show amber for a warning', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)

    mission.fireWatch.ignite('engine')
    mission.oxygen.level = mission.balance.oxygenWarning - 1
    await wrapper.vm.$nextTick()

    expect(soundingAlarms(wrapper)).toEqual([
      'Fire, alarm',
      'Oxygen, warning',
    ])
    expect(wrapper.get('.control-alarms [aria-label="Fire, alarm"]').classes()).toContain('is-blink')
    expect(wrapper.get('.control-alarms [aria-label="Oxygen, warning"]').classes()).toContain('is-on')
  })

  it('should carry no Breaker lamp, a disconnected battery being a critical battery emergency', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()

    expect(mission.emergencies).toContainEqual({
      kind: 'battery',
      severity: 'critical',
      room: 'engine',
      message: Mission.DISCONNECTED_MESSAGE,
    })
    expect(alarmLamps(wrapper).some((name) => name.startsWith('Breaker'))).toBe(false)
  })

  it('should say nothing in words on the status panel, whatever is wrong: the alarm lamps beside it say it', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)

    mission.oxygen.level = mission.balance.oxygenWarning - 1
    mission.reactor.shutdownSeconds = 10
    mission.hydraulics.pressure = 0
    await wrapper.vm.$nextTick()

    expect(soundingAlarms(wrapper)).toEqual([
      'Engine, alarm',
      'Oxygen, warning',
      'Hydraulics, warning',
    ])
    const panel = wrapper.get('section[aria-label="Indicators"]')
    expect(panel.findAll('li')).toHaveLength(0)
    expect(panel.text()).not.toContain('Oxygen low')
    expect(panel.text()).not.toContain('Engine shut down')
  })

  it('should dim the status panel and zero its gauges while the battery is disconnected', async () => {
    const mission = reactiveMission()
    mission.hull.strength = 72
    const wrapper = mountRoom(mission)
    expect(dialReading(wrapper, 'Battery')).toBeGreaterThan(0)

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()

    expect(mission.grid.battery).toBeGreaterThan(0)
    expect(dialReading(wrapper, 'Battery')).toBe(0)
    expect(dialReading(wrapper, 'Hull')).toBe(0)
    expect(wrapper.get('section[aria-label="Indicators"]').classes()).toContain('is-dark')
  })

  it('should dim the alarm panel and turn every alarm lamp off, offering no wires, while the battery is disconnected', async () => {
    const mission = reactiveMission()
    mission.fireWatch.ignite('engine')
    mission.oxygen.level = mission.balance.oxygenWarning - 1
    const wrapper = mountRoom(mission)

    mission.disconnectBattery()
    await wrapper.vm.$nextTick()

    const alarmPanel = wrapper.get('section[aria-label="Alarms"]')
    expect(alarmLamps(wrapper)).toHaveLength(10)
    expect(alarmLamps(wrapper).every((name) => name.endsWith(', off'))).toBe(true)
    expect(alarmPanel.classes()).toContain('is-dark')
    expect(alarmPanel.findComponent(WirePuzzle).exists()).toBe(false)
  })

  it('should not offer a ping the battery cannot pay for', async () => {
    const mission = reactiveMission()
    const wrapper = mountRoom(mission)
    expect(pingButton(wrapper).attributes('disabled')).toBeUndefined()

    mission.grid.battery = mission.balance.sonarPingEnergy - 1
    await wrapper.vm.$nextTick()

    expect(pingButton(wrapper).attributes('disabled')).toBeDefined()
    expect(litPingLamps(wrapper)).toBe(0)
    const sonar = wrapper.get('section[aria-label="Sonar"]')
    expect(sonar.find('[aria-label^="Low charge"]').exists()).toBe(false)
    expect(sonar.text()).not.toContain('Not enough charge')
  })

  describe('crewmates', () => {
    it('should pin a crewmate\'s name plate to the ping button, the Auto switch, the range switch and the chart they work', () => {
      const mission = crewOfTwoIn('control')
      mission.apply(1, {
        kind: 'sonarAuto',
        on: true,
      })
      mission.apply(1, {
        kind: 'sonarScope',
        range: 200,
      })
      mission.apply(1, {
        kind: 'chartMark',
        point: {
          x: 100,
          y: 100,
        },
      })
      expect(mission.apply(1, {
        kind: 'ping',
      })).toBe(true)

      const wrapper = mountForCrew(ControlRoom, mission)

      expect(pinsIn(wrapper, 'crew-pin-host')).toEqual([
        'Ana',
        'Ana',
        'Ana',
        'Ana',
      ])
      expect(wrapper.get('.control-chart').find('.crew-pin').exists()).toBe(true)
      expect(wrapper.get('.control-auto').find('.crew-pin').exists()).toBe(true)
      expect(wrapper.get('.control-range').find('.crew-pin').exists()).toBe(true)
      expect(wrapper.get('[role="slider"][aria-label="Range"]').attributes('aria-valuenow')).toBe('200')
    })
  })

  describe('languages', () => {
    afterEach(() => {
      setLanguage(DEFAULT_LANGUAGE)
    })

    it('should read out the alarm lamps in French', () => {
      setLanguage('fr')
      const wrapper = mountRoom(reactiveMission())

      const lamps = wrapper.get('section[aria-label="Alarmes"] ul[aria-label="Alarmes"]').findAll('[role="img"]')
      expect(lamps.map((lamp) => lamp.attributes('aria-label'))[0]).toBe('Feu, sans alarme')
    })

    it.each(LANGUAGES)('should give every control a name no other control in the room shares, in %s', async (language) => {
      setLanguage(language)
      const mission = reactiveMission()
      damageRoom(mission, 'control')
      const wrapper = mountRoom(mission)
      await wrapper.vm.$nextTick()

      const names = controlNames(wrapper)
      expect(names.length).toBeGreaterThan(0)
      expect(names.filter((name) => name.trim() === '')).toEqual([])
      expect(new Set(names).size).toBe(names.length)
    })
  })
})
