// Onboarding profile: the pre-paywall quiz answers (goal, injuries, level,
// equipment, days/week, notify-before-charge, trial acceptance).
//
// Persisted in localStorage (`swellfit:onboarding`) as the fast local copy and
// mirrored to the Supabase Auth user's metadata (`user_metadata.onboarding`) —
// the same mechanism coach-cloud.ts / rep-cloud.ts use. The mirror only
// happens at sign-up (there is no user before it), so one fire-and-forget
// write is all the sync this data needs.
//
// The quiz answers DRIVE the real plan:
//  - daysPerWeek → how many weekly slots are active (week advances at 3/3 for
//    a 3-day week — see storage.ts recordWorkoutHistory);
//  - injuryJoints → CoachSettings.joints (the weekly-plan builder's filter);
//  - level → the initial CoachLevel;
//  - equipment → the CoachSettings equipment budget.
// Everything the builder reads comes from the existing pipeline — no parallel
// plan mock.

import { supabase } from '@/lib/supabase/client'
import {
  loadCoachState,
  loadSettings,
  saveCoachState,
  saveSettings,
  saveWeeklyGoal,
} from '@/lib/storage'
import type { CoachSettings, DayId, EquipmentOption, JointOption } from '@/data/player-types'
import { WEEKLY_SLOT_ORDER } from '@/data/player-types'

const KEY_ONBOARDING = 'swellfit:onboarding'

/** Jobs to Be Done, one per option of the first quiz question. */
export type GoalOption = 'surf_trip' | 'paddle_fitness' | 'injury_proof' | 'surf_more'
/** Current surfing/training level. */
export type LevelOption = 'beginner' | 'intermediate' | 'advanced'

export interface OnboardingProfile {
  goal: GoalOption
  /** Multi-select injury history: the joints to protect. 'none' clears it. */
  injuryJoints: JointOption[]
  level: LevelOption
  /** Multi-select equipment budget. */
  equipment: EquipmentOption[]
  /** 2–6 sessions per week (slider). */
  daysPerWeek: number
  /** Paywall toggle: warn 2 days before the charge. Default ON. */
  notifyBeforeCharge: boolean
  /** The paywall's primary CTA was used ("Start 7-day free trial"). */
  acceptedTrial: boolean
  /** ISO timestamp of the last save — orders local vs cloud copy. */
  savedAt?: string
}

export const GOAL_LABELS: Record<GoalOption, string> = {
  surf_trip: 'Get ready for a surf trip',
  paddle_fitness: 'Build paddle fitness',
  injury_proof: 'Injury-proof my body',
  surf_more: 'Surf more, fatigue less',
}

export const LEVEL_LABELS: Record<LevelOption, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
}

export const EQUIPMENT_LABELS: Record<EquipmentOption, string> = {
  bodyweight: 'Bodyweight',
  bands: 'Resistance band',
  kettlebell: 'Dumbbells',
  gym: 'Pull-up bar',
}

export const DEFAULT_ONBOARDING: OnboardingProfile = {
  goal: 'surf_trip',
  injuryJoints: [],
  level: 'beginner',
  equipment: ['bodyweight', 'bands'],
  daysPerWeek: 4,
  notifyBeforeCharge: true,
  acceptedTrial: false,
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const GOALS: GoalOption[] = ['surf_trip', 'paddle_fitness', 'injury_proof', 'surf_more']
const LEVELS: LevelOption[] = ['beginner', 'intermediate', 'advanced']
const EQUIPMENT: EquipmentOption[] = ['bodyweight', 'bands', 'kettlebell', 'gym']
const JOINTS: JointOption[] = ['shoulders', 'lowerBack', 'knees']

/** Shape guard for a profile read back from localStorage or the cloud. */
export function coerceOnboardingProfile(raw: unknown): OnboardingProfile | null {
  if (!isRecord(raw)) return null
  const { goal, injuryJoints, level, equipment, daysPerWeek, notifyBeforeCharge, acceptedTrial } =
    raw
  if (!GOALS.includes(goal as GoalOption)) return null
  if (!LEVELS.includes(level as LevelOption)) return null
  if (!Array.isArray(injuryJoints) || !injuryJoints.every((j) => JOINTS.includes(j as JointOption)))
    return null
  if (!Array.isArray(equipment) || equipment.length === 0) return null
  if (!equipment.every((e) => EQUIPMENT.includes(e as EquipmentOption))) return null
  if (typeof daysPerWeek !== 'number' || !Number.isInteger(daysPerWeek)) return null
  if (daysPerWeek < 2 || daysPerWeek > 6) return null
  return {
    goal: goal as GoalOption,
    injuryJoints: injuryJoints as JointOption[],
    level: level as LevelOption,
    equipment: equipment as EquipmentOption[],
    daysPerWeek,
    notifyBeforeCharge: notifyBeforeCharge === true,
    acceptedTrial: acceptedTrial === true,
    ...(typeof raw.savedAt === 'string' ? { savedAt: raw.savedAt } : {}),
  }
}

export function loadOnboardingProfile(): OnboardingProfile | null {
  try {
    const raw = localStorage.getItem(KEY_ONBOARDING)
    if (!raw) return null
    return coerceOnboardingProfile(JSON.parse(raw))
  } catch {
    return null
  }
}

export function saveOnboardingProfile(profile: OnboardingProfile): void {
  const stamped: OnboardingProfile = { ...profile, savedAt: new Date().toISOString() }
  try {
    localStorage.setItem(KEY_ONBOARDING, JSON.stringify(stamped))
  } catch {
    /* storage unavailable — the profile just doesn't persist locally */
  }
  // Mirror to the account's metadata. Silent no-op when nobody is signed in
  // (the whole funnel runs before registration); after sign-up it syncs.
  void persistOnboardingToCloud(stamped)
}

/** True when a cloud copy is newer than the local one — for sign-in restore. */
export function applyCloudOnboarding(raw: unknown): boolean {
  const cloud = coerceOnboardingProfile(raw)
  if (!cloud) return false
  try {
    const localRaw = localStorage.getItem(KEY_ONBOARDING)
    if (localRaw) {
      const local = coerceOnboardingProfile(JSON.parse(localRaw))
      if (local && (local.savedAt ?? '') > (cloud.savedAt ?? '')) return false
    }
    localStorage.setItem(KEY_ONBOARDING, JSON.stringify(cloud))
    return true
  } catch {
    return false
  }
}

async function persistOnboardingToCloud(profile: OnboardingProfile): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession()
    if (!data.session) return
    const { error } = await supabase.auth.updateUser({ data: { onboarding: profile } })
    if (error) console.error('[SwellFit] onboarding cloud save failed:', error.message)
  } catch (err) {
    console.error('[SwellFit] onboarding cloud save threw:', err)
  }
}

