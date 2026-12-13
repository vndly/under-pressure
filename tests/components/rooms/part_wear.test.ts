import {describe, it, expect} from 'vitest'
import {edgeDistances, materialOf, MATERIALS, PART_FINISH, partFinishOf, partMarksSteps, type Channels, type Material, type PartColors, type PartDrawing, type PartWear} from '@/components/rooms/part_wear'

const PAINT: Channels = [
  108,
  114,
  118,
]
const PANEL_SHADOW: Channels = [
  66,
  71,
  75,
]
const DIAL: Channels = [
  232,
  226,
  206,
]
const GLASS: Channels = [
  12,
  20,
  15,
]
const PLATE: Channels = [
  22,
  23,
  22,
]
const INK: Channels = [
  30,
  29,
  26,
]

/** The wear's colours, with a few tokens to read materials by */
const COLORS: PartColors = {
  light: [
    236,
    234,
    226,
  ],
  dark: PLATE,
  steel: [
    168,
    172,
    172,
  ],
  grime: [
    38,
    33,
    27,
  ],
  bakeliteLight: [
    118,
    96,
    80,
  ],
  ironLight: [
    170,
    176,
    178,
  ],
  aged: [
    170,
    128,
    66,
  ],
  engraving: [
    236,
    234,
    226,
  ],
  tokens: [
    {
      channels: PAINT,
      material: 'paint',
    },
    {
      channels: PANEL_SHADOW,
      material: 'paint',
    },
    {
      channels: DIAL,
      material: 'dial',
    },
    {
      channels: GLASS,
      material: 'glass',
    },
    {
      channels: PLATE,
      material: 'plate',
    },
    {
      channels: INK,
      material: 'ink',
    },
  ],
}

/**
 * A part drawn in one colour, filling its box but for a clear margin.
 * @param color Its colour.
 * @param width Its width, in CSS pixels.
 * @param height Its height.
 * @param ratio Device pixels per CSS pixel.
 * @param margin Clear pixels round it.
 */
function solidPart(color: Channels, width: number, height: number, ratio = 1, margin = 2): PartDrawing {
  const across = width * ratio
  const down = height * ratio
  const pixels = new Uint8ClampedArray(across * down * 4)
  for (let y = margin; y < down - margin; y++) {
    for (let x = margin; x < across - margin; x++) {
      const index = (y * across + x) * 4
      pixels[index] = color[0]
      pixels[index + 1] = color[1]
      pixels[index + 2] = color[2]
      pixels[index + 3] = 255
    }
  }
  return {
    pixels: pixels,
    width: across,
    height: down,
    ratio: ratio,
  }
}

/**
 * Works a part's marks out to the end.
 * @param drawing The part.
 * @param name Its name.
 * @param forced A material every pixel is taken for.
 */
function wearOf(drawing: PartDrawing, name: string, forced?: Material): PartWear | null {
  const steps = partMarksSteps(drawing, name, COLORS, forced === undefined ? {} : {
    forced: forced,
  })
  let step = steps.next()
  while (!step.done) {
    step = steps.next()
  }
  return step.value
}

