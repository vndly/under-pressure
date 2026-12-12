<!-- Dev server only: a maintenance clipboard docked to the right edge that sets off events and sets levels at once, and
     shows the boat's weight part by part, for testing -->
<script setup lang="ts">
import {computed, ref} from 'vue'
import {RESOURCE_NAMES, RESOURCES, ROOM_IN_SENTENCE, ROOM_NAMES, ROOMS_BOW_TO_STERN, SYSTEM_NAMES, SYSTEM_ROOMS, SYSTEMS, type SystemId} from '@/game/catalog'
import type {LossCause, Mission} from '@/game/mission'

const props = defineProps<{
  mission: Mission // the mission to tamper with
}>()

const emit = defineEmits<{
  close: [] // the developer wants the drawer shut
}>()

/** A level the drawer shows and sets with a slider */
interface Level {
  id: string // tells the sliders apart
  label: string // what the slider is called
  unit: string // follows the value
  min: number // the slider's lowest value
  max: number // the slider's highest value
  read: () => number // the value now
  write: (value: number) => void // sets a new value
}

/** One line of the weight sheet */
interface WeightLine {
  id: string // tells the lines apart
  label: string // what the line weighs
  value: string // the tonnes, as printed
  sum: boolean // a total worked out from the lines above, ruled off from them
}

/** How the drawer names each way to lose */
const LOSS_CAUSES: Record<LossCause, string> = {
  oxygen: 'Air ran out',
  hull: 'Hull gave way',
  flooded: 'Flooded',
  stranded: 'Stranded',
}

const lossCause = ref<LossCause>('hull') // the cause "Lose now" ends the mission with

/**
 * Whether another system shares this one's name, as both rooms' Indicators panels do, so its chip needs its room.
 * @param system The system.
 */
function nameShared(system: SystemId): boolean {
  return SYSTEMS.some((other) => other !== system && SYSTEM_NAMES[other] === SYSTEM_NAMES[system])
}

/**
 * A breaker chip's text: the system's name, with its room when another system shares the name.
 * @param system The system.
 */
function chipText(system: SystemId): string {
  return nameShared(system) ? `${SYSTEM_NAMES[system]} (${ROOM_NAMES[SYSTEM_ROOMS[system]]})` : SYSTEM_NAMES[system]
}

/**
 * A breaker chip's accessible name, with the system's room when another system shares its name.
 * @param system The system.
 */
function chipLabel(system: SystemId): string {
  const room = nameShared(system) ? ` in ${ROOM_IN_SENTENCE[SYSTEM_ROOMS[system]]}` : ''
  return `Trip the ${SYSTEM_NAMES[system]} breaker${room}`
}

/** Every level the sliders set, read live from the mission */
const levels = computed<Level[]>(() => {
  const mission = props.mission
  const balance = mission.balance
  return [
    {
      id: 'depth',
      label: 'Depth',
      unit: ' m',
      min: Math.ceil(balance.surfaceClearance),
      max: Math.floor(mission.map.height),
      read: () => mission.body.depth,
      write: (value) => {
        // Depth is the boat's height on the map; stop it drifting off the new depth, which Level holds from now on
        mission.body.y = value
        mission.body.velocityY = 0
        mission.helm.heldDepth = value
      },
    },
    {
      id: 'battery',
      label: 'Battery',
      unit: ' kWh',
      min: 0,
      max: balance.batteryCapacity,
      read: () => mission.grid.battery,
      write: (value) => {
        mission.grid.battery = value
      },
    },
    {
      id: 'fuel',
      label: 'Fuel',
      unit: '',
      min: 0,
      max: balance.fuelCapacity,
      read: () => mission.reactor.fuel,
      write: (value) => {
        mission.reactor.fuel = value
      },
    },
    {
      id: 'steam',
      label: 'Steam pressure',
      unit: ' bar',
      min: 0,
      max: balance.pressureLimit,
      read: () => mission.reactor.pressure,
      write: (value) => {
        mission.reactor.pressure = value
      },
    },
    {
      id: 'oxygen',
      label: 'Oxygen',
      unit: ' m³',
      min: 0,
      max: balance.oxygenCapacity,
      read: () => mission.oxygen.level,
      write: (value) => {
        mission.oxygen.level = value
      },
    },
    {
      id: 'hydraulics',
      label: 'Hydraulics',
      unit: ' bar',
      min: 0,
      max: balance.hydraulicsCapacity,
      read: () => mission.hydraulics.pressure,
      write: (value) => {
        mission.hydraulics.pressure = value
      },
    },
    {
      id: 'water',
      label: 'Water here',
      unit: '',
      min: 0,
      max: 100,
      // The room the player stands in; nothing to set while they walk between rooms
      read: () => mission.here === null ? 0 : mission.hull.water[mission.here],
      write: (value) => {
        if (mission.here !== null) {
          mission.hull.water[mission.here] = value
        }
      },
    },
    {
      id: 'hull',
      label: 'Hull strength',
      unit: '%',
      min: 0,
      max: 100,
      read: () => mission.hull.strength,
      write: (value) => {
        mission.hull.strength = value
      },
    },
  ]
})

