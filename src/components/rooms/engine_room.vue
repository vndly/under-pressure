<!-- The engine room: the reactor's power valve (a crank wheel), the steam vent (a brass handwheel), the fuel gauge, and the battery and load gauges, each panel's gauges on a breaker of its own -->
<script setup lang="ts">
import {computed} from 'vue'
import AnalogDial from '@/components/controls/analog_dial.vue'
import CrankWheel from '@/components/controls/crank_wheel.vue'
import IndicatorLamp from '@/components/controls/indicator_lamp.vue'
import ValveWheel from '@/components/controls/valve_wheel.vue'
import CrewPin from '@/components/crew/crew_pin.vue'
import {useCrewmates} from '@/components/crew/crewmates'
import RoomHazards from '@/components/rooms/room_hazards.vue'
import SystemPanel from '@/components/rooms/system_panel.vue'
import type {SystemId} from '@/game/catalog'
import type {Mission} from '@/game/mission'

const props = defineProps<{
  mission: Mission // the mission aboard
}>()

const {
  toucher,
} = useCrewmates(() => props.mission) // whose hand last worked each lever, wheel and switch, shown on it a moment

/** Whether the reactor gauges have power, to light the reactor's lamps */
const gaugesLive = computed(() => props.mission.isPowered('reactorGauges'))

/** Whether a breaker of the reactor or steam panel is tripped, so phones give that row's wires the full width */
const topPairTripped = computed(() => !props.mission.breakers.isOn('reactorGauges') || !props.mission.breakers.isOn('steamGauges'))

/** Whether a breaker of the battery or fuel panel is tripped, so phones give that row's wires the full width */
const bottomPairTripped = computed(() => !props.mission.breakers.isOn('batteryGauges') || !props.mission.breakers.isOn('fuelGauges'))

/**
 * A gauge reading, or zero while its panel's gauges have no power.
 * @param system The breaker the gauge is wired to.
 * @param value The real reading.
 */
function reading(system: SystemId, value: number): number {
  return props.mission.isPowered(system) ? value : 0
}
</script>

<template>
  <div
    class="room engine-room"
    :class="{
      'has-tripped-top-pair': topPairTripped,
      'has-tripped-bottom-pair': bottomPairTripped,
    }"
  >
    <RoomHazards :mission="mission" room="engine" class="room-hazards-area" />
    <SystemPanel
      :mission="mission"
      system="reactorGauges"
      title="Reactor"
      class="engine-reactor"
      :dark="!mission.isPowered('reactorGauges')"
      hand-controls
    >
      <div class="engine-pair engine-reactor-pair">
        <div class="engine-valve crew-pin-host">
          <CrankWheel label="Power valve" @turn="mission.turnPowerValve($event)" />
          <CrewPin :crewmate="toucher('powerValve')" />
        </div>
        <AnalogDial
          class="engine-power"
          :value="reading('reactorGauges', mission.reactor.power * 100)"
          :min="0"
          :max="100"
          label="Power"
          unit="%"
        />
        <div class="engine-lamps">
          <IndicatorLamp
            class="engine-lamp"
            :state="gaugesLive && mission.reactor.running ? 'on' : 'off'"
            color="green"
            label="Running"
          />
          <IndicatorLamp
            class="engine-lamp"
            :state="gaugesLive && mission.reactor.shutdownSeconds > 0 ? 'blink' : 'off'"
            color="red"
            label="Shut down"
          />
        </div>
      </div>
    </SystemPanel>
    <SystemPanel
      :mission="mission"
      system="steamGauges"
      title="Steam"
      class="engine-steam"
      :dark="!mission.isPowered('steamGauges')"
      hand-controls
    >
      <div class="engine-pair">
        <div class="engine-valve crew-pin-host">
          <ValveWheel label="Vent valve" @turn="mission.turnVentValve($event)" />
          <CrewPin :crewmate="toucher('ventValve')" />
        </div>
        <AnalogDial
          :value="reading('steamGauges', mission.reactor.pressure)"
          :min="0"
          :max="mission.balance.pressureLimit"
          label="Steam pressure"
          unit="bar"
          :danger-above="mission.balance.pressureWarning"
        />
      </div>
    </SystemPanel>
    <SystemPanel
      :mission="mission"
      system="fuelGauges"
      title="Fuel"
      class="engine-fuel"
      :dark="!mission.isPowered('fuelGauges')"
    >
      <div class="engine-pair">
        <AnalogDial
          :value="reading('fuelGauges', mission.reactor.fuel * mission.tonnesPerFuel)"
          :min="0"
          :max="mission.balance.fuelCapacity * mission.tonnesPerFuel"
          label="Fuel"
          unit="t"
          :danger-below="mission.balance.fuelWarning * mission.tonnesPerFuel"
        />
      </div>
    </SystemPanel>
    <SystemPanel
      :mission="mission"
      system="batteryGauges"
      title="Battery"
      class="engine-battery"
      :dark="!mission.isPowered('batteryGauges')"
    >
      <div class="engine-pair">
        <AnalogDial
          :value="reading('batteryGauges', mission.grid.battery)"
          :min="0"
          :max="mission.balance.batteryCapacity"
          label="Charge"
          unit="kWh"
          :danger-below="mission.balance.batteryWarning"
        />
        <AnalogDial
          :value="reading('batteryGauges', mission.grid.load)"
          :min="0"
          :max="Math.ceil(mission.balance.breakerLoadLimit / 4) * 4 + 4"
          label="Load"
          unit="kW"
          :danger-above="mission.balance.breakerLoadLimit"
          :divisions="4"
        />
      </div>
    </SystemPanel>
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

/* Phones and small tablets: half the width leaves a tripped breaker's wires too small to touch, so a row
   stacks while one of its two breakers is out */
@media (max-width: 40rem) {
  .engine-room.has-tripped-top-pair {
    grid-template-areas:
      'hazards hazards'
      'reactor reactor'
      'steam steam'
      'battery fuel';
  }

  .engine-room.has-tripped-bottom-pair {
    grid-template-areas:
      'hazards hazards'
      'reactor steam'
      'battery battery'
      'fuel fuel';
  }

  .engine-room.has-tripped-top-pair.has-tripped-bottom-pair {
    grid-template-areas:
      'hazards hazards'
      'reactor reactor'
      'steam steam'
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
