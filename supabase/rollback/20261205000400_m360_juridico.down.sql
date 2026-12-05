-- Montero360 v2 · reversão da 0400 · Jurídico
-- APAGA ocorrências e notificações do app novo. As tabelas do app antigo (ocorrencias) não são tocadas.

-- Recusa apagar dados sem confirmação explícita (faça o backup antes; veja docs/MIGRACOES.md).
do $$
declare t text; n bigint;
begin
  if coalesce(current_setting('m360.reverter_com_dados', true), '') = 'sim' then return; end if;
  foreach t in array array['m360_ocorrencias', 'm360_notificacoes'] loop
    if to_regclass('public.' || t) is not null then
      execute format('select count(*) from public.%I', t) into n;
      if n > 0 then
        raise exception 'Reversão recusada: public.% tem % registro(s). Faça o backup e, para apagar mesmo assim, rode antes: set m360.reverter_com_dados = ''sim'';', t, n;
      end if;
    end if;
  end loop;
end $$;

drop view if exists public.m360_v_unidades_ocorrencias;
drop table if exists public.m360_notificacoes cascade;
drop table if exists public.m360_ocorrencias cascade;

-- Funções (todas as assinaturas com estes nomes)
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = any (array['m360_ocorrencias_ajustar', 'm360_possiveis_duplicatas']) loop
    execute format('drop function %s cascade', f);
  end loop;
end $$;

-- Histórico de migrações da CLI do Supabase (se existir), para `supabase db push` poder reaplicar.
do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261205000400';
  end if;
end $$;
