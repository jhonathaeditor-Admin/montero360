-- Montero360 v2 · reversão da 0100 · Base
-- APAGA os perfis (papéis) e o histórico. As contas de acesso (auth.users) ficam: remova-as pelo painel se quiser.
-- As extensões pgcrypto e unaccent ficam (podem ser usadas por outros sistemas, como o Vagas Montero).

-- Recusa apagar dados sem confirmação explícita (faça o backup antes; veja docs/MIGRACOES.md).
do $$
declare t text; n bigint;
begin
  if coalesce(current_setting('m360.reverter_com_dados', true), '') = 'sim' then return; end if;
  foreach t in array array['m360_perfis', 'm360_historico'] loop
    if to_regclass('public.' || t) is not null then
      execute format('select count(*) from public.%I', t) into n;
      if n > 0 then
        raise exception 'Reversão recusada: public.% tem % registro(s). Faça o backup e, para apagar mesmo assim, rode antes: set m360.reverter_com_dados = ''sim'';', t, n;
      end if;
    end if;
  end loop;
end $$;

drop trigger if exists m360_ao_trocar_senha on auth.users;
drop table if exists public.m360_config cascade;
drop table if exists public.m360_historico cascade;
drop table if exists public.m360_perfis cascade;

-- Funções (todas as assinaturas com estes nomes)
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = any (array['m360_hoje', 'm360_so_digitos', 'm360_normalizar_nome', 'm360_tocar_atualizado', 'm360_papel', 'm360_eh_sindico', 'm360_eh_equipe', 'm360_meu_perfil', 'm360_ao_trocar_senha', 'm360_equipe', 'm360_registrar_historico']) loop
    execute format('drop function %s cascade', f);
  end loop;
end $$;

-- Histórico de migrações da CLI do Supabase (se existir), para `supabase db push` poder reaplicar.
do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261205000100';
  end if;
end $$;
