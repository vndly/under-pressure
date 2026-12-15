<!-- A round gauge: a needle sweeps 270° over a cream dial face, with red arcs over the dangerous readings -->
<script setup lang="ts">
import {computed, useTemplateRef} from 'vue'
import {useDrawingWear, vWorn} from '@/components/rooms/part_paint'
import WearPieces from '@/components/rooms/wear_pieces.vue'
import {formatNumber} from '@/language/translate'

const props = withDefaults(defineProps<{
  value: number // the reading the needle shows; clamped to the scale
  min: number // the reading at the start of the scale, bottom left
  max: number // the reading at the end of the scale, bottom right
  label: string // the dial's name, engraved on the plate under it and read out to assistive technology
  unit?: string // printed small on the face, under the hub
  dangerBelow?: number // a red arc runs from the start of the scale up to this reading
  dangerAbove?: number // a red arc runs from this reading to the end of the scale
  divisions?: number // numbered major divisions; four minor ticks fall between each pair
}>(), {
  unit: '',
  dangerBelow: undefined,
  dangerAbove: undefined,
  divisions: 5,
})

const drawing = useTemplateRef<SVGSVGElement>('drawing')
const wear = useDrawingWear(drawing, () => `dial-${props.label}`, {
  leftOut: '.analog-dial-needle',
})

// The scale sweeps 270°, from 135° anticlockwise of twelve o'clock to 135° clockwise of it
const startAngle = -135
const sweepAngle = 270
const minorTicksPerDivision = 4
const tickOuterRadius = 41
const majorTickInnerRadius = 34.5
const minorTickInnerRadius = 37.5
const redlineRadius = 39
const numeralRadius = 27.5

/** A point of the drawing */
interface FacePoint {
  x: number // across the drawing
  y: number // down the drawing
}

/** One tick mark on the scale, as a line between two points of the face */
interface DialTick {
  key: number // its position along the scale, counted in minor steps
  major: boolean // whether it is a long, numbered tick
  x1: number // inner end, across
  y1: number // inner end, down
  x2: number // outer end, across
  y2: number // outer end, down
}

/** One printed number on the scale */
interface DialNumeral {
  key: number // its division index
  text: string // the reading, as printed
  x: number // centre of the text, across
  y: number // centre of the text, down
}

/**
 * Rounds a coordinate to two decimals, which is finer than a screen pixel at any dial size
 */
function roundCoordinate(coordinate: number): number {
  return Math.round(coordinate * 100) / 100
}

/**
 * Returns the point at a radius from the centre of the face, at an angle measured clockwise from twelve o'clock in degrees
 */
function pointAt(radius: number, angle: number): FacePoint {
  const radians = angle * Math.PI / 180

  return {
    x: roundCoordinate(50 + radius * Math.sin(radians)),
    y: roundCoordinate(50 - radius * Math.cos(radians)),
  }
}

/**
 * Clamps a reading to the scale
 */
function clampToScale(reading: number): number {
  return Math.min(props.max, Math.max(props.min, reading))
}

/**
 * Returns the angle, clockwise from twelve o'clock in degrees, at which a reading sits on the scale
 */
function angleOf(reading: number): number {
  const span = props.max - props.min
  const fraction = span > 0 ? (clampToScale(reading) - props.min) / span : 0

  return startAngle + sweepAngle * fraction
}

/**
 * Returns an SVG path along the redline circle, clockwise between two readings
 */
function redlinePath(fromReading: number, toReading: number): string {
  const fromAngle = angleOf(fromReading)
  const toAngle = angleOf(toReading)
  const start = pointAt(redlineRadius, fromAngle)
  const end = pointAt(redlineRadius, toAngle)
  const largeArc = toAngle - fromAngle > 180 ? 1 : 0

  return `M ${start.x} ${start.y} A ${redlineRadius} ${redlineRadius} 0 ${largeArc} 1 ${end.x} ${end.y}`
}

/**
 * Rounds a reading to at most one decimal, as a dial numeral would show it
 */
function roundReading(reading: number): number {
  return Math.round(reading * 10) / 10
}

/**
 * Prints a reading with at most one decimal, as a dial numeral would
 */
function formatReading(reading: number): string {
  return String(roundReading(reading))
}

/** The reading, kept on the scale */
const clampedValue = computed(() => clampToScale(props.value))

/** The number of numbered divisions, a whole number of at least one */
const divisionCount = computed(() => Math.max(1, Math.round(props.divisions)))

/** The reading with its unit, for assistive technology, written as the language writes numbers; left out when there is no unit */
const valueText = computed(() => props.unit ? `${formatNumber(roundReading(clampedValue.value))} ${props.unit}` : undefined)

/** The red arcs: one from the start of the scale up to dangerBelow, one from dangerAbove to the end */
const redlines = computed(() => {
  const paths: string[] = []

  if (props.dangerBelow !== undefined && props.dangerBelow > props.min) {
    paths.push(redlinePath(props.min, props.dangerBelow))
  }
  if (props.dangerAbove !== undefined && props.dangerAbove < props.max) {
    paths.push(redlinePath(props.dangerAbove, props.max))
  }

  return paths
})

