import {describe, it, expect, afterEach} from 'vitest'
import {mount} from '@vue/test-utils'
import AnalogDial from '@/components/controls/analog_dial.vue'
import {DEFAULT_LANGUAGE, setLanguage} from '@/language/language'

/**
 * Mounts a dial from 0 to 100 at a reading, with any other props given
 */
function mountDial(props: Record<string, unknown> = {}) {
  return mount(AnalogDial, {
    props: {
      value: 50,
      min: 0,
      max: 100,
      label: 'Hull pressure',
      ...props,
    },
  })
}

/**
 * Returns the angle the needle is turned to, in degrees clockwise from twelve o'clock
 */
function needleAngle(wrapper: ReturnType<typeof mountDial>): number {
  const transform = wrapper.get<SVGGElement>('.analog-dial-needle').element.style.transform
  const match = /rotate\((-?[\d.]+)deg\)/.exec(transform)
  if (!match?.[1]) {
    throw new Error(`The needle has no rotation: '${transform}'`)
  }

  return Number(match[1])
}

describe('AnalogDial', () => {
  afterEach(() => {
    setLanguage(DEFAULT_LANGUAGE)
  })

  it('should read out its reading with a decimal comma in Spanish, rounded to one decimal', () => {
    setLanguage('es')
    const wrapper = mountDial({
      value: 42.46,
      unit: 'bar',
    })

    expect(wrapper.get('[role="meter"]').attributes('aria-valuetext')).toBe('42,5 bar')
  })

  it('should describe itself to assistive technology as a meter with its range and reading', () => {
    const wrapper = mountDial({
      value: 42,
      unit: 'bar',
    })

    const meter = wrapper.get('[role="meter"]')
    expect(meter.attributes('aria-label')).toBe('Hull pressure')
    expect(meter.attributes('aria-valuenow')).toBe('42')
    expect(meter.attributes('aria-valuemin')).toBe('0')
    expect(meter.attributes('aria-valuemax')).toBe('100')
    expect(meter.attributes('aria-valuetext')).toBe('42 bar')
  })

  it('should engrave its label on a plate and print its unit on the face', () => {
    const wrapper = mountDial({
      unit: 'bar',
    })

    expect(wrapper.get('.label-plate').text()).toBe('Hull pressure')
    expect(wrapper.get('.analog-dial-unit').text()).toBe('bar')
  })

  it('should print no unit when it has none', () => {
    const wrapper = mountDial()

    expect(wrapper.find('.analog-dial-unit').exists()).toBe(false)
    expect(wrapper.get('[role="meter"]').attributes('aria-valuetext')).toBeUndefined()
  })

  it('should sweep the needle 270 degrees from the start of the scale to its end', () => {
    expect(needleAngle(mountDial({
      value: 0,
    }))).toBe(-135)
    expect(needleAngle(mountDial({
      value: 50,
    }))).toBe(0)
    expect(needleAngle(mountDial({
      value: 100,
    }))).toBe(135)
  })

  it('should stop the needle at the ends of the scale when the reading is off it', () => {
    const overRange = mountDial({
      value: 180,
    })
    const underRange = mountDial({
      value: -20,
    })

    expect(needleAngle(overRange)).toBe(135)
    expect(overRange.get('[role="meter"]').attributes('aria-valuenow')).toBe('100')
    expect(needleAngle(underRange)).toBe(-135)
    expect(underRange.get('[role="meter"]').attributes('aria-valuenow')).toBe('0')
  })

  it('should move the needle when the reading changes', async () => {
    const wrapper = mountDial({
      value: 0,
    })

    await wrapper.setProps({
      value: 75,
    })

    expect(needleAngle(wrapper)).toBe(67.5)
  })

  it('should number five divisions by default, with four minor ticks between each pair', () => {
    const wrapper = mountDial()

    expect(wrapper.findAll('.analog-dial-numeral').map((numeral) => numeral.text())).toEqual([
      '0',
      '20',
      '40',
      '60',
      '80',
      '100',
    ])
    expect(wrapper.findAll('.analog-dial-tick-major')).toHaveLength(6)
    expect(wrapper.findAll('.analog-dial-tick-minor')).toHaveLength(20)
  })

  it('should number as many divisions as asked, rounding numerals to one decimal', () => {
    const wrapper = mountDial({
      min: 0,
      max: 1,
      divisions: 3,
    })

    expect(wrapper.findAll('.analog-dial-numeral').map((numeral) => numeral.text())).toEqual([
      '0',
      '0.3',
      '0.7',
      '1',
    ])
  })

  it('should draw no red arc without danger readings', () => {
    expect(mountDial().findAll('.analog-dial-redline')).toHaveLength(0)
  })

  it('should draw a red arc from the start of the scale up to the low danger reading', () => {
    const wrapper = mountDial({
      dangerBelow: 20,
    })

    const redlines = wrapper.findAll('.analog-dial-redline')
    expect(redlines).toHaveLength(1)
    // From -135° to -81° on the radius-39 circle: a short clockwise arc
    expect(redlines[0]?.attributes('d')).toBe('M 22.42 77.58 A 39 39 0 0 1 11.48 43.9')
  })

  it('should draw a red arc from the high danger reading to the end of the scale', () => {
    const wrapper = mountDial({
      dangerAbove: 80,
    })

    const redlines = wrapper.findAll('.analog-dial-redline')
    expect(redlines).toHaveLength(1)
    // From 81° to 135°
    expect(redlines[0]?.attributes('d')).toBe('M 88.52 43.9 A 39 39 0 0 1 77.58 77.58')
  })

  it('should draw both red arcs when both danger readings are given', () => {
    const wrapper = mountDial({
      dangerBelow: 10,
      dangerAbove: 90,
    })

    expect(wrapper.findAll('.analog-dial-redline')).toHaveLength(2)
  })

  it('should draw no red arc for danger readings at or beyond the ends of the scale', () => {
    const wrapper = mountDial({
      dangerBelow: 0,
      dangerAbove: 120,
    })

    expect(wrapper.findAll('.analog-dial-redline')).toHaveLength(0)
  })
})
