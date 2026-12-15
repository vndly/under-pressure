<!-- An order telegraph: a round cream face whose segments, each engraved with an order, fan across its top half or down
     its right half, and a brass handle whose frame outlines the segment it is set to, a bakelite ball knob past the rim.
     Drag the handle round, click a segment or use the arrow keys; it clicks from order to order and never rests between
     two. -->
<script setup lang="ts">
import {computed, inject, useId, useTemplateRef} from 'vue'
import {SOUND_BOARD} from '@/audio/sound_board_key'
import {useSteppedTurning} from '@/components/controls/stepped_turning'
import {useDrawingWear} from '@/components/rooms/part_paint'
import WearPieces from '@/components/rooms/wear_pieces.vue'

/** How the segments lie: fanned across the top half, left to right, or down the right half, bottom to top */
type TelegraphLayout = 'across' | 'down'

const props = defineProps<{
  modelValue: number // the place of the order the handle is set to, among the orders
  orders: readonly string[] // the orders engraved on the segments, in turning order: left to right across, bottom to top down
  spokenOrders?: readonly string[] // the orders as assistive technology reads them, where two segments are engraved alike; the engraved ones if left out
  label: string // the telegraph's name, engraved in the half of the face the segments leave free and read out to assistive technology
  layout: TelegraphLayout // how the segments lie
}>()

const emit = defineEmits<{
  'update:modelValue': [value: number] // the place of the order the handle was turned to
}>()

const CX = 100 // the pivot's centre, in the drawing's units, across
const CY = 110 // and down
const VIEW_X = -6 // the view box's left edge, leaving room for the knob past the rim at the ends
const VIEW_Y = -4 // its top edge
const VIEW_WIDTH = 222 // its width, to the knob past the rim at three o'clock
const VIEW_HEIGHT = 214 // its height, to the knob past the rim at the bottom
const RIM_RADIUS = 93 // the bakelite rim round the face
const FACE_RADIUS = 84 // the cream face
const SEGMENT_INNER = 26 // the segments' inner edge, round the hub
const SEGMENT_OUTER = 80 // their outer edge, inside the face
const HUB_RADIUS = 11 // the brass boss the handle turns on
const KNOB_REACH = 100 // the knob's centre, past the rim
const KNOB_RADIUS = 10 // the knob
const LETTER_WIDTH = 0.55 // a letter's width, as a share of its size, in the engraving's bold semi-condensed face
// The orders' letter size: both telegraphs' five orders get 36° segments, the thrust's longer names across set smaller
const LETTER_SIZE: Record<TelegraphLayout, number> = {
  across: 11.5,
  down: 14,
}

const sound = inject(SOUND_BOARD, null) // plays the knock of each order; none on screens that hand down no board
const drawing = useTemplateRef<SVGSVGElement>('drawing')
// The handle carries its own wear, so it turns with it; the face keeps its own. The knob's shading and glint are left
// out: the wear reads a pixel's material from its colour, and the shading's blend passes nearer other tokens
const wear = useDrawingWear(drawing, () => `telegraph-${props.label}`, {
  moving: [
    {
      part: '.order-telegraph-handle',
    },
  ],
  leftOut: '.order-telegraph-knob-shading, .order-telegraph-knob-glint',
})
const drawingId = useId() // keeps this telegraph's gradient id apart from any other drawing's

/** Each segment's sweep, in degrees: the half of the face shared evenly among the orders */
const sweep = computed(() => 180 / Math.max(1, props.orders.length))

/**
 * The angle of an edge between segments, clockwise from twelve o'clock in degrees: across, from nine o'clock round to
 * three; down, from six o'clock back up to twelve.
 * @param edge The edge's place, from 0 before the first order to the count of orders after the last.
 */
function edgeAngle(edge: number): number {
  return props.layout === 'across' ? -90 + sweep.value * edge : 180 - sweep.value * edge
}

/**
 * The angle of an order's segment's middle, clockwise from twelve o'clock in degrees.
 * @param place The order's place among the orders.
 */
