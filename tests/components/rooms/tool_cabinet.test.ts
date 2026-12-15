import {describe, it, expect, afterEach} from 'vitest'
import {defineComponent, h} from 'vue'
import {mount} from '@vue/test-utils'
import ExtinguisherDrawing from '@/components/rooms/extinguisher_drawing.vue'
import PumpDrawing from '@/components/rooms/pump_drawing.vue'
import ToolCabinet from '@/components/rooms/tool_cabinet.vue'
import WelderDrawing from '@/components/rooms/welder_drawing.vue'
import type {ToolId} from '@/game/catalog'
import {DEFAULT_LANGUAGE, setLanguage} from '@/language/language'

/**
 * Mounts a tool cabinet.
 * @param inHand The tools the player carries.
 * @param crewmatesHave The tools in crewmates' hands.
 */
function mountCabinet(inHand: ToolId[] = [], crewmatesHave: ToolId[] = []) {
  return mount(ToolCabinet, {
    props: {
      inHand: inHand,
      crewmatesHave: crewmatesHave,
    },
  })
}

/**
 * Finds a compartment by what pressing it does.
 * @param wrapper The mounted cabinet.
 * @param label The compartment's name, such as 'Take the welder'.
 */
function compartment(wrapper: ReturnType<typeof mountCabinet>, label: string) {
  const found = wrapper.findAll('button').find((candidate) => candidate.attributes('aria-label') === label)
  if (found === undefined) {
    throw new Error(`No compartment named ${label}`)
  }
  return found
}

describe('ToolCabinet', () => {
  it('should keep each tool behind its own shut door, with no word on the cabinet or the tools', () => {
    const wrapper = mountCabinet()

    const welder = compartment(wrapper, 'Take the welder')
    const extinguisher = compartment(wrapper, 'Take the extinguisher')
    const pump = compartment(wrapper, 'Take the pump')
    expect(wrapper.findAll('button')).toHaveLength(3)
    expect(welder.findComponent(WelderDrawing).exists()).toBe(true)
    expect(extinguisher.findComponent(ExtinguisherDrawing).exists()).toBe(true)
    expect(extinguisher.find('.extinguisher-flame').exists()).toBe(true)
    expect(pump.findComponent(PumpDrawing).exists()).toBe(true)
    expect(wrapper.findAll('text')).toHaveLength(0)
    expect(wrapper.find('.tool-cabinet-door.is-open').exists()).toBe(false)
  })

  it('should hang the extinguisher first, then the welder, then the pump, from left to right', () => {
    const wrapper = mountCabinet()

    expect(wrapper.findAll('button').map((button) => button.attributes('aria-label'))).toEqual([
      'Take the extinguisher',
      'Take the welder',
      'Take the pump',
    ])
  })

  it('should hinge every door on the right, shut or swung open', () => {
    const shut = mountCabinet()
    const open = mountCabinet([
      'welder',
      'extinguisher',
      'pump',
    ])

    const hinges = shut.findAll('.tool-cabinet-hinge').map((hinge) => hinge.attributes('x'))
    const swung = open.findAll('.tool-cabinet-door.is-open .tool-cabinet-glass').map((glass) => glass.attributes('points'))
    expect(hinges).toHaveLength(6)
    expect(new Set(hinges)).toEqual(new Set(['109.5']))
    expect(swung).toHaveLength(3)
    expect(new Set(swung)).toEqual(new Set(['111 9, 95 3, 95 182, 111 176']))
  })

  it('should ask for a tool when its compartment is pressed', async () => {
    const wrapper = mountCabinet()

    await compartment(wrapper, 'Take the extinguisher').trigger('click')

    expect(wrapper.emitted('take')).toEqual([['extinguisher']])
    expect(wrapper.emitted('put-back')).toBeUndefined()
  })

  it('should leave a taken tool\'s door open on an empty compartment, and offer to put it back', async () => {
    const wrapper = mountCabinet(['welder'])

    const welder = compartment(wrapper, 'Put back the welder')
    expect(welder.findComponent(WelderDrawing).exists()).toBe(false)
    expect(welder.find('.tool-cabinet-door.is-open').exists()).toBe(true)
    const extinguisher = compartment(wrapper, 'Take the extinguisher')
    expect(extinguisher.findComponent(ExtinguisherDrawing).exists()).toBe(true)
    expect(extinguisher.find('.tool-cabinet-door.is-open').exists()).toBe(false)

    await welder.trigger('click')

    expect(wrapper.emitted('put-back')).toEqual([['welder']])
    expect(wrapper.emitted('take')).toBeUndefined()
  })

  it('should ask for another tool while one is in hand, the mission putting the carried one back', async () => {
    const wrapper = mountCabinet(['extinguisher'])

    const welder = compartment(wrapper, 'Take the welder')
    expect(welder.attributes('disabled')).toBeUndefined()
    expect(compartment(wrapper, 'Put back the extinguisher').attributes('disabled')).toBeUndefined()

    await welder.trigger('click')

    expect(wrapper.emitted('take')).toEqual([['welder']])
    expect(wrapper.emitted('put-back')).toBeUndefined()
  })

  it('should shut out a tool in a crewmate\'s hands, whatever the player carries', async () => {
    const wrapper = mountCabinet(['extinguisher'], ['welder'])

    const welder = compartment(wrapper, 'Take the welder')
    expect(welder.attributes('disabled')).toBeDefined()
    expect(compartment(wrapper, 'Take the pump').attributes('disabled')).toBeUndefined()

    await welder.trigger('click')

    expect(wrapper.emitted('take')).toBeUndefined()
  })

  it('should give each cabinet its own gradients and clips, so two on a screen never share one', () => {
    const screen = mount(defineComponent({
      setup: function () {
        return () => h('div', [
          h(ToolCabinet, {
            inHand: [],
          }),
          h(ToolCabinet, {
            inHand: [],
          }),
        ])
      },
    }))
    const cabinets = screen.findAllComponents(ToolCabinet)
    /**
     * The ids a cabinet's drawings define, and the ids they point at.
     * @param index Which cabinet.
     */
    const ids = (index: number) => {
      const cabinet = cabinets[index]
      if (cabinet === undefined) {
        throw new Error(`No cabinet ${index}`)
      }
      return {
        defined: cabinet.findAll('[id]').map((node) => node.attributes('id') ?? ''),
        used: cabinet.findAll('[fill^="url(#"], [clip-path^="url(#"]').map((node) => (node.attributes('fill') ?? node.attributes('clip-path') ?? '').slice(5, -1)),
      }
    }

    const first = ids(0)
    const second = ids(1)

    expect(new Set(first.defined).size).toBe(first.defined.length)
    expect([...new Set(first.used)].sort()).toEqual([...first.defined].sort())
    expect(second.defined.some((id) => first.defined.includes(id))).toBe(false)
  })

  describe('languages', () => {
    afterEach(() => {
      setLanguage(DEFAULT_LANGUAGE)
    })

    it('should name each compartment in French by what pressing it does, its tool named whole', () => {
      setLanguage('fr')
      const wrapper = mountCabinet(['welder'])

      expect(wrapper.findAll('button').map((button) => button.attributes('aria-label'))).toEqual([
        'Prendre l’extincteur',
        'Ranger la soudeuse',
        'Prendre la pompe',
      ])
    })
  })
})
