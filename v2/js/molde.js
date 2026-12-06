// Molde comum das telas de setor: cabeçalho com o nome do setor (traço na cor dele), o título da tela e um detalhe
// da peça 3D do setor, que é a mesma do cartão da Central (a transição entre telas leva uma até a outra).
// O "voltar" fica no topo do app (app.js), sempre à vista.
import { arte } from './arte.js';
import { h } from './ui.js';
import { ir, trocarParams } from './rotas.js';
import { heroiSetor } from './central360.js';
import { resumosRecentes } from './resumos.js';
import { estado } from './estado.js';

export const NOME_CURTO_SETOR = { administrativo: 'Administrativo', financeiro: 'Financeiro', juridico: 'Jurídico', manutencoes: 'Manutenções', obras: 'Obras' };

// Dado principal do setor no cabeçalho da exploração (o mesmo número da Central).
function dadoDoSetor(setor, caixa) {
  resumosRecentes().then(({ setores, obraAtiva }) => {
    const c = setores[setor];
    if (setor === 'obras' && obraAtiva) {
      // Aprovado, pago e saldo entram juntos durante o recuo da câmera.
      const brl = (v) => (v / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      caixa.replaceChildren(h('span', { class: 'chegada-obra' }, obraAtiva.titulo),
        h('span', { class: 'tres-valores', 'data-teste': 'valores-obra' },
          h('span', {}, h('small', {}, 'Aprovado'), h('b', {}, brl(obraAtiva.aprovado_centavos))),
          h('span', {}, h('small', {}, 'Pago'), h('b', {}, brl(obraAtiva.pago_centavos))),
          h('span', { class: obraAtiva.saldo_centavos < 0 ? 'verm' : '' }, h('small', {}, obraAtiva.saldo_centavos < 0 ? 'Acima do aprovado' : 'Saldo disponível'), h('b', {}, brl(Math.abs(obraAtiva.saldo_centavos))))));
      return;
    }
    const principal = c.principal instanceof Node ? c.principal : h('strong', { class: `dado-principal ${c.texto ? 'texto' : ''} ${c.tom ?? ''}` }, c.principal);
    caixa.replaceChildren(principal, c.rotulo ? h('span', { class: 'dado-rotulo' }, c.rotulo) : '');
  }).catch(() => caixa.replaceChildren(h('span', { class: 'dado-rotulo' }, 'Resumo indisponível agora')));
}

export function moldeSetor(setor, { titulo, subtitulo, conteudo, abas, abaAtual, aoTrocarAba }) {
  const area = h('div', { class: 'conteudo-setor' });
  // Tela principal do setor, no perfil do síndico: o palco 360° vira o cabeçalho (chegada com a câmera).
  if (!titulo && estado.perfil?.papel === 'sindico') {
    const dado = h('span', { class: 'dado-rotulo' }, '…');
    const caixaDado = h('span', { class: 'chegada-dado-caixa' }, dado);
    const corpo = h('div', { class: 'corpo-setor' },
      subtitulo ? h('p', { class: 'setor-sub' }, subtitulo) : null,
      abas ? h('nav', { class: 'abas', 'aria-label': 'Seções' }, abas.map(([id, rotulo]) =>
        h('a', { class: 'aba', href: '#', 'aria-current': id === abaAtual ? 'page' : null, 'data-aba': id,
                 onclick: (e) => { e.preventDefault(); if (aoTrocarAba) aoTrocarAba(id); else { trocarParams({ aba: id }); ir(location.hash.slice(1).split('?')[0], { aba: id }); } } }, rotulo))) : null,
      area);
    const raiz = h('section', { 'data-setor': setor, class: 'tela-setor com-palco' }, heroiSetor(setor, { conteudo: corpo, dado: caixaDado }), corpo);
    dadoDoSetor(setor, caixaDado);
    if (conteudo) area.append(...[conteudo].flat());
    raiz.area = area;
    return raiz;
  }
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
