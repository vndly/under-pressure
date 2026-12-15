import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest'
import {ROOMS_BOW_TO_STERN, type RoomId} from '@/game/catalog'
import {KESTREL_TRENCH} from '@/game/kestrel_trench_layout'
import {Mission, type MissionEvent} from '@/game/mission'
import {CrewLink} from '@/net/crew_link'
import {CrewLobby} from '@/net/crew_lobby'
import {MemoryDatabase} from '@/net/memory_database'

/** One player's computer during the mission */
interface Computer {
  uid: string // the player's user id
  mission: Mission // the computer's mission
  link: CrewLink // its link to the crew
  played: MissionEvent[] // every event it played, in order
}

/** A crew of three on one database: Ana hosts, Ben and Cy crew */
interface Crew {
  database: MemoryDatabase // the shared database
  path: string // where the crew is in it
  ana: Computer // the host
  ben: Computer // crew member 1
  cy: Computer // crew member 2
  everyone: Computer[] // all three
}

/**
 * Gathers a crew of three through the lobby, sets it off, and links each computer's mission.
 */
async function crewOfThree(): Promise<Crew> {
  const database = new MemoryDatabase()
  const lobbies = [
    'ana',
    'ben',
    'cy',
  ].map((uid) => new CrewLobby(database.client(uid)))
  const [
    anaLobby,
    benLobby,
    cyLobby,
  ] = lobbies
  if (anaLobby === undefined || benLobby === undefined || cyLobby === undefined) {
    throw new Error('The test expects three lobbies')
  }
  const code = await anaLobby.create({
    name: 'Ana',
    map: 'kestrel',
    crewSize: 3,
  })
  await benLobby.join(code, 'Ben')
  await cyLobby.join(code, 'Cy')
  for (const lobby of lobbies) {
    lobby.watch(code, () => {})
    await lobby.setReady(code, true)
  }
  await anaLobby.start(code)
  await vi.advanceTimersByTimeAsync(0)
  const match = CrewLobby.parseMatch(code, await database.client('ana').get(anaLobby.path(code)))
  if (match === null) {
    throw new Error('The crew should exist')
  }

  const computer = (uid: string): Computer => {
    const seat = match.seats[uid]
    if (seat === undefined) {
      throw new Error(`No seat for ${uid}`)
    }
    const mission = new Mission({
      layout: KESTREL_TRENCH,
      crewSize: match.crewSize,
      seed: match.seed,
      crewMembers: match.crewSize,
      localMember: seat.member,
      authority: uid === match.host,
    })
    const link = new CrewLink({
      database: database.client(uid),
      path: anaLobby.path(code),
      mission: mission,
      host: match.host,
      seats: match.seats,
    })
    link.start()
    return {
      uid: uid,
      mission: mission,
      link: link,
      played: [],
    }
  }
  const ana = computer('ana')
  const ben = computer('ben')
  const cy = computer('cy')
  return {
    database: database,
    path: anaLobby.path(code),
    ana: ana,
    ben: ben,
    cy: cy,
    everyone: [
      ana,
      ben,
      cy,
    ],
  }
}

/**
 * Runs every computer's game loop for a while, as the game screen does, with the clock moving on.
 * @param crew The crew.
 * @param seconds How long.
 */
function run(crew: Crew, seconds: number): void {
  for (let time = 0; time < seconds; time += Mission.STEP_SECONDS) {
    for (const computer of crew.everyone) {
      computer.link.beforeStep()
      computer.mission.step(Mission.STEP_SECONDS)
      computer.played.push(...computer.link.takeEvents())
    }
    vi.advanceTimersByTime(Mission.STEP_SECONDS * 1000)
  }
}

/**
 * Stands a crew member in a room at once, on every computer.
 * @param crew The crew.
 * @param index The crew member.
 * @param room Where to stand.
 */
function place(crew: Crew, index: number, room: RoomId): void {
  for (const computer of crew.everyone) {
    const member = computer.mission.crewMembers[index]
    if (member === undefined) {
      throw new Error(`The test expects crew member ${index}`)
    }
    member.destination = room
    member.position = ROOMS_BOW_TO_STERN.indexOf(room)
  }
}

