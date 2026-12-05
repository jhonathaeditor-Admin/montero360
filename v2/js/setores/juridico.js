// Jurídico (somente síndico): ocorrências por bloco + apartamento, reincidência × duplicação, notificações.
import { icone } from '../icones.js';
import { dados, funcao, rpc, sb } from '../api.js';
import { galeria } from '../arquivos.js';
import { itemLista, moldeSetor } from '../molde.js';
import { ir } from '../rotas.js';
import {
  brl, campo, centavosParaCampo, comBotao, confirmar, dataBR, dataHoraBR, entrada, h, hojeISO, lerCentavos, modal, selo, seletor, toast, toastErro, vazio,
} from '../ui.js';

const ABAS = [['ocorrencias', 'Ocorrências'], ['unidades', 'Por unidade'], ['notificacoes', 'A acompanhar']];
export const CATEGORIA = { barulho: 'Barulho', animais: 'Animais', estacionamento: 'Estacionamento', conduta: 'Conduta', outros: 'Outros' };
const ACAO = { aviso_whatsapp: 'Aviso por WhatsApp', notificacao: 'Notificação', multa: 'Multa', nenhuma: 'Nenhuma' };
const STATUS = { aberta: ['Aberta', 'ambar'], notificada: ['Notificada', 'ouro'], multada: ['Multada', 'verm'], resolvida: ['Resolvida', 'verde'] };
const TIPO_NOTIF = { aviso_whatsapp: 'Aviso por WhatsApp', notificacao: 'Notificação', multa: 'Multa', resposta_morador: 'Resposta do morador', envio_juridico: 'Envio ao jurídico', outro: 'Outro' };
const BLOCOS = [['1', 'Bloco 1'], ['2', 'Bloco 2'], ['3', 'Bloco 3'], ['4', 'Bloco 4']];

// datetime-local ↔ timestamptz no horário de Brasília (sem horário de verão desde 2019)
const fmtLocal = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const paraCampoLocal = (ts) => (ts ? fmtLocal.format(new Date(ts)).replace(' ', 'T') : '');
const deCampoLocal = (v) => (v ? `${v}:00-03:00` : null);

export async function telaJuridico({ params }) {
  const aba = ABAS.some(([a]) => a === params.aba) ? params.aba : 'ocorrencias';
  const tela = moldeSetor('juridico', { abas: ABAS, abaAtual: aba, subtitulo: 'Ocorrências por bloco e unidade' });
  if (aba === 'ocorrencias') await abaOcorrencias(tela.area, params);
  else if (aba === 'unidades') await abaUnidades(tela.area);
  else await abaNotificacoes(tela.area);
  return tela;
}

function itemOcorrencia(o) {
  return itemLista({
    titulo: `Apto ${o.apto} · ${CATEGORIA[o.categoria]}`,
    sub: `${o.descricao.slice(0, 70)}${o.descricao.length > 70 ? '…' : ''} · ${o.data_fato ? dataHoraBR(o.data_fato) : 'data não informada'}${o.data_fato_aproximada ? ' (aproximada)' : ''} · nº ${o.numero}${o.duplicata_de ? ' · registro duplicado' : ''}`,
    lado: h('span', { class: 'chips' }, selo(...STATUS[o.status]), o.enviado_juridico ? selo('jurídico', 'ouro') : null),
    href: `#/ocorrencia/${o.id}`, teste: 'item-ocorrencia',
  });
}

// Histórico agrupado por bloco (e, dentro dele, pela unidade): é assim que o síndico procura.
function porBloco(lista) {
  const grupos = new Map();
  for (const o of [...lista].sort((a, b) => a.bloco - b.bloco || String(a.apto).localeCompare(String(b.apto), 'pt-BR', { numeric: true }))) {
    if (!grupos.has(o.bloco)) grupos.set(o.bloco, []);
    grupos.get(o.bloco).push(o);
  }
  return [...grupos].map(([bloco, itens]) => h('section', { class: 'grupo-bloco' },
    h('h3', { class: 'grupo-cab' }, `Bloco ${bloco}`, h('span', {}, itens.length === 1 ? '1 ocorrência' : `${itens.length} ocorrências`)),
    h('div', { class: 'lista' }, itens.map(itemOcorrencia))));
}

