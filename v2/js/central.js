// Central 360° do síndico (o condomínio em 360° e os 5 setores com o número decisivo de cada um) e início da equipe (portaria e zeladoria:
// abrir chamado com foto e os próprios chamados à vista).
import { dados, rpc, sb } from './api.js';
import { assuntoChamado, localChamado, reservarFoto, ROTULO_STATUS } from './chamados.js';
import { anteciparSetor, CURTOS, NOMES, ORDEM, palcoCentral, palcoEquipe } from './central360.js';
import { esquecerResumos, resumosRecentes } from './resumos.js';
import { estado } from './estado.js';
import { icone } from './icones.js';
import { ir } from './rotas.js';
import { h, quandoCurto } from './ui.js';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;


// ---------------------------------------------------------------------------------------
export async function telaCentral() {
  esquecerResumos(); // a Central sempre consulta de novo (o cache serve às chegadas dos setores)
  const { setores, atencao: itens, atencaoNosCartoes } = await resumosRecentes();
  // A faixa dá precedência ao urgente ou atrasado (os itens já vêm nessa ordem); o comum que já tem atalho no cartão do
  // setor não se repete aqui. Até quatro de cada vez, contados por largura: no computador as pendências "só do celular"
  // já aparecem nos cartões e não entram na conta; no celular entram todas. O "+N" de cada largura é um botão que abre o
  // resto ali mesmo: nenhuma pendência some dos dois lugares (cartão e faixa).
  const LIMITE = 4;
  const largos = itens.filter((x) => !x.soEstreito);
  const noLargo = new Set(largos.slice(0, LIMITE)), noEstreito = new Set(itens.slice(0, LIMITE));
  const nada = h('span', { class: 'nada' }, atencaoNosCartoes ? 'Nada urgente agora. As outras pendências estão nos cartões.' : 'Nada pendente agora.');
  const abrir = (largura) => {
    atencao.classList.add('aberta');
    atencao.querySelectorAll('.mais').forEach((b) => b.setAttribute('aria-expanded', 'true'));
    atencao.querySelector(largura === 'largo' ? 'a.resto-largo' : 'a.resto-estreito')?.focus();
  };
  const mais = (n, largura) => (n > 0 ? h('button', { type: 'button', class: `mais ${largura === 'largo' ? 'so-largo' : 'so-estreito'}`, 'data-teste': `atencao-mais-${largura}`,
    'aria-expanded': 'false', 'aria-label': `Mostrar mais ${n === 1 ? '1 pendência' : `${n} pendências`}`, onclick: () => abrir(largura) }, `+${n}`) : null);
  const atencao = h('div', { class: 'atencao', 'data-teste': 'atencao', role: 'region', 'aria-label': 'Pede atenção' },
    itens.length ? [h('span', {}, 'Pede atenção'),
      itens.map((x) => h('a', { class: [x.tom, x.soEstreito ? 'so-estreito' : !noLargo.has(x) && 'resto-largo', !noEstreito.has(x) && 'resto-estreito'].filter(Boolean).join(' '), href: x.href }, x.texto)),
      mais(largos.length - noLargo.size, 'largo'), mais(itens.length - noEstreito.size, 'estreito'),
      itens.every((x) => x.soEstreito) ? h('span', { class: 'nada so-largo' }, nada.textContent) : null]
      : nada);
  const lista = h('ol', { class: 'setores-lista' }, ORDEM.map((s, i) => linhaSetor(setores[s], i)));
  const lugar = palcoCentral({ aoFimExplorar: () => raiz.classList.add('operacoes') });
  lugar.append(h('div', { class: 'central-titulo' }, h('h1', {}, 'Central 360°'), h('p', { class: 'sobre' }, 'Spazio Montero', h('span', { class: 'so-largo' }, ' · 4 blocos · 256 unidades')),
    h('p', { class: 'operacoes-rotulo' }, 'Central de operações · entre os blocos 3 e 4')));
  const raiz = h('section', { class: 'central central360' },
    lugar,
    h('nav', { class: 'setores-360', 'aria-label': 'Setores' }, lista),
    atencao);
  return raiz;
}

