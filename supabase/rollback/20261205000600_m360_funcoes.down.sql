-- Montero360 v2 · reversão da 0600 · Funções de negócio, visões e políticas de arquivos
-- Não apaga dados: só remove funções, visões e políticas. Sem elas, as tabelas ficam inacessíveis ao app
-- (RLS ativa e sem política), o que é o estado da 0500.

drop policy if exists m360_obj_enviar on storage.objects;
drop policy if exists m360_obj_ler on storage.objects;
drop policy if exists m360_arq_ler on public.m360_arquivos;
drop policy if exists m360_arq_criar on public.m360_arquivos;
drop policy if exists m360_anx_ler on public.m360_anexos;
drop policy if exists m360_anx_criar on public.m360_anexos;
drop policy if exists m360_anx_alterar on public.m360_anexos;
drop policy if exists m360_hist_ler on public.m360_historico;
drop trigger if exists m360_pag_apos_inserir on public.m360_pagamentos;

drop view if exists public.m360_v_contratos;
drop view if exists public.m360_v_obras;
drop view if exists public.m360_v_documentos;
drop view if exists public.m360_v_pagamentos;

-- Funções (todas as assinaturas com estes nomes)
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = any (array['m360_doc_fiscal_valido', 'm360_eh_fiscal', 'm360_janela', 'm360_par_compativel', 'm360_doc_livre', 'm360_pag_livre', 'm360_abrir_revisao', 'm360_brl', 'm360_criar_vinculo', 'm360_atualizar_pendencias', 'm360_associar_automatico', 'm360_pag_apos_inserir', 'm360_confirmar_documento', 'm360_registrar_pagamento_manual', 'm360_vincular_manual', 'm360_desfazer_vinculo', 'm360_cancelar_pagamento', 'm360_resolver_revisao', 'm360_retrato_periodo', 'm360_previa_fechamento', 'm360_fechar_caixa', 'm360_registrar_entrega', 'm360_abrir_primeiro_caixa', 'm360_resumo_central', 'm360_resumo_operacional', 'm360_pode_ver_entidade', 'm360_pode_anexar', 'm360_pode_ler_objeto', 'm360_arquivo_existente']) loop
    execute format('drop function %s cascade', f);
  end loop;
end $$;

-- Histórico de migrações da CLI do Supabase (se existir), para `supabase db push` poder reaplicar.
do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261205000600';
  end if;
end $$;
