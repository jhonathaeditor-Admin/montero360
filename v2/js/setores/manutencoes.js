// Manutenções: chamados, calendário preventivo com checklists (zeladora no celular) e equipamentos.
import { icone } from '../icones.js';
import { dados, rpc, sb } from '../api.js';
import { galeria } from '../arquivos.js';
import { assuntoChamado, localChamado, ROTULO_STATUS, TOM_STATUS } from '../chamados.js';
import { ehSindico, estado, papel } from '../estado.js';
import { acoesDasAbas, itemLista, moldeSetor } from '../molde.js';
import { ir, trocarParams } from '../rotas.js';
import { campo, comBotao, dataBR, dataHoraBR, quandoCurto, entrada, h, hojeISO, modal, selo, seletor, toast, toastErro, vazio } from '../ui.js';

const UNIDADES = { dia: ['dia', 'dias'], semana: ['semana', 'semanas'], mes: ['mês', 'meses'], ano: ['ano', 'anos'] };
const intervaloTexto = (p) => `a cada ${p.intervalo} ${UNIDADES[p.unidade][p.intervalo === 1 ? 0 : 1]}`;

function seloVencimento(data) {
  const hoje = hojeISO();
  const dias = Math.round((Date.parse(`${data}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86_400_000);
  if (dias < 0) return selo(`atrasada ${-dias} dia(s)`, 'verm');
  if (dias === 0) return selo('vence hoje', 'ambar');
  if (dias <= 7) return selo(`em ${dias} dia(s)`, 'ambar');
  return selo(dataBR(data));
}

export async function telaManutencoes({ params }) {
  const abas = [['chamados', ehSindico() ? 'Chamados' : papel() === 'zeladora' ? 'Meus serviços' : 'Meus chamados']];
  if (papel() !== 'portaria') abas.push(['preventivas', 'Preventivas']);
  abas.push(['equipamentos', 'Equipamentos']);
  const aba = abas.some(([a]) => a === params.aba) ? params.aba : 'chamados';
  // as mesmas seções, pelo perfil, como atalhos no quadro de chegada (portaria sem Preventivas; zeladora: Meus serviços)
  const tela = moldeSetor('manutencoes', { abas, abaAtual: aba, acoes: acoesDasAbas('manutencoes', abas), subtitulo: 'Fila de chamados, calendário de preventivas e fichas de equipamentos' });
  if (aba === 'chamados') await abaChamados(tela.area, params);
  else if (aba === 'preventivas') await abaPreventivas(tela.area);
  else await abaEquipamentos(tela.area, params);
  return tela;
}

async function abaChamados(area, params) {
  const filtro = params.filtro || 'abertos';
  let q = sb.from('m360_chamados').select('id, numero, descricao, status, prioridade, local_tipo, bloco, apto, area, criado_em, atribuido_a').order('prioridade', { ascending: true }).order('criado_em', { ascending: false }).limit(200);
  if (filtro === 'abertos') q = q.not('status', 'in', '(concluido,cancelado)');
  else if (filtro === 'concluidos') q = q.in('status', ['concluido', 'cancelado']);
  const lista = dados(await q);
  // urgente primeiro (a ordem alfabética do texto não serve)
  const peso = { urgente: 0, normal: 1, baixa: 2 };
  lista.sort((a, b) => peso[a.prioridade] - peso[b.prioridade] || b.criado_em.localeCompare(a.criado_em));
  const filtros = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtro' }, [['abertos', 'Em aberto'], ['concluidos', 'Concluídos'], ['todos', 'Todos']].map(([f, t]) =>
    h('button', { class: `selo ${f === filtro ? 'ouro' : ''}`, 'aria-pressed': String(f === filtro), onclick: () => ir('/s/manutencoes', { aba: 'chamados', filtro: f }) }, t)));
  area.append(h('div', { class: 'acoes' }, h('a', { class: 'btn primario', href: '#/chamado/novo?foto=1' }, icone('camera', { tamanho: 18 }), 'Abrir chamado com foto')), filtros,
    lista.length ? h('div', { class: 'lista', 'data-teste': 'lista-chamados' }, lista.map((c) => itemLista({
      titulo: assuntoChamado(c.descricao), sub: `${localChamado(c)} · aberto ${quandoCurto(c.criado_em)} · nº ${c.numero}`,
      lado: h('span', { class: 'chips' }, c.prioridade === 'urgente' ? selo('Urgente', 'verm') : null, selo(ROTULO_STATUS[c.status], TOM_STATUS[c.status])),
      href: `#/chamado/${c.id}`, teste: 'item-chamado',
    }))) : vazio(filtro === 'abertos' ? 'Nenhum chamado em aberto.' : 'Nenhum chamado.'));
}