/** Every tick on the scale, major and minor */
const ticks = computed(() => {
  const stepCount = divisionCount.value * (minorTicksPerDivision + 1)
  const result: DialTick[] = []

  for (let i = 0; i <= stepCount; i++) {
    const major = i % (minorTicksPerDivision + 1) === 0
    const angle = startAngle + sweepAngle * i / stepCount
    const inner = pointAt(major ? majorTickInnerRadius : minorTickInnerRadius, angle)
    const outer = pointAt(tickOuterRadius, angle)
    result.push({
      key: i,
      major: major,
      x1: inner.x,
      y1: inner.y,
      x2: outer.x,
      y2: outer.y,
    })
  }

  return result
})

/** The numbers printed at each major tick */
const numerals = computed(() => {
  const result: DialNumeral[] = []

  for (let i = 0; i <= divisionCount.value; i++) {
    const position = pointAt(numeralRadius, startAngle + sweepAngle * i / divisionCount.value)
    result.push({
      key: i,
      text: formatReading(props.min + (props.max - props.min) * i / divisionCount.value),
      x: position.x,
      y: position.y,
    })
  }

  return result
})

/** Turns the needle to the reading; the transition in the style block lets it swing there */
const needleStyle = computed(() => ({
  transform: `rotate(${roundCoordinate(angleOf(props.value))}deg)`,
}))
</script>

<template>
  <div
    class="analog-dial"
    role="meter"
    :aria-label="label"
    :aria-valuenow="clampedValue"
    :aria-valuemin="min"
    :aria-valuemax="max"
    :aria-valuetext="valueText"
  >
    <svg ref="drawing" class="analog-dial-drawing" viewBox="0 0 100 100" aria-hidden="true">
      <circle class="analog-dial-bezel" cx="50" cy="50" r="49.5" />
      <circle class="analog-dial-face" cx="50" cy="50" r="44.5" />
      <path
        v-for="redline in redlines"
        :key="redline"
        class="analog-dial-redline"
        :d="redline"
      />
      <line
        v-for="tick in ticks"
        :key="tick.key"
        :class="tick.major ? 'analog-dial-tick-major' : 'analog-dial-tick-minor'"
        :x1="tick.x1"
        :y1="tick.y1"
        :x2="tick.x2"
        :y2="tick.y2"
      />
      <text
        v-for="numeral in numerals"
        :key="numeral.key"
        class="analog-dial-numeral"
        :x="numeral.x"
        :y="numeral.y"
      >{{ numeral.text }}</text>
      <text v-if="unit" class="analog-dial-unit" x="50" y="71">{{ unit }}</text>
      <WearPieces :pieces="wear.fixed" />
      <g class="analog-dial-needle" :style="needleStyle">
        <path d="M 50 10.5 L 51.3 50 L 50.9 61 L 49.1 61 L 48.7 50 Z" />
      </g>
      <circle class="analog-dial-hub" cx="50" cy="50" r="4.5" />
      <circle class="analog-dial-pivot" cx="50" cy="50" r="1.4" />
    </svg>
    <span v-worn class="label-plate" aria-hidden="true">{{ label }}</span>
  </div>
</template>

<style scoped>
.analog-dial {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.375rem;
  width: 100%;
}

.analog-dial-drawing {
  display: block;
  width: 100%;
  height: auto;
}

/* Black bezel ring holding the glass, with the face sunk inside it */
.analog-dial-bezel {
  fill: var(--color-bakelite);
}

.analog-dial-face {
  fill: var(--color-dial);
  stroke: var(--color-panel-shadow);
  stroke-width: 1.2;
}

.analog-dial-redline {
  fill: none;
  stroke: var(--color-alarm);
  stroke-width: 4;
}

.analog-dial-tick-major {
  stroke: var(--color-ink);
  stroke-width: 1.4;
}

.analog-dial-tick-minor {
  stroke: var(--color-ink);
  stroke-width: 0.6;
}

.analog-dial-numeral {
  fill: var(--color-ink);
  font-family: var(--font-label);
  font-size: 8.5px;
  text-anchor: middle;
  dominant-baseline: central;
}

.analog-dial-unit {
  fill: var(--color-ink);
  font-family: var(--font-label);
  font-size: 5.5px;
  letter-spacing: 0.04em;
  text-anchor: middle;
  dominant-baseline: central;
}

/* The needle pivots on the centre of the face and swings, a little damped, to each new reading */
.analog-dial-needle {
  fill: var(--color-ink);
  transform-box: view-box;
  transform-origin: 50% 50%;
  transition: transform 0.25s cubic-bezier(0.3, 0.7, 0.4, 1);
}

.analog-dial-hub {
  fill: var(--color-ink);
}

.analog-dial-pivot {
  fill: var(--color-brass);
}
</style>
