<!-- The engine room: the reactor's power valve (a crank wheel), the steam vent (a brass handwheel), the fuel gauge, and the battery and load gauges, with the wires that reconnect the battery laid over them while its breaker is open -->
<script setup lang="ts">
import {computed} from 'vue'
import AnalogDial from '@/components/controls/analog_dial.vue'
import CrankWheel from '@/components/controls/crank_wheel.vue'
import IndicatorLamp from '@/components/controls/indicator_lamp.vue'
import ValveWheel from '@/components/controls/valve_wheel.vue'
import CrewPin from '@/components/crew/crew_pin.vue'
import {useCrewmates} from '@/components/crew/crewmates'
import WirePuzzle from '@/components/controls/wire_puzzle.vue'
import RoomHazards from '@/components/rooms/room_hazards.vue'
import StationPanel from '@/components/rooms/station_panel.vue'
import {vWorn} from '@/components/rooms/part_paint'
import type {Mission} from '@/game/mission'
import {translate} from '@/language/translate'

const props = defineProps<{
  mission: Mission // the mission aboard
}>()

const {
  toucher,
} = useCrewmates(() => props.mission) // whose hand last worked each telegraph, wheel and switch, shown on it a moment

/** The seed of the wires that reconnect the battery, while its breaker is open; null while it is connected */
const disconnectSeed = computed(() => props.mission.grid.disconnectSeed)

/**
 * A gauge reading, or zero while the gauges have no power.
 * @param value The real reading.
 */
function reading(value: number): number {
  return props.mission.powered ? value : 0
}

/**
 * Closes the battery's breaker once its wires are matched: the wires shown, as a new disconnect lays new ones.
 */
function onSolved(): void {
  const seed = disconnectSeed.value
  if (seed !== null) {
    props.mission.reconnectBattery(seed)
  }
}
</script>

<template>
  <div
    class="room engine-room"
    :class="{
      'is-disconnected': disconnectSeed !== null,
    }"
  >
    <RoomHazards :mission="mission" room="engine" class="room-hazards-area" />
    <StationPanel
      :title="translate('engine.engine')"
      class="engine-reactor"
      :dark="!mission.powered"
    >
      <div class="engine-pair engine-reactor-pair">
        <div class="engine-valve crew-pin-host">
          <CrankWheel :label="translate('engine.powerValve')" @turn="mission.turnPowerValve($event)" />
          <CrewPin :crewmate="toucher('powerValve')" />
        </div>
        <AnalogDial
          class="engine-power"
          :value="reading(mission.reactor.power * 100)"
          :min="0"
          :max="100"
          :label="translate('engine.power')"
          unit="%"
        />
        <div class="engine-lamps">
          <IndicatorLamp
            class="engine-lamp"
            :state="mission.powered && mission.reactor.running ? 'on' : 'off'"
            color="green"
            :label="translate('engine.running')"
          />
          <IndicatorLamp
            class="engine-lamp"
            :state="mission.powered && mission.reactor.shutdownSeconds > 0 ? 'blink' : 'off'"
            color="red"
            :label="translate('engine.shutDown')"
          />
        </div>
      </div>
    </StationPanel>
    <StationPanel
      :title="translate('engine.steam')"
      class="engine-steam"
      :dark="!mission.powered"
    >
      <div class="engine-pair">
        <div class="engine-valve crew-pin-host">
          <ValveWheel :label="translate('engine.ventValve')" @turn="mission.turnVentValve($event)" />
          <CrewPin :crewmate="toucher('ventValve')" />
        </div>
        <AnalogDial
          :value="reading(mission.reactor.pressure)"
          :min="0"
          :max="mission.balance.pressureLimit"
          :label="translate('engine.steamPressure')"
          unit="bar"
          :danger-above="mission.balance.pressureWarning"
        />
      </div>
    </StationPanel>
    <StationPanel
      :title="translate('engine.fuel')"
      class="engine-fuel"
      :dark="!mission.powered"
    >
      <div class="engine-pair">
        <AnalogDial
          :value="reading(mission.reactor.fuel * mission.tonnesPerFuel)"
          :min="0"
          :max="mission.balance.fuelCapacity * mission.tonnesPerFuel"
          :label="translate('engine.fuel')"
          unit="t"
          :danger-below="mission.balance.fuelWarning * mission.tonnesPerFuel"
        />
      </div>
    </StationPanel>
    <StationPanel
      :title="translate('engine.battery')"
      class="engine-battery"
      :dark="!mission.powered"
    >
      <template v-if="disconnectSeed !== null" #cover>
        <div class="engine-breaker">
          <span v-worn class="label-plate engine-breaker-plate">{{ translate('engine.batteryBreaker') }}</span>
          <WirePuzzle
            :key="disconnectSeed"
            :wire-count="mission.wiresPerBreaker"
            :seed="disconnectSeed"
            @solved="onSolved"
          />
        </div>
      </template>
      <div class="engine-pair">
        <AnalogDial
          :value="reading(mission.grid.battery)"
          :min="0"
          :max="mission.balance.batteryCapacity"
          :label="translate('engine.charge')"
          unit="kWh"
          :danger-below="mission.balance.batteryWarning"
        />
        <AnalogDial
          :value="reading(mission.grid.load)"
          :min="0"
          :max="Math.ceil(mission.balance.breakerLoadLimit / 4) * 4 + 4"
          :label="translate('engine.load')"
          unit="kW"
          :danger-above="mission.balance.breakerLoadLimit"
          :divisions="4"
        />
      </div>
    </StationPanel>
  </div>