// ---------------------------------------------------------------------------------------
async function abaPreventivas(area) {
  const planos = dados(await sb.from('m360_planos_preventivos').select('*, equipamento:m360_equipamentos(nome)').eq('ativo', true).order('proximo_vencimento'));
  if (ehSindico()) area.append(h('div', { class: 'acoes' }, h('button', { class: 'btn primario', onclick: () => editarPlano(null) }, icone('mais', { tamanho: 18 }), 'Nova preventiva')));
  area.append(h('p', { class: 'texto2 pequeno' }, 'Ao concluir uma preventiva, a próxima data é marcada sozinha.'));
  area.append(planos.length ? h('div', { class: 'lista', 'data-teste': 'lista-preventivas' }, planos.map((p) => itemLista({
    titulo: p.titulo, sub: `${p.equipamento?.nome ? `${p.equipamento.nome} · ` : ''}${intervaloTexto(p)} · ${p.checklist.length} item(ns) no checklist`,
    lado: seloVencimento(p.proximo_vencimento), href: `#/preventiva/${p.id}`, teste: 'item-preventiva',
  }))) : vazio('Nenhuma preventiva cadastrada.'));
}

async function editarPlano(plano) {
  const equips = dados(await sb.from('m360_equipamentos').select('id, nome').eq('ativo', true).order('nome'));
  modal((fechar) => {
    const titulo = entrada({ value: plano?.titulo ?? '' });
    const descricao = h('textarea', { value: plano?.descricao ?? '' });
    const equip = seletor([['', '— nenhum —'], ...equips.map((e) => [e.id, e.nome])], plano?.equipamento_id ?? '');
    const intervalo = entrada({ type: 'number', min: '1', value: String(plano?.intervalo ?? 1) });
    const unidade = seletor([['dia', 'Dia(s)'], ['semana', 'Semana(s)'], ['mes', 'Mês(es)'], ['ano', 'Ano(s)']], plano?.unidade ?? 'mes');
    const proximo = entrada({ type: 'date', value: plano?.proximo_vencimento ?? hojeISO() });
    const responsavel = seletor([['zeladora', 'Zeladora'], ['fornecedor', 'Fornecedor'], ['sindico', 'Síndico']], plano?.responsavel ?? 'zeladora');
    const itens = h('textarea', { rows: 5, value: (plano?.checklist ?? []).map((i) => i.texto).join('\n'), placeholder: 'Um item por linha' });
    const b = h('button', { class: 'btn primario', onclick: () => comBotao(b, async () => {
      if (!titulo.value.trim()) { toast('Informe o título.', 'erro'); return; }
      const antigos = plano?.checklist ?? [];
      const checklist = itens.value.split('\n').map((t) => t.trim()).filter(Boolean).map((texto, i) => ({ id: antigos.find((a) => a.texto === texto)?.id ?? `i${Date.now().toString(36)}${i}`, texto }));
      const reg = { titulo: titulo.value.trim(), descricao: descricao.value.trim() || null, equipamento_id: equip.value || null, intervalo: Number(intervalo.value), unidade: unidade.value, proximo_vencimento: proximo.value, responsavel: responsavel.value, checklist };
      const r = plano ? await sb.from('m360_planos_preventivos').update(reg).eq('id', plano.id).select('id').single() : await sb.from('m360_planos_preventivos').insert(reg).select('id').single();
      const salvo = dados(r);
      fechar(); toast('Preventiva salva.', 'ok'); ir(`/preventiva/${salvo.id}`);
    }) }, 'Salvar');
    return [h('h2', {}, plano ? 'Editar preventiva' : 'Nova preventiva'), h('div', { class: 'campos' },
      campo('Título', titulo), campo('Descrição', descricao), campo('Equipamento', equip),
      h('div', { class: 'grade2' }, campo('Repetir a cada', intervalo), campo('Unidade', unidade)),
      h('div', { class: 'grade2' }, campo('Próxima data', proximo), campo('Responsável', responsavel)), campo('Checklist', itens)),
      h('div', { class: 'acoes fim' }, plano ? h('button', { class: 'btn perigo', onclick: async () => {
        try { dados(await sb.from('m360_planos_preventivos').update({ ativo: false }).eq('id', plano.id)); fechar(); toast('Preventiva desativada.'); ir('/s/manutencoes', { aba: 'preventivas' }); } catch (e) { toastErro(e); }
      } }, 'Desativar') : null, h('button', { class: 'btn discreto', onclick: () => fechar() }, 'Voltar'), b)];
  }, { rotulo: 'Preventiva' });
}

