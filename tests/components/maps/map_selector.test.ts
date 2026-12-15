import {describe, it, expect, vi, afterEach} from 'vitest'
import {enableAutoUnmount, mount, type VueWrapper} from '@vue/test-utils'
import PaperChart from '@/components/displays/paper_chart.vue'
import MapSelector from '@/components/maps/map_selector.vue'
import type {MapId} from '@/game/map_catalog'

/**
 * Mounts the selector on the page, a map chosen.
 * @param chosen The map chosen now.
 */
function mountSelector(chosen: MapId = 'petrel') {
  return mount(MapSelector, {
    props: {
      chosen: chosen,
      depthLimit: 450,
    },
    attachTo: document.body,
  })
}

/**
 * The name of the map whose chart is in view: the one slide not put out of reach.
 * @param wrapper The selector.
 */
function shownMap(wrapper: VueWrapper): string | undefined {
  const shown = wrapper.findAll('.map-selector-slide').filter((slide) => slide.attributes('inert') === undefined)
  expect(shown).toHaveLength(1)
  return shown[0]?.get('.map-selector-sheet').attributes('aria-label')
}

/**
 * Presses a key on the page, wherever the keyboard is.
 * @param key The key's name.
 */
function press(key: string): void {
  window.dispatchEvent(new KeyboardEvent('keydown', {
    key: key,
  }))
}

/**
 * Drags across the row of charts, as a finger or a mouse would, and lets go: a cancelled touch is cancelled instead.
 * @param wrapper The selector.
 * @param across Pixels moved across, rightward positive.
 * @param down Pixels moved down.
 * @param ending How the drag ends.
 */
async function swipe(wrapper: VueWrapper, across: number, down = 0, ending: 'pointerup' | 'pointercancel' = 'pointerup') {
  const view = wrapper.get('.map-selector-view')
  Object.defineProperty(view.element, 'clientWidth', {
    configurable: true,
    value: 1000,
  })
  const start = {
    pointerId: 1,
    button: 0,
    clientX: 500,
    clientY: 200,
  }
  await view.trigger('pointerdown', start)
  await view.trigger('pointermove', {
    ...start,
    clientX: 500 + across / 2,
    clientY: 200 + down / 2,
  })
  await view.trigger('pointermove', {
    ...start,
    clientX: 500 + across,
    clientY: 200 + down,
  })
  await view.trigger(ending, {
    ...start,
    clientX: 500 + across,
    clientY: 200 + down,
  })
}

