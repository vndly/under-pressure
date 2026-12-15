import {describe, it, expect, afterEach} from 'vitest'
import {enableAutoUnmount, flushPromises, mount, type VueWrapper} from '@vue/test-utils'
import JoinPanel from '@/components/crew/join_panel.vue'
import {CREW_DATABASE} from '@/net/crew_database_key'
import {CrewLobby, type CrewMessage} from '@/net/crew_lobby'
import {MemoryDatabase} from '@/net/memory_database'
import router from '@/router'

/**
 * Mounts the panel as a visitor's browser shows it, signed in to the shared database.
 * @param database The shared database.
 * @param message Why the visitor is back on the home screen, if anything.
 */
async function mountPanel(database: MemoryDatabase, message: CrewMessage | null = null): Promise<VueWrapper> {
  await router.push('/')
  const wrapper = mount(JoinPanel, {
    props: {
      message: message,
    },
    global: {
      plugins: [router],
      provide: {
        [CREW_DATABASE]: () => Promise.resolve(database.client('visitor')),
      },
    },
  })
  await flushPromises()
  return wrapper
}

/**
 * Types a code, which joins on its last character.
 * @param wrapper The mounted panel.
 * @param code The code.
 */
async function joinByCode(wrapper: VueWrapper, code: string): Promise<void> {
  await wrapper.get('input[name="crew-code"]').setValue(code)
  await flushPromises()
}

/**
 * Presses Join for the code already typed.
 * @param wrapper The mounted panel.
 */
