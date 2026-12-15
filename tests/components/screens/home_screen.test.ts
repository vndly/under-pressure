import {describe, it, expect, afterEach, beforeEach} from 'vitest'
import {enableAutoUnmount, flushPromises, mount, type VueWrapper} from '@vue/test-utils'
import JoinPanel from '@/components/crew/join_panel.vue'
import HomeScreen from '@/components/screens/home_screen.vue'
import {DEFAULT_LANGUAGE, setLanguage} from '@/language/language'
import {CREW_DATABASE} from '@/net/crew_database_key'
import {CrewLobby} from '@/net/crew_lobby'
import {MemoryDatabase} from '@/net/memory_database'
import router from '@/router'
import {loadChosenMap} from '@/settings/chosen_map'
import {loadCrewTweaks, saveCrewTweaks} from '@/settings/crew_tweaks'
import {loadPlayerName, savePlayerName} from '@/settings/player_name'

/**
 * Mounts the home screen at an address, as a visitor's browser signed in to the shared database shows it.
 * @param database The shared database.
 * @param address The address, such as '/?crew=3'.
 * @param state What the history entry carries, such as why the player is back.
 */
async function mountHome(database: MemoryDatabase, address = '/', state: Record<string, string> = {}): Promise<VueWrapper> {
  await router.push({
    path: address.split('?')[0] ?? '/',
    query: Object.fromEntries(new URLSearchParams(address.split('?')[1] ?? '')),
    state: state,
  })
  const wrapper = mount(HomeScreen, {
    global: {
      plugins: [router],
      provide: {
        [CREW_DATABASE]: () => Promise.resolve(database.client('sam')),
      },
    },
  })
  await flushPromises()
  return wrapper
}

/**
 * The card's crew keys, and which one is pressed.
 * @param wrapper The mounted home screen.
 */
function keys(wrapper: VueWrapper): string[] {
  return wrapper.findAll('.home-crew-key').map((key) => `${key.text()}${key.attributes('aria-pressed') === 'true' ? ' pressed' : ''}`)
}

