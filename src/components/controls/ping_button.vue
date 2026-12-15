<!-- The sonar's ping button: a turned steel cap engraved with a sonar mark, in a ring of twelve lamps that all glow green
     while a ping is ready, go dark when one goes out and relight one by one, clockwise, through the wait -->
<script setup lang="ts">
import {computed, ref, useId, useTemplateRef} from 'vue'
import {useDrawingWear} from '@/components/rooms/part_paint'
import WearPieces from '@/components/rooms/wear_pieces.vue'
import {translate} from '@/language/translate'

const props = defineProps<{
  ready: boolean // a ping can go out now; otherwise the button is disabled
  cooldown: number // seconds before the sonar can ping again
  cooldownSeconds: number // seconds the whole wait after a ping lasts
}>()

const emit = defineEmits<{
  press: [] // the button was clicked while ready
}>()

const drawing = useTemplateRef<SVGSVGElement>('drawing')
// The cap carries its own wear, so it sinks with the cap; the lamps and their glow, lit or dark, are left alone
const wear = useDrawingWear(drawing, () => 'ping', {
  moving: [
    {
      part: '.ping-button-cap',
    },
  ],
  leftOut: '.ping-button-glow, .ping-button-lamp',
  reading: {
    // A turned steel cap, though its grey sits nearer the panels' paint
    remap: {
      paint: 'steel',
    },
  },
})

const LAMP_COUNT = 12 // lamps round the cap
const LAMP_GAP = 6 // degrees of bezel between two lamps
const LAMP_OUTER = 43.5 // the lamps' outer edge, as a radius in the drawing's units
const LAMP_INNER = 36.5 // the lamps' inner edge
const MARK_RADII = [
  8.5,
  14.5,
  20.5,
] // the sonar mark's arcs, from the dot outwards
const MARK_HALF_ANGLE = 42 // degrees each arc spans either side of the horizontal
const MARK_DOT_RADIUS = 3.2 // the dot the arcs spread from
const TURNING_RADII = Array.from({
  length: 11,
}, (_, i) => 6 + i * 2.4) // the lathe's rings turned into the cap's face

const drawingId = useId() // keeps this button's gradient and blur ids apart from any other drawing's
const held = ref(false) // whether a pointer is pressing the button down

/**
 * Rounds a coordinate to two decimals, so the paths stay short.
 * @param value The coordinate.
 */
function rounded(value: number): number {
  return Math.round(value * 100) / 100
}

/**
 * A point at a radius from the centre of the drawing, at an angle measured clockwise from twelve o'clock.
 * @param radius The distance from the centre.
 * @param degrees The angle.
 */
function pointAt(radius: number, degrees: number): string {
  const radians = degrees * Math.PI / 180
  return `${rounded(50 + radius * Math.sin(radians))} ${rounded(50 - radius * Math.cos(radians))}`
}

/**
 * One of the sonar mark's arcs, on the right of the dot or mirrored on its left.
 * @param radius The arc's radius.
 * @param side 1 for the right, -1 for the left.
 */
function markArc(radius: number, side: 1 | -1): string {
  const radians = MARK_HALF_ANGLE * Math.PI / 180
  const x = rounded(50 + side * radius * Math.cos(radians))
  const top = rounded(50 - radius * Math.sin(radians))
  const bottom = rounded(50 + radius * Math.sin(radians))
  return side === 1
    ? `M ${x} ${top} A ${radius} ${radius} 0 0 1 ${x} ${bottom}`
    : `M ${x} ${bottom} A ${radius} ${radius} 0 0 1 ${x} ${top}`
}

/**
 * The outline of one lamp: a curved segment of the ring, the first starting at twelve o'clock.
 * @param index The lamp's place round the ring, clockwise.
 */
function lampOutline(index: number): string {
  const start = index * 360 / LAMP_COUNT + LAMP_GAP / 2
  const end = (index + 1) * 360 / LAMP_COUNT - LAMP_GAP / 2
  return [
    `M ${pointAt(LAMP_OUTER, start)}`,
    `A ${LAMP_OUTER} ${LAMP_OUTER} 0 0 1 ${pointAt(LAMP_OUTER, end)}`,
    `L ${pointAt(LAMP_INNER, end)}`,
    `A ${LAMP_INNER} ${LAMP_INNER} 0 0 0 ${pointAt(LAMP_INNER, start)}`,
    'Z',
  ].join(' ')
}

/** The sonar mark's arcs, each on both sides of the dot */
const markArcs = MARK_RADII.flatMap((radius) => [
  markArc(radius, 1),
  markArc(radius, -1),
])

/** The lamps' outlines, clockwise from twelve o'clock */
const lamps = Array.from({
  length: LAMP_COUNT,
}, (_, i) => lampOutline(i))

/** How many lamps are lit: all of them while ready, then one more for each twelfth of the wait that has passed */
const litLamps = computed(() => {
  if (props.ready) {
    return LAMP_COUNT
  }
  if (props.cooldown <= 0 || props.cooldownSeconds <= 0) {
    return 0
  }
  return Math.max(0, Math.floor((1 - props.cooldown / props.cooldownSeconds) * LAMP_COUNT))
})

/**
 * Presses the cap down under the primary pointer while a ping is ready.
 * @param event The pointer going down.
 */
function onPointerDown(event: PointerEvent): void {
  if (props.ready && event.button === 0) {
    held.value = true
  }
}

/**
 * Lets the cap spring back up.
 */
function release(): void {
  held.value = false
}
</script>

