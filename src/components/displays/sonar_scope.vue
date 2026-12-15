<!-- The sonar scope: a round phosphor screen centred on the boat, the control room's only view outside. Each ping's ring
     sweeps out and lights the seabed it passes, rock missing from the chart included: grain along the rock's face, in
     another pattern each ping, over a faint fill. The picture fades until the next ping. Mines echo as rings with
     spikes, deposits as triangles on the seabed named for their resource, and the dock as its dashed outline, named;
     a dashed circle shows the arm's reach. The rim lies as far from the boat as the range switch says, the picture
     easing there when the switch is turned. Rings mark distance from the boat; dashed lines across the scope mark the
     true depths, labelled by the rim, so the control room can order a depth. -->
<script setup lang="ts">
import {onMounted, ref} from 'vue'
import {colorWithAlpha, prefersReducedMotion, prepareCanvas, tokenColor, useAnimationFrame} from '@/components/displays/canvas_support'
import {COASTLINE_LEVEL, contourLines, type ContourLine} from '@/components/displays/chart_contours'
import {grainSpecks} from '@/components/displays/sonar_grain'
import {useScreenWear} from '@/components/rooms/part_paint'
import type {Mission} from '@/game/mission'
import type {Point} from '@/game/mission_map'
import type {SonarReturn} from '@/game/sonar'
import {SubmarineBody} from '@/game/submarine_body'
import {translate} from '@/language/translate'

const props = defineProps<{
  mission: Mission // the mission whose sonar this is
}>()

const canvas = ref<HTMLCanvasElement | null>(null)
const drawWear = useScreenWear(canvas, 'sonar', true) // the round glass's smudges, over the picture
const FLASH_SECONDS = 0.18 // how long an echo glows blue-white before fading through yellow-green
const MINE_RING = 4.2 // a mine's ring's radius, in CSS pixels
const MINE_SPIKE = 7.8 // how far its spikes reach from its centre
const MINE_SPIKES = 6 // spikes round a mine
const DEPOSIT_HALF_BASE = 5 // half a deposit's triangle's base, in CSS pixels
const DEPOSIT_HEIGHT = 9 // its height
const DEPOSIT_NAME_GAP = 4 // between its tip and its name's baseline
const DOCK_NAME_INSET = 4 // the dock's name from its outline's left edge, in CSS pixels
const DOCK_NAME_GAP = 5 // and above it
const ROCK_FILL = 0.15 // opacity of the glow that fills the rock
const ROCK_EDGE = 0.3 // opacity of the faint line along the rock's edge
const SPECK_BRIGHTNESSES = [
  0.3,
  0.5,
  0.75,
  1,
] // opacity of the grain's specks, faintest first
const SMALLEST_LETTERING = 18 // pixel size of the names on the smallest scope
const LARGEST_LETTERING = 30 // and on the largest
const LETTERING_SHARE = 1.5 / 11 // pixel size of the names per pixel of the scope's radius, between the two
const GLIDE_MS = 350 // how long the picture takes to ease to a new range once the range switch is turned
const DEPTH_LINE_OPACITY = 0.22 // the depth lines' opacity
const DEPTH_LABEL_OPACITY = 0.7 // their depths' opacity
const DEPTH_LABEL_SHARE = 0.85 // the depths' size, as a share of the names' lettering
const DEPTH_LABEL_INSET = 8 // a depth's gap from the rim, in CSS pixels
const DEPTH_LABEL_LIFT = 2 // its gap above its line, in CSS pixels

let glideFrom = props.mission.sonar.scopeRange // the range the picture eases from, in metres
let glideTo = glideFrom // and the one it eases to: the range switch's
let glideStart = 0 // when it set off, on the page's clock in milliseconds

/**
 * How far from the boat the scope's rim lies now, in metres: the range switch's, or on the way there when it was just
 * turned, slowing as it arrives. The way is even to the eye: each step widens or narrows the picture by the same
 * share.
 */
