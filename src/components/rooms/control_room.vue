<!-- The control room, blind but for its sonar: the scope, with its ping button, Auto switch and range switch, beside the
     alarm panel with a lamp for each alarm, the status panel with every gauge across the room, and the navigator's paper
     chart across its foot -->
<script setup lang="ts">
import {computed} from 'vue'
import AnalogDial from '@/components/controls/analog_dial.vue'
import IndicatorLamp from '@/components/controls/indicator_lamp.vue'
import PingButton from '@/components/controls/ping_button.vue'
import RangeSwitch from '@/components/controls/range_switch.vue'
import ToggleSwitch from '@/components/controls/toggle_switch.vue'
import CrewPin from '@/components/crew/crew_pin.vue'
import {useCrewmates} from '@/components/crew/crewmates'
import PaperChart from '@/components/displays/paper_chart.vue'
import SonarScope from '@/components/displays/sonar_scope.vue'
import RoomHazards from '@/components/rooms/room_hazards.vue'
import StationPanel from '@/components/rooms/station_panel.vue'
import {SONAR_SCOPE_RANGES} from '@/game/balance'
import type {EmergencyKind, EmergencySeverity, Mission} from '@/game/mission'
import {translate, type MessageKey} from '@/language/translate'

const props = defineProps<{
  mission: Mission // the mission aboard
}>()

const {
  toucher,
} = useCrewmates(() => props.mission) // whose hand last worked each telegraph, wheel and switch, shown on it a moment

/** Whether the status panel has power */
const panelLive = computed(() => props.mission.powered)

/** Whether the alarm panel has power */
const alarmsLive = computed(() => props.mission.powered)

/** The alarm lamps, in the order they sit on the panel */
const ALARMS: {kind: EmergencyKind,
  label: MessageKey}[] = [
  {
    kind: 'fire',
    label: 'control.alarm.fire',
  },
  {
    kind: 'leak',
    label: 'control.alarm.leak',
  },
  {
    kind: 'flooding',
    label: 'control.alarm.flooding',
  },
  {
    kind: 'depth',
    label: 'control.alarm.depth',
  },
  {
    kind: 'shutdown',
    label: 'control.alarm.shutdown',
  },
  {
    kind: 'pressure',
    label: 'control.alarm.pressure',
  },
  {
    kind: 'battery',
    label: 'control.alarm.battery',
  },
  {
    kind: 'fuel',
    label: 'control.alarm.fuel',
  },
  {
    kind: 'oxygen',
    label: 'control.alarm.oxygen',
  },
  {
    kind: 'hydraulics',
    label: 'control.alarm.hydraulics',
  },
]

/** The worst severity now sounding for each kind of emergency, while the alarm panel has power */
const worstByKind = computed(() => {
  const worst = new Map<EmergencyKind, EmergencySeverity>()
  for (const emergency of alarmsLive.value ? props.mission.emergencies : []) {
    if (worst.get(emergency.kind) !== 'critical') {
      worst.set(emergency.kind, emergency.severity)
    }
  }
  return worst
})

/**
 * How an alarm lamp shows: dark without power, green when all is well, steady amber for a warning
 * and flashing red when something is broken.
 * @param kind The kind of emergency the lamp watches.
 */
function alarmLamp(kind: EmergencyKind) {
  if (!alarmsLive.value) {
    return {
      state: 'off',
      color: 'green',
      reading: translate('control.reading.off'),
    } as const
  }
  switch (worstByKind.value.get(kind)) {
    case 'critical':
      return {
        state: 'blink',
        color: 'red',
        reading: translate('control.reading.alarm'),
      } as const
    case 'warning':
      return {
        state: 'on',
        color: 'amber',
        reading: translate('control.reading.warning'),
      } as const
    default:
      return {
        state: 'on',
        color: 'green',
        reading: translate('control.reading.clear'),
      } as const
  }
}