// ── Funnel eligibility ───────────────────────────────────────────────────────

/**
 * Does this device/user already have a training life in SwellFit? Existing
 * users skip the whole funnel straight to the Coach. Detection, in order:
 *  - a local coach state (this device has trained before), or
 *  - an onboarding profile already completed (funnel finished here), or
 *  - a signed-in account whose metadata carries a coachState or onboarding.
 * The async half (history lookup) is resolved separately by the gate with a
 * `hasWorkoutHistory` check — this keeps the synchronous part cheap.
 */
export function hasLocalTrainingState(): boolean {
  try {
    if (localStorage.getItem('swellfit:coach-state') !== null) return true
    if (localStorage.getItem(KEY_ONBOARDING) !== null) return true
  } catch {
    /* no localStorage — treat as new */
  }
  return false
}

/** Map the quiz level to the Coach's 1–5 scale (level → initial CoachLevel). */
export function coachLevelForLevel(level: LevelOption): 1 | 2 | 3 {
  switch (level) {
    case 'beginner':
      return 1
    case 'intermediate':
      return 2
    case 'advanced':
      return 3
  }
}

// ── Plan generation from the quiz answers ────────────────────────────────────

/**
 * The weekly archetypes the plan activates, in order, for `days` sessions per
 * week. Days beyond the four archetypes repeat S1.. (the templates cycle).
 * This is the single source the slot bar, the week-advance rule and the
 * session builder all read — one answer, one plan, everywhere.
 */
export function activeSlotIds(days: number): DayId[] {
  const safe = Math.max(2, Math.min(4, Math.round(days)))
  return WEEKLY_SLOT_ORDER.slice(0, safe)
}

/**
 * One-time seed: fold the finished quiz into the app's live state so the
 * funnel's promise becomes the Coach's behavior. Called when the user taps
 * "Start First Workout" (PlanPreview) — the profile itself was already saved.
 *  - activeDays  → the weekly streak goal (header pill n/goal);
 *  - injuryJoints → CoachSettings.joints (the builder's exercise filter);
 *  - level       → the initial CoachLevel (1/2/3);
 *  - equipment   → the highest tier the user owns (the builder's budget).
 */
export function applyOnboardingToApp(profile: OnboardingProfile): void {
  // Weekly goal: the streak pill counts toward the plan's own number.
  saveWeeklyGoal(activeSlotIds(profile.daysPerWeek).length)

  // Settings: joints from the injury answer, equipment = best tier available.
  const equipmentRank: Record<EquipmentOption, number> = {
    bodyweight: 0,
    bands: 1,
    kettlebell: 2,
    gym: 3,
  }
  const best = [...profile.equipment].sort((a, b) => equipmentRank[b] - equipmentRank[a])[0]
  const settings: CoachSettings = {
    time: loadSettings().time,
    equipment: best,
    joints: profile.injuryJoints,
  }
  saveSettings(settings)

  // Initial coach level from the quiz — only when the coach state is fresh
  // (an existing training life is never retuned by a re-run funnel).
  const state = loadCoachState()
  if (state.currentWeekNumber === 1 && state.lastCompleted === null) {
    saveCoachState({ ...state, coachLevel: coachLevelForLevel(profile.level) })
  }
}

/**
 * Has this user been through the whole funnel INCLUDING the paywall? A saved
 * profile alone is not enough — the funnel's final state lives here too.
 */
export function hasCompletedFunnel(): boolean {
  const profile = loadOnboardingProfile()
  return !!profile && profile.acceptedTrial
}
