/**
 * Where a crew gathers before a mission: one player makes a crew and reads its code out, friends join with the code or
 * from the list of open crews, everyone says they are ready, and the host sets off once every seat is taken.
 */
import {MAX_CREW} from '@/game/balance'
import {parseTweaks, STANDARD_TWEAKS, type MissionTweaks} from '@/game/mission_tweaks'
import {createCrewCode} from '@/net/crew_codes'
import type {CrewDatabase, Unsubscribe} from '@/net/crew_database'

/** Where a crew is: gathering, on its mission, or done */
export type CrewStatus = 'lobby' | 'playing' | 'ended'

/** One player's seat in a crew */
export interface CrewSeat {
  name: string // the player's name
  member: number // the crew member they play, by index; the host is 0
  ready: boolean // whether they said they are ready to set off
  online: boolean // false once their computer dropped out of the mission
}

/** A crew as the database keeps it, without the mission's inputs and state */
export interface CrewMatch {
  code: string // the crew's code, which is also its key
  host: string // the host's user id
  hostName: string // the host's name, for the list of open crews
  map: string // the map the mission is on, by id
  crewSize: number // how many seats the crew has
  tweaks: MissionTweaks // the host's tweaks to the mission's balance
  seed: number // drives the mission's random events
  status: CrewStatus // where the crew is
  createdAt: number // when the crew was made, in milliseconds since 1970
  seats: Record<string, CrewSeat> // every seat taken, by user id
}

/** Why a join is turned down: no crew has the code, the crew is full, or it has set off without the player */
export type JoinRefusal = 'missing' | 'full' | 'started'

/** What a join came to: a seat, or the reason there is none */
export type JoinResult = {joined: true,
  member: number} | {joined: false,
    reason: JoinRefusal}

/**
 * Why the player can't go on with a crew, which the screens put in words: a join turned down, the crews' database out
 * of reach, or the host closing the crew before it set off
 */
export type CrewMessage = JoinRefusal | 'unreachable' | 'closed'

/** Every reason the player can't go on with a crew */
export const CREW_MESSAGES: readonly CrewMessage[] = [
  'missing',
  'full',
  'started',
  'unreachable',
  'closed',
]

/**
 * Tells whether a value is one of the reasons the player can't go on with a crew, such as one read back from the
 * page's history, which an older version of the game may have left there in words.
 * @param value The value to check.
 */
export function isCrewMessage(value: unknown): value is CrewMessage {
  return CREW_MESSAGES.some((message) => message === value)
}

const CODE_TRIES = 5 // how many codes to try before giving up on finding a free one
const DISCONNECT_ANSWER_MS = 5000 // how long to wait for the database to answer a disconnect write being set up
const DISCONNECT_TRIES = 6 // how many times to ask before giving up on a disconnect write
const MIN_CREW = 2 // the fewest seats a crew has: one player alone plays solo
const STATUSES: readonly CrewStatus[] = [
  'lobby',
  'playing',
  'ended',
]

/**
 * Makes, lists, joins, readies and starts crews in the shared database, for this browser's user id. In the lobby a
 * player's dropped connection takes their seat away, and the host's takes the whole crew; once the mission starts, a
 * dropped connection only marks the seat offline, so the rest of the crew can tell.
 */
export class CrewLobby {
  private readonly database: CrewDatabase // this browser's connection to the shared database
  private readonly root: string // the tree's root: dev on the dev server, prod in the built game

  /**
   * Gathers crews in a database.
   * @param database This browser's connection to the shared database.
   * @param root The tree's root; dev on the dev server and prod in the built game unless told.
   */
  constructor(database: CrewDatabase, root: string = import.meta.env.DEV ? 'dev' : 'prod') {
    this.database = database
    this.root = root
  }

  /** This browser's user id */
  get uid(): string {
    return this.database.uid
  }

  /**
   * The path of a crew, or of something inside it.
   * @param code The crew's code.
   * @param below The path inside the crew, if any.
   */
  path(code: string, below = ''): string {
    return below === '' ? `${this.root}/matches/${code}` : `${this.root}/matches/${code}/${below}`
  }

