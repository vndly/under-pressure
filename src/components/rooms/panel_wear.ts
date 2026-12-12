/**
 * The console panels' worn paint, worked out without drawing it: the wrinkle enamel's relief as one seamless tile,
 * and the wear a panel's use has left on it. The paint is rubbed off its edges and corners, the bottom most, where
 * knees and boots knock it. It is rubbed thin round the controls and scratched there, round a wheel as it turns and
 * beside a lever along its travel. Chips are knocked out of it, rust weeps from the rivets and the bigger chips,
 * water runs down it, and grime gathers low. The amounts are the ones picked in the panel finish review.
 */
import {Random} from '@/game/random'

/**
 * How worn the panels are, each amount from 0 to 1: 90% of the panel finish review's amounts, as set for the panels
 * in the wear lab
 */
export const FINISH = {
  relief: 0.18, // how deep the wrinkle reads: 30% of the review's, as set for the wrinkle paint in the wear lab
  edges: 0.45, // paint rubbed off the edges and corners
  chips: 0.27, // flakes knocked out of the paint
  scratches: 0.27, // scratches, round the controls most
  polish: 0.36, // paint rubbed thin round the controls
  grime: 0.36, // dirt and grease, low on the panel and in its corners
  rust: 0.72, // rust weeping from rivets and chips, water streaks
} as const

export const TEXTURE_TILE_SIZE = 256 // the wrinkle tile's size on the page, in CSS pixels
const PATTERN = 1 // which wear of many; the same for every panel, each panel's name sets its own
export const EDGE_REACH = 26 // the furthest in from an edge the paint is worn
export const RUB_REACH = 30 // the furthest from a control the paint is rubbed thin
const TILE_ROWS_A_STEP = 4 // rows of the wrinkle tile worked out between pauses: few, as the first run is slow

/** A control on a panel, in CSS pixels from the panel's top left corner */
export interface ControlSpot {
  kind: 'wheel' | 'lever' | 'button' // a wheel is turned, a lever pushed up and down, a button pressed
  x: number // its left side
  y: number // its top
  width: number
  height: number
}

/** A chip knocked out of the paint: an irregular hole down to bare steel */
export interface Chip {
  x: number // its centre across
  y: number // its centre down
  size: number // its reach from the centre, in CSS pixels
  squash: number // how much flatter it is than round, from 0 to 1
  turn: number // the angle its flat side lies at, in radians
  corners: number[] // its outline: the reach at each of its corners, as a share of its size
  rusty: boolean // whether it has rusted, and weeps
  weep: number // how far its rust runs down, in CSS pixels
}

/** A scratch: an arc round a wheel, or a curve beside a lever, by a button or across the paint */
export type Scratch = {
  shape: 'arc'
  x: number // the arc's centre across
  y: number // its centre down
  radius: number
  start: number // its first angle, in radians
  end: number // its last angle
  deep: boolean // a deep scratch cuts to the steel; a light one only scuffs the paint
} | {
  shape: 'curve'
  x1: number // where it starts
  y1: number
  bendX: number // the point it bends towards
  bendY: number
  x2: number // where it ends
  y2: number
  deep: boolean // a deep scratch cuts to the steel; a light one only scuffs the paint
}

/** A streak running down the paint from its top, wide at its source and fading away */
export interface Streak {
  x: number // its source across
  y: number // its source down
  length: number // how far down it runs
  width: number // how wide it is at its source
  drift: number // how far across it wanders by its foot
  tone: 'rust' | 'washed' | 'stain' // rust; water that washed the grime away, leaving a lighter line; or a water stain
  alpha: number // its opacity at the source
}

/** Rust blooming round a rivet */
export interface Bloom {
  x: number // the rivet's centre across
  y: number // its centre down
  radius: number
  alpha: number // the rust's opacity at the rivet
}

/** How a point of the paint is worn, each a coverage from 0 to 1, laid in this order */
export interface PaintSurface {
  rub: number // the panel's paint, worn smooth over the wrinkle
  sheen: number // light on paint rubbed thin
  rim: number // shade on the lip of paint round a worn patch
  bare: number // bare steel showing through
}

/** Random values on a lattice that wraps every periodX by periodY cells, which value noise eases between */
export interface Lattice {
  periodX: number // cells across before it wraps
  periodY: number // cells down before it wraps
  values: Float32Array // each cell's value, from 0 to 1, row by row
}

