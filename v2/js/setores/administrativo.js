// Administrativo: busca de documentos, fila para classificar, contratos com lembrete e fornecedores.
import { icone } from '../icones.js';
import { dados, sb } from '../api.js';
import { salvarArquivo, escolherArquivo } from '../arquivos.js';
import { ROTULO_TIPO } from '../enviar.js';
import { acoesDasAbas, itemLista, moldeSetor } from '../molde.js';
import { ir } from '../rotas.js';
import {
  aviso, brl, campo, centavosParaCampo, comBotao, dataBR, docFiscal, entrada, h, lerCentavos, modal, ROTULOS_SETOR, selo, seletor, toast, vazio,
} from '../ui.js';
import { docFiscalOk, soDigitos } from '../validacao.js';

const ABAS = [['documentos', 'Documentos'], ['fila', 'A classificar'], ['contratos', 'Contratos'], ['fornecedores', 'Fornecedores']];
const SETORES = [['', 'Todos os setores'], ['administrativo', 'Administrativo'], ['financeiro', 'Financeiro'], ['manutencoes', 'Manutenções'], ['obras', 'Obras']];
const STATUS_DOC = { enviado: ['enviado', 'ambar'], lendo: ['lendo', 'ambar'], lido: ['a conferir', 'ambar'], falhou: ['leitura falhou', 'verm'], conferido: ['conferido', 'verde'], duplicado: ['duplicado', ''], descartado: ['descartado', ''] };
const limparBusca = (t) => String(t ?? '').replace(/[,()%*\\]/g, ' ').trim();

export async function telaAdministrativo({ params }) {
  const aba = ABAS.some(([a]) => a === params.aba) ? params.aba : 'documentos';
  const tela = moldeSetor('administrativo', { abas: ABAS, abaAtual: aba, acoes: acoesDasAbas('administrativo', ABAS), subtitulo: 'Arquivo de documentos, contratos e fornecedores' });
  const contratosAlerta = dados(await sb.from('m360_v_contratos').select('id, objeto, fornecedor_nome, vencimento, alerta, dias_para_vencer').in('alerta', ['vencendo', 'vencido']).order('vencimento'));
  if (contratosAlerta.length && aba !== 'contratos') {
    tela.area.append(aviso('Lembrete de contratos', contratosAlerta.map((c) => `${c.fornecedor_nome} (${c.objeto}): ${c.alerta === 'vencido' ? `venceu em ${dataBR(c.vencimento)}` : `vence em ${dataBR(c.vencimento)}`}`).join(' · '), contratosAlerta.some((c) => c.alerta === 'vencido') ? 'verm' : 'ambar'));
  }
  if (aba === 'documentos') await abaDocumentos(tela.area, params);
  else if (aba === 'fila') await abaFila(tela.area);
  else if (aba === 'contratos') await abaContratos(tela.area);
  else await abaFornecedores(tela.area);
  return tela;
}

function itemDocumento(d) {
  const st = STATUS_DOC[d.status] ?? [d.status, ''];
  return itemLista({
    titulo: h('span', {}, ROTULO_TIPO[d.tipo] ?? d.tipo, ' · ', d.assunto || d.emitente_nome || d.favorecido_nome || d.nome_original || 'sem título'),
    sub: [d.emitente_nome || d.favorecido_nome, d.data_emissao && `emissão ${dataBR(d.data_emissao)}`, d.data_pagamento && `pago ${dataBR(d.data_pagamento)}`, d.setor && ROTULOS_SETOR[d.setor], d.obra_titulo && `obra ${d.obra_titulo}`].filter(Boolean).join(' · '),
    lado: h('span', { class: 'chips' }, d.valor_centavos ? h('span', { class: 'num' }, brl(d.valor_centavos)) : null, selo(st[0], st[1])),
    href: `#/documento/${d.id}`, teste: 'item-documento',
  });
}