  /**
   * Makes a crew with this player as its host, crew member 0, and returns its code. The code is claimed by a write that
   * fails if the crew exists, trying a few codes.
   * @param options The host's name, the map, how many seats the crew has and the host's tweaks.
   * @param options.name The host's name.
   * @param options.map The map, by id.
   * @param options.crewSize How many seats.
   * @param options.tweaks The host's tweaks to the mission's balance; standard unless told.
   */
  async create(options: {name: string,
    map: string,
    crewSize: number,
    tweaks?: MissionTweaks}): Promise<string> {
    const seed = Math.floor(Math.random() * 2 ** 31)
    for (let i = 0; i < CODE_TRIES; i++) {
      const code = createCrewCode()
      const match: Omit<CrewMatch, 'code'> = {
        host: this.uid,
        hostName: options.name,
        map: options.map,
        crewSize: options.crewSize,
        tweaks: options.tweaks ?? STANDARD_TWEAKS,
        seed: seed,
        status: 'lobby',
        createdAt: Date.now(),
        seats: {
          [this.uid]: {
            name: options.name,
            member: 0,
            ready: false,
            online: true,
          },
        },
      }
      const result = await this.database.transaction(this.path(code), (current) => (current === null ? match : undefined))
      if (result.committed) {
        await this.removeOnDisconnect(this.path(code))
        return code
      }
    }
    throw new Error('Could not find a free crew code. Try again.')
  }

  /**
   * Takes a seat in a crew, or the seat this browser already holds there: each joiner plays the lowest crew member no
   * one plays. A crew that is full, or has set off without this browser, turns the join down.
   * @param code The crew's code, normalised.
   * @param name The player's name.
   */
  async join(code: string, name: string): Promise<JoinResult> {
    const match = CrewLobby.parseMatch(code, await this.database.get(this.path(code)))
    if (match === null) {
      return CrewLobby.refused('missing')
    }
    const held = match.seats[this.uid]
    if (held !== undefined) {
      if (match.status === 'playing') {
        await this.holdSeat(code)
        await this.database.set(this.path(code, `seats/${this.uid}/online`), true)
      }
      return {
        joined: true,
        member: held.member,
      }
    }
    if (match.status !== 'lobby') {
      return CrewLobby.refused('started')
    }

    let outcome: JoinResult = CrewLobby.refused('missing')
    const result = await this.database.transaction(this.path(code, 'seats'), (current) => {
      // Firebase may first run this on a value it hasn't read yet; handing it back unchanged lets the server answer
      if (current === null) {
        outcome = CrewLobby.refused('missing')
        return null
      }
      // Seats outside the crew don't count as taken, and the write below drops them
      const seats = CrewLobby.parseSeats(current, match.crewSize)
      const mine = seats[this.uid]
      if (mine !== undefined) {
        outcome = {
          joined: true,
          member: mine.member,
        }
        return undefined
      }
      if (Object.keys(seats).length >= match.crewSize) {
        outcome = CrewLobby.refused('full')
        return undefined
      }
      const taken = new Set(Object.values(seats).map((seat) => seat.member))
      let member = 0
      while (taken.has(member)) {
        member++
      }
      outcome = {
        joined: true,
        member: member,
      }
      return {
        ...seats,
        [this.uid]: {
          name: name,
          member: member,
          ready: false,
          online: true,
        },
      }
    })
    if (outcome.joined && CrewLobby.parseSeats(result.value, match.crewSize)[this.uid] === undefined) {
      throw new Error('Could not take a seat. Try again.')
    }
    if (outcome.joined) {
      await this.removeOnDisconnect(this.path(code, `seats/${this.uid}`))
    }
    return outcome
  }

  /**
   * Leaves a crew: while it gathers, the host's leaving takes the crew away and anyone else's frees their seat; once it
   * has set off, leaving marks the seat offline, as seats never go once a mission starts. While it gathers, one
   * transaction decides which, so a leave racing the start can't take a seat from a crew that set off; once it has set
   * off, a write to the seat alone does, as a transaction on the whole crew, whose state the host rewrites five times a
   * second, could keep being cancelled.
   * @param code The crew's code.
   */
  async leave(code: string): Promise<void> {
    await this.onDisconnect(() => this.database.onDisconnect(this.path(code)).cancel())
    const status = await this.database.get(this.path(code, 'status'))
    if (status === 'playing' || status === 'ended') {
      if (await this.database.get(this.path(code, `seats/${this.uid}`)) !== null) {
        await this.database.set(this.path(code, `seats/${this.uid}/online`), false)
      }
      return
    }
    await this.database.transaction(this.path(code), (current) => {
      // Firebase may first run this on a value it hasn't read yet; handing it back unchanged lets the server answer
      if (current === null) {
        return null
      }
      const match = CrewLobby.parseMatch(code, current)
      const seat = match?.seats[this.uid]
      if (match === null || seat === undefined) {
        return undefined
      }
      if (match.status === 'lobby' && match.host === this.uid) {
        return null
      }
      const record = current as Record<string, unknown>
      const seats = Object.fromEntries(Object.entries(match.seats).filter(([uid]) => uid !== this.uid))
      return {
        ...record,
        seats: match.status === 'lobby'
          ? seats
          : {
            ...seats,
            [this.uid]: {
              ...seat,
              online: false,
            },
          },
      }
    })
  }

