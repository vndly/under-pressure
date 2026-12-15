import {describe, it, expect, vi, afterEach, beforeEach} from 'vitest'
import {STANDARD_TWEAKS} from '@/game/mission_tweaks'
import {isCrewCode} from '@/net/crew_codes'
import type {CrewDatabase} from '@/net/crew_database'
import {CrewLobby, isCrewMessage, type CrewMatch} from '@/net/crew_lobby'
import {MemoryDatabase} from '@/net/memory_database'

/** A shared database and a lobby per player, by user id */
interface Players {
  database: MemoryDatabase // the shared database
  lobby: (uid: string) => CrewLobby // the lobby as a player's browser sees it
}

/**
 * Players meeting in one in-memory database.
 */
function players(): Players {
  const database = new MemoryDatabase()
  const lobbies = new Map<string, CrewLobby>()
  return {
    database: database,
    lobby: (uid) => {
      const known = lobbies.get(uid)
      if (known !== undefined) {
        return known
      }
      const lobby = new CrewLobby(database.client(uid))
      lobbies.set(uid, lobby)
      return lobby
    },
  }
}

/**
 * Makes a crew with Ana as its host.
 * @param group The players.
 * @param crewSize How many seats.
 */
async function anasCrew(group: Players, crewSize: number): Promise<string> {
  return group.lobby('ana').create({
    name: 'Ana',
    map: 'kestrel',
    crewSize: crewSize,
  })
}

/**
 * Reads a crew as it is now.
 * @param group The players.
 * @param code The crew's code.
 */
async function read(group: Players, code: string): Promise<CrewMatch | null> {
  const lobby = group.lobby('reader')
  return CrewLobby.parseMatch(code, await group.database.client('reader').get(lobby.path(code)))
}

/**
 * Lets the writes started by listeners land.
 */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve()
  }
}

