<!-- The bulkhead behind every room: steel plates laid like brickwork, each seam pressed in with a row of rivets, in
     worn paint; plain plates until the wear is painted, or where it can't be -->
<script setup lang="ts">
import {onBeforeUnmount, onMounted, ref, useId, watch} from 'vue'
import {holdWall} from '@/components/rooms/bulkhead_paint'
import type {WearHold} from '@/components/rooms/picture_shelf'
import type {RoomId} from '@/game/catalog'

const props = defineProps<{
  room: RoomId // whose wall it is: each room's wall wears its own way
}>()

/** A straight seam between two plates, in pixels inside one tile of the pattern */
interface Seam {
  x1: number // where it starts across
  y1: number // where it starts down
  x2: number // where it ends across
  y2: number // where it ends down
}

/** A rivet's centre, in pixels inside one tile of the pattern */
interface Rivet {
  x: number // across
  y: number // down
}

const TILE_WIDTH = 512 // two plates across
const TILE_HEIGHT = 320 // two courses of plates down
const COURSE_HEIGHT = TILE_HEIGHT / 2 // one course of plates
const PLATE_WIDTH = TILE_WIDTH / 2 // one plate
const RIVET_PITCH = 32 // pixels between rivets along a seam
const RIVET_INSET = 8 // pixels from a seam to its row of rivets
const GLINT_OFFSET = 1.5 // how far the light edge sits from its seam, below or to the right

const SMALLEST_WORN = 8 // CSS pixels: a bulkhead narrower or shorter than this, not yet laid out, keeps its plain plates
const SETTLE_MS = 200 // a resized bulkhead is repainted once it has kept its size this long, not on every frame of a drag

const patternId = `${useId()}-plates` // unique per bulkhead, so two never share a pattern
const root = ref<HTMLElement | null>(null)
const wornLayers = ref<string | null>(null) // the worn wall's pictures as background layers; null while it shows none
let hold: WearHold | null = null // the worn wall it shows
let resizes: ResizeObserver | null = null // repaints the wall once the bulkhead has changed size
let frame = 0 // the frame the next painting waits for
let settling = 0 // the wait for a resized bulkhead to keep its size
let painting = 0 // counts paintings, so one overtaken by a newer one, or by the bulkhead going, is dropped

/**
 * Makes a seam.
 * @param x1 Where it starts across.
 * @param y1 Where it starts down.
 * @param x2 Where it ends across.
 * @param y2 Where it ends down.
 */
function seam(x1: number, y1: number, x2: number, y2: number): Seam {
  return {
    x1: x1,
    y1: y1,
    x2: x2,
    y2: y2,
  }
}

/** The seams: one along the top of each course, and the plates' ends, the second course offset by half a plate */
const SEAMS: Seam[] = [
  seam(0, 0.75, TILE_WIDTH, 0.75),
  seam(0, COURSE_HEIGHT + 0.75, TILE_WIDTH, COURSE_HEIGHT + 0.75),
  ...[
    0,
    PLATE_WIDTH,
  ].map((x) => seam(x + 0.75, 0, x + 0.75, COURSE_HEIGHT)),
  ...[
    PLATE_WIDTH / 2,
    PLATE_WIDTH * 1.5,
  ].map((x) => seam(x + 0.75, COURSE_HEIGHT, x + 0.75, TILE_HEIGHT)),
]

/** The light edge each seam's lower or right lip catches */
const GLINTS: Seam[] = SEAMS.map((line) => {
  const across = line.x1 === line.x2 ? GLINT_OFFSET : 0
  const down = line.y1 === line.y2 ? GLINT_OFFSET : 0
  return seam(line.x1 + across, line.y1 + down, line.x2 + across, line.y2 + down)
})

/**
 * Rivets every pitch along a stretch, from half a pitch in.
 * @param length How long the stretch is.
 * @param place Turns a distance along the stretch into a rivet.
 */
function rivetRow(length: number, place: (along: number) => Rivet): Rivet[] {
  const row: Rivet[] = []
  for (let along = RIVET_PITCH / 2; along < length; along += RIVET_PITCH) {
    row.push(place(along))
  }
  return row
}

