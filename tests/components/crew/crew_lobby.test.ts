import {describe, it, expect, vi, afterEach} from 'vitest'
import {flushPromises, mount, type VueWrapper} from '@vue/test-utils'
import {SoundBoard} from '@/audio/sound_board'
import {SOUND_BOARD} from '@/audio/sound_board_key'
import CrewLobby from '@/components/crew/crew_lobby.vue'
import {STANDARD_TWEAKS} from '@/game/mission_tweaks'
import {DEFAULT_LANGUAGE, setLanguage} from '@/language/language'
import type {CrewMatch, CrewSeat, CrewStatus} from '@/net/crew_lobby'

/**
 * A seat in a crew.
 * @param name Who sits there.
 * @param member Their crew member.
 * @param ready Whether their computer has the boat ready.
 */
function seat(name: string, member: number, ready: boolean): CrewSeat {
  return {
    name: name,
    member: member,
    ready: ready,
    online: true,
  }
}

/**
 * A crew on the Kestrel trench, hosted by Sam.
 * @param crewSize How many seats.
 * @param seats The seats taken, by user id.
 * @param status Where the crew is.
 */
function crew(crewSize: number, seats: Record<string, CrewSeat>, status: CrewStatus = 'lobby'): CrewMatch {
  return {
    code: 'HF7M',
    host: 'sam',
    hostName: 'Sam',
    map: 'kestrel',
    crewSize: crewSize,
    tweaks: {
      ...STANDARD_TWEAKS,
    },
    seed: 1,
    status: status,
    createdAt: 0,
    seats: seats,
  }
}

/**
 * Mounts the lobby as Sam's browser sees it.
 * @param match The crew, or null while joining.
 */
function mountLobby(match: CrewMatch | null): VueWrapper {
  return mount(CrewLobby, {
    props: {
      code: 'HF7M',
      match: match,
      uid: 'sam',
    },
  })
}

/**
 * Mounts the lobby as Sam's browser sees it, with a sound board whose signals are recorded.
 * @param match The crew, or null while joining.
 */
function mountLobbyWithSound(match: CrewMatch | null) {
  const sound = new SoundBoard()
  const signal = vi.spyOn(sound, 'signal')
  const wrapper = mount(CrewLobby, {
    props: {
      code: 'HF7M',
      match: match,
      uid: 'sam',
    },
    global: {
      provide: {
        [SOUND_BOARD as symbol]: sound,
      },
    },
  })
  return {
    wrapper: wrapper,
    signal: signal,
  }
}

/**
 * What each seat's lamp reads out, in crew member order.
 * @param wrapper The mounted lobby.
 */
function lamps(wrapper: VueWrapper): string[] {
  return wrapper.findAll('.crew-lobby-seat [role="img"]').map((lamp) => lamp.attributes('aria-label') ?? '')
}