describe('HomeScreen', () => {
  enableAutoUnmount(afterEach)

  beforeEach(() => {
    window.localStorage.clear()
    loadPlayerName()
    loadChosenMap()
    loadCrewTweaks()
    savePlayerName('Sam')
  })

  afterEach(() => {
    window.localStorage.clear()
    loadPlayerName()
    loadChosenMap()
    loadCrewTweaks()
    setLanguage(DEFAULT_LANGUAGE)
  })

  it('should offer crews of 1 to 4 on the card beside a plate of sailors, 1 pressed, starting a solo mission as before', async () => {
    const wrapper = await mountHome(new MemoryDatabase(), '/?crew=3')

    const plate = wrapper.get('.home-crew-plate')
    expect(plate.find('svg').exists()).toBe(true)
    expect(plate.text()).toBe('')
    expect(plate.attributes('aria-hidden')).toBe('true')
    expect(wrapper.get('.home-crew').attributes('aria-label')).toBe('Crew size')
    expect(keys(wrapper)).toEqual([
      '1 pressed',
      '2',
      '3',
      '4',
    ])
    const start = wrapper.get('.home-start')
    expect(start.element.tagName).toBe('A')
    expect(start.text()).toBe('Start mission')
    expect(start.attributes('href')).toBe('/play?map=kestrel&crew=3')
  })

  it('should create a crew of the size pressed, with the player as host, and go to its lobby', async () => {
    const database = new MemoryDatabase()
    const wrapper = await mountHome(database)

    await wrapper.findAll('.home-crew-key')[2]?.trigger('click')
    expect(keys(wrapper)[2]).toBe('3 pressed')
    const create = wrapper.get('.home-start')
    expect(create.element.tagName).toBe('BUTTON')
    expect(create.text()).toBe('Create crew')
    await create.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('crew')
    const code = String(router.currentRoute.value.params.code)
    const match = await new CrewLobby(database.client('sam')).find(code)
    expect(match?.host).toBe('sam')
    expect(match?.hostName).toBe('Sam')
    expect(match?.crewSize).toBe(3)
    expect(match?.map).toBe('kestrel')
  })

  it('should show a gear right of the crew keys for a crew only, keeping its place alone, and opening the tweaks until Done', async () => {
    const wrapper = await mountHome(new MemoryDatabase())
    const tweak = wrapper.get('.home-tweak')
    expect(tweak.attributes('aria-label')).toBe('Tweak')
    expect(tweak.find('svg').exists()).toBe(true)
    expect(tweak.classes()).toContain('is-unseen')
    expect(wrapper.get('.home-crew-row').element.lastElementChild).toBe(tweak.element)
    expect(wrapper.get('.home-crew').element.contains(tweak.element)).toBe(false)

    await wrapper.findAll('.home-crew-key')[1]?.trigger('click')
    expect(tweak.classes()).not.toContain('is-unseen')
    await tweak.trigger('click')

    expect(wrapper.find('[aria-labelledby="tweak-title"]').exists()).toBe(true)
    expect(wrapper.get('main').attributes('inert')).toBeDefined()
    const done = wrapper.findAll('.tweak-actions button').find((candidate) => candidate.text() === 'Done')
    await done?.trigger('click')
    await flushPromises()
    expect(wrapper.find('[aria-labelledby="tweak-title"]').exists()).toBe(false)
    expect(wrapper.get('main').attributes('inert')).toBeUndefined()

    await wrapper.findAll('.home-crew-key')[0]?.trigger('click')
    expect(tweak.classes()).toContain('is-unseen')
  })

  it('should create a crew with the tweaks set', async () => {
    const database = new MemoryDatabase()
    const tweaks = {
      difficulty: 50,
      fuel: 150,
      battery: 120,
      hold: 80,
    }
    saveCrewTweaks(tweaks)
    const wrapper = await mountHome(database)

    await wrapper.findAll('.home-crew-key')[1]?.trigger('click')
    await wrapper.get('.home-start').trigger('click')
    await flushPromises()

    const code = String(router.currentRoute.value.params.code)
    const match = await new CrewLobby(database.client('sam')).find(code)
    expect(match?.tweaks).toEqual(tweaks)
  })

  it('should start alone again once 1 is pressed after a crew size', async () => {
    const wrapper = await mountHome(new MemoryDatabase())

    await wrapper.findAll('.home-crew-key')[1]?.trigger('click')
    await wrapper.findAll('.home-crew-key')[0]?.trigger('click')

    expect(wrapper.get('.home-start').text()).toBe('Start mission')
  })

  it('should say why a crew couldn\'t be created when the crews can\'t be reached', async () => {
    await router.push('/')
    const wrapper = mount(HomeScreen, {
      global: {
        plugins: [router],
        provide: {
          [CREW_DATABASE]: () => Promise.reject(new Error('offline')),
        },
      },
    })
    await flushPromises()

    await wrapper.findAll('.home-crew-key')[1]?.trigger('click')
    await wrapper.get('.home-start').trigger('click')
    await flushPromises()

    expect(wrapper.get('.home-create-error').text()).toBe('Could not reach the crews. Try again.')
    expect(router.currentRoute.value.name).toBe('home')
  })

  it('should hand the Join panel why the player is back from a crew', async () => {
    const wrapper = await mountHome(new MemoryDatabase(), '/', {
      crewMessage: 'full',
    })

    expect(wrapper.getComponent(JoinPanel).props('message')).toBe('full')
    expect(wrapper.getComponent(JoinPanel).get('[role="alert"]').text()).toBe('That crew is full')
  })

  it('should offer to start a mission and to join a crew in Spanish', async () => {
    setLanguage('es')
    const wrapper = await mountHome(new MemoryDatabase())

    expect(wrapper.get('.home-start').text()).toBe('Iniciar misión')
    expect(wrapper.get('.join-panel-title').text()).toBe('Unirse a una tripulación')
    expect(wrapper.get('.home-map').attributes('aria-label')).toBe('Cambiar mapa: Kestrel trench')
  })

  it('should say in Spanish why the player is back from a crew', async () => {
    setLanguage('es')
    const wrapper = await mountHome(new MemoryDatabase(), '/', {
      crewMessage: 'started',
    })

    expect(wrapper.getComponent(JoinPanel).get('[role="alert"]').text()).toBe('Esa tripulación ya ha zarpado')
  })

  it('should ignore, and take off the history entry, a crew message it doesn\'t know, such as words an older version left there', async () => {
    const wrapper = await mountHome(new MemoryDatabase(), '/', {
      crewMessage: 'That crew is full',
    })

    expect(wrapper.getComponent(JoinPanel).props('message')).toBeNull()
    expect(wrapper.getComponent(JoinPanel).find('[role="alert"]').exists()).toBe(false)
    expect(window.history.state?.crewMessage).toBeUndefined()
  })

  it('should show why the player is back only once, not again on going back to the home screen or reloading it', async () => {
    await mountHome(new MemoryDatabase(), '/', {
      crewMessage: 'full',
    })

    expect(window.history.state?.crewMessage).toBeUndefined()
    expect(router.currentRoute.value.name).toBe('home')
  })

  it('should hold the settings shut while a crew is being created, as a language chosen there would build the screen again and give the crew up', async () => {
    const database = new MemoryDatabase()
    let connect: () => void = () => {}
    const connected = new Promise<void>((resolve) => {
      connect = resolve
    })
    await router.push('/')
    const wrapper = mount(HomeScreen, {
      global: {
        plugins: [router],
        provide: {
          [CREW_DATABASE]: async () => {
            await connected
            return database.client('sam')
          },
        },
      },
    })
    const settings = wrapper.findAll('button').find((candidate) => candidate.text() === 'Settings')
    await wrapper.findAll('.home-crew-key')[1]?.trigger('click')
    await wrapper.get('.home-start').trigger('click')

    expect(settings?.attributes('disabled')).toBeDefined()
    connect()
    await flushPromises()
  })

  it('should not go to a crew created after the home screen has gone', async () => {
    const database = new MemoryDatabase()
    let connect: () => void = () => {}
    const connected = new Promise<void>((resolve) => {
      connect = resolve
    })
    await router.push('/')
    const wrapper = mount(HomeScreen, {
      global: {
        plugins: [router],
        provide: {
          [CREW_DATABASE]: async () => {
            await connected
            return database.client('sam')
          },
        },
      },
    })
    await wrapper.findAll('.home-crew-key')[1]?.trigger('click')
    await wrapper.get('.home-start').trigger('click')

    wrapper.unmount()
    connect()
    await flushPromises()

    // The router forgets its route once no app uses it, so the page's address tells where it went
    expect(window.location.pathname).toBe('/')
  })
})