async function abaDocumentos(area, params) {
  const [obras, equips] = await Promise.all([
    sb.from('m360_obras').select('id, titulo').order('titulo'), sb.from('m360_equipamentos').select('id, nome').order('nome'),
  ]);
  const f = {
    texto: entrada({ value: params.q ?? '', placeholder: 'Assunto, descrição, nº da nota…', 'data-teste': 'busca-assunto' }),
    fornecedor: entrada({ value: params.fornecedor ?? '', placeholder: 'Nome ou CPF/CNPJ', 'data-teste': 'busca-fornecedor' }),
    de: entrada({ type: 'date', value: params.de ?? '' }), ate: entrada({ type: 'date', value: params.ate ?? '' }),
    setor: seletor(SETORES, params.setor ?? '', { 'data-teste': 'busca-setor' }),
    obra: seletor([['', 'Todas as obras'], ...dados(obras).map((o) => [o.id, o.titulo])], params.obra ?? ''),
    equip: seletor([['', 'Todos os equipamentos'], ...dados(equips).map((o) => [o.id, o.nome])], params.equipamento ?? ''),
    lancamento: entrada({ value: params.lancamento ?? '', placeholder: 'Valor (R$) ou nº da transação', 'data-teste': 'busca-lancamento' }),
  };
  const buscar = (e) => {
    e?.preventDefault();
    ir('/s/administrativo', { aba: 'documentos', q: f.texto.value.trim(), fornecedor: f.fornecedor.value.trim(), de: f.de.value, ate: f.ate.value, setor: f.setor.value, obra: f.obra.value, equipamento: f.equip.value, lancamento: f.lancamento.value.trim() });
  };
  // Busca de arquivo: um campo à vista; os filtros finos abrem sob "Mais filtros" (já abertos se algum estiver em uso).
  const avancados = ['fornecedor', 'de', 'ate', 'setor', 'obra', 'equipamento', 'lancamento'].filter((k) => params[k]).length;
  f.texto.setAttribute('aria-label', 'Buscar no arquivo');
  f.texto.type = 'search';
  area.append(h('form', { class: 'bloco busca', onsubmit: buscar, role: 'search' },
    h('div', { class: 'busca-principal' }, f.texto,
      h('button', { class: 'btn primario', type: 'submit', 'data-teste': 'buscar' }, icone('lupa', { tamanho: 18 }), 'Buscar')),
    h('details', { class: 'filtros', open: avancados > 0 },
      h('summary', { 'data-teste': 'mais-filtros' }, avancados ? `Filtros em uso (${avancados})` : 'Mais filtros', icone('abaixo', { tamanho: 18 })),
      h('div', { class: 'campos' },
        h('div', { class: 'grade2' }, campo('Fornecedor', f.fornecedor), campo('Lançamento (pagamento)', f.lancamento)),
        h('div', { class: 'grade2' }, campo('De', f.de), campo('Até', f.ate)),
        h('div', { class: 'grade2' }, campo('Setor', f.setor), campo('Obra', f.obra)),
        campo('Equipamento', f.equip),
        h('div', { class: 'acoes' }, h('a', { class: 'btn discreto', href: '#/s/administrativo?aba=documentos' }, 'Limpar filtros')))),
    h('div', { class: 'acoes' }, h('a', { class: 'btn pequeno', href: '#/enviar?setor=administrativo' }, icone('enviar', { tamanho: 18 }), 'Enviar documento'))));

  let q = sb.from('m360_v_documentos').select('id, tipo, status, assunto, descricao, emitente_nome, favorecido_nome, data_emissao, data_pagamento, valor_centavos, setor, obra_titulo, nome_original, criado_em')
    .neq('status', 'descartado').order('criado_em', { ascending: false }).limit(100);
  const t = limparBusca(params.q);
  if (t) q = q.or(`assunto.ilike.*${t}*,descricao.ilike.*${t}*,numero_nota.ilike.*${t}*,classificacao.ilike.*${t}*,nome_original.ilike.*${t}*`);
  const forn = limparBusca(params.fornecedor);
  if (forn) {
    const dig = soDigitos(forn);
    q = dig.length >= 8 ? q.or(`emitente_doc.eq.${dig},favorecido_doc.eq.${dig},pagador_doc.eq.${dig}`) : q.or(`emitente_nome.ilike.*${forn}*,favorecido_nome.ilike.*${forn}*`);
  }
  if (params.de || params.ate) {
    const de = params.de || '1900-01-01', ate = params.ate || '2999-12-31';
    q = q.or(`and(data_emissao.gte.${de},data_emissao.lte.${ate}),and(data_pagamento.gte.${de},data_pagamento.lte.${ate})`);
  }
  if (params.setor) q = q.eq('setor', params.setor);
  if (params.obra) q = q.eq('obra_id', params.obra);
  if (params.equipamento) q = q.eq('equipamento_id', params.equipamento);
  if (params.lancamento) {
    // Pagamentos que batem com o valor ou o identificador → documentos ligados (comprovante + notas vinculadas).
    const v = lerCentavos(params.lancamento);
    let pq = sb.from('m360_pagamentos').select('id, comprovante_id').neq('status', 'cancelado').limit(50);
    pq = v && !Number.isNaN(v) ? pq.eq('valor_centavos', v) : pq.ilike('id_transacao', `%${limparBusca(params.lancamento)}%`);
    const pags = dados(await pq);
    const ids = new Set(pags.map((p) => p.comprovante_id).filter(Boolean));
    if (pags.length) dados(await sb.from('m360_vinculos').select('documento_id').in('pagamento_id', pags.map((p) => p.id)).is('desfeito_em', null)).forEach((x) => ids.add(x.documento_id));
    q = q.in('id', ids.size ? [...ids] : ['00000000-0000-0000-0000-000000000000']);
  }
  const docs = dados(await q);
  area.append(h('p', { class: 'texto2' }, `${docs.length} documento(s)${docs.length === 100 ? ' (mostrando os 100 mais recentes)' : ''}`),
    docs.length ? h('div', { class: 'lista', 'data-teste': 'resultado-busca' }, docs.map(itemDocumento)) : vazio('Nenhum documento encontrado.'));
}

