/**
 * The shared database a crew's computers meet in, by path, the way the Firebase Realtime Database works: values are
 * plain JSON, nulls, empty lists and empty records are dropped, and a missing value reads as null. The game talks to it
 * only through this interface, so the tests run every computer against one in-memory database. Values come back as
 * `unknown`: whoever reads one checks its shape, as another computer wrote it.
 */

/** Stops a listener */
export type Unsubscribe = () => void

/** What a transaction ended with */
export interface TransactionResult {
  committed: boolean // false when the update gave up, or the value kept changing under it
  value: unknown // the value at the path afterwards
}

/** Writes the database makes on its own once this computer's connection drops */
export interface DisconnectWrites {
  set: (value: unknown) => Promise<void> // writes a value at the path
  remove: () => Promise<void> // removes the path
  cancel: () => Promise<void> // forgets the writes set up for the path and below it
}

/** One computer's connection to the shared database */
export interface CrewDatabase {
  readonly uid: string // the user id this browser signed in with, the same on every visit
  get: (path: string) => Promise<unknown> // reads a value once
  set: (path: string, value: unknown) => Promise<void> // writes a value, replacing what was there
  update: (path: string, values: Record<string, unknown>) => Promise<void> // writes several values at once, by path below the given one
  remove: (path: string) => Promise<void> // removes a value and everything below it
  push: (path: string, value: unknown) => Promise<string> // adds a child under a new key, later keys sorting after earlier ones, and returns the key
  onValue: (path: string, listener: (value: unknown) => void) => Unsubscribe // tells the value now and whenever it changes
  onChildAdded: (path: string, listener: (key: string, value: unknown) => void) => Unsubscribe // tells each child there now and each one added later
  query: (path: string, child: string, equalTo: string | number | boolean, listener: (children: Record<string, unknown>) => void) => Unsubscribe // tells the children whose child at a path equals a value, now and whenever they change
  transaction: (path: string, update: (current: unknown) => unknown) => Promise<TransactionResult> // writes what the update makes of the value, again if the value changed meanwhile; undefined gives up
  onDisconnect: (path: string) => DisconnectWrites // sets up writes for when this computer's connection drops
  onConnected: (listener: (connected: boolean) => void) => Unsubscribe // tells whether this computer is connected, now and whenever that changes
}
