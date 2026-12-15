import {describe, it, expect} from 'vitest'
import {MAX_CREW, resolveBalance, type Balance} from '@/game/balance'
import {Helm, type HelmDrive} from '@/game/helm'
import {MissionMap} from '@/game/mission_map'
import {SubmarineBody} from '@/game/submarine_body'

const STEP = 1 / 30

// 100 m cells of open water, deep enough for every test
const map = new MissionMap({
  name: 'Deep water',
  cellSize: 100,
  rows: [
    'A...B',
    '.....',
    '.....',
    '.....',
    '.....',
  ],
  zones: [],
})

const FULL_DRIVE: HelmDrive = {
  leverRate: 1,
  canBlow: true,
}

/** A helm and the boat it steers, with everything aboard but the tanks' water fixed */
interface Boat {
  helm: Helm
  body: SubmarineBody
  balance: Balance
  dry: number // tonnes aboard besides the tanks' water
  displacement: number // tonnes of water the hull displaces
}

/**
 * A neutral boat, stopped at 212 m on Stop and Level.
 * @param crewSize The crew's size.
 */
function boat(crewSize = 1): Boat {
  const balance = resolveBalance(crewSize)
  const dry = 110
  return {
    helm: new Helm(balance.ballastStartFill),
    body: new SubmarineBody({
      x: 150,
      y: 212,
    }),
    balance: balance,
    dry: dry,
    displacement: dry + balance.ballastStartFill * balance.ballastCapacity,
  }
}

/**
 * Runs the helm and the boat for a while, returning the tonnes the tanks moved and the hardest they were blown.
 * @param subject The boat.
 * @param seconds How long.
 * @param extra Tonnes taken aboard, by the time since the run started.
 * @param drive What the hydraulics and the power allow.
 */
function run(subject: Boat, seconds: number, extra: (time: number) => number = () => 0, drive = FULL_DRIVE): {moved: number,
  blowShare: number} {
  let moved = 0
  let blowShare = 0
  for (let time = 0; time < seconds; time += STEP) {
    const mass = subject.dry + extra(time) + subject.helm.actualBallast * subject.balance.ballastCapacity
    const step = subject.helm.step(STEP, subject.balance, {
      depth: subject.body.depth,
      velocityY: subject.body.velocityY,
      mass: mass,
      displacement: subject.displacement,
    }, drive)
    moved += step.tonnesMoved
    blowShare = Math.max(blowShare, step.blowShare)
    const after = subject.dry + extra(time) + subject.helm.actualBallast * subject.balance.ballastCapacity
    subject.body.step(STEP, subject.helm.actualThrust, after, subject.displacement, map, subject.balance)
  }
  return {
    moved: moved,
    blowShare: blowShare,
  }
}

/**
 * Dives from 212 m and throws Level once the boat is as deep as a depth, returning where it comes to rest.
 * @param subject The boat.
 * @param throwAt The depth Level is thrown at.
 */
function diveAndLevel(subject: Boat, throwAt: number): number {
  subject.helm.setBallast('dive')
  for (let time = 0; time < 120 && subject.body.depth < throwAt; time += STEP) {
    run(subject, STEP)
  }
  subject.helm.setBallast('level')
  run(subject, 30)
  return subject.body.depth
}

