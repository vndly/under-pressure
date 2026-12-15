import {describe, it, expect, vi, afterEach} from 'vitest'
import {reactive} from 'vue'
import {MAX_CREW, RESOURCE_BALANCE, SONAR_SCOPE_RANGES, TOOL_WALK_FACTORS, type Balance} from '@/game/balance'
import {ROOMS_BOW_TO_STERN, type RoomId, type ToolId} from '@/game/catalog'
import type {CrewInput} from '@/game/crew_input'
import {KESTREL_TRENCH} from '@/game/kestrel_trench_layout'
import {Mission, type HeldAction, type MissionEvent} from '@/game/mission'
import type {MissionSnapshot} from '@/game/mission_snapshot'
import type {MapLayout} from '@/game/mission_map'
import {Random} from '@/game/random'
import {MemoryDatabase} from '@/net/memory_database'

// 25 m cells: the boat starts at the left, a mine sits to the right, a deposit on the floor below the start
const TEST_SEA: MapLayout = {
  name: 'Test sea',
  cellSize: 25,
  rows: [
    '..................',
    '.A...........*...B',
    '.................B',
    '.g................',
    '##################',
  ],
  zones: [],
}

// 25 m cells: the boat starts under a rock overhang, with open water and then a rock wall ahead
const WALLED_SEA: MapLayout = {
  name: 'Walled sea',
  cellSize: 25,
  rows: [
    '#####...............#',
    '....................#',
    '.A..................#',
    '....................#',
    'B...................#',
    '#####################',
  ],
  zones: [],
}

// 25 m cells: open water 575 m deep, past the depth limit, so a sinking boat meets no rock for a long while
const DEEP_SEA: MapLayout = {
  name: 'Deep sea',
  cellSize: 25,
  rows: [
    '..................',
    '.A...............B',
    ...Array.from({
      length: 21,
    }, () => '..................'),
    '##################',
  ],
  zones: [],
}

/**
 * A mission on the test sea.
 * @param crewSize The crew size, solo by default.
 */
function testMission(crewSize = 1): Mission {
  return new Mission({
    layout: TEST_SEA,
    crewSize: crewSize,
    seed: 1,
  })
}

/**
 * A mission on the test sea with a crew aboard.
 * @param members How many crew members.
 * @param local The crew member this computer's player works.
 */
function crewMission(members: number, local = 0): Mission {
  return new Mission({
    layout: TEST_SEA,
    crewSize: Math.max(1, members),
    seed: 1,
    crewMembers: members,
    localMember: local,
  })
}

/**
 * Stands a crew member in a room at once.
 * @param mission The mission.
 * @param index The crew member.
 * @param room Where to stand.
 */
function placeMember(mission: Mission, index: number, room: RoomId): void {
  const member = mission.crewMembers[index]
  if (member === undefined) {
    throw new Error(`The test expects crew member ${index}`)
  }
  member.destination = room
  member.position = ROOMS_BOW_TO_STERN.indexOf(room)
}

/**
 * The first item of a list the test relies on.
 * @param items The list.
 */
function first<T>(items: readonly T[]): T {
  const item = items[0]
  if (item === undefined) {
    throw new Error('The test expects at least one item')
  }
  return item
}

/**
 * The seed of the wire puzzle that reconnects a disconnected battery.
 * @param mission The mission, its battery disconnected.
 */
function puzzleSeed(mission: Mission): number {
  const seed = mission.grid.disconnectSeed
  if (seed === null) {
    throw new Error('The test expects the battery disconnected')
  }
  return seed
}

/**
 * Runs a mission for a while.
 * @param mission The mission.
 * @param seconds How long.
 */
function run(mission: Mission, seconds: number): void {
  for (let time = 0; time < seconds; time += Mission.STEP_SECONDS) {
    mission.step(Mission.STEP_SECONDS)
  }
}

/**
 * Walks the player to a room and waits until they arrive.
 * @param mission The mission.
 * @param room Where to go.
 */
function walk(mission: Mission, room: Parameters<Mission['walkTo']>[0]): void {
  mission.walkTo(room)
  run(mission, 10)
}

/**
 * Walks the player to a room, stepping the mission only until they arrive, as a player in a hurry would.
 * @param mission The mission.
 * @param room Where to go.
 */
function hurryTo(mission: Mission, room: RoomId): void {
  mission.walkTo(room)
  for (let time = 0; mission.here !== room; time += Mission.STEP_SECONDS) {
    if (time > 60 || mission.outcome !== null) {
      throw new Error(`The player never reached ${room}`)
    }
    mission.step(Mission.STEP_SECONDS)
  }
}

/**
 * Holds a job down until it ends on its own, as a sealed leak or a dry room ends it, and returns how long it took.
 * @param mission The mission.
 * @param action The job.
 */
function holdUntilDone(mission: Mission, action: HeldAction): number {
  const blocker = mission.blocker(action)
  if (blocker !== null) {
    throw new Error(`The ${action.kind} job is blocked: ${blocker}`)
  }
  mission.hold(action)
  let time = 0
  for (; mission.holding !== null; time += Mission.STEP_SECONDS) {
    if (time > 300) {
      throw new Error(`The ${action.kind} job never finished`)
    }
    mission.step(Mission.STEP_SECONDS)
  }
  // The end of the mission lets go of every job too
  if (mission.outcome !== null) {
    throw new Error(`The mission ended during the ${action.kind} job: ${JSON.stringify(mission.outcome)}`)
  }
  return time
}

/**
 * Runs a mission for a while with its oxygen held at one level, as it would otherwise drain on its own.
 * @param mission The mission.
 * @param seconds How long.
 * @param oxygen The oxygen level to hold.
 * @param beforeStep Sets anything else the test holds still, before each step.
 */
function runAtOxygen(mission: Mission, seconds: number, oxygen: number, beforeStep = (): void => {}): void {
  const steps = Math.round(seconds / Mission.STEP_SECONDS)
  for (let i = 0; i < steps; i++) {
    mission.oxygen.level = oxygen
    beforeStep()
    mission.step(Mission.STEP_SECONDS)
  }
}

/**
 * The share of normal speed a job runs at, at an oxygen level, from its share with no oxygen left.
 * @param mission The mission, for its oxygen red mark.
 * @param oxygen The oxygen level.
 * @param shareAtZero The job's share of normal speed with no oxygen left.
 */
function speedAt(mission: Mission, oxygen: number, shareAtZero: number): number {
  const strength = Math.max(0, 1 - oxygen / mission.balance.oxygenWarning)
  return 1 - strength * (1 - shareAtZero)
}

