// Thin wrapper: mounts the existing fullscreen Player for a program session,
// and on finish records the workout_history row as a PROGRAM session (via
// recordProgramCompletion — supplementary flow: it NEVER touches the Coach's
// slots, streak, week number or level). Kept in its own file so Explore.tsx
// stays small. onExit covers the user bailing early.

import Player from '@/pages/Player'
import { recordProgramCompletion } from '@/lib/storage'
import type { CoachSession } from '@/data/player-types'

interface Props {
  session: CoachSession
  /** Stable tag stored in workout_history.day_id, e.g. 'PROGRAM:pwr-90:W3D1'. */
  tag: string
  onExit: () => void
}

export default function ProgramPlayerRunner({ session, tag, onExit }: Props) {
  return (
    <Player
      session={session}
      startIndex={0}
      onExit={onExit}
      onComplete={(summary) => {
        void recordProgramCompletion({
          tag,
          title: session.title,
          elapsedSeconds: summary.elapsedSeconds,
          sessionRepLogs: summary.sessionRepLogs,
        })
        onExit()
      }}
    />
  )
}
