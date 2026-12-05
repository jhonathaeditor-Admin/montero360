-- Montero360 v2 · 0300 · Manutenções: equipamentos, chamados, preventivas e checklists
-- Reversão: supabase/rollback/20261205000300_m360_manutencoes.down.sql

create table public.m360_equipamentos (
  id               uuid primary key default gen_random_uuid(),
  nome             text not null check (length(btrim(nome)) > 0),
  categoria        text,
  local            text,
  fabricante       text,
  modelo           text,
  numero_serie     text,
  fornecedor_nome  text,
  instalado_em     date,
  observacoes      text,
  ativo            boolean not null default true,
  criado_por       uuid references auth.users(id) default auth.uid(),
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now()
);
create trigger m360_equipamentos_tocar before update on public.m360_equipamentos
  for each row execute function public.m360_tocar_atualizado();

create table public.m360_chamados (
  id                  uuid primary key default gen_random_uuid(),
  numero              bigint generated always as identity unique,
  id_legado           bigint unique,
  tipo                text not null default 'corretiva'
                        check (tipo in ('corretiva','preventiva','ocorrencia_informal')),
  prioridade          text not null default 'normal' check (prioridade in ('urgente','normal','baixa')),
  local_tipo          text not null default 'area_comum' check (local_tipo in ('area_comum','apartamento')),
  bloco               smallint check (bloco between 1 and 4),
  apto                text,
  area                text,
  equipamento_id      uuid references public.m360_equipamentos(id),
  descricao           text not null check (length(btrim(descricao)) > 0),
  fornecedor_nome     text,
  atribuido_a         uuid references auth.users(id),
  status              text not null default 'aberto'
                        check (status in ('aberto','aguardando_fornecedor','em_execucao','concluido','cancelado')),
  criado_por          uuid references auth.users(id) default auth.uid(),
  autor_desconhecido  boolean not null default false,
  status_legado       text,
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  concluido_em        timestamptz,
  check (id_legado is not null or local_tipo = 'area_comum' or (bloco is not null and apto is not null))
);
create index m360_chamados_status on public.m360_chamados (status, prioridade);
create index m360_chamados_atribuido on public.m360_chamados (atribuido_a);
create index m360_chamados_criado_por on public.m360_chamados (criado_por);
create index m360_chamados_equipamento on public.m360_chamados (equipamento_id);

-- Regras de coluna por perfil (as de linha ficam nas políticas RLS).
create or replace function public.m360_chamados_guarda()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_papel text := public.m360_papel();
begin
  if auth.uid() is null or v_papel = 'sindico' then
    if tg_op = 'UPDATE' then
      if new.status = 'concluido' and old.status <> 'concluido' then new.concluido_em := now(); end if;
      if new.status <> 'concluido' then new.concluido_em := null; end if;
    end if;
    if tg_op = 'INSERT' and new.status = 'concluido' and new.concluido_em is null then
      new.concluido_em := coalesce(new.criado_em, now());
    end if;
    return new;
  end if;
  if v_papel is null then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    new.criado_por := auth.uid();
    new.status := 'aberto';
    new.atribuido_a := null;
    new.fornecedor_nome := null;
    new.autor_desconhecido := false;
    new.id_legado := null;
    new.status_legado := null;
    new.criado_em := now();
    return new;
  end if;
  if v_papel = 'zeladora' and old.atribuido_a = auth.uid() then
    if (new.tipo, new.prioridade, new.local_tipo, new.bloco, new.apto, new.area, new.equipamento_id,
        new.descricao, new.fornecedor_nome, new.atribuido_a, new.criado_por, new.id_legado, new.criado_em)
       is distinct from
       (old.tipo, old.prioridade, old.local_tipo, old.bloco, old.apto, old.area, old.equipamento_id,
        old.descricao, old.fornecedor_nome, old.atribuido_a, old.criado_por, old.id_legado, old.criado_em) then
      raise exception 'A zeladora só pode atualizar o andamento do serviço.' using errcode = '42501';
    end if;
    if new.status = 'cancelado' then
      raise exception 'Somente o síndico cancela chamados.' using errcode = '42501';
    end if;
    if new.status = 'concluido' and old.status <> 'concluido' then new.concluido_em := now(); end if;
    if new.status <> 'concluido' then new.concluido_em := null; end if;
    return new;
  end if;
  raise exception 'Sem permissão para alterar este chamado.' using errcode = '42501';