/** The status gauges: what they read and where their red zone starts */
const gauges = computed(() => {
  const mission = props.mission
  const balance = mission.balance
  return [
    {
      label: translate('control.gauge.hull'),
      value: mission.hull.strength,
      max: 100,
      dangerBelow: balance.hullWarning,
      unit: '%',
    },
    {
      label: translate('control.gauge.fuel'),
      value: mission.reactor.fuel * mission.tonnesPerFuel,
      max: balance.fuelCapacity * mission.tonnesPerFuel,
      dangerBelow: balance.fuelWarning * mission.tonnesPerFuel,
      unit: 't',
    },
    {
      label: translate('control.gauge.steam'),
      value: mission.reactor.pressure,
      max: balance.pressureLimit,
      dangerAbove: balance.pressureWarning,
      unit: 'bar',
    },
    {
      label: translate('control.gauge.battery'),
      value: mission.grid.battery,
      max: balance.batteryCapacity,
      dangerBelow: balance.batteryWarning,
      unit: 'kWh',
    },
    {
      label: translate('control.gauge.oxygen'),
      value: mission.oxygen.level,
      max: balance.oxygenCapacity,
      dangerBelow: balance.oxygenWarning,
      unit: 'm³',
    },
    {
      label: translate('control.gauge.hydraulics'),
      value: mission.hydraulics.pressure,
      max: balance.hydraulicsCapacity,
      dangerBelow: balance.hydraulicsSlowBelow,
      unit: 'bar',
    },
    {
      label: translate('control.gauge.flooding'),
      value: mission.hull.waterMass,
      max: balance.waterMassAtFull,
      dangerAbove: balance.floodWarning / 100 * balance.waterMassAtFull,
      unit: 't',
    },
    {
      label: translate('control.gauge.cargo'),
      value: mission.cargo.mass,
      max: balance.cargoCapacity,
      dangerAbove: balance.cargoCapacity * (1 - balance.cargoWarningShare),
      unit: 't',
    },
  ]
})

/** Whether the battery holds too little for a ping, though it isn't flat */
const lowCharge = computed(() => props.mission.grid.live && props.mission.grid.battery < props.mission.balance.sonarPingEnergy)

/** Whether a ping can go out now */
const canPing = computed(() => props.mission.powered && props.mission.sonar.ready && !lowCharge.value)

/** The wait the ping button's lamps count through: none while no ping could follow it, so the lamps stay dark without power or charge */
const pingWait = computed(() => props.mission.powered && !lowCharge.value ? props.mission.sonar.cooldown : 0)

/** Whether the Auto lamp is lit: while the switch is up and the sonar has power */
const autoLit = computed(() => props.mission.sonar.auto && props.mission.powered)

/**
 * Sends a ping.
 */
function ping(): void {
  props.mission.ping()
}

/**
 * Throws the Auto switch the other way.
 */
function toggleAuto(): void {
  props.mission.setSonarAuto(!props.mission.sonar.auto)
}

/**
 * Turns the range switch, setting how far round the boat the scope shows.
 * @param range Metres from the boat to the scope's rim: one of the switch's stops.
 */
function turnRange(range: number): void {
  props.mission.setSonarScope(range)
}
</script>

<template>
  <div class="room control-room">
    <RoomHazards :mission="mission" room="control" class="room-hazards-area" />
    <StationPanel
      :title="translate('control.sonar')"
      class="control-sonar"
      :dark="!mission.powered"
    >
      <div class="control-sonar-layout">
        <div class="control-scope">
          <SonarScope :mission="mission" />
        </div>
        <div class="control-ping">
          <div class="crew-pin-host">
            <PingButton
              :ready="canPing"
              :cooldown="pingWait"
              :cooldown-seconds="mission.balance.sonarCooldown"
              @press="ping"
            />
            <CrewPin :crewmate="toucher('ping')" />
          </div>
          <div class="control-switches">
            <div class="control-auto">
              <IndicatorLamp
                :state="autoLit ? 'on' : 'off'"
                color="green"
                :label="translate('control.auto')"
                bare
                class="control-auto-lamp"
              />
              <div class="crew-pin-host">
                <ToggleSwitch :on="mission.sonar.auto" :label="translate('control.auto')" @toggle="toggleAuto" />
                <CrewPin :crewmate="toucher('sonarAuto')" />
              </div>
            </div>
            <div class="crew-pin-host control-range">
              <RangeSwitch
                :model-value="mission.sonar.scopeRange"
                :stops="SONAR_SCOPE_RANGES"
                :label="translate('control.range')"
                :unit="translate('control.metres')"
                unit-mark="m"
                @update:model-value="turnRange"
              />
              <CrewPin :crewmate="toucher('sonarScope')" />
            </div>
          </div>
        </div>
      </div>
    </StationPanel>
    <StationPanel
      :title="translate('control.indicators')"
      class="control-status"
      :dark="!panelLive"
    >
      <div class="control-gauges">
        <AnalogDial
          v-for="gauge in gauges"
          :key="gauge.label"
          :value="panelLive ? gauge.value : 0"
          :min="0"
          :max="gauge.max"
          :label="gauge.label"
          :unit="gauge.unit"
          :danger-below="gauge.dangerBelow"
          :danger-above="gauge.dangerAbove"
          :divisions="4"
        />
      </div>
    </StationPanel>
    <StationPanel
      :title="translate('control.alarms')"
      class="control-alarm-panel"
      :dark="!alarmsLive"
    >
      <ul class="control-alarms" :aria-label="translate('control.alarms')">
        <li v-for="alarm in ALARMS" :key="alarm.kind">
          <IndicatorLamp v-bind="alarmLamp(alarm.kind)" :label="translate(alarm.label)" />
        </li>
      </ul>
    </StationPanel>
    <StationPanel :title="translate('control.chart')" class="control-chart crew-pin-host">
      <PaperChart :map="mission.map" :depth-limit="mission.balance.depthLimit" :mark="mission.chartMark" @move-mark="mission.moveChartMark($event)" />
      <CrewPin :crewmate="toucher('chartMark')" />
    </StationPanel>
  </div>
