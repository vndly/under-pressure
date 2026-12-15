import {describe, it, expect, vi, afterEach} from 'vitest'
import {flushPromises, mount} from '@vue/test-utils'
import IndicatorLamp from '@/components/controls/indicator_lamp.vue'
import {DEFAULT_LANGUAGE, setLanguage} from '@/language/language'

describe('IndicatorLamp', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    setLanguage(DEFAULT_LANGUAGE)
  })

  it.each([
    [
      'es',
      'Lámpara blanca, intermitente',
    ],
    [
      'fr',
      'Voyant blanc, clignotant',
    ],
  ] as const)('should read out its colour\'s lamp and its state in %s', (language, name) => {
    setLanguage(language)
    const wrapper = mount(IndicatorLamp, {
      props: {
        state: 'blink',
        color: 'white',
      },
    })

    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe(name)
  })

  it('should read out its label before its state in French', () => {
    setLanguage('fr')
    const wrapper = mount(IndicatorLamp, {
      props: {
        state: 'off',
        color: 'red',
        label: 'Incendie',
      },
    })

    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('Incendie, éteint')
  })

  it('should show a dark glass when off', () => {
    const wrapper = mount(IndicatorLamp, {
      props: {
        state: 'off',
        color: 'red',
      },
    })

    expect(wrapper.find('.indicator-lamp-light').exists()).toBe(false)
    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('Red lamp, off')
  })

  it('should light its glass in the colour asked for when on', () => {
    const wrapper = mount(IndicatorLamp, {
      props: {
        state: 'on',
        color: 'green',
      },
    })

    const light = wrapper.get<SVGGElement>('.indicator-lamp-light')
    expect(light.element.style.getPropertyValue('--lamp-color')).toBe('var(--color-ok)')
    expect(wrapper.classes()).toContain('is-on')
    expect(wrapper.classes()).not.toContain('is-blink')
  })

  it('should flash when blinking', () => {
    const wrapper = mount(IndicatorLamp, {
      props: {
        state: 'blink',
        color: 'amber',
        label: 'Flooding',
      },
    })

    expect(wrapper.find('.indicator-lamp-light').exists()).toBe(true)
    expect(wrapper.classes()).toContain('is-blink')
    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('Flooding, flashing')
  })

  it('should flash in step with every other flashing lamp, however late it starts', async () => {
    const flashes: Animation[] = [] // every flash a lamp asked for, as the browser hands them over
    vi.spyOn(Element.prototype, 'getAnimations').mockImplementation(() => {
      const flash = {
        startTime: 480,
      } as Animation
      flashes.push(flash)
      return [flash]
    })

    mount(IndicatorLamp, {
      props: {
        state: 'blink',
        color: 'red',
      },
    })
    await flushPromises()
    expect(flashes).toHaveLength(1)
    const late = mount(IndicatorLamp, {
      props: {
        state: 'on',
        color: 'red',
      },
    })
    await flushPromises()
    expect(flashes).toHaveLength(1)
    await late.setProps({
      state: 'blink',
    })
    await flushPromises()

    // Each flash is set to have started with the page, so every lamp keeps the one beat
    expect(flashes.map((flash) => flash.startTime)).toEqual([
      0,
      0,
    ])
  })

  it('should map each glass colour to its design token', () => {
    const tokens = {
      red: 'var(--color-alarm)',
      amber: 'var(--color-lamp)',
      green: 'var(--color-ok)',
      white: 'var(--color-engraving)',
    } as const

    for (const color of Object.keys(tokens) as (keyof typeof tokens)[]) {
      const wrapper = mount(IndicatorLamp, {
        props: {
          state: 'on',
          color: color,
        },
      })
      expect(wrapper.get<SVGGElement>('.indicator-lamp-light').element.style.getPropertyValue('--lamp-color')).toBe(tokens[color])
    }
  })

  it('should engrave its label on a plate beside the lamp and use it as its name', () => {
    const wrapper = mount(IndicatorLamp, {
      props: {
        state: 'on',
        color: 'white',
        label: 'Shore power',
      },
    })

    expect(wrapper.get('.label-plate').text()).toBe('Shore power')
    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('Shore power, on')
  })

  it('should show no plate without a label', () => {
    const wrapper = mount(IndicatorLamp, {
      props: {
        state: 'on',
        color: 'white',
      },
    })

    expect(wrapper.find('.label-plate').exists()).toBe(false)
  })

  it('should leave out the plate when bare, keeping the label as its name', () => {
    const wrapper = mount(IndicatorLamp, {
      props: {
        state: 'on',
        color: 'green',
        label: 'Auto',
        bare: true,
      },
    })

    expect(wrapper.find('.label-plate').exists()).toBe(false)
    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('Auto, on')
  })

  it('should read out its reading in place of its state when given one', () => {
    const wrapper = mount(IndicatorLamp, {
      props: {
        state: 'on',
        color: 'amber',
        label: 'Oxygen',
        reading: 'warning',
      },
    })

    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('Oxygen, warning')
  })

  it('should follow a change of state', async () => {
    const wrapper = mount(IndicatorLamp, {
      props: {
        state: 'off',
        color: 'red',
      },
    })

    await wrapper.setProps({
      state: 'on',
    })

    expect(wrapper.find('.indicator-lamp-light').exists()).toBe(true)
    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('Red lamp, on')
  })
})