// Uma linha por setor: nome, número decisivo, o que ele significa e UMA informação de decisão (valor inteiro, nunca
// cortado) legíveis desde o primeiro quadro; um toque abre o setor. O que pede atenção fica sob o nome (cada pendência
// leva direto ao registro).
function linhaSetor(c, i) {
  // valor em reais: se não couber, quebra só entre "R$" e o número (o número em si não tem onde quebrar)
  const dinheiro = typeof c.principal === 'string' && /^R\$\s/.test(c.principal);
  const principal = c.principal instanceof Node ? c.principal : h('strong', { class: `dado-principal ${c.texto ? 'texto' : ''} ${c.tom ?? ''} ${dinheiro ? 'dinheiro' : ''}` },
    dinheiro ? c.principal.replace(/^R\$\s/, 'R$ ') : c.principal);
  const pend = (c.pendencias ?? []).filter(Boolean);
  return h('li', { class: `setor-linha ${pend.length ? 'com-pendencia' : ''}`, 'data-setor': c.setor, 'data-teste': `cartao-${c.setor}` },
    h('a', { class: 'setor-link', href: `#/s/${c.setor}`, 'data-teste': `entrar-${c.setor}`, 'aria-describedby': `r-${c.setor}`,
      onpointerenter: () => anteciparSetor(c.setor), onpointerdown: () => anteciparSetor(c.setor), onfocus: () => anteciparSetor(c.setor) },
      h('span', { class: 'setor-ordem', 'aria-hidden': 'true' }, String(i + 1)),
      // no celular, o nome curto (o nome inteiro tomava três linhas e empurrava o último setor para baixo da barra)
      h('span', { class: 'setor-nome' }, NOMES[c.setor] === CURTOS[c.setor] ? NOMES[c.setor]
        : [h('span', { class: 'so-largo' }, NOMES[c.setor]), h('span', { class: 'so-estreito' }, CURTOS[c.setor])]),
      // ordem de leitura: número, o que ele significa, detalhe (a grade da linha desenha o detalhe ao lado do número)
      h('span', { class: 'setor-dado' }, h('span', { class: 'setor-numero' }, principal),
        c.rotulo ? h('span', { class: `setor-rotulo ${c.rotuloInteiro ? 'inteiro' : ''}`, id: `r-${c.setor}` }, c.rotulo) : null,
        c.decisao ? h('span', { class: 'setor-decisao', 'data-teste': `decisao-${c.setor}` }, c.decisao) : null,
        c.extra ? h('span', { class: 'setor-extra' }, c.extra) : null),
      icone('avancar', { tamanho: 18, classe: 'seta' })),
    // pendência com forma curta (celular estreito): o texto inteiro continua no nome acessível
    pend.length ? h('div', { class: 'setor-pendencias' }, pend.map((p) => h('a', { class: `pendencia ${p.tom ?? ''}`, href: p.href, 'data-teste': p.teste, 'aria-label': p.curto ? p.texto : null },
      p.curto ? [h('span', { class: 'pend-longo' }, p.texto), h('span', { class: 'pend-curto', 'aria-hidden': 'true' }, p.curto)] : p.texto))) : null);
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
  // mesma identidade de entrada do síndico: o condomínio em 360° (giro), sem setores nem Explorar
  return h('section', { class: 'portaria equipe360', 'data-teste': 'inicio-equipe' },
    h('div', { class: 'portaria-topo' },
      h('div', { class: 'palco-equipe' }, palcoEquipe(),
        h('header', { class: 'portaria-cab central-titulo' },
          h('div', {}, h('h1', {}, zeladora ? 'Zeladoria' : 'Portaria'), h('p', { class: 'sobre' }, `${estado.perfil.nome} · Spazio Montero`)))),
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
