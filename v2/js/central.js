// Central do síndico (5 setores, o número decisivo de cada um à frente) e início da equipe (portaria e zeladoria:
// abrir chamado com foto e os próprios chamados à vista).
import { dados, rpc, sb } from './api.js';
import { arte, maquete } from './arte.js';
import { assuntoChamado, localChamado, reservarFoto, ROTULO_STATUS } from './chamados.js';
import { estado } from './estado.js';
import { icone } from './icones.js';
import { ir } from './rotas.js';
import { brl, dataBR, h, hojeISO, quandoCurto } from './ui.js';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const diasEntre = (de, ate) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);
// Consultas extras da Central: se uma falhar, o cartão diz "indisponível" em vez de mostrar zero.
const tentar = (consulta) => consulta.then(dados);
const valor = (r) => (r.status === 'fulfilled' ? r.value : undefined);

function indisponivel(texto = 'Detalhe indisponível agora') {
  return h('span', { class: 'indisponivel' }, icone('alerta', { tamanho: 16 }), texto);
}

// Cartão de setor: nome, número decisivo, linhas de apoio, pendência (link próprio) e "Entrar" (o cartão inteiro é o link).
function cartao(setor, nome, { principal, rotulo, tom, texto, extra, linhas = [], pendencias = [] }) {
  const peca = arte(`peca-${setor}`, { largura: 440, altura: 330, classe: 'peca' });
  peca.style.viewTransitionName = `peca-${setor}`;
  return h('article', { class: 'cartao', 'data-setor': setor, 'data-teste': `cartao-${setor}` },
    h('div', { class: 'cartao-topo' },
      h('h2', { id: `t-${setor}` }, nome),
      h('div', { class: 'dado' },
        principal instanceof Node ? principal : h('strong', { class: `dado-principal ${texto ? 'texto' : ''} ${tom ?? ''}` }, principal),
        rotulo ? h('span', { class: 'dado-rotulo' }, rotulo) : null,
        extra ?? null)),
    linhas.filter(Boolean).length ? h('ul', { class: 'cartao-linhas' }, linhas.filter(Boolean).map((l) => h('li', {}, l))) : null,
    h('div', { class: 'cartao-rodape' },
      pendencias.filter(Boolean).map((p) => h('a', { class: `pendencia ${p.tom ?? ''}`, href: p.href, 'data-teste': p.teste }, p.texto)),
      h('a', { class: 'cartao-link', href: `#/s/${setor}`, 'data-teste': `entrar-${setor}`, 'aria-describedby': `t-${setor}` }, 'Entrar', icone('avancar', { tamanho: 18 }))),
    peca);
}

