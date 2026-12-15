<!-- Damage control's tool cabinet: a red-framed compartment behind a glass door for each tool, with no word on it.
     Pressing a compartment takes its tool (the mission putting back the one in hand), or puts it back; a taken tool
     leaves its door open on an empty compartment, and one a crewmate took can't be taken -->
<script setup lang="ts">
import {shallowRef, useId, type ComponentPublicInstance, type Ref, type ShallowRef} from 'vue'
import ExtinguisherDrawing from '@/components/rooms/extinguisher_drawing.vue'
import {useDrawingWear, type DrawingWear, type WearImage} from '@/components/rooms/part_paint'
import PumpDrawing from '@/components/rooms/pump_drawing.vue'
import WearPieces from '@/components/rooms/wear_pieces.vue'
import WelderDrawing from '@/components/rooms/welder_drawing.vue'
import {TOOLS, type ToolId} from '@/game/catalog'
import {translate} from '@/language/translate'

/** How a compartment's door hangs, in the drawing's units */
interface Door {
  hinge: number // where its hinges are, across
  open: string // the outline of the door swung open on its hinges, as polygon points
  latch: number // where its latch is, across
}

const props = withDefaults(defineProps<{
  inHand: readonly ToolId[] // the tools the player carries
  crewmatesHave?: readonly ToolId[] // the tools in crewmates' hands, out of everyone else's reach
}>(), {
  crewmatesHave: () => [],
})

const emit = defineEmits<{
  'take': [tool: ToolId] // the player wants a tool from its compartment
  'put-back': [tool: ToolId] // the player wants to put a tool they carry back
}>()

/** Every door is hinged on the right, so they all open the same way */
const DOOR: Door = {
  hinge: 111,
  open: '111 9, 95 3, 95 182, 111 176',
  latch: 16,
}

const cabinetId = useId() // keeps this cabinet's gradient and clip ids apart from every other drawing's
const drawings = new Map<ToolId, ShallowRef<SVGSVGElement | null>>() // each compartment's drawing
const wears = new Map<ToolId, Ref<DrawingWear>>() // each compartment's wear, its look open or shut

// Each compartment wears its own way, again once its door opens or shuts; its glass's reflections are left alone
for (const tool of TOOLS) {
  const drawing = shallowRef<SVGSVGElement | null>(null)
  drawings.set(tool, drawing)
  wears.set(tool, useDrawingWear(drawing, () => `cabinet-${tool}-${isTaken(tool) ? 'open' : 'shut'}`, {
    leftOut: '.tool-cabinet-reflection, .tool-cabinet-reflection-line',
  }))
}

/**
 * Keeps hold of a compartment's drawing, for its wear.
 * @param tool The compartment's tool.
 * @param element The drawing, or null once it goes.
 */
function holdDrawing(tool: ToolId, element: Element | ComponentPublicInstance | null): void {
  const drawing = drawings.get(tool)
  if (drawing !== undefined) {
    drawing.value = element instanceof SVGSVGElement ? element : null
  }
}

/**
 * A compartment's wear.
 * @param tool The compartment's tool.
 */
function wearOf(tool: ToolId): WearImage[] {
  return wears.get(tool)?.value.fixed ?? []
}

/**
 * Whether the player carries a tool.
 * @param tool The tool.
 */
function isInHand(tool: ToolId): boolean {
  return props.inHand.includes(tool)
}

/**
 * Whether anyone carries a tool, the player or a crewmate, so its compartment stands open and empty.
 * @param tool The tool.
 */
function isTaken(tool: ToolId): boolean {
  return isInHand(tool) || props.crewmatesHave.includes(tool)
}

/**
 * Whether a tool can't be taken: a crewmate has it.
 * @param tool The tool.
 */
function isOutOfReach(tool: ToolId): boolean {
  return !isInHand(tool) && isTaken(tool)
}

/**
 * What pressing a compartment does, read out to assistive technology.
 * @param tool The compartment's tool.
 */
function pressLabel(tool: ToolId): string {
  return isInHand(tool) ? translate(`cabinet.putBack.${tool}`) : translate(`cabinet.take.${tool}`)
}