<template>
  <button
    type="button"
    class="ping-button"
    :class="{
      'is-ready': ready,
      'is-down': held,
    }"
    :aria-label="translate('ping.name')"
    :disabled="!ready"
    @pointerdown="onPointerDown"
    @pointerup="release"
    @pointerleave="release"
    @pointercancel="release"
    @click="emit('press')"
  >
    <svg ref="drawing" class="ping-button-drawing" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient :id="`${drawingId}-steel`" x1="0.2" y1="0.05" x2="0.8" y2="0.95">
          <stop offset="0" stop-color="var(--color-panel-highlight)" />
          <stop offset="0.5" stop-color="var(--color-panel)" />
          <stop offset="1" stop-color="var(--color-panel-shadow)" />
        </linearGradient>
        <radialGradient :id="`${drawingId}-sheen`" cx="0.38" cy="0.32" r="0.7">
          <stop offset="0" stop-color="var(--color-engraving)" stop-opacity="0.45" />
          <stop offset="0.5" stop-color="var(--color-engraving)" stop-opacity="0" />
        </radialGradient>
        <filter :id="`${drawingId}-blur`" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.6" />
        </filter>
      </defs>
      <circle class="ping-button-recess" cx="50" cy="51" r="49" />
      <circle class="ping-button-bezel" cx="50" cy="50" r="46.5" />
      <circle class="ping-button-bezel-lip" cx="50" cy="50" r="46" />

      <!-- Light from the lit lamps spilling onto the bezel -->
      <g class="ping-button-glow" :filter="`url(#${drawingId}-blur)`">
        <path
          v-for="(lamp, index) in lamps"
          v-show="index < litLamps"
          :key="index"
          :d="lamp"
        />
      </g>
      <path
        v-for="(lamp, index) in lamps"
        :key="index"
        class="ping-button-lamp"
        :class="{'is-lit': index < litLamps}"
        :d="lamp"
      />
      <circle class="ping-button-seat" cx="50" cy="50" r="34.2" />

      <WearPieces :pieces="wear.fixed" />
      <g class="ping-button-cap">
        <circle class="ping-button-cap-side" cx="50" cy="51.4" r="31.5" />
        <circle cx="50" cy="50" r="31.5" :fill="`url(#${drawingId}-steel)`" />
        <circle
          v-for="(radius, index) in TURNING_RADII"
          :key="radius"
          class="ping-button-turning"
          :class="{'is-dark': index % 2 === 1}"
          cx="50"
          cy="50"
          :r="radius"
        />
        <circle cx="50" cy="50" r="31.5" :fill="`url(#${drawingId}-sheen)`" />
        <circle class="ping-button-cap-rim" cx="50" cy="50" r="31" />
        <g class="ping-button-mark">
          <path v-for="arc in markArcs" :key="arc" :d="arc" />
        </g>
        <circle class="ping-button-dot" cx="50" cy="50" :r="MARK_DOT_RADIUS" />
        <WearPieces :pieces="wear.moving[0] ?? []" />
      </g>
    </svg>
  </button>
</template>

<style scoped>
/* Sized by --ping-size from the panel it sits on */
.ping-button {
  display: block;
  width: var(--ping-size, 6.5rem);
  aspect-ratio: 1;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  cursor: not-allowed;
  touch-action: manipulation;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: rgba(0, 0, 0, 0);
}

.ping-button.is-ready {
  cursor: pointer;
}

.ping-button-drawing {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
}

.ping-button-recess {
  fill: var(--color-panel-shadow);
}

.ping-button-bezel {
  fill: var(--color-plate);
}

.ping-button-bezel-lip {
  fill: none;
  stroke: var(--color-engraving);
  stroke-width: 0.7;
  opacity: 0.14;
}

/* Dark glass, green when lit; lamps relighting through the wait glow at half strength */
.ping-button-lamp {
  fill: var(--color-lamp-off);
  stroke: var(--color-ink);
  stroke-width: 0.5;
  transition: fill 0.12s ease-out, opacity 0.12s ease-out;
}

.ping-button-lamp.is-lit {
  fill: var(--color-ok);
  opacity: 0.5;
}

.is-ready .ping-button-lamp.is-lit {
  opacity: 1;
}

.ping-button-glow {
  fill: var(--color-ok);
  opacity: 0.25;
}

.is-ready .ping-button-glow {
  opacity: 0.85;
}

.ping-button-seat {
  fill: var(--color-ink);
}

/* The cap sinks into its seat while pressed, and springs back */
.ping-button-cap {
  transform-box: view-box;
  transform-origin: 50% 50%;
  transition: transform 0.05s ease-out;
}

.is-down .ping-button-cap,
.ping-button.is-ready:active .ping-button-cap {
  filter: brightness(0.82);
  transform: translateY(1.6px) scale(0.93);
}

.ping-button-cap-side {
  fill: var(--color-panel-shadow);
}

.ping-button-turning {
  fill: none;
  stroke: var(--color-engraving);
  stroke-width: 0.5;
  opacity: 0.12;
}

.ping-button-turning.is-dark {
  stroke: var(--color-ink);
  opacity: 0.08;
}

.ping-button-cap-rim {
  fill: none;
  stroke: var(--color-ink);
  stroke-width: 0.8;
  opacity: 0.35;
}

/* The sonar mark engraved into the cap */
.ping-button-mark path {
  fill: none;
  stroke: var(--color-ink);
  stroke-width: 2.6;
  stroke-linecap: round;
  opacity: 0.85;
}

.ping-button-dot {
  fill: var(--color-ink);
  opacity: 0.85;
}
</style>