  /**
   * Says whether this player is ready to set off.
   * @param code The crew's code.
   * @param ready Whether they are.
   */
  async setReady(code: string, ready: boolean): Promise<void> {
    await this.database.set(this.path(code, `seats/${this.uid}/ready`), ready)
  }

  /**
   * Sets the crew off, for the host: only once exactly the chosen number of seats are taken and every one is ready.
   * Returns whether it set off.
   * @param code The crew's code.
   */
  async start(code: string): Promise<boolean> {
    const result = await this.database.transaction(this.path(code), (current) => {
      // Firebase may first run this on a value it hasn't read yet; handing it back unchanged lets the server answer
      if (current === null) {
        return null
      }
      const match = CrewLobby.parseMatch(code, current)
      if (match === null || match.host !== this.uid || !CrewLobby.canStart(match)) {
        return undefined
      }
      return {
        ...(current as Record<string, unknown>),
        status: 'playing',
      }
    })
    if (!result.committed || CrewLobby.parseMatch(code, result.value)?.status !== 'playing') {
      return false
    }
    await this.holdSeat(code)
    return true
  }

  /**
   * Reads a crew once, as it is now; null when there is no such crew.
   * @param code The crew's code.
   */
  async find(code: string): Promise<CrewMatch | null> {
    return CrewLobby.parseMatch(code, await this.database.get(this.path(code)))
  }

  /**
   * Tells a crew as it is now and on every change, or null once it is gone. Once the crew sets off with this player
   * seated, their dropped connection stops taking their seat (or, for the host, the crew) away and marks it offline
   * instead; and each time the connection comes back, the seat is marked online again and its disconnect write set up
   * again, as the database runs one only once. A seat read offline while connected, which the server's late run of a
   * dead connection's disconnect write leaves, is marked online again too.
   * @param code The crew's code.
   * @param listener Told the crew.
   */
  watch(code: string, listener: (match: CrewMatch | null) => void): Unsubscribe {
    let holding = false
    let dropped = false
    let stopped = false
    let online = false
    let rearming = 0 // how many reconnects are still setting the seat's disconnect write up again
    const stopFollowingConnection = this.database.onConnected((connected) => {
      online = connected
      if (!connected) {
        dropped = holding
      } else if (dropped) {
        dropped = false
        // Should the database never answer, the seat stays offline: nothing more can be done here. A player who stopped
        // watching meanwhile has left, and their seat stays offline
        rearming++
        void this.holdSeat(code)
          .then(() => (stopped ? undefined : this.database.set(this.path(code, `seats/${this.uid}/online`), true)))
          .catch(() => undefined)
          .finally(() => {
            rearming--
          })
      }
    })
    const stopFollowingCrew = this.database.onValue(this.path(code), (value) => {
      const match = CrewLobby.parseMatch(code, value)
      if (!holding && match?.status === 'playing' && match.seats[this.uid] !== undefined) {
        holding = true
        // Should the database never answer, the seat keeps the lobby's disconnect write: nothing more can be done here
        void this.holdSeat(code).catch(() => undefined)
      }
      // Not while a reconnect sets the disconnect write up again: marked online before that, a seat whose connection
      // then dropped for good would stay online. The reconnect marks it online itself once done
      if (holding && online && rearming === 0 && match?.status === 'playing' && match.seats[this.uid]?.online === false) {
        void this.database.set(this.path(code, `seats/${this.uid}/online`), true).catch(() => undefined)
      }
      listener(match)
    })
    return () => {
      stopped = true
      stopFollowingConnection()
      stopFollowingCrew()
    }
  }

  /**
   * Tells the crews still gathering, newest first, now and on every change.
   * @param listener Told the crews.
   */
  watchOpen(listener: (matches: CrewMatch[]) => void): Unsubscribe {
    return this.database.query(`${this.root}/matches`, 'status', 'lobby', (children) => {
      const matches = Object.entries(children).flatMap(([
        code,
        value,
      ]) => {
        const match = CrewLobby.parseMatch(code, value)
        return match === null ? [] : [match]
      })
      listener(matches.sort((first, second) => second.createdAt - first.createdAt))
    })
  }

