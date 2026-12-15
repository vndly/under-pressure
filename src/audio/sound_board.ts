/**
 * The game's sounds, synthesised with the Web Audio API so the prototype needs no audio files.
 */
import {crackle, crunch} from '@/audio/samples'
import {SoundLoop, type LoopParts} from '@/audio/sound_loop'
import type {ToolId} from '@/game/catalog'
import type {HeldAction, MissionEvent} from '@/game/mission'

/** A control's feel under the hand: a switch's notch or a named setting or order, the power valve's ratchet, a wire going in or refused */
export type ControlFeel = 'notch' | 'stop' | 'ratchet' | 'seated' | 'refused' | 'snap'

/** What the boat's running sounds follow, read off the mission on every frame */
export interface BoatMotion {
  reactor: number // the reactor's power, 0 to 1; 0 while it doesn't run
  thrust: number // how hard the propeller turns, 0 to 1, ahead or astern
  speed: number // the boat's speed, 0 to 1 of its top speed
  inEngineRoom: boolean // whether the player stands in the engine room, which the reactor and the propeller fill
}

/** A sound the boat makes for as long as it runs */
export type RunningSound = 'reactor' | 'propeller' | 'water'

/** A signal the crew lobby plays: a crewmate coming aboard, a computer ready to set off, the crew setting off */
export type CrewSignal = 'aboard' | 'ready' | 'start'

/** A held job with a sound of its own for as long as it gets done */
type WorkSound = 'weld' | 'extinguish' | 'extract' | 'oxygen' | 'hydraulics' | 'burn'

/** A ready-made stretch of sound, made the first time it is needed */
type SampleKind = 'crackle' | 'crunch'

/** Wires a loop's sources into the volume control it is given, and says how the loop moves */
type LoopBuilder = (context: AudioContext, volume: GainNode) => Omit<LoopParts, 'volume'>

/** The shape a tone's frequency or loudness follows */
interface Envelope {
  attack: number // seconds to rise to full
  decay: number // seconds to fade from full to silence
}

/** The held jobs with a sound of their own; dumping cargo sounds once per unit, pumping water once per stroke */
const WORK_SOUNDS: readonly WorkSound[] = [
  'weld',
  'extinguish',
  'extract',
  'oxygen',
  'hydraulics',
  'burn',
]

/** The boat's running sounds */
const RUNNING_SOUNDS: readonly RunningSound[] = [
  'reactor',
  'propeller',
  'water',
]

/** Each running sound's loudness at its loudest, out of the engine room: a bed under every other sound */
const RUNNING_VOLUMES: Record<RunningSound, number> = {
  reactor: 0.3,
  propeller: 0.1,
  water: 0.2,
}

/** The lobby's signals: soft blips like a scope's, each signal's pitches in turn, in hertz */
const SIGNAL_BLIPS: Record<CrewSignal, readonly number[]> = {
  aboard: [
    900,
    1350,
  ],
  ready: [1350],
  start: [
    900,
    1200,
    1600,
  ],
}

/** How long each ready-made stretch lasts before it loops, in seconds */
const SAMPLE_SECONDS: Record<SampleKind, number> = {
  crackle: 3,
  crunch: 2,
}

/** A steel plate's overtones, as multiples of its lowest pitch: crowded and out of tune, which is what makes metal clang */
const STEEL_PLATE: readonly number[] = [
  1,
  1.59,
  2.14,
  2.3,
  2.65,
  2.92,
  3.16,
  3.5,
]

/** A hollow steel cylinder's overtones, which a free steel bar shares: wide apart, so it rings almost like a bell */
const STEEL_CYLINDER: readonly number[] = [
  1,
  2.76,
  5.4,
  8.93,
]

/** A glass pane's overtones */
const GLASS_PANE: readonly number[] = [
  1,
  2.32,
  4.25,
  6.63,
]

/** The least time between two of the same feel, in seconds, so a fast drag doesn't turn clicks into a buzz */
const TOUCH_GAPS: Record<ControlFeel, number> = {
  notch: 0.03,
  stop: 0.08,
  ratchet: 0.025,
  seated: 0,
  refused: 0.1,
  snap: 0.05,
}

const VENT_FADE_SECONDS = 0.15 // how quickly the vent's hiss dies away once the valve stops letting steam out
const VENT_VOLUME_PER_RADIAN = 0.35 // how much each radian of venting feeds the hiss; a brisk turn holds it near full
const VENT_MAX_VOLUME = 0.5 // the hiss at its loudest
const VENT_RISE_SECONDS = 0.005 // how long the hiss takes to rise to what a turn feeds it, so the rise never clicks
const DRY_CHIRP_RADIANS = 0.35 // about how far the vent valve turns with no steam left between two chirps of its stem, about 20°
const DRY_CHIRP_SPREAD = 0.25 // how far either way that turn varies, as a share, so the chirps never tick like a clock
const DRY_CHIRPS_AT_ONCE = 4 // the most chirps one turn plays, so a big jump of the wheel doesn't pile them up
const DRY_CHIRP_GAP_SECONDS = 0.02 // the time between the chirps one turn plays
const DRY_SPIN_SECONDS = 0.15 // how quickly the measure of the dry valve's turning speed dies away
const DRY_BRISK_SPIN = 1.2 // radians: what a brisk turn, about 8 radians a second, holds that measure at
const STEEL_ROOM_SECONDS = 0.9 // how long the steel room's echo rings on
const STEEL_ROOM_LEVEL = 0.55 // how loud the steel room's echo is against the sound itself
const ENGINE_ROOM_BOOST = 3 // how much louder the reactor and the propeller sound in the engine room
const STILL_PROPELLER = 0.02 // thrust below which the propeller makes no sound
const RUNNING_FADE_IN_SECONDS = 1.2 // how long a running sound takes to fade in as it starts
const RUNNING_GLIDE_SECONDS = 0.4 // how quickly a running sound's loudness follows its level
const BUMP_HIT_SPEED = 0.6 // m/s: the speed from which a touch of rock is a hit (the balance's collisionMinimumSpeed), where a bump is loudest
const BUMP_GAP_SECONDS = 0.25 // the least time between two bumps, so a scrape along rock doesn't rattle
const BUMP_VOLUME = 0.5 // a bump's loudness at its hardest
const PRESS_VOLUME = 0.6 // a button's loudness going down
const SIGNAL_VOLUME = 0.5 // the lobby's signals' loudness
const MUFFLE_OPEN_HZ = 20000 // the muffling filter's cutoff with air enough: every sound as it is
const MUFFLE_SHUT_HZ = 600 // the muffling filter's cutoff with the air gone: only the low notes get through
const MUFFLE_FLAT_Q_DB = 20 * Math.log10(Math.SQRT1_2) // a low-pass filter's resonance, which Web Audio reads in dB, for an edge with no bump
const MUFFLE_GLIDE_SECONDS = 0.4 // how quickly the muffling follows the air
const BREATH_STEP = 0.01 // the least change in breathlessness the muffling follows, so it isn't told every frame
const HEARTBEAT_SLOWEST_BPM = 60 // the heartbeat's rate as the air first runs short
const HEARTBEAT_FASTEST_BPM = 120 // the heartbeat's rate with the air gone
const HEARTBEAT_QUIETEST = 0.12 // the heartbeat's loudness as the air first runs short
const HEARTBEAT_LOUDEST = 0.5 // the heartbeat's loudness with the air gone

/** The hull's low ringing modes, in hertz, that colour the steel room's echo */
const HULL_MODES: readonly number[] = [
  97,
  143,
  231,
  388,
  611,
  947,
]

/**
 * How loud a running sound plays: the reactor's from a floor as it runs at all, the propeller's and the water's from
 * silence with the boat still; the reactor and the propeller louder in the engine room.
 * @param sound The running sound.
 * @param level What it follows, 0 to 1: the reactor's power, the propeller's thrust or the boat's speed.
 * @param inEngineRoom Whether the player stands in the engine room.
 */
export function runningLoudness(sound: RunningSound, level: number, inEngineRoom: boolean): number {
  const clamped = Math.min(1, Math.max(0, level))
  let shape: number
  switch (sound) {
    case 'reactor':
      shape = clamped > 0 ? 0.4 + 0.6 * clamped : 0
      break
    case 'propeller':
      shape = clamped < STILL_PROPELLER ? 0 : clamped ** 0.7
      break
    case 'water':
      shape = clamped ** 1.2
  }
  const boost = inEngineRoom && sound !== 'water' ? ENGINE_ROOM_BOOST : 1
  return shape * RUNNING_VOLUMES[sound] * boost
}

/**
 * What a running sound follows in the boat's motion.
 * @param motion The boat's motion.
 * @param sound The running sound.
 */
function runningLevel(motion: BoatMotion, sound: RunningSound): number {
  switch (sound) {
    case 'reactor':
      return motion.reactor
    case 'propeller':
      return motion.thrust
    case 'water':
      return motion.speed
  }
}

/**
 * Whether a held job has a sound of its own.
 * @param kind The job.
 */
function isWorkSound(kind: HeldAction['kind']): kind is WorkSound {
  return WORK_SOUNDS.some((sound) => sound === kind)
}

