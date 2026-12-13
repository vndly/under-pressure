import {describe, it, expect} from 'vitest'
import {reactive} from 'vue'
import {mount} from '@vue/test-utils'
import DevPanel from '@/components/dev/dev_panel.vue'
import {RESOURCE_BALANCE} from '@/game/balance'
import {KESTREL_TRENCH} from '@/game/kestrel_trench_layout'
import {Mission} from '@/game/mission'

/**
 * A reactive solo mission on the Kestrel trench, as the game screen makes it, so the drawer follows its changes.
 */
function reactiveMission(): Mission {
  return reactive(new Mission({
    layout: KESTREL_TRENCH,
    crewSize: 1,
    seed: 1,
  })) as Mission
}

/**
 * Mounts the drawer.
 * @param mission The mission it works on.
 */
function mountPanel(mission: Mission) {
  return mount(DevPanel, {
    props: {
      mission: mission,
    },
  })
}

/**
 * Finds a button by its text or, failing that, its accessible label.
 * @param wrapper The mounted drawer.
 * @param name What the button says or is labelled.
 */
function button(wrapper: ReturnType<typeof mountPanel>, name: string) {
  const found = wrapper.findAll('button').find((candidate) => candidate.text() === name || candidate.attributes('aria-label') === name)
  if (found === undefined) {
    throw new Error(`No button named ${name}`)
  }
  return found
}

/**
 * A line of the weight sheet: its name and what it reads.
 * @param wrapper The mounted drawer.
 * @param id The line's id.
 */
function weightLine(wrapper: ReturnType<typeof mountPanel>, id: string): string[] {
  const line = wrapper.get(`[data-weight="${id}"]`)
  return [
    line.get('dt').text(),
    line.get('dd').text(),
  ]
}

