/**
 * Every number that sets how hard a mission is, in one place.
 *
 * A value written as `scaled(solo, fullCrew)` slides from its solo value (one player, forgiving)
 * to its full-crew value (MAX_CREW players, demanding); crews in between get a value in between.
 * Plain numbers are the same for every crew size. Units: seconds, metres, tonnes; energy in kWh, oxygen in m³, steam
 * and hydraulic pressure in bar, and fuel in units of its own (fuelMassAtFull / 100 tonnes each, as its gauges read it).
 * A gauge's top is the capacity it shows, so a bigger tank or a stronger pipe changes only that capacity.
 * A crew's tweaks then make the hazards worse or milder, and the fuel, the charge and the hold bigger or smaller.
 */
import type {ResourceKind, ToolId} from '@/game/catalog'
import {hazardFactor, STANDARD_TWEAKS, type MissionTweaks} from '@/game/mission_tweaks'

/** The crew size at which every scaled value reaches its full-crew end */
export const MAX_CREW = 4

/** A value that changes with the size of the crew */
interface Scaled {
  solo: number // the value for one player
  fullCrew: number // the value for MAX_CREW players
}

/**
 * A value that slides from its solo value to its full-crew value as the crew grows.
 * @param solo The value for one player.
 * @param fullCrew The value for a full crew.
 */
function scaled(solo: number, fullCrew: number): Scaled {
  return {
    solo: solo,
    fullCrew: fullCrew,
  }
}

