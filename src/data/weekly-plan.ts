// The weekly-cycle engine ("Coach de Verdade", Part 1).
//
// Four session archetypes (S1..S4), each with a complementary surf focus, are
// built into a CoachSession here — never in sessions.ts, whose flat-day /
// surf-day builder stays untouched (Stage 1 behavior is locked).
//
// Rules from the plan:
//  - Each session is structured in 3 blocks: Warmup / Main Conditioning /
//    Decompression (SESSION_BLOCKS in player-types).
//  - Difficulty scales per CoachLevel: Level 2 is the base, Level 1 trims
//    dose and lengthens rest, Level 3 adds dose and trims rest (LEVEL_LOAD).
//  - The adaptive build reads the CoachState: the load factor from the last
//    check-in feel (Too Easy → up, Brutal → down) and pre-selects joint
//    protection exercises when the joint check flagged shoulder / lower back
//    / knees. Surf Day routines (pre/post) never consume a weekly slot.
//  - "AI" never appears anywhere in the UI — this is the "Coach".

import { getCatalogueExercise } from './sessions'
import { loadBestRecentReps } from '@/lib/storage'
import type {
  CoachLevel,
  CoachSession,
  CoachSettings,
  DayId,
  FeelOption,
  JointOption,
  PhaseName,
  PlayerExercise,
  SessionSlotId,
  SurfSubMode,
} from './player-types'
import {
  LEVEL_LOAD,
  MAX_LOAD_FACTOR,
  MIN_LOAD_FACTOR,
  SESSION_BLOCKS,
  SURF_SUBMODE_LABELS,
  WEEKLY_SLOT_ORDER,
} from './player-types'
import type { CoachState } from '@/lib/storage'
import { activeSlotIds, loadOnboardingProfile } from '@/lib/onboarding'

// ── Template definition ──────────────────────────────────────────────────────

/**
 * One template slot: a list of exercise ids in preference order. The builder
 * walks the list and picks the first catalogue entry that fits the current
 * equipment budget, joint-protection flags and (within a block) isn't already
 * chosen. An empty pick just drops the slot — templates stay resilient when
 * a bodyweight-only user rules out every kettlebell option in one slot.
 */
type TemplateSlot = string[]

interface TemplateDay {
  /** One complementary surf focus per archetype. */
  focus: string
  description: string
  /** Full (time: 'full') slot plan per phase. */
  full: Record<PhaseName, TemplateSlot[]>
  /** Express (time: 'express') keeps warmup + a trimmed main + decompression. */
  express: Record<PhaseName, TemplateSlot[]>
}

export const WEEKLY_TEMPLATES: Record<DayId, TemplateDay> = {
  S1: {
    focus: 'Paddle Endurance',
    description: 'Long paddle-output work: lats, mid-back and stroke-path endurance.',
    full: {
      warmup: [['cat-cow-flow'], ['thoracic-open-books'], ['band-dislocates']],
      main: [
        ['banded-paddle-pulls', 'prone-swimmers'],
        ['trx-rows', 'banded-paddle-pulls'],
        ['prone-swimmers', 'prone-ytw'],
        ['side-plank-hip-dips', 'hollow-body-holds'],
      ],
      decompression: [['child-pose-with-reach'], ['thread-the-needle-hold']],
    },
    express: {
      warmup: [['cat-cow-flow']],
      main: [
        ['banded-paddle-pulls', 'prone-swimmers'],
        ['trx-rows', 'banded-paddle-pulls'],
      ],
      decompression: [],
    },
  },
  S2: {
    focus: 'Cuff Prehab & Pop-Up',
    description: 'Rotator-cuff prehab plus pop-up speed, in one shoulder-smart session.',
    full: {
      warmup: [['band-dislocates'], ['thoracic-open-books'], ['wall-angels']],
      main: [
        ['banded-external-rotations', 'side-lying-external-rotation'],
        ['scapular-push-ups', 'wall-slides'],
        ['explosive-surf-pop-ups', 'slow-tempo-pop-ups'],
        ['glute-bridge-march', 'glute-bridge'],
      ],
      decompression: [['thread-the-needle-hold'], ['reverse-tabletop-hold']],
    },
    express: {
      warmup: [['band-dislocates']],
      main: [
        ['banded-external-rotations', 'side-lying-external-rotation'],
        ['explosive-surf-pop-ups', 'slow-tempo-pop-ups'],
      ],
      decompression: [],
    },
  },
  S3: {
    focus: 'Back & Hips',
    description: 'Posterior chain and hip mobility for the bottom turn and low-back care.',
    full: {
      warmup: [['world-greatest-stretch'], ['cat-cow-flow'], ['hip-flexor-release']],
      main: [
        ['kettlebell-swings', 'glute-bridge'],
        ['bird-dog-rows', 'bird-dog'],
        ['cossack-squats', 'lateral-bounds'],
        ['hollow-body-holds', 'dead-bug-extensions'],
        ['side-plank-hip-dips', 'dead-bug'],
      ],
      decompression: [['pigeon-pose-hold'], ['supine-spine-twist'], ['legs-up-the-wall']],
    },
    express: {
      warmup: [['world-greatest-stretch']],
      main: [
        ['kettlebell-swings', 'glute-bridge'],
        ['bird-dog-rows', 'bird-dog'],
      ],
      decompression: [],
    },
  },
  S4: {
    focus: 'Full-Body Capacity',
    description: 'Everything at once: paddle, pop-up, legs and core under fatigue.',
    full: {
      warmup: [['world-greatest-stretch'], ['band-dislocates'], ['thoracic-open-books']],
      main: [
        ['explosive-surf-pop-ups', 'slow-tempo-pop-ups'],
        ['kettlebell-swings', 'glute-bridge'],
        ['banded-paddle-pulls', 'prone-swimmers'],
        ['cossack-squats', 'lateral-bounds'],
        ['bird-dog-rows', 'side-plank-hip-dips'],
      ],
      decompression: [['child-pose-with-reach'], ['pigeon-pose-hold'], ['legs-up-the-wall']],
    },
    express: {
      warmup: [['world-greatest-stretch']],
      main: [
        ['explosive-surf-pop-ups', 'slow-tempo-pop-ups'],
        ['kettlebell-swings', 'glute-bridge'],
      ],
      decompression: [],
    },
  },
}