/** The lattices the wrinkle tile is worked out from, in the order they are drawn from its seed */
export interface WrinkleLattices {
  fine: Lattice // the ridges
  finer: Lattice // the smaller ridges between them
  warpX: Lattice // the slow warp across
  warpY: Lattice // the slow warp down
  flake: Lattice // the fine flake in the paint
}

/** What a panel's paint surface and grime are worked out from at each point, for a painter that works them out itself */
export interface PanelField {
  noise: Lattice // the coarser noise
  detail: Lattice // the finer noise
  offsetX: number // where the panel's noise starts across, in cells
  offsetY: number // where it starts down
  corner: number // the radius of the panel's rounded corners
  controls: ControlSpot[] // where its controls are
}

/** The wear of one panel */
export interface PanelWear {
  chips: Chip[]
  scratches: Scratch[]
  streaks: Streak[]
  blooms: Bloom[]
  surfaceAt: (x: number, y: number) => PaintSurface // how the paint at a point is worn
  grimeAt: (x: number, y: number) => number // the grime's opacity at a point, from 0 to 1
  field: PanelField // what surfaceAt and grimeAt work from
}

/** A control's centre and reach */
interface Reach {
  spot: ControlSpot
  x: number // its centre across
  y: number // its centre down
  radius: number // half its smaller side: a wheel's rim, a button's half width
}

/**
 * Turns a name into a seed.
 * @param name Any text.
 */
export function seedOf(name: string): number {
  let hash = 2166136261
  for (let i = 0; i < name.length; i++) {
    hash ^= name.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/**
 * Ken Perlin's smootherstep, easing from 0 to 1.
 * @param t From 0 to 1.
 */
function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10)
}

/**
 * Eases from 0 at one edge to 1 at the other.
 * @param from Where it starts rising.
 * @param to Where it reaches 1.
 * @param value The point.
 */
