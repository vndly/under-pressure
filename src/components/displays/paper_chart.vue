<!-- The navigator's paper chart: a printed hydrographic section of the trench, needing no power and showing no boat.
     Shallow water is tinted blue and fades to white paper with depth, the charted rock is printed buff with brown contour
     lines, the zones and the depth limit are in magenta, and a neat line with a scale of bars every 100 m frames it all.
     The sheet is folded, yellowed at its edges and ringed by a mug. The player's grease-pencil mark, kept by the mission,
     is moved by dragging or tapping on the chart, or with the arrow keys. Without a mark the sheet is a still picture,
     as the map selector shows it: drawn as on a desktop sheet, then shrunk to its box, lettering and all. -->
<script setup lang="ts">
import {computed, onMounted, ref} from 'vue'
import {colorWithAlpha, prepareCanvas, tokenColor, useAnimationFrame} from '@/components/displays/canvas_support'
import {COASTLINE_LEVEL, contourLines, type ContourLine} from '@/components/displays/chart_contours'
import {CHART_MARGIN} from '@/components/displays/paper_chart_aspect'
import type {MissionMap, Point} from '@/game/mission_map'
import {translate} from '@/language/translate'

const props = withDefaults(defineProps<{
  map: MissionMap // the seabed the chart is of
  depthLimit: number // metres: the depth limit it prints
  mark?: Point | null // the player's pencil mark; none makes the sheet a still picture
}>(), {
  mark: null,
})

const emit = defineEmits<{
  moveMark: [point: Point] // the player moved the pencil mark here, in metres
}>()

/** What every part of the sheet is drawn with */
interface Sheet {
  ctx: CanvasRenderingContext2D // drawing context, in CSS pixels
  width: number // CSS pixels across
  height: number // CSS pixels down
  scale: number // CSS pixels per metre
  font: string // the lettering's font family
}

const KEY_STEP = 25 // metres an arrow key moves the mark; a cell of the map
const SHIFT_KEY_STEP = 100 // metres an arrow key moves the mark with Shift held
const LETTERING = 13 // the lettering's pixel size, whatever the sheet's width, so no desktop window shrinks it
const TITLE_SIZE = 1.9 // the title's size as a share of the lettering's
const TITLE_INSET = 12 // pixels between the neat line and the title, across and down
const STILL_WIDTH = 1200 // CSS pixels a still picture's sheet is drawn across before it is shrunk to its box
const GRAIN_SPECKS = 900 // specks of grain in the paper
const SEA_TINTS = [
  0.6,
  0.42,
  0.26,
  0.13,
] // the blue over each 100 m of water from the surface down; deeper water is the paper's white

// The contour lines inside the rock: cells from open water and how dark each is
const INNER_CONTOURS = [
  [
    1.5,
    0.4,
  ],
  [
    2.5,
    0.26,
  ],
  [
    3.5,
    0.16,
  ],
] as const

const canvas = ref<HTMLCanvasElement | null>(null)
const dragging = ref(false) // whether a press on the chart is moving the mark
let drawn = '' // the size, picture size and mark the sheet was last drawn for, so it is drawn again only when one changes
let fingerDown = false // a finger is on the chart: the mark waits for it to lift, as the touch may pan the chart instead

/** Whether the sheet is a still picture, with no mark to move */
const still = computed(() => props.mark === null)

/**
 * A repeatable number from 0 to 1 for a seed, so the paper's grain and stains stay put.
 * @param seed Any number.
 */
function noise(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return value - Math.floor(value)
}

/**
 * Where a distance in metres from the map's top or left edge falls on the sheet, in CSS pixels.
 * @param sheet The sheet.
 * @param metres Metres across or down the map.
 */
function onSheet(sheet: Sheet, metres: number): number {
  return (CHART_MARGIN + metres) * sheet.scale
}

/**
 * Sets the lettering's font.
 * @param sheet The sheet.
 * @param share The size as a share of the sheet's lettering size.
 * @param weight The font's weight.
 * @param italic Whether it slopes.
 */
