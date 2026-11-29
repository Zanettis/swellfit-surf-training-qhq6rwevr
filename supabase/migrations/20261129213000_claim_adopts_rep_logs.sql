-- Extend claim_anonymous_history: adopt orphaned rep_logs rows too.
--
-- The 0.0.38 bug let a post-login replay drain the pending-ops queue with
-- user_id NULL (one trx-rows row). Two fixes landed client-side (queue never
-- drains without an authenticated user; NULL-user sanitizer in storage.ts) —
-- this migration closes the server side:
--   1. the claim now UPDATEs rep_logs rows with user_id NULL for the given
--      device_id (same semantics the workout_history claim already had),
--   2. the return value is the TOTAL number of rows adopted (workout_history
--      + rep_logs) — the client's claimAnonymousHistory() count now reflects
--      both tables.
-- SECURITY DEFINER + authenticated guard preserved; idempotent (rows with
-- user_id already set are never touched, so re-claims are no-ops).

CREATE OR REPLACE FUNCTION public.claim_anonymous_history(p_device_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  claimed_history integer;
  claimed_reps integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'claim_anonymous_history requires an authenticated session';
  END IF;

  UPDATE public.workout_history
  SET user_id = auth.uid()
  WHERE device_id = p_device_id
    AND user_id IS NULL;

  GET DIAGNOSTICS claimed_history = ROW_COUNT;

  UPDATE public.rep_logs
  SET user_id = auth.uid()
  WHERE device_id = p_device_id
    AND user_id IS NULL;

  GET DIAGNOSTICS claimed_reps = ROW_COUNT;

  RETURN claimed_history + claimed_reps;
END;
$function$;
