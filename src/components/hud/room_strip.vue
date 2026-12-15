<!-- The rooms along the top of the screen, bow to stern: one box per room, the player's place among them, and the way
     there; in crew play, each crewmate's name plate in the box of the room they are in or on their way to -->
<script setup lang="ts">
import {computed, useTemplateRef} from 'vue'
import IndicatorLamp from '@/components/controls/indicator_lamp.vue'
import CrewTag from '@/components/crew/crew_tag.vue'
import {useCrewmates, type Crewmate} from '@/components/crew/crewmates'
import ExtinguisherDrawing from '@/components/rooms/extinguisher_drawing.vue'
import {useDrawingWear, vWorn} from '@/components/rooms/part_paint'
import PumpDrawing from '@/components/rooms/pump_drawing.vue'
import WearPieces from '@/components/rooms/wear_pieces.vue'
import WelderDrawing from '@/components/rooms/welder_drawing.vue'
import {ROOMS_BOW_TO_STERN, type RoomId, type ToolId} from '@/game/catalog'
import type {Mission} from '@/game/mission'
import {translate} from '@/language/translate'

const props = defineProps<{
  mission: Mission // the mission aboard
}>()

/** A crewmate as the strip shows them: in their room's box, or already in their destination's while they walk there */
interface StripCrewmate extends Crewmate {
  walking: boolean // whether they are on their way to the room
}

const {
  crewmate,
} = useCrewmates(() => props.mission)

/** The player's crewmates in each room or on their way to it, in crew member order */
const crewmatesByRoom = computed(() => {
  const byRoom = new Map<RoomId, StripCrewmate[]>()
  props.mission.crewMembers.forEach((member, index) => {
    const mate = crewmate(index)
    if (mate !== null) {
      byRoom.set(member.destination, [
        ...(byRoom.get(member.destination) ?? []),
        {
          ...mate,
          walking: member.walking,
        },
      ])
    }
  })
  return byRoom
})

/** Rooms as the strip shows them: bow on the left, stern on the right, each with the number key that walks there */
const rooms = computed(() => ROOMS_BOW_TO_STERN.map((room, index) => ({
  room: room,
  key: index + 1,
})))

/** Rooms whose lamp is lit; only a solo crew gets these lamps */
const alerted = computed<Set<RoomId>>(() => props.mission.stripShowsEmergencies ? props.mission.roomsWithEmergencies : new Set())

/** The tool the player carries, or null with empty hands; a player carries one tool at a time */
const toolInHand = computed<ToolId | null>(() => props.mission.crew.tools[0] ?? null)

/** How assistive technology names the tool slot */
const hand = useTemplateRef<SVGSVGElement>('hand')
const handWear = useDrawingWear(hand, () => `hand-${toolInHand.value ?? 'hook'}`)
const handLabel = computed(() => toolInHand.value === null
  ? translate('strip.nothingInHand')
  : translate('strip.inHand', {
    tool: translate(`tool.${toolInHand.value}`),
  }))
</script>

<template>
  <header v-worn="'strip'" class="room-strip" :class="{'has-crew': mission.crewMembers.length > 1}">
    <nav class="room-strip-nav" :aria-label="translate('strip.rooms')">
      <ol class="room-strip-rooms">
        <li v-for="entry in rooms" :key="entry.room">
          <button
            v-worn="`room-${entry.room}-${mission.here === entry.room ? 'here' : 'away'}`"
            type="button"
            class="room-strip-room"
            :class="{
              'is-here': mission.here === entry.room,
              'is-destination': mission.crew.walking && mission.crew.destination === entry.room,
            }"
            :aria-current="mission.here === entry.room ? 'location' : undefined"
            :aria-keyshortcuts="String(entry.key)"
            @click="mission.walkTo(entry.room)"
          >
            <span class="room-strip-name">{{ translate(`room.${entry.room}`) }}</span>
            <span class="room-strip-short" aria-hidden="true">{{ translate(`roomShort.${entry.room}`) }}</span>
            <!-- Crewmates' plates: in full inside the box, as initials under it on narrow screens -->
            <span v-if="crewmatesByRoom.has(entry.room)" class="room-strip-crew" aria-hidden="true">
              <CrewTag
                v-for="mate in crewmatesByRoom.get(entry.room)"
                :key="mate.member"
                class="room-strip-crewmate"
                :member="mate.member"
                :name="mate.name"
                :walking="mate.walking"
              />
              <CrewTag
                v-for="mate in crewmatesByRoom.get(entry.room)"
                :key="`short-${mate.member}`"
                class="room-strip-crewmate is-short"
                :member="mate.member"
                :name="mate.name"
                :walking="mate.walking"
                short
              />
            </span>
            <IndicatorLamp
              v-if="mission.stripShowsEmergencies"
              class="room-strip-lamp"
              :state="alerted.has(entry.room) ? 'blink' : 'off'"
              color="amber"
            />
          </button>
        </li>
      </ol>
    </nav>
    <div class="room-strip-tools">
      <!-- The tool in hand: its cabinet drawing in a small dark window, or the empty hook it hangs from -->
      <span class="room-strip-hand" role="img" :aria-label="handLabel">
        <svg ref="hand" class="room-strip-hand-drawing" viewBox="0 0 120 180" aria-hidden="true">
          <g v-if="toolInHand === null" class="room-strip-hand-hook">
            <rect
              x="51"
              y="22"
              width="18"
              height="24"
              rx="3"
              class="room-strip-hand-hook-plate"
            />
            <circle cx="60" cy="32" r="4" class="room-strip-hand-hook-hole" />
          </g>
          <WelderDrawing v-else-if="toolInHand === 'welder'" />
          <ExtinguisherDrawing v-else-if="toolInHand === 'extinguisher'" />
          <PumpDrawing v-else />
          <WearPieces :pieces="handWear.fixed" />
        </svg>
      </span>
    </div>
  </header>
