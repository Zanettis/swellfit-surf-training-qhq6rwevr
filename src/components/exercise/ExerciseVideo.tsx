// On-demand tutorial video player for the exercise detail panel. The <video>
// element only MOUNTS when the panel holding it is open (parents unmount this
// component on close, which pauses and frees the element). It renders the
// convention URL <exercise-id>.mp4, autoplaying a muted loop once the user
// opens the panel, and falls back silently to the "Coming soon" placeholder
// when the file is missing (404) or fails to load.

import { useEffect, useRef, useState } from 'react'

interface ExerciseVideoProps {
  src: string
  /** Accessible name of the exercise, for the play/pause control. */
  name: string
}

export function ExerciseVideo({ src, name }: ExerciseVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)
  const [playing, setPlaying] = useState(false)

  // Autoplay the muted loop once mounted (the panel is open by definition).
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const playAttempt = video.play()
    if (playAttempt) playAttempt.catch(() => undefined) // autoplay blocked → tap to play
    return () => {
      // Panel closed / unmounted: pause, release the buffer, drop the element.
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
  }, [src])

  if (failed) {
    return (
      <div className="flex aspect-[9/16] w-full flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-[#1E2633] bg-[#090C10]">
        <p className="text-xs font-medium tracking-wide text-white/40">Video tutorial</p>
        <p className="text-[11px] text-white/30">Coming soon</p>
      </div>
    )
  }

  return (
    <button
      type="button"
      aria-label={playing ? `Pause ${name} video` : `Play ${name} video`}
      className="relative block aspect-[9/16] w-full overflow-hidden rounded-2xl border border-[#1E2633] bg-[#090C10] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D1B2]"
      onClick={() => {
        const video = videoRef.current
        if (!video) return
        if (video.paused) {
          void video.play()
        } else {
          video.pause()
        }
      }}
    >
      <video
        ref={videoRef}
        className="h-full w-full object-cover"
        src={src}
        muted
        loop
        playsInline
        preload="none"
        onError={() => setFailed(true)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      {!playing && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white">
            <svg viewBox="0 0 24 24" className="ml-0.5 h-5 w-5 fill-current">
              <path d="M8 5v14l11-7z" />
            </svg>
          </span>
        </span>
      )}
    </button>
  )
}
