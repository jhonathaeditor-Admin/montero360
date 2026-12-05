// Financeiro e Prestação de Contas: caixa aberto, fila de revisão, Nota pendente, fechamento e entregas.
// Documento, pagamento, vínculo e período de caixa são registros separados; a data efetiva do pagamento define o caixa.
import { icone } from '../icones.js';
import { baixar, dados, rpc, sb } from '../api.js';
import { salvarArquivo } from '../arquivos.js';
import { pagamentoManual, ROTULO_FORMA, ROTULO_TIPO } from '../enviar.js';
import { gerarPdf, gerarZip, nomesEntregas } from '../entregas.js';
import { itemLista, moldeSetor } from '../molde.js';
import { ir } from '../rotas.js';
import {
  aviso, brl, campo, comBotao, confirmar, dataBR, dataHoraBR, docFiscal, entrada, h, hojeISO, lerCentavos, limpar, modal, pedirTexto,
  ROTULOS_SETOR, selo, seletor, toast, toastErro, uuid, vazio,
} from '../ui.js';

const ABAS = [['caixa', 'Caixa aberto'], ['revisao', 'Revisão'], ['pendencias', 'Nota pendente'], ['notas', 'Notas a pagar'], ['fechamentos', 'Fechamentos']];
export const SITUACAO = { conferido: ['Conferido', 'verde'], nota_pendente: ['Nota pendente', 'ambar'], nota_parcial: ['Nota parcial', 'ambar'], em_revisao: ['Em revisão', 'ambar'], cancelado: ['Cancelado', ''] };
const ROTULO_REVISAO = {
  documento_a_conferir: 'Leitura a conferir', leitura_falhou: 'Leitura falhou', candidatos_multiplos: 'Vários pagamentos possíveis',
  valor_divergente: 'Valores diferentes', fornecedor_ambiguo: 'Favorecido incerto', pix_varias_notas: 'Um Pix para várias notas',
  pagamento_parcial: 'Pagamento parcial', duplicidade_suspeita: 'Possível duplicidade', pagamento_retroativo: 'Pagamento de caixa encerrado',
  documento_duplicado: 'Documento repetido',
};
const seloSituacao = (s) => selo(...(SITUACAO[s] ?? [s, '']));

async function periodoAberto() {
  return dados(await sb.from('m360_periodos').select('*').eq('status', 'aberto').maybeSingle());
}

export async function telaFinanceiro({ params }) {
  const aba = ABAS.some(([a]) => a === params.aba) ? params.aba : 'caixa';
  const nRev = (await sb.from('m360_revisoes').select('id', { count: 'exact', head: true }).is('resolvido_em', null)).count ?? 0;
  const abas = ABAS.map(([a, t]) => [a, a === 'revisao' && nRev ? `${t} (${nRev})` : t]);
  const tela = moldeSetor('financeiro', { abas, abaAtual: aba, subtitulo: 'Prestação de contas: pagamentos, notas e fechamento' });
  if (aba === 'caixa') await abaCaixa(tela.area);
  else if (aba === 'revisao') await abaRevisao(tela.area);
  else if (aba === 'pendencias') await abaPendencias(tela.area);
  else if (aba === 'notas') await abaNotas(tela.area);
  else await abaFechamentos(tela.area);
  return tela;
}

export function itemPagamento(p) {
  return itemLista({
    titulo: h('span', {}, `${dataBR(p.data_pagamento)} · ${p.favorecido_nome ?? 'favorecido não informado'}`),
    sub: [ROTULO_FORMA[p.forma], p.descricao, p.obra_titulo && `obra ${p.obra_titulo}`, p.origem === 'manual' && 'sem comprovante', p.retroativo && 'retroativo'].filter(Boolean).join(' · '),
    lado: h('span', { class: 'chips' }, h('span', { class: 'num' }, brl(p.valor_centavos)), seloSituacao(p.situacao)),
    href: `#/pagamento/${p.id}`, teste: 'item-pagamento',
  });
}

