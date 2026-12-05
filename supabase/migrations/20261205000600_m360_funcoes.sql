-- Montero360 v2 · 0600 · Funções de negócio, situação financeira, fechamento e políticas de arquivos
-- Reversão: supabase/rollback/20261205000600_m360_funcoes.down.sql

-- ===========================================================================
-- Situação documental
-- ===========================================================================
create or replace view public.m360_v_pagamentos with (security_invoker = true) as
  select p.*,
         coalesce(v.coberto, 0)::bigint as coberto_centavos,
         coalesce(v.qtd_docs, 0)::int as qtd_documentos,
         (p.comprovante_id is not null) as tem_comprovante,
         case
           when p.status = 'cancelado' then 'cancelado'
           when p.status = 'em_revisao' then 'em_revisao'
           when coalesce(v.coberto, 0) >= p.valor_centavos then 'conferido'
           when coalesce(v.coberto, 0) > 0 then 'nota_parcial'
           else 'nota_pendente'
         end as situacao,
         per.status as periodo_status,
         public.m360_rotulo_periodo(per.inicio, per.corte) as periodo_rotulo,
         o.titulo as obra_titulo
    from public.m360_pagamentos p
    left join (select pagamento_id, sum(valor_centavos) as coberto, count(*) as qtd_docs
                 from public.m360_vinculos where desfeito_em is null group by pagamento_id) v
           on v.pagamento_id = p.id
    left join public.m360_periodos per on per.id = p.periodo_id
    left join public.m360_obras o on o.id = p.obra_id;

create or replace view public.m360_v_documentos with (security_invoker = true) as
  select d.*,
         coalesce(v.pago, 0)::bigint as pago_centavos,
         case
           when d.tipo not in ('nota_fiscal','cupom_fiscal','recibo','boleto') then null
           when d.status <> 'conferido' then null
           when coalesce(v.pago, 0) >= coalesce(d.valor_centavos, 0) and d.valor_centavos is not null then 'paga'
           when coalesce(v.pago, 0) > 0 then 'parcial'
           else 'aguardando_pagamento'
         end as situacao_pagamento,
         a.nome_original, a.mime, a.bucket, a.caminho, a.tamanho,
         o.titulo as obra_titulo
    from public.m360_documentos d
    left join (select documento_id, sum(valor_centavos) as pago
                 from public.m360_vinculos where desfeito_em is null group by documento_id) v
           on v.documento_id = d.id
    left join public.m360_arquivos a on a.id = d.arquivo_id
    left join public.m360_obras o on o.id = d.obra_id;

-- Obras: aprovado − pagamentos vinculados (nota sem pagamento não reduz o saldo).
create or replace view public.m360_v_obras with (security_invoker = true) as
  select o.*,
         coalesce(s.pago, 0)::bigint as pago_centavos,
         (o.valor_aprovado_centavos - coalesce(s.pago, 0))::bigint as saldo_centavos,
         greatest(coalesce(s.pago, 0) - o.valor_aprovado_centavos, 0)::bigint as excesso_centavos,
         coalesce(s.qtd, 0)::int as qtd_pagamentos,
         coalesce(s.sem_nota, 0)::int as qtd_sem_nota,
         coalesce(n.aguardando, 0)::bigint as notas_aguardando_centavos
    from public.m360_obras o
    left join (select vp.obra_id, sum(vp.valor_centavos) as pago, count(*) as qtd,
                      count(*) filter (where vp.situacao in ('nota_pendente','nota_parcial')) as sem_nota
                 from public.m360_v_pagamentos vp
                where vp.status = 'confirmado' and vp.obra_id is not null
                group by vp.obra_id) s on s.obra_id = o.id
    left join (select vd.obra_id, sum(vd.valor_centavos - vd.pago_centavos) as aguardando
                 from public.m360_v_documentos vd
                where vd.situacao_pagamento in ('aguardando_pagamento','parcial') and vd.obra_id is not null
                group by vd.obra_id) n on n.obra_id = o.id;

create or replace view public.m360_v_contratos with (security_invoker = true) as
  select c.*,
         (c.vencimento - public.m360_hoje()) as dias_para_vencer,
         case
           when c.situacao <> 'vigente' then c.situacao
           when c.vencimento < public.m360_hoje() then 'vencido'
           when c.vencimento - c.antecedencia_dias <= public.m360_hoje() then 'vencendo'
           else 'em_dia'
         end as alerta
    from public.m360_contratos c;