/**
 * Makes a ready-made stretch of sound.
 * @param kind Which stretch.
 * @param length How many samples.
 * @param sampleRate Samples per second.
 */
function makeSample(kind: SampleKind, length: number, sampleRate: number): Float32Array {
  switch (kind) {
    case 'crackle':
      return crackle(length, sampleRate)
    case 'crunch':
      return crunch(length, sampleRate)
  }
}

/**
 * The echo of a narrow steel passage in the pressure hull, as a convolver plays it: a quick, dark tail with the hull's
 * low modes ringing in it, a little apart in each ear.
 * @param context The audio context.
 */
function steelRoomEcho(context: BaseAudioContext): AudioBuffer {
  const rate = context.sampleRate
  const length = Math.round(rate * STEEL_ROOM_SECONDS)
  const buffer = context.createBuffer(2, length, rate)
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel)
    let dark = 0 // the noise, smoothed so the tail sounds dark
    for (let i = 0; i < length; i++) {
      const time = i / rate
      dark += 0.25 * ((Math.random() * 2 - 1) - dark)
      let ringing = 0
      for (const [
        index,
        mode,
      ] of HULL_MODES.entries()) {
        ringing += Math.sin(2 * Math.PI * mode * (1 + 0.003 * channel) * time + index) * Math.exp(-time / (0.12 + 0.04 * index))
      }
      // The first few milliseconds stay silent, so the echo comes just after the sound
      samples[i] = time < 0.004 ? 0 : dark * Math.exp(-time / 0.16) * 0.9 + ringing * 0.05
    }
  }
  return buffer
}

/**
 * A gentle saturator, which rounds a wave off into a rasp the harder it is driven.
 * @param context The audio context.
 * @param amount 0 for clean, up to about 50 for hard.
 */
function shaperNode(context: BaseAudioContext, amount: number): WaveShaperNode {
  const shaper = context.createWaveShaper()
  const curve = new Float32Array(1024)
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1
    curve[i] = ((1 + amount) * x) / (1 + amount * Math.abs(x))
  }
  shaper.curve = curve
  return shaper
}

/**
 * A random factor around 1, so a sound played over and over never repeats exactly.
 * @param spread How far either way it may go, as a share.
 */
function vary(spread: number): number {
  return 1 + (Math.random() * 2 - 1) * spread
}

/**
 * A filter.
 * @param context The audio context.
 * @param type The kind of filter.
 * @param frequency Its corner or centre, in hertz.
 * @param q How sharp it is.
 */
function filterNode(context: BaseAudioContext, type: BiquadFilterType, frequency: number, q = 1): BiquadFilterNode {
  const filter = context.createBiquadFilter()
  filter.type = type
  filter.frequency.value = frequency
  filter.Q.value = q
  return filter
}

/**
 * The muffling filter's cutoff for how breathless the crew is: wide open at 0, closing evenly to the ear (by octaves)
 * down to the low notes at 1.
 * @param strength How breathless the crew is, from 0 to 1.
 */
function muffleCutoff(strength: number): number {
  return MUFFLE_OPEN_HZ * (MUFFLE_SHUT_HZ / MUFFLE_OPEN_HZ) ** strength
}

/**
 * A fixed volume control.
 * @param context The audio context.
 * @param value Its gain.
 */
function gainNode(context: BaseAudioContext, value: number): GainNode {
  const gain = context.createGain()
  gain.gain.value = value
  return gain
}

/**
 * A tone that plays until stopped.
 * @param context The audio context.
 * @param type Its waveform.
 * @param frequency Its pitch, in hertz.
 */
function oscillatorNode(context: BaseAudioContext, type: OscillatorType, frequency: number): OscillatorNode {
  const oscillator = context.createOscillator()
  oscillator.type = type
  oscillator.frequency.value = frequency
  return oscillator
}

/**
 * A stretch of sound played over and over until stopped.
 * @param context The audio context.
 * @param buffer The stretch.
 */
function loopedNode(context: BaseAudioContext, buffer: AudioBuffer): AudioBufferSourceNode {
  const source = context.createBufferSource()
  source.buffer = buffer
  source.loop = true
  return source
}

/**
 * Sways a setting up and down around where it is, as a flutter, a tremble or a mains hum does.
 * @param context The audio context.
 * @param param The setting.
 * @param rate Sways per second.
 * @param depth How far it sways either way, in the setting's own units.
 * @param type The sway's shape.
 */
function wobble(context: BaseAudioContext, param: AudioParam, rate: number, depth: number, type: OscillatorType = 'sine'): OscillatorNode {
  const oscillator = oscillatorNode(context, type, rate)
  oscillator.connect(gainNode(context, depth)).connect(param)
  return oscillator
}

/**
 * The reactor's steam plant running: a deep rumble, the feed pump's slow thrum and steam hissing faintly in the pipes,
 * all rising with the power; the pump runs down as it stops.
 * @param context The audio context.
 * @param volume The loop's volume control.
 * @param noise White noise.
 */
function steamPlantParts(context: AudioContext, volume: GainNode, noise: AudioBuffer): Omit<LoopParts, 'volume'> {
  const rumble = loopedNode(context, noise)
  const rumbleFilter = filterNode(context, 'lowpass', 110, 0.7)
  rumble.connect(rumbleFilter).connect(gainNode(context, 1.4)).connect(volume)
  const pump = oscillatorNode(context, 'sawtooth', 30)
  pump.connect(filterNode(context, 'lowpass', 160, 0.7)).connect(gainNode(context, 0.22)).connect(volume)
  const steam = loopedNode(context, noise)
  const steamLevel = gainNode(context, 0.02)
  steam.connect(filterNode(context, 'highpass', 5000, 0.7)).connect(steamLevel).connect(volume)
  let steeredLevel = -1 // the level last steered to, so a level that barely moved sets nothing
  return {
    sources: [
      rumble,
      pump,
      steam,
      wobble(context, pump.frequency, 0.3, 0.8),
    ],
    release: 1.4,
    steer: (power, at) => {
      if (Math.abs(power - steeredLevel) < 0.01) {
        return
      }
      steeredLevel = power
      rumbleFilter.frequency.setTargetAtTime(90 + 160 * power, at, 0.6)
      pump.frequency.setTargetAtTime(28 + 18 * power, at, 0.6)
      steamLevel.gain.setTargetAtTime(0.01 + 0.05 * power, at, 0.6)
    },
    windDown: (at, seconds) => {
      pump.frequency.setTargetAtTime(12, at, seconds / 2)
    },
  }
}

/**
 * The propeller turning: water churned by its blades, beating faster with the thrust, with a cavitating hiss near full
 * thrust; the beat slows as it stops.
 * @param context The audio context.
 * @param volume The loop's volume control.
 * @param noise White noise.
 */
function propellerParts(context: AudioContext, volume: GainNode, noise: AudioBuffer): Omit<LoopParts, 'volume'> {
  const water = loopedNode(context, noise)
  const waterFilter = filterNode(context, 'lowpass', 300, 0.8)
  const beat = gainNode(context, 0.5)
  water.connect(waterFilter).connect(beat).connect(gainNode(context, 1.4)).connect(volume)
  const blades = oscillatorNode(context, 'sine', 2)
  blades.connect(gainNode(context, 0.45)).connect(beat.gain)
  const cavitation = loopedNode(context, noise)
  const cavitationLevel = gainNode(context, 0)
  cavitation.connect(filterNode(context, 'bandpass', 2600, 0.8)).connect(cavitationLevel).connect(volume)
  let steeredLevel = -1 // the level last steered to, so a level that barely moved sets nothing
  return {
    sources: [
      water,
      blades,
      cavitation,
    ],
    release: 1.2,
    steer: (thrust, at) => {
      if (Math.abs(thrust - steeredLevel) < 0.01) {
        return
      }
      steeredLevel = thrust
      blades.frequency.setTargetAtTime(1.5 + 9 * thrust, at, 0.5)
      waterFilter.frequency.setTargetAtTime(260 + 420 * thrust, at, 0.5)
      cavitationLevel.gain.setTargetAtTime(0.12 * Math.max(0, thrust - 0.6) / 0.4, at, 0.5)
    },
    windDown: (at, seconds) => {
      blades.frequency.setTargetAtTime(0.5, at, seconds / 2)
    },
  }
}

/**
 * Water flowing past the hull: a dark rush, with the hull's low modes ringing faintly in it, both rising with speed.
 * @param context The audio context.
 * @param volume The loop's volume control.
 * @param noise White noise.
 */
function hullFlowParts(context: AudioContext, volume: GainNode, noise: AudioBuffer): Omit<LoopParts, 'volume'> {
  const flow = loopedNode(context, noise)
  const dark = filterNode(context, 'lowpass', 160, 0.6)
  flow.connect(dark).connect(gainNode(context, 0.5)).connect(volume)
  const modes = gainNode(context, 0.4)
  modes.connect(volume)
  for (const mode of HULL_MODES.slice(0, 4)) {
    flow.connect(filterNode(context, 'bandpass', mode, 25)).connect(gainNode(context, 2.2)).connect(modes)
  }
  let steeredLevel = -1 // the level last steered to, so a level that barely moved sets nothing
  return {
    sources: [flow],
    release: 1.5,
    steer: (speed, at) => {
      if (Math.abs(speed - steeredLevel) < 0.01) {
        return
      }
      steeredLevel = speed
      dark.frequency.setTargetAtTime(140 + 400 * speed, at, 0.6)
      modes.gain.setTargetAtTime(0.2 + 0.9 * speed, at, 0.6)
    },
  }
}

