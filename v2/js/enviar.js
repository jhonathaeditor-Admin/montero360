// Enviar documento (câmera, foto ou PDF) → original salvo → leitura automática → conferência lado a lado → vínculo.
// Cada etapa é separada: se a leitura falhar, o original continua salvo e pode ser relido ou preenchido à mão.
import { icone } from './icones.js';
import { dados, funcao, linkTemporario, rpc, sb } from './api.js';
import { abrirOriginal, copiaReduzidaBase64, escolherArquivo, mimeDe, salvarArquivo } from './arquivos.js';
import { moldeSetor } from './molde.js';
import { ir } from './rotas.js';
import {
  aviso, brl, campo, centavosParaCampo, comBotao, confirmar, dataBR, dataHoraBR, docFiscal, entrada, h, hojeISO, lerCentavos,
  limpar, modal, pedirTexto, ROTULOS_SETOR, selo, seletor, toast, toastErro,
} from './ui.js';
import { dataValida, docFiscalOk, soDigitos } from './validacao.js';

export const ROTULO_TIPO = {
  indefinido: 'A definir', nota_fiscal: 'Nota fiscal', cupom_fiscal: 'Cupom fiscal', comprovante_pix: 'Comprovante de Pix',
  comprovante_pagamento: 'Comprovante de pagamento', boleto: 'Boleto', recibo: 'Recibo', contrato: 'Contrato',
  orcamento: 'Orçamento', outro: 'Outro',
};
export const ROTULO_FORMA = { pix: 'Pix', boleto: 'Boleto', transferencia: 'Transferência', dinheiro: 'Dinheiro', cartao: 'Cartão', debito_automatico: 'Débito automático', outro: 'Outro' };
const SETORES_DOC = [['', '— escolha —'], ['administrativo', 'Administrativo'], ['financeiro', 'Financeiro'], ['manutencoes', 'Manutenções'], ['obras', 'Obras e Melhorias']];
const ETAPAS = ['Enviar original', 'Leitura automática', 'Conferir e salvar', 'Vínculo com pagamento'];
const LIMITE_LEITURA_IMAGEM = 3_700_000;

function etapas(atual) {
  return h('ol', { class: 'etapas', 'aria-label': 'Etapas' }, ETAPAS.map((t, i) =>
    h('li', { class: `etapa ${i === atual ? 'atual' : i < atual ? 'feita' : ''}`, 'aria-current': i === atual ? 'step' : null },
      h('span', { class: 'marca-etapa', 'aria-hidden': 'true' }, i < atual ? icone('ok', { tamanho: 14 }) : String(i + 1)), t)));
}

