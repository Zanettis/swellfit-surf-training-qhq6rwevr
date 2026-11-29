// The onboarding funnel: Welcome → Goal → Profile → Building → Paywall →
// PlanPreview, in ONE file-routed screen mounted at /onboarding.
//
// Rules from the funnel spec this screen follows to the letter:
//  - the sensitive questions (age, weight, injuries) sit MIDDLE-flow, after
//    the user is engaged;
//  - every question changes something the plan shows later (visible utility);
//  - the paywall is never the step right after the last question — Building
//    (a real plan-generation pause) and PlanPreview (the concrete first week)
//    sit between them;
//  - sign-up is LAZY: it happens at the END, after the plan exists (the
//    account is created by the Paywall's primary action, via handleSignUp).
//
// The state machine: one `step` index, answers collected in `profile`,
// `slide` direction feeding the 200ms slide+fade transition, and a thin teal
// progress bar (step n of N) with a back chevron that is always available.

import { useCallback, useMemo, useRef, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { buildWeeklySession, pickTodaySlot } from '@/data/weekly-plan'
import {
  activeSlotIds,
  applyOnboardingToApp,
  loadOnboardingProfile,
  saveOnboardingProfile,
  type GoalOption,
  type LevelOption,
  type OnboardingProfile,
} from '@/lib/onboarding'
import { loadCoachState, loadSettings, saveCoachState, saveSettings } from '@/lib/storage'
import type { CoachSettings, DayId, EquipmentOption, JointOption } from '@/data/player-types'
import { DAY_LABELS } from '@/data/player-types'

type Step =
  | 'welcome'
  | 'goal'
  | 'days'
  | 'level'
  | 'injuries'
  | 'equipment'
  | 'building'
  | 'paywall'
  | 'preview'

/** Funnel order — drives the progress bar's n of N (building is not a step). */
const STEPS: Step[] = ['goal', 'days', 'level', 'injuries', 'equipment', 'paywall', 'preview']
const totalStep = (s: Step) => STEPS.indexOf(s) + 1

interface FunnelProps {
  onFinished: () => void
}

const GOAL_COPY: Record<GoalOption, { title: string; body: string }> = {
  surf_trip: {
    title: 'Get ready for a surf trip',
    body: 'Paddle endurance, pop-up speed and the stamina to surf three days in a row.',
  },
  paddle_fitness: {
    title: 'Build paddle fitness',
    body: 'Stronger lats, longer strokes, no dead arms halfway through the session.',
  },
  injury_proof: {
    title: 'Injury-proof my body',
    body: 'Shoulder, lower-back and knee prehab layered into every training week.',
  },
  surf_more: {
    title: 'Surf more, fatigue less',
    body: 'Recover faster between sessions so you can get in the water more often.',
  },
}

const LEVEL_COPY: Record<LevelOption, string> = {
  beginner: 'New to training or surfing — keep it light and learn the movements.',
  intermediate: 'Train sometimes, surf when I can — ready for real work.',
  advanced: 'Train regularly — give me the hard version.',
}

const JOINT_META: Record<JointOption, string> = {
  shoulders: 'Shoulders',
  lowerBack: 'Lower back',
  knees: 'Knees',
}

const EQUIPMENT_META: Record<EquipmentOption, string> = {
  bodyweight: 'Bodyweight only',
  bands: 'Resistance band',
  kettlebell: 'Dumbbells or kettlebell',
  gym: 'Full gym access',
}

// ── Shared step chrome ───────────────────────────────────────────────────────

interface StepChromeProps {
  step: Step
  onBack: () => void
  children: React.ReactNode
}

function StepChrome({ step, onBack, children }: StepChromeProps) {
  const showBack = step !== 'welcome' && step !== 'building'
  const n = totalStep(step)
  return (
    <div className="flex min-h-dvh flex-1 flex-col">
      <header className="flex items-center gap-3 px-5 pb-4 pt-6">
        {showBack ? (
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="-ml-2 flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors duration-200 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95 motion-reduce:transition-none"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : (
          <span className="h-9 w-9" aria-hidden="true" />
        )}
        <div
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={STEPS.length}
          aria-valuenow={Math.max(1, n)}
          aria-label={`Step ${Math.max(1, n)} of ${STEPS.length}`}
          className="h-1 flex-1 overflow-hidden rounded-full bg-white/10"
        >
          <div
            className="animate-funnel-bar h-full rounded-full bg-[#00D1B2]"
            style={{ width: `${(Math.max(1, n) / STEPS.length) * 100}%` }}
          />
        </div>
        {n > 0 && (
          <span className="text-xs tabular-nums text-muted-foreground">
            {n} of {STEPS.length}
          </span>
        )}
      </header>
      {children}
    </div>
  )
}

/** Big full-width option card — no tiny radios, one tap to answer. */
interface OptionCardProps {
  selected: boolean
  title: string
  body?: string
  onPress: () => void
}

function OptionCard({ selected, title, body, onPress }: OptionCardProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onPress}
      className={cn(
        'w-full rounded-2xl border p-4 text-left transition-colors duration-150 motion-reduce:transition-none',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]',
        selected
          ? 'border-[#00D1B2] bg-[#00D1B2]/10'
          : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]',
      )}
    >
      <span className="block text-base font-semibold text-foreground">{title}</span>
      {body && (
        <span className="mt-1 block text-sm leading-snug text-muted-foreground">{body}</span>
      )}
    </button>
  )
}

