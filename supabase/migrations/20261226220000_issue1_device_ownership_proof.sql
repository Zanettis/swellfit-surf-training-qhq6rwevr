-- Issue #1 — prova de posse do aparelho na adoção de histórico.
--
-- PROBLEMA: qualquer conta logada podia adotar o histórico de treino de outro
-- aparelho. O device_id é um uuid público (viaja em toda escrita) e
-- `claim_anonymous_history` o aceitava sozinho como prova.
--
-- SOLUÇÃO: o navegador gera um segredo aleatório que nunca sai dele. O servidor
-- guarda só o sha256 desse segredo, em `device_claims`. A adoção passa a exigir
-- que o segredo apresentado bata com o hash registrado. Saber o device_id deixa
-- de ser suficiente.
--
-- Compatibilidade: esta migration NÃO tem modo legado. A versão anterior da
-- correção ainda adotava aparelho sem segredo registrado (D08), o que mantinha
-- o furo aberto; foi fechada depois de medir 0 linhas órfãs em produção.

-- ── 1. Segredo por aparelho ────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.device_claims (
  device_id   uuid PRIMARY KEY,
  secret_hash text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- RLS ligada e SEM policy: nenhum acesso direto por anon/authenticated. O
-- acesso acontece só pelas funções SECURITY DEFINER abaixo.
ALTER TABLE public.device_claims ENABLE ROW LEVEL SECURITY;

-- ── 2. A coluna que o cliente não pode mentir ──────────────────────────────

ALTER TABLE public.workout_history
  ADD COLUMN IF NOT EXISTS device_verified boolean NOT NULL DEFAULT false;

ALTER TABLE public.rep_logs
  ADD COLUMN IF NOT EXISTS device_verified boolean NOT NULL DEFAULT false;

-- ── 3. Registro do segredo ────────────────────────────────────────────────
-- ON CONFLICT DO NOTHING: o primeiro hash registrado vence e não pode ser
-- trocado por quem souber o device_id. Rotação de segredo é D09.

CREATE OR REPLACE FUNCTION public.register_device_secret(
  p_device_id uuid,
  p_secret    text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'register_device_secret requires an authenticated session';
  END IF;
  IF p_secret IS NULL OR length(p_secret) < 32 THEN
    RAISE EXCEPTION 'device secret too short';
  END IF;

  INSERT INTO public.device_claims (device_id, secret_hash)
  VALUES (p_device_id, encode(digest(p_secret, 'sha256'), 'hex'))
  ON CONFLICT (device_id) DO NOTHING;

  RETURN true;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.register_device_secret(uuid, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.register_device_secret(uuid, text) FROM anon;
GRANT  EXECUTE ON FUNCTION public.register_device_secret(uuid, text) TO authenticated;

-- ── 4. Adoção exige o segredo ─────────────────────────────────────────────
-- A versão de um argumento (que pulava a verificação) é removida: se ela
-- continuasse existindo, a chamada de um argumento cairia no default e
-- passaria sem prova.

DROP FUNCTION IF EXISTS public.claim_anonymous_history(uuid);

CREATE OR REPLACE FUNCTION public.claim_anonymous_history(
  p_device_id uuid,
  p_secret    text DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  claimed_history integer;
  claimed_reps    integer;
  stored_hash     text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'claim_anonymous_history requires an authenticated session';
  END IF;

  SELECT secret_hash INTO stored_hash
    FROM public.device_claims
   WHERE device_id = p_device_id;

  -- Sem segredo registrado não há como provar posse: recusa. É o cliente que
  -- nunca registrou (versão anterior à correção) ou um device_id inventado.
  IF stored_hash IS NULL THEN
    RAISE EXCEPTION 'claim_anonymous_history: device has no registered ownership secret'
      USING HINT = 'O aparelho precisa registrar o segredo (register_device_secret) antes de adotar histórico.';
  END IF;

  IF p_secret IS NULL OR encode(digest(p_secret, 'sha256'), 'hex') <> stored_hash THEN
    RAISE EXCEPTION 'claim_anonymous_history: device ownership proof failed'
      USING HINT = 'O segredo apresentado não confere com o registrado para este aparelho.';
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

REVOKE EXECUTE ON FUNCTION public.claim_anonymous_history(uuid, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.claim_anonymous_history(uuid, text) FROM anon;
GRANT  EXECUTE ON FUNCTION public.claim_anonymous_history(uuid, text) TO authenticated;

-- ── 5. device_verified calculado pelo banco (R4) ──────────────────────────
-- O cliente não define este campo: ele reflete apenas se o aparelho tem
-- segredo de posse registrado. SECURITY DEFINER para enxergar device_claims,
-- que não tem policy para anon/authenticated.

CREATE OR REPLACE FUNCTION public.set_device_verified()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  NEW.device_verified := EXISTS (
    SELECT 1 FROM public.device_claims WHERE device_id = NEW.device_id
  );
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_set_device_verified ON public.workout_history;
CREATE TRIGGER trg_set_device_verified
  BEFORE INSERT ON public.workout_history
  FOR EACH ROW EXECUTE FUNCTION public.set_device_verified();

DROP TRIGGER IF EXISTS trg_set_device_verified ON public.rep_logs;
CREATE TRIGGER trg_set_device_verified
  BEFORE INSERT ON public.rep_logs
  FOR EACH ROW EXECUTE FUNCTION public.set_device_verified();

-- device_verified=true exige que a linha tenha device_id: sem aparelho não há
-- posse a afirmar.
ALTER TABLE public.workout_history
  DROP CONSTRAINT IF EXISTS workout_history_device_verified_chk;
ALTER TABLE public.workout_history
  ADD CONSTRAINT workout_history_device_verified_chk
  CHECK (device_verified = false OR device_id IS NOT NULL);

ALTER TABLE public.rep_logs
  DROP CONSTRAINT IF EXISTS rep_logs_device_verified_chk;
ALTER TABLE public.rep_logs
  ADD CONSTRAINT rep_logs_device_verified_chk
  CHECK (device_verified = false OR device_id IS NOT NULL);
