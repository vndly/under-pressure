<!-- The mining room, blind: the arm's Extract button and the lamps that say whether a deposit is within its reach, the fuel
     the hold's methane burns into, and the cargo hold with a gauge for each resource and a button that dumps it -->
<script setup lang="ts">
import {computed} from 'vue'
import AnalogDial from '@/components/controls/analog_dial.vue'
import HoldButton from '@/components/controls/hold_button.vue'
import IndicatorLamp from '@/components/controls/indicator_lamp.vue'
import {useCrewmates} from '@/components/crew/crewmates'
import RoomHazards from '@/components/rooms/room_hazards.vue'
import StationPanel from '@/components/rooms/station_panel.vue'
import {RESOURCES, type ResourceKind} from '@/game/catalog'
import type {HeldAction, Mission} from '@/game/mission'
import {translate} from '@/language/translate'

const props = defineProps<{
  mission: Mission // the mission aboard
}>()

const {
  holder,
} = useCrewmates(() => props.mission) // the crewmate holding each job, shown on its button

const BURN: HeldAction = {
  kind: 'burn',
}

/** A resource in the hold and the job of dumping it */
interface Stowage {
  resource: ResourceKind // the resource
  name: string // what it is called on screen
  dump: string // the name of the button that dumps it
  action: HeldAction // holding the dump button
}

/** The job of pulling the arm's target free, or null while nothing is within reach */
const extract = computed((): HeldAction | null => {
  const target = props.mission.armTarget
  return target === null
    ? null
    : {
      kind: 'extract',
      depositId: target.id,
    }
})

/** Whether the arm has power, to light its lamps */
const armLive = computed(() => props.mission.powered)

/** Every resource the hold carries, cheapest first, each with the job of dumping it */
const stowages: readonly Stowage[] = RESOURCES.map((resource): Stowage => ({
  resource: resource,
  name: translate(`resource.${resource}`),
  dump: translate(`mining.dump.${resource}`),
  action: {
    kind: 'dump',
    resource: resource,
  },
}))

/**
 * Starts pulling the arm's target free, while there is one.
 */
function startExtract(): void {
  if (extract.value !== null) {
    props.mission.hold(extract.value)
  }
}
</script>

<template>
  <div class="room mining-room">
    <RoomHazards :mission="mission" room="mining" class="room-hazards-area" />
    <StationPanel
      :title="translate('mining.arm')"
      class="mining-arm"
      :dark="!mission.powered"
    >
      <div class="mining-controls">
        <div class="mining-extract">
          <HoldButton
            :label="translate('mining.extract')"
            :disabled="extract === null || mission.blocker(extract) !== null"
            :lit="extract !== null && mission.isHolding(extract)"
            :held-by="extract === null ? null : holder(extract)"
            @hold-start="startExtract"
            @hold-end="mission.release()"
          />
        </div>
        <div class="mining-status">
          <IndicatorLamp :state="armLive && mission.steady ? 'on' : 'off'" color="green" :label="translate('mining.steady')" />
          <IndicatorLamp :state="armLive && extract !== null ? 'on' : 'off'" color="green" :label="translate('mining.inReach')" />
        </div>
      </div>
    </StationPanel>
    <StationPanel
      :title="translate('mining.fuel')"
      class="mining-fuel"
      :dark="!mission.powered"
    >
      <div class="mining-fuel-layout">
        <AnalogDial
          :value="mission.powered ? mission.reactor.fuel * mission.tonnesPerFuel : 0"
          :min="0"
          :max="mission.balance.fuelCapacity * mission.tonnesPerFuel"
          :label="translate('mining.fuel')"
          unit="t"
          :danger-below="mission.balance.fuelWarning * mission.tonnesPerFuel"
        />
        <HoldButton
          :label="translate('mining.burnMethane')"
          :disabled="mission.blocker(BURN) !== null"
          :lit="mission.isHolding(BURN)"
          :held-by="holder(BURN)"
          @hold-start="mission.hold(BURN)"
          @hold-end="mission.release()"
        />
      </div>
    </StationPanel>
    <StationPanel :title="translate('mining.cargoHold')" class="mining-cargo">
      <div class="mining-cargo-layout">
        <AnalogDial
          class="mining-load"
          :value="mission.cargo.mass"
          :min="0"
          :max="mission.balance.cargoCapacity"
          :label="translate('mining.load')"
          unit="t"
          :danger-above="mission.balance.cargoCapacity * (1 - mission.balance.cargoWarningShare)"
          :divisions="6"
        />
        <ul class="mining-stowages">
          <li v-for="stowage in stowages" :key="stowage.resource" class="mining-stowage">
            <AnalogDial
              class="mining-stowage-dial"
              :value="mission.cargo.massOf(stowage.resource)"
              :min="0"
              :max="mission.balance.cargoCapacity"
              :label="stowage.name"
              unit="t"
              :danger-above="mission.balance.cargoCapacity * (1 - mission.balance.cargoWarningShare)"
              :divisions="6"
            />
            <HoldButton
              :label="stowage.dump"
              :plate="translate('mining.dumpPlate')"
              :disabled="mission.blocker(stowage.action) !== null"
              :lit="mission.isHolding(stowage.action)"
              :held-by="holder(stowage.action)"
              @hold-start="mission.hold(stowage.action)"
              @hold-end="mission.release()"
            />
          </li>
        </ul>
      </div>
    </StationPanel>
  </div>
