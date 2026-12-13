/**
 * Every action a player takes at the controls, as a message the mission applies for one crew member: the same message
 * whether the player sits at this computer or another.
 */
import {SONAR_SCOPE_RANGES} from '@/game/balance'
import {RESOURCES, ROOMS_BOW_TO_STERN, TOOLS, type RoomId, type ToolId} from '@/game/catalog'
import {BALLAST_ORDERS, THRUST_NOTCHES, type BallastOrder, type ThrustNotch} from '@/game/helm'
import type {HeldAction} from '@/game/mission'
import type {Point} from '@/game/mission_map'

/** One action at the controls */
export type CrewInput =
  | {kind: 'walk',
    room: RoomId}
  | {kind: 'hold',
    action: HeldAction}
  | {kind: 'release'}
  | {kind: 'powerValve',
    radians: number} // the turn, positive clockwise
  | {kind: 'ventValve',
    radians: number}
  | {kind: 'thrust',
    notch: ThrustNotch}
  | {kind: 'ballast',
    order: BallastOrder}
  | {kind: 'ping'}
  | {kind: 'sonarAuto',
    on: boolean}
  | {kind: 'sonarScope',
    range: number} // metres to the scope's rim: one of the range switch's stops
  | {kind: 'chartMark',
    point: Point}
  | {kind: 'reconnectBattery',
    seed: number} // the seed of the wire puzzle solved, so a reconnect sent before the battery tripped again closes nothing
  | {kind: 'takeTool',
    tool: ToolId}
  | {kind: 'returnTool',
    tool: ToolId}

/** A control that keeps no held job but shows whose hand last worked it */
export type ControlId = 'thrust' | 'ballast' | 'powerValve' | 'ventValve' | 'ping' | 'sonarAuto' | 'sonarScope' | 'chartMark'

/** Which crew member last worked a control, and when */
export interface ControlTouch {
  member: number // the crew member's index
  time: number // the mission clock when they last worked it, in seconds
}

/** The control each input works, for those that show whose hand is on them */
export const INPUT_CONTROLS: Partial<Record<CrewInput['kind'], ControlId>> = {
  thrust: 'thrust',
  ballast: 'ballast',
  powerValve: 'powerValve',
  ventValve: 'ventValve',
  ping: 'ping',
  sonarAuto: 'sonarAuto',
  sonarScope: 'sonarScope',
  chartMark: 'chartMark',
}

/**
 * Whether a value another computer sent is an action the mission can apply: a known kind, with every field it needs
 * of the right type, numbers finite and names the game knows.
 * @param value The value.
 */
export function isCrewInput(value: unknown): value is CrewInput {
  if (!isRecord(value)) {
    return false
  }
  switch (value.kind) {
    case 'walk':
      return ROOMS_BOW_TO_STERN.some((room) => room === value.room)
    case 'hold':
      return isHeldAction(value.action)
    case 'release':
    case 'ping':
      return true
    case 'powerValve':
    case 'ventValve':
      return isFiniteNumber(value.radians)
    case 'thrust':
      return THRUST_NOTCHES.some((notch) => notch === value.notch)
    case 'ballast':
      return BALLAST_ORDERS.some((order) => order === value.order)
    case 'reconnectBattery':
      return isFiniteNumber(value.seed)
    case 'sonarAuto':
      return typeof value.on === 'boolean'
    case 'sonarScope':
      return SONAR_SCOPE_RANGES.some((range) => range === value.range)
    case 'chartMark':
      return isRecord(value.point) && isFiniteNumber(value.point.x) && isFiniteNumber(value.point.y)
    case 'takeTool':
    case 'returnTool':
      return TOOLS.some((tool) => tool === value.tool)
    default:
      return false
  }
}

/**
 * Whether a value is a job a crew member can hold down.
 * @param value The value.
 */
function isHeldAction(value: unknown): value is HeldAction {
  if (!isRecord(value)) {
    return false
  }
  switch (value.kind) {
    case 'oxygen':
    case 'hydraulics':
    case 'burn':
    case 'pump':
      return true
    case 'weld':
      return isFiniteNumber(value.leakId)
    case 'extinguish':
      return isFiniteNumber(value.fireId)
    case 'extract':
      return isFiniteNumber(value.depositId)
    case 'dump':
      return RESOURCES.some((resource) => resource === value.resource)
    default:
      return false
  }
}

/**
 * Whether a value is a record, not a list.
 * @param value The value.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Whether a value is a finite number.
 * @param value The value.
 */
function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}
