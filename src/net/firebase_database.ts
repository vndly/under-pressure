/**
 * The crew database on the live Firebase Realtime Database, signed in anonymously. Only the crews' parts of the game load
 * this file, by a dynamic `import()`: the home screen's Join panel, to list the open crews, and a crew's address. The
 * main bundle, a solo mission opened at its address and the tests never pull in the Firebase SDK.
 */
import {initializeApp} from 'firebase/app'
import {browserLocalPersistence, browserSessionPersistence, indexedDBLocalPersistence, initializeAuth, signInAnonymously} from 'firebase/auth'
import {equalTo, get, getDatabase, onChildAdded, onDisconnect, onValue, orderByChild, push, query, ref, remove, runTransaction, set, update} from 'firebase/database'
import type {Database} from 'firebase/database'
import type {CrewDatabase} from '@/net/crew_database'

// A web configuration is a set of public identifiers rather than a secret: it ships in the bundle by design, and what
// guards the data is the database's rules (database.rules.json)
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBbB_8eQFJx2Ah4YBKcB6roM8gqRb9Z_Lw',
  authDomain: 'atomic-prototype.firebaseapp.com',
  databaseURL: 'https://atomic-prototype-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'atomic-prototype',
  storageBucket: 'atomic-prototype.firebasestorage.app',
  messagingSenderId: '1079322227234',
  appId: '1:1079322227234:web:3a79e55e7d553f5abed07b',
}

// The messages the SDK rejects a transaction with when it ended without committing rather than failing
const TRANSACTION_OVERTAKEN: readonly string[] = [
  'maxretry',
  'set',
]

let opening: Promise<CrewDatabase> | null = null // the one connection this page opens, shared by every caller

/**
 * Signs this browser in and opens its connection to the crew database, once per page: later calls get the same
 * connection. The built game keeps the anonymous user in the browser's lasting storage, so a reload rejoins the same
 * seat; the dev server keeps it per tab, so each tab is its own player for testing on one machine.
 */
export function openFirebaseDatabase(): Promise<CrewDatabase> {
  opening ??= signIn()
  return opening
}

/**
 * Signs in anonymously, then wraps the database in the crew database interface. A failed sign-in lets a later call
 * try again.
 */
async function signIn(): Promise<CrewDatabase> {
  try {
    const app = initializeApp(FIREBASE_CONFIG)
    // Anonymous only: initializeAuth leaves out the popup and redirect resolver getAuth attaches, so no browser loads
    // Google's sign-in iframe for nothing
    const auth = initializeAuth(app, {
      persistence: import.meta.env.DEV
        ? browserSessionPersistence
        : [
          indexedDBLocalPersistence,
          browserLocalPersistence,
        ],
    })
    const credential = await signInAnonymously(auth)
    return wrap(getDatabase(app), credential.user.uid)
  } catch (error) {
    opening = null
    throw error
  }
}

/**
 * The crew database interface over a Firebase database.
 * @param database The Firebase database.
 * @param uid The signed-in user's id.
 */
function wrap(database: Database, uid: string): CrewDatabase {
  return {
    uid: uid,
    get: async (path) => (await get(ref(database, path))).val() as unknown,
    set: (path, value) => set(ref(database, path), value),
    update: (path, values) => update(ref(database, path), values),
    remove: (path) => remove(ref(database, path)),
    push: async (path, value) => {
      const pushed = push(ref(database, path), value)
      await pushed
      return pushed.key ?? ''
    },
    onValue: (path, listener) => onValue(ref(database, path), (snapshot) => {
      listener(snapshot.val() as unknown)
    }),
    onChildAdded: (path, listener) => onChildAdded(ref(database, path), (snapshot) => {
      listener(snapshot.key ?? '', snapshot.val() as unknown)
    }),
    query: (path, child, value, listener) => onValue(query(ref(database, path), orderByChild(child), equalTo(value)), (snapshot) => {
      // Read child by child: a record keyed by whole numbers would come back from val() as a list
      const children: Record<string, unknown> = {}
      snapshot.forEach((childSnapshot) => {
        if (childSnapshot.key !== null) {
          children[childSnapshot.key] = childSnapshot.val() as unknown
        }
      })
      listener(children)
    }),
    transaction: async (path, transactionUpdate) => {
      const target = ref(database, path)
      try {
        const result = await runTransaction(target, transactionUpdate)
        return {
          committed: result.committed,
          value: result.snapshot.val() as unknown,
        }
      } catch (error) {
        // The SDK rejects where the interface reports a transaction that didn't commit: when the value kept changing
        // under it (maxretry), or a write of this browser's, its disconnect writes included, overtook it (set)
        if (error instanceof Error && TRANSACTION_OVERTAKEN.includes(error.message)) {
          return {
            committed: false,
            value: (await get(target)).val() as unknown,
          }
        }
        throw error
      }
    },
    onDisconnect: (path) => {
      const writes = onDisconnect(ref(database, path))
      return {
        set: (value) => writes.set(value),
        remove: () => writes.remove(),
        cancel: () => writes.cancel(),
      }
    },
    onConnected: (listener) => onValue(ref(database, '.info/connected'), (snapshot) => {
      listener(snapshot.val() === true)
    }),
  }
}
