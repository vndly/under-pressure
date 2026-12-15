import {describe, it, expect, vi, afterEach, beforeEach, type MockInstance} from 'vitest'
import {flushPromises, mount, type VueWrapper} from '@vue/test-utils'
import App from '@/app.vue'
import {SoundBoard} from '@/audio/sound_board'
import OrderTelegraph from '@/components/controls/order_telegraph.vue'
import MissionReport from '@/components/hud/mission_report.vue'
import RoomStrip from '@/components/hud/room_strip.vue'
import Bulkhead from '@/components/rooms/bulkhead.vue'
import ControlRoom from '@/components/rooms/control_room.vue'
import EngineRoom from '@/components/rooms/engine_room.vue'
import MaintenanceRoom from '@/components/rooms/maintenance_room.vue'
import GameScreen from '@/components/screens/game_screen.vue'
import HomeScreen from '@/components/screens/home_screen.vue'
import {KESTREL_TRENCH} from '@/game/kestrel_trench_layout'
import {Mission, type MissionEvent} from '@/game/mission'
import {DEFAULT_LANGUAGE, setLanguage} from '@/language/language'
import {CREW_DATABASE} from '@/net/crew_database_key'
import {CrewLink} from '@/net/crew_link'
import {CrewLobby} from '@/net/crew_lobby'
import {MemoryDatabase} from '@/net/memory_database'
import router from '@/router'
import {loadPlayerName, savePlayerName} from '@/settings/player_name'

let mounted: VueWrapper | null = null // the app under test, unmounted after each test

/**
 * The loading screen, which may not be showing.
 * @param wrapper The mounted app.
 */
function loadingScreen(wrapper: VueWrapper) {
  return wrapper.find('[role="dialog"][aria-labelledby="loading-screen-title"]')
}

/**
 * Runs frames on the fake clock until the loading screen has gone, once every room's wear is painted.
 * @param wrapper The mounted app.
 */
async function finishLoading(wrapper: VueWrapper): Promise<void> {
  for (let i = 0; i < 500 && loadingScreen(wrapper).exists(); i++) {
    vi.advanceTimersByTime(16)
    await flushPromises()
  }
  if (loadingScreen(wrapper).exists()) {
    throw new Error('The loading screen never went')
  }
}

/**
 * Opens the mission in the whole app, its frames run by the fake clock, and waits for it to load.
 * @param query The address's query, such as '?crew=3'.
 * @param onPage Whether to put the app on the page, so it can take the keyboard.
 * @param loaded Whether to wait for the loading screen to go.
 */
async function openMission(query = '', onPage = false, loaded = true) {
  await router.push(`/play${query}`)
  const wrapper = mount(App, {
    global: {
      plugins: [router],
    },
    attachTo: onPage ? document.body : undefined,
  })
  mounted = wrapper
  await flushPromises()
  if (loaded) {
    await finishLoading(wrapper)
  }
  return wrapper
}

/**
 * The mission being played, as the screen hands it to its room strip.
 * @param wrapper The mounted app.
 */
function missionOf(wrapper: VueWrapper): Mission {
  return wrapper.getComponent(RoomStrip).props('mission')
}

/**
 * Presses a key anywhere on the page.
 * @param key The key.
 * @param options Modifiers and the like.
 */
async function press(key: string, options: KeyboardEventInit = {}): Promise<void> {
  window.dispatchEvent(new KeyboardEvent('keydown', {
    ...options,
    key: key,
  }))
  await flushPromises()
}

/**
 * Sends the tab into the background for a moment, as switching to another tab does.
 */
async function hideTab(): Promise<void> {
  Object.defineProperty(document, 'hidden', {
    value: true,
    configurable: true,
  })
  try {
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
  } finally {
    Reflect.deleteProperty(document, 'hidden')
  }
}

/**
 * Lets real time pass, running every animation frame in it.
 * @param milliseconds How long.
 */
async function wait(milliseconds: number): Promise<void> {
  vi.advanceTimersByTime(milliseconds)
  await flushPromises()
}

/**
 * The Paused dialog, which may not be open.
 * @param wrapper The mounted app.
 */
function pausedDialog(wrapper: VueWrapper) {
  return wrapper.find('[role="dialog"][aria-labelledby="game-paused-title"]')
}

/**
 * The dialog asking whether to leave the mission, which may not be open.
 * @param wrapper The mounted app.
 */
function leaveDialog(wrapper: VueWrapper) {
  return wrapper.find('[role="dialog"][aria-labelledby="game-leave-title"]')
}

/**
 * Starts going to the start screen, as the browser's back button or any link would, without waiting for it
 * to finish: it waits for the player's answer while the mission is under way.
 */
async function startLeaving(): Promise<void> {
  void router.push({
    name: 'home',
  })
  await flushPromises()
}

/**
 * Moves through the tab's history as the browser's back and forward buttons do, and waits for the page to take it in.
 * @param steps How far: -1 is back, 1 forward.
 */
async function goInHistory(steps: number): Promise<void> {
  router.go(steps)
  await new Promise((resolve) => {
    setTimeout(resolve, 20)
  })
  await flushPromises()
}

/**
 * Has the browser fire the event it fires before closing or reloading the tab.
 * @returns Whether the page asked the browser to check with the player first.
 */
