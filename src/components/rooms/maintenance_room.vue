<!-- Maintenance: the oxygen generator and the hydraulic pump -->
<script setup lang="ts">
import AnalogDial from '@/components/controls/analog_dial.vue'
import HoldButton from '@/components/controls/hold_button.vue'
import {useCrewmates} from '@/components/crew/crewmates'
import RoomHazards from '@/components/rooms/room_hazards.vue'
import StationPanel from '@/components/rooms/station_panel.vue'
import type {HeldAction, Mission} from '@/game/mission'
import {translate} from '@/language/translate'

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
    <StationPanel
      :title="translate('maintenance.oxygenGenerator')"
      class="maintenance-oxygen"
      :dark="!mission.powered"
    >
      <div class="maintenance-pair">
        <AnalogDial
          :value="mission.powered ? mission.oxygen.level : 0"
          :min="0"
          :max="mission.balance.oxygenCapacity"
          :label="translate('maintenance.oxygen')"
          unit="m³"
          :danger-below="mission.balance.oxygenWarning"
        />
        <div class="maintenance-button">
          <HoldButton
            :label="translate('maintenance.makeOxygen')"
            bare
            :disabled="mission.blocker(OXYGEN) !== null"
            :lit="mission.isHolding(OXYGEN)"
            :held-by="holder(OXYGEN)"
            @hold-start="mission.hold(OXYGEN)"
            @hold-end="mission.release()"
          />
        </div>
      </div>
    </StationPanel>
    <StationPanel
      :title="translate('maintenance.hydraulicPump')"
      class="maintenance-hydraulics"
      :dark="!mission.powered"
    >
      <div class="maintenance-pair">
        <AnalogDial
          :value="mission.powered ? mission.hydraulics.pressure : 0"
          :min="0"
          :max="mission.balance.hydraulicsCapacity"
          :label="translate('maintenance.hydraulicPressure')"
          unit="bar"
          :danger-below="mission.balance.hydraulicsSlowBelow"
        />
        <div class="maintenance-button">
          <HoldButton
            :label="translate('maintenance.pump')"
            bare
            :disabled="mission.blocker(HYDRAULICS) !== null"
            :lit="mission.isHolding(HYDRAULICS)"
            :held-by="holder(HYDRAULICS)"
            @hold-start="mission.hold(HYDRAULICS)"
            @hold-end="mission.release()"
          />
        </div>
      </div>
    </StationPanel>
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
