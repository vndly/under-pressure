<!-- A vertical lever in a quadrant slot: drag its grip, click the slot to jump it there, or use the arrow keys; a notched
     lever settles only in its notches -->
<script setup lang="ts">
import {computed, inject, ref, useId, useTemplateRef, watch} from 'vue'
import type {ControlFeel} from '@/audio/sound_board'
import {SOUND_BOARD} from '@/audio/sound_board_key'
import {useDrawingWear, vWorn} from '@/components/rooms/part_paint'
import WearPieces from '@/components/rooms/wear_pieces.vue'

/** A named setting engraved beside the slot, such as Forward, Stop or Reverse */
interface LeverMark {
  value: number // the setting it names
  label: string // the name, engraved beside the slot
}

const props = withDefaults(defineProps<{
  modelValue: number // the setting the handle is at; the top of the slot is max
  label: string // the lever's name, engraved on the plate under it and read out to assistive technology
  min?: number // the setting at the bottom of the slot
  max?: number // the setting at the top of the slot
  step?: number // how far one arrow-key press moves the handle, and the spacing of the detents it clicks through, from 0
  marks?: LeverMark[] // named settings engraved beside the slot
  actual?: number // where the machinery has really got to, shown by a brass pointer that may lag the handle
  disabled?: boolean // a locked lever: it neither moves nor reports
  notched?: boolean // a lever that settles only in notches a step apart from min, dragged, clicked or stepped
}>(), {
  min: -1,
  max: 1,
  step: 0.1,
  marks: () => [],
  actual: undefined,
  disabled: false,
  notched: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: number] // the new setting, clamped to min..max, then put in its nearest notch or rounded to two decimals
}>()

// The drawing is 100 × 200; the grip's centre travels between these heights
const viewHeight = 200
const trackTop = 24
const trackBottom = 176

// The round knob's radius, in drawing units: a press this close to its centre takes hold of it rather than jumping it
const KNOB_RADIUS = 11.5

// Settings for the keys that jump or step the handle, given the current setting
const keySettings: Record<string, (current: number) => number> = {
  ArrowUp: (current) => current + props.step,
  ArrowDown: (current) => current - props.step,
  PageUp: (current) => current + 2 * props.step,
  PageDown: (current) => current - 2 * props.step,
  Home: () => props.min,
  End: () => props.max,
}

const drawingId = useId() // keeps this lever's shading gradient id apart from any other drawing's
const sound = inject(SOUND_BOARD, null) // plays the handle's notches and stops; none on screens that hand down no board
const quadrant = useTemplateRef<SVGSVGElement>('quadrant')
// The grip is drawn round its own centre at the top of the view box; it is worn slid down into it
const GRIP_REST = 100
const wear = useDrawingWear(quadrant, () => `lever-${props.label}`, {
  moving: [
    {
      part: '.control-lever-grip',
      rest: `translateY(${GRIP_REST}px)`,
    },
  ],
  // The knob's shading is left out with its glint: the wear reads a pixel's material from its colour, and a gradient
  // between the two bakelite tokens passes nearer brass, paint and lamp glass
  leftOut: '.control-lever-actual, .control-lever-grip-shading, .control-lever-grip-glint',
})
const activePointerId = ref<number | null>(null) // the pointer dragging the grip, if any
let grabOffset = 0 // the grip's centre minus where the pointer took hold of it, in drawing units

/**
 * Clamps a setting to min..max, then puts it in its nearest notch on a notched lever, and rounds it to two decimals
 */
function settle(setting: number): number {
  const clamped = Math.min(props.max, Math.max(props.min, setting))
  const placed = props.notched && props.step > 0 ? props.min + Math.round((clamped - props.min) / props.step) * props.step : clamped
  return Math.round(placed * 100) / 100
}

/**
 * Returns the height in the drawing at which a setting sits
 */
function heightOf(setting: number): number {
  const span = props.max - props.min
  const fraction = span > 0 ? (Math.min(props.max, Math.max(props.min, setting)) - props.min) / span : 0
  return Math.round((trackBottom - fraction * (trackBottom - trackTop)) * 100) / 100
}

/**
 * Returns the setting at a height in the drawing
 */
function settingAt(height: number): number {
  return props.min + (trackBottom - height) / (trackBottom - trackTop) * (props.max - props.min)
}

/**
 * Returns the pointer's height in the drawing, or null before the drawing is laid out
 */
function pointerHeight(event: PointerEvent): number | null {
  const bounds = quadrant.value?.getBoundingClientRect()
  if (!bounds || bounds.height === 0) {
    return null
  }

  return (event.clientY - bounds.top) / bounds.height * viewHeight
}