describe('CrewLobby', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('create', () => {
    it('should make a crew under the dev root, its host in the first seat', async () => {
      const group = players()

      const code = await anasCrew(group, 3)

      expect(isCrewCode(code)).toBe(true)
      expect(group.lobby('ana').path(code)).toBe(`dev/matches/${code}`)
      const match = await read(group, code)
      expect(match).toMatchObject({
        host: 'ana',
        hostName: 'Ana',
        map: 'kestrel',
        crewSize: 3,
        status: 'lobby',
        seats: {
          ana: {
            name: 'Ana',
            member: 0,
            ready: false,
            online: true,
          },
        },
      })
    })

    it('should keep the host\'s tweaks with the crew, and standard ones when none are given', async () => {
      const group = players()
      const tweaks = {
        difficulty: 50,
        fuel: 150,
        battery: 100,
        hold: 80,
      }

      const tweaked = await group.lobby('ana').create({
        name: 'Ana',
        map: 'kestrel',
        crewSize: 2,
        tweaks: tweaks,
      })
      const plain = await anasCrew(group, 2)

      expect((await read(group, tweaked))?.tweaks).toEqual(tweaks)
      expect((await read(group, plain))?.tweaks).toEqual(STANDARD_TWEAKS)
    })

    it('should try another code when the one drawn is taken, leaving that crew alone', async () => {
      const group = players()
      const random = vi.spyOn(Math, 'random')
      random.mockReturnValue(0)
      const first = await anasCrew(group, 2)
      expect(first).toBe('AAAA')

      // The seed, then a code that is taken, then a free one
      random.mockReturnValueOnce(0.5).mockReturnValueOnce(0)
        .mockReturnValueOnce(0)
        .mockReturnValueOnce(0)
        .mockReturnValueOnce(0)
        .mockReturnValue(0.5)
      const second = await group.lobby('ben').create({
        name: 'Ben',
        map: 'petrel',
        crewSize: 2,
      })

      expect(second).not.toBe('AAAA')
      expect((await read(group, 'AAAA'))?.host).toBe('ana')
      expect((await read(group, second))?.host).toBe('ben')
    })
  })

  describe('join', () => {
    it('should seat each joiner as the next crew member, and give a returning browser its seat back', async () => {
      const group = players()
      const code = await anasCrew(group, 3)

      expect(await group.lobby('ben').join(code, 'Ben')).toEqual({
        joined: true,
        member: 1,
      })
      expect(await group.lobby('ben').join(code, 'Ben')).toEqual({
        joined: true,
        member: 1,
      })
      expect(await group.lobby('cy').join(code, 'Cy')).toEqual({
        joined: true,
        member: 2,
      })
      expect(Object.keys((await read(group, code))?.seats ?? {})).toHaveLength(3)
    })

    it('should give one of two players racing for the last seat the seat, and turn the other away', async () => {
      const group = players()
      const code = await anasCrew(group, 3)
      await group.lobby('ben').join(code, 'Ben')

      const results = await Promise.all([
        group.lobby('cy').join(code, 'Cy'),
        group.lobby('dee').join(code, 'Dee'),
      ])

      expect(results).toContainEqual({
        joined: true,
        member: 2,
      })
      expect(results).toContainEqual({
        joined: false,
        reason: 'full',
      })
      expect(Object.keys((await read(group, code))?.seats ?? {})).toHaveLength(3)
    })

    it('should seat a joiner in place of their own seat outside the crew, counting no seat outside the crew as taken', async () => {
      const group = players()
      const code = await anasCrew(group, 2)
      const writer = group.database.client('writer')
      for (const uid of [
        'ben',
        'cy',
      ]) {
        await writer.set(group.lobby('writer').path(code, `seats/${uid}`), {
          name: uid,
          member: 5,
          ready: false,
          online: true,
        })
      }

      expect(await group.lobby('ben').join(code, 'Ben')).toEqual({
        joined: true,
        member: 1,
      })
      expect((await read(group, code))?.seats.ben?.member).toBe(1)
    })

    it('should turn away a fourth joiner of a crew of 3', async () => {
      const group = players()
      const code = await anasCrew(group, 3)
      await group.lobby('ben').join(code, 'Ben')
      await group.lobby('cy').join(code, 'Cy')

      expect(await group.lobby('dee').join(code, 'Dee')).toEqual({
        joined: false,
        reason: 'full',
      })
    })

    it('should fail rather than seat a joiner whose seat the database never wrote', async () => {
      const group = players()
      const code = await anasCrew(group, 3)
      const client = group.database.client('ben')
      // The seats keep changing under the join until the database gives up
      const busy = new CrewLobby({
        ...client,
        transaction: async (path, update) => {
          const value = await client.get(path)
          update(value)
          return {
            committed: false,
            value: value,
          }
        },
      })

      await expect(busy.join(code, 'Ben')).rejects.toThrow('Could not take a seat. Try again.')
      expect(Object.keys((await read(group, code))?.seats ?? {})).toEqual(['ana'])
    })

    it('should turn away a code no crew has', async () => {
      expect(await players().lobby('ben').join('XXXX', 'Ben')).toEqual({
        joined: false,
        reason: 'missing',
      })
    })

    it('should give a freed seat\'s crew member to the next joiner', async () => {
      const group = players()
      const code = await anasCrew(group, 3)
      await group.lobby('ben').join(code, 'Ben')
      await group.lobby('cy').join(code, 'Cy')

      await group.lobby('ben').leave(code)

      expect(await group.lobby('dee').join(code, 'Dee')).toEqual({
        joined: true,
        member: 1,
      })
    })
  })

  describe('leaving the lobby', () => {
    it('should take the crew away when its host leaves, or drops out', async () => {
      const group = players()
      const left = await anasCrew(group, 2)
      await group.lobby('ben').join(left, 'Ben')

      await group.lobby('ana').leave(left)
      expect(await read(group, left)).toBeNull()

      const dropped = await group.lobby('cy').create({
        name: 'Cy',
        map: 'kestrel',
        crewSize: 2,
      })
      group.database.disconnect('cy')
      expect(await read(group, dropped)).toBeNull()
    })

    it('should never leave a crew that set off short of a seat, when a player leaves just as it sets off', async () => {
      const group = players()
      const code = await anasCrew(group, 2)
      await group.lobby('ben').join(code, 'Ben')
      await group.lobby('ana').setReady(code, true)
      await group.lobby('ben').setReady(code, true)

      const [
        , started,
      ] = await Promise.all([
        group.lobby('ben').leave(code),
        group.lobby('ana').start(code),
      ])

      const match = await read(group, code)
      expect(started).toBe(match?.status === 'playing')
      if (started) {
        expect(match?.seats.ben).toMatchObject({
          member: 1,
          online: false,
        })
      } else {
        expect(match?.seats.ben).toBeUndefined()
      }
    })

    it('should free only the seat of a player who drops out', async () => {
      const group = players()
      const code = await anasCrew(group, 3)
      await group.lobby('ben').join(code, 'Ben')

      group.database.disconnect('ben')

      expect(Object.keys((await read(group, code))?.seats ?? {})).toEqual(['ana'])
    })
  })

  describe('start', () => {
    it('should set off a full crew once every seat is ready, and not before', async () => {
      const group = players()
      const code = await anasCrew(group, 2)
      await group.lobby('ana').setReady(code, true)
      expect(await group.lobby('ana').start(code)).toBe(false)

      await group.lobby('ben').join(code, 'Ben')
      expect(await group.lobby('ana').start(code)).toBe(false)
      expect(await group.lobby('ben').start(code)).toBe(false)

      await group.lobby('ben').setReady(code, true)
      expect(await group.lobby('ben').start(code)).toBe(false)
      expect((await read(group, code))?.status).toBe('lobby')
      expect(await group.lobby('ana').start(code)).toBe(true)
      expect((await read(group, code))?.status).toBe('playing')
    })

    it('should turn away a new joiner once the crew has set off, but seat a returning one', async () => {
      const group = players()
      const code = await anasCrew(group, 2)
      await group.lobby('ben').join(code, 'Ben')
      await group.lobby('ana').setReady(code, true)
      await group.lobby('ben').setReady(code, true)
      await group.lobby('ana').start(code)

      expect(await group.lobby('cy').join(code, 'Cy')).toEqual({
        joined: false,
        reason: 'started',
      })
      expect(await group.lobby('ben').join(code, 'Ben')).toEqual({
        joined: true,
        member: 1,
      })
    })

    it('should mark the seat of a player leaving the mission offline with a write to the seat alone', async () => {
      const group = players()
      const code = await anasCrew(group, 2)
      await group.lobby('ben').join(code, 'Ben')
      await group.lobby('ana').setReady(code, true)
      await group.lobby('ben').setReady(code, true)
      await group.lobby('ana').start(code)
      // The host's state is rewritten inside the crew five times a second: a transaction on the whole crew could keep
      // being cancelled
      const client = group.database.client('ben')
      const leaving = new CrewLobby({
        ...client,
        transaction: () => Promise.reject(new Error('No transaction on the crew during the mission')),
      })

      await leaving.leave(code)

      expect((await read(group, code))?.seats.ben).toMatchObject({
        member: 1,
        online: false,
      })
    })

    it('should mark a dropped seat offline once the crew has set off, keeping it, and online again on its return', async () => {
      const group = players()
      const code = await anasCrew(group, 2)
      const watched: (CrewMatch | null)[] = []
      group.lobby('ben').watch(code, (match) => watched.push(match))
      await group.lobby('ben').join(code, 'Ben')
      await group.lobby('ana').setReady(code, true)
      await group.lobby('ben').setReady(code, true)
      await group.lobby('ana').start(code)
      await settle()
      expect(watched.at(-1)?.status).toBe('playing')

      group.database.disconnect('ben')
      expect((await read(group, code))?.seats.ben).toMatchObject({
        member: 1,
        online: false,
      })

      await group.lobby('ben').join(code, 'Ben')
      expect((await read(group, code))?.seats.ben?.online).toBe(true)

      group.database.disconnect('ana')
      const match = await read(group, code)
      expect(match?.status).toBe('playing')
      expect(match?.seats.ana?.online).toBe(false)
      expect(match?.seats.ben?.online).toBe(true)
    })

    it('should mark a seat online again, and offline on its next drop, when the connection comes back mid-mission', async () => {
      const group = players()
      const code = await anasCrew(group, 2)
      await group.lobby('ben').join(code, 'Ben')
      for (const uid of [
        'ana',
        'ben',
      ]) {
        group.lobby(uid).watch(code, () => {})
        await group.lobby(uid).setReady(code, true)
      }
      await group.lobby('ana').start(code)
      await settle()

      for (const uid of [
        'ana',
        'ben',
      ]) {
        group.database.disconnect(uid)
        expect((await read(group, code))?.seats[uid]?.online).toBe(false)

        group.database.reconnect(uid)
        // Setting the disconnect write up again races each request against a timer, so it takes more than a few turns
        await new Promise((resolve) => {
          setTimeout(resolve, 0)
        })
        expect((await read(group, code))?.seats[uid]?.online).toBe(true)

        group.database.disconnect(uid)
        expect((await read(group, code))?.seats[uid]?.online).toBe(false)
      }
      const match = await read(group, code)
      expect(match?.status).toBe('playing')
      expect(match?.seats.ben?.member).toBe(1)
    })

    it('should mark its seat online again when an offline mark lands while it is connected', async () => {
      const group = players()
      const code = await anasCrew(group, 2)
      await group.lobby('ben').join(code, 'Ben')
      for (const uid of [
        'ana',
        'ben',
      ]) {
        group.lobby(uid).watch(code, () => {})
        await group.lobby(uid).setReady(code, true)
      }
      await group.lobby('ana').start(code)
      await settle()

      // The disconnect write of a connection the server noticed dead only after the player had come back
      for (const uid of [
        'ana',
        'ben',
      ]) {
        await group.database.client('server').set(group.lobby(uid).path(code, `seats/${uid}/online`), false)
        await settle()
        expect((await read(group, code))?.seats[uid]?.online).toBe(true)
      }
    })

    it('should not mark the seat of a player who stopped watching the crew online again', async () => {
      const group = players()
      const code = await anasCrew(group, 2)
      await group.lobby('ben').join(code, 'Ben')
      const stopWatching = group.lobby('ben').watch(code, () => {})
      await group.lobby('ana').setReady(code, true)
      await group.lobby('ben').setReady(code, true)
      await group.lobby('ana').start(code)
      await settle()

      group.database.disconnect('ben')
      stopWatching()
      group.database.reconnect('ben')
      await new Promise((resolve) => {
        setTimeout(resolve, 0)
      })

      expect((await read(group, code))?.seats.ben?.online).toBe(false)
    })
  })

  describe('a connection that drops while a disconnect write is set up', () => {
    /**
     * A browser's connection whose first requests to set up a disconnect write get no answer, as when the connection
     * drops just after they went out and Firebase forgets them.
     * @param database The shared database.
     * @param uid The browser's user id.
     * @param unanswered How many requests get no answer.
     */
    function droppingClient(database: MemoryDatabase, uid: string, unanswered: number): {client: CrewDatabase,
      asked: () => number} {
      const client = database.client(uid)
      let asked = 0
      return {
        client: {
          ...client,
          onDisconnect: (path) => {
            const writes = client.onDisconnect(path)
            const answer = (write: () => Promise<void>) => {
              asked++
              return asked <= unanswered ? new Promise<void>(() => {}) : write()
            }
            return {
              set: (value) => answer(() => writes.set(value)),
              remove: () => answer(() => writes.remove()),
              cancel: () => answer(() => writes.cancel()),
            }
          },
        },
        asked: () => asked,
      }
    }

    beforeEach(() => {
      vi.useFakeTimers({
        toFake: [
          'setTimeout',
          'clearTimeout',
        ],
      })
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('should ask again when no answer comes, and take the seat with its disconnect write set up', async () => {
      const group = players()
      const code = await anasCrew(group, 2)
      const ben = droppingClient(group.database, 'ben', 1)

      const joining = new CrewLobby(ben.client).join(code, 'Ben')
      await vi.advanceTimersByTimeAsync(10_000)

      expect(await joining).toEqual({
        joined: true,
        member: 1,
      })
      expect(ben.asked()).toBe(2)
      group.database.disconnect('ben')
      expect(await group.database.client('ana').get(group.lobby('ana').path(code, 'seats/ben'))).toBeNull()
    })

    it('should not mark the seat online again for a player who left while it was still being taken back', async () => {
      const group = players()
      const code = await anasCrew(group, 2)
      const client = group.database.client('ben')
      let stall = false
      const ben = new CrewLobby({
        ...client,
        onDisconnect: (path) => {
          const writes = client.onDisconnect(path)
          // The next request gets no answer, once, as when the connection drops again just after coming back
          const answer = (write: () => Promise<void>) => {
            if (stall) {
              stall = false
              return new Promise<void>(() => {})
            }
            return write()
          }
          return {
            set: (value) => answer(() => writes.set(value)),
            remove: () => answer(() => writes.remove()),
            cancel: () => answer(() => writes.cancel()),
          }
        },
      })
      await ben.join(code, 'Ben')
      const stopWatching = ben.watch(code, () => {})
      await group.lobby('ana').setReady(code, true)
      await ben.setReady(code, true)
      await group.lobby('ana').start(code)
      await vi.advanceTimersByTimeAsync(0)

      group.database.disconnect('ben')
      stall = true
      group.database.reconnect('ben')
      await vi.advanceTimersByTimeAsync(0)
      stopWatching()
      await ben.leave(code)
      await vi.advanceTimersByTimeAsync(10_000)

      expect((await read(group, code))?.seats.ben?.online).toBe(false)
    })

    it('should not mark the seat online before its disconnect write is set up again after a reconnect', async () => {
      const group = players()
      const code = await anasCrew(group, 2)
      const client = group.database.client('ben')
      let stall = false
      const ben = new CrewLobby({
        ...client,
        onDisconnect: (path) => {
          const writes = client.onDisconnect(path)
          // The next request gets no answer, once, so setting the disconnect write up again is still under way
          const answer = (write: () => Promise<void>) => {
            if (stall) {
              stall = false
              return new Promise<void>(() => {})
            }
            return write()
          }
          return {
            set: (value) => answer(() => writes.set(value)),
            remove: () => answer(() => writes.remove()),
            cancel: () => answer(() => writes.cancel()),
          }
        },
      })
      await ben.join(code, 'Ben')
      ben.watch(code, () => {})
      await group.lobby('ana').setReady(code, true)
      await ben.setReady(code, true)
      await group.lobby('ana').start(code)
      await vi.advanceTimersByTimeAsync(0)

      group.database.disconnect('ben')
      stall = true
      group.database.reconnect('ben')
      await vi.advanceTimersByTimeAsync(0)
      // The host's state lands meanwhile, telling Ben the crew with his seat still offline
      await group.database.client('ana').set(group.lobby('ana').path(code, 'snapshot'), {
        state: 1,
      })
      await vi.advanceTimersByTimeAsync(0)
      group.database.disconnect('ben')

      expect((await read(group, code))?.seats.ben?.online).toBe(false)
    })

    it('should give up, saying the crews can\'t be reached, once no answer ever comes', async () => {
      const group = players()
      const code = await anasCrew(group, 2)
      const ben = droppingClient(group.database, 'ben', Infinity)

      const joining = new CrewLobby(ben.client).join(code, 'Ben')
      const refused = expect(joining).rejects.toThrow('Could not reach the crews. Try again.')
      await vi.advanceTimersByTimeAsync(60_000)

      await refused
      // The seat taken is given up, so it neither fills the crew nor keeps it from setting off
      expect(await group.database.client('ana').get(group.lobby('ana').path(code, 'seats/ben'))).toBeNull()
    })

    it('should give up a crew it made, once its disconnect write never gets an answer', async () => {
      const group = players()
      const ana = droppingClient(group.database, 'ana', Infinity)
      const lobby = new CrewLobby(ana.client)
      vi.spyOn(Math, 'random').mockReturnValue(0)
      const made = lobby.path('AAAA')

      const creating = lobby.create({
        name: 'Ana',
        map: 'kestrel',
        crewSize: 2,
      })
      const refused = expect(creating).rejects.toThrow('Could not reach the crews. Try again.')
      await vi.advanceTimersByTimeAsync(60_000)

      await refused
      expect(await group.database.client('ben').get(made)).toBeNull()
    })
  })

  describe('find', () => {
    it('should read a crew once, and nothing for a code no crew has', async () => {
      const group = players()
      const code = await anasCrew(group, 3)

      const found = await group.lobby('ben').find(code)

      expect(found?.hostName).toBe('Ana')
      expect(found?.crewSize).toBe(3)
      expect(await group.lobby('ben').find(code === 'HF7M' ? 'KR4M' : 'HF7M')).toBeNull()
    })
  })

  describe('watchOpen', () => {
    it('should list the crews still gathering, newest first', async () => {
      const group = players()
      const now = vi.spyOn(Date, 'now')
      now.mockReturnValue(1000)
      const older = await anasCrew(group, 2)
      now.mockReturnValue(2000)
      const newer = await group.lobby('cy').create({
        name: 'Cy',
        map: 'petrel',
        crewSize: 3,
      })
      const listed: string[][] = []

      group.lobby('dee').watchOpen((matches) => listed.push(matches.map((match) => match.code)))
      await group.lobby('ben').join(older, 'Ben')
      await group.lobby('ana').setReady(older, true)
      await group.lobby('ben').setReady(older, true)
      await group.lobby('ana').start(older)

      expect(listed[0]).toEqual([
        newer,
        older,
      ])
      expect(listed.at(-1)).toEqual([newer])
    })
  })

  describe('parseMatch', () => {
    it('should give a crew saved without tweaks, or with garbled ones, tweaks on their sliders', () => {
      const saved = {
        host: 'ana',
        map: 'kestrel',
        crewSize: 2,
        seed: 1,
        status: 'lobby',
      }

      expect(CrewLobby.parseMatch('HF7M', saved)?.tweaks).toEqual(STANDARD_TWEAKS)
      expect(CrewLobby.parseMatch('HF7M', {
        ...saved,
        tweaks: {
          difficulty: 500,
          fuel: 'lots',
        },
      })?.tweaks).toEqual({
        ...STANDARD_TWEAKS,
        difficulty: 100,
      })
    })

    it('should read a crew whose size isn\'t a whole number from 2 to 4 as no crew', () => {
      const saved = {
        host: 'ana',
        map: 'kestrel',
        seed: 1,
        status: 'lobby',
      }

      for (const crewSize of [
        1e9,
        2.5,
        1,
        5,
        0,
      ]) {
        expect(CrewLobby.parseMatch('HF7M', {
          ...saved,
          crewSize: crewSize,
        })).toBeNull()
      }
      expect(CrewLobby.parseMatch('HF7M', {
        ...saved,
        crewSize: 4,
      })?.crewSize).toBe(4)
    })

    it('should leave out seats whose crew member is outside the crew', () => {
      const seat = {
        name: 'Ana',
        ready: false,
        online: true,
      }

      const match = CrewLobby.parseMatch('HF7M', {
        host: 'ana',
        map: 'kestrel',
        crewSize: 2,
        seed: 1,
        status: 'lobby',
        seats: {
          ana: {
            ...seat,
            member: 0,
          },
          bea: {
            ...seat,
            member: 1,
          },
          cid: {
            ...seat,
            member: 2,
          },
          dan: {
            ...seat,
            member: -1,
          },
          eva: {
            ...seat,
            member: 1.5,
          },
        },
      })

      expect(Object.keys(match?.seats ?? {})).toEqual([
        'ana',
        'bea',
      ])
    })
  })

  describe('isCrewMessage', () => {
    it('should take every reason a player can\'t go on with a crew', () => {
      for (const message of [
        'missing',
        'full',
        'started',
        'unreachable',
        'closed',
      ]) {
        expect(isCrewMessage(message)).toBe(true)
      }
    })

    it('should refuse anything else, such as the words an older version of the game left in the history', () => {
      for (const value of [
        'That crew is full',
        '',
        null,
        undefined,
        3,
        {},
      ]) {
        expect(isCrewMessage(value)).toBe(false)
      }
    })
  })
})
