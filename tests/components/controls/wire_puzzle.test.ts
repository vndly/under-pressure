import {describe, it, expect, vi, afterEach} from 'vitest'
import {mount} from '@vue/test-utils'
import type {DOMWrapper} from '@vue/test-utils'
import type {ControlFeel, SoundBoard} from '@/audio/sound_board'
import {SOUND_BOARD} from '@/audio/sound_board_key'
import WirePuzzle from '@/components/controls/wire_puzzle.vue'
import {useDrawingWear} from '@/components/rooms/part_paint'
import type * as PartPaint from '@/components/rooms/part_paint'
import {DEFAULT_LANGUAGE, setLanguage} from '@/language/language'

// The puzzle's wear is painted as usual, while the tests read the name it is kept under
vi.mock('@/components/rooms/part_paint', async (importOriginal) => {
  const original = await importOriginal<typeof PartPaint>()
  return {
    ...original,
    useDrawingWear: vi.fn(original.useDrawingWear),
  }
})

/**
 * Mounts a puzzle laid out at its drawing's own size at the top left of the screen, so screen pixels equal drawing units.
 * A sound board, when given, is handed down to it as the game screen hands down its own.
 */
function mountPuzzle(props: Record<string, unknown> = {}, sound: SoundBoard | null = null) {
  const wrapper = mount(WirePuzzle, {
    props: {
      wireCount: 4,
      seed: 1,
      ...props,
    },
    global: {
      provide: sound === null ? {} : {
        [SOUND_BOARD as symbol]: sound,
      },
    },
  })
  stubLayout(wrapper)
  return wrapper
}

/**
 * Returns the puzzle's box, the element its drawing and buttons are laid out in
 */
function boxOf(wrapper: ReturnType<typeof mountPuzzle>): HTMLDivElement {
  return wrapper.get<HTMLDivElement>('.wire-puzzle').element
}

/**
 * Lays the puzzle's box out on screen at its drawing's size, read from its aspect ratio
 */
function stubLayout(wrapper: ReturnType<typeof mountPuzzle>) {
  const box = boxOf(wrapper)
  const [
    width,
    height,
  ] = box.style.aspectRatio.split('/').map(Number)
  vi.spyOn(box, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, width, height))
}

/**
 * Returns the colour a wire or terminal button is for, from its name
 */
function colorOf(button: DOMWrapper<HTMLButtonElement>): string {
  return (button.attributes('aria-label') ?? '').split(/[ ,]/)[0]?.toLowerCase() ?? ''
}

/**
 * Returns the wire ends down the left, in order
 */
function wireEnds(wrapper: ReturnType<typeof mountPuzzle>) {
  return wrapper.findAll<HTMLButtonElement>('.wire-puzzle-end')
}

/**
 * Returns the terminals down the right, in order
 */
function terminals(wrapper: ReturnType<typeof mountPuzzle>) {
  return wrapper.findAll<HTMLButtonElement>('.wire-puzzle-terminal')
}

/**
 * Returns the wire end or terminal button for a colour
 */
function buttonFor(buttons: DOMWrapper<HTMLButtonElement>[], color: string): DOMWrapper<HTMLButtonElement> {
  const button = buttons.find((candidate) => colorOf(candidate) === color)
  if (!button) {
    throw new Error(`No button for ${color}`)
  }

  return button
}

/**
 * Returns the centre of a button on screen, from where its style places it over the drawing
 */
function centreOf(wrapper: ReturnType<typeof mountPuzzle>, button: DOMWrapper<HTMLButtonElement>): [number, number] {
  const bounds = boxOf(wrapper).getBoundingClientRect()
  const style = button.element.style
  const percent = (value: string) => Number.parseFloat(value) / 100

  return [
    (percent(style.left) + percent(style.width) / 2) * bounds.width,
    (percent(style.top) + percent(style.height) / 2) * bounds.height,
  ]
}

/**
 * Drags a wire end to a point on screen and lets go
 */
async function dragWire(wireEnd: DOMWrapper<HTMLButtonElement>, [
  x,
  y]: [number, number,
]) {
  await wireEnd.trigger('pointerdown', {
    pointerId: 1,
    clientX: 40,
    clientY: 0,
  })
  await wireEnd.trigger('pointermove', {
    pointerId: 1,
    clientX: x,
    clientY: y,
  })
  await wireEnd.trigger('pointerup', {
    pointerId: 1,
    clientX: x,
    clientY: y,
  })
}

/**
 * Connects every wire by choosing it and then its terminal
 */
async function connectAll(wrapper: ReturnType<typeof mountPuzzle>) {
  for (const wireEnd of wireEnds(wrapper)) {
    await wireEnd.trigger('click')
    await buttonFor(terminals(wrapper), colorOf(wireEnd)).trigger('click')
  }
}

