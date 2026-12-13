/**
 * An in-memory stand-in for the Firebase Realtime Database, so tests run several computers against one shared tree
 * without touching the network. It keeps to what Firebase does: nulls, empty lists and empty records are dropped;
 * lists are kept as records keyed by index and read back as lists while most of their indexes are there; children sort
 * by key, whole numbers first; pushed keys sort in push order; a write tells the listeners at once; and a transaction
 * runs its update again when the value changed during its round trip, but ends at once when the update gives up.
 */
import type {CrewDatabase, DisconnectWrites, TransactionResult, Unsubscribe} from '@/net/crew_database'

/** A value as the tree keeps it: never a list, never an empty record, never null inside a record */
type StoredValue = boolean | number | string | {[key: string]: StoredValue}

/** A listener on the tree, told whenever what it watches changes */
interface Watcher {
  look: () => string // what it watches now, as JSON, to tell a change
  seen: string // what it was last told, as JSON
  tell: () => void // tells the listener
}

/** One write waiting for a computer's connection to drop */
interface DisconnectWrite {
  path: string[] // where it writes
  value: unknown // what it writes; null removes
}

const TRANSACTION_TRIES = 25 // how many times a transaction runs its update before it gives up

/** A listener on one user id's connection, told whenever it drops or comes back */
interface ConnectionWatcher {
  uid: string // whose connection it watches
  tell: (connected: boolean) => void // tells the listener
}

/**
 * One shared tree and a connection to it per user id. `disconnect` drops a connection, running the writes it set up for
 * that moment, and `reconnect` brings it back.
 */
export class MemoryDatabase {
  private root: StoredValue | null = null // the whole tree
  private pushes = 0 // how many children were pushed, for the next key
  private watchers: Watcher[] = [] // every listener of every connection
  private disconnectWrites = new Map<string, DisconnectWrite[]>() // the writes waiting on each user id's connection, in the order set up
  private dropped = new Set<string>() // the user ids whose connection is down
  private connectionWatchers: ConnectionWatcher[] = [] // every listener on a connection

  /**
   * A connection to the tree for a user id; every connection for the same id is the same browser.
   * @param uid The user id.
   */
  client(uid: string): CrewDatabase {
    return {
      uid: uid,
      get: (path) => Promise.resolve(this.read(MemoryDatabase.split(path))),
      set: (path, value) => {
        this.write([
          [
            MemoryDatabase.split(path),
            value,
          ],
        ])
        return Promise.resolve()
      },
      update: (path, values) => {
        const base = MemoryDatabase.split(path)
        this.write(Object.entries(values).map(([
          key,
          value,
        ]) => [
          [
            ...base,
            ...MemoryDatabase.split(key),
          ],
          value,
        ]))
        return Promise.resolve()
      },
      remove: (path) => {
        this.write([
          [
            MemoryDatabase.split(path),
            null,
          ],
        ])
        return Promise.resolve()
      },
      push: (path, value) => {
        this.pushes++
        const key = `-${String(this.pushes).padStart(12, '0')}`
        this.write([
          [
            [
              ...MemoryDatabase.split(path),
              key,
            ],
            value,
          ],
        ])
        return Promise.resolve(key)
      },
      onValue: (path, listener) => {
        const parts = MemoryDatabase.split(path)
        return this.watch(() => this.read(parts), (value) => listener(value))
      },
      onChildAdded: (path, listener) => this.watchChildren(MemoryDatabase.split(path), listener),
      query: (path, child, equalTo, listener) => {
        const parts = MemoryDatabase.split(path)
        const childParts = MemoryDatabase.split(child)
        return this.watch(() => this.matching(parts, childParts, equalTo), (children) => listener(children))
      },
      transaction: async (path, update) => this.transaction(MemoryDatabase.split(path), update),
      onDisconnect: (path) => this.disconnectWritesFor(uid, MemoryDatabase.split(path)),
      onConnected: (listener) => this.watchConnection(uid, listener),
    }
  }

