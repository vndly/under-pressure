import {describe, it, expect, vi, afterEach} from 'vitest'
import {reactive, ref} from 'vue'
import {mount} from '@vue/test-utils'
import {CREW_NAMES} from '@/components/crew/crew_names_key'
import RoomStrip from '@/components/hud/room_strip.vue'
import ExtinguisherDrawing from '@/components/rooms/extinguisher_drawing.vue'
import PumpDrawing from '@/components/rooms/pump_drawing.vue'
import WelderDrawing from '@/components/rooms/welder_drawing.vue'
import type {ToolId} from '@/game/catalog'
import {KESTREL_TRENCH} from '@/game/kestrel_trench_layout'
import {Mission} from '@/game/mission'
import {DEFAULT_LANGUAGE, setLanguage} from '@/language/language'

/**
 * A reactive mission on the Kestrel trench, as the game screen makes it, so the strip follows its changes.
 * The player starts in the control room.
 * @param crewSize The crew size, solo by default.
 */
function reactiveMission(crewSize = 1): Mission {
  return reactive(new Mission({
    layout: KESTREL_TRENCH,
    crewSize: crewSize,
    seed: 1,
  })) as Mission
}

/**
 * Mounts the strip.
 * @param mission The mission aboard.
 */
function mountStrip(mission: Mission) {
  return mount(RoomStrip, {
    props: {
      mission: mission,
    },
  })
}

/**
 * Finds a room's button by the room's name.
 * @param wrapper The mounted strip.
 * @param name The room's name.
 */
function roomButton(wrapper: ReturnType<typeof mountStrip>, name: string) {
  const found = wrapper.findAll('button.room-strip-room').find((candidate) => candidate.get('.room-strip-name').text() === name)
  if (found === undefined) {
    throw new Error(`No room button for ${name}`)
  }
  return found
}

