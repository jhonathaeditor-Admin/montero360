// Central 360°: o condomínio inteiro como base visual e de navegação.
//
// Um único PALCO vive entre as telas (Central ↔ setores ↔ registros) para que a câmera continue de onde estava.
// Duas qualidades, escolhidas pelo usuário e lembradas:
//   leve   vistas pré-renderizadas da órbita (por zona, sob demanda) e vídeos das tomadas (Explorar, chegadas)
//   alta   a cena 3D interativa em metros, carregada só quando pedida (js/cena/visor3d.js)
// As duas usam as mesmas câmeras (js/cena/tomadas.mjs), então o mesmo lugar é reconhecível nas duas.
import { h } from './ui.js';
import { icone } from './icones.js';
import { movimentoReduzido } from './arte.js';

export const ORDEM = ['administrativo', 'financeiro', 'juridico', 'manutencoes', 'obras'];
export const NOMES = {
  administrativo: 'Administrativo', financeiro: 'Financeiro e Prestação de Contas', juridico: 'Jurídico',
  manutencoes: 'Manutenções', obras: 'Obras e Melhorias',
};
export const CURTOS = { administrativo: 'Administrativo', financeiro: 'Financeiro', juridico: 'Jurídico', manutencoes: 'Manutenções', obras: 'Obras' };
export const PASSOS = 60; // vistas da órbita no modo leve (6° cada)
const PASSO_ARCO = 5;   // arcos pré-renderizados até as salas: um a cada 5 vistas (30°), de 00 a 55
const RAIZ = 'cena/';
const CHAVE_Q = 'm360.qualidade';
const CHAVE_VOLTA = 'm360.exploracao';

const tema = () => (document.documentElement.dataset.tema === 'escuro' ? 'escuro' : 'claro');
export const formatoTela = () => (innerWidth >= 760 && innerWidth / innerHeight >= 1 ? 'paisagem' : 'retrato');
export const temaTela = () => tema();
export const qualidade = {
  ler: () => (localStorage.getItem(CHAVE_Q) === 'alta' ? 'alta' : 'leve'),
  gravar: (q) => localStorage.setItem(CHAVE_Q, q),
};

// Onde a exploração parou (setor e enquadramento), para "Voltar à exploração" depois de abrir um registro.
export const exploracao = {
  ler: () => { try { return JSON.parse(sessionStorage.getItem(CHAVE_VOLTA)) ?? null; } catch { return null; } },
  gravar: (v) => sessionStorage.setItem(CHAVE_VOLTA, JSON.stringify(v)),
  limpar: () => sessionStorage.removeItem(CHAVE_VOLTA),
};