async function abaOcorrencias(area, params) {
  const filtro = params.filtro || 'abertas';
  let q = sb.from('m360_ocorrencias').select('*').order('data_fato', { ascending: false, nullsFirst: false }).limit(200);
  if (filtro === 'abertas') q = q.neq('status', 'resolvida').is('duplicata_de', null);
  if (params.bloco) q = q.eq('bloco', Number(params.bloco));
  if (params.apto) q = q.ilike('apto', params.apto.replace(/[%*,()]/g, ''));
  const lista = dados(await q);
  const bloco = seletor([['', 'Todos os blocos'], ...BLOCOS], params.bloco ?? '');
  const apto = entrada({ value: params.apto ?? '', placeholder: 'Apto', inputmode: 'numeric', style: { maxWidth: '110px' } });
  area.append(h('div', { class: 'acoes' }, h('a', { class: 'btn primario', href: '#/ocorrencia/nova', 'data-teste': 'nova-ocorrencia' }, icone('mais', { tamanho: 18 }), 'Registrar ocorrência')),
    h('form', { class: 'acoes', onsubmit: (e) => { e.preventDefault(); ir('/s/juridico', { aba: 'ocorrencias', filtro, bloco: bloco.value, apto: apto.value.trim() }); } },
      bloco, apto, h('button', { class: 'btn', type: 'submit' }, 'Filtrar'),
      ...[['abertas', 'Em aberto'], ['todas', 'Todas']].map(([f, t]) => h('button', { type: 'button', class: `selo ${f === filtro ? 'ouro' : ''}`, onclick: () => ir('/s/juridico', { aba: 'ocorrencias', filtro: f, bloco: bloco.value, apto: apto.value.trim() }) }, t))),
    lista.length ? h('div', { 'data-teste': 'lista-ocorrencias' }, porBloco(lista)) : vazio(filtro === 'abertas' ? 'Nenhuma ocorrência em aberto.' : 'Nenhuma ocorrência.'));
}

async function abaUnidades(area) {
  const u = dados(await sb.from('m360_v_unidades_ocorrencias').select('*').order('fatos', { ascending: false }).order('ultimo_fato', { ascending: false }));
  area.append(h('p', { class: 'texto2' }, 'Reincidência conta fatos distintos. Registros do mesmo fato marcados como duplicados não somam.'),
    u.length ? h('div', { class: 'lista', 'data-teste': 'lista-unidades' }, u.map((x) => itemLista({
      titulo: `Bloco ${x.bloco} · Apto ${x.apto}`, sub: `Último fato: ${x.ultimo_fato ? dataBR(x.ultimo_fato) : '—'}${x.duplicatas ? ` · ${x.duplicatas} registro(s) duplicado(s)` : ''}`,
      lado: selo(`${x.fatos} fato(s)`, x.fatos >= 3 ? 'verm' : x.fatos === 2 ? 'ambar' : ''),
      href: `#/s/juridico?aba=ocorrencias&filtro=todas&bloco=${x.bloco}&apto=${encodeURIComponent(x.apto)}`,
    }))) : vazio('Nenhuma ocorrência registrada.'));
}

async function abaNotificacoes(area) {
  const n = dados(await sb.from('m360_notificacoes').select('*, ocorrencia:m360_ocorrencias(id, unidade, categoria)').eq('acompanhar', true).is('concluida_em', null).order('prazo', { ascending: true, nullsFirst: false }));
  const hoje = hojeISO();
  area.append(n.length ? h('div', { class: 'lista' }, n.map((x) => itemLista({
    titulo: `${x.ocorrencia?.unidade} · ${TIPO_NOTIF[x.tipo]}`, sub: `${dataBR(x.data)}${x.descricao ? ` · ${x.descricao}` : ''}`,
    lado: x.prazo ? selo(`prazo ${dataBR(x.prazo)}`, x.prazo < hoje ? 'verm' : 'ambar') : selo('sem prazo'),
    href: `#/ocorrencia/${x.ocorrencia_id}`,
  }))) : vazio('Nada a acompanhar.'));
}

