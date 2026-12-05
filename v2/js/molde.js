// Molde comum das telas de setor: "Voltar à central" em destaque, cabeçalho com a cor do setor e abas.
import { h, ICONES_SETOR, ROTULOS_SETOR } from './ui.js';
import { ir, trocarParams } from './rotas.js';

export function voltarCentral() {
  return h('a', { class: 'voltar-central', href: '#/', 'data-teste': 'voltar-central' }, h('span', { 'aria-hidden': 'true' }, '←'), h('span', {}, 'Voltar à central'));
}

export function moldeSetor(setor, { titulo, subtitulo, conteudo, abas, abaAtual, aoTrocarAba, voltar = true }) {
  const area = h('div', { class: 'conteudo-setor' });
  const raiz = h('section', { 'data-setor': setor, class: 'tela-setor' },
    voltar ? voltarCentral() : null,
    h('header', { class: 'setor-cab' },
      h('span', { style: { fontSize: '30px' }, 'aria-hidden': 'true' }, ICONES_SETOR[setor] ?? '📁'),
      h('div', {}, h('h1', {}, titulo ?? ROTULOS_SETOR[setor]), subtitulo ? h('p', {}, subtitulo) : null)),
    abas ? h('nav', { class: 'abas', 'aria-label': 'Seções' }, abas.map(([id, rotulo]) =>
      h('a', { class: 'aba', href: '#', 'aria-current': id === abaAtual ? 'page' : null, 'data-aba': id,
               onclick: (e) => { e.preventDefault(); if (aoTrocarAba) aoTrocarAba(id); else { trocarParams({ aba: id }); ir(location.hash.slice(1).split('?')[0], { aba: id }); } } }, rotulo))) : null,
    area);
  if (conteudo) area.append(...[conteudo].flat());
  raiz.area = area;
  return raiz;
}

// Lista simples de itens clicáveis.
export function itemLista({ titulo, sub, lado, href, onclick, classe = '', teste }) {
  const filhos = [h('div', { class: 'principal' }, h('div', { class: 't' }, titulo), sub ? h('div', { class: 's' }, sub) : null),
                  lado ? h('div', { class: 'lado' }, lado) : null];
  return href ? h('a', { class: `item ${classe}`, href, 'data-teste': teste }, filhos)
              : h('button', { class: `item ${classe}`, type: 'button', onclick, 'data-teste': teste }, filhos);
}
