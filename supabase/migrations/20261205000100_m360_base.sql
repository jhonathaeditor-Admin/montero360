-- Montero360 v2 · 0100 · Base: perfis, papéis, histórico e utilitários
-- Aditiva: não altera tabelas do app antigo nem do Vagas Montero.
-- Reversão: supabase/rollback/20261205000100_m360_base.down.sql

create extension if not exists pgcrypto with schema extensions;
create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------------------
-- Utilitários
-- ---------------------------------------------------------------------------

-- Data de hoje no horário do condomínio (Maringá segue America/Sao_Paulo).
create or replace function public.m360_hoje()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

create or replace function public.m360_so_digitos(t text)
returns text language sql immutable set search_path = '' as $$
  select nullif(regexp_replace(coalesce(t, ''), '\D', '', 'g'), '')
$$;

-- Nome normalizado para comparação (sem acento, minúsculo, sem pontuação).
create or replace function public.m360_normalizar_nome(t text)
returns text language sql immutable set search_path = '' as $$
  select nullif(btrim(regexp_replace(lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, ''))),
                                     '[^a-z0-9]+', ' ', 'g')), '')
$$;

create or replace function public.m360_tocar_atualizado()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.atualizado_em := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Perfis de acesso (contas ficam no Supabase Auth; o papel fica aqui)
-- ---------------------------------------------------------------------------
create table public.m360_perfis (
  user_id            uuid primary key references auth.users(id) on delete cascade,
  papel              text not null check (papel in ('sindico', 'zeladora', 'portaria')),
  nome               text not null check (length(btrim(nome)) > 0),
  login              text unique check (login ~ '^[a-z0-9._-]{3,40}$'),
  ativo              boolean not null default true,
  deve_trocar_senha  boolean not null default true,
  id_legado          bigint unique,
  criado_em          timestamptz not null default now(),
  atualizado_em      timestamptz not null default now()
);
comment on table public.m360_perfis is 'Montero360: papel de cada conta do Supabase Auth. Sem senha aqui.';

create trigger m360_perfis_tocar before update on public.m360_perfis
  for each row execute function public.m360_tocar_atualizado();

-- Papel efetivo da sessão: nulo se a conta está inativa ou ainda precisa trocar a senha.
create or replace function public.m360_papel()
returns text language sql stable security definer set search_path = '' as $$
  select p.papel from public.m360_perfis p
   where p.user_id = auth.uid() and p.ativo and not p.deve_trocar_senha
$$;

create or replace function public.m360_eh_sindico()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.m360_papel() = 'sindico', false)
$$;

create or replace function public.m360_eh_equipe()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.m360_papel() is not null
$$;

-- Perfil da própria sessão (inclusive quando ainda precisa trocar a senha).
create or replace function public.m360_meu_perfil()
returns table (user_id uuid, papel text, nome text, login text, ativo boolean, deve_trocar_senha boolean)
language sql stable security definer set search_path = '' as $$
  select p.user_id, p.papel, p.nome, p.login, p.ativo, p.deve_trocar_senha
    from public.m360_perfis p where p.user_id = auth.uid()
$$;

-- Troca de senha pelo próprio usuário libera o acesso (senha temporária deixa de valer).
create or replace function public.m360_ao_trocar_senha()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password then
    update public.m360_perfis set deve_trocar_senha = false where user_id = new.id;
  end if;
  return new;
end $$;

create trigger m360_ao_trocar_senha after update of encrypted_password on auth.users
  for each row execute function public.m360_ao_trocar_senha();

alter table public.m360_perfis enable row level security;
create policy m360_perfis_ler on public.m360_perfis for select to authenticated
  using (user_id = auth.uid() or public.m360_eh_sindico());
-- Gravação de perfis só pela função administrativa (service role), nunca pelo navegador.

-- Lista enxuta da equipe para atribuição de chamados (sem dados sensíveis).
create or replace function public.m360_equipe()
returns table (user_id uuid, papel text, nome text)
language sql stable security definer set search_path = '' as $$
  select p.user_id, p.papel, p.nome from public.m360_perfis p
   where p.ativo and public.m360_eh_equipe()
   order by p.papel, p.nome
$$;

-- ---------------------------------------------------------------------------
-- Histórico genérico de alterações (autoria e correções)
-- ---------------------------------------------------------------------------
create table public.m360_historico (
  id          bigint generated always as identity primary key,
  tabela      text not null,
  registro_id uuid not null,
  acao        text not null check (acao in ('criado', 'alterado', 'excluido')),
  mudancas    jsonb,
  por         uuid default auth.uid(),
  em          timestamptz not null default now()
);
create index m360_historico_registro on public.m360_historico (tabela, registro_id, em);

create or replace function public.m360_registrar_historico()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb; v_new jsonb; v_diff jsonb := '{}'::jsonb; k text;
begin
  if tg_op = 'INSERT' then
    insert into public.m360_historico (tabela, registro_id, acao)
    values (tg_table_name, new.id, 'criado');
    return new;
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old); v_new := to_jsonb(new);
    for k in select jsonb_object_keys(v_new) loop
      if k <> 'atualizado_em' and (v_old -> k) is distinct from (v_new -> k) then
        v_diff := v_diff || jsonb_build_object(k, jsonb_build_object('de', v_old -> k, 'para', v_new -> k));
      end if;
    end loop;
    if v_diff <> '{}'::jsonb then
      insert into public.m360_historico (tabela, registro_id, acao, mudancas)
      values (tg_table_name, new.id, 'alterado', v_diff);
    end if;
    return new;
  else
    insert into public.m360_historico (tabela, registro_id, acao, mudancas)
    values (tg_table_name, old.id, 'excluido', to_jsonb(old));
    return old;
  end if;
end $$;

alter table public.m360_historico enable row level security;
-- Política de leitura definida em 0600 (depende de chamados).

-- ---------------------------------------------------------------------------
-- Configuração (parâmetros ajustáveis pelo síndico)
-- ---------------------------------------------------------------------------
create table public.m360_config (
  chave text primary key,
  valor jsonb not null,
  descricao text
);
insert into public.m360_config (chave, valor, descricao) values
  ('condominio', '{"nome":"Condomínio Spazio Montero","cidade":"Maringá - PR","blocos":4,"unidades":256}', 'Identificação usada nos relatórios'),
  ('associacao_janela_dias', '{"antes_emissao":7,"depois_emissao":120}', 'Janela de datas para associar nota e pagamento'),
  ('fuso', '"America/Sao_Paulo"', 'Fuso horário do condomínio');

alter table public.m360_config enable row level security;
create policy m360_config_ler on public.m360_config for select to authenticated using (public.m360_eh_equipe());
create policy m360_config_gravar on public.m360_config for all to authenticated
  using (public.m360_eh_sindico()) with check (public.m360_eh_sindico());

revoke all on public.m360_perfis, public.m360_historico, public.m360_config from anon;