function letter(sheet: Sheet, share: number, weight: number, italic = false): void {
  sheet.ctx.font = `${italic ? 'italic ' : ''}${weight} ${LETTERING * share}px ${sheet.font}`
}

/**
 * Adds contour lines to the current path.
 * @param sheet The sheet.
 * @param lines The lines, in metres.
 * @param closeAll Whether to close every line, as a fill needs.
 */
function traceLines(sheet: Sheet, lines: ContourLine[], closeAll: boolean): void {
  const {
    ctx,
  } = sheet
  for (const line of lines) {
    line.points.forEach((point, index) => {
      if (index === 0) {
        ctx.moveTo(onSheet(sheet, point.x), onSheet(sheet, point.y))
      } else {
        ctx.lineTo(onSheet(sheet, point.x), onSheet(sheet, point.y))
      }
    })
    if (closeAll || line.closed) {
      ctx.closePath()
    }
  }
}

/**
 * Clips what is drawn next to the map, inside the neat line.
 * @param sheet The sheet.
 */
function clipToMap(sheet: Sheet): void {
  const map = props.map
  sheet.ctx.beginPath()
  sheet.ctx.rect(onSheet(sheet, 0), onSheet(sheet, 0), map.width * sheet.scale, map.height * sheet.scale)
  sheet.ctx.clip()
}

/**
 * Tints the water blue near the surface, fading to the paper's white with depth, as on a sea chart.
 * @param sheet The sheet.
 */
function drawSea(sheet: Sheet): void {
  const {
    ctx, scale,
  } = sheet
  const map = props.map
  const sea = tokenColor('--color-chart-sea')
  SEA_TINTS.forEach((alpha, band) => {
    ctx.fillStyle = colorWithAlpha(sea, alpha)
    ctx.fillRect(onSheet(sheet, 0), onSheet(sheet, band * 100), map.width * scale, 100 * scale)
  })
}

/**
 * Hatches the water below the depth limit in magenta, under the rock.
 * @param sheet The sheet.
 */
function hatchBelowLimit(sheet: Sheet): void {
  const {
    ctx,
  } = sheet
  const map = props.map
  const limit = onSheet(sheet, props.depthLimit)
  const bottom = onSheet(sheet, map.height)
  ctx.save()
  ctx.beginPath()
  ctx.rect(onSheet(sheet, 0), limit, map.width * sheet.scale, bottom - limit)
  ctx.clip()
  ctx.strokeStyle = colorWithAlpha(tokenColor('--color-chart-magenta'), 0.22)
  ctx.lineWidth = 0.8
  ctx.beginPath()
  for (let x = onSheet(sheet, 0) - (bottom - limit); x < onSheet(sheet, map.width); x += 7) {
    ctx.moveTo(x, bottom)
    ctx.lineTo(x + (bottom - limit), limit)
  }
  ctx.stroke()
  ctx.restore()
}

/**
 * Prints the charted rock: buff, with fainter contour lines inside it and its edge in brown ink. Rock missing from
 * the chart stays off it.
 * @param sheet The sheet.
 */
function drawRock(sheet: Sheet): void {
  const {
    ctx,
  } = sheet
  const map = props.map
  const ink = tokenColor('--color-chart-ink')
  const coastline = contourLines(map, COASTLINE_LEVEL)
  ctx.beginPath()
  traceLines(sheet, coastline, true)
  ctx.fillStyle = tokenColor('--color-chart-land')
  ctx.fill('evenodd')
  ctx.lineJoin = 'round'
  ctx.lineWidth = 0.8
  for (const [
    level,
    darkness,
  ] of INNER_CONTOURS) {
    ctx.strokeStyle = colorWithAlpha(ink, darkness)
    ctx.beginPath()
    traceLines(sheet, contourLines(map, level), false)
    ctx.stroke()
  }
  ctx.strokeStyle = ink
  ctx.lineWidth = 1.3
  ctx.beginPath()
  traceLines(sheet, coastline, true)
  ctx.stroke()
}

/**
 * Prints the depth limit, a magenta dash-dot line named at its right end.
 * @param sheet The sheet.
 */