async function abaFila(area) {
  const docs = dados(await sb.from('m360_v_documentos').select('id, tipo, status, assunto, emitente_nome, favorecido_nome, data_emissao, data_pagamento, valor_centavos, setor, obra_titulo, nome_original, motivo_falha, criado_em')
    .in('status', ['enviado', 'lendo', 'lido', 'falhou']).order('criado_em'));
  area.append(h('p', { class: 'texto2' }, 'Documentos enviados que ainda não foram conferidos. Nada entra no caixa antes da conferência.'),
    docs.length ? h('div', { class: 'lista', 'data-teste': 'fila' }, docs.map(itemDocumento)) : vazio('Nada a classificar.'));
}

// ---------------------------------------------------------------------------------------
const ALERTA = { vencido: ['vencido', 'verm'], vencendo: ['vencendo', 'ambar'], em_dia: ['em dia', 'verde'], renovado: ['renovado', ''], encerrado: ['encerrado', ''] };
async function abaContratos(area) {
  const lista = dados(await sb.from('m360_v_contratos').select('*').order('vencimento'));
  area.append(h('div', { class: 'acoes' }, h('button', { class: 'btn primario', 'data-teste': 'novo-contrato', onclick: () => editarContrato(null) }, icone('mais', { tamanho: 18 }), 'Novo contrato')),
    lista.length ? h('div', { class: 'lista', 'data-teste': 'lista-contratos' }, lista.map((c) => itemLista({
      titulo: `${c.fornecedor_nome} · ${c.objeto}`,
      sub: `Vigência ${c.inicio ? dataBR(c.inicio) : '—'} a ${dataBR(c.vencimento)} · lembrete ${c.antecedencia_dias} dia(s) antes${c.valor_mensal_centavos ? ` · ${brl(c.valor_mensal_centavos)}/mês` : ''}`,
      lado: h('span', { class: 'chips' }, selo(...(ALERTA[c.alerta] ?? [c.alerta, ''])), c.situacao === 'vigente' && c.dias_para_vencer >= 0 ? h('small', {}, `${c.dias_para_vencer} dia(s)`) : null),
      onclick: () => editarContrato(c), teste: 'item-contrato',
    }))) : vazio('Nenhum contrato cadastrado.'));
}

