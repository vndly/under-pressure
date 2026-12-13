import {describe, it, expect, beforeEach, afterEach, vi} from 'vitest'
import {flushPromises, mount, type VueWrapper} from '@vue/test-utils'
import LoadingScreen from '@/components/hud/loading_screen.vue'
import {ROOMS_BOW_TO_STERN, type RoomId} from '@/game/catalog'

/**
 * How lit each block of the bar is, from 0 to 1, left to right.
 * @param wrapper The mounted loading screen.
 */
function blockLevels(wrapper: VueWrapper): number[] {
  return wrapper.findAll('.loading-screen-block').map((block) => Number(/--level:\s*([\d.e-]+)/.exec(block.attributes('style') ?? '')?.[1] ?? Number.NaN))
}

/**
 * Lets frames go on the fake clock.
 * @param count How many frames.
 */
async function frames(count: number): Promise<void> {
  for (let i = 0; i < count; i++) {
    vi.advanceTimersByTime(16)
    await flushPromises()
  }
}

describe('LoadingScreen', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'performance',
      ],
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should read out how many rooms are ready, out of every room', () => {
    const wrapper = mount(LoadingScreen, {
      props: {
        ready: [
          'control',
          'engine',
        ],
      },
    })
    const bar = wrapper.find('[role="progressbar"]')

    expect(bar.attributes('aria-label')).toBe('Rooms ready')
    expect(bar.attributes('aria-valuenow')).toBe('2')
    expect(bar.attributes('aria-valuemax')).toBe(String(ROOMS_BOW_TO_STERN.length))
    wrapper.unmount()
  })

  it('should show a card holding the bar, then the line naming the screen, without the game\'s name', () => {
    const wrapper = mount(LoadingScreen, {
      props: {
        ready: [],
      },
    })

    expect(wrapper.find('.screen-title').exists()).toBe(false)
    const card = wrapper.get('.photo-card')
    expect(card.findAll(':scope > *').map((child) => child.attributes('role') ?? child.attributes('id'))).toEqual([
      'progressbar',
      'loading-screen-title',
    ])
    expect(wrapper.get('#loading-screen-title').text()).toBe('Getting the boat ready')
    wrapper.unmount()
  })

  it('should show the card only once loading has run past 300 ms', async () => {
    const wrapper = mount(LoadingScreen, {
      props: {
        ready: [],
      },
    })
    const card = wrapper.get('.loading-screen-card')

    await frames(17)
    expect(card.classes()).not.toContain('is-shown')
    expect(wrapper.emitted('card')).toBeUndefined()

    await frames(3)
    expect(card.classes()).toContain('is-shown')
    expect(wrapper.emitted('card')).toHaveLength(1)
    await frames(30)
    expect(wrapper.emitted('card')).toHaveLength(1)
    wrapper.unmount()
  })

  it('should show twenty dark blocks before any room is ready', () => {
    const wrapper = mount(LoadingScreen, {
      props: {
        ready: [],
      },
    })

    expect(blockLevels(wrapper)).toEqual(Array.from({
      length: 20,
    }, () => 0))
    wrapper.unmount()
  })

  it('should light the blocks left to right as rooms get done, without a jump, and be full only once every room is', async () => {
    const wrapper = mount(LoadingScreen, {
      props: {
        ready: [],
      },
    })
    const fills: number[] = [] // how much of the bar was lit, frame by frame
    const ready: RoomId[] = []
    for (const room of ROOMS_BOW_TO_STERN) {
      for (let i = 0; i < 60; i++) {
        await frames(1)
        const levels = blockLevels(wrapper)
        // Each block is lit no more than the one before it
        expect(levels.every((level, j) => j === 0 || level <= (levels[j - 1] ?? 0))).toBe(true)
        fills.push(levels.reduce((sum, level) => sum + level, 0) / levels.length)
      }
      expect(wrapper.emitted('full')).toBeUndefined()
      ready.push(room)
      await wrapper.setProps({
        ready: [...ready],
      })
    }
    for (let i = 0; i < 60 && wrapper.emitted('full') === undefined; i++) {
      await frames(1)
      fills.push(blockLevels(wrapper).reduce((sum, level) => sum + level, 0) / 20)
    }
    const moves = fills.slice(1).map((fill, i) => fill - (fills[i] ?? 0))

    expect(wrapper.emitted('full')).toHaveLength(1)
    expect(fills.at(-1)).toBe(1)
    expect(Math.min(...moves)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...moves)).toBeLessThan(0.02)
    await frames(30)
    expect(wrapper.emitted('full')).toHaveLength(1)
    wrapper.unmount()
  })

  it('should empty the bar when a load starts over', async () => {
    const wrapper = mount(LoadingScreen, {
      props: {
        ready: [
          'control',
          'pilot',
          'engine',
        ],
      },
    })
    await frames(60)
    expect(blockLevels(wrapper)[0]).toBeGreaterThan(0)

    await wrapper.setProps({
      ready: [],
    })
    await frames(1)

    expect(Math.max(...blockLevels(wrapper))).toBeLessThan(0.05)
    wrapper.unmount()
  })
})