async function abaCaixa(area) {
  const per = await periodoAberto();
  if (!per) {
    area.append(aviso('Nenhum caixa aberto', 'Abra o primeiro caixa informando a data de início (normalmente o dia 1º do mês corrente).', 'ambar'), botaoPrimeiroCaixa());
    return;
  }
  const pags = dados(await sb.from('m360_v_pagamentos').select('*').eq('periodo_id', per.id).neq('status', 'cancelado').order('data_pagamento').order('registrado_em'));
  const conf = pags.filter((p) => p.status === 'confirmado');
  const total = conf.reduce((s, p) => s + Number(p.valor_centavos), 0);
  const pend = conf.filter((p) => p.situacao !== 'conferido');
  const soma = (l) => l.reduce((s, p) => s + Number(p.valor_centavos), 0);
  // Valores primeiro: o que foi pago, o que já tem nota conferida e o que ainda espera nota.
  area.append(
    h('div', { class: 'metricas tres' },
      h('div', { class: 'metrica destaque' }, h('small', {}, 'Pago no caixa'), h('b', { class: 'num', 'data-teste': 'total-caixa' }, brl(total))),
      h('div', { class: 'metrica' }, h('small', {}, 'Conferido'), h('b', { class: 'num' }, brl(soma(conf.filter((p) => p.situacao === 'conferido'))))),
      h('div', { class: `metrica ${pend.length ? 'atencao-ambar' : ''}` }, h('small', {}, pend.length ? `Nota pendente (${pend.length})` : 'Nota pendente'), h('b', { class: 'num' }, brl(soma(pend))))),
    h('p', { class: 'texto2 pequeno' }, `Caixa aberto desde ${dataBR(per.inicio)} · ${conf.length === 1 ? '1 pagamento' : `${conf.length} pagamentos`}`),
    h('div', { class: 'acoes' },
      h('a', { class: 'btn primario', href: '#/fechamento', 'data-teste': 'ir-fechamento' }, icone('cadeado', { tamanho: 18 }), 'Fechar caixa…'),
      h('a', { class: 'btn', href: '#/enviar?setor=financeiro' }, icone('documento', { tamanho: 18 }), 'Enviar comprovante ou nota'),
      h('button', { class: 'btn', onclick: () => pagamentoManual(null, { setor: 'financeiro' }) }, icone('caneta', { tamanho: 18 }), 'Pagamento sem comprovante')),
    pags.length ? h('div', { class: 'lista', 'data-teste': 'lista-pagamentos' }, pags.map(itemPagamento)) : vazio('Nenhum pagamento neste caixa ainda.'));
}

function botaoPrimeiroCaixa() {
  const data = entrada({ type: 'date', value: `${hojeISO().slice(0, 8)}01` });
  const b = h('button', { class: 'btn primario', onclick: () => comBotao(b, async () => { await rpc('m360_abrir_primeiro_caixa', { p_inicio: data.value }); toast('Caixa aberto.', 'ok'); ir('/s/financeiro'); }) }, 'Abrir caixa');
  return h('div', { class: 'bloco' }, campo('Início do caixa', data), b);
}

// ---------------------------------------------------------------------------------------
async function abaRevisao(area) {
  const revs = dados(await sb.from('m360_revisoes').select('*').is('resolvido_em', null).order('criado_em'));
  if (!revs.length) { area.append(vazio('Nada para revisar.')); return; }
  const docIds = revs.map((r) => r.documento_id).filter(Boolean);
  const pagIds = revs.map((r) => r.pagamento_id).filter(Boolean);
  const [docs, pags] = await Promise.all([
    docIds.length ? sb.from('m360_v_documentos').select('id, tipo, emitente_nome, favorecido_nome, valor_centavos, data_emissao, data_pagamento, nome_original').in('id', docIds) : { data: [] },
    pagIds.length ? sb.from('m360_v_pagamentos').select('id, favorecido_nome, valor_centavos, data_pagamento, forma, situacao').in('id', pagIds) : { data: [] },
  ]);
  const D = Object.fromEntries(dados(docs).map((d) => [d.id, d]));
  const P = Object.fromEntries(dados(pags).map((p) => [p.id, p]));
  area.append(h('p', { class: 'texto2' }, 'Casos que o sistema não decide sozinho. Valor igual não basta para vincular.'));
  for (const r of revs) {
    const d = D[r.documento_id], p = P[r.pagamento_id];
    const resolver = async (acao, pedir) => {
      let obs = null;
      if (pedir) { obs = await pedirTexto(pedir, { rotulo: 'Justificativa / observação', minimo: 3 }); if (!obs) return; }
      try { await rpc('m360_resolver_revisao', { p_revisao: r.id, p_acao: acao, p_observacao: obs }); toast('Revisão resolvida.', 'ok'); ir('/s/financeiro', { aba: 'revisao' }); } catch (e) { toastErro(e); }
    };
    const acoes = [];
    if (['documento_a_conferir', 'leitura_falhou'].includes(r.tipo) && d) acoes.push(h('a', { class: 'btn primario pequeno', href: `#/documento/${d.id}` }, 'Conferir documento'));
    if (r.tipo === 'pagamento_retroativo') {
      acoes.push(h('button', { class: 'btn primario pequeno', 'data-teste': 'lancar-retroativo', onclick: () => resolver('lancar_no_caixa_aberto', 'Lançar no caixa aberto (o caixa encerrado não muda)') }, 'Lançar no caixa aberto'),
        h('button', { class: 'btn pequeno', onclick: () => resolver('cancelar_pagamento', 'Cancelar este pagamento') }, 'Cancelar pagamento'));
    }
    if (r.tipo === 'duplicidade_suspeita') {
      acoes.push(h('button', { class: 'btn primario pequeno', onclick: () => resolver('confirmar_pagamento') }, 'É outro pagamento'),
        h('button', { class: 'btn pequeno', onclick: () => resolver('cancelar_pagamento', 'É reenvio do mesmo pagamento') }, 'É reenvio (cancelar)'));
    }
    if (['candidatos_multiplos', 'valor_divergente', 'fornecedor_ambiguo', 'pix_varias_notas', 'pagamento_parcial', 'documento_duplicado'].includes(r.tipo)) {
      if (d) acoes.push(h('a', { class: 'btn pequeno', href: `#/documento/${d.id}` }, 'Abrir nota e vincular'));
      if (p) acoes.push(h('a', { class: 'btn pequeno', href: `#/pagamento/${p.id}` }, 'Abrir pagamento'));
    }
    if (!['pagamento_retroativo', 'duplicidade_suspeita'].includes(r.tipo)) acoes.push(h('button', { class: 'btn discreto pequeno', onclick: () => resolver('descartar', 'Encerrar sem ação') }, 'Encerrar'));
    area.append(h('div', { class: 'bloco', 'data-teste': `revisao-${r.tipo}` },
      h('h3', {}, selo(ROTULO_REVISAO[r.tipo] ?? r.tipo, 'ambar'), h('small', { class: 'texto2' }, ` desde ${dataHoraBR(r.criado_em)}`)),
      h('p', {}, r.mensagem),
      d ? h('div', { class: 'linha-resumo' }, h('span', {}, `${ROTULO_TIPO[d.tipo]}: ${d.emitente_nome ?? d.favorecido_nome ?? d.nome_original ?? '—'}${d.data_emissao ? ` · ${dataBR(d.data_emissao)}` : ''}`), h('span', { class: 'num' }, d.valor_centavos ? brl(d.valor_centavos) : '—')) : null,
      p ? h('div', { class: 'linha-resumo' }, h('span', {}, `Pagamento ${dataBR(p.data_pagamento)} · ${p.favorecido_nome ?? '—'} · ${ROTULO_FORMA[p.forma]}`), h('span', { class: 'num' }, brl(p.valor_centavos))) : null,
      h('div', { class: 'acoes' }, acoes)));
  }
}

