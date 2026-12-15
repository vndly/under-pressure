import {describe, it, expect, vi, afterEach, beforeEach} from 'vitest'
import {enableAutoUnmount, flushPromises, mount, type VueWrapper} from '@vue/test-utils'
import App from '@/app.vue'
import {SoundBoard} from '@/audio/sound_board'
import ControlRoom from '@/components/rooms/control_room.vue'
import GameScreen from '@/components/screens/game_screen.vue'
import HomeScreen from '@/components/screens/home_screen.vue'
import NameScreen from '@/components/screens/name_screen.vue'
import {CREW_DATABASE} from '@/net/crew_database_key'
import {CrewLobby} from '@/net/crew_lobby'
import {MemoryDatabase} from '@/net/memory_database'
import router from '@/router'
import {loadChosenLanguage, takeLanguageChosen} from '@/settings/chosen_language'
import {chooseMap, chosenMap, loadChosenMap} from '@/settings/chosen_map'
import {loadPlayerName, playerName, savePlayerName} from '@/settings/player_name'

/**
 * Finds a button by its text.
 * @param wrapper The mounted app.
 * @param text What the button says.
 */
function button(wrapper: VueWrapper, text: string) {
  const found = wrapper.findAll('button').find((candidate) => candidate.text() === text)
  if (found === undefined) {
    throw new Error(`No button saying ${text}`)
  }
  return found
}

