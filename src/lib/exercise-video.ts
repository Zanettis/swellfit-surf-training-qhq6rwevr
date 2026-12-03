// Zero-config video URL convention: every exercise tutorial lives in the
// public `exercise-videos` storage bucket, named `<exercise-id>.mp4`. The app
// derives the URL from the id — no catalogue field, no config table. A video
// ships by uploading the file; future clips appear without touching code.
//
// Set VITE_VIDEO_BASE_URL to override the base (self-hosting / CDN), otherwise
// the connected Supabase project's public object URL is used.

const BUCKET = 'exercise-videos'

export function exerciseVideoUrl(exerciseId: string): string {
  const base = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '') ?? ''
  return `${base}/storage/v1/object/public/${BUCKET}/${encodeURIComponent(exerciseId)}.mp4`
}
