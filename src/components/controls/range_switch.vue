<!-- A stepped range switch: a bakelite pointer knob on a dark round plate engraved with its stops and, under the knob,
     their unit's mark. Drag it round, click a stop, scroll over it or use the arrow keys; it clicks from stop to stop and
     never rests between two. -->
<script setup lang="ts">
import {computed, inject, useId, useTemplateRef} from 'vue'
import {SOUND_BOARD} from '@/audio/sound_board_key'
import {useSteppedTurning} from '@/components/controls/stepped_turning'
import {useDrawingWear, vWorn} from '@/components/rooms/part_paint'
import WearPieces from '@/components/rooms/wear_pieces.vue'
import {formatNumber} from '@/language/translate'

const props = defineProps<{
  modelValue: number // the stop the pointer is on
  stops: readonly number[] // the stops engraved round the knob, lowest first, clockwise
  label: string // the switch's name, engraved on the plate under it and read out to assistive technology
  unit: string // what the stops count, read out after each: "metres"
  unitMark?: string // the unit's mark engraved on the plate at six o'clock, under the knob: "m"; none if left out
}>()

const emit = defineEmits<{
  'update:modelValue': [value: number] // the stop the knob was turned to
}>()

const SWEEP = 120 // degrees from the first stop to the last, centred on twelve o'clock
const CENTRE = 60 // the knob's centre, in the drawing's units, across and down
const VIEW_SIZE = 120 // the drawing's width and height
const PLATE_RADIUS = 55 // the dark plate the stops are engraved on
const TICK_INNER = 29 // each stop's tick, from this radius
const TICK_OUTER = 34 // to this one
const FIGURE_RADIUS = 44 // the stops' figures' centres
const FIGURE_DROP = 4.5 // how far a figure's baseline sits below its centre
const KNOB_RADIUS = 20 // the knob's round base
const POINTER = `M ${CENTRE - 7} ${CENTRE + 9} L ${CENTRE - 4.2} ${CENTRE - 25} Q ${CENTRE} ${CENTRE - 30} ${CENTRE + 4.2} ${CENTRE - 25} L ${CENTRE + 7} ${CENTRE + 9} Q ${CENTRE} ${CENTRE + 15} ${CENTRE - 7} ${CENTRE + 9} Z` // the knob's bar, pointing up

const sound = inject(SOUND_BOARD, null) // plays the click of each stop; none on screens that hand down no board
const drawing = useTemplateRef<SVGSVGElement>('drawing')
// The knob carries its own wear, so it turns with it; the engraved plate keeps its own
const wear = useDrawingWear(drawing, () => `range-${props.label}`, {
  moving: [
    {
      part: '.range-switch-knob',
    },
  ],
})
const drawingId = useId() // keeps this switch's gradient id apart from any other drawing's

/** The stop the knob is on, by its place among the stops: the nearest one, should the value fall between two */
const index = computed(() => {
  let nearest = 0
  props.stops.forEach((stop, i) => {
    if (Math.abs(stop - props.modelValue) < Math.abs((props.stops[nearest] ?? stop) - props.modelValue)) {
      nearest = i
    }
  })
  return nearest
})

/** The stop the knob is on with its unit, for assistive technology, written as the language writes numbers */
const valueText = computed(() => {
  const stop = props.stops[index.value]
  return stop === undefined ? undefined : `${formatNumber(stop)} ${props.unit}`
})

/**
 * The angle of a stop, clockwise from twelve o'clock in degrees.
 * @param stopIndex The stop's place among the stops.
 */
function angleOf(stopIndex: number): number {
  return props.stops.length < 2 ? 0 : -SWEEP / 2 + SWEEP * stopIndex / (props.stops.length - 1)
}

/**
 * A point at a radius from the knob's centre, at an angle clockwise from twelve o'clock.
 * @param radius The distance from the centre, in the drawing's units.
 * @param degrees The angle.
 */
function pointAt(radius: number, degrees: number) {
  const radians = degrees * Math.PI / 180
  return {
    x: Math.round((CENTRE + radius * Math.sin(radians)) * 100) / 100,
    y: Math.round((CENTRE - radius * Math.cos(radians)) * 100) / 100,
  }
}

/** Each stop's tick and figure */
const marks = computed(() => props.stops.map((stop, i) => {
  const angle = angleOf(i)
  const inner = pointAt(TICK_INNER, angle)
  const outer = pointAt(TICK_OUTER, angle)
  const figure = pointAt(FIGURE_RADIUS, angle)
  return {
    stop: stop,
    tick: `M ${inner.x} ${inner.y} L ${outer.x} ${outer.y}`,
    x: figure.x,
    y: figure.y + FIGURE_DROP,
  }
}))

/** Turns the knob to its stop */
const knobStyle = computed(() => ({
  transform: `rotate(${angleOf(index.value)}deg)`,
}))

/**
 * Turns the knob to a stop, if it isn't there already, with the click of a stop or the knock of an end.
 * @param stopIndex The stop's place among the stops; one past either end stays at the end.
 */
function turnTo(stopIndex: number): void {
  const clamped = Math.max(0, Math.min(props.stops.length - 1, stopIndex))
  const stop = props.stops[clamped]
  if (stop === undefined || clamped === index.value) {
    return
  }
  sound?.touch(clamped === 0 || clamped === props.stops.length - 1 ? 'stop' : 'notch')
  emit('update:modelValue', stop)
}

