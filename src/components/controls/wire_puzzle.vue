<!-- A tripped breaker's wiring: plug each coloured wire into the terminal of its colour, by dragging it there or by choosing the wire and then the terminal -->
<script setup lang="ts">
import {computed, inject, ref, useTemplateRef, watch} from 'vue'
import {SOUND_BOARD} from '@/audio/sound_board_key'
import {wireLayout, type WireColor} from '@/components/controls/wire_layout'
import {useDrawingWear} from '@/components/rooms/part_paint'
import WearPieces from '@/components/rooms/wear_pieces.vue'

/** A point of the drawing */
interface DrawingPoint {
  x: number // across the drawing
  y: number // down the drawing
}

/** A wire being dragged towards the terminals */
interface WireDrag {
  wireIndex: number // the wire's place in the left column
  pointerId: number // the pointer dragging it
  startClientX: number // where the pointer took hold, across the screen in pixels
  startClientY: number // where the pointer took hold, down the screen in pixels
  moved: boolean // whether the pointer has gone far enough to count as a drag rather than a click
  x: number // where the plug is now, across the drawing
  y: number // where the plug is now, down the drawing
}

const props = withDefaults(defineProps<{
  wireCount: number // how many wires to connect, from 2 to 8
  seed: number // picks the colours and both orders; a new seed, or a new wireCount, starts a fresh puzzle
  disabled?: boolean // a dead box: no wire can be moved
}>(), {
  disabled: false,
})

const emit = defineEmits<{
  solved: [] // every wire is in its terminal; sent once per puzzle
}>()

// Names read out for each colour
const colorNames: Record<WireColor, string> = {
  red: 'Red',
  yellow: 'Yellow',
  blue: 'Blue',
  white: 'White',
  green: 'Green',
  orange: 'Orange',
  violet: 'Violet',
  grey: 'Grey',
}

// The drawing is boxWidth wide and grows by rowSpacing for each wire
const boxWidth = 200
const rowSpacing = 32
const firstRowY = 24

// Where each wire comes into the box, where its plug rests, and where the terminals sit, across the drawing
const anchorX = 12
const restX = 40
const terminalX = 158

// A connected plug sits this far left of its terminal screw, so its pin touches the screw
const seatedOffset = 16

// A dragged plug dropped within this box around a terminal goes into it, in drawing units
const dropReachLeft = 40
const dropReachRight = 34

// A pointer must move this far, in screen pixels, before a press on a wire counts as a drag
const dragThreshold = 4

const sound = inject(SOUND_BOARD, null) // plays a wire seating or being refused; none on screens that hand down no board
const box = useTemplateRef<HTMLDivElement>('box')
const drawing = useTemplateRef<SVGSVGElement>('drawing')
const connected = ref<WireColor[]>([]) // the colours already in their terminals
const selectedWire = ref<number | null>(null) // the wire chosen by click, waiting for a terminal
const drag = ref<WireDrag | null>(null) // the wire being dragged, if any
let ignoreNextClick = false // set after a drag, whose release also fires a click on the wire

/** The wire colours down the left, and the terminal colours down the right, never in the same order */
const layout = computed(() => wireLayout(props.wireCount, props.seed))

// The box and its terminals wear; the wires, moved about, are left alone. Each terminal's band is worn by its colour,
// so each order of the terminals keeps its wear under a name of its own
const wear = useDrawingWear(drawing, () => `wires-${props.wireCount}-${layout.value.terminals.join('-')}`, {
  leftOut: '.wire-puzzle-cable, .wire-puzzle-cable-edge, .wire-puzzle-selection, .wire-puzzle-pin, .wire-puzzle-plug',
})

/** The drawing's height, which fits the rows */
const boxHeight = computed(() => firstRowY * 2 + (layout.value.wires.length - 1) * rowSpacing)

/**
 * Returns the height of a row in the drawing
 */
function rowY(index: number): number {
  return firstRowY + index * rowSpacing
}

/**
 * Returns whether a wire is in its terminal
 */
function isConnected(color: WireColor): boolean {
  return connected.value.includes(color)
}

/**
 * Returns the style that hands a wire's colour token to the drawing
 */