const BALANCE_TABLE = {
  // ==== Crew ====
  walkSecondsPerRoom: scaled(0.6, 1.2), // time to walk from one room to the next
  toolSlots: 1, // tools a crew member can carry at once, the same for every crew
  emergencyLampsOnStrip: scaled(1, 0), // at 1 (a solo crew only), the room strip lights rooms that have an emergency

  // ==== Movement ====
  thrustAcceleration: 1.5, // m/s² at full thrust while the boat weighs what it displaces; heavier is slower, lighter quicker
  halfThrust: 0.5, // the thrust at the Ahead and Astern notches, as a share of Full's
  horizontalDrag: 0.25, // share of the forward speed lost each second
  verticalDrag: 0.4, // share of the vertical speed lost each second
  sinkAcceleration: scaled(4, 8), // m/s² a boat with no buoyancy would sink at; an imbalance pulls by its share of the weight
  maxLightBoost: 1.25, // the most a boat lighter than its displacement is sped up ahead, as a multiple of a neutral boat's push
  maxVerticalSpeed: 2.5, // m/s: however heavy or light, the boat's weight drives it up or down no faster than this
  leverSpeed: 0.25, // share of full thrust the hydraulics move the thrust by each second, ahead or astern
  slowLeverFactor: 0.35, // the thrust's and the ballast tanks' speed is multiplied by this while hydraulic pressure is low
  bounce: 0.3, // share of the impact speed the hull bounces back with
  surfaceClearance: 12, // metres: the boat can't rise above this depth

  // ==== Weight and ballast ====
  emptyMass: 100, // tonnes the boat weighs with dry ballast tanks, an empty hold, no fuel and no flood water
  fuelMassAtFull: 10, // tonnes 100 units of fuel weigh
  ballastCapacity: 120, // tonnes of water the ballast tanks hold
  ballastStartFill: 0.7, // share of the tanks full at the start, which leaves the boat neutral with full fuel and an empty hold
  ballastFillPerSecond: scaled(0.25, 0.125), // share of the tanks filled or emptied each second at full hydraulic pressure
  diveRate: 1.5, // m/s the trim dives or climbs the boat at on Dive or Rise
  trimStoppingSeconds: 3, // how long the trim takes to bring the boat's vertical speed to what the ballast lever orders
  trimHoldPerMetre: 0.3, // m/s the trim climbs or dives back for each metre the boat strays from the depth Level holds
  trimSettleSpeed: 0.05, // m/s: once the boat is this slow on Level, the trim holds the depth it has come to rest at
  trimSlack: 2, // tonnes of water the trim may want and be unable to move before the Trim lamp says it can't hold
  trimWarningShare: 0.1, // share of the tanks, empty or full, within which the water holding the boat level lights the Trim lamp

  // ==== Hull ====
  hullWarning: 30, // hull strength below which its gauge reads red
  depthLimit: 450, // metres: below it the hull takes damage
  depthWarningShare: 0.1, // the last share of the depth limit in which the hull creaks
  depthDamagePerSecond: scaled(0.25, 0.6), // hull lost each second below the depth limit
  depthDamagePerMetre: scaled(0.015, 0.03), // extra hull lost each second for each metre below the limit
  depthLeakChancePerSecond: scaled(0.03, 0.1), // chance each second below the limit that a seam opens
  depthLeakFullSizeBelow: 100, // metres below the limit at which a seam opens as the largest breach; shallower, a smaller one
  collisionMinimumSpeed: 0.6, // m/s: slower bumps do no harm
  bumpMinimumSpeed: 0.1, // m/s: slower touches of rock make no sound, so a boat leaning on rock stays quiet
  collisionDamagePerSpeed: scaled(2.5, 5), // hull lost for each m/s of impact speed
  collisionLeakChancePerSpeed: scaled(0.08, 0.2), // chance of a leak for each m/s of impact speed
  collisionLeakFullSizeSpeed: 5, // m/s: hits at least this hard open the largest breach; softer ones a smaller one
  collisionFireSpeed: scaled(4, 2.5), // m/s: impacts at least this hard start a fire
  collisionBreakersPerSpeed: scaled(0.25, 0.6), // breakers tripped in the hit room for each m/s of impact (rounded)
  mineRadius: 18, // metres from a mine's centre at which it goes off
  mineHullDamage: scaled(12, 30), // hull lost to one mine
  mineShoveSpeed: 1.5, // m/s a mine's blast shoves the boat away from it
  mineLeaks: scaled(1, 2), // leaks one mine opens in the hit room (rounded), each the largest breach
  mineBreakers: scaled(1, 3), // breakers one mine trips in the hit room (rounded)

  // ==== Power ====
  batteryCapacity: 100, // the most energy the battery holds; more is wasted
  batteryStart: 80, // energy at the start of a mission
  blackoutRecovery: 3, // energy the battery needs before systems restart after running flat
  batteryWarning: 15, // energy below which the battery alarm lights
  reactorMaxOutput: 3, // energy per second at full power
  breakerLoadLimit: scaled(12.5, 11), // energy per second all systems may draw at once before a breaker trips; a ping at full thrust while the tanks blow goes over it for every crew
  brownoutLoadShare: 0.9, // share of the breaker limit at which the lights dip
  overloadGraceSeconds: scaled(0.4, 0.2), // how long the load may stay above the limit before a breaker trips; shorter than a ping
  controlPanelDraw: 0.05, // energy per second, always
  alarmPanelDraw: 0.03, // energy per second, always
  pilotPanelDraw: 0.06, // energy per second, always
  damageBoardDraw: 0.04, // energy per second, always
  engineGaugeDraw: 0.01, // energy per second each of the engine room's four gauge panels draws, always
  holdFuelGaugeDraw: 0.01, // energy per second the mining room's fuel gauge draws, always
  thrustDraw: 1.6, // energy per second at full thrust
  blowDraw: 1.2, // energy per second while the ballast tanks are blown at full speed, less in proportion; flooding them is free
  sonarPingEnergy: 5, // energy for one ping
  sonarPingSeconds: 0.5, // the ping's energy is drawn over this time, which counts towards the load
  armDraw: 1.2, // energy per second while the arm extracts
  oxygenDraw: 0.8, // energy per second while the oxygen generator runs with a full supply
  oxygenLateCostPerMissing: 0.02, // the generator's draw grows by this share for each m³ of oxygen missing from a full supply
  hydraulicPumpDraw: 1, // energy per second while the hydraulic pump runs

  // ==== Reactor ====
  fuelCapacity: 100, // the most fuel the tanks hold
  fuelStart: 100, // fuel at the start of a mission
  fuelWarning: 20, // fuel below which the fuel alarm lights
  fuelPerSecondAtFullPower: scaled(0.16, 0.25), // fuel burnt each second at full power, in proportion below it
  powerPerValveTurn: 0.0625, // power gained by one full clockwise turn of the power valve
  startPower: 0.5, // the power valve's setting at the start of a mission
  pressureStart: 20, // steam pressure at the start of a mission
  pressureRiseAtFullPower: scaled(1, 2.5), // pressure gained each second at full power (by the square of the power)
  pressureBleedPerSecond: scaled(0.25, 0.1), // pressure lost each second on its own
  ventPerTurn: scaled(3.75, 2.25), // pressure released by one full turn of the vent valve
  pressureWarning: 80, // pressure at which the pressure alarm lights
  pressureLimit: 100, // pressure at which a pipe bursts, the top of the steam gauges
  scramSeconds: scaled(6, 12), // how long the reactor stays shut down after a pipe bursts
  pressureAfterBurst: 40, // pressure left after a pipe bursts
  burnSecondsPerUnit: scaled(2, 3.5), // seconds of feeding one unit of methane into the reactor
  fuelPerMethane: 12, // fuel one unit of methane gives

  // ==== Oxygen ====
  oxygenCapacity: 100, // the most oxygen the boat holds, all of it at the start of a mission
  oxygenDrainPerSecond: scaled(0.15, 0.45), // oxygen the crew breathes each second
  oxygenPerFirePerSecond: scaled(0.15, 0.3), // extra oxygen a fully grown fire burns each second
  oxygenFillPerSecond: 5, // oxygen the generator adds each second
  oxygenWarning: 30, // oxygen below which the oxygen alarm lights, and the crew starts to feel the lack of air
  lowOxygenWorkSpeed: 0.6, // share of normal speed for walking, welding, the extinguisher and the carried pump with no oxygen left
  lowOxygenFireGrowth: 0.4, // share of normal growth for fires with no oxygen left, starved of air

  // ==== Hydraulics ====
  hydraulicsCapacity: 100, // the most hydraulic pressure the pump builds, all of it at the start of a mission
  hydraulicsSteeringDrain: 2, // pressure used each second while the thrust moves
  hydraulicsDrainPerTonne: 0.15, // pressure used for each tonne of water the ballast tanks take in or let out
  hydraulicsLeakPerSecond: scaled(0.12, 0.6), // pressure lost each second on its own
  hydraulicsSlowBelow: 30, // below this pressure the thrust and the ballast tanks move slowly; at 0 they freeze
  hydraulicsPumpPerSecond: 8, // pressure the pump adds each second

  // ==== Flooding ====
  floodPerLeakPerSecond: 1.2, // water the largest breach lets into its room each second, the same for every crew; a smaller one, in proportion to its size
  weldSeconds: scaled(5, 9), // seconds of welding to seal the largest breach in a dry room; a smaller one, in proportion to its size
  smallestLeakSize: 0.2, // the size of the smallest breach, where 1 is the largest
  burstLeakSize: 0.5, // the size of the breach a burst steam pipe opens
  weldHalfSpeedWater: scaled(60, 30), // water in the leak's room at which welding goes at half speed
  pumpPerSecond: scaled(16.8, 8.4), // water the carried pump takes out of its room each second; a full crew's gains even on a mine's two largest breaches
  waterMassAtFull: 60, // tonnes of water aboard at a flood level of 100
  floodWarning: 40, // flood level (every room's water together) at which the flooding alarm lights

  // ==== Fires ====
  fireStartIntensity: 0.3, // a new fire's size, where 1 is fully grown
  fireGrowthPerSecond: scaled(0.01, 0.02), // size a fire gains each second
  fireSpreadChancePerSecond: scaled(0, 0.03), // chance each second that a fully grown fire spreads to a neighbouring room
  extinguishPerSecond: scaled(0.3, 0.15), // size the extinguisher takes off a fire each second
  smokeBuildSeconds: 3, // time a burning room's smoke takes to catch up with its fire, to within 5%
  smokeClearSeconds: 6, // time a room's smoke takes to clear once its fire is out, to within 5%
  smokeThickness: 0.9, // how much of the room the smoke hides at its thickest, from 0 (nothing) to 1 (all of it)
  smokeReach: 1, // share of the room's height the smoke fills down to at a fully grown fire

  // ==== Sonar ====
  sonarRange: 200, // metres a ping reaches
  sonarScopeStart: 100, // metres from the boat to the scope's rim when a mission starts: one of the range switch's stops
  sonarCooldown: 5, // seconds before the sonar can ping again
  sonarAutoHoldSeconds: 0.4, // seconds the sonar stays ready, its ping button's ring full, before the Auto switch pings
  sonarFadeSeconds: 5, // seconds a return stays on the scope
  sonarRingSpeed: 600, // metres per second the ping's ring sweeps out on the scope

  // ==== Mining ====
  armReach: 45, // metres from the boat's centre the arm reaches
  steadySpeed: scaled(0.8, 0.4), // m/s: the arm works only below this speed
  cargoCapacity: 60, // tonnes the hold carries
  cargoWarningShare: 0.1, // the last share of the hold's capacity that its gauges mark red
  extractTimeMultiplier: scaled(1, 1.5), // multiplies each resource's extraction time
  dumpSecondsPerUnit: scaled(1, 2), // seconds of holding the dump button to let one unit of cargo out of the hold
  priceFactor: scaled(1, MAX_CREW), // multiplies each resource's price: the crew's size, so each player adds a solo crew's price

  // ==== Breakers ====
  wiresPerBreaker: scaled(5, 8), // wires to match to reset a breaker: the crew size plus four (rounded)
} as const satisfies Record<string, number | Scaled>