/**
 * Returns a setting counted in detents from 0, rounding away the error that dividing by the step leaves
 */
function detentsTo(setting: number): number {
  return Math.round(setting / props.step * 1000) / 1000
}

/**
 * Returns whether the handle, moving between two settings, reaches a setting: passes it or ends on it, but doesn't
 * start from it
 */
function reaches(setting: number, from: number, to: number): boolean {
  const settled = settle(setting)
  return to > from ? settled > from && settled <= to : settled < from && settled >= to
}

/**
 * Returns what the hand feels as the handle moves between two settings: a stop on reaching an end or an engraved
 * mark, a notch on reaching a detent, or nothing while it stays between two detents
 */
function feelOf(from: number, to: number): ControlFeel | null {
  if (to === settle(props.min) || to === settle(props.max) || props.marks.some((mark) => reaches(mark.value, from, to))) {
    return 'stop'
  }

  // Detents sit at every multiple of the step; rising, one is reached when the move's floor in detents goes up,
  // falling, when its ceiling goes down
  if (props.step > 0) {
    const passed = to > from ? Math.floor(detentsTo(to)) > Math.floor(detentsTo(from)) : Math.ceil(detentsTo(to)) < Math.ceil(detentsTo(from))
    if (passed) {
      return 'notch'
    }
  }

  return null
}

/**
 * Moves the handle to a setting, reporting it when it differs from the current one, with one sound for the move
 */
function moveTo(setting: number) {
  const settled = settle(setting)
  if (settled !== props.modelValue) {
    const feel = feelOf(settle(props.modelValue), settled)
    if (feel !== null) {
      sound?.touch(feel)
    }
    emit('update:modelValue', settled)
  }
}

/**
 * Takes hold of the grip, or jumps it to the pointer when the press lands elsewhere in the slot
 */
function onPointerDown(event: PointerEvent) {
  if (props.disabled || activePointerId.value !== null || event.button !== 0) {
    return
  }

  const height = pointerHeight(event)
  if (height === null) {
    return
  }

  quadrant.value?.setPointerCapture(event.pointerId)
  activePointerId.value = event.pointerId
  const gripHeight = heightOf(props.modelValue)
  if (Math.abs(height - gripHeight) <= KNOB_RADIUS) {
    grabOffset = gripHeight - height
  } else {
    grabOffset = 0
    moveTo(settingAt(height))
  }
}

/**
 * Drags the grip after the pointer
 */
function onPointerMove(event: PointerEvent) {
  if (event.pointerId !== activePointerId.value) {
    return
  }

  const height = pointerHeight(event)
  if (height !== null) {
    moveTo(settingAt(height + grabOffset))
  }
}

/**
 * Lets go of the grip when the pointer that held it is lifted, cancelled or loses its capture
 */
function onPointerEnd(event: PointerEvent) {
  if (event.pointerId === activePointerId.value) {
    activePointerId.value = null
  }
}

/**
 * Steps or jumps the handle with the arrow, page, Home and End keys
 */
function onKeydown(event: KeyboardEvent) {
  const settingFor = keySettings[event.key]
  if (props.disabled || settingFor === undefined) {
    return
  }

  event.preventDefault()
  moveTo(settingFor(props.modelValue))
}

// A lever that locks mid-drag lets go of the pointer
watch(() => props.disabled, (disabled) => {
  if (disabled) {
    activePointerId.value = null
  }
})

/** The setting, kept within the slot */
const settledValue = computed(() => settle(props.modelValue))

/** The name of the engraved mark the handle sits on, for assistive technology */
const valueText = computed(() => props.marks.find((mark) => mark.value === settledValue.value)?.label)

/** The engraved marks that fall within the slot, with their heights */
const placedMarks = computed(() => props.marks
  .filter((mark) => mark.value >= props.min && mark.value <= props.max)
  .map((mark) => ({
    label: mark.label,
    y: heightOf(mark.value),
  })))

/** Slides the grip to the setting */
const gripStyle = computed(() => ({
  transform: `translateY(${heightOf(props.modelValue)}px)`,
}))

/** Slides the brass pointer to where the machinery has got to */
const actualStyle = computed(() => ({
  transform: `translateY(${heightOf(props.actual ?? props.modelValue)}px)`,
}))
</script>

