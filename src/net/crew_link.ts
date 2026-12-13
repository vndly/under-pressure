/**
 * Keeps a crew's missions in step through the shared database while they play: the host applies everyone's actions
 * and publishes its state five times a second; everyone else sends their actions and follows that state.
 */
import {ROOMS_BOW_TO_STERN} from '@/game/catalog'
import {isCrewInput} from '@/game/crew_input'
import type {Mission, MissionEvent} from '@/game/mission'
import type {CrewDatabase, Unsubscribe} from '@/net/crew_database'
import type {CrewSeat} from '@/net/crew_lobby'
import type {HostPayload, InputMessage} from '@/net/crew_message'
import {HostRelay} from '@/net/host_relay'
import {InputOutbox} from '@/net/input_outbox'
import {SnapshotFollower} from '@/net/snapshot_follower'

/** What a link needs to know of its crew */
export interface CrewLinkOptions {
  database: CrewDatabase // this browser's connection to the shared database
  path: string // where the crew is in the database
  mission: Mission // this computer's mission, its local crew member this browser's seat
  host: string // the host's user id
  seats: Record<string, CrewSeat> // every seat, by user id, as the crew set off
}

/**
 * The mission link of one computer. The game screen calls `beforeStep` before each step of the mission and plays
 * what `takeEvents` hands over after it. On the host's computer it takes the crew's actions as they arrive, queues them
 * for the next step and removes them, publishes its state every 200 ms, lets go of the job a crewmate who dropped out
 * held (their tool stays in their hands) and marks the crew ended once the mission is over. On anyone else's it sends
 * the player's actions through the outbox, follows the host's state, and ends its mission as abandoned once the host
 * has been offline for a while.
 */
export class CrewLink {
  static readonly PUBLISH_MS = 200 // how often the host publishes its state
  static readonly HOST_GRACE_MS = 15_000 // how long a crewmate's computer waits for a host gone offline to come back
  readonly isHost: boolean // whether this computer is the host's
  private readonly database: CrewDatabase // this browser's connection to the shared database
  private readonly path: string // where the crew is in the database
  private readonly mission: Mission // this computer's mission
  private readonly host: string // the host's user id
  private readonly members: Map<string, number> // each seated user id's crew member
  private readonly relay: HostRelay | null // the host's side, on the host's computer
  private readonly follower: SnapshotFollower | null // the crew's side, on anyone else's
  private readonly outbox: InputOutbox | null // sends the player's actions, on anyone else's computer
  private readonly listening = new Set<string>() // the user ids whose actions the host listens for
  private unsubscribers: Unsubscribe[] = [] // stops every listener
  private timer: ReturnType<typeof setInterval> | null = null // the host's publishing
  private received: MissionEvent[] = [] // events from the host's states, waiting to be handed over
  private ended = false // whether the host marked the crew ended
  private offline = new Set<string>() // the crewmates the host saw go offline, by user id
  private releases: number[] = [] // crew members to let go of their job once their queued actions are applied
  private hostAway: ReturnType<typeof setTimeout> | null = null // ends the mission as abandoned unless the host comes back first

  /**
   * Links a computer's mission to its crew; nothing happens until `start`.
   * @param options The database, the crew and the mission.
   */
  constructor(options: CrewLinkOptions) {
    this.database = options.database
    this.path = options.path
    this.mission = options.mission
    this.host = options.host
    this.members = new Map(Object.entries(options.seats).map(([
      uid,
      seat,
    ]) => [
      uid,
      seat.member,
    ]))
    this.isHost = options.database.uid === options.host
    this.relay = this.isHost ? new HostRelay(options.mission) : null
    this.follower = this.isHost ? null : new SnapshotFollower(options.mission)
    this.outbox = this.isHost ? null : new InputOutbox((message) => {
      void this.database.push(this.at(`inputs/${this.database.uid}`), message)
    })
  }

  /**
   * Starts listening, and on the host's computer publishing.
   */
  start(): void {
    this.unsubscribers.push(this.database.onValue(this.at('seats'), (value) => this.seatsChanged(value)))
    if (this.relay !== null) {
      const relay = this.relay
      this.unsubscribers.push(this.database.onChildAdded(this.at('inputs'), (uid) => this.listenTo(uid, relay)))
      this.timer = setInterval(() => this.publish(), CrewLink.PUBLISH_MS)
      return
    }
    const follower = this.follower
    const outbox = this.outbox
    if (follower === null || outbox === null) {
      return
    }
    this.mission.onLocalInput = (input) => outbox.push(follower.record(input))
    this.unsubscribers.push(this.database.onValue(this.at('snapshot'), (value) => {
      const payload = CrewLink.parsePayload(value)
      if (payload !== null && this.mission.outcome?.kind !== 'abandoned') {
        this.received.push(...follower.receive(payload))
      }
    }))
  }

  /**
   * Applies the crew's actions that arrived since the last step, on the host's computer, then lets go of the jobs of
   * crewmates who went offline, after whatever they did before; call before each step.
   */
  beforeStep(): void {
    this.relay?.applyQueued()
    for (const member of this.releases) {
      this.mission.apply(member, {
        kind: 'release',
      })
    }
    this.releases = []
  }