const {
  byPointer,
  onPointerDown,
  onPointerMove,
  onPointerEnd,
  onWheel,
  onKeydown,
} = useSteppedTurning({
  drawing: drawing,
  viewOrigin: {
    x: 0,
    y: 0,
  },
  viewWidth: VIEW_SIZE,
  centre: {
    x: CENTRE,
    y: CENTRE,
  },
  angles: () => props.stops.map((_, i) => angleOf(i)),
  index: () => index.value,
  turnTo: turnTo,
})
</script>

<template>
  <div
    class="range-switch"
    :class="{'is-by-pointer': byPointer}"
    role="slider"
    :aria-label="label"
    :aria-valuenow="stops[index]"
    :aria-valuemin="stops[0]"
    :aria-valuemax="stops[stops.length - 1]"
    :aria-valuetext="valueText"
    tabindex="0"
    @keydown="onKeydown"
    @wheel="onWheel"
  >
    <svg
      ref="drawing"
      class="range-switch-drawing"
      :viewBox="`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`"
      aria-hidden="true"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerEnd"
      @pointercancel="onPointerEnd"
      @lostpointercapture="onPointerEnd"
    >
      <defs>
        <radialGradient :id="`${drawingId}-bakelite`" cx="0.38" cy="0.3" r="0.8">
          <stop offset="0" stop-color="var(--color-bakelite-light)" />
          <stop offset="1" stop-color="var(--color-bakelite)" />
        </radialGradient>
      </defs>
      <circle class="range-switch-plate" :cx="CENTRE" :cy="CENTRE" :r="PLATE_RADIUS" />
      <g v-for="(mark, i) in marks" :key="mark.stop">
        <path class="range-switch-tick" :d="mark.tick" />
        <text class="range-switch-figure" :class="{'is-set': i === index}" :x="mark.x" :y="mark.y">{{ mark.stop }}</text>
      </g>
      <text v-if="unitMark" class="range-switch-unit" :x="CENTRE" :y="CENTRE + FIGURE_RADIUS + FIGURE_DROP">{{ unitMark }}</text>
      <circle class="range-switch-recess" :cx="CENTRE" :cy="CENTRE + 1.5" :r="KNOB_RADIUS + 4" />
      <WearPieces :pieces="wear.fixed" />

      <!-- The knob, drawn pointing to twelve o'clock and turned to its stop -->
      <g class="range-switch-knob" :style="knobStyle">
        <circle class="range-switch-bakelite" :cx="CENTRE" :cy="CENTRE" :r="KNOB_RADIUS" :fill="`url(#${drawingId}-bakelite)`" />
        <path class="range-switch-bakelite" :d="POINTER" :fill="`url(#${drawingId}-bakelite)`" />
        <path class="range-switch-index" :d="`M ${CENTRE} ${CENTRE - 4} L ${CENTRE} ${CENTRE - 25}`" />
        <WearPieces :pieces="wear.moving[0] ?? []" />
      </g>
    </svg>
    <span v-worn class="label-plate" aria-hidden="true">{{ label }}</span>
  </div>
</template>

<style scoped>
/* --range-switch-size sets the drawing's width; its name plate sits under it */
.range-switch {
  display: grid;
  justify-items: center;
  gap: 0.25rem;
  border-radius: 0.5rem;
  user-select: none;
  -webkit-user-select: none;
}

/* The ring shows for the keyboard only: once the hand works the switch, it stays hidden until a key is pressed */
.range-switch.is-by-pointer:focus-visible {
  outline: none;
}

.range-switch-drawing {
  display: block;
  width: var(--range-switch-size, 8.5rem);
  overflow: visible;
  cursor: pointer;
  touch-action: none;
}

.range-switch-plate {
  fill: var(--color-plate);
  stroke: var(--color-panel-shadow);
  stroke-width: 1;
}

.range-switch-tick {
  stroke: var(--color-engraving);
  stroke-width: 1.4;
  opacity: 0.7;
}

/* The stops' figures, the one the knob points to brighter */
.range-switch-figure {
  fill: var(--color-engraving);
  font-family: var(--font-label);
  font-size: 13px;
  text-anchor: middle;
  opacity: 0.55;
}

.range-switch-figure.is-set {
  opacity: 1;
}

/* The unit's mark, engraved like a stop's figure that isn't set */
.range-switch-unit {
  fill: var(--color-engraving);
  font-family: var(--font-label);
  font-size: 13px;
  text-anchor: middle;
  opacity: 0.55;
}

.range-switch-recess {
  fill: var(--color-panel-shadow);
}

/* The knob clicks round to its stop, overshooting a hair */
.range-switch-knob {
  transform-box: view-box;
  transform-origin: 50% 50%;
  transition: transform 0.09s cubic-bezier(0.3, 1.6, 0.5, 1);
  filter: drop-shadow(1.5px 2px 1px var(--color-shadow));
}

.range-switch-bakelite {
  stroke: var(--color-ink);
  stroke-width: 0.6;
}

.range-switch-index {
  stroke: var(--color-dial);
  stroke-width: 1.6;
  stroke-linecap: round;
}
</style>