// ---------------------------------------------------------------------------------------
export async function telaEnviar({ params }) {
  const tela = moldeSetor(params.setor && ROTULOS_SETOR[params.setor] ? params.setor : 'administrativo', {
    titulo: 'Enviar documento', subtitulo: 'Nota, cupom, comprovante de Pix ou pagamento, boleto, recibo, contrato ou orçamento.',
  });
  const corpo = h('div');
  tela.area.append(etapas(0), corpo);

  const vinculos = { setor: params.setor || null, obra_id: params.obra || null, equipamento_id: params.equipamento || null, chamado_id: params.chamado || null };
  async function escolher(opcoes) {
    const f = await escolherArquivo(opcoes);
    if (f) enviar(f);
  }
  function inicio() {
    limpar(corpo,
      h('div', { class: 'bloco' },
        h('h3', {}, 'Escolha o original'),
        h('div', { class: 'acoes' },
          h('button', { class: 'btn primario', 'data-teste': 'fotografar-doc', onclick: () => escolher({ aceitar: 'image/*', camera: true }) }, icone('camera', { tamanho: 18 }), 'Fotografar'),
          h('button', { class: 'btn', 'data-teste': 'escolher-foto', onclick: () => escolher({ aceitar: 'image/*' }) }, icone('imagem', { tamanho: 18 }), 'Escolher foto'),
          h('button', { class: 'btn', 'data-teste': 'escolher-pdf', onclick: () => escolher({ aceitar: 'application/pdf' }) }, icone('documento', { tamanho: 18 }), 'Escolher PDF')),
        h('p', { class: 'texto2' }, 'O original fica guardado em área privada. A leitura automática sugere os campos; você confere tudo antes de salvar.'),
        h('input', { type: 'file', accept: 'image/*,application/pdf', class: 'oculto', 'data-teste': 'arquivo-documento', onchange: (e) => e.target.files[0] && enviar(e.target.files[0]) })));
  }

  async function enviar(arquivo) {
    const mime = mimeDe(arquivo);
    if (!/^image\/|^application\/pdf$/.test(mime)) { toast('Envie uma foto (JPG, PNG, HEIC) ou PDF.', 'erro'); return; }
    const barra = h('div', { class: 'progresso', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, h('span', { style: { width: '0%' } }));
    const texto = h('p', { class: 'texto2', 'aria-live': 'polite' }, `Enviando ${arquivo.name || 'arquivo'} (${(arquivo.size / 1024 / 1024).toFixed(1)} MB)…`);
    limpar(corpo, h('div', { class: 'bloco' }, h('h3', {}, 'Salvando o original'), barra, texto));
    let resultado;
    try {
      resultado = await salvarArquivo('m360-documentos', arquivo, {
        aoProgredir: (p) => { barra.firstChild.style.width = `${Math.round(p * 100)}%`; barra.setAttribute('aria-valuenow', String(Math.round(p * 100))); },
      });
    } catch (e) {
      limpar(corpo, aviso('O original não foi salvo', e.message, 'verm'), h('div', { class: 'acoes' }, h('button', { class: 'btn primario', onclick: () => enviar(arquivo) }, 'Tentar de novo'), h('button', { class: 'btn', onclick: inicio }, 'Escolher outro')));
      return;
    }
    let documento;
    if (resultado.existente) {
      const ja = dados(await sb.from('m360_documentos').select('id, status, tipo').eq('arquivo_id', resultado.arquivo.id).maybeSingle());
      if (ja) {
        limpar(corpo, aviso('Este arquivo já foi enviado', `É o mesmo arquivo de um documento já registrado (${ROTULO_TIPO[ja.tipo]}). Nada foi duplicado.`, 'ambar'),
          h('div', { class: 'acoes' }, h('a', { class: 'btn primario', href: `#/documento/${ja.id}`, 'data-teste': 'abrir-existente' }, 'Abrir o documento existente'), h('button', { class: 'btn', onclick: inicio }, 'Enviar outro')));
        return;
      }
    }
    try {
      documento = dados(await sb.from('m360_documentos').insert({ arquivo_id: resultado.arquivo.id, ...vinculos }).select('id').single());
    } catch (e) { limpar(corpo, aviso('Não foi possível registrar o documento', e.message, 'verm')); return; }
    tela.area.firstChild.replaceWith(etapas(1));
    await ler(documento.id, arquivo, mime);
  }

  async function ler(id, arquivo, mime) {
    limpar(corpo, h('div', { class: 'bloco' }, h('h3', {}, icone('ok', { tamanho: 18 }), 'Original salvo'), h('p', { 'aria-live': 'polite' }, h('span', { class: 'girando' }), ' Lendo o documento… isso leva alguns segundos.'),
      h('div', { class: 'acoes' }, h('a', { class: 'btn discreto', href: `#/documento/${id}?manual=1` }, 'Preencher manualmente em vez de esperar'))));
    const r = await lerDocumento(id, arquivo, mime);
    if (r.ok) { ir(`/documento/${id}`); return; }
    limpar(corpo, falhaLeitura(id, r, () => ler(id, arquivo, mime)));
  }
  inicio();
  return tela;
}

// Chama a leitura no servidor. Para foto grande, manda junto uma cópia reduzida (o original não muda).
async function lerDocumento(id, arquivo, mime) {
  const corpo = { documento_id: id };
  if (arquivo && mime?.startsWith('image/') && !/heic|heif/.test(mime) && arquivo.size > LIMITE_LEITURA_IMAGEM) {
    const c = await copiaReduzidaBase64(arquivo);
    if (c) corpo.copia_reduzida = c;
  }
  try {
    const { status, json } = await funcao('ler-documento', corpo);
    if (status === 200 && json.resultado === 'lido') return { ok: true, json };
    if (status === 200 && json.resultado === 'falhou') return { ok: false, motivo: json.motivo, reprocessar: json.reprocessar };
    return { ok: false, motivo: json.mensagem || 'A leitura não foi concluída.', reprocessar: status >= 500 || json.erro === 'em_leitura' };
  } catch (e) { return { ok: false, motivo: e.message, reprocessar: true }; }
}

function falhaLeitura(id, r, tentar) {
  return h('div', { 'data-teste': 'falha-leitura' },
    aviso('A leitura automática não foi concluída', `${r.motivo} O original está salvo.`, 'ambar'),
    h('div', { class: 'acoes' },
      r.reprocessar !== false ? h('button', { class: 'btn', onclick: tentar, 'data-teste': 'reprocessar' }, icone('atualizar', { tamanho: 18 }), 'Tentar ler de novo') : null,
      h('a', { class: 'btn primario', href: `#/documento/${id}?manual=1`, 'data-teste': 'preencher-manual' }, icone('caneta', { tamanho: 18 }), 'Preencher manualmente')));
}

// ---------------------------------------------------------------------------------------
// Conferência lado a lado (ou detalhe, se já conferido)
// ---------------------------------------------------------------------------------------
const CAMPOS = [
  ['emitente_nome', 'Emitente (quem emitiu a nota)'], ['emitente_doc', 'CPF/CNPJ do emitente', 'doc'],
  ['pagador_nome', 'Pagador (quem pagou / tomador)'], ['pagador_doc', 'CPF/CNPJ do pagador', 'doc'],
  ['favorecido_nome', 'Favorecido (quem recebeu)'], ['favorecido_doc', 'CPF/CNPJ do favorecido', 'doc'],
  ['data_emissao', 'Data de emissão', 'data'], ['data_pagamento', 'Data efetiva do pagamento', 'data'], ['hora_pagamento', 'Hora do pagamento', 'hora'],
  ['valor_centavos', 'Valor (R$)', 'valor'], ['numero_nota', 'Número da nota'], ['id_transacao', 'Identificador da transação (Pix/E2E)'],
  ['assunto', 'Assunto'], ['descricao', 'Descrição'], ['classificacao', 'Classificação'],
];
const ROTULO_ORIGEM = { ia: 'lido pela IA', ia_corrigido: 'IA · corrigido', manual: 'manual', legado: 'sistema anterior' };

async function visualizarOriginal(doc) {
  const caixa = h('div', { class: 'original', 'data-teste': 'original' });
  if (!doc.caminho) { caixa.append(aviso('Original indisponível', 'Este registro não tem arquivo original.', 'ambar')); return caixa; }
  try {
    const url = await linkTemporario(doc.bucket, doc.caminho, 1800);
    if (doc.mime === 'application/pdf') caixa.append(h('iframe', { src: url, title: 'Original em PDF' }));
    else if (/heic|heif/.test(doc.mime)) caixa.append(h('p', {}, 'Foto em formato HEIC: abra o original para ver.'));
    else caixa.append(h('img', { src: url, alt: 'Original do documento' }));
  } catch (e) { caixa.append(aviso('Não abriu', e.message, 'ambar')); }
  caixa.append(h('button', { class: 'btn pequeno', onclick: () => abrirOriginal(doc) }, icone('externo', { tamanho: 18 }), 'Abrir original em tela cheia'));
  return caixa;
}

async function opcoesVinculo() {
  const [obras, equips, chamados] = await Promise.all([
    sb.from('m360_obras').select('id, titulo, status').order('titulo'),
    sb.from('m360_equipamentos').select('id, nome').eq('ativo', true).order('nome'),
    sb.from('m360_chamados').select('id, numero, descricao').not('status', 'in', '(concluido,cancelado)').order('numero', { ascending: false }).limit(50),
  ]);
  return { obras: dados(obras), equips: dados(equips), chamados: dados(chamados) };
}

export async function telaConferencia({ id, params }) {
  const doc = dados(await sb.from('m360_v_documentos').select('*').eq('id', id).maybeSingle());
  if (!doc) throw new Error('Documento não encontrado.');
  if (doc.status === 'conferido' || doc.status === 'duplicado' || doc.status === 'descartado') return telaDocumento(doc);
  const tela = moldeSetor(doc.setor || 'administrativo', { titulo: 'Conferir documento', subtitulo: doc.nome_original });
  tela.area.append(etapas(2));

  const extr = dados(await sb.from('m360_extracoes').select('sucesso, resultado, erro, modelo, criado_em').eq('documento_id', id).order('criado_em', { ascending: false }).limit(1)).at(0);
  const leitura = extr?.sucesso ? extr.resultado?.normalizado : null;
  const origem = { ...(doc.origem_campos || {}) };
  const incertos = new Set(doc.campos_incertos || []);
  const opcoes = await opcoesVinculo();

  if (doc.status === 'lendo') {
    tela.area.append(aviso('Leitura em andamento', 'Aguarde alguns segundos e atualize. Você também pode preencher manualmente.', 'ambar'),
      h('div', { class: 'acoes' }, h('button', { class: 'btn', onclick: () => ir(`/documento/${id}`) }, icone('atualizar', { tamanho: 18 }), 'Atualizar')));
  } else if (doc.status === 'falhou') {
    tela.area.append(falhaLeitura(id, { motivo: doc.motivo_falha || 'Falha na leitura.', reprocessar: !/HEIC|formato/i.test(doc.motivo_falha || '') }, async () => {
      toast('Lendo de novo…'); const r = await lerDocumento(id); if (r.ok) ir(`/documento/${id}`); else toast(r.motivo, 'erro');
    }));
  } else if (doc.status === 'enviado' && !params.manual) {
    tela.area.append(h('div', { class: 'acoes' }, h('button', { class: 'btn', 'data-teste': 'ler-agora', onclick: (e) => comBotao(e.currentTarget, async () => {
      const r = await lerDocumento(id); if (r.ok) ir(`/documento/${id}`); else limpar(tela.area.lastChild, falhaLeitura(id, r, () => ir(`/documento/${id}`)));
    }, 'Lendo…') }, icone('lupa', { tamanho: 18 }), 'Ler automaticamente')));
  }
  if (leitura?.avisos?.length) tela.area.append(aviso('Pontos para conferir', leitura.avisos.join(' '), 'ambar'));
  if (leitura && leitura.legivel === false) tela.area.append(aviso('Documento pouco legível', 'Confira cada campo com atenção no original.', 'ambar'));

  // Campos
  const valores = {};
  const entradas = {};
  const inicial = (k) => {
    if (k === 'valor_centavos') return centavosParaCampo(doc.valor_centavos);
    if (k === 'hora_pagamento') return doc.hora_pagamento ? String(doc.hora_pagamento).slice(0, 5) : '';
    if (k.endsWith('_doc')) return doc[k] ? docFiscal(doc[k]) : '';
    return doc[k] ?? '';
  };
  const tipo = seletor(Object.entries(ROTULO_TIPO), doc.tipo, { 'data-teste': 'campo-tipo' });
  const setor = seletor(SETORES_DOC, doc.setor ?? '', { 'data-teste': 'campo-setor' });
  const forma = seletor(Object.entries(ROTULO_FORMA), leitura?.forma_pagamento || 'pix', { 'data-teste': 'campo-forma' });
  const obra = seletor([['', '— nenhuma —'], ...opcoes.obras.map((o) => [o.id, o.titulo])], doc.obra_id ?? params.obra ?? '');
  const equip = seletor([['', '— nenhum —'], ...opcoes.equips.map((o) => [o.id, o.nome])], doc.equipamento_id ?? '');
  const cham = seletor([['', '— nenhum —'], ...opcoes.chamados.map((o) => [o.id, `Nº ${o.numero} · ${o.descricao.slice(0, 50)}`])], doc.chamado_id ?? '');
  const marcaOrigem = (k) => origem[k] ? selo(ROTULO_ORIGEM[origem[k]] ?? origem[k], origem[k] === 'ia' ? 'ouro' : '') : null;

  const camposEls = CAMPOS.map(([k, rotulo, tipoCampo]) => {
    const attrs = { value: inicial(k), name: k, 'data-teste': `campo-${k}` };
    if (tipoCampo === 'data') attrs.type = 'date';
    if (tipoCampo === 'hora') attrs.type = 'time';
    if (tipoCampo === 'valor' || tipoCampo === 'doc') attrs.inputmode = 'decimal';
    const e = entrada(attrs);
    entradas[k] = e;
    valores[k] = e.value;
    const el = campo(h('span', {}, rotulo, ' ', marcaOrigem(k), incertos.has(k) ? selo('confira', 'ambar') : null), e,
      { dica: incertos.has(k) ? 'A leitura ficou em dúvida neste campo. Compare com o original.' : null });
    if (incertos.has(k)) el.classList.add('incerto');
    return el;
  });
  const erro = h('div', { class: 'msg-erro', role: 'alert' });
  const salvar = h('button', { class: 'btn primario largo', type: 'submit', 'data-teste': 'salvar-conferencia' }, 'Conferi — salvar');

  const form = h('form', { class: 'campos', onsubmit: async (ev) => {
    ev.preventDefault();
    erro.textContent = '';
    document.querySelectorAll('.campo.erro').forEach((c) => c.classList.remove('erro'));
    const marcarErro = (k, msg) => { entradas[k]?.closest('.campo')?.classList.add('erro'); erro.textContent = msg; entradas[k]?.focus(); };
    if (tipo.value === 'indefinido') { erro.textContent = 'Escolha o tipo do documento.'; tipo.focus(); return; }
    const c = { tipo: tipo.value, setor: setor.value || null, forma: forma.value };
    for (const [k] of CAMPOS) c[k] = entradas[k].value.trim() || null;
    for (const k of ['emitente_doc', 'pagador_doc', 'favorecido_doc']) {
      if (!docFiscalOk(c[k])) return marcarErro(k, 'CPF/CNPJ inválido: confira os dígitos.');
      c[k] = c[k] ? soDigitos(c[k]) : null;
    }
    for (const k of ['data_emissao', 'data_pagamento']) if (!dataValida(c[k])) return marcarErro(k, 'Data inválida.');
    if (c.valor_centavos) {
      const v = lerCentavos(c.valor_centavos);
      if (Number.isNaN(v) || v <= 0) return marcarErro('valor_centavos', 'Valor inválido. Use o formato 1.234,56.');
      c.valor_centavos = v;
    }
    const comprovante = ['comprovante_pix', 'comprovante_pagamento'].includes(c.tipo);
    const fiscal = ['nota_fiscal', 'cupom_fiscal', 'recibo', 'boleto'].includes(c.tipo);
    if ((comprovante || fiscal) && !c.valor_centavos) return marcarErro('valor_centavos', 'Informe o valor.');
    if (['nota_fiscal', 'cupom_fiscal'].includes(c.tipo) && !c.data_emissao) return marcarErro('data_emissao', 'Informe a data de emissão da nota.');
    if (comprovante && !c.data_pagamento) return marcarErro('data_pagamento', 'Informe a data efetiva do pagamento.');
    if (comprovante && c.data_pagamento > hojeISO()) return marcarErro('data_pagamento', 'Data futura: agendamento não é pagamento efetivado.');
    c.obra_id = obra.value || null; c.equipamento_id = equip.value || null; c.chamado_id = cham.value || null;
    // Origem de cada campo: lido pela IA, corrigido após a leitura, ou digitado.
    const novaOrigem = { ...origem };
    for (const [k] of CAMPOS) {
      const mudou = entradas[k].value !== valores[k];
      if (origem[k] === 'ia' && mudou) novaOrigem[k] = 'ia_corrigido';
      else if (!origem[k] && entradas[k].value.trim()) novaOrigem[k] = 'manual';
      else if (!entradas[k].value.trim() && origem[k] !== 'ia') delete novaOrigem[k];
    }
    if (doc.tipo !== c.tipo && origem.tipo === 'ia') novaOrigem.tipo = 'ia_corrigido';
    if (doc.setor !== c.setor && origem.setor === 'ia') novaOrigem.setor = 'ia_corrigido';
    c.origem_campos = novaOrigem;
    await comBotao(salvar, async () => {
      const r = await rpc('m360_confirmar_documento', { p_documento: id, p_campos: c });
      mostrarResultado(r);
    }, 'Salvando…');
  } },
    h('div', { class: 'grade2' }, campo(h('span', {}, 'Tipo ', marcaOrigem('tipo')), tipo), campo(h('span', {}, 'Setor ', marcaOrigem('setor')), setor)),
    h('div', { class: 'grade2' }, camposEls),
    campo('Forma de pagamento (para comprovantes)', forma),
    h('h3', {}, 'Ligações (o mesmo documento aparece em cada setor ligado)'),
    h('div', { class: 'grade2' }, campo('Obra', obra), campo('Equipamento', equip), campo('Chamado', cham)),
    erro, salvar,
    h('button', { class: 'btn discreto', type: 'button', onclick: async () => {
      if (await confirmar('Descartar este documento?', 'O original continua guardado, mas o documento sai das filas. Use para envios por engano.', { sim: 'Descartar', perigo: true })) {
        try { dados(await sb.from('m360_documentos').update({ status: 'descartado' }).eq('id', id)); toast('Documento descartado.'); ir('/s/administrativo'); } catch (e) { toastErro(e); }
      }
    } }, 'Descartar (enviado por engano)'));

  function mostrarResultado(r) {
    const linhas = [];
    let tom = 'verde';
    if (r.resultado === 'duplicado') { tom = 'ambar'; linhas.push(r.mensagem); }
    else if (r.resultado?.startsWith('ja_')) linhas.push('Este documento já tinha sido conferido.');
    else {
      linhas.push('Documento conferido e salvo.');
      if (r.pagamento_id && (r.retroativo || r.pagamento_status === 'em_revisao')) tom = 'ambar';
      if (r.pagamento_id) linhas.push(r.retroativo ? 'Pagamento com data de um caixa já encerrado: foi para revisão (não entrou no caixa sem sua decisão).' : r.pagamento_status === 'em_revisao' ? 'Pagamento registrado, mas foi para revisão (possível duplicidade).' : 'Pagamento registrado no caixa pela data efetiva.');
      const a = r.associacao?.resultado;
      if (a === 'vinculado') linhas.push(`Vínculo automático feito: ${r.associacao.motivo ?? 'valor, CPF/CNPJ e datas compatíveis, único candidato.'}`);
      else if (a === 'revisao') { tom = 'ambar'; linhas.push('Não foi possível vincular com segurança: o caso foi para a fila de revisão do Financeiro.'); }
      else if (a === 'sem_par' && r.pagamento_id) linhas.push('Ainda sem nota correspondente: aparece como “Nota pendente” até a nota chegar.');
      else if (a === 'sem_par') linhas.push('Ainda sem pagamento correspondente: a nota fica aguardando pagamento.');
    }
    limpar(tela.area, etapas(3), aviso(r.resultado === 'duplicado' ? 'Já registrado' : tom === 'ambar' ? 'Salvo — falta uma decisão sua' : 'Pronto', linhas.join(' '), tom),
      h('div', { class: 'acoes', 'data-teste': 'resultado-conferencia' },
        h('a', { class: 'btn', href: `#/documento/${id}` }, 'Ver documento'),
        r.pagamento_id ? h('a', { class: 'btn', href: `#/pagamento/${r.pagamento_id}` }, 'Ver pagamento') : null,
        h('a', { class: 'btn primario', href: '#/enviar' }, 'Enviar outro documento')));
    window.scrollTo(0, 0);
  }

  tela.area.append(h('div', { class: 'conferencia' }, await visualizarOriginal(doc), h('div', { class: 'bloco' }, form)));
  return tela;
}

// ---------------------------------------------------------------------------------------
// Documento já conferido: dados, onde aparece, pagamentos ligados e histórico de correções.
async function telaDocumento(doc) {
  const tela = moldeSetor(doc.setor || 'administrativo', { titulo: ROTULO_TIPO[doc.tipo], subtitulo: doc.assunto || doc.descricao || doc.nome_original });
  const [vinc, hist, perfis] = await Promise.all([
    sb.from('m360_vinculos').select('id, pagamento_id, valor_centavos, origem, motivo, criado_em, desfeito_em, motivo_desfazer').eq('documento_id', doc.id).order('criado_em'),
    sb.from('m360_historico').select('acao, mudancas, por, em').eq('tabela', 'm360_documentos').eq('registro_id', doc.id).order('em'),
    sb.from('m360_perfis').select('user_id, nome'),
  ]);
  const nomes = Object.fromEntries(dados(perfis).map((p) => [p.user_id, p.nome]));
  const vinculos = dados(vinc);
  const pagIds = vinculos.map((v) => v.pagamento_id);
  const pags = pagIds.length ? dados(await sb.from('m360_v_pagamentos').select('id, data_pagamento, valor_centavos, favorecido_nome, forma, situacao').in('id', pagIds)) : [];
  const pagPorId = Object.fromEntries(pags.map((p) => [p.id, p]));
  const origem = doc.origem_campos || {};
  const linha = (rotulo, valor, k) => valor ? h('div', { class: 'linha-resumo' }, h('span', {}, rotulo), h('span', {}, valor, ' ', origem[k] ? selo(ROTULO_ORIGEM[origem[k]] ?? origem[k]) : null)) : null;
  const fiscal = ['nota_fiscal', 'cupom_fiscal', 'recibo', 'boleto'].includes(doc.tipo);
  const situ = { paga: ['Paga', 'verde'], parcial: ['Paga em parte', 'ambar'], aguardando_pagamento: ['Aguardando pagamento', 'ambar'] }[doc.situacao_pagamento];

  tela.area.append(
    doc.status === 'duplicado' ? aviso('Documento duplicado', 'Este envio repete um pagamento já registrado; não entrou no caixa.', 'ambar') : null,
    doc.status === 'descartado' ? aviso('Documento descartado', 'Fora das filas. O original continua guardado.', '') : null,
    h('div', { class: 'conferencia' }, await visualizarOriginal(doc), h('div', {},
      h('div', { class: 'bloco' },
        h('h3', {}, 'Dados conferidos', situ ? selo(situ[0], situ[1]) : null),
        linha('Valor', doc.valor_centavos ? brl(doc.valor_centavos) : null, 'valor_centavos'),
        linha('Emitente', doc.emitente_nome ? `${doc.emitente_nome}${doc.emitente_doc ? ` · ${docFiscal(doc.emitente_doc)}` : ''}` : null, 'emitente_nome'),
        linha('Pagador', doc.pagador_nome ? `${doc.pagador_nome}${doc.pagador_doc ? ` · ${docFiscal(doc.pagador_doc)}` : ''}` : null, 'pagador_nome'),
        linha('Favorecido', doc.favorecido_nome ? `${doc.favorecido_nome}${doc.favorecido_doc ? ` · ${docFiscal(doc.favorecido_doc)}` : ''}` : null, 'favorecido_nome'),
        linha('Emissão', doc.data_emissao ? dataBR(doc.data_emissao) : null, 'data_emissao'),
        linha('Pagamento', doc.data_pagamento ? `${dataBR(doc.data_pagamento)}${doc.hora_pagamento ? ` às ${String(doc.hora_pagamento).slice(0, 5)}` : ''}` : null, 'data_pagamento'),
        linha('Nº da nota', doc.numero_nota, 'numero_nota'), linha('Transação', doc.id_transacao, 'id_transacao'),
        linha('Classificação', doc.classificacao, 'classificacao'), linha('Conferido em', doc.conferido_em ? dataHoraBR(doc.conferido_em) : null)),
      h('div', { class: 'bloco' }, h('h3', {}, 'Onde este documento aparece'),
        h('div', { class: 'chips' },
          doc.setor ? h('a', { class: 'selo', href: `#/s/${doc.setor}` }, ROTULOS_SETOR[doc.setor]) : null,
          doc.obra_id ? h('a', { class: 'selo', href: `#/obra/${doc.obra_id}` }, `Obra: ${doc.obra_titulo}`) : null,
          doc.equipamento_id ? h('a', { class: 'selo', href: `#/s/manutencoes?aba=equipamentos&equip=${doc.equipamento_id}` }, 'Equipamento') : null,
          doc.chamado_id ? h('a', { class: 'selo', href: `#/chamado/${doc.chamado_id}` }, 'Chamado') : null,
          ...pags.map((p) => h('a', { class: 'selo', href: `#/pagamento/${p.id}` }, `Pagamento ${dataBR(p.data_pagamento)}`))),
        h('div', { class: 'acoes' }, h('button', { class: 'btn pequeno', onclick: () => editarLigacoes(doc) }, 'Alterar ligações'))))));

  // Pagamentos ligados (vínculos), com motivo consultável e desfazer sem apagar originais.
  const blocoV = h('div', { class: 'bloco', 'data-teste': 'vinculos' }, h('h3', {}, 'Pagamentos vinculados'));
  if (!vinculos.length) blocoV.append(h('p', { class: 'vazio' }, fiscal ? 'Nenhum pagamento vinculado ainda.' : 'Sem vínculos.'));
  for (const v of vinculos) {
    const p = pagPorId[v.pagamento_id];
    blocoV.append(h('div', { class: 'item', style: { opacity: v.desfeito_em ? 0.6 : 1 } },
      h('div', { class: 'principal' },
        h('div', { class: 't' }, p ? `${dataBR(p.data_pagamento)} · ${p.favorecido_nome ?? '—'} · ${ROTULO_FORMA[p.forma]}` : 'Pagamento', ' ', v.desfeito_em ? selo('desfeito', '') : selo(v.origem === 'automatico' ? 'automático' : 'manual', v.origem === 'automatico' ? 'ouro' : '')),
        h('div', { class: 's' }, `Motivo: ${v.motivo}`), v.desfeito_em ? h('div', { class: 's' }, `Desfeito em ${dataHoraBR(v.desfeito_em)}: ${v.motivo_desfazer}`) : null),
      h('div', { class: 'lado' }, h('span', { class: 'num' }, brl(v.valor_centavos)),
        !v.desfeito_em ? h('button', { class: 'btn pequeno', 'data-teste': 'desfazer-vinculo', onclick: async () => {
          const motivo = await pedirTexto('Desfazer vínculo', { texto: 'Nota e comprovante continuam guardados; só a ligação é desfeita.', rotulo: 'Motivo', minimo: 3, sim: 'Desfazer' });
          if (!motivo) return;
          try { await rpc('m360_desfazer_vinculo', { p_vinculo: v.id, p_motivo: motivo }); toast('Vínculo desfeito.', 'ok'); ir(`/documento/${doc.id}`); } catch (e) { toastErro(e); }
        } }, 'Desfazer') : null)));
  }
  if (fiscal && doc.status === 'conferido' && doc.situacao_pagamento !== 'paga') {
    blocoV.append(h('div', { class: 'acoes' },
      h('button', { class: 'btn', 'data-teste': 'vincular-manual', onclick: () => vincularManual(doc) }, icone('vinculo', { tamanho: 18 }), 'Vincular a um pagamento existente'),
      h('button', { class: 'btn', 'data-teste': 'pagamento-manual', onclick: () => pagamentoManual(doc) }, icone('caneta', { tamanho: 18 }), 'Registrar pagamento sem comprovante')));
  }
  tela.area.append(blocoV);

  // Histórico de correções
  const h2 = dados(hist);
  tela.area.append(h('div', { class: 'bloco', 'data-teste': 'historico' }, h('h3', {}, 'Histórico'),
    h2.length ? h('ul', { class: 'lista' }, h2.map((x) => h('li', { class: 'item' }, h('div', { class: 'principal' },
      h('div', { class: 't' }, `${dataHoraBR(x.em)} · ${x.acao} · ${nomes[x.por] ?? 'sistema'}`),
      x.mudancas ? h('div', { class: 's' }, Object.entries(x.mudancas).filter(([k]) => !['origem_campos', 'campos_incertos', 'conferido_em', 'conferido_por', 'motivo_falha'].includes(k))
        .map(([k, m]) => `${k}: ${fmtHist(m.de)} → ${fmtHist(m.para)}`).join(' · ')) : null)))) : h('p', { class: 'vazio' }, 'Sem alterações registradas.')));
  return tela;
}
const fmtHist = (v) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));

