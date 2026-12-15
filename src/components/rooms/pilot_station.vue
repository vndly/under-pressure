<!-- The pilot station: the helm's thrust and ballast order telegraphs with their Hydraulics lamp, and the speed, depth and
     tanks gauges. No view of the chart. -->
<script setup lang="ts">
import {computed} from 'vue'
import AnalogDial from '@/components/controls/analog_dial.vue'
import IndicatorLamp from '@/components/controls/indicator_lamp.vue'
import OrderTelegraph from '@/components/controls/order_telegraph.vue'
import CrewPin from '@/components/crew/crew_pin.vue'
import {useCrewmates} from '@/components/crew/crewmates'
import RoomHazards from '@/components/rooms/room_hazards.vue'
import StationPanel from '@/components/rooms/station_panel.vue'
import {BALLAST_ORDERS, THRUST_NOTCHES} from '@/game/helm'
import type {Mission} from '@/game/mission'
import {translate} from '@/language/translate'

const props = defineProps<{
  mission: Mission // the mission aboard
}>()

const {
  toucher,
} = useCrewmates(() => props.mission) // whose hand last worked each telegraph, wheel and switch, shown on it a moment

/** Whether the gauges have power */
const gaugesLive = computed(() => props.mission.powered)

/** The depth gauge's warning lamp */
const depthLamp = computed(() => {
  switch (props.mission.depthState) {
    case 'below':
      return 'blink'
    case 'near':
      return 'on'
    default:
      return 'off'
  }
})

/** The helm's Hydraulics lamp: dark at full pressure, amber while low pressure slows the thrust and the tanks, flashing
 * red while none sticks them; out while the helm has no power */
const hydraulicsLamp = computed(() => {
  const rate = props.mission.hydraulics.leverRate
  if (!props.mission.powered || rate >= 1) {
    return {
      state: 'off',
      color: 'amber',
    } as const
  }
  return rate === 0
    ? {
      state: 'blink',
      color: 'red',
    } as const
    : {
      state: 'on',
      color: 'amber',
    } as const
})

/** The thrust telegraph's orders, left to right across its top half: Full astern at 0 to Full ahead at 4 */
const THRUST_ORDERS = THRUST_NOTCHES.map((notch) => translate(`helm.notch.${notch}`))

/** The thrust telegraph's orders as assistive technology reads them */
const THRUST_SPOKEN = THRUST_NOTCHES.map((notch) => translate(`helm.spoken.${notch}`))

/** The ballast telegraph's orders, bottom to top down its right half: Full dive at 0 to Full rise at 4 */
const BALLAST_NAMES = BALLAST_ORDERS.map((order) => translate(`helm.notch.${order}`))

/** The ballast telegraph's orders as assistive technology reads them */
const BALLAST_SPOKEN = BALLAST_ORDERS.map((order) => translate(`helm.spoken.${order}`))

/**
 * Sets the thrust telegraph to the order at a place among its orders.
 * @param position The order's place, from 0 (Full astern).
 */
function setThrust(position: number): void {
  const notch = THRUST_NOTCHES[position]
  if (notch !== undefined) {
    props.mission.setThrust(notch)
  }
}

/**
 * Sets the ballast telegraph to the order at a place among its orders.
 * @param position The order's place, from 0 (Full dive).
 */
function setBallast(position: number): void {
  const order = BALLAST_ORDERS[position]
  if (order !== undefined) {
    props.mission.setBallast(order)
  }
}
</script>

<template>
  <div class="room pilot-station">
    <RoomHazards :mission="mission" room="pilot" class="room-hazards-area" />
    <StationPanel
      :title="translate('pilot.helm')"
      class="pilot-helm"
      :dark="!mission.powered"
    >
      <div class="pilot-telegraphs">
        <div class="pilot-telegraph crew-pin-host">
          <OrderTelegraph
            :model-value="THRUST_NOTCHES.indexOf(mission.helm.thrustNotch)"
            :label="translate('pilot.thrust')"
            :orders="THRUST_ORDERS"
            :spoken-orders="THRUST_SPOKEN"
            layout="across"
            @update:model-value="setThrust"
          />
          <CrewPin :crewmate="toucher('thrust')" />
        </div>
        <div class="pilot-telegraph crew-pin-host">
          <OrderTelegraph
            :model-value="BALLAST_ORDERS.indexOf(mission.helm.ballastOrder)"
            :label="translate('pilot.ballast')"
            :orders="BALLAST_NAMES"
            :spoken-orders="BALLAST_SPOKEN"
            layout="down"
            @update:model-value="setBallast"
          />
          <CrewPin :crewmate="toucher('ballast')" />
        </div>
      </div>
      <IndicatorLamp class="pilot-hydraulics-lamp" v-bind="hydraulicsLamp" :label="translate('pilot.hydraulics')" />
    </StationPanel>
    <StationPanel
      :title="translate('pilot.indicators')"
      class="pilot-gauges-panel"
      :dark="!gaugesLive"
    >
      <div class="pilot-gauges">
        <AnalogDial
          :value="gaugesLive ? mission.body.speed : 0"
          :min="0"
          :max="8"
          :label="translate('pilot.speed')"
          unit="m/s"
          :divisions="4"
        />
        <AnalogDial
          :value="gaugesLive ? mission.body.depth : 0"
          :min="0"
          :max="600"
          :label="translate('pilot.depth')"
          unit="m"
          :danger-above="mission.balance.depthLimit"
          :divisions="6"
        />
        <AnalogDial
          :value="gaugesLive ? mission.weights.ballast : 0"
          :min="0"
          :max="mission.balance.ballastCapacity"
          :label="translate('pilot.tanks')"
          unit="t"
          :divisions="5"
        />
      </div>
      <IndicatorLamp class="pilot-depth-lamp" :state="gaugesLive ? depthLamp : 'off'" color="red" :label="translate('pilot.depthLimit')" />
    </StationPanel>
  </div>
</template>

<style scoped>
.pilot-station {
  grid-template-areas:
    'hazards hazards'
    'helm gauges';
  grid-template-columns: minmax(16rem, 1fr) minmax(26rem, 2fr);
}

.pilot-helm {
  grid-area: helm;
}

.pilot-gauges-panel {
  grid-area: gauges;
}

.pilot-telegraphs {
  display: flex;
  justify-content: center;
  gap: 1.5rem;
}

/* Each telegraph takes its size but shrinks with the helm's column on a narrow desktop */
.pilot-telegraph {
  --order-telegraph-size: 12rem;

  width: var(--order-telegraph-size);
  min-width: 0;
}

.pilot-gauges {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 15rem));
  justify-content: center;
  gap: 1.25rem;
}

.pilot-hydraulics-lamp {
  align-self: center;
}

.pilot-depth-lamp {
  align-self: center;
}

/* Narrow screens: helm over gauges */
@media (max-width: 64rem) {
  .pilot-station {
    grid-template-areas:
      'hazards'
      'helm'
      'gauges';
    grid-template-columns: minmax(0, 1fr);
  }

  .pilot-gauges {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.5rem;
  }
}

/* Phones: smaller telegraphs so both fit side by side with room to grip */
@media (max-width: 30rem) {
  .pilot-telegraphs {
    gap: 0.75rem;
  }

  .pilot-telegraph {
    --order-telegraph-size: 9.25rem;
  }
}
</style>