</template>

<style scoped>
.engine-room {
  grid-template-areas:
    'hazards hazards'
    'reactor steam'
    'battery fuel';
  grid-template-columns: repeat(2, minmax(20rem, 1fr));
}

.engine-reactor {
  grid-area: reactor;
}

.engine-steam {
  grid-area: steam;
}

.engine-battery {
  grid-area: battery;
}

.engine-fuel {
  grid-area: fuel;
}

.engine-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 12rem));
  align-items: center;
  justify-content: center;
  gap: 1.25rem;
}

.engine-valve {
  width: 100%;
}

/* The fuel gauge alone, as large as each of its neighbours' gauges */
.engine-fuel .engine-pair {
  grid-template-columns: minmax(0, 12rem);
}

/* The reactor's valve and dial, its Running and Shut down lamps one over the other right of the dial */
.engine-reactor-pair {
  grid-template-columns: repeat(2, minmax(0, 12rem)) auto;
}

/* The lamps level with the dial's face: a bottom margin as tall as the name plate under the face, and the gap above it;
   both dark while the reactor is stopped */
.engine-lamps {
  display: grid;
  gap: 0.5rem;
  margin-bottom: calc(0.375rem + 0.8125rem * 1.25 + 0.1875rem + 2px);
  --lamp-size: 1.25rem;
}

/* Narrow screens: two panels a row, each control over its gauge */
@media (max-width: 64rem) {
  .engine-room {
    grid-template-areas:
      'hazards hazards'
      'reactor steam'
      'battery fuel';
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .engine-pair,
  .engine-fuel .engine-pair {
    grid-template-columns: minmax(0, 10rem);
    gap: 0.5rem;
  }

  /* The valve over the dial, the lamps right of the dial */
  .engine-reactor-pair {
    grid-template-columns: minmax(0, 10rem) auto;
    grid-template-areas:
      'valve .'
      'power lamps';
  }

  .engine-reactor-pair .engine-valve {
    grid-area: valve;
  }

  .engine-power {
    grid-area: power;
  }

  .engine-lamps {
    grid-area: lamps;
  }
}

/* The battery breaker's access plate, unscrewed and held over the Battery panel */
.engine-breaker {
  display: grid;
  gap: 0.5rem;
  padding: 0.625rem 0.75rem 0.75rem;
  border: 0.125rem solid var(--color-alarm);
  border-radius: 0.375rem;
  background: var(--color-plate);
  box-shadow: 0 0.375rem 1.25rem var(--color-shadow);
}

/* The breaker's name, engraved on the access plate */
.engine-breaker-plate {
  justify-self: start;
}

/* Phones and small tablets: half the width leaves the battery breaker's wires too small to touch, so the bottom
   row stacks while the battery is disconnected */
@media (max-width: 40rem) {
  .engine-room.is-disconnected {
    grid-template-areas:
      'hazards hazards'
      'reactor steam'
      'battery battery'
      'fuel fuel';
  }
}

/* Phones: smaller gauges keep the room on one screen; the valves stay big enough to turn,
   and the battery's two gauges sit side by side */
@media (max-width: 30rem) {
  .engine-pair,
  .engine-fuel .engine-pair {
    grid-template-columns: minmax(0, 6.75rem);
  }

  /* Too narrow for the lamps beside the dial: they go under it, still one over the other */
  .engine-reactor-pair {
    grid-template-columns: minmax(0, 6.75rem);
    grid-template-areas:
      'valve'
      'power'
      'lamps';
  }

  .engine-lamps {
    margin-bottom: 0;
  }

  .engine-battery .engine-pair {
    grid-template-columns: repeat(2, minmax(0, 4.5rem));
    align-items: start;
    gap: 0.375rem;
  }
}
</style>