export function smoothstep(from: number, to: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/**
 * Lays one coverage over another.
 * @param under The coverage already there.
 * @param over The coverage laid on it.
 */
function cover(under: number, over: number): number {
  return over + under * (1 - over)
}

/**
 * A lattice of random values that wraps every `periodX` by `periodY` cells.
 * @param periodX Cells across before it wraps.
 * @param periodY Cells down before it wraps.
 * @param random Where the lattice's values come from.
 */
function latticeOf(periodX: number, periodY: number, random: Random): Lattice {
  const values = new Float32Array(periodX * periodY)
  for (let i = 0; i < values.length; i++) {
    values[i] = random.next()
  }
  return {
    periodX: periodX,
    periodY: periodY,
    values: values,
  }
}

/**
 * Value noise on a lattice, so a tile made of it repeats seamlessly; gives a number from 0 to 1 at a point measured in
 * cells.
 * @param lattice The lattice.
 */
function noiseOn(lattice: Lattice): (u: number, v: number) => number {
  const {
    periodX, periodY, values,
  } = lattice
  return (u, v) => {
    const cellX = Math.floor(u)
    const cellY = Math.floor(v)
    const tx = fade(u - cellX)
    const ty = fade(v - cellY)
    const x0 = ((cellX % periodX) + periodX) % periodX
    const y0 = ((cellY % periodY) + periodY) % periodY
    const x1 = (x0 + 1) % periodX
    const y1 = (y0 + 1) % periodY
    const topLeft = values[y0 * periodX + x0] ?? 0
    const topRight = values[y0 * periodX + x1] ?? 0
    const bottomLeft = values[y1 * periodX + x0] ?? 0
    const bottomRight = values[y1 * periodX + x1] ?? 0
    const top = topLeft + (topRight - topLeft) * tx
    const bottom = bottomLeft + (bottomRight - bottomLeft) * tx
    return top + (bottom - top) * ty
  }
}

/**
 * The wrinkle enamel's relief as a seamless square tile: a dense net of fine, wandering ridges about 4 CSS pixels
 * apart, folded by a slower warp, with a fine flake in the paint, lit from above. Each pixel's tone is above 0 where
 * the paint catches the light and below 0 where it is in shade, as an opacity of light or of shade over the paint.
 * @param pixels The tile's width and height in device pixels, for TEXTURE_TILE_SIZE CSS pixels.
 */
export function wrinkleTile(pixels: number): Float32Array {
  const steps = wrinkleTileSteps(pixels)
  let step = steps.next()
  while (!step.done) {
    step = steps.next()
  }
  return step.value
}

/**
 * The lattices the wrinkle tile is worked out from: ridges about 4 CSS pixels apart, smaller ones between them, a warp
 * of about five ridges' cells, and a flake four times as fine; the same every time.
 */
export function wrinkleLattices(): WrinkleLattices {
  const random = new Random(seedOf(`wrinkle-${PATTERN}`))
  const ridges = Math.round(TEXTURE_TILE_SIZE / 4.2)
  const warpCells = Math.round(ridges / 5)
  return {
    fine: latticeOf(ridges, ridges, random),
    finer: latticeOf(ridges * 2, ridges * 2, random),
    warpX: latticeOf(warpCells, warpCells, random),
    warpY: latticeOf(warpCells, warpCells, random),
    flake: latticeOf(ridges * 4, ridges * 4, random),
  }
}

/**
 * The wrinkle tile worked out a few rows a step, so a caller can let frames go by between steps; returns the tile
 * once done.
 * @param pixels The tile's width and height in device pixels, for TEXTURE_TILE_SIZE CSS pixels.
 */
export function* wrinkleTileSteps(pixels: number): Generator<undefined, Float32Array, undefined> {
  const size = Math.max(16, Math.round(pixels))
  const lattices = wrinkleLattices()
  const ridges = lattices.fine.periodX
  const warpCells = lattices.warpX.periodX
  const fine = noiseOn(lattices.fine)
  const finer = noiseOn(lattices.finer)
  const warpX = noiseOn(lattices.warpX)
  const warpY = noiseOn(lattices.warpY)
  const flake = noiseOn(lattices.flake)

  const height = new Float32Array(size * size)
  const albedo = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size
      const v = y / size
      const warpedU = u + (warpX(u * warpCells, v * warpCells) - 0.5) * 0.06
      const warpedV = v + (warpY(u * warpCells, v * warpCells) - 0.5) * 0.06
      const ridge = 1 - Math.abs(fine(warpedU * ridges, warpedV * ridges) * 2 - 1)
      const small = 1 - Math.abs(finer(warpedU * ridges * 2, warpedV * ridges * 2) * 2 - 1)
      height[y * size + x] = ridge ** 3 * 0.75 + small ** 3 * 0.25
      albedo[y * size + x] = (flake(u * ridges * 4, v * ridges * 4) - 0.5) * 0.25
    }
    if (y % TILE_ROWS_A_STEP === TILE_ROWS_A_STEP - 1) {
      yield
    }
  }

  // Light from above and a little to the left, as the panels' bevels have it
  const bump = 0.55 * size / TEXTURE_TILE_SIZE
  const tones = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    const above = ((y - 1 + size) % size) * size
    const below = ((y + 1) % size) * size
    for (let x = 0; x < size; x++) {
      const left = (x - 1 + size) % size
      const right = (x + 1) % size
      const slopeX = ((height[y * size + right] ?? 0) - (height[y * size + left] ?? 0)) / 2
      const slopeY = ((height[below + x] ?? 0) - (height[above + x] ?? 0)) / 2
      const shade = (-0.35 * slopeX + 0.94 * slopeY) * bump
      tones[y * size + x] = (shade * 0.55 + (albedo[y * size + x] ?? 0) * 0.35) * FINISH.relief
    }
  }
  return tones
}

/**
 * How far a point lies in from a panel's nearest edge, round its rounded corners, and how hard that edge is worn.
 * @param x Across.
 * @param y Down.
 * @param width The panel's width.
 * @param height Its height.
 * @param corner The radius of the panel's rounded corners.
 */
function edgeAt(x: number, y: number, width: number, height: number, corner: number): {distance: number,
  wear: number} {
  const across = Math.min(x, width - x)
  const down = Math.min(y, height - y)
  // The bottom edge is knocked by knees and boots, the top hardly touched, and the corners most of all
  let wear = 1
  if (down < across) {
    wear = height - y < y ? 1.35 : 0.7
  }
  if (across < corner * 3 && down < corner * 3) {
    wear = 1.5
  }
  if (across < corner && down < corner) {
    return {
      distance: corner - Math.hypot(corner - across, corner - down),
      wear: wear,
    }
  }
  return {
    distance: Math.min(across, down),
    wear: wear,
  }
}