</template>

<style scoped>
.room-strip {
  display: flex;
  align-items: center;
  gap: 1.25rem;
  padding: 0.75rem 1.25rem;
  background: var(--color-panel-shadow);
  box-shadow: 0 0.125rem 0 var(--color-plate);
}

/* The rooms, taking the strip's width but the tool slot's */
.room-strip-nav {
  flex: 1;
}

.room-strip-rooms {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0.25rem;
}

/* A compartment, its bulkhead hatch the button: a black rim round a bevelled plate, so it stands off the strip */
.room-strip-room {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.5rem 0.625rem;
  border: 0.125rem solid var(--color-plate);
  border-radius: 0.375rem;
  background: var(--color-panel-shadow);
  box-shadow: inset 0 1px 0 var(--color-panel-highlight), inset 0 -2px 0 var(--color-plate);
  color: var(--color-engraving);
  font-family: var(--font-label);
  font-size: 0.9375rem;
  text-align: left;
  cursor: pointer;
  --lamp-size: 1rem;
}

.room-strip-room:hover {
  border-color: var(--color-panel-highlight);
}

.room-strip-room.is-here {
  border-color: var(--color-brass);
  background: var(--color-plate);
}

.room-strip-room.is-destination {
  border-color: var(--color-brass);
  border-style: dashed;
}

.room-strip-name {
  flex: 1 1 auto;
  min-width: 4rem; /* crewmates' plates never squeeze the room's name out of its box */
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* As tall as the rooms */
.room-strip-tools {
  display: flex;
  align-self: stretch;
  align-items: stretch;
  gap: 0.5rem;
}

/* The tool slot: a black bezel round a dark recess, as tall as the rooms */
.room-strip-hand {
  display: block;
  flex: none;
  width: 1.875rem;
  padding: 0.125rem;
  border: 0.1875rem solid var(--color-plate);
  border-radius: 0.3125rem;
  background: linear-gradient(var(--color-plate), var(--color-panel-shadow) 30%, var(--color-plate));
  box-shadow: inset 0 0.125rem 0.25rem var(--color-shadow), 0 1px 0 var(--color-panel-highlight);
}

.room-strip-hand-drawing {
  display: block;
  width: 100%;
  height: 100%;
}

/* The brass hook a tool hangs from, left bare with empty hands */
.room-strip-hand-hook-plate {
  fill: var(--color-brass);
  stroke: var(--color-brass-dark);
  stroke-width: 1.5;
}

.room-strip-hand-hook-hole {
  fill: var(--color-brass-dark);
}

.room-strip-short {
  display: none;
}

/* Crewmates' plates, after the room's name, sharing what room it leaves: each shrinks to its first letters, and what
   still doesn't fit stays inside the box. They ignore the pointer, so the box takes it */
.room-strip-crew {
  display: flex;
  flex: 0 1 auto;
  gap: 0.25rem;
  min-width: 0;
  overflow: hidden;
  pointer-events: none;
}

.room-strip-crewmate {
  flex: 0 1 auto;
  min-width: 1.75rem;
}

.room-strip-crewmate.is-short {
  display: none;
}

/* Narrow screens: a tighter strip, the tool slot still right of the rooms */
@media (max-width: 64rem) {
  .room-strip {
    gap: 0.5rem;
    padding: 0.5rem 0.75rem 0.75rem;
  }

  /* Short names; the full name stays for screen readers */
  .room-strip-name {
    position: absolute;
    width: 1px;
    min-width: 0;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .room-strip-short {
    display: block;
    flex: 1;
  }

  /* Room for the crewmates' initials under the boxes */
  .room-strip.has-crew {
    padding-bottom: 1.5rem;
  }

  /* Initials under the box, from its left edge */
  .room-strip-crew {
    position: absolute;
    top: 100%;
    left: 0;
    gap: 0.125rem;
    margin-top: 0.1875rem;
  }

  .room-strip-crewmate {
    display: none;
  }

  .room-strip-crewmate.is-short {
    display: inline-block;
    min-width: 0;
    padding: 0 0.25rem 0 0.1875rem;
    border-left-width: 0.25rem;
    font-size: 0.6875rem;
  }
}

/* Phones: names stacked over their lamps */
@media (max-width: 40rem) {
  .room-strip-rooms {
    gap: 0.125rem;
  }

  .room-strip-room {
    flex-direction: column;
    justify-content: center;
    gap: 0.25rem;
    min-height: 2.75rem;
    padding: 0.375rem 0.125rem;
    font-size: 0.8125rem;
    text-align: center;
  }

  /* As wide as the drawing needs to fill the taller rooms' height */
  .room-strip-hand {
    width: 2.4375rem;
    padding: 0.0625rem;
    border-width: 0.125rem;
  }

  .room-strip-short {
    flex: none;
  }
}
</style>