describe('App', () => {
  // Every app shares the one router, so one left mounted would follow the next test's navigation and hold it up
  enableAutoUnmount(afterEach)

  beforeEach(() => {
    window.localStorage.clear()
    loadPlayerName()
    loadChosenMap()
    savePlayerName('Ada')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
    loadPlayerName()
    loadChosenMap()
    loadChosenLanguage()
    takeLanguageChosen()
  })

  it('should open on a home screen with the app name as its heading and a start button', async () => {
    await router.push('/')
    const wrapper = mount(App, {
      global: {
        plugins: [router],
      },
    })
    await flushPromises()

    const homeScreen = wrapper.findComponent(HomeScreen)
    expect(homeScreen.exists()).toBe(true)
    expect(homeScreen.get('main').element.childElementCount).toBe(3)
    expect(homeScreen.get('h1').text()).toBe('Under Pressure')
    expect(homeScreen.get('.home-card .home-map').attributes('aria-label')).toBe('Change map: Kestrel trench')
    expect(homeScreen.get('.home-card a').text()).toBe('Start mission')
    expect(homeScreen.get('.home-card a').attributes('href')).toBe('/play?map=kestrel')
    expect(homeScreen.get('main > button').text()).toBe('Settings')
  })

  it('should carry a bigger crew from the address to the start button', async () => {
    await router.push('/?crew=3')
    const wrapper = mount(App, {
      global: {
        plugins: [router],
      },
    })
    await flushPromises()

    expect(wrapper.get('a').attributes('href')).toBe('/play?map=kestrel&crew=3')
  })

  it('should start the mission in the control room when the start button is pressed', async () => {
    await router.push('/')
    const wrapper = mount(App, {
      global: {
        plugins: [router],
      },
      attachTo: document.body,
    })
    await flushPromises()

    await wrapper.get('a').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('play')
    expect(wrapper.findComponent(GameScreen).exists()).toBe(true)
    expect(wrapper.findComponent(ControlRoom).exists()).toBe(true)
    wrapper.unmount()
  })

  it('should open the home screen at an unknown address without warnings', async () => {
    const consoleWarn = vi.spyOn(console, 'warn')

    await router.push('/nowhere')
    const wrapper = mount(App, {
      global: {
        plugins: [router],
      },
    })
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/')
    expect(wrapper.findComponent(HomeScreen).exists()).toBe(true)
    expect(consoleWarn).not.toHaveBeenCalled()
  })

  it('should open a crew\'s lobby on the game screen at the crew\'s address, the player seated by name', async () => {
    const database = new MemoryDatabase()
    const host = new CrewLobby(database.client('host'))
    const code = await host.create({
      name: 'Sam',
      map: 'kestrel',
      crewSize: 2,
    })

    await router.push(`/crew/${code.toLowerCase()}`)
    const wrapper = mount(App, {
      global: {
        plugins: [router],
        provide: {
          [CREW_DATABASE]: () => Promise.resolve(database.client('guest')),
        },
      },
    })
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('crew')
    expect(wrapper.findComponent(GameScreen).exists()).toBe(true)
    expect(wrapper.get('.crew-lobby-code-value').text()).toBe(code)
    expect(wrapper.findAll('.crew-lobby-name').map((plate) => plate.text())).toEqual([
      'Sam',
      'Ada (you)',
    ])
  })

  describe('button sounds', () => {
    it('should play a button going down for every button and link pressed on the home screen', async () => {
      const press = vi.spyOn(SoundBoard.prototype, 'press')
      await router.push('/')
      const wrapper = mount(App, {
        global: {
          plugins: [router],
        },
        attachTo: document.body,
      })
      await flushPromises()

      await button(wrapper, 'Settings').trigger('click')
      expect(press).toHaveBeenCalledTimes(1)
      await button(wrapper, 'Cancel').trigger('click')
      expect(press).toHaveBeenCalledTimes(2)
      await wrapper.get('.home-card a').trigger('click')
      await flushPromises()
      expect(press).toHaveBeenCalledTimes(3)
    })

    it('should play nothing for a disabled button', async () => {
      window.localStorage.clear()
      loadPlayerName()
      const press = vi.spyOn(SoundBoard.prototype, 'press')
      await router.push('/')
      const wrapper = mount(App, {
        global: {
          plugins: [router],
        },
        attachTo: document.body,
      })
      await flushPromises()

      button(wrapper, 'Continue').element.dispatchEvent(new MouseEvent('click', {
        bubbles: true,
      }))

      expect(press).not.toHaveBeenCalled()
    })

    it('should close the sound board with the app', async () => {
      const close = vi.spyOn(SoundBoard.prototype, 'close')
      await router.push('/')
      const wrapper = mount(App, {
        global: {
          plugins: [router],
        },
      })
      await flushPromises()

      wrapper.unmount()

      expect(close).toHaveBeenCalledTimes(1)
    })
  })

  describe('name screen', () => {
    beforeEach(() => {
      window.localStorage.clear()
      loadPlayerName()
    })

    it('should stand in for the home screen and the mission until the player gives a name', async () => {
      for (const address of [
        '/',
        '/play',
      ]) {
        await router.push(address)
        const wrapper = mount(App, {
          global: {
            plugins: [router],
          },
        })
        await flushPromises()

        expect(wrapper.findComponent(NameScreen).exists()).toBe(true)
        expect(wrapper.findComponent(HomeScreen).exists()).toBe(false)
        expect(wrapper.findComponent(GameScreen).exists()).toBe(false)
        expect(wrapper.get('h1').text()).toBe('Under Pressure')
        expect(button(wrapper, 'Continue').attributes('disabled')).toBeDefined()
        wrapper.unmount()
      }
    })

    it('should lay the home screen\'s photograph behind the name screen too', async () => {
      await router.push('/')
      const wrapper = mount(App, {
        global: {
          plugins: [router],
        },
      })
      await flushPromises()

      expect(wrapper.findComponent(NameScreen).classes()).toContain('photo-screen')
      await wrapper.get('input').setValue('Ada Lovelace')
      await wrapper.get('form').trigger('submit')
      expect(wrapper.findComponent(HomeScreen).classes()).toContain('photo-screen')
      wrapper.unmount()
    })

    it('should go on to the screen asked for once a name is given, and not ask again', async () => {
      await router.push('/?crew=3')
      const wrapper = mount(App, {
        global: {
          plugins: [router],
        },
      })
      await flushPromises()

      await wrapper.get('input').setValue('Ada Lovelace')
      await wrapper.get('form').trigger('submit')

      expect(playerName.value).toBe('Ada Lovelace')
      expect(wrapper.findComponent(NameScreen).exists()).toBe(false)
      expect(wrapper.get('.home-card a').attributes('href')).toBe('/play?map=kestrel&crew=3')
      wrapper.unmount()

      loadPlayerName()
      const reopened = mount(App, {
        global: {
          plugins: [router],
        },
      })
      await flushPromises()
      expect(reopened.findComponent(HomeScreen).exists()).toBe(true)
      reopened.unmount()
    })
  })

  describe('settings', () => {
    it('should open from the home screen with the keyboard in the name field, putting the screen behind out of reach', async () => {
      await router.push('/')
      const wrapper = mount(App, {
        global: {
          plugins: [router],
        },
        attachTo: document.body,
      })
      await flushPromises()

      await button(wrapper, 'Settings').trigger('click')

      expect(wrapper.find('[role="dialog"]').exists()).toBe(true)
      expect(wrapper.get('main').attributes('inert')).toBeDefined()
      expect(document.activeElement).toBe(wrapper.get('[role="dialog"] input').element)
      wrapper.unmount()
    })

    it('should change the name, then hand the keyboard back to the Settings button', async () => {
      await router.push('/')
      const wrapper = mount(App, {
        global: {
          plugins: [router],
        },
        attachTo: document.body,
      })
      await flushPromises()

      await button(wrapper, 'Settings').trigger('click')
      await wrapper.get('[role="dialog"] input').setValue('Grace')
      await wrapper.get('[role="dialog"] form').trigger('submit')
      await flushPromises()

      expect(playerName.value).toBe('Grace')
      expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
      expect(wrapper.get('main').attributes('inert')).toBeUndefined()
      expect(document.activeElement).toBe(button(wrapper, 'Settings').element)
      wrapper.unmount()
    })

    it('should build the home screen again in a language chosen there, handing the keyboard back to the Settings button', async () => {
      await router.push('/')
      const wrapper = mount(App, {
        global: {
          plugins: [router],
        },
        attachTo: document.body,
      })
      await flushPromises()

      await button(wrapper, 'Settings').trigger('click')
      await button(wrapper, 'Français').trigger('click')
      await flushPromises()

      expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
      expect(wrapper.get('.home-card a').text()).toBe('Lancer la mission')
      expect(document.documentElement.lang).toBe('fr')
      expect(document.activeElement).toBe(button(wrapper, 'Réglages').element)
      wrapper.unmount()
    })

    it('should keep the old name on Cancel', async () => {
      await router.push('/')
      const wrapper = mount(App, {
        global: {
          plugins: [router],
        },
      })
      await flushPromises()

      await button(wrapper, 'Settings').trigger('click')
      await wrapper.get('[role="dialog"] input').setValue('Grace')
      await button(wrapper, 'Cancel').trigger('click')
      await flushPromises()

      expect(playerName.value).toBe('Ada')
      expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
      wrapper.unmount()
    })
  })

  describe('map selector', () => {
    /**
     * Opens the home screen, attached to the page so the keyboard can move about it.
     * @param address Where to open it.
     */
    async function openHome(address = '/') {
      await router.push(address)
      const wrapper = mount(App, {
        global: {
          plugins: [router],
        },
        attachTo: document.body,
      })
      await flushPromises()
      return wrapper
    }

    it('should open from the chart card with every map\'s chart, the chosen one in view, the keyboard in it and the screen behind out of reach', async () => {
      chooseMap('petrel')
      const wrapper = await openHome()

      await wrapper.get('.home-map').trigger('click')

      const dialog = wrapper.get('[role="dialog"]')
      expect(dialog.get('h2').text()).toBe('Choose a map')
      const slides = dialog.findAll('.map-selector-slide')
      expect(slides.map((slide) => slide.get('.map-selector-sheet').attributes('aria-label'))).toEqual([
        'Kestrel trench',
        'Petrel grotto',
        'Harrier warren',
      ])
      expect(slides.map((slide) => slide.attributes('inert') === undefined)).toEqual([
        false,
        true,
        false,
      ])
      expect(wrapper.get('main').attributes('inert')).toBeDefined()
      expect(document.activeElement).toBe(dialog.get('.map-selector-body').element)
      wrapper.unmount()
    })

    it('should choose the map clicked, remember it and start its mission, handing the keyboard back to the chart card', async () => {
      const wrapper = await openHome('/?crew=3')

      await wrapper.get('.home-map').trigger('click')
      await wrapper.get('[role="dialog"] [aria-label="Next map"]').trigger('click')
      await wrapper.get('[role="dialog"] [aria-label="Petrel grotto"]').trigger('click')
      await flushPromises()

      expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
      expect(chosenMap.value).toBe('petrel')
      expect(wrapper.get('.home-map').attributes('aria-label')).toBe('Change map: Petrel grotto')
      expect(wrapper.get('.home-card a').attributes('href')).toBe('/play?map=petrel&crew=3')
      expect(document.activeElement).toBe(wrapper.get('.home-map').element)

      await wrapper.get('.home-card a').trigger('click')
      await flushPromises()
      expect(wrapper.findComponent(GameScreen).exists()).toBe(true)
      expect(router.currentRoute.value.query.map).toBe('petrel')
      wrapper.unmount()
    })

    it.each([
      'Cancel',
      'Escape',
    ])('should close on %s, keeping the map chosen before', async (way) => {
      chooseMap('harrier')
      const wrapper = await openHome()

      await wrapper.get('.home-map').trigger('click')
      if (way === 'Cancel') {
        await button(wrapper, 'Cancel').trigger('click')
      } else {
        window.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Escape',
        }))
      }
      await flushPromises()

      expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
      expect(chosenMap.value).toBe('harrier')
      expect(wrapper.get('.home-map').attributes('aria-label')).toBe('Change map: Harrier warren')
      expect(document.activeElement).toBe(wrapper.get('.home-map').element)
      wrapper.unmount()
    })

    it('should show the map chosen on an earlier visit', async () => {
      window.localStorage.setItem('underpressure.map', 'harrier')
      loadChosenMap()
      const wrapper = await openHome()

      expect(wrapper.get('.home-map').attributes('aria-label')).toBe('Change map: Harrier warren')
      expect(wrapper.get('.home-card a').attributes('href')).toBe('/play?map=harrier')
      wrapper.unmount()
    })
  })
})
