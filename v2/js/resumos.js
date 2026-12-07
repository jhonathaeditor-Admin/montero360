// Resumo dos cinco setores (o número decisivo de cada um), calculado uma vez e usado pela Central 360° e pela
// chegada a cada setor. As consultas extras que falham viram "indisponível", nunca zero.
import { dados, rpc, sb } from './api.js';
import { assuntoChamado, localChamado, ROTULO_STATUS } from './chamados.js';
import { icone } from './icones.js';
import { brl, dataBR, h, hojeISO } from './ui.js';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const diasEntre = (de, ate) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);
const tentar = (consulta) => consulta.then(dados);
const valor = (r) => (r.status === 'fulfilled' ? r.value : undefined);

function indisponivel(texto = 'Detalhe indisponível agora') {
  return h('span', { class: 'indisponivel' }, icone('alerta', { tamanho: 16 }), texto);
}
// Valor (dinheiro, data, contagem) que nunca quebra nem é cortado.
const v = (texto) => h('b', { class: 'valor' }, texto);
// Período ("01/12/2026 a hoje"): cada data inteira numa linha; o texto entre elas pode quebrar.
const periodo = (texto) => String(texto).split(/(\d{2}\/\d{2}\/\d{4})/).filter(Boolean).map((t) => (/^\d{2}\/\d{2}\/\d{4}$/.test(t) ? v(t) : t));

// O "cartão" agora é só o dado: nome, número decisivo, rótulo (texto de apoio, pode encurtar), UMA informação de
// decisão (com o valor inteiro) e pendências (cada uma com link). `heroi`: o que a chegada ao setor mostra, se diferente.
function cartao(setor, nome, cfg) { return { setor, nome, ...cfg }; }

let cache = null;
/** Resumos com validade curta (a Central e o setor aberto logo depois usam a mesma consulta). */
export function resumosRecentes() {
  if (!cache || Date.now() - cache.em > 30000) cache = { em: Date.now(), p: resumosSetores().catch((e) => { cache = null; throw e; }) };
  return cache.p;
}
export function esquecerResumos() { cache = null; }