function drawDepthLimit(sheet: Sheet): void {
  const {
    ctx, scale,
  } = sheet
  const map = props.map
  const depthLimit = props.depthLimit
  const limit = onSheet(sheet, depthLimit)
  const magenta = tokenColor('--color-chart-magenta')
  ctx.strokeStyle = magenta
  ctx.lineWidth = 1.5
  ctx.setLineDash([
    10,
    4,
    2,
    4,
  ])
  ctx.beginPath()
  ctx.moveTo(onSheet(sheet, 0), limit)
  ctx.lineTo(onSheet(sheet, map.width), limit)
  ctx.stroke()
  ctx.setLineDash([])
  letter(sheet, 1, 600)
  ctx.fillStyle = magenta
  ctx.textAlign = 'right'
  ctx.fillText(translate('chart.depthLimit', {
    depth: depthLimit,
  }), onSheet(sheet, map.width) - 6 * scale - 4, limit - 5)
  ctx.textAlign = 'left'
}

/**
 * Prints the zones in dashed magenta with their names, the dock boxed and hatched, and the start as a ring.
 * @param sheet The sheet.
 */
function drawMarkings(sheet: Sheet): void {
  const {
    ctx, scale,
  } = sheet
  const map = props.map
  const ink = tokenColor('--color-chart-ink')
  const magenta = tokenColor('--color-chart-magenta')
  ctx.strokeStyle = magenta
  ctx.fillStyle = magenta
  ctx.lineWidth = 1.1
  ctx.setLineDash([
    6,
    4,
  ])
  letter(sheet, 1, 600, true)
  for (const zone of map.zones) {
    ctx.strokeRect(onSheet(sheet, zone.x), onSheet(sheet, zone.y), zone.width * scale, zone.height * scale)
    ctx.fillText(translate(`zone.${zone.label}`), onSheet(sheet, zone.x) + 2, onSheet(sheet, zone.y) - 5)
  }
  ctx.setLineDash([])

  const dock = map.destination
  ctx.strokeStyle = ink
  ctx.fillStyle = ink
  ctx.lineWidth = 1.6
  ctx.strokeRect(onSheet(sheet, dock.x), onSheet(sheet, dock.y), dock.width * scale, dock.height * scale)
  ctx.lineWidth = 0.8
  ctx.beginPath()
  for (let along = 0; along < dock.width + dock.height; along += 12) {
    ctx.moveTo(onSheet(sheet, dock.x + Math.min(along, dock.width)), onSheet(sheet, dock.y + Math.max(0, along - dock.width)))
    ctx.lineTo(onSheet(sheet, dock.x + Math.max(0, along - dock.height)), onSheet(sheet, dock.y + Math.min(along, dock.height)))
  }
  ctx.stroke()
  letter(sheet, 1, 700)
  ctx.fillText(translate('chart.dock'), onSheet(sheet, dock.x) + 2, onSheet(sheet, dock.y) - 5)

  ctx.lineWidth = 1.3
  ctx.beginPath()
  ctx.arc(onSheet(sheet, map.start.x), onSheet(sheet, map.start.y), 4, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillText(translate('chart.start'), onSheet(sheet, map.start.x) + 9, onSheet(sheet, map.start.y) + 4)
}

/**
 * Prints the depth every 100 m in the left margin, the neat line round the map with a scale of bars every 100 m
 * between its two rules, and the title in the map's top left corner.
 * @param sheet The sheet.
 */
function drawFrame(sheet: Sheet): void {
  const {
    ctx, scale,
  } = sheet
  const map = props.map
  const ink = tokenColor('--color-chart-ink')
  ctx.fillStyle = ink
  ctx.strokeStyle = ink
  letter(sheet, 0.9, 600)
  ctx.textAlign = 'right'
  for (let depth = 100; depth < map.height; depth += 100) {
    ctx.fillText(`${depth}`, onSheet(sheet, 0) - 14 * scale, onSheet(sheet, depth) + LETTERING * 0.3)
  }

  const left = onSheet(sheet, 0)
  const top = onSheet(sheet, 0)
  const right = onSheet(sheet, map.width)
  const bottom = onSheet(sheet, map.height)
  const gap = Math.max(4, 9 * scale)
  ctx.lineWidth = 0.8
  ctx.strokeRect(left, top, right - left, bottom - top)
  ctx.lineWidth = 1.6
  ctx.strokeRect(left - gap, top - gap, right - left + gap * 2, bottom - top + gap * 2)
  for (let across = 0; across < map.width; across += 200) {
    const barWidth = Math.min(100, map.width - across) * scale
    ctx.fillRect(onSheet(sheet, across), top - gap, barWidth, gap)
    ctx.fillRect(onSheet(sheet, across), bottom, barWidth, gap)
  }
  for (let depth = 0; depth < map.height; depth += 200) {
    const barHeight = Math.min(100, map.height - depth) * scale
    ctx.fillRect(left - gap, onSheet(sheet, depth), gap, barHeight)
    ctx.fillRect(right, onSheet(sheet, depth), gap, barHeight)
  }

  // The title in the map's top left corner, its capitals' tops a little below the neat line
  ctx.textAlign = 'left'
  letter(sheet, TITLE_SIZE, 700)
  ctx.fillText(map.name.toUpperCase(), left + TITLE_INSET, top + TITLE_INSET + LETTERING * TITLE_SIZE * 0.75)
}

/**
 * Ages the paper: grain all over, yellowing towards the edges, a mug's ring, and the folds across and down.
 * @param sheet The sheet.
 */
function agePaper(sheet: Sheet): void {
  const {
    ctx, width, height,
  } = sheet
  const aged = tokenColor('--color-aged')
  for (let i = 0; i < GRAIN_SPECKS; i++) {
    ctx.fillStyle = colorWithAlpha(aged, 0.05 * noise(i * 3.1))
    ctx.fillRect(noise(i) * width, noise(i + 0.5) * height, 1 + noise(i * 7) * 2, 1 + noise(i * 9) * 2)
  }
  const edges = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.35, width / 2, height / 2, Math.max(width, height) * 0.62)
  edges.addColorStop(0, colorWithAlpha(aged, 0))
  edges.addColorStop(1, colorWithAlpha(aged, 0.32))
  ctx.fillStyle = edges
  ctx.fillRect(0, 0, width, height)

  // A mug's ring: three uneven strokes and a faint stain inside them
  const ringX = width * 0.83
  const ringY = height * 0.7
  const ringRadius = height * 0.16
  for (let stroke = 0; stroke < 3; stroke++) {
    ctx.strokeStyle = colorWithAlpha(aged, 0.16 - stroke * 0.04)
    ctx.lineWidth = 2.5 - stroke * 0.6
    ctx.beginPath()
    for (let step = 0; step <= 64; step++) {
      const angle = (step / 64) * Math.PI * 2
      const wobble = 1 + (noise(step + stroke * 17) - 0.5) * 0.04
      const x = ringX + Math.cos(angle) * ringRadius * wobble + stroke
      const y = ringY + Math.sin(angle) * ringRadius * wobble * 0.97 - stroke
      if (step === 0) {
        ctx.moveTo(x, y)
      } else {
        ctx.lineTo(x, y)
      }
    }
    ctx.stroke()
  }
  ctx.fillStyle = colorWithAlpha(aged, 0.05)
  ctx.beginPath()
  ctx.arc(ringX, ringY, ringRadius, 0, Math.PI * 2)
  ctx.fill()

  // Folded in three across and in two down: a light ridge beside a shadow
  const shade = tokenColor('--color-grime')
  const ridge = tokenColor('--color-paper-ridge')
  const fold = (gradient: CanvasGradient): CanvasGradient => {
    gradient.addColorStop(0, colorWithAlpha(ridge, 0))
    gradient.addColorStop(0.45, ridge)
    gradient.addColorStop(0.5, colorWithAlpha(shade, 0.2))
    gradient.addColorStop(1, colorWithAlpha(shade, 0))
    return gradient
  }
  for (const share of [
    1 / 3,
    2 / 3,
  ]) {
    const x = width * share
    ctx.fillStyle = fold(ctx.createLinearGradient(x - 14, 0, x + 14, 0))
    ctx.fillRect(x - 14, 0, 28, height)
  }
  ctx.fillStyle = fold(ctx.createLinearGradient(0, height / 2 - 12, 0, height / 2 + 12))
  ctx.fillRect(0, height / 2 - 12, width, 24)
}

