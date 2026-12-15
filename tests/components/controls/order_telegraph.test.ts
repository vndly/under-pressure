import {describe, it, expect, vi, afterEach} from 'vitest'
import {mount} from '@vue/test-utils'
import type {ControlFeel, SoundBoard} from '@/audio/sound_board'
import {SOUND_BOARD} from '@/audio/sound_board_key'
import OrderTelegraph from '@/components/controls/order_telegraph.vue'
import {useDrawingWear} from '@/components/rooms/part_paint'
import type * as PartPaint from '@/components/rooms/part_paint'

// The telegraph's wear is painted as usual, while the tests read which of its parts it leaves out
vi.mock('@/components/rooms/part_paint', async (importOriginal) => {
  const original = await importOriginal<typeof PartPaint>()
  return {
    ...original,
    useDrawingWear: vi.fn(original.useDrawingWear),
  }
})

const THRUST = [
  'Reverse',
  'Stop',
  'Forward',
  'Full',
] // across the top half, in 45° segments centred at -67.5°, -22.5°, 22.5° and 67.5°

const BALLAST = [
  'Dive',
  'Level',
  'Rise',
] // down the right half, bottom to top, in 60° segments centred at 150°, 90° and 30°

/**
 * Mounts a telegraph whose drawing is laid out at its own 222 × 214 size at the top left of the screen, so a screen
 * point is a drawing point moved by the view box's corner (-6, -4): the pivot, at 100, 110 in the drawing, is at 106,
 * 114 on the screen. A sound board, when given, is handed down to it as the game screen hands down its own.
 * @param layout How its segments lie.
 * @param modelValue The place of the order it is set to.
 * @param sound The sound board.
 */
function mountTelegraph(layout: 'across' | 'down' = 'across', modelValue = 1, sound: SoundBoard | null = null) {
  const wrapper = mount(OrderTelegraph, {
    props: {
      modelValue: modelValue,
      orders: layout === 'across' ? THRUST : BALLAST,
      label: layout === 'across' ? 'Thrust' : 'Ballast',
      layout: layout,
    },
    global: {
      provide: sound === null ? {} : {
        [SOUND_BOARD as symbol]: sound,
      },
    },
  })
  vi.spyOn(wrapper.get('svg').element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 222, 214))
  return wrapper
}

/**
 * The places the telegraph has reported.
 * @param wrapper The mounted telegraph.
 */
function reported(wrapper: ReturnType<typeof mountTelegraph>): number[] {
  return (wrapper.emitted<[number]>('update:modelValue') ?? []).map(([value]) => value)
}

/**
 * Where a point round the pivot is on the screen.
 * @param degrees Its angle, clockwise from twelve o'clock.
 */
function pointerAt(degrees: number) {
  const radians = degrees * Math.PI / 180
  return {
    clientX: 106 + 50 * Math.sin(radians),
    clientY: 114 - 50 * Math.cos(radians),
  }
}

/**
 * The angle the handle is turned to, in degrees.
 * @param wrapper The mounted telegraph.
 */
function handleAngle(wrapper: ReturnType<typeof mountTelegraph>): number {
  const match = /rotate\((-?[\d.]+)deg\)/.exec(wrapper.get('.order-telegraph-handle').attributes('style') ?? '')
  return match?.[1] === undefined ? Number.NaN : Number(match[1])
}