describe('CrewLobby', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    setLanguage(DEFAULT_LANGUAGE)
  })

  it('should show the map\'s chart and the code alone, read out as a button that copies it', () => {
    const wrapper = mountLobby(crew(3, {
      sam: seat('Sam', 0, false),
    }))

    expect(wrapper.find('.crew-lobby-chart').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('crew of 3')
    const code = wrapper.get('.crew-lobby-code')
    expect(code.element.tagName).toBe('BUTTON')
    expect(code.text()).toBe('HF7M')
    expect(code.attributes('aria-label')).toBe('Copy code HF7M')
    expect(wrapper.findAll('button').map((button) => button.text())).not.toContain('Copy')
  })

  it('should say nothing of the host\'s tweaks', () => {
    const match = crew(2, {
      sam: seat('Sam', 0, false),
    })
    match.tweaks.difficulty = 50
    match.tweaks.fuel = 150
    const wrapper = mountLobby(match)

    expect(wrapper.text()).not.toMatch(/difficulty|fuel|\+50|150%/i)
  })

  it('should give each seat a lamp: dark while empty, flashing while its computer gets the boat ready, lit once ready', () => {
    const wrapper = mountLobby(crew(3, {
      sam: seat('Sam', 0, false),
      ana: seat('Ana', 1, true),
    }))

    expect(lamps(wrapper)).toEqual([
      'Sam (you), getting the boat ready',
      'Ana, ready',
      'Empty seat, empty',
    ])
    const states = wrapper.findAll('.crew-lobby-seat .indicator-lamp').map((lamp) => lamp.classes().find((name) => name.startsWith('is-')))
    expect(states).toEqual([
      'is-blink',
      'is-on',
      'is-off',
    ])
    expect(wrapper.findAll('.crew-lobby-name').map((plate) => plate.text())).toEqual([
      'Sam (you)',
      'Ana',
      'Empty seat',
    ])
  })

  it('should name the seats and read their lamps in Spanish', () => {
    setLanguage('es')
    const wrapper = mountLobby(crew(2, {
      sam: seat('Sam', 0, false),
    }))

    expect(wrapper.findAll('.crew-lobby-name').map((plate) => plate.text())).toEqual([
      'Sam (tú)',
      'Puesto libre',
    ])
    expect(lamps(wrapper)).toEqual([
      'Sam (tú), preparando el submarino',
      'Puesto libre, libre',
    ])
    expect(wrapper.get('.crew-lobby-code').attributes('aria-label')).toBe('Copiar código HF7M')
    expect(wrapper.get('.crew-lobby-leave').text()).toBe('Salir')
  })

  it('should put each player in the seat of their crew member, whatever order they joined in', () => {
    const wrapper = mountLobby(crew(3, {
      lea: seat('Lea', 2, false),
      sam: seat('Sam', 0, false),
    }))

    expect(wrapper.findAll('.crew-lobby-name').map((plate) => plate.text())).toEqual([
      'Sam (you)',
      'Empty seat',
      'Lea',
    ])
  })

  it.each([
    [
      '',
      crew(3, {
        sam: seat('Sam', 0, true),
      }),
    ],
    [
      '',
      crew(2, {
        sam: seat('Sam', 0, false),
      }),
    ],
    [
      'All aboard, getting the boat ready',
      crew(2, {
        sam: seat('Sam', 0, true),
        ana: seat('Ana', 1, false),
      }),
    ],
    [
      'Starting',
      crew(2, {
        sam: seat('Sam', 0, true),
        ana: seat('Ana', 1, true),
      }, 'playing'),
    ],
  ])('should read "%s" while the crew is so', (line, match) => {
    const wrapper = mountLobby(match)

    expect(wrapper.get('.crew-lobby-status').text()).toBe(line)
    expect(wrapper.get('.crew-lobby-status').classes('is-starting')).toBe(line === 'Starting')
  })

  describe('signals', () => {
    it('should signal a crewmate coming aboard, a seat getting ready and the crew setting off, once each', async () => {
      const {
        wrapper,
        signal,
      } = mountLobbyWithSound(crew(2, {
        sam: seat('Sam', 0, false),
      }))

      await wrapper.setProps({
        match: crew(2, {
          sam: seat('Sam', 0, false),
          ana: seat('Ana', 1, false),
        }),
      })
      await wrapper.setProps({
        match: crew(2, {
          sam: seat('Sam', 0, false),
          ana: seat('Ana', 1, true),
        }),
      })
      await wrapper.setProps({
        match: crew(2, {
          sam: seat('Sam', 0, true),
          ana: seat('Ana', 1, true),
        }),
      })
      await wrapper.setProps({
        match: crew(2, {
          sam: seat('Sam', 0, true),
          ana: seat('Ana', 1, true),
        }, 'playing'),
      })

      expect(signal.mock.calls.map(([kind]) => kind)).toEqual([
        'aboard',
        'ready',
        'ready',
        'start',
      ])
    })

    it('should signal nothing for the crew as first found, nor for the player\'s own seat coming aboard', async () => {
      const {
        wrapper,
        signal,
      } = mountLobbyWithSound(null)

      await wrapper.setProps({
        match: crew(3, {
          sam: seat('Sam', 0, false),
          ana: seat('Ana', 1, true),
        }),
      })
      await wrapper.setProps({
        match: crew(3, {
          ana: seat('Ana', 1, true),
        }),
      })
      await wrapper.setProps({
        match: crew(3, {
          sam: seat('Sam', 0, false),
          ana: seat('Ana', 1, true),
        }),
      })

      expect(signal).not.toHaveBeenCalled()
    })
  })

  it('should sweep for the crew beside its code, saying it is joining, until the crew is known', () => {
    const wrapper = mountLobby(null)

    expect(wrapper.find('.screen-title').exists()).toBe(false)
    expect(wrapper.find('.crew-search-scope').exists()).toBe(true)
    expect(wrapper.get('.crew-lobby-code').text()).toBe('HF7M')
    expect(wrapper.get('.crew-lobby-status').text()).toBe('Joining crew')
    expect(wrapper.find('.crew-lobby-chart').exists()).toBe(false)
    expect(wrapper.find('.crew-lobby-seat').exists()).toBe(false)
  })

  it('should put the chart and the seats in the sweep\'s place once the crew is known', async () => {
    const wrapper = mountLobby(null)

    await wrapper.setProps({
      match: crew(2, {
        sam: seat('Sam', 0, false),
      }),
    })

    expect(wrapper.find('.crew-search-scope').exists()).toBe(false)
    expect(wrapper.find('.screen-title').exists()).toBe(false)
    expect(wrapper.find('.crew-lobby-chart').exists()).toBe(true)
    expect(wrapper.findAll('.crew-lobby-seat')).toHaveLength(2)
    expect(wrapper.get('.crew-lobby-code').text()).toBe('HF7M')
    expect(wrapper.get('.crew-lobby-status').text()).toBe('')
  })

  it('should copy the crew\'s code when it is tapped, and say so on the status line for a moment', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', {
      clipboard: {
        writeText: writeText,
      },
    })
    const wrapper = mountLobby(crew(2, {
      sam: seat('Sam', 0, false),
    }))

    await wrapper.get('.crew-lobby-code').trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith('HF7M')
    expect(wrapper.get('.crew-lobby-status').text()).toBe('Code copied')
    await vi.advanceTimersByTimeAsync(1500)
    expect(wrapper.get('.crew-lobby-status').text()).toBe('')
  })

  it('should copy the crew\'s code while joining too, saying so for a moment before it says it is joining again', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', {
      clipboard: {
        writeText: writeText,
      },
    })
    const wrapper = mountLobby(null)

    await wrapper.get('.crew-lobby-code').trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith('HF7M')
    expect(wrapper.get('.crew-lobby-status').text()).toBe('Code copied')
    await vi.advanceTimersByTimeAsync(1500)
    expect(wrapper.get('.crew-lobby-status').text()).toBe('Joining crew')
  })

  it('should say nothing was copied when the browser refuses the clipboard', async () => {
    vi.stubGlobal('navigator', {
      clipboard: {
        writeText: () => Promise.reject(new Error('denied')),
      },
    })
    const wrapper = mountLobby(crew(2, {
      sam: seat('Sam', 0, false),
    }))

    await wrapper.get('.crew-lobby-code').trigger('click')
    await flushPromises()

    expect(wrapper.get('.crew-lobby-status').text()).toBe('')
  })

  it('should ask to leave when Leave is pressed, asking nothing more', async () => {
    const wrapper = mountLobby(crew(2, {
      sam: seat('Sam', 0, false),
    }))

    await wrapper.get('.crew-lobby-leave').trigger('click')

    expect(wrapper.emitted('leave')).toHaveLength(1)
    expect(wrapper.find('[role="dialog"] [role="dialog"]').exists()).toBe(false)
  })
})