/**
 * Draws the player's grease-pencil mark: a waxy cross in an open ring.
 * @param sheet The sheet.
 * @param mark Where the mark is, in metres.
 */
function drawMark(sheet: Sheet, mark: Point): void {
  const {
    ctx,
  } = sheet
  const x = onSheet(sheet, mark.x)
  const y = onSheet(sheet, mark.y)
  const red = tokenColor('--color-grease-pencil')
  const arm = 8
  ctx.save()
  ctx.lineCap = 'round'
  // A firm stroke, then two lighter ones slightly off it, as wax leaves on paper
  for (let pass = 0; pass < 3; pass++) {
    const jitter = (noise(pass * 5) - 0.5) * 1.2
    ctx.strokeStyle = colorWithAlpha(red, pass === 0 ? 0.9 : 0.35)
    ctx.lineWidth = pass === 0 ? 2.6 : 1.4
    ctx.beginPath()
    ctx.moveTo(x - arm + jitter, y - arm)
    ctx.lineTo(x + arm, y + arm + jitter)
    ctx.moveTo(x + arm + jitter, y - arm)
    ctx.lineTo(x - arm, y + arm - jitter)
    ctx.stroke()
  }
  ctx.lineWidth = 1.8
  ctx.strokeStyle = colorWithAlpha(red, 0.8)
  ctx.beginPath()
  ctx.arc(x, y, 13, 0.3, Math.PI * 2 - 0.1)
  ctx.stroke()
  ctx.restore()
}