/**
 * Takes a tool from its compartment, or puts it back if it is in hand.
 * @param tool The compartment's tool.
 */
function press(tool: ToolId): void {
  if (isOutOfReach(tool)) {
    return
  }
  if (isInHand(tool)) {
    emit('put-back', tool)
  } else {
    emit('take', tool)
  }
}
</script>

<template>
  <div class="tool-cabinet">
    <button
      v-for="tool in TOOLS"
      :key="tool"
      type="button"
      class="tool-cabinet-slot"
      :class="{'is-taken': isTaken(tool)}"
      :aria-label="pressLabel(tool)"
      :disabled="isOutOfReach(tool)"
      @click="press(tool)"
    >
      <svg :ref="(element) => holdDrawing(tool, element)" class="tool-cabinet-drawing" viewBox="0 0 120 185" aria-hidden="true">
        <defs>
          <linearGradient :id="`${cabinetId}-${tool}-frame`" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style="stop-color: var(--color-cabinet-red-light)" />
            <stop offset="0.08" style="stop-color: var(--color-cabinet-red)" />
            <stop offset="1" style="stop-color: var(--color-cabinet-red-dark)" />
          </linearGradient>
          <linearGradient :id="`${cabinetId}-${tool}-inside`" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style="stop-color: var(--color-plate)" />
            <stop offset="0.12" style="stop-color: var(--color-panel-shadow)" />
            <stop offset="1" style="stop-color: var(--color-plate)" />
          </linearGradient>
          <clipPath :id="`${cabinetId}-${tool}-glass`">
            <rect
              x="9"
              y="9"
              width="102"
              height="167"
            />
          </clipPath>
        </defs>

        <!-- The painted frame and the dark compartment inside it -->
        <rect
          x="0"
          y="0"
          width="120"
          height="185"
          rx="1"
          :fill="`url(#${cabinetId}-${tool}-frame)`"
          class="tool-cabinet-frame"
        />
        <rect
          x="7"
          y="7"
          width="106"
          height="171"
          rx="1"
          :fill="`url(#${cabinetId}-${tool}-inside)`"
          class="tool-cabinet-inside"
        />
        <path d="M 7 8 H 113" class="tool-cabinet-inside-lip" />

        <!-- What the tool hangs on: a hook for the welder's shield or the pump's handle, a bracket behind the
             extinguisher's valve -->
        <g v-if="tool === 'welder'">
          <rect
            x="57"
            y="20"
            width="6"
            height="7"
            rx="1.2"
            class="tool-cabinet-brass"
          />
          <circle cx="60" cy="23.5" r="1.4" class="tool-cabinet-brass-dark" />
        </g>
        <g v-else-if="tool === 'pump'">
          <rect
            x="56"
            y="16"
            width="6"
            height="9"
            rx="1.2"
            class="tool-cabinet-brass"
          />
          <circle cx="59" cy="19.5" r="1.4" class="tool-cabinet-brass-dark" />
        </g>
        <g v-else>
          <path d="M 45.5 37.5 H 64.5 V 46 H 59.5 V 52 H 50.5 V 46 H 45.5 Z" class="tool-cabinet-brass" />
          <circle cx="48.5" cy="40.5" r="1.2" class="tool-cabinet-brass-dark" />
          <circle cx="61.5" cy="40.5" r="1.2" class="tool-cabinet-brass-dark" />
        </g>

        <g v-if="!isTaken(tool)" class="tool-cabinet-tool" transform="translate(9 12) scale(0.85)">
          <WelderDrawing v-if="tool === 'welder'" />
          <PumpDrawing v-else-if="tool === 'pump'" />
          <ExtinguisherDrawing v-else />
        </g>

        <!-- The glass door: swung open while the tool is out, shut with its latch and hinges otherwise -->
        <g v-if="isTaken(tool)" class="tool-cabinet-door is-open">
          <polygon :points="DOOR.open" class="tool-cabinet-glass is-open" />
          <polygon :points="DOOR.open" class="tool-cabinet-door-frame" />
          <path :d="`M ${DOOR.hinge - 6} 30 V 140`" class="tool-cabinet-reflection-line" />
        </g>
        <g v-else class="tool-cabinet-door">
          <rect
            x="9"
            y="9"
            width="102"
            height="167"
            class="tool-cabinet-glass"
          />
          <g :clip-path="`url(#${cabinetId}-${tool}-glass)`">
            <polygon points="34 9, 52 9, 9 82, 9 51" class="tool-cabinet-reflection" />
            <polygon points="60 9, 66 9, 9 106, 9 96" class="tool-cabinet-reflection" />
          </g>
          <rect
            x="10.2"
            y="10.2"
            width="99.6"
            height="164.6"
            class="tool-cabinet-door-frame"
          />
          <rect
            :x="DOOR.hinge - 1.5"
            y="26"
            width="3"
            height="10"
            rx="0.6"
            class="tool-cabinet-hinge"
          />
          <rect
            :x="DOOR.hinge - 1.5"
            y="150"
            width="3"
            height="10"
            rx="0.6"
            class="tool-cabinet-hinge"
          />
          <rect
            :x="DOOR.latch - 3"
            y="84"
            width="6"
            height="16"
            rx="1.2"
            class="tool-cabinet-brass"
          />
          <circle
            :cx="DOOR.latch"
            cy="92"
            r="2.4"
            class="tool-cabinet-knob"
          />
        </g>
        <WearPieces :pieces="wearOf(tool)" />
      </svg>
    </button>
  </div>