async function editarLigacoes(doc) {
  const o = await opcoesVinculo();
  modal((fechar) => {
    const setor = seletor(SETORES_DOC, doc.setor ?? '');
    const obra = seletor([['', '— nenhuma —'], ...o.obras.map((x) => [x.id, x.titulo])], doc.obra_id ?? '');
    const equip = seletor([['', '— nenhum —'], ...o.equips.map((x) => [x.id, x.nome])], doc.equipamento_id ?? '');
    const cham = seletor([['', '— nenhum —'], ...o.chamados.map((x) => [x.id, `Nº ${x.numero} · ${x.descricao.slice(0, 40)}`])], doc.chamado_id ?? '');
    const b = h('button', { class: 'btn primario', onclick: () => comBotao(b, async () => {
      dados(await sb.from('m360_documentos').update({ setor: setor.value || null, obra_id: obra.value || null, equipamento_id: equip.value || null, chamado_id: cham.value || null }).eq('id', doc.id));
      fechar(); toast('Ligações atualizadas.', 'ok'); ir(`/documento/${doc.id}`);
    }) }, 'Salvar');
    return [h('h2', {}, 'Ligações do documento'), h('div', { class: 'campos' }, campo('Setor', setor), campo('Obra', obra), campo('Equipamento', equip), campo('Chamado', cham)),
      h('div', { class: 'acoes fim' }, h('button', { class: 'btn discreto', onclick: () => fechar() }, 'Voltar'), b)];
  }, { rotulo: 'Ligações' });
}

