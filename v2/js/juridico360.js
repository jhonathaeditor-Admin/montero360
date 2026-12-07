// Jurídico sobre a Central 360°: os mesmos blocos, coordenadas e orientações da cena. Dois caminhos equivalentes levam
// à MESMA unidade (mesma identificação B<bloco>-<apto> do cadastro em js/cena/unidades.mjs):
//   • seleção visual — tocar um bloco aproxima a câmera dele; tocar uma unidade na fachada a seleciona;
//   • busca direta — bloco + apartamento: a câmera vai ao bloco, à face certa, aproxima o pavimento e destaca a unidade.
// O histórico é exclusivo do síndico e só é carregado depois da seleção. A busca funciona mesmo sem o 3D (sem cena,
// a ficha abre do mesmo jeito).
//
// Seleção arquitetônica (igual no modo leve e no 3D em alta): a unidade escolhida vira UMA silhueta — o contorno
// externo da união das faces dela voltadas para a câmera (fachadas e retornos dos recuos, unidades.mjs), sem as linhas
// internas entre trechos contíguos —, desenhada em SVG por cima da cena: filete violeta próprio da seleção, brilho
// externo estreito, preenchimento translúcido (as esquadrias continuam à vista) e um véu discreto sobre o entorno com
// um furo na forma da silhueta. Uma etiqueta curta ("B3 · 204") fica ancorada fora da unidade, num lado que cabe no
// palco e não cai sob a ficha. A câmera (zoom do quadro no leve, pose no 3D) deixa a unidade na área que a ficha não
// cobre e reenquadra quando a ficha expande ou recolhe. No 3D em alta a silhueta é redesenhada a cada quadro em que a
// câmera muda (visor.projetarFaces + visor.aoQuadro).
//
// Oclusão (igual nos dois níveis, unidades.mjs: recortarFaces): a silhueta, o preenchimento, o furo do véu e as
// regiões tocáveis cobrem só a parte da unidade À VISTA — o próprio bloco (a saliência da escada nos fundos), os outros
// blocos visíveis e as coberturas das vagas ficam por cima. Os pilares das coberturas (10 cm; na tela, de 1,5 a 6 px)
// não recortam a silhueta, que continua UMA peça com um filete só: os que ficam na frente da unidade mascaram a camada
// de seleção inteira (preenchimento, filete, brilho, contorno tracejado e guia) — o pixel do pilar fica com a cor do
// pilar, com 1 px de folga de cada lado, e o filete só se interrompe onde o pilar cruza o perímetro. O véu não é
// mascarado: o furo dele é a silhueta (o pilar dentro dela fica como na cena; fora, escurece com o entorno). Se a
// unidade fica quase toda escondida nesta vista, o contorno inteiro aparece tracejado (linha de "oculto", sem
// preenchimento) e a ficha avisa numa linha discreta.
//
// Área livre: o palco à vista menos a ficha (no estado em que ela vai parar), a busca e a barra de atalhos. Ela nunca
// avança sobre a ficha: com pouco espaço, a ficha recolhe e a unidade fica menor. Em paisagem baixa (celular deitado,
// janela baixa) a busca sobe para a linha do seletor de qualidade e a ficha vira painel lateral, como no computador.
import { dados as lerDados, sb } from './api.js';
import { ehSindico } from './estado.js';
import { h, brl, dataBR, selo, toastErro } from './ui.js';
import { icone } from './icones.js';
import { movimentoReduzido } from './arte.js';
import { itemLista } from './molde.js';
import { regioesDasUnidades, localizar, facesVisiveis, contornoDaUniao, areaPoligono, oclusoresDaCena, recortarFaces, separarPilares } from './cena/unidades.mjs';
import { projetor, acomodacao } from './cena/projecao.mjs';

const NS = 'http://www.w3.org/2000/svg';
const CATEGORIA = { barulho: 'Barulho', animais: 'Animais', estacionamento: 'Estacionamento', conduta: 'Conduta', outros: 'Outros' };
const STATUS = { aberta: ['Aberta', 'ambar'], notificada: ['Notificada', 'ouro'], multada: ['Multada', 'verm'], resolvida: ['Resolvida', 'verde'] };
const FACE = { frente: 'fachada de entrada', fundos: 'fachada dos fundos' };
const MARGEM = 10;        // px entre a unidade (ou a etiqueta) e as bordas da área livre
const AFASTAMENTO = 14;   // px entre a silhueta e a etiqueta (o filete-guia cobre essa distância)
const ZOOM_MAX = 3;       // aproximação máxima do quadro leve
const VISIVEL_MIN = 0.6;  // abaixo desta fração à vista: contorno inteiro tracejado e aviso na ficha
const ESMAECER = 56;      // px de tela: a borda descoberta do quadro leve esmaece no fundo do tema
// celular deitado ou janela baixa: a busca sobe para a linha do seletor de qualidade e a ficha vira painel lateral
// (a mesma condição de juridico360.css)
const PAISAGEM_BAIXA = '(orientation: landscape) and (max-height: 500px)';
const paisagemBaixa = () => typeof matchMedia === 'function' && matchMedia(PAISAGEM_BAIXA).matches;
/** A ficha é painel lateral (computador, paisagem baixa) ou folha inferior (celular em pé)? */
const fichaLateral = () => innerWidth >= 760 || paisagemBaixa();

