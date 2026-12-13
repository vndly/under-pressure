/**
 * The worn look of every part beyond the panels and the walls, worked out without drawing it: each pixel of a part's
 * drawing is told which material it is by its colour, and each material wears its own way. Paint wears as the panels
 * do (rubbed at its edges, the bottom most, chipped and scratched); bakelite is rubbed shiny and scuffed; cream dial
 * faces and cards go yellow, with spots; black plates chip to their white core; glass is smudged and dusty; grime
 * gathers low and in the edges of all of them. The amounts are the ones picked in the wear on every part review.
 */
import {seedOf, smoothstep, type Chip, type Scratch, type Streak} from '@/components/rooms/panel_wear'
import {Random} from '@/game/random'

/** How worn the parts are, each amount from 0 to 1 */
export const PART_FINISH = {
  edges: 0.2, // paint rubbed off the edges
  chips: 0.65, // flakes knocked out of paint, plates and bakelite
  scratches: 0.6, // fine scratches
  grime: 0.5, // dirt and grease, low on a part and in its edges
  rust: 0.05, // rust in the chips and streaks running down
  age: 0.3, // cream faces and cards gone yellow, with spots
  smudges: 0.4, // glass smudged and dusty
  relief: 0.18, // how deep the painted parts' wrinkle reads, laid over the panels' tile at this share of 0.6: 30% of the review's, as set for the wrinkle paint in the wear lab
} as const

/** How worn a part is, each amount from 0 to 1 */
export type PartFinish = Record<keyof typeof PART_FINISH, number>

const SCREEN_GLASS_SHARE = 0.5 // the share of the parts' wear on a screen's glass, as set for the screens' glass in the wear lab

/** How worn a screen's glass is: the glass of the sonar scope, the loading screen's scope and the crew code field */
const SCREEN_GLASS_FINISH: PartFinish = {
  edges: PART_FINISH.edges * SCREEN_GLASS_SHARE,
  chips: PART_FINISH.chips * SCREEN_GLASS_SHARE,
  scratches: PART_FINISH.scratches * SCREEN_GLASS_SHARE,
  grime: PART_FINISH.grime * SCREEN_GLASS_SHARE,
  rust: PART_FINISH.rust * SCREEN_GLASS_SHARE,
  age: PART_FINISH.age * SCREEN_GLASS_SHARE,
  smudges: PART_FINISH.smudges * SCREEN_GLASS_SHARE,
  relief: PART_FINISH.relief * SCREEN_GLASS_SHARE,
}

/** What a pixel of a part is made of */
export type Material = 'paint' | 'brass' | 'bakelite' | 'dial' | 'ink' | 'plate' | 'iron' | 'steel' | 'glass' | 'lit' | 'other'

/** Every material, in the order their numbers follow */
export const MATERIALS: readonly Material[] = [
  'paint',
  'brass',
  'bakelite',
  'dial',
  'ink',
  'plate',
  'iron',
  'steel',
  'glass',
  'lit',
  'other',
]

/** The material each colour token is; a pixel is the material of the token nearest its colour */
export const TOKEN_MATERIALS: Record<string, Material> = {
  '--color-panel': 'paint',
  '--color-panel-shadow': 'paint',
  '--color-panel-highlight': 'paint',
  '--color-cabinet-red': 'paint',
  '--color-cabinet-red-dark': 'paint',
  '--color-cabinet-red-light': 'paint',
  '--color-brass': 'brass',
  '--color-brass-dark': 'brass',
  '--color-bakelite': 'bakelite',
  '--color-bakelite-light': 'bakelite',
  '--color-dial': 'dial',
  '--color-ink': 'ink',
  '--color-engraving': 'ink',
  '--color-plate': 'plate',
  '--color-cast-iron': 'iron',
  '--color-cast-iron-dark': 'iron',
  '--color-cast-iron-light': 'iron',
  '--color-steel': 'steel',
  '--color-steel-dark': 'steel',
  '--color-bare-steel': 'steel',
  '--color-copper': 'steel',
  '--color-copper-dark': 'steel',
  '--color-lamp-off': 'glass',
  '--color-scope': 'glass',
  '--color-cabinet-glass': 'glass',
  '--color-shield-glass': 'glass',
  '--color-alarm': 'lit',
  '--color-lamp': 'lit',
  '--color-ok': 'lit',
  '--color-phosphor': 'lit',
  '--color-copper-light': 'lit',
}

