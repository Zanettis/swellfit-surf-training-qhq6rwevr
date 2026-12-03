-- Bucket for exercise tutorial videos. Uploads go through the project owner
-- (Supabase dashboard / service role); the app only READS by convention:
-- /storage/v1/object/public/exercise-videos/<exercise-id>.mp4
-- Idempotent: safe to re-apply.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'exercise-videos',
  'exercise-videos',
  true,
  52428800, -- 50 MB per clip — compressed tutorials only
  array['video/mp4']
)
on conflict (id) do update
  set public = true,
      file_size_limit = 52428800,
      allowed_mime_types = array['video/mp4'];

-- Read is covered by the bucket being public. Write stays restricted: only the
-- service role (dashboard / owner uploads) may add or change files — no anon or
-- authenticated write policy is created here, so RLS denies writes by default.