/** The boat's weight part by part, then against the water it displaces, read live from the mission */
const weightLines = computed<WeightLine[]>(() => {
  const weights = props.mission.weights
  return [
    {
      id: 'empty',
      label: 'Empty boat',
      value: tonnes(weights.emptyBoat),
      sum: false,
    },
    {
      id: 'ballast',
      label: 'Ballast',
      value: tonnesOf(weights.ballast, weights.ballastCapacity),
      sum: false,
    },
    {
      id: 'fuel',
      label: 'Fuel',
      value: tonnesOf(weights.fuel, weights.fuelAtFull),
      sum: false,
    },
    {
      id: 'cargo',
      label: 'Cargo',
      value: tonnesOf(weights.cargo, weights.cargoCapacity),
      sum: false,
    },
    {
      id: 'water',
      label: 'Flood water',
      value: tonnesOf(weights.water, weights.waterAtFull),
      sum: false,
    },
    {
      id: 'total',
      label: 'Total',
      value: tonnes(weights.total),
      sum: true,
    },
    {
      id: 'displacement',
      label: 'Displacement',
      value: tonnes(weights.displacement),
      sum: false,
    },
    {
      id: 'imbalance',
      label: 'Imbalance',
      value: imbalanceText(weights.imbalance),
      sum: false,
    },
  ]
})

/**
 * Prints tonnes to one decimal.
 * @param value The tonnes.
 */
function tonnes(value: number): string {
  return `${value.toFixed(1)} t`
}

/**
 * Prints a part's tonnes to one decimal against the most it can weigh.
 * @param value The tonnes.
 * @param most The most the part can weigh.
 */
function tonnesOf(value: number, most: number): string {
  return `${value.toFixed(1)} of ${most} t`
}

/**
 * Prints how far the boat's weight is from its displacement, to one decimal, and which way.
 * @param imbalance The total less the displacement: positive heavy, negative light.
 */
function imbalanceText(imbalance: number): string {
  const rounded = Math.round(imbalance * 10) / 10
  if (rounded === 0) {
    return '0.0 t neutral'
  }
  return `${Math.abs(rounded).toFixed(1)} t ${rounded > 0 ? 'heavy' : 'light'}`
}

/** Whether the mission is over, so it can't be ended again */
const over = computed(() => props.mission.outcome !== null)

/**
 * Sets a level from its slider.
 * @param level The level.
 * @param event The slider's input event.
 */
function setLevel(level: Level, event: Event): void {
  if (event.target instanceof HTMLInputElement) {
    level.write(Number(event.target.value))
  }
}

/**
 * Closes every tripped breaker, as if each had been rewired.
 */
function resetAllBreakers(): void {
  const breakers = props.mission.breakers
  for (const system of SYSTEMS) {
    breakers.reset(system)
  }
}

/**
 * Puts out every fire aboard.
 */
function putOutAllFires(): void {
  const fireWatch = props.mission.fireWatch
  for (const fire of [...fireWatch.fires]) {
    fireWatch.extinguish(fire.id, Infinity)
  }
}

/**
 * Seals every leak in the hull.
 */
function sealAllLeaks(): void {
  const hull = props.mission.hull
  for (const leak of [...hull.leaks]) {
    hull.weld(leak.id, Infinity)
  }
}

/**
 * Pumps every room dry.
 */
function pumpOutAllWater(): void {
  const water = props.mission.hull.water
  for (const room of ROOMS_BOW_TO_STERN) {
    water[room] = 0
  }
}

/**
 * Ends the mission docked, paid for the cargo aboard.
 */
function dockNow(): void {
  props.mission.end({
    kind: 'docked',
    money: props.mission.cargo.value,
  })
}

/**
 * Ends the mission lost, for the chosen cause.
 */
function loseNow(): void {
  props.mission.end({
    kind: 'lost',
    cause: lossCause.value,
  })
}
</script>

