<!-- Fires, leaks and standing water in the room the player stands in, each with the tool job that deals with it -->
<script setup lang="ts">
import {computed} from 'vue'
import HoldButton from '@/components/controls/hold_button.vue'
import IndicatorLamp from '@/components/controls/indicator_lamp.vue'
import {useCrewmates} from '@/components/crew/crewmates'
import {vWorn} from '@/components/rooms/part_paint'
import type {RoomId} from '@/game/catalog'
import type {HeldAction, Mission} from '@/game/mission'
import {translate} from '@/language/translate'

const props = defineProps<{
  mission: Mission // the mission aboard
  room: RoomId // the room the player stands in
}>()

const {
  holder,
} = useCrewmates(() => props.mission) // the crewmate holding each job, shown on its button

/** A fire, a leak or standing water in this room, with the job that deals with it */
interface Hazard {
  key: string // unique among the room's hazards
  name: string // what it is
  action: HeldAction // the job that deals with it
  verb: string // the job, engraved on its button's plate
  job: string // the job's button's name, told apart from the hydraulic pump's Pump in maintenance
  gauge: number // for a fire or a leak its size, for water its depth; from 0 to 1
  gaugeLabel: string // what the gauge shows
}

/** The room's water, while there is any: the boat floods when every room's water together reaches 100 */
const water = computed((): Hazard[] => {
  const depth = props.mission.hull.water[props.room]
  return depth > 0
    ? [
      {
        key: 'water',
        name: translate('hazard.water'),
        action: {
          kind: 'pump',
        },
        verb: translate('hazard.pump'),
        job: translate('hazard.pumpWater'),
        gauge: depth / 100,
        gaugeLabel: translate('hazard.depth'),
      },
    ]
    : []
})

/** The room's leaks, in the order they opened */
const leaks = computed(() => props.mission.hull.leaks.filter((leak) => leak.room === props.room))

/** The room's fires, then its leaks, then its water */
const hazards = computed(() => [
  ...props.mission.fireWatch.fires.filter((fire) => fire.room === props.room).map((fire): Hazard => ({
    key: `fire-${fire.id}`,
    name: translate('hazard.fire'),
    action: {
      kind: 'extinguish',
      fireId: fire.id,
    },
    verb: translate('hazard.spray'),
    job: translate('hazard.sprayFire'),
    gauge: fire.size,
    gaugeLabel: translate('hazard.size'),
  })),
  ...leaks.value.map((leak, i): Hazard => ({
    key: `leak-${leak.id}`,
    name: translate('hazard.leak'),
    action: {
      kind: 'weld',
      leakId: leak.id,
    },
    verb: translate('hazard.weld'),
    // Numbered while there are several, so no two buttons share a name
    job: leaks.value.length > 1
      ? translate('hazard.weldLeakNumbered', {
        number: i + 1,
      })
      : translate('hazard.weldLeak'),
    gauge: leak.size,
    gaugeLabel: translate('hazard.size'),
  })),
  ...water.value,
])
</script>

<template>
  <ul v-if="hazards.length > 0" class="room-hazards" :aria-label="translate('hazard.list')">
    <li v-for="hazard in hazards" :key="hazard.key" v-worn="`hazard-${hazard.key}`" class="room-hazards-item">
      <IndicatorLamp state="blink" color="red" :label="hazard.name" />
      <div class="room-hazards-state">
        <label class="room-hazards-gauge">
          {{ hazard.gaugeLabel }}
          <meter
            :class="`is-${hazard.action.kind}`"
            :value="hazard.gauge"
            min="0"
            max="1"
          ></meter>
        </label>
      </div>
      <div class="room-hazards-button">
        <HoldButton
          :label="hazard.job"
          :plate="hazard.verb"
          :disabled="mission.blocker(hazard.action) !== null"
          :lit="mission.isHolding(hazard.action)"
          :held-by="holder(hazard.action)"
          @hold-start="mission.hold(hazard.action)"
          @hold-end="mission.release()"
        />
      </div>
    </li>
  </ul>
</template>

<style scoped>
.room-hazards {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
}

/* A red-edged warning plate per fire, leak or water */
.room-hazards-item {
  display: flex;
  flex: 1 1 18rem;
  max-width: 26rem;
  align-items: center;
  gap: 1rem;
  padding: 0.5rem 1rem;
  border: 0.1875rem solid var(--color-alarm);
  border-radius: 0.5rem;
  background: var(--color-plate);
  --lamp-size: 1.5rem;
}

.room-hazards-state {
  display: grid;
  flex: 1;
  gap: 0.25rem;
  min-width: 0;
  max-width: 12rem;
}

.room-hazards-gauge {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--color-engraving);
  font-family: var(--font-label);
  font-size: 0.875rem;
}

.room-hazards-gauge meter {
  flex: 1;
}

/* A fire's or a leak's size reads in red, the water's depth in sea blue */
.room-hazards-gauge meter.is-extinguish::-webkit-meter-optimum-value,
.room-hazards-gauge meter.is-weld::-webkit-meter-optimum-value {
  background: var(--color-alarm);
}

.room-hazards-gauge meter.is-extinguish::-moz-meter-bar,
.room-hazards-gauge meter.is-weld::-moz-meter-bar {
  background: var(--color-alarm);
}

.room-hazards-gauge meter.is-pump::-webkit-meter-optimum-value {
  background: var(--color-flood-water);
}

.room-hazards-gauge meter.is-pump::-moz-meter-bar {
  background: var(--color-flood-water);
}

.room-hazards-button {
  width: 4.5rem;
}

/* Phones: a tighter plate, so a fire, leak or water takes less of the screen */
@media (max-width: 30rem) {
  .room-hazards {
    gap: 0.5rem;
  }

  .room-hazards-item {
    min-width: 0;
    gap: 0.625rem;
    padding: 0.375rem 0.625rem;
  }

  .room-hazards-button {
    flex-shrink: 0;
    width: 3.75rem;
  }
}
</style>
