<!-- The map selector: one map's chart at a time, as wide as the window allows, the chosen one ringed in brass. It opens
     on the chosen map; the bakelite arrows beside the chart (under it on narrow screens), the lamps under it, the arrow
     keys and a swipe across it show the others, stopping at either end. A click on the chart in view chooses its map
     and closes the selector; Cancel or Escape closes it as it was. -->
<script setup lang="ts">
import {computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef} from 'vue'
import PaperChart from '@/components/displays/paper_chart.vue'
import {chartAspect} from '@/components/displays/paper_chart_aspect'
import {catalogMap, MAP_IDS, MAP_LAYOUTS, type MapId} from '@/game/map_catalog'
import {translate} from '@/language/translate'

const props = defineProps<{
  chosen: MapId // the map chosen now, ringed in brass and shown first
  depthLimit: number // metres: the depth limit the charts print
}>()

const emit = defineEmits<{
  choose: [id: MapId] // the player picked this map
  close: [] // the player left the choice as it was
}>()

const LOCK_DISTANCE = 8 // pixels a press moves before it counts as a drag, across or down
const SWIPE_SHARE = 0.12 // share of the chart's width a drag across must reach to show the next map
const END_PULL = 0.3 // how far the charts follow a drag past either end, as a share of the drag

const body = useTemplateRef<HTMLElement>('body')
const shown = ref(Math.max(0, MAP_IDS.indexOf(props.chosen))) // the map whose chart is in view, by its place in the row
const dragged = ref(0) // pixels the row follows a drag across, until the drag lets go
const dragging = ref(false) // whether a drag across the row is under way
let pointer: number | null = null // the pointer pressed on the row, until it lifts
let pressX = 0 // where that pointer went down, across
let pressY = 0 // and down
let dragAxis: 'across' | 'down' | null = null // which way the press turned out to move: down is left to the page
let swiped = false // the press moved the row, so the click it ends with chooses nothing

/** The narrowest chart's shape, width over height, which caps the charts' width by the window's height */
const narrowestAspect = computed(() => Math.min(...MAP_IDS.map((id) => chartAspect(catalogMap(id)))))

/** Where the row of charts sits: the shown chart in view, following a drag under way */
const rowStyle = computed(() => ({
  '--shown': String(shown.value),
  '--dragged': `${dragged.value}px`,
}))

/**
 * Shows another map's chart, kept within the row.
 * @param index The map's place in the row.
 */
function show(index: number): void {
  const onChart = document.activeElement?.classList.contains('map-selector-sheet') === true
  shown.value = Math.min(MAP_IDS.length - 1, Math.max(0, index))
  void nextTick(() => {
    const focused = document.activeElement
    if (onChart) {
      // The chart that had the keyboard slid out of reach: the keyboard moves on to the chart now in view
      body.value?.querySelectorAll<HTMLButtonElement>('.map-selector-sheet')[shown.value]?.focus()
    } else if (focused instanceof HTMLButtonElement && focused.disabled) {
      // An arrow pressed to its end goes dead under the keyboard: the dialog takes it back, so Tab still works
      body.value?.focus()
    }
  })
}

/**
 * What a map's lamp is read out as: showing that map.
 * @param id The map.
 */
function showLabel(id: MapId): string {
  return translate('maps.show', {
    map: MAP_LAYOUTS[id].name,
  })
}

/**
 * Chooses the map of a chart clicked, unless the click only ends a swipe.
 * @param id The map.
 */
function onSheetClick(id: MapId): void {
  if (!swiped) {
    emit('choose', id)
  }
}

/**
 * Starts watching a press on the row, to tell a swipe across from a scroll down the page.
 * @param event The press.
 */
function onPointerDown(event: PointerEvent): void {
  // A second finger while one is down is no new press: the row follows the first alone. The same pointer pressing
  // again starts afresh, as a mouse let go outside the window sends the row no lift
  if (event.button !== 0 || (pointer !== null && event.pointerId !== pointer)) {
    return
  }
  pointer = event.pointerId
  pressX = event.clientX
  pressY = event.clientY
  dragAxis = null
  swiped = false
}

/**
 * Lets the row follow a drag across, once the press has moved far enough to tell which way it goes.
 * @param event The move.
 */
function onPointerMove(event: PointerEvent): void {
  if (event.pointerId !== pointer) {
    return
  }
  const across = event.clientX - pressX
  const down = event.clientY - pressY
  if (dragAxis === null && Math.hypot(across, down) > LOCK_DISTANCE) {
    dragAxis = Math.abs(across) > Math.abs(down) ? 'across' : 'down'
    if (dragAxis === 'across') {
      const row = event.currentTarget
      if (row instanceof HTMLElement && 'setPointerCapture' in row) {
        row.setPointerCapture(event.pointerId)
      }
      dragging.value = true
      swiped = true
    }
  }
  if (dragAxis === 'across') {
    const pastEnd = (shown.value === 0 && across > 0) || (shown.value === MAP_IDS.length - 1 && across < 0)
    dragged.value = pastEnd ? across * END_PULL : across
  }
}

