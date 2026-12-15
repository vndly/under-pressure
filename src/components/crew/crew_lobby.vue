<!-- A crew's lobby, over the home screen's photograph while every computer paints the rooms: while it joins, a sonar
     sweeping for the crew beside its code; then the map's chart, the crew's code to read out (a tap copies it), a lamp
     per seat (dark empty, flashing amber while that computer gets the boat
     ready, green once it is ready), a status line, and Leave; a signal sounds as a crewmate comes aboard, a seat gets
     ready and the crew sets off -->
<script setup lang="ts">
import {computed, inject, onBeforeUnmount, ref, watch} from 'vue'
import {SOUND_BOARD} from '@/audio/sound_board_key'
import IndicatorLamp from '@/components/controls/indicator_lamp.vue'
import CrewSearchScope from '@/components/crew/crew_search_scope.vue'
import PaperChart from '@/components/displays/paper_chart.vue'
import {vWorn} from '@/components/rooms/part_paint'
import {resolveBalance} from '@/game/balance'
import {catalogMap, DEFAULT_MAP, isMapId} from '@/game/map_catalog'
import {translate, type MessageKey} from '@/language/translate'
import type {CrewMatch} from '@/net/crew_lobby'

/** What a seat's lamp shows */
type SeatState = 'empty' | 'loading' | 'ready'

/** One seat as the lobby lists it */
interface SeatRow {
  member: number // the crew member it plays, by index
  name: string // who sits there, or Empty seat
  state: SeatState // empty, getting the boat ready, or ready
}

const props = defineProps<{
  code: string // the crew's code
  match: CrewMatch | null // the crew as the database holds it; null while joining
  uid: string // this browser's user id, to mark the player's own seat
}>()

const emit = defineEmits<{
  leave: [] // the player leaves the crew
}>()

// The lamp each seat's state lights, and what assistive technology reads of it
const LAMPS: Record<SeatState, {state: 'off' | 'on' | 'blink',
  color: 'amber' | 'green',
  reading: MessageKey}> = {
  empty: {
    state: 'off',
    color: 'amber',
    reading: 'lobby.lamp.empty',
  },
  loading: {
    state: 'blink',
    color: 'amber',
    reading: 'lobby.lamp.loading',
  },
  ready: {
    state: 'on',
    color: 'green',
    reading: 'lobby.lamp.ready',
  },
}

const COPIED_SHOWN = 1500 // milliseconds the status line says the code was copied

const sound = inject(SOUND_BOARD, null) // plays the crew's signals; none where no board is handed down
const copied = ref(false) // whether the status line says the code was just copied
let copiedTimer: ReturnType<typeof setTimeout> | undefined // takes the word that the code was copied off again

// One signal for each news of the crew, the most telling: the crew setting off, a crewmate coming aboard, a seat
// getting ready. Nothing for the crew as first found, nor for the player's own seat, taken again or not
watch(() => props.match, (match, previous) => {
  if (sound === null || match === null || previous === null || previous === undefined) {
    return
  }
  const seats = Object.entries(match.seats)
  if (previous.status === 'lobby' && match.status !== 'lobby') {
    sound.signal('start')
  } else if (seats.some(([uid]) => uid !== props.uid && previous.seats[uid] === undefined)) {
    sound.signal('aboard')
  } else if (seats.some(([
    uid,
    seat,
  ]) => seat.ready && previous.seats[uid]?.ready === false)) {
    sound.signal('ready')
  }
})

/** The crew's map's seabed */
const map = computed(() => catalogMap(props.match !== null && isMapId(props.match.map) ? props.match.map : DEFAULT_MAP))

/** The depth limit the chart prints, as the mission will hold the boat to it */
const depthLimit = computed(() => resolveBalance(props.match?.crewSize ?? 1).depthLimit)

/** Every seat of the crew, by crew member */
const seats = computed<SeatRow[]>(() => {
  const match = props.match
  if (match === null) {
    return []
  }
  const taken = Object.entries(match.seats)
  return Array.from({
    length: match.crewSize,
  }, (_, member) => {
    const seat = taken.find(([
      , candidate,
    ]) => candidate.member === member)
    if (seat === undefined) {
      return {
        member: member,
        name: translate('lobby.emptySeat'),
        state: 'empty',
      }
    }
    const [
      uid,
      held,
    ] = seat
    return {
      member: member,
      name: uid === props.uid
        ? translate('lobby.you', {
          name: held.name,
        })
        : held.name,
      state: held.ready ? 'ready' : 'loading',
    }
  })
})

/** What the lobby is read out as: the crew, by its code */
const dialogLabel = computed(() => translate('lobby.dialog', {
  code: props.code,
}))

/** What the code's button is read out as: copying the code */
const copyLabel = computed(() => translate('lobby.copyCode', {
  code: props.code,
}))

/** Whether the crew is setting off */
const starting = computed(() => props.match !== null && props.match.status !== 'lobby')

