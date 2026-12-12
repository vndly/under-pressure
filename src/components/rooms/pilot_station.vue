<!-- The pilot station: the helm's notched thrust and ballast levers with their Hydraulics and Trim lamps, and the speed,
     tanks and depth gauges. No view of the chart. -->
<script setup lang="ts">
import {computed} from 'vue'
import AnalogDial from '@/components/controls/analog_dial.vue'
import ControlLever from '@/components/controls/control_lever.vue'
import IndicatorLamp from '@/components/controls/indicator_lamp.vue'
import CrewPin from '@/components/crew/crew_pin.vue'
import {useCrewmates} from '@/components/crew/crewmates'
import RoomHazards from '@/components/rooms/room_hazards.vue'
import SystemPanel from '@/components/rooms/system_panel.vue'
import {BALLAST_ORDERS, NOTCH_NAMES, THRUST_NOTCHES} from '@/game/helm'
import type {Mission} from '@/game/mission'

const props = defineProps<{
  mission: Mission // the mission aboard
}>()

const {
  toucher,
} = useCrewmates(() => props.mission) // whose hand last worked each lever, wheel and switch, shown on it a moment

/** Whether the gauges have power */
const gaugesLive = computed(() => props.mission.isPowered('pilotPanel'))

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

/** The helm's Hydraulics lamp: dark at full pressure, amber while low pressure slows the levers, flashing red while
 * none sticks them; out while the helm has no power */
const hydraulicsLamp = computed(() => {
  const rate = props.mission.hydraulics.leverRate
  if (!props.mission.isPowered('helm') || rate >= 1) {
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

/** The helm's Trim lamp: dark while the trim has room, amber while holding level needs the tanks near empty or full, flashing red
 * while it can't do what the ballast lever orders; out while the helm has no power */
const trimLamp = computed(() => {
  const state = props.mission.isPowered('helm') ? props.mission.trimState : 'ok'
  switch (state) {
    case 'short':
      return {
        state: 'blink',
        color: 'red',
      } as const
    case 'near':
      return {
        state: 'on',
        color: 'amber',
      } as const
    default:
      return {
        state: 'off',
        color: 'amber',
      } as const
  }
})

/** The thrust lever's notches from the bottom of its slot, each a whole step up: Astern at 0 to Full at 3 */
const THRUST_MARKS = THRUST_NOTCHES.map((notch, index) => ({
  value: index,
  label: NOTCH_NAMES[notch],
}))

/** The ballast lever's notches from the bottom of its slot, each a whole step up: Dive at 0 to Rise at 2 */
const BALLAST_MARKS = BALLAST_ORDERS.map((order, index) => ({
  value: index,
  label: NOTCH_NAMES[order],
}))

/** Where the thrust the hydraulics have reached sits along the thrust lever's notches, for its brass pointer */
const thrustPointer = computed(() => {
  const half = props.mission.balance.halfThrust
  const thrust = props.mission.helm.actualThrust
  // Astern, Stop and Ahead lie half a full thrust apart; Full lies the rest of the way above Ahead
  return thrust <= half ? 1 + thrust / half : 2 + (thrust - half) / (1 - half)
})

/**
 * Sets the thrust lever to the notch at a position along its slot.
 * @param position The notch's position, from 0 (Astern).
 */
function setThrust(position: number): void {
  const notch = THRUST_NOTCHES[position]
  if (notch !== undefined) {
    props.mission.setThrust(notch)
  }
}

/**
 * Sets the ballast lever to the notch at a position along its slot.
 * @param position The notch's position, from 0 (Dive).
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
    <SystemPanel
      :mission="mission"
      system="helm"
      title="Helm"
      class="pilot-helm"
      :dark="!mission.isPowered('helm')"
      hand-controls
    >
      <div class="pilot-levers">
        <div class="pilot-lever crew-pin-host">
          <ControlLever
            :model-value="THRUST_NOTCHES.indexOf(mission.helm.thrustNotch)"
            label="Thrust"
            :min="0"
            :max="THRUST_NOTCHES.length - 1"
            :step="1"
            notched
            :marks="THRUST_MARKS"
            :actual="thrustPointer"
            @update:model-value="setThrust"
          />
          <CrewPin :crewmate="toucher('thrust')" />
        </div>
        <div class="pilot-lever crew-pin-host">
          <ControlLever
            :model-value="BALLAST_ORDERS.indexOf(mission.helm.ballastOrder)"
            label="Ballast"
            :min="0"
            :max="BALLAST_ORDERS.length - 1"
            :step="1"
            notched
            :marks="BALLAST_MARKS"
            @update:model-value="setBallast"
          />
          <CrewPin :crewmate="toucher('ballast')" />
        </div>
      </div>
      <div class="pilot-helm-lamps">
        <IndicatorLamp v-bind="hydraulicsLamp" label="Hydraulics" />
        <IndicatorLamp v-bind="trimLamp" label="Trim" />
      </div>
    </SystemPanel>
    <SystemPanel
      :mission="mission"
      system="pilotPanel"
      title="Indicators"
      class="pilot-gauges-panel"
      :dark="!gaugesLive"
    >
      <div class="pilot-gauges">
        <AnalogDial
          :value="gaugesLive ? mission.body.speed : 0"
          :min="0"
          :max="8"
          label="Speed"
          unit="m/s"
          :divisions="4"
        />
        <AnalogDial
          :value="gaugesLive ? mission.weights.ballast : 0"
          :min="0"
          :max="mission.balance.ballastCapacity"
          label="Tanks"
          unit="t"
          :divisions="4"
        />
        <AnalogDial
          :value="gaugesLive ? mission.body.depth : 0"
          :min="0"
          :max="600"
          label="Depth"
          unit="m"
          :danger-above="mission.balance.depthLimit"
          :divisions="6"
        />
      </div>
      <IndicatorLamp class="pilot-depth-lamp" :state="gaugesLive ? depthLamp : 'off'" color="red" label="Depth limit" />
    </SystemPanel>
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

.pilot-levers {
  display: flex;
  justify-content: center;
  gap: 2rem;
}

.pilot-lever {
  width: 11rem;
}

.pilot-gauges {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 15rem));
  justify-content: center;
  gap: 1.25rem;
}

.pilot-helm-lamps {
  display: flex;
  justify-content: center;
  gap: 1.5rem;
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

/* Phones: slimmer levers so both fit side by side with room to grip */
@media (max-width: 30rem) {
  .pilot-levers {
    gap: 1rem;
  }

  .pilot-lever {
    width: 6.25rem;
  }
}
</style>