// ---------------------------------------------------------------------------------------
export async function telaOcorrencia({ id }) {
  const nova = id === 'nova';
  const o = nova ? null : dados(await sb.from('m360_ocorrencias').select('*').eq('id', id).maybeSingle());
  if (!nova && !o) throw new Error('Ocorrência não encontrada.');
  const tela = moldeSetor('juridico', { titulo: nova ? 'Registrar ocorrência' : `Ocorrência nº ${o.numero}`, subtitulo: nova ? 'Bloco e apartamento são obrigatórios.' : `${o.unidade} · ${CATEGORIA[o.categoria]}` });

  if (o && !nova) {
    const fatos = dados(await sb.from('m360_v_unidades_ocorrencias').select('fatos').eq('unidade', o.unidade).maybeSingle())?.fatos ?? 1;
    tela.area.append(h('div', { class: 'chips' }, selo(...STATUS[o.status]), fatos > 1 ? selo(`reincidência: ${fatos} fatos nesta unidade`, fatos >= 3 ? 'verm' : 'ambar') : selo('primeiro fato da unidade'),
      o.duplicata_de ? h('a', { class: 'selo', href: `#/ocorrencia/${o.duplicata_de}` }, 'registro duplicado — ver o original') : null,
      o.autor_desconhecido ? selo('autor desconhecido (sistema anterior)') : null, o.status_legado ? selo(`situação antiga: ${o.status_legado}`) : null));
  }

  const bloco = seletor([['', '—'], ...BLOCOS], o ? String(o.bloco) : '', { 'data-teste': 'oc-bloco' });
  const apto = entrada({ value: o?.apto ?? '', inputmode: 'numeric', maxlength: '12', 'data-teste': 'oc-apto' });
  const dataFato = entrada({ type: 'datetime-local', value: paraCampoLocal(o?.data_fato) || `${hojeISO()}T${fmtLocal.format(new Date()).slice(11)}`, 'data-teste': 'oc-data' });
  const aproximada = h('input', { type: 'checkbox', checked: Boolean(o?.data_fato_aproximada) });
  const categoria = seletor(Object.entries(CATEGORIA), o?.categoria ?? 'barulho', { 'data-teste': 'oc-categoria' });
  const acao = seletor(Object.entries(ACAO), o?.acao ?? 'aviso_whatsapp');
  const multa = entrada({ inputmode: 'decimal', value: centavosParaCampo(o?.multa_centavos) });
  const descricao = h('textarea', { rows: 4, value: o?.descricao ?? '', 'data-teste': 'oc-descricao' });
  const nota = h('textarea', { rows: 2, value: o?.nota_interna ?? '' });
  // Revisão de ortografia e clareza pela IA (no servidor), sem acrescentar fatos; a pessoa decide se usa.
  const revisar = h('button', { class: 'btn pequeno', type: 'button', 'data-teste': 'oc-revisar', onclick: () => comBotao(revisar, async () => {
    if (descricao.value.trim().length < 5) { toast('Escreva a descrição primeiro.'); return; }
    const { status: st, json } = await funcao('melhorar-texto', { modo: 'revisar_descricao', texto: descricao.value.trim() });
    if (st !== 200) { toast(json.mensagem || 'Revisão indisponível agora.', 'erro'); return; }
    if (await confirmar('Usar o texto revisado?', json.texto, { sim: 'Usar este texto', nao: 'Manter o meu' })) descricao.value = json.texto;
  }, 'Revisando…') }, icone('sugestao', { tamanho: 18 }), 'Revisar texto');
  const status = seletor(Object.entries(STATUS).map(([k, [t]]) => [k, t]), o?.status ?? 'aberta');
  const juridico = h('input', { type: 'checkbox', checked: Boolean(o?.enviado_juridico) });
  const grupoMulta = campo('Valor da multa (R$)', multa);
  const ajustar = () => { grupoMulta.hidden = acao.value !== 'multa'; };
  acao.addEventListener('change', ajustar); ajustar();

  const salvar = h('button', { class: 'btn primario largo', type: 'submit', 'data-teste': 'salvar-ocorrencia' }, nova ? 'Registrar' : 'Salvar alterações');
  const form = h('form', { class: 'bloco campos', onsubmit: async (e) => {
    e.preventDefault();
    if (!bloco.value || !apto.value.trim()) { toast('Informe bloco e apartamento.', 'erro'); return; }
    if (!descricao.value.trim()) { toast('Descreva o fato.', 'erro'); return; }
    const m = acao.value === 'multa' && multa.value.trim() ? lerCentavos(multa.value) : null;
    if (Number.isNaN(m)) { toast('Valor da multa inválido.', 'erro'); return; }
    const reg = { bloco: Number(bloco.value), apto: apto.value.trim().toUpperCase(), data_fato: deCampoLocal(dataFato.value), data_fato_aproximada: aproximada.checked,
      categoria: categoria.value, acao: acao.value, multa_centavos: m, descricao: descricao.value.trim(), nota_interna: nota.value.trim() || null, status: status.value, enviado_juridico: juridico.checked };
    await comBotao(salvar, async () => {
      if (nova && reg.data_fato) {
        const dups = await rpc('m360_possiveis_duplicatas', { p_bloco: reg.bloco, p_apto: reg.apto, p_categoria: reg.categoria, p_data_fato: reg.data_fato });
        if (dups.length) {
          const escolha = await decidirDuplicata(dups[0]);
          if (escolha === null) return;
          if (escolha === 'mesmo') reg.duplicata_de = dups[0].id;
        }
      }
      const r = nova ? await sb.from('m360_ocorrencias').insert(reg).select('id').single() : await sb.from('m360_ocorrencias').update(reg).eq('id', id).select('id').single();
      const salvo = dados(r);
      toast(reg.duplicata_de ? 'Registrado como duplicado do mesmo fato (não conta reincidência).' : 'Ocorrência salva.', 'ok');
      ir(`/ocorrencia/${salvo.id}`);
    }, 'Salvando…');
  } },
    h('div', { class: 'grade2' }, campo('Bloco', bloco), campo('Apartamento', apto)),
    h('div', { class: 'grade2' }, campo('Data e hora do fato (Brasília)', dataFato), h('label', { class: 'campo' }, h('span', {}, 'Data aproximada'), h('span', {}, aproximada, ' Não sei a hora exata'))),
    h('div', { class: 'grade2' }, campo('Categoria', categoria), campo('Ação tomada', acao)), grupoMulta,
    campo(h('span', {}, 'Descrição do fato ', revisar), descricao), campo('Nota interna (só o síndico vê)', nota),
    h('div', { class: 'grade2' }, campo('Situação', status), h('label', { class: 'campo' }, h('span', {}, 'Encaminhado ao jurídico'), h('span', {}, juridico, ' Sim'))),
    salvar);
  tela.area.append(form);
  if (nova) return tela;

  // Notificações e acompanhamento
  const notifs = dados(await sb.from('m360_notificacoes').select('*').eq('ocorrencia_id', id).order('data'));
  tela.area.append(h('div', { class: 'bloco', 'data-teste': 'notificacoes' }, h('h3', {}, 'Notificações e respostas', h('button', { class: 'btn pequeno', onclick: () => novaNotificacao(id) }, icone('mais', { tamanho: 18 }), 'Registrar')),
    notifs.length ? notifs.map((n) => h('div', { class: 'item' }, h('div', { class: 'principal' }, h('div', { class: 't' }, `${dataBR(n.data)} · ${TIPO_NOTIF[n.tipo]}${n.valor_centavos ? ` · ${brl(n.valor_centavos)}` : ''}`), n.descricao ? h('div', { class: 's' }, n.descricao) : null),
      h('div', { class: 'lado' }, n.acompanhar && !n.concluida_em ? h('button', { class: 'btn pequeno', onclick: async () => {
        try { dados(await sb.from('m360_notificacoes').update({ concluida_em: new Date().toISOString() }).eq('id', n.id)); toast('Acompanhamento concluído.', 'ok'); ir(`/ocorrencia/${id}`); } catch (e) { toastErro(e); }
      } }, n.prazo ? `Concluir (prazo ${dataBR(n.prazo)})` : 'Concluir') : n.concluida_em ? selo('concluída', 'verde') : null))) : vazio('Nenhuma notificação registrada.')));
  tela.area.append(await galeria('ocorrencia', id, { titulo: 'Evidências', podeAdicionar: true, papelNovo: 'evidencia', bucket: 'm360-juridico' }));
  return tela;
}