const FARTHEST_COLOUR = 70 // a pixel further than this from every token's colour is some other material
const EDGE_STEP = 0.09 // the least change of brightness where two materials meet that makes an edge, so a gradient between two tokens doesn't
const ROWS_A_STEP = 8 // rows worked out between pauses

/** A colour's red, green and blue, from 0 to 255 */
export type Channels = readonly [number, number, number]

/** The colours the wear is painted in, and the tokens' colours a pixel's material is read from */
export interface PartColors {
  light: Channels // light on paint and glass
  dark: Channels // shade
  steel: Channels // bare steel
  grime: Channels
  bakeliteLight: Channels // bakelite rubbed shiny
  ironLight: Channels // cast iron rubbed bright
  aged: Channels // cream gone yellow
  engraving: Channels // a black plate's white core
  tokens: {channels: Channels,
    material: Material}[] // each token's colour and material
}

/** A part as drawn: its pixels, in device pixels */
export interface PartDrawing {
  pixels: Uint8ClampedArray // red, green, blue and alpha of each pixel, row by row
  width: number // in device pixels
  height: number
  ratio: number // device pixels per CSS pixel
}

/** How to read a part's materials where its colours say too little */
export interface MaterialReading {
  forced?: Material // every pixel is this material, such as the glass of a screen
  remap?: Partial<Record<Material, Material>> // a material its colours read as, taken for another: the crank wheel's dark grey is cast iron, not paint
}

/**
 * How worn a part read a given way is: a screen's glass, read as glass outright, at half the parts' amounts; every
 * other part, a lamp lens read as glass by its colour included, at the parts' amounts.
 * @param reading How the part's materials are read.
 */
export function partFinishOf(reading: MaterialReading): PartFinish {
  return reading.forced === 'glass' ? SCREEN_GLASS_FINISH : PART_FINISH
}

/** A chip knocked out of a part, and what shows through it */
export interface PartChip {
  chip: Chip
  core: 'steel' | 'rust' | 'core' | 'bakelite' // bare steel, rust, a plate's white core, or lighter bakelite
}

/** A spot on a cream face or card */
export interface Spot {
  x: number // its centre, in CSS pixels
  y: number
  radius: number
}

/** The wear of one part */
export interface PartWear {
  pixels: Uint8ClampedArray<ArrayBuffer> // the worn paint, grime and smudges, pixel by pixel, clear where untouched
  painted: Uint8Array // 1 where the part is painted, for the wrinkle
  chips: PartChip[]
  scratches: Scratch[] // all light, but those on paint and plates marked deep, which cut to what is under
  spots: Spot[]
  streaks: Streak[]
}

/**
 * Hashes a lattice point and a seed to a number from 0 to 1.
 * @param x Across.
 * @param y Down.
 * @param seed Which noise.
 */
function hash(x: number, y: number, seed: number): number {
  let mixed = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2147483647)
  mixed = Math.imul(mixed ^ (mixed >>> 13), 1274126177)
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967296
}

/**
 * Smooth value noise from 0 to 1, endless and unwrapped.
 * @param u Across, in cells.
 * @param v Down, in cells.
 * @param seed Which noise.
 */
export function valueNoise(u: number, v: number, seed: number): number {
  const cellX = Math.floor(u)
  const cellY = Math.floor(v)
  const fx = u - cellX
  const fy = v - cellY
  const tx = fx * fx * (3 - 2 * fx)
  const ty = fy * fy * (3 - 2 * fy)
  const topLeft = hash(cellX, cellY, seed)
  const topRight = hash(cellX + 1, cellY, seed)
  const bottomLeft = hash(cellX, cellY + 1, seed)
  const bottomRight = hash(cellX + 1, cellY + 1, seed)
  const top = topLeft + (topRight - topLeft) * tx
  return top + (bottomLeft + (bottomRight - bottomLeft) * tx - top) * ty
}

/**
 * Fractal noise from 0 to 1.
 * @param x Across, in CSS pixels.
 * @param y Down.
 * @param frequency Cells per CSS pixel.
 * @param seed Which noise.
 */
function fbm(x: number, y: number, frequency: number, seed: number): number {
  const u = x * frequency
  const v = y * frequency
  return valueNoise(u, v, seed) * 0.6 + valueNoise(u * 2.1, v * 2.1, seed + 1) * 0.3 + valueNoise(u * 4.3, v * 4.3, seed + 2) * 0.1
}

/**
 * Keeps a number between 0 and 1.
 * @param value The number.
 */