async function pressJoin(wrapper: VueWrapper): Promise<void> {
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

/**
 * Makes a crew hosted by a player.
 * @param database The shared database.
 * @param uid The host's user id.
 * @param name The host's name.
 * @param crewSize How many seats.
 * @param map The map, by id.
 */
async function crewOf(database: MemoryDatabase, uid: string, name: string, crewSize: number, map = 'kestrel'): Promise<string> {
  return new CrewLobby(database.client(uid)).create({
    name: name,
    map: map,
    crewSize: crewSize,
  })
}

describe('JoinPanel', () => {
  enableAutoUnmount(afterEach)

  it('should go to the crew whose code was typed, in any case', async () => {
    const database = new MemoryDatabase()
    const code = await crewOf(database, 'ana', 'Ana', 2)
    const wrapper = await mountPanel(database)

    await joinByCode(wrapper, code.toLowerCase())

    expect(router.currentRoute.value.name).toBe('crew')
    expect(router.currentRoute.value.params.code).toBe(code)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it.each([
    'HF7M',
    'OOOO',
  ])('should say no crew has the code "%s", staying put', async (typed) => {
    const wrapper = await mountPanel(new MemoryDatabase())

    await joinByCode(wrapper, typed)

    expect(wrapper.get('[role="alert"]').text()).toBe('No crew with that code')
    expect(router.currentRoute.value.name).toBe('home')
  })

  it('should say a crew with every seat taken is full', async () => {
    const database = new MemoryDatabase()
    const code = await crewOf(database, 'ana', 'Ana', 2)
    await new CrewLobby(database.client('ben')).join(code, 'Ben')
    const wrapper = await mountPanel(database)

    await joinByCode(wrapper, code)

    expect(wrapper.get('[role="alert"]').text()).toBe('That crew is full')
    expect(router.currentRoute.value.name).toBe('home')
  })

  it('should say a crew that set off without the visitor has already set off', async () => {
    const database = new MemoryDatabase()
    const code = await crewOf(database, 'ana', 'Ana', 2)
    const host = new CrewLobby(database.client('ana'))
    const crewmate = new CrewLobby(database.client('ben'))
    await crewmate.join(code, 'Ben')
    await crewmate.setReady(code, true)
    await host.setReady(code, true)
    expect(await host.start(code)).toBe(true)
    const wrapper = await mountPanel(database)

    await joinByCode(wrapper, code)

    expect(wrapper.get('[role="alert"]').text()).toBe('That crew has already set off')
  })

  it('should keep Join disabled until the code is whole, then join on its last character', async () => {
    const database = new MemoryDatabase()
    const code = await crewOf(database, 'ana', 'Ana', 2)
    const wrapper = await mountPanel(database)
    const join = wrapper.get('button[type="submit"]')
    expect(join.attributes('disabled')).toBeDefined()

    await joinByCode(wrapper, code.slice(0, 3))
    expect(join.attributes('disabled')).toBeDefined()
    await pressJoin(wrapper)
    expect(router.currentRoute.value.name).toBe('home')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)

    await joinByCode(wrapper, code)

    expect(router.currentRoute.value.name).toBe('crew')
    expect(router.currentRoute.value.params.code).toBe(code)
  })

  it('should enable Join for a whole code that didn\'t go through, to try it again', async () => {
    const wrapper = await mountPanel(new MemoryDatabase())

    await joinByCode(wrapper, 'HF7M')

    expect(wrapper.get('[role="alert"]').text()).toBe('No crew with that code')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })

  it('should look up the code as corrected while the last one was still being looked up, and drop the old one\'s verdict', async () => {
    const database = new MemoryDatabase()
    const code = await crewOf(database, 'ana', 'Ana', 2)
    const typo = `${code.slice(0, 3)}${code.endsWith('A') ? 'C' : 'A'}`
    let connect: () => void = () => {}
    const connected = new Promise<void>((resolve) => {
      connect = resolve
    })
    await router.push('/')
    const wrapper = mount(JoinPanel, {
      global: {
        plugins: [router],
        provide: {
          [CREW_DATABASE]: async () => {
            await connected
            return database.client('visitor')
          },
        },
      },
    })
    await joinByCode(wrapper, typo)

    await joinByCode(wrapper, code.slice(0, 3))
    await joinByCode(wrapper, code)
    connect()
    await flushPromises()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(router.currentRoute.value.name).toBe('crew')
    expect(router.currentRoute.value.params.code).toBe(code)
  })

  it('should forget why the last code didn\'t go through once the code changes', async () => {
    const wrapper = await mountPanel(new MemoryDatabase())
    await joinByCode(wrapper, 'HF7M')

    await wrapper.get('input[name="crew-code"]').setValue('HF7')

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('should show why the visitor is back on the home screen', async () => {
    const wrapper = await mountPanel(new MemoryDatabase(), 'full')

    expect(wrapper.get('[role="alert"]').text()).toBe('That crew is full')
  })

  it('should list the crews still gathering, each with its map, a lamp per seat and a Join named for it', async () => {
    const database = new MemoryDatabase()
    const anas = await crewOf(database, 'ana', 'Ana', 4)
    await new CrewLobby(database.client('ben')).join(anas, 'Ben')
    await crewOf(database, 'lea', 'Lea', 3, 'petrel')
    const wrapper = await mountPanel(database)

    const rows = wrapper.findAll('.join-panel-crew')
    expect(rows.map((row) => row.get('.join-panel-crew-name').text()).sort()).toEqual([
      'Ana’s crew',
      'Lea’s crew',
    ])
    const ana = rows.find((row) => row.text().includes('Ana’s crew'))
    expect(ana?.get('.join-panel-crew-map').text()).toBe('Kestrel trench')
    expect(ana?.get('.join-panel-pips').attributes('aria-label')).toBe('2 of 4 seats taken')
    expect(ana?.findAll('.join-panel-pip.is-taken')).toHaveLength(2)
    expect(ana?.findAll('.join-panel-pip')).toHaveLength(4)

    await wrapper.get('button[aria-label="Join Ana’s crew"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.params.code).toBe(anas)
  })

  it('should follow the crews as they change, showing no list while none is gathering', async () => {
    const database = new MemoryDatabase()
    const wrapper = await mountPanel(database)
    expect(wrapper.find('.join-panel-crews').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('No open crews')

    const code = await crewOf(database, 'ana', 'Ana', 2)
    await flushPromises()
    expect(wrapper.findAll('.join-panel-crew')).toHaveLength(1)

    await new CrewLobby(database.client('ana')).leave(code)
    await flushPromises()
    expect(wrapper.find('.join-panel-crews').exists()).toBe(false)
  })

  it('should try the crews\' database again after it couldn\'t be reached, and then list the open crews', async () => {
    const database = new MemoryDatabase()
    const code = await crewOf(database, 'ana', 'Ana', 2)
    let reachable = false
    await router.push('/')
    const wrapper = mount(JoinPanel, {
      global: {
        plugins: [router],
        provide: {
          [CREW_DATABASE]: () => reachable ? Promise.resolve(database.client('visitor')) : Promise.reject(new Error('offline')),
        },
      },
    })
    await flushPromises()
    await joinByCode(wrapper, code)
    expect(wrapper.get('[role="alert"]').text()).toBe('Could not reach the crews. Try again.')

    reachable = true
    await pressJoin(wrapper)

    expect(router.currentRoute.value.params.code).toBe(code)
    expect(wrapper.findAll('.join-panel-crew')).toHaveLength(1)
  })

  it('should not go to a crew whose code was looked up after the panel has gone', async () => {
    const database = new MemoryDatabase()
    const code = await crewOf(database, 'ana', 'Ana', 2)
    let connect: () => void = () => {}
    const connected = new Promise<void>((resolve) => {
      connect = resolve
    })
    await router.push('/')
    const wrapper = mount(JoinPanel, {
      global: {
        plugins: [router],
        provide: {
          [CREW_DATABASE]: async () => {
            await connected
            return database.client('visitor')
          },
        },
      },
    })
    await joinByCode(wrapper, code)

    wrapper.unmount()
    connect()
    await flushPromises()

    // The router forgets its route once no app uses it, so the page's address tells where it went
    expect(window.location.pathname).toBe('/')
  })
})