let cadastro = null; // { dados, unidades, oclusores }
async function carregarCadastro() {
  cadastro ??= fetch(new URL('../cena/dados/condominio.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then((d) => ({ dados: d, unidades: regioesDasUnidades(d), oclusores: oclusoresDaCena(d) }))
    .catch(() => { cadastro = null; return null; });
  return cadastro;
}
/**
 * Faces da unidade à vista na pose de um quadro leve, recortadas pelo que fica na frente (o próprio bloco e as
 * coberturas das vagas; os outros blocos ficam escondidos nas tomadas do Jurídico), e os pilares das coberturas na
 * frente dela (`pilares`: os pontos de cada um, para a máscara da seleção). As poses leves são fixas: guardado.
 */
const recortes = new Map();
function recorteLeve(c, u, pose) {
  const chave = `${u.id}|${pose.pos.map((v) => v.toFixed(3)).join(',')}`;
  let r = recortes.get(chave);
  if (!r) {
    const faces = facesVisiveis(u, pose.pos);
    const oc = c.oclusores.filter((o) => o.tipo !== 'torre' || o.bloco === u.bloco);
    const { pecas, area } = recortarFaces(faces, pose.pos, oc);
    r = { faces, ...separarPilares(pecas), area };
    if (recortes.size > 600) recortes.clear();
    recortes.set(chave, r);
  }
  return r;
}
/** Texto discreto da ficha quando a unidade está quase toda escondida nesta vista (ou null). */
function textoOculta(area) {
  if (!area?.total || area.visivel / area.total >= VISIVEL_MIN) return null;
  const quem = (area.escondida?.cobertura ?? 0) >= (area.escondida?.torre ?? 0) ? 'da cobertura das vagas' : 'do próprio bloco';
  return `${area.visivel / area.total < 0.15 ? 'Quase toda' : 'Em boa parte'} atrás ${quem} nesta vista (contorno tracejado).`;
}
/** Sem o cadastro da cena (falha de rede), a busca textual continua: valida pela regra das pranchas (101 a 808). */
function unidadePelaRegra(bloco, apto) {
  const b = Number(bloco), a = String(apto).replace(/\D/g, '').replace(/^0+/, '');
  if (!(b >= 1 && b <= 4) || !/^[1-8]0[1-8]$/.test(a)) return null;
  const final = Number(a.slice(-1)), pavimento = Number(a[0]);
  return { id: `B${b}-${a}`, bloco: b, apto: a, pavimento, final: `0${final}`, face: final % 2 ? 'fundos' : 'frente', quads: [], faces: [], semCena: true };
}
const nomeVista = (u) => `juridico-ir-B${u.bloco}-${u.face}`;
const rotulo = (u) => `Bloco ${u.bloco} · Apto ${u.apto}`;
const etiquetaCurta = (u) => `B${u.bloco} · ${u.apto}`;

const svgEl = (tag, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
  return e;
};
const caminho = (pts) => (pts?.length ? `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z` : '');
const cruza = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const contido = (a, b) => a.x0 >= b.x0 - 0.5 && a.x1 <= b.x1 + 0.5 && a.y0 >= b.y0 - 0.5 && a.y1 <= b.y1 + 0.5;
const caixaDe = (pts) => {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};
const suave = (t) => t * t * (3 - 2 * t);
/** O ponto [x, y] está dentro do polígono [[x, y], …]? (paridade dos cruzamentos de um raio horizontal) */
const dentroPoligono = ([x, y], pol) => {
  let dentro = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const [xi, yi] = pol[i], [xj, yj] = pol[j];
    if ((yi > y) !== (yj > y) && x < xi + ((y - yi) * (xj - xi)) / (yj - yi)) dentro = !dentro;
  }
  return dentro;
};

/**
 * Monta a camada do Jurídico no palco. `palco` = objeto de central360.obterPalco(); `ctx` dá acesso ao manifesto e à
 * troca de trajetória. Devolve { destruir, localizar(bloco, apto) }.
 */
export function montarJuridico(palco, ctx) {
  const camada = h('div', { class: 'juridico-camada', 'data-teste': 'juridico-camada' });
  // regiões tocáveis (blocos e unidades): acompanham o zoom do quadro leve, como a imagem
  const svg = svgEl('svg', { class: 'juridico-alvos' });
  const selecao = criarSelecao();
  camada.append(svg, selecao.svg, selecao.etiqueta);
  const aviso = h('p', { class: 'juridico-aviso', role: 'status', hidden: true });
  const bloco = h('select', { 'aria-label': 'Bloco', 'data-teste': 'busca-bloco' }, [1, 2, 3, 4].map((b) => h('option', { value: String(b) }, `Bloco ${b}`)));
  const apto = h('input', { 'aria-label': 'Apartamento', placeholder: 'Apto', inputmode: 'numeric', autocomplete: 'off', maxlength: '4', 'data-teste': 'busca-apto' });
  const busca = h('form', { class: 'juridico-busca', role: 'search', 'aria-label': 'Localizar unidade', onsubmit: (e) => { e.preventDefault(); buscar(); } },
    bloco, apto, h('button', { class: 'btn primario', type: 'submit', 'data-teste': 'busca-localizar' }, 'Localizar'));
  // rótulo longo e curto: no celular, com uma unidade escolhida, os dois botões sobem para a linha do seletor de qualidade
  const todos = h('button', { class: 'btn', type: 'button', hidden: true, 'data-teste': 'juridico-todos', 'aria-label': 'Todos os blocos', onclick: () => voltarVisao() },
    h('span', { class: 'longo' }, 'Todos os blocos'), h('span', { class: 'curto', 'aria-hidden': 'true' }, 'Blocos'));
  const virarLongo = h('span', { class: 'longo' }), virarCurto = h('span', { class: 'curto', 'aria-hidden': 'true' });
  const virar = h('button', { class: 'btn', type: 'button', hidden: true, 'data-teste': 'juridico-virar', onclick: () => virarFace() }, virarLongo, virarCurto);
  const navegar = h('div', { class: 'juridico-navegar' }, todos, virar);
  const barra = h('div', { class: 'juridico-barra' }, busca, navegar, aviso);
  const ficha = criarFicha();
  palco.el.append(camada, barra);
  document.body.append(ficha.el);

  const est = { vista: 'chegada-juridico', bloco: null, face: null, sel: null, zoom: null, adquirida: null, aspecto: null, padrao: null, lateral: fichaLateral() };
  let fim = false;

  const leve = () => palco.vista.modo !== 'alta';
  const alta = () => !leve() && typeof palco.vista.projetarFaces === 'function';
  const imagem = () => palco.cena.querySelector('.vista-quadro.sobre.pronto') ?? palco.cena.querySelector('.vista-quadro');
  async function poseDe(nome) {
    const m = await ctx.manifesto();
    const f = ctx.formato(), t = ctx.tema();
    const pose = m?.leve?.[t]?.[f]?.poses?.[nome] ?? null;
    if (pose?.aspecto) est.aspecto = pose.aspecto;
    return pose;
  }
  function textoVirar(face) {
    virar.setAttribute('aria-label', face === 'frente' ? 'Ver os fundos' : 'Ver a entrada');
    virarLongo.textContent = face === 'frente' ? 'Ver os fundos' : 'Ver a entrada';
    virarCurto.textContent = face === 'frente' ? 'Fundos' : 'Entrada';
  }

  function mostrarAviso(texto) { aviso.textContent = texto ?? ''; aviso.hidden = !texto; }

  // --- zoom do quadro leve -------------------------------------------------------------------------------------
  // No espaço da IMAGEM inteira (iw × ih: a imagem na escala do object-fit, antes do recorte): tela = k·p + T. O
  // recorte (object-position, variável --jur-recorte) acompanha a janela visível, então a imagem toda serve — não só a
  // parte que o CSS mostra por padrão (palco largo e baixo). As regiões tocáveis são desenhadas nesse mesmo espaço
  // (translate T, scale k). Se a unidade só cabe na área livre descobrindo a borda do quadro, a borda descoberta
  // esmaece no fundo do tema (classe jur-borda; --jur-esmaecer-*).
  function medidasQuadro(aspecto = est.aspecto) {
    const img = imagem();
    if (!img || !aspecto) return null;
    const W = img.clientWidth, H = img.clientHeight, s = Math.max(W / aspecto, H);
    if (!W || !H) return null;
    return { img, W, H, iw: aspecto * s, ih: s };
  }
  const lerPosicao = (img) => (getComputedStyle(img).objectPosition || '50% 50%').split(' ').map((v) => { const n = parseFloat(v) / 100; return Number.isFinite(n) ? n : 0.5; });
  /** Recorte padrão (o do CSS, sem o nosso): [ex, ey] = canto do quadro dentro da imagem. */
  function recortePadrao(m) {
    if (!palco.el.classList.contains('jur-recorte')) est.padrao = lerPosicao(m.img);
    const [px, py] = est.padrao ?? [0.5, 0.5];
    return [(m.iw - m.W) * px, (m.ih - m.H) * py];
  }
  /** Do zoom (k, T) no espaço da imagem: o recorte que contém a janela visível, a translação do quadro e a borda descoberta. */
  function realizar(m, k, Tx, Ty) {
    const [e0x, e0y] = recortePadrao(m);
    const eixo = (T, lado, total, e0) => {
      if (total - lado < 0.5) return 0;
      const w0 = Math.max(0, -T / k), w1 = Math.min(total, (lado - T) / k);
      let lo = Math.max(0, w1 - lado), hi = Math.min(total - lado, w0);
      if (lo > hi) lo = hi = Math.min(total - lado, Math.max(0, (w0 + w1 - lado) / 2));
      return Math.min(hi, Math.max(lo, e0));
    };
    const ex = eixo(Tx, m.W, m.iw, e0x), ey = eixo(Ty, m.H, m.ih, e0y);
    const tx = Tx + k * ex, ty = Ty + k * ey;
    const borda = { e: Math.max(0, tx), d: Math.max(0, m.W - (tx + k * m.W)), c: Math.max(0, ty), b: Math.max(0, m.H - (ty + k * m.H)) };
    return { k, Tx, Ty, ex, ey, tx, ty, borda, px: m.iw - m.W > 0.5 ? ex / (m.iw - m.W) : 0.5, py: m.ih - m.H > 0.5 ? ey / (m.ih - m.H) : 0.5 };
  }
  /** Aplica um zoom de realizar() (ou nenhum: null). */
  function zoom(z) {
    est.zoom = z ?? null;
    const el = palco.cena, pe = palco.el;
    if (!z) {
      el.style.translate = ''; el.style.scale = '';
      pe.classList.remove('jur-recorte', 'jur-borda'); pe.style.removeProperty('--jur-recorte');
      for (const l of ['e', 'd', 'c', 'b']) pe.style.removeProperty(`--jur-esmaecer-${l}`);
    } else {
      pe.classList.add('jur-recorte'); pe.style.setProperty('--jur-recorte', `${(z.px * 100).toFixed(3)}% ${(z.py * 100).toFixed(3)}%`);
      el.style.transformOrigin = '0 0'; el.style.translate = `${z.tx.toFixed(2)}px ${z.ty.toFixed(2)}px`; el.style.scale = String(z.k);
      const b = z.borda;
      pe.classList.toggle('jur-borda', b.e + b.d + b.c + b.b > 0.5);
      for (const [l, v] of Object.entries(b)) pe.style.setProperty(`--jur-esmaecer-${l}`, `${v > 0.5 ? (ESMAECER / z.k).toFixed(1) : 0}px`);
    }
    transformarAlvos();
  }
  /** As regiões tocáveis (espaço da imagem) acompanham o zoom; sem zoom, o recorte padrão. */
  function transformarAlvos() {
    const z = est.zoom;
    let k = 1, tx = 0, ty = 0;
    if (z) ({ k, Tx: tx, Ty: ty } = z);
    else { const m = medidasQuadro(); if (m) { const [ex, ey] = recortePadrao(m); tx = -ex; ty = -ey; } }
    svg.style.transformOrigin = '0 0';
    svg.style.translate = tx || ty ? `${tx.toFixed(2)}px ${ty.toFixed(2)}px` : '';
    svg.style.scale = k === 1 ? '' : String(k);
  }
  // Zoom do quadro leve com uma transição curta (a silhueta acompanha quadro a quadro); pronto em movimento reduzido.
  let animZoom = 0, fimZoom = null;
  /** Interrompe a transição de zoom em curso (a promessa dela se resolve: quem esperava segue ou desiste). */
  function pararZoom() { cancelAnimationFrame(animZoom); animZoom = 0; const f = fimZoom; fimZoom = null; f?.(); }
  /** Vai ao zoom `alvo` ({ k, Tx, Ty } no espaço da imagem) ou, com null, volta ao quadro inteiro sem zoom. */
  function zoomPara(alvo, { duracao = 360 } = {}) {
    pararZoom();
    const m = medidasQuadro();
    if (!m) { zoom(null); redesenharSelecao(); return Promise.resolve(); }
    const [e0x, e0y] = recortePadrao(m);
    const id = { k: 1, Tx: -e0x, Ty: -e0y };
    const para = alvo ?? id, de = est.zoom ?? id;
    const final = () => zoom(alvo ? realizar(m, para.k, para.Tx, para.Ty) : null);
    if (movimentoReduzido() || !duracao || (Math.abs(de.k - para.k) < 1e-3 && Math.abs(de.Tx - para.Tx) < 0.5 && Math.abs(de.Ty - para.Ty) < 0.5)) {
      final(); redesenharSelecao(); return Promise.resolve();
    }
    const t0 = performance.now();
    return new Promise((ok) => {
      fimZoom = ok;
      const passo = (agora) => {
        const t = Math.min(1, (agora - t0) / duracao), w = suave(t);
        if (t < 1) zoom(realizar(m, de.k + (para.k - de.k) * w, de.Tx + (para.Tx - de.Tx) * w, de.Ty + (para.Ty - de.Ty) * w)); else final();
        redesenharSelecao();
        if (t < 1 && !fim) animZoom = requestAnimationFrame(passo); else { animZoom = 0; fimZoom = null; ok(); }
      };
      animZoom = requestAnimationFrame(passo);
    });
  }

  // --- área livre: o palco à vista menos a ficha (no estado em que ela vai parar), a busca e a barra de atalhos ---
  /** Fim do palco à vista (px de viewport): a janela e, no celular, a barra de atalhos fixa embaixo. */
  function fundoVisivel() {
    let y = innerHeight;
    const at = document.querySelector('nav.atalhos')?.getBoundingClientRect();
    if (at?.height && at.top > innerHeight * 0.5) y = Math.min(y, at.top);
    return y;
  }
  function areaLivre() {
    const P = palco.el.getBoundingClientRect(), W = P.width, H = P.height;
    const a = { x0: MARGEM, y0: MARGEM, x1: W - MARGEM, y1: H - MARGEM, W, H };
    a.y0 = Math.max(a.y0, -P.top + MARGEM);
    a.y1 = Math.min(a.y1, fundoVisivel() - P.top - MARGEM);
    const lateral = fichaLateral(), f = ficha.retanguloFinal();
    if (f && f.left < P.right && f.top < P.bottom && f.bottom > P.top) {
      if (lateral) a.x1 = Math.min(a.x1, f.left - P.left - 2 * MARGEM);
      else a.y1 = Math.min(a.y1, f.top - P.top - MARGEM);
    }
    if (innerWidth < 760) {
      // no alto: a linha do seletor de qualidade (com os botões de navegação)
      const ui = palco.el.querySelector('.palco-ui')?.getBoundingClientRect();
      if (ui?.height) a.y0 = Math.max(a.y0, ui.bottom - P.top + 6);
    }
    // a barra da busca: no alto (celular, paisagem baixa) a área começa abaixo dela; embaixo (computador), termina acima
    if (!palco.el.classList.contains('ficha-expandida')) {
      const b = barra.getBoundingClientRect();
      if (b.height) {
        if (b.top - P.top < H * 0.5) a.y0 = Math.max(a.y0, b.bottom - P.top + MARGEM);
        else a.y1 = Math.min(a.y1, b.top - P.top - MARGEM);
      }
    }
    // espaço mínimo: NUNCA às custas da ficha ou da busca (a ficha recolhe antes; ver garantirEspaco). Se ainda faltar,
    // a faixa fica como está e o enquadramento afasta a unidade até ela caber.
    if (a.y1 - a.y0 < 8) a.y1 = a.y0 + 8;
    if (a.x1 - a.x0 < 8) a.x1 = a.x0 + 8;
    return a;
  }
  /** Celular em pé com a ficha expandida e a faixa livre baixa demais: a ficha recolhe (a unidade continua à vista). */
  function garantirEspaco() {
    if (fichaLateral() || !ficha.el.classList.contains('aberta')) return false;
    const a = areaLivre();
    if (a.y1 - a.y0 >= 90) return false;
    ficha.definirAberta(false);
    return true;
  }
  /** Ficha no palco (px do palco), no estado final, ou null. */
  function fichaNoPalco() {
    const f = ficha.retanguloFinal();
    if (!f) return null;
    const P = palco.el.getBoundingClientRect();
    return { x0: f.left - P.left, y0: f.top - P.top, x1: f.right - P.left, y1: f.bottom - P.top };
  }
  /** Obstáculos da etiqueta (palco, px): a ficha no estado final, a barra de atalhos e os controles sobre a cena. */
  function obstaculos() {
    const P = palco.el.getBoundingClientRect(), lista = [];
    const r = (b) => (b && b.width && b.height ? { x0: b.left - P.left - 4, y0: b.top - P.top - 4, x1: b.right - P.left + 4, y1: b.bottom - P.top + 4 } : null);
    const f = ficha.retanguloFinal();
    if (f) lista.push({ x0: f.left - P.left - 6, y0: f.top - P.top - 6, x1: f.right - P.left + 6, y1: f.bottom - P.top + 6, ficha: true });
    const fv = fundoVisivel();
    if (fv < P.bottom) lista.push({ x0: -1e4, y0: fv - P.top - 4, x1: 1e4, y1: 1e4, ficha: true }); // atalhos / fim da janela
    const expandida = palco.el.classList.contains('ficha-expandida');
    for (const el of [expandida ? null : busca, todos.hidden ? null : todos, virar.hidden ? null : virar, aviso.hidden ? null : aviso, ...palco.el.querySelectorAll('.palco-ui .qualidade, .palco-ui .giro-btn')]) {
      const b = el && r(el.getBoundingClientRect());
      if (b) lista.push(b);
    }
    return lista;
  }
  /**
   * Computador: a barra (embaixo, à esquerda) não passa por baixo da ficha lateral; sem largura para os rótulos
   * longos, os curtos ("Blocos", "Fundos"); se nem assim couber, a navegação passa para a linha de cima da busca.
   */
  function ajustarBarra() {
    const f = est.sel && innerWidth >= 760 && !paisagemBaixa() ? ficha.retanguloFinal() : null;
    if (!f) { barra.style.maxWidth = ''; barra.classList.remove('curta'); return; }
    const b = barra.getBoundingClientRect(), livre = f.left - b.left - 12;
    barra.style.maxWidth = `${Math.max(240, Math.round(livre))}px`;
    barra.classList.toggle('curta', livre < 700);
  }

  // --- regiões tocáveis (modo leve) ---
  let geracao = 0;
  async function desenhar() {
    const minha = ++geracao;
    const limpar = () => { svg.replaceChildren(); camada.querySelectorAll('.rotulo-bloco').forEach((n) => n.remove()); };
    if (!leve() || fim) { limpar(); return; }
    const pose = await poseDe(est.vista); const img = imagem();
    const c = pose && img ? await carregarCadastro() : null;
    if (minha !== geracao || fim) return; // outro desenho mais novo já está em curso
    const focado = document.activeElement?.dataset?.unidade ?? document.activeElement?.dataset?.teste;
    limpar();
    const m = pose && img && c ? medidasQuadro(pose.aspecto) : null;
    if (!m) return; // sem a vista pronta: a busca textual continua valendo
    const { unidades, dados } = c;
    // o SVG das regiões fica no espaço da IMAGEM inteira (transformarAlvos: recorte e zoom); os rótulos (HTML) ficam
    // no quadro sem zoom (a vista geral não se aproxima)
    const proj = projetor(pose, pose.aspecto);
    const naImagem = (p) => { const [uu, vv] = proj(p); return [uu * m.iw, vv * m.ih]; };
    transformarAlvos();
    if (est.vista === 'chegada-juridico') {
      const aco = acomodacao(img, pose.aspecto), tela = (p) => aco.paraTela(proj(p));
      const rotulos = [];
      for (const t of dados.torres) {
        const base = t.piso_terreo - 580.1, cantos = [], telhado = [], volume = [];
        for (const [sx, sz] of [[-6.1, -20.4], [6.1, -20.4], [6.1, 20.4], [-6.1, 20.4]]) {
          for (const y of [base, base + 22.9]) { cantos.push(naImagem([t.x + sx, y, t.z + sz])); volume.push(tela([t.x + sx, y, t.z + sz])); }
          telhado.push(tela([t.x + sx, base + 22.9, t.z + sz]));
        }
        const pol = alvo(caminho(envoltoria(cantos)), 'alvo bloco', `Bloco ${t.bloco}: ver as unidades`, () => irParaBloco(t.bloco, 'frente'), { focavel: false });
        pol.dataset.teste = `bloco-${t.bloco}`; svg.append(pol);
        const topo = tela([t.x, base + 22.9, t.z]); // centro do telhado: o rótulo fica sobre o próprio bloco
        // numa linha só: perto da borda direita a largura que sobra (left + translate −50%) quebraria "Bloco N" em duas
        const el = h('button', { class: 'rotulo-bloco', type: 'button', style: { left: `${topo[0]}px`, top: `${topo[1]}px`, whiteSpace: 'nowrap' }, 'data-teste': `rotulo-bloco-${t.bloco}`,
          onclick: () => irParaBloco(t.bloco, 'frente') }, `Bloco ${t.bloco}`);
        camada.append(el);
        rotulos.push({ el, topo, telhado, bloco: envoltoria(volume) });
      }
      acomodarRotulos(rotulos);
    } else {
      // uma região por unidade: só a parte à vista (recortada pelo próprio bloco e pelas coberturas das vagas), todas
      // as faces num caminho só (sem linhas internas); a unidade inteira escondida não tem região (só a busca a acha)
      for (const u of unidades) {
        if (u.bloco !== est.bloco) continue;
        const r = recorteLeve(c, u, pose);
        if (!r.pecas.length) continue;
        const d = r.pecas.map((q) => caminho(q.map(naImagem))).join('');
        const pol = alvo(d, 'alvo unidade', `${rotulo(u)}, ${u.pavimento}º pavimento, ${FACE[u.face]}`, () => selecionar(u, { origem: 'toque' }));
        pol.dataset.unidade = u.id; pol.dataset.teste = `unidade-${u.id}`;
        if (est.sel?.id === u.id) pol.setAttribute('aria-current', 'true');
        svg.append(pol);
      }
    }
    if (focado) (svg.querySelector(`[data-unidade="${focado}"][tabindex]`) ?? camada.querySelector(`[data-teste="${focado}"]`))?.focus();
  }
  /**
   * Rótulos dos blocos na vista geral: cada um nasce no centro do telhado do próprio bloco. Se ali ele cobre um
   * controle do palco (seletor de qualidade, busca, atalhos da chegada), o texto da chegada ou outro rótulo — no celular
   * os telhados ficam pequenos e próximos —, desliza para o ponto livre mais perto: de preferência ainda no telhado,
   * senão sobre o bloco, senão ao lado dele; sempre na parte do palco à vista. Quem cabe no próprio telhado se acomoda
   * primeiro; quem nasce sob um controle, por último, nas sobras. Roda a cada desenho (troca de vista, de quadro, de
   * tamanho da janela).
   */
  function acomodarRotulos(rotulos) {
    if (!rotulos.length) return;
    const P = palco.el.getBoundingClientRect();
    // os limites não dependem da rolagem da página: no computador e no celular deitado o palco rola com a página (um
    // desenho feito com a página rolada espremeria os rótulos na parte à vista — sob o cabeçalho — e eles ficariam ali
    // ao voltar ao topo); só no celular em pé o palco fica preso no alto e a barra de atalhos cobre o pé dele
    const preso = getComputedStyle(palco.el.closest('.palco-lugar') ?? palco.el).position === 'sticky';
    const lim = { x0: 4, y0: 4, x1: P.width - 4, y1: (preso ? Math.min(P.height, fundoVisivel() - P.top) : P.height) - 4 };
    // a barra da busca embaixo (celular em pé): abaixo dela a lista do setor sobe por cima do palco
    const b = barra.getBoundingClientRect();
    if (b.height && b.top - P.top >= P.height * 0.5) lim.y1 = Math.min(lim.y1, b.top - P.top - 4);
    const noPalco = (q, f) => ({ x0: q.left - P.left - f, y0: q.top - P.top - f, x1: q.right - P.left + f, y1: q.bottom - P.top + f });
    const duros = obstaculos().filter((o) => preso || o.x0 !== -1e4), moles = []; // sem a faixa 'fim da janela' (depende da rolagem)
    // a chegada (nome do setor e dado, sobre a cena, abaixo da camada): os atalhos dela são controles; o texto, leitura
    // que o rótulo evita quando há lugar
    const chegada = palco.el.parentElement?.querySelector('[data-teste="chegada-setor"]');
    const cs = chegada && getComputedStyle(chegada);
    if (cs && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.1) {
      for (const el of chegada.querySelectorAll('a, button')) { const q = el.getBoundingClientRect(); if (q.width && q.height) duros.push(noPalco(q, 4)); }
      const faixa = document.createRange(), andar = document.createTreeWalker(chegada, NodeFilter.SHOW_TEXT);
      for (let n = andar.nextNode(); n; n = andar.nextNode()) {
        if (!n.textContent.trim() || n.parentElement?.closest('a, button, .oculto-visual')) continue;
        faixa.selectNodeContents(n);
        for (const q of faixa.getClientRects()) if (q.width > 1 && q.height > 1) moles.push(noPalco(q, 4));
      }
    }
    const area = (a, o) => Math.max(0, Math.min(a.x1, o.x1) - Math.max(a.x0, o.x0)) * Math.max(0, Math.min(a.y1, o.y1) - Math.max(a.y0, o.y0));
    const FOLGA = 6; // px entre dois rótulos
    const ocupados = [];
    const caixaEm = (r, x, y) => ({ x0: x - r.w / 2, y0: y - r.h / 2, x1: x + r.w / 2, y1: y + r.h / 2 });
    // custo de um centro: a distância ao centro do telhado, mais o afastamento do bloco; colisões pesam muito mais
    const custo = (r, x, y, d) => {
      const k = caixaEm(r, x, y);
      const noBloco = dentroPoligono([x, y], r.bloco);
      let c = d + (dentroPoligono([x, y], r.telhado) ? 0 : noBloco ? 16 : 48);
      // fora do próprio bloco e sobre outro: o toque levaria a um bloco e o rótulo diria outro
      if (!noBloco && itens.some((o) => o !== r && dentroPoligono([x, y], o.bloco))) c += 120;
      let bate = 50 * (Math.max(0, lim.x0 - k.x0) + Math.max(0, k.x1 - lim.x1) + Math.max(0, lim.y0 - k.y0) + Math.max(0, k.y1 - lim.y1));
      for (const o of duros) bate += area(k, o);
      for (const o of ocupados) bate += area(k, o);
      if (bate) c += 1e5 + bate;
      let mole = 0;
      for (const o of moles) mole += area(k, o);
      if (mole) c += 200 + mole;
      return c;
    };
    const itens = rotulos.map((r) => ({ ...r, w: r.el.offsetWidth || 76, h: r.el.offsetHeight || 44 }));
    for (const r of itens) r.preso = duros.some((o) => cruza(caixaEm(r, r.topo[0], r.topo[1]), o)) ? 1 : 0;
    itens.sort((a, z) => a.preso - z.preso); // estável: na mesma situação, a ordem dos blocos
    for (const r of itens) {
      // anéis em volta do centro do telhado (4 px entre anéis, ~8 px entre pontos); para no primeiro anel que não
      // pode mais melhorar o melhor ponto achado
      let melhor = { x: r.topo[0], y: r.topo[1], c: custo(r, r.topo[0], r.topo[1], 0) };
      for (let raio = 4; raio <= 160 && melhor.c > raio; raio += 4) {
        const n = Math.ceil((2 * Math.PI * raio) / 8);
        for (let i = 0; i < n; i++) {
          const a = (2 * Math.PI * i) / n, x = r.topo[0] + raio * Math.cos(a), y = r.topo[1] + raio * Math.sin(a);
          const c = custo(r, x, y, raio);
          if (c < melhor.c) melhor = { x, y, c };
        }
      }
      r.el.style.left = `${melhor.x.toFixed(1)}px`; r.el.style.top = `${melhor.y.toFixed(1)}px`;
      const k = caixaEm(r, melhor.x, melhor.y);
      ocupados.push({ x0: k.x0 - FOLGA, y0: k.y0 - FOLGA, x1: k.x1 + FOLGA, y1: k.y1 + FOLGA });
    }
  }
  function alvo(d, classe, nome, acao, { focavel = true } = {}) {
    const p = svgEl('path', { d, class: classe });
    if (focavel) { p.setAttribute('role', 'button'); p.setAttribute('tabindex', '0'); p.setAttribute('aria-label', nome); } else p.setAttribute('aria-hidden', 'true');
    p.addEventListener('click', (e) => { e.stopPropagation(); acao(); });
    p.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); acao(); } });
    return p;
  }

  // --- silhueta da unidade selecionada (os dois níveis) ---
  /**
   * Polígonos de tela (palco, px) da unidade: `poligonos` = os pedaços À VISTA (recortados pelo que fica na frente),
   * `pilares` = os pilares das coberturas na frente dela (a envoltória de cada um na tela: a máscara da seleção),
   * `inteiras` = as faces voltadas para a câmera sem recorte, `area` (m²: total, visível, escondida por tipo) e as
   * âncoras 3D (só no 3D em alta). No 3D em alta os pilares vêm no fim de `poligonos` (marcados: separarPilares).
   */
  async function facesNaTela(u) {
    if (!u || u.semCena) return null;
    if (alta()) {
      const r = palco.vista.projetarFaces(u.id);
      if (!r) return null;
      const { pecas, pilares } = separarPilares(r.poligonos);
      return { poligonos: pecas, pilares: pilares.map(envoltoria), inteiras: r.inteiras ?? pecas, area: r.area ?? null, ancoras: r.ancoras };
    }
    if (!leve() || est.vista !== nomeVista(u)) return null;
    const pose = await poseDe(est.vista), c = await carregarCadastro();
    const m = pose && c ? medidasQuadro(pose.aspecto) : null;
    if (!m) return null;
    const proj = projetor(pose, pose.aspecto);
    let z = est.zoom;
    if (!z) { const [ex, ey] = recortePadrao(m); z = { k: 1, Tx: -ex, Ty: -ey }; }
    const tela = (p) => { const [uu, vv] = proj(p); return [z.k * uu * m.iw + z.Tx, z.k * vv * m.ih + z.Ty]; };
    const r = recorteLeve(c, u, pose);
    return { poligonos: r.pecas.map((q) => q.map(tela)), pilares: r.pilares.map((q) => envoltoria(q.map(tela))), inteiras: r.faces.map((f) => f.quad.map(tela)), area: r.area, ancoras: null };
  }
  let pedidoSel = 0;
  /** Redesenha a silhueta e a etiqueta da unidade já adquirida (câmera ou zoom mudaram); sem a animação de entrada. */
  async function redesenharSelecao({ aquisicao = false } = {}) {
    const u = est.sel;
    if (!u) { pedidoSel++; selecao.limpar(); return; }
    if (fim || (!aquisicao && est.adquirida !== u.id)) return; // ainda não adquirida: a aquisição desenha
    const meu = ++pedidoSel;
    const r = await facesNaTela(u);
    if (meu !== pedidoSel || fim || est.sel !== u) return;
    // a parte à vista: UMA peça (os pilares das coberturas não a cortam; pedaços soltos longe dela ficam de fora)
    const contorno = r?.poligonos.length ? contornoDaUniao(r.poligonos, { passo: 0.5, tolerancia: 0.8 }) : null;
    // quase toda escondida nesta vista: o contorno inteiro, tracejado (e o aviso discreto na ficha)
    const nota = textoOculta(r?.area);
    const inteiro = nota && r.inteiras?.length ? contornoDaUniao(r.inteiras, { passo: 0.5, tolerancia: 0.8 }) : null;
    ficha.nota(r ? nota : null);
    if (!contorno && !inteiro) { selecao.ocultar(); return; }
    const P = palco.el.getBoundingClientRect();
    selecao.desenhar(contorno, { W: P.width, H: Math.min(P.height, fundoVisivel() - P.top), Hpalco: P.height, unidade: u, aquisicao, ancoras3d: r.ancoras, obstaculos: obstaculos(), inteiro, pilares: r.pilares });
    if (aquisicao) est.adquirida = u.id;
  }
  // 3D em alta: a cada quadro desenhado (a câmera mudou), a silhueta acompanha — no mesmo quadro de animação
  let soltarQuadro = null;
  function ligarQuadros() {
    soltarQuadro?.(); soltarQuadro = null;
    if (alta() && palco.vista.aoQuadro) soltarQuadro = palco.vista.aoQuadro(() => { if (est.sel && est.adquirida === est.sel.id) redesenharSelecao(); });
  }

  // --- percursos ---
  async function irParaBloco(b, face, { unidade } = {}) {
    const sinal = ctx.novaTrajetoria();
    pararZoom(); zoom(null); mostrarAviso('');
    est.bloco = b; est.face = face; est.vista = `juridico-ir-B${b}-${face}`;
    todos.hidden = false; virar.hidden = false; textoVirar(face);
    svg.replaceChildren(); camada.querySelectorAll('.rotulo-bloco').forEach((n) => n.remove());
    if (est.sel && est.sel.face !== face) selecao.ocultar(); // a unidade escolhida fica do outro lado
    ctx.anunciar(`Bloco ${b}, ${FACE[face]}.`);
    if (palco.vista.irParaUnidade && unidade) { await palco.vista.irParaUnidade(unidade.id, { cancelar: sinal, livre: livreFracao() }); return !sinal.aborted; }
    const r = palco.vista.tocarTomada ? await palco.vista.tocarTomada(est.vista, { cancelar: sinal, setor: 'juridico' }) : await palco.vista.tocar(est.vista, { cancelar: sinal });
    if (sinal.aborted || r === 'cancelado') return false;
    await desenhar();
    redesenharSelecao();
    ctx.pousou?.(sinal, est.vista); // a câmera pousou no bloco: o título volta a ter o foco de leitura (sem unidade escolhida)
    return true;
  }
  function voltarVisao() {
    const sinal = ctx.novaTrajetoria(); pararZoom(); zoom(null);
    est.vista = 'chegada-juridico'; est.bloco = null; est.face = null;
    todos.hidden = true; virar.hidden = true;
    const r = palco.vista.tocarTomada ? palco.vista.tocarTomada('chegada-juridico', { setor: 'juridico', direto: true }) : palco.vista.mostrarFinal?.('chegada-juridico');
    fechar();
    Promise.resolve(r).then(() => ctx.pousou?.(sinal, 'chegada-juridico'));
  }
  function virarFace() { if (est.bloco) irParaBloco(est.bloco, est.face === 'frente' ? 'fundos' : 'frente'); }

  /** Área livre em frações do palco (para o 3D em alta: poseUnidade/desvio). */
  function livreFracao() {
    const a = areaLivre();
    return { x0: a.x0 / a.W, y0: a.y0 / a.H, x1: a.x1 / a.W, y1: a.y1 / a.H };
  }
  /**
   * Modo leve: aproxima o quadro (zoom da imagem) para que a unidade INTEIRA — com folga para a etiqueta — fique na
   * área livre (restrição que manda: nunca sob a ficha). Entre os zooms possíveis, prefere: a imagem cobrindo o palco
   * (sem borda descoberta à vista), o zoom mais perto do desejado e lugar para a etiqueta em cima. Quando a unidade
   * fica na borda do quadro pré-renderizado (as pontas do lado da ficha), descobre a borda — o mínimo, e o que cair sob
   * a ficha não conta —, que esmaece no fundo do tema. Se nem o zoom 1 cabe, afasta (k < 1): o maior k que cabe.
   */
  async function enquadrarUnidade(u, opcoes) {
    if (!leve() || !u || u.semCena) return;
    const pose = await poseDe(nomeVista(u)), img = imagem();
    if (!pose || !img || fim || est.vista !== nomeVista(u)) return;
    const m = medidasQuadro(pose.aspecto);
    if (!m) return;
    const proj = projetor(pose, pose.aspecto);
    const faces = facesVisiveis(u, pose.pos);
    const pts = (faces.length ? faces : u.faces).flatMap((f) => f.quad).map((p) => { const [uu, vv] = proj(p); return [uu * m.iw, vv * m.ih]; });
    const c = caixaDe(pts), L = areaLivre(), F = fichaNoPalco();
    const P = palco.el.getBoundingClientRect(), Hvis = Math.max(1, Math.min(m.H, fundoVisivel() - P.top));
    const bw = Math.max(16, c.x1 - c.x0), bh = Math.max(12, c.y1 - c.y0), cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2;
    const lw = L.x1 - L.x0, lh = L.y1 - L.y0, lx = (L.x0 + L.x1) / 2, ly = (L.y0 + L.y1) / 2;
    // tamanho desejado: a unidade com ~36% da largura e ~28% da altura livres (vizinhos à vista, lugar para a etiqueta);
    // com a ficha embaixo (celular em pé) a faixa livre é baixa e estreita: um pouco mais de aproximação
    const [fw, fh] = fichaLateral() ? [0.36, 0.28] : [0.5, 0.34];
    const kDesejado = Math.max(1, Math.min(ZOOM_MAX, (lw * fw) / bw, (lh * fh) / bh));
    // folgas: em cima cabe a etiqueta (afastamento + altura + respiro); nos outros lados, a margem
    const folga = (rigor) => ({ x: MARGEM, cima: rigor ? AFASTAMENTO + 36 : MARGEM, baixo: MARGEM });
    // dentro do intervalo `u` (a unidade na área livre), o ponto mais perto do ideal que mantém a imagem cobrindo o
    // palco (intervalo `cobre`); sem interseção, o ponto de `u` mais perto de `cobre` (o mínimo de borda descoberta)
    const escolher = ([u0, u1], [c0, c1], ideal) => {
      const lim = (v, a, b) => Math.min(b, Math.max(a, v));
      if (c0 > c1) return lim(ideal, u0, u1);
      const a = Math.max(u0, c0), b = Math.min(u1, c1);
      if (a <= b + 1e-6) return lim(ideal, a, Math.max(a, b));
      return u1 < c0 ? u1 : u0;
    };
    // borda descoberta À VISTA (px²): o palco visível fora do quadro, menos o que fica sob a ficha
    const descoberta = (r) => {
      const qx0 = r.tx, qx1 = r.tx + r.k * m.W, qy0 = r.ty, qy1 = r.ty + r.k * m.H;
      const faixas = [[0, 0, Math.min(m.W, qx0), Hvis], [Math.max(0, qx1), 0, m.W, Hvis],
        [Math.max(0, qx0), 0, Math.min(m.W, qx1), Math.min(Hvis, qy0)], [Math.max(0, qx0), Math.max(0, qy1), Math.min(m.W, qx1), Hvis]];
      let soma = 0;
      for (const [x0, y0, x1, y1] of faixas) {
        if (x1 <= x0 || y1 <= y0) continue;
        soma += (x1 - x0) * (y1 - y0);
        if (F) { const ix = Math.min(x1, F.x1) - Math.max(x0, F.x0), iy = Math.min(y1, F.y1) - Math.max(y0, F.y0); if (ix > 0 && iy > 0) soma -= ix * iy; }
      }
      return Math.max(0, soma);
    };
    const ks = new Set([kDesejado, 1, ZOOM_MAX]);
    for (let k = 0.5; k < ZOOM_MAX; k *= 1.04) ks.add(k);
    let melhor = null;
    for (const rigor of [true, false]) for (const k of ks) {
      const f = folga(rigor);
      const ux = [L.x0 + f.x - k * c.x0, L.x1 - f.x - k * c.x1], uy = [L.y0 + f.cima - k * c.y0, L.y1 - f.baixo - k * c.y1];
      if (ux[0] > ux[1] + 1e-6 || uy[0] > uy[1] + 1e-6) continue;
      const Tx = escolher(ux, [m.W - k * m.iw, 0], lx - k * cx), Ty = escolher(uy, [m.H - k * m.ih, 0], ly - k * cy);
      const r = realizar(m, k, Tx, Ty), d = descoberta(r);
      // nota (menor é melhor): borda à vista pesa mais que qualquer zoom razoável; afastar (k < 1) só em último caso
      const nota = (d > 4 ? 1.5 + (12 * d) / (m.W * Hvis) : 0) + Math.abs(Math.log(k / kDesejado)) + (rigor ? 0 : 0.35) + (k < 1 ? 2 : 0);
      if (!melhor || nota < melhor.nota) melhor = { ...r, nota };
    }
    // nada cabe (área livre menor que a unidade): o maior k com a unidade inteira na área livre, centrada nela
    if (!melhor) { const k = Math.max(0.2, Math.min((lw - 2) / bw, (lh - 2) / bh)); melhor = realizar(m, k, lx - k * cx, ly - k * cy); }
    await zoomPara(melhor, opcoes);
  }
  /** Reenquadra a unidade escolhida (a ficha mudou de tamanho, a tela girou, o quadro trocou). */
  function reenquadrar(opcoes) {
    const u = est.sel;
    if (!u || u.semCena || fim) return;
    if (alta()) palco.vista.ajustarLivre?.(livreFracao());
    else if (leve() && est.vista === nomeVista(u)) enquadrarUnidade(u, opcoes);
  }

  async function selecionar(u, { origem }) {
    est.sel = u; est.adquirida = null;
    selecao.limpar(); // só a nova fica selecionada: silhueta, etiqueta e foco da anterior saem já
    svg.querySelectorAll('[aria-current]').forEach((n) => n.removeAttribute('aria-current'));
    palco.el.classList.add('com-unidade');
    ficha.abrir(u, { parcial: true });
    palco.el.classList.toggle('ficha-expandida', ficha.el.classList.contains('aberta') && !fichaLateral());
    ajustarBarra();
    bloco.value = String(u.bloco); if (origem === 'toque') apto.value = u.apto;
    if (u.semCena) return; // sem a cena: só a ficha
    if (palco.vista.irParaUnidade) {
      // 3D em alta: a câmera vai ao bloco e à face (ou só ajusta, se já estiver nela) e enquadra a unidade na área livre
      est.bloco = u.bloco; est.face = u.face; est.vista = nomeVista(u); todos.hidden = false; virar.hidden = false; textoVirar(u.face);
      const r = await palco.vista.irParaUnidade(u.id, { cancelar: ctx.novaTrajetoria(), livre: livreFracao() });
      if (fim || r === 'cancelado' || est.sel !== u) return;
      if (!palco.vista.projetarFaces) palco.vista.destacarUnidade?.(u.id); // pacote antigo: destaque por malhas
    } else {
      if (est.bloco !== u.bloco || est.face !== u.face || est.vista !== nomeVista(u)) {
        const ok = await irParaBloco(u.bloco, u.face, { unidade: u });
        if (fim || !ok || est.sel !== u) return;
      }
      await enquadrarUnidade(u);
      if (fim || est.sel !== u) return;
      await desenhar();
    }
    if (fim || est.sel !== u) return;
    ctx.anunciar(`${rotulo(u)} selecionado.`);
    svg.querySelector(`[data-unidade="${u.id}"]`)?.setAttribute('aria-current', 'true');
    await redesenharSelecao({ aquisicao: true });
  }

  async function buscar() {
    const b = bloco.value, a = apto.value.trim();
    if (!a) { mostrarAviso('Digite o número do apartamento.'); apto.focus(); return; }
    const c = await carregarCadastro();
    const u = c ? localizar(c.unidades, b, a) : unidadePelaRegra(b, a);
    if (!u) {
      mostrarAviso(`O apartamento ${a} não existe no Bloco ${b}. Os apartamentos vão de 101 a 108, 201 a 208 … até 801 a 808 (pavimento e final 01 a 08).`);
      apto.setAttribute('aria-invalid', 'true'); apto.focus(); apto.select?.();
      return;
    }
    apto.removeAttribute('aria-invalid'); mostrarAviso('');
    await selecionar(u, { origem: 'busca' });
  }

  function soltarSelecao() {
    est.sel = null; est.adquirida = null; pedidoSel++;
    selecao.limpar();
    palco.el.classList.remove('com-unidade', 'ficha-expandida');
    svg.querySelectorAll('[aria-current]').forEach((n) => n.removeAttribute('aria-current'));
    palco.vista.destacarUnidade?.(null);
    ajustarBarra();
  }
  function fechar() { soltarSelecao(); ficha.fechar(); desenhar(); }
  ficha.aoFechar = () => { soltarSelecao(); zoomPara(null); desenhar(); };
  // a ficha expandiu ou recolheu (iPhone): a unidade continua visível na área que sobra
  ficha.aoMudar = (aberta) => {
    palco.el.classList.toggle('ficha-expandida', aberta && !fichaLateral());
    ajustarBarra();
    if (!est.sel) return;
    reenquadrar();
    if (alta()) redesenharSelecao();
  };
  // o histórico chegou: no computador a ficha muda de altura (a etiqueta não pode ficar embaixo dela)
  ficha.aoConteudo = () => { if (est.sel && est.adquirida === est.sel.id) redesenharSelecao(); };

  // eventos do 3D em alta (seleção pela geometria)
  const aoUnidade = async (e) => { const c = await carregarCadastro(); const u = c?.unidades.find((x) => x.id === e.detail.id); if (u) selecionar(u, { origem: 'toque' }); };
  palco.cena.addEventListener('unidade', aoUnidade);
  const aoTrocar = () => {
    // troca de qualidade: o mesmo lugar no outro nível; a unidade escolhida é reenquadrada e readquirida
    pararZoom(); zoom(null); palco.vista.selecaoUnidades?.(true);
    ligarQuadros();
    const u = est.sel;
    if (u && !u.semCena) {
      est.adquirida = null; selecao.limpar();
      if (alta()) {
        est.vista = nomeVista(u);
        palco.vista.irParaUnidade(u.id, { cancelar: ctx.novaTrajetoria(), livre: livreFracao() })
          .then((r) => { if (r !== 'cancelado' && est.sel === u) redesenharSelecao({ aquisicao: true }); });
        desenhar();
        return;
      }
      est.vista = nomeVista(u);
      if (palco.vista.tocarTomada) palco.vista.tocarTomada(est.vista, { setor: 'juridico', direto: true }); else palco.vista.mostrarFinal?.(est.vista);
      Promise.resolve().then(() => enquadrarUnidade(u, { duracao: 0 })).then(() => desenhar()).then(() => redesenharSelecao({ aquisicao: true }));
      return;
    }
    if (palco.vista.tocarTomada) palco.vista.tocarTomada(est.vista, { setor: 'juridico', direto: true }); else palco.vista.mostrarFinal?.(est.vista);
    desenhar();
  };
  palco.el.addEventListener('vista-trocada', aoTrocar);
  // novo quadro leve (tema ou orientação): a mesma unidade, reenquadrada no quadro novo
  const aoBase = () => { if (est.sel) enquadrarUnidade(est.sel, { duracao: 0 }); desenhar(); };
  palco.cena.addEventListener('base-trocada', aoBase);
  const aoRedim = () => {
    clearTimeout(est.tRedim);
    est.tRedim = setTimeout(() => {
      if (fim) return;
      // a ficha trocou de forma (lateral ↔ inferior: girou o celular, a janela cruzou 760 px): volta ao estado inicial
      // dessa forma — lateral inteira, inferior recolhida (a unidade fica à vista acima dela)
      const lateral = fichaLateral();
      if (lateral !== est.lateral) { est.lateral = lateral; if (ficha.unidade) ficha.definirAberta(lateral, { avisar: false }); }
      palco.el.classList.toggle('ficha-expandida', ficha.el.classList.contains('aberta') && !lateral && !!est.sel);
      garantirEspaco();
      ajustarBarra(); reenquadrar({ duracao: 0 }); desenhar(); redesenharSelecao();
    }, 150);
  };
  addEventListener('resize', aoRedim);
  // a etiqueta e o véu acompanham o tema (as cores vêm do CSS); no 3D em alta, a troca de tema redesenha o quadro
  const obsTema = new MutationObserver(() => { if (est.sel) redesenharSelecao(); });
  obsTema.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });

  palco.vista.selecaoUnidades?.(true);
  ligarQuadros();
  desenhar();

  return {
    localizar: async (b, a) => { bloco.value = String(b); apto.value = String(a); await buscar(); },
    destruir() {
      fim = true; pararZoom(); zoom(null); palco.el.classList.remove('com-unidade', 'ficha-expandida');
      clearTimeout(est.tRedim); soltarQuadro?.(); obsTema.disconnect();
      palco.cena.removeEventListener('unidade', aoUnidade); palco.el.removeEventListener('vista-trocada', aoTrocar); palco.cena.removeEventListener('base-trocada', aoBase); removeEventListener('resize', aoRedim);
      palco.vista.selecaoUnidades?.(false); palco.vista.destacarUnidade?.(null);
      camada.remove(); barra.remove(); ficha.el.remove();
    },
  };
}