function unit(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/**
 * The material of the token nearest a colour, or other where none is near.
 * @param red The colour's red.
 * @param green Its green.
 * @param blue Its blue.
 * @param colors The tokens' colours.
 */
export function materialOf(red: number, green: number, blue: number, colors: PartColors): Material {
  let nearest: Material = 'other'
  let nearestDistance = FARTHEST_COLOUR * FARTHEST_COLOUR
  for (const token of colors.tokens) {
    const distance = (red - token.channels[0]) ** 2 + (green - token.channels[1]) ** 2 + (blue - token.channels[2]) ** 2
    if (distance < nearestDistance) {
      nearestDistance = distance
      nearest = token.material
    }
  }
  return nearest
}

/**
 * How far each pixel lies from the nearest edge, in device pixels: the part's outline, or a sharp meeting of two
 * materials (ink and lamp light aside, so a dial's numerals and a lit lens make no edges). Clear pixels are far.
 * @param opaque 1 where the part is drawn.
 * @param materials Each pixel's material, by its number.
 * @param brightness Each pixel's brightness, from 0 to 1.
 * @param width Pixels across.
 * @param height Pixels down.
 */
export function edgeDistances(opaque: Uint8Array, materials: Uint8Array, brightness: Float32Array, width: number, height: number): Float32Array {
  const ink = MATERIALS.indexOf('ink')
  const lit = MATERIALS.indexOf('lit')
  const distance = new Float32Array(width * height).fill(Number.MAX_VALUE)
  /**
   * Whether a pixel's material makes edges where it meets another.
   * @param index The pixel.
   */
  const edging = (index: number): boolean => materials[index] !== ink && materials[index] !== lit
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      if (opaque[index] !== 1) {
        continue
      }
      let edge = x === 0 || y === 0 || x === width - 1 || y === height - 1
      for (const next of [
        index - 1,
        index + 1,
        index - width,
        index + width,
      ]) {
        if (edge) {
          break
        }
        if (opaque[next] !== 1) {
          edge = true
        } else if (edging(index) && edging(next) && materials[next] !== materials[index]) {
          edge = Math.abs((brightness[next] ?? 0) - (brightness[index] ?? 0)) > EDGE_STEP
        }
      }
      if (edge) {
        distance[index] = 0
      }
    }
  }
  // Two passes of a chamfer distance, forward then back
  const diagonal = Math.SQRT2
  /**
   * Shortens a pixel's distance through a neighbour, where that neighbour is inside the drawing.
   * @param index The pixel.
   * @param next The neighbour.
   * @param step How far the neighbour is.
   */
  const through = (index: number, next: number, step: number): void => {
    distance[index] = Math.min(distance[index] ?? 0, (distance[next] ?? Number.MAX_VALUE) + step)
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      if (x > 0) {
        through(index, index - 1, 1)
      }
      if (y > 0) {
        through(index, index - width, 1)
        if (x > 0) {
          through(index, index - width - 1, diagonal)
        }
        if (x < width - 1) {
          through(index, index - width + 1, diagonal)
        }
      }
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const index = y * width + x
      if (x < width - 1) {
        through(index, index + 1, 1)
      }
      if (y < height - 1) {
        through(index, index + width, 1)
        if (x < width - 1) {
          through(index, index + width + 1, diagonal)
        }
        if (x > 0) {
          through(index, index + width - 1, diagonal)
        }
      }
    }
  }
  return distance
}

/**
 * The wear of one part, worked out a few rows a step so a caller can let frames go by between steps; returns the
 * wear once done, or null for a part too small to wear.
 * @param drawing The part as drawn.
 * @param name Names the part, so each part wears its own way, and the same way every time.
 * @param colors The colours to paint in and to read materials by.
 * @param reading How to read the part's materials where its colours say too little.
 */
