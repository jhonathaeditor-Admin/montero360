-- Montero360 v2 · 0500 · Administrativo, Financeiro, Obras e Ideias (exclusivo do síndico)
-- Reversão: supabase/rollback/20261205000500_m360_financeiro.down.sql
-- Valores sempre em centavos inteiros (bigint). Datas de pagamento no horário do condomínio.

create table public.m360_fornecedores (
  id                uuid primary key default gen_random_uuid(),
  nome              text not null check (length(btrim(nome)) > 0),
  nome_normalizado  text generated always as (public.m360_normalizar_nome(nome)) stored,
  documento_fiscal  text unique check (documento_fiscal ~ '^([0-9]{11}|[0-9]{14})$'),
  chave_pix         text,
  observacoes       text,
  criado_em         timestamptz not null default now()
);
create index m360_forn_nome on public.m360_fornecedores (nome_normalizado);

create table public.m360_obras (
  id                       uuid primary key default gen_random_uuid(),
  titulo                   text not null check (length(btrim(titulo)) > 0),
  descricao                text,
  valor_aprovado_centavos  bigint not null check (valor_aprovado_centavos >= 0),
  aprovado_em              date,
  aprovacao_referencia     text,
  status                   text not null default 'planejada'
                             check (status in ('planejada','em_andamento','concluida','cancelada')),
  inicio                   date,
  fim_previsto             date,
  criado_por               uuid references auth.users(id) default auth.uid(),
  criado_em                timestamptz not null default now(),
  atualizado_em            timestamptz not null default now()
);
create trigger m360_obras_tocar before update on public.m360_obras
  for each row execute function public.m360_tocar_atualizado();
create trigger m360_obras_historico after insert or update on public.m360_obras
  for each row execute function public.m360_registrar_historico();

-- Documentos ------------------------------------------------------------------
create table public.m360_documentos (
  id                  uuid primary key default gen_random_uuid(),
  arquivo_id          uuid references public.m360_arquivos(id),
  tipo                text not null default 'indefinido' check (tipo in
                        ('indefinido','nota_fiscal','cupom_fiscal','comprovante_pix','comprovante_pagamento',
                         'boleto','recibo','contrato','orcamento','outro')),
  setor               text check (setor in ('administrativo','financeiro','manutencoes','obras')),
  classificacao       text,
  assunto             text,
  status              text not null default 'enviado' check (status in
                        ('enviado','lendo','lido','falhou','conferido','duplicado','descartado')),
  motivo_falha        text,
  -- Campos conferidos (só o que está no documento)
  emitente_nome       text,
  emitente_doc        text check (emitente_doc ~ '^([0-9]{11}|[0-9]{14})$'),
  pagador_nome        text,
  pagador_doc         text check (pagador_doc ~ '^([0-9]{11}|[0-9]{14})$'),
  favorecido_nome     text,
  favorecido_doc      text check (favorecido_doc ~ '^([0-9]{11}|[0-9]{14})$'),
  data_emissao        date,
  data_pagamento      date,
  hora_pagamento      time,
  valor_centavos      bigint check (valor_centavos > 0),
  numero_nota         text,
  id_transacao        text,
  descricao           text,
  origem_campos       jsonb not null default '{}'::jsonb,
  campos_incertos     text[] not null default '{}',
  fornecedor_id       uuid references public.m360_fornecedores(id),
  obra_id             uuid references public.m360_obras(id),
  equipamento_id      uuid references public.m360_equipamentos(id),
  chamado_id          uuid references public.m360_chamados(id),
  duplicata_de        uuid references public.m360_documentos(id),
  criado_por          uuid references auth.users(id) default auth.uid(),
  criado_em           timestamptz not null default now(),
  conferido_em        timestamptz,
  conferido_por       uuid references auth.users(id),
  atualizado_em       timestamptz not null default now()
);
create index m360_doc_status on public.m360_documentos (status);
create index m360_doc_emitente on public.m360_documentos (emitente_doc, valor_centavos);
create index m360_doc_obra on public.m360_documentos (obra_id);
create unique index m360_doc_arquivo on public.m360_documentos (arquivo_id) where arquivo_id is not null;
create trigger m360_doc_tocar before update on public.m360_documentos
  for each row execute function public.m360_tocar_atualizado();
create trigger m360_doc_historico after insert or update on public.m360_documentos
  for each row execute function public.m360_registrar_historico();

-- Resultado bruto de cada leitura por IA (entrada não confiável, guardada para consulta).
create table public.m360_extracoes (
  id            uuid primary key default gen_random_uuid(),
  documento_id  uuid not null references public.m360_documentos(id),
  modelo        text,
  sucesso       boolean not null,
  resultado     jsonb,
  erro          text,
  criado_em     timestamptz not null default now()
);
create index m360_extr_doc on public.m360_extracoes (documento_id, criado_em);

