// Obras e Melhorias: aprovado × pago × saldo (com excesso destacado) e banco de ideias (arquivar/restaurar).
import { icone } from '../icones.js';
import { dados, funcao, sb } from '../api.js';
import { pagamentoManual, ROTULO_TIPO } from '../enviar.js';
import { itemLista, moldeSetor } from '../molde.js';
import { ir } from '../rotas.js';
import {
  aviso, brl, campo, centavosParaCampo, comBotao, dataBR, dataHoraBR, entrada, h, lerCentavos, modal, selo, seletor, toast, toastErro, vazio,
} from '../ui.js';
import { itemPagamento } from './financeiro.js';

const ABAS = [['obras', 'Obras'], ['ideias', 'Ideias']];
const STATUS = { planejada: ['Planejada', ''], em_andamento: ['Em andamento', 'ouro'], concluida: ['Concluída', 'verde'], cancelada: ['Cancelada', ''] };
const CATEGORIAS = { melhorias: 'Melhorias', problemas: 'Problemas', automacoes: 'Automações', eventos: 'Eventos', fornecedores: 'Fornecedores', outros: 'Outros' };

export async function telaObras({ params }) {
  const aba = ABAS.some(([a]) => a === params.aba) ? params.aba : 'obras';
  const tela = moldeSetor('obras', { abas: ABAS, abaAtual: aba, subtitulo: 'Obras e melhorias: aprovado, pago e disponível' });
  if (aba === 'obras') await abaObras(tela.area);
  else await abaIdeias(tela.area, params);
  return tela;
}

// Aprovado, pago e disponível lado a lado, com a barra do que já foi pago.
function numerosObra(o) {
  const pct = o.valor_aprovado_centavos ? Math.round((100 * o.pago_centavos) / o.valor_aprovado_centavos) : null;
  const acima = o.excesso_centavos > 0;
  return h('div', { class: 'numeros-obra' },
    h('div', { class: 'metricas tres' },
      h('div', { class: 'metrica' }, h('small', {}, 'Aprovado'), h('b', { class: 'num' }, brl(o.valor_aprovado_centavos))),
      h('div', { class: 'metrica' }, h('small', {}, 'Pago'), h('b', { class: 'num' }, brl(o.pago_centavos))),
      h('div', { class: `metrica ${acima ? 'atencao-verm' : ''}` }, h('small', {}, acima ? 'Acima do aprovado' : 'Disponível'),
        h('b', { class: 'num', 'data-teste': 'saldo-obra' }, acima ? `${brl(o.excesso_centavos)} acima do aprovado` : brl(o.saldo_centavos)))),
    pct === null ? null : h('div', { class: `barra-obra ${acima ? 'verm' : ''}`, role: 'img', 'aria-label': `${pct}% do aprovado pago` }, h('span', { style: { width: `${Math.min(pct, 100)}%` } })));
}

async function abaObras(area) {
  const lista = dados(await sb.from('m360_v_obras').select('*').order('status').order('titulo'));
  area.append(h('div', { class: 'acoes' }, h('button', { class: 'btn primario', 'data-teste': 'nova-obra', onclick: () => editarObra(null) }, icone('mais', { tamanho: 18 }), 'Nova obra')));
  if (!lista.length) { area.append(vazio('Nenhuma obra cadastrada.')); return; }
  for (const o of lista) {
    area.append(h('a', { class: 'bloco item-obra', href: `#/obra/${o.id}`, 'data-teste': 'item-obra', style: { display: 'block', color: 'inherit', textDecoration: 'none' } },
      h('h3', {}, o.titulo, ' ', selo(...STATUS[o.status])), numerosObra(o),
      o.qtd_sem_nota ? h('p', { class: 'texto2' }, selo(`${o.qtd_sem_nota} pagamento(s) com Nota pendente`, 'ambar')) : null));
  }
}