<template>
  <div
    class="control-lever"
    :class="{'is-disabled': disabled}"
    role="slider"
    aria-orientation="vertical"
    :aria-label="label"
    :aria-valuenow="settledValue"
    :aria-valuemin="min"
    :aria-valuemax="max"
    :aria-valuetext="valueText"
    :aria-disabled="disabled"
    :tabindex="disabled ? -1 : 0"
    @keydown="onKeydown"
  >
    <svg
      ref="quadrant"
      class="control-lever-drawing"
      :class="{'is-dragging': activePointerId !== null}"
      viewBox="0 0 100 200"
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

      <!-- Quadrant plate, screwed to the panel, with the slot cut through it -->
      <rect class="control-lever-plate" x="4" y="4" width="76" height="192" rx="4" />
      <circle class="control-lever-screw" cx="11" cy="11" r="2.2" />
      <circle class="control-lever-screw" cx="73" cy="11" r="2.2" />
      <circle class="control-lever-screw" cx="11" cy="189" r="2.2" />
      <circle class="control-lever-screw" cx="73" cy="189" r="2.2" />
      <rect class="control-lever-slot" x="56" :y="trackTop - 8" width="10" :height="trackBottom - trackTop + 16" rx="5" />

      <g v-for="mark in placedMarks" :key="mark.label">
        <line class="control-lever-mark-tick" x1="42" :y1="mark.y" x2="53" :y2="mark.y" />
        <text class="control-lever-mark-label" x="40" :y="mark.y">{{ mark.label }}</text>
      </g>

      <WearPieces :pieces="wear.fixed" />
      <polygon
        v-if="actual !== undefined"
        class="control-lever-actual"
        points="84,0 94,-5.5 94,5.5"
        :style="actualStyle"
      />

      <!-- A round bakelite knob on the slot, drawn around its own centre and slid to the setting -->
      <g class="control-lever-grip" :style="gripStyle">
        <circle class="control-lever-grip-shadow" cx="62.5" cy="2" :r="KNOB_RADIUS" />
        <circle class="control-lever-grip-body" cx="61" cy="0" :r="KNOB_RADIUS" />
        <circle class="control-lever-grip-shading" cx="61" cy="0" :r="KNOB_RADIUS" :fill="`url(#${drawingId}-shading)`" />
        <ellipse class="control-lever-grip-glint" cx="57" cy="-4.5" rx="3.6" ry="2" transform="rotate(-34 57 -4.5)" />
        <WearPieces :pieces="wear.moving[0] ?? []" :transform="`translate(0 ${-GRIP_REST})`" />
      </g>
    </svg>
    <span v-worn class="label-plate" aria-hidden="true">{{ label }}</span>
  </div>
</template>

<style scoped>
.control-lever {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.375rem;
  width: 100%;
  border-radius: 0.5rem;
  user-select: none;
  -webkit-user-select: none;
}

.control-lever.is-disabled {
  opacity: 0.55;
}

/* The name plate, slid left to centre under the quadrant plate (x 4–80 of the 100-wide drawing) rather than under the
   whole drawing; sliding keeps the lever's full width for the name */
.control-lever > .label-plate {
  position: relative;
  left: -8%;
}

.control-lever-drawing {
  display: block;
  width: 100%;
  height: auto;
  touch-action: none;
  cursor: pointer;
}

.control-lever-drawing.is-dragging {
  cursor: grabbing;
}

.is-disabled .control-lever-drawing {
  cursor: not-allowed;
}

.control-lever-plate {
  fill: var(--color-panel);
  stroke: var(--color-panel-shadow);
  stroke-width: 1.5;
}

.control-lever-screw {
  fill: var(--color-panel-highlight);
  stroke: var(--color-panel-shadow);
  stroke-width: 0.8;
}

.control-lever-slot {
  fill: var(--color-plate);
}

.control-lever-mark-tick {
  stroke: var(--color-engraving);
  stroke-width: 1;
}

.control-lever-mark-label {
  fill: var(--color-engraving);
  font-family: var(--font-label);
  /* Small enough that the longest name, Forward, stays on the quadrant plate */
  font-size: 9px;
  letter-spacing: 0.04em;
  text-anchor: end;
  dominant-baseline: central;
}

/* The machinery's pointer creeps after the handle as the parent updates it */
.control-lever-actual {
  fill: var(--color-brass);
  stroke: var(--color-brass-dark);
  stroke-width: 1;
  transition: transform 0.25s ease-out;
}

.control-lever-grip-shadow {
  fill: var(--color-panel-shadow);
}

.control-lever-grip-body {
  fill: var(--color-bakelite);
  stroke: var(--color-ink);
  stroke-width: 1;
}

.control-lever-grip-glint {
  fill: var(--color-engraving);
  opacity: 0.35;
}
</style>
