/**
 * The console panels' worn paint, planned without drawing it: what the wrinkle enamel's relief is worked out from,
 * and the wear a panel's use has left on it, which the graphics card draws (`wear_gl.ts`). The paint is rubbed off its edges and corners, the bottom most, where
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

/** What the graphics card works a panel's paint surface and grime out from at each point */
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
  field: PanelField // what its paint surface and grime are worked out from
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

  if (width < 8 || height < 8) {
    return {
      chips: [],
      scratches: [],
      streaks: [],
      blooms: [],
      field: field,
    }
  }

  return {
    ...rustAndWater(width, height, corner, random),
    chips: chipsOf(width, height, reaches, random),
    scratches: scratchesOf(width, height, reaches, random),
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