-- Períodos de caixa -------------------------------------------------------------
create table public.m360_periodos (
  id           uuid primary key default gen_random_uuid(),
  inicio       date not null,
  corte        date,
  status       text not null default 'aberto' check (status in ('aberto','fechado')),
  aberto_em    timestamptz not null default now(),
  fechado_em   timestamptz,
  fechado_por  uuid references auth.users(id),
  check (corte is null or corte >= inicio),
  check ((status = 'aberto') = (corte is null))
);
create unique index m360_um_periodo_aberto on public.m360_periodos ((true)) where status = 'aberto';
create unique index m360_periodo_inicio on public.m360_periodos (inicio);

create or replace function public.m360_rotulo_periodo(p_inicio date, p_corte date)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_corte is not null and date_trunc('month', p_inicio) = date_trunc('month', p_corte)
         and p_inicio = date_trunc('month', p_inicio)::date
         and p_corte = (date_trunc('month', p_inicio) + interval '1 month - 1 day')::date
      then (array['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro',
                  'Outubro','Novembro','Dezembro'])[extract(month from p_inicio)::int] || '/' || extract(year from p_inicio)::int
    else to_char(p_inicio, 'DD/MM/YYYY') || ' a ' || coalesce(to_char(p_corte, 'DD/MM/YYYY'), 'hoje')
  end
$$;

-- Pagamentos (saídas de caixa) ----------------------------------------------------
create table public.m360_pagamentos (
  id                    uuid primary key default gen_random_uuid(),
  valor_centavos        bigint not null check (valor_centavos > 0),
  data_pagamento        date not null,
  hora_pagamento        time,
  forma                 text not null default 'pix'
                          check (forma in ('pix','boleto','transferencia','dinheiro','cartao','debito_automatico','outro')),
  favorecido_nome       text,
  favorecido_doc        text check (favorecido_doc ~ '^([0-9]{11}|[0-9]{14})$'),
  fornecedor_id         uuid references public.m360_fornecedores(id),
  id_transacao          text,
  descricao             text,
  setor                 text check (setor in ('administrativo','financeiro','manutencoes','obras')),
  obra_id               uuid references public.m360_obras(id),
  equipamento_id        uuid references public.m360_equipamentos(id),
  chamado_id            uuid references public.m360_chamados(id),
  comprovante_id        uuid references public.m360_documentos(id),
  origem                text not null default 'comprovante' check (origem in ('comprovante','manual')),
  status                text not null default 'confirmado' check (status in ('confirmado','em_revisao','cancelado')),
  periodo_id            uuid references public.m360_periodos(id),
  periodo_afetado_id    uuid references public.m360_periodos(id),
  retroativo            boolean not null default false,
  retroativo_resolvido_em timestamptz,
  justificativa_manual  text,
  registrado_por        uuid references auth.users(id) default auth.uid(),
  registrado_em         timestamptz not null default now(),
  cancelado_em          timestamptz,
  motivo_cancelamento   text,
  atualizado_em         timestamptz not null default now(),
  check (status <> 'confirmado' or periodo_id is not null)
);
-- A mesma transação (ex.: o mesmo Pix em PDF e em print) só entra uma vez.
create unique index m360_pag_transacao on public.m360_pagamentos (upper(id_transacao))
  where id_transacao is not null and status <> 'cancelado';
create index m360_pag_periodo on public.m360_pagamentos (periodo_id, status);
create index m360_pag_favorecido on public.m360_pagamentos (favorecido_doc, valor_centavos);
create index m360_pag_obra on public.m360_pagamentos (obra_id);
create trigger m360_pag_tocar before update on public.m360_pagamentos
  for each row execute function public.m360_tocar_atualizado();
create trigger m360_pag_historico after insert or update on public.m360_pagamentos
  for each row execute function public.m360_registrar_historico();