<template>
  <aside class="dev-panel" aria-labelledby="dev-panel-title">
    <div class="dev-panel-sheet">
      <header class="dev-panel-header">
        <h2 id="dev-panel-title" class="dev-panel-title">Dev tools</h2>
        <button type="button" class="dev-panel-button" aria-keyshortcuts="`" @click="emit('close')">Close</button>
      </header>

      <section class="dev-panel-section" aria-labelledby="dev-panel-breakers">
        <h3 id="dev-panel-breakers" class="dev-panel-heading">Breakers</h3>
        <div class="dev-panel-chips">
          <button
            v-for="system in SYSTEMS"
            :key="system"
            type="button"
            class="dev-panel-button"
            :class="{'is-tripped': !mission.breakers.isOn(system)}"
            :disabled="!mission.breakers.isOn(system)"
            :aria-label="chipLabel(system)"
            @click="mission.tripBreaker(system)"
          >
            {{ chipText(system) }}
          </button>
        </div>
        <div class="dev-panel-chips">
          <button type="button" class="dev-panel-button" :disabled="mission.breakers.tripped.length === 0" @click="resetAllBreakers">
            Reset all breakers
          </button>
        </div>
      </section>

      <section class="dev-panel-section" aria-labelledby="dev-panel-damage">
        <h3 id="dev-panel-damage" class="dev-panel-heading">Damage</h3>
        <ul class="dev-panel-rows">
          <li v-for="room in ROOMS_BOW_TO_STERN" :key="room" class="dev-panel-row is-damage">
            <span class="dev-panel-name">{{ ROOM_NAMES[room] }}</span>
            <button type="button" class="dev-panel-button" :aria-label="`Start a fire in ${ROOM_IN_SENTENCE[room]}`" @click="mission.startFire(room)">
              Fire
            </button>
            <button type="button" class="dev-panel-button" :aria-label="`Open a leak in ${ROOM_IN_SENTENCE[room]}`" @click="mission.openLeak(room)">
              Leak
            </button>
            <button
              type="button"
              class="dev-panel-button is-danger"
              :aria-label="`Set off a mine against ${ROOM_IN_SENTENCE[room]}`"
              @click="mission.mineBlast(room)"
            >
              Mine hit
            </button>
          </li>
        </ul>
        <div class="dev-panel-chips">
          <button type="button" class="dev-panel-button" :disabled="mission.fireWatch.fires.length === 0" @click="putOutAllFires">
            Put out all fires
          </button>
          <button type="button" class="dev-panel-button" :disabled="mission.hull.leaks.length === 0" @click="sealAllLeaks">
            Seal all leaks
          </button>
          <button type="button" class="dev-panel-button" :disabled="mission.hull.flood === 0" @click="pumpOutAllWater">
            Pump out all water
          </button>
        </div>
      </section>

      <section class="dev-panel-section" aria-labelledby="dev-panel-levels">
        <h3 id="dev-panel-levels" class="dev-panel-heading">Levels</h3>
        <div v-for="level in levels" :key="level.id" class="dev-panel-row is-level">
          <label class="dev-panel-name" :for="`dev-level-${level.id}`">{{ level.label }}</label>
          <input
            :id="`dev-level-${level.id}`"
            class="dev-panel-slider"
            type="range"
            step="1"
            :min="level.min"
            :max="level.max"
            :value="level.read()"
            @input="setLevel(level, $event)"
          >
          <output class="dev-panel-value" :for="`dev-level-${level.id}`">{{ Math.round(level.read()) }}{{ level.unit }}</output>
        </div>
      </section>

      <section class="dev-panel-section" aria-labelledby="dev-panel-cargo">
        <h3 id="dev-panel-cargo" class="dev-panel-heading">Cargo</h3>
        <ul class="dev-panel-rows">
          <li v-for="resource in RESOURCES" :key="resource" class="dev-panel-row is-cargo">
            <span class="dev-panel-name">{{ RESOURCE_NAMES[resource] }}</span>
            <span class="dev-panel-value">{{ mission.cargo.units[resource] }}</span>
            <button type="button" class="dev-panel-button" :aria-label="`Load one unit of ${RESOURCE_NAMES[resource]}`" @click="mission.cargo.add(resource)">
              +1
            </button>
          </li>
        </ul>
      </section>

      <section class="dev-panel-section" aria-labelledby="dev-panel-weight">
        <h3 id="dev-panel-weight" class="dev-panel-heading">Weight</h3>
        <dl class="dev-panel-rows">
          <div
            v-for="line in weightLines"
            :key="line.id"
            class="dev-panel-row is-weight"
            :class="{'is-sum': line.sum}"
            :data-weight="line.id"
          >
            <dt class="dev-panel-name">{{ line.label }}</dt>
            <dd class="dev-panel-value">{{ line.value }}</dd>
          </div>
        </dl>
      </section>

      <section class="dev-panel-section" aria-labelledby="dev-panel-mission">
        <h3 id="dev-panel-mission" class="dev-panel-heading">Mission</h3>
        <div class="dev-panel-chips">
          <button type="button" class="dev-panel-button" :disabled="over" @click="dockNow">Dock now</button>
        </div>
        <div class="dev-panel-chips">
          <select v-model="lossCause" class="dev-panel-select" aria-label="Why the mission is lost" :disabled="over">
            <option v-for="(name, cause) in LOSS_CAUSES" :key="cause" :value="cause">{{ name }}</option>
          </select>
          <button type="button" class="dev-panel-button is-danger" :disabled="over" @click="loseNow">Lose now</button>
        </div>
      </section>
    </div>
  </aside>