function angleOf(place: number): number {
  return (edgeAngle(place) + edgeAngle(place + 1)) / 2
}

/**
 * A point at a radius from the pivot, at an angle clockwise from twelve o'clock.
 * @param radius The distance from the pivot, in the drawing's units.
 * @param degrees The angle.
 */
function pointAt(radius: number, degrees: number) {
  const radians = degrees * Math.PI / 180
  return {
    x: Math.round((CX + radius * Math.sin(radians)) * 100) / 100,
    y: Math.round((CY - radius * Math.cos(radians)) * 100) / 100,
  }
}

/**
 * The outline of a ring segment round the pivot, between the segments' inner and outer edges.
 * @param from Its edge with the lower angle, in degrees clockwise from twelve o'clock.
 * @param to Its edge with the higher angle.
 */
function segmentPath(from: number, to: number): string {
  const outerFrom = pointAt(SEGMENT_OUTER, from)
  const outerTo = pointAt(SEGMENT_OUTER, to)
  const innerTo = pointAt(SEGMENT_INNER, to)
  const innerFrom = pointAt(SEGMENT_INNER, from)
  return `M ${outerFrom.x} ${outerFrom.y} A ${SEGMENT_OUTER} ${SEGMENT_OUTER} 0 0 1 ${outerTo.x} ${outerTo.y} `
    + `L ${innerTo.x} ${innerTo.y} A ${SEGMENT_INNER} ${SEGMENT_INNER} 0 0 0 ${innerFrom.x} ${innerFrom.y} Z`
}

/**
 * How far to turn an order's name: along the arc at the top of the face when it fits there, else along the radius,
 * reading outwards on the right and inwards on the left.
 * @param name The order.
 * @param angle Its segment's middle.
 */
function letteringTurn(name: string, angle: number): number {
  const midRadius = (SEGMENT_INNER + SEGMENT_OUTER) / 2
  const arc = midRadius * sweep.value * Math.PI / 180
  const fitsAlong = name.length * LETTER_SIZE[props.layout] * LETTER_WIDTH <= arc * 0.8
  if (Math.abs(angle) < 25 && fitsAlong) {
    return angle
  }
  return angle > 0 ? angle - 90 : angle + 90
}

/** The place of the order the handle is set to, kept among the orders */
const place = computed(() => Math.max(0, Math.min(props.orders.length - 1, Math.round(props.modelValue))))

/** Each order's segment, its name and where the name is engraved */
const segments = computed(() => props.orders.map((order, i) => {
  const angle = angleOf(i)
  const middle = pointAt((SEGMENT_INNER + SEGMENT_OUTER) / 2, angle)
  return {
    place: i,
    order: order,
    x: middle.x,
    y: middle.y,
    turn: `rotate(${Math.round(letteringTurn(order, angle) * 100) / 100} ${middle.x} ${middle.y})`,
  }
}))

/** The lines between the segments and at either end of the fan */
const dividers = computed(() => Array.from({
  length: props.orders.length + 1,
}, (_, edge) => {
  const inner = pointAt(SEGMENT_INNER, edgeAngle(edge))
  const outer = pointAt(SEGMENT_OUTER, edgeAngle(edge))
  return `M ${inner.x} ${inner.y} L ${outer.x} ${outer.y}`
}))

/** The arcs closing the fan at the hub and at the rim: its outline, round the half of the face it fills */
const fanEdge = computed(() => props.layout === 'across' ? segmentPath(-90, 90) : segmentPath(0, 180))

/** The handle's frame: the outline of one segment, drawn round twelve o'clock and turned to the order */
const handleFrame = computed(() => segmentPath(-sweep.value / 2, sweep.value / 2))

/** Where the telegraph's name is engraved: under the hub across, left of it down */
const nameSpot = computed(() => props.layout === 'across'
  ? {
    x: CX,
    y: CY + 44,
    size: 22,
  }
  : {
    x: CX - 46,
    y: CY,
    size: 20,
  })

/** Turns the handle to its order, round the pivot */
const handleStyle = computed(() => ({
  transform: `rotate(${angleOf(place.value)}deg)`,
  transformOrigin: `${CX}px ${CY}px`,
}))