/** The rivets: a row under each course's top seam and beside each plate's end */
const RIVETS: Rivet[] = [
  ...[
    RIVET_INSET,
    COURSE_HEIGHT + RIVET_INSET,
  ].flatMap((y) => rivetRow(TILE_WIDTH, (along) => ({
    x: along,
    y: y,
  }))),
  ...[
    0,
    PLATE_WIDTH,
  ].flatMap((x) => rivetRow(COURSE_HEIGHT, (along) => ({
    x: x + RIVET_INSET + 1,
    y: along + RIVET_PITCH / 4,
  })).filter((rivet) => rivet.y < COURSE_HEIGHT)),
  ...[
    PLATE_WIDTH / 2,
    PLATE_WIDTH * 1.5,
  ].flatMap((x) => rivetRow(COURSE_HEIGHT, (along) => ({
    x: x + RIVET_INSET + 1,
    y: COURSE_HEIGHT + along + RIVET_PITCH / 4,
  })).filter((rivet) => rivet.y < TILE_HEIGHT)),
]

/**
 * Paints the room's worn wall for the bulkhead's size and lays it over the plain plates. The wall shown before stays
 * until the new one is ready, so changing rooms or size never flashes the plain plates.
 */
async function paint(): Promise<void> {
  const element = root.value
  if (element === null || element.clientWidth < SMALLEST_WORN || element.clientHeight < SMALLEST_WORN) {
    return
  }
  const turn = ++painting
  // Wanted until a newer painting overtakes it, as the crew turns for another room, or the bulkhead goes
  const wall = await holdWall(element.clientWidth, element.clientHeight, props.room, () => turn === painting)
  if (turn !== painting) {
    wall.release()
    return
  }
  hold?.release()
  hold = wall
  wornLayers.value = wall.layers
}

/**
 * Paints on the next frame, once however many changes come before it.
 */
function schedulePaint(): void {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    void paint()
  })
}

/**
 * Paints once the bulkhead has kept its new size a moment: a wall takes many frames to paint, so painting every size
 * a window drag passes through would pile the work up.
 */
function paintWhenSettled(): void {
  window.clearTimeout(settling)
  settling = window.setTimeout(schedulePaint, SETTLE_MS)
}

onMounted(() => {
  schedulePaint()
  if (typeof ResizeObserver !== 'undefined' && root.value !== null) {
    resizes = new ResizeObserver(paintWhenSettled)
    resizes.observe(root.value)
  }
})

watch(() => props.room, schedulePaint)

onBeforeUnmount(() => {
  painting++
  cancelAnimationFrame(frame)
  window.clearTimeout(settling)
  resizes?.disconnect()
  hold?.release()
  hold = null
})
</script>

<template>
  <div ref="root" class="bulkhead" aria-hidden="true">
    <svg class="bulkhead-plates">
      <defs>
        <pattern
          :id="patternId"
          :width="TILE_WIDTH"
          :height="TILE_HEIGHT"
          patternUnits="userSpaceOnUse"
        >
          <line
            v-for="(line, index) in SEAMS"
            :key="`seam-${index}`"
            class="bulkhead-seam"
            :x1="line.x1"
            :y1="line.y1"
            :x2="line.x2"
            :y2="line.y2"
          />
          <line
            v-for="(line, index) in GLINTS"
            :key="`glint-${index}`"
            class="bulkhead-glint"
            :x1="line.x1"
            :y1="line.y1"
            :x2="line.x2"
            :y2="line.y2"
          />
          <template v-for="(rivet, index) in RIVETS" :key="`rivet-${index}`">
            <circle class="bulkhead-rivet" :cx="rivet.x" :cy="rivet.y" r="2.3" />
            <circle class="bulkhead-rivet-glint" :cx="rivet.x - 0.5" :cy="rivet.y - 0.6" r="0.9" />
          </template>
        </pattern>
      </defs>
      <rect width="100%" height="100%" :fill="`url(#${patternId})`" />
    </svg>
    <!-- Its pictures keep the size they were painted at, so after a resize the plain plates, laid the same, show round
         them until the wall is painted again -->
    <div v-if="wornLayers !== null" class="bulkhead-worn" :style="{background: wornLayers}" />
  </div>
</template>

<style scoped>
/* Painted as the worn wall is, so it matches before its wear is painted, and where it can't be */
.bulkhead {
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--color-bulkhead);
}

/* The plain plates and the worn wall share one cell, the wall over the plates */
.bulkhead-plates,
.bulkhead-worn {
  grid-area: 1 / 1;
}

.bulkhead-plates {
  display: block;
  width: 100%;
  height: 100%;
}

/* Kept faint, so the plates read as wall and never compete with the panels' edges */
.bulkhead-seam {
  stroke: var(--color-plate);
  stroke-width: 1.5;
  opacity: 0.42;
}

.bulkhead-glint {
  stroke: var(--color-engraving);
  stroke-width: 1;
  opacity: 0.06;
}

.bulkhead-rivet {
  fill: var(--color-plate);
  opacity: 0.45;
}

.bulkhead-rivet-glint {
  fill: var(--color-engraving);
  opacity: 0.13;
}
</style>
