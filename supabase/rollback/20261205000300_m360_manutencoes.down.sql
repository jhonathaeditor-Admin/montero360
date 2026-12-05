-- Montero360 v2 · reversão da 0300 · Manutenções
-- APAGA equipamentos, chamados, planos e execuções do app novo. A tabela antiga (chamados) não é tocada.

-- Recusa apagar dados sem confirmação explícita (faça o backup antes; veja docs/MIGRACOES.md).
do $$
declare t text; n bigint;
begin
  if coalesce(current_setting('m360.reverter_com_dados', true), '') = 'sim' then return; end if;
  foreach t in array array['m360_equipamentos', 'm360_chamados', 'm360_planos_preventivos', 'm360_execucoes_preventivas'] loop
    if to_regclass('public.' || t) is not null then
      execute format('select count(*) from public.%I', t) into n;
      if n > 0 then
        raise exception 'Reversão recusada: public.% tem % registro(s). Faça o backup e, para apagar mesmo assim, rode antes: set m360.reverter_com_dados = ''sim'';', t, n;
      end if;
    end if;
  end loop;
end $$;

drop table if exists public.m360_execucoes_preventivas cascade;
drop table if exists public.m360_planos_preventivos cascade;
drop table if exists public.m360_chamados cascade;
drop table if exists public.m360_equipamentos cascade;

-- Funções (todas as assinaturas com estes nomes)
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = any (array['m360_chamados_guarda', 'm360_pode_ver_chamado', 'm360_somar_intervalo', 'm360_concluir_preventiva']) loop
    execute format('drop function %s cascade', f);
  end loop;
end $$;

-- Histórico de migrações da CLI do Supabase (se existir), para `supabase db push` poder reaplicar.
do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261205000300';
  end if;
end $$;