function decidirDuplicata(d) {
  return new Promise((ok) => {
    modal((fechar) => [
      h('h2', {}, 'Possível registro do mesmo fato'),
      h('p', {}, `Já existe a ocorrência nº ${d.numero} da mesma unidade e categoria em ${dataHoraBR(d.data_fato)}: “${d.descricao.slice(0, 140)}”.`),
      h('p', {}, 'Se for o mesmo fato registrado de novo, ele fica ligado ao original e não conta como reincidência. Se for outro fato, conta como reincidência.'),
      h('div', { class: 'acoes fim' },
        h('button', { class: 'btn discreto', onclick: () => fechar(null) }, 'Voltar'),
        h('button', { class: 'btn', 'data-teste': 'e-outro-fato', onclick: () => fechar('outro') }, 'É outro fato (reincidência)'),
        h('button', { class: 'btn primario', 'data-teste': 'e-mesmo-fato', onclick: () => fechar('mesmo') }, 'É o mesmo fato')),
    ], { aoFechar: (v) => ok(v ?? null), rotulo: 'Possível duplicidade' });
  });
}

function novaNotificacao(ocorrenciaId) {
  modal((fechar) => {
    const tipo = seletor(Object.entries(TIPO_NOTIF), 'notificacao');
    const data = entrada({ type: 'date', value: hojeISO() });
    const desc = h('textarea', { rows: 3 });
    const valor = entrada({ inputmode: 'decimal' });
    const prazo = entrada({ type: 'date' });
    const acompanhar = h('input', { type: 'checkbox', checked: true });
    const b = h('button', { class: 'btn primario', onclick: () => comBotao(b, async () => {
      const v = valor.value.trim() ? lerCentavos(valor.value) : null;
      if (Number.isNaN(v)) { toast('Valor inválido.', 'erro'); return; }
      dados(await sb.from('m360_notificacoes').insert({ ocorrencia_id: ocorrenciaId, tipo: tipo.value, data: data.value, descricao: desc.value.trim() || null, valor_centavos: v, prazo: prazo.value || null, acompanhar: acompanhar.checked }));
      fechar(); toast('Registrado.', 'ok'); ir(`/ocorrencia/${ocorrenciaId}`);
    }) }, 'Salvar');
    return [h('h2', {}, 'Registrar notificação ou resposta'), h('div', { class: 'campos' }, h('div', { class: 'grade2' }, campo('Tipo', tipo), campo('Data', data)), campo('Descrição', desc),
      h('div', { class: 'grade2' }, campo('Valor (R$)', valor), campo('Prazo', prazo)), h('label', { class: 'campo' }, h('span', {}, 'Acompanhar'), h('span', {}, acompanhar, ' Mostrar em “A acompanhar”'))),
      h('div', { class: 'acoes fim' }, h('button', { class: 'btn discreto', onclick: () => fechar() }, 'Voltar'), b)];
  }, { rotulo: 'Notificação' });
}

