-- Desafios "válidos para o dia": métrica any_delivery (basta 1 entrega concluída
-- no período, independente da quantidade ou da receita). Amplia o CHECK de metric
-- e recria as funções de crédito automático com a nova regra.

ALTER TABLE public.app_challenges
  DROP CONSTRAINT IF EXISTS app_challenges_metric_check;

ALTER TABLE public.app_challenges
  ADD CONSTRAINT app_challenges_metric_check
  CHECK (metric IN ('deliveries', 'revenue', 'any_delivery'));

CREATE OR REPLACE FUNCTION public.validate_app_challenge_credit() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE progress numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.received_at IS NOT NULL THEN
      RAISE EXCEPTION 'Estorne a bonificação antes de excluir o desafio.';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'A identidade do desafio não pode ser alterada.';
    END IF;
    IF OLD.received_at IS NOT NULL THEN
      IF ROW(NEW.app_name, NEW.title, NEW.starts_at, NEW.ends_at, NEW.metric, NEW.target, NEW.reward)
          IS DISTINCT FROM ROW(OLD.app_name, OLD.title, OLD.starts_at, OLD.ends_at, OLD.metric, OLD.target, OLD.reward)
          OR (NEW.received_at IS NOT NULL AND NEW.received_at IS DISTINCT FROM OLD.received_at) THEN
        RAISE EXCEPTION 'Estorne a bonificação antes de alterar o desafio.';
      END IF;
      IF NEW.received_at IS NULL THEN NEW.auto_receive := false; END IF;
      RETURN NEW;
    END IF;
  END IF;
  SELECT CASE WHEN NEW.metric = 'revenue' THEN coalesce(sum(d.earnings + d.tip), 0)
         ELSE count(*)::numeric END INTO progress
  FROM public.deliveries d
  WHERE d.user_id = NEW.user_id AND d.status = 'concluida'
    AND lower(btrim(d.app_name)) = lower(btrim(NEW.app_name))
    AND d.occurred_at BETWEEN NEW.starts_at AND NEW.ends_at
    AND d.occurred_at <= coalesce(NEW.received_at, now());
  IF NEW.metric = 'any_delivery' THEN
    -- O desafio vale para o dia: uma única entrega concluída no período basta.
    IF progress > 0 THEN progress := NEW.target; END IF;
  END IF;
  IF NEW.received_at IS NOT NULL AND
     (progress < NEW.target OR NEW.received_at > now() OR NEW.received_at < NEW.starts_at) THEN
    RAISE EXCEPTION 'A bonificação exige a meta concluída até a data do crédito.';
  END IF;
  IF NEW.received_at IS NULL AND NEW.auto_receive AND progress >= NEW.target THEN
    NEW.received_at := now();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.validate_app_challenge_credit() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.credit_delivery_challenges() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE challenge_id uuid;
BEGIN
  IF NEW.status <> 'concluida' THEN RETURN NEW; END IF;
  FOR challenge_id IN
    SELECT c.id FROM public.app_challenges c
    WHERE c.user_id = NEW.user_id AND c.auto_receive AND c.received_at IS NULL
      AND lower(btrim(c.app_name)) = lower(btrim(NEW.app_name))
      AND NEW.occurred_at BETWEEN c.starts_at AND c.ends_at
    ORDER BY c.id FOR UPDATE
  LOOP
    UPDATE public.app_challenges c SET auto_receive = true WHERE c.id = challenge_id
      AND (SELECT CASE WHEN c.metric = 'revenue' THEN coalesce(sum(d.earnings + d.tip), 0)
           ELSE count(*)::numeric END
           FROM public.deliveries d WHERE d.user_id = c.user_id AND d.status = 'concluida'
             AND lower(btrim(d.app_name)) = lower(btrim(c.app_name))
             AND d.occurred_at BETWEEN c.starts_at AND c.ends_at
             AND d.occurred_at <= now()) >= CASE WHEN c.metric = 'any_delivery' THEN 1 ELSE c.target END;
  END LOOP;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.credit_delivery_challenges() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.reconcile_app_challenges() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE challenge_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Autenticação necessária.'; END IF;
  FOR challenge_id IN
    SELECT c.id FROM public.app_challenges c
    WHERE c.user_id = auth.uid() AND c.auto_receive AND c.received_at IS NULL
      AND c.starts_at <= now()
    ORDER BY c.id FOR UPDATE
  LOOP
    UPDATE public.app_challenges c SET auto_receive = true WHERE c.id = challenge_id
      AND (SELECT CASE WHEN c.metric = 'revenue' THEN coalesce(sum(d.earnings + d.tip), 0)
           ELSE count(*)::numeric END
           FROM public.deliveries d WHERE d.user_id = c.user_id AND d.status = 'concluida'
             AND lower(btrim(d.app_name)) = lower(btrim(c.app_name))
             AND d.occurred_at BETWEEN c.starts_at AND c.ends_at
             AND d.occurred_at <= now()) >= CASE WHEN c.metric = 'any_delivery' THEN 1 ELSE c.target END;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.reconcile_app_challenges() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reconcile_app_challenges() TO authenticated;
