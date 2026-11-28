-- Allow an authenticated user to claim anonymous rows (user_id IS NULL) of a device.
-- The claim (UPDATE ... SET user_id = auth.uid() WHERE device_id = :device AND user_id IS NULL)
-- previously matched 0 rows because USING only accepted rows already owned by auth.uid().
-- SELECT / INSERT / DELETE policies are intentionally left unchanged, so claimed rows
-- stay visible only to the account that claimed them.

DROP POLICY IF EXISTS "authenticated_update_own_history" ON public.workout_history;
CREATE POLICY "authenticated_update_own_history" ON public.workout_history
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR user_id IS NULL)
  WITH CHECK (user_id = auth.uid() OR user_id IS NULL);