/**
 * Draws the whole sheet, only when its map, its size, its picture's size or the mark has changed since it was last
 * drawn: the picture is cleared whenever it is resized to a new pixel density, though the sheet keeps its size on the
 * page.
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
  const map = props.map
  const mark = props.mark
  const state = `${map.name} ${props.depthLimit} ${width} ${height} ${canvas.value.width} ${canvas.value.height} ${mark === null ? 'still' : `${mark.x} ${mark.y}`}`
  if (width <= 0 || height <= 0 || state === drawn) {
    return
  }
  drawn = state
  // A still picture is laid out on a desktop-sized sheet and shrunk to its box, so its lettering shrinks with it
  const shrink = mark === null ? width / STILL_WIDTH : 1
  ctx.scale(shrink, shrink)
  const sheetWidth = width / shrink
  const sheetHeight = height / shrink
  const sheet: Sheet = {
    ctx: ctx,
    width: sheetWidth,
    height: sheetHeight,
    scale: sheetWidth / (map.width + CHART_MARGIN * 2),
    font: getComputedStyle(canvas.value).getPropertyValue('--font-label'),
  }

  ctx.fillStyle = tokenColor('--color-chart-paper')
  ctx.fillRect(0, 0, sheetWidth, sheetHeight)
  ctx.save()
  clipToMap(sheet)
  drawSea(sheet)
  hatchBelowLimit(sheet)
  drawRock(sheet)
  ctx.restore()
  drawDepthLimit(sheet)
  drawMarkings(sheet)
  drawFrame(sheet)
  agePaper(sheet)
  if (mark !== null) {
    drawMark(sheet, mark)
  }
}

/**
 * Puts the mark where the pointer is on the chart.
 * @param event The pointer event.
 */
function markAt(event: PointerEvent): void {
  if (canvas.value === null || still.value) {
    return
  }
  const box = canvas.value.getBoundingClientRect()
  const map = props.map
  const scale = box.width / (map.width + CHART_MARGIN * 2)
  if (scale <= 0) {
    return
  }
  emit('moveMark', {
    x: (event.clientX - box.left) / scale - CHART_MARGIN,
    y: (event.clientY - box.top) / scale - CHART_MARGIN,
  })
}

/**
 * Starts moving the mark: a mouse or pen moves it to the press and drags it until it lets go. A finger only places it
 * where it lifts, as on a narrow screen a swipe pans the chart instead, and the browser then cancels the touch.
 * @param event The pointer event.
 */
