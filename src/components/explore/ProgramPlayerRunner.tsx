// Thin wrapper: mounts the existing fullscreen Player for a program session.
// Kept in its own file so Explore.tsx stays small. onExit covers both the
// user bailing early AND the engine finishing — Player's own completion sheet
// was replaced by the program flow's single "finish" contract.

import Player from '@/pages/Player'
import type { PlayerSession } from '@/data/player-types'

interface Props {
  session: PlayerSession
  onExit: () => void
  onFinish: (session: PlayerSession) => void
}

export default function ProgramPlayerRunner({ session, onExit, onFinish }: Props) {
  return (
    <Player
      session={session}
      startIndex={0}
      onExit={onExit}
      onComplete={(summary) => {
        onFinish(session)
        void summary
      }}
    />
  )
}
