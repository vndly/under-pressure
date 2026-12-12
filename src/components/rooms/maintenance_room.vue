<!-- Maintenance: the oxygen generator and the hydraulic pump -->
<script setup lang="ts">
import AnalogDial from '@/components/controls/analog_dial.vue'
import HoldButton from '@/components/controls/hold_button.vue'
import {useCrewmates} from '@/components/crew/crewmates'
import RoomHazards from '@/components/rooms/room_hazards.vue'
import SystemPanel from '@/components/rooms/system_panel.vue'
import type {HeldAction, Mission} from '@/game/mission'

const props = defineProps<{
  mission: Mission // the mission aboard
}>()

const {
  holder,
} = useCrewmates(() => props.mission) // the crewmate holding each job, shown on its button

const OXYGEN: HeldAction = {
  kind: 'oxygen',
}
const HYDRAULICS: HeldAction = {
  kind: 'hydraulics',
}
</script>

<template>
  <div class="room maintenance-room">
    <RoomHazards :mission="mission" room="maintenance" class="room-hazards-area" />
    <SystemPanel
      :mission="mission"
      system="oxygenGenerator"
      title="Oxygen generator"
      class="maintenance-oxygen"
      :dark="!mission.isPowered('oxygenGenerator')"
    >
      <div class="maintenance-pair">
        <AnalogDial
          :value="mission.isPowered('oxygenGenerator') ? mission.oxygen.level : 0"
          :min="0"
          :max="mission.balance.oxygenCapacity"
          label="Oxygen"
          unit="m³"
          :danger-below="mission.balance.oxygenWarning"
        />
        <div class="maintenance-button">
          <HoldButton
            label="Make oxygen"
            bare
            :disabled="mission.blocker(OXYGEN) !== null"
            :lit="mission.isHolding(OXYGEN)"
            :held-by="holder(OXYGEN)"
            @hold-start="mission.hold(OXYGEN)"
            @hold-end="mission.release()"
          />
        </div>
      </div>
    </SystemPanel>
    <SystemPanel
      :mission="mission"
      system="hydraulicPump"
      title="Hydraulic pump"
      class="maintenance-hydraulics"
      :dark="!mission.isPowered('hydraulicPump')"
    >
      <div class="maintenance-pair">
        <AnalogDial
          :value="mission.isPowered('hydraulicPump') ? mission.hydraulics.pressure : 0"
          :min="0"
          :max="mission.balance.hydraulicsCapacity"
          label="Hydraulic pressure"
          unit="bar"
          :danger-below="mission.balance.hydraulicsSlowBelow"
        />
        <div class="maintenance-button">
          <HoldButton
            label="Pump"
            bare
            :disabled="mission.blocker(HYDRAULICS) !== null"
            :lit="mission.isHolding(HYDRAULICS)"
            :held-by="holder(HYDRAULICS)"
            @hold-start="mission.hold(HYDRAULICS)"
            @hold-end="mission.release()"
          />
        </div>
      </div>
    </SystemPanel>
  </div>
</template>

<style scoped>
.maintenance-room {
  grid-template-areas:
    'hazards hazards'
    'oxygen hydraulics';
  grid-template-columns: repeat(2, minmax(20rem, 1fr));
}

.maintenance-oxygen {
  grid-area: oxygen;
}

.maintenance-hydraulics {
  grid-area: hydraulics;
}

.maintenance-pair {
  display: grid;
  grid-template-columns: minmax(0, 15rem) 7.5rem;
  align-items: center;
  justify-content: center;
  gap: 1.5rem;
}

/* The button level with the dial's face: a bottom margin as tall as the name plate under the face, and the gap above it */
.maintenance-button {
  margin-bottom: calc(0.375rem + 0.8125rem * 1.25 + 0.1875rem + 0.125rem);
}

/* Narrow screens: the generator over the pump */
@media (max-width: 64rem) {
  .maintenance-room {
    grid-template-areas:
      'hazards'
      'oxygen'
      'hydraulics';
    grid-template-columns: minmax(0, 1fr);
  }
}

/* Phones: a smaller button beside the dial */
@media (max-width: 30rem) {
  .maintenance-pair {
    grid-template-columns: minmax(0, 9rem) 4.75rem;
    gap: 0.75rem;
  }
}
</style>