export async function telaObra({ id }) {
  const o = dados(await sb.from('m360_v_obras').select('*').eq('id', id).maybeSingle());
  if (!o) throw new Error('Obra não encontrada.');
  const [pags, docs] = await Promise.all([
    sb.from('m360_v_pagamentos').select('*').eq('obra_id', id).neq('status', 'cancelado').order('data_pagamento', { ascending: false }),
    sb.from('m360_v_documentos').select('id, tipo, emitente_nome, data_emissao, valor_centavos, situacao_pagamento, status').eq('obra_id', id).neq('status', 'descartado').order('data_emissao', { ascending: false }),
  ]);
  const tela = moldeSetor('obras', { titulo: o.titulo, subtitulo: [o.aprovacao_referencia && `aprovação: ${o.aprovacao_referencia}`, o.aprovado_em && `em ${dataBR(o.aprovado_em)}`].filter(Boolean).join(' · ') || 'Obra' });
  tela.area.append(h('div', { class: 'chips' }, selo(...STATUS[o.status])), numerosObra(o));
  if (o.excesso_centavos > 0) tela.area.append(aviso('Gasto acima do aprovado', `Os pagamentos já somam ${brl(o.pago_centavos)}, ${brl(o.excesso_centavos)} acima dos ${brl(o.valor_aprovado_centavos)} aprovados.`, 'verm'));
  if (o.notas_aguardando_centavos > 0) tela.area.append(aviso('Notas aguardando pagamento', `${brl(o.notas_aguardando_centavos)} em notas desta obra ainda sem pagamento (não reduzem o saldo até serem pagas).`, 'ambar'));
  if (o.descricao) tela.area.append(h('p', {}, o.descricao));
  tela.area.append(h('div', { class: 'acoes' },
    h('a', { class: 'btn primario', href: `#/enviar?setor=obras&obra=${id}` }, icone('documento', { tamanho: 18 }), 'Enviar nota ou comprovante da obra'),
    h('button', { class: 'btn', onclick: () => pagamentoManual(null, { setor: 'obras', obra_id: id }) }, icone('caneta', { tamanho: 18 }), 'Pagamento sem comprovante'),
    h('button', { class: 'btn', onclick: () => editarObra(o) }, 'Editar obra')));
  const p = dados(pags);
  tela.area.append(h('h3', {}, 'Pagamentos (os mesmos lançamentos do Financeiro)'), p.length ? h('div', { class: 'lista', 'data-teste': 'pagamentos-obra' }, p.map(itemPagamento)) : vazio('Nenhum pagamento lançado nesta obra.'));
  const d = dados(docs);
  tela.area.append(h('h3', {}, 'Documentos'), d.length ? h('div', { class: 'lista' }, d.map((x) => itemLista({
    titulo: `${ROTULO_TIPO[x.tipo]} · ${x.emitente_nome ?? '—'}`, sub: x.data_emissao ? `emissão ${dataBR(x.data_emissao)}` : x.status,
    lado: h('span', { class: 'chips' }, x.valor_centavos ? h('span', { class: 'num' }, brl(x.valor_centavos)) : null, x.situacao_pagamento === 'aguardando_pagamento' ? selo('aguardando pagamento', 'ambar') : x.situacao_pagamento === 'paga' ? selo('paga', 'verde') : null),
    href: `#/documento/${x.id}`,
  }))) : vazio('Nenhum documento ligado a esta obra.'));
  return tela;
}

function editarObra(o) {
  modal((fechar) => {
    const titulo = entrada({ value: o?.titulo ?? '', 'data-teste': 'obra-titulo' });
    const desc = h('textarea', { value: o?.descricao ?? '' });
    const valor = entrada({ inputmode: 'decimal', value: centavosParaCampo(o?.valor_aprovado_centavos), 'data-teste': 'obra-aprovado' });
    const aprovadoEm = entrada({ type: 'date', value: o?.aprovado_em ?? '' });
    const ref = entrada({ value: o?.aprovacao_referencia ?? '', placeholder: 'Ex.: Ata da AGE de 10/03/2026' });
    const status = seletor(Object.entries(STATUS).map(([k, [t]]) => [k, t]), o?.status ?? 'planejada', { 'data-teste': 'obra-status' });
    const inicio = entrada({ type: 'date', value: o?.inicio ?? '' });
    const fim = entrada({ type: 'date', value: o?.fim_previsto ?? '' });
    const b = h('button', { class: 'btn primario', 'data-teste': 'salvar-obra', onclick: () => comBotao(b, async () => {
      const v = lerCentavos(valor.value);
      if (!titulo.value.trim()) { toast('Informe o título.', 'erro'); return; }
      if (v === null || Number.isNaN(v)) { toast('Informe o valor aprovado.', 'erro'); return; }
      const reg = { titulo: titulo.value.trim(), descricao: desc.value.trim() || null, valor_aprovado_centavos: v, aprovado_em: aprovadoEm.value || null, aprovacao_referencia: ref.value.trim() || null, status: status.value, inicio: inicio.value || null, fim_previsto: fim.value || null };
      const r = o ? await sb.from('m360_obras').update(reg).eq('id', o.id).select('id').single() : await sb.from('m360_obras').insert(reg).select('id').single();
      const salvo = dados(r);
      fechar(); toast('Obra salva.', 'ok'); ir(`/obra/${salvo.id}`);
    }) }, 'Salvar');
    return [h('h2', {}, o ? 'Editar obra' : 'Nova obra'), h('div', { class: 'campos' }, campo('Título', titulo), campo('Descrição', desc),
      h('div', { class: 'grade2' }, campo('Valor aprovado (R$)', valor), campo('Situação', status)),
      h('div', { class: 'grade2' }, campo('Aprovado em', aprovadoEm), campo('Referência da aprovação', ref)),
      h('div', { class: 'grade2' }, campo('Início', inicio), campo('Fim previsto', fim))),
      h('div', { class: 'acoes fim' }, h('button', { class: 'btn discreto', onclick: () => fechar() }, 'Voltar'), b)];
  }, { rotulo: 'Obra' });
}

