-- Montero360 v2 · 0400 · Jurídico: ocorrências por unidade e notificações (exclusivo do síndico)
-- Reversão: supabase/rollback/20261205000400_m360_juridico.down.sql

create table public.m360_ocorrencias (
  id                    uuid primary key default gen_random_uuid(),
  numero                bigint generated always as identity unique,
  id_legado             bigint unique,
  bloco                 smallint not null check (bloco between 1 and 4),
  apto                  text not null check (length(btrim(apto)) between 1 and 12),
  unidade               text generated always as (bloco::text || '-' || upper(btrim(apto))) stored,
  data_fato             timestamptz,
  data_fato_aproximada  boolean not null default false,
  data_registro         timestamptz not null default now(),
  categoria             text not null check (categoria in ('barulho','animais','estacionamento','conduta','outros')),
  acao                  text not null default 'aviso_whatsapp'
                          check (acao in ('aviso_whatsapp','notificacao','multa','nenhuma')),
  multa_centavos        bigint check (multa_centavos >= 0),
  descricao             text not null check (length(btrim(descricao)) > 0),
  nota_interna          text,
  status                text not null default 'aberta' check (status in ('aberta','notificada','multada','resolvida')),
  status_legado         text,
  enviado_juridico      boolean not null default false,
  enviado_juridico_em   timestamptz,
  duplicata_de          uuid references public.m360_ocorrencias(id),
  criado_por            uuid references auth.users(id) default auth.uid(),
  autor_desconhecido    boolean not null default false,
  criado_em             timestamptz not null default now(),
  atualizado_em         timestamptz not null default now(),
  check (duplicata_de is null or duplicata_de <> id)
);
create index m360_ocorr_unidade on public.m360_ocorrencias (unidade, data_fato);
create index m360_ocorr_status on public.m360_ocorrencias (status);

create or replace function public.m360_ocorrencias_ajustar()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.enviado_juridico and (tg_op = 'INSERT' or not old.enviado_juridico) and new.enviado_juridico_em is null then
    new.enviado_juridico_em := now();
  end if;
  if not new.enviado_juridico then
    new.enviado_juridico_em := null;
  end if;
  if new.acao <> 'multa' then
    new.multa_centavos := null;
  end if;
  return new;
end $$;

create trigger m360_ocorr_ajustar before insert or update on public.m360_ocorrencias
  for each row execute function public.m360_ocorrencias_ajustar();
create trigger m360_ocorr_tocar before update on public.m360_ocorrencias
  for each row execute function public.m360_tocar_atualizado();
create trigger m360_ocorr_historico after insert or update on public.m360_ocorrencias
  for each row execute function public.m360_registrar_historico();

create table public.m360_notificacoes (
  id              uuid primary key default gen_random_uuid(),
  ocorrencia_id   uuid not null references public.m360_ocorrencias(id),
  tipo            text not null check (tipo in ('aviso_whatsapp','notificacao','multa','resposta_morador','envio_juridico','outro')),
  data            date not null default public.m360_hoje(),
  descricao       text,
  valor_centavos  bigint check (valor_centavos >= 0),
  prazo           date,
  acompanhar      boolean not null default true,
  concluida_em    timestamptz,
  criado_por      uuid references auth.users(id) default auth.uid(),
  criado_em       timestamptz not null default now()
);
create index m360_notif_ocorr on public.m360_notificacoes (ocorrencia_id);
create trigger m360_notif_historico after insert or update on public.m360_notificacoes
  for each row execute function public.m360_registrar_historico();

-- Reincidência: fatos distintos por unidade (registros marcados como duplicata não contam).
create or replace view public.m360_v_unidades_ocorrencias with (security_invoker = true) as
  select o.bloco, upper(btrim(o.apto)) as apto, o.unidade,
         count(*) filter (where o.duplicata_de is null) as fatos,
         count(*) filter (where o.duplicata_de is not null) as duplicatas,
         max(o.data_fato) as ultimo_fato
    from public.m360_ocorrencias o
   group by o.bloco, upper(btrim(o.apto)), o.unidade;

-- Possível registro do mesmo fato: mesma unidade e categoria, até 6 horas de diferença.
create or replace function public.m360_possiveis_duplicatas(
  p_bloco smallint, p_apto text, p_categoria text, p_data_fato timestamptz, p_ignorar uuid default null)
returns setof public.m360_ocorrencias language sql stable security invoker set search_path = '' as $$
  select o.* from public.m360_ocorrencias o
   where o.bloco = p_bloco and upper(btrim(o.apto)) = upper(btrim(p_apto))
     and o.categoria = p_categoria and o.duplicata_de is null
     and (p_ignorar is null or o.id <> p_ignorar)
     and o.data_fato between p_data_fato - interval '6 hours' and p_data_fato + interval '6 hours'
   order by o.data_fato
$$;

alter table public.m360_ocorrencias enable row level security;
alter table public.m360_notificacoes enable row level security;
revoke all on public.m360_ocorrencias, public.m360_notificacoes, public.m360_v_unidades_ocorrencias from anon;

create policy m360_ocorr_sindico on public.m360_ocorrencias for all to authenticated
  using (public.m360_eh_sindico()) with check (public.m360_eh_sindico());
create policy m360_notif_sindico on public.m360_notificacoes for all to authenticated
  using (public.m360_eh_sindico()) with check (public.m360_eh_sindico());
