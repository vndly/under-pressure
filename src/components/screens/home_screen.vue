<!-- The first screen: the game's name, a card holding the chosen map's chart, the crew's size (keys beside a plate of
     sailors) with, for a crew, a gear at their right that opens its tweaks, and the button that starts its mission
     (or, for a crew, creates the crew), the panel that joins a friend's crew, and the settings. The chart, which
     prints the map's name, opens the map selector. -->
<script setup lang="ts">
import {computed, inject, nextTick, onBeforeUnmount, ref, useTemplateRef} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import JoinPanel from '@/components/crew/join_panel.vue'
import PaperChart from '@/components/displays/paper_chart.vue'
import MapSelector from '@/components/maps/map_selector.vue'
import {vWorn} from '@/components/rooms/part_paint'
import SettingsDialog from '@/components/settings/settings_dialog.vue'
import TweakDialog from '@/components/settings/tweak_dialog.vue'
import {resolveBalance} from '@/game/balance'
import {crewSizeFromQuery} from '@/game/crew_query'
import {catalogMap, type MapId} from '@/game/map_catalog'
import {translate} from '@/language/translate'
import {CREW_DATABASE} from '@/net/crew_database_key'
import {CrewLobby, isCrewMessage, type CrewMessage} from '@/net/crew_lobby'
import {chooseMap, chosenMap} from '@/settings/chosen_map'
import {crewTweaks} from '@/settings/crew_tweaks'
import {playerName} from '@/settings/player_name'

/** The crew sizes the card's keys offer: 1 plays alone, more create a crew */
const CREW_KEYS = [
  1,
  2,
  3,
  4,
] as const

/** The sailors drawn on the crew plate, the two behind first, each placed in the drawing's 40 by 20 box */
const SAILORS = [
  {
    x: 10.5,
    y: 2.4,
    scale: 0.86,
    behind: true,
  },
  {
    x: 29.5,
    y: 2.4,
    scale: 0.86,
    behind: true,
  },
  {
    x: 20,
    y: 0,
    scale: 1,
    behind: false,
  },
] as const

const route = useRoute()
const router = useRouter()
const openCrewDatabase = inject(CREW_DATABASE, null) // connects to the crews' database, to create a crew
const crewKey = ref<number>(1) // the crew size pressed on the card
const creating = ref(false) // whether a crew is being created
const createFailed = ref(false) // whether the last crew couldn't be created, as the crews couldn't be reached
let gone = false // whether the screen has gone, so a crew created meanwhile doesn't take the player away
// Why the player is back from a crew's address, such as a join turned down, for the Join panel to show
const crewMessage = takeCrewMessage()
const settingsOpen = ref(false) // whether the settings dialog is open
const selectorOpen = ref(false) // whether the map selector is open
const tweakOpen = ref(false) // whether the crew's tweaks are open
const settingsButton = useTemplateRef<HTMLButtonElement>('settingsButton')
const tweakButton = useTemplateRef<HTMLButtonElement>('tweakButton')
const mapButton = useTemplateRef<HTMLButtonElement>('mapButton')

/** The crew size to start with, carried over from ?crew= */
const crewSize = computed(() => crewSizeFromQuery(route.query.crew))

/** The depth limit the charts print, as the mission will hold the boat to it */
const depthLimit = computed(() => resolveBalance(crewSize.value).depthLimit)

/** The chosen map's seabed */
const map = computed(() => catalogMap(chosenMap.value))

/** What the chart's button is read out as: changing the map, and the one chosen */
const mapLabel = computed(() => translate('home.changeMap', {
  map: map.value.name,
}))

/** Where the start button goes: the chosen map's mission, keeping a bigger crew if one was asked for */
const playTarget = computed(() => ({
  name: 'play',
  query: {
    map: chosenMap.value,
    ...(crewSize.value > 1
      ? {
        crew: String(crewSize.value),
      }
      : {}),
  },
}))

/**
 * Why the player is back from a crew's address, read once from the page's history entry and taken off it, so going
 * back to the home screen or reloading it doesn't say it again; null when they aren't back from a crew, or when the
 * entry holds something else, such as the words an older version of the game left there.
 */
function takeCrewMessage(): CrewMessage | null {
  const state: unknown = window.history.state
  if (state === null || typeof state !== 'object' || !('crewMessage' in state)) {
    return null
  }
  const {
    crewMessage: message,
    ...rest
  } = state as Record<string, unknown>
  window.history.replaceState(rest, '')
  return isCrewMessage(message) ? message : null
}

/**
 * Creates a crew of the size pressed on the chosen map, with the player as its host and the tweaks they set, and goes
 * to its lobby.
 */