export function* partWearSteps(drawing: PartDrawing, name: string, colors: PartColors, reading: MaterialReading = {}): Generator<undefined, PartWear | null, undefined> {
  const read = yield* readingSteps(drawing, colors, reading)
  if (read === null) {
    return null
  }
  const {
    opaque, materials, distance,
  } = read
  const {
    width, height, ratio,
  } = drawing
  const count = width * height

  const seed = seedOf(name) % 100000
  const finish = partFinishOf(reading)
  const out = new Uint8ClampedArray(count * 4)
  const painted = new Uint8Array(count)
  const cssHeight = height / ratio
  let red = 0
  let green = 0
  let blue = 0
  let alpha = 0
  /**
   * Lays a colour over what the pixel has so far.
   * @param color The colour.
   * @param coverage How much of it, from 0 to 1.
   */
  const lay = (color: Channels, coverage: number): void => {
    if (coverage <= 0.002) {
      return
    }
    const share = Math.min(1, coverage)
    red = color[0] * share + red * (1 - share)
    green = color[1] * share + green * (1 - share)
    blue = color[2] * share + blue * (1 - share)
    alpha = share + alpha * (1 - share)
  }
  for (let py = 0; py < height; py++) {
    if (py % ROWS_A_STEP === ROWS_A_STEP - 1) {
      yield
    }
    const y = (py + 0.5) / ratio
    const low = (y / cssHeight) ** 1.7
    for (let px = 0; px < width; px++) {
      const index = py * width + px
      if (opaque[index] !== 1) {
        continue
      }
      const x = (px + 0.5) / ratio
      const reach = (distance[index] ?? 0) / ratio
      const material = MATERIALS[materials[index] ?? 0] ?? 'other'
      red = 0
      green = 0
      blue = 0
      alpha = 0

      // Grime low on the part, in its edges, smeared by hands; less on glass and lit lenses
      const cloud = fbm(x, y, 0.035, seed)
      const smear = fbm(x, y * 0.3, 0.09, seed + 5)
      const grime = (0.08 + 0.55 * low * cloud + 0.5 * Math.exp(-reach / 4) * smear + 0.25 * cloud * cloud * smear) * finish.grime * 0.75
      lay(colors.grime, Math.min(0.6, material === 'glass' || material === 'lit' ? grime * 0.55 : grime))

      // Rubbed at the edges as the panels are: the bottom most, the top edge hardly
      const edge = Math.exp(-reach / (1.2 + 3.5 * finish.edges))
      const patchy = unit((fbm(x, y, 0.1, seed + 9) - 0.5) * 2.4 + 0.5)
      const fine = valueNoise(x * 0.7, y * 0.7, seed + 13)
      let side = 1
      if (y > cssHeight * 0.7) {
        side = 1.3
      } else if (y <= reach + 0.5) {
        side = 0.55
      }
      const worn = edge * finish.edges * side * (0.08 + 1.5 * patchy ** 3) + (fine - 0.5) * 0.12 * edge
      switch (material) {
        case 'paint':
          painted[index] = 1
          lay(colors.light, smoothstep(0.2, 0.45, worn) * 0.12)
          lay(colors.dark, (smoothstep(0.43, 0.5, worn) - smoothstep(0.5, 0.53, worn)) * 0.4)
          lay(colors.steel, smoothstep(0.5, 0.53, worn) * 0.95)
          break
        case 'brass':
          lay(colors.light, smoothstep(0.2, 0.7, worn) * 0.3)
          break
        case 'bakelite':
          lay(colors.bakeliteLight, smoothstep(0.15, 0.55, worn) * 0.4)
          lay(colors.bakeliteLight, finish.scratches * smoothstep(0.82, 0.9, valueNoise(x * 0.9, y * 0.12, seed + 31)) * 0.3)
          break
        case 'dial': {
          const age = finish.age * (0.1 + 0.5 * Math.exp(-reach / 9) * (0.4 + fbm(x, y, 0.05, seed + 41)) + 0.15 * low)
          lay(colors.aged, Math.min(0.55, age * 0.7))
          const stain = fbm(x, y, 0.06, seed + 43)
          lay(colors.aged, finish.age * smoothstep(0.66, 0.7, stain) * 0.18 * (1 - smoothstep(0.7, 0.8, stain) * 0.5))
          break
        }
        case 'plate':
          lay(colors.engraving, smoothstep(0.64, 0.7, worn) * 0.7)
          lay(colors.light, finish.scratches * smoothstep(0.86, 0.92, valueNoise(x * 0.12, y * 0.9, seed + 51)) * 0.14)
          break
        case 'iron':
          lay(colors.ironLight, smoothstep(0.2, 0.6, worn) * 0.45)
          break
        case 'glass': {
          const swirl = fbm(x + fbm(x, y, 0.05, seed + 91) * 30, y, 0.07, seed + 93)
          lay(colors.light, finish.smudges * smoothstep(0.55, 0.85, swirl) * 0.13)
          lay(colors.light, finish.smudges * smoothstep(0.93, 0.97, valueNoise(x * 1.7, y * 1.7, seed + 95)) * 0.35)
          break
        }
        default:
          break
      }
      if (alpha > 0) {
        out[index * 4] = red / alpha
        out[index * 4 + 1] = green / alpha
        out[index * 4 + 2] = blue / alpha
        out[index * 4 + 3] = alpha * 255
      }
    }
  }

  return {
    pixels: out,
    painted: painted,
    ...marksOf(drawing, name, finish, opaque, materials, distance),
  }
}