  /**
   * Whether a crew may set off: still gathering, exactly the chosen number of seats taken, every one ready.
   * @param match The crew.
   */
  static canStart(match: CrewMatch): boolean {
    const seats = Object.values(match.seats)
    return match.status === 'lobby' && seats.length === match.crewSize && seats.every((seat) => seat.ready)
  }

  /**
   * Turns this player's dropped connection from taking their seat, or the host's crew, away into marking the seat
   * offline, for the mission.
   * @param code The crew's code.
   */
  private async holdSeat(code: string): Promise<void> {
    await this.onDisconnect(() => this.database.onDisconnect(this.path(code)).cancel())
    await this.onDisconnect(() => this.database.onDisconnect(this.path(code, `seats/${this.uid}/online`)).set(false))
  }

  /**
   * Has the database remove what this browser just wrote, a crew or a seat, once its connection drops. Should that never
   * be set up, what was written goes at once instead (once the connection is back), so no one waits on a crew no host
   * holds or a seat no player holds.
   * @param path The crew or the seat.
   */
  private async removeOnDisconnect(path: string): Promise<void> {
    try {
      await this.onDisconnect(() => this.database.onDisconnect(path).remove())
    } catch (error) {
      void this.database.remove(path).catch(() => undefined)
      // The setups still waiting go out on reconnecting too; nothing should remove the path later in someone else's crew
      void this.database.onDisconnect(path).cancel().catch(() => undefined)
      throw error
    }
  }

  /**
   * Sets up, or cancels, a write for when this browser's connection drops, asking again whenever no answer comes in
   * time: Firebase forgets the answer to such a request sent just before the connection dropped, while one asked while
   * offline goes out once it is back. Throws once no answer ever comes.
   * @param ask Sends the request.
   */
  private async onDisconnect(ask: () => Promise<void>): Promise<void> {
    for (let i = 0; i < DISCONNECT_TRIES; i++) {
      let timer: ReturnType<typeof setTimeout> | undefined
      const answered = await Promise.race([
        ask().then(() => true),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => {
            resolve(false)
          }, DISCONNECT_ANSWER_MS)
        }),
      ])
      clearTimeout(timer)
      if (answered) {
        return
      }
    }
    throw new Error('Could not reach the crews. Try again.')
  }

  /**
   * A turned-down join.
   * @param reason Why.
   */
  private static refused(reason: JoinRefusal): JoinResult {
    return {
      joined: false,
      reason: reason,
    }
  }

  /**
   * A crew read from the database, or null when there is none or it isn't one.
   * @param code The crew's code.
   * @param value What the database holds there.
   */
  static parseMatch(code: string, value: unknown): CrewMatch | null {
    if (!CrewLobby.isRecord(value)) {
      return null
    }
    const status = STATUSES.find((candidate) => candidate === value.status)
    const crewSize = value.crewSize
    // Every visitor's list of open crews draws a crew's seats, and the mission is built for them
    if (typeof value.host !== 'string' || typeof value.map !== 'string' || typeof crewSize !== 'number'
      || !Number.isInteger(crewSize) || crewSize < MIN_CREW || crewSize > MAX_CREW || typeof value.seed !== 'number'
      || status === undefined) {
      return null
    }
    return {
      code: code,
      host: value.host,
      hostName: typeof value.hostName === 'string' ? value.hostName : '',
      map: value.map,
      crewSize: crewSize,
      // A crew made before tweaks, or by another version of the game, plays standard
      tweaks: parseTweaks(value.tweaks),
      seed: value.seed,
      status: status,
      createdAt: typeof value.createdAt === 'number' ? value.createdAt : 0,
      seats: CrewLobby.parseSeats(value.seats, crewSize),
    }
  }

  /**
   * The seats read from the database, leaving out any that isn't one, or that plays no crew member of a crew this size.
   * @param value What the database holds there.
   * @param crewSize How many seats the crew has.
   */
  private static parseSeats(value: unknown, crewSize: number): Record<string, CrewSeat> {
    const seats: Record<string, CrewSeat> = {}
    if (!CrewLobby.isRecord(value)) {
      return seats
    }
    for (const [
      uid,
      seat,
    ] of Object.entries(value)) {
      // A seat outside the crew plays no crew member the mission has
      if (CrewLobby.isRecord(seat) && typeof seat.member === 'number' && Number.isInteger(seat.member)
        && seat.member >= 0 && seat.member < crewSize) {
        seats[uid] = {
          name: typeof seat.name === 'string' ? seat.name : '',
          member: seat.member,
          ready: seat.ready === true,
          online: seat.online !== false,
        }
      }
    }
    return seats
  }

  /**
   * Whether a value is a record, not a list.
   * @param value The value.
   */
  private static isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
  }
}