  /**
   * Drops a user id's connection: tells its connection's listeners, then runs the writes it set up for that moment,
   * once, in order, as Firebase does. Like Firebase, the writes are gone once run: nothing sets them up again when the
   * connection comes back.
   * @param uid The user id.
   */
  disconnect(uid: string): void {
    this.setConnected(uid, false)
    const writes = this.disconnectWrites.get(uid) ?? []
    this.disconnectWrites.delete(uid)
    this.write(writes.map((write) => [
      write.path,
      write.value,
    ]))
  }

  /**
   * Brings a user id's dropped connection back, telling its connection's listeners.
   * @param uid The user id.
   */
  reconnect(uid: string): void {
    this.setConnected(uid, true)
  }

  // ==== The tree ====

  /**
   * Reads a value as Firebase hands it out: a fresh copy, null where there is nothing, lists back as lists.
   * @param path The path, split.
   */
  private read(path: string[]): unknown {
    let node: StoredValue | null = this.root
    for (const key of path) {
      if (node === null || typeof node !== 'object') {
        return null
      }
      node = node[key] ?? null
    }
    return MemoryDatabase.present(node)
  }

  /**
   * Writes values at paths, then tells every listener whose view changed.
   * @param writes Each path, split, with its value; null removes.
   */
  private write(writes: [string[], unknown][]): void {
    // Every value is checked before any is written, so a refused write changes nothing
    for (const [
      path,
      value,
    ] of writes) {
      MemoryDatabase.validate(value, path.join('/'))
    }
    for (const [
      path,
      value,
    ] of writes) {
      const json: unknown = JSON.parse(JSON.stringify(value))
      this.root = MemoryDatabase.setIn(this.root, path, MemoryDatabase.store(json))
    }
    for (const watcher of [...this.watchers]) {
      const now = watcher.look()
      if (now !== watcher.seen) {
        watcher.seen = now
        watcher.tell()
      }
    }
  }

  /**
   * Throws on what the Firebase SDK refuses to write: undefined, a function, a number that isn't finite, or a key
   * holding . # $ [ ] / or a control character.
   * @param value The value.
   * @param path Where it would be written, for the error.
   */
  private static validate(value: unknown, path: string): void {
    if (value === undefined || typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') {
      throw new Error(`Can't write ${typeof value} at ${path}`)
    }
    if (typeof value === 'number' && !Number.isFinite(value)) {
      throw new Error(`Can't write ${String(value)} at ${path}`)
    }
    if (value === null || typeof value !== 'object') {
      return
    }
    for (const [
      key,
      item,
    ] of Object.entries(value)) {
      // eslint-disable-next-line no-control-regex -- control characters are what it looks for
      if (/[[\].#$/\u0000-\u001F\u007F]/u.test(key)) {
        throw new Error(`Can't write the key ${key} at ${path}`)
      }
      MemoryDatabase.validate(item, `${path}/${key}`)
    }
  }

  /**
   * A tree with a value set at a path, empty records left on the way removed.
   * @param node The tree or part of it.
   * @param path Where to set, split, from this node.
   * @param value The value, already stored; null removes.
   */
  private static setIn(node: StoredValue | null, path: string[], value: StoredValue | null): StoredValue | null {
    const [
      key,
      ...rest
    ] = path
    if (key === undefined) {
      return value
    }
    const record = node !== null && typeof node === 'object' ? {
      ...node,
    } : {}
    const child = MemoryDatabase.setIn(record[key] ?? null, rest, value)
    if (child === null) {
      // A copy without the key, as `delete` on a computed key is refused by the project's lint
      const kept = Object.fromEntries(Object.entries(record).filter(([candidate]) => candidate !== key))
      return Object.keys(kept).length === 0 ? null : MemoryDatabase.sorted(kept)
    }
    record[key] = child
    return MemoryDatabase.sorted(record)
  }

  /**
   * A JSON value as the tree keeps it: lists as records by index, nulls, empty lists and empty records dropped.
   * @param value The value, through JSON.
   */
  private static store(value: unknown): StoredValue | null {
    if (value === null || value === undefined) {
      return null
    }
    if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
      return value
    }
    const entries: [string, unknown][] = Array.isArray(value)
      ? value.map((item, i) => [
        String(i),
        item,
      ])
      : Object.entries(value)
    const record: Record<string, StoredValue> = {}
    for (const [
      key,
      item,
    ] of entries) {
      const stored = MemoryDatabase.store(item)
      if (stored !== null) {
        record[key] = stored
      }
    }
    return Object.keys(record).length === 0 ? null : MemoryDatabase.sorted(record)
  }

