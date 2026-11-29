// The Explore tab's programs: five supplemental training blocks.
//
// These sessions live OUTSIDE the Coach's weekly cycle on purpose (user
// decision, binding): completing one must never touch coachState — no slot
// counts, no streak, no week advance, no level, no adaptation. The only
// record is a workout_history row marked as a program session.
//
// Exercises reuse the shared catalogue ids from sessions.ts /
// exercises-extra.ts, so the Player renders them exactly like a Coach
// session (same swap/rep-log/rest machinery, zero parallel engine).

import type { PlayerSession } from '@/data/player-types'

export interface ProgramExercise {
  /** An id from the shared catalogue (getCatalogueExercise resolves it). */
  exerciseId: string
  sets: number
  /** Only for timed exercises — must match the catalogue entry's type. */
  durationSeconds?: number
  /** Short science-flavored cue shown on the detail screen. */
  note: string
}

export interface ProgramSession {
  id: string
  title: string
  /** Why this session exists, in one line. */
  focus: string
  /** Rest between sets, in seconds. */
  restSeconds: number
  exercises: ProgramExercise[]
}

export type ProgramLevel = 'all' | 'intermediate' | 'advanced'

export interface Program {
  id: string
  name: string
  tagline: string
  /** Science-flavored description for the detail screen. */
  description: string
  focusTags: string[]
  weeks: number
  sessionsPerWeek: number
  level: ProgramLevel
  accent: 'teal' | 'sky' | 'amber' | 'rose' | 'violet'
  sessions: ProgramSession[]
}

