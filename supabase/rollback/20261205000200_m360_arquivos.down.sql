-- Montero360 v2 · reversão da 0200 · Arquivos e anexos
-- APAGA o registro dos arquivos e anexos. Os buckets m360-* e os ARQUIVOS NELES FICAM: são privados e, sem as
-- políticas, só a chave de serviço os lê. Baixe-os antes de esvaziar ou excluir os buckets pelo painel.
-- (O Supabase também bloqueia exclusão direta no Storage por SQL.) Reaplicar a 0200 reaproveita os mesmos buckets.

-- Recusa apagar dados sem confirmação explícita (faça o backup antes; veja docs/MIGRACOES.md).
do $$
declare t text; n bigint;
begin
  if coalesce(current_setting('m360.reverter_com_dados', true), '') = 'sim' then return; end if;
  foreach t in array array['m360_arquivos', 'm360_anexos'] loop
    if to_regclass('public.' || t) is not null then
      execute format('select count(*) from public.%I', t) into n;
      if n > 0 then
        raise exception 'Reversão recusada: public.% tem % registro(s). Faça o backup e, para apagar mesmo assim, rode antes: set m360.reverter_com_dados = ''sim'';', t, n;
      end if;
    end if;
  end loop;
end $$;

drop table if exists public.m360_anexos cascade;
drop table if exists public.m360_arquivos cascade;

-- Histórico de migrações da CLI do Supabase (se existir), para `supabase db push` poder reaplicar.
do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261205000200';
  end if;
end $$;