/**
 * Turns the handle to an order, if it isn't there already, with the knock of the handle settling in it.
 * @param target The order's place; one past either end stays at the end.
 */
function turnTo(target: number): void {
  const clamped = Math.max(0, Math.min(props.orders.length - 1, target))
  if (clamped === place.value) {
    return
  }
  sound?.touch('stop')
  emit('update:modelValue', clamped)
}

const {
  byPointer,
  onPointerDown,
  onPointerMove,
  onPointerEnd,
  onKeydown,
} = useSteppedTurning({
  drawing: drawing,
  viewOrigin: {
    x: VIEW_X,
    y: VIEW_Y,
  },
  viewWidth: VIEW_WIDTH,
  centre: {
    x: CX,
    y: CY,
  },
  angles: () => props.orders.map((_, i) => angleOf(i)),
  index: () => place.value,
  turnTo: turnTo,
})
</script>

<template>
  <div
    class="order-telegraph"
    :class="{'is-by-pointer': byPointer}"
    role="slider"
    :aria-label="label"
    :aria-valuenow="place"
    :aria-valuemin="0"
    :aria-valuemax="orders.length - 1"
    :aria-valuetext="spokenOrders?.[place] ?? orders[place]"
    tabindex="0"
    @keydown="onKeydown"
  >
    <svg
      ref="drawing"
      class="order-telegraph-drawing"
      :viewBox="`${VIEW_X} ${VIEW_Y} ${VIEW_WIDTH} ${VIEW_HEIGHT}`"
      aria-hidden="true"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerEnd"
      @pointercancel="onPointerEnd"
      @lostpointercapture="onPointerEnd"
    >
      <defs>
        <radialGradient :id="`${drawingId}-shading`" cx="0.35" cy="0.3" r="0.75">
          <stop offset="0" stop-color="var(--color-bakelite-light)" />
          <stop offset="1" stop-color="var(--color-bakelite-light)" stop-opacity="0" />
        </radialGradient>
      </defs>

      <!-- The face in its bakelite rim, and the segments engraved with the orders -->
      <circle class="order-telegraph-recess" :cx="CX" :cy="CY + 2" :r="RIM_RADIUS + 1" />
      <circle class="order-telegraph-rim" :cx="CX" :cy="CY" :r="RIM_RADIUS" />
      <circle class="order-telegraph-face" :cx="CX" :cy="CY" :r="FACE_RADIUS" />
      <path v-for="divider in dividers" :key="divider" class="order-telegraph-line" :d="divider" />
      <path class="order-telegraph-fan" :d="fanEdge" />
      <text
        v-for="segment in segments"
        :key="segment.place"
        class="order-telegraph-order"
        :x="segment.x"
        :y="segment.y"
        :transform="segment.turn"
        :font-size="LETTER_SIZE[layout]"
      >{{ segment.order }}</text>
      <text
        class="order-telegraph-name"
        :x="nameSpot.x"
        :y="nameSpot.y"
        :font-size="nameSpot.size"
      >{{ label }}</text>
      <WearPieces :pieces="wear.fixed" />

      <!-- The handle, drawn pointing to twelve o'clock and turned to its order: its frame outlines that order's segment,
           edged in black so the brass reads on the cream; the hub turns with it -->
      <g class="order-telegraph-handle" :style="handleStyle">
        <rect class="order-telegraph-edge" :x="CX - 3" :y="CY - SEGMENT_INNER - 1" width="6" :height="SEGMENT_INNER - HUB_RADIUS + 1" />
        <rect class="order-telegraph-edge" :x="CX - 3" :y="CY - KNOB_REACH + 7" width="6" :height="KNOB_REACH - SEGMENT_OUTER - 6" />
        <path class="order-telegraph-frame-edge" :d="handleFrame" />
        <rect class="order-telegraph-brass" :x="CX - 2" :y="CY - SEGMENT_INNER" width="4" :height="SEGMENT_INNER - HUB_RADIUS" />
        <rect class="order-telegraph-brass" :x="CX - 2" :y="CY - KNOB_REACH + 8" width="4" :height="KNOB_REACH - SEGMENT_OUTER - 8" />
        <path class="order-telegraph-frame" :d="handleFrame" />
        <circle class="order-telegraph-knob-shadow" :cx="CX + 1.5" :cy="CY - KNOB_REACH + 2" :r="KNOB_RADIUS" />
        <circle class="order-telegraph-knob" :cx="CX" :cy="CY - KNOB_REACH" :r="KNOB_RADIUS" />
        <circle class="order-telegraph-knob-shading" :cx="CX" :cy="CY - KNOB_REACH" :r="KNOB_RADIUS" :fill="`url(#${drawingId}-shading)`" />
        <ellipse
          class="order-telegraph-knob-glint"
          :cx="CX - 3.5"
          :cy="CY - KNOB_REACH - 4"
          rx="3.2"
          ry="1.8"
          :transform="`rotate(-34 ${CX - 3.5} ${CY - KNOB_REACH - 4})`"
        />
        <circle class="order-telegraph-hub" :cx="CX" :cy="CY" :r="HUB_RADIUS" />
        <circle class="order-telegraph-pivot" :cx="CX" :cy="CY" r="5" />
        <WearPieces :pieces="wear.moving[0] ?? []" />
      </g>
    </svg>
  </div>