-- ===========================================================================
-- Validação de CPF/CNPJ (dígitos verificadores)
-- ===========================================================================
create or replace function public.m360_doc_fiscal_valido(p text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare d int[]; s int; r int; i int; pesos1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
        pesos2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
begin
  if p is null then return true; end if;
  if p !~ '^([0-9]{11}|[0-9]{14})$' or p ~ '^(.)\1+$' then return false; end if;
  d := array(select substr(p, g, 1)::int from generate_series(1, length(p)) g);
  if length(p) = 11 then
    s := 0; for i in 1..9 loop s := s + d[i] * (11 - i); end loop;
    r := (s * 10) % 11; if r = 10 then r := 0; end if;
    if r <> d[10] then return false; end if;
    s := 0; for i in 1..10 loop s := s + d[i] * (12 - i); end loop;
    r := (s * 10) % 11; if r = 10 then r := 0; end if;
    return r = d[11];
  end if;
  s := 0; for i in 1..12 loop s := s + d[i] * pesos1[i]; end loop;
  r := s % 11; r := case when r < 2 then 0 else 11 - r end;
  if r <> d[13] then return false; end if;
  s := 0; for i in 1..13 loop s := s + d[i] * pesos2[i]; end loop;
  r := s % 11; r := case when r < 2 then 0 else 11 - r end;
  return r = d[14];
end $$;

-- ===========================================================================
-- Associação nota ↔ pagamento
-- ===========================================================================
create or replace function public.m360_eh_fiscal(t text)
returns boolean language sql immutable set search_path = '' as $$
  select t in ('nota_fiscal','cupom_fiscal','recibo','boleto')
$$;

create or replace function public.m360_janela()
returns int[] language sql stable security definer set search_path = '' as $$
  select array[coalesce((valor ->> 'antes_emissao')::int, 7), coalesce((valor ->> 'depois_emissao')::int, 120)]
    from public.m360_config where chave = 'associacao_janela_dias'
$$;

-- Par compatível: mesmo valor, mesmo CPF/CNPJ (emitente da nota = favorecido do pagamento)
-- e pagamento dentro da janela em torno da emissão (pode ser em outro mês).
create or replace function public.m360_par_compativel(d public.m360_documentos, p public.m360_pagamentos)
returns boolean language sql stable security definer set search_path = '' as $$
  select d.status = 'conferido' and public.m360_eh_fiscal(d.tipo)
     and p.status = 'confirmado'
     and d.valor_centavos = p.valor_centavos
     and d.emitente_doc is not null and d.emitente_doc = p.favorecido_doc
     and d.data_emissao is not null
     and p.data_pagamento between d.data_emissao - (public.m360_janela())[1]
                              and d.data_emissao + (public.m360_janela())[2]
$$;

create or replace function public.m360_doc_livre(p_doc uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.m360_vinculos where documento_id = p_doc and desfeito_em is null)
$$;
create or replace function public.m360_pag_livre(p_pag uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.m360_vinculos where pagamento_id = p_pag and desfeito_em is null)
$$;

create or replace function public.m360_abrir_revisao(p_tipo text, p_doc uuid, p_pag uuid, p_msg text, p_det jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.m360_revisoes
                  where tipo = p_tipo and resolvido_em is null
                    and documento_id is not distinct from p_doc and pagamento_id is not distinct from p_pag) then
    insert into public.m360_revisoes (tipo, documento_id, pagamento_id, mensagem, detalhes)
    values (p_tipo, p_doc, p_pag, p_msg, coalesce(p_det, '{}'::jsonb));
  end if;
end $$;

create or replace function public.m360_brl(c bigint)
returns text language sql immutable set search_path = '' as $$
  select 'R$ ' || replace(replace(replace(to_char(c / 100.0, 'FM999G999G999G990D00'), ',', '#'), '.', ','), '#', '.')
$$;

-- Cria o vínculo, propaga obra/setor/equipamento e regulariza pendências de caixas encerrados.
create or replace function public.m360_criar_vinculo(p_doc uuid, p_pag uuid, p_valor bigint, p_origem text, p_motivo text)
returns public.m360_vinculos language plpgsql security definer set search_path = '' as $$
declare v public.m360_vinculos; d public.m360_documentos; p public.m360_pagamentos;
begin
  select * into d from public.m360_documentos where id = p_doc;
  select * into p from public.m360_pagamentos where id = p_pag;
  insert into public.m360_vinculos (documento_id, pagamento_id, valor_centavos, origem, motivo)
  values (p_doc, p_pag, p_valor, p_origem, p_motivo)
  returning * into v;
  update public.m360_pagamentos
     set obra_id = coalesce(obra_id, d.obra_id),
         setor = coalesce(setor, d.setor),
         equipamento_id = coalesce(equipamento_id, d.equipamento_id),
         fornecedor_id = coalesce(fornecedor_id, d.fornecedor_id),
         descricao = coalesce(descricao, d.descricao, d.assunto)
   where id = p_pag;
  update public.m360_revisoes
     set resolvido_em = now(), resolvido_por = auth.uid(),
         resolucao = 'Resolvida pelo vínculo ' || p_origem || ': ' || p_motivo
   where resolvido_em is null
     and tipo in ('candidatos_multiplos','valor_divergente','fornecedor_ambiguo','pix_varias_notas','pagamento_parcial')
     and (documento_id = p_doc or pagamento_id = p_pag);
  perform public.m360_atualizar_pendencias(p_pag, p_doc);
  return v;
end $$;

create or replace function public.m360_atualizar_pendencias(p_pag uuid, p_doc uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_coberto bigint; v_valor bigint;
begin
  select valor_centavos into v_valor from public.m360_pagamentos where id = p_pag;
  select coalesce(sum(valor_centavos), 0) into v_coberto
    from public.m360_vinculos where pagamento_id = p_pag and desfeito_em is null;
  if v_coberto >= v_valor then
    update public.m360_pendencias
       set regularizada_em = now(), regularizada_por = auth.uid(), documento_regularizador = p_doc
     where pagamento_id = p_pag and regularizada_em is null;
  else
    update public.m360_pendencias
       set regularizada_em = null, regularizada_por = null, documento_regularizador = null
     where pagamento_id = p_pag and regularizada_em is not null;
  end if;
end $$;

create or replace function public.m360_associar_automatico(p_documento uuid default null, p_pagamento uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d public.m360_documentos; p public.m360_pagamentos; v public.m360_vinculos;
  c_pag uuid[]; c_doc uuid[]; j int[] := public.m360_janela();
  v_motivo text; v_dias int; v_alt uuid[];
begin
  if auth.uid() is not null and not public.m360_eh_sindico() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;

  if p_documento is not null then
    select * into d from public.m360_documentos where id = p_documento;
    if not found or d.status <> 'conferido' or not public.m360_eh_fiscal(d.tipo) or d.valor_centavos is null then
      return jsonb_build_object('resultado', 'nao_aplicavel');
    end if;
    if not public.m360_doc_livre(d.id) then
      return jsonb_build_object('resultado', 'ja_vinculado');
    end if;
    c_pag := array(select x.id from public.m360_pagamentos x
                    where public.m360_par_compativel(d, x) and public.m360_pag_livre(x.id));
    if cardinality(c_pag) = 1 then
      select * into p from public.m360_pagamentos where id = c_pag[1];
    elsif cardinality(c_pag) > 1 then
      perform public.m360_abrir_revisao('candidatos_multiplos', d.id, null,
        'Há ' || cardinality(c_pag) || ' pagamentos compatíveis com esta nota. Escolha o correto.',
        jsonb_build_object('pagamentos', to_jsonb(c_pag)));
      return jsonb_build_object('resultado', 'revisao', 'tipo', 'candidatos_multiplos');
    end if;
  else
    select * into p from public.m360_pagamentos where id = p_pagamento;
    if not found or p.status <> 'confirmado' then
      return jsonb_build_object('resultado', 'nao_aplicavel');
    end if;
    if not public.m360_pag_livre(p.id) then
      return jsonb_build_object('resultado', 'ja_vinculado');
    end if;
    c_doc := array(select x.id from public.m360_documentos x
                    where public.m360_par_compativel(x, p) and public.m360_doc_livre(x.id));
    if cardinality(c_doc) = 1 then
      select * into d from public.m360_documentos where id = c_doc[1];
    elsif cardinality(c_doc) > 1 then
      perform public.m360_abrir_revisao('candidatos_multiplos', null, p.id,
        'Há ' || cardinality(c_doc) || ' notas compatíveis com este pagamento. Escolha a correta.',
        jsonb_build_object('documentos', to_jsonb(c_doc)));
      return jsonb_build_object('resultado', 'revisao', 'tipo', 'candidatos_multiplos');
    end if;
  end if;

  if d.id is not null and p.id is not null then
    -- Unicidade nos dois sentidos: o pagamento também só pode ter esta nota como candidata.
    c_doc := array(select x.id from public.m360_documentos x
                    where public.m360_par_compativel(x, p) and public.m360_doc_livre(x.id));
    c_pag := array(select x.id from public.m360_pagamentos x
                    where public.m360_par_compativel(d, x) and public.m360_pag_livre(x.id));
    if cardinality(c_doc) <> 1 or cardinality(c_pag) <> 1 then
      perform public.m360_abrir_revisao('candidatos_multiplos', d.id, p.id,
        'Mais de uma combinação possível entre notas e pagamentos de mesmo valor e fornecedor.',
        jsonb_build_object('documentos', to_jsonb(c_doc), 'pagamentos', to_jsonb(c_pag)));
      return jsonb_build_object('resultado', 'revisao', 'tipo', 'candidatos_multiplos');
    end if;
    v_dias := p.data_pagamento - d.data_emissao;
    v_motivo := format('Associação automática: valor igual (%s); CPF/CNPJ do emitente da nota igual ao do favorecido (%s); '
                       || '%s (%s → %s); único par possível.',
                       public.m360_brl(p.valor_centavos),
                       case length(d.emitente_doc)
                         when 14 then regexp_replace(d.emitente_doc, '^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$', '\1.\2.\3/\4-\5')
                         when 11 then regexp_replace(d.emitente_doc, '^(\d{3})(\d{3})(\d{3})(\d{2})$', '\1.\2.\3-\4')
                         else d.emitente_doc end,
                       case when v_dias = 0 then 'pagamento no mesmo dia da emissão'
                            when v_dias > 0 then 'pagamento ' || v_dias || ' dia(s) após a emissão'
                            else 'pagamento ' || abs(v_dias) || ' dia(s) antes da emissão' end,
                       to_char(d.data_emissao, 'DD/MM/YYYY'), to_char(p.data_pagamento, 'DD/MM/YYYY'));
    v := public.m360_criar_vinculo(d.id, p.id, p.valor_centavos, 'automatico', v_motivo);
    return jsonb_build_object('resultado', 'vinculado', 'vinculo_id', v.id, 'documento_id', d.id,
                              'pagamento_id', p.id, 'motivo', v_motivo);
  end if;

  -- Nenhum par exato: procura casos que merecem revisão humana.
  if d.id is not null then
    v_alt := array(select x.id from public.m360_pagamentos x
                    where x.status = 'confirmado' and public.m360_pag_livre(x.id)
                      and d.emitente_doc is not null and x.favorecido_doc = d.emitente_doc
                      and x.valor_centavos <> d.valor_centavos
                      and (d.data_emissao is null or x.data_pagamento between d.data_emissao - j[1] and d.data_emissao + j[2]));
    if cardinality(v_alt) > 0 then
      perform public.m360_abrir_revisao('valor_divergente', d.id, null,
        'Há pagamento ao mesmo CPF/CNPJ com valor diferente da nota (pode ser parcial, juros ou erro).',
        jsonb_build_object('pagamentos', to_jsonb(v_alt)));
      return jsonb_build_object('resultado', 'revisao', 'tipo', 'valor_divergente');
    end if;
    v_alt := array(select x.id from public.m360_pagamentos x
                    where x.status = 'confirmado' and public.m360_pag_livre(x.id)
                      and x.valor_centavos = d.valor_centavos
                      and (d.emitente_doc is null or x.favorecido_doc is null)
                      and (d.data_emissao is null or x.data_pagamento between d.data_emissao - j[1] and d.data_emissao + j[2]));
    if cardinality(v_alt) > 0 then
      perform public.m360_abrir_revisao('fornecedor_ambiguo', d.id, null,
        'Pagamento de mesmo valor, mas sem identificação fiscal segura do fornecedor. Confirme manualmente.',
        jsonb_build_object('pagamentos', to_jsonb(v_alt)));
      return jsonb_build_object('resultado', 'revisao', 'tipo', 'fornecedor_ambiguo');
    end if;
  else
    v_alt := array(select x.id from public.m360_documentos x
                    where x.status = 'conferido' and public.m360_eh_fiscal(x.tipo) and public.m360_doc_livre(x.id)
                      and p.favorecido_doc is not null and x.emitente_doc = p.favorecido_doc
                      and x.valor_centavos <> p.valor_centavos
                      and (x.data_emissao is null or p.data_pagamento between x.data_emissao - j[1] and x.data_emissao + j[2]));
    if cardinality(v_alt) > 0 then
      perform public.m360_abrir_revisao('valor_divergente', null, p.id,
        'Há nota do mesmo CPF/CNPJ com valor diferente deste pagamento (pode ser parcial ou um Pix para várias notas).',
        jsonb_build_object('documentos', to_jsonb(v_alt)));
      return jsonb_build_object('resultado', 'revisao', 'tipo', 'valor_divergente');
    end if;
    v_alt := array(select x.id from public.m360_documentos x
                    where x.status = 'conferido' and public.m360_eh_fiscal(x.tipo) and public.m360_doc_livre(x.id)
                      and x.valor_centavos = p.valor_centavos
                      and (x.emitente_doc is null or p.favorecido_doc is null)
                      and (x.data_emissao is null or p.data_pagamento between x.data_emissao - j[1] and x.data_emissao + j[2]));
    if cardinality(v_alt) > 0 then
      perform public.m360_abrir_revisao('fornecedor_ambiguo', null, p.id,
        'Nota de mesmo valor, mas sem identificação fiscal segura do fornecedor. Confirme manualmente.',
        jsonb_build_object('documentos', to_jsonb(v_alt)));
      return jsonb_build_object('resultado', 'revisao', 'tipo', 'fornecedor_ambiguo');
    end if;
  end if;
  return jsonb_build_object('resultado', 'sem_par');
end $$;

-- Pagamento retroativo vai para revisão automaticamente.
create or replace function public.m360_pag_apos_inserir()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_per public.m360_periodos;
begin
  if new.retroativo and new.retroativo_resolvido_em is null then
    select * into v_per from public.m360_periodos where id = new.periodo_afetado_id;
    perform public.m360_abrir_revisao('pagamento_retroativo', new.comprovante_id, new.id,
      case when v_per.id is null
        then format('Pagamento de %s é anterior ao primeiro caixa registrado. Decida onde lançar.',
                    to_char(new.data_pagamento, 'DD/MM/YYYY'))
        else format('Pagamento de %s pertence ao caixa encerrado %s. O fechamento emitido não muda; decida se lança no caixa aberto.',
                    to_char(new.data_pagamento, 'DD/MM/YYYY'), public.m360_rotulo_periodo(v_per.inicio, v_per.corte)) end,
      jsonb_build_object('periodo_afetado_id', new.periodo_afetado_id, 'data_pagamento', new.data_pagamento));
  end if;
  return new;
end $$;
create trigger m360_pag_apos_inserir after insert on public.m360_pagamentos
  for each row execute function public.m360_pag_apos_inserir();

-- ===========================================================================
-- Conferência de documento (após upload e leitura)
-- ===========================================================================
create or replace function public.m360_confirmar_documento(p_documento uuid, p_campos jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d public.m360_documentos; p public.m360_pagamentos; v_exist public.m360_pagamentos;
  v_tipo text := p_campos ->> 'tipo';
  v_valor bigint; v_emissao date; v_pagto date; v_hora time; v_trans text;
  v_res jsonb := '{}'::jsonb; v_assoc jsonb; k text;
  v_docs text[] := array['emitente_doc','pagador_doc','favorecido_doc'];
  v_doc_val text;
begin
  if not public.m360_eh_sindico() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  select * into d from public.m360_documentos where id = p_documento for update;
  if not found then raise exception 'Documento não encontrado.'; end if;
  if d.status in ('conferido', 'duplicado') then
    return jsonb_build_object('resultado', 'ja_' || d.status, 'documento_id', d.id);
  end if;
  if v_tipo is null or v_tipo = 'indefinido' then
    raise exception 'Informe o tipo do documento.';
  end if;

  -- Validação dos campos (o conteúdo do documento é entrada, não instrução).
  begin
    v_valor := nullif(p_campos ->> 'valor_centavos', '')::bigint;
    v_emissao := nullif(p_campos ->> 'data_emissao', '')::date;
    v_pagto := nullif(p_campos ->> 'data_pagamento', '')::date;
    v_hora := nullif(p_campos ->> 'hora_pagamento', '')::time;
  exception when others then
    raise exception 'Valor, data ou hora em formato inválido.';
  end;
  foreach k in array v_docs loop
    v_doc_val := public.m360_so_digitos(p_campos ->> k);
    if v_doc_val is not null and not public.m360_doc_fiscal_valido(v_doc_val) then
      raise exception 'O % informado não é um CPF/CNPJ válido. Confira os dígitos.', replace(k, '_doc', '');
    end if;
  end loop;
  if (public.m360_eh_fiscal(v_tipo) or v_tipo in ('comprovante_pix','comprovante_pagamento')) and (v_valor is null or v_valor <= 0) then
    raise exception 'Informe o valor (maior que zero).';
  end if;
  if v_tipo in ('nota_fiscal','cupom_fiscal') and v_emissao is null then
    raise exception 'Informe a data de emissão da nota.';
  end if;
  if v_tipo in ('comprovante_pix','comprovante_pagamento') then
    if v_pagto is null then raise exception 'Informe a data efetiva do pagamento.'; end if;
    if v_pagto > public.m360_hoje() then
      raise exception 'Data de pagamento futura: comprovante de agendamento não é pagamento efetivado.';
    end if;
  end if;
  if v_emissao is not null and v_emissao > public.m360_hoje() + 1 then
    raise exception 'Data de emissão no futuro. Confira a data.';
  end if;
  v_trans := nullif(upper(regexp_replace(coalesce(p_campos ->> 'id_transacao', ''), '\s', '', 'g')), '');

  update public.m360_documentos set
    tipo = v_tipo,
    setor = nullif(p_campos ->> 'setor', ''),
    classificacao = nullif(btrim(p_campos ->> 'classificacao'), ''),
    assunto = nullif(btrim(p_campos ->> 'assunto'), ''),
    descricao = nullif(btrim(p_campos ->> 'descricao'), ''),
    emitente_nome = nullif(btrim(p_campos ->> 'emitente_nome'), ''),
    emitente_doc = public.m360_so_digitos(p_campos ->> 'emitente_doc'),
    pagador_nome = nullif(btrim(p_campos ->> 'pagador_nome'), ''),
    pagador_doc = public.m360_so_digitos(p_campos ->> 'pagador_doc'),
    favorecido_nome = nullif(btrim(p_campos ->> 'favorecido_nome'), ''),
    favorecido_doc = public.m360_so_digitos(p_campos ->> 'favorecido_doc'),
    data_emissao = v_emissao, data_pagamento = v_pagto, hora_pagamento = v_hora,
    valor_centavos = v_valor,
    numero_nota = nullif(btrim(p_campos ->> 'numero_nota'), ''),
    id_transacao = v_trans,
    obra_id = nullif(p_campos ->> 'obra_id', '')::uuid,
    equipamento_id = nullif(p_campos ->> 'equipamento_id', '')::uuid,
    chamado_id = nullif(p_campos ->> 'chamado_id', '')::uuid,
    fornecedor_id = nullif(p_campos ->> 'fornecedor_id', '')::uuid,
    origem_campos = coalesce(p_campos -> 'origem_campos', origem_campos),
    campos_incertos = '{}',
    status = 'conferido', conferido_em = now(), conferido_por = auth.uid(), motivo_falha = null
  where id = d.id
  returning * into d;

  update public.m360_revisoes set resolvido_em = now(), resolvido_por = auth.uid(), resolucao = 'Documento conferido.'
   where documento_id = d.id and resolvido_em is null and tipo in ('documento_a_conferir','leitura_falhou');

  v_res := jsonb_build_object('resultado', 'conferido', 'documento_id', d.id);

  if v_tipo in ('comprovante_pix','comprovante_pagamento') then
    if v_trans is not null then
      select * into v_exist from public.m360_pagamentos
       where upper(id_transacao) = v_trans and status <> 'cancelado' limit 1;
      if found then
        update public.m360_documentos set status = 'duplicado', duplicata_de = v_exist.comprovante_id where id = d.id;
        return jsonb_build_object('resultado', 'duplicado', 'documento_id', d.id, 'pagamento_id', v_exist.id,
          'mensagem', 'Este pagamento já está registrado (mesmo identificador de transação). O total não mudou.');
      end if;
    end if;
    insert into public.m360_pagamentos (valor_centavos, data_pagamento, hora_pagamento, forma, favorecido_nome, favorecido_doc,
                                        fornecedor_id, id_transacao, descricao, setor, obra_id, equipamento_id, chamado_id,
                                        comprovante_id, origem, status)
    values (v_valor, v_pagto, v_hora,
            coalesce(nullif(p_campos ->> 'forma', ''), case when v_tipo = 'comprovante_pix' then 'pix' else 'transferencia' end),
            d.favorecido_nome, d.favorecido_doc, d.fornecedor_id, v_trans, coalesce(d.descricao, d.assunto), d.setor,
            d.obra_id, d.equipamento_id, d.chamado_id, d.id, 'comprovante',
            case when v_trans is null and exists (
                    select 1 from public.m360_pagamentos x
                     where x.status <> 'cancelado' and x.valor_centavos = v_valor and x.data_pagamento = v_pagto
                       and (x.favorecido_doc is not distinct from d.favorecido_doc
                            or public.m360_normalizar_nome(x.favorecido_nome) = public.m360_normalizar_nome(d.favorecido_nome)))
                 then 'em_revisao' else 'confirmado' end)
    returning * into p;
    if p.status = 'em_revisao' and not p.retroativo then
      perform public.m360_abrir_revisao('duplicidade_suspeita', d.id, p.id,
        'Já existe pagamento com mesmo valor, data e favorecido, e este comprovante não tem identificador de transação. '
        || 'Confirme se é outro pagamento ou um reenvio.', '{}'::jsonb);
      return v_res || jsonb_build_object('pagamento_id', p.id, 'pagamento_status', 'em_revisao');
    end if;
    v_assoc := public.m360_associar_automatico(null, p.id);
    return v_res || jsonb_build_object('pagamento_id', p.id, 'pagamento_status', p.status,
                                       'retroativo', p.retroativo, 'associacao', v_assoc);
  elsif public.m360_eh_fiscal(v_tipo) then
    v_assoc := public.m360_associar_automatico(d.id, null);
    return v_res || jsonb_build_object('associacao', v_assoc);
  end if;
  return v_res;
end $$;

-- Pagamento sem comprovante (ex.: síndico confirma que a nota foi paga, ou despesa em dinheiro).
create or replace function public.m360_registrar_pagamento_manual(p_campos jsonb, p_documento uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.m360_pagamentos; d public.m360_documentos; v_valor bigint; v_data date; v_just text;
        v_assoc jsonb; v_vinc public.m360_vinculos;
begin
  if not public.m360_eh_sindico() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  v_just := nullif(btrim(p_campos ->> 'justificativa'), '');
  if v_just is null or length(v_just) < 5 then
    raise exception 'Explique como o pagamento foi confirmado (mínimo 5 caracteres).';
  end if;
  begin
    v_data := (p_campos ->> 'data_pagamento')::date;
  exception when others then raise exception 'Data de pagamento inválida.'; end;
  if v_data is null or v_data > public.m360_hoje() then raise exception 'Informe a data efetiva do pagamento (não futura).'; end if;
  if p_documento is not null then
    select * into d from public.m360_documentos where id = p_documento;
    if not found or d.status <> 'conferido' or not public.m360_eh_fiscal(d.tipo) then
      raise exception 'Documento precisa estar conferido e ser nota, cupom, recibo ou boleto.';
    end if;
    if not public.m360_doc_livre(d.id) then raise exception 'Esta nota já está vinculada a um pagamento.'; end if;
    v_valor := d.valor_centavos;
  else
    v_valor := nullif(p_campos ->> 'valor_centavos', '')::bigint;
  end if;
  if v_valor is null or v_valor <= 0 then raise exception 'Informe o valor.'; end if;
  insert into public.m360_pagamentos (valor_centavos, data_pagamento, forma, favorecido_nome, favorecido_doc, fornecedor_id,
                                      descricao, setor, obra_id, equipamento_id, origem, justificativa_manual)
  values (v_valor, v_data, coalesce(nullif(p_campos ->> 'forma', ''), 'outro'),
          coalesce(d.emitente_nome, nullif(btrim(p_campos ->> 'favorecido_nome'), '')),
          coalesce(d.emitente_doc, public.m360_so_digitos(p_campos ->> 'favorecido_doc')),
          coalesce(d.fornecedor_id, nullif(p_campos ->> 'fornecedor_id', '')::uuid),
          coalesce(nullif(btrim(p_campos ->> 'descricao'), ''), d.descricao, d.assunto),
          coalesce(nullif(p_campos ->> 'setor', ''), d.setor),
          coalesce(nullif(p_campos ->> 'obra_id', '')::uuid, d.obra_id),
          coalesce(nullif(p_campos ->> 'equipamento_id', '')::uuid, d.equipamento_id),
          'manual', v_just)
  returning * into p;
  if d.id is not null and p.status = 'confirmado' then
    v_vinc := public.m360_criar_vinculo(d.id, p.id, p.valor_centavos, 'manual',
                                        'Pagamento confirmado manualmente pelo síndico: ' || v_just);
    return jsonb_build_object('pagamento_id', p.id, 'vinculo_id', v_vinc.id, 'retroativo', p.retroativo);
  end if;
  if p.status = 'confirmado' then
    v_assoc := public.m360_associar_automatico(null, p.id);
  end if;
  return jsonb_build_object('pagamento_id', p.id, 'retroativo', p.retroativo, 'associacao', v_assoc);
end $$;

create or replace function public.m360_vincular_manual(p_documento uuid, p_pagamento uuid, p_valor_centavos bigint default null, p_motivo text default null)
returns public.m360_vinculos language plpgsql security definer set search_path = '' as $$
declare d public.m360_documentos; p public.m360_pagamentos; v_valor bigint; v_cob_p bigint; v_cob_d bigint;
begin
  if not public.m360_eh_sindico() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into d from public.m360_documentos where id = p_documento;
  select * into p from public.m360_pagamentos where id = p_pagamento for update;
  if d.id is null or p.id is null then raise exception 'Documento ou pagamento não encontrado.'; end if;
  if d.status <> 'conferido' or not public.m360_eh_fiscal(d.tipo) then raise exception 'Confira o documento antes de vincular.'; end if;
  if p.status <> 'confirmado' then raise exception 'O pagamento precisa estar confirmado.'; end if;
  if exists (select 1 from public.m360_vinculos where documento_id = d.id and pagamento_id = p.id and desfeito_em is null) then
    raise exception 'Este documento já está vinculado a este pagamento.';
  end if;
  select coalesce(sum(valor_centavos), 0) into v_cob_p from public.m360_vinculos where pagamento_id = p.id and desfeito_em is null;
  select coalesce(sum(valor_centavos), 0) into v_cob_d from public.m360_vinculos where documento_id = d.id and desfeito_em is null;
  v_valor := coalesce(p_valor_centavos, least(p.valor_centavos - v_cob_p, d.valor_centavos - v_cob_d));
  if v_valor <= 0 then raise exception 'Não há saldo a vincular entre este documento e este pagamento.'; end if;
  if v_cob_p + v_valor > p.valor_centavos then raise exception 'O vínculo ultrapassa o valor do pagamento.'; end if;
  if v_cob_d + v_valor > d.valor_centavos then raise exception 'O vínculo ultrapassa o valor da nota.'; end if;
  return public.m360_criar_vinculo(d.id, p.id, v_valor, 'manual',
    coalesce(nullif(btrim(p_motivo), ''), 'Vínculo manual feito pelo síndico') ||
    ' (' || public.m360_brl(v_valor) || ')');
end $$;

create or replace function public.m360_desfazer_vinculo(p_vinculo uuid, p_motivo text)
returns public.m360_vinculos language plpgsql security definer set search_path = '' as $$
declare v public.m360_vinculos;
begin
  if not public.m360_eh_sindico() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if nullif(btrim(p_motivo), '') is null then raise exception 'Informe o motivo para desfazer o vínculo.'; end if;
  update public.m360_vinculos set desfeito_em = now(), desfeito_por = auth.uid(), motivo_desfazer = btrim(p_motivo)
   where id = p_vinculo and desfeito_em is null returning * into v;
  if not found then raise exception 'Vínculo não encontrado ou já desfeito.'; end if;
  perform public.m360_atualizar_pendencias(v.pagamento_id, null);
  return v;
end $$;

create or replace function public.m360_cancelar_pagamento(p_pagamento uuid, p_motivo text)
returns public.m360_pagamentos language plpgsql security definer set search_path = '' as $$
declare p public.m360_pagamentos;
begin
  if not public.m360_eh_sindico() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if nullif(btrim(p_motivo), '') is null then raise exception 'Informe o motivo do cancelamento.'; end if;
  update public.m360_vinculos set desfeito_em = now(), desfeito_por = auth.uid(),
         motivo_desfazer = 'Pagamento cancelado: ' || btrim(p_motivo)
   where pagamento_id = p_pagamento and desfeito_em is null;
  update public.m360_pagamentos set status = 'cancelado', cancelado_em = now(), motivo_cancelamento = btrim(p_motivo)
   where id = p_pagamento and status <> 'cancelado' returning * into p;
  if not found then raise exception 'Pagamento não encontrado ou já cancelado.'; end if;
  update public.m360_revisoes set resolvido_em = now(), resolvido_por = auth.uid(), resolucao = 'Pagamento cancelado: ' || btrim(p_motivo)
   where pagamento_id = p_pagamento and resolvido_em is null;
  return p;
end $$;

create or replace function public.m360_resolver_revisao(p_revisao uuid, p_acao text, p_observacao text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.m360_revisoes; p public.m360_pagamentos; v_assoc jsonb;
begin
  if not public.m360_eh_sindico() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into r from public.m360_revisoes where id = p_revisao and resolvido_em is null for update;
  if not found then raise exception 'Revisão não encontrada ou já resolvida.'; end if;
  if p_acao = 'lancar_no_caixa_aberto' and r.tipo = 'pagamento_retroativo' then
    if nullif(btrim(p_observacao), '') is null then raise exception 'Justifique o lançamento retroativo.'; end if;
    update public.m360_pagamentos
       set status = 'confirmado', retroativo_resolvido_em = now(),
           periodo_id = (select id from public.m360_periodos where status = 'aberto'),
           justificativa_manual = coalesce(justificativa_manual || ' | ', '') || 'Retroativo: ' || btrim(p_observacao)
     where id = r.pagamento_id returning * into p;
    v_assoc := public.m360_associar_automatico(null, p.id);
  elsif p_acao = 'confirmar_pagamento' and r.tipo = 'duplicidade_suspeita' then
    update public.m360_pagamentos set status = 'confirmado' where id = r.pagamento_id returning * into p;
    v_assoc := public.m360_associar_automatico(null, p.id);
  elsif p_acao = 'cancelar_pagamento' and r.pagamento_id is not null then
    perform public.m360_cancelar_pagamento(r.pagamento_id, coalesce(nullif(btrim(p_observacao), ''), 'Duplicado ou lançado por engano'));
    if r.documento_id is not null then
      update public.m360_documentos set status = 'duplicado' where id = r.documento_id and r.tipo = 'duplicidade_suspeita';
    end if;
  elsif p_acao <> 'descartar' then
    raise exception 'Ação % não se aplica a esta revisão.', p_acao;
  end if;
  update public.m360_revisoes set resolvido_em = now(), resolvido_por = auth.uid(),
         resolucao = p_acao || coalesce(': ' || nullif(btrim(p_observacao), ''), '')
   where id = r.id and resolvido_em is null;
  return jsonb_build_object('resultado', 'resolvida', 'associacao', v_assoc);
end $$;

-- ===========================================================================
-- Fechamento do caixa
-- ===========================================================================
create or replace function public.m360_retrato_periodo(p_periodo uuid, p_corte date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare per public.m360_periodos; v_cfg jsonb; v_itens jsonb; v_tot jsonb;
begin
  select * into per from public.m360_periodos where id = p_periodo;
  select valor into v_cfg from public.m360_config where chave = 'condominio';
  with pags as (
    select vp.*, row_number() over (order by vp.data_pagamento, vp.registrado_em, vp.id) as seq
      from public.m360_v_pagamentos vp
     where vp.periodo_id = p_periodo and vp.status = 'confirmado' and vp.data_pagamento <= p_corte
  ), docs as (
    select x.pagamento_id, jsonb_agg(jsonb_build_object(
             'documento_id', x.documento_id, 'tipo', x.tipo, 'numero', x.numero_nota, 'data_emissao', x.data_emissao,
             'emitente', x.emitente_nome, 'emitente_doc', x.emitente_doc, 'valor_vinculado_centavos', x.valor_vinculado,
             'arquivo', case when x.arquivo_id is null then null else jsonb_build_object(
               'id', x.arquivo_id, 'bucket', x.bucket, 'caminho', x.caminho, 'nome', x.nome_original, 'mime', x.mime) end,
             'papel', x.papel) order by x.ordem, x.data_emissao) as documentos
      from (
        select p.id as pagamento_id, d.id as documento_id, d.tipo, d.numero_nota, d.data_emissao, d.emitente_nome, d.emitente_doc,
               v.valor_centavos as valor_vinculado, a.id as arquivo_id, a.bucket, a.caminho, a.nome_original, a.mime,
               'nota' as papel, 1 as ordem
          from pags p join public.m360_vinculos v on v.pagamento_id = p.id and v.desfeito_em is null
          join public.m360_documentos d on d.id = v.documento_id
          left join public.m360_arquivos a on a.id = d.arquivo_id
        union all
        select p.id, d.id, d.tipo, d.numero_nota, d.data_emissao, d.emitente_nome, d.emitente_doc, null,
               a.id, a.bucket, a.caminho, a.nome_original, a.mime, 'comprovante', 0
          from pags p join public.m360_documentos d on d.id = p.comprovante_id
          left join public.m360_arquivos a on a.id = d.arquivo_id
      ) x group by x.pagamento_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'seq', p.seq, 'pagamento_id', p.id, 'data_pagamento', p.data_pagamento, 'hora_pagamento', p.hora_pagamento,
           'favorecido', coalesce(p.favorecido_nome, '—'), 'favorecido_doc', p.favorecido_doc,
           'valor_centavos', p.valor_centavos, 'forma', p.forma, 'descricao', p.descricao, 'setor', p.setor,
           'obra', p.obra_titulo, 'situacao', p.situacao, 'tem_comprovante', p.tem_comprovante,
           'origem', p.origem, 'retroativo', p.retroativo, 'justificativa_manual', p.justificativa_manual,
           'documentos', coalesce(dc.documentos, '[]'::jsonb)) order by p.seq), '[]'::jsonb),
         jsonb_build_object(
           'total_centavos', coalesce(sum(p.valor_centavos), 0),
           'qtd_pagamentos', count(p.id),
           'qtd_conferidos', count(p.id) filter (where p.situacao = 'conferido'),
           'qtd_pendentes', count(p.id) filter (where p.situacao <> 'conferido'),
           'total_pendente_centavos', coalesce(sum(p.valor_centavos - least(p.coberto_centavos, p.valor_centavos))
                                                filter (where p.situacao <> 'conferido'), 0))
    into v_itens, v_tot
    from pags p left join docs dc on dc.pagamento_id = p.id;
  return jsonb_build_object(
    'condominio', v_cfg,
    'periodo', jsonb_build_object('id', per.id, 'inicio', per.inicio, 'corte', p_corte,
                                  'rotulo', public.m360_rotulo_periodo(per.inicio, p_corte),
                                  'fuso', 'America/Sao_Paulo'),
    'totais', v_tot,
    'pagamentos', v_itens);
end $$;

create or replace function public.m360_previa_fechamento(p_corte date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare per public.m360_periodos; v_corte date; v_ret jsonb; v_bloq jsonb; v_depois jsonb; v_virada jsonb; v_pend jsonb;
begin
  if not public.m360_eh_sindico() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into per from public.m360_periodos where status = 'aberto';
  if not found then raise exception 'Não há caixa aberto.'; end if;
  v_corte := coalesce(p_corte, least(public.m360_hoje(), (date_trunc('month', per.inicio) + interval '1 month - 1 day')::date));
  v_ret := public.m360_retrato_periodo(per.id, v_corte);
  select coalesce(jsonb_agg(jsonb_build_object('revisao_id', r.id, 'tipo', r.tipo, 'mensagem', r.mensagem)), '[]'::jsonb) into v_bloq
    from public.m360_revisoes r
   where r.resolvido_em is null and r.tipo in ('duplicidade_suspeita','pagamento_retroativo');
  select coalesce(jsonb_agg(jsonb_build_object('pagamento_id', p.id, 'data_pagamento', p.data_pagamento,
                                               'favorecido', p.favorecido_nome, 'valor_centavos', p.valor_centavos)), '[]'::jsonb)
    into v_depois from public.m360_pagamentos p
   where p.periodo_id = per.id and p.status = 'confirmado' and p.data_pagamento > v_corte;
  select coalesce(jsonb_agg(jsonb_build_object('pagamento_id', p.id, 'data_pagamento', p.data_pagamento, 'hora_pagamento', p.hora_pagamento,
                                               'favorecido', p.favorecido_nome, 'valor_centavos', p.valor_centavos,
                                               'entra_neste_caixa', p.data_pagamento <= v_corte)), '[]'::jsonb)
    into v_virada from public.m360_pagamentos p
   where p.periodo_id = per.id and p.status = 'confirmado' and p.data_pagamento between v_corte and v_corte + 1;
  select coalesce(jsonb_agg(jsonb_build_object('pendencia_id', pe.id, 'pagamento_id', pe.pagamento_id,
                                               'origem', f.rotulo, 'justificativa', pe.justificativa,
                                               'valor_centavos', pg.valor_centavos, 'favorecido', pg.favorecido_nome,
                                               'data_pagamento', pg.data_pagamento)), '[]'::jsonb)
    into v_pend from public.m360_pendencias pe join public.m360_fechamentos f on f.id = pe.fechamento_id
    join public.m360_pagamentos pg on pg.id = pe.pagamento_id
   where pe.regularizada_em is null;
  return v_ret || jsonb_build_object(
    'bloqueios', v_bloq,
    'pagamentos_apos_corte', v_depois,
    'virada', v_virada,
    'pendencias_anteriores', v_pend,
    'corte_explicado', format('Entram pagamentos com data efetiva de %s até %s, 23h59 (horário de Brasília). '
                              || 'Pagamentos a partir de %s ficam no próximo caixa.',
                              to_char(per.inicio, 'DD/MM/YYYY'), to_char(v_corte, 'DD/MM/YYYY'),
                              to_char(v_corte + 1, 'DD/MM/YYYY')));
end $$;

create or replace function public.m360_fechar_caixa(p_periodo uuid, p_corte date, p_chave text, p_justificativas jsonb default '[]'::jsonb)
returns public.m360_fechamentos language plpgsql security definer set search_path = '' as $$
declare
  per public.m360_periodos; f public.m360_fechamentos; v_ret jsonb; v_item jsonb; v_just text;
  v_faltando int := 0; v_novo uuid; v_nome text;
begin
  if not public.m360_eh_sindico() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if nullif(btrim(p_chave), '') is null then raise exception 'Chave de confirmação ausente.'; end if;
  -- Repetição da mesma confirmação devolve o fechamento já feito.
  select * into f from public.m360_fechamentos where chave_idempotencia = p_chave or periodo_id = p_periodo;
  if found then return f; end if;
  select * into per from public.m360_periodos where id = p_periodo for update;
  if not found then raise exception 'Período não encontrado.'; end if;
  select * into f from public.m360_fechamentos where chave_idempotencia = p_chave or periodo_id = p_periodo;
  if found then return f; end if;
  if per.status <> 'aberto' then raise exception 'Este caixa já está encerrado.'; end if;
  if p_corte is null or p_corte < per.inicio then raise exception 'A data de corte deve ser igual ou posterior ao início do caixa.'; end if;
  if p_corte > public.m360_hoje() then raise exception 'A data de corte não pode estar no futuro.'; end if;
  if exists (select 1 from public.m360_revisoes where resolvido_em is null and tipo in ('duplicidade_suspeita','pagamento_retroativo')) then
    raise exception 'Resolva antes os pagamentos em revisão (duplicidade suspeita ou retroativos).';
  end if;
  if exists (select 1 from public.m360_pagamentos where periodo_id = per.id and status = 'em_revisao' and data_pagamento <= p_corte) then
    raise exception 'Há pagamentos deste caixa em revisão.';
  end if;

  v_ret := public.m360_retrato_periodo(per.id, p_corte);
  -- Cada pendência precisa de justificativa do síndico.
  for v_item in select * from jsonb_array_elements(v_ret -> 'pagamentos') loop
    if v_item ->> 'situacao' <> 'conferido' then
      select btrim(j ->> 'texto') into v_just from jsonb_array_elements(coalesce(p_justificativas, '[]'::jsonb)) j
       where j ->> 'pagamento_id' = v_item ->> 'pagamento_id' limit 1;
      if v_just is null or length(v_just) < 5 then
        v_faltando := v_faltando + 1;
      end if;
    end if;
  end loop;
  if v_faltando > 0 then
    raise exception 'Falta justificativa para % pendência(s).', v_faltando;
  end if;

  -- Acrescenta as justificativas ao retrato (é ele que vai para o PDF).
  v_ret := jsonb_set(v_ret, '{pagamentos}', coalesce((
    select jsonb_agg(case when it ->> 'situacao' <> 'conferido' then
                       it || jsonb_build_object('justificativa', (select btrim(j ->> 'texto')
                         from jsonb_array_elements(p_justificativas) j where j ->> 'pagamento_id' = it ->> 'pagamento_id' limit 1))
                     else it end order by (it ->> 'seq')::int)
      from jsonb_array_elements(v_ret -> 'pagamentos') it), '[]'::jsonb));
  select nome into v_nome from public.m360_perfis where user_id = auth.uid();
  v_ret := v_ret || jsonb_build_object('emitido_em', now(), 'emitido_por', v_nome);

  insert into public.m360_fechamentos (periodo_id, chave_idempotencia, inicio, corte, rotulo, total_centavos, qtd_pagamentos,
                                       qtd_conferidos, qtd_pendentes, total_pendente_centavos, retrato, fechado_por)
  values (per.id, p_chave, per.inicio, p_corte, v_ret #>> '{periodo,rotulo}',
          (v_ret #>> '{totais,total_centavos}')::bigint, (v_ret #>> '{totais,qtd_pagamentos}')::int,
          (v_ret #>> '{totais,qtd_conferidos}')::int, (v_ret #>> '{totais,qtd_pendentes}')::int,
          (v_ret #>> '{totais,total_pendente_centavos}')::bigint, v_ret, auth.uid())
  returning * into f;

  insert into public.m360_pendencias (pagamento_id, fechamento_id, tipo, justificativa)
  select (it ->> 'pagamento_id')::uuid, f.id,
         case when it ->> 'situacao' = 'nota_parcial' then 'nota_parcial' else 'nota_pendente' end,
         it ->> 'justificativa'
    from jsonb_array_elements(v_ret -> 'pagamentos') it where it ->> 'situacao' <> 'conferido';

  perform set_config('m360.fechando', 'on', true);
  update public.m360_periodos set status = 'fechado', corte = p_corte, fechado_em = now(), fechado_por = auth.uid()
   where id = per.id;
  insert into public.m360_periodos (inicio, status) values (p_corte + 1, 'aberto') returning id into v_novo;
  update public.m360_pagamentos set periodo_id = v_novo
   where periodo_id = per.id and data_pagamento > p_corte and status <> 'cancelado';
  update public.m360_pagamentos set periodo_id = v_novo
   where periodo_id = per.id and status = 'em_revisao';
  perform set_config('m360.fechando', 'off', true);
  return f;
end $$;

-- Os arquivos entregues (PDF e ZIP) ficam registrados uma única vez por fechamento.
create or replace function public.m360_registrar_entrega(p_fechamento uuid, p_tipo text, p_arquivo uuid)
returns public.m360_fechamentos language plpgsql security definer set search_path = '' as $$
declare f public.m360_fechamentos;
begin
  if not public.m360_eh_sindico() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if p_tipo = 'pdf' then
    update public.m360_fechamentos set pdf_arquivo_id = p_arquivo where id = p_fechamento and pdf_arquivo_id is null returning * into f;
  elsif p_tipo = 'zip' then
    update public.m360_fechamentos set zip_arquivo_id = p_arquivo where id = p_fechamento and zip_arquivo_id is null returning * into f;
  else
    raise exception 'Tipo de entrega inválido.';
  end if;
  if not found then select * into f from public.m360_fechamentos where id = p_fechamento; end if;
  return f;
end $$;

-- Abre o primeiro caixa (ou confirma o início do caixa aberto, se ainda não tem pagamentos).
create or replace function public.m360_abrir_primeiro_caixa(p_inicio date)
returns public.m360_periodos language plpgsql security definer set search_path = '' as $$
declare per public.m360_periodos;
begin
  if not public.m360_eh_sindico() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into per from public.m360_periodos where status = 'aberto';
  if found then
    if exists (select 1 from public.m360_periodos where status = 'fechado') or
       exists (select 1 from public.m360_pagamentos where periodo_id = per.id) then
      return per;
    end if;
    update public.m360_periodos set inicio = p_inicio where id = per.id returning * into per;
    return per;
  end if;
  insert into public.m360_periodos (inicio, status) values (p_inicio, 'aberto') returning * into per;
  return per;
end $$;

-- ===========================================================================
-- Resumos para a central
-- ===========================================================================
create or replace function public.m360_resumo_central()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare per public.m360_periodos; v jsonb; v_prox record;
begin
  if not public.m360_eh_sindico() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into per from public.m360_periodos where status = 'aberto';
  select p.titulo, p.proximo_vencimento, e.nome as equipamento into v_prox
    from public.m360_planos_preventivos p left join public.m360_equipamentos e on e.id = p.equipamento_id
   where p.ativo order by p.proximo_vencimento limit 1;
  v := jsonb_build_object(
    'administrativo', jsonb_build_object(
      'contratos_vencendo', (select count(*) from public.m360_v_contratos where alerta = 'vencendo'),
      'contratos_vencidos', (select count(*) from public.m360_v_contratos where alerta = 'vencido'),
      'documentos_a_classificar', (select count(*) from public.m360_documentos where status in ('enviado','lendo','lido','falhou'))),
    'financeiro', jsonb_build_object(
      'periodo_rotulo', case when per.id is null then null else public.m360_rotulo_periodo(per.inicio, null) end,
      'periodo_inicio', per.inicio,
      'total_pago_centavos', coalesce((select sum(valor_centavos) from public.m360_pagamentos
                                        where periodo_id = per.id and status = 'confirmado'), 0),
      'notas_pendentes', (select count(*) from public.m360_v_pagamentos
                           where status = 'confirmado' and situacao in ('nota_pendente','nota_parcial')),
      'revisoes_abertas', (select count(*) from public.m360_revisoes where resolvido_em is null)),
    'juridico', jsonb_build_object(
      'ocorrencias_abertas', (select count(*) from public.m360_ocorrencias where status <> 'resolvida' and duplicata_de is null),
      'notificacoes_acompanhar', (select count(*) from public.m360_notificacoes where acompanhar and concluida_em is null)),
    'manutencoes', jsonb_build_object(
      'urgentes', (select count(*) from public.m360_chamados where prioridade = 'urgente' and status not in ('concluido','cancelado')),
      'abertos', (select count(*) from public.m360_chamados where status not in ('concluido','cancelado')),
      'proxima_preventiva', case when v_prox.titulo is null then null else jsonb_build_object(
        'titulo', v_prox.titulo, 'data', v_prox.proximo_vencimento, 'equipamento', v_prox.equipamento) end),
    'obras', jsonb_build_object(
      'em_andamento', (select count(*) from public.m360_obras where status = 'em_andamento'),
      'lista', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'titulo', o.titulo,
                                  'aprovado_centavos', o.valor_aprovado_centavos, 'pago_centavos', o.pago_centavos,
                                  'saldo_centavos', o.saldo_centavos) order by o.titulo)
                           from public.m360_v_obras o where o.status = 'em_andamento'), '[]'::jsonb)));
  return v;
end $$;

create or replace function public.m360_resumo_operacional()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_papel text := public.m360_papel();
begin
  if v_papel is null then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'papel', v_papel,
    'meus_abertos', (select count(*) from public.m360_chamados where criado_por = auth.uid() and status not in ('concluido','cancelado')),
    'atribuidos_abertos', (select count(*) from public.m360_chamados where atribuido_a = auth.uid() and status not in ('concluido','cancelado')),
    'preventivas_7_dias', case when v_papel in ('sindico','zeladora') then
        (select count(*) from public.m360_planos_preventivos where ativo and proximo_vencimento <= public.m360_hoje() + 7) else null end);
end $$;

-- ===========================================================================
-- Arquivos, anexos e Storage
-- ===========================================================================
create or replace function public.m360_pode_ver_entidade(p_entidade text, p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case p_entidade
           when 'chamado' then public.m360_pode_ver_chamado(p_id)
           when 'execucao' then coalesce(public.m360_papel() in ('sindico','zeladora'), false)
           else public.m360_eh_sindico()
         end
$$;

create or replace function public.m360_pode_anexar(p_entidade text, p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
           when public.m360_eh_sindico() then true
           when p_entidade = 'chamado' then public.m360_pode_ver_chamado(p_id)
           when p_entidade = 'execucao' then exists (select 1 from public.m360_execucoes_preventivas e
                                                      where e.id = p_id and e.executada_por = auth.uid())
           else false
         end
$$;

create or replace function public.m360_pode_ler_objeto(p_bucket text, p_nome text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when public.m360_eh_sindico() then p_bucket like 'm360-%'
    when p_bucket <> 'm360-operacional' or not public.m360_eh_equipe() then false
    else (split_part(p_nome, '/', 1) = auth.uid()::text)
         or exists (select 1 from public.m360_arquivos a join public.m360_anexos x on x.arquivo_id = a.id
                     where a.bucket = p_bucket and a.caminho = p_nome
                       and public.m360_pode_ver_entidade(x.entidade, x.entidade_id))
  end
$$;

create policy m360_arq_ler on public.m360_arquivos for select to authenticated
  using (public.m360_eh_sindico() or enviado_por = auth.uid()
         or exists (select 1 from public.m360_anexos x where x.arquivo_id = m360_arquivos.id
                     and public.m360_pode_ver_entidade(x.entidade, x.entidade_id)));
create policy m360_arq_criar on public.m360_arquivos for insert to authenticated
  with check (enviado_por = auth.uid() and split_part(caminho, '/', 1) = auth.uid()::text
              and (public.m360_eh_sindico() or (public.m360_eh_equipe() and bucket = 'm360-operacional')));

create policy m360_anx_ler on public.m360_anexos for select to authenticated
  using (public.m360_pode_ver_entidade(entidade, entidade_id));
create policy m360_anx_criar on public.m360_anexos for insert to authenticated
  with check (criado_por = auth.uid() and public.m360_pode_anexar(entidade, entidade_id)
              and (public.m360_eh_sindico()
                   or (entidade in ('chamado','execucao') and exists (
                         select 1 from public.m360_arquivos a where a.id = m360_anexos.arquivo_id
                            and a.enviado_por = auth.uid() and a.bucket = 'm360-operacional'))));
create policy m360_anx_alterar on public.m360_anexos for update to authenticated
  using (public.m360_eh_sindico()) with check (public.m360_eh_sindico());

create policy m360_obj_enviar on storage.objects for insert to authenticated
  with check (bucket_id in ('m360-operacional','m360-documentos','m360-juridico','m360-entregas')
              and split_part(name, '/', 1) = auth.uid()::text
              and (public.m360_eh_sindico() or (public.m360_eh_equipe() and bucket_id = 'm360-operacional')));
create policy m360_obj_ler on storage.objects for select to authenticated
  using (bucket_id in ('m360-operacional','m360-documentos','m360-juridico','m360-entregas')
         and public.m360_pode_ler_objeto(bucket_id, name));
-- Sem políticas de alteração ou exclusão: originais preservados.

create or replace function public.m360_arquivo_existente(p_bucket text, p_sha256 text)
returns setof public.m360_arquivos language sql stable security invoker set search_path = '' as $$
  select * from public.m360_arquivos where bucket = p_bucket and sha256 = lower(p_sha256) limit 1
$$;

create policy m360_hist_ler on public.m360_historico for select to authenticated
  using (public.m360_eh_sindico()
         or (tabela = 'm360_chamados' and public.m360_pode_ver_chamado(registro_id)));

-- ===========================================================================
-- Permissões de execução: funções internas fora do alcance do navegador
-- ===========================================================================
revoke execute on function
  public.m360_criar_vinculo(uuid, uuid, bigint, text, text),
  public.m360_atualizar_pendencias(uuid, uuid),
  public.m360_abrir_revisao(text, uuid, uuid, text, jsonb),
  public.m360_retrato_periodo(uuid, date),
  public.m360_par_compativel(public.m360_documentos, public.m360_pagamentos),
  public.m360_registrar_historico(),
  public.m360_ao_trocar_senha(),
  public.m360_pag_apos_inserir(),
  public.m360_pagamentos_periodo(),
  public.m360_chamados_guarda()
from public, anon, authenticated;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'm360\_%' loop
    execute format('revoke execute on function %s from anon', f.sig);
  end loop;
end $$;

revoke all on public.m360_v_pagamentos, public.m360_v_documentos, public.m360_v_obras, public.m360_v_contratos from anon;