function colorStyle(color: WireColor): Record<string, string> {
  return {
    '--wire-color': `var(--color-wire-${color})`,
  }
}

/**
 * Returns the style that lays a button over a spot of the drawing, so the two stay aligned at any size
 */
function overlayStyle(centreX: number, centreY: number, width: number, height: number): Record<string, string> {
  return {
    left: `${(centreX - width / 2) / boxWidth * 100}%`,
    top: `${(centreY - height / 2) / boxHeight.value * 100}%`,
    width: `${width / boxWidth * 100}%`,
    height: `${height / boxHeight.value * 100}%`,
  }
}

/**
 * Returns a cable's path from where it enters the box to its plug, curving like a loose wire
 */
function cablePath(fromY: number, plugX: number, plugY: number): string {
  const endX = plugX - 8
  const handle = Math.max(24, Math.abs(endX - anchorX) * 0.45)
  return `M ${anchorX} ${fromY} C ${anchorX + handle} ${fromY}, ${endX - handle} ${plugY}, ${endX} ${plugY}`
}

/** Each wire as drawn: its cable, and its plug at rest, on the end of a drag, or in its terminal */
const wireDrawings = computed(() => layout.value.wires
  .map((color, index) => {
    let plugX = restX
    let plugY = rowY(index)
    const terminalIndex = layout.value.terminals.indexOf(color)
    const dragging = drag.value?.wireIndex === index && drag.value.moved
    if (isConnected(color)) {
      plugX = terminalX - seatedOffset
      plugY = rowY(terminalIndex)
    } else if (dragging && drag.value) {
      plugX = drag.value.x
      plugY = drag.value.y
    }

    return {
      color: color,
      anchorY: rowY(index),
      cable: cablePath(rowY(index), plugX, plugY),
      plugX: Math.round(plugX * 100) / 100,
      plugY: Math.round(plugY * 100) / 100,
      selected: selectedWire.value === index,
      dragging: dragging,
    }
  })
  // The wire in hand is drawn over the others
  .sort((first, second) => Number(first.dragging) - Number(second.dragging)))

/**
 * Converts a pointer's position on screen to the drawing, kept inside the box
 */
function toDrawing(event: PointerEvent): DrawingPoint | null {
  const bounds = box.value?.getBoundingClientRect()
  if (!bounds || bounds.width === 0 || bounds.height === 0) {
    return null
  }

  return {
    x: Math.min(boxWidth, Math.max(0, (event.clientX - bounds.left) / bounds.width * boxWidth)),
    y: Math.min(boxHeight.value, Math.max(0, (event.clientY - bounds.top) / bounds.height * boxHeight.value)),
  }
}

/**
 * Returns the terminal a plug dropped at a point of the drawing would go into, or null when it is over none
 */
function terminalAt(x: number, y: number): number | null {
  if (x < terminalX - dropReachLeft || x > terminalX + dropReachRight) {
    return null
  }

  const index = Math.round((y - firstRowY) / rowSpacing)
  return index >= 0 && index < layout.value.terminals.length ? index : null
}

/**
 * Plugs a wire into its terminal with the sound of it seating, and reports the puzzle solved when it was the last
 */
function connect(wireIndex: number) {
  const color = layout.value.wires[wireIndex]
  if (color === undefined || isConnected(color)) {
    return
  }

  connected.value = [
    ...connected.value,
    color,
  ]
  sound?.touch('seated')
  if (connected.value.length === layout.value.wires.length) {
    emit('solved')
  }
}

/**
 * Tries a wire in a terminal: it goes in when the colours match, and is refused and springs back otherwise
 */
function tryTerminal(wireIndex: number, terminalIndex: number) {
  if (layout.value.terminals[terminalIndex] === layout.value.wires[wireIndex]) {
    connect(wireIndex)
  } else {
    sound?.touch('refused')
  }
}

/**
 * Takes hold of a wire with the pointer, capturing it so the drag follows it anywhere
 */