function closeTab(): boolean {
  const event = new Event('beforeunload', {
    cancelable: true,
  })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

/**
 * Finds a button by its text or, failing that, its accessible label.
 * @param wrapper The mounted app.
 * @param name What the button says or is labelled.
 */
function button(wrapper: VueWrapper, name: string) {
  const found = wrapper.findAll('button').find((candidate) => candidate.text() === name || candidate.attributes('aria-label') === name)
  if (found === undefined) {
    throw new Error(`No button named ${name}`)
  }
  return found
}

/**
 * Wrecks the hull so the mission is lost on the next step.
 * @param wrapper The mounted app.
 */
async function loseTheBoat(wrapper: VueWrapper): Promise<void> {
  missionOf(wrapper).hull.strength = 0
  await wait(50)
}

describe('GameScreen', () => {
  beforeEach(() => {
    savePlayerName('Ada')
    vi.useFakeTimers({
      toFake: [
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'performance',
      ],
    })
  })

  afterEach(() => {
    mounted?.unmount()
    mounted = null
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    window.localStorage.clear()
    loadPlayerName()
    setLanguage(DEFAULT_LANGUAGE)
  })

  it('should start in the control room with the mission time at zero', async () => {
    const wrapper = await openMission()

    expect(wrapper.findComponent(GameScreen).exists()).toBe(true)
    expect(wrapper.findComponent(ControlRoom).exists()).toBe(true)
    expect(missionOf(wrapper).time).toBeLessThan(1)
    expect(pausedDialog(wrapper).exists()).toBe(false)
    expect(wrapper.findComponent(MissionReport).exists()).toBe(false)
  })

  describe('loading', () => {
    it('should show the loading screen first, counting the rooms ready one by one as their wear is painted', async () => {
      const wrapper = await openMission('', false, false)
      expect(loadingScreen(wrapper).exists()).toBe(true)

      const counts: string[] = [] // the rooms ready the bar read out, each count once, in the order seen
      for (let i = 0; i < 500 && loadingScreen(wrapper).exists(); i++) {
        const count = loadingScreen(wrapper).find('[role="progressbar"]').attributes('aria-valuenow') ?? ''
        if (counts.at(-1) !== count) {
          counts.push(count)
        }
        vi.advanceTimersByTime(16)
        await flushPromises()
      }

      expect(counts).toEqual([
        '0',
        '1',
        '2',
        '3',
        '4',
        '5',
        '6',
      ])
    })

    it('should hold the mission behind the loading screen until its bar is full', async () => {
      const wrapper = await openMission('', false, false)
      // The time runs on while the painting waits, so the loading runs past the moment its card shows
      await wait(400)
      expect(loadingScreen(wrapper).find('.loading-screen-card').classes()).toContain('is-shown')
      for (let i = 0; i < 500 && loadingScreen(wrapper).find('[role="progressbar"]').attributes('aria-valuenow') !== '6'; i++) {
        vi.advanceTimersByTime(16)
        await flushPromises()
      }
      expect(loadingScreen(wrapper).find('[role="progressbar"]').attributes('aria-valuenow')).toBe('6')

      let framesAfterLastRoom = 0
      let lastLevel = '' // the last block's glow on the loading screen's last frame
      for (; framesAfterLastRoom < 500 && loadingScreen(wrapper).exists(); framesAfterLastRoom++) {
        lastLevel = /--level:\s*([\d.]+)/.exec(loadingScreen(wrapper).findAll('.loading-screen-block').at(-1)?.attributes('style') ?? '')?.[1] ?? ''
        expect(missionOf(wrapper).time).toBe(0)
        vi.advanceTimersByTime(16)
        await flushPromises()
      }

      expect(loadingScreen(wrapper).exists()).toBe(false)
      expect(lastLevel).toBe('1')
      // Painting alone ends within a few frames of the last room; the bar takes longer to run out
      expect(framesAfterLastRoom).toBeGreaterThan(10)
    })

    it('should start the mission without the bar\'s hold when every room was painted before the card showed', async () => {
      const wrapper = await openMission('', false, false)
      let milliseconds = 0
      for (; milliseconds < 1000 && loadingScreen(wrapper).exists(); milliseconds += 16) {
        expect(loadingScreen(wrapper).find('.loading-screen-card').classes()).not.toContain('is-shown')
        vi.advanceTimersByTime(16)
        await flushPromises()
      }

      expect(loadingScreen(wrapper).exists()).toBe(false)
      expect(milliseconds).toBeLessThan(300)
      expect(missionOf(wrapper).here).toBe('control')
    })

    it('should show the control room once loaded, the mission only then starting', async () => {
      const wrapper = await openMission('', false, false)

      await finishLoading(wrapper)

      expect(missionOf(wrapper).here).toBe('control')
      expect(wrapper.findComponent(ControlRoom).exists()).toBe(true)
      expect(missionOf(wrapper).time).toBeLessThan(0.1)
      await wait(1000)
      expect(missionOf(wrapper).time).toBeGreaterThan(0.9)
    })

    it('should hold the mission while loading', async () => {
      const wrapper = await openMission('', false, false)

      vi.advanceTimersByTime(48)
      await flushPromises()

      expect(loadingScreen(wrapper).exists()).toBe(true)
      expect(missionOf(wrapper).time).toBe(0)
    })

    it('should not pause when the tab goes into the background while loading, in the built game', async () => {
      vi.stubEnv('DEV', false)
      const wrapper = await openMission('', false, false)

      await hideTab()
      expect(pausedDialog(wrapper).exists()).toBe(false)
      await finishLoading(wrapper)

      expect(pausedDialog(wrapper).exists()).toBe(false)
    })

    it('should take no room key and no pause while loading', async () => {
      const wrapper = await openMission('', true, false)

      await press('3')
      await press('p')
      expect(pausedDialog(wrapper).exists()).toBe(false)
      await finishLoading(wrapper)

      expect(missionOf(wrapper).here).toBe('control')
      expect(missionOf(wrapper).crew.walking).toBe(false)
      expect(pausedDialog(wrapper).exists()).toBe(false)
    })
  })

  it('should run the mission as frames go by', async () => {
    const wrapper = await openMission()

    await wait(2100)

    expect(missionOf(wrapper).time).toBeGreaterThan(2)
    expect(missionOf(wrapper).time).toBeLessThan(3)
  })

  it('should balance the mission for the crew size in the address', async () => {
    const wrapper = await openMission('?crew=4')

    expect(missionOf(wrapper).crewSize).toBe(4)
  })

  it.each([
    [
      '?map=petrel&crew=3',
      'Petrel grotto',
    ],
    [
      '?map=harrier',
      'Harrier warren',
    ],
    [
      '',
      'Kestrel trench',
    ],
    [
      '?map=atlantis',
      'Kestrel trench',
    ],
  ])('should play the map the address names (%s), and Kestrel trench when it names none it knows', async (query, name) => {
    const wrapper = await openMission(query)

    expect(missionOf(wrapper).map.name).toBe(name)
  })

  it('should play the same map again after Play again', async () => {
    const wrapper = await openMission('?map=harrier')
    const lostMission = missionOf(wrapper)
    await loseTheBoat(wrapper)

    await button(wrapper, 'Play again').trigger('click')
    await flushPromises()
    await finishLoading(wrapper)

    expect(missionOf(wrapper)).not.toBe(lostMission)
    expect(missionOf(wrapper).map.name).toBe('Harrier warren')
  })

  it.each([
    [
      '2',
      'the pilot station',
    ],
    [
      '3',
      'the mining room',
    ],
    [
      '4',
      'maintenance',
    ],
    [
      '5',
      'damage control',
    ],
    [
      '6',
      'the engine room',
    ],
  ])('should start walking when %s is pressed, saying only that it walks to %s', async (key, room) => {
    const wrapper = await openMission()

    await press(key)

    expect(wrapper.findComponent(ControlRoom).exists()).toBe(false)
    expect(wrapper.get('.game-corridor-plate').text()).toBe(`Walking to ${room}`)
    expect(wrapper.get('.game-corridor').findAll('*')).toHaveLength(2)
    expect(wrapper.find('.game-corridor-plate .game-corridor-rule').exists()).toBe(true)
  })

  it('should say where the player is walking to in French, the room in a whole sentence', async () => {
    setLanguage('fr')
    const wrapper = await openMission()

    await press('6')

    expect(wrapper.get('.game-corridor-plate').text()).toBe('En route vers la salle machines')
  })

  it('should grow the brass rule under the walking plate as the walk goes on', async () => {
    const wrapper = await openMission()

    /** How far the rule reaches along the plate, as a share of its width */
    const reach = () => Number((wrapper.get('.game-corridor-rule').element as HTMLElement).style.getPropertyValue('--walk-progress'))

    await press('4')
    expect(reach()).toBeLessThan(0.1)

    await wait(900)
    expect(reach()).toBeGreaterThan(0.3)
    expect(reach()).toBeLessThan(0.7)
  })

  it('should show the room once the walk there is over, and walk back to the control room with 1', async () => {
    const wrapper = await openMission()

    await press('4')
    await wait(3500)
    expect(wrapper.findComponent(MaintenanceRoom).exists()).toBe(true)

    await press('1')
    expect(wrapper.get('.game-corridor-plate').text()).toBe('Walking to the control room')
    await wait(3500)
    expect(wrapper.findComponent(ControlRoom).exists()).toBe(true)
  })

  it('should show the wall of the room the crew is in, and the next room\'s as soon as the walk there starts', async () => {
    const wrapper = await openMission()

    expect(wrapper.getComponent(Bulkhead).props('room')).toBe('control')

    await press('6')
    expect(wrapper.getComponent(Bulkhead).props('room')).toBe('engine')
    await wait(3500)
    expect(wrapper.getComponent(Bulkhead).props('room')).toBe('engine')
  })

  it('should walk to a room clicked on the strip', async () => {
    const wrapper = await openMission()

    const engineButton = wrapper.findAll('button.room-strip-room').find((candidate) => candidate.text().includes('Engine room'))
    await engineButton?.trigger('click')
    await wait(3500)

    expect(wrapper.findComponent(EngineRoom).exists()).toBe(true)
  })

  it('should ignore room keys pressed with a modifier or repeated by holding the key', async () => {
    const wrapper = await openMission()

    await press('2', {
      ctrlKey: true,
    })
    await press('2', {
      altKey: true,
    })
    await press('2', {
      repeat: true,
    })

    expect(missionOf(wrapper).crew.destination).toBe('control')
    expect(wrapper.findComponent(ControlRoom).exists()).toBe(true)
  })

  it('should pause with P, stopping the clock, and resume with Escape', async () => {
    const wrapper = await openMission()
    const mission = missionOf(wrapper)

    await press('p')
    expect(pausedDialog(wrapper).exists()).toBe(true)
    expect(pausedDialog(wrapper).get('h2').text()).toBe('Paused')
    const time = mission.time
    await wait(1000)
    expect(mission.time).toBe(time)

    await press('Escape')
    expect(pausedDialog(wrapper).exists()).toBe(false)
    await wait(1000)
    expect(mission.time).toBeGreaterThan(time)
  })

  it('should not walk while paused', async () => {
    const wrapper = await openMission()

    await press('P')
    await press('2')

    expect(missionOf(wrapper).crew.destination).toBe('control')
  })

  it('should let go of a held control when it pauses', async () => {
    const wrapper = await openMission()
    const mission = missionOf(wrapper)
    mission.hold({
      kind: 'oxygen',
    })

    await press('p')

    expect(mission.holding).toBeNull()
  })

  it('should pause when a solo player goes back, staying on the mission, and resume from the dialog', async () => {
    await router.push('/')
    const wrapper = await openMission()
    const mission = missionOf(wrapper)
    mission.hold({
      kind: 'oxygen',
    })

    await goInHistory(-1)

    expect(pausedDialog(wrapper).exists()).toBe(true)
    expect(leaveDialog(wrapper).exists()).toBe(false)
    expect(router.currentRoute.value.name).toBe('play')
    expect(window.location.pathname).toBe('/play')
    expect(mission.holding).toBeNull()
    const time = mission.time
    await wait(1000)
    expect(mission.time).toBe(time)

    await button(wrapper, 'Resume').trigger('click')
    expect(pausedDialog(wrapper).exists()).toBe(false)
    await wait(1000)
    expect(mission.time).toBeGreaterThan(time)
  })

  it('should ask, not pause, when going back while loading', async () => {
    const wrapper = await openMission('', false, false)

    await startLeaving()

    expect(loadingScreen(wrapper).exists()).toBe(true)
    expect(pausedDialog(wrapper).exists()).toBe(false)
    expect(leaveDialog(wrapper).exists()).toBe(true)
  })

  it('should pause when the tab goes into the background in the built game', async () => {
    vi.stubEnv('DEV', false)
    const wrapper = await openMission()

    await hideTab()

    expect(pausedDialog(wrapper).exists()).toBe(true)
  })

  it('should not pause when the tab goes into the background on the dev server', async () => {
    vi.stubEnv('DEV', true)
    const wrapper = await openMission()

    await hideTab()
    const time = missionOf(wrapper).time
    await wait(1000)

    expect(pausedDialog(wrapper).exists()).toBe(false)
    expect(missionOf(wrapper).time).toBeGreaterThan(time)
  })

  it('should not pause a bigger crew\'s mission, by key or when the tab goes into the background', async () => {
    vi.stubEnv('DEV', false)
    const wrapper = await openMission('?crew=2')
    const mission = missionOf(wrapper)

    await press('p')
    await press('Escape')
    await hideTab()
    const time = mission.time
    await wait(1000)

    expect(pausedDialog(wrapper).exists()).toBe(false)
    expect(mission.time).toBeGreaterThan(time)
  })

  describe('sounds', () => {
    /**
     * The kinds of the events played since the spy was set.
     * @param play The spy on the sound board's play.
     */
    function playedKinds(play: MockInstance<SoundBoard['play']>): string[] {
      return play.mock.calls.map(([event]) => event.kind)
    }

    it('should play what happens in a room only while the player stands in that room', async () => {
      const play = vi.spyOn(SoundBoard.prototype, 'play')
      const wrapper = await openMission()
      const mission = missionOf(wrapper)
      mission.standIn('pilot')
      play.mockClear()

      const engineRoomEvents = (): MissionEvent[] => [
        {
          kind: 'fire',
          room: 'engine',
        },
        {
          kind: 'leak',
          room: 'engine',
        },
        {
          kind: 'reconnected',
        },
      ]
      vi.spyOn(mission, 'takeEvents').mockReturnValueOnce([
        ...engineRoomEvents(),
        {
          kind: 'ping',
        },
      ])
      await wait(50)
      expect(playedKinds(play)).toEqual([])

      mission.standIn('engine')
      vi.spyOn(mission, 'takeEvents').mockReturnValueOnce(engineRoomEvents())
      await wait(50)
      expect(playedKinds(play)).toEqual([
        'fire',
        'leak',
        'reconnected',
      ])
    })

    it('should play the sonar\'s ping in the control room, where the sonar is', async () => {
      const play = vi.spyOn(SoundBoard.prototype, 'play')
      const wrapper = await openMission()
      const mission = missionOf(wrapper)
      mission.standIn('control')
      play.mockClear()

      vi.spyOn(mission, 'takeEvents').mockReturnValueOnce([
        {
          kind: 'ping',
        },
      ])
      await wait(50)

      expect(playedKinds(play)).toEqual(['ping'])
    })

    it('should play what the whole boat feels in any room, and while walking', async () => {
      const play = vi.spyOn(SoundBoard.prototype, 'play')
      const wrapper = await openMission()
      const mission = missionOf(wrapper)
      const boatWide = (): MissionEvent[] => [
        {
          kind: 'collision',
          speed: 2,
          room: 'engine',
        },
        {
          kind: 'bump',
          speed: 0.3,
        },
        {
          kind: 'mine',
          room: 'damage',
        },
        {
          kind: 'burst',
        },
        {
          kind: 'disconnected',
        },
      ]
      mission.standIn('pilot')
      play.mockClear()
      vi.spyOn(mission, 'takeEvents').mockReturnValueOnce(boatWide())
      await wait(50)
      expect(playedKinds(play)).toEqual([
        'collision',
        'bump',
        'mine',
        'burst',
        'disconnected',
      ])

      mission.walkTo('damage')
      await wait(50)
      expect(mission.here).toBeNull()
      play.mockClear()
      vi.spyOn(mission, 'takeEvents').mockReturnValueOnce(boatWide())
      await wait(50)
      expect(playedKinds(play)).toEqual([
        'collision',
        'bump',
        'mine',
        'burst',
        'disconnected',
      ])
    })

    it('should play the player\'s own footsteps while walking, but nothing that happens in a room', async () => {
      const play = vi.spyOn(SoundBoard.prototype, 'play')
      const wrapper = await openMission()
      const mission = missionOf(wrapper)
      mission.walkTo('damage')
      await wait(50)
      expect(mission.here).toBeNull()
      play.mockClear()

      vi.spyOn(mission, 'takeEvents').mockReturnValueOnce([
        {
          kind: 'footstep',
          foot: 'left',
          member: 0,
        },
        {
          kind: 'fire',
          room: 'control',
        },
      ])
      await wait(50)

      expect(playedKinds(play)).toEqual(['footstep'])
    })
  })

  describe('depth shudder', () => {
    /**
     * Puts the boat in open water in the trench, a set depth below its limit (negative for above it).
     * @param mission The mission being played.
     * @param below Metres below the depth limit.
     */
    function sinkTo(mission: Mission, below: number): void {
      mission.body.x = 1250
      mission.body.y = mission.balance.depthLimit + below
    }

    /**
     * The room's shake strength, or null while it isn't shaking.
     * @param wrapper The mounted app.
     */
    function shakeOf(wrapper: VueWrapper): number | null {
      const room = wrapper.get('main.game-room')
      if (!room.classes().includes('is-shaking')) {
        return null
      }
      return Number((room.element as HTMLElement).style.getPropertyValue('--shake-strength'))
    }

    beforeEach(() => {
      // The shake ends on a timer, so this suite runs timers on the fake clock too
      vi.useFakeTimers({
        toFake: [
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'performance',
          'setTimeout',
          'clearTimeout',
        ],
      })
    })

    it('should shudder the room with each hull creak below the depth limit, harder the deeper', async () => {
      const creak = vi.spyOn(SoundBoard.prototype, 'creak').mockReturnValue(false)
      const wrapper = await openMission()
      const mission = missionOf(wrapper)

      sinkTo(mission, 10)
      await wait(50)
      expect(shakeOf(wrapper)).toBeNull()

      creak.mockReturnValueOnce(true)
      await wait(50)
      const shallow = shakeOf(wrapper)
      expect(shallow).toBeGreaterThan(0)

      await wait(500)
      expect(shakeOf(wrapper)).toBeNull()

      sinkTo(mission, 40)
      creak.mockReturnValueOnce(true)
      await wait(50)
      const deep = shakeOf(wrapper)
      expect(deep).toBeGreaterThan(shallow ?? 1)
      expect(deep).toBeLessThanOrEqual(1)
    })

    it('should keep a hit\'s full shake when the hull creaks below the limit in the same frame', async () => {
      const creak = vi.spyOn(SoundBoard.prototype, 'creak').mockReturnValue(false)
      const wrapper = await openMission()
      const mission = missionOf(wrapper)
      sinkTo(mission, 10)
      await wait(50)

      vi.spyOn(mission, 'takeEvents').mockReturnValueOnce([
        {
          kind: 'burst',
        },
      ])
      creak.mockReturnValueOnce(true)
      await wait(50)

      expect(shakeOf(wrapper)).toBe(1)
    })

    it('should leave the room still when the hull creaks near the limit but above it', async () => {
      vi.spyOn(SoundBoard.prototype, 'creak').mockReturnValue(true)
      const wrapper = await openMission()

      sinkTo(missionOf(wrapper), -10)
      await wait(100)

      expect(shakeOf(wrapper)).toBeNull()
    })
  })

  describe('lighting', () => {
    /**
     * The layer that lights the room strip and the room.
     * @param wrapper The mounted app.
     */
    function lightOf(wrapper: VueWrapper) {
      return wrapper.get('.game-screen > .game-room-light')
    }

    beforeEach(() => {
      // The dip ends on a timer, so this suite runs timers on the fake clock too
      vi.useFakeTimers({
        toFake: [
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'performance',
          'setTimeout',
          'clearTimeout',
        ],
      })
    })

    it('should wash the room in emergency light below the battery warning mark, and not at it', async () => {
      const wrapper = await openMission()
      const mission = missionOf(wrapper)

      mission.grid.battery = mission.balance.batteryWarning - 1
      await wait(50)
      expect(lightOf(wrapper).classes()).toContain('is-emergency')

      mission.grid.battery = mission.balance.batteryWarning
      await wait(50)
      expect(mission.grid.battery).toBeGreaterThanOrEqual(mission.balance.batteryWarning)
      expect(lightOf(wrapper).classes()).toEqual(['game-room-light'])
    })

    it('should go darker with no red light in a blackout', async () => {
      const wrapper = await openMission()
      const grid = missionOf(wrapper).grid

      grid.battery = 0
      grid.blackout = true
      await wait(50)

      expect(lightOf(wrapper).classes()).toContain('is-blackout')
      expect(lightOf(wrapper).classes()).not.toContain('is-emergency')
    })

    it('should go darker with no red light while the battery is disconnected, and light again once it is reconnected', async () => {
      const wrapper = await openMission()
      const mission = missionOf(wrapper)
      mission.grid.battery = mission.balance.batteryWarning - 1
      await wait(50)
      expect(lightOf(wrapper).classes()).not.toContain('is-blackout')

      mission.disconnectBattery()
      await wait(50)
      expect(mission.grid.blackout).toBe(false)
      expect(lightOf(wrapper).classes()).toContain('is-blackout')
      expect(lightOf(wrapper).classes()).not.toContain('is-emergency')

      mission.grid.reconnect()
      await wait(50)
      expect(lightOf(wrapper).classes()).not.toContain('is-blackout')
      expect(lightOf(wrapper).classes()).toContain('is-emergency')
    })

    it('should light the room strip and the room, and leave the dialogs out of the light', async () => {
      const wrapper = await openMission()
      missionOf(wrapper).grid.battery = 0
      await wait(50)

      const light = lightOf(wrapper)
      // Over the room and the strip before it in the page, by page order
      expect(light.element.previousElementSibling?.matches('main.game-room')).toBe(true)
      const strip = wrapper.get('.room-strip').element
      expect(strip.compareDocumentPosition(light.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(light.attributes('aria-hidden')).toBe('true')

      await press('p')
      await wait(50)
      // The dialog comes after the light in the page, so it stays above it
      expect(light.element.compareDocumentPosition(pausedDialog(wrapper).element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('should dip the lights once when the load rises past the brownout load, and not again while it stays there', async () => {
      const wrapper = await openMission()
      const mission = missionOf(wrapper)
      mission.standIn('maintenance')
      mission.oxygen.level = 50
      mission.helm.setThrust('full')
      mission.helm.actualThrust = 1
      await wait(50)
      expect(mission.grid.load).toBeLessThan(mission.balance.brownoutLoad)
      expect(lightOf(wrapper).classes()).not.toContain('is-dipping')

      mission.hold({
        kind: 'oxygen',
      })
      await wait(50)
      expect(mission.grid.load).toBeGreaterThanOrEqual(mission.balance.brownoutLoad)
      expect(mission.grid.nearOverload).toBe(true)
      expect(lightOf(wrapper).classes()).toContain('is-dipping')

      await wait(350)
      expect(mission.grid.nearOverload).toBe(true)
      expect(lightOf(wrapper).classes()).not.toContain('is-dipping')

      mission.release()
      await wait(50)
      expect(mission.grid.nearOverload).toBe(false)
      expect(lightOf(wrapper).classes()).not.toContain('is-dipping')
    })

    it('should not dip the lights for full thrust alone', async () => {
      const wrapper = await openMission()
      const mission = missionOf(wrapper)

      mission.helm.setThrust('full')
      mission.helm.actualThrust = 1
      await wait(500)

      expect(mission.grid.load).toBeGreaterThan(mission.balance.thrustDraw)
      expect(lightOf(wrapper).classes()).not.toContain('is-dipping')
    })
  })

  describe('smoke', () => {
    beforeEach(() => {
      // The mission steps on animation frames, so this suite runs them on the fake clock too
      vi.useFakeTimers({
        toFake: [
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'performance',
          'setTimeout',
          'clearTimeout',
        ],
      })
    })

    it('should fill a burning room with smoke over the room and under its blur, the room strip clear', async () => {
      const wrapper = await openMission()
      const mission = missionOf(wrapper)
      const smoke = wrapper.get('main.game-room > .room-smoke')
      expect(smoke.element.previousElementSibling?.classList.contains('game-room-view')).toBe(true)
      expect(smoke.element.nextElementSibling?.classList.contains('game-room-breath')).toBe(true)
      expect((smoke.element as HTMLElement).style.display).toBe('none')

      mission.startFire('control')
      await wait(1000)
      const thin = Number((smoke.element as HTMLElement).style.opacity)
      expect(thin).toBeGreaterThan(0)
      await wait(2000)
      const thick = Number((smoke.element as HTMLElement).style.opacity)
      expect(thick).toBeGreaterThan(thin)
      expect(thick).toBeCloseTo(mission.balance.smokeThickness * mission.fireWatch.smoke.control)
      expect(wrapper.find('header.room-strip .room-smoke').exists()).toBe(false)
    })

    it('should stop the smoke changing while paused', async () => {
      const wrapper = await openMission()
      const mission = missionOf(wrapper)
      mission.startFire('control')
      await wait(1000)

      await press('p')
      const before = mission.fireWatch.smoke.control
      await wait(2000)

      expect(mission.fireWatch.smoke.control).toBe(before)
    })
  })

  describe('low oxygen', () => {
    /**
     * The see-through layer that blurs and darkens the room short of air.
     * @param wrapper The mounted app.
     */
    function breathOf(wrapper: VueWrapper) {
      return wrapper.get('main.game-room > .game-room-breath')
    }

    /**
     * How breathless the room shows the crew to be, from its style.
     * @param wrapper The mounted app.
     */
    function breathlessnessOf(wrapper: VueWrapper): number {
      return Number((wrapper.get('main.game-room').element as HTMLElement).style.getPropertyValue('--breathlessness'))
    }

    beforeEach(() => {
      // The pulse ends on a timer, so this suite runs timers on the fake clock too
      vi.useFakeTimers({
        toFake: [
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'performance',
          'setTimeout',
          'clearTimeout',
        ],
      })
    })

    it('should leave the room sharp above the red mark and blur it below, the room strip untouched', async () => {
      const breathe = vi.spyOn(SoundBoard.prototype, 'breathe')
      const wrapper = await openMission()
      const mission = missionOf(wrapper)

      mission.oxygen.level = 40
      await wait(50)
      expect(breathlessnessOf(wrapper)).toBe(0)
      expect(breathe).toHaveBeenLastCalledWith(0)

      mission.oxygen.level = 10
      await wait(50)
      expect(breathlessnessOf(wrapper)).toBeGreaterThan(0)
      expect(breathe.mock.calls.at(-1)?.[0]).toBeGreaterThan(0)
      expect((wrapper.get('.room-strip').element as HTMLElement).style.getPropertyValue('--breathlessness')).toBe('')
    })

    it('should pulse the room on each heartbeat while the mission runs, and not while paused', async () => {
      const heartbeat = vi.spyOn(SoundBoard.prototype, 'heartbeat').mockReturnValue(false)
      const wrapper = await openMission()
      missionOf(wrapper).oxygen.level = 10
      await wait(50)
      expect(heartbeat.mock.calls.at(-1)?.[0]).toBeGreaterThan(0)
      expect(breathOf(wrapper).classes()).not.toContain('is-pulsing')

      heartbeat.mockReturnValueOnce(true)
      await wait(50)
      expect(breathOf(wrapper).classes()).toContain('is-pulsing')
      expect(wrapper.get('main.game-room').classes()).not.toContain('is-pulsing')

      await wait(1000)
      expect(breathOf(wrapper).classes()).not.toContain('is-pulsing')

      await press('p')
      heartbeat.mockClear()
      await wait(500)
      expect(heartbeat).not.toHaveBeenCalled()
    })

    it('should keep the room shaking when a heartbeat pulses during a hit', async () => {
      const heartbeat = vi.spyOn(SoundBoard.prototype, 'heartbeat').mockReturnValue(false)
      const wrapper = await openMission()
      const mission = missionOf(wrapper)
      mission.oxygen.level = 10
      await wait(50)

      vi.spyOn(mission, 'takeEvents').mockReturnValueOnce([
        {
          kind: 'burst',
        },
      ])
      heartbeat.mockReturnValueOnce(true)
      await wait(50)

      expect(wrapper.get('main.game-room').classes()).toContain('is-shaking')
      expect(breathOf(wrapper).classes()).toContain('is-pulsing')
    })

    it('should lay the low-oxygen layer last in the room, under the light', async () => {
      const wrapper = await openMission()

      const breath = breathOf(wrapper)
      // Over the room and the smoke over it
      expect(breath.element.previousElementSibling?.classList.contains('room-smoke')).toBe(true)
      expect(breath.element.nextElementSibling).toBeNull()
      expect(wrapper.get('main.game-room').element.nextElementSibling?.classList.contains('game-room-light')).toBe(true)
      expect(breath.attributes('aria-hidden')).toBe('true')
    })
  })

  it('should sound the alarm when the battery is disconnected', async () => {
    const alarm = vi.spyOn(SoundBoard.prototype, 'alarm')
    const wrapper = await openMission()
    const mission = missionOf(wrapper)
    await wait(2000)
    const sounded = alarm.mock.calls.length

    mission.disconnectBattery()
    await wait(100)

    expect(alarm.mock.calls.length).toBe(sounded + 1)
  })

  it('should keep the sound of a held job going while it gets done, and stop it while blocked or paused', async () => {
    const work = vi.spyOn(SoundBoard.prototype, 'work')
    const wrapper = await openMission()
    const mission = missionOf(wrapper)
    await press('4')
    await wait(3500)
    mission.oxygen.level = 50

    mission.hold({
      kind: 'oxygen',
    })
    await wait(100)
    expect(work).toHaveBeenLastCalledWith(['oxygen'], expect.any(Number))

    mission.disconnectBattery()
    await wait(100)
    expect(work).toHaveBeenLastCalledWith([], expect.any(Number))

    mission.grid.reconnect()
    await wait(100)
    expect(work).toHaveBeenLastCalledWith(['oxygen'], expect.any(Number))

    await press('p')
    await wait(100)
    expect(work).toHaveBeenLastCalledWith([], expect.any(Number))
  })

  it('should stop the sound of a held job when the tab goes into the background, where frames stop but sound plays on', async () => {
    const work = vi.spyOn(SoundBoard.prototype, 'work')
    const wrapper = await openMission()
    const mission = missionOf(wrapper)
    await press('4')
    await wait(3500)
    mission.oxygen.level = 50
    mission.hold({
      kind: 'oxygen',
    })
    await wait(100)
    expect(work).toHaveBeenLastCalledWith(['oxygen'], expect.any(Number))

    await hideTab()

    expect(work).toHaveBeenLastCalledWith([])
  })

  it('should tell the hydraulic pump\'s sound how full the pressure is', async () => {
    const work = vi.spyOn(SoundBoard.prototype, 'work')
    const wrapper = await openMission()
    const mission = missionOf(wrapper)
    await press('4')
    await wait(3500)
    mission.hydraulics.pressure = 40

    mission.hold({
      kind: 'hydraulics',
    })
    await wait(50)

    expect(work).toHaveBeenLastCalledWith(['hydraulics'], expect.closeTo(mission.hydraulics.pressure / 100))
  })

  it('should hand its sound board down, so the controls play their feel on it', async () => {
    const touch = vi.spyOn(SoundBoard.prototype, 'touch')
    const wrapper = await openMission()
    await press('2')
    await wait(3500)

    const telegraph = wrapper.findAllComponents(OrderTelegraph)[0]
    await telegraph?.get('[role="slider"]').trigger('keydown', {
      key: 'ArrowUp',
    })

    expect(telegraph).toBeDefined()
    expect(touch).toHaveBeenCalled()
  })

  it('should play the boat\'s running sounds while the mission runs, louder in the engine room, and stop them while paused', async () => {
    const run = vi.spyOn(SoundBoard.prototype, 'run')
    const wrapper = await openMission()
    const mission = missionOf(wrapper)
    mission.helm.thrustNotch = 'astern'
    mission.helm.actualThrust = -0.5
    await wait(50)

    expect(run).toHaveBeenLastCalledWith({
      reactor: mission.reactor.power,
      thrust: 0.5,
      speed: expect.any(Number),
      inEngineRoom: false,
    })

    await press('6')
    await wait(3500)
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({
      inEngineRoom: true,
    }))

    mission.reactor.shutdownSeconds = 10
    await wait(50)
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({
      reactor: 0,
    }))

    await press('p')
    await wait(50)
    expect(run).toHaveBeenLastCalledWith(null)
  })

  it('should stop the boat\'s running sounds when the tab goes into the background, where frames stop but sound plays on', async () => {
    const run = vi.spyOn(SoundBoard.prototype, 'run')
    await openMission()
    await wait(50)
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({
      inEngineRoom: false,
    }))

    await hideTab()

    expect(run).toHaveBeenLastCalledWith(null)
  })

  it('should leave the room strip\'s and the room\'s buttons to their own sounds, and press the dialogs\' buttons', async () => {
    const pressed = vi.spyOn(SoundBoard.prototype, 'press')
    await router.push('/')
    const wrapper = await openMission('', true)

    await wrapper.get('.room-strip button').trigger('click')
    await wrapper.get('.game-room button').trigger('click')
    expect(pressed).not.toHaveBeenCalled()

    await press('p')
    await pausedDialog(wrapper).get('button').trigger('click')
    expect(pressed).toHaveBeenCalledTimes(1)
  })

  it('should hush the app\'s sound board on leaving the mission, keeping it for the screens after', async () => {
    const hush = vi.spyOn(SoundBoard.prototype, 'hush')
    const close = vi.spyOn(SoundBoard.prototype, 'close')
    const wrapper = await openMission('', true)

    await press('Escape')
    await button(wrapper, 'Leave mission').trigger('click')
    await flushPromises()
    await button(wrapper, 'Leave').trigger('click')
    await flushPromises()

    expect(wrapper.findComponent(GameScreen).exists()).toBe(false)
    expect(hush).toHaveBeenCalledTimes(1)
    expect(close).not.toHaveBeenCalled()
  })

  it('should show the frame loop\'s readout on the dev server, its numbers filled in once a second has gone by', async () => {
    const wrapper = await openMission()
    await flushPromises()

    await wait(1100)

    const readout = wrapper.get('pre.performance-view-screen')
    expect(readout.text()).toMatch(/FPS \d+/)
    expect(readout.text()).toMatch(/Step \d+\.\d{2} ms/)
  })

  it('should open the dev drawer with ` or the corner\'s bug button on the dev server, and close it again', async () => {
    const wrapper = await openMission()

    // The drawer's code loads on first use, which takes real time
    await press('`')
    await vi.waitFor(() => {
      expect(wrapper.find('.dev-panel').exists()).toBe(true)
    })

    await button(wrapper, 'Close').trigger('click')
    expect(wrapper.find('.dev-panel').exists()).toBe(false)

    await button(wrapper, 'Dev tools').trigger('click')
    expect(wrapper.find('.dev-panel').exists()).toBe(true)
  })

  it('should show the report once the boat is lost, and no longer pause', async () => {
    const wrapper = await openMission()

    await loseTheBoat(wrapper)

    const report = wrapper.getComponent(MissionReport)
    expect(report.get('h2').text()).toBe('Boat lost')
    expect(report.text()).toContain('The hull gave way.')

    await press('p')
    expect(pausedDialog(wrapper).exists()).toBe(false)
  })

  it('should start a fresh mission in the control room on Play again', async () => {
    const wrapper = await openMission()
    await press('2')
    await wait(3500)
    const lostMission = missionOf(wrapper)
    await loseTheBoat(wrapper)

    await button(wrapper, 'Play again').trigger('click')
    await flushPromises()
    expect(loadingScreen(wrapper).exists()).toBe(true)
    await finishLoading(wrapper)

    const freshMission = missionOf(wrapper)
    expect(freshMission).not.toBe(lostMission)
    expect(freshMission.outcome).toBeNull()
    expect(wrapper.findComponent(MissionReport).exists()).toBe(false)
    expect(wrapper.findComponent(ControlRoom).exists()).toBe(true)
    expect(freshMission.time).toBeLessThan(1)
  })

  it('should go back to the start screen from the report, keeping the crew size', async () => {
    const wrapper = await openMission('?crew=3')
    await loseTheBoat(wrapper)

    await button(wrapper, 'Back to the start screen').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('home')
    expect(router.currentRoute.value.query.crew).toBe('3')
    expect(wrapper.findComponent(HomeScreen).exists()).toBe(true)
  })

  it('should ask before leaving the mission from the Paused dialog, then leave, keeping the crew size', async () => {
    const wrapper = await openMission('?crew=1', true)

    await press('Escape')
    expect(button(wrapper, 'Leave mission').classes()).toContain('is-danger')
    await button(wrapper, 'Leave mission').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('play')
    expect(pausedDialog(wrapper).exists()).toBe(false)
    expect(leaveDialog(wrapper).get('h2').text()).toBe('Leave the mission?')
    expect(leaveDialog(wrapper).findAll('button').map((candidate) => candidate.text())).toEqual([
      'Leave',
      'Stay',
    ])
    expect(document.activeElement).toBe(leaveDialog(wrapper).get('.dialog-card').element)
    expect(button(wrapper, 'Leave').classes()).toContain('is-danger')

    await button(wrapper, 'Leave').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('home')
    expect(router.currentRoute.value.query.crew).toBe('1')
    expect(wrapper.findComponent(GameScreen).exists()).toBe(false)
  })

  it('should go back to the Paused dialog on Stay, still paused, with the keyboard on its card rather than a button', async () => {
    const wrapper = await openMission('', true)
    const mission = missionOf(wrapper)

    await press('Escape')
    await button(wrapper, 'Leave mission').trigger('click')
    await flushPromises()
    await button(wrapper, 'Stay').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('play')
    expect(leaveDialog(wrapper).exists()).toBe(false)
    expect(pausedDialog(wrapper).exists()).toBe(true)
    expect(document.activeElement).toBe(pausedDialog(wrapper).get('.dialog-card').element)
    const time = mission.time
    await wait(1000)
    expect(mission.time).toBe(time)
  })

  it('should ask on going back again while paused, holding a solo mission and every key but Escape while it asks', async () => {
    const wrapper = await openMission()
    const mission = missionOf(wrapper)

    await startLeaving()
    expect(leaveDialog(wrapper).exists()).toBe(false)
    await startLeaving()

    expect(router.currentRoute.value.name).toBe('play')
    expect(leaveDialog(wrapper).exists()).toBe(true)
    expect(pausedDialog(wrapper).exists()).toBe(false)
    expect(wrapper.get('header.room-strip').attributes('inert')).toBeDefined()
    expect(wrapper.get('main.game-room').attributes('inert')).toBeDefined()
    const time = mission.time
    await press('2')
    await press('p')
    await wait(1000)
    expect(mission.time).toBe(time)
    expect(mission.crew.destination).toBe('control')
    expect(pausedDialog(wrapper).exists()).toBe(false)

    await press('Escape')

    expect(router.currentRoute.value.name).toBe('play')
    expect(leaveDialog(wrapper).exists()).toBe(false)
    expect(pausedDialog(wrapper).exists()).toBe(true)
    await wait(1000)
    expect(mission.time).toBe(time)
  })

  it('should leave once the player answers Leave to going back', async () => {
    const wrapper = await openMission()

    await startLeaving()
    await startLeaving()
    await button(wrapper, 'Leave').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('home')
    expect(wrapper.findComponent(HomeScreen).exists()).toBe(true)
  })

  it('should drop the question once the browser goes forward to the mission again, and ask afresh on the next back', async () => {
    await router.push('/')
    const wrapper = await openMission()
    await goInHistory(-1)
    expect(pausedDialog(wrapper).exists()).toBe(true)
    await goInHistory(-1)
    expect(leaveDialog(wrapper).exists()).toBe(true)

    await goInHistory(1)

    expect(leaveDialog(wrapper).exists()).toBe(false)
    expect(pausedDialog(wrapper).exists()).toBe(true)
    expect(window.location.pathname).toBe('/play')
    await goInHistory(-1)
    expect(leaveDialog(wrapper).exists()).toBe(true)
    await button(wrapper, 'Leave').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('home')
  })

  it('should ask before going to another mission\'s address, as a jump through the tab\'s history does, then open that mission', async () => {
    const wrapper = await openMission('?map=kestrel&crew=2')

    void router.push('/play?map=petrel&crew=2')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/play?map=kestrel&crew=2')
    expect(leaveDialog(wrapper).exists()).toBe(true)
    await button(wrapper, 'Leave').trigger('click')
    await flushPromises()
    await finishLoading(wrapper)

    expect(router.currentRoute.value.fullPath).toBe('/play?map=petrel&crew=2')
    expect(missionOf(wrapper).map.name).toBe('Petrel grotto')
    expect(missionOf(wrapper).time).toBeLessThan(1)
  })

  it('should keep a bigger crew\'s mission running while it asks, letting go of the held job', async () => {
    const wrapper = await openMission('?crew=2')
    const mission = missionOf(wrapper)
    mission.hold({
      kind: 'oxygen',
    })

    await startLeaving()
    expect(mission.holding).toBeNull()
    const time = mission.time
    await wait(1000)

    expect(leaveDialog(wrapper).exists()).toBe(true)
    expect(mission.time).toBeGreaterThan(time)
  })

  it('should stay, showing only the report, when the mission ends while it asks', async () => {
    const wrapper = await openMission('?crew=2')

    await startLeaving()
    await loseTheBoat(wrapper)

    expect(router.currentRoute.value.name).toBe('play')
    expect(leaveDialog(wrapper).exists()).toBe(false)
    expect(wrapper.findComponent(MissionReport).exists()).toBe(true)
  })

  it('should have the browser check before the tab is closed during a mission in the built game, and not once it is over', async () => {
    vi.stubEnv('DEV', false)
    const wrapper = await openMission()
    expect(closeTab()).toBe(true)

    await loseTheBoat(wrapper)

    expect(closeTab()).toBe(false)
  })

  it('should let the tab close or reload at once on the dev server', async () => {
    vi.stubEnv('DEV', true)
    await openMission()

    expect(closeTab()).toBe(false)
  })

  it('should stop its frames and stop listening for keys once it is gone', async () => {
    const wrapper = await openMission()
    const mission = missionOf(wrapper)

    wrapper.unmount()
    mounted = null
    await press('2')
    await wait(1000)

    expect(vi.getTimerCount()).toBe(0)
    expect(mission.crew.destination).toBe('control')
    expect(mission.time).toBe(0)
  })

  it('should put the strip and the room out of reach while the Paused dialog is open', async () => {
    const wrapper = await openMission()

    await press('p')
    expect(wrapper.get('header.room-strip').attributes('inert')).toBeDefined()
    expect(wrapper.get('main.game-room').attributes('inert')).toBeDefined()

    await press('p')
    expect(wrapper.get('header.room-strip').attributes('inert')).toBeUndefined()
    expect(wrapper.get('main.game-room').attributes('inert')).toBeUndefined()
  })

  it('should put the strip and the room out of reach once the report shows', async () => {
    const wrapper = await openMission()

    missionOf(wrapper).oxygen.level = 0
    await wait(100)

    expect(wrapper.findComponent(MissionReport).exists()).toBe(true)
    expect(wrapper.get('header.room-strip').attributes('inert')).toBeDefined()
    expect(wrapper.get('main.game-room').attributes('inert')).toBeDefined()
  })

  it('should close the Paused dialog when the mission ends while paused, leaving the report alone', async () => {
    const wrapper = await openMission()

    await press('p')
    missionOf(wrapper).end({
      kind: 'lost',
      cause: 'hull',
    })
    await flushPromises()

    expect(wrapper.findComponent(MissionReport).exists()).toBe(true)
    expect(wrapper.find('#game-paused-title').exists()).toBe(false)
    expect(wrapper.findAll('[role="dialog"]')).toHaveLength(1)
  })

  describe('crew play', () => {
    let guestLink: CrewLink | null = null // a crewmate's link run by the test, disposed after each test

    beforeEach(() => {
      vi.useRealTimers()
      vi.useFakeTimers({
        toFake: [
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'performance',
          'setTimeout',
          'clearTimeout',
          'setInterval',
          'clearInterval',
        ],
      })
    })

    afterEach(() => {
      guestLink?.dispose()
      guestLink = null
    })

    /**
     * Opens a crew's address in the whole app, as the browser of a user id signed in to the shared database.
     * @param database The shared database.
     * @param uid The browser's user id.
     * @param code The crew's code.
     */
    async function openCrew(database: MemoryDatabase, uid: string, code: string): Promise<VueWrapper> {
      await router.push(`/crew/${code}`)
      const wrapper = mount(App, {
        global: {
          plugins: [router],
          provide: {
            [CREW_DATABASE]: () => Promise.resolve(database.client(uid)),
          },
        },
      })
      mounted = wrapper
      await flushPromises()
      return wrapper
    }

    /**
     * The crew's lobby, which may not be showing.
     * @param wrapper The mounted app.
     */
    function lobbyScreen(wrapper: VueWrapper) {
      return wrapper.find('.crew-lobby')
    }

    /**
     * Runs frames on the fake clock until something holds.
     * @param holds What to wait for.
     */
    async function runUntil(holds: () => boolean | Promise<boolean>): Promise<void> {
      for (let i = 0; i < 1000; i++) {
        if (await holds()) {
          return
        }
        vi.advanceTimersByTime(16)
        await flushPromises()
      }
      throw new Error('What the test waits for never happened')
    }

    /**
     * Makes a crew of two on the Kestrel trench, hosted by the host's browser.
     * @param database The shared database.
     */
    async function crewOfTwo(database: MemoryDatabase): Promise<{code: string,
      host: CrewLobby,
      guest: CrewLobby}> {
      const host = new CrewLobby(database.client('host'))
      const guest = new CrewLobby(database.client('guest'))
      const code = await host.create({
        name: 'Sam',
        map: 'kestrel',
        crewSize: 2,
      })
      return {
        code: code,
        host: host,
        guest: guest,
      }
    }

    it('should leave a mission of one\'s own for a crew\'s address once the player answers Leave, and open the crew\'s lobby', async () => {
      const database = new MemoryDatabase()
      const crew = await crewOfTwo(database)
      await router.push('/play?crew=2')
      const wrapper = mount(App, {
        global: {
          plugins: [router],
          provide: {
            [CREW_DATABASE]: () => Promise.resolve(database.client('guest')),
          },
        },
      })
      mounted = wrapper
      await flushPromises()
      await finishLoading(wrapper)

      void router.push(`/crew/${crew.code}`)
      await flushPromises()
      expect(leaveDialog(wrapper).exists()).toBe(true)
      await button(wrapper, 'Leave').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.name).toBe('crew')
      expect(lobbyScreen(wrapper).exists()).toBe(true)
      expect(lobbyScreen(wrapper).get('.crew-lobby-code-value').text()).toBe(crew.code)
    })

    it('should build a crewmate\'s mission with the host\'s tweaks', async () => {
      const database = new MemoryDatabase()
      const host = new CrewLobby(database.client('host'))
      const code = await host.create({
        name: 'Sam',
        map: 'kestrel',
        crewSize: 2,
        tweaks: {
          difficulty: 100,
          fuel: 150,
          battery: 100,
          hold: 200,
        },
      })
      host.watch(code, () => {})

      const wrapper = await openCrew(database, 'guest', code)
      await runUntil(async () => await database.client('guest').get(host.path(code, 'seats/guest/ready')) === true)

      const mission = missionOf(wrapper)
      expect(mission.reactor.fuel).toBe(150)
      expect(mission.balance.cargoCapacity).toBe(120)
      expect(mission.balance.oxygenDrainPerSecond).toBeCloseTo(new Mission({
        layout: KESTREL_TRENCH,
        crewSize: 2,
        seed: 1,
      }).balance.oxygenDrainPerSecond * 2)
    })

    it('should show the lobby until every seat is ready, then start the mission on every computer as the crew sets off', async () => {
      const database = new MemoryDatabase()
      const crew = await crewOfTwo(database)
      crew.host.watch(crew.code, () => {})

      const wrapper = await openCrew(database, 'guest', crew.code)
      expect(lobbyScreen(wrapper).exists()).toBe(true)
      expect(loadingScreen(wrapper).exists()).toBe(false)

      // The guest's computer paints the rooms, then says it is ready; the host's isn't yet, so the lobby stays
      await runUntil(async () => await database.client('guest').get(crew.guest.path(crew.code, 'seats/guest/ready')) === true)
      expect(lobbyScreen(wrapper).get('.crew-lobby-status').text()).toBe('All aboard, getting the boat ready')
      vi.advanceTimersByTime(3000)
      await flushPromises()
      expect(lobbyScreen(wrapper).exists()).toBe(true)

      await crew.host.setReady(crew.code, true)
      expect(await crew.host.start(crew.code)).toBe(true)
      await flushPromises()
      expect(lobbyScreen(wrapper).get('.crew-lobby-status').text()).toBe('Starting')

      await runUntil(() => !lobbyScreen(wrapper).exists())
      const mission = missionOf(wrapper)
      expect(mission.localMember).toBe(1)
      expect(mission.crewMembers).toHaveLength(2)
      expect(mission.authority).toBe(false)
      expect(wrapper.findComponent(ControlRoom).exists()).toBe(true)
    })

    /**
     * Opens a crew of two on the host's computer in the whole app, with the crewmate's computer run by the test, and
     * waits for the crew to set off.
     * @param database The shared database.
     */
    async function hostWithCrewmate(database: MemoryDatabase): Promise<{wrapper: VueWrapper,
      hostMission: Mission,
      guestMission: Mission}> {
      const crew = await crewOfTwo(database)
      await crew.guest.join(crew.code, 'Ana')
      crew.guest.watch(crew.code, () => {})
      await crew.guest.setReady(crew.code, true)
      const wrapper = await openCrew(database, 'host', crew.code)
      await runUntil(() => !lobbyScreen(wrapper).exists())
      const match = CrewLobby.parseMatch(crew.code, await database.client('guest').get(crew.guest.path(crew.code)))
      if (match === null) {
        throw new Error('The crew should exist')
      }
      const guestMission = new Mission({
        layout: KESTREL_TRENCH,
        crewSize: 2,
        seed: match.seed,
        crewMembers: 2,
        localMember: 1,
        authority: false,
      })
      guestLink = new CrewLink({
        database: database.client('guest'),
        path: crew.guest.path(crew.code),
        mission: guestMission,
        host: match.host,
        seats: match.seats,
      })
      guestLink.start()
      return {
        wrapper: wrapper,
        hostMission: missionOf(wrapper),
        guestMission: guestMission,
      }
    }

    it('should set off from the host\'s computer once the crew is all in and ready, and take a crewmate\'s lever into the host\'s mission', async () => {
      const database = new MemoryDatabase()
      const crew = await hostWithCrewmate(database)
      expect(crew.hostMission.authority).toBe(true)
      expect(crew.hostMission.localMember).toBe(0)

      crew.guestMission.standIn('pilot')
      crew.guestMission.setThrust('ahead')

      await runUntil(() => crew.hostMission.helm.thrustNotch === 'ahead')
      expect(crew.hostMission.touches.thrust?.member).toBe(1)
    })

    it('should play a crewmate\'s job only while the player stands in the crewmate\'s room', async () => {
      const work = vi.spyOn(SoundBoard.prototype, 'work')
      const database = new MemoryDatabase()
      const crew = await hostWithCrewmate(database)
      crew.hostMission.oxygen.level = 50

      crew.guestMission.standIn('maintenance')
      crew.guestMission.hold({
        kind: 'oxygen',
      })
      await runUntil(() => crew.hostMission.workingAt(1) !== null)
      await wait(50)
      expect(work).toHaveBeenLastCalledWith([], expect.any(Number))

      crew.hostMission.standIn('maintenance')
      await wait(50)
      expect(work).toHaveBeenLastCalledWith(['oxygen'], expect.any(Number))
    })

    it('should play a crewmate\'s vent only while the player stands in the engine room with them', async () => {
      const play = vi.spyOn(SoundBoard.prototype, 'play')
      const database = new MemoryDatabase()
      const crew = await hostWithCrewmate(database)
      crew.guestMission.standIn('engine')

      /**
       * Lets the crewmate vent steam, and waits for the host's mission to let it out.
       */
      async function ventOnce(): Promise<void> {
        crew.hostMission.reactor.pressure = 50
        crew.guestMission.turnVentValve(Math.PI)
        await runUntil(() => crew.hostMission.reactor.pressure < 50)
        await wait(50)
      }

      play.mockClear()
      await ventOnce()
      expect(play.mock.calls.map(([event]) => event.kind)).not.toContain('vented')

      crew.hostMission.standIn('engine')
      await ventOnce()
      expect(play.mock.calls.map(([event]) => event.kind)).toContain('vented')
    })

    it('should play a crewmate\'s turn of the empty vent valve only while the player stands in the engine room with them', async () => {
      const play = vi.spyOn(SoundBoard.prototype, 'play')
      const database = new MemoryDatabase()
      const crew = await hostWithCrewmate(database)
      crew.guestMission.standIn('engine')

      /**
       * Lets the crewmate turn the valve with no steam left, and waits for the host's mission to take the turn.
       */
      async function turnDry(): Promise<void> {
        crew.hostMission.reactor.pressure = 0
        crew.guestMission.reactor.pressure = 0
        const before = crew.hostMission.touches.ventValve?.time
        crew.guestMission.turnVentValve(Math.PI)
        await runUntil(() => crew.hostMission.touches.ventValve !== undefined && crew.hostMission.touches.ventValve.time !== before)
        await wait(50)
      }

      play.mockClear()
      await turnDry()
      expect(play.mock.calls.map(([event]) => event.kind)).not.toContain('turnedDry')

      crew.hostMission.standIn('engine')
      await turnDry()
      expect(play.mock.calls.map(([event]) => event.kind)).toContain('turnedDry')
    })

    it.each([
      [
        'the host of a crew on its mission',
        'host',
        'playing',
      ],
      [
        'the host of a crew that finished',
        'host',
        'ended',
      ],
      [
        'a crewmate of a crew that finished',
        'guest',
        'ended',
      ],
    ] as const)('should send %s home rather than start the crew\'s mission again', async (_, uid, status) => {
      const database = new MemoryDatabase()
      const crew = await crewOfTwo(database)
      await crew.guest.join(crew.code, 'Ana')
      await crew.host.setReady(crew.code, true)
      await crew.guest.setReady(crew.code, true)
      expect(await crew.host.start(crew.code)).toBe(true)
      await database.client('host').update(crew.host.path(crew.code), {
        status: status,
      })

      const wrapper = await openCrew(database, uid, crew.code)
      await flushPromises()

      expect(wrapper.findComponent(HomeScreen).exists()).toBe(true)
      expect(wrapper.get('.join-panel [role="alert"]').text()).toBe('That crew has already set off')
      expect(await database.client('host').get(crew.host.path(crew.code, 'status'))).toBe(status)
    })

    it('should drop the crew\'s sounds that came while a crewmate\'s tab was hidden, rather than play them all at once on its return', async () => {
      const play = vi.spyOn(SoundBoard.prototype, 'play')
      const database = new MemoryDatabase()
      const crew = await crewOfTwo(database)
      const wrapper = await openCrew(database, 'guest', crew.code)
      await runUntil(async () => await database.client('guest').get(crew.guest.path(crew.code, 'seats/guest/ready')) === true)
      await crew.host.setReady(crew.code, true)
      await crew.host.start(crew.code)
      await runUntil(() => !lobbyScreen(wrapper).exists())
      const match = await crew.host.find(crew.code)
      if (match === null) {
        throw new Error('The crew should exist')
      }
      // The host's computer, run by the test
      const hostMission = new Mission({
        layout: KESTREL_TRENCH,
        crewSize: 2,
        seed: match.seed,
        crewMembers: 2,
        localMember: 0,
      })
      guestLink = new CrewLink({
        database: database.client('host'),
        path: crew.host.path(crew.code),
        mission: hostMission,
        host: match.host,
        seats: match.seats,
      })
      guestLink.start()

      // A hidden tab gets no animation frames: they wait until it shows again
      const waiting: FrameRequestCallback[] = []
      const frames = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
        waiting.push(callback)
        return 0
      })
      Object.defineProperty(document, 'hidden', {
        value: true,
        configurable: true,
      })
      document.dispatchEvent(new Event('visibilitychange'))
      for (let i = 0; i < 20; i++) {
        hostMission.ping()
        hostMission.step(Mission.STEP_SECONDS)
        guestLink.takeEvents()
        vi.advanceTimersByTime(250)
        await flushPromises()
      }
      play.mockClear()

      Reflect.deleteProperty(document, 'hidden')
      document.dispatchEvent(new Event('visibilitychange'))
      frames.mockRestore()
      for (const callback of waiting) {
        callback(performance.now())
      }
      await flushPromises()

      expect(play.mock.calls.filter(([event]) => event.kind === 'ping')).toEqual([])
    })

    it('should take its seat again, ready, after its connection dropped in the lobby and took the seat away', async () => {
      const database = new MemoryDatabase()
      const crew = await crewOfTwo(database)
      const wrapper = await openCrew(database, 'guest', crew.code)
      const guestSeat = crew.guest.path(crew.code, 'seats/guest')
      await runUntil(async () => await database.client('guest').get(`${guestSeat}/ready`) === true)

      database.disconnect('guest')
      expect(await database.client('host').get(guestSeat)).toBeNull()
      await runUntil(async () => await database.client('host').get(`${guestSeat}/ready`) === true)

      expect(await database.client('host').get(`${guestSeat}/member`)).toBe(1)
      expect(lobbyScreen(wrapper).findAll('.crew-lobby-name').map((plate) => plate.text())).toEqual([
        'Sam',
        'Ada (you)',
      ])
      await crew.host.setReady(crew.code, true)
      expect(await crew.host.start(crew.code)).toBe(true)
      await runUntil(() => !lobbyScreen(wrapper).exists())
      expect(missionOf(wrapper).localMember).toBe(1)
    })

    it('should take its seat again after a second drop that came while it was still taking it back', async () => {
      const database = new MemoryDatabase()
      const crew = await crewOfTwo(database)
      const wrapper = await openCrew(database, 'guest', crew.code)
      const guestSeat = crew.guest.path(crew.code, 'seats/guest')
      await runUntil(async () => await database.client('guest').get(`${guestSeat}/ready`) === true)
      // The connection drops again just as the seat, taken back, is said to be ready
      let drops = 0
      vi.spyOn(CrewLobby.prototype, 'setReady').mockImplementation(async (code, ready) => {
        if (drops === 0) {
          drops++
          database.disconnect('guest')
        }
        // What setReady writes
        await database.client('guest').set(crew.guest.path(code, 'seats/guest/ready'), ready)
      })

      database.disconnect('guest')
      await runUntil(async () => drops === 1 && await database.client('host').get(`${guestSeat}/member`) === 1)

      expect(await database.client('host').get(`${guestSeat}/ready`)).toBe(true)
      expect(wrapper.findComponent(HomeScreen).exists()).toBe(false)
    })

    it('should leave no seat behind when the screen goes while it takes its seat back', async () => {
      const database = new MemoryDatabase()
      const crew = await crewOfTwo(database)
      const wrapper = await openCrew(database, 'guest', crew.code)
      const guestSeat = crew.guest.path(crew.code, 'seats/guest')
      await runUntil(async () => await database.client('guest').get(`${guestSeat}/ready`) === true)

      database.disconnect('guest')
      wrapper.unmount()
      mounted = null
      await flushPromises()
      await flushPromises()

      expect(await database.client('host').get(guestSeat)).toBeNull()
    })

    it('should not say it is ready for a mission it is still painting, after its seat came back as another crew member', async () => {
      const database = new MemoryDatabase()
      const host = new CrewLobby(database.client('host'))
      const code = await host.create({
        name: 'Sam',
        map: 'kestrel',
        crewSize: 3,
      })
      const guestSeat = host.path(code, 'seats/guest')
      // The first ready is written at once, as Firebase sends it, but its answer comes only later
      let answerFirst: () => void = () => {}
      let readies = 0
      vi.spyOn(CrewLobby.prototype, 'setReady').mockImplementation(async (crewCode, ready) => {
        readies++
        await database.client('guest').set(host.path(crewCode, 'seats/guest/ready'), ready)
        if (readies === 1) {
          await new Promise<void>((resolve) => {
            answerFirst = resolve
          })
        }
      })
      const wrapper = await openCrew(database, 'guest', code)
      await runUntil(() => readies === 1)

      // The seat goes and another player takes its crew member; this computer gets the next one and paints afresh
      await database.client('other').update(host.path(code, 'seats'), {
        guest: null,
        other: {
          name: 'Lea',
          member: 1,
          ready: false,
          online: true,
        },
      })
      await runUntil(async () => await database.client('host').get(`${guestSeat}/member`) === 2)
      expect(missionOf(wrapper).localMember).toBe(2)
      answerFirst()
      await flushPromises()

      // A second drop while it paints: the seat comes back, but not ready
      database.disconnect('guest')
      await runUntil(async () => await database.client('host').get(`${guestSeat}/member`) === 2)
      await flushPromises()
      expect(readies).toBe(1)
      expect(await database.client('host').get(`${guestSeat}/ready`)).toBe(false)
    })

    it('should go home with the reason when its seat, lost to a dropped connection, was taken meanwhile', async () => {
      const database = new MemoryDatabase()
      const crew = await crewOfTwo(database)
      const wrapper = await openCrew(database, 'guest', crew.code)
      await runUntil(() => lobbyScreen(wrapper).find('.crew-lobby-seat').exists())

      // The seat goes and someone else takes it, in one write, as when they get there before this computer can
      await database.client('other').update(crew.guest.path(crew.code, 'seats'), {
        guest: null,
        other: {
          name: 'Lea',
          member: 1,
          ready: false,
          online: true,
        },
      })
      await runUntil(() => wrapper.findComponent(HomeScreen).exists())

      expect(wrapper.get('.join-panel [role="alert"]').text()).toBe('That crew is full')
    })

    it('should send a player whose join is turned down home, with the reason', async () => {
      const wrapper = await openCrew(new MemoryDatabase(), 'guest', 'HF7M')
      await flushPromises()

      expect(wrapper.findComponent(HomeScreen).exists()).toBe(true)
      expect(wrapper.get('.join-panel [role="alert"]').text()).toBe('No crew with that code')
    })

    it('should send a player whose join is turned down home, with the reason in Spanish', async () => {
      setLanguage('es')
      const wrapper = await openCrew(new MemoryDatabase(), 'guest', 'HF7M')
      await flushPromises()

      expect(wrapper.findComponent(HomeScreen).exists()).toBe(true)
      expect(wrapper.get('.join-panel [role="alert"]').text()).toBe('Ninguna tripulación tiene ese código')
    })

    it('should leave the lobby at once, asking nothing, and give up the seat', async () => {
      const database = new MemoryDatabase()
      const crew = await crewOfTwo(database)
      const wrapper = await openCrew(database, 'guest', crew.code)
      await runUntil(() => lobbyScreen(wrapper).find('.crew-lobby-leave').exists())

      await lobbyScreen(wrapper).get('.crew-lobby-leave').trigger('click')
      await flushPromises()

      expect(wrapper.findComponent(HomeScreen).exists()).toBe(true)
      expect(wrapper.find('#game-leave-title').exists()).toBe(false)
      expect(await database.client('host').get(crew.host.path(crew.code, 'seats/guest'))).toBeNull()
    })

    it('should end the crew\'s mission with a report that only leads home', async () => {
      const database = new MemoryDatabase()
      const crew = await crewOfTwo(database)
      await crew.guest.join(crew.code, 'Ana')
      crew.guest.watch(crew.code, () => {})
      await crew.guest.setReady(crew.code, true)
      const wrapper = await openCrew(database, 'host', crew.code)
      await runUntil(() => !lobbyScreen(wrapper).exists())

      missionOf(wrapper).end({
        kind: 'lost',
        cause: 'hull',
      })
      await flushPromises()

      const report = wrapper.getComponent(MissionReport)
      expect(report.findAll('button').map((button) => button.text())).toEqual(['Back to the start screen'])
    })
  })
})