// ── Surf Day routines (never consume a weekly slot) ──────────────────────────

const SURF_TEMPLATES: Record<SurfSubMode, TemplateDay> = {
  pre: {
    focus: 'Pre-Surf Activation',
    description: 'Wake the shoulders, spine and hips before you paddle out.',
    full: {
      warmup: [['cat-cow-flow'], ['band-dislocates'], ['world-greatest-stretch']],
      main: [
        ['banded-external-rotations', 'side-lying-external-rotation'],
        ['scapular-push-ups', 'wall-angels'],
        ['explosive-surf-pop-ups', 'slow-tempo-pop-ups'],
      ],
      decompression: [['thread-the-needle-hold'], ['supine-spine-twist']],
    },
    express: {
      warmup: [['band-dislocates']],
      main: [
        ['banded-external-rotations', 'side-lying-external-rotation'],
        ['explosive-surf-pop-ups', 'slow-tempo-pop-ups'],
      ],
      decompression: [],
    },
  },
  post: {
    focus: 'Post-Surf Decompression',
    description: 'Undo the paddle hunch and the short hip-flexor stance after the session.',
    full: {
      warmup: [['cat-cow-flow'], ['thoracic-open-books']],
      main: [
        ['child-pose-with-reach'],
        ['hip-flexor-release'],
        ['pigeon-pose-hold'],
        ['thread-the-needle-hold'],
      ],
      decompression: [['legs-up-the-wall'], ['supine-spine-twist']],
    },
    express: {
      warmup: [['cat-cow-flow']],
      main: [['child-pose-with-reach'], ['hip-flexor-release']],
      decompression: [],
    },
  },
}

// ── Joint protection mapping ─────────────────────────────────────────────────

/** Exercises a flagged joint rules out, wherever they appear in a slot. */
const JOINT_FLAGS: Record<JointOption, (e: PlayerExercise) => boolean> = {
  shoulders: (e) => !!e.stress.shoulders,
  lowerBack: (e) => !!e.stress.lowerBack,
  knees: (e) => e.id === 'kettlebell-swings' || e.id === 'lateral-bounds',
}

// ── Level scaling ────────────────────────────────────────────────────────────

/** Round to a sane rep/duration count, always ≥ 1. */
function scaleDose(value: number, factor: number): number {
  return Math.max(1, Math.round(value * factor))
}

/** Apply a load factor to ONE exercise and rewrite its dose label. */
function scaleExercise(ex: PlayerExercise, factor: number): PlayerExercise {
  const scaled: PlayerExercise = { ...ex }
  if (ex.type === 'reps' && ex.reps) {
    scaled.reps = scaleDose(ex.reps, factor)
    scaled.dose = `${scaled.sets} × ${scaled.reps}${ex.perSide ? ' per side' : ''}`
  } else if (ex.type === 'time' && ex.durationSeconds) {
    scaled.durationSeconds = scaleDose(ex.durationSeconds, factor)
    scaled.dose = `${scaled.sets} × ${scaled.durationSeconds}s`
  }
  return scaled
}