/**
 * Whether a point lies inside the panel, a margin in from its sides.
 * @param x Across.
 * @param y Down.
 * @param width The panel's width.
 * @param height Its height.
 * @param margin How far in from the sides it must be.
 */
function inside(x: number, y: number, width: number, height: number, margin = 0): boolean {
  return x >= margin && x <= width - margin && y >= margin && y <= height - margin
}

/**
 * The stretches of a row, in CSS pixels across, where a panel's paint may be worn: the whole row near the top or
 * the bottom edge, else near the sides and round the controls. Elsewhere the paint is untouched, so painting can
 * skip it.
 * @param y The row, down the panel.
 * @param width The panel's width.
 * @param height Its height.
 * @param controls Where its controls are.
 */
export function wornSpans(y: number, width: number, height: number, controls: ControlSpot[]): [number, number][] {
  if (y < EDGE_REACH || y > height - EDGE_REACH) {
    return [
      [
        0,
        width,
      ],
    ]
  }
  const spans: [number, number][] = [
    [
      0,
      EDGE_REACH,
    ],
    [
      width - EDGE_REACH,
      width,
    ],
  ]
  for (const spot of controls) {
    if (y >= spot.y - RUB_REACH && y <= spot.y + spot.height + RUB_REACH) {
      spans.push([
        Math.max(0, spot.x - RUB_REACH),
        Math.min(width, spot.x + spot.width + RUB_REACH),
      ])
    }
  }
  spans.sort((first, second) => first[0] - second[0])
  const merged: [number, number][] = []
  for (const [
    from,
    to,
  ] of spans) {
    const last = merged[merged.length - 1]
    if (last !== undefined && from <= last[1]) {
      last[1] = Math.max(last[1], to)
    } else {
      merged.push([
        from,
        to,
      ])
    }
  }
  return merged
}

/**
 * The wear one panel's use has left on it.
 * @param width The panel's width, in CSS pixels.
 * @param height Its height.
 * @param controls Where its controls are.
 * @param name Names the panel, so each panel wears its own way, and the same way every time.
 * @param corner The radius of the panel's rounded corners, in CSS pixels, which is also how far its rivets sit in
 * from its sides: half a rem.
 */
