import {describe, it, expect, vi, afterEach, beforeEach} from 'vitest'
import {runningLoudness, SoundBoard, type BoatMotion, type ControlFeel} from '@/audio/sound_board'
import type {MissionEvent} from '@/game/mission'

/** What the stand-in audio contexts were asked to do */
interface AudioLog {
  contexts: FakeAudioContext[] // every context created, oldest first
  closed: number // how many were closed
  started: string[] // the kind of each sound source started: 'oscillator' or 'noise'
  stopped: number // how many times a sound source was told when to stop
}

const audioLog: AudioLog = {
  contexts: [],
  closed: 0,
  started: [],
  stopped: 0,
}

/** Every feel a control can play */
const FEELS: ControlFeel[] = [
  'notch',
  'stop',
  'ratchet',
  'seated',
  'refused',
  'snap',
]

/** One of every mission event, each with the sound it should make */
const EVENTS: MissionEvent[] = [
  {
    kind: 'ping',
  },
  {
    kind: 'collision',
    speed: 3,
    room: 'pilot',
  },
  {
    kind: 'bump',
    speed: 0.3,
  },
  {
    kind: 'mine',
    room: 'mining',
  },
  {
    kind: 'burst',
  },
  {
    kind: 'disconnected',
  },
  {
    kind: 'leak',
    room: 'engine',
  },
  {
    kind: 'fire',
    room: 'engine',
  },
  {
    kind: 'sealed',
    leakId: 1,
  },
  {
    kind: 'extinguished',
    fireId: 1,
  },
  {
    kind: 'extracted',
    resource: 'gold',
    depositId: 1,
  },
  {
    kind: 'burnt',
  },
  {
    kind: 'dumped',
    resource: 'nickel',
  },
  {
    kind: 'pumped',
  },
  {
    kind: 'vented',
    turn: 0.5,
    pressure: 60,
    fullness: 0.6,
  },
  {
    kind: 'turnedDry',
    turn: 0.5,
  },
  {
    kind: 'footstep',
    foot: 'left',
  },
  {
    kind: 'footstep',
    foot: 'right',
  },
  {
    kind: 'arrived',
    room: 'engine',
  },
  {
    kind: 'taken',
    tool: 'welder',
  },
  {
    kind: 'taken',
    tool: 'extinguisher',
  },
  {
    kind: 'returned',
    tool: 'pump',
  },
  {
    kind: 'reconnected',
  },
  {
    kind: 'ended',
    outcome: {
      kind: 'docked',
      money: 100,
    },
  },
  {
    kind: 'ended',
    outcome: {
      kind: 'lost',
      cause: 'hull',
    },
  },
]

/**
 * An audio parameter that takes every automation call.
 */
function fakeParam() {
  return {
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  }
}

/**
 * An audio node that can be wired up and, for a sound source, started and stopped.
 * @param kind What the node is, recorded when it starts.
 */
function fakeNode(kind: string) {
  const connections: unknown[] = []
  return {
    kind: kind,
    connections: connections,
    type: '',
    buffer: null,
    curve: null,
    loop: false,
    playbackRate: fakeParam(),
    frequency: fakeParam(),
    gain: fakeParam(),
    Q: fakeParam(),
    connect: (destination: unknown) => {
      connections.push(destination)
      return destination
    },
    start: () => {
      audioLog.started.push(kind)
    },
    stop: () => {
      audioLog.stopped += 1
    },
  }
}

/** A stand-in buffer of silent samples */
interface FakeBuffer {
  length: number // how many samples it holds
  getChannelData: () => Float32Array // its samples
}

/**
 * Stands in for the browser's AudioContext, recording what the sound board asks of it.
 */
