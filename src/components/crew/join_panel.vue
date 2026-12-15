<!-- Joining a friend's crew from the home screen: a crew code typed in, which joins on its last character (Join tries
     a whole code again), or a Join on one of the open crews. Watching the open crews signs the visitor in to the crews'
     database. -->
<script setup lang="ts">
import {computed, inject, onBeforeUnmount, onMounted, ref, shallowRef} from 'vue'
import {useRouter} from 'vue-router'
import CodeField from '@/components/crew/code_field.vue'
import {vWorn} from '@/components/rooms/part_paint'
import {DEFAULT_MAP, isMapId, MAP_LAYOUTS} from '@/game/map_catalog'
import {translate} from '@/language/translate'
import {CREW_CODE_LENGTH, isCrewCode} from '@/net/crew_codes'
import type {Unsubscribe} from '@/net/crew_database'
import {CREW_DATABASE} from '@/net/crew_database_key'
import {CrewLobby, type CrewMatch, type CrewMessage, type JoinRefusal} from '@/net/crew_lobby'

const props = withDefaults(defineProps<{
  message?: CrewMessage | null // why the player is back on the home screen, such as a crew that turned them down
}>(), {
  message: null,
})

const router = useRouter()
const openCrewDatabase = inject(CREW_DATABASE, null) // connects to the crews' database
const code = ref('') // the code typed in
const error = ref<CrewMessage | null>(props.message) // why the last join didn't go through, or why the player is back
const checking = ref(false) // whether a typed code is being looked up
const openCrews = shallowRef<CrewMatch[]>([]) // the crews still gathering, newest first
let connecting: Promise<CrewLobby> | null = null // the connection to the crews' database, once asked for
let stopWatching: Unsubscribe | null = null // stops watching the open crews
let gone = false // whether the panel has gone

/**
 * The lobby on the crews' database, connecting on the first call, and again on the next after a connection that
 * failed; the first connection that works starts watching the open crews.
 */
function connect(): Promise<CrewLobby> {
  connecting ??= (async () => {
    if (openCrewDatabase === null) {
      throw new Error('No crews\' database was provided')
    }
    const lobby = new CrewLobby(await openCrewDatabase())
    if (!gone && stopWatching === null) {
      stopWatching = lobby.watchOpen((matches) => {
        openCrews.value = matches
      })
    }
    return lobby
  })().catch((error: unknown) => {
    connecting = null
    throw error
  })
  return connecting
}

/**
 * Why a crew would turn this browser down, or null when it takes it: a seat it already holds always comes back.
 * @param match The crew, or null when there is none.
 * @param uid This browser's user id.
 */
function refusal(match: CrewMatch | null, uid: string): JoinRefusal | null {
  if (match === null) {
    return 'missing'
  }
  if (match.seats[uid] !== undefined) {
    return null
  }
  if (match.status !== 'lobby') {
    return 'started'
  }
  return Object.keys(match.seats).length >= match.crewSize ? 'full' : null
}

/** Whether the code typed is as long as a code, so Join can look it up */
const whole = computed(() => code.value.length === CREW_CODE_LENGTH)

/**
 * Looks the typed code up and goes to its crew, or says why not; a code not yet whole waits for its last character.
 */
async function joinByCode(): Promise<void> {
  if (checking.value || !whole.value) {
    return
  }
  const typed = code.value
  if (!isCrewCode(typed)) {
    error.value = 'missing'
    return
  }
  checking.value = true
  try {
    const lobby = await connect()
    const reason = refusal(await lobby.find(typed), lobby.uid)
    // The player went elsewhere, or changed the code, meanwhile: that stands, and the old code's answer is dropped
    if (gone || code.value !== typed) {
      return
    }
    if (reason !== null) {
      error.value = reason
      return
    }
    error.value = null
    await joinCrew(typed)
  } catch {
    if (code.value === typed) {
      error.value = 'unreachable'
    }
  } finally {
    checking.value = false
    // A code corrected while the last was looked up is looked up in its turn, once whole
    if (!gone && code.value !== typed) {
      void joinByCode()
    }
  }
}

/**
 * Goes to a crew's lobby, which takes the seat.
 * @param crewCode The crew's code.
 */
async function joinCrew(crewCode: string): Promise<void> {
  await router.push({
    name: 'crew',
    params: {
      code: crewCode,
    },
  })
}

/**
 * A crew as the open crews list names it.
 * @param match The crew.
 */
function crewName(match: CrewMatch): string {
  return translate('join.crewName', {
    host: match.hostName,
  })
}

/**
 * What the Join on a crew's row is read out as.
 * @param match The crew.
 */
function joinLabel(match: CrewMatch): string {
  return translate('join.joinCrew', {
    host: match.hostName,
  })
}

/**
 * How many of a crew's seats are taken, as assistive technology reads its lamps.
 * @param match The crew.
 */