/**
 * Plays a sound for each mission event (the walk's footsteps among them), the hull's creak near the depth limit, the
 * alarm klaxon, the held job getting done, the boat's running sounds, the feel of the controls under the hand and,
 * short of air, a heartbeat over every other sound muffled; around the mission, buttons going down and the crew lobby's
 * signals. Nothing plays until `unlock` runs from a user gesture, as browsers require.
 */
export class SoundBoard {
  private context: AudioContext | null = null // created on the first user gesture
  private master: GainNode | null = null // every sound goes through it
  private muffle: BiquadFilterNode | null = null // takes the high notes off every sound but the heartbeat as the air runs short
  private breath = 0 // how breathless the crew is, from 0 to 1, which sets the muffling
  private nextBeatAt = 0 // context time before which the heart won't beat again
  private beating = false // true while the heartbeat is played, which skips the muffling
  private steelRoom: GainNode | null = null // sends a sound to the master both as it is and through the steel room's echo
  private echoing = false // true while a sound being played goes through the steel room
  private noise: AudioBuffer | null = null // a second of white noise, reused by every noisy sound
  private readonly samples = new Map<SampleKind, AudioBuffer>() // the ready-made stretches made so far
  private nextCreakAt = 0 // context time before which the hull won't creak again
  private readonly workLoops = new Map<WorkSound, SoundLoop>() // the sound of each kind of job getting done within earshot
  private readonly runningLoops = new Map<RunningSound, SoundLoop>() // the boat's running sounds that play
  private lastBumpAt = -Infinity // context time the hull last bumped rock
  private ventLoop: SoundLoop | null = null // the vent valve's hiss, while it lasts
  private ventVolume = 0 // the loudness the hiss rose to at ventAt, from which it dies away
  private ventAt = 0 // context time the hiss reached ventVolume
  private dryAngle = 0 // radians the vent valve has turned with no steam left since its stem last chirped
  private nextChirpAngle = DRY_CHIRP_RADIANS // radians of dry turning the next chirp waits for
  private drySpin = 0 // the measure of the dry valve's turning speed at drySpinAt: each turn feeds it, and it dies away
  private drySpinAt = 0 // context time of the last dry turn
  private readonly lastTouches: Partial<Record<ControlFeel, number>> = {} // context time each feel last played

  /**
   * Creates the audio context, or resumes it if the browser started it suspended; call from every click, tap or key press.
   * A phone doesn't count the start of a touch as a gesture, so a context made then stays suspended until a later one.
   */
  unlock(): void {
    if (this.context !== null) {
      if (this.context.state === 'suspended') {
        void this.context.resume()
      }
      return
    }
    if (typeof AudioContext === 'undefined') {
      return
    }
    this.context = new AudioContext()
    this.master = this.context.createGain()
    this.master.gain.value = 0.5
    this.master.connect(this.context.destination)
    this.muffle = filterNode(this.context, 'lowpass', muffleCutoff(this.breath), MUFFLE_FLAT_Q_DB)
    this.muffle.connect(this.master)
    const length = this.context.sampleRate
    this.noise = this.context.createBuffer(1, length, this.context.sampleRate)
    const samples = this.noise.getChannelData(0)
    for (let i = 0; i < length; i++) {
      samples[i] = Math.random() * 2 - 1
    }
    const echo = this.context.createConvolver()
    echo.buffer = steelRoomEcho(this.context)
    echo.connect(gainNode(this.context, STEEL_ROOM_LEVEL)).connect(this.muffle)
    this.steelRoom = this.context.createGain()
    this.steelRoom.connect(this.muffle)
    this.steelRoom.connect(echo)
  }

  /**
   * Shuts the audio context down.
   */
  close(): void {
    void this.context?.close()
    this.context = null
    this.master = null
    this.muffle = null
    this.steelRoom = null
    this.samples.clear()
    this.workLoops.clear()
    this.runningLoops.clear()
    this.ventLoop = null
  }

  /**
   * Stops every sound that plays on, the boat's running sounds, held jobs and the vent's hiss, and opens the muffling,
   * keeping the audio context for the screens after a mission.
   */
  hush(): void {
    this.work([])
    this.run(null)
    this.ventLoop?.stop()
    this.ventLoop = null
    this.breathe(0)
  }

  /**
   * Plays the sound of a mission event.
   * @param event What happened.
   */
  play(event: MissionEvent): void {
    switch (event.kind) {
      case 'ping':
        this.ping()
        return
      case 'collision':
        this.clang(Math.min(1, event.speed / 5))
        return
      case 'bump':
        this.scrape(event.speed)
        return
      case 'mine':
        this.boom()
        return
      case 'burst':
        this.steamBurst()
        return
      case 'disconnected':
        this.fuseBlow()
        return
      case 'leak':
        this.hiss(0.9, 900, 0.35)
        return
      case 'fire':
        this.whoosh()
        return
      case 'sealed':
        this.seamCooling()
        return
      case 'extinguished':
        this.embersOut()
        return
      case 'extracted':
        this.clawClamp()
        return
      case 'burnt':
        this.methaneCatches()
        return
      case 'dumped':
        this.chuteDump()
        return
      case 'pumped':
        this.plungerStroke()
        return
      case 'vented':
        this.vent(event.turn, event.fullness)
        return
      case 'turnedDry':
        this.turnDry(event.turn)
        return
      case 'footstep':
        this.footstep(event.foot)
        return
      case 'arrived':
        this.hatch()
        return
      case 'taken':
        this.glassPanel(false, 0)
        this.clink(event.tool, 0.2)
        return
      case 'returned':
        this.clink(event.tool, 0)
        this.glassPanel(true, 0.22)
        return
      case 'reconnected':
        this.breakerClose()
        return
      case 'ended':
        this.ending(event.outcome.kind === 'docked')
    }
  }

  /**
   * Keeps a sound going for each kind of job getting done within earshot, and stops a kind's sound once it isn't; call
   * on every frame. A kind two crew members do at once plays once.
   * @param kinds The jobs getting done: the player's and those of crewmates in the player's room.
   * @param level How full the hydraulic pump's gauge is, 0 to 1; it strains harder as its pressure climbs.
   */
  work(kinds: readonly HeldAction['kind'][], level = 0): void {
    const sounds = new Set(this.output() === null ? [] : kinds.filter(isWorkSound))
    for (const [
      sound,
      loop,
    ] of this.workLoops) {
      if (!sounds.has(sound)) {
        loop.stop()
        this.workLoops.delete(sound)
      }
    }
    for (const sound of sounds) {
      let loop = this.workLoops.get(sound) ?? null
      if (loop === null) {
        loop = this.startWorkLoop(sound)
        if (loop !== null) {
          this.workLoops.set(sound, loop)
        }
      }
      loop?.steer(level)
    }
  }

  /**
   * Keeps the boat's running sounds going while it runs, each following its level: the reactor's steam plant, the
   * propeller's blades and the water past the hull; call on every frame. A sound with nothing to follow stops, as do
   * all of them while the boat isn't running.
   * @param motion The boat's motion, or null while the mission doesn't run.
   */
  run(motion: BoatMotion | null): void {
    for (const sound of RUNNING_SOUNDS) {
      const level = motion === null ? 0 : runningLevel(motion, sound)
      const loudness = motion === null || this.output() === null ? 0 : runningLoudness(sound, level, motion.inEngineRoom)
      let loop = this.runningLoops.get(sound) ?? null
      if (loudness <= 0) {
        loop?.stop()
        this.runningLoops.delete(sound)
        continue
      }
      if (loop === null || loop.over) {
        loop = this.startRunningLoop(sound, loudness)
        if (loop === null) {
          continue
        }
        this.runningLoops.set(sound, loop)
      }
      loop.steer(level)
      loop.fadeTo(loudness, RUNNING_GLIDE_SECONDS)
    }
  }

  /**
   * A button going down under the finger, on the screens around a mission: a firm bakelite key's thock as it goes
   * down, and its click coming back up.
   */
  press(): void {
    this.crack(2800, 0.2 * PRESS_VOLUME, 0.012, 0, 2)
    this.tone(170, 'sine', 0.13 * PRESS_VOLUME, {
      attack: 0.002,
      decay: 0.05,
    }, 0, 120)
    this.crack(1300, 0.09 * PRESS_VOLUME, 0.018, 0.07, 2)
  }

  /**
   * Plays one of the crew lobby's signals: soft blips like a scope's, rising for a crewmate coming aboard, one for a
   * computer ready, three climbing as the crew sets off.
   * @param signal What happened in the lobby.
   */
  signal(signal: CrewSignal): void {
    const spacing = signal === 'start' ? 0.14 : 0.12
    this.inSteelRoom(() => {
      SIGNAL_BLIPS[signal].forEach((pitch, index) => this.tone(pitch, 'sine', 0.09 * SIGNAL_VOLUME, {
        attack: 0.004,
        decay: 0.12,
      }, index * spacing))
    })
  }