/**
 * Apply the level's dose/rest multipliers — and, from Level 4 on, the extra
 * SETS on the Main Conditioning block (visible in the dose label: "4 × 12"
 * instead of "3 × 12"). `isMain` gates the set progression so warmup and
 * decompression keep their base sets.
 */
function applyLevel(ex: PlayerExercise, level: CoachLevel, isMain: boolean): PlayerExercise {
  const { dose, rest, extraMainSets } = LEVEL_LOAD[level]
  const extraSets = isMain ? extraMainSets : 0
  const scaled: PlayerExercise = {
    ...ex,
    sets: ex.sets + extraSets,
    restSeconds: Math.max(5, Math.round(ex.restSeconds * rest)),
  }
  if (scaled.type === 'reps' && scaled.reps) {
    scaled.reps = scaleDose(scaled.reps, dose)
    scaled.dose = `${scaled.sets} × ${scaled.reps}${ex.perSide ? ' per side' : ''}`
  } else if (scaled.type === 'time' && scaled.durationSeconds) {
    scaled.durationSeconds = scaleDose(scaled.durationSeconds, dose)
    scaled.dose = `${scaled.sets} × ${scaled.durationSeconds}s`
  }
  return scaled
}

// ── Adaptive load factor ─────────────────────────────────────────────────────

/**
 * The feel the last recorded check-in produced, derived from checkInTimes —
 * CoachState has no `lastFeel` column, and this stays the single source of
 * truth (the newest dated entry wins; ties prefer the harsher feel).
 */
function lastFeelOf(state: CoachState): FeelOption | null {
  const { checkInTimes } = state
  const dated = (Object.keys(checkInTimes) as FeelOption[])
    .filter((feel) => !!checkInTimes[feel])
    .sort((a, b) => (checkInTimes[b] ?? '').localeCompare(checkInTimes[a] ?? ''))
  return dated[0] ?? null
}

/** Session-level load factor from CoachState: feel moves it, clamped. */
function stateLoadFactor(state: CoachState | null): number {
  if (!state) return 1
  const feel = lastFeelOf(state)
  switch (feel) {
    case 'too_easy':
      return Math.min(MAX_LOAD_FACTOR, 1 + 0.1)
    case 'brutal':
      return Math.max(MIN_LOAD_FACTOR, 1 - 0.15)
    default:
      return 1
  }
}

// ── The builder ──────────────────────────────────────────────────────────────

export interface BuildWeeklySessionArgs {
  slotId: SessionSlotId
  settings: CoachSettings
  /** Live coach state — the adaptive half of the builder. */
  state: CoachState | null
}

/**
 * Build today's session:
 *  - weekly archetype (S1..S4) or a Surf Day routine (pre/post);
 *  - exercises chosen slot-by-slot from the catalogue, respecting equipment
 *    budget, joint protection (persistent flags from CoachState merged with
 *    the adapt-sheet's manual picks) and no duplicates within a block;
 *  - dose scaled by the coach level (once); the check-in feel factor
 *    modulates ONLY the Main Conditioning block.
 */