class FakeAudioContext {
  static startingState: AudioContextState = 'running' // the state the next context starts in
  currentTime = 0 // seconds since the context started
  state: AudioContextState = FakeAudioContext.startingState // browsers start a context suspended unless a gesture allowed it
  resumed = 0 // how many times the board asked to resume
  readonly sampleRate = 100 // samples per second, kept small as the board makes a second of noise
  readonly destination = fakeNode('speakers') // where the master volume goes
  readonly gains: ReturnType<typeof fakeNode>[] = [] // every volume control created, oldest first
  readonly oscillators: ReturnType<typeof fakeNode>[] = [] // every tone source created, oldest first
  readonly bufferSources: ReturnType<typeof fakeNode>[] = [] // every source playing a buffer created, oldest first
  readonly filters: ReturnType<typeof fakeNode>[] = [] // every filter created, oldest first
  readonly buffers: FakeBuffer[] = [] // every buffer created, oldest first

  /**
   * Records the new context.
   */
  constructor() {
    audioLog.contexts.push(this)
  }

  /**
   * A volume control.
   */
  createGain() {
    const gain = fakeNode('gain')
    this.gains.push(gain)
    return gain
  }

  /**
   * A tone source.
   */
  createOscillator() {
    const oscillator = fakeNode('oscillator')
    this.oscillators.push(oscillator)
    return oscillator
  }

  /**
   * A filter.
   */
  createBiquadFilter() {
    const filter = fakeNode('filter')
    this.filters.push(filter)
    return filter
  }

  /**
   * A reverb, which the board uses for the steel room's echo.
   */
  createConvolver() {
    return fakeNode('echo')
  }

  /**
   * A saturator.
   */
  createWaveShaper() {
    return fakeNode('shaper')
  }

  /**
   * A source that plays a buffer, logged as noise whatever the buffer holds.
   */
  createBufferSource() {
    const source = fakeNode('noise')
    this.bufferSources.push(source)
    return source
  }

  /**
   * A buffer of silent samples.
   * @param _ The number of channels.
   * @param length The number of samples.
   */
  createBuffer(_: number, length: number): FakeBuffer {
    const samples = new Float32Array(length)
    const buffer = {
      length: length,
      getChannelData: () => samples,
    }
    this.buffers.push(buffer)
    return buffer
  }

  /**
   * Starts a suspended context.
   */
  resume(): Promise<void> {
    this.resumed += 1
    this.state = 'running'
    return Promise.resolve()
  }

  /**
   * Shuts the context down.
   */
  close(): Promise<void> {
    audioLog.closed += 1
    return Promise.resolve()
  }
}

/**
 * The newest stand-in context.
 */
function latestContext(): FakeAudioContext {
  const context = audioLog.contexts.at(-1)
  if (context === undefined) {
    throw new Error('No audio context was created')
  }
  return context
}

/**
 * Plays every sound the board knows.
 * @param sound The sound board.
 */
function playEverything(sound: SoundBoard): void {
  for (const event of EVENTS) {
    sound.play(event)
  }
  sound.alarm()
  sound.creak('near')
  sound.creak('below')
  sound.work(['weld'])
  sound.run(UNDER_WAY)
  sound.press()
  sound.signal('aboard')
  for (const feel of FEELS) {
    sound.touch(feel)
  }
}

/** A boat under way: the reactor at half power, the propeller turning and the boat moving, heard from the control room */
const UNDER_WAY: BoatMotion = {
  reactor: 0.5,
  thrust: 0.6,
  speed: 0.4,
  inEngineRoom: false,
}