  /**
   * A stored value as Firebase's SDK hands it out: a record whose keys are all whole numbers, the highest under twice
   * how many there are, comes back as a list, with holes in its gaps.
   * @param value The stored value.
   */
  private static present(value: StoredValue | null): unknown {
    if (value === null || typeof value !== 'object') {
      return value
    }
    const keys = Object.keys(value)
    const indexes = keys.map((key) => (/^(0|[1-9]\d*)$/u.test(key) ? Number(key) : -1))
    const highest = Math.max(...indexes)
    if (indexes.every((index) => index >= 0) && highest < keys.length * 2) {
      const list: unknown[] = []
      for (const key of keys) {
        list[Number(key)] = MemoryDatabase.present(value[key] ?? null)
      }
      return list
    }
    return Object.fromEntries(keys.map((key) => [
      key,
      MemoryDatabase.present(value[key] ?? null),
    ]))
  }

  /**
   * A record with its keys in Firebase's order: whole numbers first, by value, then the rest as text.
   * @param record The record.
   */
  private static sorted(record: Record<string, StoredValue>): Record<string, StoredValue> {
    const integer = (key: string): number | null => (/^-?(0|[1-9]\d*)$/u.test(key) && Math.abs(Number(key)) < 2 ** 31 ? Number(key) : null)
    const keys = Object.keys(record).sort((first, second) => {
      const firstNumber = integer(first)
      const secondNumber = integer(second)
      if (firstNumber !== null && secondNumber !== null) {
        return firstNumber - secondNumber
      }
      if (firstNumber !== null || secondNumber !== null) {
        return firstNumber !== null ? -1 : 1
      }
      return first < second ? -1 : first > second ? 1 : 0
    })
    const ordered: Record<string, StoredValue> = {}
    for (const key of keys) {
      const value = record[key]
      if (value !== undefined) {
        ordered[key] = value
      }
    }
    return ordered
  }

  /**
   * A path's parts, without empty ones.
   * @param path The path, parts between slashes.
   */
  private static split(path: string): string[] {
    return path.split('/').filter((part) => part !== '')
  }

  // ==== Listeners ====

  /**
   * Starts telling a listener what it watches, now and on each change.
   * @param look Reads what it watches.
   * @param listener The listener.
   */
  private watch<T>(look: () => T, listener: (value: T) => void): Unsubscribe {
    let latest = look()
    const watcher: Watcher = {
      look: () => {
        latest = look()
        return JSON.stringify(latest)
      },
      seen: JSON.stringify(latest),
      tell: () => listener(latest),
    }
    this.watchers.push(watcher)
    listener(latest)
    return () => {
      this.watchers = this.watchers.filter((candidate) => candidate !== watcher)
    }
  }

  /**
   * Starts telling a listener each child at a path, those there now and each one added later; a child removed and
   * added again is told again.
   * @param path The path, split.
   * @param listener The listener.
   */
  private watchChildren(path: string[], listener: (key: string, value: unknown) => void): Unsubscribe {
    let known = new Set<string>()
    const tellNew = (): void => {
      const value = this.read(path)
      const children = MemoryDatabase.childrenOf(value)
      const added = Object.keys(children).filter((key) => !known.has(key))
      known = new Set(Object.keys(children))
      for (const key of added) {
        listener(key, children[key])
      }
    }
    const watcher: Watcher = {
      look: () => Object.keys(MemoryDatabase.childrenOf(this.read(path))).join('/'),
      seen: '',
      tell: tellNew,
    }
    this.watchers.push(watcher)
    watcher.seen = watcher.look()
    tellNew()
    return () => {
      this.watchers = this.watchers.filter((candidate) => candidate !== watcher)
    }
  }