export function panelWear(width: number, height: number, controls: ControlSpot[], name: string, corner: number): PanelWear {
  const random = new Random(seedOf(`${name}-${PATTERN}`))
  const noiseRandom = new Random(seedOf(`${name}-${PATTERN}-noise`))
  const noiseLattice = latticeOf(97, 89, noiseRandom)
  const detailLattice = latticeOf(101, 103, noiseRandom)
  const noise = noiseOn(noiseLattice)
  const detail = noiseOn(detailLattice)
  const offsetX = random.next() * 500
  const offsetY = random.next() * 500
  const field: PanelField = {
    noise: noiseLattice,
    detail: detailLattice,
    offsetX: offsetX,
    offsetY: offsetY,
    corner: corner,
    controls: controls,
  }
  const reaches: Reach[] = controls.map((spot) => ({
    spot: spot,
    x: spot.x + spot.width / 2,
    y: spot.y + spot.height / 2,
    radius: Math.min(spot.width, spot.height) / 2,
  }))

  /**
   * Fractal noise from 0 to 1.
   * @param x Across, in CSS pixels.
   * @param y Down.
   * @param frequency Cells per CSS pixel.
   */
  const fbm = (x: number, y: number, frequency: number): number => {
    const u = x * frequency + offsetX
    const v = y * frequency + offsetY
    return noise(u, v) * 0.6 + detail(u * 2.1, v * 2.1) * 0.3 + noise(u * 4.3, v * 4.3) * 0.1
  }

  /**
   * How far a point lies outside a control: from a wheel's rim, or from the box of anything else.
   * @param reach The control.
   * @param x Across.
   * @param y Down.
   */
  const awayFrom = (reach: Reach, x: number, y: number): number => reach.spot.kind === 'wheel' ?
    Math.hypot(x - reach.x, y - reach.y) - reach.radius :
    Math.max(Math.abs(x - reach.x) - reach.spot.width / 2, Math.abs(y - reach.y) - reach.spot.height / 2)

  /**
   * How the paint at a point is worn.
   * @param x Across, in CSS pixels.
   * @param y Down.
   */
  const surfaceAt = (x: number, y: number): PaintSurface => {
    let rub = 0
    let sheen = 0
    let rim = 0
    let bare = 0

    // Paint rubbed thin and smooth where hands work the controls, and through to the steel where they rub hardest
    for (const reach of reaches) {
      const away = awayFrom(reach, x, y)
      if (away < RUB_REACH) {
        const near = 1 - smoothstep(0, RUB_REACH, away)
        const rubbed = near * FINISH.polish * (0.6 + 0.4 * fbm(x, y, 0.09))
        rub = cover(rub, rubbed * 0.9)
        sheen = cover(sheen, rubbed * 0.16)
        const through = near * near * FINISH.polish * (0.1 + 1.5 * fbm(x + 300, y, 0.16) ** 2)
        rim = cover(rim, (smoothstep(0.5, 0.56, through) - smoothstep(0.56, 0.6, through)) * 0.3)
        bare = cover(bare, smoothstep(0.56, 0.6, through) * 0.85)
      }
    }

    // Paint worn off the edges: first thinned, then through to the steel, in patches
    const edge = edgeAt(x, y, width, height, corner)
    if (edge.distance < EDGE_REACH) {
      const hug = Math.exp(-edge.distance / (2.5 + 6 * FINISH.edges))
      const patchy = Math.min(1, Math.max(0, (fbm(x, y, 0.11) - 0.5) * 2.2 + 0.5))
      const worn = hug * edge.wear * FINISH.edges * (0.15 + 1.6 * patchy * patchy) + (detail(x * 0.5, y * 0.5) - 0.5) * 0.14 * hug
      sheen = cover(sheen, smoothstep(0.2, 0.45, worn) * 0.12)
      rim = cover(rim, (smoothstep(0.43, 0.5, worn) - smoothstep(0.5, 0.53, worn)) * 0.4)
      bare = cover(bare, cover(smoothstep(0.5, 0.53, worn) * 0.95, smoothstep(0.68, 0.72, worn) * 0.9))
    }

    return {
      rub: rub,
      sheen: sheen,
      rim: rim,
      bare: bare,
    }
  }

  /**
   * The grime's opacity at a point, from 0 to 1.
   * @param x Across, in CSS pixels.
   * @param y Down.
   */
  const grimeAt = (x: number, y: number): number => {
    const {
      distance,
    } = edgeAt(x, y, width, height, corner)
    const low = (y / height) ** 1.7
    const cloud = fbm(x, y, 0.018)
    const smear = fbm(x, y * 0.25, 0.06)
    let level = 0.1 + 0.6 * low * cloud + 0.55 * Math.exp(-distance / 14) * smear + 0.3 * cloud * cloud * smear
    // Grease left by hands round the controls they work
    for (const reach of reaches) {
      const away = awayFrom(reach, x, y)
      if (away > 0 && away < RUB_REACH) {
        level += 0.25 * (1 - away / RUB_REACH) * smear
      }
    }
    return Math.min(150 / 255, level * FINISH.grime * 0.62)
  }

  if (width < 8 || height < 8) {
    return {
      chips: [],
      scratches: [],
      streaks: [],
      blooms: [],
      surfaceAt: surfaceAt,
      grimeAt: grimeAt,
      field: field,
    }
  }

  return {
    ...rustAndWater(width, height, corner, random),
    chips: chipsOf(width, height, reaches, random),
    scratches: scratchesOf(width, height, reaches, random),
    surfaceAt: surfaceAt,
    grimeAt: grimeAt,
    field: field,
  }
}

/**
 * Rust blooming round the four rivets and weeping down from them, and water streaks run down the paint: lighter
 * where they washed the grime away, darker where they stained it.
 * @param width The panel's width.
 * @param height Its height.
 * @param inset How far the rivets' centres sit in from the panel's sides.
 * @param random Where the wear comes from.
 */