  /**
   * Plays a control's feel under the hand.
   * @param feel What the control did.
   */
  touch(feel: ControlFeel): void {
    const context = this.context
    if (context === null || this.output() === null) {
      return
    }
    const now = context.currentTime
    if (now - (this.lastTouches[feel] ?? -Infinity) < TOUCH_GAPS[feel]) {
      return
    }
    this.lastTouches[feel] = now
    switch (feel) {
      case 'notch':
        // A steel ball snicking into its detent
        this.crack(5200, 0.22, 0.006, 0, 3)
        this.ring(2400, STEEL_CYLINDER.slice(0, 3), 0.025, 0.05)
        this.tone(600, 'sine', 0.04, {
          attack: 0.001,
          decay: 0.015,
        })
        return
      case 'stop':
        // The grip landing on a rubber-padded stop: a heavy, damped clunk
        this.tone(110, 'sine', 0.18, {
          attack: 0.002,
          decay: 0.09,
        }, 0, 80)
        this.noiseBurst(500, 0.4, {
          attack: 0.002,
          decay: 0.05,
        }, 'lowpass', 0.7)
        this.crack(900, 0.15, 0.03, 0, 1)
        return
      case 'ratchet':
        this.crack(3600 * (0.95 + 0.1 * Math.random()), 0.25, 0.008, 0, 4)
        this.crack(1700, 0.12, 0.015, 0.003, 2)
        return
      case 'seated':
        this.crack(3900, 0.3, 0.01, 0, 3)
        this.crack(1900, 0.28, 0.028, 0.016, 2)
        this.tone(2700, 'sine', 0.04, {
          attack: 0.001,
          decay: 0.04,
        }, 0.016)
        return
      case 'refused':
        this.buzz(95, 0.07, 0.2)
        this.crack(5200, 0.12, 0.008)
        this.crack(4300, 0.1, 0.01, 0.05)
        return
      case 'snap':
        // A toggle's spring going over centre: a hard click, the handle landing on its stop, and the bushing's ring
        this.crack(4600, 0.32, 0.006, 0, 3)
        this.crack(2100, 0.26, 0.02, 0.012, 2)
        this.tone(1800, 'sine', 0.035, {
          attack: 0.001,
          decay: 0.05,
        }, 0.012)
    }
  }

  /**
   * Sounds the dive klaxon, two rasping blasts, for a new emergency.
   */
  alarm(): void {
    this.klaxonBlast(0, 0.34)
    this.klaxonBlast(0.46, 0.34)
  }

  /**
   * Lets the hull's frames groan now and then while the boat is near or below its depth limit. Returns true when they
   * groaned, so the screen can shudder with it.
   * @param state How deep the boat is against its limit.
   */
  creak(state: 'safe' | 'near' | 'below'): boolean {
    const context = this.context
    if (context === null || state === 'safe' || context.currentTime < this.nextCreakAt) {
      return false
    }
    this.nextCreakAt = context.currentTime + (state === 'below' ? 1.5 : 4) + Math.random() * 2
    this.frameGroan(state === 'below')
    return true
  }

  /**
   * Muffles every sound but the heartbeat by how breathless the crew is: none above the oxygen's red mark, more the
   * lower it goes. Call every frame; it glides only when the breathlessness has moved enough to hear.
   * @param strength How breathless the crew is, from 0 to 1.
   */
  breathe(strength: number): void {
    const clamped = Math.min(1, Math.max(0, strength))
    // Always follow it to either end, so the muffling opens fully once the air is back
    const atEnd = clamped === 0 || clamped === 1
    if (clamped === this.breath || (!atEnd && Math.abs(clamped - this.breath) < BREATH_STEP)) {
      return
    }
    this.breath = clamped
    if (this.context !== null && this.muffle !== null) {
      this.muffle.frequency.setTargetAtTime(muffleCutoff(clamped), this.context.currentTime, MUFFLE_GLIDE_SECONDS)
    }
  }

  /**
   * Lets the heart thump, louder and faster the more breathless the crew is, unmuffled. Returns true when it beat,
   * so the screen can pulse with it. Call every frame while the mission runs.
   * @param strength How breathless the crew is, from 0 (no heartbeat) to 1.
   */
  heartbeat(strength: number): boolean {
    const context = this.context
    if (context === null || strength <= 0 || context.currentTime < this.nextBeatAt) {
      return false
    }
    const clamped = Math.min(1, strength)
    const beatsPerMinute = HEARTBEAT_SLOWEST_BPM + (HEARTBEAT_FASTEST_BPM - HEARTBEAT_SLOWEST_BPM) * clamped
    this.nextBeatAt = context.currentTime + 60 / beatsPerMinute
    this.lubDub(HEARTBEAT_QUIETEST + (HEARTBEAT_LOUDEST - HEARTBEAT_QUIETEST) * clamped)
    return true
  }

  /**
   * Where sounds go: the muffling filter, the steel room while a sound is played through it, or the master for the
   * heartbeat; null before the context exists.
   */
  private output(): AudioNode | null {
    if (this.beating) {
      return this.master
    }
    return this.echoing ? this.steelRoom : this.muffle
  }

  /**
   * Plays a sound through the steel room's echo as well as straight out, as if heard in a narrow steel passage.
   * @param play Plays the sound.
   */
  private inSteelRoom(play: () => void): void {
    this.echoing = true
    try {
      play()
    } finally {
      this.echoing = false
    }
  }

  /**
   * A ready-made stretch of sound, made the first time it is asked for; null before the context exists.
   * @param kind Which stretch.
   */
  private sample(kind: SampleKind): AudioBuffer | null {
    const context = this.context
    if (context === null) {
      return null
    }
    const made = this.samples.get(kind)
    if (made !== undefined) {
      return made
    }
    const length = Math.round(context.sampleRate * SAMPLE_SECONDS[kind])
    const buffer = context.createBuffer(1, length, context.sampleRate)
    buffer.getChannelData(0).set(makeSample(kind, length, context.sampleRate))
    this.samples.set(kind, buffer)
    return buffer
  }

  /**
   * Builds a loop on a volume control of its own and starts it; null before the context exists.
   * @param build Wires the loop's sources into its volume control.
   * @param volume The loudness to fade in to, 0 to 1.
   * @param fadeIn About how long the fade in takes, in seconds.
   */
  private startLoop(build: LoopBuilder, volume: number, fadeIn: number): SoundLoop | null {
    const context = this.context
    const output = this.output()
    if (context === null || output === null) {
      return null
    }
    const gain = context.createGain()
    const loop = new SoundLoop(context, {
      ...build(context, gain),
      volume: gain,
    }, output)
    loop.start(volume, fadeIn)
    return loop
  }

  /**
   * Starts the sound of a held job.
   * @param sound The job.
   */
  private startWorkLoop(sound: WorkSound): SoundLoop | null {
    switch (sound) {
      case 'weld':
        return this.weldLoop()
      case 'extinguish':
        return this.sprayLoop()
      case 'extract':
        return this.armLoop()
      case 'oxygen':
        return this.oxygenLoop()
      case 'hydraulics':
        return this.hydraulicPumpLoop()
      case 'burn':
        return this.burnerLoop()
    }
  }

  /**
   * Starts one of the boat's running sounds.
   * @param sound The running sound.
   * @param volume The loudness to fade in to.
   */
  private startRunningLoop(sound: RunningSound, volume: number): SoundLoop | null {
    const noise = this.noise
    if (noise === null) {
      return null
    }
    switch (sound) {
      case 'reactor':
        return this.startLoop((context, loopVolume) => steamPlantParts(context, loopVolume, noise), volume, RUNNING_FADE_IN_SECONDS)
      case 'propeller':
        return this.startLoop((context, loopVolume) => propellerParts(context, loopVolume, noise), volume, RUNNING_FADE_IN_SECONDS)
      case 'water':
        return this.startLoop((context, loopVolume) => hullFlowParts(context, loopVolume, noise), volume, RUNNING_FADE_IN_SECONDS)
    }
  }

  /**
   * An arc welder at work: the arc striking, then its crackle and spatter over the buzz of the mains through it.
   */
  private weldLoop(): SoundLoop | null {
    const pops = this.sample('crackle')
    const noise = this.noise
    if (pops === null || noise === null) {
      return null
    }
    const loop = this.startLoop((context, volume) => {
      const crackling = loopedNode(context, pops)
      crackling.connect(filterNode(context, 'highpass', 700, 0.7)).connect(gainNode(context, 0.9)).connect(volume)
      const arc = loopedNode(context, noise)
      const arcBuzz = gainNode(context, 0.5)
      arc.connect(filterNode(context, 'bandpass', 1800, 1.2)).connect(arcBuzz).connect(gainNode(context, 0.35)).connect(volume)
      const hum = oscillatorNode(context, 'square', 100)
      hum.connect(filterNode(context, 'lowpass', 350)).connect(gainNode(context, 0.06)).connect(volume)
      return {
        sources: [
          crackling,
          arc,
          hum,
          wobble(context, arcBuzz.gain, 100, 0.45),
        ],
        release: 0.12,
      }
    }, 0.6, 0.03)
    this.crack(4500, 0.35, 0.03)
    return loop
  }