/** The balance values for one crew size, every one a plain number */
export type Balance = {readonly [Key in keyof typeof BALANCE_TABLE]: number}

/** What one resource is worth, weighs and takes to extract */
export interface ResourceBalance {
  value: number // money it sells for at the destination with a solo crew, before the crew's price factor
  mass: number // tonnes it adds to the hold
  extractSeconds: number // seconds the arm needs to pull it free, before the crew multiplier
}

/** The resources on the seabed: the dearer, the heavier and the slower to extract */
export const RESOURCE_BALANCE: Record<ResourceKind, ResourceBalance> = {
  methane: {
    value: 15,
    mass: 3,
    extractSeconds: 2,
  },
  lithium: {
    value: 40,
    mass: 5,
    extractSeconds: 4,
  },
  gold: {
    value: 110,
    mass: 8,
    extractSeconds: 6,
  },
  platinum: {
    value: 300,
    mass: 12,
    extractSeconds: 9,
  },
  uranium: {
    value: 800,
    mass: 16,
    extractSeconds: 12,
  },
}

/** The range switch's stops: metres from the boat to the scope's rim, closest first, the widest as far as a ping reaches */
export const SONAR_SCOPE_RANGES: readonly number[] = [
  50,
  100,
  150,
  200,
]

/**
 * How much longer each room takes to cross with a tool in hand: the welder and the extinguisher are heavy to carry.
 * A full crew's welder trip from the far end, two largest breaches sealed and pumped dry, still beats the flood and a
 * steam burst left unvented (the repairs tests): from about 1.35 the boat floods during the weld.
 */
