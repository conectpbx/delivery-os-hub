-- Etapa 4 (Metas avançadas): override manual de dias de folga no perfil.
-- Migration defensiva: adiciona a coluna apenas se ainda não existir, sem
-- recriar tabelas nem tocar em políticas existentes. Valores: JSON array com
-- inteiros 0 (domingo) a 6 (sábado); NULL = usar padrão aprendido do histórico.

alter table public.profiles
  add column if not exists rest_days jsonb;

comment on column public.profiles.rest_days is
  'Dias de folga manuais (0=domingo..6=sábado). Ausente/NULL = padrão automático.';