// ---------------------------------------------------------------------------------------
async function abaPendencias(area) {
  const [pags, pendFech] = await Promise.all([
    sb.from('m360_v_pagamentos').select('*').eq('status', 'confirmado').in('situacao', ['nota_pendente', 'nota_parcial']).order('data_pagamento'),
    sb.from('m360_pendencias').select('pagamento_id, justificativa, tipo, fechamento:m360_fechamentos(rotulo)').is('regularizada_em', null),
  ]);
  const deFechamento = Object.fromEntries(dados(pendFech).map((x) => [x.pagamento_id, x]));
  const lista = dados(pags);
  area.append(h('p', { class: 'texto2' }, 'Pagamentos que já saíram do caixa e ainda não têm nota. Os de caixas encerrados continuam aqui até a nota chegar; o relatório já emitido não muda.'));
  if (!lista.length) { area.append(vazio('Nenhuma nota pendente.')); return; }
  area.append(h('div', { class: 'lista', 'data-teste': 'lista-pendencias' }, lista.map((p) => {
    const f = deFechamento[p.id];
    return itemLista({
      titulo: `${dataBR(p.data_pagamento)} · ${p.favorecido_nome ?? '—'}`,
      sub: [f ? `do caixa encerrado ${f.fechamento?.rotulo} — “${f.justificativa}”` : `caixa ${p.periodo_rotulo}`, p.situacao === 'nota_parcial' && `falta comprovar ${brl(p.valor_centavos - p.coberto_centavos)}`].filter(Boolean).join(' · '),
      lado: h('span', { class: 'chips' }, h('span', { class: 'num' }, brl(p.valor_centavos)), seloSituacao(p.situacao), f ? selo('caixa encerrado', '') : null),
      href: `#/pagamento/${p.id}`, teste: 'item-pendencia',
    });
  })));
}

async function abaNotas(area) {
  const docs = dados(await sb.from('m360_v_documentos').select('id, tipo, emitente_nome, data_emissao, valor_centavos, pago_centavos, situacao_pagamento, obra_titulo, assunto').in('situacao_pagamento', ['aguardando_pagamento', 'parcial']).order('data_emissao'));
  area.append(h('p', { class: 'texto2' }, 'Notas conferidas que ainda não têm pagamento vinculado (não entram no caixa enquanto não forem pagas).'),
    docs.length ? h('div', { class: 'lista' }, docs.map((d) => itemLista({
      titulo: `${d.emitente_nome ?? '—'} · ${ROTULO_TIPO[d.tipo]}`, sub: [d.data_emissao && `emissão ${dataBR(d.data_emissao)}`, d.assunto, d.obra_titulo && `obra ${d.obra_titulo}`].filter(Boolean).join(' · '),
      lado: h('span', { class: 'chips' }, h('span', { class: 'num' }, brl(d.valor_centavos - d.pago_centavos)), selo(d.situacao_pagamento === 'parcial' ? 'paga em parte' : 'aguardando pagamento', 'ambar')),
      href: `#/documento/${d.id}`,
    }))) : vazio('Nenhuma nota aguardando pagamento.'));
}

// ---------------------------------------------------------------------------------------
async function abaFechamentos(area) {
  const lista = dados(await sb.from('m360_fechamentos').select('id, rotulo, inicio, corte, total_centavos, qtd_pagamentos, qtd_pendentes, total_pendente_centavos, fechado_em, fechado_por, pdf_arquivo_id, zip_arquivo_id').order('inicio', { ascending: false }));
  const nomes = Object.fromEntries(dados(await sb.from('m360_perfis').select('user_id, nome')).map((p) => [p.user_id, p.nome]));
  if (!lista.length) { area.append(vazio('Nenhum caixa encerrado ainda.')); return; }
  for (const f of lista) area.append(await blocoFechamento(f, nomes));
}