function onPointerDown(event: PointerEvent): void {
  if (still.value) {
    return
  }
  if (event.pointerType === 'touch') {
    fingerDown = true
    return
  }
  dragging.value = true
  canvas.value?.setPointerCapture?.(event.pointerId)
  markAt(event)
}

/**
 * Lets go of the mark, placing it where a finger lifts.
 * @param event The pointer event.
 */
function onPointerUp(event: PointerEvent): void {
  if (fingerDown) {
    markAt(event)
  }
  fingerDown = false
  dragging.value = false
}

/**
 * Lets go without moving the mark, as when the browser takes a swipe to pan the chart.
 */
function onPointerCancel(): void {
  fingerDown = false
  dragging.value = false
}

/**
 * Moves the mark with the pointer while pressed.
 * @param event The pointer event.
 */
function onPointerMove(event: PointerEvent): void {
  if (dragging.value) {
    markAt(event)
  }
}

/**
 * Moves the mark a cell with the arrow keys, four with Shift held.
 * @param event The key event.
 */
function onKeydown(event: KeyboardEvent): void {
  const step = event.shiftKey ? SHIFT_KEY_STEP : KEY_STEP
  const moves: Partial<Record<string, Point>> = {
    ArrowLeft: {
      x: -step,
      y: 0,
    },
    ArrowRight: {
      x: step,
      y: 0,
    },
    ArrowUp: {
      x: 0,
      y: -step,
    },
    ArrowDown: {
      x: 0,
      y: step,
    },
  }
  const move = moves[event.key]
  const mark = props.mark
  if (move === undefined || mark === null) {
    return
  }
  event.preventDefault()
  emit('moveMark', {
    x: mark.x + move.x,
    y: mark.y + move.y,
  })
}

// The label font is used only on the canvas, which some browsers don't count as a reason to fetch it: ask for both
// weights outright, and draw the sheet again once they are in
onMounted(() => {
  if (canvas.value !== null && 'fonts' in document) {
    const family = getComputedStyle(canvas.value).getPropertyValue('--font-label')
    Promise.all([
      document.fonts.load(`400 ${LETTERING}px ${family}`),
      document.fonts.load(`700 ${LETTERING}px ${family}`),
    ]).then(() => {
      drawn = ''
    }).catch(() => undefined)
  }
})

useAnimationFrame(draw)
</script>

<template>
  <div class="paper-chart">
    <canvas
      ref="canvas"
      class="paper-chart-sheet"
      :class="{'is-still': still}"
      :tabindex="still ? undefined : 0"
      role="img"
      :aria-label="translate(still ? 'chart.name' : 'chart.nameWithMark', {map: map.name})"
      :aria-keyshortcuts="still ? undefined : 'ArrowLeft ArrowRight ArrowUp ArrowDown'"
      :style="{aspectRatio: `${map.width + CHART_MARGIN * 2} / ${map.height + CHART_MARGIN * 2}`}"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
      @keydown="onKeydown"
    ></canvas>
  </div>
</template>

<style scoped>
.paper-chart {
  border-radius: 0.25rem;
  box-shadow: 0 0.25rem 0.75rem var(--color-shadow);
}

.paper-chart-sheet {
  display: block;
  width: 100%;
  border-radius: 0.125rem;
  cursor: crosshair;
  touch-action: none;
}

.paper-chart-sheet:focus-visible {
  outline: 0.1875rem solid var(--color-lamp);
  outline-offset: 0.1875rem;
}

/* A still picture shows no mark to place, and leaves a swipe on it to scroll the page round it */
.paper-chart-sheet.is-still {
  cursor: inherit;
  touch-action: auto;
}

/* Narrow screens: the sheet keeps a readable size and pans sideways; a tap places the mark, a swipe pans */
@media (max-width: 64rem) {
  .paper-chart:has(.paper-chart-sheet:not(.is-still)) {
    overflow-x: auto;
  }

  .paper-chart-sheet:not(.is-still) {
    width: 60rem;
    max-width: none;
    touch-action: pan-x;
  }
}
</style>