/**
 * A stand-in sound board, and the feels it has been asked to play.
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

describe('OrderTelegraph', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should describe itself to assistive technology as a slider, its order read out by name', () => {
    const wrapper = mountTelegraph('across', 2)

    expect(wrapper.attributes('role')).toBe('slider')
    expect(wrapper.attributes('aria-label')).toBe('Thrust')
    expect(wrapper.attributes('aria-valuenow')).toBe('2')
    expect(wrapper.attributes('aria-valuemin')).toBe('0')
    expect(wrapper.attributes('aria-valuemax')).toBe('3')
    expect(wrapper.attributes('aria-valuetext')).toBe('Forward')
    expect(wrapper.attributes('tabindex')).toBe('0')
  })

  it('should engrave both ends alike, and read each out by its spoken name', () => {
    const wrapper = mount(OrderTelegraph, {
      props: {
        modelValue: 0,
        orders: [
          'Full',
          'Stop',
          'Full',
        ],
        spokenOrders: [
          'Full astern',
          'Stop',
          'Full ahead',
        ],
        label: 'Thrust',
        layout: 'across',
      },
    })

    expect(wrapper.findAll('.order-telegraph-order').map((order) => order.text())).toEqual([
      'Full',
      'Stop',
      'Full',
    ])
    expect(wrapper.attributes('aria-valuetext')).toBe('Full astern')
  })

  it('should engrave every order on the face, and its own name in the half the segments leave free', () => {
    const across = mountTelegraph('across')
    expect(across.findAll('.order-telegraph-order').map((order) => order.text())).toEqual(THRUST)
    const thrustName = across.get('.order-telegraph-name')
    expect(thrustName.text()).toBe('Thrust')
    expect(Number(thrustName.attributes('y'))).toBeGreaterThan(110)

    const down = mountTelegraph('down')
    expect(down.findAll('.order-telegraph-order').map((order) => order.text())).toEqual(BALLAST)
    const ballastName = down.get('.order-telegraph-name')
    expect(ballastName.text()).toBe('Ballast')
    expect(Number(ballastName.attributes('x'))).toBeLessThan(100)
  })

  it('should fan the orders evenly across the top half, left to right, and turn the handle to the one set', async () => {
    const wrapper = mountTelegraph('across', 0)
    expect(handleAngle(wrapper)).toBe(-67.5)

    for (const [
      place,
      angle,
    ] of [
        [
          1,
          -22.5,
        ],
        [
          2,
          22.5,
        ],
        [
          3,
          67.5,
        ],
      ] as const) {
      await wrapper.setProps({
        modelValue: place,
      })
      expect(handleAngle(wrapper)).toBe(angle)
    }
  })

  it('should fan the orders evenly down the right half, the first at the bottom and the last at the top', async () => {
    const wrapper = mountTelegraph('down', 0)
    expect(handleAngle(wrapper)).toBe(150)

    await wrapper.setProps({
      modelValue: 1,
    })
    expect(handleAngle(wrapper)).toBe(90)

    await wrapper.setProps({
      modelValue: 2,
    })
    expect(handleAngle(wrapper)).toBe(30)
  })

  it('should draw the handle\'s frame as one segment\'s outline round twelve o\'clock, edge to edge and hub to rim', () => {
    // Across, a segment spans 45°: its outer corners sit 22.5° either side of twelve o'clock at radius 80
    const across = mountTelegraph('across').get('.order-telegraph-frame').attributes('d')
    expect(across).toBe('M 69.39 36.09 A 80 80 0 0 1 130.61 36.09 L 109.95 85.98 A 26 26 0 0 0 90.05 85.98 Z')

    // Down, a segment spans 60°: 30° either side
    const down = mountTelegraph('down').get('.order-telegraph-frame').attributes('d')
    expect(down).toBe('M 60 40.72 A 80 80 0 0 1 140 40.72 L 113 87.48 A 26 26 0 0 0 87 87.48 Z')
  })

  it('should draw a line at every segment\'s edge, the fan\'s two ends included', () => {
    expect(mountTelegraph('across').findAll('.order-telegraph-line')).toHaveLength(5)
    const down = mountTelegraph('down').findAll('.order-telegraph-line').map((line) => line.attributes('d'))
    expect(down).toEqual([
      'M 100 136 L 100 190',
      'M 122.52 123 L 169.28 150',
      'M 122.52 97 L 169.28 70',
      'M 100 84 L 100 30',
    ])
  })

  it('should engrave a name along the arc only where it fits at the top, and along the radius elsewhere', () => {
    const turns = mountTelegraph('across').findAll('.order-telegraph-order').map((order) => order.attributes('transform') ?? '')

    expect(turns[1]).toMatch(/^rotate\(-22\.5 /)
    expect(turns[2]).toMatch(/^rotate\(-67\.5 /)
    expect(turns[0]).toMatch(/^rotate\(22\.5 /)
    expect(turns[3]).toMatch(/^rotate\(-22\.5 /)
  })

  it('should step an order with the arrow keys and jump to the ends with Home and End, never past them', async () => {
    const wrapper = mountTelegraph('across', 1)

    for (const key of [
      'ArrowRight',
      'ArrowUp',
      'ArrowLeft',
      'ArrowDown',
      'Home',
      'End',
    ]) {
      await wrapper.trigger('keydown', {
        key: key,
      })
    }

    expect(reported(wrapper)).toEqual([
      2,
      2,
      0,
      0,
      0,
      3,
    ])

    const atEnd = mountTelegraph('across', 3)
    await atEnd.trigger('keydown', {
      key: 'ArrowRight',
    })
    expect(reported(atEnd)).toEqual([])
  })

  it('should rise an order down its right half with the up arrow', async () => {
    const wrapper = mountTelegraph('down', 1)

    await wrapper.trigger('keydown', {
      key: 'ArrowUp',
    })

    expect(reported(wrapper)).toEqual([2])
  })

  it('should turn to the order nearest where it is pressed, and follow the pointer round while held', async () => {
    const wrapper = mountTelegraph('across', 1)
    const drawing = wrapper.get('svg')

    await drawing.trigger('pointerdown', {
      pointerId: 1,
      button: 0,
      ...pointerAt(75),
    })
    expect(reported(wrapper)).toEqual([3])
    expect(drawing.element.hasPointerCapture(1)).toBe(true)

    await drawing.trigger('pointermove', {
      pointerId: 1,
      ...pointerAt(-80),
    })
    await drawing.trigger('pointerup', {
      pointerId: 1,
    })
    await drawing.trigger('pointermove', {
      pointerId: 1,
      ...pointerAt(20),
    })

    expect(reported(wrapper)).toEqual([
      3,
      0,
    ])
  })

  it('should turn round its pivot down its right half too', async () => {
    const wrapper = mountTelegraph('down', 1)

    await wrapper.get('svg').trigger('pointerdown', {
      pointerId: 1,
      button: 0,
      ...pointerAt(160),
    })

    expect(reported(wrapper)).toEqual([0])
  })

  it('should keep Dive when a drag down its right half runs on past six o\'clock, the nearest order taken round the circle', async () => {
    const wrapper = mountTelegraph('down', 1)
    const drawing = wrapper.get('svg')

    await drawing.trigger('pointerdown', {
      pointerId: 1,
      button: 0,
      ...pointerAt(170),
    })
    await drawing.trigger('pointermove', {
      pointerId: 1,
      ...pointerAt(-175),
    })
    await drawing.trigger('pointermove', {
      pointerId: 1,
      ...pointerAt(-120),
    })

    // The order isn't fed back as the station would, so every move reports again: each must be Dive
    expect(reported(wrapper)).toEqual([
      0,
      0,
      0,
    ])
  })

  it('should leave the page to scroll under it, the wheel turning nothing', async () => {
    const wrapper = mountTelegraph('across', 1)

    await wrapper.trigger('wheel', {
      deltaY: 100,
    })

    expect(reported(wrapper)).toEqual([])
  })

  it('should hide its focus ring once the hand works it, and show it again for the keyboard', async () => {
    const wrapper = mountTelegraph('across', 1)
    expect(wrapper.classes('is-by-pointer')).toBe(false)

    await wrapper.get('svg').trigger('pointerdown', {
      pointerId: 1,
      button: 0,
      ...pointerAt(20),
    })
    expect(wrapper.classes('is-by-pointer')).toBe(true)

    await wrapper.trigger('keydown', {
      key: 'Tab',
    })
    expect(wrapper.classes('is-by-pointer')).toBe(false)
  })

  it('should give the knob a flat bakelite body and the frame flat brass, the knob\'s shading in a part the wear leaves out', () => {
    // The wear reads each pixel's material from its colour: a gradient between the two bakelite tokens passes nearer
    // brass, paint and lamp glass, so the shading must stay out of what the wear reads
    vi.mocked(useDrawingWear).mockClear()
    const wrapper = mountTelegraph()

    expect(wrapper.get('.order-telegraph-knob').attributes('fill')).toBeUndefined()
    expect(wrapper.get('.order-telegraph-frame').attributes('fill')).toBeUndefined()
    const leftOut = vi.mocked(useDrawingWear).mock.calls[0]?.[2]?.leftOut ?? ''
    expect(wrapper.get('.order-telegraph-knob-shading').element.matches(leftOut)).toBe(true)
    expect(wrapper.get('.order-telegraph-knob-glint').element.matches(leftOut)).toBe(true)
  })

  it('should wear the handle as one moving part, the hub and the knob turning with it', () => {
    vi.mocked(useDrawingWear).mockClear()
    const wrapper = mountTelegraph()

    const moving = vi.mocked(useDrawingWear).mock.calls[0]?.[2]?.moving?.[0]?.part ?? ''
    const handle = wrapper.get(moving)
    expect(handle.find('.order-telegraph-frame').exists()).toBe(true)
    expect(handle.find('.order-telegraph-knob').exists()).toBe(true)
    expect(handle.find('.order-telegraph-hub').exists()).toBe(true)
  })

  describe('sound', () => {
    it('should knock as the handle settles in each order, and play nothing when it stays put', async () => {
      const {
        board, played,
      } = fakeBoard()
      const wrapper = mountTelegraph('across', 1, board)

      await wrapper.trigger('keydown', {
        key: 'ArrowRight',
      })
      await wrapper.setProps({
        modelValue: 2,
      })
      await wrapper.trigger('keydown', {
        key: 'End',
      })
      await wrapper.setProps({
        modelValue: 3,
      })
      await wrapper.trigger('keydown', {
        key: 'ArrowRight',
      })

      expect(played()).toEqual([
        'stop',
        'stop',
      ])
    })
  })
})