function rustAndWater(width: number, height: number, inset: number, random: Random): {streaks: Streak[],
  blooms: Bloom[]} {
  const blooms: Bloom[] = []
  const streaks: Streak[] = []
  const rivets: [number, number][] = [
    [
      inset,
      inset,
    ],
    [
      width - inset,
      inset,
    ],
    [
      inset,
      height - inset,
    ],
    [
      width - inset,
      height - inset,
    ],
  ]
  for (const [
    rivetX,
    rivetY,
  ] of rivets) {
    blooms.push({
      x: rivetX,
      y: rivetY,
      radius: 4 + FINISH.rust * 4,
      alpha: 0.7 * FINISH.rust,
    })
    const room = height - rivetY - 3
    const length = Math.min(room - 2, (10 + random.next() * 55) * FINISH.rust * 1.4)
    const x = rivetX + (random.next() - 0.5) * 2
    const streakWidth = 1.4 + random.next() * 1.4 * FINISH.rust
    const drift = (random.next() - 0.5) * 3
    if (length > 4) {
      streaks.push({
        x: x,
        y: rivetY + 2,
        length: length,
        width: streakWidth,
        drift: drift,
        tone: 'rust',
        alpha: 0.5 * FINISH.rust,
      })
    }
  }
  const count = Math.round(FINISH.rust * width / 28)
  for (let i = 0; i < count; i++) {
    const x = 12 + random.next() * (width - 24)
    const y = 10 + random.next() * height * 0.45
    const length = Math.min(height - y - 4, 30 + random.next() * 140)
    const washed = FINISH.grime > 0.2 && random.next() < 0.6
    const streakWidth = 0.8 + random.next() * 1.6
    const drift = (random.next() - 0.5) * 3
    if (length > 4 && x >= 0 && x <= width) {
      streaks.push({
        x: x,
        y: y,
        length: length,
        width: streakWidth,
        drift: drift,
        tone: washed ? 'washed' : 'stain',
        alpha: (washed ? 0.1 : 0.15) * FINISH.rust + 0.02,
      })
    }
  }
  return {
    streaks: streaks,
    blooms: blooms,
  }
}

/**
 * Chips knocked out of the paint: half of them round the controls, most of the rest along the edges, the bottom
 * edge most, and a few anywhere; most are tiny. A bigger chip in this damp boat often rusts and weeps.
 * @param width The panel's width.
 * @param height Its height.
 * @param reaches The controls.
 * @param random Where the wear comes from.
 */
function chipsOf(width: number, height: number, reaches: Reach[], random: Random): Chip[] {
  const chips: Chip[] = []
  const count = Math.round(FINISH.chips * (6 + width * height / 9000 * 1.6 + reaches.length * 9))
  for (let i = 0; i < count; i++) {
    const pick = random.next()
    const anchor = random.pick(reaches)
    let x: number
    let y: number
    if (pick < 0.5 && anchor !== undefined) {
      const angle = random.next() * Math.PI * 2
      const away = 3 + random.next() ** 2 * 26
      const reachX = anchor.spot.kind === 'wheel' ? anchor.radius : anchor.spot.width / 2
      const reachY = anchor.spot.kind === 'wheel' ? anchor.radius : anchor.spot.height / 2
      x = anchor.x + Math.cos(angle) * (reachX + away)
      y = anchor.y + Math.sin(angle) * (reachY + away)
    } else if (pick < 0.93) {
      const edge = random.next()
      const inset = 1.5 + random.next() ** 2 * 14
      const along = random.next()
      if (edge < 0.4) {
        x = along * width
        y = height - inset
      } else if (edge < 0.6) {
        x = along * width
        y = inset
      } else if (edge < 0.8) {
        x = inset
        y = along * height
      } else {
        x = width - inset
        y = along * height
      }
    } else {
      x = random.next() * width
      y = random.next() * height
    }
    const size = 0.6 + random.next() ** 3 * 4.4
    const squash = 0.55 + random.next() * 0.45
    const turn = random.next() * Math.PI
    const corners: number[] = []
    const cornerCount = 6 + Math.floor(random.next() * 5)
    for (let corner = 0; corner < cornerCount; corner++) {
      corners.push(0.5 + random.next() * 0.5)
    }
    const rusty = size > 1.6 && random.next() < FINISH.rust / 1.4
    const weep = rusty ? 6 + random.next() * 22 * FINISH.rust : 0
    if (inside(x, y, width, height)) {
      chips.push({
        x: x,
        y: y,
        size: size,
        squash: squash,
        turn: turn,
        corners: corners,
        rusty: rusty,
        weep: Math.min(weep, Math.max(0, height - y - size)),
      })
    }
  }
  return chips
}

