// Assistente de voz (ou digitado): registra chamado, ocorrência e ideia com as MESMAS permissões do perfil.
// Tudo é gravado pelo cliente da pessoa logada (RLS do banco); nada é salvo sem a revisão final.
import { icone } from './icones.js';
import { dados, rpc, sb } from './api.js';
import { ehSindico, papel } from './estado.js';
import { ir } from './rotas.js';
import { h, modal, toast } from './ui.js';
import { CATEGORIA } from './setores/juridico.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

function fluxosDoPerfil() {
  const f = [['chamado', 'Abrir chamado']];
  if (ehSindico()) f.push(['ocorrencia', 'Registrar ocorrência'], ['ideia', 'Guardar ideia'], ['navegar', 'Ir para um setor']);
  else f.push(['navegar', papel() === 'zeladora' ? 'Meus serviços ou preventivas' : 'Meus chamados']);
  return f;
}

// "bloco 2 apartamento 304", "bl 2 ap 304", "2-304"
export function lerUnidade(t) {
  const s = String(t).toLowerCase();
  const m = /bloco\s*(\d)\D{0,20}?(?:apartamento|apto|ap\.?)\s*([0-9a-z]{1,6})/.exec(s) || /\bbl\.?\s*(\d)\D{0,10}?ap\.?\s*([0-9a-z]{1,6})/.exec(s) || /\b([1-4])\s*[-/ ]\s*(\d{2,4}[a-z]?)\b/.exec(s);
  if (!m) return null;
  const bloco = Number(m[1]);
  return bloco >= 1 && bloco <= 4 ? { bloco, apto: m[2].toUpperCase() } : null;
}
const simNao = (t) => (/\b(sim|urgente|é sim|isso)\b/i.test(t) ? true : /\b(não|nao|normal|negativo)\b/i.test(t) ? false : null);
function categoriaDe(t) {
  const s = t.toLowerCase();
  if (/barulh|som|festa|grit/.test(s)) return 'barulho';
  if (/cachorr|gat|animal|pet|lati/.test(s)) return 'animais';
  if (/vaga|estacion|carro|garag/.test(s)) return 'estacionamento';
  if (/condut|briga|desrespeit|ofens|lixo/.test(s)) return 'conduta';
  return 'outros';
}
const SETORES_VOZ = { administrativo: '/s/administrativo', financeiro: '/s/financeiro', 'prestação': '/s/financeiro', juridico: '/s/juridico', 'jurídico': '/s/juridico', manuten: '/s/manutencoes', obra: '/s/obras', ideia: '/s/obras?aba=ideias', central: '/', fechamento: '/fechamento', gasto: '/gastos', enviar: '/enviar' };