async function blocoFechamento(f, nomes) {
  const ids = [f.pdf_arquivo_id, f.zip_arquivo_id].filter(Boolean);
  const arqs = ids.length ? dados(await sb.from('m360_arquivos').select('id, bucket, caminho, nome_original').in('id', ids)) : [];
  const A = Object.fromEntries(arqs.map((a) => [a.id, a]));
  const baixarBtn = (id, texto) => (A[id] ? h('button', { class: 'btn pequeno', onclick: (e) => comBotao(e.currentTarget, async () => salvarNoAparelho(await baixar(A[id].bucket, A[id].caminho), A[id].nome_original)) }, icone('baixar', { tamanho: 18 }), texto) : null);
  const corpo = h('div', { class: 'bloco', 'data-teste': 'fechamento' },
    h('h3', {}, f.rotulo, ' ', selo('encerrado', 'verde')),
    h('div', { class: 'linha-resumo' }, h('span', {}, 'Período'), h('span', {}, `${dataBR(f.inicio)} a ${dataBR(f.corte)}`)),
    h('div', { class: 'linha-resumo' }, h('span', {}, 'Total pago'), h('span', { class: 'num' }, brl(f.total_centavos))),
    h('div', { class: 'linha-resumo' }, h('span', {}, 'Pagamentos'), h('span', { class: 'num' }, String(f.qtd_pagamentos))),
    h('div', { class: 'linha-resumo' }, h('span', {}, 'Pendências na data do fechamento'), h('span', {}, f.qtd_pendentes ? selo(`${f.qtd_pendentes} · ${brl(f.total_pendente_centavos)}`, 'ambar') : '0')),
    h('div', { class: 'linha-resumo' }, h('span', {}, 'Fechado por'), h('span', {}, `${nomes[f.fechado_por] ?? '—'} em ${dataHoraBR(f.fechado_em)}`)),
    h('div', { class: 'acoes' }, baixarBtn(f.pdf_arquivo_id, 'PDF do conselho'), baixarBtn(f.zip_arquivo_id, 'ZIP da administradora'),
      !f.pdf_arquivo_id || !f.zip_arquivo_id ? h('button', { class: 'btn pequeno primario', 'data-teste': 'gerar-entregas', onclick: (e) => comBotao(e.currentTarget, async () => { await gerarEntregas(f.id); ir('/s/financeiro', { aba: 'fechamentos' }); }, 'Gerando…') }, 'Gerar PDF e ZIP') : null));
  return corpo;
}

export function salvarNoAparelho(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: nome, class: 'oculto' });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

// Gera as duas entregas a partir do retrato gravado, guarda em área privada e registra no fechamento.
export async function gerarEntregas(fechamentoId, aoProgredir) {
  const f = dados(await sb.from('m360_fechamentos').select('*').eq('id', fechamentoId).single());
  const nomes = nomesEntregas(f.retrato);
  const resultado = {};
  if (!f.pdf_arquivo_id) {
    const bytes = await gerarPdf(f.retrato);
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const { arquivo } = await salvarArquivo('m360-entregas', new File([blob], nomes.pdf, { type: 'application/pdf' }), { nome: nomes.pdf });
    await rpc('m360_registrar_entrega', { p_fechamento: f.id, p_tipo: 'pdf', p_arquivo: arquivo.id });
    resultado.pdf = { blob, nome: nomes.pdf };
  }
  if (!f.zip_arquivo_id) {
    const blob = await gerarZip(f.retrato, (a) => baixar(a.bucket, a.caminho), aoProgredir);
    const { arquivo } = await salvarArquivo('m360-entregas', new File([blob], nomes.zip, { type: 'application/zip' }), { nome: nomes.zip });
    await rpc('m360_registrar_entrega', { p_fechamento: f.id, p_tipo: 'zip', p_arquivo: arquivo.id });
    resultado.zip = { blob, nome: nomes.zip };
  }
  return resultado;
}