export async function resumosSetores() {
  const r = await rpc('m360_resumo_central');
  const a = r.administrativo, f = r.financeiro, j = r.juridico, m = r.manutencoes, o = r.obras;
  const [pagR, contratoR, urgenteR, ocorrR] = await Promise.allSettled([
    tentar(sb.from('m360_v_pagamentos').select('valor_centavos, situacao').eq('status', 'confirmado').eq('periodo_status', 'aberto')),
    tentar(sb.from('m360_v_contratos').select('objeto, fornecedor_nome, vencimento, alerta').eq('situacao', 'vigente').order('vencimento').limit(1)),
    tentar(sb.from('m360_chamados').select('id, descricao, local_tipo, bloco, apto, area, status, atualizado_em').eq('prioridade', 'urgente')
      .not('status', 'in', '(concluido,cancelado)').order('atualizado_em', { ascending: false }).limit(1)),
    tentar(sb.from('m360_ocorrencias').select('bloco').neq('status', 'resolvida').is('duplicata_de', null)),
  ]);
  const hoje = hojeISO();
  const prox = m.proxima_preventiva;
  const preventivaAtrasada = prox && prox.data < hoje;
  const obrasAcima = o.lista.filter((x) => x.saldo_centavos < 0);

  // ---- Financeiro: o valor pago à frente; a decisão logo abaixo: o que está com nota pendente (ou, sem pendência, o
  // que já foi conferido).
  const pag = valor(pagR);
  const somar = (sit) => pag?.filter((p) => sit.includes(p.situacao)).reduce((t, p) => t + Number(p.valor_centavos), 0) ?? 0;
  const pendente = somar(['nota_pendente', 'nota_parcial']);
  const financeiro = cartao('financeiro', 'Financeiro', f.periodo_rotulo ? {
    // no celular o rótulo fica curto (o período inteiro aparece no computador e na chegada ao setor)
    principal: brl(f.total_pago_centavos), rotulo: h('span', {}, 'pago no caixa', h('span', { class: 'so-largo' }, ' · ', periodo(f.periodo_rotulo))),
    heroi: { principal: brl(f.total_pago_centavos), rotulo: `pago no caixa · ${f.periodo_rotulo}` }, rotuloInteiro: true,
    decisao: pag === undefined ? indisponivel() : f.total_pago_centavos > 0
      ? (pendente > 0 ? h('span', {}, 'Com nota pendente ', v(brl(pendente))) : h('span', {}, 'Conferido ', v(brl(somar(['conferido'])))))
      : h('span', {}, 'Nenhum pagamento lançado neste caixa.'),
    pendencias: [
      f.notas_pendentes ? { texto: plural(f.notas_pendentes, 'nota pendente', 'notas pendentes'), href: '#/s/financeiro?aba=pendencias', teste: 'pendencia-notas' } : null,
      f.revisoes_abertas ? { texto: plural(f.revisoes_abertas, 'item para revisar', 'itens para revisar'), href: '#/s/financeiro?aba=revisao' } : null],
  } : { principal: 'Caixa ainda não aberto', texto: true, rotulo: 'Abra o primeiro caixa para lançar pagamentos.' });

  // ---- Administrativo: o vencimento mais próximo, ou a fila de documentos.
  const contrato = valor(contratoR)?.[0];
  let adm;
  const fila = a.documentos_a_classificar;
  const pendFila = fila ? { texto: `${plural(fila, 'documento', 'documentos')} na fila`, href: '#/s/administrativo?aba=fila' } : null;
  const pendContratos = a.contratos_vencidos
    ? { texto: plural(a.contratos_vencidos, 'contrato vencido', 'contratos vencidos'), href: '#/s/administrativo?aba=contratos', tom: 'verm' }
    : a.contratos_vencendo ? { texto: plural(a.contratos_vencendo, 'contrato vencendo', 'contratos vencendo'), href: '#/s/administrativo?aba=contratos' } : null;
  // a data vem antes do texto do contrato: no cartão o texto encurta (sem o fornecedor; no celular, só a data), nunca o
  // vencimento; a chegada ao setor mostra o texto inteiro (objeto e fornecedor)
  const vencimento = contrato && (() => {
    const d = diasEntre(hoje, contrato.vencimento);
    if (contrato.alerta === 'em_dia') return { principal: dataBR(contrato.vencimento), rotulo: `próximo vencimento · ${contrato.objeto} · ${contrato.fornecedor_nome}` };
    const inicio = () => (d < 0 ? ['venceu em ', v(dataBR(contrato.vencimento))] : d === 0 ? ['vence hoje o contrato'] : ['até vencer em ', v(dataBR(contrato.vencimento))]);
    return { principal: d < 0 ? `há ${plural(-d, 'dia', 'dias')}` : d === 0 ? 'hoje' : plural(d, 'dia', 'dias'), tom: d <= 0 ? 'verm' : null,
      rotulo: h('span', {}, inicio(), `: ${contrato.objeto} · ${contrato.fornecedor_nome}`),
      rotuloCartao: h('span', {}, inicio(), h('span', { class: 'so-largo' }, `: ${contrato.objeto}`)) };
  })();
  if (contrato && contrato.alerta !== 'em_dia') {
    adm = { principal: vencimento.principal, tom: vencimento.tom, rotulo: vencimento.rotuloCartao };
  } else if (fila) {
    adm = { principal: String(fila), rotulo: fila === 1 ? 'documento a classificar' : 'documentos a classificar', rotuloInteiro: true };
  } else if (contrato) {
    adm = { principal: dataBR(contrato.vencimento), rotulo: h('span', {}, 'próximo vencimento', h('span', { class: 'so-largo' }, ` · ${contrato.objeto}`)), rotuloInteiro: true };
  } else if (contratoR.status === 'rejected') {
    adm = { principal: indisponivel('Vencimentos indisponíveis agora') };
  } else {
    adm = { principal: 'Nenhum contrato vigente', texto: true, rotulo: 'Arquivo de documentos, contratos e fornecedores.' };
  }
  const administrativo = cartao('administrativo', 'Administrativo', { ...adm,
    pendencias: [pendContratos, adm.principal === String(fila) ? null : pendFila],
    // a chegada ao Administrativo mostra o próximo vencimento, com o texto inteiro, sempre que houver contrato vigente
    heroi: vencimento ? { principal: vencimento.principal, tom: vencimento.tom, rotulo: vencimento.rotulo } : null });

  // ---- Manutenções: um chamado urgente, ou a próxima preventiva.
  const urgente = valor(urgenteR)?.[0];
  const linhaPreventiva = prox ? h('span', {}, 'Próxima preventiva ', v(dataBR(prox.data))) : null;
  // só o número fica inteiro (valor sem quebra); o rótulo pode ir para a linha de baixo no cartão estreito (760 px)
  const linhaAbertos = m.abertos ? h('span', {}, v(String(m.abertos)), m.abertos === 1 ? ' chamado aberto' : ' chamados abertos') : h('span', {}, 'Nenhum chamado aberto.');
  // no cartão do celular o rótulo fica curto (a situação do chamado; "próxima preventiva"); o local, o título e o
  // equipamento voltam no computador e, inteiros, na chegada ao setor (heroi)
  let man, heroiMan = null;
  if (urgente) {
    const local = localChamado(urgente), situacao = ROTULO_STATUS[urgente.status];
    man = { principal: assuntoChamado(urgente.descricao), texto: true, rotulo: h('span', {}, h('span', { class: 'so-largo' }, `${local} · `), situacao), decisao: linhaAbertos };
    heroiMan = { principal: man.principal, texto: true, rotulo: `${local} · ${situacao}` };
  } else if (m.urgentes) {
    man = { principal: String(m.urgentes), tom: 'verm', rotulo: m.urgentes === 1 ? 'chamado urgente' : 'chamados urgentes', decisao: linhaPreventiva };
  } else if (prox) {
    const qual = `${prox.titulo}${prox.equipamento ? ` · ${prox.equipamento}` : ''}`;
    man = { principal: preventivaAtrasada ? `atrasada desde ${dataBR(prox.data)}` : dataBR(prox.data), tom: preventivaAtrasada ? 'verm' : null,
      rotulo: h('span', {}, 'próxima preventiva', h('span', { class: 'so-largo' }, ` · ${qual}`)), decisao: linhaAbertos };
    heroiMan = { principal: man.principal, tom: man.tom, rotulo: `próxima preventiva · ${qual}` };
  } else {
    man = { principal: m.abertos ? String(m.abertos) : 'Nenhum chamado aberto', texto: !m.abertos, rotulo: m.abertos ? 'chamados abertos' : 'Nenhuma preventiva agendada.' };
  }
  const manutencoes = cartao('manutencoes', 'Manutenções', { ...man, heroi: heroiMan,
    pendencias: [m.urgentes ? { texto: plural(m.urgentes, 'urgente', 'urgentes'), href: urgente ? `#/chamado/${urgente.id}` : '#/s/manutencoes?aba=chamados', tom: 'verm' } : null] });

  // ---- Jurídico: as ocorrências em aberto, por bloco.
  const ocorr = valor(ocorrR);
  const porBloco = ocorr ? Object.entries(ocorr.reduce((acc, x) => ({ ...acc, [x.bloco]: (acc[x.bloco] ?? 0) + 1 }), {})).sort(([x], [y]) => x - y) : null;
  const juridico = cartao('juridico', 'Jurídico', j.ocorrencias_abertas ? {
    principal: String(j.ocorrencias_abertas), rotulo: j.ocorrencias_abertas === 1 ? 'ocorrência em aberto' : 'ocorrências em aberto',
    extra: porBloco ? h('div', { class: 'blocos-juridico' }, porBloco.map(([b, n]) => h('span', {}, `Bloco ${b} · `, h('b', {}, String(n))))) : indisponivel('Divisão por bloco indisponível agora'),
    pendencias: [j.notificacoes_acompanhar ? { texto: plural(j.notificacoes_acompanhar, 'notificação a acompanhar', 'notificações a acompanhar'), curto: plural(j.notificacoes_acompanhar, 'notificação', 'notificações'), href: '#/s/juridico?aba=notificacoes' } : null],
  } : { principal: 'Nenhuma ocorrência em aberto', texto: true, rotulo: 'Histórico por bloco e unidade.',
    pendencias: [j.notificacoes_acompanhar ? { texto: plural(j.notificacoes_acompanhar, 'notificação a acompanhar', 'notificações a acompanhar'), curto: plural(j.notificacoes_acompanhar, 'notificação', 'notificações'), href: '#/s/juridico?aba=notificacoes' } : null] });

  // ---- Obras: o avanço financeiro de uma obra ativa (a que pede atenção primeiro); a decisão: pago de aprovado.
  const ativa = obrasAcima[0] ?? [...o.lista].sort((x, y) => (y.pago_centavos / (y.aprovado_centavos || 1)) - (x.pago_centavos / (x.aprovado_centavos || 1)))[0];
  let obras;
  if (ativa) {
    const pct = ativa.aprovado_centavos ? Math.round((100 * ativa.pago_centavos) / ativa.aprovado_centavos) : null;
    const outras = o.lista.length - 1;
    obras = cartao('obras', 'Obras', {
      principal: pct === null ? brl(ativa.pago_centavos) : `${pct}%`, tom: ativa.saldo_centavos < 0 ? 'verm' : null,
      rotulo: `${pct === null ? 'pago' : 'do aprovado já pago'} · ${ativa.titulo}${outras > 0 ? ` · + ${plural(outras, 'outra obra', 'outras obras')}` : ''}`,
      extra: pct === null ? null : h('div', { class: `barra-obra ${ativa.saldo_centavos < 0 ? 'verm' : ''}`, role: 'img', 'aria-label': `${pct}% do aprovado pago` }, h('span', { style: { width: `${Math.min(pct, 100)}%` } })),
      decisao: h('span', {}, v(brl(ativa.pago_centavos)), ' pagos de ', v(brl(ativa.aprovado_centavos))), rotuloInteiro: true,
      pendencias: [ativa.saldo_centavos < 0 ? { texto: `excedeu ${brl(-ativa.saldo_centavos)}`, href: `#/obra/${ativa.id}`, tom: 'verm' } : null],
    });
  } else {
    obras = cartao('obras', 'Obras', { principal: 'Nenhuma obra em andamento', texto: true, rotulo: 'Obras aprovadas, pagamentos e ideias.' });
  }

  // ---- O que pede atenção (o mais grave primeiro), em uma linha. O urgente ou atrasado (tom 'verm') sempre aparece; o
  // comum que já tem o mesmo atalho num cartão (notas pendentes, contratos vencendo…) fica só no cartão.
  const todos = [
    m.urgentes && { texto: plural(m.urgentes, 'chamado urgente', 'chamados urgentes'), href: urgente ? `#/chamado/${urgente.id}` : '#/s/manutencoes?aba=chamados', tom: 'verm' },
    preventivaAtrasada && { texto: 'preventiva atrasada', href: '#/s/manutencoes?aba=preventivas', tom: 'verm' },
    a.contratos_vencidos && { texto: plural(a.contratos_vencidos, 'contrato vencido', 'contratos vencidos'), href: '#/s/administrativo?aba=contratos', tom: 'verm' },
    obrasAcima.length && { texto: plural(obrasAcima.length, 'obra acima do aprovado', 'obras acima do aprovado'), href: obrasAcima.length === 1 ? `#/obra/${obrasAcima[0].id}` : '#/s/obras', tom: 'verm' },
    f.notas_pendentes && { texto: plural(f.notas_pendentes, 'nota pendente', 'notas pendentes'), href: '#/s/financeiro?aba=pendencias' },
    f.revisoes_abertas && { texto: plural(f.revisoes_abertas, 'item para revisar', 'itens para revisar'), href: '#/s/financeiro?aba=revisao' },
    a.contratos_vencendo && { texto: plural(a.contratos_vencendo, 'contrato vencendo', 'contratos vencendo'), href: '#/s/administrativo?aba=contratos' },
    administrativo.pendencias.includes(pendFila) && pendFila,
  ].filter(Boolean);
  // No celular cada cartão mostra só a primeira pendência; as comuns que ficam escondidas lá voltam à faixa (só no celular).
  const setores = { administrativo, financeiro, juridico, manutencoes, obras };
  const primeira = new Set(), demais = new Set();
  for (const c of Object.values(setores)) (c.pendencias ?? []).filter(Boolean).forEach((p, k) => (k ? demais : primeira).add(p.href));
  const itens = todos.filter((x) => x.tom === 'verm' || !primeira.has(x.href))
    .map((x) => (x.tom !== 'verm' && demais.has(x.href) ? { ...x, soEstreito: true } : x));
  return { setores, atencao: itens, atencaoNosCartoes: todos.length - itens.filter((x) => !x.soEstreito).length, obraAtiva: ativa ?? null };
}