/**
 * A part's chips, scratches, spots and streaks, placed as partWearSteps places them, worked out a few steps at a time
 * so a caller can let frames go by between steps; returns them once done, or null for a part too small to wear. The
 * graphics card works the rest of the wear out.
 * @param drawing The part as drawn.
 * @param name Names the part, so each part wears its own way, and the same way every time.
 * @param colors The colours to read materials by.
 * @param reading How to read the part's materials where its colours say too little.
 */
export function* partMarksSteps(drawing: PartDrawing, name: string, colors: PartColors, reading: MaterialReading = {}): Generator<undefined, Omit<PartWear, 'pixels' | 'painted'> | null, undefined> {
  const read = yield* readingSteps(drawing, colors, reading)
  return read === null ? null : marksOf(drawing, name, partFinishOf(reading), read.opaque, read.materials, read.distance)
}

/**
 * Reads a part's drawing: which pixels are drawn, each one's material, and its distance from the nearest edge, a few
 * steps at a time; null for a part too small to wear.
 * @param drawing The part as drawn.
 * @param colors The colours to read materials by.
 * @param reading How to read the part's materials where its colours say too little.
 */
function* readingSteps(drawing: PartDrawing, colors: PartColors, reading: MaterialReading): Generator<undefined, {opaque: Uint8Array,
  materials: Uint8Array,
  distance: Float32Array} | null, undefined> {
  const {
    pixels, width, height,
  } = drawing
  if (width < 4 || height < 4) {
    return null
  }
  const count = width * height
  const opaque = new Uint8Array(count)
  const materials = new Uint8Array(count)
  const brightness = new Float32Array(count)
  const known = new Map<number, number>()
  for (let index = 0; index < count; index++) {
    if ((pixels[index * 4 + 3] ?? 0) <= 110) {
      continue
    }
    opaque[index] = 1
    const red = pixels[index * 4] ?? 0
    const green = pixels[index * 4 + 1] ?? 0
    const blue = pixels[index * 4 + 2] ?? 0
    const key = (red << 16) | (green << 8) | blue
    let material = known.get(key)
    if (material === undefined) {
      const read = reading.forced ?? materialOf(red, green, blue, colors)
      material = MATERIALS.indexOf(reading.remap?.[read] ?? read)
      known.set(key, material)
    }
    materials[index] = material
    brightness[index] = (0.3 * red + 0.59 * green + 0.11 * blue) / 255
  }
  yield
  const distance = edgeDistances(opaque, materials, brightness, width, height)
  yield
  return {
    opaque: opaque,
    materials: materials,
    distance: distance,
  }
}

/**
 * The chips, scratches, spots and streaks on a part, each placed on a pixel of the material it belongs to.
 * @param drawing The part as drawn.
 * @param name Names the part.
 * @param finish How worn it is.
 * @param opaque 1 where the part is drawn.
 * @param materials Each pixel's material, by its number.
 * @param distance Each pixel's distance from the nearest edge, in device pixels.
 */