/**
 * Shows the next or previous map when a drag across lets go far enough along.
 * @param event The lift.
 */
function onPointerUp(event: PointerEvent): void {
  if (event.pointerId !== pointer) {
    return
  }
  if (dragging.value) {
    const width = event.currentTarget instanceof HTMLElement ? event.currentTarget.clientWidth : 0
    const share = dragged.value / Math.max(1, width)
    if (share <= -SWIPE_SHARE) {
      show(shown.value + 1)
    } else if (share >= SWIPE_SHARE) {
      show(shown.value - 1)
    }
  }
  endDrag()
  // The click a mouse sends as it lets go comes in this same moment: after it, clicks and keys choose again
  window.setTimeout(() => {
    swiped = false
  })
}

/** Ends a drag, the row going back to the chart shown */
function endDrag(): void {
  pointer = null
  dragging.value = false
  dragged.value = 0
}

/** Lets go of a press the browser took over, such as a touch it turned into a scroll: no map shown, no click to come */
function onPointerCancel(): void {
  endDrag()
  swiped = false
}

/**
 * Closes without choosing on Escape, and shows the next or previous map with the arrow keys, wherever the keyboard
 * is: a click on the shade takes it out of the selector, onto the page.
 * @param event The key press.
 */
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    emit('close')
  } else if (event.key === 'ArrowLeft') {
    show(shown.value - 1)
  } else if (event.key === 'ArrowRight') {
    show(shown.value + 1)
  }
}

// The keyboard starts on the selector itself, not on a chart, so no ring shows; Tab moves on to Cancel and the controls
onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  body.value?.focus()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div
    class="dialog map-selector"
    role="dialog"
    aria-modal="true"
    aria-labelledby="map-selector-title"
    :style="{'--chart-aspect': String(narrowestAspect)}"
  >
    <div ref="body" class="map-selector-body" tabindex="-1">
      <div class="map-selector-head">
        <h2 id="map-selector-title" class="dialog-title">{{ translate('maps.title') }}</h2>
        <button type="button" class="push-button is-quiet" @click="emit('close')">{{ translate('maps.cancel') }}</button>
      </div>
      <div class="map-selector-stage">
        <button
          type="button"
          class="map-selector-arrow is-previous"
          :aria-label="translate('maps.previous')"
          :disabled="shown === 0"
          @click="show(shown - 1)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 L8 12 L15 19" /></svg>
        </button>
        <div
          class="map-selector-view"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerCancel"
        >
          <div class="map-selector-row" :class="{'is-dragging': dragging}" :style="rowStyle">
            <div v-for="(id, index) in MAP_IDS" :key="id" class="map-selector-slide" :inert="index !== shown">
              <button
                type="button"
                class="map-selector-sheet"
                :class="{'is-chosen': id === chosen}"
                :aria-pressed="id === chosen"
                :aria-label="MAP_LAYOUTS[id].name"
                @click="onSheetClick(id)"
              >
                <PaperChart :map="catalogMap(id)" :depth-limit="depthLimit" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
        <button
          type="button"
          class="map-selector-arrow is-next"
          :aria-label="translate('maps.next')"
          :disabled="shown === MAP_IDS.length - 1"
          @click="show(shown + 1)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5 L16 12 L9 19" /></svg>
        </button>
        <div class="map-selector-lamps">
          <button
            v-for="(id, index) in MAP_IDS"
            :key="id"
            type="button"
            class="map-selector-lamp"
            :class="{'is-lit': index === shown}"
            :aria-label="showLabel(id)"
            :aria-pressed="index === shown"
            @click="show(index)"
          >
            <span class="map-selector-lamp-glass"></span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Scrolls when the selector doesn't fit, as on a phone held sideways */
.map-selector {
  overflow-y: auto;
}

/* The chart as wide as the window allows beside its two arrows, and no taller than the window leaves room for */
.map-selector-body {
  --view-width: min(96rem, 100vw - 12rem, (100dvh - 15rem) * var(--chart-aspect));
  display: grid;
  justify-items: center;
  gap: 1rem;
}

/* It takes the keyboard when it opens, but is no control: no ring */
.map-selector-body:focus-visible {
  outline: none;
}

.map-selector-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  width: var(--view-width);
}