end $$;

create trigger m360_chamados_guarda before insert or update on public.m360_chamados
  for each row execute function public.m360_chamados_guarda();
create trigger m360_chamados_tocar before update on public.m360_chamados
  for each row execute function public.m360_tocar_atualizado();
create trigger m360_chamados_historico after insert or update on public.m360_chamados
  for each row execute function public.m360_registrar_historico();

create or replace function public.m360_pode_ver_chamado(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.m360_chamados c
     where c.id = p_id
       and (public.m360_eh_sindico()
            or (public.m360_papel() = 'zeladora' and (c.atribuido_a = auth.uid() or c.criado_por = auth.uid()))
            or (public.m360_papel() = 'portaria' and c.criado_por = auth.uid())))
$$;

-- Preventivas ------------------------------------------------------------------
create table public.m360_planos_preventivos (
  id                  uuid primary key default gen_random_uuid(),
  equipamento_id      uuid references public.m360_equipamentos(id),
  titulo              text not null check (length(btrim(titulo)) > 0),
  descricao           text,
  intervalo           integer not null check (intervalo > 0),
  unidade             text not null check (unidade in ('dia','semana','mes','ano')),
  proximo_vencimento  date not null,
  responsavel         text not null default 'zeladora' check (responsavel in ('zeladora','fornecedor','sindico')),
  fornecedor_nome     text,
  checklist           jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist) = 'array'),
  ativo               boolean not null default true,
  criado_por          uuid references auth.users(id) default auth.uid(),
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now()
);
create trigger m360_planos_tocar before update on public.m360_planos_preventivos
  for each row execute function public.m360_tocar_atualizado();
create trigger m360_planos_historico after insert or update on public.m360_planos_preventivos
  for each row execute function public.m360_registrar_historico();

create table public.m360_execucoes_preventivas (
  id             uuid primary key default gen_random_uuid(),
  plano_id       uuid not null references public.m360_planos_preventivos(id),
  data_prevista  date not null,
  executada_em   timestamptz not null default now(),
  executada_por  uuid references auth.users(id) default auth.uid(),
  respostas      jsonb not null default '[]'::jsonb check (jsonb_typeof(respostas) = 'array'),
  observacoes    text,
  criado_em      timestamptz not null default now(),
  unique (plano_id, data_prevista)
);

create or replace function public.m360_somar_intervalo(d date, n integer, unidade text)
returns date language sql immutable set search_path = '' as $$
  select (d + case unidade
                when 'dia' then make_interval(days => n)
                when 'semana' then make_interval(weeks => n)
                when 'mes' then make_interval(months => n)
                when 'ano' then make_interval(years => n) end)::date
$$;

-- Conclui a ocorrência pendente do calendário. Repetir a chamada não duplica nada.
create or replace function public.m360_concluir_preventiva(
  p_plano uuid, p_data_prevista date, p_respostas jsonb default '[]'::jsonb, p_observacoes text default null)
returns public.m360_execucoes_preventivas
language plpgsql security definer set search_path = '' as $$
declare
  v_papel text := public.m360_papel();
  v_plano public.m360_planos_preventivos;
  v_exec public.m360_execucoes_preventivas;
  v_item jsonb;