</template>

<style scoped>
/* --order-telegraph-size sets the drawing's width, which shrinks to fit a narrower box */
.order-telegraph {
  display: grid;
  justify-items: center;
  border-radius: 0.5rem;
  user-select: none;
  -webkit-user-select: none;
}

/* The ring shows for the keyboard only: once the hand works the telegraph, it stays hidden until a key is pressed */
.order-telegraph.is-by-pointer:focus-visible {
  outline: none;
}

.order-telegraph-drawing {
  display: block;
  width: var(--order-telegraph-size, 12rem);
  max-width: 100%;
  overflow: visible;
  cursor: pointer;
  touch-action: none;
}

.order-telegraph-recess {
  fill: var(--color-panel-shadow);
}

.order-telegraph-rim {
  fill: var(--color-bakelite);
}

.order-telegraph-face {
  fill: var(--color-dial);
  stroke: var(--color-ink);
  stroke-width: 1;
}

.order-telegraph-line,
.order-telegraph-fan {
  fill: none;
  stroke: var(--color-ink);
  stroke-width: 1.6;
}

/* The orders, engraved bold enough to read at a glance */
.order-telegraph-order {
  fill: var(--color-ink);
  font-family: var(--font-label);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-anchor: middle;
  dominant-baseline: central;
}

.order-telegraph-name {
  fill: var(--color-ink);
  font-family: var(--font-display);
  text-anchor: middle;
  dominant-baseline: central;
}

/* The handle knocks round to its order, overshooting a hair */
.order-telegraph-handle {
  transform-box: view-box;
  transition: transform 0.18s cubic-bezier(0.3, 1.4, 0.6, 1);
}

.order-telegraph-edge {
  fill: var(--color-ink);
}

.order-telegraph-frame-edge {
  fill: none;
  stroke: var(--color-ink);
  stroke-width: 5.6;
  stroke-linejoin: round;
}

.order-telegraph-brass {
  fill: var(--color-brass);
}

.order-telegraph-frame {
  fill: none;
  stroke: var(--color-brass);
  stroke-width: 3.6;
  stroke-linejoin: round;
}

.order-telegraph-knob-shadow {
  fill: var(--color-panel-shadow);
}

.order-telegraph-knob {
  fill: var(--color-bakelite);
  stroke: var(--color-ink);
  stroke-width: 1;
}

.order-telegraph-knob-glint {
  fill: var(--color-engraving);
  opacity: 0.35;
}

.order-telegraph-hub {
  fill: var(--color-brass);
  stroke: var(--color-brass-dark);
  stroke-width: 1.2;
}

.order-telegraph-pivot {
  fill: var(--color-bakelite);
}
</style>