export function buildWeeklySession({
  slotId,
  settings,
  state,
}: BuildWeeklySessionArgs): CoachSession {
  const level: CoachLevel = state?.coachLevel ?? 2
  const template =
    slotId === 'SURF_PRE' || slotId === 'SURF_POST'
      ? SURF_TEMPLATES[slotId === 'SURF_PRE' ? 'pre' : 'post']
      : WEEKLY_TEMPLATES[slotId]

  // Effective joint flags: persistent care (from check-ins) + manual picks.
  const joints = new Set(settings.joints)
  if (state?.persistentJointCare.shoulders) joints.add('shoulders')
  if (state?.persistentJointCare.lowerBack) joints.add('lowerBack')
  if (state?.persistentJointCare.knees) joints.add('knees')

  const plan = settings.time === 'express' ? template.express : template.full
  // The level's dose multiplier is applied ONCE, inside applyLevel (which also
  // rewrites the dose label). The check-in feel factor is a separate, small
  // modulation — stacking it on the level's dose here double-multiplied the
  // load (one "Too Easy" inflated reps ~45% instead of ~10%).
  const feelFactor = stateLoadFactor(state)

  const exercises: PlayerExercise[] = []
  const chosenIds = new Set<string>()

  for (const block of SESSION_BLOCKS) {
    const slots = plan[block.phase] ?? []
    for (const slot of slots) {
      const pick = slot
        .map((id) => getCatalogueExercise(id))
        .map((e) => (e ? applyLevel(e, level, block.phase === 'main') : null))
        .find(
          (e): e is PlayerExercise =>
            !!e &&
            !chosenIds.has(e.id) &&
            e.rank <= EQUIPMENT_RANK(settings.equipment) &&
            ![...joints].some((j) => JOINT_FLAGS[j](e)),
        )
      if (pick) {
        chosenIds.add(pick.id)
        // The level's dose is already in `pick` via applyLevel; the check-in
        // feel factor modulates ONLY Main Conditioning — warmup and
        // decompression keep the base level dose.
        const scaled =
          block.phase === 'main' && feelFactor !== 1 ? scaleExercise(pick, feelFactor) : pick
        exercises.push({
          ...scaled,
          phase: block.phase,
          // Rep logging stays Main-Conditioning-only, per the Coach rule.
          canLogReps: block.phase === 'main',
        })
      }
    }
  }

  // Real progression: for Main-Block 'reps' exercises, set the target ABOVE
  // the user's best recent log (loadBestRecentReps reads the history RepLogSheet
  // wrote) — best + 1, at least. No history keeps the current target.
  const bestReps = loadBestRecentReps()
  for (const ex of exercises) {
    if (ex.phase !== 'main' || ex.type !== 'reps' || !ex.reps) continue
    const best = bestReps[ex.id]
    if (!best) continue
    const target = best.reps + 1
    if (target > ex.reps) {
      ex.reps = target
      ex.dose = `${ex.sets} × ${ex.reps}${ex.perSide ? ' per side' : ''}`
    }
  }

  const label =
    slotId === 'SURF_PRE' || slotId === 'SURF_POST'
      ? SURF_SUBMODE_LABELS[slotId === 'SURF_PRE' ? 'pre' : 'post']
      : `${slotId} · ${template.focus}`

  const focusTags = [...joints].length ? [template.focus, 'Joint Care'] : [template.focus]
  const adapted = state ? lastFeelOf(state) !== null : false
  const description = adapted
    ? `${template.description} Adapted from your last check-in.`
    : template.description

  return {
    title: label,
    description,
    durationMin: settings.time === 'express' ? 10 : 25,
    equipmentTag: EQUIPMENT_TAG(settings.equipment),
    focusTags,
    exercises,
    dayId: slotId === 'SURF_PRE' || slotId === 'SURF_POST' ? undefined : slotId,
  }
}

// Helper so the builder can import EQUIPMENT_RANK without a circular import
// (sessions.ts re-exports player-types, not weekly-plan).
function EQUIPMENT_RANK(equipment: CoachSettings['equipment']): number {
  switch (equipment) {
    case 'bodyweight':
      return 0
    case 'bands':
      return 1
    case 'kettlebell':
      return 2
    case 'gym':
      return 3
  }
}

function EQUIPMENT_TAG(equipment: CoachSettings['equipment']): string {
  switch (equipment) {
    case 'bodyweight':
      return 'Bodyweight Only'
    case 'bands':
      return 'Bodyweight + Bands'
    case 'kettlebell':
      return 'Bodyweight + Kettlebell / TRX'
    case 'gym':
      return 'Full Gym'
  }
}

/**
 * Which slot should the Coach show today?
 * The week does NOT reset on Mondays: focus counts carry over until the
 * ACTIVE archetypes (from the onboarding days-per-week choice — S1..S3 for a
 * 3-day week) have each been hit, then the cycle restarts at S1. Surf Day
 * routines never consume a slot.
 */
export function pickTodaySlot(state: CoachState | null): DayId {
  const counts = state?.weeklyFocusCounts ?? { S1: 0, S2: 0, S3: 0, S4: 0 }
  const active = activeSlotIds(loadOnboardingProfile()?.daysPerWeek ?? 4)
  const fewest = Math.min(...active.map((d) => counts[d] ?? 0))
  // Some archetype is behind: fill the least-hit one, in S1..Sn order when tied.
  return active.find((d) => (counts[d] ?? 0) === fewest) ?? 'S1'
}

/** Pick a Surf Day routine for today: pre before the session, post after. */
export function pickSurfSubMode(): SurfSubMode {
  const hour = new Date().getHours()
  return hour < 12 ? 'pre' : 'post'
}