describe('Helm', () => {
  it('should start on Stop and Level, the tanks at their fill', () => {
    const helm = new Helm(0.7)

    expect(helm.thrustNotch).toBe('stop')
    expect(helm.ballastOrder).toBe('level')
    expect(helm.actualBallast).toBe(0.7)
  })

  describe('thrustFor', () => {
    it('should ask half thrust astern and ahead, and all of it at either Full', () => {
      const helm = new Helm(0.7)
      const balance = resolveBalance(1)
      const thrusts = ([
        'fullAstern',
        'astern',
        'stop',
        'ahead',
        'full',
      ] as const).map((notch) => {
        helm.setThrust(notch)
        return helm.thrustFor(balance)
      })

      expect(thrusts).toEqual([
        -1,
        -balance.halfThrust,
        0,
        balance.halfThrust,
        1,
      ])
    })
  })

  describe('step', () => {
    it('should move the thrust towards its notch at the lever speed, slower with low pressure', () => {
      const subject = boat()
      subject.helm.setThrust('full')

      run(subject, 1)
      expect(subject.helm.actualThrust).toBeCloseTo(subject.balance.leverSpeed, 1)

      run(subject, 1, () => 0, {
        leverRate: 0.5,
        canBlow: true,
      })
      expect(subject.helm.actualThrust).toBeCloseTo(subject.balance.leverSpeed * 1.5, 1)
    })

    it('should dive and climb at the dive rate, at every crew size', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const subject = boat(crewSize)
        subject.helm.setBallast('dive')
        run(subject, 25)
        expect(subject.body.velocityY).toBeCloseTo(subject.balance.diveRate, 1)

        subject.helm.setBallast('rise')
        run(subject, 25)
        expect(subject.body.velocityY).toBeCloseTo(-subject.balance.diveRate, 1)
      }
    })

    it('should dive and climb faster at either Full, at every crew size', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const subject = boat(crewSize)
        subject.helm.setBallast('fullDive')
        run(subject, 25)
        expect(subject.balance.fullDiveRate).toBeGreaterThan(subject.balance.diveRate)
        expect(subject.body.velocityY).toBeCloseTo(subject.balance.fullDiveRate, 1)

        subject.helm.setBallast('fullRise')
        run(subject, 25)
        expect(subject.body.velocityY).toBeCloseTo(-subject.balance.fullDiveRate, 1)
      }
    })

    it('should coast about 5 m past the depth Level was thrown at, and hold where the boat comes to rest, at every crew size', () => {
      for (let crewSize = 1; crewSize <= MAX_CREW; crewSize++) {
        const subject = boat(crewSize)

        const rest = diveAndLevel(subject, 245)

        expect(rest - 245).toBeGreaterThan(3.5)
        expect(rest - 245).toBeLessThan(6)
        expect(subject.helm.heldDepth).toBeCloseTo(rest, 0)
        expect(Math.abs(subject.body.velocityY)).toBeLessThan(0.02)
      }
    })

    it('should hold the depth on Level as ore comes aboard, water floods in and fuel burns', () => {
      const loads: ((time: number) => number)[] = [
        (time) => time > 2 ? 10 : 0,
        (time) => Math.min(40, Math.max(0, time - 2)) * 1.2,
        (time) => -0.02 * time,
      ]
      for (const load of loads) {
        const subject = boat()
        let deepest = 0
        for (let time = 0; time < 60; time += 1) {
          run(subject, 1, (since) => load(time + since))
          deepest = Math.max(deepest, Math.abs(subject.body.depth - 212))
        }

        expect(deepest).toBeLessThan(1)
        expect(subject.body.depth).toBeCloseTo(212, 0)
      }
    })

    it('should let a new order go of the held depth, and keep it when the same order comes again', () => {
      const subject = boat()
      run(subject, 1)
      expect(subject.helm.heldDepth).toBe(212)

      subject.helm.setBallast('level')
      expect(subject.helm.heldDepth).toBe(212)

      subject.helm.setBallast('dive')
      expect(subject.helm.heldDepth).toBeNull()
    })

    it('should let the boat sink once the tanks are empty and still can\'t make up for the weight', () => {
      const subject = boat()

      run(subject, 30, () => 100)

      expect(subject.helm.actualBallast).toBe(0)
      expect(subject.body.depth).toBeGreaterThan(230)
    })

    it('should flood the tanks but not blow them without power, letting a heavier boat sink', () => {
      const subject = boat()
      const noPower = {
        leverRate: 1,
        canBlow: false,
      }

      run(subject, 5, () => -10, noPower)
      expect(subject.helm.actualBallast).toBeGreaterThan(subject.balance.ballastStartFill)

      const flooded = subject.helm.actualBallast
      const blown = run(subject, 20, () => 10, noPower)
      expect(subject.helm.actualBallast).toBe(flooded)
      expect(blown.moved).toBe(0)
      expect(subject.body.depth).toBeGreaterThan(220)
    })

    it('should move no water with no hydraulic pressure, letting a heavier boat sink', () => {
      const subject = boat()
      const frozen = {
        leverRate: 0,
        canBlow: true,
      }

      const moved = run(subject, 10, () => 10, frozen)

      expect(moved.moved).toBe(0)
      expect(subject.body.depth).toBeGreaterThan(214)
    })

    it('should report the water moved and blow at most at full speed', () => {
      const subject = boat()
      subject.helm.setBallast('rise')

      const result = run(subject, 3)

      expect(result.moved).toBeGreaterThan(10)
      expect(result.blowShare).toBeGreaterThan(0)
      expect(result.blowShare).toBeLessThanOrEqual(1)
    })
  })
})