/* The arrows either side of the chart, the lamps under it */
.map-selector-stage {
  display: grid;
  grid-template-areas:
    'previous view next'
    '. lamps .';
  grid-template-columns: auto var(--view-width) auto;
  align-items: center;
  gap: 0.25rem 1.25rem;
}

/* ============================================
   The row of charts, sliding one chart's width at a time
   ============================================ */

/* Clips the charts out of view; a drag down still scrolls the page */
.map-selector-view {
  grid-area: view;
  overflow: hidden;
  touch-action: pan-y;
  user-select: none;
}

.map-selector-row {
  --gap: 2rem;
  display: flex;
  gap: var(--gap);
  transform: translateX(calc(var(--shown) * -1 * (100% + var(--gap)) + var(--dragged)));
  transition: transform 0.38s cubic-bezier(0.2, 0.7, 0.2, 1);
}

/* The row follows the finger without lag */
.map-selector-row.is-dragging {
  transition: none;
}

/* Room round each chart for its brass ring and, outside that, the keyboard's */
.map-selector-slide {
  flex: 0 0 100%;
  box-sizing: border-box;
  min-width: 0;
  padding: 1rem;
}

/* A chart to click; the chosen one ringed in brass, a dark gap between ring and paper */
.map-selector-sheet {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  border-radius: 0.25rem;
  background: none;
  cursor: pointer;
}

.map-selector-sheet.is-chosen {
  box-shadow:
    0 0 0 0.25rem var(--color-background),
    0 0 0 0.5rem var(--color-brass);
}

.map-selector-sheet:hover:not(.is-chosen) {
  box-shadow:
    0 0 0 0.25rem var(--color-background),
    0 0 0 0.4375rem var(--color-brass-dark);
}

/* Keyboard focus rings the chart outside the brass, so the chosen one keeps its ring */
.map-selector-sheet:focus-visible {
  outline-offset: 0.625rem;
}

/* ============================================
   Arrows and lamps
   ============================================ */

/* A round bakelite key in a brass rim, an arrow engraved in it */
.map-selector-arrow {
  display: grid;
  place-items: center;
  width: 3.25rem;
  height: 3.25rem;
  padding: 0;
  border: 0.1875rem solid var(--color-brass);
  border-radius: 50%;
  background: var(--color-bakelite);
  box-shadow: inset 0 1px 0 var(--color-panel-highlight), 0 0.1875rem 0 var(--color-brass-dark);
  color: var(--color-engraving);
  cursor: pointer;
}

.map-selector-arrow.is-previous {
  grid-area: previous;
}

.map-selector-arrow.is-next {
  grid-area: next;
}

.map-selector-arrow svg {
  width: 1.5rem;
  height: 1.5rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 3;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.map-selector-arrow:hover:not(:disabled) {
  color: var(--color-lamp);
}

.map-selector-arrow:active:not(:disabled) {
  box-shadow: inset 0 0.125rem 0.25rem var(--color-shadow);
  transform: translateY(0.125rem);
}

/* At either end: the rim dulled and the arrow dark */
.map-selector-arrow:disabled {
  border-color: var(--color-brass-dark);
  color: var(--color-lamp-off);
  cursor: default;
}

.map-selector-lamps {
  display: flex;
  grid-area: lamps;
  justify-content: center;
}

/* A small lamp per map, the one in view lit amber; the button round it is big enough to tap */
.map-selector-lamp {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}

.map-selector-lamp-glass {
  width: 0.875rem;
  height: 0.875rem;
  border: 0.125rem solid var(--color-brass-dark);
  border-radius: 50%;
  background: var(--color-lamp-off);
}

.map-selector-lamp.is-lit .map-selector-lamp-glass {
  background: var(--color-lamp);
  box-shadow: 0 0 0.5rem var(--color-lamp);
}

/* ============================================
   Narrow screens (tablets and phones held upright): the chart across the screen, the arrows under it beside the lamps
   ============================================ */

@media (max-width: 64rem) {
  .map-selector-body {
    --view-width: min(100vw - 2rem, (100dvh - 14rem) * var(--chart-aspect));
  }

  .map-selector-stage {
    grid-template-areas:
      'view view view'
      'previous lamps next';
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    gap: 0.5rem 0.75rem;
  }

  .map-selector-view {
    width: var(--view-width);
  }

  .map-selector-arrow {
    width: 2.75rem;
    height: 2.75rem;
  }

  .map-selector-arrow.is-previous {
    justify-self: end;
  }

  .map-selector-arrow.is-next {
    justify-self: start;
  }
}

/* Phones: the title stays on one line beside Cancel */
@media (max-width: 30rem) {
  .map-selector-head .dialog-title {
    font-size: 1.75rem;
  }
}
</style>