function seatsTaken(match: CrewMatch): string {
  return translate('join.seatsTaken', {
    taken: Object.keys(match.seats).length,
    seats: match.crewSize,
  })
}

/**
 * The name of the map a crew sails.
 * @param match The crew.
 */
function mapName(match: CrewMatch): string {
  return MAP_LAYOUTS[isMapId(match.map) ? match.map : DEFAULT_MAP].name
}

/**
 * Forgets why the last join didn't go through once the code changes, and joins once its last character is typed.
 */
function onCodeChanged(): void {
  error.value = null
  void joinByCode()
}

// The list stays empty while the crews can't be reached; a join by code tries again
onMounted(() => {
  connect().catch(() => undefined)
})

onBeforeUnmount(() => {
  gone = true
  stopWatching?.()
})
</script>

<template>
  <section class="join-panel" aria-labelledby="join-panel-title">
    <h2 id="join-panel-title" class="join-panel-title">{{ translate('join.title') }}</h2>
    <form class="join-panel-code" novalidate @submit.prevent="joinByCode">
      <CodeField v-model="code" :label="translate('join.code')" @update:model-value="onCodeChanged" />
      <button v-worn type="submit" class="join-panel-join" :disabled="checking || !whole">{{ translate('join.join') }}</button>
      <p v-if="error !== null" class="join-panel-error" role="alert">{{ translate(`crewMessage.${error}`) }}</p>
    </form>
    <ul v-if="openCrews.length > 0" class="join-panel-crews" :aria-label="translate('join.openCrews')">
      <li v-for="match in openCrews" :key="match.code" class="join-panel-crew">
        <span class="join-panel-crew-names">
          <span class="join-panel-crew-name">{{ crewName(match) }}</span>
          <span class="join-panel-crew-map">{{ mapName(match) }}</span>
        </span>
        <span class="join-panel-pips" role="img" :aria-label="seatsTaken(match)">
          <span
            v-for="seat in match.crewSize"
            :key="seat"
            class="join-panel-pip"
            :class="{'is-taken': seat <= Object.keys(match.seats).length}"
          />
        </span>
        <button v-worn type="button" class="join-panel-join" :aria-label="joinLabel(match)" @click="joinCrew(match.code)">{{ translate('join.join') }}</button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
/* Framed like the chart card beside it */
.join-panel {
  display: grid;
  align-content: start;
  gap: 0.875rem;
  width: min(25rem, 100vw - 2rem);
  padding: 1.125rem;
  border: 0.125rem solid var(--color-brass-dark);
  border-radius: 0.5rem;
  background: var(--color-plate);
  box-shadow: 0 1rem 2.5rem var(--color-shadow);
}

.join-panel-title {
  margin: 0;
  color: var(--color-engraving);
  font-family: var(--font-display);
  font-size: 1.5rem;
  font-weight: 400;
  line-height: 1.1;
}

.join-panel-code {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.625rem;
}

.join-panel-join {
  min-height: 2.25rem;
  padding: 0.375rem 0.875rem;
  border: 0.125rem solid var(--color-brass);
  border-radius: 0.3rem;
  background: var(--color-bakelite);
  color: var(--color-engraving);
  font-family: var(--font-label);
  font-size: 0.9375rem;
  cursor: pointer;
}

.join-panel-join:hover:not(:disabled) {
  border-color: var(--color-lamp);
}

.join-panel-join:disabled {
  opacity: 0.6;
  cursor: default;
}

/* Amber, like a warning lamp: the crew turned the code down */
.join-panel-error {
  flex-basis: 100%;
  margin: 0;
  color: var(--color-lamp);
  font-family: var(--font-label);
  font-size: 0.9375rem;
}

/* One row per crew still gathering: whose and where, a lamp per seat, and Join */
.join-panel-crews {
  display: grid;
  gap: 0.375rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.join-panel-crew {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.625rem;
  padding: 0.375rem 0.375rem 0.375rem 0.625rem;
  border: 1px solid var(--color-panel-shadow);
  border-radius: 0.3rem;
  background: var(--color-plate);
}

.join-panel-crew-names {
  display: grid;
  min-width: 0;
}

.join-panel-crew-name {
  overflow: hidden;
  color: var(--color-engraving);
  font-family: var(--font-label);
  font-size: 0.9375rem;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.join-panel-crew-map {
  color: var(--color-panel-highlight);
  font-family: var(--font-label);
  font-size: 0.8125rem;
  line-height: 1.2;
}

.join-panel-pips {
  display: flex;
  gap: 0.1875rem;
}

/* A seat's lamp: dark while free, green once taken */
.join-panel-pip {
  width: 0.5625rem;
  height: 0.5625rem;
  border-radius: 50%;
  background: var(--color-lamp-off);
  box-shadow: 0 0 0 1px var(--color-panel-shadow);
}

.join-panel-pip.is-taken {
  background: var(--color-ok);
  box-shadow: 0 0 0 1px var(--color-panel-shadow), 0 0 0.3rem var(--color-ok);
}
</style>
