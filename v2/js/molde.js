// Molde comum das telas de setor: cabeçalho com o nome do setor (traço na cor dele), o título da tela e um detalhe
// da peça 3D do setor, que é a mesma do cartão da Central (a transição entre telas leva uma até a outra).
// O "voltar" fica no topo do app (app.js), sempre à vista.
import { arte } from './arte.js';
import { h } from './ui.js';
import { ir, trocarParams } from './rotas.js';

export const NOME_CURTO_SETOR = { administrativo: 'Administrativo', financeiro: 'Financeiro', juridico: 'Jurídico', manutencoes: 'Manutenções', obras: 'Obras' };

export function moldeSetor(setor, { titulo, subtitulo, conteudo, abas, abaAtual, aoTrocarAba }) {
  const area = h('div', { class: 'conteudo-setor' });
  const detalhe = arte(`detalhe-${setor}`, { largura: 360, altura: 200, classe: 'detalhe', prioridade: true });
  detalhe.style.viewTransitionName = `peca-${setor}`;
  const raiz = h('section', { 'data-setor': setor, class: 'tela-setor' },
    h('header', { class: 'setor-cab' },
      h('div', { class: 'setor-titulo' },
        titulo ? h('span', { class: 'setor-nome' }, NOME_CURTO_SETOR[setor]) : null,
        h('h1', {}, titulo ?? NOME_CURTO_SETOR[setor]),
        subtitulo ? h('p', {}, subtitulo) : null),
      detalhe),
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