</template>

<style scoped>
/* The sonar beside the alarms, the gauges across the room, the chart across its foot */
.control-room {
  grid-template-areas:
    'hazards hazards'
    'sonar alarms'
    'status status'
    'chart chart';
  grid-template-columns: minmax(0, 1fr) 15rem;
}

.control-chart {
  grid-area: chart;
}

.control-sonar {
  grid-area: sonar;
}

/* The status panel's width decides how its gauges are laid out */
.control-status {
  grid-area: status;
  container-type: inline-size;
}

.control-alarm-panel {
  grid-area: alarms;
}

.control-scope {
  padding: 0.625rem;
  border-radius: 50%;
  background: var(--color-panel-shadow);
  box-shadow: inset 0 0.125rem 0.375rem var(--color-shadow), 0 1px 0 var(--color-panel-highlight);
}

/* The ping button with the Auto switch and the range switch under it */
.control-ping {
  display: grid;
  justify-items: center;
  gap: 1rem;
  --lamp-size: 1.25rem;
}

.control-switches {
  display: grid;
  justify-items: center;
  gap: 1rem;
}

/* The switch centred under the button, its lamp just left of its name plate and level with it */
.control-auto {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: end;
  gap: 0.5rem;
}

.control-auto-lamp {
  justify-self: end;
  margin-bottom: calc((0.8125rem * 1.25 + 0.1875rem + 2px - var(--lamp-size)) / 2);
}

/* The gauges set in from the panel's edges, its name plate left where every panel has it */
.control-gauges {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 9.5rem));
  justify-content: space-between;
  padding-inline: 1.25rem;
  gap: 0.5rem 0.75rem;
}

/* A status panel too narrow for eight gauges with whole name plates sets them in two rows of four */
@container (max-width: 60rem) {
  .control-gauges {
    grid-template-columns: repeat(4, minmax(0, 9.5rem));
  }
}

/* The alarm lamps, each with its name plate, in one column down the panel */
.control-alarms {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.75rem 0.625rem;
  --lamp-size: 1.375rem;
}

/* The big scope, the ping button and the Auto switch under it to its right */
.control-sonar-layout {
  --ping-size: 6.5rem;
  display: grid;
  grid-template-columns: minmax(0, 28rem) auto;
  align-items: center;
  justify-content: space-evenly;
  gap: 1.5rem;
}

/* Narrow screens: the sonar, the alarms, the gauges, then the chart */
@media (max-width: 64rem) {
  .control-room {
    grid-template-areas:
      'hazards'
      'sonar'
      'alarms'
      'status'
      'chart';
    grid-template-columns: minmax(0, 1fr);
  }

  .control-gauges {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    padding-inline: 0;
  }

  .control-alarms {
    grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr));
  }
}

/* Phones: the scope fills the width; under it the ping button, and beside it the Auto switch and the range switch */
@media (max-width: 30rem) {
  .control-sonar-layout {
    --ping-size: 5.5rem;
    --range-switch-size: 6.25rem;
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
  }

  .control-ping {
    grid-template-columns: auto auto;
    align-items: center;
    gap: 0.75rem;
  }

  .control-switches {
    grid-auto-flow: column;
    align-items: end;
    gap: 0.75rem;
  }

  .control-gauges {
    gap: 0.25rem 0.5rem;
  }
}
</style>
