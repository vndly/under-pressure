/**
 * The submarine's fixed vocabulary: its rooms from bow to stern, the systems behind a breaker and the
 * room each is reset in, the tools on the damage control rack and the resources found on the seabed.
 */

/** A compartment of the submarine */
export type RoomId = 'pilot' | 'control' | 'mining' | 'damage' | 'maintenance' | 'engine'

/** Rooms from bow to stern; walking time grows with the distance between two rooms in this list */
export const ROOMS_BOW_TO_STERN: readonly RoomId[] = [
  'control',
  'pilot',
  'engine',
  'maintenance',
  'mining',
  'damage',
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

/** Everything that draws power, each behind its own breaker */
export type SystemId =
  | 'sonar'
  | 'controlPanel'
  | 'alarmPanel'
  | 'helm'
  | 'pilotPanel'
  | 'miningArm'
  | 'holdFuelGauge'
  | 'damageBoard'
  | 'oxygenGenerator'
  | 'hydraulicPump'
  | 'reactorGauges'
  | 'steamGauges'
  | 'fuelGauges'
  | 'batteryGauges'

/** Every system, in the order the dev drawer lists them */
export const SYSTEMS: readonly SystemId[] = [
  'sonar',
  'controlPanel',
  'alarmPanel',
  'helm',
  'pilotPanel',
  'miningArm',
  'holdFuelGauge',
  'damageBoard',
  'oxygenGenerator',
  'hydraulicPump',
  'reactorGauges',
  'steamGauges',
  'fuelGauges',
  'batteryGauges',
]

/** The room where each system's breaker is reset, on that system's panel */
export const SYSTEM_ROOMS: Record<SystemId, RoomId> = {
  sonar: 'control',
  controlPanel: 'control',
  alarmPanel: 'control',
  helm: 'pilot',
  pilotPanel: 'pilot',
  miningArm: 'mining',
  holdFuelGauge: 'mining',
  damageBoard: 'damage',
  oxygenGenerator: 'maintenance',
  hydraulicPump: 'maintenance',
  reactorGauges: 'engine',
  steamGauges: 'engine',
  fuelGauges: 'engine',
  batteryGauges: 'engine',
}

/** What each system is called on breaker labels and alarms */
export const SYSTEM_NAMES: Record<SystemId, string> = {
  sonar: 'Sonar',
  controlPanel: 'Indicators',
  alarmPanel: 'Alarms',
  helm: 'Helm',
  pilotPanel: 'Indicators',
  miningArm: 'Robotic arm',
  holdFuelGauge: 'Hold fuel gauge',
  damageBoard: 'Damage board',
  oxygenGenerator: 'Oxygen generator',
  hydraulicPump: 'Hydraulic pump',
  reactorGauges: 'Reactor gauge',
  steamGauges: 'Steam gauge',
  fuelGauges: 'Fuel gauge',
  batteryGauges: 'Battery gauges',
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
export type ResourceKind = 'methane' | 'lithium' | 'gold' | 'platinum' | 'uranium'

/** Every resource, cheapest first */
export const RESOURCES: readonly ResourceKind[] = [
  'methane',
  'lithium',
  'gold',
  'platinum',
  'uranium',
]

/** What each resource is called on screen */
export const RESOURCE_NAMES: Record<ResourceKind, string> = {
  methane: 'Methane',
  lithium: 'Lithium',
  gold: 'Gold',
  platinum: 'Platinum',
  uranium: 'Uranium',
}

/**
 * The distance between two rooms, counted in rooms crossed.
 * @param from The room the walk starts in.
 * @param to The room the walk ends in.
 */
export function roomDistance(from: RoomId, to: RoomId): number {
  return Math.abs(ROOMS_BOW_TO_STERN.indexOf(from) - ROOMS_BOW_TO_STERN.indexOf(to))
}