export async function telaPreventiva({ id }) {
  const p = dados(await sb.from('m360_planos_preventivos').select('*, equipamento:m360_equipamentos(nome, local)').eq('id', id).maybeSingle());
  if (!p) throw new Error('Preventiva não encontrada.');
  const execs = dados(await sb.from('m360_execucoes_preventivas').select('*').eq('plano_id', id).order('data_prevista', { ascending: false }).limit(24));
  const tela = moldeSetor('manutencoes', { titulo: p.titulo, subtitulo: `${p.equipamento?.nome ?? 'Sem equipamento'} · ${intervaloTexto(p)}` });
  if (p.descricao) tela.area.append(h('p', {}, p.descricao));
  if (ehSindico()) tela.area.append(h('div', { class: 'acoes' }, h('button', { class: 'btn pequeno', onclick: () => editarPlano(p) }, 'Editar preventiva')));

  // Checklist da ocorrência pendente
  const respostas = new Map();
  const obs = h('textarea', { rows: 2, placeholder: 'Observações (opcional)' });
  const itens = p.checklist.map((item) => {
    const linha = h('div', { class: 'check', 'data-teste': 'item-checklist' }, h('span', {}, item.texto));
    const marcar = (ok) => {
      respostas.set(item.id, { item: item.id, texto: item.texto, ok });
      linha.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ok === String(ok))));
    };
    linha.append(h('div', { class: 'acoes' },
      h('button', { class: 'btn pequeno', type: 'button', dataset: { ok: 'true' }, 'aria-pressed': 'false', onclick: () => marcar(true) }, icone('ok', { tamanho: 18 }), 'OK'),
      h('button', { class: 'btn pequeno', type: 'button', dataset: { ok: 'false' }, 'aria-pressed': 'false', onclick: () => marcar(false) }, icone('fechar', { tamanho: 18 }), 'Problema')));
    return linha;
  });
  const concluir = h('button', { class: 'btn primario largo', 'data-teste': 'concluir-preventiva', onclick: () => comBotao(concluir, async () => {
    const faltam = p.checklist.filter((i) => !respostas.has(i.id));
    if (faltam.length) { toast(`Responda todos os itens (faltam ${faltam.length}).`, 'erro'); return; }
    const e = await rpc('m360_concluir_preventiva', { p_plano: id, p_data_prevista: p.proximo_vencimento, p_respostas: [...respostas.values()], p_observacoes: obs.value.trim() || null });
    toast('Preventiva concluída. Próxima data calculada.', 'ok');
    if ([...respostas.values()].some((r) => !r.ok)) toast('Algum item teve problema: considere abrir um chamado.', '');
    ir(`/preventiva/${id}`, { feita: e.id });
  }, 'Registrando…') }, `Concluir a de ${dataBR(p.proximo_vencimento)}`);
  tela.area.append(h('div', { class: 'bloco' }, h('h3', {}, 'Próxima: ', seloVencimento(p.proximo_vencimento)),
    itens.length ? itens : h('p', { class: 'texto2' }, 'Sem checklist: só confirme a execução.'), obs, concluir,
    h('a', { class: 'btn discreto', href: `#/chamado/novo?foto=1${p.equipamento_id ? `&equipamento=${p.equipamento_id}` : ''}` }, 'Encontrou um problema? Abrir chamado')));

  // Execuções anteriores, com fotos de execução
  const bloco = h('div', { class: 'bloco' }, h('h3', {}, 'Execuções registradas'));
  if (!execs.length) bloco.append(vazio('Nenhuma execução ainda.'));
  for (const e of execs) {
    const ruins = e.respostas.filter((r) => r.ok === false);
    const caixa = h('div', { class: 'item', style: { display: 'block' } },
      h('div', { class: 't' }, `Prevista ${dataBR(e.data_prevista)} · feita ${dataHoraBR(e.executada_em)}`, ' ', ruins.length ? selo(`${ruins.length} problema(s)`, 'ambar') : selo('tudo OK', 'verde')),
      ruins.length ? h('div', { class: 's' }, ruins.map((r) => r.texto).join(' · ')) : null, e.observacoes ? h('div', { class: 's' }, e.observacoes) : null);
    caixa.append(await galeria('execucao', e.id, { titulo: 'Fotos da execução', podeAdicionar: ehSindico() || e.executada_por === estado.perfil.user_id, papelNovo: 'foto_execucao' }));
    bloco.append(caixa);
  }
  tela.area.append(bloco);
  return tela;
}