</template>

<style scoped>
.mining-room {
  grid-template-areas:
    'hazards hazards'
    'arm fuel'
    'cargo cargo';
  grid-template-columns: repeat(2, minmax(0, 1fr));
  max-width: 76rem;
}

.mining-arm {
  grid-area: arm;
}

.mining-fuel {
  grid-area: fuel;
}

.mining-cargo {
  grid-area: cargo;
}

/* The arm's and the fuel's controls sit in the middle of their panels, which the taller of the two sets the height of */
.mining-arm :deep(.station-panel-body),
.mining-fuel :deep(.station-panel-body) {
  display: grid;
  align-content: center;
}

/* The Extract button beside the arm's Steady and In reach lamps */
.mining-controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2.5rem;
}

.mining-extract {
  width: 7.5rem;
  --hold-button-size: 6rem;
}

/* The lamps level with the button's face: a bottom margin as tall as the name plate under the face, and the gap above it */
.mining-status {
  display: grid;
  gap: 0.5rem;
  margin-bottom: calc(0.375rem + 0.8125rem * 1.25 + 0.1875rem + 2px);
  --lamp-size: 1.25rem;
}

/* The fuel gauge beside the burn button, whose face is as big as Extract's */
.mining-fuel-layout {
  display: grid;
  grid-template-columns: minmax(0, 9rem) 7.5rem;
  align-items: center;
  justify-content: center;
  gap: 2rem;
  --hold-button-size: 6rem;
}

/* The load beside a gauge for each resource, each over the button that dumps it */
.mining-cargo-layout {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  justify-items: center;
  gap: 1.25rem 2.5rem;
}

.mining-load {
  width: 9rem;
}

/* All five gauges in a row; narrow screens wrap them, a shorter last row centred under the ones above */
.mining-stowages {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 1rem 0.75rem;
  width: 100%;
}

.mining-stowage {
  display: grid;
  flex: 0 0 calc((100% - 3rem) / 5);
  min-width: 0;
  justify-items: center;
  align-content: start;
  gap: 0.5rem;
  --hold-button-size: 3rem;
}

.mining-stowage-dial {
  width: 6.5rem;
}

/* Narrow screens: the arm, the fuel, then the hold, its load over its gauges, as many to a row as fit */
@media (max-width: 64rem) {
  /* The one centred column every room narrows to, which the wide screens' cap above would otherwise override */
  .mining-room {
    grid-template-areas:
      'hazards'
      'arm'
      'fuel'
      'cargo';
    grid-template-columns: minmax(0, 1fr);
    max-width: 40rem;
  }

  .mining-cargo-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .mining-stowage {
    flex-basis: 6.5rem;
  }
}

/* Phones: smaller gauges, three to a row */
@media (max-width: 30rem) {
  .mining-target {
    width: 6rem;
  }

  .mining-fuel-layout {
    grid-template-columns: minmax(0, 8rem) 6.5rem;
    gap: 1rem;
  }

  .mining-load {
    width: 8rem;
  }

  .mining-stowages {
    gap: 0.75rem 0.375rem;
  }

  .mining-stowage {
    flex-basis: calc((100% - 0.75rem) / 3);
  }

  .mining-stowage-dial {
    width: 5.5rem;
  }

  .mining-stowage {
    --hold-button-size: 2.75rem;
  }
}
</style>
