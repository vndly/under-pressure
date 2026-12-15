import {describe, it, expect, afterEach} from 'vitest'
import {reactive} from 'vue'
import {mount} from '@vue/test-utils'
import MissionReport from '@/components/hud/mission_report.vue'
import {RESOURCE_BALANCE} from '@/game/balance'
import {KESTREL_TRENCH} from '@/game/kestrel_trench_layout'
import {Mission, type LossCause, type MissionOutcome} from '@/game/mission'
import {DEFAULT_LANGUAGE, setLanguage} from '@/language/language'

/**
 * A reactive mission on the Kestrel trench, as the game screen makes it.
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
 * Mounts the report of a finished mission.
 * @param mission The finished mission.
 * @param outcome How it ended.
 * @param crew Whether a crew played it.
 */
function mountReport(mission: Mission, outcome: MissionOutcome, crew = false) {
  return mount(MissionReport, {
    props: {
      mission: mission,
      outcome: outcome,
      crew: crew,
    },
  })
}

/**
 * A lost mission's outcome.
 * @param cause Why it was lost.
 */
function lost(cause: LossCause): MissionOutcome {
  return {
    kind: 'lost',
    cause: cause,
  }
}

/**
 * Finds a button by its text.
 * @param wrapper The mounted report.
 * @param text What the button says.
 */
function button(wrapper: ReturnType<typeof mountReport>, text: string) {
  const found = wrapper.findAll('button').find((candidate) => candidate.text() === text)
  if (found === undefined) {
    throw new Error(`No button saying ${text}`)
  }
  return found
}

describe('MissionReport', () => {
  afterEach(() => {
    setLanguage(DEFAULT_LANGUAGE)
  })

  it('should tell the sale in French, the money after its figure and a no-break space before each colon', () => {
    setLanguage('fr')
    const mission = reactiveMission()
    mission.cargo.units.gold = 2
    mission.time = 125.9

    const wrapper = mountReport(mission, {
      kind: 'docked',
      money: 1234,
    })

    expect(wrapper.get('h2').text()).toBe('À quai')
    expect(wrapper.get('.mission-report-money').text()).toBe('1234\u00a0$')
    expect(wrapper.findAll('.mission-report-manifest li').map((line) => line.text())).toEqual([`2 × Or\u00a0: ${2 * RESOURCE_BALANCE.gold.value}\u00a0$`])
    expect(wrapper.text()).toContain('Durée de la mission 2 min 5 s')
    expect(wrapper.findAll('button').map((candidate) => candidate.text())).toEqual([
      'Rejouer',
      'Retour à l’écran d’accueil',
    ])
  })

  it('should tell how the boat was lost in French', () => {
    setLanguage('fr')

    const wrapper = mountReport(reactiveMission(), lost('hull'))

    expect(wrapper.get('h2').text()).toBe('Sous-marin perdu')
    expect(wrapper.text()).toContain('La coque a cédé.')
  })

  it('should show what the cargo sold for, one line per resource aboard', () => {
    const mission = reactiveMission()
    mission.cargo.units.gold = 2
    mission.cargo.units.methane = 1
    const money = mission.cargo.value

    const wrapper = mountReport(mission, {
      kind: 'docked',
      money: money,
    })

    expect(wrapper.get('h2').text()).toBe('Docked')
    expect(wrapper.get('.mission-report-money').text()).toBe(`$${money}`)
    expect(wrapper.findAll('.mission-report-manifest li').map((line) => line.text())).toEqual([
      `1 × Methane: $${RESOURCE_BALANCE.methane.value}`,
      `2 × Gold: $${2 * RESOURCE_BALANCE.gold.value}`,
    ])
  })

  it('should show each resource sold at the full crew\'s price, four times a solo crew\'s', () => {
    const mission = reactiveMission(4)
    mission.cargo.units.gold = 2
    mission.cargo.units.methane = 1

    const wrapper = mountReport(mission, {
      kind: 'docked',
      money: mission.cargo.value,
    })

    expect(wrapper.get('.mission-report-money').text()).toBe(`$${4 * (2 * RESOURCE_BALANCE.gold.value + RESOURCE_BALANCE.methane.value)}`)
    expect(wrapper.findAll('.mission-report-manifest li').map((line) => line.text())).toEqual([
      `1 × Methane: $${4 * RESOURCE_BALANCE.methane.value}`,
      `2 × Gold: $${4 * 2 * RESOURCE_BALANCE.gold.value}`,
    ])
  })

  it('should say nothing was sold when the boat docked with an empty hold', () => {
    const wrapper = mountReport(reactiveMission(), {
      kind: 'docked',
      money: 0,
    })

    expect(wrapper.find('.mission-report-manifest').exists()).toBe(false)
    expect(wrapper.text()).toContain('The hold was empty, so nothing was sold.')
  })

  it.each([
    [
      'oxygen',
      'The air ran out.',
    ],
    [
      'hull',
      'The hull gave way.',
    ],
    [
      'flooded',
      'The boat flooded.',
    ],
    [
      'stranded',
      'Out of fuel and power, the boat drifted dead.',
    ],
  ] as const)('should tell how the boat was lost when %s', (cause, sentence) => {
    const wrapper = mountReport(reactiveMission(), lost(cause))

    expect(wrapper.get('h2').text()).toBe('Boat lost')
    expect(wrapper.text()).toContain(sentence)
    expect(wrapper.find('.mission-report-money').exists()).toBe(false)
  })

  it('should say the host left when a crew mission was abandoned', () => {
    const wrapper = mountReport(reactiveMission(), {
      kind: 'abandoned',
    })

    expect(wrapper.get('h2').text()).toBe('Mission abandoned')
    expect(wrapper.text()).toContain('The host left.')
    expect(wrapper.find('.mission-report-money').exists()).toBe(false)
  })

  it('should show how long the mission took', () => {
    const mission = reactiveMission()
    mission.time = 125.9

    const wrapper = mountReport(mission, lost('hull'))

    expect(wrapper.text()).toContain('Mission time 2 min 5 s')
  })

  it('should be a dialog named by its title', () => {
    const wrapper = mountReport(reactiveMission(), lost('hull'))

    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.attributes('aria-modal')).toBe('true')
    expect(wrapper.get(`#${dialog.attributes('aria-labelledby')}`).text()).toBe('Boat lost')
  })

  it('should take the keyboard on its card, so no button shows a focus ring when it opens', () => {
    const wrapper = mount(MissionReport, {
      props: {
        mission: reactiveMission(),
        outcome: lost('hull'),
      },
      attachTo: document.body,
    })

    expect(document.activeElement).toBe(wrapper.get('.mission-report-card').element)
    wrapper.unmount()
  })

  it('should ask to play again or to go back to the start screen', async () => {
    const wrapper = mountReport(reactiveMission(), lost('oxygen'))

    await button(wrapper, 'Play again').trigger('click')
    expect(wrapper.emitted('play-again')).toHaveLength(1)
    expect(wrapper.emitted('leave')).toBeUndefined()

    await button(wrapper, 'Back to the start screen').trigger('click')
    expect(wrapper.emitted('leave')).toHaveLength(1)
  })

  it('should lead a crew only back to the start screen, as a crew can\'t play again together', async () => {
    const wrapper = mountReport(reactiveMission(2), lost('oxygen'), true)

    expect(wrapper.findAll('button').map((found) => found.text())).toEqual(['Back to the start screen'])
    await button(wrapper, 'Back to the start screen').trigger('click')
    expect(wrapper.emitted('leave')).toHaveLength(1)
  })
})
