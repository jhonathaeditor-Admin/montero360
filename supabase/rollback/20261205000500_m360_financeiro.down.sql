-- Montero360 v2 · reversão da 0500 · Administrativo, Financeiro, Obras e Ideias
-- APAGA os dados destas tabelas (documentos, pagamentos, vínculos, fechamentos, contratos, obras, ideias).
-- Os arquivos originais no Storage NÃO são apagados por este script.

-- Recusa apagar dados sem confirmação explícita (faça o backup antes; veja docs/MIGRACOES.md).
do $$
declare t text; n bigint;
begin
  if coalesce(current_setting('m360.reverter_com_dados', true), '') = 'sim' then return; end if;
  foreach t in array array['m360_fornecedores', 'm360_obras', 'm360_documentos', 'm360_extracoes', 'm360_periodos', 'm360_pagamentos', 'm360_vinculos', 'm360_revisoes', 'm360_fechamentos', 'm360_pendencias', 'm360_contratos', 'm360_ideias'] loop
    if to_regclass('public.' || t) is not null then
      execute format('select count(*) from public.%I', t) into n;
      if n > 0 then
        raise exception 'Reversão recusada: public.% tem % registro(s). Faça o backup e, para apagar mesmo assim, rode antes: set m360.reverter_com_dados = ''sim'';', t, n;
      end if;
    end if;
  end loop;
end $$;

drop table if exists public.m360_ideias cascade;
drop table if exists public.m360_contratos cascade;
drop table if exists public.m360_pendencias cascade;
drop table if exists public.m360_fechamentos cascade;
drop table if exists public.m360_revisoes cascade;
drop table if exists public.m360_vinculos cascade;
drop table if exists public.m360_pagamentos cascade;
drop table if exists public.m360_periodos cascade;
drop table if exists public.m360_extracoes cascade;
drop table if exists public.m360_documentos cascade;
drop table if exists public.m360_obras cascade;
drop table if exists public.m360_fornecedores cascade;

-- Funções (todas as assinaturas com estes nomes)
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = any (array['m360_rotulo_periodo', 'm360_pagamentos_periodo']) loop
    execute format('drop function %s cascade', f);
  end loop;
end $$;

-- Histórico de migrações da CLI do Supabase (se existir), para `supabase db push` poder reaplicar.
do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261205000500';
  end if;
end $$;