describe('part_wear', () => {
  describe('materialOf', () => {
    it('should read a colour as the material of the nearest token', () => {
      expect(materialOf(110, 116, 120, COLORS)).toBe('paint')
      expect(materialOf(228, 222, 200, COLORS)).toBe('dial')
      expect(materialOf(14, 22, 16, COLORS)).toBe('glass')
    })

    it('should read a colour far from every token as some other material', () => {
      expect(materialOf(64, 150, 72, COLORS)).toBe('other')
    })
  })

  describe('edgeDistances', () => {
    /**
     * Three rows of pixels, each like the given one, so the middle row lies in from the outline.
     * @param materials Each pixel's material, across.
     * @param brightness Each pixel's brightness, across.
     */
    function rows(materials: Material[], brightness: number[]): {opaque: Uint8Array,
      materials: Uint8Array,
      brightness: Float32Array} {
      return {
        opaque: new Uint8Array(materials.length * 3).fill(1),
        materials: Uint8Array.from([
          ...materials,
          ...materials,
          ...materials,
        ].map((material) => MATERIALS.indexOf(material))),
        brightness: Float32Array.from([
          ...brightness,
          ...brightness,
          ...brightness,
        ]),
      }
    }

    it('should measure how far each pixel lies in from the outline', () => {
      const width = 9
      const height = 9
      const opaque = new Uint8Array(width * height).fill(1)
      const distance = edgeDistances(opaque, new Uint8Array(width * height), new Float32Array(width * height), width, height)

      expect(distance[0]).toBe(0)
      expect(distance[4 * width + 1]).toBe(1)
      expect(distance[4 * width + 4]).toBe(4)
    })

    it('should make an edge where two materials meet sharply, not where a gradient passes from one token to the next', () => {
      const sharp = rows([
        'paint',
        'paint',
        'paint',
        'plate',
        'plate',
        'plate',
      ], [
        0.45,
        0.45,
        0.45,
        0.09,
        0.09,
        0.09,
      ])
      const gradient = rows([
        'paint',
        'paint',
        'paint',
        'plate',
        'plate',
        'plate',
      ], [
        0.3,
        0.27,
        0.24,
        0.21,
        0.18,
        0.15,
      ])

      const sharpEdges = edgeDistances(sharp.opaque, sharp.materials, sharp.brightness, 6, 3)
      const gradientEdges = edgeDistances(gradient.opaque, gradient.materials, gradient.brightness, 6, 3)

      expect(sharpEdges[6 + 2]).toBe(0)
      expect(sharpEdges[6 + 3]).toBe(0)
      expect(gradientEdges[6 + 2]).toBeGreaterThan(0)
      expect(gradientEdges[6 + 3]).toBeGreaterThan(0)
    })

    it('should make no edge round a dial\'s numerals', () => {
      const numeral = rows([
        'dial',
        'dial',
        'dial',
        'ink',
        'dial',
        'dial',
        'dial',
      ], [
        0.9,
        0.9,
        0.9,
        0.1,
        0.9,
        0.9,
        0.9,
      ])

      expect(edgeDistances(numeral.opaque, numeral.materials, numeral.brightness, 7, 3)[7 + 2]).toBeGreaterThan(0)
    })
  })

  describe('partMarksSteps', () => {
    it('should wear a part the same way every time, and two parts each their own way', () => {
      const first = wearOf(solidPart(PAINT, 60, 40), 'Steam')
      const again = wearOf(solidPart(PAINT, 60, 40), 'Steam')
      const other = wearOf(solidPart(PAINT, 60, 40), 'Hull')

      expect(again).toEqual(first)
      expect(other).not.toEqual(first)
    })

    it('should leave a part too small to wear alone', () => {
      expect(wearOf(solidPart(PAINT, 3, 3, 1, 0), 'Tiny')).toBeNull()
    })

    it('should spot a cream face', () => {
      const wear = wearOf(solidPart(DIAL, 100, 100), 'Speed')

      expect(wear?.spots.length).toBeGreaterThan(0)
    })

    it('should chip paint and plates near their edges, a plate to its white core, but never glass', () => {
      const paint = wearOf(solidPart(PAINT, 120, 60), 'Hatch')
      const plate = wearOf(solidPart(PLATE, 120, 30), 'Fuel')
      const glass = wearOf(solidPart(GLASS, 120, 60), 'Chart')

      expect(paint?.chips.length).toBeGreaterThan(0)
      expect(paint?.chips.every(({
        chip,
      }) => Math.min(chip.x, chip.y, 120 - chip.x, 60 - chip.y) < 13)).toBe(true)
      expect(plate?.chips.every(({
        core,
      }) => core === 'core')).toBe(true)
      expect(glass?.chips).toEqual([])
    })

    it('should take every pixel for the material it is told, whatever its colour', () => {
      const wear = wearOf(solidPart(PAINT, 60, 40), 'Glass', 'glass')

      expect(wear?.chips).toEqual([])
    })

    it('should work in CSS pixels on a sharp screen, placing marks where they fall at 1×', () => {
      const sharp = wearOf(solidPart(PAINT, 60, 40, 2, 4), 'Lever')

      expect(sharp?.chips.every(({
        chip,
      }) => chip.x <= 60 && chip.y <= 40)).toBe(true)
    })

    it('should scratch a screen\'s glass, read as glass outright, less than glass read by its colour', () => {
      const lens = wearOf(solidPart(GLASS, 160, 120), 'Glass')
      const screen = wearOf(solidPart(GLASS, 160, 120), 'Glass', 'glass')

      expect(screen?.scratches.length).toBeLessThan(lens?.scratches.length ?? 0)
    })
  })

  describe('partFinishOf', () => {
    it('should halve every amount for a part read as glass outright, as a screen is', () => {
      const finish = partFinishOf({
        forced: 'glass',
      })

      for (const [
        key,
        amount,
      ] of Object.entries(PART_FINISH)) {
        expect(finish[key as keyof typeof PART_FINISH]).toBeCloseTo(amount / 2)
      }
    })

    it('should keep every amount for a part read by its colours, a lamp lens\'s glass included, or forced to another material', () => {
      expect(partFinishOf({})).toEqual(PART_FINISH)
      expect(partFinishOf({
        forced: 'paint',
      })).toEqual(PART_FINISH)
    })
  })
})
