-- Refoundation: the database becomes the source of truth.
--
-- 1. rep_logs — one row per logged set (date, exercise, set index, reps).
--    Authenticated rows: full RLS on user_id = auth.uid(). Anonymous rows
--    (user_id NULL, the Lazy Sign-Up pre-login flow): INSERT allowed, no
--    anonymous SELECT/UPDATE — they are adopted by the existing
--    claim_anonymous_history RPC (SECURITY DEFINER).
-- 2. user_state — one jsonb row per user: the full coachState + onboarding
--    profile. RLS strictly user_id = auth.uid().
-- 3. claim_anonymous_history gains the new table: a claim adopts the device's
--    anonymous rep_logs rows alongside the workout_history ones.

-- ── rep_logs ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.rep_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id uuid,
  session_date date NOT NULL,
  exercise_id text NOT NULL,
  set_index integer NOT NULL,
  reps integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- One op (offline-queue replay or a double confirm) can try to write the same
-- set twice: a set is (device, date, exercise, set index) — keep one row.
CREATE UNIQUE INDEX IF NOT EXISTS rep_logs_dedupe_idx
  ON public.rep_logs (device_id, session_date, exercise_id, set_index)
  WHERE user_id IS NULL;

CREATE INDEX IF NOT EXISTS rep_logs_user_exercise_idx
  ON public.rep_logs (user_id, exercise_id);

CREATE INDEX IF NOT EXISTS rep_logs_user_date_idx
  ON public.rep_logs (user_id, session_date);

ALTER TABLE public.rep_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rep_logs_select_own" ON public.rep_logs;
CREATE POLICY "rep_logs_select_own" ON public.rep_logs
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "rep_logs_insert_own" ON public.rep_logs;
CREATE POLICY "rep_logs_insert_own" ON public.rep_logs
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "rep_logs_update_own" ON public.rep_logs;
CREATE POLICY "rep_logs_update_own" ON public.rep_logs
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "rep_logs_delete_own" ON public.rep_logs;
CREATE POLICY "rep_logs_delete_own" ON public.rep_logs
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- Anonymous: the Lazy Sign-Up flow writes sets BEFORE any account exists.
DROP POLICY IF EXISTS "rep_logs_anon_insert" ON public.rep_logs;
CREATE POLICY "rep_logs_anon_insert" ON public.rep_logs
  FOR INSERT TO anon
  WITH CHECK (user_id IS NULL AND device_id IS NOT NULL);

-- No anonymous SELECT/UPDATE: ownerless rows are reachable only through the
-- claim rpc (SECURITY DEFINER), same pattern as workout_history.

-- ── user_state ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.user_state (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_state_select_own" ON public.user_state;
CREATE POLICY "user_state_select_own" ON public.user_state
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "user_state_insert_own" ON public.user_state;
CREATE POLICY "user_state_insert_own" ON public.user_state
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "user_state_update_own" ON public.user_state;
CREATE POLICY "user_state_update_own" ON public.user_state
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "user_state_delete_own" ON public.user_state;
CREATE POLICY "user_state_delete_own" ON public.user_state
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- ── Claim: adopt the device's anonymous rep_logs along with its history ──────

CREATE OR REPLACE FUNCTION public.claim_anonymous_history(p_device_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  claimed integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'claim_anonymous_history requires an authenticated session';
  END IF;

  UPDATE public.workout_history
  SET user_id = auth.uid()
  WHERE device_id = p_device_id
    AND user_id IS NULL;

  GET DIAGNOSTICS claimed = ROW_COUNT;

  UPDATE public.rep_logs
  SET user_id = auth.uid()
  WHERE device_id = p_device_id
    AND user_id IS NULL;

  RETURN claimed;
END;
$function$;
