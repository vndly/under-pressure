<!-- A glass lamp bead in a black bezel: off, steadily lit, or flashing in step with every other flashing lamp -->
<script setup lang="ts">
import {computed, useTemplateRef, watch} from 'vue'
import {useDrawingWear, vWorn} from '@/components/rooms/part_paint'
import WearPieces from '@/components/rooms/wear_pieces.vue'
import {translate} from '@/language/translate'

/** Whether the lamp is dark, lit, or flashing */
type LampState = 'off' | 'on' | 'blink'

/** The colour of the lamp's glass */
type LampColor = 'red' | 'amber' | 'green' | 'white'

const props = withDefaults(defineProps<{
  state: LampState // dark, lit, or flashing; with reduced motion a flashing lamp shows steadily lit
  color: LampColor // the glass's colour when lit
  label?: string // engraved on a plate beside the lamp and read out to assistive technology
  bare?: boolean // true leaves out the plate, so the label is only read out
  reading?: string // read out in place of the lamp's state, for a lamp whose colour carries the meaning
}>(), {
  label: '',
  bare: false,
  reading: '',
})

// The design token for each glass colour
const colorTokens: Record<LampColor, string> = {
  red: 'var(--color-alarm)',
  amber: 'var(--color-lamp)',
  green: 'var(--color-ok)',
  white: 'var(--color-engraving)',
}

/** What assistive technology reads: the lamp's name (its colour's lamp when it has no label), then its state or reading */
const accessibleName = computed(() => translate('lamp.accessibleName', {
  name: props.label || translate(`lamp.name.${props.color}`),
  state: props.reading || translate(`lamp.state.${props.state}`),
}))

const light = useTemplateRef<SVGGElement>('light')
const drawing = useTemplateRef<SVGSVGElement>('drawing')
// Worn under its light, so a lamp wears the same lit or dark
const wear = useDrawingWear(drawing, () => `lamp-${props.label}-${props.color}`, {
  leftOut: '.indicator-lamp-light, .indicator-lamp-glint',
})

/** Hands the glass colour to the drawing */
const lightStyle = computed(() => ({
  '--lamp-color': colorTokens[props.color],
}))

// Every flashing lamp keeps one beat counted from the page's start, like one flasher behind the whole console: a
// lamp's flash is set to have started when the page did, so one that starts flashing later joins in step with the rest
watch([
  () => props.state,
  light,
], () => {
  if (props.state !== 'blink' || light.value === null) {
    return
  }
  for (const flash of light.value.getAnimations()) {
    flash.startTime = 0
  }
}, {
  flush: 'post',
})
</script>

<template>
  <div
    class="indicator-lamp"
    :class="`is-${state}`"
    role="img"
    :aria-label="accessibleName"
  >
    <svg ref="drawing" class="indicator-lamp-drawing" viewBox="0 0 40 40" aria-hidden="true">
      <circle class="indicator-lamp-bezel" cx="20" cy="20" r="19" />
      <circle class="indicator-lamp-glass" cx="20" cy="20" r="13" />
      <WearPieces :pieces="wear.fixed" />
      <g v-if="state !== 'off'" ref="light" class="indicator-lamp-light" :style="lightStyle">
        <circle class="indicator-lamp-halo" cx="20" cy="20" r="17" />
        <circle class="indicator-lamp-lit-glass" cx="20" cy="20" r="13" />
        <circle class="indicator-lamp-filament" cx="20" cy="20" r="5.5" />
      </g>
      <ellipse class="indicator-lamp-glint" cx="15" cy="14" rx="4.5" ry="2.75" transform="rotate(-40 15 14)" />
    </svg>
    <span v-if="label && !bare" v-worn class="label-plate" aria-hidden="true">{{ label }}</span>
  </div>
</template>

<style scoped>
/* The lamp is --lamp-size across (1.75rem unless an ancestor sets it), with its plate beside it */
.indicator-lamp {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  max-width: 100%;
}

/* Round like the bezel, so a worn box round the lamp cuts a round hole in its wear for the lamp's own */
.indicator-lamp-drawing {
  display: block;
  flex: none;
  width: var(--lamp-size, 1.75rem);
  height: auto;
  border-radius: 50%;
}

.indicator-lamp-bezel {
  fill: var(--color-bakelite);
  stroke: var(--color-panel-shadow);
  stroke-width: 1;
}

.indicator-lamp-glass {
  fill: var(--color-lamp-off);
}

/* Lit glass glows over the bezel, brightest at the filament */
.indicator-lamp-halo {
  fill: var(--lamp-color);
  opacity: 0.3;
}

.indicator-lamp-lit-glass {
  fill: var(--lamp-color);
}

.indicator-lamp-filament {
  fill: var(--color-engraving);
  opacity: 0.45;
}

.indicator-lamp-glint {
  fill: var(--color-engraving);
  opacity: 0.55;
}

/* Flashing: once a beat with a short fade, in step with every other flashing lamp; reduced motion leaves it steadily lit */
.is-blink .indicator-lamp-light {
  animation: indicator-lamp-blink 1s linear infinite;
}

@keyframes indicator-lamp-blink {
  0%,
  42% {
    opacity: 1;
  }

  50%,
  92% {
    opacity: 0;
  }
}
</style>