</template>

<style scoped>
/* A compartment for each tool side by side, the cabinet standing a little off the panel */
.tool-cabinet {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border-radius: 0.25rem;
  box-shadow: 0 0.25rem 0.625rem var(--color-shadow);
}

.tool-cabinet-slot {
  display: block;
  min-width: 0;
  padding: 0;
  border: 0;
  border-radius: 0.25rem;
  background: none;
  cursor: pointer;
  -webkit-tap-highlight-color: rgba(0, 0, 0, 0);
}

.tool-cabinet-slot:disabled {
  cursor: not-allowed;
}

/* Keyboard focus, drawn inside the frame so neighbouring compartments' rings don't overlap */
.tool-cabinet-slot:focus-visible {
  outline: 0.1875rem solid var(--color-text);
  outline-offset: -0.375rem;
}

.tool-cabinet-drawing {
  display: block;
  width: 100%;
  height: auto;
}

.tool-cabinet-frame {
  stroke: var(--color-cabinet-red-dark);
  stroke-width: 0.8;
}

.tool-cabinet-inside {
  stroke: var(--color-ink);
  stroke-width: 1.2;
}

.tool-cabinet-inside-lip {
  stroke: var(--color-ink);
  stroke-width: 2.5;
  opacity: 0.6;
}

.tool-cabinet-brass {
  fill: var(--color-brass);
  stroke: var(--color-brass-dark);
  stroke-width: 0.6;
}

.tool-cabinet-brass-dark {
  fill: var(--color-brass-dark);
}

/* A tool the player has no hand free for goes dark behind its glass */
.tool-cabinet-slot:disabled .tool-cabinet-tool {
  filter: saturate(0.3) brightness(0.62);
}

.tool-cabinet-glass {
  fill: var(--color-cabinet-glass);
  fill-opacity: 0.07;
}

.tool-cabinet-glass.is-open {
  fill-opacity: 0.16;
}

.tool-cabinet-reflection {
  fill: var(--color-cabinet-glass);
  opacity: 0.16;
}

.tool-cabinet-slot:not(:disabled):hover .tool-cabinet-reflection {
  opacity: 0.24;
}

.tool-cabinet-reflection-line {
  stroke: var(--color-cabinet-glass);
  stroke-width: 1.4;
  opacity: 0.35;
}

.tool-cabinet-door-frame {
  fill: none;
  stroke: var(--color-cabinet-red-dark);
  stroke-width: 2.4;
  stroke-linejoin: round;
}

.tool-cabinet-hinge {
  fill: var(--color-steel-dark);
  stroke: var(--color-ink);
  stroke-width: 0.4;
}

.tool-cabinet-knob {
  fill: var(--color-dial);
  stroke: var(--color-brass-dark);
  stroke-width: 0.8;
}
</style>