// ---------------------------------------------------------------------------------------
// Fechamento: prévia → justificativas → confirmação explícita (idempotente) → entregas
export async function telaFechamento({ params }) {
  const tela = moldeSetor('financeiro', { titulo: 'Fechar caixa', subtitulo: 'Nada é fechado automaticamente: confira a prévia e confirme.' });
  const per = await periodoAberto();
  if (!per) { tela.area.append(aviso('Nenhum caixa aberto', 'Abra o caixa no Financeiro.', 'ambar')); return tela; }
  const corteParam = params.corte && /^\d{4}-\d{2}-\d{2}$/.test(params.corte) ? params.corte : null;
  const previa = await rpc('m360_previa_fechamento', { p_corte: corteParam });
  const corte = previa.periodo.corte;
  const t = previa.totais;
  const chaveSessao = `m360.fechamento.${per.id}`;
  const chave = sessionStorage.getItem(chaveSessao) || uuid();
  sessionStorage.setItem(chaveSessao, chave);

  const corteEl = entrada({ type: 'date', value: corte, min: per.inicio, max: hojeISO(), 'data-teste': 'data-corte' });
  tela.area.append(h('div', { class: 'bloco' },
    h('h3', {}, `Período: ${previa.periodo.rotulo}`),
    h('div', { class: 'grade2' }, campo('Início do caixa', entrada({ type: 'date', value: per.inicio, disabled: true })), campo('Data de corte (último dia que entra)', corteEl)),
    h('p', { 'data-teste': 'corte-explicado' }, previa.corte_explicado),
    h('button', { class: 'btn pequeno', onclick: () => ir('/fechamento', { corte: corteEl.value }) }, 'Atualizar prévia com esta data')));

  if (previa.bloqueios.length) {
    tela.area.append(aviso('Resolva antes de fechar', previa.bloqueios.map((b) => b.mensagem).join(' '), 'verm'),
      h('div', { class: 'acoes' }, h('a', { class: 'btn', href: '#/s/financeiro?aba=revisao' }, 'Abrir a fila de revisão')));
  }
  if (previa.virada.length) {
    tela.area.append(h('div', { class: 'bloco', 'data-teste': 'virada' }, h('h3', {}, 'Pagamentos na virada do corte (horário de Brasília)'),
      previa.virada.map((v) => h('div', { class: 'linha-resumo' }, h('span', {}, `${dataBR(v.data_pagamento)}${v.hora_pagamento ? ` ${String(v.hora_pagamento).slice(0, 5)}` : ''} · ${v.favorecido ?? '—'} · ${brl(v.valor_centavos)}`),
        v.entra_neste_caixa ? selo('entra neste caixa', 'verde') : selo('vai para o próximo', '')))));
  }
  if (previa.pendencias_anteriores.length) {
    tela.area.append(aviso('Pendências de caixas anteriores', `${previa.pendencias_anteriores.length} pagamento(s) de caixas encerrados ainda sem nota. Eles continuam em aberto e não mudam os relatórios já emitidos.`, 'ambar'));
  }

  const resumo = h('div', { class: 'metricas' },
    h('div', { class: 'metrica' }, h('small', {}, 'Total pago'), h('b', { class: 'num', 'data-teste': 'previa-total' }, brl(t.total_centavos))),
    h('div', { class: 'metrica' }, h('small', {}, 'Pagamentos'), h('b', { class: 'num' }, String(t.qtd_pagamentos))),
    h('div', { class: 'metrica' }, h('small', {}, 'Conferidos'), h('b', { class: 'num' }, String(t.qtd_conferidos))),
    h('div', { class: 'metrica' }, h('small', {}, 'Nota pendente'), h('b', { class: 'num' }, t.qtd_pendentes ? selo(`${t.qtd_pendentes} · ${brl(t.total_pendente_centavos)}`, 'ambar') : '0')));
  tela.area.append(resumo);

  // Lista com justificativa obrigatória para cada pendência
  const justificativas = new Map();
  const tabela = h('div', { class: 'lista', 'data-teste': 'previa-pagamentos' }, previa.pagamentos.map((p) => {
    const pend = p.situacao !== 'conferido';
    const just = pend ? h('textarea', { rows: 2, 'data-teste': 'justificativa', placeholder: p.forma === 'pix' ? 'Ex.: Pix pago, nota será emitida pelo fornecedor até dia 10.' : 'Por que ainda não há nota?' }) : null;
    if (just) justificativas.set(p.pagamento_id, just);
    return h('div', { class: `item ${pend ? 'destaque-pendente' : ''}`, style: { display: 'block' } },
      h('div', { class: 'linha-resumo' }, h('span', {}, `${String(p.seq).padStart(3, '0')} · ${dataBR(p.data_pagamento)} · ${p.favorecido}`), h('span', { class: 'chips' }, h('span', { class: 'num' }, brl(p.valor_centavos)), seloSituacao(p.situacao))),
      h('div', { class: 's' }, [ROTULO_FORMA[p.forma], p.descricao, p.documentos.length ? `${p.documentos.length} arquivo(s)` : 'sem arquivo', p.retroativo && 'lançamento retroativo'].filter(Boolean).join(' · ')),
      just ? campo('Justificativa da pendência (obrigatória)', just) : null);
  }));
  tela.area.append(h('h3', {}, 'Pagamentos que entram'), previa.pagamentos.length ? tabela : vazio('Nenhum pagamento até a data de corte.'));
  if (previa.pagamentos_apos_corte.length) tela.area.append(h('p', { class: 'texto2' }, `${previa.pagamentos_apos_corte.length} pagamento(s) com data depois do corte ficam no próximo caixa.`));

  const erro = h('div', { class: 'msg-erro', role: 'alert' });
  const fechar = h('button', { class: 'btn primario largo', 'data-teste': 'confirmar-fechamento', disabled: previa.bloqueios.length > 0 }, `Fechar o caixa de ${previa.periodo.rotulo} (corte ${dataBR(corte)})`);
  fechar.addEventListener('click', () => comBotao(fechar, async () => {
    erro.textContent = '';
    if (corteEl.value !== corte) { erro.textContent = 'Você mudou a data de corte: atualize a prévia antes de fechar.'; return; }
    const lista = [];
    for (const [id, el] of justificativas) {
      if (el.value.trim().length < 5) { el.closest('.campo')?.classList.add('erro'); erro.textContent = 'Escreva a justificativa de cada pendência (mínimo 5 caracteres).'; el.focus(); return; }
      lista.push({ pagamento_id: id, texto: el.value.trim() });
    }
    const ok = await confirmar('Confirmar o fechamento?', `Período ${previa.periodo.rotulo}: ${dataBR(per.inicio)} a ${dataBR(corte)} (até 23h59, horário de Brasília). ${t.qtd_pagamentos} pagamento(s), total ${brl(t.total_centavos)}, ${t.qtd_pendentes} pendência(s). Depois de fechado, valores e datas desse caixa não mudam.`, { sim: 'Fechar caixa' });
    if (!ok) return;
    const f = await rpc('m360_fechar_caixa', { p_periodo: per.id, p_corte: corte, p_chave: chave, p_justificativas: lista });
    sessionStorage.removeItem(chaveSessao);
    await mostrarFechado(tela, f);
  }, 'Fechando…'));
  tela.area.append(erro, fechar);
  return tela;
}