describe('SoundBoard', () => {
  beforeEach(() => {
    audioLog.contexts = []
    audioLog.closed = 0
    audioLog.started = []
    audioLog.stopped = 0
    FakeAudioContext.startingState = 'running'
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('should play nothing, harmlessly, before it is unlocked', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext)
    const sound = new SoundBoard()

    expect(() => playEverything(sound)).not.toThrow()
    expect(audioLog.contexts).toHaveLength(0)
    expect(audioLog.started).toEqual([])
  })

  it('should stay silent, harmlessly, where there is no Web Audio', () => {
    vi.stubGlobal('AudioContext', undefined)
    const sound = new SoundBoard()

    expect(() => {
      sound.unlock()
      playEverything(sound)
      sound.close()
    }).not.toThrow()
  })

  describe('unlock', () => {
    it('should create the audio context once, however often it is called', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()

      sound.unlock()
      sound.unlock()

      expect(audioLog.contexts).toHaveLength(1)
    })

    it('should resume a context the browser started suspended, on a later gesture', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      FakeAudioContext.startingState = 'suspended'
      const sound = new SoundBoard()

      sound.unlock()
      sound.unlock()

      expect(audioLog.contexts).toHaveLength(1)
      expect(latestContext().resumed).toBeGreaterThan(0)
      expect(latestContext().state).toBe('running')
    })
  })

  describe('play', () => {
    it.each(EVENTS.map((event) => [
      event.kind,
      event,
    ] as const))('should make a sound for the %s event once unlocked', (_, event) => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.play(event)

      expect(audioLog.started.length).toBeGreaterThan(0)
    })

    it.each(EVENTS.map((event) => [
      event.kind,
      event,
    ] as const))('should reach above 150 Hz for the %s event, where small speakers still play', (_, event) => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()
      const context = latestContext()
      const oscillatorsBefore = context.oscillators.length
      const filtersBefore = context.filters.length

      sound.play(event)

      // A pure tone carries only its own pitch, any other waveform its overtones too; filtered noise reaches its filter
      const tones = context.oscillators.slice(oscillatorsBefore)
      const filters = context.filters.slice(filtersBefore)
      const reaches = tones.some((tone) => tone.type !== 'sine' || tone.frequency.value >= 150)
        || filters.some((filter) => filter.type === 'highpass' || filter.frequency.value >= 150)
      expect(reaches).toBe(true)
    })
  })

  describe('work', () => {
    it.each([
      'weld',
      'extinguish',
      'extract',
      'oxygen',
      'hydraulics',
      'burn',
    ] as const)('should make a sound for as long as the %s job gets done', (kind) => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.work([kind], 0.5)
      const started = audioLog.started.length
      const stopped = audioLog.stopped
      sound.work([kind], 0.6)

      expect(started).toBeGreaterThan(0)
      expect(audioLog.started).toHaveLength(started)
      expect(audioLog.stopped).toBe(stopped)
    })

    it('should stop the sound once nothing gets done, and switch it when the job changes', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.work(['oxygen'])
      const oxygen = audioLog.started.length
      sound.work(['hydraulics'])
      expect(audioLog.stopped).toBe(oxygen)
      expect(audioLog.started.length).toBeGreaterThan(oxygen)

      const both = audioLog.started.length
      sound.work([])
      expect(audioLog.stopped).toBe(both)
    })

    it('should play a loop for each kind of job getting done at once, a crewmate\'s beside the player\'s', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.work(['oxygen'])
      const oxygen = audioLog.started.length
      sound.work([
        'oxygen',
        'hydraulics',
      ])

      expect(audioLog.started.length).toBeGreaterThan(oxygen)
      expect(audioLog.stopped).toBe(0)
    })

    it('should stop the loop of a kind of job that leaves the set, and keep the others going', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.work(['oxygen'])
      const oxygen = audioLog.started.length
      sound.work([
        'oxygen',
        'hydraulics',
      ])
      const both = audioLog.started.length
      sound.work(['hydraulics'])

      expect(audioLog.stopped).toBe(oxygen)
      expect(audioLog.started).toHaveLength(both)
    })

    it('should play one loop for a kind of job two crew members do at once', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.work(['weld'])
      const weld = audioLog.started.length
      sound.work([
        'weld',
        'weld',
      ])

      expect(audioLog.started).toHaveLength(weld)
    })

    it('should spin the arm\'s motor up so its spin-down can take over at any moment, leaving no ramp scheduled to override it', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.work(['extract'])

      const oscillators = latestContext().oscillators
      expect(oscillators.some((oscillator) => oscillator.frequency.setTargetAtTime.mock.calls.length > 0)).toBe(true)
      for (const oscillator of oscillators) {
        expect(oscillator.frequency.exponentialRampToValueAtTime).not.toHaveBeenCalled()
        expect(oscillator.frequency.linearRampToValueAtTime).not.toHaveBeenCalled()
      }
    })

    it.each([
      'oxygen',
      'hydraulics',
    ] as const)('should play the %s job with no bubbling, from tones and the one second of noise alone', (kind) => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()
      const context = latestContext()
      const noise = context.buffers.find((buffer) => buffer.length === context.sampleRate)

      sound.work([kind], 0.2)

      expect(noise).toBeDefined()
      expect(context.bufferSources.length).toBeGreaterThan(0)
      for (const source of context.bufferSources) {
        expect(source.buffer).toBe(noise)
      }
    })

    it('should leave dumping cargo and pumping water to their own sounds', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.work(['dump'])
      sound.work(['pump'])

      expect(audioLog.started).toEqual([])
    })
  })

  describe('vent', () => {
    it('should keep one hiss going while the valve keeps turning, and start another once it has died away', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()
      const vented: MissionEvent = {
        kind: 'vented',
        turn: 0.2,
        pressure: 80,
        fullness: 0.8,
      }

      sound.play(vented)
      const hiss = audioLog.started.length
      latestContext().currentTime = 0.1
      sound.play(vented)
      expect(audioLog.started).toHaveLength(hiss)

      latestContext().currentTime = 10
      sound.play(vented)
      expect(audioLog.started).toHaveLength(hiss * 2)
    })

    it('should hiss at a finite volume for a vent an older version of the game sent, which tells no fullness', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()
      // What a host on the game's last version sends: the steam pressure left, and no fullness
      const fromOlderHost = JSON.parse('{"kind": "vented", "turn": 0.3, "pressure": 70}') as MissionEvent

      sound.play(fromOlderHost)

      const ramps = latestContext().gains.flatMap((gain) => gain.gain.linearRampToValueAtTime.mock.calls)
      expect(ramps.length).toBeGreaterThan(0)
      expect(ramps.every(([value]) => Number.isFinite(value))).toBe(true)
    })

    it('should start each hiss from silence, setting its volume again after clearing what was scheduled', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.play({
        kind: 'vented',
        turn: 0.3,
        pressure: 70,
        fullness: 0.7,
      })

      const volume = latestContext().gains.find((gain) => gain.gain.linearRampToValueAtTime.mock.calls.length > 0)
      const cleared = volume?.gain.cancelScheduledValues.mock.invocationCallOrder.at(-1) ?? Infinity
      const set = volume?.gain.setValueAtTime.mock.invocationCallOrder.at(-1) ?? -Infinity
      expect(set).toBeGreaterThan(cleared)
      expect(volume?.gain.setValueAtTime.mock.lastCall).toEqual([
        0,
        0,
      ])
    })

    it('should hold the hiss at a loudness that follows the turning\'s speed, however often the turns come', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)

      /**
       * The loudness the hiss has risen to after a second and a half of steady turning.
       * @param turnsPerSecond How fast the valve turns.
       * @param updatesPerSecond How often the turning is reported.
       */
      function settled(turnsPerSecond: number, updatesPerSecond: number): number {
        const sound = new SoundBoard()
        sound.unlock()
        const context = latestContext()
        for (let i = 0; i < updatesPerSecond * 1.5; i++) {
          context.currentTime = i / updatesPerSecond
          sound.play({
            kind: 'vented',
            turn: (turnsPerSecond * Math.PI * 2) / updatesPerSecond,
            pressure: 70,
            fullness: 0.7,
          })
        }
        const volume = context.gains.find((gain) => gain.gain.linearRampToValueAtTime.mock.calls.length >= updatesPerSecond)
        const rise = volume?.gain.linearRampToValueAtTime.mock.lastCall?.[0]
        return typeof rise === 'number' ? rise : 0
      }

      expect(settled(1, 60)).toBeGreaterThan(0)
      expect(settled(0.5, 60) / settled(1, 60)).toBeCloseTo(0.5, 1)
      expect(settled(1, 120) / settled(1, 60)).toBeCloseTo(1, 1)
    })
  })

  describe('turned dry', () => {
    /**
     * How many chirps the dry valve has played: each starts with one triangle tone.
     */
    function chirps(): number {
      return latestContext().oscillators.filter((oscillator) => oscillator.type === 'triangle').length
    }

    /**
     * Turns the vent valve with no steam left.
     * @param sound The sound board.
     * @param turn The turn, in radians.
     */
    function turnDry(sound: SoundBoard, turn: number): void {
      sound.play({
        kind: 'turnedDry',
        turn: turn,
      })
    }

    it('should chirp once the valve has turned dry about 20°, adding up the small turns that lead there', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      turnDry(sound, 0.1)
      turnDry(sound, 0.1)
      turnDry(sound, 0.1)
      expect(chirps()).toBe(0)

      turnDry(sound, 0.1)
      expect(chirps()).toBe(1)
    })

    it('should play at most four chirps for one big turn, and drop what is left of it', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      turnDry(sound, 10)
      expect(chirps()).toBe(4)

      turnDry(sound, 0.01)
      expect(chirps()).toBe(4)
    })

    it('should chirp higher and louder the faster the valve turns, however often the turns come', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)

      /**
       * The loudest chirp after a second of steady turning, with no randomness.
       * @param radiansPerSecond How fast the valve turns.
       * @param updatesPerSecond How often the turning is reported.
       */
      function loudest(radiansPerSecond: number, updatesPerSecond: number): number {
        const random = vi.spyOn(Math, 'random').mockReturnValue(0.5)
        const sound = new SoundBoard()
        sound.unlock()
        const context = latestContext()
        for (let i = 0; i < updatesPerSecond; i++) {
          context.currentTime = i / updatesPerSecond
          turnDry(sound, radiansPerSecond / updatesPerSecond)
        }
        const peaks = context.gains.flatMap((gain) => gain.gain.linearRampToValueAtTime.mock.calls.map(([value]) => value))
        random.mockRestore()
        return Math.max(...peaks.filter((value) => typeof value === 'number'))
      }

      expect(loudest(4, 60)).toBeGreaterThan(loudest(1, 60))
      expect(loudest(4, 120)).toBeCloseTo(loudest(4, 60), 2)
    })

    it.each([
      Number.NaN,
      Infinity,
      -1,
      0,
    ])('should play nothing for a dry turn of %s, which another computer may have sent', (turn) => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()
      const started = audioLog.started.length

      turnDry(sound, turn)

      expect(audioLog.started).toHaveLength(started)
    })
  })

  describe('touch', () => {
    it.each(FEELS)('should play the %s feel once unlocked', (feel) => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.touch(feel)

      expect(audioLog.started.length).toBeGreaterThan(0)
    })

    it('should not play the same feel twice in a moment, so a fast drag doesn\'t buzz', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.touch('notch')
      const notch = audioLog.started.length
      sound.touch('notch')
      expect(audioLog.started).toHaveLength(notch)

      latestContext().currentTime = 1
      sound.touch('notch')
      expect(audioLog.started).toHaveLength(notch * 2)
    })
  })

  describe('creak', () => {
    it('should creak near the depth limit, then rest a while before creaking again', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.creak('safe')
      expect(audioLog.started).toEqual([])

      sound.creak('near')
      const oneCreak = [...audioLog.started]
      expect(oneCreak.length).toBeGreaterThan(0)
      sound.creak('near')
      expect(audioLog.started).toEqual(oneCreak)

      latestContext().currentTime = 10
      sound.creak('below')
      expect(audioLog.started).toEqual([
        ...oneCreak,
        ...oneCreak,
      ])
    })

    it('should say whenever the hull groans, so the screen can shudder with it', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      expect(sound.creak('safe')).toBe(false)
      expect(sound.creak('below')).toBe(true)
      expect(sound.creak('below')).toBe(false)

      latestContext().currentTime = 10
      expect(sound.creak('near')).toBe(true)
    })
  })

  describe('low oxygen', () => {
    /**
     * The master volume: the gain that leads to the speakers.
     * @param context The stand-in context.
     */
    const masterOf = (context: FakeAudioContext): ReturnType<typeof fakeNode> => {
      const master = context.gains.find((gain) => gain.connections.includes(context.destination))
      if (master === undefined) {
        throw new Error('No master volume')
      }
      return master
    }

    /**
     * The muffling filter: the low-pass filter that leads into the master.
     * @param context The stand-in context.
     */
    const muffleOf = (context: FakeAudioContext): ReturnType<typeof fakeNode> => {
      const master = masterOf(context)
      const muffle = context.filters.find((filter) => filter.connections.includes(master))
      if (muffle === undefined) {
        throw new Error('No muffling filter')
      }
      return muffle
    }

    /**
     * The cutoff the muffling filter was last told to glide to, or its first setting if never told.
     * @param muffle The muffling filter.
     */
    const cutoffOf = (muffle: ReturnType<typeof fakeNode>): number => {
      const glide = muffle.frequency.setTargetAtTime.mock.calls.at(-1)
      return glide === undefined ? muffle.frequency.value : Number(glide[0])
    }

    it('should leave the sounds unmuffled above the red mark and muffle them more the lower the oxygen', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()
      const muffle = muffleOf(latestContext())

      sound.breathe(0)
      const open = cutoffOf(muffle)
      sound.breathe(0.5)
      const half = cutoffOf(muffle)
      sound.breathe(1)
      const shut = cutoffOf(muffle)
      sound.breathe(0)

      expect(muffle.type).toBe('lowpass')
      expect(open).toBeGreaterThanOrEqual(18000)
      expect(half).toBeLessThan(open)
      expect(shut).toBeLessThan(half)
      expect(shut).toBeLessThanOrEqual(1000)
      expect(cutoffOf(muffle)).toBe(open)
    })

    it('should give the muffling a flat edge, its resonance set in dB as Web Audio reads a low-pass filter\'s', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      // A linear 0.707 read as dB would add a bump of about 1.7 dB below the cutoff
      expect(muffleOf(latestContext()).Q.value).toBeCloseTo(20 * Math.log10(Math.SQRT1_2), 2)
    })

    it('should send every sound through the muffling filter, the steel room\'s echo included', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()
      const context = latestContext()
      const master = masterOf(context)
      const muffle = muffleOf(context)
      const gainsBefore = context.gains.length

      playEverything(sound)

      // Only the muffling filter leads into the master, so no sound gets past it
      const intoMaster = [
        ...context.gains,
        ...context.filters,
      ].filter((node) => node.connections.includes(master))
      expect(intoMaster).toEqual([muffle])
      expect(context.gains.slice(gainsBefore).some((gain) => gain.connections.includes(muffle))).toBe(true)
    })

    it('should keep the heartbeat out of the muffling filter', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()
      const context = latestContext()
      const master = masterOf(context)
      const muffle = muffleOf(context)
      const gainsBefore = context.gains.length

      expect(sound.heartbeat(1)).toBe(true)

      const beat = context.gains.slice(gainsBefore)
      expect(beat.length).toBeGreaterThan(0)
      expect(beat.every((gain) => gain.connections.includes(master))).toBe(true)
      expect(beat.some((gain) => gain.connections.includes(muffle))).toBe(false)
    })

    it('should not beat above the red mark, and beat faster the lower the oxygen', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()
      const context = latestContext()

      /**
       * How many beats a minute the heart beats at, counted over ten seconds of frames.
       * @param strength How breathless the crew is.
       */
      const beatsPerMinute = (strength: number): number => {
        let beats = 0
        const start = context.currentTime
        for (let frame = 0; frame < 600; frame++) {
          context.currentTime = start + frame / 60
          if (sound.heartbeat(strength)) {
            beats++
          }
        }
        context.currentTime = start + 20
        return beats * 6
      }

      expect(beatsPerMinute(0)).toBe(0)
      expect(beatsPerMinute(0.01)).toBeGreaterThanOrEqual(54)
      expect(beatsPerMinute(0.01)).toBeLessThanOrEqual(66)
      expect(beatsPerMinute(1)).toBeGreaterThanOrEqual(114)
      expect(beatsPerMinute(1)).toBeLessThanOrEqual(126)
    })

    it('should neither beat nor muffle, harmlessly, before it is unlocked', () => {
      const sound = new SoundBoard()

      expect(() => sound.breathe(1)).not.toThrow()
      expect(sound.heartbeat(1)).toBe(false)
    })
  })

  describe('bump', () => {
    it('should not bump twice in a moment, so a scrape along rock doesn\'t rattle', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()
      const bump: MissionEvent = {
        kind: 'bump',
        speed: 0.3,
      }

      sound.play(bump)
      const once = audioLog.started.length
      sound.play(bump)
      expect(audioLog.started).toHaveLength(once)

      latestContext().currentTime = 1
      sound.play(bump)
      expect(audioLog.started).toHaveLength(once * 2)
    })
  })

  describe('run', () => {
    it('should start the reactor, the propeller and the water past the hull once, and keep them going', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.run(UNDER_WAY)
      const started = audioLog.started.length
      sound.run({
        ...UNDER_WAY,
        thrust: 0.8,
      })

      expect(started).toBeGreaterThan(0)
      expect(audioLog.started).toHaveLength(started)
      expect(audioLog.stopped).toBe(0)
    })

    it('should stop only the reactor\'s sound while it is shut down, and start it again once it runs', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()
      sound.run({
        ...UNDER_WAY,
        reactor: 0,
      })
      const others = audioLog.started.length

      sound.run(UNDER_WAY)
      const reactor = audioLog.started.length - others
      sound.run({
        ...UNDER_WAY,
        reactor: 0,
      })

      expect(reactor).toBeGreaterThan(0)
      expect(audioLog.stopped).toBe(reactor)
    })

    it('should stop every running sound while the boat isn\'t running', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.run(UNDER_WAY)
      const started = audioLog.started.length
      sound.run(null)

      expect(audioLog.stopped).toBe(started)
    })
  })

  describe('runningLoudness', () => {
    it.each([
      'reactor',
      'propeller',
      'water',
    ] as const)('should make the %s louder the higher its level', (running) => {
      expect(runningLoudness(running, 1, false)).toBeGreaterThan(runningLoudness(running, 0.5, false))
      expect(runningLoudness(running, 0.5, false)).toBeGreaterThan(runningLoudness(running, 0.1, false))
    })

    it('should keep the propeller and the water silent while the boat lies still', () => {
      expect(runningLoudness('propeller', 0, false)).toBe(0)
      expect(runningLoudness('water', 0, false)).toBe(0)
    })

    it('should play the reactor and the propeller three times as loud in the engine room, and the water the same', () => {
      expect(runningLoudness('reactor', 0.5, true)).toBeCloseTo(3 * runningLoudness('reactor', 0.5, false))
      expect(runningLoudness('propeller', 0.5, true)).toBeCloseTo(3 * runningLoudness('propeller', 0.5, false))
      expect(runningLoudness('water', 0.5, true)).toBe(runningLoudness('water', 0.5, false))
    })
  })

  describe('press', () => {
    it('should play a button going down once unlocked', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.press()

      expect(audioLog.started.length).toBeGreaterThan(0)
    })
  })

  describe('signal', () => {
    it.each([
      'aboard',
      'ready',
      'start',
    ] as const)('should play the lobby\'s %s signal once unlocked', (signal) => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.signal(signal)

      expect(audioLog.started.length).toBeGreaterThan(0)
    })
  })

  describe('hush', () => {
    it('should stop every looping sound and open the muffling, yet keep the context for the sounds after', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()
      sound.breathe(1)
      sound.run(UNDER_WAY)
      sound.work(['oxygen'])
      sound.play({
        kind: 'vented',
        turn: 0.5,
        pressure: 60,
        fullness: 0.6,
      })
      const loops = audioLog.started.length
      const muffle = latestContext().filters[0]
      if (muffle === undefined) {
        throw new Error('No muffling filter')
      }

      sound.hush()
      sound.press()

      expect(audioLog.stopped).toBeGreaterThanOrEqual(loops)
      expect(muffle.frequency.setTargetAtTime).toHaveBeenLastCalledWith(20000, expect.any(Number), expect.any(Number))
      expect(audioLog.closed).toBe(0)
      expect(audioLog.started.length).toBeGreaterThan(loops)
    })
  })

  describe('close', () => {
    it('should shut the audio context down and play nothing after', () => {
      vi.stubGlobal('AudioContext', FakeAudioContext)
      const sound = new SoundBoard()
      sound.unlock()

      sound.close()
      playEverything(sound)

      expect(audioLog.closed).toBe(1)
      expect(audioLog.started).toEqual([])
    })
  })
})