describe('MapSelector', () => {
  enableAutoUnmount(afterEach)

  it('should be a dialog named "Choose a map", showing each map\'s chart as a still picture behind its button', () => {
    const wrapper = mountSelector()

    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.attributes('aria-modal')).toBe('true')
    expect(wrapper.get(`#${dialog.attributes('aria-labelledby')}`).text()).toBe('Choose a map')
    const charts = wrapper.findAllComponents(PaperChart)
    expect(charts.map((chart) => chart.props('map').name)).toEqual([
      'Kestrel trench',
      'Petrel grotto',
      'Harrier warren',
    ])
    expect(charts.every((chart) => chart.props('mark') === null && chart.props('depthLimit') === 450)).toBe(true)
    expect(charts.every((chart) => chart.attributes('aria-hidden') === 'true')).toBe(true)
  })

  it('should ring the chosen map and mark it pressed, the keyboard on the dialog rather than a chart', () => {
    const wrapper = mountSelector('harrier')

    const sheets = wrapper.findAll('.map-selector-sheet')
    expect(sheets.map((sheet) => sheet.classes('is-chosen'))).toEqual([
      false,
      false,
      true,
    ])
    expect(sheets.map((sheet) => sheet.attributes('aria-pressed'))).toEqual([
      'false',
      'false',
      'true',
    ])
    expect(document.activeElement).toBe(wrapper.get('.map-selector-body').element)
  })

  it('should open on the chosen map\'s chart, its lamp lit, the other charts out of reach', () => {
    const wrapper = mountSelector('petrel')

    expect(shownMap(wrapper)).toBe('Petrel grotto')
    expect(wrapper.findAll('.map-selector-lamp').map((lamp) => lamp.attributes('aria-pressed'))).toEqual([
      'false',
      'true',
      'false',
    ])
  })

  it('should show the next and the previous map with the arrows, each disabled at its end', async () => {
    const wrapper = mountSelector('kestrel')
    const previous = wrapper.get('[aria-label="Previous map"]')
    const next = wrapper.get('[aria-label="Next map"]')
    expect(previous.attributes('disabled')).toBeDefined()

    await next.trigger('click')
    expect(shownMap(wrapper)).toBe('Petrel grotto')
    expect(previous.attributes('disabled')).toBeUndefined()

    await next.trigger('click')
    expect(shownMap(wrapper)).toBe('Harrier warren')
    expect(next.attributes('disabled')).toBeDefined()

    await previous.trigger('click')
    expect(shownMap(wrapper)).toBe('Petrel grotto')
    expect(wrapper.emitted('choose')).toBeUndefined()
  })

  it('should show the next and the previous map with the arrow keys, stopping at the ends', async () => {
    const wrapper = mountSelector('petrel')

    press('ArrowRight')
    await wrapper.vm.$nextTick()
    expect(shownMap(wrapper)).toBe('Harrier warren')
    press('ArrowRight')
    await wrapper.vm.$nextTick()
    expect(shownMap(wrapper)).toBe('Harrier warren')
    press('ArrowLeft')
    press('ArrowLeft')
    press('ArrowLeft')
    await wrapper.vm.$nextTick()
    expect(shownMap(wrapper)).toBe('Kestrel trench')
  })

  it('should carry the keyboard from the chart in view to the next one an arrow key shows, keeping it in the dialog', async () => {
    const wrapper = mountSelector('kestrel')
    const sheets = wrapper.findAll<HTMLButtonElement>('.map-selector-sheet')
    sheets[0]?.element.focus()

    press('ArrowRight')
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()

    expect(document.activeElement).toBe(sheets[1]?.element)
  })

  it('should hand the keyboard back to the dialog when the arrow it pressed goes dead at an end', async () => {
    const wrapper = mountSelector('petrel')
    const next = wrapper.get<HTMLButtonElement>('[aria-label="Next map"]')
    next.element.focus()

    await next.trigger('click')
    await wrapper.vm.$nextTick()

    expect(document.activeElement).toBe(wrapper.get('.map-selector-body').element)
  })

  it('should show a map at once from its lamp', async () => {
    const wrapper = mountSelector('kestrel')

    await wrapper.get('[aria-label="Show Harrier warren"]').trigger('click')

    expect(shownMap(wrapper)).toBe('Harrier warren')
    expect(wrapper.emitted('choose')).toBeUndefined()
  })

  it('should choose the map whose chart is clicked', async () => {
    const wrapper = mountSelector()

    await wrapper.get('[aria-label="Next map"]').trigger('click')
    await wrapper.get('[aria-label="Harrier warren"]').trigger('click')

    expect(wrapper.emitted('choose')).toEqual([['harrier']])
  })

  it('should show the next map on a swipe left and the previous on a swipe right, choosing neither', async () => {
    const wrapper = mountSelector('petrel')

    await swipe(wrapper, -200)
    expect(shownMap(wrapper)).toBe('Harrier warren')
    // The click a mouse sends where it lets go of a drag is no choice
    await wrapper.get('[aria-label="Harrier warren"]').trigger('click')
    expect(wrapper.emitted('choose')).toBeUndefined()

    await swipe(wrapper, 200)
    await swipe(wrapper, 200)
    expect(shownMap(wrapper)).toBe('Kestrel trench')

    // A moment later, a click (or Enter on the chart) chooses again
    await new Promise((resolve) => {
      setTimeout(resolve)
    })
    await wrapper.get('[aria-label="Kestrel trench"]').trigger('click')
    expect(wrapper.emitted('choose')).toEqual([['kestrel']])
  })

  it('should stay on the map for a short drag, a drag mostly down the page, or a touch the browser cancels', async () => {
    const wrapper = mountSelector('petrel')

    await swipe(wrapper, -60)
    expect(shownMap(wrapper)).toBe('Petrel grotto')
    await swipe(wrapper, -200, 400)
    expect(shownMap(wrapper)).toBe('Petrel grotto')
    await swipe(wrapper, -200, 0, 'pointercancel')
    expect(shownMap(wrapper)).toBe('Petrel grotto')
  })

  it('should follow only the first finger of a swipe, a second finger\'s tap moving nothing', async () => {
    const wrapper = mountSelector('petrel')
    const view = wrapper.get('.map-selector-view')
    Object.defineProperty(view.element, 'clientWidth', {
      configurable: true,
      value: 1000,
    })
    const first = {
      pointerId: 1,
      button: 0,
      clientY: 200,
    }
    const second = {
      pointerId: 2,
      button: 0,
      clientX: 300,
      clientY: 200,
    }

    await view.trigger('pointerdown', {
      ...first,
      clientX: 500,
    })
    await view.trigger('pointermove', {
      ...first,
      clientX: 300,
    })
    await view.trigger('pointerdown', second)
    await view.trigger('pointerup', second)
    expect(shownMap(wrapper)).toBe('Petrel grotto')

    await view.trigger('pointerup', {
      ...first,
      clientX: 300,
    })
    expect(shownMap(wrapper)).toBe('Harrier warren')
  })

  it('should close without choosing on Cancel or Escape, and stop listening once gone', async () => {
    const onClose = vi.fn()
    const onChoose = vi.fn()
    const wrapper = mount(MapSelector, {
      props: {
        chosen: 'petrel',
        depthLimit: 450,
        onClose: onClose,
        onChoose: onChoose,
      },
    })

    await wrapper.get('.map-selector-head button').trigger('click')
    press('Escape')
    expect(onClose).toHaveBeenCalledTimes(2)

    wrapper.unmount()
    press('Escape')
    press('ArrowRight')
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(onChoose).not.toHaveBeenCalled()
  })
})