  /**
   * Hands over the events to play since the last call. On the host's computer, once the mission is over, marks the
   * crew ended; its next state brings the end to everyone.
   */
  takeEvents(): MissionEvent[] {
    if (this.relay !== null) {
      const events = this.relay.takeEvents()
      if (this.mission.outcome !== null && !this.ended) {
        this.ended = true
        void this.database.update(this.path, {
          status: 'ended',
        })
      }
      return events
    }
    const events = [
      ...this.received,
      ...(this.follower?.takeEvents() ?? []),
    ]
    this.received = []
    return events
  }

  /**
   * Stops listening, publishing and sending, after sending whatever actions were waiting.
   */
  dispose(): void {
    for (const unsubscribe of this.unsubscribers) {
      unsubscribe()
    }
    this.unsubscribers = []
    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }
    this.hostBack()
    this.outbox?.dispose()
    this.mission.onLocalInput = null
  }

  /**
   * A path inside the crew.
   * @param below The path below the crew.
   */
  private at(below: string): string {
    return `${this.path}/${below}`
  }

  /**
   * Publishes the host's state, on the host's computer.
   */
  private publish(): void {
    if (this.relay !== null) {
      void this.database.set(this.at('snapshot'), this.relay.payload)
    }
  }

  /**
   * Starts taking a crewmate's actions as they arrive, on the host's computer: each is queued for the next step and
   * removed from the database.
   * @param uid The crewmate's user id.
   * @param relay The host's side.
   */
  private listenTo(uid: string, relay: HostRelay): void {
    const member = this.members.get(uid)
    if (member === undefined || uid === this.host || this.listening.has(uid)) {
      return
    }
    this.listening.add(uid)
    this.unsubscribers.push(this.database.onChildAdded(this.at(`inputs/${uid}`), (key, value) => {
      const message = CrewLink.parseMessage(value)
      if (message !== null) {
        relay.receive(member, message)
      }
      void this.database.remove(this.at(`inputs/${uid}/${key}`))
    }))
  }

  /**
   * Follows the seats: on the host's computer, a crewmate going offline lets go of their job at the next step; on anyone
   * else's, the host gone offline ends the mission as abandoned unless they come back in time, as a moment's drop of the
   * host's connection marks their seat offline too.
   * @param value The seats as the database holds them.
   */
  private seatsChanged(value: unknown): void {
    if (value === null || typeof value !== 'object') {
      return
    }
    for (const [
      uid,
      seat,
    ] of Object.entries(value as Record<string, unknown>)) {
      if (seat === null || typeof seat !== 'object' || (seat as Record<string, unknown>).online !== false) {
        this.offline.delete(uid)
        if (uid === this.host) {
          this.hostBack()
        }
        continue
      }
      const member = this.members.get(uid)
      if (this.isHost && member !== undefined && uid !== this.host && !this.offline.has(uid)) {
        this.offline.add(uid)
        this.releases.push(member)
      } else if (!this.isHost && uid === this.host && this.hostAway === null) {
        this.hostAway = setTimeout(() => {
          this.hostAway = null
          this.abandon()
        }, CrewLink.HOST_GRACE_MS)
      }
    }
  }

  /**
   * Stops waiting for a host gone offline, as they are back or the link is done.
   */
  private hostBack(): void {
    if (this.hostAway !== null) {
      clearTimeout(this.hostAway)
      this.hostAway = null
    }
  }

  /**
   * Ends the mission as abandoned, on a crewmate's computer, once its host stayed offline too long; its end is handed
   * over to play like the host's events.
   */
  private abandon(): void {
    if (this.mission.outcome !== null) {
      return
    }
    const outcome = {
      kind: 'abandoned',
    } as const
    this.mission.end(outcome)
    // The local mission's end is no one's own event, so the follower wouldn't hand it over
    this.received.push({
      kind: 'ended',
      outcome: outcome,
    })
  }

  /**
   * A crewmate's action read from the database, or null when it isn't one: where they stood must be a place aboard,
   * and the action one the mission can apply, so a message from another version of the game can't stop the host's.
   * @param value What the database holds.
   */
  private static parseMessage(value: unknown): InputMessage | null {
    if (value === null || typeof value !== 'object') {
      return null
    }
    const message = value as Partial<InputMessage>
    const at = message.at
    if (typeof message.seq !== 'number' || at === undefined || typeof at.position !== 'number'
      || !Number.isFinite(at.position) || at.position < 0 || at.position > ROOMS_BOW_TO_STERN.length - 1
      || !ROOMS_BOW_TO_STERN.includes(at.destination) || !isCrewInput(message.input)) {
      return null
    }
    return message as InputMessage
  }

  /**
   * The host's published state read from the database, or null when it isn't one.
   * @param value What the database holds.
   */
  private static parsePayload(value: unknown): HostPayload | null {
    if (value === null || typeof value !== 'object' || !('state' in value)) {
      return null
    }
    return value as HostPayload
  }
}