async function createCrew(): Promise<void> {
  if (creating.value) {
    return
  }
  creating.value = true
  createFailed.value = false
  try {
    if (openCrewDatabase === null) {
      throw new Error('No crews\' database was provided')
    }
    const lobby = new CrewLobby(await openCrewDatabase())
    const code = await lobby.create({
      name: playerName.value ?? '',
      map: chosenMap.value,
      crewSize: crewKey.value,
      tweaks: {
        ...crewTweaks.value,
      },
    })
    // The player went elsewhere meanwhile: that stands, and the crew, its host gone, is given up
    if (gone) {
      void lobby.leave(code).catch(() => undefined)
      return
    }
    await router.push({
      name: 'crew',
      params: {
        code: code,
      },
    })
  } catch {
    createFailed.value = true
  } finally {
    creating.value = false
  }
}

onBeforeUnmount(() => {
  gone = true
})

/**
 * Closes the settings, handing the keyboard back to the button that opened them.
 */
async function closeSettings(): Promise<void> {
  settingsOpen.value = false
  await nextTick()
  settingsButton.value?.focus()
}

/**
 * Closes the crew's tweaks, handing the keyboard back to the button that opened them.
 */
async function closeTweaks(): Promise<void> {
  tweakOpen.value = false
  await nextTick()
  tweakButton.value?.focus()
}

/**
 * Closes the map selector, handing the keyboard back to the card's map button.
 */
async function closeSelector(): Promise<void> {
  selectorOpen.value = false
  await nextTick()
  mapButton.value?.focus()
}

/**
 * Keeps the map picked in the selector, then closes it.
 * @param id The map picked.
 */
function pickMap(id: MapId): void {
  chooseMap(id)
  void closeSelector()
}
</script>

<template>
  <div class="home-screen photo-screen">
    <main class="home-main photo-screen-main" :inert="settingsOpen || selectorOpen || tweakOpen">
      <h1 class="screen-title">Under Pressure</h1>
      <div class="home-columns">
        <div class="home-card photo-card">
          <button
            ref="mapButton"
            type="button"
            class="home-map"
            :aria-label="mapLabel"
            aria-haspopup="dialog"
            @click="selectorOpen = true"
          >
            <PaperChart :map="map" :depth-limit="depthLimit" class="home-chart" aria-hidden="true" />
          </button>
          <div class="home-crew-row">
            <div class="home-crew" role="group" :aria-label="translate('home.crewSize')">
              <!-- Three sailors in their caps and striped collars, cut into the plate as its letters would be -->
              <span v-worn="'home-crew'" class="label-plate home-crew-plate" aria-hidden="true">
                <svg class="home-crew-sailors" viewBox="0 0 40 20">
                  <g
                    v-for="sailor in SAILORS"
                    :key="sailor.x"
                    :transform="`translate(${sailor.x} ${sailor.y}) scale(${sailor.scale})`"
                    :class="{'is-behind': sailor.behind}"
                  >
                    <path d="M-6.5 20 C-6.5 14 -4.5 11.8 0 11.8 C4.5 11.8 6.5 14 6.5 20 Z" />
                    <path class="home-crew-stripe" d="M-3.2 11.9 L0 16.4 L3.2 11.9" />
                    <path class="home-crew-stripe" d="M-1.8 11.9 L0 14.4 L1.8 11.9" />
                    <circle cx="0" cy="7.9" r="2.8" />
                    <path d="M-4.4 1.6 Q0 0.9 4.4 1.6 L3.4 5.1 Q0 5.6 -3.4 5.1 Z" />
                  </g>
                </svg>
              </span>
              <button
                v-for="size in CREW_KEYS"
                :key="size"
                v-worn
                type="button"
                class="home-crew-key"
                :aria-pressed="size === crewKey"
                @click="crewKey = size"
              >
                {{ size }}
              </button>
            </div>
            <!-- Kept in the row while playing alone, only unseen, so the keys don't move as a crew size is pressed -->
            <button
              ref="tweakButton"
              v-worn
              type="button"
              class="home-tweak"
              :class="{'is-unseen': crewKey === 1}"
              :aria-label="translate('tweak.title')"
              aria-haspopup="dialog"
              @click="tweakOpen = true"
            >
              <svg class="home-tweak-gear" viewBox="-12 -12 24 24" aria-hidden="true">
                <rect
                  v-for="tooth in 8"
                  :key="tooth"
                  x="-2.1"
                  y="-11.25"
                  width="4.2"
                  height="6"
                  rx="0.7"
                  :transform="`rotate(${tooth * 45})`"
                />
                <circle r="7.6" />
                <circle class="home-tweak-hole" r="3" />
              </svg>
            </button>
          </div>
          <RouterLink v-if="crewKey === 1" v-worn="'home-start'" class="home-start" :to="playTarget">{{ translate('home.startMission') }}</RouterLink>
          <button v-else v-worn="'home-start'" type="button" class="home-start" :disabled="creating" @click="createCrew">{{ translate('home.createCrew') }}</button>
          <p v-if="createFailed" class="home-create-error" role="alert">{{ translate('crewMessage.unreachable') }}</p>
        </div>
        <JoinPanel :message="crewMessage" />
      </div>
      <button ref="settingsButton" type="button" class="home-settings photo-button" @click="settingsOpen = true">{{ translate('home.settings') }}</button>
    </main>
    <SettingsDialog v-if="settingsOpen" @close="closeSettings" />
    <TweakDialog v-if="tweakOpen" @close="closeTweaks" />
    <MapSelector v-if="selectorOpen" :chosen="chosenMap" :depth-limit="depthLimit" @choose="pickMap" @close="closeSelector" />
  </div>