function shownRange(): number {
  const target = props.mission.sonar.scopeRange
  const now = performance.now()
  if (target !== glideTo) {
    glideFrom = prefersReducedMotion() ? target : shownRangeAt(now)
    glideTo = target
    glideStart = now
  }
  return shownRangeAt(now)
}

/**
 * Where the glide under way has got to at a moment.
 * @param now The moment, on the page's clock in milliseconds.
 */
function shownRangeAt(now: number): number {
  const progress = Math.min(1, Math.max(0, (now - glideStart) / GLIDE_MS))
  const eased = 1 - Math.pow(1 - progress, 3)
  return progress >= 1 ? glideTo : glideFrom * Math.pow(glideTo / glideFrom, eased)
}

/** What every part of the scope is drawn with */
interface Scope {
  ctx: CanvasRenderingContext2D // drawing context, centred on the boat
  scale: number // CSS pixels per metre
  range: number // metres from the boat to the rim, as shown this frame
  phosphor: string // the screen's green
  flash: string // an echo's first glow
}

/**
 * Adds lines in metres to the current path, placed round the boat.
 * @param scope The scope.
 * @param lines The lines.
 * @param closeAll Whether to close every line, as a fill needs.
 */
function traceLines(scope: Scope, lines: ContourLine[], closeAll: boolean): void {
  const {
    ctx, scale,
  } = scope
  const boat = props.mission.body
  for (const line of lines) {
    line.points.forEach((point, index) => {
      const x = (point.x - boat.x) * scale
      const y = (point.y - boat.y) * scale
      if (index === 0) {
        ctx.moveTo(x, y)
      } else {
        ctx.lineTo(x, y)
      }
    })
    if (closeAll || line.closed) {
      ctx.closePath()
    }
  }
}

/**
 * Draws the seabed the ping's ring has passed: the rock's faint glow, the grain inside it along its face, then a faint
 * line along its edge.
 * @param scope The scope.
 * @param glow The specks' glow, in CSS pixels.
 * @param pattern Which grain to draw: the ping's number.
 */
function drawSeabed(scope: Scope, glow: number, pattern: number): void {
  const {
    ctx, scale, phosphor,
  } = scope
  const mission = props.mission
  const boat = mission.body
  const range = scope.range
  const coastline = contourLines(mission.map, COASTLINE_LEVEL, 'heard')
  ctx.beginPath()
  traceLines(scope, coastline, true)
  ctx.fillStyle = colorWithAlpha(phosphor, ROCK_FILL)
  ctx.fill('evenodd')
  ctx.save()
  ctx.clip('evenodd')
  ctx.shadowColor = phosphor
  ctx.shadowBlur = glow
  // One path per brightness, of the specks on the scope only
  const specks = grainSpecks(mission.map, pattern).filter((speck) => Math.abs(speck.x - boat.x) <= range && Math.abs(speck.y - boat.y) <= range)
  SPECK_BRIGHTNESSES.forEach((opacity, brightness) => {
    ctx.fillStyle = colorWithAlpha(phosphor, opacity)
    ctx.beginPath()
    for (const speck of specks) {
      if (speck.brightness === brightness) {
        // Placed in metres, but sized in CSS pixels, the grain as fine at every range
        ctx.rect((speck.x - boat.x) * scale - speck.size / 2, (speck.y - boat.y) * scale - speck.size / 2, speck.size, speck.size)
      }
    }
    ctx.fill()
  })
  ctx.restore()
  ctx.strokeStyle = colorWithAlpha(phosphor, ROCK_EDGE)
  ctx.lineJoin = 'round'
  ctx.lineWidth = 1
  ctx.beginPath()
  traceLines(scope, coastline, true)
  ctx.stroke()
}

/**
 * Draws one echo: a mine as a ring with spikes, a deposit as a triangle standing on the seabed with its resource's
 * name above, the dock as its dashed outline with its name over its corner.
 * @param scope The scope.
 * @param echo The echo.
 * @param x Its place on the scope: a mine's centre, the foot of a deposit's triangle, the dock's top left corner.
 * @param y Its place on the scope.
 */