  /**
   * An extinguisher spraying: the valve and the first rush, then a steady roar of gas that sputters as it goes.
   */
  private sprayLoop(): SoundLoop | null {
    const noise = this.noise
    if (noise === null) {
      return null
    }
    const loop = this.startLoop((context, volume) => {
      const spray = loopedNode(context, noise)
      const flutter = gainNode(context, 1)
      spray.connect(filterNode(context, 'bandpass', 1100, 0.35)).connect(gainNode(context, 0.9)).connect(flutter)
      spray.connect(filterNode(context, 'highpass', 4500, 0.7)).connect(gainNode(context, 0.3)).connect(flutter)
      spray.connect(filterNode(context, 'lowpass', 220)).connect(gainNode(context, 0.7)).connect(volume)
      flutter.connect(volume)
      return {
        sources: [
          spray,
          wobble(context, flutter.gain, 13, 0.1),
          wobble(context, flutter.gain, 0.6, 0.12),
        ],
        release: 0.18,
      }
    }, 0.34, 0.05)
    this.crack(2000, 0.3, 0.025)
    this.hiss(0.35, 2500, 0.45, 'lowpass')
    return loop
  }

  /**
   * The mining arm cutting: a hydraulic ram pressing its grinding head into the rock, the oil's deep drone and its
   * valve's whine rising as it builds up, over a slow crunch of stone, both sinking when it stops.
   */
  private armLoop(): SoundLoop | null {
    const stone = this.sample('crunch')
    if (stone === null) {
      return null
    }
    return this.startLoop((context, volume) => {
      // Building up glides toward full rather than ramping to it by a set time: a ramp still under way would override
      // the wind-down of a quick tap, while a glide hands over to it at once
      const now = context.currentTime
      const drone = oscillatorNode(context, 'sawtooth', 40)
      drone.frequency.setValueAtTime(40, now)
      drone.frequency.setTargetAtTime(68, now, 0.2)
      drone.connect(filterNode(context, 'lowpass', 260, 1.5)).connect(gainNode(context, 0.55)).connect(volume)
      const whine = oscillatorNode(context, 'sine', 300)
      whine.frequency.setValueAtTime(300, now)
      whine.frequency.setTargetAtTime(540, now, 0.25)
      whine.connect(gainNode(context, 0.06)).connect(volume)
      const crunching = loopedNode(context, stone)
      crunching.connect(filterNode(context, 'lowpass', 1800, 0.7)).connect(gainNode(context, 0.9)).connect(volume)
      return {
        sources: [
          drone,
          whine,
          crunching,
          wobble(context, drone.frequency, 0.7, 3),
          wobble(context, whine.frequency, 0.7, 12),
        ],
        release: 0.5,
        windDown: (at, seconds) => {
          drone.frequency.setTargetAtTime(32, at, seconds / 3)
          whine.frequency.setTargetAtTime(220, at, seconds / 3)
        },
      }
    }, 0.2, 0.1)
  }

  /**
   * Methane feeding into the reactor's burner: the feed valve clicking open, gas hissing through it, and the burner's
   * roar over the flames' slow flicker.
   */
  private burnerLoop(): SoundLoop | null {
    const noise = this.noise
    if (noise === null) {
      return null
    }
    const loop = this.startLoop((context, volume) => {
      const gas = loopedNode(context, noise)
      const gasFlutter = gainNode(context, 0.12)
      gas.connect(filterNode(context, 'bandpass', 2600, 0.9)).connect(gasFlutter).connect(volume)
      // The roar's body sits low, with a band in the middle that small speakers still carry
      const flames = loopedNode(context, noise)
      const flicker = gainNode(context, 1)
      flames.connect(filterNode(context, 'lowpass', 240, -3)).connect(gainNode(context, 1.6)).connect(flicker)
      flames.connect(filterNode(context, 'bandpass', 520, 1.4)).connect(gainNode(context, 0.55)).connect(flicker)
      flicker.connect(volume)
      return {
        sources: [
          gas,
          flames,
          wobble(context, flicker.gain, 3.3, 0.18),
          wobble(context, flicker.gain, 0.8, 0.14),
          wobble(context, gasFlutter.gain, 9, 0.02),
        ],
        release: 0.3,
      }
    }, 0.45, 0.2)
    this.crack(3200, 0.18, 0.02)
    return loop
  }

  /**
   * The oxygen generator running: the hum of its cell and a faint hiss of gas.
   */
  private oxygenLoop(): SoundLoop | null {
    const noise = this.noise
    if (noise === null) {
      return null
    }
    return this.startLoop((context, volume) => {
      const hum = gainNode(context, 0.6)
      hum.connect(volume)
      const harmonics = [
        1,
        2,
        3,
      ].map((harmonic) => {
        const oscillator = oscillatorNode(context, 'sine', 100 * harmonic)
        oscillator.connect(gainNode(context, 0.5 / harmonic ** 1.2)).connect(hum)
        return oscillator
      })
      const gas = loopedNode(context, noise)
      gas.connect(filterNode(context, 'highpass', 3500, 0.7)).connect(gainNode(context, 0.06)).connect(volume)
      return {
        sources: [
          ...harmonics,
          gas,
        ],
        release: 0.25,
      }
    }, 0.3, 0.15)
  }

  /**
   * The hydraulic pump running: a rotary vane pump's smooth whine, dropping and straining harder as the pressure
   * builds, over its motor's hum and the swish of the oil through it.
   */
  private hydraulicPumpLoop(): SoundLoop | null {
    const noise = this.noise
    if (noise === null) {
      return null
    }
    return this.startLoop((context, volume) => {
      const now = context.currentTime
      const vanes = oscillatorNode(context, 'sawtooth', 120)
      vanes.frequency.setValueAtTime(120, now)
      vanes.frequency.setTargetAtTime(250, now, 0.12)
      const vaneFilter = filterNode(context, 'bandpass', 750, 3)
      const strain = gainNode(context, 0.2)
      vanes.connect(vaneFilter).connect(strain).connect(volume)
      vanes.connect(filterNode(context, 'lowpass', 300, 0.7)).connect(gainNode(context, 0.18)).connect(volume)
      const hum = oscillatorNode(context, 'triangle', 100)
      hum.connect(gainNode(context, 0.08)).connect(volume)
      const swish = loopedNode(context, noise)
      swish.connect(filterNode(context, 'bandpass', 1200, 2)).connect(gainNode(context, 0.08)).connect(volume)
      let steeredLevel = -1 // the level last steered to, so a level that barely moved sets nothing
      return {
        sources: [
          vanes,
          hum,
          swish,
          wobble(context, vanes.frequency, 5, 1.5),
        ],
        release: 0.4,
        steer: (level, at) => {
          if (Math.abs(level - steeredLevel) < 0.01) {
            return
          }
          steeredLevel = level
          vanes.frequency.setTargetAtTime(250 - 45 * level, at, 0.25)
          vaneFilter.frequency.setTargetAtTime(750 - 130 * level, at, 0.25)
          strain.gain.setTargetAtTime(0.2 + 0.22 * level, at, 0.25)
        },
        windDown: (at, seconds) => {
          vanes.frequency.setTargetAtTime(70, at, seconds / 2)
        },
      }
    }, 0.84, 0.12)
  }

  /**
   * Lets steam out through the vent valve: a hiss that each turn feeds and that dies away within moments once the
   * valve stops, louder and sharper at higher pressure.
   * @param turn The part of the turn that let steam out, in radians.
   * @param fullness The steam pressure left, as a share of the pressure that bursts a pipe; missing from a host on the
   * game's last version, which then counts as none.
   */
  private vent(turn: number, fullness: number): void {
    const context = this.context
    if (context === null || this.output() === null) {
      return
    }
    if (this.ventLoop === null || this.ventLoop.over) {
      this.ventLoop = this.startLoop((loopContext, volume) => this.steamParts(loopContext, volume), 0, 0.01)
      this.ventVolume = 0
    }
    const loop = this.ventLoop
    if (loop === null) {
      return
    }
    // Each turn feeds the hiss, which dies away all the time, during its short rises too: steady turning then holds
    // it at a loudness that follows the turning's speed, however often the turns come. The loudness reckoned here is
    // the one the volume is at, so the volume carries on from it without a jump
    const now = context.currentTime
    const level = Number.isFinite(fullness) ? Math.min(1, fullness) : 0
    const faded = this.ventVolume * Math.exp(-Math.max(0, now - this.ventAt) / VENT_FADE_SECONDS)
    const fed = turn * VENT_VOLUME_PER_RADIAN * (0.35 + 0.65 * level)
    const next = Math.min(VENT_MAX_VOLUME, faded * Math.exp(-VENT_RISE_SECONDS / VENT_FADE_SECONDS) + fed)
    const gain = loop.volume.gain
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(faded, now)
    gain.linearRampToValueAtTime(next, now + VENT_RISE_SECONDS)
    gain.setTargetAtTime(0, now + VENT_RISE_SECONDS, VENT_FADE_SECONDS)
    this.ventVolume = next
    this.ventAt = now + VENT_RISE_SECONDS
    loop.steer(level)
    loop.keepUntil(now + VENT_RISE_SECONDS + VENT_FADE_SECONDS * 8)
  }