/** Envoltória convexa (monotone chain) para o contorno tocável de um bloco. */
function envoltoria(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}

// ---------------------------------------------------------------------------------------------------------------
// Desenho da seleção: véu com furo, preenchimento, brilho externo (mascarado para fora: a fachada fica nítida), filete
// e a etiqueta (HTML, fora de qualquer filtro) com o filete-guia até a silhueta. Os pilares das coberturas das vagas na
// frente da unidade mascaram a camada da seleção (tudo menos o véu e a etiqueta).
function criarSelecao() {
  const svg = svgEl('svg', { class: 'juridico-selecao', 'aria-hidden': 'true', 'data-teste': 'selecao-unidade' });
  const defs = svgEl('defs');
  const filtro = svgEl('filter', { id: 'juridico-sel-brilho', x: '-50%', y: '-50%', width: '200%', height: '200%', 'color-interpolation-filters': 'sRGB' });
  filtro.append(svgEl('feGaussianBlur', { stdDeviation: '1.6' }));
  const area = { maskUnits: 'userSpaceOnUse', x: '-4000', y: '-4000', width: '12000', height: '12000' };
  const fundo = () => svgEl('rect', { x: '-4000', y: '-4000', width: '12000', height: '12000', fill: '#fff' });
  const mascara = svgEl('mask', { id: 'juridico-sel-fora', ...area });
  const furoMascara = svgEl('path', { fill: '#000' });
  mascara.append(fundo(), furoMascara);
  // pilares na frente da unidade: a envoltória de cada um na tela, com 1 px de folga de cada lado (o traço de 2 px em
  // volta) — um pilar de 1,5 px no celular continua inteiro com a cor dele
  const mascaraPilares = svgEl('mask', { id: 'juridico-sel-pilares', ...area });
  const pilaresMascara = svgEl('path', { class: 'sel-mascara-pilar', 'data-teste': 'mascara-pilares', fill: '#000', stroke: '#000', 'stroke-width': '2', 'stroke-linejoin': 'round' });
  mascaraPilares.append(fundo(), pilaresMascara);
  defs.append(filtro, mascara, mascaraPilares);
  const veu = svgEl('path', { class: 'sel-veu', 'fill-rule': 'evenodd' });
  const preench = svgEl('path', { class: 'sel-preench' });
  // unidade quase toda escondida nesta vista: o contorno inteiro, tracejado e sem preenchimento (linha de "oculto")
  const oculta = svgEl('path', { class: 'sel-oculta', 'data-teste': 'silhueta-oculta' });
  const brilho = svgEl('path', { class: 'sel-brilho', mask: 'url(#juridico-sel-fora)', filter: 'url(#juridico-sel-brilho)' });
  const filete = svgEl('path', { class: 'sel-filete', 'data-teste': 'silhueta-unidade', pathLength: '1' });
  const guia = svgEl('line', { class: 'sel-guia' });
  // a camada que os pilares mascaram (o véu fica de fora: o furo dele já é a silhueta)
  const camadaSel = svgEl('g', { class: 'sel-camada' });
  camadaSel.append(preench, oculta, brilho, filete, guia);
  svg.append(defs, veu, camadaSel);
  const etiqueta = h('div', { class: 'etiqueta-unidade', 'data-teste': 'etiqueta-unidade', 'aria-hidden': 'true', hidden: true });
  svg.style.display = 'none';

  const api = { svg, etiqueta };
  let tFim = 0;
  /** Máscara dos pilares (polígonos de tela; nenhum: sem máscara, a camada fica como sempre). */
  const mascararPilares = (pilares) => {
    const d = (pilares ?? []).filter((p) => p?.length >= 3).map(caminho).join('');
    if (d) { pilaresMascara.setAttribute('d', d); camadaSel.setAttribute('mask', 'url(#juridico-sel-pilares)'); camadaSel.dataset.pilares = String(pilares.length); }
    else { pilaresMascara.removeAttribute('d'); camadaSel.removeAttribute('mask'); delete camadaSel.dataset.pilares; }
  };
  api.limpar = () => {
    clearTimeout(tFim);
    svg.style.display = 'none'; svg.classList.remove('visivel', 'adquirindo');
    for (const p of [veu, preench, brilho, filete, furoMascara, oculta]) p.removeAttribute('d');
    mascararPilares(null);
    filete.removeAttribute('data-unidade'); delete oculta.dataset.unidade;
    etiqueta.hidden = true; etiqueta.textContent = '';
  };
  api.ocultar = () => { svg.style.display = 'none'; etiqueta.hidden = true; };
  /**
   * contorno: [[x, y], …] (palco, px) da parte À VISTA (ou null, se nada fica à vista): uma peça, um caminho. opções:
   * W, H (palco à vista), Hpalco, unidade, aquisicao (o filete percorre a silhueta uma vez), ancoras3d (3D em alta:
   * { acima: { oculta }, … }), obstaculos ([{ x0, y0, x1, y1, ficha? }]), inteiro (contorno sem recorte, tracejado,
   * quando quase tudo se esconde), pilares ([[[x, y], …], …]: os pilares na frente da unidade, na tela).
   */
  api.desenhar = (contorno, { W, H, Hpalco = H, unidade, aquisicao, ancoras3d, obstaculos = [], inteiro = null, pilares = null }) => {
    const d = contorno?.length >= 3 ? caminho(contorno) : '';
    veu.setAttribute('d', `M-2 -2H${(W + 2).toFixed(1)}V${(Hpalco + 2).toFixed(1)}H-2Z${d}`);
    for (const p of [preench, brilho, filete, furoMascara]) { if (d) p.setAttribute('d', d); else p.removeAttribute('d'); }
    mascararPilares(pilares);
    filete.dataset.unidade = unidade.id;
    if (inteiro) { oculta.setAttribute('d', caminho(inteiro)); oculta.dataset.unidade = unidade.id; } else { oculta.removeAttribute('d'); delete oculta.dataset.unidade; }
    svg.style.display = '';
    if (aquisicao) {
      clearTimeout(tFim);
      svg.classList.remove('visivel', 'adquirindo'); void svg.getBoundingClientRect();
      if (movimentoReduzido()) svg.classList.add('visivel');
      else {
        svg.classList.add('visivel', 'adquirindo');
        tFim = setTimeout(() => svg.classList.remove('adquirindo'), 900);
      }
    } else svg.classList.add('visivel');
    if (etiqueta.textContent !== etiquetaCurta(unidade)) etiqueta.textContent = etiquetaCurta(unidade);
    // a etiqueta se apoia na parte à vista; se ela é mínima, no contorno inteiro (tracejado). A caixa a evitar é a da
    // unidade inteira (a etiqueta não cobre nem a parte escondida)
    const apoio = d && (!inteiro || Math.abs(areaPoligono(contorno)) > 160) ? contorno : inteiro;
    if (!apoio) { etiqueta.hidden = true; return; }
    posicionarEtiqueta(apoio, { W, H, ancoras3d, obstaculos, evitar: inteiro ? caixaDe([...inteiro, ...(d ? contorno : [])]) : null });
  };

  /** Escolhe o primeiro lado (acima, à direita, à esquerda, abaixo) que cabe no palco, fora da ficha e da unidade. */
  function posicionarEtiqueta(contorno, { W, H, ancoras3d, obstaculos, evitar }) {
    etiqueta.hidden = false;
    const ew = etiqueta.offsetWidth || 76, eh = etiqueta.offsetHeight || 28;
    const caixa = caixaDe(contorno), ev = evitar ?? caixa, unid = { x0: ev.x0 - 3, y0: ev.y0 - 3, x1: ev.x1 + 3, y1: ev.y1 + 3 };
    const cx = (caixa.x0 + caixa.x1) / 2, cy = (caixa.y0 + caixa.y1) / 2; // eixo da unidade (os degraus não o puxam)
    const palcoUtil = { x0: 4, y0: 4, x1: W - 4, y1: H - 4 };
    // ponto da silhueta onde a guia encosta: o extremo do contorno naquela direção, perto do eixo do centro
    const borda = (lado) => {
      const vert = lado === 'acima' || lado === 'abaixo';
      const eixo = vert ? cx : cy, k = vert ? 0 : 1, o = vert ? 1 : 0;
      let melhor = null;
      for (let i = 0; i < contorno.length; i++) {
        const a = contorno[i], b = contorno[(i + 1) % contorno.length];
        if ((a[k] - eixo) * (b[k] - eixo) > 0 || a[k] === b[k]) continue;
        const t = (eixo - a[k]) / (b[k] - a[k]), v = a[o] + t * (b[o] - a[o]);
        if (melhor === null || (lado === 'acima' || lado === 'esquerda' ? v < melhor : v > melhor)) melhor = v;
      }
      if (melhor === null) melhor = lado === 'acima' ? caixa.y0 : lado === 'abaixo' ? caixa.y1 : lado === 'esquerda' ? caixa.x0 : caixa.x1;
      return vert ? [cx, melhor] : [melhor, cy];
    };
    const candidatos = ['acima', 'direita', 'esquerda', 'abaixo'].map((lado) => {
      const [ax, ay] = borda(lado);
      let x, y;
      if (lado === 'acima') { x = ax - ew / 2; y = Math.min(ay, ev.y0) - AFASTAMENTO - eh; }
      else if (lado === 'abaixo') { x = ax - ew / 2; y = Math.max(ay, ev.y1) + AFASTAMENTO; }
      else if (lado === 'direita') { x = Math.max(ax, ev.x1) + AFASTAMENTO; y = ay - eh / 2; }
      else { x = Math.min(ax, ev.x0) - AFASTAMENTO - ew; y = ay - eh / 2; }
      // desliza ao longo do lado para caber no palco, sem perder o contato com a silhueta
      if (lado === 'acima' || lado === 'abaixo') x = Math.max(palcoUtil.x0 + 2, Math.min(palcoUtil.x1 - 2 - ew, x));
      else y = Math.max(palcoUtil.y0 + 2, Math.min(palcoUtil.y1 - 2 - eh, y));
      const r = { x0: x, y0: y, x1: x + ew, y1: y + eh };
      const oculta = !!ancoras3d?.[lado]?.oculta;
      const falhas = (contido(r, palcoUtil) ? 0 : 4) + (obstaculos.some((o) => o.ficha && cruza(r, o)) ? 4 : 0)
        + (cruza(r, unid) ? 3 : 0) + (oculta ? 3 : 0) + (obstaculos.some((o) => !o.ficha && cruza(r, o)) ? 1 : 0);
      return { lado, r, ancora: [ax, ay], falhas };
    });
    const escolhido = candidatos.find((c) => !c.falhas) ?? [...candidatos].sort((a, b) => a.falhas - b.falhas)[0];
    const { r, ancora, lado } = escolhido;
    etiqueta.style.left = `${r.x0.toFixed(1)}px`; etiqueta.style.top = `${r.y0.toFixed(1)}px`;
    etiqueta.dataset.lado = lado;
    // filete-guia: da silhueta até a borda da etiqueta (curto)
    const fim = lado === 'acima' ? [Math.max(r.x0 + 8, Math.min(r.x1 - 8, ancora[0])), r.y1] : lado === 'abaixo' ? [Math.max(r.x0 + 8, Math.min(r.x1 - 8, ancora[0])), r.y0]
      : lado === 'direita' ? [r.x0, Math.max(r.y0 + 6, Math.min(r.y1 - 6, ancora[1]))] : [r.x1, Math.max(r.y0 + 6, Math.min(r.y1 - 6, ancora[1]))];
    guia.setAttribute('x1', ancora[0].toFixed(1)); guia.setAttribute('y1', ancora[1].toFixed(1));
    guia.setAttribute('x2', fim[0].toFixed(1)); guia.setAttribute('y2', fim[1].toFixed(1));
  }
  return api;
}

