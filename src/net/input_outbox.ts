/**
 * Sends a player's actions to the host at a pace the database can bear: a press at once, a telegraph, wheel or chart mark
 * at most ten times a second.
 */
import type {CrewInput} from '@/game/crew_input'
import type {InputMessage} from '@/net/crew_message'

/** The actions a hand repeats many times a second, which wait to go together */
const LATEST_VALUE_KINDS: readonly CrewInput['kind'][] = [
  'thrust',
  'ballast',
  'chartMark',
] // only the latest value counts
const SUMMED_TURN_KINDS: readonly CrewInput['kind'][] = [
  'powerValve',
  'ventValve',
] // every turn counts, so they add up: the vent's by size, as it lets steam out whichever way it turns

/**
 * Sends each press (a walk, a hold, a ping, a switch, a battery reconnect, a tool) at once, after whatever telegraph, wheel
 * or chart message is waiting, so order holds. A telegraph or the chart mark sends its latest value and a wheel its turns added
 * up: the first at once, then at most one message per control every 100 ms. A wheel turn joins the one waiting only
 * while that is the newest message waiting, so the host, confirming by the newest number it applied, never confirms a
 * turn it hasn't applied; and the power valve's turns join only while they go the same way, as the power stops at its
 * ends.
 */
export class InputOutbox {
  static readonly INTERVAL_MS = 100 // the least time between two sends of a telegraph, wheel or the chart mark
  private readonly send: (message: InputMessage) => void // sends one message to the host
  private waiting = new Map<CrewInput['kind'], InputMessage>() // the messages held back, one per control
  private timer: ReturnType<typeof setTimeout> | null = null // the wait before the held-back messages may go

  /**
   * Sends through a function.
   * @param send Sends one message to the host.
   */
  constructor(send: (message: InputMessage) => void) {
    this.send = send
  }

  /**
   * Sends a message, now or with the next batch.
   * @param message The message, numbered by the follower.
   */
  push(message: InputMessage): void {
    const kind = message.input.kind
    if (!LATEST_VALUE_KINDS.includes(kind) && !SUMMED_TURN_KINDS.includes(kind)) {
      this.flush()
      this.send(message)
      return
    }
    const held = this.waiting.get(kind)
    if (held !== undefined && !this.joins(held, message)) {
      this.flush()
    }
    this.waiting.set(kind, this.merged(this.waiting.get(kind), message))
    if (this.timer === null) {
      this.flush()
      this.wait()
    }
  }

  /**
   * Sends every message held back, oldest number first, so the host confirms them in order.
   */
  flush(): void {
    const messages = [...this.waiting.values()].sort((first, second) => first.seq - second.seq)
    this.waiting.clear()
    for (const message of messages) {
      this.send(message)
    }
  }

  /**
   * Stops the wait, dropping nothing: whatever is held back goes now.
   */
  dispose(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.flush()
  }

  /**
   * Starts the wait before the next batch; at its end the batch goes, and another wait starts if it held anything.
   */
  private wait(): void {
    this.timer = setTimeout(() => {
      this.timer = null
      if (this.waiting.size > 0) {
        this.flush()
        this.wait()
      }
    }, InputOutbox.INTERVAL_MS)
  }

  /**
   * Whether a newer message of a control may join the one held back for it, rather than wait for it to go first.
   * @param held The message held back.
   * @param newer The newer message.
   */
  private joins(held: InputMessage, newer: InputMessage): boolean {
    if (!SUMMED_TURN_KINDS.includes(newer.input.kind)) {
      return true
    }
    const newest = Math.max(...[...this.waiting.values()].map((message) => message.seq))
    if (held.seq !== newest) {
      return false
    }
    const before = held.input
    const input = newer.input
    return !(before.kind === 'powerValve' && input.kind === 'powerValve' && Math.sign(before.radians) !== Math.sign(input.radians))
  }

  /**
   * One message standing for a held-back one and a newer one of the same control: the newer one's number and stance,
   * with a wheel's turns added up, the vent valve's by size.
   * @param older The message held back, if any.
   * @param newer The newer message.
   */
  private merged(older: InputMessage | undefined, newer: InputMessage): InputMessage {
    if (older === undefined) {
      return newer
    }
    const input = newer.input
    const before = older.input
    if (input.kind === 'ventValve' && before.kind === 'ventValve') {
      return {
        ...newer,
        input: {
          kind: 'ventValve',
          radians: Math.abs(before.radians) + Math.abs(input.radians),
        },
      }
    }
    if (input.kind === 'powerValve' && before.kind === 'powerValve') {
      return {
        ...newer,
        input: {
          kind: 'powerValve',
          radians: before.radians + input.radians,
        },
      }
    }
    return newer
  }
}