  /**
   * The children of a value read from the tree, by key.
   * @param value The value.
   */
  private static childrenOf(value: unknown): Record<string, unknown> {
    if (Array.isArray(value)) {
      // A list's holes are no children
      return Object.fromEntries(Object.keys(value).map((key) => [
        key,
        value[Number(key)] as unknown,
      ]))
    }
    return value !== null && typeof value === 'object' ? {
      ...value,
    } : {}
  }

  /**
   * The children at a path whose child at another path equals a value.
   * @param path The path, split.
   * @param child The path below each child, split.
   * @param equalTo The value to match.
   */
  private matching(path: string[], child: string[], equalTo: string | number | boolean): Record<string, unknown> {
    const children = MemoryDatabase.childrenOf(this.read(path))
    return Object.fromEntries(Object.entries(children).filter(([key]) => this.read([
      ...path,
      key,
      ...child,
    ]) === equalTo))
  }

  /**
   * Starts telling a listener whether a user id's connection is up, now and whenever it drops or comes back.
   * @param uid The user id.
   * @param listener The listener.
   */
  private watchConnection(uid: string, listener: (connected: boolean) => void): Unsubscribe {
    const watcher: ConnectionWatcher = {
      uid: uid,
      tell: listener,
    }
    this.connectionWatchers.push(watcher)
    listener(!this.dropped.has(uid))
    return () => {
      this.connectionWatchers = this.connectionWatchers.filter((candidate) => candidate !== watcher)
    }
  }

  /**
   * Marks a user id's connection up or down, telling its listeners when that changed.
   * @param uid The user id.
   * @param connected Whether it is up.
   */
  private setConnected(uid: string, connected: boolean): void {
    // Already that way: a connection up and not dropped, or down and dropped
    if (connected !== this.dropped.has(uid)) {
      return
    }
    if (connected) {
      this.dropped.delete(uid)
    } else {
      this.dropped.add(uid)
    }
    for (const watcher of this.connectionWatchers.filter((candidate) => candidate.uid === uid)) {
      watcher.tell(connected)
    }
  }

  // ==== Transactions and disconnect writes ====

  /**
   * Writes what an update makes of a value, running it again whenever the value changed during the round trip.
   * @param path The path, split.
   * @param update Makes the new value from the current one; undefined gives up.
   */
  private async transaction(path: string[], update: (current: unknown) => unknown): Promise<TransactionResult> {
    for (let i = 0; i < TRANSACTION_TRIES; i++) {
      const before = JSON.stringify(this.read(path))
      const next = update(this.read(path))
      // Like Firebase, an update that gives up ends the transaction at once, with the value it was given
      if (next === undefined) {
        return {
          committed: false,
          value: JSON.parse(before) as unknown,
        }
      }
      // The round trip to the server, during which other computers may write
      await Promise.resolve()
      if (JSON.stringify(this.read(path)) !== before) {
        continue
      }
      this.write([
        [
          path,
          next,
        ],
      ])
      return {
        committed: true,
        value: this.read(path),
      }
    }
    return {
      committed: false,
      value: this.read(path),
    }
  }

  /**
   * The writes a user id can set up at a path for when its connection drops.
   * @param uid The user id.
   * @param path The path, split.
   */
  private disconnectWritesFor(uid: string, path: string[]): DisconnectWrites {
    const add = (value: unknown): void => {
      // Checked and copied now, as Firebase does when the write is set up
      MemoryDatabase.validate(value, path.join('/'))
      const writes = this.disconnectWrites.get(uid) ?? []
      writes.push({
        path: path,
        value: JSON.parse(JSON.stringify(value)) as unknown,
      })
      this.disconnectWrites.set(uid, writes)
    }
    return {
      set: (value) => {
        add(value)
        return Promise.resolve()
      },
      remove: () => {
        add(null)
        return Promise.resolve()
      },
      cancel: () => {
        const writes = this.disconnectWrites.get(uid) ?? []
        this.disconnectWrites.set(uid, writes.filter((write) => !path.every((key, i) => write.path[i] === key)))
        return Promise.resolve()
      },
    }
  }
}