function drawEcho(scope: Scope, echo: SonarReturn, x: number, y: number): void {
  const {
    ctx, scale,
  } = scope
  ctx.beginPath()
  if (echo.kind === 'mine') {
    ctx.lineWidth = 1.6
    ctx.arc(x, y, MINE_RING, 0, Math.PI * 2)
    for (let i = 0; i < MINE_SPIKES; i++) {
      const angle = (i * Math.PI * 2) / MINE_SPIKES - Math.PI / 2
      ctx.moveTo(x + Math.cos(angle) * MINE_RING, y + Math.sin(angle) * MINE_RING)
      ctx.lineTo(x + Math.cos(angle) * MINE_SPIKE, y + Math.sin(angle) * MINE_SPIKE)
    }
    ctx.stroke()
    return
  }
  if (echo.kind === 'dock') {
    ctx.lineWidth = 1.5
    ctx.setLineDash([
      5,
      4,
    ])
    ctx.strokeRect(x, y, echo.width * scale, echo.height * scale)
    ctx.setLineDash([])
    ctx.textAlign = 'left'
    ctx.fillText(translate('sonar.dock'), x + DOCK_NAME_INSET, y - DOCK_NAME_GAP)
    return
  }
  ctx.lineWidth = 1.6
  ctx.moveTo(x - DEPOSIT_HALF_BASE, y)
  ctx.lineTo(x + DEPOSIT_HALF_BASE, y)
  ctx.lineTo(x, y - DEPOSIT_HEIGHT)
  ctx.closePath()
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.fillText(translate(`resource.${echo.resource}`), x, y - DEPOSIT_HEIGHT - DEPOSIT_NAME_GAP)
}

/**
 * Where an echo is drawn on the scope, in CSS pixels from the boat. A deposit lies in the water cell over the rock it
 * stands on, at the cell's centre, so its triangle is let down to stand on the seabed's line, which runs along the
 * cell's foot.
 * @param scope The scope.
 * @param echo The echo.
 */
function echoPlace(scope: Scope, echo: SonarReturn): Point {
  const mission = props.mission
  const x = (echo.x - mission.body.x) * scope.scale
  const y = (echo.y - mission.body.y) * scope.scale
  const half = mission.map.cellSize / 2
  if (echo.kind === 'deposit' && mission.map.isSolid(echo.x, echo.y + half + 1)) {
    return {
      x: x,
      y: (echo.y + half - mission.body.y) * scope.scale,
    }
  }
  return {
    x: x,
    y: y,
  }
}

/**
 * Metres between two depth lines at a range: close enough to order a depth by, few enough to read.
 * @param range Metres from the boat to the rim.
 */
function depthStep(range: number): number {
  if (range <= 50) {
    return 10
  }
  return range <= 150 ? 25 : 50
}

/**
 * Draws a dashed line across the scope at each true depth a step apart within its range, the depth written just above
 * it by the rim, on its left, wherever the letters fit inside the rim.
 * @param scope The scope.
 * @param radius The scope's radius, in CSS pixels.
 * @param lettering The depths' pixel size.
 * @param font The screen's font family.
 */