describe('DevPanel', () => {
  it('should disconnect the battery, then reconnect it, each button disabled while its action would do nothing', async () => {
    const mission = reactiveMission()
    const wrapper = mountPanel(mission)

    expect(button(wrapper, 'Disconnect battery').attributes('disabled')).toBeUndefined()
    expect(button(wrapper, 'Disconnect battery').classes()).not.toContain('is-tripped')
    expect(button(wrapper, 'Reconnect battery').attributes('disabled')).toBeDefined()

    await button(wrapper, 'Disconnect battery').trigger('click')
    expect(mission.grid.disconnectSeed).not.toBeNull()
    expect(mission.powered).toBe(false)
    expect(button(wrapper, 'Disconnect battery').attributes('disabled')).toBeDefined()
    expect(button(wrapper, 'Disconnect battery').classes()).toContain('is-tripped')
    expect(button(wrapper, 'Reconnect battery').attributes('disabled')).toBeUndefined()

    await button(wrapper, 'Reconnect battery').trigger('click')
    expect(mission.grid.disconnectSeed).toBeNull()
    expect(mission.powered).toBe(true)
    expect(button(wrapper, 'Disconnect battery').attributes('disabled')).toBeUndefined()
    expect(button(wrapper, 'Disconnect battery').classes()).not.toContain('is-tripped')
    expect(button(wrapper, 'Reconnect battery').attributes('disabled')).toBeDefined()
  })

  it('should start a fire and open a leak in a room, then put them out and seal them', async () => {
    const mission = reactiveMission()
    const wrapper = mountPanel(mission)

    await button(wrapper, 'Start a fire in the engine room').trigger('click')
    await button(wrapper, 'Open a leak in the engine room').trigger('click')
    expect(mission.fireWatch.fires.map((fire) => fire.room)).toEqual(['engine'])
    expect(mission.hull.leaks.map((leak) => leak.room)).toEqual(['engine'])

    await button(wrapper, 'Put out all fires').trigger('click')
    await button(wrapper, 'Seal all leaks').trigger('click')
    expect(mission.fireWatch.fires).toEqual([])
    expect(mission.hull.leaks).toEqual([])
  })

  it('should set off a mine against a room', async () => {
    const mission = reactiveMission()
    const wrapper = mountPanel(mission)

    await button(wrapper, 'Set off a mine against the control room').trigger('click')

    expect(mission.hull.strength).toBe(100 - mission.balance.mineHullDamage)
    expect(mission.takeEvents().some((event) => event.kind === 'mine' && event.room === 'control')).toBe(true)
  })

  it('should set the depth from its slider and show the new value', async () => {
    const mission = reactiveMission()
    const wrapper = mountPanel(mission)

    await wrapper.get('#dev-level-depth').setValue('300')

    expect(mission.body.depth).toBe(300)
    expect(wrapper.get('output[for="dev-level-depth"]').text()).toBe('300 m')
  })

  it('should set the extra load from its slider in tenths of a kW, up to the Load dial\'s top', async () => {
    const mission = reactiveMission()
    const wrapper = mountPanel(mission)
    const slider = wrapper.get('#dev-level-load')
    expect(slider.attributes('step')).toBe('0.1')
    expect(slider.attributes('max')).toBe(String(Math.ceil(mission.balance.breakerLoadLimit / 4) * 4 + 4))
    expect(wrapper.get('output[for="dev-level-load"]').text()).toBe('0.0 kW')

    await slider.setValue('2.4')

    expect(mission.extraLoad).toBeCloseTo(2.4)
    expect(wrapper.get('output[for="dev-level-load"]').text()).toBe('2.4 kW')
    expect(wrapper.get('label[for="dev-level-load"]').text()).toBe('Extra load')
  })

  it('should leave the boat at the depth its slider set, the trim holding it there on Level', async () => {
    const mission = reactiveMission()
    const wrapper = mountPanel(mission)
    for (let time = 0; time < 2; time += Mission.STEP_SECONDS) {
      mission.step(Mission.STEP_SECONDS)
    }

    // Open water above the start, clear of the rock beside it
    await wrapper.get('#dev-level-depth').setValue('150')
    for (let time = 0; time < 10; time += Mission.STEP_SECONDS) {
      mission.step(Mission.STEP_SECONDS)
    }

    expect(mission.body.depth).toBeCloseTo(150, 0)
  })

  it('should set the water in the room the player stands in, and nowhere else', async () => {
    const mission = reactiveMission()
    const wrapper = mountPanel(mission)

    await wrapper.get('#dev-level-water').setValue('35')

    expect(mission.hull.water.control).toBe(35)
    expect(mission.hull.flood).toBe(35)
    expect(wrapper.get('output[for="dev-level-water"]').text()).toBe('35')
    expect(wrapper.get('label[for="dev-level-water"]').text()).toBe('Water here')
  })

  it('should pump every room dry, and offer it only while there is water aboard', async () => {
    const mission = reactiveMission()
    const wrapper = mountPanel(mission)
    expect(button(wrapper, 'Pump out all water').attributes('disabled')).toBeDefined()

    mission.hull.water.engine = 20
    mission.hull.water.damage = 15
    await wrapper.vm.$nextTick()
    await button(wrapper, 'Pump out all water').trigger('click')

    expect(mission.hull.flood).toBe(0)
    expect(button(wrapper, 'Pump out all water').attributes('disabled')).toBeDefined()
  })

  it('should load a unit of cargo', async () => {
    const mission = reactiveMission()
    const wrapper = mountPanel(mission)

    await button(wrapper, 'Load one unit of Gold').trigger('click')

    expect(mission.cargo.units.gold).toBe(1)
  })

  it('should list the boat\'s weight part by part, then its total against its displacement', () => {
    const mission = reactiveMission()
    const balance = mission.balance
    const wrapper = mountPanel(mission)

    expect(weightLine(wrapper, 'empty')).toEqual([
      'Empty boat',
      `${balance.emptyMass.toFixed(1)} t`,
    ])
    expect(weightLine(wrapper, 'ballast')).toEqual([
      'Ballast',
      `${(balance.ballastStartFill * balance.ballastCapacity).toFixed(1)} of ${balance.ballastCapacity} t`,
    ])
    expect(weightLine(wrapper, 'fuel')).toEqual([
      'Fuel',
      `${balance.fuelMassAtFull.toFixed(1)} of ${balance.fuelMassAtFull} t`,
    ])
    expect(weightLine(wrapper, 'cargo')).toEqual([
      'Cargo',
      `0.0 of ${balance.cargoCapacity} t`,
    ])
    expect(weightLine(wrapper, 'water')).toEqual([
      'Flood water',
      `0.0 of ${balance.waterMassAtFull} t`,
    ])
    expect(weightLine(wrapper, 'total')).toEqual([
      'Total',
      `${mission.weights.total.toFixed(1)} t`,
    ])
    expect(weightLine(wrapper, 'displacement')).toEqual([
      'Displacement',
      `${mission.weights.displacement.toFixed(1)} t`,
    ])
    expect(weightLine(wrapper, 'imbalance')).toEqual([
      'Imbalance',
      '0.0 t neutral',
    ])
  })

  it('should follow the weight as it changes, heavy or light', async () => {
    const mission = reactiveMission()
    const wrapper = mountPanel(mission)
    const total = mission.weights.total

    await button(wrapper, 'Load one unit of Gold').trigger('click')

    const gold = RESOURCE_BALANCE.gold.mass
    expect(weightLine(wrapper, 'cargo')).toEqual([
      'Cargo',
      `${gold.toFixed(1)} of ${mission.balance.cargoCapacity} t`,
    ])
    expect(weightLine(wrapper, 'total')).toEqual([
      'Total',
      `${(total + gold).toFixed(1)} t`,
    ])
    expect(weightLine(wrapper, 'imbalance')).toEqual([
      'Imbalance',
      `${gold.toFixed(1)} t heavy`,
    ])

    mission.cargo.remove('gold')
    mission.helm.actualBallast -= 0.1
    await wrapper.vm.$nextTick()
    expect(weightLine(wrapper, 'imbalance')).toEqual([
      'Imbalance',
      `${(0.1 * mission.balance.ballastCapacity).toFixed(1)} t light`,
    ])
  })

  it('should dock at once, paid for the cargo, and then offer no way to end the mission again', async () => {
    const mission = reactiveMission()
    mission.cargo.add('platinum')
    const wrapper = mountPanel(mission)

    await button(wrapper, 'Dock now').trigger('click')

    expect(mission.outcome).toEqual({
      kind: 'docked',
      money: RESOURCE_BALANCE.platinum.value,
    })
    expect(button(wrapper, 'Lose now').attributes('disabled')).toBeDefined()
  })

  it('should lose at once for the chosen cause', async () => {
    const mission = reactiveMission()
    const wrapper = mountPanel(mission)

    await wrapper.get('select').setValue('oxygen')
    await button(wrapper, 'Lose now').trigger('click')

    expect(mission.outcome).toEqual({
      kind: 'lost',
      cause: 'oxygen',
    })
  })

  it('should ask to close', async () => {
    const wrapper = mountPanel(reactiveMission())

    await button(wrapper, 'Close').trigger('click')

    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
