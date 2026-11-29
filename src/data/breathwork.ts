// Breathwork protocols for the Explore tab — real, functional timers V1.
//
// Each protocol is a list of phases the timer walks through. Round-based
// protocols (CO2 / O2 tables) expand their phase template per round, with the
// round number feeding the phase duration — so the CO2 recovery shrinks and
// the O2 holds grow exactly as the table prescribes.

export type BreathPhaseKind = 'breathe' | 'inhale' | 'hold' | 'exhale' | 'recover'

export interface BreathPhase {
  kind: BreathPhaseKind
  label: string
  seconds: number
}

export interface BreathProtocol {
  id: string
  name: string
  tagline: string
  description: string
  rounds: number
  /** Total minutes, approximate — shown on the protocol cards. */
  minutes: number
  /** Builds the phases of one round; `round` is 1-based. */
  buildRound: (round: number) => BreathPhase[]
  /** Phases every round starts with (outside the counted rounds). */
  warmup?: BreathPhase[]
  cooldown?: BreathPhase[]
}

const breathe = (seconds: number): BreathPhase => ({
  kind: 'breathe',
  label: 'Breathe normally',
  seconds,
})
const inhale = (seconds: number): BreathPhase => ({
  kind: 'inhale',
  label: 'Deep inhale',
  seconds,
})
const exhale = (seconds: number): BreathPhase => ({
  kind: 'exhale',
  label: 'Exhale',
  seconds,
})
const hold = (seconds: number, label: string): BreathPhase => ({ kind: 'hold', label, seconds })
const recover = (seconds: number): BreathPhase => ({
  kind: 'recover',
  label: 'Recover — breathe free',
  seconds,
})

/**
 * CO2 Tolerance Tables: breathe normally, hold on the exhaled air, and the
 * recovery between rounds shrinks by 5s each round — forcing the body to
 * tolerate rising CO2 with less time to reset.
 */
const CO2_TABLES: BreathProtocol = {
  id: 'co2-tables',
  name: 'CO2 Tolerance Tables',
  tagline: 'Hold on empty, recover less each round',
  description:
    'Eight rounds. Breathe normally, exhale, hold the empty lungs, then recover — with 5 fewer seconds of recovery every round. Rising CO2 is what creates the urge to breathe; training tolerance to it delays that urge when a wave holds you down.',
  rounds: 8,
  minutes: 13,
  warmup: [breathe(60)],
  buildRound: (round) => {
    const holdSeconds = 60
    const recovery = Math.max(15, 60 - (round - 1) * 5)
    return [
      inhale(3),
      exhale(2),
      hold(holdSeconds, `Hold — round ${round} of 8`),
      recover(recovery),
    ]
  },
  cooldown: [breathe(45)],
}

/** Box Breathing: 4-4-4-4, ten guided minutes. Navy-standard down-regulation. */
const BOX_BREATHING: BreathProtocol = {
  id: 'box-breathing',
  name: 'Box Breathing',
  tagline: '4-4-4-4 · ten guided minutes',
  description:
    'Ten minutes of equal parts: four in, four hold, four out, four hold. The steady cadence down-regulates the nervous system — use it before a heavy session, before a heat, or at night before a competition day. No breath holds on empty lungs, no tables, just rhythm.',
  rounds: 15,
  minutes: 10,
  warmup: [breathe(30)],
  buildRound: (round) => [
    inhale(4),
    hold(4, `Hold full — box ${round} of 15`),
    exhale(4),
    hold(4, 'Hold empty'),
  ],
  cooldown: [breathe(30)],
}

/**
 * O2 Tables: hold after a full inhale, holds grow by 15s per round, recovery
 * is fixed at two minutes — training maximum breath-hold on FULL lungs.
 */
const O2_TABLES: BreathProtocol = {
  id: 'o2-tables',
  name: 'O2 Tables',
  tagline: 'Hold on full, longer every round',
  description:
    'Eight rounds. Deep inhale, hold at full lungs, then two minutes of free recovery. Each round the hold grows by 15 seconds — the classic table for expanding maximum breath-hold time. Demanding, and always to be done dry, seated, and with someone nearby when you can.',
  rounds: 8,
  minutes: 22,
  warmup: [breathe(60)],
  buildRound: (round) => {
    const holdSeconds = 45 + round * 15
    return [inhale(4), hold(holdSeconds, `Hold — round ${round} of 8`), recover(120)]
  },
  cooldown: [breathe(60)],
}

export const BREATH_PROTOCOLS: BreathProtocol[] = [CO2_TABLES, BOX_BREATHING, O2_TABLES]

export const BREATH_SAFETY_BANNER =
  'Safety first: Never practice breath-holds in or near water. Always train sitting or lying down. Stop immediately if you feel dizzy or lightheaded. Not suitable if pregnant or with cardiovascular conditions.'

export function getBreathProtocol(id: string | undefined): BreathProtocol | undefined {
  return BREATH_PROTOCOLS.find((p) => p.id === id)
}

/** The full phase sequence for a protocol run, expanded per round. */
export function expandProtocolPhases(protocol: BreathProtocol): BreathPhase[] {
  const phases: BreathPhase[] = [...(protocol.warmup ?? [])]
  for (let round = 1; round <= protocol.rounds; round++) phases.push(...protocol.buildRound(round))
  phases.push(...(protocol.cooldown ?? []))
  return phases
}

/** Total duration of a full run, in seconds. */
export function protocolTotalSeconds(protocol: BreathProtocol): number {
  return expandProtocolPhases(protocol).reduce((sum, p) => sum + p.seconds, 0)
}