// Manifesto dos ativos realmente gerados (renderizar.mjs e alta.mjs): o modo leve só pede ao servidor o que existe.
let manifesto = null, manifestoPronto = null;
export async function lerManifesto() {
  manifesto ??= fetch(`${RAIZ}manifesto.json`, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then((m) => (manifestoPronto = m))
    .catch(() => { manifesto = null; return {}; }); // falha de rede: tenta de novo na próxima vez (sem marcar tudo como inexistente)
  return manifesto;
}
/** Pré-carga por intenção (toque, foco ou mouse sobre o setor): só os quadros de início e fim daquela chegada. */
const antecipados = new Set();
export function anteciparSetor(setor) {
  const a = ativosAtuais(), nome = `chegada-${setor}`;
  if (!a?.tomadas?.[nome]) return;
  const base = `${RAIZ}leve/${tema()}/${formatoTela()}/${nome}`;
  for (const u of [`${base}-inicio.webp`, `${base}-final.webp`]) if (!antecipados.has(u)) { antecipados.add(u); const i = new Image(); i.decoding = 'async'; i.src = u; }
}
/** O que existe para o tema e o formato atuais (null enquanto o manifesto não chegou: nesse caso tenta-se carregar). */
function ativosAtuais() { return manifestoPronto ? (manifestoPronto.leve?.[tema()]?.[formatoTela()] ?? {}) : null; }
const mb = (bytes) => `${(bytes / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} MB`;

// ---------------------------------------------------------------------------------------------------------------
// Vista LEVE: quadros da órbita carregados por proximidade do ângulo atual; vídeos para as tomadas.
class VistaLeve {
  constructor(caixa) {
    this.caixa = caixa; this.modo = 'leve';
    this.img = h('img', { class: 'vista-quadro', alt: '', decoding: 'async', draggable: 'false', fetchpriority: 'high' });
    this.sobre = h('img', { class: 'vista-quadro sobre', alt: '', decoding: 'async', draggable: 'false' });
    this.video = h('video', { class: 'vista-video', muted: true, playsInline: true, preload: 'auto', 'aria-hidden': 'true', tabindex: '-1', disablepictureinpicture: '' });
    this.video.setAttribute('muted', ''); this.video.setAttribute('playsinline', '');
    // segundo vídeo (buffer duplo): o trecho seguinte de uma sequência já carregado e parado no 1º quadro
    this.video2 = h('video', { class: 'vista-video', muted: true, playsInline: true, preload: 'auto', 'aria-hidden': 'true', tabindex: '-1', disablepictureinpicture: '' });
    this.video2.setAttribute('muted', ''); this.video2.setAttribute('playsinline', '');
    caixa.append(this.img, this.sobre, this.video, this.video2);
    this.cache = new Map(); this.i = 0; this.base = ''; this.atual = null; this.encerrar = null;
    this.atualizarBase();
  }
  atualizarBase() {
    const b = `${RAIZ}leve/${tema()}/${formatoTela()}/`;
    if (b === this.base) return;
    this.base = b; this.cache.clear();
    this.mostrar(this.i, true);
    this.carregarZona();
    if (this.atual) this.mostrarFinal(this.atual); // o quadro final acompanha o tema e a orientação
    this.caixa.dispatchEvent(new CustomEvent('base-trocada'));
  }
  url(i) { return `${this.base}orbita-${String(((i % PASSOS) + PASSOS) % PASSOS).padStart(2, '0')}.webp`; }
  /** Índice disponível mais próximo (o manifesto diz quais vistas da órbita existem). */
  disponivel(k) {
    const lista = ativosAtuais()?.orbita;
    if (!lista || !lista.length || lista.includes(k)) return k;
    return lista.reduce((m, x) => (Math.min(Math.abs(x - k), PASSOS - Math.abs(x - k)) < Math.min(Math.abs(m - k), PASSOS - Math.abs(m - k)) ? x : m), lista[0]);
  }
  garantir(i) {
    const k = this.disponivel(((i % PASSOS) + PASSOS) % PASSOS);
    if (!this.cache.has(k)) {
      const im = new Image(); im.decoding = 'async'; im.src = this.url(k);
      this.cache.set(k, im.decode().then(() => im).catch(() => null));
    }
    return this.cache.get(k);
  }
  /** Carrega as vistas em volta do ângulo atual primeiro (zona), depois o resto da volta em segundo plano. */
  carregarZona() {
    const ordem = [0]; for (let d = 1; d <= PASSOS / 2; d++) ordem.push(d, -d);
    const base = this.i; let k = 0;
    const passo = () => {
      if (k >= ordem.length || base !== this.i && k > 8) return;
      this.garantir(base + ordem[k++]).then(() => (window.requestIdleCallback ?? setTimeout)(passo));
    };
    passo();
  }
  get angulo() { return this.i / PASSOS; }
  async mostrar(i, forcar = false) {
    const k = this.disponivel(((Math.round(i) % PASSOS) + PASSOS) % PASSOS);
    if (k === this.i && !forcar && this.img.src) return;
    this.i = k;
    const p = this.garantir(k);
    const im = await p;
    if (this.i !== k) return; // outro gesto já pediu outra vista
    this.img.src = im?.src ?? this.url(k);
  }
  /** Vai ao ângulo `t` (0–1) passando pelas vistas intermediárias (giro curto pelos botões). */
  async girarPara(t, { duracao = 360 } = {}) {
    const alvo = Math.round(t * PASSOS), ini = this.i;
    let d = ((alvo - ini) % PASSOS + PASSOS) % PASSOS; if (d > PASSOS / 2) d -= PASSOS;
    if (!d) return;
    if (movimentoReduzido() || !duracao) { await this.mostrar(alvo); return; }
    const n = Math.abs(d), passo = Math.max(16, duracao / n), sinal = Math.sign(d);
    for (let s = 1; s <= n; s++) { await this.mostrar(ini + s * sinal); await new Promise((r) => setTimeout(r, passo)); }
    this.carregarZona();
  }
  /** Toca uma tomada pré-renderizada; resolve no fim (ou quando cancelada). O quadro final fica por baixo. */
  /** Mostra o quadro final (repouso) de uma tomada, sem movimento. Devolve false se ele não existe. */
  mostrarFinal(nome) {
    const a = ativosAtuais();
    if (a && !a.tomadas?.[nome]) return false;
    this.atual = nome;
    this.sobre.src = `${this.base}${nome}-final.webp`; this.sobre.classList.add('pronto');
    return true;
  }
  tocar(nome, { cancelar, direto } = {}) {
    return new Promise((ok) => {
      const a = ativosAtuais();
      if (a && !a.tomadas?.[nome]) { ok('sem-video'); return; } // ainda não renderizada: fica onde está
      const fim = `${this.base}${nome}-final.webp`;
      this.atual = nome;
      this.sobre.src = fim; this.sobre.classList.add('pronto');
      if (direto) { ok('direto'); return; }
      if (a && !a.tomadas[nome].video) { ok('sem-video'); return; } // só o quadro final existe (ainda sem vídeo)
      if (movimentoReduzido()) { this.caixa.classList.add('em-repouso'); ok('reduzido'); return; }
      const v = this.video;
      let feito = false;
      const encerrar = (motivo) => { if (feito) return; feito = true; this.encerrar = null; clearTimeout(teto); v.pause(); v.classList.remove('tocando'); v.removeAttribute('src'); v.load(); ok(motivo); };
      this.encerrar?.('substituido'); this.encerrar = encerrar;
      const teto = setTimeout(() => encerrar('tempo'), 20000); // vídeo que trava sem erro: o quadro final já está por baixo
      cancelar?.addEventListener('abort', () => encerrar('cancelado'), { once: true });
      v.onended = () => encerrar('fim'); v.onerror = () => encerrar('sem-video');
      v.poster = `${this.base}${nome}-inicio.webp`;
      v.src = `${this.base}${nome}.mp4`;
      v.classList.add('tocando'); this.caixa.dataset.clip = nome;
      v.play().catch(() => encerrar('sem-video'));
    });
  }
  /**
   * Toca uma sequência de tomadas sem emenda visível (buffer duplo): enquanto a primeira toca, a segunda já está
   * carregada e parada no 1º quadro — que é o último da anterior. A troca acontece no primeiro quadro pintado do vídeo
   * seguinte, sem transição (nada do quadro final por baixo aparece). Resolve como tocar().
   */
  tocarSequencia(nomes, { cancelar } = {}) {
    const [n1, n2] = nomes;
    return new Promise((ok) => {
      const a = ativosAtuais();
      if (a && (!a.tomadas?.[n1]?.video || !a.tomadas?.[n2]?.video)) { this.tocar(n2, { cancelar }).then(ok); return; }
      this.atual = n2;
      this.sobre.src = `${this.base}${n2}-final.webp`; this.sobre.classList.add('pronto');
      const v1 = this.video, v2 = this.video2;
      let feito = false;
      const limpar = (v) => { v.onended = v.onerror = null; v.pause(); v.classList.remove('tocando', 'emenda'); v.removeAttribute('src'); v.removeAttribute('poster'); v.load(); };
      const encerrar = (motivo) => { if (feito) return; feito = true; this.encerrar = null; clearTimeout(teto); limpar(v1); limpar(v2); delete this.caixa.dataset.clip; ok(motivo); };
      this.encerrar?.('substituido'); this.encerrar = encerrar;
      const teto = setTimeout(() => encerrar('tempo'), 25000);
      cancelar?.addEventListener('abort', () => encerrar('cancelado'), { once: true });
      v1.onerror = () => encerrar('sem-video'); v2.onerror = () => encerrar('sem-video');
      v2.src = `${this.base}${n2}.mp4`; v2.load();
      v1.onended = () => {
        if (feito) return;
        v2.play().then(() => {
          const trocar = () => { if (feito) return; v1.classList.add('emenda'); v2.classList.add('emenda', 'tocando'); v1.classList.remove('tocando'); this.caixa.dataset.clip = n2; };
          if (v2.requestVideoFrameCallback) v2.requestVideoFrameCallback(trocar); else trocar();
        }).catch(() => encerrar('sem-video'));
      };
      v2.onended = () => encerrar('fim');
      v1.poster = `${this.base}${n1}-inicio.webp`; v1.src = `${this.base}${n1}.mp4`;
      v1.classList.add('tocando'); this.caixa.dataset.clip = n1;
      v1.play().catch(() => encerrar('sem-video'));
    });
  }
  /** Sai do quadro final de um setor de volta à vista da órbita por baixo (dissolve curto). */
  async voltarAOrbita() {
    if (!this.atual) return;
    this.atual = null;
    this.sobre.classList.remove('pronto');
    await new Promise((r) => setTimeout(r, movimentoReduzido() ? 0 : 200));
  }
  /**
   * Chegada a uma sala (Administrativo, Manutenções) no modo leve: parte da vista da órbita que está na tela. Gira até
   * o início de arco pré-renderizado mais próximo (no máximo 12°, ~0,15 s), toca o arco desse início e, emendado, o
   * trecho comum até a porta e o pouso. Vindo de outro setor, dissolve antes para a vista da órbita de onde a pessoa
   * saiu. Sem os arcos (ainda não renderizados): o trecho comum, como antes.
   */
  async chegarSala(setor, { cancelar } = {}) {
    const comum = `chegada-${setor}`;
    if (movimentoReduzido()) return this.tocar(comum, { cancelar });
    await this.voltarAOrbita();
    if (cancelar?.aborted) return 'cancelado';
    const k = (Math.round(this.i / PASSO_ARCO) * PASSO_ARCO) % PASSOS, arco = `${comum}-de-${String(k).padStart(2, '0')}`;
    const a = ativosAtuais();
    if (a && !a.tomadas?.[arco]?.video) return this.tocar(comum, { cancelar });
    await this.girarPara(k / PASSOS, { duracao: 160 });
    if (cancelar?.aborted) return 'cancelado';
    return this.tocarSequencia([arco, comum], { cancelar });
  }
  /**
   * Tomadas que começam na vista aérea do ângulo 0 (Jurídico, Obras): gira até lá passando pelas vistas intermediárias
   * (sem pular para a câmera padrão) e então toca. Vindo de outro setor, dissolve antes para a órbita.
   */
  async chegarDaOrbita(nome, { cancelar } = {}) {
    if (movimentoReduzido()) return this.tocar(nome, { cancelar });
    await this.voltarAOrbita();
    if (cancelar?.aborted) return 'cancelado';
    let d = ((0 - this.i) % PASSOS + PASSOS) % PASSOS; if (d > PASSOS / 2) d -= PASSOS;
    if (d) await this.girarPara(0, { duracao: Math.min(520, 18 * Math.abs(d)) });
    if (cancelar?.aborted) return 'cancelado';
    return this.tocar(nome, { cancelar });
  }
  repouso() { this.encerrar?.('substituido'); this.atual = null; this.sobre.classList.remove('pronto'); this.sobre.removeAttribute('src'); this.caixa.style.translate = ''; this.caixa.style.scale = ''; }
  destruir() { this.encerrar?.('destruida'); this.video.pause(); this.video2.pause(); delete this.caixa.dataset.clip; this.caixa.replaceChildren(); }
}

// ---------------------------------------------------------------------------------------------------------------
// PALCO (único): vista + controles de giro na área da cena + Explorar + qualidade.
let palco = null;

export function obterPalco() {
  if (palco) return palco;
  const cena = h('div', { class: 'palco-cena' });
  // camada do foco de leitura: acima do render, abaixo de toda a interface (ver focarLeitura)
  const leitura = h('div', { class: 'palco-leitura', 'data-teste': 'leitura', 'data-ativa': 'false', 'aria-hidden': 'true' });
  const vivo = h('p', { class: 'oculto-visual', 'aria-live': 'polite' });
  const el = h('div', { class: 'palco', 'data-teste': 'palco-360', 'data-qualidade': qualidade.ler() }, cena, leitura, vivo);
  palco = { el, cena, leitura, vivo, vista: null, estado: 'central', setor: null, controle: null, extra: null, geracao: 0, foco: null };
  lerManifesto();
  palco.vista = new VistaLeve(cena);
  // uma escuta só (o palco é único): marca a qualidade escolhida em todos os seletores que estiverem nele
  el.addEventListener('qualidade', () => el.querySelectorAll('.q-opcao').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.q === qualidade.ler()))));
  if (qualidade.ler() === 'alta') ativarAlta({ silencioso: true });
  // Troca de tema ou de orientação: outras vistas (mesmo ângulo); o foco de leitura recalcula a máscara e o véu.
  new MutationObserver(() => { palco.vista.atualizarBase?.(); calibrarLeitura(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
  addEventListener('resize', () => { clearTimeout(palco.tRes); palco.tRes = setTimeout(() => { palco.vista.atualizarBase?.(); posicionarLeitura(); calibrarLeitura(); }, 200); });
  escutarLeitura(el);
  return palco;
}

export function anunciar(texto) { if (palco) palco.vivo.textContent = texto; }

/** Remove o que a tela anterior pôs sobre o palco (controles, camada do Jurídico, ficha). */
function limparPalco(p) {
  p.el.querySelectorAll('.palco-ui, .palco-toque, .q-confirmar').forEach((n) => n.remove());
  if (!ativacao) p.el.querySelectorAll('.q-carregando').forEach((n) => n.remove());
  p.extra?.destruir?.(); p.extra = null;
}


/**
 * Cancela a trajetória em curso (um gesto seguido de outro vai para a última escolha, sem empilhar). A câmera vai se
 * mover: o foco de leitura sai, e a conclusão de uma trajetória anterior nunca o acende de novo (geração + sinal).
 */
export function novaTrajetoria() {
  palco.controle?.abort();
  palco.controle = new AbortController();
  palco.geracao++;
  retirarLeitura();
  return palco.controle.signal;
}

// ---------------------------------------------------------------------------------------------------------------
// FOCO DE LEITURA NO POUSO. Durante a trajetória o render fica nítido; quando a câmera POUSA (fim real da tomada ou do
// clipe, sinal não abortado) e há texto sobre a cena, uma camada persistente do palco desfoca só o render ATRÁS do
// texto da chegada: máscara elíptica de bordas graduais (sem recorte retangular) e um véu da cor de fundo do tema,
// calibrado pelo quadro final daquele pouso (clareia atrás de texto escuro no claro; escurece atrás de texto claro no
// escuro). É composição depois do render (backdrop-filter): vale igual para o quadro/vídeo do Leve e o canvas do 3D em
// alta, e o texto, os botões e os marcadores ficam por cima, nítidos. Parado, nada é redesenhado a cada quadro.
// Girar, arrastar, trocar de setor, Explorar ou voltar à Central retiram o efeito suavemente (≈250 ms).
const POUSO = new Set(['fim', 'direto', 'reduzido', 'sem-video']);
const VEU = { claro: [0.08, 0.64], escuro: [0.12, 0.6] }; // fração mínima e máxima do véu da cor de fundo, por tema

/** Acende o foco de leitura sobre o texto `titulo` (a .chegada), se `sinal` ainda é a trajetória em curso. */
function focarLeitura(titulo, { sinal, setor, tomada }) {
  const p = palco;
  if (!p || !titulo || !sinal || sinal.aborted || sinal !== p.controle?.signal || !document.contains(titulo)) return;
  if (p.el.classList.contains('com-unidade')) return; // Jurídico com unidade escolhida: o título some, sem foco
  // a pessoa já pediu outro setor (a tela nova ainda carrega): a conclusão desta chegada é descartada
  if (/^#\/s\/([a-z]+)/.exec(location.hash)?.[1] !== setor) return;
  soltarFoco(p);
  const foco = { titulo, setor, tomada, geracao: p.geracao, texto: null, reposicionar: () => posicionarLeitura() };
  p.foco = foco;
  foco.obs = new ResizeObserver(foco.reposicionar); foco.obs.observe(titulo); // o dado chega depois (consulta)
  titulo.addEventListener('animationend', foco.reposicionar);
  sinal.addEventListener('abort', () => { if (p.foco === foco) retirarLeitura(); }, { once: true });
  posicionarLeitura();
  calibrarLeitura();
  p.leitura.dataset.setor = setor;
  p.leitura.dataset.ativa = 'true';
}
function soltarFoco(p) {
  const f = p.foco; if (!f) return;
  f.obs?.disconnect(); f.titulo.removeEventListener('animationend', f.reposicionar);
  p.foco = null;
}
/** Retira o foco de leitura (a transição de saída fica no CSS). */
export function retirarLeitura() {
  if (!palco) return;
  soltarFoco(palco);
  palco.leitura.dataset.ativa = 'false';
}
// O arrasto lateral do Leve desloca a cena sob a camada: o foco sai durante o gesto e volta se o setor não mudou.
const suspenderLeitura = () => { if (palco?.foco) palco.leitura.dataset.ativa = 'false'; };
function retomarLeitura() {
  const f = palco?.foco;
  if (f && f.geracao === palco.geracao && document.contains(f.titulo)) palco.leitura.dataset.ativa = 'true';
}

/**
 * Caixa do véu: a união das linhas de texto da chegada (sem a translação da animação de entrada, que pode não ter
 * terminado no pouso), ampliada para que a elipse da máscara cubra o texto inteiro e chegue a transparente antes das
 * bordas da caixa. Relativa ao palco (a .chegada e o palco ocupam o mesmo lugar).
 */
function posicionarLeitura() {
  const p = palco, f = p?.foco;
  if (!f || !document.contains(f.titulo)) return;
  const base = p.el.getBoundingClientRect(), r = document.createRange();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const w = document.createTreeWalker(f.titulo, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    if (!n.textContent.trim() || n.parentElement.closest('.chegada-acoes')) continue;
    let dx = 0, dy = 0;
    for (let e = n.parentElement; e && e !== f.titulo; e = e.parentElement) {
      const t = getComputedStyle(e).transform;
      if (t && t !== 'none') { const m = new DOMMatrixReadOnly(t); dx += m.e; dy += m.f; }
    }
    r.selectNodeContents(n);
    for (const q of r.getClientRects()) {
      x0 = Math.min(x0, q.left - dx); x1 = Math.max(x1, q.right - dx); y0 = Math.min(y0, q.top - dy); y1 = Math.max(y1, q.bottom - dy);
    }
  }
  if (x0 === Infinity) return;
  f.texto = { x: x0 - base.left, y: y0 - base.top, w: x1 - x0, h: y1 - y0 };
  // cantos do texto a ~0,7 do raio da elipse (ainda opacos na máscara e sob o véu) + folga fixa
  const rx = (x1 - x0) / 2 / 0.5 + 20, ry = (y1 - y0) / 2 / 0.5 + 20;
  const cx = f.texto.x + f.texto.w / 2, cy = f.texto.y + f.texto.h / 2;
  Object.assign(p.leitura.style, { left: `${Math.round(cx - rx)}px`, top: `${Math.round(cy - ry)}px`, width: `${Math.round(2 * rx)}px`, height: `${Math.round(2 * ry)}px` });
}

const linear = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminancia = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
const contraste = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
function corRGB(s) {
  const m = /rgba?\(([^)]+)\)/.exec(s); if (m) return m[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number);
  const c = /color\(srgb ([^)]+)\)/.exec(s); if (c) return c[1].trim().split(/\s+/).slice(0, 3).map((x) => Number(x) * 255);
  return null;
}

/**
 * Véu de luminância calibrado pelo fundo: o menor (entre o mínimo e o máximo do tema) que dá ao texto da chegada o
 * contraste WCAG (3:1 nos títulos grandes, 4,5:1 no resto, com margem) sobre o quadro final deste pouso. A média por
 * célula da área do texto faz as vezes do fundo já desfocado. O 3D em alta tem o mesmo enquadramento do quadro leve.
 */
async function calibrarLeitura() {
  const p = palco, f = p?.foco;
  if (!f?.texto) return;
  const tm = tema(), [vmin, vmax] = VEU[tm];
  const aplicar = (v) => { p.leitura.style.setProperty('--leitura-veu', `${Math.round(v * 100)}%`); p.leitura.dataset.veu = v.toFixed(2); };
  const a = ativosAtuais();
  if (a && !a.tomadas?.[f.tomada]) { aplicar((vmin + vmax) / 2); return; } // sem o quadro para medir: um véu médio
  const img = new Image(); img.decoding = 'async'; img.src = `${RAIZ}leve/${tm}/${formatoTela()}/${f.tomada}-final.webp`;
  try { await img.decode(); } catch { if (p.foco === f) aplicar((vmin + vmax) / 2); return; }
  if (p.foco !== f || tema() !== tm) return;
  const cores = [...f.titulo.querySelectorAll('.chegada-ordem, .chegada-nome, .dado-principal, .dado-rotulo, .chegada-obra, .tres-valores small, .tres-valores b')]
    .filter((e) => e.textContent.trim() && !e.closest('.chegada-acoes')).map((e) => {
      const cs = getComputedStyle(e), px = parseFloat(cs.fontSize), rgb = corRGB(cs.color);
      return rgb && { L: luminancia(rgb), alvo: px >= 24 || (px >= 18.66 && Number(cs.fontWeight) >= 700) ? 3.3 : 4.8 };
    }).filter(Boolean);
  const fundo = corRGB(getComputedStyle(document.body).backgroundColor);
  if (!cores.length || !fundo) return;
  // palco → imagem (object-fit: cover; a posição é a do quadro leve, também no 3D em alta)
  const W = p.el.clientWidth, H = p.el.clientHeight, iw = img.naturalWidth, ih = img.naturalHeight;
  const quadro = p.cena.querySelector('img');
  const [px, py] = (quadro ? getComputedStyle(quadro).objectPosition : innerWidth >= 760 ? '50% 40%' : '50% 0%').split(' ').map((v) => parseFloat(v) / 100);
  const s = Math.max(W / iw, H / ih), ox = (W - iw * s) * px, oy = (H - ih * s) * py, t = f.texto;
  const cols = 24, rows = Math.max(3, Math.min(16, Math.round((cols * t.h) / Math.max(1, t.w))));
  const cv = h('canvas', { width: cols, height: rows }), cx = cv.getContext('2d', { willReadFrequently: true });
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(img, (t.x - ox) / s, (t.y - oy) / s, t.w / s, t.h / s, 0, 0, cols, rows);
  const d = cx.getImageData(0, 0, cols, rows).data, n = cols * rows;
  let veu = vmax;
  for (let v = vmin; v <= vmax + 1e-6; v += 0.02) {
    let falhas = 0;
    for (let i = 0; i < d.length; i += 4) {
      const Lb = luminancia([0, 1, 2].map((k) => v * fundo[k] + (1 - v) * d[i + k]));
      if (cores.some((c) => contraste(c.L, Lb) < c.alvo)) falhas++;
    }
    if (falhas <= 0.04 * n) { veu = v; break; }
  }
  aplicar(veu);
}

/** Escutas do palco que retiram o foco: gestos sobre a cena, troca de endereço, unidade escolhida no Jurídico. */
function escutarLeitura(el) {
  let g = null;
  el.addEventListener('pointerdown', (e) => { g = palco.foco && e.target.closest?.('.palco-toque') ? { x: e.clientX, y: e.clientY, id: e.pointerId, ativo: false } : null; });
  el.addEventListener('pointermove', (e) => {
    if (!g || g.ativo || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    // no 3D em alta qualquer arrasto move a câmera; no Leve só o gesto lateral desloca a cena
    if (palco.vista.modo === 'alta' ? Math.hypot(dx, dy) > 6 : Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
      g.ativo = true;
      if (palco.vista.modo === 'alta') retirarLeitura(); else suspenderLeitura();
    }
  });
  const fim = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const { ativo } = g; g = null;
    // o gesto pode ter trocado de setor (o endereço muda antes desta escuta): aí o foco sai de vez
    if (ativo && palco.foco) { if (/^#\/s\/([a-z]+)/.exec(location.hash)?.[1] === palco.foco.setor) retomarLeitura(); else retirarLeitura(); }
  };
  el.addEventListener('pointerup', fim); el.addEventListener('pointercancel', fim);
  el.addEventListener('wheel', (e) => {
    const rola = (document.scrollingElement?.scrollHeight ?? 0) > innerHeight + 4;
    if (palco.foco && palco.vista.modo === 'alta' && e.target.closest?.('.palco-toque') && (!rola || e.ctrlKey || e.metaKey)) retirarLeitura();
  }, { passive: true });
  addEventListener('hashchange', () => { if (palco.foco && /^#\/s\/([a-z]+)/.exec(location.hash)?.[1] !== palco.foco.setor) retirarLeitura(); });
  new MutationObserver(() => { if (palco.foco && el.classList.contains('com-unidade')) retirarLeitura(); }).observe(el, { attributes: true, attributeFilter: ['class'] });
}

const nomeVista = (t) => {
  const g = Math.round((((t % 1) + 1) % 1) * 360);
  const faces = [[0, 'esquina da Avenida das Indústrias'], [90, 'Rua Almerinda'], [180, 'fundos'], [270, 'divisa lateral']];
  const [, nome] = faces.reduce((m, f) => (Math.abs(((g - f[0] + 540) % 360) - 180) > Math.abs(((g - m[0] + 540) % 360) - 180) ? f : m), faces[0]);
  return `Vista ${Math.round(g / 6) + 1} de 60, giro de ${g}° a partir da vista inicial, lado ${nome}`;
};

/** Controles de giro (na área da cena): arrastar, botões e setas do teclado. */
function controlesGiro(alvo) {
  const p = obterPalco();
  const girar = (passos) => {
    const t = p.vista.angulo + passos / PASSOS;
    p.vista.girarPara(t, { duracao: 260 });
    alvo.setAttribute('aria-valuenow', String(Math.round((((t % 1) + 1) % 1) * 360)));
    alvo.setAttribute('aria-valuetext', nomeVista(t));
  };
  Object.assign(alvo, { tabIndex: 0 });
  alvo.setAttribute('role', 'slider');
  alvo.setAttribute('aria-label', 'Girar o condomínio');
  alvo.setAttribute('aria-valuemin', '0'); alvo.setAttribute('aria-valuemax', '359'); alvo.setAttribute('aria-valuenow', '0');
  alvo.setAttribute('aria-valuetext', nomeVista(p.vista.angulo));
  alvo.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { girar(-1); e.preventDefault(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { girar(1); e.preventDefault(); }
    else if (e.key === 'PageUp') { girar(-5); e.preventDefault(); } else if (e.key === 'PageDown') { girar(5); e.preventDefault(); }
    else if (e.key === 'Home') { p.vista.girarPara(0); e.preventDefault(); }
  });
  // Arrasto horizontal = giro (a rolagem vertical da página continua livre: touch-action pan-y).
  let ini = null;
  alvo.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; ini = { x: e.clientX, t: p.vista.angulo, id: e.pointerId, moveu: false }; });
  alvo.addEventListener('pointermove', (e) => {
    if (!ini || e.pointerId !== ini.id) return;
    const dx = e.clientX - ini.x;
    if (!ini.moveu && Math.abs(dx) < 6) return;
    if (!ini.moveu) { ini.moveu = true; alvo.setPointerCapture?.(e.pointerId); alvo.classList.add('arrastando'); }
    const t = ini.t - dx / Math.max(320, alvo.clientWidth) * 0.6; // largura do palco ≈ 216°
    p.vista.mostrar ? p.vista.mostrar(t * PASSOS) : p.vista.girarPara(t, { duracao: 0 });
    alvo.setAttribute('aria-valuenow', String(Math.round((((t % 1) + 1) % 1) * 360)));
  });
  const soltar = (e) => {
    if (!ini || e.pointerId !== ini.id) return;
    if (ini.moveu) { alvo.classList.remove('arrastando'); p.vista.carregarZona?.(); alvo.setAttribute('aria-valuetext', nomeVista(p.vista.angulo)); }
    ini = null;
  };
  alvo.addEventListener('pointerup', soltar); alvo.addEventListener('pointercancel', soltar);
  return h('div', { class: 'giro', role: 'group', 'aria-label': 'Girar o condomínio' },
    h('button', { class: 'giro-btn', type: 'button', 'aria-label': 'Girar para a esquerda', 'data-teste': 'girar-esquerda', onclick: () => girar(-3) }, icone('seta-esquerda', { tamanho: 20 })),
    h('button', { class: 'giro-btn', type: 'button', 'aria-label': 'Girar para a direita', 'data-teste': 'girar-direita', onclick: () => girar(3) }, icone('avancar', { tamanho: 20 })));
}

/** Seletor de qualidade: mostra o tamanho do download ANTES de baixar a cena 3D. */
function seletorQualidade() {
  const p = obterPalco();
  const botao = (q, texto) => h('button', { type: 'button', class: 'q-opcao', 'aria-pressed': String(qualidade.ler() === q), 'data-q': q, 'data-teste': `qualidade-${q}`,
    onclick: () => (q === 'alta' ? confirmarAlta() : ativarLeve()) }, texto);
  return h('div', { class: 'qualidade', role: 'group', 'aria-label': 'Qualidade da cena' }, botao('leve', 'Leve'), botao('alta', '3D em alta'));
}

async function confirmarAlta() {
  if (qualidade.ler() === 'alta' && palco.vista.modo === 'alta') return;
  const m = await lerManifesto();
  // o celular baixa texturas em meia resolução (mesma regra do visor)
  const celular = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
  const bytes = celular ? (m.alta?.bytes_celular ?? m.alta?.bytes) : m.alta?.bytes;
  const tam = bytes ? mb(bytes) : 'alguns megabytes';
  const caixa = h('div', { class: 'q-confirmar', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'q-tit', 'data-teste': 'confirmar-alta' },
    h('p', { id: 'q-tit' }, h('b', {}, '3D em alta'), ` baixa ${tam} uma vez e gira o condomínio livremente. O modo leve usa vistas prontas (${m.leve?.inicial ? mb(m.leve.inicial) : 'menos de 1 MB'} para começar).`),
    h('div', { class: 'acoes' },
      h('button', { class: 'btn primario', type: 'button', 'data-teste': 'baixar-alta', onclick: () => { caixa.remove(); ativarAlta(); } }, `Baixar ${tam}`),
      h('button', { class: 'btn', type: 'button', onclick: () => caixa.remove() }, 'Continuar no leve')));
  palco.el.querySelector('.q-confirmar')?.remove();
  palco.el.append(caixa);
  caixa.querySelector('.btn.primario').focus();
}

/** Quadro de repouso que corresponde ao lugar atual (setor, operações) — para a troca de qualidade não mudar de lugar. */
function tomadaDoLugar(p) {
  if (p.estado === 'setor' && p.setor) return `chegada-${p.setor}`;
  if (p.estado === 'operacoes') return 'explorar';
  return null;
}
function ativarLeve() {
  qualidade.gravar('leve');
  ativacao = null;
  if (palco.vista.modo === 'alta') {
    const t = palco.vista.angulo; palco.vista.destruir();
    palco.vista = new VistaLeve(palco.cena); palco.vista.mostrar(Math.round(t * PASSOS), true);
    const lugar = tomadaDoLugar(palco); if (lugar) palco.vista.mostrarFinal(lugar);
  }
  palco.el.dataset.qualidade = 'leve';
  palco.el.dispatchEvent(new Event('qualidade'));
  palco.el.dispatchEvent(new CustomEvent('vista-trocada'));
}

let ativacao = null; // uma ativação de cada vez
function ativarAlta(opcoes) { ativacao ??= ativarAltaUmaVez(opcoes).finally(() => { ativacao = null; }); return ativacao; }
async function ativarAltaUmaVez({ silencioso = false } = {}) {
  const p = obterPalco();
  qualidade.gravar('alta');
  p.el.dataset.qualidade = 'alta';
  p.el.dispatchEvent(new Event('qualidade'));
  const aviso = h('div', { class: 'q-carregando', role: 'status', 'data-teste': 'carregando-alta' }, h('span', { class: 'giro-carga' }), 'Carregando o 3D em alta…');
  p.el.append(aviso);
  try {
    const { criarVisor } = await import('../cena/alta/visor3d.min.js');
    const anterior = p.vista;
    const visor = await criarVisor(p.cena, { tema: tema(), formato: formatoTela(), angulo: anterior.angulo, setor: p.setor, estado: p.estado,
      progresso: (f) => { aviso.lastChild.textContent = `Carregando o 3D em alta… ${Math.round(f * 100)}%`; } });
    if (qualidade.ler() !== 'alta') { visor.destruir(); aviso.remove(); return; } // trocou de ideia durante o download
    anterior.destruir?.();
    p.vista = visor;
    const lugar = tomadaDoLugar(p); if (lugar) visor.tocarTomada?.(lugar, { setor: p.setor, direto: true });
    p.el.dispatchEvent(new CustomEvent('vista-trocada'));
    aviso.remove();
  } catch (erro) {
    console.warn('3D em alta indisponível:', erro);
    aviso.remove();
    qualidade.gravar('leve'); p.el.dataset.qualidade = 'leve'; p.el.dispatchEvent(new Event('qualidade'));
    if (!(p.vista instanceof VistaLeve)) { p.vista = new VistaLeve(p.cena); }
    p.vista.mostrar?.(p.vista.i ?? 0, true);
    if (silencioso) return;
    const falha = h('div', { class: 'q-confirmar', role: 'alert', 'data-teste': 'falha-alta' },
      h('p', {}, 'O 3D em alta não carregou neste aparelho. Você continua no modo leve, no mesmo lugar.'),
      h('div', { class: 'acoes' },
        h('button', { class: 'btn primario', type: 'button', onclick: () => falha.remove() }, 'Continuar no leve'),
        p.setor ? h('a', { class: 'btn', href: `#/s/${p.setor}`, onclick: () => falha.remove() }, `Ir direto a ${CURTOS[p.setor]}`) : null));
    p.el.append(falha);
  }
}

// ---------------------------------------------------------------------------------------------------------------
/**
 * Monta o palco na Central: vista aérea em repouso, giro, Explorar, qualidade. `aoExplorar` recebe a promessa da
 * tomada; ao fim, a Central entra no "ambiente de operações" (setores em destaque sobre a cena).
 */
export function palcoCentral({ aoFimExplorar } = {}) {
  const p = obterPalco();
  const area = h('div', { class: 'palco-toque', 'data-teste': 'area-giro' });
  const explorar = h('button', { class: 'btn-explorar', type: 'button', 'data-teste': 'explorar', onclick: async () => {
    const sinal = novaTrajetoria();
    p.el.classList.add('explorando');
    anunciar('Explorar: a câmera desce entre os quatro blocos.');
    await p.vista.girarPara(0, { duracao: 300 });
    if (sinal.aborted) return;
    const r = p.vista.tocarTomada ? await p.vista.tocarTomada('explorar', { cancelar: sinal }) : await p.vista.tocar('explorar', { cancelar: sinal });
    p.el.classList.remove('explorando');
    if (r === 'cancelado') return;
    p.estado = 'operacoes'; p.el.classList.add('operacoes');
    anunciar('Você está entre os blocos. Escolha um setor.');
    aoFimExplorar?.();
  } }, icone('avancar', { tamanho: 18 }), 'Explorar');
  const sair = h('button', { class: 'btn-aerea', type: 'button', 'data-teste': 'voltar-aerea', onclick: () => irCentral() }, 'Vista aérea');
  const ui = h('div', { class: 'palco-ui' }, controlesGiro(area), h('div', { class: 'palco-acoes' }, explorar, sair, seletorQualidade()));
  p.aoMontar = () => {
    const foraDaAerea = p.estado !== 'central';
    novaTrajetoria();
    limparPalco(p);
    exploracao.limpar();
    p.el.append(area, ui);
    p.el.classList.remove('operacoes', 'explorando'); delete p.el.dataset.setor;
    p.estado = 'central'; p.setor = null; p.anterior = null;
    p.vista.repouso?.();
    if (foraDaAerea) p.vista.irParaInicio ? p.vista.irParaInicio() : p.vista.girarPara(0, { duracao: 0 });
  };
  return h('div', { class: 'palco-lugar', 'data-palco': '' });
}

/**
 * Portaria e zeladoria: a mesma identidade de entrada (o condomínio em 360°, com giro), sem setores nem Explorar —
 * só as ações e os dados permitidos ao perfil ficam abaixo da cena.
 */
export function palcoEquipe() {
  const p = obterPalco();
  const area = h('div', { class: 'palco-toque', 'data-teste': 'area-giro' });
  const ui = h('div', { class: 'palco-ui' }, controlesGiro(area));
  p.aoMontar = () => {
    novaTrajetoria();
    limparPalco(p);
    p.el.append(area, ui);
    p.el.classList.remove('operacoes', 'explorando'); delete p.el.dataset.setor;
    p.estado = 'central'; p.setor = null;
    p.vista.repouso?.();
  };
  return h('div', { class: 'palco-lugar', 'data-palco': '' });
}

/** Coloca o palco único no lugar reservado pela tela que acabou de entrar e inicia o que ela pediu. */
export function encaixarPalco(raiz) {
  const lugar = raiz?.querySelector?.('[data-palco]');
  // tela sem palco (ex.: um registro): a ficha do Jurídico e afins saem junto com a cena
  if (!lugar) { palco?.controle?.abort(); if (palco?.extra) { palco.extra.destruir?.(); palco.extra = null; } return; }
  if (!palco) return;
  lugar.prepend(palco.el);
  const f = palco.aoMontar; palco.aoMontar = null;
  f?.();
}

/** Volta à vista aérea inicial (repouso da Central). */
export function irCentral() {
  const p = obterPalco();
  novaTrajetoria();
  p.estado = 'central'; p.setor = null;
  p.el.classList.remove('operacoes', 'explorando');
  p.vista.repouso?.();
  p.vista.irParaInicio ? p.vista.irParaInicio() : p.vista.girarPara(0, { duracao: 0 });
}

/**
 * Chegada a um setor a partir da Central: toca a tomada do setor (cancela a anterior), compõe título e dado com o
 * movimento e resolve quando a câmera estabiliza.
 */
export async function chegarAoSetor(setor, { titulo }) {
  const p = obterPalco();
  const sinal = novaTrajetoria();
  p.setor = setor; p.estado = 'setor';
  p.el.dataset.setor = setor;
  titulo?.classList.remove('entrou'); void titulo?.offsetWidth; titulo?.classList.add('entrando');
  let nome = p.anterior === 'manutencoes' && setor === 'obras' ? 'manutencoes-obras' : `chegada-${setor}`;
  const a = ativosAtuais();
  if (!p.vista.tocarTomada && a && !a.tomadas?.[nome]?.video && nome === 'manutencoes-obras') nome = 'chegada-obras'; // sem o vídeo da passagem
  p.anterior = setor;
  // 3D em alta: a chegada parte da pose atual (visor3d). Leve: salas pelo arco pré-renderizado do ângulo atual + trecho
  // comum; Jurídico e Obras giram até o ângulo de partida das tomadas; Financeiro (estúdio) e a passagem
  // Manutenções → Obras (começa na sala) tocam direto.
  const tomada = p.vista.tocarTomada ? p.vista.tocarTomada(nome, { cancelar: sinal, setor })
    : SALAS_SETOR.has(setor) && nome === `chegada-${setor}` ? p.vista.chegarSala(setor, { cancelar: sinal })
      : DA_ORBITA.has(nome) ? p.vista.chegarDaOrbita(nome, { cancelar: sinal })
        : p.vista.tocar(nome, { cancelar: sinal });
  // O foco de leitura vem só do pouso real — mesmo que chegue depois do teto abaixo — e nunca de uma conclusão
  // interrompida (sinal abortado: outro setor, Explorar, Central) nem de um vídeo substituído ou que não terminou.
  tomada.then((r) => { if (POUSO.has(r) && !sinal.aborted) { titulo?.classList.add('entrou'); focarLeitura(titulo, { sinal, setor, tomada: nome }); } }, () => {});
  // teto: mesmo se a tomada não terminar (troca de qualidade, vídeo travado), título e lista aparecem
  const r = await Promise.race([tomada, new Promise((ok) => setTimeout(() => ok('tempo'), 15000))]);
  if (sinal.aborted) return 'cancelado';
  titulo?.classList.add('entrou');
  return r === 'cancelado' ? 'interrompido' : r;
}

// ---------------------------------------------------------------------------------------------------------------
// CHEGADA A UM SETOR: o palco sobe ao cabeçalho do setor. Título e dado principal entram com o movimento; a lista
// operacional entra quando a câmera estabiliza (ou em 2,5 s, se um ativo visual atrasar: os controles não esperam a
// cena). Na área de exploração (só nela) o gesto lateral, as setas e os botões ‹ › trazem o setor vizinho; a ordem dos
// cinco fica à vista. `acoes` (atalhos para as seções do setor) ficam junto do título, na zona limpa do quadro, nítidas
// e tocáveis. `navegacao: false` (equipe, que só tem Manutenções): sem a ordem dos cinco, sem troca de setor e sem a
// escolha de qualidade.
const CONTROLES_SEM_CENA = 2500;
const SALAS_SETOR = new Set(['administrativo', 'manutencoes']);
const DA_ORBITA = new Set(['chegada-juridico', 'chegada-obras']);
export function heroiSetor(setor, { conteudo, dado, acoes, navegacao = true } = {}) {
  const p = obterPalco();
  const i = ORDEM.indexOf(setor);
  const vizinho = (d) => ORDEM[(i + d + ORDEM.length) % ORDEM.length];
  // Passo a partir do destino mais recente (não do setor desta tela): toques seguidos antes da troca somam.
  const ir = (d) => {
    if (!navegacao) return;
    const k = ORDEM.indexOf(/^#\/s\/([a-z]+)/.exec(location.hash)?.[1]);
    location.hash = `#/s/${ORDEM[((k >= 0 ? k : i) + d + ORDEM.length) % ORDEM.length]}`;
  };
  const titulo = h('div', { class: 'chegada', 'data-teste': 'chegada-setor' },
    navegacao ? h('span', { class: 'chegada-ordem' }, `${i + 1} de 5`) : null,
    h('h1', { class: 'chegada-nome' }, NOMES[setor]),
    h('div', { class: 'chegada-dado', 'data-teste': 'dado-setor' }, dado ?? ''),
    acoes?.length ? h('nav', { class: 'chegada-acoes', 'aria-label': `Atalhos de ${CURTOS[setor]}`, 'data-teste': 'acoes-chegada' },
      acoes.map((a) => h('a', { class: 'chegada-acao', href: a.href, 'data-teste': a.teste }, a.rotulo))) : null);
  const area = h('div', navegacao
    ? { class: 'palco-toque exploracao', 'data-teste': 'area-exploracao', tabindex: '0', role: 'group',
        'aria-roledescription': 'área de exploração', 'aria-label': `${NOMES[setor]}, setor ${i + 1} de 5. Setas esquerda e direita trocam de setor.` }
    : { class: 'palco-toque exploracao', 'data-teste': 'area-exploracao', role: 'img', 'aria-label': NOMES[setor] });
  area.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { ir(-1); e.preventDefault(); } else if (e.key === 'ArrowRight') { ir(1); e.preventDefault(); }
  });
  // Gesto lateral (dedo ou mouse) restrito à área de exploração.
  let ini = null;
  let toques = 0;
  area.addEventListener('pointerdown', (e) => { toques++; if (!navegacao || !e.isPrimary || toques > 1) { ini = null; p.cena.style.removeProperty('--arrasto'); return; } ini = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
  const menos = () => { toques = Math.max(0, toques - 1); };
  area.addEventListener('pointerup', menos); area.addEventListener('pointercancel', menos);
  area.addEventListener('pointermove', (e) => {
    if (!ini || e.pointerId !== ini.id) return;
    const dx = e.clientX - ini.x;
    if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(e.clientY - ini.y)) { area.setPointerCapture?.(e.pointerId); p.cena.style.setProperty('--arrasto', `${Math.max(-1, Math.min(1, dx / area.clientWidth))}`); }
  });
  const soltar = (e) => {
    if (!ini || e.pointerId !== ini.id) return;
    const dx = e.clientX - ini.x; ini = null; p.cena.style.removeProperty('--arrasto');
    if (Math.abs(dx) > Math.min(90, area.clientWidth * 0.18)) ir(dx < 0 ? 1 : -1);
  };
  area.addEventListener('pointerup', soltar); area.addEventListener('pointercancel', () => { ini = null; p.cena.style.removeProperty('--arrasto'); });
  const nav = navegacao ? h('nav', { class: 'setores-nav', 'aria-label': 'Setores, em ordem' },
    h('button', { class: 'giro-btn', type: 'button', 'aria-label': `Setor anterior: ${NOMES[vizinho(-1)]}`, 'data-teste': 'setor-anterior', onclick: () => ir(-1) }, icone('seta-esquerda', { tamanho: 20 })),
    h('ol', {}, ORDEM.map((s, k) => h('li', {}, h('a', { href: `#/s/${s}`, 'aria-current': s === setor ? 'page' : null, 'data-setor': s, 'data-teste': `nav-${s}` },
      h('span', { class: 'ponto', 'aria-hidden': 'true' }), h('span', { class: 'nome' }, `${k + 1}. ${CURTOS[s]}`))))),
    h('button', { class: 'giro-btn', type: 'button', 'aria-label': `Próximo setor: ${NOMES[vizinho(1)]}`, 'data-teste': 'setor-proximo', onclick: () => ir(1) }, icone('avancar', { tamanho: 20 }))) : null;
  const ui = navegacao ? h('div', { class: 'palco-ui' }, h('div', { class: 'palco-acoes' }, seletorQualidade())) : null;
  const heroi = h('div', { class: `heroi-setor${navegacao ? '' : ' sem-navegacao'}`, 'data-setor': setor }, h('div', { class: 'palco-lugar', 'data-palco': '' }, titulo), nav);
  // Já estava neste setor (volta de um registro, outra seção): sem nova chegada, mesmo enquadramento.
  const mesmo = p.setor === setor && p.estado === 'setor';
  if (conteudo) conteudo.classList.add(mesmo ? 'pronto' : 'aguardando');
  exploracao.gravar({ setor, qualidade: qualidade.ler() });
  p.aoMontar = async () => {
    limparPalco(p);
    p.el.append(area);
    if (ui) p.el.append(ui);
    // faixa dos setores estreita (celular): o setor atual à vista, no meio da faixa
    const ol = nav?.querySelector('ol'), atual = ol?.querySelector('[aria-current]');
    if (atual && ol.scrollWidth > ol.clientWidth) {
      const a = atual.getBoundingClientRect(), o = ol.getBoundingClientRect();
      ol.scrollLeft += a.left + a.width / 2 - (o.left + o.width / 2);
    }
    p.el.classList.remove('operacoes', 'explorando');
    p.el.dataset.setor = setor;
    if (mesmo) {
      // a câmera já está pousada aqui: o estado legível vem junto com o quadro de repouso
      const sinal = novaTrajetoria();
      titulo.classList.add('entrou'); p.vista.mostrarFinal?.(`chegada-${setor}`);
      focarLeitura(titulo, { sinal, setor, tomada: `chegada-${setor}` });
    } else {
      const chegada = chegarAoSetor(setor, { titulo });
      const sinal = p.controle.signal;
      // ativo visual atrasado (vídeo, cena 3D): a lista e as ações não esperam o teto da tomada
      const cedo = setTimeout(() => { if (!sinal.aborted) conteudo?.classList.replace('aguardando', 'pronto'); }, CONTROLES_SEM_CENA);
      const r = await chegada;
      clearTimeout(cedo);
      if (r === 'cancelado') return;
    }
    conteudo?.classList.replace('aguardando', 'pronto');
    if (!mesmo) anunciar(`${NOMES[setor]}. ${titulo.querySelector('.chegada-dado')?.textContent ?? ''}`);
    if (setor === 'juridico' && document.contains(p.el)) {
      // Jurídico: seleção de unidades e busca por bloco/apartamento sobre a mesma cena (só depois da chegada)
      const { montarJuridico } = await import('./juridico360.js');
      if (p.setor !== 'juridico' || p.extra) return;
      p.extra = montarJuridico(p, { manifesto: lerManifesto, formato: formatoTela, tema, novaTrajetoria, anunciar });
    }
  };
  return heroi;
}

/** Barra dos registros: voltar à exploração (setor e enquadramento) ou ir à vista aérea da Central. */
export function retornoExploracao(setor) {
  const v = exploracao.ler();
  const alvo = v?.setor ?? setor;
  return h('nav', { class: 'retorno-exploracao', 'aria-label': 'Voltar', 'data-teste': 'retorno-exploracao' },
    h('a', { class: 'btn', href: `#/s/${alvo}`, 'data-teste': 'voltar-exploracao' }, icone('seta-esquerda', { tamanho: 18 }), 'Voltar à exploração'),
    h('a', { class: 'btn', href: '#/', 'data-teste': 'ir-central', onclick: () => irCentral() }, 'Ir à Central'));
}