/**
 * Scratches: round a wheel they follow its turn, beside a lever its travel, by a button any way; a few long ones
 * cross the paint where tools were dragged over it.
 * @param width The panel's width.
 * @param height Its height.
 * @param reaches The controls.
 * @param random Where the wear comes from.
 */
function scratchesOf(width: number, height: number, reaches: Reach[], random: Random): Scratch[] {
  const scratches: Scratch[] = []
  const count = Math.round(FINISH.scratches * (3 + reaches.length * 10 + width * height / 40000 * 3))
  for (let i = 0; i < count; i++) {
    const anchor = random.pick(reaches)
    const deep = random.next() < 0.45
    let scratch: Scratch
    if (anchor !== undefined && random.next() < 0.8) {
      if (anchor.spot.kind === 'wheel') {
        const radius = anchor.radius + 1 + random.next() * 16
        const start = random.next() * Math.PI * 2
        const sweep = (0.12 + random.next() * 0.7) * (random.next() < 0.5 ? -1 : 1)
        scratch = {
          shape: 'arc',
          x: anchor.x,
          y: anchor.y,
          radius: radius,
          start: start,
          end: start + sweep,
          deep: deep,
        }
      } else if (anchor.spot.kind === 'lever') {
        const x = anchor.x + (random.next() < 0.5 ? -1 : 1) * (anchor.spot.width / 2 + 1 + random.next() * 8)
        const y = anchor.spot.y + random.next() * anchor.spot.height
        const length = 6 + random.next() * 26
        const lean = (random.next() - 0.5) * 3
        scratch = {
          shape: 'curve',
          x1: x,
          y1: y,
          bendX: x + lean,
          bendY: y + length / 2,
          x2: x + lean / 2,
          y2: y + length,
          deep: deep,
        }
      } else {
        const angle = random.next() * Math.PI * 2
        const away = anchor.radius + 2 + random.next() * 18
        const x = anchor.x + Math.cos(angle) * away
        const y = anchor.y + Math.sin(angle) * away
        const direction = random.next() * Math.PI
        const length = 3 + random.next() * 11
        const endX = x + Math.cos(direction) * length
        const endY = y + Math.sin(direction) * length
        scratch = {
          shape: 'curve',
          x1: x,
          y1: y,
          bendX: (x + endX) / 2,
          bendY: (y + endY) / 2,
          x2: endX,
          y2: endY,
          deep: deep,
        }
      }
    } else {
      const x = random.next() * width
      const y = random.next() * height
      const direction = (random.next() - 0.5) * 1.2 + (random.next() < 0.3 ? Math.PI / 2 : 0)
      const length = 20 + random.next() * 80
      const bend = (random.next() - 0.5) * 8
      scratch = {
        shape: 'curve',
        x1: x,
        y1: y,
        bendX: x + Math.cos(direction) * length / 2 - Math.sin(direction) * bend,
        bendY: y + Math.sin(direction) * length / 2 + Math.cos(direction) * bend,
        x2: x + Math.cos(direction) * length,
        y2: y + Math.sin(direction) * length,
        deep: false,
      }
    }
    if (staysInside(scratch, width, height)) {
      scratches.push(scratch)
    }
  }
  return scratches
}

/**
 * Whether a scratch lies wholly inside the panel, checked at points along it.
 * @param scratch The scratch.
 * @param width The panel's width.
 * @param height Its height.
 */
function staysInside(scratch: Scratch, width: number, height: number): boolean {
  for (let step = 0; step <= 16; step++) {
    const t = step / 16
    let x: number
    let y: number
    if (scratch.shape === 'arc') {
      const angle = scratch.start + (scratch.end - scratch.start) * t
      x = scratch.x + Math.cos(angle) * scratch.radius
      y = scratch.y + Math.sin(angle) * scratch.radius
    } else {
      const along = 1 - t
      x = along * along * scratch.x1 + 2 * along * t * scratch.bendX + t * t * scratch.x2
      y = along * along * scratch.y1 + 2 * along * t * scratch.bendY + t * t * scratch.y2
    }
    if (!inside(x, y, width, height, 1)) {
      return false
    }
  }
  return true
}