-- Período de caixa de um pagamento: pela data efetiva, nunca pelo dia em que foi informado.
create or replace function public.m360_pagamentos_periodo()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_aberto public.m360_periodos; v_fechado public.m360_periodos;
begin
  -- Pagamento de caixa encerrado: valor, data, período e situação ficam congelados.
  if tg_op = 'UPDATE' and old.periodo_id is not null
     and coalesce(current_setting('m360.fechando', true), '') <> 'on'
     and exists (select 1 from public.m360_periodos where id = old.periodo_id and status = 'fechado')
     and (new.valor_centavos, new.data_pagamento, new.periodo_id, new.status)
         is distinct from (old.valor_centavos, old.data_pagamento, old.periodo_id, old.status) then
    raise exception 'Este pagamento pertence a um caixa encerrado: valor, data e situação não podem mudar.';
  end if;
  if tg_op = 'UPDATE' and (new.data_pagamento is not distinct from old.data_pagamento
     and new.periodo_id is not distinct from old.periodo_id and new.status is not distinct from old.status) then
    return new;
  end if;
  if coalesce(current_setting('m360.fechando', true), '') = 'on' then
    return new;  -- movimentação feita pela própria função de fechamento
  end if;
  if new.status = 'cancelado' then return new; end if;
  if tg_op = 'UPDATE' and new.periodo_id is not null and new.periodo_id = old.periodo_id
     and new.data_pagamento is not distinct from old.data_pagamento then
    return new;
  end if;
  select * into v_aberto from public.m360_periodos where status = 'aberto';
  if not found then
    insert into public.m360_periodos (inicio, status)
    values (date_trunc('month', public.m360_hoje())::date, 'aberto')
    returning * into v_aberto;
  end if;
  if new.data_pagamento >= v_aberto.inicio then
    new.periodo_id := v_aberto.id;
    if not new.retroativo then new.periodo_afetado_id := null; end if;
  elsif new.retroativo and new.retroativo_resolvido_em is not null and new.periodo_id = v_aberto.id then
    null; -- retroativo já aceito pelo síndico no caixa aberto
  else
    select * into v_fechado from public.m360_periodos
     where status = 'fechado' and new.data_pagamento between inicio and corte;
    new.retroativo := true;
    new.periodo_afetado_id := v_fechado.id;  -- nulo se anterior ao primeiro caixa
    new.periodo_id := null;
    new.status := 'em_revisao';
  end if;
  return new;
end $$;

create trigger m360_pag_periodo before insert or update on public.m360_pagamentos
  for each row execute function public.m360_pagamentos_periodo();

-- Vínculos documento ↔ pagamento ---------------------------------------------------
create table public.m360_vinculos (
  id               uuid primary key default gen_random_uuid(),
  documento_id     uuid not null references public.m360_documentos(id),
  pagamento_id     uuid not null references public.m360_pagamentos(id),
  valor_centavos   bigint not null check (valor_centavos > 0),
  origem           text not null check (origem in ('automatico','manual')),
  motivo           text not null,
  criado_por       uuid references auth.users(id) default auth.uid(),
  criado_em        timestamptz not null default now(),
  desfeito_em      timestamptz,
  desfeito_por     uuid references auth.users(id),
  motivo_desfazer  text
);
create unique index m360_vinc_ativo on public.m360_vinculos (documento_id, pagamento_id) where desfeito_em is null;
create index m360_vinc_pag on public.m360_vinculos (pagamento_id) where desfeito_em is null;
create index m360_vinc_doc on public.m360_vinculos (documento_id) where desfeito_em is null;
create trigger m360_vinc_historico after insert or update on public.m360_vinculos
  for each row execute function public.m360_registrar_historico();

