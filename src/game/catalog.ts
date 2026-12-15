/**
 * The submarine's fixed vocabulary: its rooms from bow to stern, the tools on the damage control rack and the
 * resources found on the seabed.
 */

/** A compartment of the submarine */
export type RoomId = 'pilot' | 'control' | 'mining' | 'damage' | 'maintenance' | 'engine'

/** Rooms from bow to stern; walking time grows with the distance between two rooms in this list */
export const ROOMS_BOW_TO_STERN: readonly RoomId[] = [
  'control',
  'pilot',
  'mining',
  'maintenance',
  'damage',
  'engine',
]

/** What each room is called on screen */
export const ROOM_NAMES: Record<RoomId, string> = {
  pilot: 'Pilot station',
  control: 'Control room',
  mining: 'Mining room',
  damage: 'Damage control',
  maintenance: 'Maintenance',
  engine: 'Engine room',
}

/** Each room's name where space is tight, as on a phone's room strip */
export const ROOM_SHORT_NAMES: Record<RoomId, string> = {
  pilot: 'Pilot',
  control: 'Control',
  mining: 'Mining',
  damage: 'Damage',
  maintenance: 'Maint.',
  engine: 'Engine',
}

/** How a sentence names each room, as in "Fire in the engine room" */
export const ROOM_IN_SENTENCE: Record<RoomId, string> = {
  pilot: 'the pilot station',
  control: 'the control room',
  mining: 'the mining room',
  damage: 'damage control',
  maintenance: 'maintenance',
  engine: 'the engine room',
}

/** A hand tool kept on the damage control rack */
export type ToolId = 'welder' | 'extinguisher' | 'pump'

/** Every tool on the rack, in its order from left to right */
export const TOOLS: readonly ToolId[] = [
  'extinguisher',
  'welder',
  'pump',
]

/** What each tool is called on screen */
export const TOOL_NAMES: Record<ToolId, string> = {
  welder: 'Welder',
  extinguisher: 'Extinguisher',
  pump: 'Pump',
}

/** Something the robotic arm can pull off the seabed */
export type ResourceKind = 'methane' | 'nickel' | 'cobalt' | 'gold' | 'platinum'

/** Every resource, cheapest first */
export const RESOURCES: readonly ResourceKind[] = [
  'methane',
  'nickel',
  'cobalt',
  'gold',
  'platinum',
]

/** What each resource is called on screen */
export const RESOURCE_NAMES: Record<ResourceKind, string> = {
  methane: 'Methane',
  nickel: 'Nickel',
  cobalt: 'Cobalt',
  gold: 'Gold',
  platinum: 'Platinum',
}

/**
 * The distance between two rooms, counted in rooms crossed.
 * @param from The room the walk starts in.
 * @param to The room the walk ends in.
 */
export function roomDistance(from: RoomId, to: RoomId): number {
  return Math.abs(ROOMS_BOW_TO_STERN.indexOf(from) - ROOMS_BOW_TO_STERN.indexOf(to))
}
