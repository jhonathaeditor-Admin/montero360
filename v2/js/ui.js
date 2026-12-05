// Utilidades de interface: criação de elementos, avisos, diálogos e formatação brasileira.
import { mensagemErro } from './api.js';

// h('div', { class: 'x', onclick }, filhos...) — cria elementos sem innerHTML (texto sempre escapado).
export function h(tag, attrs = {}, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  anexar(el, filhos);
  return el;
}
function anexar(el, filhos) {
  for (const f of filhos.flat(Infinity)) {
    if (f === null || f === undefined || f === false) continue;
    el.append(f instanceof Node ? f : document.createTextNode(String(f)));
  }
}
export function limpar(el, ...filhos) { el.replaceChildren(); anexar(el, filhos); return el; }

// ---------- Formatação ----------
const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export function brl(centavos) {
  if (centavos === null || centavos === undefined || centavos === '') return '—';
  return fmtBRL.format(Number(centavos) / 100).replace(/ /g, ' ');
}
// "1.234,56" | "1234,5" | "1234" → 123456 (centavos exatos, sem ponto flutuante)
export function lerCentavos(texto) {
  if (texto === null || texto === undefined) return null;
  let t = String(texto).trim().replace(/[R$\s]/g, '');
  if (!t) return null;
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$|^\d+(\.\d{1,2})?$/.test(t)) return NaN;
  let inteiro, frac = '';
  if (t.includes(',')) { [inteiro, frac] = t.split(','); inteiro = inteiro.replace(/\./g, ''); }
  else if (/^\d+\.\d{1,2}$/.test(t)) { [inteiro, frac] = t.split('.'); }
  else inteiro = t.replace(/\./g, '');
  return Number(inteiro) * 100 + Number((frac + '00').slice(0, 2));
}
export function centavosParaCampo(c) {
  if (c === null || c === undefined) return '';
  const n = Number(c);
  return `${Math.trunc(n / 100).toLocaleString('pt-BR')},${String(Math.abs(n) % 100).padStart(2, '0')}`;
}
export function dataBR(iso) {
  if (!iso) return '—';
  const [a, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}
const fmtDataHora = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export function dataHoraBR(ts) { return ts ? fmtDataHora.format(new Date(ts)).replace(',', ' às') : '—'; }
// "hoje, 08h42" · "ontem, 14h10" · "02/12, 09h15" · "02/12/2025" — para listas que se leem de relance.
const partesSP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function emSP(ts) {
  const p = Object.fromEntries(partesSP.formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}h${p.minute}`, ano: p.year, dm: `${p.day}/${p.month}` };
}
export function quandoCurto(ts) {
  if (!ts) return '—';
  const q = emSP(ts), hoje = hojeISO();
  const ontem = new Date(`${hoje}T12:00:00-03:00`); ontem.setUTCDate(ontem.getUTCDate() - 1);
  if (q.dia === hoje) return `hoje, ${q.hora}`;
  if (q.dia === ontem.toISOString().slice(0, 10)) return `ontem, ${q.hora}`;
  if (q.ano === hoje.slice(0, 4)) return `${q.dm}, ${q.hora}`;
  return `${q.dm}/${q.ano}`;
}
export function hojeISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
export function docFiscal(d) {
  if (!d) return '—';
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return d;
}
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

// ---------- Componentes ----------
export function selo(texto, tom = '') { return h('span', { class: `selo ${tom}` }, texto); }
export function carregando(texto = 'Carregando…') { return h('div', { class: 'carregando', role: 'status' }, h('span', { class: 'girando' }), texto); }
export function vazio(texto) { return h('div', { class: 'vazio' }, texto); }
export function aviso(titulo, texto, tom = '') { return h('div', { class: `aviso ${tom}`, role: tom === 'verm' ? 'alert' : null }, titulo ? h('strong', {}, titulo) : null, texto); }

export function campo(rotulo, entrada, { dica, id } = {}) {
  const idCampo = id || `c${Math.random().toString(36).slice(2, 9)}`;
  entrada.id = entrada.id || idCampo;
  return h('label', { class: 'campo', for: entrada.id }, h('span', {}, rotulo), entrada, dica ? h('small', { class: 'dica' }, dica) : null);
}
export function entrada(attrs = {}) { return h('input', { type: 'text', ...attrs }); }
export function seletor(opcoes, valor, attrs = {}) {
  const s = h('select', attrs, opcoes.map(([v, t]) => h('option', { value: v }, t)));
  if (valor !== undefined && valor !== null) s.value = valor;
  return s;
}
export function areaTexto(attrs = {}) { return h('textarea', attrs); }

// ---------- Avisos rápidos ----------
export function toast(texto, tipo = '') {
  const area = document.getElementById('toasts');
  const t = h('div', { class: `toast ${tipo}`, role: tipo === 'erro' ? 'alert' : 'status' }, texto);
  area.append(t);
  setTimeout(() => t.remove(), tipo === 'erro' ? 7000 : 4200);
}
export function toastErro(e) { toast(e instanceof Error ? (e.message || mensagemErro(e)) : mensagemErro(e), 'erro'); }

// ---------- Diálogos ----------
export function modal(conteudo, { aoFechar, rotulo = 'Diálogo' } = {}) {
  const anterior = document.activeElement;
  const caixa = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': rotulo });
  const fundo = h('div', { class: 'fundo-modal', onclick: (e) => { if (e.target === fundo) fechar(); } }, caixa);
  function fechar(valor) {
    fundo.remove();
    document.removeEventListener('keydown', tecla);
    anterior?.focus?.();
    aoFechar?.(valor);
  }
  function tecla(e) { if (e.key === 'Escape') fechar(); }
  document.addEventListener('keydown', tecla);
  limpar(caixa, typeof conteudo === 'function' ? conteudo(fechar) : conteudo);
  document.body.append(fundo);
  setTimeout(() => caixa.querySelector('input, select, textarea, button')?.focus(), 30);
  return { fechar, caixa };
}

export function confirmar(titulo, texto, { sim = 'Confirmar', nao = 'Voltar', perigo = false } = {}) {
  return new Promise((ok) => {
    modal((fechar) => [
      h('h2', {}, titulo),
      texto ? h('p', {}, texto) : null,
      h('div', { class: 'acoes fim' },
        h('button', { class: 'btn discreto', onclick: () => fechar(false) }, nao),
        h('button', { class: `btn ${perigo ? 'perigo' : 'primario'}`, onclick: () => fechar(true) }, sim)),
    ], { aoFechar: (v) => ok(Boolean(v)), rotulo: titulo });
  });
}

export function pedirTexto(titulo, { texto, rotulo = 'Texto', minimo = 1, sim = 'Salvar', multilinha = true, valor = '' } = {}) {
  return new Promise((ok) => {
    modal((fechar) => {
      const e = multilinha ? areaTexto({ value: valor }) : entrada({ value: valor });
      const erro = h('div', { class: 'msg-erro' });
      return [
        h('h2', {}, titulo), texto ? h('p', {}, texto) : null,
        h('div', { class: 'campo' }, h('span', {}, rotulo), e, erro),
        h('div', { class: 'acoes fim' },
          h('button', { class: 'btn discreto', onclick: () => fechar(null) }, 'Voltar'),
          h('button', { class: 'btn primario', onclick: () => {
            const v = e.value.trim();
            if (v.length < minimo) { erro.textContent = `Escreva pelo menos ${minimo} caracteres.`; return; }
            fechar(v);
          } }, sim)),
      ];
    }, { aoFechar: (v) => ok(v ?? null), rotulo: titulo });
  });
}

// Executa uma ação com o botão travado (evita clique duplo) e mostra erro amigável.
export async function comBotao(botao, acao, textoOcupado) {
  if (botao.disabled) return undefined;
  const original = [...botao.childNodes];
  botao.disabled = true;
  if (textoOcupado) limpar(botao, h('span', { class: 'girando' }), textoOcupado);
  try { return await acao(); }
  catch (e) { toastErro(e); return undefined; }
  finally { botao.disabled = false; if (textoOcupado) limpar(botao, original); }
}

export function uuid() {
  return crypto.randomUUID ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
}

export const ROTULOS_SETOR = {
  administrativo: 'Administrativo', financeiro: 'Financeiro e Prestação de Contas', juridico: 'Jurídico',
  manutencoes: 'Manutenções', obras: 'Obras e Melhorias',
};
