<!-- The tweaks for the next crew the player hosts, opened from the home screen's card: a slide fader per tweak on the
     cream card, its standard value notched on the scale; each move is kept at once -->
<script setup lang="ts">
import {computed, onBeforeUnmount, onMounted, useTemplateRef} from 'vue'
import {vWorn} from '@/components/rooms/part_paint'
import {formatTweak, STANDARD_TWEAKS, TWEAK_KEYS, TWEAK_RANGES, type MissionTweaks} from '@/game/mission_tweaks'
import {translate, type MessageKey} from '@/language/translate'
import {crewTweaks, saveCrewTweaks} from '@/settings/crew_tweaks'

const emit = defineEmits<{
  close: [] // the player is done
}>()

/** Each tweak's name on its fader */
const TWEAK_NAMES: Record<keyof MissionTweaks, MessageKey> = {
  difficulty: 'tweak.difficulty',
  fuel: 'tweak.fuel',
  battery: 'tweak.battery',
  hold: 'tweak.hold',
}

const sliders = useTemplateRef<HTMLInputElement[]>('sliders')

/** Whether every tweak is at its standard value, so Reset has nothing to do */
const standard = computed(() => TWEAK_KEYS.every((key) => crewTweaks.value[key] === STANDARD_TWEAKS[key]))

/**
 * Where a tweak's standard value sits along its fader, in percent of the knob's travel.
 * @param key The tweak.
 */
function notchAt(key: keyof MissionTweaks): number {
  const range = TWEAK_RANGES[key]
  return ((range.standard - range.min) / (range.max - range.min)) * 100
}

/**
 * How many steps a tweak's fader has, one tick each.
 * @param key The tweak.
 */
function stepsOf(key: keyof MissionTweaks): number {
  const range = TWEAK_RANGES[key]
  return Math.round((range.max - range.min) / range.step)
}

/**
 * Keeps a fader's new value.
 * @param key The tweak moved.
 * @param event The fader's input.
 */
function move(key: keyof MissionTweaks, event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  saveCrewTweaks({
    ...crewTweaks.value,
    [key]: value,
  })
}

/**
 * Puts every tweak back to its standard value.
 */
function reset(): void {
  saveCrewTweaks({
    ...STANDARD_TWEAKS,
  })
}

/**
 * Closes on Escape, wherever the keyboard is: a click on the dialog's background takes it out of the dialog, onto the
 * page.
 * @param event The key press.
 */
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    emit('close')
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  sliders.value?.[0]?.focus()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="tweak-title">
    <div v-worn="'tweak'" class="dialog-card tweak-card">
      <h2 id="tweak-title" class="dialog-title">{{ translate('tweak.title') }}</h2>
      <div class="tweak-faders">
        <div v-for="key in TWEAK_KEYS" :key="key" class="tweak-fader">
          <label :for="`tweak-${key}`" class="tweak-name">{{ translate(TWEAK_NAMES[key]) }}</label>
          <div class="tweak-slot" :style="{'--notch': `${notchAt(key)}%`, '--steps': stepsOf(key)}">
            <span class="tweak-scale" aria-hidden="true" />
            <input
              :id="`tweak-${key}`"
              ref="sliders"
              type="range"
              class="tweak-input"
              :min="TWEAK_RANGES[key].min"
              :max="TWEAK_RANGES[key].max"
              :step="TWEAK_RANGES[key].step"
              :value="crewTweaks[key]"
              :aria-valuetext="formatTweak(key, crewTweaks[key])"
              @input="move(key, $event)"
            >
          </div>
          <output :for="`tweak-${key}`" class="tweak-value">{{ formatTweak(key, crewTweaks[key]) }}</output>
        </div>
      </div>
      <div class="tweak-actions">
        <button type="button" class="push-button is-quiet" :disabled="standard" @click="reset">{{ translate('tweak.reset') }}</button>
        <button type="button" class="push-button" @click="emit('close')">{{ translate('tweak.done') }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tweak-card {
  width: min(30rem, 100%);
}

/* ============================================
   Faders: a name, a slot with its scale engraved under it, and the value read off it
   ============================================ */

.tweak-faders {
  display: grid;
  gap: 1.125rem;
}

.tweak-fader {
  display: grid;
  grid-template-columns: 5.5rem minmax(0, 1fr) 3.25rem;
  align-items: center;
  gap: 0.75rem;
}

.tweak-name,
.tweak-value {
  font-family: var(--font-label);
  font-size: 1rem;
  letter-spacing: 0.04em;
}

/* Wide enough for the widest reading, +100 or 200%, so the faders keep one length */
.tweak-value {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

/* The knob's travel: the scale under it runs from the knob's centre at one end to its centre at the other */
.tweak-slot {
  --knob: 1.375rem;

  position: relative;
  padding-bottom: 0.625rem;
}

/* A tick per step, and the standard value's longer notch */
.tweak-scale {
  position: absolute;
  right: calc(var(--knob) / 2);
  bottom: 0;
  left: calc(var(--knob) / 2);
  height: 0.375rem;
  border-right: 1px solid var(--color-ink);
  background: repeating-linear-gradient(to right, var(--color-ink) 0 1px, rgba(0, 0, 0, 0) 1px calc(100% / var(--steps)));
  opacity: 0.55;
}

.tweak-scale::after {
  content: '';
  position: absolute;
  bottom: 0;
  left: var(--notch);
  width: 0.1875rem;
  height: 0.625rem;
  margin-left: -0.09375rem;
  background: var(--color-ink);
}

/* ============================================
   The slot and its knob: a dark groove cut in the card, a bakelite knob in a brass rim
   ============================================ */

.tweak-input {
  display: block;
  width: 100%;
  height: var(--knob);
  margin: 0;
  background: none;
  cursor: pointer;
  appearance: none;
}

.tweak-input::-webkit-slider-runnable-track {
  height: 0.375rem;
  border-radius: 0.1875rem;
  background: var(--color-plate);
  box-shadow: inset 0 1px 0.125rem var(--color-shadow);
}

.tweak-input::-moz-range-track {
  height: 0.375rem;
  border-radius: 0.1875rem;
  background: var(--color-plate);
  box-shadow: inset 0 1px 0.125rem var(--color-shadow);
}

.tweak-input::-webkit-slider-thumb {
  box-sizing: border-box;
  width: var(--knob);
  height: var(--knob);
  margin-top: calc((0.375rem - var(--knob)) / 2);
  border: 0.1875rem solid var(--color-brass);
  border-radius: 50%;
  background: var(--color-bakelite);
  box-shadow: inset 0 1px 0 var(--color-bakelite-light), 0 0.125rem 0.25rem var(--color-shadow);
  appearance: none;
}

.tweak-input::-moz-range-thumb {
  box-sizing: border-box;
  width: var(--knob);
  height: var(--knob);
  border: 0.1875rem solid var(--color-brass);
  border-radius: 50%;
  background: var(--color-bakelite);
  box-shadow: inset 0 1px 0 var(--color-bakelite-light), 0 0.125rem 0.25rem var(--color-shadow);
}

.tweak-input:hover::-webkit-slider-thumb {
  border-color: var(--color-lamp);
}

.tweak-input:hover::-moz-range-thumb {
  border-color: var(--color-lamp);
}

/* Reset and Done side by side, Done the lit choice */
.tweak-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
}

/* Phones: the name over its fader, so the slot keeps its length */
@media (max-width: 30rem) {
  .tweak-fader {
    grid-template-columns: minmax(0, 1fr) 3.25rem;
  }

  .tweak-name {
    grid-column: 1 / -1;
  }
}
</style>
