import {describe, it, expect} from 'vitest'
import {ROOMS_BOW_TO_STERN, type RoomId} from '@/game/catalog'
import type {CrewInput} from '@/game/crew_input'
import {KESTREL_TRENCH} from '@/game/kestrel_trench_layout'
import {Mission} from '@/game/mission'
import type {InputMessage} from '@/net/crew_message'
import {HostRelay} from '@/net/host_relay'

/**
 * The host's mission of a crew of two, the host being crew member 0.
 */
function hostMission(): Mission {
  return new Mission({
    layout: KESTREL_TRENCH,
    crewSize: 2,
    seed: 1,
    crewMembers: 2,
  })
}

/**
 * Runs a mission for a while, handing its events to the relay on every step as the host's game screen would.
 * @param relay The relay of the host's mission.
 * @param seconds How long.
 */
function run(relay: HostRelay, seconds: number): void {
  for (let time = 0; time < seconds; time += Mission.STEP_SECONDS) {
    relay.applyQueued()
    relay.mission.step(Mission.STEP_SECONDS)
    relay.takeEvents()
  }
}

/**
 * An action sent from a crew member standing in a room.
 * @param seq Its number.
 * @param room Where its sender stood.
 * @param input The action.
 */
function message(seq: number, room: RoomId, input: CrewInput): InputMessage {
  return {
    seq: seq,
    at: {
      position: ROOMS_BOW_TO_STERN.indexOf(room),
      destination: room,
    },
    input: input,
  }
}

describe('HostRelay', () => {
  describe('applyQueued', () => {
    it('should apply a valve turn from a crew member the host still sees walking, once stood where they stood', () => {
      const host = hostMission()
      host.apply(1, {
        kind: 'walk',
        room: 'engine',
      })
      host.step(Mission.STEP_SECONDS * 3)
      const turn: CrewInput = {
        kind: 'powerValve',
        radians: -1,
      }
      // Still on the way as the host sees them, the crew member can't reach the valve
      expect(host.apply(1, turn)).toBe(false)
      const power = host.reactor.power
      const relay = new HostRelay(host)

      relay.receive(1, message(1, 'engine', turn))
      relay.applyQueued()

      const standing = hostMission()
      standing.reactor.power = power
      const member = standing.crewMembers[1]
      if (member === undefined) {
        throw new Error('The test expects crew member 1')
      }
      member.destination = 'engine'
      member.position = ROOMS_BOW_TO_STERN.indexOf('engine')
      standing.apply(1, turn)
      expect(host.crewMembers[1]?.room).toBe('engine')
      expect(host.reactor.power).toBe(standing.reactor.power)
      expect(host.reactor.power).toBeLessThan(power)
      expect(host.touches.powerValve?.member).toBe(1)
    })

    it('should tell the arrival of a crew member it still saw walking, once stood in the room', () => {
      const host = hostMission()
      host.apply(1, {
        kind: 'walk',
        room: 'engine',
      })
      host.step(Mission.STEP_SECONDS * 3)
      const relay = new HostRelay(host)
      relay.takeEvents()

      relay.receive(1, message(1, 'engine', {
        kind: 'powerValve',
        radians: -1,
      }))
      relay.applyQueued()
      relay.receive(1, message(2, 'engine', {
        kind: 'powerValve',
        radians: -1,
      }))
      relay.applyQueued()
      host.step(Mission.STEP_SECONDS)

      expect(relay.takeEvents().filter((event) => event.kind === 'arrived')).toEqual([
        {
          kind: 'arrived',
          room: 'engine',
          member: 1,
        },
      ])
    })

    it('should apply the actions in the order they arrived, and each once', () => {
      const relay = new HostRelay(hostMission())
      relay.receive(1, message(1, 'pilot', {
        kind: 'thrust',
        notch: 'ahead',
      }))
      relay.receive(1, message(2, 'pilot', {
        kind: 'thrust',
        notch: 'astern',
      }))

      relay.applyQueued()
      expect(relay.mission.helm.thrustNotch).toBe('astern')
      relay.mission.helm.thrustNotch = 'stop'
      relay.applyQueued()

      expect(relay.mission.helm.thrustNotch).toBe('stop')
      relay.receive(1, message(3, 'pilot', {
        kind: 'thrust',
        notch: 'full',
      }))
      relay.applyQueued()
      expect(relay.mission.helm.thrustNotch).toBe('full')
    })
  })

  describe('payload', () => {
    it('should confirm the last action applied from each crew member, refused or not, rising', () => {
      const relay = new HostRelay(hostMission())
      expect(relay.payload.acks).toEqual({})

      relay.receive(1, message(1, 'pilot', {
        kind: 'thrust',
        notch: 'ahead',
      }))
      relay.applyQueued()
      expect(relay.payload.acks).toEqual({
        1: 1,
      })

      // The second can't be done from the pilot station, yet the host has dealt with it
      relay.receive(1, message(2, 'pilot', {
        kind: 'ping',
      }))
      relay.receive(1, message(3, 'pilot', {
        kind: 'ballast',
        order: 'dive',
      }))
      relay.applyQueued()
      expect(relay.payload.acks).toEqual({
        1: 3,
      })
    })

    it('should carry the host mission\'s whole state', () => {
      const relay = new HostRelay(hostMission())
      relay.receive(1, message(1, 'pilot', {
        kind: 'thrust',
        notch: 'ahead',
      }))
      relay.applyQueued()

      expect(relay.payload.state).toEqual(relay.mission.snapshot)
      expect(relay.payload.state.helm.thrustNotch).toBe('ahead')
    })

    it('should keep the events of the last two seconds, numbered in order, and hand the host each to play', () => {
      const relay = new HostRelay(hostMission())
      relay.mission.walkTo('pilot')
      relay.mission.step(Mission.STEP_SECONDS)
      const first = relay.takeEvents()
      expect(first.map((event) => event.kind)).toEqual(['footstep'])
      run(relay, 1)

      const events = relay.payload.events ?? []
      expect(events.map((numbered) => numbered.event.kind)).toContain('arrived')
      expect(events.map((numbered) => numbered.seq)).toEqual(events.map((_, i) => i + 1))
      expect(events[0]?.event).toBe(first[0])

      run(relay, HostRelay.EVENT_SECONDS + 0.1)
      expect(relay.payload.events).toEqual([])
    })
  })
})