describe('RoomStrip', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    setLanguage(DEFAULT_LANGUAGE)
  })

  it('should name the rooms and the tool in hand in Spanish', () => {
    setLanguage('es')
    const mission = reactiveMission()
    mission.crew.takeTool('extinguisher', mission.toolSlots)

    const wrapper = mountStrip(mission)

    expect(wrapper.findAll('.room-strip-name').map((name) => name.text())).toEqual([
      'Sala de control',
      'Puesto de piloto',
      'Sala de minería',
      'Mantenimiento',
      'Control de daños',
      'Sala de motores',
    ])
    expect(wrapper.findAll('.room-strip-short').map((name) => name.text())).toContain('Motores')
    expect(wrapper.get('.room-strip-hand').attributes('aria-label')).toBe('En la mano: Extintor')
  })

  it('should list the six rooms from the bow, each walked to by its number key without showing it', () => {
    const wrapper = mountStrip(reactiveMission())

    const rooms = wrapper.findAll('button.room-strip-room').map((button) => [
      button.get('.room-strip-name').text(),
      button.attributes('aria-keyshortcuts'),
      /\d/.test(button.text()),
    ])
    expect(rooms).toEqual([
      [
        'Control room',
        '1',
        false,
      ],
      [
        'Pilot station',
        '2',
        false,
      ],
      [
        'Mining room',
        '3',
        false,
      ],
      [
        'Maintenance',
        '4',
        false,
      ],
      [
        'Damage control',
        '5',
        false,
      ],
      [
        'Engine room',
        '6',
        false,
      ],
    ])
  })

  it('should mark the room the player stands in', () => {
    const wrapper = mountStrip(reactiveMission())

    const current = wrapper.findAll('[aria-current="location"]')
    expect(current).toHaveLength(1)
    expect(current[0]?.text()).toContain('Control room')
  })

  it('should walk the player to a room when it is clicked, marking where they are headed', async () => {
    const mission = reactiveMission()
    const wrapper = mountStrip(mission)

    await roomButton(wrapper, 'Engine room').trigger('click')
    mission.step(Mission.STEP_SECONDS)
    await wrapper.vm.$nextTick()

    expect(mission.crew.destination).toBe('engine')
    expect(roomButton(wrapper, 'Engine room').classes()).toContain('is-destination')
    expect(wrapper.find('[aria-current="location"]').exists()).toBe(false)
  })

  it('should flash a lamp on each room with an emergency for a solo player', async () => {
    const mission = reactiveMission()
    const wrapper = mountStrip(mission)
    expect(wrapper.findAll('.room-strip-lamp')).toHaveLength(6)
    expect(wrapper.findAll('.room-strip-lamp.is-blink')).toHaveLength(0)

    mission.fireWatch.ignite('engine')
    await wrapper.vm.$nextTick()

    expect(roomButton(wrapper, 'Engine room').find('.room-strip-lamp').classes()).toContain('is-blink')
    expect(wrapper.findAll('.room-strip-lamp.is-blink')).toHaveLength(1)
  })

  it('should have no emergency lamps for a full crew', () => {
    const mission = reactiveMission(4)
    mission.fireWatch.ignite('engine')

    const wrapper = mountStrip(mission)

    expect(wrapper.find('.room-strip-lamp').exists()).toBe(false)
  })

  it('should show no mission time', () => {
    const mission = reactiveMission()
    mission.time = 75.8

    const wrapper = mountStrip(mission)

    expect(wrapper.find('[aria-label="Mission time"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('1:15')
  })

  it('should offer no mute or pause button: Escape pauses and sound always plays', () => {
    const wrapper = mountStrip(reactiveMission())

    const names = wrapper.findAll('button').map((candidate) => candidate.attributes('aria-label'))

    expect(names).not.toContain('Mute')
    expect(names).not.toContain('Sound on')
    expect(names).not.toContain('Pause')
  })

  it('should leave the dev drawer\'s button to the corner readout', () => {
    const wrapper = mountStrip(reactiveMission())

    expect(wrapper.find('button[aria-label="Dev tools"]').exists()).toBe(false)
  })

  describe('tool in hand', () => {
    /**
     * The slot showing the tool in hand.
     * @param wrapper The mounted strip.
     */
    function slot(wrapper: ReturnType<typeof mountStrip>) {
      return wrapper.get('.room-strip-hand')
    }

    it('should show an empty hook while the player carries nothing', () => {
      const wrapper = mountStrip(reactiveMission())

      expect(slot(wrapper).attributes('role')).toBe('img')
      expect(slot(wrapper).attributes('aria-label')).toBe('Nothing in hand')
      expect(slot(wrapper).find('.room-strip-hand-hook').exists()).toBe(true)
      expect(slot(wrapper).findComponent(WelderDrawing).exists()).toBe(false)
      expect(slot(wrapper).findComponent(ExtinguisherDrawing).exists()).toBe(false)
      expect(slot(wrapper).findComponent(PumpDrawing).exists()).toBe(false)
    })

    it.each([
      [
        'welder',
        WelderDrawing,
        'In hand: Welder',
      ],
      [
        'extinguisher',
        ExtinguisherDrawing,
        'In hand: Extinguisher',
      ],
      [
        'pump',
        PumpDrawing,
        'In hand: Pump',
      ],
    ] as const)('should show the %s\'s cabinet drawing, named for assistive technology, while it is in hand', (tool: ToolId, drawing, label) => {
      const mission = reactiveMission()
      mission.crew.takeTool(tool, mission.toolSlots)

      const wrapper = mountStrip(mission)

      expect(slot(wrapper).attributes('aria-label')).toBe(label)
      expect(slot(wrapper).findComponent(drawing).exists()).toBe(true)
      expect(slot(wrapper).find('.room-strip-hand-hook').exists()).toBe(false)
    })

    it('should follow the tool as it is taken and put back', async () => {
      const mission = reactiveMission()
      const wrapper = mountStrip(mission)

      mission.crew.takeTool('pump', mission.toolSlots)
      await wrapper.vm.$nextTick()
      expect(slot(wrapper).findComponent(PumpDrawing).exists()).toBe(true)

      mission.crew.returnTool('pump')
      await wrapper.vm.$nextTick()
      expect(slot(wrapper).findComponent(PumpDrawing).exists()).toBe(false)
      expect(slot(wrapper).attributes('aria-label')).toBe('Nothing in hand')
    })

    it('should stand before the strip\'s buttons, out of the keyboard\'s way', () => {
      const wrapper = mountStrip(reactiveMission())

      const tools = wrapper.get('.room-strip-tools').element.children
      expect(tools[0]?.classList.contains('room-strip-hand')).toBe(true)
      expect(slot(wrapper).element.tagName).toBe('SPAN')
      expect(slot(wrapper).attributes('tabindex')).toBeUndefined()
    })
  })

  describe('crewmates', () => {
    /**
     * A crew of three's mission as crew member 0's computer sees it, its strip mounted with the crew's names.
     */
    function crewStrip() {
      const mission = reactive(new Mission({
        layout: KESTREL_TRENCH,
        crewSize: 3,
        seed: 1,
        crewMembers: 3,
        localMember: 0,
      })) as Mission
      const wrapper = mount(RoomStrip, {
        props: {
          mission: mission,
        },
        global: {
          provide: {
            [CREW_NAMES]: ref([
              'Sam',
              'Ana',
              'Ben',
            ]),
          },
        },
      })
      return {
        mission: mission,
        wrapper: wrapper,
      }
    }

    /**
     * The crewmates' full name plates in a room's box, each as its name, dashed while they walk there.
     * @param wrapper The mounted strip.
     * @param name The room's name.
     */
    function platesIn(wrapper: ReturnType<typeof crewStrip>['wrapper'], name: string): string[] {
      return roomButton(wrapper, name).findAll('.room-strip-crewmate:not(.is-short)').map((plate) => `${plate.text()}${plate.classes('is-walking') ? ' walking' : ''}`)
    }

    it('should put each crewmate\'s plate in the box of the room they stand in, the player\'s own left out', () => {
      const {
        wrapper,
      } = crewStrip()

      expect(platesIn(wrapper, 'Control room')).toEqual([
        'Ana',
        'Ben',
      ])
      expect(wrapper.findAll('.room-strip-crewmate.is-short').map((plate) => plate.text())).toEqual([
        'A',
        'B',
      ])
    })

    it('should move a walking crewmate\'s plate to where they are going at once, dashed until they arrive', async () => {
      const {
        mission, wrapper,
      } = crewStrip()

      mission.apply(1, {
        kind: 'walk',
        room: 'engine',
      })
      await wrapper.vm.$nextTick()
      expect(platesIn(wrapper, 'Control room')).toEqual(['Ben'])
      expect(platesIn(wrapper, 'Engine room')).toEqual(['Ana walking'])

      mission.step(30)
      await wrapper.vm.$nextTick()
      expect(platesIn(wrapper, 'Engine room')).toEqual(['Ana'])
    })

    it('should keep crewmates\' names out of the room box\'s name, and walk there on a click on their plates', async () => {
      const {
        mission, wrapper,
      } = crewStrip()
      const engine = roomButton(wrapper, 'Engine room')
      mission.apply(1, {
        kind: 'walk',
        room: 'engine',
      })
      await wrapper.vm.$nextTick()

      expect(engine.get('.room-strip-crew').attributes('aria-hidden')).toBe('true')
      await engine.get('.room-strip-crewmate').trigger('click')
      expect(mission.crew.destination).toBe('engine')
    })

    it('should show no plates for a solo player', () => {
      const wrapper = mountStrip(reactiveMission())

      expect(wrapper.find('.room-strip-crew').exists()).toBe(false)
    })
  })
})