export function abrirAssistente() {
  let fluxo = null, passo = 0, d = {};
  let reconhecimento = null;
  const msgs = h('div', { class: 'voz-msgs', 'aria-live': 'polite', 'data-teste': 'voz-msgs' });
  const opcoes = h('div', { class: 'voz-opcoes' });
  const caixa = h('input', { type: 'text', placeholder: 'Fale ou digite…', 'aria-label': 'Resposta', 'data-teste': 'voz-texto' });
  const mic = h('button', { class: 'icone-btn', type: 'button', 'aria-label': 'Falar', hidden: !SR, onclick: () => (reconhecimento ? parar() : ouvir()) }, icone('microfone', { tamanho: 22 }));
  const enviar = h('button', { class: 'btn primario', type: 'submit', 'data-teste': 'voz-enviar' }, 'Enviar');
  const form = h('form', { class: 'voz-entrada', onsubmit: (e) => { e.preventDefault(); const t = caixa.value.trim(); if (t) { caixa.value = ''; responder(t); } } }, mic, caixa, enviar);

  const diz = (quem, texto) => { msgs.append(h('div', { class: `voz-msg ${quem}` }, texto)); msgs.scrollTop = msgs.scrollHeight; };
  const botoes = (lista) => { opcoes.replaceChildren(...lista.map(([v, t]) => h('button', { class: 'btn pequeno', type: 'button', 'data-teste': `voz-op-${v}`, onclick: () => responder(v, t) }, t))); };

  function ouvir() {
    reconhecimento = new SR();
    reconhecimento.lang = 'pt-BR'; reconhecimento.interimResults = false; reconhecimento.continuous = false;
    reconhecimento.onresult = (e) => { const t = e.results[0][0].transcript; parar(); responder(t); };
    reconhecimento.onerror = () => { parar(); toast('Não entendi pelo microfone. Pode digitar.'); };
    reconhecimento.onend = () => parar();
    reconhecimento.start(); mic.classList.add('ouvindo'); mic.replaceChildren(icone('parar', { tamanho: 22 })); mic.setAttribute('aria-label', 'Parar de ouvir');
  }
  function parar() { try { reconhecimento?.stop(); } catch { /* já parado */ } reconhecimento = null; mic.classList.remove('ouvindo'); mic.replaceChildren(icone('microfone', { tamanho: 22 })); mic.setAttribute('aria-label', 'Falar'); }

  function inicio() {
    fluxo = null; passo = 0; d = {};
    diz('ia', 'O que você quer registrar?');
    botoes(fluxosDoPerfil());
  }

  const PERGUNTAS = {
    chamado: [
      () => 'Onde é? Diga “área comum” e o local, ou “bloco 2 apartamento 304”.',
      () => 'Descreva o problema.',
      () => { botoes([['sim', 'Sim, urgente'], ['não', 'Não']]); return 'É urgente?'; },
    ],
    ocorrencia: [
      () => 'Qual a unidade? Ex.: “bloco 3 apartamento 101”.',
      () => { botoes(Object.entries(CATEGORIA)); return 'Qual o tipo? Barulho, animais, estacionamento, conduta ou outros.'; },
      () => 'Descreva o fato.',
    ],
    ideia: [() => 'Qual é a ideia?'],
    navegar: [() => { botoes(ehSindico() ? [['administrativo', 'Administrativo'], ['financeiro', 'Financeiro'], ['juridico', 'Jurídico'], ['manuten', 'Manutenções'], ['obra', 'Obras'], ['gasto', 'Gastos do mês']] : [['manuten', 'Manutenções']]); return 'Para onde?'; }],
  };

  async function responder(texto, rotulo) {
    opcoes.replaceChildren();
    diz('eu', rotulo ?? texto);
    if (!fluxo) {
      const escolha = fluxosDoPerfil().find(([v, t]) => v === texto || t.toLowerCase().includes(texto.toLowerCase()) || texto.toLowerCase().includes(v));
      if (!escolha) { diz('ia', ehSindico() ? 'Posso abrir chamado, registrar ocorrência, guardar ideia ou levar você a um setor.' : 'Posso abrir um chamado para você.'); botoes(fluxosDoPerfil()); return; }
      fluxo = escolha[0]; passo = 0;
      diz('ia', PERGUNTAS[fluxo][0]());
      return;
    }
    if (fluxo === 'revisao') {
      if (texto === 'salvar') await salvar(); else if (texto === 'cancelar') { diz('ia', 'Cancelado. Nada foi salvo.'); inicio(); }
      return;
    }
    if (fluxo === 'chamado') {
      if (passo === 0) { const u = lerUnidade(texto); if (u) Object.assign(d, { local_tipo: 'apartamento', ...u }); else Object.assign(d, { local_tipo: 'area_comum', area: texto.replace(/^área comum[,:\s-]*/i, '') || 'Área comum' }); }
      if (passo === 1) d.descricao = texto;
      if (passo === 2) { const s = simNao(texto); if (s === null) { diz('ia', 'Responda sim ou não.'); botoes([['sim', 'Sim'], ['não', 'Não']]); return; } d.prioridade = s ? 'urgente' : 'normal'; }
    } else if (fluxo === 'ocorrencia') {
      if (passo === 0) { const u = lerUnidade(texto); if (!u) { diz('ia', 'Não entendi a unidade. Diga bloco (1 a 4) e apartamento.'); return; } Object.assign(d, u); }
      if (passo === 1) d.categoria = CATEGORIA[texto] ? texto : categoriaDe(texto);
      if (passo === 2) d.descricao = texto;
    } else if (fluxo === 'ideia') {
      d.texto = texto;
    } else if (fluxo === 'navegar') {
      const alvo = Object.entries(SETORES_VOZ).find(([k]) => texto.toLowerCase().includes(k));
      const destino = alvo?.[1];
      const permitido = ehSindico() || destino?.startsWith('/s/manutencoes') || destino === '/';
      if (!destino || !permitido) { diz('ia', 'Esse setor não faz parte do seu perfil.'); inicio(); return; }
      fechar(); ir(destino.split('?')[0], Object.fromEntries(new URLSearchParams(destino.split('?')[1] ?? ''))); return;
    }
    passo += 1;
    if (passo < PERGUNTAS[fluxo].length) { diz('ia', PERGUNTAS[fluxo][passo]()); return; }
    revisar();
  }

  function revisar() {
    const resumo = {
      chamado: () => `Chamado: ${d.local_tipo === 'apartamento' ? `bloco ${d.bloco}, apto ${d.apto}` : d.area} · ${d.prioridade === 'urgente' ? 'URGENTE' : 'normal'} · “${d.descricao}”`,
      ocorrencia: () => `Ocorrência: bloco ${d.bloco}, apto ${d.apto} · ${CATEGORIA[d.categoria]} · “${d.descricao}”`,
      ideia: () => `Ideia: “${d.texto}”`,
    }[fluxo]();
    d.fluxo = fluxo; fluxo = 'revisao';
    diz('ia', `Confira: ${resumo}`);
    botoes([['salvar', 'Salvar'], ['cancelar', 'Cancelar']]);
  }

  async function salvar() {
    try {
      if (d.fluxo === 'chamado') {
        const c = dados(await sb.from('m360_chamados').insert({ local_tipo: d.local_tipo, bloco: d.bloco ?? null, apto: d.apto ?? null, area: d.area ?? null, descricao: d.descricao, prioridade: d.prioridade }).select('id, numero').single());
        const volta = dados(await sb.from('m360_chamados').select('id').eq('id', c.id).maybeSingle());
        if (!volta) throw new Error('não confirmado no servidor');
        diz('ia', `Chamado nº ${c.numero} registrado e conferido.`);
        opcoes.replaceChildren(h('a', { class: 'btn pequeno', href: `#/chamado/${c.id}`, onclick: () => fechar() }, icone('camera', { tamanho: 18 }), 'Abrir o chamado e adicionar foto'));
        fluxo = null; d = {};
        return;
      }
      if (d.fluxo === 'ocorrencia') {
        const agora = new Date().toISOString();
        const dups = await rpc('m360_possiveis_duplicatas', { p_bloco: d.bloco, p_apto: d.apto, p_categoria: d.categoria, p_data_fato: agora });
        const o = dados(await sb.from('m360_ocorrencias').insert({ bloco: d.bloco, apto: d.apto, categoria: d.categoria, descricao: d.descricao, data_fato: agora }).select('id, numero').single());
        diz('ia', `Ocorrência nº ${o.numero} registrada.${dups.length ? ` Atenção: há registro parecido (nº ${dups[0].numero}) nas últimas horas — confira se é o mesmo fato.` : ''}`);
        opcoes.replaceChildren(h('a', { class: 'btn pequeno', href: `#/ocorrencia/${o.id}`, onclick: () => fechar() }, 'Abrir ocorrência'));
        fluxo = null; d = {};
        return;
      }
      if (d.fluxo === 'ideia') {
        const i = dados(await sb.from('m360_ideias').insert({ texto: d.texto, categoria: 'melhorias' }).select('id').single());
        const volta = dados(await sb.from('m360_ideias').select('id').eq('id', i.id).maybeSingle());
        if (!volta) throw new Error('não confirmada no servidor');
        diz('ia', 'Ideia guardada em Obras, na aba Ideias.');
        fluxo = null; d = {};
        setTimeout(inicio, 600);
      }
    } catch (e) {
      diz('ia', `Não foi salvo: ${e.message}`);
      fluxo = 'revisao';
      botoes([['salvar', 'Tentar de novo'], ['cancelar', 'Cancelar']]);
    }
  }

  const { fechar } = modal(() => [h('h2', {}, 'Assistente'), h('p', { class: 'texto2' }, SR ? 'Toque no microfone e fale, ou digite.' : 'Este navegador não tem reconhecimento de voz: digite as respostas.'), msgs, opcoes, form],
    { rotulo: 'Assistente', aoFechar: () => parar() });
  inicio();
}
