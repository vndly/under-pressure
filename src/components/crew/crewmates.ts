/**
 * What the screens show of the player's crewmates: each one's colour and name, who holds a job down, and whose hand last
 * worked a telegraph, wheel or switch.
 */
import {inject, ref} from 'vue'
import {CREW_NAMES} from '@/components/crew/crew_names_key'
import type {RoomId} from '@/game/catalog'
import type {ControlId} from '@/game/crew_input'
import type {HeldAction, Mission} from '@/game/mission'
import {translate} from '@/language/translate'

/** A crewmate as a name plate shows them */
export interface Crewmate {
  member: number // their crew member, by index
  name: string // their name
}

/** Each crew member's colour, by index: the wire colours, so no new colour is needed */
export const CREW_COLORS: readonly string[] = [
  'var(--color-wire-blue)',
  'var(--color-wire-green)',
  'var(--color-wire-violet)',
  'var(--color-wire-orange)',
]

export const TOUCH_SHOW_SECONDS = 1.5 // how long a crewmate's name stays on a telegraph, wheel or switch after their hand left it

/**
 * A crew member's colour.
 * @param member The crew member, by index.
 */
export function crewColor(member: number): string {
  return CREW_COLORS[member % CREW_COLORS.length] ?? 'var(--color-engraving)'
}

/**
 * Names the player's crewmates on a mission, by the names the game screen hands down.
 * @param mission The mission, read each time so a new one is followed.
 */
export function useCrewmates(mission: () => Mission) {
  const names = inject(CREW_NAMES, ref<readonly string[]>([]))

  /**
   * A crewmate by crew member, or null for the player's own.
   * @param member The crew member, by index.
   */
  function crewmate(member: number): Crewmate | null {
    if (member === mission().localMember) {
      return null
    }
    return {
      member: member,
      name: names.value[member] ?? translate('crew.fallbackName', {
        number: member + 1,
      }),
    }
  }

  /**
   * The crewmate holding a job down, or null while no one but the player does.
   * @param action The job.
   * @param room The room its control is in, for the pump; the player's room unless told.
   */
  function holder(action: HeldAction, room?: RoomId | null): Crewmate | null {
    const member = mission().holderOf(action, room)
    return member === null ? null : crewmate(member)
  }

  /**
   * The crewmate whose hand last worked a control, while their name still shows there.
   * @param control The control.
   */
  function toucher(control: ControlId): Crewmate | null {
    const touch = mission().touches[control]
    if (touch === undefined || mission().time - touch.time > TOUCH_SHOW_SECONDS) {
      return null
    }
    return crewmate(touch.member)
  }

  return {
    crewmate: crewmate,
    holder: holder,
    toucher: toucher,
  }
}