function marksOf(drawing: PartDrawing, name: string, finish: PartFinish, opaque: Uint8Array, materials: Uint8Array, distance: Float32Array): Omit<PartWear, 'pixels' | 'painted'> {
  const {
    width, height, ratio,
  } = drawing
  const random = new Random(seedOf(`${name}-marks`))
  const cssWidth = width / ratio
  const cssHeight = height / ratio
  const area = cssWidth * cssHeight
  /**
   * A pixel of the part that passes a test, tried a number of times at random, in CSS pixels; null where none was
   * found.
   * @param test Whether a pixel will do, given its material and its distance from an edge in CSS pixels.
   * @param tries How many pixels to try.
   */
  const pick = (test: (material: Material, reach: number) => boolean, tries = 40): {x: number,
    y: number,
    material: Material} | null => {
    for (let attempt = 0; attempt < tries; attempt++) {
      const px = Math.floor(random.next() * width)
      const py = Math.floor(random.next() * height)
      const index = py * width + px
      const material = MATERIALS[materials[index] ?? 0] ?? 'other'
      if (opaque[index] === 1 && test(material, (distance[index] ?? 0) / ratio)) {
        return {
          x: px / ratio,
          y: py / ratio,
          material: material,
        }
      }
    }
    return null
  }

  // Chips near the edges of paint, plates, bakelite and cast iron
  const chips: PartChip[] = []
  const chippable: Material[] = [
    'paint',
    'bakelite',
    'plate',
    'iron',
  ]
  const chipCount = Math.round(finish.chips * (1 + area / 1800))
  for (let i = 0; i < chipCount; i++) {
    const spot = pick((material, reach) => chippable.includes(material) && reach < 5 + random.next() * 6)
    if (spot === null) {
      continue
    }
    const size = 0.5 + random.next() ** 3 * 2.6
    const corners: number[] = []
    const cornerCount = 6 + Math.floor(random.next() * 5)
    for (let corner = 0; corner < cornerCount; corner++) {
      corners.push(0.5 + random.next() * 0.5)
    }
    const rusty = spot.material === 'paint' && size > 1.3 && random.next() < finish.rust / 1.4
    let core: PartChip['core'] = 'steel'
    if (spot.material === 'plate') {
      core = 'core'
    } else if (spot.material === 'bakelite') {
      core = 'bakelite'
    } else if (rusty || spot.material === 'iron') {
      core = 'rust'
    }
    chips.push({
      chip: {
        x: spot.x,
        y: spot.y,
        size: size,
        squash: 0.55 + random.next() * 0.45,
        turn: random.next() * Math.PI,
        corners: corners,
        rusty: rusty,
        weep: rusty ? Math.min(cssHeight - spot.y, 4 + random.next() * 14 * finish.rust) : 0,
      },
      core: core,
    })
  }

  // Short scratches, any way, on anything that takes them
  const scratches: Scratch[] = []
  const scratchable: Material[] = [
    'paint',
    'bakelite',
    'plate',
    'brass',
    'iron',
    'glass',
    'dial',
  ]
  const scratchCount = Math.round(finish.scratches * (1 + area / 2500))
  for (let i = 0; i < scratchCount; i++) {
    const spot = pick((material) => scratchable.includes(material))
    if (spot === null) {
      continue
    }
    const direction = random.next() * Math.PI
    const length = 3 + random.next() * Math.min(18, Math.max(4, Math.min(cssWidth, cssHeight) * 0.3))
    const bend = (random.next() - 0.5) * 3
    const deep = random.next() < 0.4 && (spot.material === 'paint' || spot.material === 'plate')
    scratches.push({
      shape: 'curve',
      x1: spot.x,
      y1: spot.y,
      bendX: spot.x + Math.cos(direction) * length / 2 - Math.sin(direction) * bend,
      bendY: spot.y + Math.sin(direction) * length / 2 + Math.cos(direction) * bend,
      x2: spot.x + Math.cos(direction) * length,
      y2: spot.y + Math.sin(direction) * length,
      deep: deep,
    })
  }

  // Spots on cream faces and cards
  const spots: Spot[] = []
  const spotCount = Math.round(finish.age * area / 700)
  for (let i = 0; i < spotCount; i++) {
    const spot = pick((material) => material === 'dial', 12)
    if (spot !== null) {
      spots.push({
        x: spot.x,
        y: spot.y,
        radius: 0.4 + random.next() ** 2 * 1.6,
      })
    }
  }

  // Water and rust running down from the top half of paint, faces and metal
  const streaks: Streak[] = []
  const streakable: Material[] = [
    'paint',
    'dial',
    'steel',
    'iron',
    'brass',
  ]
  const streakCount = Math.round(finish.rust * (cssWidth / 45 + 0.6))
  for (let i = 0; i < streakCount; i++) {
    const spot = pick((material) => streakable.includes(material))
    if (spot === null || spot.y > cssHeight * 0.55) {
      continue
    }
    const rusty = spot.material !== 'dial' && random.next() < 0.45
    let tone: Streak['tone'] = random.next() < 0.5 ? 'washed' : 'stain'
    if (rusty) {
      tone = 'rust'
    }
    let alpha = 0.2
    if (tone === 'rust') {
      alpha = 0.4
    } else if (tone === 'washed') {
      alpha = 0.12
    }
    streaks.push({
      x: spot.x,
      y: spot.y,
      length: Math.min(cssHeight - spot.y, 8 + random.next() * cssHeight * 0.6),
      width: 0.8 + random.next() * 1.4,
      drift: (random.next() - 0.5) * 2,
      tone: tone,
      alpha: alpha * Math.min(1, finish.rust + 0.2),
    })
  }

  return {
    chips: chips,
    scratches: scratches,
    spots: spots,
    streaks: streaks,
  }
}