async function vincularManual(doc) {
  const pags = dados(await sb.from('m360_v_pagamentos').select('id, data_pagamento, valor_centavos, coberto_centavos, favorecido_nome, favorecido_doc, situacao')
    .eq('status', 'confirmado').in('situacao', ['nota_pendente', 'nota_parcial']).order('data_pagamento', { ascending: false }).limit(100));
  modal((fechar) => {
    const lista = pags.map((p) => h('label', { class: 'item' }, h('input', { type: 'radio', name: 'pag', value: p.id }),
      h('div', { class: 'principal' }, h('div', { class: 't' }, `${dataBR(p.data_pagamento)} · ${p.favorecido_nome ?? '—'}`),
        h('div', { class: 's' }, `${p.favorecido_doc ? docFiscal(p.favorecido_doc) : 'sem CPF/CNPJ'} · falta comprovar ${brl(p.valor_centavos - p.coberto_centavos)}`)),
      h('div', { class: 'lado num' }, brl(p.valor_centavos))));
    const valor = entrada({ inputmode: 'decimal', placeholder: 'em branco = o que faltar' });
    const motivo = entrada({ placeholder: 'Ex.: Pix único pagando duas notas do mesmo fornecedor' });
    const b = h('button', { class: 'btn primario', onclick: () => comBotao(b, async () => {
      const sel = lista.map((l) => l.querySelector('input')).find((i) => i.checked);
      if (!sel) { toast('Escolha o pagamento.', 'erro'); return; }
      const v = valor.value.trim() ? lerCentavos(valor.value) : null;
      if (Number.isNaN(v)) { toast('Valor inválido.', 'erro'); return; }
      if (motivo.value.trim().length < 3) { toast('Explique o motivo do vínculo.', 'erro'); return; }
      await rpc('m360_vincular_manual', { p_documento: doc.id, p_pagamento: sel.value, p_valor_centavos: v, p_motivo: motivo.value.trim() });
      fechar(); toast('Vínculo criado.', 'ok'); ir(`/documento/${doc.id}`);
    }) }, 'Vincular');
    return [h('h2', {}, 'Vincular a um pagamento'), h('p', {}, `Nota de ${brl(doc.valor_centavos)}${doc.emitente_nome ? ` · ${doc.emitente_nome}` : ''}. Valor igual não basta: confira favorecido e datas.`),
      pags.length ? h('div', { class: 'lista' }, lista) : h('p', { class: 'vazio' }, 'Não há pagamentos com nota pendente.'),
      h('div', { class: 'campos' }, campo('Valor deste vínculo (R$)', valor), campo('Motivo', motivo)),
      h('div', { class: 'acoes fim' }, h('button', { class: 'btn discreto', onclick: () => fechar() }, 'Voltar'), pags.length ? b : null)];
  }, { rotulo: 'Vincular' });
}