// ---------------------------------------------------------------------------------------
async function abaIdeias(area, params) {
  const arquivadas = params.arquivadas === '1';
  const lista = dados(await sb.from('m360_ideias').select('*').eq('arquivada', arquivadas).order('criado_em', { ascending: false }));
  const texto = h('textarea', { rows: 3, placeholder: 'Escreva a ideia…', 'data-teste': 'ideia-texto' });
  const categoria = seletor(Object.entries(CATEGORIAS), 'melhorias', { 'data-teste': 'ideia-categoria' });
  const salvar = h('button', { class: 'btn primario', type: 'submit', 'data-teste': 'salvar-ideia' }, 'Guardar ideia');
  area.append(h('form', { class: 'bloco campos', onsubmit: (e) => {
    e.preventDefault();
    comBotao(salvar, async () => {
      if (!texto.value.trim()) { toast('Escreva a ideia.', 'erro'); return; }
      const nova = dados(await sb.from('m360_ideias').insert({ texto: texto.value.trim(), categoria: categoria.value }).select('id').single());
      // confere que ficou gravada antes de avisar
      const volta = dados(await sb.from('m360_ideias').select('id').eq('id', nova.id).maybeSingle());
      if (!volta) throw new Error('A ideia não foi confirmada no servidor.');
      toast('Ideia guardada.', 'ok'); ir('/s/obras', { aba: 'ideias' });
    }, 'Guardando…');
  } }, h('h3', {}, 'Nova ideia'), texto, h('div', { class: 'acoes' }, categoria, salvar), h('small', { class: 'texto2' }, 'Ideias não geram despesa nem entram no caixa.')));
  area.append(h('div', { class: 'chips' }, h('a', { class: `selo ${arquivadas ? '' : 'ouro'}`, href: '#/s/obras?aba=ideias' }, 'Ativas'), h('a', { class: `selo ${arquivadas ? 'ouro' : ''}`, href: '#/s/obras?aba=ideias&arquivadas=1', 'data-teste': 'ver-arquivadas' }, 'Arquivadas')));
  if (!lista.length) { area.append(vazio(arquivadas ? 'Nenhuma ideia arquivada.' : 'Nenhuma ideia ativa.')); return; }
  for (const i of lista) {
    const expansao = h('div', { class: 's', style: { whiteSpace: 'pre-wrap' } }, i.expansao_ia ?? '');
    const bExp = h('button', { class: 'btn pequeno', onclick: () => comBotao(bExp, async () => {
      const { status, json } = await funcao('melhorar-texto', { modo: 'expandir_ideia', ideia_id: i.id });
      if (status !== 200) { toast(json.mensagem || 'Não foi possível expandir agora.', 'erro'); return; }
      expansao.textContent = json.texto; toast('Ideia desenvolvida.', 'ok');
    }, 'Pensando…') }, icone('sugestao', { tamanho: 18 }), i.expansao_ia ? 'Desenvolver de novo' : 'Desenvolver com IA');
    // Trocar a categoria depois de salva (como no app antigo).
    const categoria = seletor(Object.entries(CATEGORIAS), i.categoria, { class: 'seletor-pequeno', 'aria-label': 'Categoria da ideia', 'data-teste': 'ideia-mudar-categoria' });
    categoria.addEventListener('change', async () => {
      try { dados(await sb.from('m360_ideias').update({ categoria: categoria.value }).eq('id', i.id)); toast('Categoria alterada.', 'ok'); }
      catch (e) { categoria.value = i.categoria; toastErro(e); }
    });
    const alternar = async () => {
      try { dados(await sb.from('m360_ideias').update({ arquivada: !arquivadas, arquivada_em: arquivadas ? null : new Date().toISOString() }).eq('id', i.id)); toast(arquivadas ? 'Ideia restaurada.' : 'Ideia arquivada.', 'ok'); ir('/s/obras', { aba: 'ideias', arquivadas: arquivadas ? '1' : '' }); } catch (e) { toastErro(e); }
    };
    area.append(h('div', { class: 'bloco', 'data-teste': 'item-ideia' },
      h('div', { class: 'chips' }, arquivadas ? selo(CATEGORIAS[i.categoria]) : categoria, h('small', { class: 'texto2' }, dataHoraBR(i.criado_em)), i.autor_desconhecido ? selo('autor desconhecido') : null),
      h('p', { style: { whiteSpace: 'pre-wrap' } }, i.texto), expansao,
      h('div', { class: 'acoes' }, arquivadas ? null : bExp, h('button', { class: 'btn pequeno', 'data-teste': arquivadas ? 'restaurar-ideia' : 'arquivar-ideia', onclick: alternar }, icone(arquivadas ? 'desfazer' : 'arquivar', { tamanho: 18 }), arquivadas ? 'Restaurar' : 'Arquivar'))));
  }
}