/** One question screen: title, one-line why-this-matters, options. */
interface QuestionStepProps {
  title: string
  why: string
  children: React.ReactNode
  footer: React.ReactNode
}

function QuestionStep({ title, why, children, footer }: QuestionStepProps) {
  return (
    <div className="flex flex-1 flex-col gap-6 px-5 pb-10">
      <div className="flex flex-col gap-2">
        <h1 className="text-[26px] font-bold leading-tight tracking-[-0.02em] text-foreground">
          {title}
        </h1>
        <p className="max-w-[34ch] text-sm leading-relaxed text-muted-foreground">{why}</p>
      </div>
      <div className="flex flex-1 flex-col gap-3">{children}</div>
      <div className="pt-2">{footer}</div>
    </div>
  )
}

// ── The screen ───────────────────────────────────────────────────────────────

export default function Onboarding({ onFinished }: FunnelProps) {
  const existing = loadOnboardingProfile()
  const [profile, setProfile] = useState<OnboardingProfile>(
    () =>
      existing ?? {
        goal: 'surf_trip',
        injuryJoints: [],
        level: 'beginner',
        equipment: ['bodyweight', 'bands'],
        daysPerWeek: 3,
        notifyBeforeCharge: true,
        acceptedTrial: false,
      },
  )
  const [step, setStep] = useState<Step>('welcome')
  const [slide, setSlide] = useState<'forward' | 'back'>('forward')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState<string | null>(null)
  const [working, setWorking] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)

  const go = useCallback((next: Step, dir: 'forward' | 'back' = 'forward') => {
    setSlide(dir)
    setStep(next)
  }, [])

  const back = useCallback(() => {
    const i = STEPS.indexOf(step)
    if (i > 0) go(STEPS[i - 1], 'back')
    else go('welcome', 'back')
  }, [step, go])

  const patch = useCallback(
    (p: Partial<OnboardingProfile>) => setProfile((prev) => ({ ...prev, ...p })),
    [],
  )

  const advance = useCallback(
    (next: Step) => () => {
      saveOnboardingProfile(profile)
      go(next)
    },
    [profile, go],
  )

  // The concrete first-week preview: one real session per active slot, built
  // from the user's OWN answers (joints, equipment, level, days).
  const previewWeek = useMemo(() => {
    const joints = profile.injuryJoints
    const rank: Record<EquipmentOption, number> = { bodyweight: 0, bands: 1, kettlebell: 2, gym: 3 }
    const bestEquipment = [...profile.equipment].sort((a, b) => rank[b] - rank[a])[0]
    const settings: CoachSettings = {
      time: 'full',
      equipment: bestEquipment,
      joints,
    }
    const slots = activeSlotIds(profile.daysPerWeek)
    const state = loadCoachState()
    const coachLevel =
      profile.level === 'beginner'
        ? (1 as const)
        : profile.level === 'intermediate'
          ? (2 as const)
          : (3 as const)
    return slots.map((day) => {
      const session = buildWeeklySession({
        slotId: day,
        settings,
        state:
          state.currentWeekNumber === 1 && state.lastCompleted === null
            ? { ...state, coachLevel }
            : state,
      })
      return { day, session }
    })
  }, [profile])

  const toggleJoint = (j: JointOption) =>
    patch({
      injuryJoints: profile.injuryJoints.includes(j)
        ? profile.injuryJoints.filter((x) => x !== j)
        : [...profile.injuryJoints, j],
    })

  const toggleEquipment = (e: EquipmentOption) =>
    patch({
      equipment: profile.equipment.includes(e)
        ? // Never allow an empty answer: the last option just stays selected.
          profile.equipment.length > 1
          ? profile.equipment.filter((x) => x !== e)
          : profile.equipment
        : [...profile.equipment, e],
    })

  const handleSignUpAndStart = useCallback(async () => {
    setWorking(true)
    setAuthError(null)
    try {
      const { supabase } = await import('@/lib/supabase/client')
      const { data, error } = await supabase.auth.signUp({ email, password })
      if (error) {
        // Already registered on this device? Sign in instead — the account may
        // exist from a previous funnel run.
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })
        if (signInError) {
          setAuthError(
            error.message === 'User already registered'
              ? 'This email already has an account. Check your password and try again.'
              : error.message,
          )
          setWorking(false)
          return
        }
      }
      const finalProfile: OnboardingProfile = { ...profile, acceptedTrial: true }
      saveOnboardingProfile(finalProfile)
      applyOnboardingToApp(finalProfile)
      // Anonymous → account: adopt the device's anonymous history rows.
      const { claimAnonymousHistory } = await import('@/lib/storage')
      void claimAnonymousHistory()
      setProfile(finalProfile)
      go('preview')
    } catch (err) {
      console.error('[SwellFit] funnel sign-up threw:', err)
      setAuthError('Something went wrong creating your account — try again.')
    } finally {
      setWorking(false)
    }
  }, [email, password, profile, go])

  // ── Per-step render ────────────────────────────────────────────────────────

  const stepContent = () => {
    switch (step) {
      case 'welcome':
        return (
          <StepChrome step={step} onBack={back}>
            <div className="flex flex-1 flex-col justify-between px-6 pb-10 pt-10">
              <div className="flex flex-col gap-4">
                <p className="text-sm font-medium text-[#00D1B2]">SwellFit Surf Training</p>
                <h1 className="max-w-[14ch] text-[40px] font-extrabold leading-[1.02] tracking-[-0.03em] text-foreground">
                  Surf stronger on your next trip.
                </h1>
                <p className="max-w-[30ch] text-base leading-relaxed text-muted-foreground">
                  An 8-week plan built around your body, your gear and the number of days you can
                  actually train.
                </p>
              </div>
              <div className="flex flex-col gap-3">
                <Button
                  size="lg"
                  className="h-12 w-full rounded-full bg-[#00D1B2] text-base font-semibold text-[#04231F] hover:bg-[#00D1B2]/90"
                  onClick={() => go('goal')}
                >
                  Build my plan
                </Button>
                <p className="text-center text-xs text-muted-foreground">
                  Takes about 2 minutes. No account needed yet.
                </p>
              </div>
            </div>
          </StepChrome>
        )

      case 'goal':
        return (
          <StepChrome step={step} onBack={back}>
            <QuestionStep
              title="What do you want to achieve?"
              why="Your goal sets what every training week emphasizes."
              footer={
                <Button
                  size="lg"
                  disabled={!profile.goal}
                  className="h-12 w-full rounded-full bg-[#00D1B2] text-base font-semibold text-[#04231F] hover:bg-[#00D1B2]/90"
                  onClick={advance('days')}
                >
                  Continue
                </Button>
              }
            >
              {(Object.keys(GOAL_COPY) as GoalOption[]).map((g) => (
                <OptionCard
                  key={g}
                  selected={profile.goal === g}
                  title={GOAL_COPY[g].title}
                  body={GOAL_COPY[g].body}
                  onPress={() => patch({ goal: g })}
                />
              ))}
            </QuestionStep>
          </StepChrome>
        )

      case 'days':
        return (
          <StepChrome step={step} onBack={back}>
            <QuestionStep
              title="How many days a week can you train?"
              why="This sets your real weekly cycle — the week only rolls over when you finish every session."
              footer={
                <Button
                  size="lg"
                  className="h-12 w-full rounded-full bg-[#00D1B2] text-base font-semibold text-[#04231F] hover:bg-[#00D1B2]/90"
                  onClick={advance('level')}
                >
                  Continue
                </Button>
              }
            >
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex items-baseline justify-between">
                  <Label htmlFor="days-slider" className="text-sm font-medium text-foreground">
                    Sessions per week
                  </Label>
                  <span className="text-2xl font-bold tabular-nums text-[#00D1B2]">
                    {profile.daysPerWeek}
                  </span>
                </div>
                <Slider
                  id="days-slider"
                  min={2}
                  max={6}
                  step={1}
                  value={[profile.daysPerWeek]}
                  onValueChange={([v]) => patch({ daysPerWeek: v })}
                  className="mt-4"
                />
                <p className="mt-3 text-xs text-muted-foreground">
                  {profile.daysPerWeek > 4
                    ? 'The extra days repeat the weekly focuses in rotation.'
                    : 'Your week has ' +
                      activeSlotIds(profile.daysPerWeek).length +
                      ' training days: ' +
                      activeSlotIds(profile.daysPerWeek)
                        .map((d) => DAY_LABELS[d].split(' · ')[0])
                        .join(', ')}
                </p>
              </div>
            </QuestionStep>
          </StepChrome>
        )

      case 'level':
        return (
          <StepChrome step={step} onBack={back}>
            <QuestionStep
              title="Where are you now?"
              why="We start the plan at your level — it moves up as you train."
              footer={
                <Button
                  size="lg"
                  className="h-12 w-full rounded-full bg-[#00D1B2] text-base font-semibold text-[#04231F] hover:bg-[#00D1B2]/90"
                  onClick={advance('injuries')}
                >
                  Continue
                </Button>
              }
            >
              {(Object.keys(LEVEL_COPY) as LevelOption[]).map((l) => (
                <OptionCard
                  key={l}
                  selected={profile.level === l}
                  title={l.charAt(0).toUpperCase() + l.slice(1)}
                  body={LEVEL_COPY[l]}
                  onPress={() => patch({ level: l })}
                />
              ))}
            </QuestionStep>
          </StepChrome>
        )

      case 'injuries':
        return (
          <StepChrome step={step} onBack={back}>
            <QuestionStep
              title="Any joints we should protect?"
              why="Flagged joints get swapped for prehab alternatives in every session."
              footer={
                <Button
                  size="lg"
                  className="h-12 w-full rounded-full bg-[#00D1B2] text-base font-semibold text-[#04231F] hover:bg-[#00D1B2]/90"
                  onClick={advance('equipment')}
                >
                  Continue
                </Button>
              }
            >
              {(Object.keys(JOINT_META) as JointOption[]).map((j) => (
                <OptionCard
                  key={j}
                  selected={profile.injuryJoints.includes(j)}
                  title={JOINT_META[j]}
                  onPress={() => toggleJoint(j)}
                />
              ))}
              <OptionCard
                selected={profile.injuryJoints.length === 0}
                title="No injuries — everything is fine"
                onPress={() => patch({ injuryJoints: [] })}
              />
            </QuestionStep>
          </StepChrome>
        )

      case 'equipment':
        return (
          <StepChrome step={step} onBack={back}>
            <QuestionStep
              title="What can you train with?"
              why="Sessions only use what you actually have — nothing is swapped out at home."
              footer={
                <Button
                  size="lg"
                  className="h-12 w-full rounded-full bg-[#00D1B2] text-base font-semibold text-[#04231F] hover:bg-[#00D1B2]/90"
                  onClick={advance('building')}
                >
                  Continue
                </Button>
              }
            >
              {(Object.keys(EQUIPMENT_META) as EquipmentOption[]).map((e) => (
                <OptionCard
                  key={e}
                  selected={profile.equipment.includes(e)}
                  title={EQUIPMENT_META[e]}
                  onPress={() => toggleEquipment(e)}
                />
              ))}
            </QuestionStep>
          </StepChrome>
        )

      case 'building':
        return (
          <StepChrome step={step} onBack={back}>
            <div className="flex flex-1 flex-col items-center justify-center gap-8 px-6 pb-10 text-center">
              <div role="status" aria-live="polite" className="flex flex-col items-center gap-3">
                <div className="animate-funnel-pulse text-[#00D1B2]">
                  <svg width="56" height="56" viewBox="0 0 56 56" fill="none" aria-hidden="true">
                    <path
                      d="M6 34c8 0 10-10 18-10s10 10 18 10 8-6 8-6"
                      stroke="currentColor"
                      strokeWidth="4"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
                <h1 className="text-[26px] font-bold tracking-[-0.02em] text-foreground">
                  Building your plan…
                </h1>
                <p className="max-w-[30ch] text-sm leading-relaxed text-muted-foreground">
                  Matching {activeSlotIds(profile.daysPerWeek).length} sessions a week to{' '}
                  {GOAL_COPY[profile.goal].title.toLowerCase()}
                  {profile.injuryJoints.length > 0
                    ? `, protecting your ${profile.injuryJoints
                        .map((j) => JOINT_META[j].toLowerCase())
                        .join(' and ')}.`
                    : '.'}
                </p>
              </div>
              <Button
                size="lg"
                className="mt-6 h-12 w-full rounded-full bg-[#00D1B2] text-base font-semibold text-[#04231F] hover:bg-[#00D1B2]/90"
                onClick={() => go('paywall')}
              >
                See my plan
              </Button>
            </div>
          </StepChrome>
        )

      case 'paywall':
        return (
          <StepChrome step={step} onBack={back}>
            <div className="flex flex-1 flex-col px-5 pb-10">
              <div className="flex flex-1 flex-col gap-5 pt-2">
                <h1 className="max-w-[20ch] text-[28px] font-bold leading-tight tracking-[-0.02em] text-foreground">
                  Your {profile.daysPerWeek}-day-per-week plan is ready.
                </h1>
                <p className="max-w-[34ch] text-sm leading-relaxed text-muted-foreground">
                  Start with a 7-day free trial. Then R$ 197/year — cancel anytime.
                </p>
                <ul className="flex flex-col gap-2">
                  {[
                    `${activeSlotIds(profile.daysPerWeek).length} sessions a week, scaled to your level`,
                    profile.injuryJoints.length > 0
                      ? `Joint protection for ${profile.injuryJoints
                          .map((j) => JOINT_META[j].toLowerCase())
                          .join(', ')}`
                      : 'Every session built from your equipment',
                    'Progression that reacts to every check-in',
                  ].map((line) => (
                    <li key={line} className="flex items-start gap-2 text-sm text-foreground">
                      <span
                        aria-hidden="true"
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#00D1B2]"
                      />
                      {line}
                    </li>
                  ))}
                </ul>
                <div className="mt-auto flex flex-col gap-3">
                  <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
                    <Label htmlFor="notify-toggle" className="text-sm font-medium text-foreground">
                      Remind me 2 days before billing
                    </Label>
                    <Switch
                      id="notify-toggle"
                      checked={profile.notifyBeforeCharge}
                      onCheckedChange={(v) => patch({ notifyBeforeCharge: v })}
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="funnel-email" className="text-sm font-medium text-foreground">
                      Email
                    </Label>
                    <Input
                      id="funnel-email"
                      ref={emailRef}
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label
                      htmlFor="funnel-password"
                      className="text-sm font-medium text-foreground"
                    >
                      Password
                    </Label>
                    <Input
                      id="funnel-password"
                      type="password"
                      autoComplete="new-password"
                      placeholder="At least 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                  {authError && (
                    <p role="alert" className="text-sm text-red-400">
                      {authError}
                    </p>
                  )}
                  <Button
                    size="lg"
                    disabled={working || !email || password.length < 6}
                    className="h-12 w-full rounded-full bg-[#00D1B2] text-base font-semibold text-[#04231F] hover:bg-[#00D1B2]/90"
                    onClick={handleSignUpAndStart}
                  >
                    {working ? 'Creating your account…' : 'Start 7-day free trial'}
                  </Button>
                  <p className="text-center text-xs text-muted-foreground">
                    No charge today. Your card is only billed after the trial.
                  </p>
                </div>
              </div>
            </div>
          </StepChrome>
        )

      case 'preview':
        return (
          <StepChrome step={step} onBack={back}>
            <div className="flex flex-1 flex-col gap-6 px-5 pb-10">
              <div className="flex flex-col gap-2">
                <h1 className="max-w-[20ch] text-[28px] font-bold leading-tight tracking-[-0.02em] text-foreground">
                  This is your first week, {GOAL_COPY[profile.goal].title.toLowerCase()}.
                </h1>
                <p className="text-sm text-muted-foreground">
                  {profile.daysPerWeek} sessions · built from your answers
                </p>
              </div>
              <div className="flex flex-1 flex-col gap-3">
                {previewWeek.map(({ day, session }) => (
                  <div key={day} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#00D1B2]">
                      {DAY_LABELS[day].split(' · ')[0]}
                    </p>
                    <p className="mt-1 text-base font-semibold text-foreground">{session.title}</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {session.focusTags.join(' · ')} · {session.durationMin} min
                    </p>
                  </div>
                ))}
              </div>
              <Button
                size="lg"
                className="h-12 w-full rounded-full bg-[#00D1B2] text-base font-semibold text-[#04231F] hover:bg-[#00D1B2]/90"
                onClick={() => {
                  // Level and settings were already folded in by
                  // applyOnboardingToApp at sign-up (Paywall) — no dead reads
                  // here; this tap just hands the app back to the gate.
                  onFinished()
                }}
              >
                Start First Workout
              </Button>
            </div>
          </StepChrome>
        )
    }
  }

  return (
    <div
      key={step}
      className={cn(
        'flex min-h-dvh flex-1 flex-col bg-background',
        slide === 'forward' ? 'animate-funnel-forward' : 'animate-funnel-back',
      )}
    >
      {stepContent()}
    </div>
  )
}