// ---------------------------------------------------------------------------------------
export async function telaCentral() {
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

  // ---- Financeiro: o valor pago à frente; conferido e nota pendente logo abaixo.
  const pag = valor(pagR);
  const somar = (sit) => pag?.filter((p) => sit.includes(p.situacao)).reduce((t, p) => t + Number(p.valor_centavos), 0) ?? 0;
  const financeiro = cartao('financeiro', 'Financeiro', f.periodo_rotulo ? {
    principal: brl(f.total_pago_centavos), rotulo: `pago no caixa · ${f.periodo_rotulo}`,
    linhas: pag === undefined ? [indisponivel()] : f.total_pago_centavos > 0
      ? [h('span', {}, 'Conferido ', h('b', {}, brl(somar(['conferido'])))), h('span', {}, 'Com nota pendente ', h('b', {}, brl(somar(['nota_pendente', 'nota_parcial']))))]
      : [h('span', {}, 'Nenhum pagamento lançado neste caixa.')],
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
  if (contrato && contrato.alerta !== 'em_dia') {
    const d = diasEntre(hoje, contrato.vencimento);
    const qual = `${contrato.objeto} · ${contrato.fornecedor_nome} · ${dataBR(contrato.vencimento)}`;
    adm = d < 0 ? { principal: `há ${plural(-d, 'dia', 'dias')}`, tom: 'verm', rotulo: `venceu o contrato: ${qual}` }
      : d === 0 ? { principal: 'hoje', tom: 'verm', rotulo: `vence o contrato: ${qual}` }
      : { principal: plural(d, 'dia', 'dias'), rotulo: `até vencer o contrato: ${qual}` };
  } else if (fila) {
    adm = { principal: String(fila), rotulo: fila === 1 ? 'documento na fila para classificar' : 'documentos na fila para classificar' };
  } else if (contrato) {
    adm = { principal: dataBR(contrato.vencimento), rotulo: `próximo vencimento · ${contrato.objeto} · ${contrato.fornecedor_nome}` };
  } else if (contratoR.status === 'rejected') {
    adm = { principal: indisponivel('Vencimentos indisponíveis agora') };
  } else {
    adm = { principal: 'Nenhum contrato vigente', texto: true, rotulo: 'Arquivo de documentos, contratos e fornecedores.' };
  }
  const administrativo = cartao('administrativo', 'Administrativo', { ...adm,
    pendencias: [pendContratos, adm.principal === String(fila) ? null : pendFila] });

  // ---- Manutenções: um chamado urgente, ou a próxima preventiva.
  const urgente = valor(urgenteR)?.[0];
  const linhaPreventiva = prox ? h('span', {}, 'Próxima preventiva ', h('b', {}, dataBR(prox.data)), ` · ${prox.titulo}`) : null;
  let man;
  if (urgente) {
    man = { principal: assuntoChamado(urgente.descricao), texto: true, rotulo: `${localChamado(urgente)} · ${ROTULO_STATUS[urgente.status]}`,
      linhas: [h('span', {}, h('b', {}, plural(m.abertos, 'chamado aberto', 'chamados abertos'))), linhaPreventiva] };
  } else if (m.urgentes) {
    man = { principal: String(m.urgentes), tom: 'verm', rotulo: m.urgentes === 1 ? 'chamado urgente' : 'chamados urgentes', linhas: [linhaPreventiva] };
  } else if (prox) {
    man = { principal: preventivaAtrasada ? `atrasada desde ${dataBR(prox.data)}` : dataBR(prox.data), tom: preventivaAtrasada ? 'verm' : null,
      rotulo: `próxima preventiva · ${prox.titulo}${prox.equipamento ? ` · ${prox.equipamento}` : ''}`,
      linhas: [m.abertos ? h('span', {}, h('b', {}, plural(m.abertos, 'chamado aberto', 'chamados abertos'))) : h('span', {}, 'Nenhum chamado aberto.')] };
  } else {
    man = { principal: m.abertos ? String(m.abertos) : 'Nenhum chamado aberto', texto: !m.abertos, rotulo: m.abertos ? 'chamados abertos' : 'Nenhuma preventiva agendada.' };
  }
  const manutencoes = cartao('manutencoes', 'Manutenções', { ...man,
    pendencias: [m.urgentes ? { texto: plural(m.urgentes, 'urgente', 'urgentes'), href: urgente ? `#/chamado/${urgente.id}` : '#/s/manutencoes?aba=chamados', tom: 'verm' } : null] });

  // ---- Jurídico: as ocorrências em aberto, por bloco.
  const ocorr = valor(ocorrR);
  const porBloco = ocorr ? Object.entries(ocorr.reduce((acc, x) => ({ ...acc, [x.bloco]: (acc[x.bloco] ?? 0) + 1 }), {})).sort(([x], [y]) => x - y) : null;
  const juridico = cartao('juridico', 'Jurídico', j.ocorrencias_abertas ? {
    principal: String(j.ocorrencias_abertas), rotulo: j.ocorrencias_abertas === 1 ? 'ocorrência em aberto' : 'ocorrências em aberto',
    extra: porBloco ? h('div', { class: 'blocos-juridico' }, porBloco.map(([b, n]) => h('span', {}, `Bloco ${b} · `, h('b', {}, String(n))))) : indisponivel('Divisão por bloco indisponível agora'),
    pendencias: [j.notificacoes_acompanhar ? { texto: plural(j.notificacoes_acompanhar, 'notificação a acompanhar', 'notificações a acompanhar'), href: '#/s/juridico?aba=notificacoes' } : null],
  } : { principal: 'Nenhuma ocorrência em aberto', texto: true, rotulo: 'Histórico por bloco e unidade.',
    pendencias: [j.notificacoes_acompanhar ? { texto: plural(j.notificacoes_acompanhar, 'notificação a acompanhar', 'notificações a acompanhar'), href: '#/s/juridico?aba=notificacoes' } : null] });

  // ---- Obras: o avanço financeiro de uma obra ativa (a que pede atenção primeiro).
  const ativa = obrasAcima[0] ?? [...o.lista].sort((x, y) => (y.pago_centavos / (y.aprovado_centavos || 1)) - (x.pago_centavos / (x.aprovado_centavos || 1)))[0];
  let obras;
  if (ativa) {
    const pct = ativa.aprovado_centavos ? Math.round((100 * ativa.pago_centavos) / ativa.aprovado_centavos) : null;
    const outras = o.lista.length - 1;
    obras = cartao('obras', 'Obras', {
      principal: pct === null ? brl(ativa.pago_centavos) : `${pct}%`, tom: ativa.saldo_centavos < 0 ? 'verm' : null,
      rotulo: `${pct === null ? 'pago' : 'do aprovado já pago'} · ${ativa.titulo}`,
      extra: pct === null ? null : h('div', { class: `barra-obra ${ativa.saldo_centavos < 0 ? 'verm' : ''}`, role: 'img', 'aria-label': `${pct}% do aprovado pago` }, h('span', { style: { width: `${Math.min(pct, 100)}%` } })),
      linhas: [h('span', {}, h('b', {}, brl(ativa.pago_centavos)), ` pagos de ${brl(ativa.aprovado_centavos)} aprovados`),
        outras > 0 ? h('a', { href: '#/s/obras', class: 'texto2', style: { position: 'relative', zIndex: 1 } }, `+ ${plural(outras, 'outra obra em andamento', 'outras obras em andamento')}`) : null],
      pendencias: [ativa.saldo_centavos < 0 ? { texto: `excedeu ${brl(-ativa.saldo_centavos)}`, href: `#/obra/${ativa.id}`, tom: 'verm' } : null],
    });
  } else {
    obras = cartao('obras', 'Obras', { principal: 'Nenhuma obra em andamento', texto: true, rotulo: 'Obras aprovadas, pagamentos e ideias.' });
  }

  // ---- O que pede atenção (o mais grave primeiro), em uma linha.
  const itens = [
    m.urgentes && { texto: plural(m.urgentes, 'chamado urgente', 'chamados urgentes'), href: urgente ? `#/chamado/${urgente.id}` : '#/s/manutencoes?aba=chamados', tom: 'verm' },
    preventivaAtrasada && { texto: 'preventiva atrasada', href: '#/s/manutencoes?aba=preventivas', tom: 'verm' },
    a.contratos_vencidos && { texto: plural(a.contratos_vencidos, 'contrato vencido', 'contratos vencidos'), href: '#/s/administrativo?aba=contratos', tom: 'verm' },
    obrasAcima.length && { texto: plural(obrasAcima.length, 'obra acima do aprovado', 'obras acima do aprovado'), href: obrasAcima.length === 1 ? `#/obra/${obrasAcima[0].id}` : '#/s/obras', tom: 'verm' },
    f.notas_pendentes && { texto: plural(f.notas_pendentes, 'nota pendente', 'notas pendentes'), href: '#/s/financeiro?aba=pendencias' },
    f.revisoes_abertas && { texto: plural(f.revisoes_abertas, 'item para revisar', 'itens para revisar'), href: '#/s/financeiro?aba=revisao' },
    a.contratos_vencendo && { texto: plural(a.contratos_vencendo, 'contrato vencendo', 'contratos vencendo'), href: '#/s/administrativo?aba=contratos' },
  ].filter(Boolean);
  const mostrar = itens.slice(0, 4);
  const atencao = h('div', { class: 'atencao', 'data-teste': 'atencao', role: 'region', 'aria-label': 'Pede atenção' },
    itens.length ? [h('span', {}, 'Pede atenção'), mostrar.map((x) => h('a', { class: x.tom ?? '', href: x.href }, x.texto)),
      itens.length > mostrar.length ? h('span', { class: 'texto2' }, `+${itens.length - mostrar.length}`) : null]
      : h('span', { class: 'nada' }, 'Nada pendente agora.'));

  const abertura = !sessionStorage.getItem('m360.abertura');
  sessionStorage.setItem('m360.abertura', '1');
  return h('section', { class: 'central' },
    h('div', { class: 'heroi' },
      maquete({ abertura }),
      h('div', { class: 'heroi-sobre' },
        h('div', { class: 'heroi-texto' }, h('h1', {}, 'Central'), h('p', { class: 'sobre' }, 'Spazio Montero', h('span', { class: 'so-largo' }, ' · 4 blocos · 256 unidades'))),
        atencao)),
    h('div', { class: 'cartoes' }, financeiro, administrativo, manutencoes, juridico, obras));
}

// ---------------------------------------------------------------------------------------
// Início da equipe. A Portaria tem duas rotinas: registrar um problema com foto e acompanhar o que já registrou.
function itemChamado(c) {
  const fechado = ['concluido', 'cancelado'].includes(c.status);
  return h('li', {}, h('a', { class: `chamado-item ${fechado ? 'fechado' : ''}`, href: `#/chamado/${c.id}`, 'data-teste': 'meu-chamado' },
    h('span', { class: 'assunto' }, c.prioridade === 'urgente' && !fechado ? h('span', { class: 'urgente' }, 'Urgente · ') : null, assuntoChamado(c.descricao)),
    h('span', { class: 'meta' }, h('span', { class: 'local' }, localChamado(c)), h('span', { class: 'sep' }, ' · '), h('span', { class: 'quando' }, quandoCurto(c.atualizado_em))),
    h('span', { class: `situacao ${c.status}` }, c.status === 'concluido' ? icone('ok', { tamanho: 16 }) : null, ROTULO_STATUS[c.status]),
    icone('avancar', { tamanho: 18, classe: 'seta' })));
}

function botaoAbrirChamado() {
  // Vai direto à câmera ou à fototeca (o iPhone oferece as duas); a foto escolhida segue para o formulário.
  const entradaFoto = h('input', { type: 'file', accept: 'image/*', class: 'oculto', 'data-teste': 'foto-portaria', 'aria-hidden': 'true', tabindex: '-1',
    onchange: (e) => { const f = e.target.files?.[0]; if (f) { reservarFoto(f); ir('/chamado/novo', { foto: '1' }); } } });
  return h('div', { class: 'acao-principal' },
    h('button', { class: 'btn primario grande largo abrir-chamado', type: 'button', 'data-teste': 'abrir-chamado', onclick: () => entradaFoto.click() },
      icone('camera', { tamanho: 22 }), 'Abrir chamado'),
    entradaFoto,
    h('a', { class: 'sem-foto', href: '#/chamado/novo' }, 'Abrir sem foto'));
}

export async function telaEquipe() {
  const papelAtual = estado.perfil.papel;
  const zeladora = papelAtual === 'zeladora';
  const [lista, resumo] = await Promise.all([
    sb.from('m360_chamados').select('id, descricao, local_tipo, bloco, apto, area, status, prioridade, atualizado_em', { count: 'exact' })
      .order('atualizado_em', { ascending: false }).limit(15),
    zeladora ? rpc('m360_resumo_operacional') : null,
  ]);
  const chamados = dados(lista);
  const total = lista.count ?? chamados.length;
  const vinheta = papelAtual === 'portaria' ? arte('portao', { largura: 520, altura: 200, classe: 'portao', prioridade: true }) : null;
  return h('section', { class: 'portaria', 'data-teste': 'inicio-equipe' },
    h('div', { class: 'portaria-topo' },
      h('header', { class: 'portaria-cab' },
        h('div', {}, h('h1', {}, zeladora ? 'Zeladoria' : 'Portaria'), h('p', { class: 'sobre' }, estado.perfil.nome)),
        vinheta),
      botaoAbrirChamado()),
    zeladora && resumo ? h('div', { class: 'secao-cab' }, h('h2', {}, 'Preventivas'),
      h('a', { href: '#/s/manutencoes?aba=preventivas' }, resumo.preventivas_7_dias ? `${plural(resumo.preventivas_7_dias, 'vence', 'vencem')} em 7 dias` : 'Ver calendário')) : null,
    h('div', { class: 'secao-cab' }, h('h2', { id: 'meus-chamados' }, zeladora ? 'Meus serviços' : 'Meus chamados'),
      total ? h('a', { href: '#/s/manutencoes?aba=chamados', 'data-teste': 'historico-chamados' }, total > chamados.length ? `Histórico completo (${total})` : 'Histórico completo') : null),
    chamados.length
      ? h('div', { role: 'region', 'aria-labelledby': 'meus-chamados' },
          h('div', { class: 'lista-cab', 'aria-hidden': 'true' }, h('span', {}, 'Assunto'), h('span', {}, 'Local'), h('span', {}, 'Situação'), h('span', {}, 'Atualizado'), h('span', {})),
          h('ul', { class: 'lista-chamados', 'data-teste': 'meus-chamados' }, chamados.map(itemChamado)))
      : h('p', { class: 'vazio-frase', 'data-teste': 'sem-chamados' }, zeladora ? 'Nenhum serviço com você agora.' : 'Você ainda não abriu nenhum chamado.'));
}