async function editarContrato(c) {
  const [equips, forns] = await Promise.all([sb.from('m360_equipamentos').select('id, nome').order('nome'), sb.from('m360_fornecedores').select('id, nome').order('nome')]);
  let arquivoDoc = c?.documento_id ?? null;
  modal((fechar) => {
    const fornecedor = entrada({ value: c?.fornecedor_nome ?? '', list: 'lista-forn', 'data-teste': 'contrato-fornecedor' });
    const objeto = entrada({ value: c?.objeto ?? '', 'data-teste': 'contrato-objeto' });
    const inicio = entrada({ type: 'date', value: c?.inicio ?? '' });
    const venc = entrada({ type: 'date', value: c?.vencimento ?? '', 'data-teste': 'contrato-vencimento' });
    const antec = entrada({ type: 'number', min: '0', max: '365', value: String(c?.antecedencia_dias ?? 30), 'data-teste': 'contrato-antecedencia' });
    const valor = entrada({ inputmode: 'decimal', value: centavosParaCampo(c?.valor_mensal_centavos) });
    const setor = seletor(SETORES.map(([v, t]) => [v, v ? t : '—']), c?.setor ?? 'administrativo');
    const equip = seletor([['', '— nenhum —'], ...dados(equips).map((e) => [e.id, e.nome])], c?.equipamento_id ?? '');
    const situacao = seletor([['vigente', 'Vigente'], ['renovado', 'Renovado'], ['encerrado', 'Encerrado']], c?.situacao ?? 'vigente');
    const obs = h('textarea', { value: c?.observacoes ?? '' });
    const estadoArq = h('span', { class: 'texto2' }, arquivoDoc ? 'Arquivo anexado.' : 'Sem arquivo.');
    const anexarBtn = h('button', { class: 'btn pequeno', type: 'button', onclick: () => comBotao(anexarBtn, async () => {
      const f = await escolherArquivo({ aceitar: 'application/pdf,image/*' });
      if (!f) return;
      const { arquivo } = await salvarArquivo('m360-documentos', f);
      const ja = dados(await sb.from('m360_documentos').select('id').eq('arquivo_id', arquivo.id).maybeSingle());
      arquivoDoc = ja?.id ?? dados(await sb.from('m360_documentos').insert({ arquivo_id: arquivo.id, tipo: 'contrato', setor: setor.value || 'administrativo', assunto: objeto.value.trim() || null, emitente_nome: fornecedor.value.trim() || null, status: 'conferido', origem_campos: { assunto: 'manual', emitente_nome: 'manual' } }).select('id').single()).id;
      estadoArq.textContent = `Arquivo salvo: ${f.name}`;
    }, 'Enviando…') }, icone('clipe', { tamanho: 18 }), 'Anexar arquivo do contrato');
    const b = h('button', { class: 'btn primario', 'data-teste': 'salvar-contrato', onclick: () => comBotao(b, async () => {
      if (!fornecedor.value.trim() || !objeto.value.trim() || !venc.value) { toast('Preencha fornecedor, objeto e vencimento.', 'erro'); return; }
      const v = valor.value.trim() ? lerCentavos(valor.value) : null;
      if (Number.isNaN(v)) { toast('Valor mensal inválido.', 'erro'); return; }
      const forn = dados(forns).find((x) => x.nome.toLowerCase() === fornecedor.value.trim().toLowerCase());
      const reg = { fornecedor_nome: fornecedor.value.trim(), fornecedor_id: forn?.id ?? null, objeto: objeto.value.trim(), inicio: inicio.value || null, vencimento: venc.value,
        antecedencia_dias: Number(antec.value || 30), valor_mensal_centavos: v, setor: setor.value || null, equipamento_id: equip.value || null, situacao: situacao.value, observacoes: obs.value.trim() || null, documento_id: arquivoDoc };
      dados(c ? await sb.from('m360_contratos').update(reg).eq('id', c.id) : await sb.from('m360_contratos').insert(reg));
      fechar(); toast('Contrato salvo.', 'ok'); ir('/s/administrativo', { aba: 'contratos' });
    }) }, 'Salvar');
    return [h('h2', {}, c ? 'Contrato' : 'Novo contrato'),
      h('datalist', { id: 'lista-forn' }, dados(forns).map((x) => h('option', { value: x.nome }))),
      h('div', { class: 'campos' }, campo('Fornecedor', fornecedor), campo('Objeto', objeto),
        h('div', { class: 'grade2' }, campo('Início da vigência', inicio), campo('Vencimento', venc)),
        h('div', { class: 'grade2' }, campo('Lembrar quantos dias antes', antec, { dica: 'O aviso aparece no app a partir dessa antecedência.' }), campo('Valor mensal (R$)', valor)),
        h('div', { class: 'grade2' }, campo('Setor', setor), campo('Equipamento', equip)), campo('Situação', situacao), campo('Observações', obs),
        h('div', { class: 'acoes' }, anexarBtn, estadoArq, c?.documento_id ? h('a', { class: 'btn pequeno', href: `#/documento/${c.documento_id}`, onclick: () => fechar() }, 'Abrir arquivo') : null)),
      h('div', { class: 'acoes fim' }, h('button', { class: 'btn discreto', onclick: () => fechar() }, 'Voltar'), b)];
  }, { rotulo: 'Contrato' });
}

