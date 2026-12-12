import {describe, it, expect, vi, afterEach} from 'vitest'
import {mount} from '@vue/test-utils'
import type {ControlFeel, SoundBoard} from '@/audio/sound_board'
import {SOUND_BOARD} from '@/audio/sound_board_key'
import ControlLever from '@/components/controls/control_lever.vue'
import {useDrawingWear} from '@/components/rooms/part_paint'
import type * as PartPaint from '@/components/rooms/part_paint'

// The lever's wear is painted as usual, while the tests read which of its parts it leaves out
vi.mock('@/components/rooms/part_paint', async (importOriginal) => {
  const original = await importOriginal<typeof PartPaint>()
  return {
    ...original,
    useDrawingWear: vi.fn(original.useDrawingWear),
  }
})

/**
 * Mounts a lever whose drawing is laid out at its own 100 × 200 size at the top left of the screen,
 * so screen heights equal drawing heights: the top of the track (max) at 24, the bottom (min) at 176.
 * A sound board, when given, is handed down to it as the game screen hands down its own.
 */
function mountLever(props: Record<string, unknown> = {}, sound: SoundBoard | null = null) {
  const wrapper = mount(ControlLever, {
    props: {
      modelValue: 0,
      label: 'Main engine',
      ...props,
    },
    global: {
      provide: sound === null ? {} : {
        [SOUND_BOARD as symbol]: sound,
      },
    },
  })
  vi.spyOn(wrapper.get('svg').element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 200))
  return wrapper
}

/**
 * Returns the settings the lever has reported
 */
function reported(wrapper: ReturnType<typeof mountLever>): number[] {
  return (wrapper.emitted<[number]>('update:modelValue') ?? []).map(([value]) => value)
}

/**
 * Presses a key on the lever
 */
async function press(wrapper: ReturnType<typeof mountLever>, key: string) {
  await wrapper.trigger('keydown', {
    key: key,
  })
}

/**
 * Returns a stand-in sound board, and the feels it has been asked to play
 */
function fakeBoard(): {board: SoundBoard,
  played: () => ControlFeel[]} {
  const touch = vi.fn<(feel: ControlFeel) => void>()
  return {
    board: {
      touch: touch,
    } as unknown as SoundBoard,
    played: () => touch.mock.calls.map(([feel]) => feel),
  }
}