export const TOOL_WALK_FACTORS: Record<ToolId, number> = {
  extinguisher: 1.15,
  welder: 1.15,
  pump: 1,
}

/**
 * Clamps a requested crew size to the sizes the balance covers.
 * @param crewSize Any number, such as one read from the address bar.
 */
export function clampCrewSize(crewSize: number): number {
  if (!Number.isFinite(crewSize)) {
    return 1
  }
  return Math.min(MAX_CREW, Math.max(1, Math.round(crewSize)))
}

/**
 * The hazards the difficulty tweak multiplies: how hard hits, depth and mines strike, how often hits and depth open
 * leaks, trip breakers and start fires, how fast air, fuel, hydraulic pressure and steam run away, and how long ore
 * and a shut-down reactor take. A repair that races a hazard (the welder and the pump against a breach, the
 * extinguisher against a fire, the vent against the steam) is left alone, and so are the breaches a mine opens, so a
 * whole crew can still save the boat from a mine.
 */
const WORSE_WHEN_HIGHER: readonly (keyof Balance)[] = [
  'depthDamagePerSecond',
  'depthDamagePerMetre',
  'depthLeakChancePerSecond',
  'collisionDamagePerSpeed',
  'collisionLeakChancePerSpeed',
  'collisionBreakersPerSpeed',
  'mineHullDamage',
  'mineBreakers',
  'fuelPerSecondAtFullPower',
  'pressureRiseAtFullPower',
  'scramSeconds',
  'oxygenDrainPerSecond',
  'oxygenPerFirePerSecond',
  'hydraulicsLeakPerSecond',
  'fireGrowthPerSecond',
  'fireSpreadChancePerSecond',
  'extractTimeMultiplier',
]

/**
 * The hazards the difficulty tweak divides: the impact that starts a fire. The speed the arm works below is left
 * alone, so a loaded boat can still settle slowly enough to mine.
 */
const WORSE_WHEN_LOWER: readonly (keyof Balance)[] = ['collisionFireSpeed']

/**
 * The balance values for a crew size, with the crew's tweaks applied: the difficulty multiplies or divides every
 * hazard; the fuel and the charge set off at their share of the standard, the tanks and the battery growing to hold
 * more than they do; and the hold takes its share of the standard, the ballast tanks growing with a bigger one so
 * they can still lift it full.
 * @param crewSize From 1 (solo) to MAX_CREW; other values are clamped.
 * @param tweaks The crew's tweaks; standard unless told.
 */
export function resolveBalance(crewSize: number, tweaks: MissionTweaks = STANDARD_TWEAKS): Balance {
  const share = (clampCrewSize(crewSize) - 1) / (MAX_CREW - 1)
  const resolved: Record<string, number> = {}
  for (const [
    key,
    value,
  ] of Object.entries(BALANCE_TABLE)) {
    resolved[key] = typeof value === 'number' ? value : value.solo + (value.fullCrew - value.solo) * share
  }
  const balance = resolved as Record<keyof Balance, number>
  const factor = hazardFactor(tweaks.difficulty)
  for (const key of WORSE_WHEN_HIGHER) {
    balance[key] *= factor
  }
  for (const key of WORSE_WHEN_LOWER) {
    balance[key] /= factor
  }
  balance.fuelStart *= tweaks.fuel / 100
  balance.fuelCapacity = Math.max(balance.fuelCapacity, balance.fuelStart)
  balance.batteryStart *= tweaks.battery / 100
  balance.batteryCapacity = Math.max(balance.batteryCapacity, balance.batteryStart)
  balance.cargoCapacity *= tweaks.hold / 100
  balance.ballastCapacity *= Math.max(1, tweaks.hold / 100)
  return balance
}