export const PROGRAMS: Program[] = [
  {
    id: 'pop-up-power',
    name: 'Pop-Up Power',
    tagline: 'Explosive pop-up speed',
    description:
      'A short, sharp block built around plyometrics and trunk stiffness. The pop-up is a triple-extension burst from prone to standing — this program trains the rate of force development behind it, then locks the pattern in with anti-extension core work so your hips land where your hands planted.',
    focusTags: ['Plyo', 'Core', 'Rate of force'],
    weeks: 4,
    sessionsPerWeek: 3,
    level: 'intermediate',
    accent: 'teal',
    sessions: [
      {
        id: 'pop-up-power-a',
        title: 'Session A — Launch',
        focus: 'Lower-body power and landing control',
        restSeconds: 75,
        exercises: [
          {
            exerciseId: 'squat-jump',
            sets: 4,
            note: 'Max intent every rep — land quiet, reset between jumps.',
          },
          {
            exerciseId: 'shoulder-tap',
            sets: 3,
            note: 'Wide feet, hips still: build the prone-to-standing brace.',
          },
          {
            exerciseId: 'plank',
            sets: 3,
            durationSeconds: 40,
            note: 'Straight-line stiffness transfers straight to the deck.',
          },
          {
            exerciseId: 'burpee',
            sets: 3,
            note: 'The closest dry-land proxy to the pop-up pattern.',
          },
        ],
      },
      {
        id: 'pop-up-power-b',
        title: 'Session B — Brace',
        focus: 'Anti-extension core and chest drive',
        restSeconds: 60,
        exercises: [
          {
            exerciseId: 'push-up',
            sets: 4,
            note: 'Elbows tucked 45° — the exact press angle of a pop-up.',
          },
          { exerciseId: 'dead-bug', sets: 3, note: 'Ribs down: anti-extension under fatigue.' },
          {
            exerciseId: 'mountain-climber',
            sets: 3,
            durationSeconds: 35,
            note: 'Fast hip drive, shoulders stacked over wrists.',
          },
          {
            exerciseId: 'side-plank',
            sets: 2,
            durationSeconds: 35,
            note: 'Oblique stiffness protects the lower back in the crouch.',
          },
        ],
      },
      {
        id: 'pop-up-power-c',
        title: 'Session C — Speed',
        focus: 'Reactive strength and movement speed',
        restSeconds: 90,
        exercises: [
          { exerciseId: 'burpee', sets: 4, note: 'For speed, not volume — every rep timed.' },
          { exerciseId: 'squat-jump', sets: 3, note: 'Shorter ground contact than Session A.' },
          { exerciseId: 'shoulder-tap', sets: 3, note: 'Faster taps, same hip discipline.' },
          {
            exerciseId: 'plank',
            sets: 2,
            durationSeconds: 45,
            note: 'Finish with isometric control under fatigue.',
          },
        ],
      },
    ],
  },
  {
    id: 'paddle-engine',
    name: 'Paddle Engine',
    tagline: 'Paddling endurance',
    description:
      'Paddling is the aerobic base of every surf session: long sets, thousands of strokes, shoulders and serratus under continuous low load. This program builds that capacity — scapular strength for the catch, aerobic circuits for the motor — and scales to every level because the engine matters from first wave to last.',
    focusTags: ['Shoulders', 'Serratus', 'Aerobic'],
    weeks: 6,
    sessionsPerWeek: 3,
    level: 'all',
    accent: 'sky',
    sessions: [
      {
        id: 'paddle-engine-a',
        title: 'Session A — Capacity',
        focus: 'Aerobic circuit: continuous shoulder work',
        restSeconds: 30,
        exercises: [
          {
            exerciseId: 'push-up',
            sets: 3,
            note: 'Sub-max pace — this is aerobic, not max strength.',
          },
          {
            exerciseId: 'mountain-climber',
            sets: 3,
            durationSeconds: 40,
            note: 'Steady rhythm simulates stroke cadence.',
          },
          {
            exerciseId: 'prone-y-raise',
            sets: 3,
            durationSeconds: 30,
            note: 'Low-load endurance for the scapular retractors.',
          },
          {
            exerciseId: 'plank',
            sets: 2,
            durationSeconds: 45,
            note: 'Prone-position endurance, the paddle posture itself.',
          },
        ],
      },
      {
        id: 'paddle-engine-b',
        title: 'Session B — Scapular Strength',
        focus: 'Serratus and rotator-cuff strength',
        restSeconds: 60,
        exercises: [
          {
            exerciseId: 'wall-slide',
            sets: 3,
            durationSeconds: 40,
            note: 'Serratus anterior: the paddle-stroke stabilizer.',
          },
          {
            exerciseId: 'prone-y-raise',
            sets: 4,
            durationSeconds: 30,
            note: 'Control the lowering — strength is built eccentrically.',
          },
          {
            exerciseId: 'push-up',
            sets: 3,
            note: 'Full range, protracted finish for the serratus.',
          },
          {
            exerciseId: 'shoulder-tap',
            sets: 3,
            note: 'Anti-rotation control under the shoulder.',
          },
        ],
      },
      {
        id: 'paddle-engine-c',
        title: 'Session C — Long Effort',
        focus: 'Sustained effort tolerance',
        restSeconds: 25,
        exercises: [
          {
            exerciseId: 'burpee',
            sets: 3,
            note: 'Controlled pace — keep the heart rate elevated, not spiking.',
          },
          { exerciseId: 'push-up', sets: 3, note: 'Push through fatigue with clean mechanics.' },
          {
            exerciseId: 'mountain-climber',
            sets: 3,
            durationSeconds: 45,
            note: 'Longest interval of the week.',
          },
          {
            exerciseId: 'plank',
            sets: 2,
            durationSeconds: 50,
            note: 'Aerobic hold: breathe through it, do not brace hard.',
          },
        ],
      },
    ],
  },
  {
    id: 'fluid-surfer',
    name: 'Fluid Surfer',
    tagline: 'Mobility and decompression',
    description:
      'Hours prone compress the neck and mid-back; hours crouched tighten the hips. This program restores what surfing takes — thoracic rotation, hip opening, shoulder decompression — with slow controlled mobility work. Two short sessions a week that leave you looser in the water, not exhausted on the beach.',
    focusTags: ['Thoracic', 'Hips', 'Shoulders'],
    weeks: 4,
    sessionsPerWeek: 2,
    level: 'all',
    accent: 'violet',
    sessions: [
      {
        id: 'fluid-surfer-a',
        title: 'Session A — Decompress',
        focus: 'Thoracic extension and shoulder release',
        restSeconds: 20,
        exercises: [
          {
            exerciseId: 'cat-cow',
            sets: 2,
            durationSeconds: 45,
            note: 'Segment by segment — mobilize, do not rush.',
          },
          {
            exerciseId: 'thread-the-needle',
            sets: 2,
            durationSeconds: 40,
            note: 'Rotation through the mid-back, not the neck.',
          },
          {
            exerciseId: 'wall-slide',
            sets: 2,
            durationSeconds: 40,
            note: 'Overhead range without lumbar compensation.',
          },
          {
            exerciseId: 'world-greatest-stretch',
            sets: 2,
            durationSeconds: 45,
            note: 'Open hips and thoracic in one pattern.',
          },
        ],
      },
      {
        id: 'fluid-surfer-b',
        title: 'Session B — Hips and Rotation',
        focus: 'Hip mobility and rotational control',
        restSeconds: 20,
        exercises: [
          {
            exerciseId: 'world-greatest-stretch',
            sets: 3,
            durationSeconds: 45,
            note: "The surfer's daily reset: hips, T-spine, ankles.",
          },
          {
            exerciseId: '90-90-switch',
            sets: 3,
            durationSeconds: 40,
            note: 'Internal and external hip rotation, both sides.',
          },
          {
            exerciseId: 'cat-cow',
            sets: 2,
            durationSeconds: 45,
            note: 'Finish with spinal segmentation, slow breaths.',
          },
          {
            exerciseId: 'thread-the-needle',
            sets: 2,
            durationSeconds: 40,
            note: 'Long holds — let the tissue release.',
          },
        ],
      },
    ],
  },
  {
    id: 'reef-core',
    name: 'Reef Core',
    tagline: 'Deep stability, anti-rotation',
    description:
      'Shallow reef and heavy lips punish a soft trunk. This program builds the deep stabilizers — transverse abdominis, multifidus, obliques — with anti-rotation and proprioceptive work rather than crunches. The goal is a trunk that resists being twisted by the wave, and a lower back that survives the landing.',
    focusTags: ['Deep core', 'Anti-rotation', 'Proprioception'],
    weeks: 4,
    sessionsPerWeek: 3,
    level: 'intermediate',
    accent: 'rose',
    sessions: [
      {
        id: 'reef-core-a',
        title: 'Session A — Anti-Extension',
        focus: 'Trunk stiffness under load',
        restSeconds: 45,
        exercises: [
          { exerciseId: 'dead-bug', sets: 3, note: 'Slow limbs, silent lower back on the floor.' },
          {
            exerciseId: 'plank',
            sets: 3,
            durationSeconds: 45,
            note: 'Squeeze glutes to lock the pelvis.',
          },
          {
            exerciseId: 'shoulder-tap',
            sets: 3,
            note: 'Do not let the hips sway — that is the test.',
          },
          {
            exerciseId: 'hollow-hold',
            sets: 3,
            durationSeconds: 30,
            note: 'Lower back pressed down the entire time.',
          },
        ],
      },
      {
        id: 'reef-core-b',
        title: 'Session B — Anti-Rotation',
        focus: 'Oblique control and hip stability',
        restSeconds: 45,
        exercises: [
          {
            exerciseId: 'side-plank',
            sets: 3,
            durationSeconds: 35,
            note: 'Stack the hips — quality over seconds.',
          },
          { exerciseId: 'bird-dog', sets: 3, note: 'Opposite limbs, zero trunk rotation.' },
          { exerciseId: 'dead-bug', sets: 3, note: 'Add a 2-second pause at full extension.' },
          {
            exerciseId: 'single-leg-balance',
            sets: 2,
            durationSeconds: 40,
            note: 'Eyes closed for proprioception once stable.',
          },
        ],
      },
      {
        id: 'reef-core-c',
        title: 'Session C — Under Fatigue',
        focus: 'Stability that survives the paddle out',
        restSeconds: 35,
        exercises: [
          {
            exerciseId: 'burpee',
            sets: 2,
            note: 'Brief fatigue pre-load, then straight into stability.',
          },
          {
            exerciseId: 'plank',
            sets: 3,
            durationSeconds: 40,
            note: 'Tired: form is the whole point — no sag.',
          },
          {
            exerciseId: 'hollow-hold',
            sets: 3,
            durationSeconds: 25,
            note: 'Under fatigue, shorter holds, same line.',
          },
          {
            exerciseId: 'bird-dog',
            sets: 3,
            note: 'Slow and precise — this is the proprioceptive finisher.',
          },
        ],
      },
    ],
  },
  {
    id: 'surf-trip-prep',
    name: 'Surf Trip Prep',
    tagline: 'Full conditioning before the trip',
    description:
      'Six weeks out from a big trip, training becomes about work capacity: surfing twice a day, every day, on unfamiliar boards and heavier waves. Full-body strength, power and an aerobic engine — progressively loaded so you arrive fit instead of arriving to get fit.',
    focusTags: ['Full body', 'Work capacity', 'Power'],
    weeks: 6,
    sessionsPerWeek: 4,
    level: 'advanced',
    accent: 'amber',
    sessions: [
      {
        id: 'surf-trip-prep-a',
        title: 'Session A — Strength',
        focus: 'Full-body strength base',
        restSeconds: 75,
        exercises: [
          {
            exerciseId: 'squat',
            sets: 4,
            note: 'Deep, controlled — legs carry the pop-up and the stance.',
          },
          {
            exerciseId: 'push-up',
            sets: 4,
            note: 'Add a pause at the bottom for strength, not speed.',
          },
          { exerciseId: 'squat-jump', sets: 3, note: 'Strength converted to power, same session.' },
          {
            exerciseId: 'single-leg-balance',
            sets: 2,
            durationSeconds: 40,
            note: 'Ankle stability for uneven reef takeoffs.',
          },
        ],
      },
      {
        id: 'surf-trip-prep-b',
        title: 'Session B — Work Capacity',
        focus: 'Repeat-effort conditioning',
        restSeconds: 30,
        exercises: [
          { exerciseId: 'burpee', sets: 4, note: 'The surf-session simulator: get up, go again.' },
          {
            exerciseId: 'mountain-climber',
            sets: 3,
            durationSeconds: 40,
            note: 'Keep the shoulders working under fatigue.',
          },
          { exerciseId: 'squat', sets: 3, note: 'Legs under aerobic stress — trip reality.' },
          {
            exerciseId: 'plank',
            sets: 2,
            durationSeconds: 45,
            note: 'Brace quality at the end, when it is hardest.',
          },
        ],
      },
      {
        id: 'surf-trip-prep-c',
        title: 'Session C — Power and Paddle',
        focus: 'Explosive output plus shoulder endurance',
        restSeconds: 60,
        exercises: [
          { exerciseId: 'squat-jump', sets: 4, note: 'Fresh and fast — power before fatigue.' },
          {
            exerciseId: 'prone-y-raise',
            sets: 3,
            durationSeconds: 35,
            note: 'Paddle endurance under load.',
          },
          { exerciseId: 'push-up', sets: 3, note: 'Explosive concentric, controlled eccentric.' },
          { exerciseId: 'shoulder-tap', sets: 3, note: 'Trunk control to finish.' },
        ],
      },
      {
        id: 'surf-trip-prep-d',
        title: 'Session D — Aerobic Base',
        focus: 'Long continuous effort',
        restSeconds: 20,
        exercises: [
          {
            exerciseId: 'mountain-climber',
            sets: 4,
            durationSeconds: 45,
            note: 'Longest intervals of the week.',
          },
          { exerciseId: 'push-up', sets: 3, note: 'Steady pace — this is engine work.' },
          { exerciseId: 'squat', sets: 3, note: 'Tempo squats: three seconds down, drive up.' },
          {
            exerciseId: 'plank',
            sets: 2,
            durationSeconds: 50,
            note: 'Breathe steadily — aerobic trunk endurance.',
          },
        ],
      },
    ],
  },
]

export function getProgram(id: string | undefined): Program | undefined {
  return PROGRAMS.find((p) => p.id === id)
}
