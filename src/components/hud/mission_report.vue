<!-- The end of a mission: what the cargo sold for, how the boat was lost, or that the host left a crew mission -->
<script setup lang="ts">
import {computed, onMounted, ref} from 'vue'
import {vWorn} from '@/components/rooms/part_paint'
import {RESOURCES} from '@/game/catalog'
import type {LossCause, Mission, MissionOutcome} from '@/game/mission'
import {translate, type MessageKey} from '@/language/translate'

const props = withDefaults(defineProps<{
  mission: Mission // the finished mission
  outcome: MissionOutcome // how it ended
  crew?: boolean // whether a crew played it, which can't play it again together: the report only leads home
}>(), {
  crew: false,
})

const emit = defineEmits<{
  'play-again': [] // start the mission over
  leave: [] // back to the start screen
}>()

/** How each loss is told */
const LOSSES: Record<LossCause, MessageKey> = {
  oxygen: 'report.loss.oxygen',
  hull: 'report.loss.hull',
  flooded: 'report.loss.flooded',
  stranded: 'report.loss.stranded',
}

/** The cargo sold, one line per resource aboard: how many units of what, and what they sold for */
const manifest = computed(() => RESOURCES.filter((resource) => props.mission.cargo.units[resource] > 0).map((resource) => ({
  resource: resource,
  text: translate('report.manifestLine', {
    units: props.mission.cargo.units[resource],
    resource: translate(`resource.${resource}`),
    value: props.mission.cargo.worthOf(resource),
  }),
})))

/** What the cargo sold for in all */
const money = computed(() => props.outcome.kind === 'docked'
  ? translate('report.money', {
    money: props.outcome.money,
  })
  : '')

const card = ref<HTMLElement | null>(null)

// The report takes the keyboard on its card, not on a button, so no ring shows; Tab reaches its buttons
onMounted(() => {
  card.value?.focus()
})

/** How long the mission took, minutes and seconds */
const duration = computed(() => {
  const seconds = Math.floor(props.mission.time)
  return translate('report.time', {
    minutes: Math.floor(seconds / 60),
    seconds: seconds % 60,
  })
})
</script>

<template>
  <div class="mission-report" role="dialog" aria-modal="true" aria-labelledby="mission-report-title">
    <div ref="card" v-worn="'report'" class="mission-report-card" tabindex="-1">
      <template v-if="outcome.kind === 'docked'">
        <h2 id="mission-report-title" class="mission-report-title">{{ translate('report.docked') }}</h2>
        <p class="mission-report-money">{{ money }}</p>
        <ul v-if="manifest.length > 0" class="mission-report-manifest">
          <li v-for="line in manifest" :key="line.resource">{{ line.text }}</li>
        </ul>
        <p v-else class="mission-report-line">{{ translate('report.emptyHold') }}</p>
      </template>
      <template v-else-if="outcome.kind === 'abandoned'">
        <h2 id="mission-report-title" class="mission-report-title">{{ translate('report.abandoned') }}</h2>
        <p class="mission-report-line">{{ translate('report.hostLeft') }}</p>
      </template>
      <template v-else>
        <h2 id="mission-report-title" class="mission-report-title">{{ translate('report.boatLost') }}</h2>
        <p class="mission-report-line">{{ translate(LOSSES[outcome.cause]) }}</p>
      </template>
      <p class="mission-report-line">{{ duration }}</p>
      <div class="mission-report-actions">
        <button v-if="!crew" v-worn type="button" class="mission-report-button" @click="emit('play-again')">{{ translate('report.playAgain') }}</button>
        <button type="button" class="mission-report-button is-quiet" @click="emit('leave')">{{ translate('report.backToStart') }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mission-report {
  position: fixed;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: var(--color-scrim);
}

/* A cream report card, typed like a dial's face */
.mission-report-card {
  display: grid;
  gap: 0.75rem;
  width: min(28rem, 100%);
  padding: 1.75rem 2rem;
  border-radius: 0.5rem;
  background: var(--color-dial);
  color: var(--color-ink);
  font-family: var(--font-label);
  box-shadow: 0 1rem 3rem var(--color-shadow);
}

/* The card takes the keyboard when the report opens, but is no control: no ring */
.mission-report-card:focus-visible {
  outline: none;
}

.mission-report-title {
  font-family: var(--font-display);
  font-size: 2.25rem;
  font-weight: 400; /* the stencil face has one weight; a bold would be faked */
  line-height: 1.1;
}

.mission-report-money {
  font-size: 3rem;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.mission-report-manifest,
.mission-report-line {
  font-size: 1.0625rem;
}

.mission-report-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 0.75rem;
}

.mission-report-button {
  padding: 0.625rem 1.25rem;
  border: 0.1875rem solid var(--color-brass);
  border-radius: 0.375rem;
  background: var(--color-bakelite);
  color: var(--color-engraving);
  font-family: var(--font-label);
  font-size: 1rem;
  cursor: pointer;
}

.mission-report-button.is-quiet {
  border-color: var(--color-ink);
  background: transparent;
  color: var(--color-ink);
}
</style>