// ---------------------------------------------------------------------------------------------------------------
// Ficha da unidade: parcial no celular (a unidade continua visível acima), expansível por arraste ou botão; no
// computador, lateral com a altura do conteúdo (históricos longos rolam dentro dela).
function criarFicha() {
  const titulo = h('h2', { id: 'ficha-tit' });
  const expandir = h('button', { class: 'btn', type: 'button', 'data-teste': 'ficha-expandir', 'aria-expanded': 'false' }, 'Ver histórico');
  const fecharBtn = h('button', { class: 'giro-btn', type: 'button', 'aria-label': 'Fechar a ficha', 'data-teste': 'ficha-fechar' }, icone('fechar', { tamanho: 18 }));
  const alca = h('button', { class: 'alca', type: 'button', 'aria-label': 'Expandir ou recolher a ficha', 'data-teste': 'ficha-alca' });
  const corpo = h('div', { class: 'ficha-corpo', 'data-teste': 'ficha-corpo' });
  // sonda: mede a parte visível da ficha recolhida no celular (--ficha-parcial, em juridico360.css)
  const sonda = h('div', { class: 'ficha-sonda', 'aria-hidden': 'true' });
  const el = h('section', { class: 'ficha-unidade', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'ficha-tit', 'data-teste': 'ficha-unidade', hidden: true },
    sonda, alca, h('div', { class: 'ficha-cab' }, titulo, expandir, fecharBtn), corpo);
  const api = { el, aoFechar: null, aoMudar: null, aoConteudo: null, unidade: null };
  const setAberta = (v, { avisar = true } = {}) => {
    const antes = el.classList.contains('aberta');
    el.classList.toggle('aberta', v); expandir.setAttribute('aria-expanded', String(v)); expandir.textContent = v ? 'Recolher' : 'Ver histórico';
    if (avisar && antes !== v) api.aoMudar?.(v);
  };
  api.definirAberta = setAberta;
  /** Linha discreta logo abaixo do resumo (ex.: a unidade quase toda escondida nesta vista); null tira. */
  api.nota = (texto) => {
    let p = corpo.querySelector('[data-teste="ficha-oculta"]');
    if (!texto || el.hidden) { p?.remove(); return; }
    if (!p) { p = h('p', { class: 'ficha-nota', 'data-teste': 'ficha-oculta' }); const r = corpo.querySelector('.ficha-resumo'); if (r) r.after(p); else corpo.prepend(p); }
    if (p.textContent !== texto) p.textContent = texto;
  };
  expandir.onclick = () => setAberta(!el.classList.contains('aberta'));
  alca.onclick = () => setAberta(!el.classList.contains('aberta'));
  fecharBtn.onclick = () => { api.fechar(); api.aoFechar?.(); };
  // arraste da alça (para cima abre, para baixo recolhe; recolhida e arrastada para baixo, fecha)
  let ini = null;
  alca.addEventListener('pointerdown', (e) => { ini = { y: e.clientY, id: e.pointerId }; alca.setPointerCapture?.(e.pointerId); });
  alca.addEventListener('pointerup', (e) => {
    if (!ini || e.pointerId !== ini.id) return;
    const dy = e.clientY - ini.y; ini = null;
    if (dy < -30) setAberta(true);
    else if (dy > 30) { if (el.classList.contains('aberta')) setAberta(false); else { api.fechar(); api.aoFechar?.(); } }
  });
  // altura do conteúdo (computador): a ficha cresce quando o histórico chega
  const obsTamanho = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (!el.hidden) api.aoConteudo?.(); }) : null;
  obsTamanho?.observe(el);

  /** Retângulo da ficha quando a transição terminar (viewport, px), ou null se fechada. */
  api.retanguloFinal = () => {
    if (el.hidden || !el.classList.contains('visivel')) return null;
    const r = el.getBoundingClientRect(), tr = getComputedStyle(el).transform;
    let dx = 0, dy = 0;
    if (tr && tr !== 'none') { const m = new DOMMatrixReadOnly(tr); dx = m.m41; dy = m.m42; }
    const x = r.left - dx, y = r.top - dy; // posição de layout (sem o deslocamento da transição em curso)
    if (fichaLateral()) return { left: x, top: y, right: x + r.width, bottom: y + r.height };
    const visivel = el.classList.contains('aberta') ? r.height : Math.min(r.height, sonda.offsetHeight || r.height);
    return { left: x, top: y + r.height - visivel, right: x + r.width, bottom: y + r.height };
  };

  let pedido = 0, voltarFoco = null;
  api.abrir = async (u, { parcial = true } = {}) => {
    const meu = ++pedido;
    api.unidade = u;
    voltarFoco = document.activeElement instanceof HTMLElement && !el.contains(document.activeElement) ? document.activeElement : voltarFoco;
    titulo.textContent = rotulo(u);
    el.hidden = false; void el.offsetWidth; el.classList.add('visivel'); setAberta(!parcial || fichaLateral(), { avisar: false });
    corpo.replaceChildren(h('p', { class: 'ficha-resumo' }, `${u.pavimento}º pavimento · final ${u.final} · ${FACE[u.face]}`), h('p', { class: 'texto2' }, 'Carregando o histórico…'));
    if (!ehSindico()) { corpo.lastChild.textContent = 'O histórico das unidades é exclusivo do síndico.'; return; }
    try {
      // dados sensíveis: só agora, depois da seleção (RLS: somente o síndico lê)
      const unidade = `${u.bloco}-${u.apto}`;
      const [lista, agregado] = await Promise.all([
        lerDados(await sb.from('m360_ocorrencias').select('id, numero, categoria, status, data_fato, data_fato_aproximada, descricao, acao, multa_centavos, duplicata_de, enviado_juridico, notificacoes:m360_notificacoes(id, tipo, data, valor_centavos)')
          .eq('unidade', unidade).order('data_fato', { ascending: false, nullsFirst: false }).limit(100)),
        lerDados(await sb.from('m360_v_unidades_ocorrencias').select('fatos, duplicatas, ultimo_fato').eq('unidade', unidade).maybeSingle()),
      ]);
      if (meu !== pedido) return; // outra escolha (ou a mesma de novo) chegou enquanto carregava
      corpo.lastChild.remove();
      if (!lista.length) {
        corpo.append(h('p', { 'data-teste': 'historico-vazio' }, 'Nenhuma ocorrência registrada para esta unidade.'),
          h('a', { class: 'btn', href: `#/ocorrencia/nova?bloco=${u.bloco}&apto=${encodeURIComponent(u.apto)}` }, icone('mais', { tamanho: 18 }), 'Registrar ocorrência'));
        return;
      }
      const multas = lista.reduce((s, o) => s + (o.multa_centavos ?? 0), 0);
      const notifs = lista.reduce((s, o) => s + (o.notificacoes?.length ?? 0), 0);
      corpo.append(
        h('p', { class: 'ficha-resumo', 'data-teste': 'historico-resumo' },
          `${agregado?.fatos ?? lista.length} fato(s) distinto(s)${(agregado?.fatos ?? 0) >= 2 ? ' · reincidente' : ''} · ${notifs} notificação(ões)${multas ? ` · multas ${brl(multas)}` : ''}`),
        h('div', { class: 'lista', 'data-teste': 'historico-lista' }, lista.map((o) => itemLista({
          titulo: `${o.data_fato ? dataBR(o.data_fato) : 'data não informada'}${o.data_fato_aproximada ? ' (aprox.)' : ''} · ${CATEGORIA[o.categoria] ?? o.categoria}`,
          sub: `${o.descricao?.slice(0, 90) ?? ''}${(o.descricao?.length ?? 0) > 90 ? '…' : ''}${o.duplicata_de ? ' · registro duplicado' : ''}`,
          lado: h('span', { class: 'chips' }, selo(...(STATUS[o.status] ?? [o.status, ''])), o.notificacoes?.length ? selo(`${o.notificacoes.length} notif.`, 'ouro') : null),
          href: `#/ocorrencia/${o.id}`, teste: 'historico-item',
        }))),
        h('a', { class: 'btn', href: `#/ocorrencia/nova?bloco=${u.bloco}&apto=${encodeURIComponent(u.apto)}` }, icone('mais', { tamanho: 18 }), 'Registrar ocorrência'));
    } catch (e) {
      if (meu !== pedido) return;
      corpo.lastChild.textContent = 'Não foi possível carregar o histórico.';
      toastErro(e);
    }
  };
  api.fechar = () => {
    pedido++; api.unidade = null; el.classList.remove('visivel', 'aberta'); expandir.setAttribute('aria-expanded', 'false'); expandir.textContent = 'Ver histórico';
    if (el.contains(document.activeElement) && voltarFoco?.isConnected) voltarFoco.focus(); setTimeout(() => { if (!api.unidade) el.hidden = true; }, movimentoReduzido() ? 0 : 360); };
  return api;
}