/** That the crew is being joined, sets off or is all aboard, or that the code was copied; empty while seats wait */
const status = computed(() => {
  const match = props.match
  if (match === null) {
    return translate(copied.value ? 'lobby.codeCopied' : 'lobby.joining')
  }
  if (starting.value) {
    return translate('lobby.starting')
  }
  if (copied.value) {
    return translate('lobby.codeCopied')
  }
  return Object.keys(match.seats).length < match.crewSize ? '' : translate('lobby.allAboard')
})

/**
 * Copies the crew's code, to send to friends, and says so for a moment once the browser has taken it.
 */
async function copyCode(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.code)
  } catch {
    return
  }
  copied.value = true
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => {
    copied.value = false
  }, COPIED_SHOWN)
}

onBeforeUnmount(() => {
  clearTimeout(copiedTimer)
})
</script>

<template>
  <div class="crew-lobby photo-screen" role="dialog" aria-modal="true" :aria-label="dialogLabel">
    <div class="crew-lobby-main photo-screen-main">
      <div class="crew-lobby-card photo-card" :class="{'is-joining': match === null}">
        <CrewSearchScope v-if="match === null" class="crew-lobby-search" />
        <PaperChart v-else :map="map" :depth-limit="depthLimit" class="crew-lobby-chart" aria-hidden="true" />
        <button v-worn="'crew-lobby-code'" type="button" class="crew-lobby-code" :aria-label="copyLabel" @click="copyCode">
          <span class="crew-lobby-code-value">{{ code }}</span>
        </button>
        <template v-if="match !== null">
          <ul class="crew-lobby-seats">
            <li v-for="seat in seats" :key="seat.member" class="crew-lobby-seat">
              <IndicatorLamp
                :state="LAMPS[seat.state].state"
                :color="LAMPS[seat.state].color"
                :label="seat.name"
                :reading="translate(LAMPS[seat.state].reading)"
                bare
              />
              <span v-worn class="label-plate crew-lobby-name" aria-hidden="true" :class="{'is-empty': seat.state === 'empty'}">{{ seat.name }}</span>
            </li>
          </ul>
        </template>
        <p class="photo-card-status crew-lobby-status" :class="{'is-starting': starting}" role="status">{{ status }}</p>
      </div>
      <button type="button" class="photo-button crew-lobby-leave" @click="emit('leave')">{{ translate('lobby.leave') }}</button>
    </div>
  </div>
</template>

<style scoped>
/* ============================================
   The lobby, over the whole game screen and the photograph of the control room
   ============================================ */

.crew-lobby {
  position: fixed;
  inset: 0;
  background: var(--color-background);
}

/* The lobby lies over the game screen, so it scrolls in a box of its own, the window's height */
.crew-lobby-main {
  height: 100%;
  display: grid;
  place-content: safe center;
  justify-items: center;
  gap: 1.5rem;
  padding: 1rem;
  overflow-y: auto;
}

.crew-lobby-card {
  gap: 1.125rem;
}

/* Joining: the sonar beside the code, the status line under the code */
.crew-lobby-card.is-joining {
  grid-template-columns: auto auto;
  grid-template-areas:
    'search code'
    'search status';
  justify-content: center;
  align-items: center;
  gap: 0.75rem 1.25rem;
}

.crew-lobby-search {
  grid-area: search;
}

.crew-lobby-card.is-joining .crew-lobby-code {
  grid-area: code;
  align-self: end;
}

.crew-lobby-card.is-joining .crew-lobby-status {
  grid-area: status;
  align-self: start;
}

/* Phones: the sonar above the code, as a code of wide letters ("WWWW") doesn't fit beside it */
@media (max-width: 30rem) {
  .crew-lobby-card.is-joining {
    grid-template-columns: auto;
    grid-template-areas:
      'search'
      'code'
      'status';
  }

  .crew-lobby-card.is-joining .crew-lobby-code,
  .crew-lobby-card.is-joining .crew-lobby-status {
    align-self: auto;
  }
}

.crew-lobby-chart {
  width: 100%;
}

/* The code on a plate of its own, in the stencil face, large enough to read out across a room; a tap copies it */
.crew-lobby-code {
  padding: 0.375rem 0.875rem;
  border: 1px solid var(--color-panel-shadow);
  border-radius: 0.2rem;
  background: var(--color-plate);
  color: var(--color-engraving);
  cursor: pointer;
}

.crew-lobby-code:hover {
  border-color: var(--color-brass);
}

/* The last letter's spacing taken back, so the code sits centred on its plate */
.crew-lobby-code-value {
  display: block;
  margin-right: -0.18em;
  font-family: var(--font-display);
  font-size: 2.5rem;
  line-height: 1.1;
  letter-spacing: 0.18em;
}

/* A seat per crew member in two columns, its lamp beside its name plate */
.crew-lobby-seats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.625rem 1.5rem;
  width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
}

.crew-lobby-seat {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  min-width: 0;
  --lamp-size: 1.25rem;
}

.crew-lobby-name {
  font-size: 1rem;
}

.crew-lobby-name.is-empty {
  opacity: 0.5;
}

/* Setting off: the green of a running lamp, flashing */
.crew-lobby-status.is-starting {
  color: var(--color-ok);
  animation: crew-lobby-flash 0.8s steps(1) infinite;
}

@keyframes crew-lobby-flash {
  50% {
    opacity: 0.4;
  }
}
</style>