/**
 * Returns a wire end, and a terminal of another colour
 */
function wireAndWrongTerminal(wrapper: ReturnType<typeof mountPuzzle>, wireIndex: number): [DOMWrapper<HTMLButtonElement>, DOMWrapper<HTMLButtonElement>] {
  const wireEnd = wireEnds(wrapper)[wireIndex]
  const wrongTerminal = terminals(wrapper).find((terminal) => wireEnd && colorOf(terminal) !== colorOf(wireEnd))
  if (!wireEnd || !wrongTerminal) {
    throw new Error('No wires')
  }

  return [
    wireEnd,
    wrongTerminal,
  ]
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

/**
 * Returns whether the wire of a colour is in its terminal
 */
function isConnected(wrapper: ReturnType<typeof mountPuzzle>, color: string): boolean {
  return buttonFor(wireEnds(wrapper), color).attributes('aria-label') === `${color[0]?.toUpperCase()}${color.slice(1)} wire, connected`
}

describe('WirePuzzle', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    setLanguage(DEFAULT_LANGUAGE)
  })

  it('should name its wires and terminals in Spanish, a wire read out as connected once in its terminal', async () => {
    setLanguage('es')
    const wrapper = mountPuzzle()
    const wireEnd = wireEnds(wrapper)[0]
    if (!wireEnd) {
      throw new Error('No wires')
    }
    const colorWord = (wireEnd.attributes('aria-label') ?? '').replace('Cable ', '')
    const terminal = terminals(wrapper).find((candidate) => candidate.attributes('aria-label') === `Borne ${colorWord}`)
    if (!terminal) {
      throw new Error(`No terminal for ${colorWord}`)
    }

    expect(wireEnds(wrapper).map((button) => button.attributes('aria-label'))).toEqual(wireEnds(wrapper).map(() => expect.stringMatching(/^Cable [a-z]+$/)))
    await wireEnd.trigger('click')
    await terminal.trigger('click')

    expect(wireEnd.attributes('aria-label')).toBe(`Cable ${colorWord}, conectado`)
  })

  it('should show as many wires and terminals as asked, in distinct colours, the same on both sides', () => {
    const wrapper = mountPuzzle({
      wireCount: 5,
    })

    const wireColors = wireEnds(wrapper).map(colorOf)
    const terminalColors = terminals(wrapper).map(colorOf)
    expect(wireColors).toHaveLength(5)
    expect(new Set(wireColors).size).toBe(5)
    expect([...terminalColors].sort()).toEqual([...wireColors].sort())
  })

  // Every seed and wire count is checked in wire_layout.test.ts; this checks the box shows that layout
  it('should never put the terminals in the same order as the wires', () => {
    for (let wireCount = 2; wireCount <= 3; wireCount++) {
      for (let seed = 0; seed < 20; seed++) {
        const wrapper = mount(WirePuzzle, {
          props: {
            wireCount: wireCount,
            seed: seed,
          },
        })
        expect(terminals(wrapper).map(colorOf)).not.toEqual(wireEnds(wrapper).map(colorOf))
        wrapper.unmount()
      }
    }
  })

  it('should lay out the same puzzle for the same seed, and vary it with the seed', () => {
    const layoutFor = (seed: number) => {
      const wrapper = mountPuzzle({
        wireCount: 6,
        seed: seed,
      })
      return [
        ...wireEnds(wrapper).map(colorOf),
        ...terminals(wrapper).map(colorOf),
      ].join(' ')
    }

    expect(layoutFor(42)).toBe(layoutFor(42))
    expect(new Set([
      1,
      2,
      3,
      4,
      5,
    ].map(layoutFor)).size).toBeGreaterThan(1)
  })

  it('should keep its wear under a name of its own for each order of the terminals, whose colours the wear is read from', () => {
    /**
     * Mounts a puzzle and returns its terminals' colours and the name its wear is kept under
     */
    const wornAs = (seed: number) => {
      vi.mocked(useDrawingWear).mockClear()
      const wrapper = mountPuzzle({
        seed: seed,
      })
      const name = vi.mocked(useDrawingWear).mock.calls[0]?.[1]()
      const order = terminals(wrapper).map(colorOf).join(' ')
      wrapper.unmount()
      return {
        order: order,
        name: name,
      }
    }

    const first = wornAs(1)
    const other = [
      2,
      3,
      4,
      5,
    ].map(wornAs).find((worn) => worn.order !== first.order)
    expect(other).toBeDefined()
    expect(other?.name).not.toBe(first.name)
    expect(wornAs(1).name).toBe(first.name)
  })

  it('should keep the wire count between two and eight', () => {
    expect(wireEnds(mountPuzzle({
      wireCount: 9,
    }))).toHaveLength(8)
    expect(wireEnds(mountPuzzle({
      wireCount: 1,
    }))).toHaveLength(2)
  })

  it('should connect a chosen wire to the terminal of its colour', async () => {
    const wrapper = mountPuzzle()
    const wireEnd = wireEnds(wrapper)[0]
    if (!wireEnd) {
      throw new Error('No wires')
    }
    const color = colorOf(wireEnd)

    await wireEnd.trigger('click')
    expect(wireEnd.attributes('aria-pressed')).toBe('true')
    await buttonFor(terminals(wrapper), color).trigger('click')

    expect(isConnected(wrapper, color)).toBe(true)
    expect(wireEnd.attributes('disabled')).toBeDefined()
    expect(buttonFor(terminals(wrapper), color).attributes('disabled')).toBeDefined()
    expect(wrapper.emitted('solved')).toBeUndefined()
  })

  it('should spring a chosen wire back when a terminal of another colour is clicked', async () => {
    const wrapper = mountPuzzle()
    const wireEnd = wireEnds(wrapper)[0]
    const wrongTerminal = terminals(wrapper).find((terminal) => wireEnd && colorOf(terminal) !== colorOf(wireEnd))
    if (!wireEnd || !wrongTerminal) {
      throw new Error('No wires')
    }

    await wireEnd.trigger('click')
    await wrongTerminal.trigger('click')

    expect(isConnected(wrapper, colorOf(wireEnd))).toBe(false)
    expect(wireEnd.attributes('aria-pressed')).toBe('false')
  })

  it('should put a chosen wire down when it is clicked again', async () => {
    const wrapper = mountPuzzle()
    const wireEnd = wireEnds(wrapper)[0]

    await wireEnd?.trigger('click')
    await wireEnd?.trigger('click')

    expect(wireEnd?.attributes('aria-pressed')).toBe('false')
  })

  it('should do nothing when a terminal is clicked with no wire chosen', async () => {
    const wrapper = mountPuzzle()

    for (const terminal of terminals(wrapper)) {
      await terminal.trigger('click')
    }

    expect(wireEnds(wrapper).every((wireEnd) => wireEnd.attributes('disabled') === undefined)).toBe(true)
  })

  it('should report solved once, when the last wire is connected', async () => {
    const wrapper = mountPuzzle({
      wireCount: 3,
    })

    await connectAll(wrapper)
    await connectAll(wrapper)

    expect(wrapper.emitted('solved')).toHaveLength(1)
    expect(wireEnds(wrapper).every((wireEnd) => wireEnd.attributes('disabled') !== undefined)).toBe(true)
  })

  it('should connect a wire dragged onto the terminal of its colour', async () => {
    const wrapper = mountPuzzle()
    const wireEnd = wireEnds(wrapper)[1]
    if (!wireEnd) {
      throw new Error('No wires')
    }
    const color = colorOf(wireEnd)

    await dragWire(wireEnd, centreOf(wrapper, buttonFor(terminals(wrapper), color)))

    expect(isConnected(wrapper, color)).toBe(true)
  })

  it('should spring a wire back when dropped on a terminal of another colour', async () => {
    const wrapper = mountPuzzle()
    const wireEnd = wireEnds(wrapper)[1]
    const wrongTerminal = terminals(wrapper).find((terminal) => wireEnd && colorOf(terminal) !== colorOf(wireEnd))
    if (!wireEnd || !wrongTerminal) {
      throw new Error('No wires')
    }

    await dragWire(wireEnd, centreOf(wrapper, wrongTerminal))

    expect(isConnected(wrapper, colorOf(wireEnd))).toBe(false)
  })

  it('should spring a wire back when dropped in empty space', async () => {
    const wrapper = mountPuzzle()
    const wireEnd = wireEnds(wrapper)[0]
    if (!wireEnd) {
      throw new Error('No wires')
    }

    await dragWire(wireEnd, [
      100,
      40,
    ])

    expect(isConnected(wrapper, colorOf(wireEnd))).toBe(false)
    expect(wrapper.findAll('.wire-puzzle-plug').length).toBe(4)
  })

  it('should draw the wire to the pointer while it is dragged', async () => {
    const wrapper = mountPuzzle()
    const wireEnd = wireEnds(wrapper)[0]

    await wireEnd?.trigger('pointerdown', {
      pointerId: 1,
      clientX: 40,
      clientY: 24,
    })
    await wireEnd?.trigger('pointermove', {
      pointerId: 1,
      clientX: 110,
      clientY: 70,
    })

    const plugs = wrapper.findAll('.wire-puzzle-plug').map((plug) => plug.element.parentElement?.getAttribute('transform'))
    expect(plugs).toContain('translate(110 70)')
    expect(wireEnd?.element.hasPointerCapture(1)).toBe(true)
  })

  it('should not count a press that barely moves as a drag', async () => {
    const wrapper = mountPuzzle()
    const wireEnd = wireEnds(wrapper)[0]

    await wireEnd?.trigger('pointerdown', {
      pointerId: 1,
      clientX: 40,
      clientY: 24,
    })
    await wireEnd?.trigger('pointermove', {
      pointerId: 1,
      clientX: 42,
      clientY: 25,
    })
    await wireEnd?.trigger('pointerup', {
      pointerId: 1,
      clientX: 42,
      clientY: 25,
    })
    await wireEnd?.trigger('click')

    expect(wireEnd?.attributes('aria-pressed')).toBe('true')
  })

  it('should ignore the click that follows the release of a drag', async () => {
    const wrapper = mountPuzzle()
    const wireEnd = wireEnds(wrapper)[0]
    if (!wireEnd) {
      throw new Error('No wires')
    }

    await dragWire(wireEnd, [
      100,
      40,
    ])
    await wireEnd.trigger('click')

    expect(wireEnd.attributes('aria-pressed')).toBe('false')
  })

  it('should start afresh when the seed changes', async () => {
    const wrapper = mountPuzzle()
    await connectAll(wrapper)

    await wrapper.setProps({
      seed: 2,
    })
    stubLayout(wrapper)

    expect(wireEnds(wrapper).some((wireEnd) => wireEnd.attributes('disabled') !== undefined)).toBe(false)
    await connectAll(wrapper)
    expect(wrapper.emitted('solved')).toHaveLength(2)
  })

  it('should start afresh when the wire count changes', async () => {
    const wrapper = mountPuzzle()
    const wireEnd = wireEnds(wrapper)[0]
    if (!wireEnd) {
      throw new Error('No wires')
    }
    await wireEnd.trigger('click')
    await buttonFor(terminals(wrapper), colorOf(wireEnd)).trigger('click')

    await wrapper.setProps({
      wireCount: 3,
    })

    expect(wireEnds(wrapper)).toHaveLength(3)
    expect(wireEnds(wrapper).some((end) => end.attributes('disabled') !== undefined)).toBe(false)
  })

  describe('feel', () => {
    it('should seat a wire with a sound when it goes into its terminal, chosen or dragged', async () => {
      const {
        board,
        played,
      } = fakeBoard()
      const wrapper = mountPuzzle({}, board)
      const [
        chosen,
        dragged,
      ] = wireEnds(wrapper)
      if (!chosen || !dragged) {
        throw new Error('No wires')
      }

      await chosen.trigger('click')
      await buttonFor(terminals(wrapper), colorOf(chosen)).trigger('click')
      expect(played()).toEqual(['seated'])

      await dragWire(dragged, centreOf(wrapper, buttonFor(terminals(wrapper), colorOf(dragged))))
      expect(isConnected(wrapper, colorOf(dragged))).toBe(true)
      expect(played()).toEqual([
        'seated',
        'seated',
      ])
    })

    it('should refuse a wire with a sound when it is tried on a terminal of another colour, chosen or dragged', async () => {
      const {
        board,
        played,
      } = fakeBoard()
      const wrapper = mountPuzzle({}, board)
      const [
        wireEnd,
        wrongTerminal,
      ] = wireAndWrongTerminal(wrapper, 0)

      await wireEnd.trigger('click')
      await wrongTerminal.trigger('click')
      expect(played()).toEqual(['refused'])

      await dragWire(wireEnd, centreOf(wrapper, wrongTerminal))
      expect(played()).toEqual([
        'refused',
        'refused',
      ])
    })

    it('should play nothing when a wire is dropped in empty space or a terminal is clicked with no wire chosen', async () => {
      const {
        board,
        played,
      } = fakeBoard()
      const wrapper = mountPuzzle({}, board)
      const [wireEnd] = wireEnds(wrapper)
      if (!wireEnd) {
        throw new Error('No wires')
      }

      await dragWire(wireEnd, [
        100,
        40,
      ])
      for (const terminal of terminals(wrapper)) {
        await terminal.trigger('click')
      }

      expect(played()).toEqual([])
    })

    it('should work silently on a screen that hands down no sound board', async () => {
      const wrapper = mountPuzzle()
      const [
        wireEnd,
        wrongTerminal,
      ] = wireAndWrongTerminal(wrapper, 0)

      await wireEnd.trigger('click')
      await wrongTerminal.trigger('click')
      await connectAll(wrapper)

      expect(wrapper.emitted('solved')).toHaveLength(1)
    })
  })

  it('should let no wire be moved while disabled', () => {
    const wrapper = mountPuzzle({
      disabled: true,
    })

    expect(wireEnds(wrapper).every((wireEnd) => wireEnd.attributes('disabled') !== undefined)).toBe(true)
    expect(terminals(wrapper).every((terminal) => terminal.attributes('disabled') !== undefined)).toBe(true)
  })
})