function drawDepthLines(scope: Scope, radius: number, lettering: number, font: string): void {
  const {
    ctx, scale, range, phosphor,
  } = scope
  const depth = props.mission.body.depth
  const step = depthStep(range)
  const shallowest = Math.max(0, Math.ceil((depth - range) / step) * step)
  const levels: number[] = []
  for (let level = shallowest; level <= depth + range; level += step) {
    levels.push(level)
  }
  ctx.strokeStyle = phosphor
  ctx.globalAlpha = DEPTH_LINE_OPACITY
  ctx.lineWidth = 1
  ctx.setLineDash([
    2,
    5,
  ])
  ctx.beginPath()
  for (const level of levels) {
    const y = (level - depth) * scale
    ctx.moveTo(-radius, y)
    ctx.lineTo(radius, y)
  }
  ctx.stroke()
  ctx.setLineDash([])
  ctx.globalAlpha = DEPTH_LABEL_OPACITY
  ctx.fillStyle = phosphor
  const size = Math.round(lettering * DEPTH_LABEL_SHARE)
  ctx.font = `${size}px ${font}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'bottom'
  for (const level of levels) {
    const foot = (level - depth) * scale - DEPTH_LABEL_LIFT
    // The scope is narrowest at whichever edge of the letters lies farther from its centre; past the rim, no label
    const farthest = Math.max(Math.abs(foot), Math.abs(foot - size))
    if (farthest < radius) {
      ctx.fillText(`${level} m`, -Math.sqrt(radius * radius - farthest * farthest) + DEPTH_LABEL_INSET, foot)
    }
  }
  ctx.textBaseline = 'alphabetic'
}

const BOAT_DRAWING_HALF_LENGTH = 12.1 // units from the drawing's centre to its bow

/**
 * Draws the boat at the centre, bow to the right: a teardrop hull, round at the bow and tapering to a cross of tail
 * fins, with a low sail well forward, in one outline.
 * @param ctx The drawing context, centred on the boat.
 * @param size The drawing's scale, in CSS pixels per unit.
 */
function drawBoat(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.save()
  ctx.scale(size, size)
  ctx.beginPath()
  // The bow, round from the forefoot up to the deck
  ctx.moveTo(12.1, 0)
  ctx.bezierCurveTo(12.1, -1.81, 10.5, -2.8, 7.6, -2.8)
  ctx.lineTo(6.1, -2.8)
  // The sail
  ctx.lineTo(5.7, -4.6)
  ctx.quadraticCurveTo(5.6, -5, 5.1, -5)
  ctx.lineTo(3.3, -5)
  ctx.lineTo(2.5, -2.76)
  // The deck tapering aft to the upper fin
  ctx.lineTo(0.3, -2.76)
  ctx.bezierCurveTo(-4.1, -2.64, -8.1, -1.89, -9.7, -1.32)
  ctx.lineTo(-11.4, -2.8)
  ctx.lineTo(-12.4, -2.8)
  ctx.lineTo(-12, -0.66)
  // The stern's tip, then the lower fin
  ctx.lineTo(-12.7, -0.49)
  ctx.lineTo(-12.7, 0.49)
  ctx.lineTo(-12, 0.66)
  ctx.lineTo(-12.4, 2.8)
  ctx.lineTo(-11.4, 2.8)
  ctx.lineTo(-9.7, 1.32)
  // The keel, back to the forefoot
  ctx.bezierCurveTo(-8.1, 1.89, -4.1, 2.64, 0.3, 2.78)
  ctx.lineTo(7.6, 2.8)
  ctx.bezierCurveTo(10.5, 2.8, 12.1, 1.81, 12.1, 0)
  ctx.closePath()
  ctx.restore()
  ctx.stroke()
}

/**
 * Draws the scope.
 */
function draw(): void {
  if (canvas.value === null) {
    return
  }
  const surface = prepareCanvas(canvas.value)
  if (surface === null) {
    return
  }
  const {
    ctx, width, height,
  } = surface
  const mission = props.mission
  const balance = mission.balance
  const radius = Math.min(width, height) / 2 - 2
  // A scope with no room to draw in (not laid out yet, or taken off the page) skips the frame: the browser
  // throws on a negative radius, and an error here would stop the frames for good
  if (radius <= 0) {
    return
  }
  const range = shownRange()
  const scope: Scope = {
    ctx: ctx,
    scale: radius / range,
    range: range,
    phosphor: tokenColor('--color-phosphor'),
    flash: tokenColor('--color-phosphor-flash'),
  }
  const {
    scale, phosphor, flash,
  } = scope

  ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.translate(width / 2, height / 2)
  ctx.beginPath()
  ctx.arc(0, 0, radius, 0, Math.PI * 2)
  ctx.fillStyle = tokenColor('--color-scope')
  ctx.fill()
  ctx.clip()

  if (mission.powered) {
    // Range rings and crosshair: distances from the boat
    ctx.strokeStyle = phosphor
    ctx.globalAlpha = 0.14
    ctx.lineWidth = 1
    for (let ring = 1; ring <= 3; ring++) {
      ctx.beginPath()
      ctx.arc(0, 0, (radius * ring) / 4, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.moveTo(-radius, 0)
    ctx.lineTo(radius, 0)
    ctx.moveTo(0, -radius)
    ctx.lineTo(0, radius)
    ctx.stroke()

    // The seabed the ring has passed, fading with the ping's age, and the ring still sweeping out
    const ping = mission.sonar.lastPing
    if (ping !== null) {
      const age = mission.time - ping.time
      const reach = Math.min(balance.sonarRange, Math.max(0, age * balance.sonarRingSpeed))
      const fade = Math.max(0, 1 - age / balance.sonarFadeSeconds)
      const originX = (ping.x - mission.body.x) * scale
      const originY = (ping.y - mission.body.y) * scale
      if (reach > 0 && fade > 0) {
        ctx.save()
        ctx.beginPath()
        ctx.arc(originX, originY, reach * scale, 0, Math.PI * 2)
        ctx.clip()
        ctx.globalAlpha = fade
        drawSeabed(scope, Math.max(1, radius / 80), ping.number)
        ctx.restore()
      }
      if (reach < balance.sonarRange) {
        ctx.strokeStyle = flash
        ctx.globalAlpha = 0.7
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(originX, originY, reach * scale, 0, Math.PI * 2)
        ctx.stroke()
      }
    }

    // The true depths, under the echoes
    const lettering = Math.max(SMALLEST_LETTERING, Math.min(LARGEST_LETTERING, radius * LETTERING_SHARE))
    const screenFont = getComputedStyle(canvas.value).getPropertyValue('--font-screen')
    drawDepthLines(scope, radius, lettering, screenFont)

    // Echoes: a blue-white flash, then a yellow-green afterglow that fades
    ctx.font = `${lettering}px ${screenFont}`
    for (const echo of mission.sonar.returns) {
      const age = mission.time - echo.appearsAt
      const fade = 1 - age / balance.sonarFadeSeconds
      // Not reached yet, or faded out before the sonar's next step drops it
      if (age < 0 || fade <= 0) {
        continue
      }
      const colour = age < FLASH_SECONDS ? flash : phosphor
      ctx.fillStyle = colour
      ctx.strokeStyle = colour
      ctx.globalAlpha = fade
      const place = echoPlace(scope, echo)
      drawEcho(scope, echo, place.x, place.y)
    }

    // The arm's reach, dashed, and the boat at the centre
    ctx.globalAlpha = 0.5
    ctx.strokeStyle = phosphor
    ctx.lineWidth = 1.2
    ctx.setLineDash([
      4,
      4,
    ])
    ctx.beginPath()
    ctx.arc(0, 0, balance.armReach * scale, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.globalAlpha = 0.95
    ctx.lineWidth = 1.5
    ctx.lineJoin = 'round'
    drawBoat(ctx, (SubmarineBody.HALF_LENGTH / BOAT_DRAWING_HALF_LENGTH) * scale) // to scale
  }
  ctx.restore()
  ctx.globalAlpha = 1
  drawWear(ctx, width, height)
}

// The screen font is used only on the canvas, which some browsers don't count as a reason to fetch it: ask for it outright
onMounted(() => {
  if (canvas.value !== null && 'fonts' in document) {
    document.fonts.load(`${LARGEST_LETTERING}px ${getComputedStyle(canvas.value).getPropertyValue('--font-screen')}`).catch(() => undefined)
  }
})

useAnimationFrame(draw)
</script>

<template>
  <canvas ref="canvas" class="sonar-scope" role="img" :aria-label="translate('sonar.name')"></canvas>
</template>

<style scoped>
.sonar-scope {
  display: block;
  width: 100%;
  aspect-ratio: 1;
}
</style>
