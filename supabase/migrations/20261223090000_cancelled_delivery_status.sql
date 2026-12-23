-- Entrega "cancelada": corridas recusadas/canceladas continuam no histórico,
-- mas ficam fora de receita, km, tempo trabalhado, metas e desafios.
-- A coluna deliveries.status é TEXT livre (sem CHECK), então não há restrição
-- a remover; este migration documenta o vocabulário e alinha os gatilhos SQL.

COMMENT ON COLUMN public.deliveries.status IS
  'em_rota | concluida | cancelada (cancelada nunca entra em métricas)';

-- Recalcula desafios automáticos: o gatilho só credita quando status = 'concluida',
-- portanto uma entrega concluída que passa a 'cancelada' sai da contagem do SQL.
DROP TRIGGER IF EXISTS credit_delivery_challenges ON public.deliveries;
CREATE TRIGGER credit_delivery_challenges
  AFTER INSERT OR UPDATE OF status, earnings, tip, occurred_at, app_name, user_id
  ON public.deliveries FOR EACH ROW EXECUTE FUNCTION public.credit_delivery_challenges();

-- Índice parcial para consultas frequentes de entregas ativas (fila de sync,
-- jornada ativa e telas de entrega ignoram canceladas/concluídas).
CREATE INDEX IF NOT EXISTS deliveries_user_active
  ON public.deliveries (user_id, started_at DESC)
  WHERE status = 'em_rota';