describe('CrewLink', () => {
  let crew: Crew | null = null

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
      ],
    })
  })

  afterEach(() => {
    for (const computer of crew?.everyone ?? []) {
      computer.link.dispose()
    }
    crew = null
    vi.useRealTimers()
  })

  it('should take a crew member\'s thrust to the host and bring it back to everyone in the host\'s state', async () => {
    crew = await crewOfThree()
    place(crew, 1, 'pilot')

    crew.ben.mission.setThrust('ahead')
    run(crew, 0.5)

    expect(crew.ana.mission.helm.thrustNotch).toBe('ahead')
    expect(crew.cy.mission.helm.thrustNotch).toBe('ahead')
    expect(crew.ben.mission.helm.thrustNotch).toBe('ahead')
    expect(crew.ana.mission.touches.thrust?.member).toBe(1)
    // Each action is taken off the database once the host has it
    expect(await crew.database.client('ana').get(`${crew.path}/inputs`)).toBeNull()
  })

  it.each([
    [
      'a hold naming no job',
      {
        kind: 'hold',
      },
    ],
    [
      'a lever set to no notch it has',
      {
        kind: 'thrust',
        notch: 'warp',
      },
    ],
    [
      'an action the game doesn\'t know',
      {
        kind: 'selfDestruct',
      },
    ],
  ])('should apply nothing of a crewmate\'s message holding %s, and go on with the next', async (_, input) => {
    crew = await crewOfThree()
    place(crew, 1, 'pilot')
    const ben = crew.database.client('ben')

    await ben.push(`${crew.path}/inputs/ben`, {
      seq: 1,
      at: {
        position: ROOMS_BOW_TO_STERN.indexOf('pilot'),
        destination: 'pilot',
      },
      input: input,
    })
    run(crew, 0.5)
    expect(crew.ana.mission.helm.thrustNotch).toBe('stop')
    crew.ben.mission.walkTo('maintenance')
    run(crew, 3)

    expect(crew.ana.mission.crewMembers[1]?.room).toBe('maintenance')
  })

  it('should play a crewmate\'s sounds from the host\'s state, once, on every other computer', async () => {
    crew = await crewOfThree()
    place(crew, 1, 'damage')

    crew.ben.mission.takeTool('welder')
    run(crew, 3)

    for (const computer of crew.everyone) {
      expect(computer.played.filter((event) => event.kind === 'taken')).toEqual([
        {
          kind: 'taken',
          tool: 'welder',
          member: 1,
        },
      ])
    }
  })

  it('should let go of the job of a crew member who dropped out, leaving their tool in their hands', async () => {
    crew = await crewOfThree()
    place(crew, 1, 'damage')
    crew.ben.mission.takeTool('pump')
    run(crew, 0.5)
    place(crew, 1, 'maintenance')
    for (const computer of crew.everyone) {
      computer.mission.hydraulics.pressure = 50
    }
    crew.ben.mission.hold({
      kind: 'hydraulics',
    })
    run(crew, 0.5)
    const benOnHost = crew.ana.mission.crewMembers[1]
    expect(benOnHost?.holding).toEqual({
      kind: 'hydraulics',
    })

    crew.database.disconnect('ben')
    run(crew, 0.5)

    expect(benOnHost?.holding).toBeNull()
    expect(benOnHost?.tools).toEqual(['pump'])
    expect(crew.cy.mission.crewMembers[1]?.holding).toBeNull()
    expect(crew.ana.mission.outcome).toBeNull()
  })

  it('should let go of the job a crew member held down just before dropping out, though the host hadn\'t applied it yet', async () => {
    crew = await crewOfThree()
    place(crew, 1, 'maintenance')
    for (const computer of crew.everyone) {
      computer.mission.hydraulics.pressure = 50
    }

    crew.ben.mission.hold({
      kind: 'hydraulics',
    })
    crew.database.disconnect('ben')
    run(crew, 0.5)

    expect(crew.ana.mission.crewMembers[1]?.holding).toBeNull()
  })

  it('should end every crew member\'s mission as abandoned when the host drops out', async () => {
    crew = await crewOfThree()
    run(crew, 0.5)

    crew.database.disconnect('ana')
    run(crew, 0.5)
    expect(crew.ben.mission.outcome).toBeNull()
    run(crew, CrewLink.HOST_GRACE_MS / 1000)

    expect(crew.ben.mission.outcome).toEqual({
      kind: 'abandoned',
    })
    expect(crew.cy.mission.outcome).toEqual({
      kind: 'abandoned',
    })
    for (const computer of [
      crew.ben,
      crew.cy,
    ]) {
      expect(computer.played.filter((event) => event.kind === 'ended')).toEqual([
        {
          kind: 'ended',
          outcome: {
            kind: 'abandoned',
          },
        },
      ])
    }
  })

  it('should play on when the host comes back in time, and end as abandoned once it drops out for good', async () => {
    crew = await crewOfThree()
    run(crew, 0.5)

    crew.database.disconnect('ana')
    run(crew, CrewLink.HOST_GRACE_MS / 1000 - 1)
    crew.database.reconnect('ana')
    await vi.advanceTimersByTimeAsync(0)
    run(crew, CrewLink.HOST_GRACE_MS / 1000 + 1)

    for (const computer of [
      crew.ben,
      crew.cy,
    ]) {
      expect(computer.mission.outcome).toBeNull()
      expect(computer.played.filter((event) => event.kind === 'ended')).toEqual([])
    }

    crew.database.disconnect('ana')
    run(crew, CrewLink.HOST_GRACE_MS / 1000 + 0.5)

    for (const computer of [
      crew.ben,
      crew.cy,
    ]) {
      expect(computer.mission.outcome).toEqual({
        kind: 'abandoned',
      })
    }
  })

  it('should let go again of the job of a crew member who came back and dropped out once more', async () => {
    crew = await crewOfThree()
    place(crew, 1, 'maintenance')
    for (const computer of crew.everyone) {
      computer.mission.hydraulics.pressure = 50
    }
    crew.database.disconnect('ben')
    run(crew, 0.5)
    crew.database.reconnect('ben')
    await vi.advanceTimersByTimeAsync(0)

    crew.ben.mission.hold({
      kind: 'hydraulics',
    })
    run(crew, 0.5)
    const benOnHost = crew.ana.mission.crewMembers[1]
    expect(benOnHost?.holding).toEqual({
      kind: 'hydraulics',
    })

    crew.database.disconnect('ben')
    run(crew, 0.5)

    expect(benOnHost?.holding).toBeNull()
  })

  it('should bring the host\'s end to everyone, and mark the crew ended', async () => {
    crew = await crewOfThree()
    run(crew, 0.5)

    crew.ana.mission.end({
      kind: 'lost',
      cause: 'hull',
    })
    run(crew, 0.5)

    for (const computer of crew.everyone) {
      expect(computer.mission.outcome).toEqual({
        kind: 'lost',
        cause: 'hull',
      })
      expect(computer.played.filter((event) => event.kind === 'ended')).toHaveLength(1)
    }
    expect(await crew.database.client('ben').get(`${crew.path}/status`)).toBe('ended')
  })
})
