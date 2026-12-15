import {describe, it, expect} from 'vitest'
import {isCrewInput} from '@/game/crew_input'

describe('crew input', () => {
  describe('isCrewInput', () => {
    it.each([
      {
        kind: 'walk',
        room: 'engine',
      },
      {
        kind: 'hold',
        action: {
          kind: 'oxygen',
        },
      },
      {
        kind: 'hold',
        action: {
          kind: 'weld',
          leakId: 3,
        },
      },
      {
        kind: 'hold',
        action: {
          kind: 'dump',
          resource: 'gold',
        },
      },
      {
        kind: 'release',
      },
      {
        kind: 'ventValve',
        radians: -0.5,
      },
      {
        kind: 'thrust',
        notch: 'ahead',
      },
      {
        kind: 'thrust',
        notch: 'fullAstern',
      },
      {
        kind: 'ballast',
        order: 'dive',
      },
      {
        kind: 'ballast',
        order: 'fullRise',
      },
      {
        kind: 'ping',
      },
      {
        kind: 'sonarAuto',
        on: true,
      },
      {
        kind: 'sonarScope',
        range: 150,
      },
      {
        kind: 'chartMark',
        point: {
          x: 10,
          y: 20,
        },
      },
      {
        kind: 'reconnectBattery',
        seed: 42,
      },
      {
        kind: 'takeTool',
        tool: 'welder',
      },
    ])('should take $kind', (input) => {
      expect(isCrewInput(input)).toBe(true)
    })

    it.each([
      [
        'nothing',
        null,
      ],
      [
        'a list',
        [],
      ],
      [
        'a kind the game doesn\'t know',
        {
          kind: 'selfDestruct',
        },
      ],
      [
        'a walk to no room',
        {
          kind: 'walk',
          room: 'galley',
        },
      ],
      [
        'a hold naming no job',
        {
          kind: 'hold',
        },
      ],
      [
        'a weld naming no leak',
        {
          kind: 'hold',
          action: {
            kind: 'weld',
          },
        },
      ],
      [
        'a dump of nothing the hold carries',
        {
          kind: 'hold',
          action: {
            kind: 'dump',
            resource: 'sand',
          },
        },
      ],
      [
        'a valve turned by text',
        {
          kind: 'powerValve',
          radians: 'lots',
        },
      ],
      [
        'a lever set beyond any number',
        {
          kind: 'ballast',
          value: Number.POSITIVE_INFINITY,
        },
      ],
      [
        'a ballast lever set to a notch it lacks',
        {
          kind: 'ballast',
          order: 'sideways',
        },
      ],
      [
        'a thrust lever set by number, as before its notches',
        {
          kind: 'thrust',
          value: 0.5,
        },
      ],
      [
        'a switch thrown neither way',
        {
          kind: 'sonarAuto',
          on: 'yes',
        },
      ],
      [
        'a range switch turned to a range it has no stop for',
        {
          kind: 'sonarScope',
          range: 120,
        },
      ],
      [
        'a range switch turned by text',
        {
          kind: 'sonarScope',
          range: '150',
        },
      ],
      [
        'a mark at no point',
        {
          kind: 'chartMark',
          point: {
            x: 10,
          },
        },
      ],
      [
        'a battery reconnect with no puzzle seed',
        {
          kind: 'reconnectBattery',
        },
      ],
      [
        'a breaker reset from before the one battery breaker',
        {
          kind: 'resetBreaker',
          system: 'sonar',
        },
      ],
      [
        'a tool the rack doesn\'t hold',
        {
          kind: 'returnTool',
          tool: 'hammer',
        },
      ],
    ])('should refuse %s', (_, input) => {
      expect(isCrewInput(input)).toBe(false)
    })
  })
})
