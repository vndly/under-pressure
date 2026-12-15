<!-- Damage control: the damage board and the tool rack's glass cabinet -->
<script setup lang="ts">
import {computed} from 'vue'
import IndicatorLamp from '@/components/controls/indicator_lamp.vue'
import RoomHazards from '@/components/rooms/room_hazards.vue'
import StationPanel from '@/components/rooms/station_panel.vue'
import {vWorn} from '@/components/rooms/part_paint'
import ToolCabinet from '@/components/rooms/tool_cabinet.vue'
import {ROOMS_BOW_TO_STERN} from '@/game/catalog'
import type {Mission} from '@/game/mission'
import {translate} from '@/language/translate'

const props = defineProps<{
  mission: Mission // the mission aboard
}>()

/** Whether the damage board has power */
const boardLive = computed(() => props.mission.powered)

/** Rooms from bow to stern, as the board draws the boat with its bow to the left, like the room strip */
const boardRooms = computed(() => {
  const mission = props.mission
  return ROOMS_BOW_TO_STERN.map((room) => ({
    room: room,
    fire: mission.fireWatch.fires.some((fire) => fire.room === room),
    leak: mission.hull.leaks.some((leak) => leak.room === room),
    flood: mission.hull.water[room] > 0,
  }))
})

/** The tools in crewmates' hands, whose compartments stand open and out of the player's reach */
const crewmatesHave = computed(() => props.mission.crewMembers.flatMap((member, index) => index === props.mission.localMember ? [] : member.tools))
</script>

<template>
  <div class="room damage-control">
    <RoomHazards :mission="mission" room="damage" class="room-hazards-area" />
    <StationPanel
      :title="translate('damage.board')"
      class="damage-board-panel"
      :dark="!boardLive"
    >
      <ol v-worn="'damage-board'" class="damage-board">
        <li v-for="entry in boardRooms" :key="entry.room" class="damage-board-room">
          <span v-worn class="label-plate damage-board-name">{{ translate(`room.${entry.room}`) }}</span>
          <span v-worn class="label-plate damage-board-short" aria-hidden="true">{{ translate(`roomShort.${entry.room}`) }}</span>
          <div class="damage-board-lamps">
            <IndicatorLamp :state="boardLive && entry.fire ? 'blink' : 'off'" color="red" :label="translate('damage.fire')" />
            <IndicatorLamp :state="boardLive && entry.leak ? 'blink' : 'off'" color="red" :label="translate('damage.leak')" />
            <IndicatorLamp :state="boardLive && entry.flood ? 'blink' : 'off'" color="red" :label="translate('damage.flood')" />
          </div>
        </li>
      </ol>
    </StationPanel>
    <StationPanel :title="translate('damage.toolRack')" class="damage-tools-panel">
      <ToolCabinet
        class="damage-tools-cabinet"
        :in-hand="mission.crew.tools"
        :crewmates-have="crewmatesHave"
        @take="mission.takeTool($event)"
        @put-back="mission.returnTool($event)"
      />
    </StationPanel>
  </div>
</template>

<style scoped>
.damage-control {
  grid-template-areas:
    'hazards'
    'board'
    'tools';
  grid-template-columns: minmax(0, 1fr);
}

.damage-board-panel {
  grid-area: board;
}

.damage-tools-panel {
  grid-area: tools;
}

/* The boat's compartments from bow to stern, three lamps each, all flashing red when lit */
.damage-board {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0.5rem;
  padding: 0.75rem;
  border-radius: 6rem 3rem 3rem 6rem;
  background: var(--color-panel-shadow);
  --lamp-size: 1.125rem;
}

.damage-board-room {
  display: grid;
  justify-items: center;
  gap: 0.5rem;
}

.damage-board-short {
  display: none;
}

.damage-board-lamps {
  display: grid;
  gap: 0.25rem;
}

/* The three-door cabinet, centred under the board at the size its drawings were made for */
.damage-tools-cabinet {
  width: 100%;
  max-width: 28rem;
  margin: 0 auto;
}

/* Phones: the board in two rows of three compartments under short names */
@media (max-width: 30rem) {
  .damage-board {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    border-radius: 3rem 1.5rem 1.5rem 3rem;
  }

  /* The full name stays for screen readers */
  .damage-board-name {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .damage-board-short {
    display: inline-block;
  }
}
</style>