function onWirePointerDown(event: PointerEvent, wireIndex: number) {
  const color = layout.value.wires[wireIndex]
  ignoreNextClick = false
  if (props.disabled || drag.value !== null || event.button !== 0 || color === undefined || isConnected(color)) {
    return
  }

  if (event.currentTarget instanceof Element) {
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  drag.value = {
    wireIndex: wireIndex,
    pointerId: event.pointerId,
    startClientX: event.clientX,
    startClientY: event.clientY,
    moved: false,
    x: restX,
    y: rowY(wireIndex),
  }
}

/**
 * Pulls the wire's plug after the pointer, once it has moved far enough to be a drag
 */
function onWirePointerMove(event: PointerEvent) {
  const current = drag.value
  if (current === null || event.pointerId !== current.pointerId) {
    return
  }

  if (!current.moved && Math.hypot(event.clientX - current.startClientX, event.clientY - current.startClientY) < dragThreshold) {
    return
  }

  const point = toDrawing(event)
  if (point !== null) {
    current.moved = true
    current.x = point.x
    current.y = point.y
  }
}

/**
 * Drops a dragged wire: into the terminal under it if the colours match, back to rest otherwise
 */
function onWirePointerUp(event: PointerEvent) {
  const current = drag.value
  if (current === null || event.pointerId !== current.pointerId) {
    return
  }

  drag.value = null
  if (!current.moved) {
    return
  }

  ignoreNextClick = true
  selectedWire.value = null
  const point = toDrawing(event)
  const terminalIndex = point === null ? null : terminalAt(point.x, point.y)
  if (terminalIndex !== null) {
    tryTerminal(current.wireIndex, terminalIndex)
  }
}

/**
 * Springs a dragged wire back when its pointer is cancelled or loses its capture
 */
function onWirePointerCancel(event: PointerEvent) {
  if (drag.value?.pointerId === event.pointerId) {
    drag.value = null
  }
}

/**
 * Forgets a drag's leftover click before a key press clicks the wire, in case the drag's release fired no click
 */
function onWireKeydown() {
  ignoreNextClick = false
}

/**
 * Chooses a wire, or puts it down again when it was already chosen; the click that ends a drag is ignored
 */
function onWireClick(wireIndex: number) {
  if (ignoreNextClick) {
    ignoreNextClick = false
    return
  }

  selectedWire.value = selectedWire.value === wireIndex ? null : wireIndex
}

/**
 * Tries the chosen wire in a terminal; either way the wire is no longer chosen
 */
function onTerminalClick(terminalIndex: number) {
  if (selectedWire.value === null) {
    return
  }

  tryTerminal(selectedWire.value, terminalIndex)
  selectedWire.value = null
}

/**
 * Starts the puzzle afresh: every wire out and back at rest
 */
function reset() {
  connected.value = []
  selectedWire.value = null
  drag.value = null
  ignoreNextClick = false
}

watch(() => [
  props.seed,
  props.wireCount,
], reset)

// A box that goes dead drops the wire in hand
watch(() => props.disabled, (disabled) => {
  if (disabled) {
    selectedWire.value = null
    drag.value = null
  }
})

/** Sizes the box to the drawing's proportions */
const boxStyle = computed(() => ({
  aspectRatio: `${boxWidth} / ${boxHeight.value}`,
}))
</script>

<template>
  <div
    ref="box"
    class="wire-puzzle"
    :class="{'is-disabled': disabled}"
    :style="boxStyle"
  >
    <svg ref="drawing" class="wire-puzzle-drawing" :viewBox="`0 0 ${boxWidth} ${boxHeight}`" aria-hidden="true">
      <rect class="wire-puzzle-back" x="1" y="1" :width="boxWidth - 2" :height="boxHeight - 2" rx="4" />

      <!-- Screw terminals, each with a band of the colour it takes -->
      <g v-for="(color, index) in layout.terminals" :key="`terminal-${color}`" :style="colorStyle(color)">
        <rect class="wire-puzzle-band" :x="terminalX + 14" :y="rowY(index) - 6" width="16" height="12" rx="2" />
        <circle class="wire-puzzle-screw" :cx="terminalX" :cy="rowY(index)" r="7" />
        <line class="wire-puzzle-screw-slot" :x1="terminalX - 4" :y1="rowY(index) + 2.5" :x2="terminalX + 4" :y2="rowY(index) - 2.5" />
      </g>

      <WearPieces :pieces="wear.fixed" />

      <!-- Wires: each comes in through a grommet on the left and ends in a plug -->
      <g v-for="wire in wireDrawings" :key="`wire-${wire.color}`" :style="colorStyle(wire.color)">
        <circle class="wire-puzzle-grommet" :cx="anchorX" :cy="wire.anchorY" r="5" />
        <path class="wire-puzzle-cable-edge" :d="wire.cable" />
        <path class="wire-puzzle-cable" :d="wire.cable" />
        <g :transform="`translate(${wire.plugX} ${wire.plugY})`">
          <rect v-if="wire.selected" class="wire-puzzle-selection" x="-11" y="-9" width="28" height="18" rx="3" />
          <rect class="wire-puzzle-pin" x="7" y="-2" width="8" height="4" />
          <rect class="wire-puzzle-plug" x="-8" y="-6" width="16" height="12" rx="2" />
        </g>
      </g>
    </svg>

    <button
      v-for="(color, index) in layout.wires"
      :key="`end-${color}`"
      class="wire-puzzle-end"
      type="button"
      :aria-label="isConnected(color) ? `${colorNames[color]} wire, connected` : `${colorNames[color]} wire`"
      :aria-pressed="selectedWire === index"
      :disabled="disabled || isConnected(color)"
      :style="overlayStyle(restX + 2, rowY(index), 32, 24)"
      @pointerdown="onWirePointerDown($event, index)"
      @pointermove="onWirePointerMove"
      @pointerup="onWirePointerUp"
      @pointercancel="onWirePointerCancel"
      @lostpointercapture="onWirePointerCancel"
      @keydown="onWireKeydown"
      @click="onWireClick(index)"
    />
    <button
      v-for="(color, index) in layout.terminals"
      :key="`slot-${color}`"
      class="wire-puzzle-terminal"
      type="button"
      :aria-label="`${colorNames[color]} terminal`"
      :disabled="disabled || isConnected(color)"
      :style="overlayStyle(terminalX + 10, rowY(index), 40, 24)"
      @click="onTerminalClick(index)"
    />
  </div>
</template>

<style scoped>
/* The drawing fills the box; the buttons lie over its plugs and terminals */
.wire-puzzle {
  position: relative;
  width: 100%;
  user-select: none;
  -webkit-user-select: none;
}

.wire-puzzle.is-disabled {
  opacity: 0.55;
}

.wire-puzzle-drawing {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
}

.wire-puzzle-back {
  fill: var(--color-plate);
  stroke: var(--color-panel-shadow);
  stroke-width: 2;
}

.wire-puzzle-band {
  fill: var(--wire-color);
  stroke: var(--color-ink);
  stroke-width: 1;
}

.wire-puzzle-screw {
  fill: var(--color-brass);
  stroke: var(--color-brass-dark);
  stroke-width: 1.5;
}

.wire-puzzle-screw-slot {
  stroke: var(--color-brass-dark);
  stroke-width: 1.5;
}

.wire-puzzle-grommet {
  fill: var(--color-bakelite);
  stroke: var(--color-panel-shadow);
  stroke-width: 1;
}

/* Insulated cable: the colour over a darker edge */
.wire-puzzle-cable-edge {
  fill: none;
  stroke: var(--color-ink);
  stroke-width: 6;
  stroke-linecap: round;
}

.wire-puzzle-cable {
  fill: none;
  stroke: var(--wire-color);
  stroke-width: 4;
  stroke-linecap: round;
}

.wire-puzzle-pin {
  fill: var(--color-brass);
}

.wire-puzzle-plug {
  fill: var(--wire-color);
  stroke: var(--color-ink);
  stroke-width: 1.2;
}

.wire-puzzle-selection {
  fill: none;
  stroke: var(--color-lamp);
  stroke-width: 1.5;
}

.wire-puzzle-end,
.wire-puzzle-terminal {
  position: absolute;
  padding: 0;
  border: 0;
  border-radius: 0.25rem;
  background: none;
  cursor: pointer;
}

.wire-puzzle-end {
  touch-action: none;
  cursor: grab;
}

.wire-puzzle-end:disabled,
.wire-puzzle-terminal:disabled {
  cursor: default;
}
</style>