describe('ControlLever', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should describe itself to assistive technology as a vertical slider', () => {
    const wrapper = mountLever({
      modelValue: 0.5,
    })

    expect(wrapper.attributes('role')).toBe('slider')
    expect(wrapper.attributes('aria-orientation')).toBe('vertical')
    expect(wrapper.attributes('aria-label')).toBe('Main engine')
    expect(wrapper.attributes('aria-valuenow')).toBe('0.5')
    expect(wrapper.attributes('aria-valuemin')).toBe('-1')
    expect(wrapper.attributes('aria-valuemax')).toBe('1')
    expect(wrapper.attributes('tabindex')).toBe('0')
    expect(wrapper.get('.label-plate').text()).toBe('Main engine')
  })

  it('should put the grip at the top of the slot for max and the bottom for min', async () => {
    const wrapper = mountLever({
      modelValue: 1,
    })
    const grip = wrapper.get<SVGGElement>('.control-lever-grip')
    expect(grip.element.style.transform).toBe('translateY(24px)')

    await wrapper.setProps({
      modelValue: -1,
    })
    expect(grip.element.style.transform).toBe('translateY(176px)')

    await wrapper.setProps({
      modelValue: 0,
    })
    expect(grip.element.style.transform).toBe('translateY(100px)')
  })

  it('should step with the arrow keys, rounding to two decimals', async () => {
    const wrapper = mountLever({
      modelValue: 0.2,
    })

    await press(wrapper, 'ArrowUp')
    await press(wrapper, 'ArrowDown')

    expect(reported(wrapper)).toEqual([
      0.3,
      0.1,
    ])
  })

  it('should step twice as far with Page Up and Page Down', async () => {
    const wrapper = mountLever({
      modelValue: 0,
      step: 0.25,
    })

    await press(wrapper, 'PageUp')
    await press(wrapper, 'PageDown')

    expect(reported(wrapper)).toEqual([
      0.5,
      -0.5,
    ])
  })

  it('should jump to min with Home and to max with End', async () => {
    const wrapper = mountLever({
      min: 0,
      max: 4,
      modelValue: 2,
    })

    await press(wrapper, 'Home')
    await press(wrapper, 'End')

    expect(reported(wrapper)).toEqual([
      0,
      4,
    ])
  })

  it('should not step past the ends of the slot', async () => {
    const wrapper = mountLever({
      modelValue: 0.95,
    })

    await press(wrapper, 'ArrowUp')
    await wrapper.setProps({
      modelValue: 1,
    })
    await press(wrapper, 'ArrowUp')
    await press(wrapper, 'End')

    expect(reported(wrapper)).toEqual([1])
  })

  it('should jump the handle to where the slot is clicked', async () => {
    const wrapper = mountLever()

    await wrapper.get('svg').trigger('pointerdown', {
      pointerId: 1,
      clientY: 24,
    })

    expect(reported(wrapper)).toEqual([1])
  })

  it('should drag the grip without jumping it to the pointer', async () => {
    const wrapper = mountLever()
    const drawing = wrapper.get('svg')

    // The grip sits at 100; taking hold 5 below its centre keeps that offset while dragging
    await drawing.trigger('pointerdown', {
      pointerId: 1,
      clientY: 105,
    })
    expect(reported(wrapper)).toEqual([])
    expect(drawing.element.hasPointerCapture(1)).toBe(true)

    await drawing.trigger('pointermove', {
      pointerId: 1,
      clientY: 67,
    })
    expect(reported(wrapper)).toEqual([0.5])
  })

  it('should draw the grip as a round knob centred on the slot', () => {
    const wrapper = mountLever()

    const knob = wrapper.get('.control-lever-grip-body')
    expect(knob.element.tagName).toBe('circle')
    expect(knob.attributes('cx')).toBe('61')
    expect(knob.attributes('cy')).toBe('0')
    expect(knob.attributes('r')).toBe('11.5')
  })

  it('should give the knob a flat bakelite body, its shading in a part the wear leaves out', () => {
    // The wear reads each pixel's material from its colour: a gradient between the two bakelite tokens passes nearer
    // brass, paint and lamp glass, so the shading must stay out of what the wear reads
    vi.mocked(useDrawingWear).mockClear()
    const wrapper = mountLever()

    expect(wrapper.get('.control-lever-grip-body').attributes('fill')).toBeUndefined()
    const leftOut = vi.mocked(useDrawingWear).mock.calls[0]?.[2]?.leftOut ?? ''
    expect(wrapper.get('.control-lever-grip-shading').element.matches(leftOut)).toBe(true)
  })

  it('should take hold of the knob anywhere up to its edge', async () => {
    const wrapper = mountLever()
    const drawing = wrapper.get('svg')

    // The knob sits at 100 with a radius of 11.5; a press 11 below its centre is still on it
    await drawing.trigger('pointerdown', {
      pointerId: 1,
      clientY: 111,
    })

    expect(reported(wrapper)).toEqual([])
  })

  it('should clamp a drag past the ends of the slot', async () => {
    const wrapper = mountLever()
    const drawing = wrapper.get('svg')

    await drawing.trigger('pointerdown', {
      pointerId: 1,
      clientY: 100,
    })
    await drawing.trigger('pointermove', {
      pointerId: 1,
      clientY: 400,
    })

    expect(reported(wrapper)).toEqual([-1])
  })

  it('should, notched, settle only on whole steps from min, dragged, clicked or stepped', async () => {
    // Four notches, 0 to 3, a notch every 50.67 drawing units from 176 up to 24
    const wrapper = mountLever({
      modelValue: 1,
      min: 0,
      max: 3,
      step: 1,
      notched: true,
    })
    const drawing = wrapper.get('svg')

    await drawing.trigger('pointerdown', {
      pointerId: 1,
      clientY: 125,
    })
    await drawing.trigger('pointermove', {
      pointerId: 1,
      clientY: 110,
    })
    await drawing.trigger('pointermove', {
      pointerId: 1,
      clientY: 90,
    })
    await drawing.trigger('pointerup', {
      pointerId: 1,
    })
    await drawing.trigger('pointerdown', {
      pointerId: 2,
      clientY: 30,
    })
    await press(wrapper, 'ArrowDown')

    // A drag a third of a notch up stays put; past half a notch it takes the next one
    expect(reported(wrapper)).toEqual([
      2,
      3,
      0,
    ])
  })

  it('should stop dragging once the pointer is lifted', async () => {
    const wrapper = mountLever()
    const drawing = wrapper.get('svg')

    await drawing.trigger('pointerdown', {
      pointerId: 1,
      clientY: 100,
    })
    await drawing.trigger('pointerup', {
      pointerId: 1,
    })
    await drawing.trigger('pointermove', {
      pointerId: 1,
      clientY: 24,
    })

    expect(reported(wrapper)).toEqual([])
  })

  it('should engrave its marks beside the slot and name the mark the handle sits on', () => {
    const wrapper = mountLever({
      modelValue: 0,
      marks: [
        {
          value: 1,
          label: 'Ahead',
        },
        {
          value: 0,
          label: 'Stop',
        },
        {
          value: -1,
          label: 'Astern',
        },
      ],
    })

    expect(wrapper.findAll('.control-lever-mark-label').map((mark) => mark.text())).toEqual([
      'Ahead',
      'Stop',
      'Astern',
    ])
    expect(wrapper.attributes('aria-valuetext')).toBe('Stop')
  })

  it('should leave out marks beyond the slot', () => {
    const wrapper = mountLever({
      marks: [
        {
          value: 2,
          label: 'Flank',
        },
      ],
    })

    expect(wrapper.findAll('.control-lever-mark-label')).toHaveLength(0)
    expect(wrapper.attributes('aria-valuetext')).toBeUndefined()
  })

  it('should show where the machinery has got to with a pointer beside the slot', async () => {
    const wrapper = mountLever({
      modelValue: 1,
    })
    expect(wrapper.find('.control-lever-actual').exists()).toBe(false)

    await wrapper.setProps({
      actual: 0,
    })

    expect(wrapper.get<SVGPolygonElement>('.control-lever-actual').element.style.transform).toBe('translateY(100px)')
  })

  it('should neither move nor report while disabled', async () => {
    const wrapper = mountLever({
      disabled: true,
    })

    await press(wrapper, 'ArrowUp')
    await wrapper.get('svg').trigger('pointerdown', {
      pointerId: 1,
      clientY: 24,
    })

    expect(reported(wrapper)).toEqual([])
    expect(wrapper.attributes('tabindex')).toBe('-1')
    expect(wrapper.attributes('aria-disabled')).toBe('true')
  })

  describe('feel', () => {
    it('should click a notch when the handle reaches or passes a detent', async () => {
      const {
        board,
        played,
      } = fakeBoard()
      const wrapper = mountLever({
        modelValue: 0.15,
      }, board)

      // Passes 0.2 going up, then lands on 0.1 coming down from 0.2
      await press(wrapper, 'ArrowUp')
      await wrapper.setProps({
        modelValue: 0.2,
      })
      await press(wrapper, 'ArrowDown')

      expect(reported(wrapper)).toEqual([
        0.25,
        0.1,
      ])
      expect(played()).toEqual([
        'notch',
        'notch',
      ])
    })

    it('should play nothing while the handle moves between two detents, or leaves one without reaching the next', async () => {
      const {
        board,
        played,
      } = fakeBoard()
      const wrapper = mountLever({
        min: 0,
        max: 4,
        step: 1,
        modelValue: 1.2,
      }, board)
      const drawing = wrapper.get('svg')

      // The slot is 38 drawing units per setting here, so 115.2 is the height of 1.6
      await drawing.trigger('pointerdown', {
        pointerId: 1,
        clientY: 115.2,
      })
      await drawing.trigger('pointerup', {
        pointerId: 1,
      })
      await wrapper.setProps({
        modelValue: 2,
      })
      await drawing.trigger('pointerdown', {
        pointerId: 1,
        clientY: 115.2,
      })

      expect(reported(wrapper)).toEqual([
        1.6,
        1.6,
      ])
      expect(played()).toEqual([])
    })

    it('should click a stop when the handle reaches or passes an engraved mark, but not when it leaves one', async () => {
      const {
        board,
        played,
      } = fakeBoard()
      const wrapper = mountLever({
        modelValue: 0.1,
        step: 0.15,
        marks: [
          {
            value: 0,
            label: 'Stop',
          },
        ],
      }, board)

      await press(wrapper, 'ArrowDown')
      expect(played()).toEqual(['stop'])

      await wrapper.setProps({
        modelValue: 0.05,
      })
      await press(wrapper, 'ArrowDown')
      expect(played()).toEqual([
        'stop',
        'stop',
      ])

      await wrapper.setProps({
        modelValue: 0,
      })
      await press(wrapper, 'ArrowUp')
      expect(reported(wrapper)).toEqual([
        -0.05,
        -0.1,
        0.15,
      ])
      expect(played()).toEqual([
        'stop',
        'stop',
        'notch',
      ])
    })

    it('should click a stop when the handle reaches either end of the slot', async () => {
      const {
        board,
        played,
      } = fakeBoard()
      const wrapper = mountLever({
        modelValue: 0.95,
      }, board)

      await press(wrapper, 'ArrowUp')
      await press(wrapper, 'Home')

      expect(reported(wrapper)).toEqual([
        1,
        -1,
      ])
      expect(played()).toEqual([
        'stop',
        'stop',
      ])
    })

    it('should click once for a jump across several detents', async () => {
      const {
        board,
        played,
      } = fakeBoard()
      const wrapper = mountLever({
        modelValue: 0,
      }, board)

      // 58.2 is the height of 0.55, past five detents from the grip at 0
      await wrapper.get('svg').trigger('pointerdown', {
        pointerId: 1,
        clientY: 58.2,
      })

      expect(reported(wrapper)).toEqual([0.55])
      expect(played()).toEqual(['notch'])
    })

    it('should play nothing while disabled', async () => {
      const {
        board,
        played,
      } = fakeBoard()
      const wrapper = mountLever({
        disabled: true,
      }, board)

      await press(wrapper, 'End')

      expect(played()).toEqual([])
    })

    it('should move silently on a screen that hands down no sound board', async () => {
      const wrapper = mountLever({
        modelValue: 0.95,
      })

      await press(wrapper, 'ArrowUp')

      expect(reported(wrapper)).toEqual([1])
    })
  })

  it('should let go of the pointer when disabled mid-drag', async () => {
    const wrapper = mountLever()
    const drawing = wrapper.get('svg')

    await drawing.trigger('pointerdown', {
      pointerId: 1,
      clientY: 100,
    })
    await wrapper.setProps({
      disabled: true,
    })
    await drawing.trigger('pointermove', {
      pointerId: 1,
      clientY: 24,
    })

    expect(reported(wrapper)).toEqual([])
  })
})