// ---------------------------------------------------------------------------------------
async function abaEquipamentos(area, params) {
  const lista = dados(await sb.from('m360_equipamentos').select('*').eq('ativo', true).order('nome'));
  if (ehSindico()) area.append(h('div', { class: 'acoes' }, h('button', { class: 'btn primario', onclick: () => editarEquipamento(null) }, icone('mais', { tamanho: 18 }), 'Novo equipamento')));
  if (params.equip) {
    const e = lista.find((x) => x.id === params.equip);
    if (e) area.append(await detalheEquipamento(e));
  }
  area.append(lista.length ? h('div', { class: 'lista' }, lista.map((e) => itemLista({
    titulo: e.nome, sub: [e.categoria, e.local, e.fabricante && `${e.fabricante} ${e.modelo ?? ''}`].filter(Boolean).join(' · '),
    onclick: () => { trocarParams({ aba: 'equipamentos', equip: e.id }); ir('/s/manutencoes', { aba: 'equipamentos', equip: e.id }); },
  }))) : vazio('Nenhum equipamento cadastrado.'));
}

async function detalheEquipamento(e) {
  const [chamados, planos, docs] = await Promise.all([
    sb.from('m360_chamados').select('id, numero, descricao, status').eq('equipamento_id', e.id).order('criado_em', { ascending: false }).limit(20),
    sb.from('m360_planos_preventivos').select('id, titulo, proximo_vencimento').eq('equipamento_id', e.id).eq('ativo', true),
    ehSindico() ? sb.from('m360_v_documentos').select('id, tipo, valor_centavos, emitente_nome, data_emissao').eq('equipamento_id', e.id).neq('status', 'descartado') : Promise.resolve({ data: [] }),
  ]);
  return h('div', { class: 'bloco', 'data-teste': 'detalhe-equipamento' }, h('h3', {}, e.nome, ehSindico() ? h('button', { class: 'btn pequeno', onclick: () => editarEquipamento(e) }, 'Editar') : null),
    e.observacoes ? h('p', {}, e.observacoes) : null,
    h('h4', {}, 'Preventivas'), ...(dados(planos).map((p) => itemLista({ titulo: p.titulo, lado: seloVencimento(p.proximo_vencimento), href: `#/preventiva/${p.id}` }))),
    h('h4', {}, 'Chamados'), ...(dados(chamados).map((c) => itemLista({ titulo: `Nº ${c.numero} · ${c.descricao.slice(0, 60)}`, lado: selo(ROTULO_STATUS[c.status], TOM_STATUS[c.status]), href: `#/chamado/${c.id}` }))),
    ehSindico() ? h('h4', {}, 'Notas e comprovantes') : null,
    ...(dados(docs).map((d) => itemLista({ titulo: d.emitente_nome ?? d.tipo, sub: dataBR(d.data_emissao), href: `#/documento/${d.id}` }))),
    ehSindico() ? h('a', { class: 'btn pequeno', href: `#/enviar?setor=manutencoes&equipamento=${e.id}` }, icone('documento', { tamanho: 18 }), 'Enviar documento deste equipamento') : null);
}

async function editarEquipamento(e) {
  modal((fechar) => {
    const f = Object.fromEntries(['nome', 'categoria', 'local', 'fabricante', 'modelo', 'numero_serie', 'fornecedor_nome'].map((k) => [k, entrada({ value: e?.[k] ?? '' })]));
    const instalado = entrada({ type: 'date', value: e?.instalado_em ?? '' });
    const obs = h('textarea', { value: e?.observacoes ?? '' });
    const b = h('button', { class: 'btn primario', onclick: () => comBotao(b, async () => {
      if (!f.nome.value.trim()) { toast('Informe o nome.', 'erro'); return; }
      const reg = Object.fromEntries(Object.entries(f).map(([k, i]) => [k, i.value.trim() || null]));
      reg.instalado_em = instalado.value || null; reg.observacoes = obs.value.trim() || null;
      dados(e ? await sb.from('m360_equipamentos').update(reg).eq('id', e.id) : await sb.from('m360_equipamentos').insert(reg));
      fechar(); toast('Equipamento salvo.', 'ok'); ir('/s/manutencoes', { aba: 'equipamentos' });
    }) }, 'Salvar');
    return [h('h2', {}, e ? 'Editar equipamento' : 'Novo equipamento'), h('div', { class: 'campos' },
      campo('Nome', f.nome), h('div', { class: 'grade2' }, campo('Categoria', f.categoria), campo('Local', f.local)),
      h('div', { class: 'grade2' }, campo('Fabricante', f.fabricante), campo('Modelo', f.modelo)),
      h('div', { class: 'grade2' }, campo('Nº de série', f.numero_serie), campo('Instalado em', instalado)),
      campo('Fornecedor / assistência', f.fornecedor_nome), campo('Observações', obs)),
      h('div', { class: 'acoes fim' }, h('button', { class: 'btn discreto', onclick: () => fechar() }, 'Voltar'), b)];
  }, { rotulo: 'Equipamento' });
}