begin
  if v_papel is null or v_papel not in ('sindico', 'zeladora') then
    raise exception 'Sem permissão para registrar preventivas.' using errcode = '42501';
  end if;
  select * into v_exec from public.m360_execucoes_preventivas
   where plano_id = p_plano and data_prevista = p_data_prevista;
  if found then
    return v_exec;  -- já registrada (clique duplo ou reenvio)
  end if;
  select * into v_plano from public.m360_planos_preventivos where id = p_plano for update;
  if not found or not v_plano.ativo then
    raise exception 'Plano preventivo não encontrado ou inativo.';
  end if;
  -- Depois do bloqueio, confere de novo: um toque duplo simultâneo devolve a mesma execução.
  select * into v_exec from public.m360_execucoes_preventivas
   where plano_id = p_plano and data_prevista = p_data_prevista;
  if found then
    return v_exec;
  end if;
  if p_data_prevista <> v_plano.proximo_vencimento then
    raise exception 'Só a ocorrência pendente (%) pode ser concluída.', to_char(v_plano.proximo_vencimento, 'DD/MM/YYYY');
  end if;
  if jsonb_typeof(coalesce(p_respostas, '[]'::jsonb)) <> 'array' then
    raise exception 'Respostas do checklist inválidas.';
  end if;
  for v_item in select * from jsonb_array_elements(v_plano.checklist) loop
    if not exists (select 1 from jsonb_array_elements(coalesce(p_respostas, '[]'::jsonb)) r
                    where r ->> 'item' = v_item ->> 'id' and (r ? 'ok')) then
      raise exception 'Responda todos os itens do checklist (falta: %).', v_item ->> 'texto';
    end if;
  end loop;
  insert into public.m360_execucoes_preventivas (plano_id, data_prevista, respostas, observacoes, executada_por)
  values (p_plano, p_data_prevista, coalesce(p_respostas, '[]'::jsonb), nullif(btrim(p_observacoes), ''), auth.uid())
  on conflict (plano_id, data_prevista) do nothing
  returning * into v_exec;
  if v_exec.id is null then
    select * into v_exec from public.m360_execucoes_preventivas
     where plano_id = p_plano and data_prevista = p_data_prevista;
    return v_exec;
  end if;
  update public.m360_planos_preventivos
     set proximo_vencimento = public.m360_somar_intervalo(p_data_prevista, intervalo, unidade)
   where id = p_plano;
  return v_exec;
end $$;

-- RLS ---------------------------------------------------------------------------
alter table public.m360_equipamentos enable row level security;
alter table public.m360_chamados enable row level security;
alter table public.m360_planos_preventivos enable row level security;
alter table public.m360_execucoes_preventivas enable row level security;
revoke all on public.m360_equipamentos, public.m360_chamados, public.m360_planos_preventivos,
              public.m360_execucoes_preventivas from anon;

create policy m360_equip_ler on public.m360_equipamentos for select to authenticated using (public.m360_eh_equipe());
create policy m360_equip_gravar on public.m360_equipamentos for all to authenticated
  using (public.m360_eh_sindico()) with check (public.m360_eh_sindico());

create policy m360_cham_ler on public.m360_chamados for select to authenticated
  using (public.m360_eh_sindico()
         or (public.m360_papel() = 'zeladora' and (atribuido_a = auth.uid() or criado_por = auth.uid()))
         or (public.m360_papel() = 'portaria' and criado_por = auth.uid()));
create policy m360_cham_criar on public.m360_chamados for insert to authenticated
  with check (public.m360_eh_equipe());
create policy m360_cham_alterar on public.m360_chamados for update to authenticated
  using (public.m360_eh_sindico() or (public.m360_papel() = 'zeladora' and atribuido_a = auth.uid()))
  with check (public.m360_eh_sindico() or (public.m360_papel() = 'zeladora' and atribuido_a = auth.uid()));
-- Sem exclusão: chamados são cancelados, nunca apagados.

create policy m360_planos_ler on public.m360_planos_preventivos for select to authenticated
  using (public.m360_papel() in ('sindico', 'zeladora'));
create policy m360_planos_gravar on public.m360_planos_preventivos for all to authenticated
  using (public.m360_eh_sindico()) with check (public.m360_eh_sindico());

create policy m360_exec_ler on public.m360_execucoes_preventivas for select to authenticated
  using (public.m360_papel() in ('sindico', 'zeladora'));
-- Inserção somente pela função m360_concluir_preventiva.
