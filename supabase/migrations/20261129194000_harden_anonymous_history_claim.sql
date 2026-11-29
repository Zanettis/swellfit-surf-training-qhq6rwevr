-- Harden anonymous-history claim (workout_history).
--
-- Before: the UPDATE policy allowed any authenticated user to touch rows with
-- user_id IS NULL (anyone else's unclaimed rows) — power far beyond claiming.
-- After: UPDATE requires user_id = auth.uid() only; claiming anonymous rows
-- happens exclusively through the SECURITY DEFINER function below, which the
-- client calls via supabase.rpc('claim_anonymous_history').

-- 1. SECURITY DEFINER claim function — the ONLY path to adopt ownerless rows.
CREATE OR REPLACE FUNCTION public.claim_anonymous_history(p_device_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
  RETURN claimed;
END;
$$;

-- Executable only by authenticated users (never anon, never public).
REVOKE EXECUTE ON FUNCTION public.claim_anonymous_history(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.claim_anonymous_history(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.claim_anonymous_history(uuid) TO authenticated;

-- 2. Harden the UPDATE policy: own rows only; the "user_id IS NULL" branch is
--    removed entirely. Claiming flows exclusively through the function above.
DROP POLICY IF EXISTS "authenticated_update_own_history" ON public.workout_history;
CREATE POLICY "authenticated_update_own_history" ON public.workout_history
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- SELECT / INSERT / DELETE policies are intentionally unchanged.
