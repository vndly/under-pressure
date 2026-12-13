import {describe, it, expect} from 'vitest'
import {MemoryDatabase} from '@/net/memory_database'

describe('MemoryDatabase', () => {
  describe('set and get', () => {
    it('should share one tree between every connection', async () => {
      const database = new MemoryDatabase()
      await database.client('ana').set('matches/ACEF/map', 'kestrel')

      expect(await database.client('ben').get('matches/ACEF')).toEqual({
        map: 'kestrel',
      })
      expect(await database.client('ben').get('matches/XXXX')).toBeNull()
    })

    it('should drop nulls, empty lists and empty records, and the records they leave empty', async () => {
      const client = new MemoryDatabase().client('ana')
      await client.set('match', {
        host: 'ana',
        snapshot: {
          tools: [],
          holding: null,
          touches: {},
        },
      })

      expect(await client.get('match')).toEqual({
        host: 'ana',
      })
      await client.remove('match/host')
      expect(await client.get('match')).toBeNull()
      expect(await client.get('')).toBeNull()
    })

    it('should hand back a list as a list, and a record keyed by whole numbers as a list with holes while its highest is under twice its keys', async () => {
      const client = new MemoryDatabase().client('ana')
      await client.set('crew', [
        'a',
        'b',
        'c',
      ])
      await client.set('acks', {
        0: 4,
        2: 7,
      })
      await client.set('second', {
        1: 'b',
      })
      await client.set('sparse', {
        0: 1,
        9: 2,
      })

      expect(await client.get('crew')).toEqual([
        'a',
        'b',
        'c',
      ])
      const acks = await client.get('acks') as unknown[]
      expect(Array.isArray(acks)).toBe(true)
      expect(Object.keys(acks)).toEqual([
        '0',
        '2',
      ])
      expect(acks[0]).toBe(4)
      expect(acks[2]).toBe(7)
      const second = await client.get('second') as unknown[]
      expect(Array.isArray(second)).toBe(true)
      expect(Object.keys(second)).toEqual(['1'])
      expect(await client.get('sparse')).toEqual({
        0: 1,
        9: 2,
      })
    })

    it.each([
      [
        'undefined',
        {
          left: undefined,
        },
      ],
      [
        'a number that isn\'t finite',
        {
          speed: Number.NaN,
        },
      ],
      [
        'a key Firebase refuses',
        {
          'a.b': 1,
        },
      ],
    ])('should refuse a write holding %s, as Firebase does', (_, value) => {
      const client = new MemoryDatabase().client('ana')

      expect(() => client.set('match', value)).toThrow()
      expect(() => client.update('match', {
        nested: value,
      })).toThrow()
      expect(() => client.onDisconnect('match').set(value)).toThrow()
    })

    it('should sort children by key, whole numbers first, whatever order they were written in', async () => {
      const client = new MemoryDatabase().client('ana')
      await client.set('seats/zoe', 1)
      await client.set('seats/ana', 2)
      await client.set('seats/7', 3)

      expect(Object.keys(await client.get('seats') as Record<string, number>)).toEqual([
        '7',
        'ana',
        'zoe',
      ])
    })

    it('should hand out copies, so changing what was read changes nothing stored', async () => {
      const client = new MemoryDatabase().client('ana')
      await client.set('seat', {
        name: 'Ana',
      })
      const read = await client.get('seat') as {name: string}

      read.name = 'Ben'

      expect(await client.get('seat')).toEqual({
        name: 'Ana',
      })
    })
  })

  describe('update', () => {
    it('should write several paths below one at once, and remove those set to null', async () => {
      const client = new MemoryDatabase().client('ana')
      await client.set('match', {
        status: 'lobby',
        seats: {
          ana: {
            ready: false,
          },
          ben: {
            ready: true,
          },
        },
      })
      const told: unknown[] = []
      client.onValue('match', (value) => told.push(value))

      await client.update('match', {
        'status': 'playing',
        'seats/ana/ready': true,
        'seats/ben': null,
      })

      expect(await client.get('match')).toEqual({
        status: 'playing',
        seats: {
          ana: {
            ready: true,
          },
        },
      })
      expect(told).toHaveLength(2)
    })
  })

  describe('push', () => {
    it('should give each pushed child a key that sorts after the last, across connections', async () => {
      const database = new MemoryDatabase()
      const keys: string[] = []
      for (let i = 0; i < 12; i++) {
        keys.push(await database.client(i % 2 === 0 ? 'ana' : 'ben').push('inputs', i))
      }

      expect([...keys].sort()).toEqual(keys)
      expect(Object.values(await database.client('ana').get('inputs') as Record<string, number>)).toEqual(Array.from({
        length: 12,
      }, (_, i) => i))
    })
  })

  describe('onValue', () => {
    it('should tell the value at once and on each change, and nothing once stopped', async () => {
      const database = new MemoryDatabase()
      const listener = database.client('ben')
      const writer = database.client('ana')
      const told: unknown[] = []
      const stop = listener.onValue('match/status', (value) => told.push(value))

      await writer.set('match/status', 'lobby')
      await writer.set('match/map', 'kestrel')
      await writer.set('match/status', 'playing')
      stop()
      await writer.set('match/status', 'ended')

      expect(told).toEqual([
        null,
        'lobby',
        'playing',
      ])
    })
  })

  describe('onChildAdded', () => {
    it('should tell each child there now and each one added later, once', async () => {
      const client = new MemoryDatabase().client('ana')
      await client.set('inputs/first', 1)
      const told: [string, unknown][] = []
      client.onChildAdded('inputs', (key, value) => told.push([
        key,
        value,
      ]))

      const key = await client.push('inputs', 2)
      await client.set('inputs/first', 3)

      expect(told).toEqual([
        [
          'first',
          1,
        ],
        [
          key,
          2,
        ],
      ])
    })
  })

  describe('query', () => {
    it('should tell the children whose child equals a value, now and on each change', async () => {
      const client = new MemoryDatabase().client('ana')
      await client.set('matches', {
        ACEF: {
          status: 'lobby',
        },
        HJKM: {
          status: 'playing',
        },
      })
      const told: string[][] = []
      client.query('matches', 'status', 'lobby', (children) => told.push(Object.keys(children)))

      await client.set('matches/NPQR/status', 'lobby')
      await client.set('matches/ACEF/status', 'playing')
      await client.set('matches/HJKM/map', 'kestrel')

      expect(told).toEqual([
        ['ACEF'],
        [
          'ACEF',
          'NPQR',
        ],
        ['NPQR'],
      ])
    })
  })

  describe('transaction', () => {
    it('should run the update again when the value changed during its round trip', async () => {
      const database = new MemoryDatabase()
      const ana = database.client('ana')
      const ben = database.client('ben')
      await ana.set('count', 1)
      const seen: unknown[] = []

      const result = ana.transaction('count', (current) => {
        seen.push(current)
        return (typeof current === 'number' ? current : 0) + 1
      })
      await ben.set('count', 10)

      expect(await result).toEqual({
        committed: true,
        value: 11,
      })
      expect(seen).toEqual([
        1,
        10,
      ])
    })

    it('should let two racing transactions each build on the other', async () => {
      const database = new MemoryDatabase()
      const increment = (current: unknown): number => (typeof current === 'number' ? current : 0) + 1

      await Promise.all([
        database.client('ana').transaction('count', increment),
        database.client('ben').transaction('count', increment),
      ])

      expect(await database.client('ana').get('count')).toBe(2)
    })

    it('should give up at once when the update returns undefined, though the value changes during its round trip', async () => {
      const database = new MemoryDatabase()
      const ana = database.client('ana')
      await ana.set('code', 'taken')
      const runs: unknown[] = []

      const result = ana.transaction('code', (current) => {
        runs.push(current)
        return current === null ? 'mine' : undefined
      })
      await database.client('ben').remove('code')

      expect(await result).toEqual({
        committed: false,
        value: 'taken',
      })
      expect(runs).toEqual(['taken'])
      expect(await ana.get('code')).toBeNull()
    })

    it('should give up, writing nothing, when the update returns undefined', async () => {
      const client = new MemoryDatabase().client('ana')
      await client.set('match', 'taken')

      const result = await client.transaction('match', (current) => (current === null ? 'mine' : undefined))

      expect(result).toEqual({
        committed: false,
        value: 'taken',
      })
    })
  })

  describe('disconnect', () => {
    it('should run a connection\'s disconnect writes once, in order, and no one else\'s', async () => {
      const database = new MemoryDatabase()
      const ana = database.client('ana')
      const ben = database.client('ben')
      await ana.set('match', {
        seats: {
          ana: {
            online: true,
          },
          ben: {
            online: true,
          },
        },
      })
      await ana.onDisconnect('match/seats/ana').remove()
      await ana.onDisconnect('match/seats/ana').set({
        online: false,
      })
      await ben.onDisconnect('match/seats/ben').remove()

      database.disconnect('ana')
      expect(await ben.get('match/seats')).toEqual({
        ana: {
          online: false,
        },
        ben: {
          online: true,
        },
      })

      await ben.set('match/seats/ana/online', true)
      database.disconnect('ana')
      expect(await ben.get('match/seats/ana/online')).toBe(true)
    })

    it('should forget the disconnect writes cancelled at a path and below it', async () => {
      const database = new MemoryDatabase()
      const ana = database.client('ana')
      await ana.set('match/host', 'ana')
      await ana.onDisconnect('match').remove()
      await ana.onDisconnect('elsewhere/note').set('gone')

      await ana.onDisconnect('match').cancel()
      database.disconnect('ana')

      expect(await ana.get('match/host')).toBe('ana')
      expect(await ana.get('elsewhere/note')).toBe('gone')
    })
  })

  describe('onConnected', () => {
    it('should tell a connection\'s listeners it is up, then each drop and return, and no one else\'s drops', async () => {
      const database = new MemoryDatabase()
      const ana = database.client('ana')
      const told: boolean[] = []
      const stop = ana.onConnected((connected) => told.push(connected))
      await ana.onDisconnect('match/seats/ana/online').set(false)

      database.disconnect('ben')
      database.disconnect('ana')
      database.disconnect('ana')
      database.reconnect('ana')
      database.reconnect('ana')
      stop()
      database.disconnect('ana')

      expect(told).toEqual([
        true,
        false,
        true,
      ])
    })

    it('should not set a dropped connection\'s disconnect writes up again when it comes back', async () => {
      const database = new MemoryDatabase()
      const ana = database.client('ana')
      await ana.set('match/seats/ana/online', true)
      await ana.onDisconnect('match/seats/ana/online').set(false)

      database.disconnect('ana')
      database.reconnect('ana')
      await ana.set('match/seats/ana/online', true)
      database.disconnect('ana')

      expect(await ana.get('match/seats/ana/online')).toBe(true)
    })
  })
})