</template>

<style scoped>
/* ==== The board ==== */

/* Docked to the right edge above the pause and end overlays, so it still works while they show */
.dev-panel {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 10;
  display: flex;
  flex-direction: column;
  width: 22rem;
  padding: 1.25rem 0.625rem 0.625rem;
  background: var(--color-panel);
  box-shadow: inset 0.125rem 0 0 var(--color-panel-highlight), -0.5rem 0 1.5rem var(--color-shadow);
  animation: dev-panel-open 0.18s ease-out;
}

/* The brass clip holding the sheet to the board */
.dev-panel::before {
  content: '';
  position: absolute;
  top: 0.5rem;
  left: 50%;
  z-index: 1;
  width: 6rem;
  height: 1.5rem;
  margin-left: -3rem;
  border: 0.125rem solid var(--color-brass-dark);
  border-radius: 0.375rem 0.375rem 0.25rem 0.25rem;
  background: linear-gradient(var(--color-brass), var(--color-brass-dark));
}

@keyframes dev-panel-open {
  from {
    transform: translateX(100%);
  }
}

/* The test sheet: cream paper, typed in the plate face, scrolling under the clip */
.dev-panel-sheet {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 1.5rem 0.875rem 1rem;
  border-radius: 0.25rem;
  background: var(--color-dial);
  color: var(--color-ink);
  font-family: var(--font-label);
  font-size: 0.875rem;
  line-height: 1.3;
}

/* Dark focus rings on the light paper */
.dev-panel :focus-visible {
  outline-color: var(--color-ink);
}

.dev-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.dev-panel-title {
  font-family: var(--font-display);
  font-size: 1.25rem;
  line-height: 1.2;
}

/* ==== Sections ==== */

.dev-panel-section {
  display: grid;
  gap: 0.375rem;
  margin-top: 1rem;
}

/* A ruled heading, as on a printed checklist */
.dev-panel-heading {
  padding-bottom: 0.125rem;
  border-bottom: 1px solid var(--color-ink);
  font-size: 0.9375rem;
  font-weight: normal;
  letter-spacing: 0.04em;
}

.dev-panel-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem;
}

.dev-panel-rows {
  display: grid;
  gap: 0.25rem;
}

.dev-panel-row {
  display: grid;
  align-items: center;
  gap: 0.375rem;
}

.dev-panel-row.is-damage {
  grid-template-columns: minmax(0, 1fr) auto auto auto;
}

.dev-panel-row.is-level {
  grid-template-columns: 6.5rem minmax(0, 1fr) 3rem;
}

.dev-panel-row.is-cargo {
  grid-template-columns: minmax(0, 1fr) 2rem auto;
}

.dev-panel-row.is-weight {
  grid-template-columns: minmax(0, 1fr) auto;
}

/* A total, ruled off from the parts above it as on a weight sheet */
.dev-panel-row.is-sum {
  padding-top: 0.25rem;
  border-top: 1px solid var(--color-ink);
}

.dev-panel-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dev-panel-value {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

/* ==== Controls ==== */

/* A small bakelite push button with a brass rim */
.dev-panel-button {
  padding: 0.25rem 0.5rem;
  border: 0.125rem solid var(--color-brass);
  border-radius: 0.25rem;
  background: var(--color-bakelite);
  color: var(--color-engraving);
  font-family: var(--font-label);
  font-size: 0.8125rem;
  line-height: 1.2;
  cursor: pointer;
}

.dev-panel-button:disabled {
  opacity: 0.45;
  cursor: default;
}

/* Rimmed in red: does damage or ends the mission */
.dev-panel-button.is-danger {
  border-color: var(--color-alarm);
}

/* A breaker already tripped: knocked out, nothing more to do */
.dev-panel-button.is-tripped:disabled {
  border-color: var(--color-alarm);
  border-style: dashed;
  background: transparent;
  color: var(--color-ink);
  opacity: 1;
}

.dev-panel-slider {
  width: 100%;
  margin: 0;
  accent-color: var(--color-brass);
}

.dev-panel-select {
  padding: 0.1875rem 0.375rem;
  border: 0.125rem solid var(--color-ink);
  border-radius: 0.25rem;
  background: transparent;
  color: var(--color-ink);
  font-family: var(--font-label);
  font-size: 0.8125rem;
}

/* Phones: the whole width, the game still behind it once closed */
@media (max-width: 40rem) {
  .dev-panel {
    width: 100%;
  }
}
</style>