// ---------------------------------------------------------------------------------------
async function abaFornecedores(area) {
  const lista = dados(await sb.from('m360_fornecedores').select('*').order('nome'));
  area.append(h('div', { class: 'acoes' }, h('button', { class: 'btn primario', onclick: () => editarFornecedor(null) }, icone('mais', { tamanho: 18 }), 'Novo fornecedor')),
    lista.length ? h('div', { class: 'lista' }, lista.map((f) => h('div', { class: 'item' },
      h('div', { class: 'principal' }, h('div', { class: 't' }, f.nome), h('div', { class: 's' }, [f.documento_fiscal && docFiscal(f.documento_fiscal), f.chave_pix && `Pix: ${f.chave_pix}`].filter(Boolean).join(' · '))),
      h('div', { class: 'lado' }, h('a', { class: 'btn pequeno', href: `#/s/administrativo?aba=documentos&fornecedor=${encodeURIComponent(f.documento_fiscal || f.nome)}` }, 'Documentos'), h('button', { class: 'btn pequeno', onclick: () => editarFornecedor(f) }, 'Editar'))))) : vazio('Nenhum fornecedor cadastrado.'));
}

function editarFornecedor(f) {
  modal((fechar) => {
    const nome = entrada({ value: f?.nome ?? '' });
    const doc = entrada({ value: f?.documento_fiscal ? docFiscal(f.documento_fiscal) : '', inputmode: 'numeric' });
    const pix = entrada({ value: f?.chave_pix ?? '' });
    const obs = h('textarea', { value: f?.observacoes ?? '' });
    const b = h('button', { class: 'btn primario', onclick: () => comBotao(b, async () => {
      if (!nome.value.trim()) { toast('Informe o nome.', 'erro'); return; }
      if (!docFiscalOk(doc.value)) { toast('CPF/CNPJ inválido.', 'erro'); return; }
      const reg = { nome: nome.value.trim(), documento_fiscal: soDigitos(doc.value) || null, chave_pix: pix.value.trim() || null, observacoes: obs.value.trim() || null };
      dados(f ? await sb.from('m360_fornecedores').update(reg).eq('id', f.id) : await sb.from('m360_fornecedores').insert(reg));
      fechar(); toast('Fornecedor salvo.', 'ok'); ir('/s/administrativo', { aba: 'fornecedores' });
    }) }, 'Salvar');
    return [h('h2', {}, f ? 'Fornecedor' : 'Novo fornecedor'), h('div', { class: 'campos' }, campo('Nome', nome), campo('CPF/CNPJ', doc), campo('Chave Pix', pix), campo('Observações', obs)),
      h('div', { class: 'acoes fim' }, h('button', { class: 'btn discreto', onclick: () => fechar() }, 'Voltar'), b)];
  }, { rotulo: 'Fornecedor' });
}