async function mostrarFechado(tela, f) {
  const progresso = h('div', { class: 'progresso' }, h('span', { style: { width: '0%' } }));
  const estado = h('p', { 'aria-live': 'polite' }, 'Gerando o PDF do conselho e o ZIP da administradora…');
  limpar(tela.area, aviso(`Caixa ${f.rotulo} fechado`, `Total ${brl(f.total_centavos)} em ${f.qtd_pagamentos} pagamento(s). Fechado em ${dataHoraBR(f.fechado_em)}. Um novo caixa foi aberto a partir de ${dataBR(addDia(f.corte))}.`, 'verde'),
    h('div', { class: 'bloco', 'data-teste': 'entregas' }, h('h3', {}, 'Entregas'), progresso, estado));
  window.scrollTo(0, 0);
  try {
    const r = await gerarEntregas(f.id, (p) => { progresso.firstChild.style.width = `${Math.round(p * 100)}%`; });
    progresso.firstChild.style.width = '100%';
    limpar(estado, 'Entregas geradas e guardadas.');
    estado.after(h('div', { class: 'acoes' },
      r.pdf ? h('button', { class: 'btn primario', 'data-teste': 'baixar-pdf', onclick: () => salvarNoAparelho(r.pdf.blob, r.pdf.nome) }, icone('baixar', { tamanho: 18 }), 'PDF do conselho') : null,
      r.zip ? h('button', { class: 'btn primario', 'data-teste': 'baixar-zip', onclick: () => salvarNoAparelho(r.zip.blob, r.zip.nome) }, icone('baixar', { tamanho: 18 }), 'ZIP da administradora') : null,
      h('a', { class: 'btn', href: '#/s/financeiro?aba=fechamentos' }, 'Ver fechamentos')));
  } catch (e) {
    limpar(estado, aviso('O caixa está fechado, mas as entregas não foram geradas', `${e.message} Você pode gerar de novo em Financeiro → Fechamentos.`, 'ambar'));
  }
}
const addDia = (iso) => new Date(Date.parse(`${iso}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

// ---------------------------------------------------------------------------------------
export async function telaPagamento({ id }) {
  const p = dados(await sb.from('m360_v_pagamentos').select('*').eq('id', id).maybeSingle());
  if (!p) throw new Error('Pagamento não encontrado.');
  const [vinc, pends, hist, perfis] = await Promise.all([
    sb.from('m360_vinculos').select('*').eq('pagamento_id', id).order('criado_em'),
    sb.from('m360_pendencias').select('justificativa, criada_em, regularizada_em, fechamento:m360_fechamentos(rotulo)').eq('pagamento_id', id),
    sb.from('m360_historico').select('acao, mudancas, por, em').eq('tabela', 'm360_pagamentos').eq('registro_id', id).order('em'),
    sb.from('m360_perfis').select('user_id, nome'),
  ]);
  const nomes = Object.fromEntries(dados(perfis).map((x) => [x.user_id, x.nome]));
  const vinculos = dados(vinc);
  const docIds = [...new Set([...vinculos.map((v) => v.documento_id), p.comprovante_id].filter(Boolean))];
  const docs = docIds.length ? dados(await sb.from('m360_v_documentos').select('id, tipo, emitente_nome, numero_nota, data_emissao, valor_centavos').in('id', docIds)) : [];
  const D = Object.fromEntries(docs.map((d) => [d.id, d]));
  const tela = moldeSetor('financeiro', { titulo: `Pagamento · ${brl(p.valor_centavos)}`, subtitulo: `${dataBR(p.data_pagamento)} · ${p.favorecido_nome ?? 'favorecido não informado'}` });
  tela.area.append(h('div', { class: 'bloco' },
    h('div', { class: 'chips' }, seloSituacao(p.situacao), p.retroativo ? selo('retroativo', 'ambar') : null, p.periodo_rotulo ? selo(`caixa ${p.periodo_rotulo}${p.periodo_status === 'fechado' ? ' (encerrado)' : ''}`) : null),
    ...[['Data efetiva', `${dataBR(p.data_pagamento)}${p.hora_pagamento ? ` às ${String(p.hora_pagamento).slice(0, 5)}` : ''}`], ['Forma', ROTULO_FORMA[p.forma]],
      ['Favorecido', `${p.favorecido_nome ?? '—'}${p.favorecido_doc ? ` · ${docFiscal(p.favorecido_doc)}` : ''}`], ['Transação', p.id_transacao], ['Descrição', p.descricao],
      ['Setor', p.setor && ROTULOS_SETOR[p.setor]], ['Obra', p.obra_titulo], ['Comprovado por notas', `${brl(p.coberto_centavos)} de ${brl(p.valor_centavos)}`],
      ['Origem', p.origem === 'manual' ? `sem comprovante — ${p.justificativa_manual}` : 'comprovante bancário'], ['Registrado', `${dataHoraBR(p.registrado_em)} · ${nomes[p.registrado_por] ?? '—'}`],
      p.status === 'cancelado' ? ['Cancelado', `${dataHoraBR(p.cancelado_em)}: ${p.motivo_cancelamento}`] : null]
      .filter((x) => x && x[1]).map(([r, v]) => h('div', { class: 'linha-resumo' }, h('span', {}, r), h('span', {}, v)))));

  const blocoDocs = h('div', { class: 'bloco', 'data-teste': 'documentos-pagamento' }, h('h3', {}, 'Comprovante e notas'));
  if (p.comprovante_id && D[p.comprovante_id]) blocoDocs.append(itemLista({ titulo: `Comprovante · ${ROTULO_TIPO[D[p.comprovante_id].tipo]}`, href: `#/documento/${p.comprovante_id}` }));
  for (const v of vinculos) {
    const d = D[v.documento_id];
    blocoDocs.append(h('div', { class: 'item', style: { opacity: v.desfeito_em ? 0.6 : 1 } },
      h('div', { class: 'principal' }, h('a', { class: 't', href: `#/documento/${v.documento_id}` }, `${ROTULO_TIPO[d?.tipo] ?? 'Documento'} ${d?.numero_nota ?? ''} · ${d?.emitente_nome ?? ''}`),
        h('div', { class: 's' }, `${v.origem === 'automatico' ? 'Automático' : 'Manual'}: ${v.motivo}`), v.desfeito_em ? h('div', { class: 's' }, `Desfeito: ${v.motivo_desfazer}`) : null),
      h('div', { class: 'lado' }, h('span', { class: 'num' }, brl(v.valor_centavos)), !v.desfeito_em ? h('button', { class: 'btn pequeno', onclick: async () => {
        const motivo = await pedirTexto('Desfazer vínculo', { texto: 'Os originais continuam guardados.', rotulo: 'Motivo', minimo: 3, sim: 'Desfazer' });
        if (!motivo) return;
        try { await rpc('m360_desfazer_vinculo', { p_vinculo: v.id, p_motivo: motivo }); toast('Vínculo desfeito.', 'ok'); ir(`/pagamento/${id}`); } catch (e) { toastErro(e); }
      } }, 'Desfazer') : null)));
  }
  if (p.status === 'confirmado' && p.situacao !== 'conferido') {
    blocoDocs.append(h('div', { class: 'acoes' },
      h('a', { class: 'btn primario', href: `#/enviar?setor=${p.setor ?? 'financeiro'}${p.obra_id ? `&obra=${p.obra_id}` : ''}` }, icone('documento', { tamanho: 18 }), 'Enviar a nota'),
      h('button', { class: 'btn', 'data-teste': 'vincular-nota', onclick: () => vincularNota(p) }, icone('vinculo', { tamanho: 18 }), 'Vincular nota já enviada')));
  }
  tela.area.append(blocoDocs);

  const pendencias = dados(pends);
  if (pendencias.length) {
    tela.area.append(h('div', { class: 'bloco' }, h('h3', {}, 'Pendência em fechamento'), pendencias.map((x) => h('div', { class: 'linha-resumo' },
      h('span', {}, `${x.fechamento?.rotulo}: “${x.justificativa}”`), x.regularizada_em ? selo(`regularizada ${dataHoraBR(x.regularizada_em)}`, 'verde') : selo('em aberto', 'ambar')))));
  }
  if (p.status !== 'cancelado' && p.periodo_status !== 'fechado') {
    tela.area.append(h('div', { class: 'acoes' }, h('button', { class: 'btn perigo', onclick: async () => {
      const motivo = await pedirTexto('Cancelar pagamento', { texto: 'Use para lançamento duplicado ou feito por engano. Os originais continuam guardados.', rotulo: 'Motivo', minimo: 5, sim: 'Cancelar pagamento' });
      if (!motivo) return;
      try { await rpc('m360_cancelar_pagamento', { p_pagamento: id, p_motivo: motivo }); toast('Pagamento cancelado.'); ir(`/pagamento/${id}`); } catch (e) { toastErro(e); }
    } }, 'Cancelar pagamento')));
  }
  const hs = dados(hist);
  tela.area.append(h('div', { class: 'bloco' }, h('h3', {}, 'Histórico'), hs.map((x) => h('div', { class: 's' }, `${dataHoraBR(x.em)} · ${x.acao} · ${nomes[x.por] ?? 'sistema'}${x.mudancas ? ` · ${Object.keys(x.mudancas).join(', ')}` : ''}`))));
  return tela;
}

async function vincularNota(p) {
  const docs = dados(await sb.from('m360_v_documentos').select('id, tipo, emitente_nome, emitente_doc, numero_nota, data_emissao, valor_centavos, pago_centavos')
    .in('situacao_pagamento', ['aguardando_pagamento', 'parcial']).order('data_emissao', { ascending: false }).limit(100));
  modal((fechar) => {
    const opcoes = docs.map((d) => h('label', { class: 'item' }, h('input', { type: 'radio', name: 'doc', value: d.id }),
      h('div', { class: 'principal' }, h('div', { class: 't' }, `${d.emitente_nome ?? '—'} · ${ROTULO_TIPO[d.tipo]} ${d.numero_nota ?? ''}`),
        h('div', { class: 's' }, `${d.emitente_doc ? docFiscal(d.emitente_doc) : 'sem CPF/CNPJ'} · emissão ${dataBR(d.data_emissao)}`)),
      h('div', { class: 'lado num' }, brl(d.valor_centavos - d.pago_centavos))));
    const valor = entrada({ inputmode: 'decimal', placeholder: 'em branco = o que faltar' });
    const motivo = entrada({ placeholder: 'Ex.: mesma obra, fornecedor confirmou por e-mail' });
    const b = h('button', { class: 'btn primario', onclick: () => comBotao(b, async () => {
      const sel = opcoes.map((o) => o.querySelector('input')).find((i) => i.checked);
      if (!sel) { toast('Escolha a nota.', 'erro'); return; }
      const v = valor.value.trim() ? lerCentavos(valor.value) : null;
      if (Number.isNaN(v)) { toast('Valor inválido.', 'erro'); return; }
      if (motivo.value.trim().length < 3) { toast('Explique o motivo.', 'erro'); return; }
      await rpc('m360_vincular_manual', { p_documento: sel.value, p_pagamento: p.id, p_valor_centavos: v, p_motivo: motivo.value.trim() });
      fechar(); toast('Nota vinculada.', 'ok'); ir(`/pagamento/${p.id}`);
    }) }, 'Vincular');
    return [h('h2', {}, 'Vincular nota a este pagamento'), h('p', {}, `${brl(p.valor_centavos)} pagos a ${p.favorecido_nome ?? '—'} em ${dataBR(p.data_pagamento)}.`),
      docs.length ? h('div', { class: 'lista' }, opcoes) : h('p', { class: 'vazio' }, 'Nenhuma nota conferida aguardando pagamento. Envie a nota primeiro.'),
      h('div', { class: 'campos' }, campo('Valor deste vínculo (R$)', valor), campo('Motivo', motivo)),
      h('div', { class: 'acoes fim' }, h('button', { class: 'btn discreto', onclick: () => fechar() }, 'Voltar'), docs.length ? b : null)];
  }, { rotulo: 'Vincular nota' });
}

// ---------------------------------------------------------------------------------------
// Atalho do iPhone: gastos e comprovantes do mês (caixa aberto ou um caixa encerrado)
export async function telaGastosMes({ params }) {
  const periodos = dados(await sb.from('m360_periodos').select('id, inicio, corte, status').order('inicio', { ascending: false }).limit(24));
  const tela = moldeSetor('financeiro', { titulo: 'Gastos e comprovantes do mês' });
  if (!periodos.length) { tela.area.append(aviso('Nenhum caixa aberto', 'Abra o caixa no Financeiro.', 'ambar')); return tela; }
  const per = periodos.find((x) => x.id === params.periodo) ?? periodos.find((x) => x.status === 'aberto') ?? periodos[0];
  const rotulo = (x) => (x.status === 'aberto' ? `Caixa aberto (desde ${dataBR(x.inicio)})` : `${dataBR(x.inicio)} a ${dataBR(x.corte)}`);
  const sel = seletor(periodos.map((x) => [x.id, rotulo(x)]), per.id, { 'aria-label': 'Período', onchange: (e) => ir('/gastos', { periodo: e.target.value }) });
  const pags = dados(await sb.from('m360_v_pagamentos').select('*').eq('periodo_id', per.id).eq('status', 'confirmado').order('data_pagamento', { ascending: false }));
  const total = pags.reduce((s, p) => s + Number(p.valor_centavos), 0);
  const pend = pags.filter((p) => p.situacao !== 'conferido');
  tela.area.append(sel,
    h('div', { class: 'metricas' },
      h('div', { class: 'metrica' }, h('small', {}, 'Total pago'), h('b', { class: 'num', 'data-teste': 'gastos-total' }, brl(total))),
      h('div', { class: 'metrica' }, h('small', {}, 'Com nota'), h('b', { class: 'num' }, String(pags.length - pend.length))),
      h('div', { class: 'metrica' }, h('small', {}, 'Nota pendente'), h('b', { class: 'num' }, pend.length ? selo(String(pend.length), 'ambar') : '0'))),
    h('div', { class: 'acoes' }, h('a', { class: 'btn primario largo', href: '#/enviar?setor=financeiro', 'data-teste': 'gastos-enviar' }, icone('documento', { tamanho: 18 }), 'Enviar comprovante ou nota')),
    pags.length ? h('div', { class: 'lista', 'data-teste': 'gastos-lista' }, pags.map(itemPagamento)) : vazio('Nenhum pagamento neste período.'));
  return tela;
}
