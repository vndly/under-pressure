<!-- The loading screen: covers the game with the home screen's photograph while every room's wear is painted and,
     once the loading has run a moment, a card like the home screen's, where a bar of phosphor blocks on a small screen
     glides towards the end as the rooms get done -->
<script setup lang="ts">
import {computed, onBeforeUnmount, onMounted, ref, watch} from 'vue'
import {estimateLoaded, followEstimate, type GaugeMotion} from '@/components/hud/loading_gauge'
import {vWorn} from '@/components/rooms/part_paint'
import {ROOMS_BOW_TO_STERN, type RoomId} from '@/game/catalog'
import {translate} from '@/language/translate'

const BLOCKS = 20 // the blocks across the bar
const LONGEST_FRAME = 0.1 // seconds: a longer gap between frames moves the bar only this far
const FULL_HOLD = 200 // milliseconds the full bar shows before the game screen is told, so it is seen full
const CARD_DELAY = 300 // milliseconds the photograph shows alone before the card does, so a quick loading never shows it

const props = defineProps<{
  ready: readonly RoomId[] // the rooms whose wear is painted
}>()

const emit = defineEmits<{
  card: [] // the card has shown, so the game screen waits for its bar to show full
  full: [] // the bar has shown full for a moment, once every room is done
}>()

const filled = ref(0) // how much of the bar shows filled, from 0 to 1
const cardShown = ref(false) // whether the card shows: only once the loading has run CARD_DELAY
const startedAt = performance.now() // when the loading screen came up, in milliseconds
let motion: GaugeMotion = {
  position: 0,
  velocity: 0,
} // the bar's place and speed
let roomStartedAt = performance.now() // when the room under way started painting, in milliseconds
let lastFrameAt: number | null = null // the last frame's time, in milliseconds; null before the first
let frame = 0 // the next frame asked for
let fullSince: number | null = null // when the bar reached the end, in milliseconds; null while it hasn't
let toldFull = false // whether the game screen has been told the bar is full

/** How lit each block is, from 0 to 1: a block fades up as the fill crosses it */
const levels = computed(() => Array.from({
  length: BLOCKS,
}, (_, i) => Math.min(1, Math.max(0, filled.value * BLOCKS - i))))

// A room done starts the creep into the next; a load started over empties the bar
watch(() => props.ready.length, (count, previous) => {
  roomStartedAt = performance.now()
  if (count < previous) {
    motion = {
      position: 0,
      velocity: 0,
    }
    filled.value = 0
    fullSince = null
    toldFull = false
  }
})

/**
 * Moves the bar on each frame, shows the card once the loading has run a moment, and tells the game screen once the
 * card's bar has shown full for a moment.
 * @param now The frame's time, in milliseconds.
 */
function tick(now: number): void {
  const seconds = lastFrameAt === null ? 0 : Math.min(LONGEST_FRAME, (now - lastFrameAt) / 1000)
  lastFrameAt = now
  motion = followEstimate(motion, estimateLoaded(props.ready.length, ROOMS_BOW_TO_STERN.length, (now - roomStartedAt) / 1000), seconds)
  filled.value = motion.position
  if (!cardShown.value && now - startedAt >= CARD_DELAY) {
    cardShown.value = true
    emit('card')
  }
  // The hold counts from when the full bar can be seen, the card showing
  if (motion.position >= 1 && cardShown.value) {
    fullSince ??= now
  }
  if (fullSince !== null && now - fullSince >= FULL_HOLD && !toldFull) {
    toldFull = true
    emit('full')
  }
  frame = requestAnimationFrame(tick)
}

onMounted(() => {
  frame = requestAnimationFrame(tick)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
})
</script>

<template>
  <div class="loading-screen photo-screen" role="dialog" aria-modal="true" aria-labelledby="loading-screen-title">
    <div class="loading-screen-main photo-screen-main">
      <div class="loading-screen-card photo-card" :class="{'is-shown': cardShown}">
        <div
          v-worn:glass="'loading-screen-scope'"
          class="loading-screen-scope"
          role="progressbar"
          :aria-label="translate('loading.roomsReady')"
          aria-valuemin="0"
          :aria-valuemax="ROOMS_BOW_TO_STERN.length"
          :aria-valuenow="ready.length"
        >
          <span
            v-for="(level, i) in levels"
            :key="i"
            class="loading-screen-block"
            :style="{
              '--level': level,
            }"
          ></span>
        </div>
        <p id="loading-screen-title" class="photo-card-status">{{ translate('loading.title') }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Over the whole game screen, opaque, so the rooms changing behind it while they are painted never show */
.loading-screen {
  position: fixed;
  inset: 0;
  background: var(--color-background);
}

/* The card in the middle of the photograph's shade, which covers the whole screen; it
   scrolls in a box of its own, the window's height */
.loading-screen-main {
  height: 100%;
  display: grid;
  place-content: safe center;
  justify-items: center;
  gap: 1.5rem;
  padding: 1rem;
  overflow-y: auto;
}

/* The card waits unseen, laid out so its glass's wear is painted meanwhile, until the loading has run a moment */
.loading-screen-card:not(.is-shown) {
  visibility: hidden;
}

/* A small phosphor screen in a bakelite bezel, its blocks in a row (as many columns as BLOCKS) */
.loading-screen-scope {
  display: grid;
  grid-template-columns: repeat(20, minmax(0, 1fr));
  gap: 0.125rem;
  padding: 0.875rem;
  border: 0.1875rem solid var(--color-bakelite);
  width: 100%;
  border-radius: 0.375rem;
  background-color: var(--color-scope);
  box-shadow: inset 0 0 0.75rem var(--color-screen-inset);
}

/* An unlit block, faintly green */
.loading-screen-block {
  position: relative;
  height: 0.875rem;
  background: var(--color-phosphor-unlit);
}

/* Its phosphor, glowing as much as the fill has reached into it */
.loading-screen-block::after {
  position: absolute;
  inset: 0;
  background: var(--color-phosphor);
  box-shadow: 0 0 0.375rem var(--color-phosphor-glow);
  opacity: var(--level);
  content: '';
}
</style>
