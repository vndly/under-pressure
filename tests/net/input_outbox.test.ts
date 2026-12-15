import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest'
import type {CrewInput} from '@/game/crew_input'
import {THRUST_NOTCHES} from '@/game/helm'
import type {InputMessage} from '@/net/crew_message'
import {InputOutbox} from '@/net/input_outbox'

/**
 * Numbers actions as the follower does, each from the pilot station.
 */
function numberer(): (input: CrewInput) => InputMessage {
  let seq = 0
  return (input) => {
    seq++
    return {
      seq: seq,
      at: {
        position: 1,
        destination: 'pilot',
      },
      input: input,
    }
  }
}

describe('InputOutbox', () => {
  let sent: InputMessage[] = []
  let outbox = new InputOutbox(() => {})
  let next = numberer()

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        'setTimeout',
        'clearTimeout',
      ],
    })
    sent = []
    outbox = new InputOutbox((message) => sent.push(message))
    next = numberer()
  })

  afterEach(() => {
    outbox.dispose()
    vi.useRealTimers()
  })

  it('should send a lever thrown from notch to notch 60 times in a second about 10 times, ending at its last notch', () => {
    for (let i = 1; i <= 60; i++) {
      outbox.push(next({
        kind: 'thrust',
        notch: THRUST_NOTCHES[i % THRUST_NOTCHES.length] ?? 'stop',
      }))
      vi.advanceTimersByTime(1000 / 60)
    }
    vi.advanceTimersByTime(InputOutbox.INTERVAL_MS)

    expect(sent.length).toBeGreaterThanOrEqual(9)
    expect(sent.length).toBeLessThanOrEqual(12)
    expect(sent.at(-1)?.input).toEqual({
      kind: 'thrust',
      notch: 'fullAstern',
    })
    // Numbered by the last value each stands for, so the host's confirmation covers the ones it replaced
    expect(sent.at(-1)?.seq).toBe(60)
  })

  it('should send the turns of a wheel added up', () => {
    for (let i = 0; i < 60; i++) {
      outbox.push(next({
        kind: 'ventValve',
        radians: 0.01,
      }))
      vi.advanceTimersByTime(1000 / 60)
    }
    vi.advanceTimersByTime(InputOutbox.INTERVAL_MS)

    expect(sent.length).toBeLessThanOrEqual(12)
    const total = sent.reduce((sum, message) => sum + (message.input.kind === 'ventValve' ? message.input.radians : 0), 0)
    expect(total).toBeCloseTo(0.6, 10)
  })

  it('should send a press at once, after the wheel turn waiting before it', () => {
    outbox.push(next({
      kind: 'ventValve',
      radians: 0.1,
    }))
    outbox.push(next({
      kind: 'ventValve',
      radians: 0.2,
    }))
    expect(sent.map((message) => message.seq)).toEqual([1])

    outbox.push(next({
      kind: 'hold',
      action: {
        kind: 'oxygen',
      },
    }))

    expect(sent.map((message) => message.input.kind)).toEqual([
      'ventValve',
      'ventValve',
      'hold',
    ])
    expect(sent[1]?.input).toEqual({
      kind: 'ventValve',
      radians: 0.2,
    })
  })

  it('should send the controls waiting together in the order they were last worked', () => {
    outbox.push(next({
      kind: 'thrust',
      notch: 'astern',
    }))
    outbox.push(next({
      kind: 'thrust',
      notch: 'stop',
    }))
    outbox.push(next({
      kind: 'ballast',
      order: 'dive',
    }))
    outbox.push(next({
      kind: 'thrust',
      notch: 'ahead',
    }))
    vi.advanceTimersByTime(InputOutbox.INTERVAL_MS)

    expect(sent.map((message) => message.seq)).toEqual([
      1,
      3,
      4,
    ])
  })

  it('should add up the size of each vent valve turn, whichever way it went, as each lets steam out', () => {
    outbox.push(next({
      kind: 'ventValve',
      radians: 0.1,
    }))
    outbox.push(next({
      kind: 'ventValve',
      radians: 0.3,
    }))
    outbox.push(next({
      kind: 'ventValve',
      radians: -0.3,
    }))
    vi.advanceTimersByTime(InputOutbox.INTERVAL_MS)

    expect(sent.map((message) => message.input)).toEqual([
      {
        kind: 'ventValve',
        radians: 0.1,
      },
      {
        kind: 'ventValve',
        radians: 0.6,
      },
    ])
  })

  it('should send the power valve\'s waiting turn before a turn the other way, as the power stops at its ends', () => {
    outbox.push(next({
      kind: 'powerValve',
      radians: 0.1,
    }))
    outbox.push(next({
      kind: 'powerValve',
      radians: 0.5,
    }))
    outbox.push(next({
      kind: 'powerValve',
      radians: -0.5,
    }))
    vi.advanceTimersByTime(InputOutbox.INTERVAL_MS)

    expect(sent.map((message) => message.input.kind === 'powerValve' ? message.input.radians : null)).toEqual([
      0.1,
      0.5,
      -0.5,
    ])
  })

  it('should not add a wheel turn to one waiting behind a later message, so the host confirms every turn only once applied', () => {
    outbox.push(next({
      kind: 'thrust',
      notch: 'astern',
    }))
    outbox.push(next({
      kind: 'ventValve',
      radians: 0.1,
    }))
    outbox.push(next({
      kind: 'thrust',
      notch: 'stop',
    }))
    outbox.push(next({
      kind: 'ventValve',
      radians: 0.2,
    }))
    vi.advanceTimersByTime(InputOutbox.INTERVAL_MS)

    expect(sent.map((message) => message.seq)).toEqual([
      1,
      2,
      3,
      4,
    ])
  })

  it('should send what is waiting when it is put away', () => {
    outbox.push(next({
      kind: 'thrust',
      notch: 'astern',
    }))
    outbox.push(next({
      kind: 'thrust',
      notch: 'stop',
    }))

    outbox.dispose()

    expect(sent.map((message) => message.seq)).toEqual([
      1,
      2,
    ])
    vi.advanceTimersByTime(InputOutbox.INTERVAL_MS * 2)
    expect(sent).toHaveLength(2)
  })
})