  /**
   * The vent's steam: a jet of hiss, a thin edge of air above it and the rumble of the pipe below, fluttering as it
   * escapes; the jet gets sharper as the level (the pressure) rises.
   * @param context The audio context.
   * @param volume The loop's volume control.
   */
  private steamParts(context: AudioContext, volume: GainNode): Omit<LoopParts, 'volume'> {
    const noise = this.noise
    if (noise === null) {
      return {
        sources: [],
        release: 0,
      }
    }
    const steam = loopedNode(context, noise)
    const flutter = gainNode(context, 1)
    const jet = filterNode(context, 'bandpass', 2400, 0.6)
    const edge = filterNode(context, 'highpass', 5000, 0.7)
    steam.connect(jet).connect(flutter)
    steam.connect(edge).connect(gainNode(context, 0.35)).connect(flutter)
    steam.connect(filterNode(context, 'lowpass', 260, 0.9)).connect(gainNode(context, 0.8)).connect(volume)
    flutter.connect(volume)
    return {
      sources: [
        steam,
        wobble(context, flutter.gain, 11, 0.12),
        wobble(context, flutter.gain, 2.3, 0.08),
      ],
      release: 0.08,
      steer: (level, at) => {
        jet.frequency.setTargetAtTime(1600 + 2600 * level, at, 0.05)
        edge.frequency.setTargetAtTime(4000 + 3000 * level, at, 0.05)
      },
    }
  }

  /**
   * Turns the vent valve with no steam left: its dry stem chirps in its thread about every 20° it turns, a little higher
   * and louder the faster it turns.
   * @param turn The part of the turn made with no steam left, in radians; checked, as it may come from another computer.
   */
  private turnDry(turn: number): void {
    const context = this.context
    if (context === null || this.output() === null || !Number.isFinite(turn) || turn <= 0) {
      return
    }
    // Each turn feeds the measure of speed, which dies away over the time between turns: it then follows the turning's
    // speed however often the turns come
    const now = context.currentTime
    const faded = this.drySpin * Math.exp(-Math.max(0, now - this.drySpinAt) / DRY_SPIN_SECONDS)
    this.drySpin = Math.min(DRY_BRISK_SPIN, faded + turn)
    this.drySpinAt = now
    const brisk = this.drySpin / DRY_BRISK_SPIN
    this.dryAngle += turn
    let chirps = 0
    while (this.dryAngle >= this.nextChirpAngle && chirps < DRY_CHIRPS_AT_ONCE) {
      this.dryAngle -= this.nextChirpAngle
      this.nextChirpAngle = DRY_CHIRP_RADIANS * vary(DRY_CHIRP_SPREAD)
      this.chirp(chirps * DRY_CHIRP_GAP_SECONDS, brisk)
      chirps++
    }
    // What a turn too big to chirp all through leaves over is dropped, so the next turn doesn't chirp for it
    if (this.dryAngle >= this.nextChirpAngle) {
      this.dryAngle = 0
    }
  }

  /**
   * One chirp of the vent valve's dry stem in its thread: a short squeak rising in pitch, its overtone and the thread's
   * tick.
   * @param delay Seconds before it starts.
   * @param brisk How brisk the turning is, from 0 to 1.
   */
  private chirp(delay: number, brisk: number): void {
    const pitch = 1250 * vary(0.1) * (1 + 0.25 * brisk)
    this.tone(pitch, 'triangle', 0.07 + 0.05 * brisk, {
      attack: 0.004,
      decay: 0.05,
    }, delay, pitch * 1.3)
    this.tone(pitch * 2.1, 'sine', 0.025, {
      attack: 0.003,
      decay: 0.03,
    }, delay, pitch * 2.6)
    this.crack(4200, 0.06, 0.006, delay, 3)
  }

  /**
   * A breaker closing: the clack of its spring, a spark at the contacts, then the panel's hum swelling back and
   * settling.
   */
  private breakerClose(): void {
    this.crack(3200, 0.25, 0.025, 0, 1.2)
    this.crack(1100, 0.22, 0.06, 0.003, 1)
    this.tone(105, 'sine', 0.28, {
      attack: 0.002,
      decay: 0.14,
    })
    this.crack(6500, 0.09, 0.012, 0.006, 2)
    for (const harmonic of [
      1,
      2,
      3,
    ]) {
      this.tone(100 * harmonic, 'sine', 0.13 / harmonic ** 1.2, {
        attack: 0.25,
        decay: 1.2,
      }, 0.06)
    }
  }

  /**
   * A heavy steel hatch swinging shut behind the player: the thump of the door in its frame, its clang, then the latch.
   */
  private hatch(): void {
    this.tone(62, 'sine', 0.25, {
      attack: 0.003,
      decay: 0.4,
    })
    this.crack(240, 0.25, 0.2, 0, 0.8)
    this.crack(1700, 0.09, 0.1, 0, 0.8)
    this.ring(146, STEEL_PLATE, 0.07, 0.6)
    this.crack(2300, 0.15, 0.03, 0.24)
    this.crack(850, 0.13, 0.06, 0.25)
    this.ring(1250, STEEL_PLATE.slice(0, 4), 0.018, 0.12, 0.24)
  }

  /**
   * A footstep on the walk between rooms: a hobnailed boot on diamond plate in a narrow steel passage, the heel's
   * thump and clack, the plate ringing, then the toe coming down. Each step varies a little, and the right foot lands
   * a touch softer on a slightly higher note of the plate.
   * @param foot The foot landing.
   */
  private footstep(foot: 'left' | 'right'): void {
    const level = vary(0.12) * (foot === 'left' ? 1 : 0.9)
    const plate = 150 * vary(0.04) * (foot === 'left' ? 1 : 1.06)
    const heel = 85 * vary(0.08)
    this.inSteelRoom(() => {
      this.tone(heel, 'sine', 0.28 * level, {
        attack: 0.002,
        decay: 0.07,
      }, 0, heel * 0.7)
      this.noiseBurst(320, 0.25 * level, {
        attack: 0.001,
        decay: 0.05,
      }, 'lowpass', 0.7)
      this.crack(3400 * vary(0.12), 0.11 * level, 0.01, 0, 3)
      this.crack(5200 * vary(0.12), 0.07 * level, 0.006, 0.004, 4)
      this.ring(plate, STEEL_PLATE, 0.04 * level, 0.3)
      this.crack(3000 * vary(0.12), 0.07 * level, 0.008, 0.065 * vary(0.15), 3)
      this.ring(plate * 1.12, STEEL_PLATE.slice(0, 4), 0.016 * level, 0.15, 0.065)
    })
  }

  /**
   * The tool cabinet's glass panel sliding in its runner: a rolling rumble, the pane's ring, and a bump at the end of
   * its travel, harder and ringing again as it shuts.
   * @param shutting True for the panel sliding shut, false for it sliding open.
   * @param delay Seconds before it starts.
   */
  private glassPanel(shutting: boolean, delay: number): void {
    this.noiseBurst(shutting ? 2200 : 1400, 0.3, {
      attack: 0.04,
      decay: 0.2,
    }, 'bandpass', 1.5, delay, shutting ? 1400 : 2200)
    this.ring(2100, GLASS_PANE, 0.025, 0.15, delay + 0.02)
    const end = delay + (shutting ? 0.24 : 0.26)
    this.tone(shutting ? 160 : 200, 'sine', shutting ? 0.18 : 0.12, {
      attack: 0.001,
      decay: 0.05,
    }, end)
    this.crack(shutting ? 1600 : 1200, shutting ? 0.2 : 0.12, 0.02, end)
    if (shutting) {
      this.ring(2100, GLASS_PANE, 0.04, 0.18, end + 0.005)
    }
  }

  /**
   * A tool knocking against its compartment as it comes out or goes in; each tool knocks its own way.
   * @param tool The tool.
   * @param delay Seconds before the knock.
   */
  private clink(tool: ToolId, delay: number): void {
    switch (tool) {
      case 'welder': // the heavy transformer box set down on a rubber mat, its leads rattling
        this.tone(70, 'sine', 0.25, {
          attack: 0.002,
          decay: 0.15,
        }, delay)
        this.noiseBurst(350, 0.6, {
          attack: 0.002,
          decay: 0.08,
        }, 'lowpass', 0.8, delay)
        this.crack(2500, 0.05, 0.015, delay + 0.03)
        this.crack(2300, 0.04, 0.015, delay + 0.06)
        return
      case 'extinguisher': // a full cylinder bumping its shelf, damped by what is inside, a slosh after
        this.tone(180, 'sine', 0.2, {
          attack: 0.002,
          decay: 0.12,
        }, delay)
        this.ring(420, STEEL_CYLINDER, 0.05, 0.25, delay)
        this.noiseBurst(600, 0.35, {
          attack: 0.05,
          decay: 0.25,
        }, 'bandpass', 2, delay + 0.04, 300)
        return
      case 'pump': // the rubber hose slapping the compartment, then the pump's iron foot thudding down
        this.noiseBurst(900, 0.5, {
          attack: 0.001,
          decay: 0.04,
        }, 'bandpass', 0.8, delay)
        this.tone(110, 'sine', 0.22, {
          attack: 0.002,
          decay: 0.12,
        }, delay + 0.05)
        this.crack(500, 0.15, 0.05, delay + 0.05, 1)
    }
  }