-- Fila de revisão ---------------------------------------------------------------
create table public.m360_revisoes (
  id             uuid primary key default gen_random_uuid(),
  tipo           text not null check (tipo in
                   ('documento_a_conferir','leitura_falhou','candidatos_multiplos','valor_divergente',
                    'fornecedor_ambiguo','pix_varias_notas','pagamento_parcial','duplicidade_suspeita',
                    'pagamento_retroativo','documento_duplicado')),
  documento_id   uuid references public.m360_documentos(id),
  pagamento_id   uuid references public.m360_pagamentos(id),
  detalhes       jsonb not null default '{}'::jsonb,
  mensagem       text not null,
  criado_em      timestamptz not null default now(),
  resolvido_em   timestamptz,
  resolvido_por  uuid references auth.users(id),
  resolucao      text
);
create index m360_rev_abertas on public.m360_revisoes (criado_em) where resolvido_em is null;
create unique index m360_rev_unica on public.m360_revisoes (tipo, coalesce(documento_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(pagamento_id, '00000000-0000-0000-0000-000000000000'::uuid)) where resolvido_em is null;

-- Fechamentos ----------------------------------------------------------------------
create table public.m360_fechamentos (
  id                         uuid primary key default gen_random_uuid(),
  periodo_id                 uuid not null unique references public.m360_periodos(id),
  chave_idempotencia         text not null unique,
  inicio                     date not null,
  corte                      date not null,
  rotulo                     text not null,
  total_centavos             bigint not null,
  qtd_pagamentos             integer not null,
  qtd_conferidos             integer not null,
  qtd_pendentes              integer not null,
  total_pendente_centavos    bigint not null,
  retrato                    jsonb not null,
  fechado_por                uuid references auth.users(id),
  fechado_em                 timestamptz not null default now(),
  pdf_arquivo_id             uuid references public.m360_arquivos(id),
  zip_arquivo_id             uuid references public.m360_arquivos(id)
);

-- Pendências que atravessam o fechamento (ex.: Pix sem nota) -------------------------
create table public.m360_pendencias (
  id                     uuid primary key default gen_random_uuid(),
  pagamento_id           uuid not null references public.m360_pagamentos(id),
  fechamento_id          uuid not null references public.m360_fechamentos(id),
  tipo                   text not null default 'nota_pendente' check (tipo in ('nota_pendente','nota_parcial','sem_comprovante')),
  justificativa          text not null check (length(btrim(justificativa)) >= 5),
  criada_por             uuid references auth.users(id) default auth.uid(),
  criada_em              timestamptz not null default now(),
  regularizada_em        timestamptz,
  regularizada_por       uuid references auth.users(id),
  documento_regularizador uuid references public.m360_documentos(id),
  unique (pagamento_id, fechamento_id)
);

-- Contratos ------------------------------------------------------------------------
create table public.m360_contratos (
  id                     uuid primary key default gen_random_uuid(),
  documento_id           uuid references public.m360_documentos(id),
  fornecedor_id          uuid references public.m360_fornecedores(id),
  fornecedor_nome        text not null check (length(btrim(fornecedor_nome)) > 0),
  objeto                 text not null check (length(btrim(objeto)) > 0),
  inicio                 date,
  vencimento             date not null,
  antecedencia_dias      integer not null default 30 check (antecedencia_dias between 0 and 365),
  valor_mensal_centavos  bigint check (valor_mensal_centavos >= 0),
  setor                  text check (setor in ('administrativo','financeiro','manutencoes','obras')),
  equipamento_id         uuid references public.m360_equipamentos(id),
  situacao               text not null default 'vigente' check (situacao in ('vigente','renovado','encerrado')),
  observacoes            text,
  criado_por             uuid references auth.users(id) default auth.uid(),
  criado_em              timestamptz not null default now(),
  atualizado_em          timestamptz not null default now(),
  check (inicio is null or vencimento >= inicio)
);
create trigger m360_contr_tocar before update on public.m360_contratos
  for each row execute function public.m360_tocar_atualizado();
create trigger m360_contr_historico after insert or update on public.m360_contratos
  for each row execute function public.m360_registrar_historico();

-- Ideias (dentro de Obras e Melhorias; não criam despesa nem mexem em orçamento) -------
create table public.m360_ideias (
  id             uuid primary key default gen_random_uuid(),
  id_legado      bigint unique,
  texto          text not null check (length(btrim(texto)) > 0),
  categoria      text not null default 'outros'
                   check (categoria in ('melhorias','problemas','automacoes','eventos','fornecedores','outros')),
  expansao_ia    text,
  arquivada      boolean not null default false,
  arquivada_em   timestamptz,
  criado_por     uuid references auth.users(id) default auth.uid(),
  autor_desconhecido boolean not null default false,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
create trigger m360_ideias_tocar before update on public.m360_ideias
  for each row execute function public.m360_tocar_atualizado();

-- RLS: tudo aqui é exclusivo do síndico ---------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['m360_fornecedores','m360_obras','m360_documentos','m360_extracoes','m360_periodos',
                           'm360_pagamentos','m360_vinculos','m360_revisoes','m360_fechamentos','m360_pendencias',
                           'm360_contratos','m360_ideias'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.m360_eh_sindico()) with check (public.m360_eh_sindico())',
                   t || '_sindico', t);
  end loop;
end $$;

-- Fechamentos e pendências não são apagados nem reescritos pelo navegador.
drop policy m360_fechamentos_sindico on public.m360_fechamentos;
create policy m360_fech_ler on public.m360_fechamentos for select to authenticated using (public.m360_eh_sindico());
drop policy m360_pendencias_sindico on public.m360_pendencias;
create policy m360_pend_ler on public.m360_pendencias for select to authenticated using (public.m360_eh_sindico());
drop policy m360_periodos_sindico on public.m360_periodos;
create policy m360_per_ler on public.m360_periodos for select to authenticated using (public.m360_eh_sindico());
drop policy m360_vinculos_sindico on public.m360_vinculos;
create policy m360_vinc_ler on public.m360_vinculos for select to authenticated using (public.m360_eh_sindico());
-- Vínculos, períodos, fechamentos e pendências mudam só pelas funções de 0600.
