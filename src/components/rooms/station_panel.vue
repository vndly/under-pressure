<!-- A console panel bolted to the bulkhead: steel in worn wrinkle paint with an engraved name plate, holding one station's controls; dimmed, with no words, while the boat has no power -->
<script setup lang="ts">
import {onBeforeUnmount, onMounted, ref} from 'vue'
import {controlSpots, holdWear, paintTexture} from '@/components/rooms/panel_paint'
import {vWorn} from '@/components/rooms/part_paint'
import type {WearHold} from '@/components/rooms/picture_shelf'
import {TEXTURE_TILE_SIZE} from '@/components/rooms/panel_wear'

const props = defineProps<{
  title: string // engraved on the panel's name plate
  dark?: boolean // true dims the panel while the boat has no power
}>()

defineSlots<{
  default(): unknown // the station's controls
  cover?(): unknown // laid over the controls, centred, such as the battery breaker's wires
  foot?(): unknown // under the controls, centred
}>()

const SMALLEST_WORN = 8 // CSS pixels: a panel narrower or shorter than this, not yet laid out, keeps its flat paint
const SETTLE_MS = 200 // a resized panel is repainted once it has kept its size this long, not on every frame of a drag

const panel = ref<HTMLElement | null>(null)
const finish = ref<Record<string, string>>({}) // the worn paint's pictures, as the custom properties its background reads
let hold: WearHold | null = null // the wear picture it shows
let resizes: ResizeObserver | null = null // repaints the wear once the panel has changed size
let frame = 0 // the frame the next painting waits for
let settling = 0 // the wait for a resized panel to keep its size
let painting = 0 // counts paintings, so one overtaken by a newer one, or by the panel going, is dropped

/**
 * Paints the panel's worn paint for its size and the controls on it, then lays it under the rivets.
 */
async function paint(): Promise<void> {
  const element = panel.value
  if (element === null || element.offsetWidth < SMALLEST_WORN || element.offsetHeight < SMALLEST_WORN) {
    return
  }
  const turn = ++painting
  const [
    texture,
    wear,
  ] = await Promise.all([
    paintTexture(),
    holdWear(element.offsetWidth, element.offsetHeight, controlSpots(element), props.title),
  ])
  if (turn !== painting) {
    wear.release()
    return
  }
  hold?.release()
  hold = wear
  const properties: Record<string, string> = {}
  if (texture !== null) {
    properties['--panel-texture'] = `url("${texture}")`
    properties['--panel-texture-size'] = `${TEXTURE_TILE_SIZE}px`
  }
  if (wear.layers !== null) {
    properties['--panel-wear'] = wear.layers
  }
  finish.value = properties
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
 * Paints once the panel has kept its new size a moment: each painting takes several frames, so painting every size
 * a window drag passes through would pile the work up.
 */
function paintWhenSettled(): void {
  window.clearTimeout(settling)
  settling = window.setTimeout(schedulePaint, SETTLE_MS)
}

onMounted(() => {
  schedulePaint()
  if (typeof ResizeObserver !== 'undefined' && panel.value !== null) {
    resizes = new ResizeObserver(paintWhenSettled)
    resizes.observe(panel.value)
  }
})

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
  <section ref="panel" class="station-panel" :class="{'is-dark': dark}" :style="finish" :aria-label="title">
    <div class="station-panel-head">
      <div v-worn class="label-plate station-panel-plate">
        <h2 class="station-panel-title">{{ title }}</h2>
      </div>
    </div>
    <div class="station-panel-stage">
      <div class="station-panel-body" :inert="$slots.cover !== undefined">
        <slot />
      </div>
      <div v-if="$slots.cover" class="station-panel-cover">
        <slot name="cover" />
      </div>
    </div>
    <div v-if="$slots.foot" class="station-panel-foot">
      <slot name="foot" />
    </div>
  </section>
</template>

<style scoped>
/* Steel in worn wrinkle paint, with a bevel and a rivet in each corner: the rivets over the wear, the wear over the
   wrinkle, the wrinkle over the paint's colour; flat paint until the wear is painted, or where it can't be */
.station-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 0.75rem 1rem 1rem;
  border-radius: 0.5rem;
  background:
    radial-gradient(circle at 0.5rem 0.5rem, var(--color-panel-shadow) 0.1875rem, transparent 0.25rem),
    radial-gradient(circle at calc(100% - 0.5rem) 0.5rem, var(--color-panel-shadow) 0.1875rem, transparent 0.25rem),
    radial-gradient(circle at 0.5rem calc(100% - 0.5rem), var(--color-panel-shadow) 0.1875rem, transparent 0.25rem),
    radial-gradient(circle at calc(100% - 0.5rem) calc(100% - 0.5rem), var(--color-panel-shadow) 0.1875rem, transparent 0.25rem),
    var(--panel-wear, none),
    var(--panel-texture, none) 0 0 / var(--panel-texture-size, auto) repeat,
    var(--color-panel);
  box-shadow:
    inset 0 1px 0 var(--color-panel-highlight),
    inset 0 -2px 0 var(--color-panel-shadow),
    0 0.25rem 0.75rem var(--color-shadow);
}

/* The name plate's row */
.station-panel-head {
  display: flex;
  min-width: 0;
}

/* A larger plate than a control's, in a bakelite ring */
.station-panel-plate {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  padding: 0.25rem 0.75rem;
  border-radius: 0.1875rem;
  box-shadow:
    inset 0 0 0 1px var(--color-bakelite),
    0 1px 0 var(--color-panel-highlight);
  font-size: 1rem;
  line-height: 1.2;
  letter-spacing: 0.05em;
}

/* Cut short on one line as the plate is, or wrapped with it on phones */
.station-panel-title {
  min-width: 0;
  overflow: hidden;
  font-size: inherit;
  font-weight: 400;
  text-overflow: ellipsis;
}

/* The controls and their cover share one cell, so a cover bigger than the controls grows the panel */
.station-panel-stage {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr);
  min-height: 0;
}

.station-panel-body,
.station-panel-cover {
  grid-area: 1 / 1;
}

.station-panel-body {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
}

/* Positioned without a z-index: it paints over the dimmed controls before it in the page, yet stays under the pause dialog and the report */
.station-panel-cover {
  position: relative;
  place-self: center;
}

.station-panel-cover,
.station-panel-foot {
  width: 100%;
  max-width: 17rem;
}

.station-panel-foot {
  align-self: center;
}

/* Without power the gauges and lamps go dead */
.station-panel.is-dark .station-panel-body {
  opacity: 0.45;
  filter: saturate(0.4);
}

/* Phones: less steel around the controls */
@media (max-width: 30rem) {
  .station-panel {
    gap: 0.5rem;
    padding: 0.625rem 0.75rem 0.75rem;
  }

  .station-panel-body {
    gap: 0.5rem;
  }
}
</style>
