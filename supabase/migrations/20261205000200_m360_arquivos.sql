-- Montero360 v2 · 0200 · Arquivos (Storage privado) e anexos
-- Reversão: supabase/rollback/20261205000200_m360_arquivos.down.sql
-- Os originais nunca são apagados pelo app: não há política de exclusão no Storage.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('m360-operacional', 'm360-operacional', false, 20971520,
     array['image/jpeg','image/png','image/webp','image/heic','image/heif']),
  ('m360-documentos', 'm360-documentos', false, 31457280,
     array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf']),
  ('m360-juridico', 'm360-juridico', false, 31457280,
     array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf']),
  ('m360-entregas', 'm360-entregas', false, 209715200,
     array['application/pdf','application/zip'])
on conflict (id) do nothing;

create table public.m360_arquivos (
  id             uuid primary key default gen_random_uuid(),
  bucket         text not null check (bucket in ('m360-operacional','m360-documentos','m360-juridico','m360-entregas')),
  caminho        text not null,
  nome_original  text not null,
  mime           text not null,
  tamanho        bigint not null check (tamanho > 0),
  sha256         text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  enviado_por    uuid references auth.users(id) default auth.uid(),
  enviado_em     timestamptz not null default now(),
  origem_legado  text,
  unique (bucket, caminho)
);
-- O mesmo arquivo de documento enviado de novo não cria outro registro.
create unique index m360_arquivos_documento_unico on public.m360_arquivos (bucket, sha256)
  where bucket in ('m360-documentos', 'm360-entregas');

create table public.m360_anexos (
  id                    uuid primary key default gen_random_uuid(),
  arquivo_id            uuid references public.m360_arquivos(id),
  entidade              text not null check (entidade in
                          ('chamado','execucao','ocorrencia','documento','obra','equipamento','contrato')),
  entidade_id           uuid not null,
  papel                 text not null default 'foto' check (papel in
                          ('foto_abertura','foto_execucao','evidencia','original','foto','checklist')),
  legado_irrecuperavel  boolean not null default false,
  legado_detalhe        text,
  substituido_por       uuid references public.m360_anexos(id),
  criado_por            uuid references auth.users(id) default auth.uid(),
  criado_em             timestamptz not null default now(),
  check (arquivo_id is not null or legado_irrecuperavel)
);
create index m360_anexos_entidade on public.m360_anexos (entidade, entidade_id);
create index m360_anexos_arquivo on public.m360_anexos (arquivo_id);

alter table public.m360_arquivos enable row level security;
alter table public.m360_anexos enable row level security;
revoke all on public.m360_arquivos, public.m360_anexos from anon;
-- Políticas em 0600, depois que todas as entidades existem.