export async function pagamentoManual(doc, extras = {}) {
  modal((fechar) => {
    const data = entrada({ type: 'date', value: hojeISO(), max: hojeISO() });
    const valor = entrada({ inputmode: 'decimal', value: doc ? centavosParaCampo(doc.valor_centavos) : '', disabled: Boolean(doc) });
    const forma = seletor(Object.entries(ROTULO_FORMA), 'pix');
    const fav = entrada({ value: doc?.emitente_nome ?? '', disabled: Boolean(doc) });
    const desc = entrada({ value: doc?.assunto ?? '' });
    const setor = seletor(SETORES_DOC, doc?.setor ?? extras.setor ?? '');
    const just = h('textarea', { placeholder: 'Ex.: Pago em dinheiro ao fornecedor, recibo assinado no livro; extrato do banco de 02/05.' });
    const b = h('button', { class: 'btn primario', 'data-teste': 'salvar-pagamento-manual', onclick: () => comBotao(b, async () => {
      const v = doc ? null : lerCentavos(valor.value);
      if (!doc && (!v || Number.isNaN(v))) { toast('Informe o valor.', 'erro'); return; }
      if (just.value.trim().length < 5) { toast('Explique como o pagamento foi confirmado.', 'erro'); return; }
      const r = await rpc('m360_registrar_pagamento_manual', { p_campos: { data_pagamento: data.value, valor_centavos: v, forma: forma.value, favorecido_nome: fav.value, descricao: desc.value, setor: setor.value || null, obra_id: extras.obra_id ?? null, justificativa: just.value.trim() }, p_documento: doc?.id ?? null });
      fechar();
      toast(r.retroativo ? 'Pagamento de caixa encerrado: foi para revisão.' : 'Pagamento registrado.', r.retroativo ? '' : 'ok');
      ir(`/pagamento/${r.pagamento_id}`);
    }) }, 'Registrar pagamento');
    return [h('h2', {}, 'Pagamento sem comprovante'),
      h('p', {}, 'Use só quando não há comprovante bancário. A justificativa aparece no fechamento.'),
      h('div', { class: 'campos' }, campo('Data efetiva do pagamento', data), campo('Valor (R$)', valor), campo('Forma', forma), campo('Favorecido', fav), campo('Descrição', desc), campo('Setor', setor), campo('Como foi confirmado (justificativa)', just)),
      h('div', { class: 'acoes fim' }, h('button', { class: 'btn discreto', onclick: () => fechar() }, 'Voltar'), b)];
  }, { rotulo: 'Pagamento manual' });
}