</template>

<style scoped>
/* ============================================
   Title and controls, over the photograph of the control room
   ============================================ */

.home-main {
  display: grid;
  place-content: safe center;
  justify-items: center;
  gap: 1.5rem;
  padding: 1rem;
}

/* The chart card and the Join a crew panel: side by side on a desktop, the panel below the card on a phone */
.home-columns {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: 1.5rem;
}

@media (max-width: 64rem) {
  .home-columns {
    flex-direction: column;
    align-items: center;
  }
}

/* The chosen map's chart, the crew's size and the start button, framed together in dark brass */
.home-card {
  margin-top: 0.25rem;
}

/* The chart, a button that opens the map selector */
.home-map {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}

.home-chart {
  width: 100%;
}

.home-map:hover .home-chart {
  filter: brightness(1.06);
}

/* The crew's size: a plate and a row of bakelite keys, the one pressed sunk and lit amber */
.home-crew {
  display: flex;
  align-items: center;
  gap: 0.375rem;
}

.home-crew-plate {
  display: inline-flex;
  margin-right: 0.25rem;
  padding: 0.25rem 0.375rem;
}

/* Engraved like the plate's letters, a rim of the plate's black between overlapping figures */
.home-crew-sailors {
  width: 3rem;
  height: 1.5rem;
  fill: currentColor;
  stroke: var(--color-plate);
  stroke-width: 0.9;
  stroke-linejoin: round;
  paint-order: stroke;
}

/* The two sailors behind, a little dimmer */
.home-crew-sailors .is-behind {
  opacity: 0.72;
}

.home-crew-stripe {
  fill: none;
  stroke-width: 0.7;
}

.home-crew-key {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border: 0.125rem solid var(--color-plate);
  border-radius: 0.3rem;
  background: var(--color-bakelite);
  box-shadow: inset 0 1px 0 var(--color-panel-highlight), 0 0.1875rem 0 var(--color-plate);
  color: var(--color-engraving);
  font-family: var(--font-label);
  font-size: 1.125rem;
  cursor: pointer;
}

.home-crew-key:hover {
  border-color: var(--color-brass-dark);
}

.home-crew-key[aria-pressed='true'] {
  border-color: var(--color-brass);
  box-shadow: inset 0 0.125rem 0.25rem var(--color-shadow);
  color: var(--color-lamp);
  transform: translateY(0.125rem);
}

/* The crew keys and, a little apart at their right, the gear that opens a crew's tweaks */
.home-crew-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

/* A round bakelite knob, unlike the square keys, a gear engraved in it */
.home-tweak {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
  border: 0.125rem solid var(--color-plate);
  border-radius: 50%;
  background: var(--color-bakelite);
  box-shadow: inset 0 1px 0 var(--color-panel-highlight), 0 0.1875rem 0 var(--color-plate);
  color: var(--color-engraving);
  cursor: pointer;
}

.home-tweak:hover {
  border-color: var(--color-brass-dark);
  color: var(--color-lamp);
}

.home-tweak:active {
  box-shadow: inset 0 0.125rem 0.25rem var(--color-shadow);
  transform: translateY(0.125rem);
}

/* Playing alone: no tweaks, but the gear keeps its place */
.home-tweak.is-unseen {
  visibility: hidden;
}

.home-tweak-gear {
  width: 1.5rem;
  height: 1.5rem;
  fill: currentColor;
}

.home-tweak-hole {
  fill: var(--color-bakelite);
}

/* Narrower screens: smaller keys and gear, so the row fits a 360 px phone's card */
@media (max-width: 64rem) {
  .home-crew-row {
    gap: 0.5rem;
  }

  .home-crew-key,
  .home-tweak {
    width: 2.375rem;
    height: 2.375rem;
  }
}

/* Amber, like a warning lamp: the crew couldn't be created */
.home-create-error {
  margin: -0.5rem 0 0;
  color: var(--color-lamp);
  font-family: var(--font-label);
  font-size: 0.9375rem;
}

/* A bakelite push button set in a brass bezel */
.home-start {
  padding: 0.5rem 2.25rem;
  border: 0.25rem solid var(--color-brass);
  border-radius: 2rem;
  background: var(--color-bakelite);
  box-shadow: 0 0.25rem 0 var(--color-brass-dark);
  color: var(--color-engraving);
  font-family: var(--font-label);
  font-size: 1.25rem;
  letter-spacing: 0.04em;
  cursor: pointer;
}

.home-start:disabled {
  opacity: 0.6;
  cursor: default;
}

.home-start:hover {
  border-color: var(--color-lamp);
}

.home-start:active {
  transform: translateY(0.125rem);
  box-shadow: 0 0.125rem 0 var(--color-brass-dark);
}

/* Set apart from the start button */
.home-settings {
  margin-top: 0.5rem;
}
</style>