describe('Mission', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should start the player in the control room with the boat at the map start', () => {
    const mission = testMission()

    expect(mission.here).toBe('control')
    expect(mission.body.x).toBe(mission.map.start.x)
    expect(mission.outcome).toBeNull()
  })

  describe('room actions', () => {
    it('should only take actions from the room they belong to', () => {
      const mission = testMission()

      mission.turnPowerValve(Math.PI * 2)
      expect(mission.reactor.power).toBe(mission.balance.startPower)

      walk(mission, 'engine')
      mission.turnPowerValve(Math.PI * 2)
      expect(mission.reactor.power).toBeGreaterThan(mission.balance.startPower)

      mission.setThrust('full')
      expect(mission.helm.thrustNotch).toBe('stop')
    })

    it('should not act while the player is walking', () => {
      const mission = testMission()

      mission.walkTo('engine')
      mission.step(Mission.STEP_SECONDS)
      mission.setThrust('full')

      expect(mission.helm.thrustNotch).toBe('stop')
    })

    it('should keep the boat moving on its levers while the player is elsewhere', () => {
      const mission = testMission()
      walk(mission, 'pilot')
      mission.setThrust('full')

      walk(mission, 'engine')
      const x = mission.body.x
      run(mission, 2)

      expect(mission.body.x).toBeGreaterThan(x)
    })
  })

  describe('armTarget', () => {
    /**
     * A solo mission on the Kestrel trench, whose shelf holds two methane deposits within one reach of each other.
     */
    function kestrelMission(): Mission {
      return new Mission({
        layout: KESTREL_TRENCH,
        crewSize: 1,
        seed: 1,
      })
    }

    it('should aim the arm at the nearest deposit in reach, and at none while nothing is in reach', () => {
      const mission = kestrelMission()
      expect(mission.armTarget).toBeNull()

      mission.body.x = 137.5
      mission.body.y = 230
      const distances = mission.depositsInReach.map((deposit) => Math.hypot(deposit.x - mission.body.x, deposit.y - mission.body.y))
      expect(distances).toHaveLength(2)

      const target = mission.armTarget
      expect(target).not.toBeNull()
      expect(Math.hypot((target?.x ?? 0) - mission.body.x, (target?.y ?? 0) - mission.body.y)).toBe(Math.min(...distances))
    })

    it('should keep aiming at the deposit being extracted while it stays in reach, though another comes nearer', () => {
      const mission = kestrelMission()
      mission.standIn('mining')
      mission.body.x = 137.5
      mission.body.y = 230
      const first = mission.armTarget
      if (first === null) {
        throw new Error('No deposit in reach')
      }
      const other = mission.depositsInReach.find((deposit) => deposit.id !== first.id)
      if (other === undefined) {
        throw new Error('No second deposit in reach')
      }

      mission.hold({
        kind: 'extract',
        depositId: first.id,
      })
      mission.body.x = first.x + (other.x - first.x) * 0.6
      mission.body.y = first.y + (other.y - first.y) * 0.6 - 10

      expect(mission.depositsInReach.map((deposit) => deposit.id)).toContain(first.id)
      expect(mission.armTarget?.id).toBe(first.id)

      mission.release()
      expect(mission.armTarget?.id).toBe(other.id)
    })

    it('should turn a held Extract to the deposit left in reach once the one being extracted drifts out of reach', () => {
      const mission = kestrelMission()
      mission.standIn('mining')
      mission.body.x = 137.5
      mission.body.y = 230
      const first = mission.armTarget
      if (first === null) {
        throw new Error('No deposit in reach')
      }
      const other = mission.depositsInReach.find((deposit) => deposit.id !== first.id)
      if (other === undefined) {
        throw new Error('No second deposit in reach')
      }

      mission.hold({
        kind: 'extract',
        depositId: first.id,
      })
      mission.body.x = other.x
      mission.body.y = other.y - 10
      expect(mission.depositsInReach.map((deposit) => deposit.id)).toEqual([other.id])
      run(mission, 0.1)

      const target = {
        kind: 'extract',
        depositId: other.id,
      } as const
      expect(mission.holding).toEqual(target)
      expect(mission.working).toEqual(target)
      expect(mission.isHolding(target)).toBe(true)
    })

    it('should aim at the next deposit in reach once the nearest is in the hold', () => {
      const mission = kestrelMission()
      mission.body.x = 137.5
      mission.body.y = 230
      const first = mission.armTarget
      if (first === null) {
        throw new Error('No deposit in reach')
      }

      first.extracted = true

      expect(mission.armTarget).not.toBeNull()
      expect(mission.armTarget?.id).not.toBe(first.id)
    })
  })

  describe('walkTo', () => {
    it('should report the arrival once the walk is over, and nothing for a walk to the room the player is in', () => {
      const mission = testMission()

      const arrivals = () => mission.takeEvents().filter((event) => event.kind === 'arrived')

      mission.walkTo('control')
      mission.walkTo('engine')
      run(mission, 0.5)
      expect(arrivals()).toEqual([])

      run(mission, 10)
      expect(arrivals()).toEqual([
        {
          kind: 'arrived',
          room: 'engine',
          member: 0,
        },
      ])
    })

    it('should land a foot on each stride of a walk, left and right in turn, and none standing', () => {
      const mission = testMission()
      const footsteps = () => mission.takeEvents().filter((event) => event.kind === 'footstep')

      // Five rooms at 0.6 s each: a foot as the walk sets off on a stride (a walk strides when the mission clock,
      // counted in sevenths of a second, is even), then one every 2/7 s until the arrival 3 s later
      mission.walkTo('engine')
      run(mission, 3.5)
      const landed = footsteps()
      expect(landed).toHaveLength(11)
      expect(landed.map((event) => event.kind === 'footstep' ? event.foot : null)).toEqual([
        'left',
        'right',
        'left',
        'right',
        'left',
        'right',
        'left',
        'right',
        'left',
        'right',
        'left',
      ])

      run(mission, 2)
      expect(footsteps()).toEqual([])
    })
  })

  describe('standIn', () => {
    it('should stand the player in a room at once, with no walk under way and nothing held', () => {
      const mission = testMission()
      mission.hold({
        kind: 'oxygen',
      })

      mission.standIn('mining')

      expect(mission.here).toBe('mining')
      expect(mission.crew.walking).toBe(false)
      expect(mission.holding).toBeNull()
      run(mission, 1)
      expect(mission.takeEvents().filter((event) => event.kind === 'arrived' || event.kind === 'footstep')).toEqual([])
    })

    it('should leave the player where they are once the mission has ended', () => {
      const mission = testMission()
      mission.end({
        kind: 'lost',
        cause: 'flooded',
      })

      mission.standIn('mining')

      expect(mission.here).toBe('control')
    })
  })

  describe('walkSecondsPerRoom', () => {
    it('should walk slower with the welder or the extinguisher in hand, and at the usual pace with the pump or empty hands, at every crew size', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        for (const [
          tool,
          slower,
        ] of [
            [
              'welder',
              true,
            ],
            [
              'extinguisher',
              true,
            ],
            [
              'pump',
              false,
            ],
          ] as const) {
          const mission = testMission(crewSize)
          walk(mission, 'damage')
          const usual = mission.walkSecondsPerRoom
          expect(usual).toBe(mission.balance.walkSecondsPerRoom)
          expect(mission.takeTool(tool)).toBe(true)

          expect(mission.walkSecondsPerRoom).toBeCloseTo(usual * TOOL_WALK_FACTORS[tool])
          expect(mission.walkSecondsPerRoom > usual).toBe(slower)

          // One room's walk at the usual pace leaves a heavy tool's carrier still on the way
          mission.walkTo('maintenance')
          run(mission, usual + Mission.STEP_SECONDS)
          expect(mission.here).toBe(slower ? null : 'maintenance')
          run(mission, mission.walkSecondsPerRoom)
          expect(mission.here).toBe('maintenance')
        }
      }
    })
  })

  describe('takeTool', () => {
    it('should report a tool taken, and nothing when it cannot be taken', () => {
      const mission = testMission()
      walk(mission, 'damage')
      mission.takeEvents()

      expect(mission.takeTool('welder')).toBe(true)
      expect(mission.takeTool('welder')).toBe(false)

      expect(mission.takeEvents()).toEqual([
        {
          kind: 'taken',
          tool: 'welder',
          member: 0,
        },
      ])
    })

    it('should put the tool in hand back on the rack to take another, telling both', () => {
      const mission = testMission()
      walk(mission, 'damage')
      mission.takeTool('welder')
      mission.takeEvents()

      expect(mission.takeTool('pump')).toBe(true)

      expect(mission.crew.tools).toEqual(['pump'])
      expect(mission.toolsOffRack).toEqual(['pump'])
      expect(mission.takeEvents()).toEqual([
        {
          kind: 'returned',
          tool: 'welder',
          member: 0,
        },
        {
          kind: 'taken',
          tool: 'pump',
          member: 0,
        },
      ])
    })

    it('should keep the tool in hand when the one asked for is in a crewmate\'s hands', () => {
      const mission = crewMission(2)
      placeMember(mission, 0, 'damage')
      placeMember(mission, 1, 'damage')
      expect(mission.apply(1, {
        kind: 'takeTool',
        tool: 'pump',
      })).toBe(true)
      mission.takeTool('welder')
      mission.takeEvents()

      expect(mission.takeTool('pump')).toBe(false)

      expect(mission.crew.tools).toEqual(['welder'])
      expect(mission.takeEvents()).toEqual([])
    })

    it('should not swap tools outside damage control', () => {
      const mission = testMission()
      walk(mission, 'damage')
      mission.takeTool('welder')
      walk(mission, 'control')
      mission.takeEvents()

      expect(mission.takeTool('pump')).toBe(false)

      expect(mission.crew.tools).toEqual(['welder'])
      expect(mission.takeEvents()).toEqual([])
    })
  })

  describe('returnTool', () => {
    it('should report a tool put back, and nothing for a tool not in hand', () => {
      const mission = testMission()
      walk(mission, 'damage')
      mission.takeTool('welder')
      mission.takeEvents()

      mission.returnTool('pump')
      mission.returnTool('welder')
      mission.returnTool('welder')

      expect(mission.takeEvents()).toEqual([
        {
          kind: 'returned',
          tool: 'welder',
          member: 0,
        },
      ])
    })
  })

  describe('turnVentValve', () => {
    it('should report the part of a turn that let steam out, with the pressure left and its share of the bursting pressure, and the part past empty as a dry turn', () => {
      const mission = testMission()
      walk(mission, 'engine')
      mission.takeEvents()
      mission.reactor.pressure = mission.balance.ventPerTurn * 1.5

      mission.turnVentValve(-Math.PI * 2)
      mission.turnVentValve(Math.PI * 2)
      mission.turnVentValve(-Math.PI)

      const events = mission.takeEvents()
      expect(events.map((event) => event.kind)).toEqual([
        'vented',
        'vented',
        'turnedDry',
        'turnedDry',
      ])
      const [
        whole,
        half,
        pastEmpty,
        dry,
      ] = events
      expect(whole?.kind === 'vented' && whole.turn).toBeCloseTo(Math.PI * 2)
      expect(whole?.kind === 'vented' && whole.pressure).toBeCloseTo(mission.balance.ventPerTurn * 0.5)
      expect(whole?.kind === 'vented' && whole.fullness).toBeCloseTo(mission.balance.ventPerTurn * 0.5 / mission.balance.pressureLimit)
      expect(half?.kind === 'vented' && half.turn).toBeCloseTo(Math.PI)
      expect(half?.kind === 'vented' && half.pressure).toBe(0)
      expect(half?.kind === 'vented' && half.fullness).toBe(0)
      expect(pastEmpty?.kind === 'turnedDry' && pastEmpty.turn).toBeCloseTo(Math.PI)
      expect(dry?.kind === 'turnedDry' && dry.turn).toBeCloseTo(Math.PI)
      expect(dry?.kind === 'turnedDry' && dry.member).toBe(mission.localMember)
    })

    it('should report no dry turn for a turn that let out all the steam it could', () => {
      const mission = testMission()
      walk(mission, 'engine')
      mission.takeEvents()
      mission.reactor.pressure = mission.balance.ventPerTurn * 2

      for (let i = 0; i < 100; i++) {
        mission.turnVentValve(Math.PI / 50)
      }

      expect(mission.takeEvents().map((event) => event.kind)).not.toContain('turnedDry')
    })
  })

  describe('working', () => {
    it('should name the held action only while it can work', () => {
      const mission = testMission()
      expect(mission.working).toBeNull()

      mission.hold({
        kind: 'oxygen',
      })
      expect(mission.working).toBeNull()

      walk(mission, 'maintenance')
      mission.oxygen.level = 50
      mission.hold({
        kind: 'oxygen',
      })
      expect(mission.working).toEqual({
        kind: 'oxygen',
      })

      mission.oxygen.level = 100
      expect(mission.working).toBeNull()
    })
  })

  describe('workingAt', () => {
    it('should name a crewmate\'s held action while it can work, and nothing for a crew member there isn\'t', () => {
      const mission = crewMission(2)
      mission.apply(1, {
        kind: 'walk',
        room: 'maintenance',
      })
      run(mission, 10)
      mission.oxygen.level = 50
      mission.apply(1, {
        kind: 'hold',
        action: {
          kind: 'oxygen',
        },
      })

      expect(mission.workingAt(1)).toEqual({
        kind: 'oxygen',
      })
      expect(mission.workingAt(0)).toBeNull()
      expect(mission.workingAt(2)).toBeNull()

      mission.oxygen.level = 100
      expect(mission.workingAt(1)).toBeNull()
    })
  })

  describe('ping', () => {
    it('should cost energy, show the mine ahead, and wait for the cooldown', () => {
      const mission = testMission()
      walk(mission, 'control')
      mission.body.x = 250
      const battery = mission.grid.battery

      expect(mission.ping()).toBe(true)
      expect(mission.grid.battery).toBeCloseTo(battery - mission.balance.sonarPingEnergy)
      expect(mission.sonar.returns.some((echo) => echo.kind === 'mine')).toBe(true)
      expect(mission.ping()).toBe(false)
    })

    it('should start the scope at its first range of 100 m, and turn the range switch only to one of its stops, from the control room', () => {
      const mission = testMission()
      expect(mission.sonar.scopeRange).toBe(100)
      expect(SONAR_SCOPE_RANGES).toEqual([
        50,
        100,
        150,
        200,
      ])

      walk(mission, 'damage')
      mission.setSonarScope(200)
      expect(mission.sonar.scopeRange).toBe(100)

      walk(mission, 'control')
      mission.setSonarScope(120)
      expect(mission.sonar.scopeRange).toBe(100)
      mission.setSonarScope(200)
      expect(mission.sonar.scopeRange).toBe(200)

      walk(mission, 'damage')
      run(mission, 1)
      expect(mission.sonar.scopeRange).toBe(200)
    })

    it('should ping again once the sonar has stood ready a moment while the Auto switch is up, and wait once it is down', () => {
      const mission = testMission()
      walk(mission, 'control')
      mission.takeEvents()
      const pings = (): number => mission.takeEvents().filter((event) => event.kind === 'ping').length

      mission.setSonarAuto(true)
      run(mission, 0.1)
      expect(pings()).toBe(1)
      run(mission, mission.balance.sonarCooldown + mission.balance.sonarAutoHoldSeconds)
      expect(pings()).toBe(1)

      mission.setSonarAuto(false)
      run(mission, mission.balance.sonarCooldown * 2)
      expect(pings()).toBe(0)
    })

    it('should hold the sonar ready a moment before the Auto switch pings again, so the ping button\'s ring shows full', () => {
      const mission = testMission()
      walk(mission, 'control')
      mission.takeEvents()
      const pings = (): number => mission.takeEvents().filter((event) => event.kind === 'ping').length
      mission.setSonarAuto(true)
      mission.step(Mission.STEP_SECONDS)
      expect(pings()).toBe(1)

      run(mission, mission.balance.sonarCooldown + 0.05)
      expect(mission.sonar.ready).toBe(true)
      expect(pings()).toBe(0)
      run(mission, mission.balance.sonarAutoHoldSeconds - 0.15)
      expect(pings()).toBe(0)
      run(mission, 0.2)
      expect(pings()).toBe(1)
    })

    it('should hold the sonar ready a moment after its power comes back before the Auto switch pings, as its ring was dark', () => {
      const mission = testMission()
      walk(mission, 'control')
      mission.disconnectBattery()
      mission.setSonarAuto(true)
      run(mission, mission.balance.sonarCooldown * 2)
      mission.takeEvents()
      const pings = (): number => mission.takeEvents().filter((event) => event.kind === 'ping').length

      mission.grid.reconnect()
      run(mission, mission.balance.sonarAutoHoldSeconds - 0.1)
      expect(pings()).toBe(0)
      run(mission, 0.2)
      expect(pings()).toBe(1)
    })

    it('should throw the Auto switch only from the control room, and auto-ping only while the player is there with power and charge', () => {
      const mission = testMission()
      walk(mission, 'damage')
      mission.setSonarAuto(true)
      expect(mission.sonar.auto).toBe(false)

      walk(mission, 'control')
      mission.setSonarAuto(true)
      walk(mission, 'damage')
      mission.takeEvents()
      run(mission, mission.balance.sonarCooldown * 2)
      expect(mission.takeEvents().some((event) => event.kind === 'ping')).toBe(false)

      walk(mission, 'control')
      mission.disconnectBattery()
      mission.takeEvents()
      run(mission, mission.balance.sonarCooldown * 2)
      expect(mission.takeEvents().some((event) => event.kind === 'ping')).toBe(false)

      mission.grid.reconnect()
      mission.grid.battery = mission.balance.sonarPingEnergy / 2
      mission.reactor.fuel = 0
      run(mission, 0.1)
      expect(mission.takeEvents().some((event) => event.kind === 'ping')).toBe(false)
    })

    it('should not ping while the battery is disconnected', () => {
      const mission = testMission()
      walk(mission, 'control')
      mission.disconnectBattery()

      expect(mission.ping()).toBe(false)
    })

    it('should pay for a ping from the battery without ever adding to the load', () => {
      const mission = testMission()
      walk(mission, 'control')
      mission.helm.setThrust('full')
      run(mission, 4.5)
      mission.grid.battery = 100
      const load = mission.grid.load

      expect(mission.ping()).toBe(true)
      expect(mission.grid.battery).toBeCloseTo(100 - mission.balance.sonarPingEnergy)
      for (let time = 0; time < 1; time += Mission.STEP_SECONDS) {
        mission.step(Mission.STEP_SECONDS)
        expect(mission.grid.load).toBeCloseTo(load)
      }
    })
  })

  describe('battery breaker', () => {
    /**
     * Stands the player in maintenance with the oxygen generator held, after running at full thrust and throwing Rise,
     * so the trim blows the tanks at full speed: three heavy draws at once.
     * @param mission The mission.
     */
    function drawThreeHeavyThings(mission: Mission): void {
      mission.standIn('maintenance')
      mission.oxygen.level = mission.balance.oxygenWarning
      mission.helm.setThrust('full')
      run(mission, 4.5)
      mission.grid.battery = 100
      // Thrown to Rise, the trim blows the tanks at full speed until the boat climbs
      mission.helm.setBallast('rise')
      mission.hold({
        kind: 'oxygen',
      })
    }

    it('should disconnect a solo boat at full thrust while the tanks blow and the oxygen generator runs, keeping the charge', () => {
      const mission = testMission()
      drawThreeHeavyThings(mission)
      mission.takeEvents()

      run(mission, mission.balance.overloadGraceSeconds + 0.2)

      expect(mission.grid.disconnectSeed).not.toBeNull()
      expect(mission.powered).toBe(false)
      expect(mission.grid.battery).toBeGreaterThan(90)
      expect(mission.takeEvents().filter((event) => event.kind === 'disconnected')).toHaveLength(1)
    })

    it('should not disconnect a solo boat at full thrust while the tanks blow, nor while the oxygen generator runs', () => {
      const rising = testMission()
      rising.helm.setThrust('full')
      run(rising, 4.5)
      rising.helm.setBallast('rise')
      run(rising, 3)
      expect(rising.powered).toBe(true)

      const generating = testMission()
      generating.standIn('maintenance')
      generating.oxygen.level = generating.balance.oxygenWarning
      generating.helm.setThrust('full')
      generating.hold({
        kind: 'oxygen',
      })
      run(generating, 6)
      expect(generating.holding).not.toBeNull()
      expect(generating.powered).toBe(true)
    })

    it('should leave the overload to the host without authority', () => {
      const mission = new Mission({
        layout: TEST_SEA,
        crewSize: 2,
        seed: 1,
        crewMembers: 2,
        authority: false,
      })
      drawThreeHeavyThings(mission)

      run(mission, 1)

      expect(mission.grid.disconnectSeed).toBeNull()
    })

    it('should cut every system off while disconnected, the battery charging all the while', () => {
      const mission = testMission()
      walk(mission, 'maintenance')
      mission.oxygen.level = mission.balance.oxygenWarning
      mission.helm.thrustNotch = 'full'
      mission.helm.actualThrust = 1
      mission.grid.battery = 50

      mission.disconnectBattery()
      const output = mission.reactor.output
      run(mission, 1)

      expect(output).toBeGreaterThan(0)
      expect(mission.grid.battery).toBeCloseTo(50 + output * 1, 0)
      expect(mission.grid.load).toBe(0)
      expect(mission.propellerThrust).toBe(0)
      expect(mission.blocker({
        kind: 'oxygen',
      })).toBe('No power: the battery is disconnected')
    })

    it('should add the dev drawer\'s extra load to the draw, dipping the lights and then disconnecting the battery', () => {
      const mission = testMission()
      run(mission, 0.5)
      const idle = mission.grid.load

      mission.extraLoad = mission.balance.brownoutLoad
      run(mission, 0.5)
      expect(mission.grid.load).toBeCloseTo(idle + mission.balance.brownoutLoad)
      expect(mission.grid.nearOverload).toBe(true)
      expect(mission.powered).toBe(true)

      mission.extraLoad = mission.balance.breakerLoadLimit
      run(mission, mission.balance.overloadGraceSeconds + 0.2)
      expect(mission.grid.disconnectSeed).not.toBeNull()
    })

    it('should report a disconnect only once', () => {
      const mission = testMission()
      mission.takeEvents()

      mission.disconnectBattery()
      mission.disconnectBattery()

      expect(mission.takeEvents()).toEqual([
        {
          kind: 'disconnected',
        },
      ])
    })

    it('should let the player reconnect the battery only in the engine room, reporting it once', () => {
      const mission = testMission()
      mission.disconnectBattery()
      const seed = puzzleSeed(mission)
      mission.takeEvents()

      mission.reconnectBattery(seed)
      expect(mission.powered).toBe(false)

      walk(mission, 'engine')
      mission.reconnectBattery(seed)
      mission.reconnectBattery(seed)
      expect(mission.powered).toBe(true)
      expect(mission.takeEvents().filter((event) => event.kind === 'reconnected')).toEqual([
        {
          kind: 'reconnected',
          member: 0,
        },
      ])
    })

    it('should refuse a reconnect for a puzzle solved before the battery tripped again', () => {
      const mission = testMission()
      walk(mission, 'engine')
      mission.disconnectBattery()
      const solved = puzzleSeed(mission)
      mission.grid.reconnect()
      mission.disconnectBattery()
      const fresh = puzzleSeed(mission)
      expect(fresh).not.toBe(solved)

      mission.reconnectBattery(solved)
      expect(mission.powered).toBe(false)

      mission.reconnectBattery(fresh)
      expect(mission.powered).toBe(true)
    })

    it('should stop thrust while the battery is disconnected', () => {
      const mission = testMission()
      walk(mission, 'pilot')
      mission.setThrust('full')
      mission.disconnectBattery()

      run(mission, 3)

      expect(mission.body.velocityX).toBe(0)
    })

    it('should give the puzzle that reconnects the battery four wires more than the crew size, at every crew size', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        expect(testMission(crewSize).wiresPerBreaker).toBe(crewSize + 4)
      }
    })
  })

  describe('chart mark', () => {
    it('should start the pencil mark at the start and keep it where the player puts it, on the paper', () => {
      const mission = testMission()
      expect(mission.chartMark).toEqual(mission.map.start)

      mission.moveChartMark({
        x: 300,
        y: 60,
      })
      run(mission, 3)
      expect(mission.chartMark).toEqual({
        x: 300,
        y: 60,
      })

      mission.moveChartMark({
        x: -40,
        y: mission.map.height + 500,
      })
      expect(mission.chartMark).toEqual({
        x: 0,
        y: mission.map.height,
      })
    })

    it('should move the pencil mark only from the control room, and keep it while the player is away', () => {
      const mission = testMission()
      mission.moveChartMark({
        x: 300,
        y: 60,
      })
      walk(mission, 'damage')

      mission.moveChartMark({
        x: 100,
        y: 20,
      })
      walk(mission, 'control')

      expect(mission.chartMark).toEqual({
        x: 300,
        y: 60,
      })
    })
  })

  describe('held actions', () => {
    it('should run the oxygen generator while held in maintenance', () => {
      const mission = testMission()
      walk(mission, 'maintenance')
      mission.oxygen.level = 50

      mission.hold({
        kind: 'oxygen',
      })
      run(mission, 1)
      mission.release()

      expect(mission.oxygen.level).toBeGreaterThan(53)
    })

    it('should draw the oxygen generator\'s flat rate however low the supply has fallen', () => {
      const loads = [
        90,
        10,
      ].map((level) => {
        const mission = testMission()
        walk(mission, 'maintenance')
        mission.grid.battery = 100
        run(mission, 0.2)
        const idle = mission.grid.load
        mission.oxygen.level = level

        mission.hold({
          kind: 'oxygen',
        })
        run(mission, 0.2)

        return mission.grid.load - idle
      })

      expect(loads[0]).toBeCloseTo(testMission().balance.oxygenDraw)
      expect(loads[1]).toBeCloseTo(testMission().balance.oxygenDraw)
    })

    it('should keep the oxygen generator and the hydraulic pump going up to raised capacities, and stop them there', () => {
      const mission = testMission()
      walk(mission, 'maintenance')
      Object.assign(mission.balance, {
        oxygenCapacity: 150,
        hydraulicsCapacity: 150,
      } satisfies Partial<Balance>)
      mission.oxygen.level = 100
      mission.hydraulics.pressure = 100
      const oxygen = {
        kind: 'oxygen',
      } as const
      const hydraulics = {
        kind: 'hydraulics',
      } as const

      expect(mission.blocker(oxygen)).toBeNull()
      expect(mission.blocker(hydraulics)).toBeNull()

      mission.oxygen.level = 150
      mission.hydraulics.pressure = 150

      expect(mission.blocker(oxygen)).toBe('The supply is full')
      expect(mission.blocker(hydraulics)).toBe('The pressure is full')
    })

    it('should explain why a held action is blocked', () => {
      const mission = testMission()
      const leak = mission.hull.openLeak('engine')

      expect(mission.blocker({
        kind: 'oxygen',
      })).toBe('Only from maintenance')
      walk(mission, 'engine')
      expect(mission.blocker({
        kind: 'weld',
        leakId: leak.id,
      })).toBe('No welder in hand')
      expect(mission.blocker({
        kind: 'burn',
      })).toBe('No methane in the hold')
      expect(mission.blocker({
        kind: 'dump',
        resource: 'gold',
      })).toBe('No gold in the hold')
      mission.cargo.add('methane')
      mission.cargo.add('gold')
      expect(mission.blocker({
        kind: 'burn',
      })).toBe('Only from the mining room')
      expect(mission.blocker({
        kind: 'dump',
        resource: 'gold',
      })).toBe('Only from the mining room')
    })

    it('should seal a leak with the welder fetched from damage control', () => {
      const mission = testMission()
      const leak = mission.hull.openLeak('engine')
      walk(mission, 'damage')
      expect(mission.takeTool('welder')).toBe(true)
      walk(mission, 'engine')
      // Pumped dry, so the weld takes its plain time
      mission.hull.water.engine = 0

      mission.hold({
        kind: 'weld',
        leakId: leak.id,
      })
      run(mission, mission.balance.weldSeconds + 0.2)

      expect(mission.hull.leaks).toHaveLength(0)
      expect(mission.holding).toBeNull()
      expect(mission.takeEvents().some((event) => event.kind === 'sealed')).toBe(true)
    })

    it('should weld slower while water stands deep in the leak\'s room', () => {
      const dry = testMission()
      const deep = testMission()
      for (const mission of [
        dry,
        deep,
      ]) {
        const leak = mission.hull.openLeak('engine')
        walk(mission, 'damage')
        mission.takeTool('welder')
        walk(mission, 'engine')
        mission.hold({
          kind: 'weld',
          leakId: leak.id,
        })
      }
      dry.hull.water.engine = 0
      deep.hull.water.engine = deep.balance.weldHalfSpeedWater

      run(dry, dry.balance.weldSeconds + 0.2)
      run(deep, deep.balance.weldSeconds + 0.2)

      expect(dry.hull.leaks).toHaveLength(0)
      expect(deep.hull.leaks).toHaveLength(1)
    })

    it('should put out a fire with the extinguisher', () => {
      const mission = testMission()
      walk(mission, 'damage')
      mission.takeTool('extinguisher')
      const fire = mission.fireWatch.ignite('damage')

      mission.hold({
        kind: 'extinguish',
        fireId: fire.id,
      })
      run(mission, 3)

      expect(mission.fireWatch.fires).toHaveLength(0)
    })

    it('should mine a deposit in reach only while the boat is steady', () => {
      const mission = testMission()
      const deposit = first(mission.deposits)
      mission.body.x = deposit.x
      mission.body.y = deposit.y - 10
      walk(mission, 'mining')
      mission.body.velocityX = 3

      expect(mission.blocker({
        kind: 'extract',
        depositId: deposit.id,
      })).toBe('Too fast to mine')

      mission.body.velocityX = 0
      mission.hold({
        kind: 'extract',
        depositId: deposit.id,
      })
      run(mission, mission.extractTime('gold') + 0.2)

      expect(deposit.extracted).toBe(true)
      expect(mission.cargo.units.gold).toBe(1)
      expect(mission.weights.cargo).toBe(RESOURCE_BALANCE.gold.mass)
      expect(mission.weights.cargoByResource.gold).toBe(RESOURCE_BALANCE.gold.mass)
    })

    it('should let go when the player walks away', () => {
      const mission = testMission()
      walk(mission, 'maintenance')
      mission.hold({
        kind: 'oxygen',
      })

      mission.walkTo('engine')

      expect(mission.holding).toBeNull()
    })

    it('should burn methane from the hold into fuel, from the mining room', () => {
      const mission = testMission()
      mission.cargo.add('methane')
      mission.reactor.fuel = 50
      walk(mission, 'mining')

      mission.hold({
        kind: 'burn',
      })
      run(mission, mission.balance.burnSecondsPerUnit + 0.1)

      expect(mission.cargo.units.methane).toBe(0)
      expect(mission.reactor.fuel).toBeGreaterThan(50 + mission.balance.fuelPerMethane - 2)
    })

    it('should dump one unit of the held resource each time its time per unit passes, lightening the hold, at every crew size', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const mission = testMission(crewSize)
        mission.cargo.add('gold')
        mission.cargo.add('gold')
        mission.cargo.add('methane')
        walk(mission, 'mining')
        mission.takeEvents()
        const weight = mission.weights.cargo

        mission.hold({
          kind: 'dump',
          resource: 'gold',
        })
        run(mission, mission.balance.dumpSecondsPerUnit - 0.1)
        expect(mission.cargo.units.gold).toBe(2)

        run(mission, 0.2)
        expect(mission.cargo.units.gold).toBe(1)
        expect(mission.weights.cargo).toBeCloseTo(weight - RESOURCE_BALANCE.gold.mass, 1)
        expect(mission.takeEvents().filter((event) => event.kind === 'dumped')).toEqual([
          {
            kind: 'dumped',
            resource: 'gold',
            member: 0,
          },
        ])

        run(mission, mission.balance.dumpSecondsPerUnit * 2)
        expect(mission.cargo.units.gold).toBe(0)
        expect(mission.cargo.units.methane).toBe(1)
        expect(mission.working).toBeNull()
      }
    })

    it('should carry a dump\'s work over a pause on the same resource, and start afresh on another', () => {
      const mission = testMission()
      mission.cargo.add('gold')
      mission.cargo.add('gold')
      mission.cargo.add('methane')
      walk(mission, 'mining')
      const half = mission.balance.dumpSecondsPerUnit / 2 + 0.05
      const holdFor = (resource: 'gold' | 'methane') => {
        mission.hold({
          kind: 'dump',
          resource: resource,
        })
        run(mission, half)
        mission.release()
      }

      holdFor('gold')
      holdFor('gold')
      expect(mission.cargo.units.gold).toBe(1)

      holdFor('methane')
      holdFor('gold')
      expect(mission.cargo.units.gold).toBe(1)
      expect(mission.cargo.units.methane).toBe(1)
    })
  })

  describe('jobs done by hand', () => {
    it('should burn methane during a blackout with empty tanks, so the reactor can restart', () => {
      const mission = testMission()
      mission.cargo.add('methane')
      walk(mission, 'mining')
      mission.reactor.fuel = 0
      mission.grid.battery = 0
      mission.grid.blackout = true

      mission.hold({
        kind: 'burn',
      })
      run(mission, mission.balance.burnSecondsPerUnit + 0.2)

      expect(mission.cargo.units.methane).toBe(0)
      expect(mission.reactor.fuel).toBeGreaterThan(0)
      expect(mission.outcome).toBeNull()
    })

    it('should dump cargo during a blackout', () => {
      const mission = testMission()
      mission.cargo.add('platinum')
      walk(mission, 'mining')
      mission.grid.battery = 0
      mission.grid.blackout = true

      mission.hold({
        kind: 'dump',
        resource: 'platinum',
      })
      run(mission, mission.balance.dumpSecondsPerUnit + 0.1)

      expect(mission.cargo.units.platinum).toBe(0)
    })

    it('should put out a fire during a blackout', () => {
      const mission = testMission()
      walk(mission, 'damage')
      mission.takeTool('extinguisher')
      const fire = mission.fireWatch.ignite('damage')
      mission.grid.battery = 0
      mission.grid.blackout = true

      mission.hold({
        kind: 'extinguish',
        fireId: fire.id,
      })
      run(mission, 0.5)

      expect(fire.size).toBeLessThan(mission.balance.fireStartIntensity)
    })

    it('should pump water out during a blackout', () => {
      const mission = testMission()
      walk(mission, 'damage')
      mission.takeTool('pump')
      mission.hull.water.damage = 30
      mission.grid.battery = 0
      mission.grid.blackout = true

      mission.hold({
        kind: 'pump',
      })
      run(mission, 1)

      expect(mission.hull.water.damage).toBeLessThan(30)
    })

    it('should draw nothing from the battery while pumping', () => {
      const idle = testMission()
      const pumping = testMission()
      for (const mission of [
        idle,
        pumping,
      ]) {
        walk(mission, 'damage')
        mission.takeTool('pump')
        mission.hull.water.damage = 30
        mission.grid.battery = 50
        // The trim would blow the tanks as the pumped boat lightens: with no hydraulic pressure they stay still, so only the pump could draw
        mission.hydraulics.pressure = 0
      }

      pumping.hold({
        kind: 'pump',
      })
      run(idle, 2)
      run(pumping, 2)

      expect(pumping.hull.water.damage).toBeLessThan(30)
      expect(pumping.grid.battery).toBeCloseTo(idle.grid.battery)
    })
  })

  describe('pump', () => {
    const PUMP = {
      kind: 'pump',
    } as const

    it('should pump only with the pump in hand, in a room with water', () => {
      const mission = testMission()
      mission.hull.water.maintenance = 30
      walk(mission, 'maintenance')

      expect(mission.blocker(PUMP)).toBe('No pump in hand')
      walk(mission, 'damage')
      expect(mission.takeTool('pump')).toBe(true)
      expect(mission.blocker(PUMP)).toBe('The room is dry')
      walk(mission, 'maintenance')
      expect(mission.blocker(PUMP)).toBeNull()
      mission.hull.water.maintenance = 0
      expect(mission.blocker(PUMP)).toBe('The room is dry')
    })

    it('should pump the room the player stands in for as long as the button is held, and stop on release', () => {
      const mission = testMission()
      walk(mission, 'damage')
      mission.takeTool('pump')
      walk(mission, 'maintenance')
      mission.hull.water.maintenance = 60
      mission.hull.water.engine = 10

      mission.hold(PUMP)
      run(mission, 2)

      expect(mission.hull.water.maintenance).toBeCloseTo(60 - mission.balance.pumpPerSecond * 2, 0)
      expect(mission.hull.water.engine).toBe(10)
      expect(mission.isHolding(PUMP)).toBe(true)

      mission.release()
      const left = mission.hull.water.maintenance
      run(mission, 1)

      expect(mission.hull.water.maintenance).toBe(left)
    })

    it('should let go once the room is pumped dry, so new water isn\'t pumped without a press', () => {
      const mission = testMission()
      walk(mission, 'damage')
      mission.takeTool('pump')
      mission.hull.water.damage = 1

      mission.hold(PUMP)
      run(mission, 1)

      expect(mission.hull.water.damage).toBe(0)
      expect(mission.holding).toBeNull()
    })

    it('should keep pumping against an open leak, however often it catches up with the water', () => {
      const mission = testMission()
      walk(mission, 'damage')
      mission.takeTool('pump')
      mission.hull.openLeak('damage')
      mission.hull.water.damage = 1

      mission.hold(PUMP)
      run(mission, 3)

      expect(mission.isHolding(PUMP)).toBe(true)
      expect(mission.hull.water.damage).toBeLessThan(mission.balance.floodPerLeakPerSecond)
    })

    it('should hiss once for each second of pumping', () => {
      const mission = testMission()
      walk(mission, 'damage')
      mission.takeTool('pump')
      mission.hull.water.damage = 50
      mission.takeEvents()

      mission.hold(PUMP)
      run(mission, 2.5)

      expect(mission.takeEvents().filter((event) => event.kind === 'pumped')).toHaveLength(3)
    })

    it('should gain steadily on an open leak for one person pumping in a full crew, and faster alone', () => {
      const pumped = [
        1,
        MAX_CREW,
      ].map((crewSize) => {
        const mission = testMission(crewSize)
        walk(mission, 'damage')
        mission.takeTool('pump')
        walk(mission, 'maintenance')
        mission.hull.openLeak('maintenance')
        mission.hull.water.maintenance = 20

        mission.hold(PUMP)
        run(mission, 1)
        return mission.hull.water.maintenance
      })

      expect(pumped[0]).toBeLessThan(5)
      expect(pumped[1]).toBeGreaterThan(11)
      expect(pumped[1]).toBeLessThan(15)
    })

    it('should gain even on two open largest breaches for one person pumping in a full crew', () => {
      const mission = testMission(MAX_CREW)
      walk(mission, 'damage')
      mission.takeTool('pump')
      walk(mission, 'maintenance')
      mission.hull.openLeak('maintenance')
      mission.hull.openLeak('maintenance')
      mission.hull.water.maintenance = 20

      mission.hold(PUMP)
      run(mission, 5)

      expect(mission.hull.water.maintenance).toBeLessThan(20)
    })
  })

  describe('weights', () => {
    it('should start neutral, with full fuel, the tanks at their starting fill and nothing else aboard', () => {
      const mission = testMission()
      const balance = mission.balance

      const weights = mission.weights

      expect(weights.emptyBoat).toBe(balance.emptyMass)
      expect(weights.ballast).toBeCloseTo(balance.ballastStartFill * balance.ballastCapacity)
      expect(weights.fuel).toBe(balance.fuelMassAtFull)
      expect(weights.cargo).toBe(0)
      expect(weights.water).toBe(0)
      expect(weights.total).toBeCloseTo(weights.displacement)
      expect(weights.imbalance).toBeCloseTo(0)
    })

    it('should set off neutral with a crew\'s tweaked fuel, charge and hold, the gauges reading them on bigger tanks', () => {
      const mission = new Mission({
        layout: TEST_SEA,
        crewSize: 3,
        tweaks: {
          difficulty: 50,
          fuel: 150,
          battery: 150,
          hold: 200,
        },
        seed: 1,
      })

      expect(mission.reactor.fuel).toBe(150)
      expect(mission.balance.fuelCapacity).toBe(150)
      expect(mission.grid.battery).toBe(120)
      expect(mission.balance.batteryCapacity).toBe(120)
      expect(mission.weights.cargoCapacity).toBe(120)
      expect(mission.weights.fuel).toBeCloseTo(1.5 * mission.balance.fuelMassAtFull)
      expect(mission.weights.imbalance).toBeCloseTo(0)
    })

    it('should add every part up to the total, each resource and each room\'s water to its part', () => {
      const mission = testMission()
      const balance = mission.balance
      mission.cargo.add('gold')
      mission.cargo.add('methane')
      mission.hull.water.engine = 10
      mission.hull.water.pilot = 5
      mission.reactor.fuel = 40
      mission.helm.actualBallast = 0.5

      const weights = mission.weights

      const cargo = Object.values(weights.cargoByResource).reduce((sum, mass) => sum + mass, 0)
      const water = Object.values(weights.waterByRoom).reduce((sum, mass) => sum + mass, 0)
      expect(weights.cargo).toBe(RESOURCE_BALANCE.gold.mass + RESOURCE_BALANCE.methane.mass)
      expect(cargo).toBe(weights.cargo)
      expect(weights.waterByRoom.engine).toBeCloseTo(0.1 * balance.waterMassAtFull)
      expect(water).toBeCloseTo(weights.water)
      expect(weights.fuel).toBeCloseTo(0.4 * balance.fuelMassAtFull)
      expect(weights.ballast).toBeCloseTo(0.5 * balance.ballastCapacity)
      expect(weights.total).toBeCloseTo(weights.emptyBoat + weights.ballast + weights.fuel + weights.cargo + weights.water)
      expect(weights.imbalance).toBeCloseTo(weights.total - weights.displacement)
      expect(mission.mass).toBe(weights.total)
    })

    it('should give the most each part can hold', () => {
      const mission = testMission()
      const balance = mission.balance

      const weights = mission.weights

      expect(weights.ballastCapacity).toBe(balance.ballastCapacity)
      expect(weights.cargoCapacity).toBe(balance.cargoCapacity)
      expect(weights.fuelAtFull).toBe(balance.fuelMassAtFull)
      expect(weights.waterAtFull).toBe(balance.waterMassAtFull)
    })
  })

  describe('buoyancy', () => {
    it('should hold the boat\'s depth on Level as a leak floods it and as the hold fills, emptying the tanks to make up', () => {
      const leaking = testMission()
      const loaded = testMission()
      const start = leaking.body.depth
      leaking.openLeak('engine')
      loaded.cargo.add('gold')

      run(leaking, 10)
      run(loaded, 10)

      expect(leaking.weights.water).toBeGreaterThan(0)
      expect(Math.abs(leaking.body.depth - start)).toBeLessThan(1)
      expect(Math.abs(loaded.body.depth - start)).toBeLessThan(1)
      expect(leaking.helm.actualBallast).toBeLessThan(leaking.balance.ballastStartFill)
      expect(loaded.helm.actualBallast).toBeLessThan(loaded.balance.ballastStartFill)
    })

    it('should hold the boat\'s depth as fuel burns, flooding the tanks to make up', () => {
      const mission = testMission()
      const start = mission.body.depth
      mission.reactor.fuel = 50

      run(mission, 10)

      expect(Math.abs(mission.body.depth - start)).toBeLessThan(1)
      expect(mission.helm.actualBallast).toBeGreaterThan(mission.balance.ballastStartFill)
    })

    it('should let the boat sink once the tanks are empty and still can\'t make up for the flood water', () => {
      const mission = testMission()
      const start = mission.body.depth
      // A full hold and more flood water than all the water in the tanks, though not enough to lose the boat
      mission.cargo.add('platinum')
      mission.cargo.add('platinum')
      mission.cargo.add('platinum')
      mission.cargo.add('gold')
      mission.hull.water.engine = 30
      mission.hull.water.pilot = 30

      run(mission, 10)

      expect(mission.helm.actualBallast).toBe(0)
      expect(mission.body.depth).toBeGreaterThan(start + 5)
    })

    it('should dive and climb at the dive rate on the ballast lever\'s orders', () => {
      const mission = testMission()
      walk(mission, 'pilot')

      mission.setBallast('dive')
      run(mission, 20)
      expect(mission.body.velocityY).toBeCloseTo(mission.balance.diveRate, 1)

      mission.setBallast('rise')
      run(mission, 20)
      expect(mission.body.velocityY).toBeCloseTo(-mission.balance.diveRate, 1)
    })

    it('should draw energy to blow the tanks, as hard as they blow, but none to flood them', () => {
      const mission = testMission()
      walk(mission, 'pilot')
      mission.grid.battery = 100
      const idle = mission.grid.load

      // Thrown to Rise from rest, the trim blows the tanks at full speed at first
      mission.setBallast('rise')
      run(mission, 0.2)
      const blowing = mission.grid.load
      mission.setBallast('dive')
      run(mission, 2)

      expect(blowing).toBeCloseTo(idle + mission.balance.blowDraw)
      expect(mission.helm.actualBallast).toBeGreaterThan(mission.balance.ballastStartFill)
      expect(mission.grid.load).toBeCloseTo(idle)
    })

    it('should use hydraulic pressure by the water the tanks move', () => {
      const still = testMission()
      const diving = testMission()
      walk(still, 'pilot')
      walk(diving, 'pilot')
      const before = diving.helm.actualBallast
      diving.setBallast('dive')

      run(still, 2)
      run(diving, 2)

      const moved = (diving.helm.actualBallast - before) * diving.balance.ballastCapacity
      expect(moved).toBeGreaterThan(10)
      expect(still.hydraulics.pressure - diving.hydraulics.pressure).toBeCloseTo(moved * diving.balance.hydraulicsDrainPerTonne, 1)
    })

    it('should flood the tanks but not blow them while the boat has no power', () => {
      const mission = testMission()
      walk(mission, 'pilot')
      mission.disconnectBattery()
      const startFill = mission.helm.actualBallast

      mission.setBallast('rise')
      run(mission, 3)
      expect(mission.helm.actualBallast).toBe(startFill)

      mission.setBallast('dive')
      run(mission, 1)
      expect(mission.helm.actualBallast).toBeGreaterThan(startFill)
    })

    it('should never hit rock faster than the speed dial reads, however light the boat, at any crew size', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const mission = new Mission({
          layout: WALLED_SEA,
          crewSize: crewSize,
          seed: 1,
        })
        // With no hydraulic pressure the trim can't flood the empty tanks again, so the boat stays as light as it gets
        mission.hydraulics.pressure = 0
        mission.helm.actualBallast = 0

        const impacts: number[] = []
        for (let second = 0; second < 100; second++) {
          // Rise into the overhang first, then run ahead to the surface and into the wall
          if (second === 30) {
            mission.helm.setThrust('full')
            mission.helm.actualThrust = 1
          }
          run(mission, 1)
          for (const event of mission.takeEvents()) {
            if (event.kind === 'collision') {
              impacts.push(event.speed)
            }
          }
          // A hit may disconnect the battery, which would stop the thrust: the crew reconnects it at once
          mission.grid.reconnect()
        }

        // It rose into the overhang, then rammed the wall at full speed, yet no harder than the speed dial's top
        expect(impacts[0]).toBeLessThanOrEqual(mission.balance.maxVerticalSpeed)
        expect(Math.max(...impacts)).toBeGreaterThan(7)
        expect(Math.max(...impacts)).toBeLessThanOrEqual(8)
      }
    })

    it('should let a boat the trim can\'t help drift slower, and the tanks move faster, the smaller the crew', () => {
      const sunk: number[] = []
      const blown: number[] = []
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const sinking = testMission(crewSize)
        const start = sinking.body.depth
        sinking.hydraulics.pressure = 0
        sinking.cargo.add('gold')
        run(sinking, 5)
        sunk.push(sinking.body.depth - start)

        const blowing = testMission(crewSize)
        walk(blowing, 'pilot')
        blowing.setBallast('rise')
        run(blowing, 0.5)
        blown.push(blowing.balance.ballastStartFill - blowing.helm.actualBallast)
      }

      for (let i = 1; i < MAX_CREW; i++) {
        expect(sunk[i]).toBeGreaterThan(sunk[i - 1] ?? Infinity)
        expect(blown[i]).toBeLessThan(blown[i - 1] ?? 0)
      }
    })
  })

  describe('step', () => {
    it('should burst a pipe at full pressure, setting the engine room on fire and opening a leak', () => {
      const mission = testMission()
      mission.reactor.pressure = 99.99
      mission.reactor.power = 1

      mission.step(Mission.STEP_SECONDS)

      expect(mission.reactor.shutdownSeconds).toBeGreaterThan(0)
      expect(mission.fireWatch.fires.map((fire) => fire.room)).toEqual(['engine'])
      expect(mission.hull.leaks.map((leak) => leak.room)).toEqual(['engine'])
      expect(mission.hull.leaks.map((leak) => leak.size)).toEqual([mission.balance.burstLeakSize])
    })

    it('should set off a mine the boat runs into, damaging the hull and the room it hit', () => {
      const mission = testMission()
      const mine = first(mission.mines)
      mission.body.x = mine.x - 30
      mission.body.y = mine.y

      mission.step(Mission.STEP_SECONDS)

      expect(mine.detonated).toBe(true)
      expect(mission.hull.strength).toBe(100 - mission.balance.mineHullDamage)
      expect(mission.hull.leaks[0]?.room).toBe('control')
      expect(mission.fireWatch.fires[0]?.room).toBe('control')
      expect(mission.body.velocityX).toBeCloseTo(-mission.balance.mineShoveSpeed)
      expect(mission.takeEvents().some((event) => event.kind === 'mine')).toBe(true)
    })

    it('should damage the hull and disconnect the battery when the boat hits rock hard', () => {
      const mission = testMission()
      mission.body.y = 95
      mission.body.velocityY = 8

      run(mission, 0.5)

      expect(mission.hull.strength).toBeLessThan(100)
      const events = mission.takeEvents()
      const speeds = events.flatMap((event) => event.kind === 'collision' ? [event.speed] : [])
      expect(first(speeds) * mission.balance.collisionDisconnectChancePerSpeed).toBeGreaterThanOrEqual(1)
      expect(mission.grid.disconnectSeed).not.toBeNull()
      expect(events.filter((event) => event.kind === 'disconnected')).toHaveLength(1)
    })

    it('should disconnect the battery on a hit by the chance its speed gives, at every crew size', () => {
      const chance = vi.spyOn(Random.prototype, 'chance')
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const mission = testMission(crewSize)
        mission.body.y = 95
        mission.body.velocityY = 2
        chance.mockClear()

        run(mission, 0.5)

        const speeds = mission.takeEvents().flatMap((event) => event.kind === 'collision' ? [event.speed] : [])
        expect(speeds).toHaveLength(1)
        expect(chance).toHaveBeenCalledWith(Math.min(1, first(speeds) * mission.balance.collisionDisconnectChancePerSpeed))
      }
      chance.mockRestore()
    })

    it('should turn the propeller with the thrust the hydraulics reached, and not at all while the boat has no power', () => {
      const mission = testMission()
      mission.helm.thrustNotch = 'full'
      mission.helm.actualThrust = 0.5
      expect(mission.propellerThrust).toBe(0.5)

      mission.disconnectBattery()

      expect(mission.propellerThrust).toBe(0)
    })

    it('should tell of a soft bump against rock, doing no harm', () => {
      const mission = new Mission({
        layout: WALLED_SEA,
        crewSize: 1,
        seed: 1,
      })
      mission.body.x = 480
      mission.body.velocityX = 0.4

      run(mission, 1)

      const events = mission.takeEvents()
      const bumps = events.flatMap((event) => event.kind === 'bump' ? [event.speed] : [])
      expect(bumps).toHaveLength(1)
      expect(first(bumps)).toBeGreaterThanOrEqual(mission.balance.bumpMinimumSpeed)
      expect(first(bumps)).toBeLessThan(mission.balance.collisionMinimumSpeed)
      expect(events.some((event) => event.kind === 'collision')).toBe(false)
      expect(mission.hull.strength).toBe(100)
      expect(mission.grid.disconnectSeed).toBeNull()
    })

    it('should tell of nothing for a touch of rock slower than a bump, nor for a hit, which is a collision', () => {
      const touching = new Mission({
        layout: WALLED_SEA,
        crewSize: 1,
        seed: 1,
      })
      touching.body.x = 480
      touching.body.velocityX = touching.balance.bumpMinimumSpeed / 2
      const hitting = new Mission({
        layout: WALLED_SEA,
        crewSize: 1,
        seed: 1,
      })
      hitting.body.x = 480
      hitting.body.velocityX = 3

      run(touching, 1)
      run(hitting, 1)

      expect(touching.takeEvents().filter((event) => event.kind === 'bump' || event.kind === 'collision')).toEqual([])
      const hits = hitting.takeEvents().map((event) => event.kind).filter((kind) => kind === 'bump' || kind === 'collision')
      expect(hits).toEqual(['collision'])
    })

    it('should open a breach larger the harder the hit, the largest from a set speed up', () => {
      // Every hit opens a leak, so each one's size can be checked
      vi.spyOn(Random.prototype, 'chance').mockReturnValue(true)
      const balance = testMission().balance

      const sizes = [
        1,
        2.5,
        8,
      ].map((velocity) => {
        const mission = testMission()
        mission.body.y = 95
        mission.body.velocityY = velocity
        let speed: number | null = null
        for (let time = 0; speed === null && time < 1; time += Mission.STEP_SECONDS) {
          mission.step(Mission.STEP_SECONDS)
          for (const event of mission.takeEvents()) {
            if (event.kind === 'collision') {
              speed = event.speed
            }
          }
        }
        if (speed === null) {
          throw new Error(`No hit at ${velocity} m/s`)
        }
        const size = first(mission.hull.leaks).size
        expect(size).toBeCloseTo(Math.min(1, Math.max(balance.smallestLeakSize, speed / balance.collisionLeakFullSizeSpeed)))
        return size
      })

      expect(sizes[0]).toBeLessThan(sizes[1] ?? 0)
      expect(sizes[1]).toBeLessThan(sizes[2] ?? 0)
      expect(sizes[2]).toBe(1)
    })

    it('should open a seam below the depth limit as large as the depth calls for', () => {
      const mission = new Mission({
        layout: DEEP_SEA,
        crewSize: 1,
        seed: 1,
      })
      mission.body.y = mission.balance.depthLimit + mission.balance.depthLeakFullSizeBelow / 2
      // The step's roll for a seam comes up
      vi.spyOn(Random.prototype, 'next').mockReturnValue(0)

      mission.step(Mission.STEP_SECONDS)

      expect(mission.hull.leaks.map((leak) => leak.size)).toEqual([expect.closeTo(0.5)])
      expect(mission.takeEvents().some((event) => event.kind === 'leak')).toBe(true)
    })
  })

  describe('low oxygen', () => {
    it('should feel nothing above the red mark', () => {
      const mission = testMission()

      for (const level of [
        100,
        50,
        mission.balance.oxygenWarning,
      ]) {
        mission.oxygen.level = level
        expect(mission.breathlessness).toBe(0)
      }
    })

    it('should grow from nothing at the red mark to full strength at 0%', () => {
      const mission = testMission()

      mission.oxygen.level = mission.balance.oxygenWarning / 2
      expect(mission.breathlessness).toBeCloseTo(0.5)
      mission.oxygen.level = 0
      expect(mission.breathlessness).toBe(1)
    })

    it('should walk more slowly below the red mark, the walk to maintenance included', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const mission = testMission(crewSize)
        const normal = mission.walkSecondsPerRoom
        mission.oxygen.level = 0
        expect(mission.walkSecondsPerRoom).toBeCloseTo(normal / mission.balance.lowOxygenWorkSpeed)

        const level = mission.balance.oxygenWarning / 2
        mission.walkTo('maintenance')
        let time = 0
        while (mission.here !== 'maintenance') {
          if (time > 60) {
            throw new Error('The player never reached maintenance')
          }
          runAtOxygen(mission, Mission.STEP_SECONDS, level)
          time += Mission.STEP_SECONDS
        }

        // From the control room, 3 rooms away
        const expected = 3 * normal / speedAt(mission, level, mission.balance.lowOxygenWorkSpeed)
        expect(time).toBeGreaterThan(expected - 2 * Mission.STEP_SECONDS)
        expect(time).toBeLessThan(expected + 2 * Mission.STEP_SECONDS)
      }
    })

    it('should weld, pump and put out fires more slowly below the red mark, at every crew size', () => {
      const level = 10
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        /**
         * How much of a breach one second of welding seals, in a dry room.
         * @param oxygen The oxygen level held through it.
         */
        const welded = (oxygen: number): number => {
          const mission = testMission(crewSize)
          const leak = mission.hull.openLeak('engine')
          walk(mission, 'damage')
          mission.takeTool('welder')
          walk(mission, 'engine')
          mission.hold({
            kind: 'weld',
            leakId: leak.id,
          })
          runAtOxygen(mission, 1, oxygen, () => {
            mission.hull.water.engine = 0
          })
          return 1 - leak.size
        }
        /**
         * How much water one second of the carried pump takes out of a room.
         * @param oxygen The oxygen level held through it.
         */
        const pumped = (oxygen: number): number => {
          const mission = testMission(crewSize)
          walk(mission, 'damage')
          mission.takeTool('pump')
          walk(mission, 'engine')
          mission.hull.water.engine = 50
          mission.hold({
            kind: 'pump',
          })
          runAtOxygen(mission, 1, oxygen)
          return 50 - mission.hull.water.engine
        }
        /**
         * How much one second of the extinguisher takes off a fully grown fire, less what it grows meanwhile.
         * @param oxygen The oxygen level held through it.
         */
        const putOut = (oxygen: number): number => {
          const mission = testMission(crewSize)
          walk(mission, 'damage')
          mission.takeTool('extinguisher')
          const fire = mission.fireWatch.ignite('damage')
          fire.size = 1
          mission.hold({
            kind: 'extinguish',
            fireId: fire.id,
          })
          runAtOxygen(mission, 1, oxygen)
          return 1 - fire.size
        }
        const balance = testMission(crewSize).balance

        expect(welded(level) / welded(100)).toBeCloseTo(speedAt(testMission(crewSize), level, balance.lowOxygenWorkSpeed), 3)
        expect(pumped(level) / pumped(100)).toBeCloseTo(speedAt(testMission(crewSize), level, balance.lowOxygenWorkSpeed), 3)
        expect(putOut(100)).toBeCloseTo(balance.extinguishPerSecond - balance.fireGrowthPerSecond, 3)
        expect(putOut(level)).toBeCloseTo(
          balance.extinguishPerSecond * speedAt(testMission(crewSize), level, balance.lowOxygenWorkSpeed)
            - balance.fireGrowthPerSecond * speedAt(testMission(crewSize), level, balance.lowOxygenFireGrowth),
          3,
        )
      }
    })

    it('should make oxygen at full speed however low the oxygen', () => {
      /**
       * How much oxygen one second at the generator adds, from a level.
       * @param oxygen The level it starts from.
       */
      const made = (oxygen: number): number => {
        const mission = testMission()
        walk(mission, 'maintenance')
        mission.oxygen.level = oxygen
        mission.hold({
          kind: 'oxygen',
        })
        run(mission, 1)
        return mission.oxygen.level - oxygen
      }

      expect(made(5)).toBeCloseTo(made(60), 3)
    })

    it('should keep the hydraulic pump, the arm, burning methane and dumping cargo at full speed at low oxygen', () => {
      const level = 5
      /**
       * The hydraulic pressure after one second at the pump, from 20.
       * @param oxygen The oxygen level held through it.
       */
      const pressure = (oxygen: number): number => {
        const mission = testMission()
        walk(mission, 'maintenance')
        mission.hydraulics.pressure = 20
        mission.hold({
          kind: 'hydraulics',
        })
        runAtOxygen(mission, 1, oxygen)
        return mission.hydraulics.pressure
      }
      expect(pressure(level)).toBeCloseTo(pressure(100), 3)

      const burning = testMission()
      burning.cargo.add('methane')
      burning.reactor.fuel = 50
      walk(burning, 'mining')
      burning.hold({
        kind: 'burn',
      })
      runAtOxygen(burning, burning.balance.burnSecondsPerUnit + 0.1, level)
      expect(burning.cargo.units.methane).toBe(0)

      const dumping = testMission()
      dumping.cargo.add('gold')
      walk(dumping, 'mining')
      dumping.hold({
        kind: 'dump',
        resource: 'gold',
      })
      runAtOxygen(dumping, dumping.balance.dumpSecondsPerUnit + 0.1, level)
      expect(dumping.cargo.units.gold).toBe(0)

      const mining = testMission()
      const deposit = first(mining.deposits)
      mining.body.x = deposit.x
      mining.body.y = deposit.y - 10
      walk(mining, 'mining')
      mining.body.velocityX = 0
      mining.hold({
        kind: 'extract',
        depositId: deposit.id,
      })
      runAtOxygen(mining, mining.extractTime(deposit.resource) + 0.2, level)
      expect(deposit.extracted).toBe(true)
    })
  })

  describe('repairs', () => {
    it('should let a player who sets off at once from the far end seal a mine\'s breaches and pump the room dry before the boat floods, at every crew size', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const mission = new Mission({
          layout: DEEP_SEA,
          crewSize: crewSize,
          seed: 1,
        })
        // The worst trip: the mine hits the bow room the player stands in, the farthest from the tool cabinet at the stern
        expect(mission.here).toBe('control')
        mission.mineBlast('control')
        // Its fire is left to the rest of the crew: putting fires out is checked on its own
        for (const fire of [...mission.fireWatch.fires]) {
          mission.fireWatch.extinguish(fire.id, Infinity)
        }
        expect(mission.hull.leaks.map((leak) => leak.size)).toEqual(mission.hull.leaks.map(() => 1))

        hurryTo(mission, 'damage')
        expect(mission.takeTool('welder')).toBe(true)
        hurryTo(mission, 'control')
        for (const leak of [...mission.hull.leaks]) {
          holdUntilDone(mission, {
            kind: 'weld',
            leakId: leak.id,
          })
        }
        expect(mission.hull.leaks).toEqual([])

        hurryTo(mission, 'damage')
        mission.returnTool('welder')
        expect(mission.takeTool('pump')).toBe(true)
        hurryTo(mission, 'control')
        holdUntilDone(mission, {
          kind: 'pump',
        })

        expect(mission.hull.flood).toBe(0)
        expect(mission.outcome).toBeNull()
      }
    })

    it('should let a whole crew save the boat from a mine at the hardest difficulty: one welding, one pumping, one at the oxygen generator', () => {
      const mission = new Mission({
        layout: DEEP_SEA,
        crewSize: MAX_CREW,
        tweaks: {
          difficulty: 100,
          fuel: 100,
          battery: 100,
          hold: 100,
        },
        seed: 1,
        crewMembers: MAX_CREW,
      })
      const welder = 0
      const pumper = 1
      const breather = 2
      // The worst trip: the mine hits the bow room the crew stands in, the farthest from the tool cabinet at the stern
      mission.mineBlast('control')
      // Its fire is left to the fourth crew member: putting fires out is checked on its own
      for (const fire of [...mission.fireWatch.fires]) {
        mission.fireWatch.extinguish(fire.id, Infinity)
      }
      expect(mission.hull.leaks.length).toBeGreaterThan(1)
      mission.apply(welder, {
        kind: 'walk',
        room: 'damage',
      })
      mission.apply(pumper, {
        kind: 'walk',
        room: 'damage',
      })
      mission.apply(breather, {
        kind: 'walk',
        room: 'maintenance',
      })

      for (let time = 0; mission.hull.leaks.length > 0 || mission.hull.flood > 0; time += Mission.STEP_SECONDS) {
        if (time > 300 || mission.outcome !== null) {
          throw new Error(`The crew lost the boat: ${JSON.stringify(mission.outcome)}`)
        }
        for (const [
          index,
          tool,
        ] of [
            [
              welder,
              'welder',
            ],
            [
              pumper,
              'pump',
            ],
          ] as const) {
          const member = mission.crewMembers[index]
          if (member === undefined || member.walking) {
            continue
          }
          if (member.room === 'damage' && !member.tools.includes(tool)) {
            mission.apply(index, {
              kind: 'takeTool',
              tool: tool,
            })
            mission.apply(index, {
              kind: 'walk',
              room: 'control',
            })
          }
        }
        // The welder seals the first breach wherever it is, and the pumper pumps the wettest room
        const welding = mission.crewMembers[welder]
        const leak = mission.hull.leaks[0]
        if (welding !== undefined && !welding.walking && welding.tools.includes('welder') && leak !== undefined) {
          if (welding.room !== leak.room) {
            mission.apply(welder, {
              kind: 'walk',
              room: leak.room,
            })
          } else if (welding.holding === null) {
            mission.apply(welder, {
              kind: 'hold',
              action: {
                kind: 'weld',
                leakId: leak.id,
              },
            })
          }
        }
        const pumping = mission.crewMembers[pumper]
        const wettest = ROOMS_BOW_TO_STERN.reduce((wetter, room) => (mission.hull.water[room] > mission.hull.water[wetter] ? room : wetter))
        if (pumping !== undefined && !pumping.walking && pumping.tools.includes('pump') && mission.hull.water[wettest] > 0) {
          if (pumping.room !== wettest && pumping.holding === null) {
            mission.apply(pumper, {
              kind: 'walk',
              room: wettest,
            })
          } else if (pumping.room === wettest && pumping.holding === null) {
            mission.apply(pumper, {
              kind: 'hold',
              action: {
                kind: 'pump',
              },
            })
          }
        }
        const breathing = mission.crewMembers[breather]
        if (breathing?.room === 'maintenance' && breathing.holding === null) {
          mission.apply(breather, {
            kind: 'hold',
            action: {
              kind: 'oxygen',
            },
          })
        }
        mission.step(Mission.STEP_SECONDS)
      }

      expect(mission.outcome).toBeNull()
    })

    it('should let a solo player who sets off at once from the far end put out a mine\'s fire, seal its breach and pump the room dry before the boat is lost', () => {
      const mission = new Mission({
        layout: DEEP_SEA,
        crewSize: 1,
        seed: 1,
      })
      // No one else aboard: the player deals with the fire as well, one tool at a time
      expect(mission.here).toBe('control')
      mission.mineBlast('control')
      expect(mission.fireWatch.fires.map((fire) => fire.room)).toEqual(['control'])
      expect(mission.hull.leaks.map((leak) => leak.size)).toEqual([1])

      hurryTo(mission, 'damage')
      expect(mission.takeTool('welder')).toBe(true)
      hurryTo(mission, 'control')
      for (const leak of [...mission.hull.leaks]) {
        holdUntilDone(mission, {
          kind: 'weld',
          leakId: leak.id,
        })
      }

      hurryTo(mission, 'damage')
      mission.returnTool('welder')
      expect(mission.takeTool('extinguisher')).toBe(true)
      hurryTo(mission, 'control')
      for (const fire of [...mission.fireWatch.fires]) {
        holdUntilDone(mission, {
          kind: 'extinguish',
          fireId: fire.id,
        })
      }

      hurryTo(mission, 'damage')
      mission.returnTool('extinguisher')
      expect(mission.takeTool('pump')).toBe(true)
      hurryTo(mission, 'control')
      holdUntilDone(mission, {
        kind: 'pump',
      })

      expect(mission.hull.leaks).toEqual([])
      expect(mission.fireWatch.fires).toEqual([])
      expect(mission.hull.flood).toBe(0)
      expect(mission.outcome).toBeNull()
    })
  })

  describe('outcome', () => {
    it('should end docked, paid for the cargo, on reaching the destination', () => {
      const mission = testMission()
      mission.cargo.add('platinum')
      mission.body.x = mission.map.destination.x + 5
      mission.body.y = mission.map.destination.y + 5

      mission.step(Mission.STEP_SECONDS)

      expect(mission.outcome).toEqual({
        kind: 'docked',
        money: RESOURCE_BALANCE.platinum.value,
      })
    })

    it('should pay each player a solo crew\'s price, so the money grows in proportion to the crew', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const mission = testMission(crewSize)
        mission.cargo.add('platinum')
        mission.cargo.add('gold')
        mission.body.x = mission.map.destination.x + 5
        mission.body.y = mission.map.destination.y + 5

        mission.step(Mission.STEP_SECONDS)

        expect(mission.outcome).toEqual({
          kind: 'docked',
          money: (RESOURCE_BALANCE.platinum.value + RESOURCE_BALANCE.gold.value) * crewSize,
        })
      }
    })

    it('should be lost when the oxygen runs out, the hull fails or the boat floods', () => {
      const suffocated = testMission()
      suffocated.oxygen.level = 0
      suffocated.step(Mission.STEP_SECONDS)

      const crushed = testMission()
      crushed.hull.strength = 0
      crushed.step(Mission.STEP_SECONDS)

      const flooded = testMission()
      flooded.hull.water.engine = 60
      flooded.hull.water.mining = 40
      flooded.step(Mission.STEP_SECONDS)

      expect(suffocated.outcome).toEqual({
        kind: 'lost',
        cause: 'oxygen',
      })
      expect(crushed.outcome).toEqual({
        kind: 'lost',
        cause: 'hull',
      })
      expect(flooded.outcome).toEqual({
        kind: 'lost',
        cause: 'flooded',
      })
    })

    it('should be lost when fuel and battery are both gone and no methane is left to burn', () => {
      const stranded = testMission()
      stranded.reactor.fuel = 0
      stranded.grid.battery = 0
      stranded.step(Mission.STEP_SECONDS)

      const rescued = testMission()
      rescued.reactor.fuel = 0
      rescued.grid.battery = 0
      rescued.cargo.add('methane')
      rescued.step(Mission.STEP_SECONDS)

      expect(stranded.outcome).toEqual({
        kind: 'lost',
        cause: 'stranded',
      })
      expect(rescued.outcome).toBeNull()
    })

    it('should stop the simulation once the mission is over', () => {
      const mission = testMission()
      mission.oxygen.level = 0
      mission.step(Mission.STEP_SECONDS)
      const time = mission.time

      mission.step(Mission.STEP_SECONDS)

      expect(mission.time).toBe(time)
    })
  })

  describe('end', () => {
    it('should end the mission with the given outcome and report it', () => {
      const mission = testMission()
      mission.hold({
        kind: 'oxygen',
      })

      mission.end({
        kind: 'lost',
        cause: 'flooded',
      })

      expect(mission.outcome).toEqual({
        kind: 'lost',
        cause: 'flooded',
      })
      expect(mission.holding).toBeNull()
      expect(mission.takeEvents()).toEqual([
        {
          kind: 'ended',
          outcome: {
            kind: 'lost',
            cause: 'flooded',
          },
        },
      ])
    })

    it('should keep the first outcome once the mission is over', () => {
      const mission = testMission()
      mission.end({
        kind: 'docked',
        money: 10,
      })
      mission.takeEvents()

      mission.end({
        kind: 'lost',
        cause: 'hull',
      })

      expect(mission.outcome).toEqual({
        kind: 'docked',
        money: 10,
      })
      expect(mission.takeEvents()).toEqual([])
    })
  })

  describe('mineBlast', () => {
    it('should damage the hull, open leaks and start a fire in the room, leaving the boat where it is', () => {
      const mission = testMission()

      mission.mineBlast('control')

      expect(mission.hull.strength).toBe(100 - mission.balance.mineHullDamage)
      expect(mission.hull.leaks.map((leak) => leak.room)).toEqual(['control'])
      expect(mission.hull.leaks.map((leak) => leak.size)).toEqual([1])
      expect(mission.fireWatch.fires.map((fire) => fire.room)).toEqual(['control'])
      expect(mission.body.speed).toBe(0)
      expect(mission.takeEvents().some((event) => event.kind === 'mine' && event.room === 'control')).toBe(true)
    })

    it('should disconnect the battery for about a quarter of a solo boat\'s mines and three quarters of a full crew\'s', () => {
      for (const {
        crewSize, share,
      } of [
          {
            crewSize: 1,
            share: 0.25,
          },
          {
            crewSize: MAX_CREW,
            share: 0.75,
          },
        ]) {
        let disconnects = 0
        const blasts = 400
        for (let seed = 1; seed <= blasts; seed++) {
          const mission = new Mission({
            layout: TEST_SEA,
            crewSize: crewSize,
            seed: seed,
          })
          mission.mineBlast('control')
          if (mission.grid.disconnectSeed !== null) {
            disconnects++
          }
        }
        expect(disconnects / blasts).toBeGreaterThan(share - 0.08)
        expect(disconnects / blasts).toBeLessThan(share + 0.08)
      }
    })
  })

  describe('openLeak', () => {
    it('should open a leak in the room and report it', () => {
      const mission = testMission()

      mission.openLeak('mining')

      expect(mission.hull.leaks.map((leak) => leak.room)).toEqual(['mining'])
      expect(mission.takeEvents()).toEqual([
        {
          kind: 'leak',
          room: 'mining',
        },
      ])
    })
  })

  describe('startFire', () => {
    it('should start a fire in the room and report it', () => {
      const mission = testMission()

      mission.startFire('engine')

      expect(mission.fireWatch.fires.map((fire) => fire.room)).toEqual(['engine'])
      expect(mission.takeEvents()).toEqual([
        {
          kind: 'fire',
          room: 'engine',
        },
      ])
    })
  })

  describe('emergencies', () => {
    it('should list fires and leaks in the rooms where they are dealt with', () => {
      const mission = testMission()
      mission.fireWatch.ignite('engine')
      mission.hull.openLeak('mining')

      expect(mission.emergencies.map((emergency) => emergency.message)).toEqual([
        'Fire in the engine room',
        'Leak in the mining room',
      ])
      expect(mission.roomsWithEmergencies).toEqual(new Set([
        'engine',
        'mining',
      ]))
    })

    it('should list a disconnected battery as critical in the engine room, without lighting the room strip for it', () => {
      const mission = testMission()
      mission.hull.openLeak('mining')

      mission.disconnectBattery()

      expect(mission.emergencies).toContainEqual({
        kind: 'battery',
        severity: 'critical',
        room: 'engine',
        message: 'Battery disconnected',
      })
      expect(mission.roomsWithEmergencies).toEqual(new Set(['mining']))
    })

    it('should still light the engine room on the strip for a flat battery', () => {
      const mission = testMission()
      mission.grid.battery = 0
      mission.grid.blackout = true

      expect(mission.roomsWithEmergencies).toEqual(new Set(['engine']))
      expect(mission.blocker({
        kind: 'oxygen',
      })).toBe('Only from maintenance')
      mission.standIn('maintenance')
      mission.oxygen.level = mission.balance.oxygenWarning
      expect(mission.blocker({
        kind: 'oxygen',
      })).toBe('No power: the battery is flat')
    })

    it('should warn of low fuel in the mining room, where methane is burnt into fuel', () => {
      const mission = testMission()
      mission.reactor.fuel = mission.balance.fuelWarning - 1

      expect(mission.emergencies).toContainEqual({
        kind: 'fuel',
        severity: 'warning',
        room: 'mining',
        message: 'Fuel low',
      })
      expect(mission.roomsWithEmergencies).toEqual(new Set(['mining']))
    })

    it('should warn of water standing in a room, even once its leak is welded', () => {
      const mission = testMission()
      mission.hull.water.maintenance = 5

      expect(mission.emergencies).toContainEqual({
        kind: 'water',
        severity: 'warning',
        room: 'maintenance',
        message: 'Water in maintenance',
      })
      expect(mission.roomsWithEmergencies).toEqual(new Set(['maintenance']))
    })

    it('should sound the flooding alarm on the water in every room together', () => {
      const mission = testMission()
      mission.hull.water.engine = mission.balance.floodWarning / 2
      mission.hull.water.mining = mission.balance.floodWarning / 2

      expect(mission.emergencies.map((emergency) => emergency.kind)).toContain('flooding')

      mission.hull.water.mining = 0

      expect(mission.emergencies.map((emergency) => emergency.kind)).not.toContain('flooding')
    })

    it('should rate broken things critical and gauges in their warning zone a warning', () => {
      const mission = testMission()
      mission.fireWatch.ignite('engine')
      mission.oxygen.level = mission.balance.oxygenWarning - 1
      mission.grid.battery = mission.balance.batteryWarning - 1
      mission.body.y += mission.balance.depthLimit * 2

      const severities = mission.emergencies.map((emergency) => [
        emergency.kind,
        emergency.severity,
      ])

      expect(severities).toContainEqual([
        'fire',
        'critical',
      ])
      expect(severities).toContainEqual([
        'depth',
        'critical',
      ])
      expect(severities).toContainEqual([
        'oxygen',
        'warning',
      ])
      expect(severities).toContainEqual([
        'battery',
        'warning',
      ])
    })

    it('should light the room strip for a solo crew only', () => {
      expect(testMission(1).stripShowsEmergencies).toBe(true)
      expect(testMission(2).stripShowsEmergencies).toBe(false)
      expect(testMission(MAX_CREW).stripShowsEmergencies).toBe(false)
    })

    it('should let every player carry one tool at a time, whatever the crew size', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const mission = testMission(crewSize)
        walk(mission, 'damage')

        expect(mission.toolSlots).toBe(1)
        expect(mission.takeTool('welder')).toBe(true)
        expect(mission.takeTool('pump')).toBe(true)
        expect(mission.crew.tools).toEqual(['pump'])
      }
    })
  })

  describe('Kestrel trench', () => {
    it('should be crossable by the open-water route on a solo crew, with oxygen and pressure kept up', () => {
      const mission = new Mission({
        layout: KESTREL_TRENCH,
        crewSize: 1,
        seed: 3,
      })
      mission.helm.setThrust('full')
      mission.reactor.power = 0.7

      for (let second = 0; second < 600 && mission.outcome === null; second++) {
        run(mission, 1)
        mission.oxygen.level = 100
        mission.reactor.pressure = 20
        // Climb clear of the uncharted rock ahead of the start before going ahead, thread between the three mines
        // guarding the dock, then drop into it, slowing ahead for the dives. Like a pilot, throw Level a few metres
        // short of each depth, as the boat coasts on
        const diveTarget = mission.body.x < 1650 ? 75 : mission.body.x < 1840 ? 170 : 250
        const off = diveTarget - mission.body.y
        mission.helm.setBallast(off > 5 ? 'dive' : off < -5 ? 'rise' : 'level')
        const climbing = mission.body.x < 200 && mission.body.y > 170
        mission.helm.setThrust(climbing ? 'stop' : mission.body.x < 1640 ? 'full' : 'ahead')
      }

      expect(mission.outcome).toEqual({
        kind: 'docked',
        money: 0,
      })
      expect(mission.time).toBeGreaterThan(200)
      expect(mission.time).toBeLessThan(600)
    })
  })

  describe('crew of several', () => {
    it('should put the whole crew in the control room, this computer\'s player the crew member named', () => {
      const mission = crewMission(3, 2)
      expect(mission.crewMembers.map((member) => member.room)).toEqual([
        'control',
        'control',
        'control',
      ])
      expect(mission.crew).toBe(mission.crewMembers[2])
    })

    it.each([
      [
        3,
        3,
      ],
      [
        2,
        -1,
      ],
      [
        0,
        0,
      ],
    ])('should refuse to start with no crew member %i of a crew of %i', (members, local) => {
      expect(() => crewMission(members, local)).toThrow(RangeError)
    })

    it('should walk every crew member at once and tell each arrival', () => {
      const mission = crewMission(2)
      mission.apply(0, {
        kind: 'walk',
        room: 'pilot',
      })
      mission.apply(1, {
        kind: 'walk',
        room: 'engine',
      })
      run(mission, 10)
      expect(mission.crewMembers.map((member) => member.room)).toEqual([
        'pilot',
        'engine',
      ])
      expect(mission.takeEvents().filter((event) => event.kind === 'arrived')).toEqual([
        {
          kind: 'arrived',
          room: 'pilot',
          member: 0,
        },
        {
          kind: 'arrived',
          room: 'engine',
          member: 1,
        },
      ])
    })

    it('should keep a job to the one crew member holding it, while another works the next control', () => {
      const mission = crewMission(2)
      placeMember(mission, 0, 'maintenance')
      placeMember(mission, 1, 'maintenance')
      mission.oxygen.level = 50
      mission.hydraulics.pressure = 50
      const oxygen: HeldAction = {
        kind: 'oxygen',
      }
      expect(mission.apply(0, {
        kind: 'hold',
        action: oxygen,
      })).toBe(true)
      expect(mission.apply(1, {
        kind: 'hold',
        action: oxygen,
      })).toBe(false)
      expect(mission.holderOf(oxygen)).toBe(0)
      expect(mission.apply(1, {
        kind: 'hold',
        action: {
          kind: 'hydraulics',
        },
      })).toBe(true)
      mission.step(Mission.STEP_SECONDS)
      expect(mission.oxygen.level).toBeGreaterThan(50)
      expect(mission.hydraulics.pressure).toBeGreaterThan(50)
    })

    it('should let a crew member take over a job once its holder lets go', () => {
      const mission = crewMission(2)
      placeMember(mission, 0, 'maintenance')
      placeMember(mission, 1, 'maintenance')
      mission.oxygen.level = 50
      const oxygen: HeldAction = {
        kind: 'oxygen',
      }
      mission.apply(0, {
        kind: 'hold',
        action: oxygen,
      })
      mission.apply(0, {
        kind: 'release',
      })
      expect(mission.apply(1, {
        kind: 'hold',
        action: oxygen,
      })).toBe(true)
      expect(mission.holderOf(oxygen)).toBe(1)
    })

    it('should count the arm as one job, whatever deposit each crew member aims it at', () => {
      const mission = crewMission(2)
      first(mission.crewMembers).holding = {
        kind: 'extract',
        depositId: 1,
      }
      expect(mission.holderOf({
        kind: 'extract',
        depositId: 2,
      })).toBe(0)
    })

    it('should tell a pump job by the room it is held in', () => {
      const mission = crewMission(2)
      placeMember(mission, 1, 'engine')
      const pumper = mission.crewMembers[1]
      if (pumper === undefined) {
        throw new Error('The test expects a second crew member')
      }
      pumper.holding = {
        kind: 'pump',
      }
      expect(mission.holderOf({
        kind: 'pump',
      }, 'engine')).toBe(1)
      expect(mission.holderOf({
        kind: 'pump',
      }, 'pilot')).toBeNull()
    })

    it('should keep the rack\'s one tool of each kind in one crew member\'s hands', () => {
      const mission = crewMission(2)
      placeMember(mission, 0, 'damage')
      placeMember(mission, 1, 'damage')
      expect(mission.apply(0, {
        kind: 'takeTool',
        tool: 'welder',
      })).toBe(true)
      expect(mission.apply(1, {
        kind: 'takeTool',
        tool: 'welder',
      })).toBe(false)
      expect(mission.apply(1, {
        kind: 'takeTool',
        tool: 'pump',
      })).toBe(true)
      expect(mission.toolsOffRack).toEqual([
        'welder',
        'pump',
      ])
      mission.apply(0, {
        kind: 'returnTool',
        tool: 'welder',
      })
      expect(mission.apply(1, {
        kind: 'returnTool',
        tool: 'welder',
      })).toBe(false)
      expect(mission.toolsOffRack).toEqual(['pump'])
    })

    it('should let go of a crew member\'s job when they walk off, leaving the others\' alone', () => {
      const mission = crewMission(2)
      placeMember(mission, 0, 'maintenance')
      placeMember(mission, 1, 'maintenance')
      mission.oxygen.level = 50
      mission.hydraulics.pressure = 50
      mission.apply(0, {
        kind: 'hold',
        action: {
          kind: 'oxygen',
        },
      })
      mission.apply(1, {
        kind: 'hold',
        action: {
          kind: 'hydraulics',
        },
      })
      mission.apply(0, {
        kind: 'walk',
        room: 'engine',
      })
      mission.step(Mission.STEP_SECONDS)
      expect(mission.crewMembers.map((member) => member.holding)).toEqual([
        null,
        {
          kind: 'hydraulics',
        },
      ])
    })

    it('should ping on Auto while anyone stands in the control room, and only then', () => {
      const mission = crewMission(2)
      mission.apply(1, {
        kind: 'sonarAuto',
        on: true,
      })
      mission.apply(0, {
        kind: 'walk',
        room: 'pilot',
      })
      mission.takeEvents()
      run(mission, 12)
      expect(mission.takeEvents().filter((event) => event.kind === 'ping').length).toBeGreaterThan(0)
      mission.apply(1, {
        kind: 'walk',
        room: 'pilot',
      })
      run(mission, 4)
      mission.takeEvents()
      run(mission, 12)
      expect(mission.takeEvents().filter((event) => event.kind === 'ping')).toEqual([])
    })

    it('should keep one pencil mark on the chart for the whole crew', () => {
      const mission = crewMission(2, 0)
      mission.apply(1, {
        kind: 'chartMark',
        point: {
          x: 100,
          y: 50,
        },
      })
      expect(mission.chartMark).toEqual({
        x: 100,
        y: 50,
      })
    })

    it('should let two crew members dump two resources at once without undoing each other\'s work', () => {
      const mission = crewMission(2)
      placeMember(mission, 0, 'mining')
      placeMember(mission, 1, 'mining')
      mission.cargo.add('methane')
      mission.cargo.add('nickel')
      mission.apply(0, {
        kind: 'hold',
        action: {
          kind: 'dump',
          resource: 'methane',
        },
      })
      mission.apply(1, {
        kind: 'hold',
        action: {
          kind: 'dump',
          resource: 'nickel',
        },
      })
      run(mission, mission.balance.dumpSecondsPerUnit + 0.1)
      expect(mission.cargo.units.methane).toBe(0)
      expect(mission.cargo.units.nickel).toBe(0)
    })

    it.each([
      [
        'dump',
        'burn',
      ],
      [
        'burn',
        'dump',
      ],
    ])('should take the last unit of methane once when one crew member\'s %s and another\'s %s finish on the same step', (firstJob, secondJob) => {
      const mission = crewMission(2)
      placeMember(mission, 0, 'mining')
      placeMember(mission, 1, 'mining')
      mission.cargo.add('methane')
      mission.reactor.fuel = 10
      // Both jobs half a step from finishing their unit
      mission.reactor.burnSeconds = mission.balance.burnSecondsPerUnit - Mission.STEP_SECONDS / 2
      for (const member of mission.crewMembers) {
        member.dumpResource = 'methane'
        member.dumpSeconds = mission.balance.dumpSecondsPerUnit - Mission.STEP_SECONDS / 2
      }
      const jobs: Record<string, HeldAction> = {
        dump: {
          kind: 'dump',
          resource: 'methane',
        },
        burn: {
          kind: 'burn',
        },
      }
      const [
        firstAction,
        secondAction,
      ] = [
        jobs[firstJob],
        jobs[secondJob],
      ]
      if (firstAction === undefined || secondAction === undefined) {
        throw new Error('The test expects a dump and a burn')
      }
      mission.apply(0, {
        kind: 'hold',
        action: firstAction,
      })
      mission.apply(1, {
        kind: 'hold',
        action: secondAction,
      })
      mission.takeEvents()
      mission.step(Mission.STEP_SECONDS)
      const kinds = mission.takeEvents().map((event) => event.kind)
      const burnt = kinds.filter((kind) => kind === 'burnt').length
      const dumped = kinds.filter((kind) => kind === 'dumped').length
      expect(burnt + dumped).toBe(1)
      expect(mission.cargo.units.methane).toBe(0)
      // The reactor burns a little fuel over the step
      expect(mission.reactor.fuel).toBeCloseTo(10 + burnt * mission.balance.fuelPerMethane, 1)
    })

    it('should let go of every crew member\'s job when the mission ends', () => {
      const mission = crewMission(2)
      placeMember(mission, 0, 'maintenance')
      placeMember(mission, 1, 'maintenance')
      mission.oxygen.level = 50
      mission.hydraulics.pressure = 50
      mission.apply(0, {
        kind: 'hold',
        action: {
          kind: 'oxygen',
        },
      })
      mission.apply(1, {
        kind: 'hold',
        action: {
          kind: 'hydraulics',
        },
      })
      mission.end({
        kind: 'lost',
        cause: 'hull',
      })
      expect(mission.crewMembers.map((member) => member.holding)).toEqual([
        null,
        null,
      ])
    })

    it.each(Array.from({
      length: MAX_CREW,
    }, (_, i) => i + 1))('should add up the draw of every crew member\'s job, for a crew of %i', (crewSize) => {
      const oneJob = new Mission({
        layout: TEST_SEA,
        crewSize: crewSize,
        seed: 1,
        crewMembers: 2,
      })
      const twoJobs = new Mission({
        layout: TEST_SEA,
        crewSize: crewSize,
        seed: 1,
        crewMembers: 2,
      })
      for (const mission of [
        oneJob,
        twoJobs,
      ]) {
        placeMember(mission, 0, 'maintenance')
        placeMember(mission, 1, 'maintenance')
        mission.oxygen.level = 50
        mission.hydraulics.pressure = 50
        mission.apply(0, {
          kind: 'hold',
          action: {
            kind: 'oxygen',
          },
        })
      }
      twoJobs.apply(1, {
        kind: 'hold',
        action: {
          kind: 'hydraulics',
        },
      })
      oneJob.step(Mission.STEP_SECONDS)
      twoJobs.step(Mission.STEP_SECONDS)
      expect(twoJobs.grid.battery).toBeLessThan(oneJob.grid.battery)
    })
  })

  describe('crew events', () => {
    /**
     * The crew member each event of a kind is tagged with, in order; undefined for one left untagged.
     * @param mission The mission.
     * @param kind The kind of event.
     */
    function tagsOf(mission: Mission, kind: MissionEvent['kind']): (number | undefined)[] {
      return mission.takeEvents().filter((event) => event.kind === kind)
        .map((event) => ('member' in event ? event.member : undefined))
    }

    /**
     * Has crew member 1 take a tool from the rack, then stands them in a room.
     * @param mission The mission.
     * @param tool The tool.
     * @param room Where to stand them with it.
     */
    function equip(mission: Mission, tool: ToolId, room: RoomId): void {
      placeMember(mission, 1, 'damage')
      mission.apply(1, {
        kind: 'takeTool',
        tool: tool,
      })
      placeMember(mission, 1, room)
      mission.takeEvents()
    }

    it.each([
      [
        'footstep',
        (mission: Mission) => {
          mission.apply(1, {
            kind: 'walk',
            room: 'engine',
          })
          run(mission, 10)
        },
      ],
      [
        'arrived',
        (mission: Mission) => {
          mission.apply(1, {
            kind: 'walk',
            room: 'engine',
          })
          run(mission, 10)
        },
      ],
      [
        'taken',
        (mission: Mission) => {
          placeMember(mission, 1, 'damage')
          mission.apply(1, {
            kind: 'takeTool',
            tool: 'welder',
          })
        },
      ],
      [
        'returned',
        (mission: Mission) => {
          equip(mission, 'welder', 'damage')
          mission.apply(1, {
            kind: 'returnTool',
            tool: 'welder',
          })
        },
      ],
      [
        'vented',
        (mission: Mission) => {
          placeMember(mission, 1, 'engine')
          mission.reactor.pressure = mission.balance.ventPerTurn * 1.5
          mission.apply(1, {
            kind: 'ventValve',
            radians: -Math.PI * 2,
          })
        },
      ],
      [
        'turnedDry',
        (mission: Mission) => {
          placeMember(mission, 1, 'engine')
          mission.reactor.pressure = 0
          mission.apply(1, {
            kind: 'ventValve',
            radians: Math.PI,
          })
        },
      ],
      [
        'sealed',
        (mission: Mission) => {
          equip(mission, 'welder', 'engine')
          const leak = mission.hull.openLeak('engine')
          mission.apply(1, {
            kind: 'hold',
            action: {
              kind: 'weld',
              leakId: leak.id,
            },
          })
          // Kept dry, so the weld takes its plain time
          for (let time = 0; time < mission.balance.weldSeconds + 0.2; time += Mission.STEP_SECONDS) {
            mission.hull.water.engine = 0
            mission.step(Mission.STEP_SECONDS)
          }
        },
      ],
      [
        'extinguished',
        (mission: Mission) => {
          equip(mission, 'extinguisher', 'damage')
          const fire = mission.fireWatch.ignite('damage')
          mission.apply(1, {
            kind: 'hold',
            action: {
              kind: 'extinguish',
              fireId: fire.id,
            },
          })
          run(mission, 3)
        },
      ],
      [
        'extracted',
        (mission: Mission) => {
          const deposit = first(mission.deposits)
          mission.body.x = deposit.x
          mission.body.y = deposit.y - 10
          placeMember(mission, 1, 'mining')
          mission.apply(1, {
            kind: 'hold',
            action: {
              kind: 'extract',
              depositId: deposit.id,
            },
          })
          run(mission, mission.extractTime(deposit.resource) + 0.2)
        },
      ],
      [
        'burnt',
        (mission: Mission) => {
          mission.cargo.add('methane')
          mission.reactor.fuel = 50
          placeMember(mission, 1, 'mining')
          mission.apply(1, {
            kind: 'hold',
            action: {
              kind: 'burn',
            },
          })
          run(mission, mission.balance.burnSecondsPerUnit + 0.1)
        },
      ],
      [
        'dumped',
        (mission: Mission) => {
          mission.cargo.add('gold')
          placeMember(mission, 1, 'mining')
          mission.apply(1, {
            kind: 'hold',
            action: {
              kind: 'dump',
              resource: 'gold',
            },
          })
          run(mission, mission.balance.dumpSecondsPerUnit + 0.1)
        },
      ],
      [
        'pumped',
        (mission: Mission) => {
          equip(mission, 'pump', 'damage')
          mission.hull.water.damage = 30
          mission.apply(1, {
            kind: 'hold',
            action: {
              kind: 'pump',
            },
          })
          run(mission, Mission.PUMP_STROKE_SECONDS * 1.5)
        },
      ],
      [
        'reconnected',
        (mission: Mission) => {
          mission.disconnectBattery()
          placeMember(mission, 1, 'engine')
          mission.apply(1, {
            kind: 'reconnectBattery',
            seed: puzzleSeed(mission),
          })
        },
      ],
      [
        'ping',
        (mission: Mission) => {
          mission.apply(1, {
            kind: 'ping',
          })
        },
      ],
    ] satisfies [MissionEvent['kind'], (mission: Mission) => void][])('should tag each %s event with the crew member it belongs to', (kind, act) => {
      // This computer's player stays in the control room, doing nothing, while crew member 1 acts
      const mission = crewMission(2)
      mission.takeEvents()

      act(mission)

      const tags = tagsOf(mission, kind)
      expect(tags).not.toHaveLength(0)
      expect(tags.filter((tag) => tag !== 1)).toEqual([])
    })

    it('should leave a ping the Auto switch sent untagged', () => {
      const mission = crewMission(2)
      mission.apply(1, {
        kind: 'sonarAuto',
        on: true,
      })
      mission.takeEvents()

      mission.step(Mission.STEP_SECONDS)

      expect(mission.takeEvents().filter((event) => event.kind === 'ping')).toEqual([
        {
          kind: 'ping',
        },
      ])
    })
  })

  describe('apply', () => {
    it.each([
      [
        'pilot',
        {
          kind: 'thrust',
          notch: 'ahead',
        },
      ],
      [
        'pilot',
        {
          kind: 'ballast',
          order: 'dive',
        },
      ],
      [
        'engine',
        {
          kind: 'powerValve',
          radians: 1,
        },
      ],
      [
        'control',
        {
          kind: 'sonarAuto',
          on: true,
        },
      ],
      [
        'control',
        {
          kind: 'sonarScope',
          range: 50,
        },
      ],
      [
        'control',
        {
          kind: 'chartMark',
          point: {
            x: 10,
            y: 10,
          },
        },
      ],
      [
        'damage',
        {
          kind: 'takeTool',
          tool: 'welder',
        },
      ],
    ] satisfies [RoomId, CrewInput][])('should work a control in the %s for any crew member standing there, and only there', (room, input) => {
      const away = crewMission(2)
      placeMember(away, 1, room === 'pilot' ? 'engine' : 'pilot')
      expect(away.apply(1, input)).toBe(false)
      const there = crewMission(2)
      placeMember(there, 1, room)
      expect(there.apply(1, input)).toBe(true)
    })

    it('should do for a crew member what this computer\'s player\'s own controls do', () => {
      const byHand = crewMission(2, 1)
      const byMessage = crewMission(2, 0)
      placeMember(byHand, 1, 'pilot')
      placeMember(byMessage, 1, 'pilot')
      byHand.setThrust('ahead')
      byMessage.apply(1, {
        kind: 'thrust',
        notch: 'ahead',
      })
      expect(byMessage.helm.thrustNotch).toBe(byHand.helm.thrustNotch)
      expect(byMessage.helm.thrustNotch).toBe('ahead')
    })

    it('should tell the listener of this computer\'s player\'s actions only', () => {
      const mission = crewMission(2)
      const heard: CrewInput[] = []
      mission.onLocalInput = (input) => heard.push(input)
      mission.walkTo('pilot')
      mission.apply(1, {
        kind: 'walk',
        room: 'engine',
      })
      expect(heard).toEqual([
        {
          kind: 'walk',
          room: 'pilot',
        },
      ])
    })

    it('should refuse a crew member who isn\'t aboard, and every action once the mission is over', () => {
      const mission = crewMission(2)
      expect(mission.apply(2, {
        kind: 'walk',
        room: 'pilot',
      })).toBe(false)
      mission.end({
        kind: 'lost',
        cause: 'hull',
      })
      expect(mission.apply(0, {
        kind: 'walk',
        room: 'pilot',
      })).toBe(false)
      expect(first(mission.crewMembers).destination).toBe('control')
    })
  })

  describe('touches', () => {
    it('should remember whose hand last worked a lever, and when', () => {
      const mission = crewMission(2)
      placeMember(mission, 0, 'pilot')
      placeMember(mission, 1, 'pilot')
      mission.apply(1, {
        kind: 'thrust',
        notch: 'ahead',
      })
      expect(mission.touches.thrust).toEqual({
        member: 1,
        time: 0,
      })
      run(mission, 1)
      mission.apply(0, {
        kind: 'thrust',
        notch: 'full',
      })
      expect(mission.touches.thrust?.member).toBe(0)
      expect(mission.touches.thrust?.time).toBeCloseTo(mission.time)
    })

    it('should leave a control untouched by a crew member who couldn\'t reach it', () => {
      const mission = crewMission(2)
      mission.apply(1, {
        kind: 'thrust',
        notch: 'ahead',
      })
      expect(mission.touches.thrust).toBeUndefined()
    })
  })

  describe('snapshot', () => {
    /**
     * The crew's actions for one step of a scripted mission: walks, jobs, levers and valves, each crew member busy in
     * their own room.
     * @param mission The mission to act on.
     * @param step The step's number.
     */
    function script(mission: Mission, step: number): void {
      const at = (index: number, when: number, input: CrewInput): void => {
        if (step === when && index < mission.crewMembers.length) {
          mission.apply(index, input)
        }
      }
      at(0, 0, {
        kind: 'sonarAuto',
        on: true,
      })
      at(0, 1, {
        kind: 'sonarScope',
        range: 150,
      })
      at(0, 10, {
        kind: 'walk',
        room: 'pilot',
      })
      at(0, 120, {
        kind: 'thrust',
        notch: 'full',
      })
      at(0, 400, {
        kind: 'ballast',
        order: 'dive',
      })
      at(1, 5, {
        kind: 'walk',
        room: 'maintenance',
      })
      at(1, 200, {
        kind: 'hold',
        action: {
          kind: 'oxygen',
        },
      })
      at(2, 5, {
        kind: 'walk',
        room: 'damage',
      })
      at(2, 250, {
        kind: 'takeTool',
        tool: 'welder',
      })
      at(3, 5, {
        kind: 'walk',
        room: 'engine',
      })
      if (step >= 200 && step < 260 && mission.crewMembers.length > 3) {
        mission.apply(3, {
          kind: 'powerValve',
          radians: 0.05,
        })
      }
      if (step === 350) {
        const leak = mission.hull.leaks.find((candidate) => candidate.room === 'damage')
        if (leak !== undefined) {
          at(2, 350, {
            kind: 'hold',
            action: {
              kind: 'weld',
              leakId: leak.id,
            },
          })
        }
      }
    }

    /**
     * A snapshot as the crew's database hands it back: through JSON, with every null, empty list and empty record
     * dropped.
     * @param value The snapshot, or a part of it.
     */
    function throughDatabase<T>(value: T): T {
      const tidy = (part: unknown): unknown => {
        if (Array.isArray(part)) {
          const items = part.map(tidy).filter((item) => item !== undefined)
          return items.length === 0 ? undefined : items
        }
        if (part !== null && typeof part === 'object') {
          const entries = Object.entries(part).map(([
            key,
            item,
          ]) => [
            key,
            tidy(item),
          ]).filter(([
            , item,
          ]) => item !== undefined)
          return entries.length === 0 ? undefined : Object.fromEntries(entries)
        }
        return part === null ? undefined : part
      }
      return tidy(JSON.parse(JSON.stringify(value))) as T
    }

    it.each(Array.from({
      length: MAX_CREW,
    }, (_, i) => i + 1))('should carry a crew of %i over to another computer, where it runs on exactly as it would have', (crewSize) => {
      const make = (seed: number): Mission => new Mission({
        layout: KESTREL_TRENCH,
        crewSize: crewSize,
        seed: seed,
        crewMembers: crewSize,
      })
      const original = make(7)
      for (let step = 0; step < 300; step++) {
        if (step === 30) {
          original.mineBlast('damage')
        }
        script(original, step)
        original.step(Mission.STEP_SECONDS)
      }
      // Work the script leaves at its start, set midway so the copy can't match it by starting from scratch
      original.extractSeconds = 1.25
      original.extractDepositId = first(original.deposits).id
      const member = first(original.crewMembers)
      member.pumpSeconds = 0.5
      member.dumpSeconds = 0.25
      member.dumpResource = 'gold'
      const copy = make(999)
      copy.restore(throughDatabase(original.snapshot))
      expect(copy.snapshot).toEqual(original.snapshot)
      for (let step = 300; step < 900; step++) {
        script(original, step)
        script(copy, step)
        original.step(Mission.STEP_SECONDS)
        copy.step(Mission.STEP_SECONDS)
      }
      expect(copy.snapshot).toEqual(original.snapshot)
    })

    it('should take and restore a snapshot through the reactive wrapper the game screen keeps the mission in', () => {
      const original = crewMission(2)
      original.mineBlast('engine')
      original.hold({
        kind: 'oxygen',
      })
      const wrapped = reactive(crewMission(2))
      wrapped.restore(reactive(original.snapshot))
      expect(wrapped.snapshot).toEqual(original.snapshot)
    })

    it('should write a restored state into the systems already aboard', () => {
      const original = crewMission(2)
      original.mineBlast('engine')
      const copy = crewMission(2)
      const grid = copy.grid
      const hull = copy.hull
      const member = copy.crewMembers[1]
      copy.restore(original.snapshot)
      expect(copy.grid).toBe(grid)
      expect(copy.hull).toBe(hull)
      expect(copy.crewMembers[1]).toBe(member)
      expect(copy.hull.leaks).toEqual(original.hull.leaks)
    })

    it('should keep no part of a snapshot shared with the mission it was taken from or restored into', () => {
      const original = crewMission(2)
      original.mineBlast('engine')
      const snapshot = original.snapshot
      const copy = crewMission(2)
      copy.restore(snapshot)
      first(original.hull.leaks).size = 0.01
      first(copy.hull.leaks).size = 0.02
      expect(first(snapshot.hull.leaks ?? []).size).toBe(1)
    })
  })

  describe('authority', () => {
    /**
     * A mission on a sea that leaves chance and the mission's end to another computer.
     * @param layout The seabed.
     */
    function follower(layout: MapLayout = TEST_SEA): Mission {
      return new Mission({
        layout: layout,
        crewSize: 2,
        seed: 1,
        crewMembers: 2,
        authority: false,
      })
    }

    it('should let no fire spread, and draw no chance, without authority', () => {
      const mission = follower()
      const before = mission.snapshot.random
      mission.startFire('engine')
      first(mission.fireWatch.fires).size = 1
      runAtOxygen(mission, 120, 100)
      expect(mission.fireWatch.fires.map((fire) => fire.room)).toEqual(['engine'])
      expect(mission.snapshot.random).toBe(before)
    })

    it('should open no seam below the depth limit without authority, though the hull still suffers', () => {
      const mission = follower(DEEP_SEA)
      mission.body.y = mission.balance.depthLimit + 100
      const before = mission.snapshot.random
      runAtOxygen(mission, 60, 100, () => {
        mission.body.y = mission.balance.depthLimit + 100
      })
      expect(mission.hull.leaks).toEqual([])
      expect(mission.hull.strength).toBeLessThan(100)
      expect(mission.snapshot.random).toBe(before)
    })

    it('should leave a hit against rock to the host', () => {
      const mission = follower(WALLED_SEA)
      mission.body.x = 480
      mission.body.velocityX = 6
      run(mission, 2)
      expect(mission.takeEvents().filter((event) => event.kind === 'collision')).toEqual([])
      expect(mission.hull.strength).toBe(100)
    })

    it('should leave a soft bump against rock to the host', () => {
      const mission = follower(WALLED_SEA)
      mission.body.x = 480
      mission.body.velocityX = 0.4
      run(mission, 1)
      expect(mission.takeEvents().filter((event) => event.kind === 'bump')).toEqual([])
    })

    it('should leave a mine to the host', () => {
      const mission = follower()
      const host = testMission(2)
      for (const each of [
        mission,
        host,
      ]) {
        const mine = first(each.mines)
        each.body.x = mine.x
        each.body.y = mine.y
        each.step(Mission.STEP_SECONDS)
      }
      expect(first(mission.mines).detonated).toBe(false)
      expect(first(host.mines).detonated).toBe(true)
    })

    it('should leave the mission\'s end to the host', () => {
      const mission = follower()
      mission.oxygen.level = 0
      mission.step(Mission.STEP_SECONDS)
      expect(mission.outcome).toBeNull()
    })

    it('should send no ping on Auto without authority, leaving the host\'s to come', () => {
      const mission = follower()
      mission.apply(0, {
        kind: 'sonarAuto',
        on: true,
      })
      run(mission, 6)
      expect(mission.takeEvents().filter((event) => event.kind === 'ping')).toEqual([])
    })

    it('should take on the host\'s fires, leaks, disconnect and end from its snapshot', () => {
      const mission = follower()
      const host = crewMission(2)
      host.mineBlast('engine')
      host.disconnectBattery()
      host.end({
        kind: 'lost',
        cause: 'hull',
      })
      mission.restore(host.snapshot)
      expect(mission.fireWatch.fires).toEqual(host.fireWatch.fires)
      expect(mission.hull.leaks).toEqual(host.hull.leaks)
      expect(mission.grid.disconnectSeed).toBe(host.grid.disconnectSeed)
      expect(mission.outcome).toEqual(host.outcome)
    })

    it('should take on the host\'s reconnect through the shared database, which drops nulls', async () => {
      const mission = follower()
      const host = crewMission(2)
      const database = new MemoryDatabase().client('host')
      host.disconnectBattery()
      await database.set('state', host.snapshot)
      mission.restore(await database.get('state') as MissionSnapshot)
      expect(mission.powered).toBe(false)

      placeMember(host, 0, 'engine')
      host.reconnectBattery(puzzleSeed(host))
      await database.set('state', host.snapshot)
      const reconnected = await database.get('state') as MissionSnapshot
      expect(reconnected.grid.disconnectSeed).toBeUndefined()
      mission.restore(reconnected)

      expect(mission.grid.disconnectSeed).toBeNull()
      expect(mission.powered).toBe(true)
    })
  })
})