  /**
   * Plays one tone.
   * @param frequency Pitch in hertz.
   * @param type Waveform.
   * @param volume Peak loudness, 0 to 1.
   * @param envelope Attack and decay times.
   * @param delay Seconds before it starts.
   * @param glideTo The pitch it glides to over its whole length, if it glides.
   */
  private tone(frequency: number, type: OscillatorType, volume: number, envelope: Envelope, delay = 0, glideTo?: number): void {
    const context = this.context
    const output = this.output()
    if (context === null || output === null) {
      return
    }
    const start = context.currentTime + delay
    const end = start + envelope.attack + envelope.decay
    const oscillator = oscillatorNode(context, type, frequency)
    const gain = context.createGain()
    if (glideTo !== undefined) {
      oscillator.frequency.setValueAtTime(frequency, start)
      oscillator.frequency.exponentialRampToValueAtTime(glideTo, end)
    }
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume, start + envelope.attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, end)
    oscillator.connect(gain).connect(output)
    oscillator.start(start)
    oscillator.stop(end + 0.05)
  }

  /**
   * Plays filtered noise.
   * @param seconds How long it lasts.
   * @param frequency The filter's centre, in hertz.
   * @param volume Peak loudness, 0 to 1.
   * @param filterType The kind of filter shaping the noise.
   */
  private hiss(seconds: number, frequency: number, volume: number, filterType: BiquadFilterType = 'bandpass'): void {
    const context = this.context
    const output = this.output()
    if (context === null || output === null || this.noise === null) {
      return
    }
    const now = context.currentTime
    const source = context.createBufferSource()
    const filter = context.createBiquadFilter()
    const gain = context.createGain()
    source.buffer = this.noise
    source.loop = true
    filter.type = filterType
    filter.frequency.value = frequency
    gain.gain.setValueAtTime(volume, now)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds)
    source.connect(filter).connect(gain).connect(output)
    source.start(now)
    source.stop(now + seconds + 0.05)
  }

  /**
   * Plays filtered noise that rises and falls, its filter gliding if asked: a whoosh, a slosh, a scrape, a fizz.
   * @param frequency The filter's centre or corner at the start, in hertz.
   * @param volume Peak loudness, 0 to 1.
   * @param envelope Attack and decay times.
   * @param filterType The kind of filter shaping the noise.
   * @param q How sharp the filter is.
   * @param delay Seconds before it starts.
   * @param glideTo The filter's frequency by the end, if it glides.
   */
  private noiseBurst(frequency: number, volume: number, envelope: Envelope, filterType: BiquadFilterType, q = 1, delay = 0, glideTo?: number): void {
    const context = this.context
    const output = this.output()
    if (context === null || output === null || this.noise === null) {
      return
    }
    const start = context.currentTime + delay
    const end = start + envelope.attack + envelope.decay
    const source = loopedNode(context, this.noise)
    const filter = filterNode(context, filterType, frequency, q)
    const gain = context.createGain()
    if (glideTo !== undefined) {
      filter.frequency.setValueAtTime(frequency, start)
      filter.frequency.exponentialRampToValueAtTime(glideTo, end)
    }
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume, start + envelope.attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, end)
    source.connect(filter).connect(gain).connect(output)
    source.start(start, Math.random() * 0.9)
    source.stop(end + 0.05)
  }

  /**
   * Plays a stretch of a ready-made sound once, from somewhere in its first half, faded in and out so it never clicks.
   * @param kind Which stretch.
   * @param volume Loudness, 0 to 1.
   * @param delay Seconds before it starts.
   * @param seconds How long it plays.
   * @param filterType The kind of filter shaping it.
   * @param frequency The filter's corner or centre, in hertz.
   */
  private playStretch(kind: SampleKind, volume: number, delay: number, seconds: number, filterType: BiquadFilterType, frequency: number): void {
    const context = this.context
    const output = this.output()
    const buffer = this.sample(kind)
    if (context === null || output === null || buffer === null) {
      return
    }
    const start = context.currentTime + delay
    const end = start + seconds
    const source = loopedNode(context, buffer)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume, start + 0.01)
    gain.gain.setValueAtTime(volume, Math.max(start + 0.01, end - seconds * 0.4))
    gain.gain.exponentialRampToValueAtTime(0.0001, end)
    source.connect(filterNode(context, filterType, frequency)).connect(gain).connect(output)
    source.start(start, Math.random() * buffer.duration * 0.5)
    source.stop(end + 0.02)
  }

  /**
   * A short burst of noise in a narrow band, dying at once: the crack of a click, a latch or a spark. Its loudness
   * makes up for the band's width, so a narrow band sounds as loud as a wide one.
   * @param frequency The band's centre, in hertz.
   * @param volume Loudness, 0 to 1.
   * @param decay Seconds to die away.
   * @param delay Seconds before it starts.
   * @param q How narrow the band is.
   */
  private crack(frequency: number, volume: number, decay: number, delay = 0, q = 1.5): void {
    const context = this.context
    const output = this.output()
    if (context === null || output === null || this.noise === null) {
      return
    }
    const start = context.currentTime + delay
    const source = context.createBufferSource()
    const gain = context.createGain()
    const bandWidth = Math.min(1, frequency / q / (context.sampleRate / 2))
    source.buffer = this.noise
    gain.gain.setValueAtTime(volume * Math.min(8, 1 / Math.sqrt(bandWidth)), start)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + decay)
    source.connect(filterNode(context, 'bandpass', frequency, q)).connect(gain).connect(output)
    source.start(start, Math.random() * 0.9)
    source.stop(start + decay + 0.02)
  }

  /**
   * Struck metal or glass: its overtones, each softer and quicker to die than the one below.
   * @param fundamental The lowest pitch, in hertz.
   * @param ratios Every overtone's pitch, as a multiple of the lowest.
   * @param volume The lowest overtone's loudness, 0 to 1.
   * @param decay Seconds for the lowest overtone to die away.
   * @param delay Seconds before it is struck.
   */
  private ring(fundamental: number, ratios: readonly number[], volume: number, decay: number, delay = 0): void {
    for (const ratio of ratios) {
      this.tone(fundamental * ratio, 'sine', volume * ratio ** -0.8, {
        attack: 0.001,
        decay: decay / Math.sqrt(ratio),
      }, delay)
    }
  }

  /**
   * A dull electric buzz, as a wire touching the wrong terminal makes.
   * @param frequency Its pitch, in hertz.
   * @param volume Loudness, 0 to 1.
   * @param seconds How long it lasts.
   * @param delay Seconds before it starts.
   */
  private buzz(frequency: number, volume: number, seconds: number, delay = 0): void {
    const context = this.context
    const output = this.output()
    if (context === null || output === null) {
      return
    }
    const start = context.currentTime + delay
    const oscillator = oscillatorNode(context, 'square', frequency)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume, start + 0.005)
    gain.gain.setValueAtTime(volume, start + seconds * 0.6)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds)
    oscillator.connect(filterNode(context, 'lowpass', 700)).connect(gain).connect(output)
    oscillator.start(start)
    oscillator.stop(start + seconds + 0.02)
  }

  /**
   * A low sonar ping heard through the steel hull, with its echoes coming back thinner and thinner.
   */
  private ping(): void {
    this.inSteelRoom(() => {
      this.tone(940, 'sine', 0.36, {
        attack: 0.004,
        decay: 1.6,
      })
      this.tone(943, 'sine', 0.12, {
        attack: 0.004,
        decay: 1.2,
      })
    })
    for (const [
      delay,
      volume,
    ] of [
        [
          0.4,
          0.13,
        ],
        [
          0.85,
          0.065,
        ],
        [
          1.35,
          0.03,
        ],
      ] as const) {
      this.tone(936, 'sine', volume, {
        attack: 0.01,
        decay: 0.9,
      }, delay)
    }
  }

  /**
   * One blast of the dive klaxon: a rasping horn that leaps up in pitch, holds, then sags as its air runs out.
   * @param delay Seconds before it sounds.
   * @param seconds How long the blast lasts.
   */
  private klaxonBlast(delay: number, seconds: number): void {
    const context = this.context
    const output = this.output()
    if (context === null || output === null) {
      return
    }
    const start = context.currentTime + delay
    const end = start + seconds
    const horn = oscillatorNode(context, 'sawtooth', 150)
    horn.frequency.setValueAtTime(150, start)
    horn.frequency.exponentialRampToValueAtTime(310, start + 0.09)
    horn.frequency.setValueAtTime(310, end - 0.07)
    horn.frequency.exponentialRampToValueAtTime(250, end)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(0.18, start + 0.02)
    gain.gain.setValueAtTime(0.18, end - 0.05)
    gain.gain.linearRampToValueAtTime(0, end)
    horn.connect(shaperNode(context, 8)).connect(filterNode(context, 'bandpass', 1100, 1.1)).connect(gain).connect(output)
    horn.start(start)
    horn.stop(end + 0.02)
  }

  /**
   * The hull's frames groaning in one long stretch: a low rasp through a resonance that closes as it sags, trembling,
   * with the steel rubbing on itself under it; longer and louder below the depth limit.
   * @param below True below the depth limit.
   */
  private frameGroan(below: boolean): void {
    const context = this.context
    const output = this.output()
    if (context === null || output === null) {
      return
    }
    const start = context.currentTime
    const length = below ? 1.9 : 1.5
    const base = (below ? 52 : 64) + Math.random() * 18
    const peak = below ? 0.42 : 0.24
    const groan = oscillatorNode(context, 'sawtooth', base)
    const resonance = filterNode(context, 'lowpass', 320, 6)
    const envelope = gainNode(context, 0)
    groan.frequency.setValueAtTime(base, start)
    groan.frequency.linearRampToValueAtTime(base * 0.68, start + length)
    resonance.frequency.setValueAtTime(330, start)
    resonance.frequency.exponentialRampToValueAtTime(170, start + length)
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(peak, start + 0.45)
    envelope.gain.linearRampToValueAtTime(peak * 0.7, start + length * 0.65)
    envelope.gain.linearRampToValueAtTime(0, start + length)
    const tremble = wobble(context, groan.frequency, 5.5, below ? 2.5 : 1.5)
    groan.connect(resonance).connect(envelope).connect(output)
    groan.start(start)
    tremble.start(start)
    groan.stop(start + length + 0.05)
    tremble.stop(start + length + 0.05)
    this.noiseBurst(420, below ? 0.5 : 0.3, {
      attack: 0.4,
      decay: length - 0.4,
    }, 'bandpass', 4, 0, 240)
  }

  /**
   * One heartbeat: a low double thump, the second softer, past the muffling as it is heard from inside.
   * @param volume The first thump's loudness, 0 to 1.
   */
  private lubDub(volume: number): void {
    this.beating = true
    try {
      this.tone(55, 'triangle', volume, {
        attack: 0.008,
        decay: 0.13,
      }, 0, 38)
      this.tone(64, 'triangle', volume * 0.65, {
        attack: 0.008,
        decay: 0.11,
      }, 0.19, 44)
    } finally {
      this.beating = false
    }
  }

  /**
   * A heavy clang of the hull against rock, ringing through the whole boat.
   * @param strength 0 to 1.
   */
  private clang(strength: number): void {
    this.inSteelRoom(() => {
      this.tone(48, 'sine', 0.65 * strength, {
        attack: 0.004,
        decay: 0.6,
      })
      this.crack(420, 0.3 * strength, 0.12, 0, 1)
      this.ring(86, STEEL_PLATE, 0.08 * strength, 1.4)
    })
  }

  /**
   * A steam pipe banging open, and a high jet of steam screaming out of it as the pressure falls.
   */
  private steamBurst(): void {
    this.crack(600, 0.35, 0.09, 0, 1)
    this.tone(60, 'sine', 0.5, {
      attack: 0.003,
      decay: 0.3,
    })
    this.noiseBurst(3600, 0.5, {
      attack: 0.01,
      decay: 1.8,
    }, 'bandpass', 1.6, 0.02, 2400)
    this.tone(2900, 'sine', 0.04, {
      attack: 0.02,
      decay: 1.4,
    }, 0.03, 2550)
  }

  /**
   * A breaker's fuse blowing: a pop, a fizz and a tinkle of its glass.
   */
  private fuseBlow(): void {
    this.noiseBurst(1500, 0.45, {
      attack: 0.001,
      decay: 0.06,
    }, 'lowpass')
    this.noiseBurst(5000, 0.15, {
      attack: 0.005,
      decay: 0.35,
    }, 'highpass', 0.7)
    this.ring(3100, GLASS_PANE, 0.01125, 0.1, 0.02)
  }

  /**
   * A leak sealed: the welding arc snapping off, then the seam ticking as it cools.
   */
  private seamCooling(): void {
    this.crack(5000, 0.3, 0.01)
    for (const delay of [
      0.15,
      0.4,
      0.75,
    ]) {
      this.crack(2500 + Math.random() * 1000, 0.16, 0.012, delay, 3)
    }
    this.ring(2100, STEEL_PLATE.slice(0, 3), 0.04, 0.15, 0.55)
  }

  /**
   * A fire put out: a last puff of gas, then the smoke and embers hissing out.
   */
  private embersOut(): void {
    this.noiseBurst(1200, 0.3, {
      attack: 0.002,
      decay: 0.15,
    }, 'bandpass', 0.7)
    this.noiseBurst(3000, 0.08, {
      attack: 0.05,
      decay: 0.9,
    }, 'highpass', 0.7, 0.08, 6000)
    this.playStretch('crackle', 0.06, 0.1, 0.7, 'highpass', 2500)
  }

  /**
   * A deposit freed: the arm's claw clamping shut on it, its hydraulics sighing.
   */
  private clawClamp(): void {
    this.noiseBurst(2000, 0.12, {
      attack: 0.02,
      decay: 0.35,
    }, 'bandpass', 1.5, 0, 800)
    this.crack(1400, 0.25, 0.04, 0.25, 1.2)
    this.tone(120, 'sine', 0.22, {
      attack: 0.002,
      decay: 0.14,
    }, 0.25)
    this.ring(520, STEEL_PLATE.slice(0, 4), 0.03, 0.2, 0.25)
  }

  /**
   * A unit of methane ice catching in the burner: a whoomph of flame rushing up from a low thump, then dying back.
   */
  private methaneCatches(): void {
    this.noiseBurst(180, 0.4, {
      attack: 0.03,
      decay: 0.45,
    }, 'lowpass', -3, 0, 1200)
    this.noiseBurst(450, 0.36, {
      attack: 0.06,
      decay: 0.4,
    }, 'bandpass', 1.2, 0.02, 1100)
    this.tone(110, 'triangle', 0.25, {
      attack: 0.01,
      decay: 0.3,
    }, 0, 60)
  }

  /**
   * One unit of cargo let out of the hold: the chute's hatch unlatching and clanking open against its stop, then the
   * load rumbling down the chute and sliding out into the sea.
   */
  private chuteDump(): void {
    this.crack(2600, 0.15, 0.015)
    this.tone(95, 'sine', 0.22, {
      attack: 0.002,
      decay: 0.12,
    }, 0.03)
    this.crack(600, 0.2, 0.05, 0.03, 1)
    this.ring(190, STEEL_PLATE, 0.045, 0.3, 0.03)
    this.noiseBurst(420, 0.3, {
      attack: 0.12,
      decay: 0.55,
    }, 'lowpass', 0.8, 0.08, 160)
    this.noiseBurst(1100, 0.07, {
      attack: 0.06,
      decay: 0.45,
    }, 'bandpass', 1.2, 0.1, 500)
  }

  /**
   * One stroke of the carried pump: its leather plunger squelching, the water sloshing through, the valve clacking
   * shut.
   */
  private plungerStroke(): void {
    this.noiseBurst(900, 0.105, {
      attack: 0.02,
      decay: 0.15,
    }, 'bandpass', 4, 0, 400)
    this.noiseBurst(700, 0.14, {
      attack: 0.12,
      decay: 0.45,
    }, 'lowpass', 1, 0.18)
    this.crack(1500, 0.07, 0.02, 0.45)
  }

  /**
   * The hull bumping rock too softly to do harm: a low knock through the boat, then the hull grating along stone,
   * longer the harder the bump. Bumps closer together than a moment play once.
   * @param speed The bump's speed, in m/s.
   */
  private scrape(speed: number): void {
    const context = this.context
    if (context === null || context.currentTime - this.lastBumpAt < BUMP_GAP_SECONDS) {
      return
    }
    this.lastBumpAt = context.currentTime
    const strength = Math.min(1, speed / BUMP_HIT_SPEED)
    const level = BUMP_VOLUME * (0.35 + 0.65 * strength)
    this.inSteelRoom(() => {
      this.tone(55, 'sine', 0.3 * level, {
        attack: 0.006,
        decay: 0.3,
      }, 0, 42)
      this.noiseBurst(900, 0.22 * level, {
        attack: 0.05,
        decay: 0.3 + 0.4 * strength,
      }, 'bandpass', 2, 0.03, 320)
      this.playStretch('crunch', 0.3 * level, 0.04, 0.35 + 0.45 * strength, 'bandpass', 1100)
    })
  }

  /**
   * A mine going off against the hull.
   */
  private boom(): void {
    this.hiss(2.2, 320, 1, 'lowpass')
    this.tone(38, 'sine', 1, {
      attack: 0.01,
      decay: 1.8,
    })
  }

  /**
   * A fire catching.
   */
  private whoosh(): void {
    this.hiss(1.2, 600, 0.45, 'lowpass')
  }

  /**
   * A short tune for the end of a mission.
   * @param docked True for arriving, false for a lost boat.
   */
  private ending(docked: boolean): void {
    const notes = docked
      ? [
        523,
        659,
        784,
      ]
      : [
        220,
        185,
        147,
      ]
    notes.forEach((frequency, index) => this.tone(frequency, docked ? 'triangle' : 'sawtooth', 0.25, {
      attack: 0.01,
      decay: 0.6,
    }, index * 0.22))
  }
}
