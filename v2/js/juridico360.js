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
import { dados as lerDados, sb } from './api.js';
import { ehSindico } from './estado.js';
import { h, brl, dataBR, selo, toastErro } from './ui.js';
import { icone } from './icones.js';
import { movimentoReduzido } from './arte.js';
import { itemLista } from './molde.js';
import { regioesDasUnidades, localizar, facesVisiveis, contornoDaUniao } from './cena/unidades.mjs';
import { projetor, acomodacao } from './cena/projecao.mjs';

const NS = 'http://www.w3.org/2000/svg';
const CATEGORIA = { barulho: 'Barulho', animais: 'Animais', estacionamento: 'Estacionamento', conduta: 'Conduta', outros: 'Outros' };
const STATUS = { aberta: ['Aberta', 'ambar'], notificada: ['Notificada', 'ouro'], multada: ['Multada', 'verm'], resolvida: ['Resolvida', 'verde'] };
const FACE = { frente: 'fachada de entrada', fundos: 'fachada dos fundos' };
const MARGEM = 10;        // px entre a unidade (ou a etiqueta) e as bordas da área livre
const AFASTAMENTO = 14;   // px entre a silhueta e a etiqueta (o filete-guia cobre essa distância)
const ZOOM_MAX = 3;       // aproximação máxima do quadro leve

let cadastro = null; // { dados, unidades }
async function carregarCadastro() {
  cadastro ??= fetch(new URL('../cena/dados/condominio.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then((d) => ({ dados: d, unidades: regioesDasUnidades(d) }))
    .catch(() => { cadastro = null; return null; });
  return cadastro;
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

  const est = { vista: 'chegada-juridico', bloco: null, face: null, sel: null, zoom: null, adquirida: null };
  let fim = false;

  const leve = () => palco.vista.modo !== 'alta';
  const alta = () => !leve() && typeof palco.vista.projetarFaces === 'function';
  const imagem = () => palco.cena.querySelector('.vista-quadro.sobre.pronto') ?? palco.cena.querySelector('.vista-quadro');
  async function poseDe(nome) {
    const m = await ctx.manifesto();
    const f = ctx.formato(), t = ctx.tema();
    return m?.leve?.[t]?.[f]?.poses?.[nome] ?? null;
  }
  function textoVirar(face) {
    virar.setAttribute('aria-label', face === 'frente' ? 'Ver os fundos' : 'Ver a entrada');
    virarLongo.textContent = face === 'frente' ? 'Ver os fundos' : 'Ver a entrada';
    virarCurto.textContent = face === 'frente' ? 'Fundos' : 'Entrada';
  }

  function mostrarAviso(texto) { aviso.textContent = texto ?? ''; aviso.hidden = !texto; }
  function zoom(k = 1, tx = 0, ty = 0) {
    est.zoom = k === 1 ? null : { k, tx, ty };
    for (const el of [palco.cena, svg]) { el.style.transformOrigin = '0 0'; el.style.translate = k === 1 ? '' : `${tx}px ${ty}px`; el.style.scale = k === 1 ? '' : String(k); }
  }
  // Zoom do quadro leve com uma transição curta (a silhueta acompanha quadro a quadro); pronto em movimento reduzido.
  let animZoom = 0, fimZoom = null;
  /** Interrompe a transição de zoom em curso (a promessa dela se resolve: quem esperava segue ou desiste). */
  function pararZoom() { cancelAnimationFrame(animZoom); animZoom = 0; const f = fimZoom; fimZoom = null; f?.(); }
  function zoomPara(k = 1, tx = 0, ty = 0, { duracao = 360 } = {}) {
    pararZoom();
    const de = est.zoom ?? { k: 1, tx: 0, ty: 0 };
    if (movimentoReduzido() || !duracao || (Math.abs(de.k - k) < 1e-3 && Math.abs(de.tx - tx) < 0.5 && Math.abs(de.ty - ty) < 0.5)) {
      zoom(k, tx, ty); redesenharSelecao(); return Promise.resolve();
    }
    const t0 = performance.now();
    return new Promise((ok) => {
      fimZoom = ok;
      const passo = (agora) => {
        const t = Math.min(1, (agora - t0) / duracao), w = suave(t);
        zoom(de.k + (k - de.k) * w, de.tx + (tx - de.tx) * w, de.ty + (ty - de.ty) * w);
        redesenharSelecao();
        if (t < 1 && !fim) animZoom = requestAnimationFrame(passo); else { animZoom = 0; fimZoom = null; ok(); }
      };
      animZoom = requestAnimationFrame(passo);
    });
  }

  // --- área livre: o palco menos a ficha (no estado em que ela vai parar) e a barra da busca ---
  function areaLivre() {
    const P = palco.el.getBoundingClientRect(), W = P.width, H = P.height;
    const a = { x0: MARGEM, y0: MARGEM, x1: W - MARGEM, y1: H - MARGEM, W, H };
    const celular = innerWidth < 760;
    const f = ficha.retanguloFinal();
    if (f) {
      if (celular) a.y1 = Math.min(a.y1, f.top - P.top - MARGEM);
      else if (f.left < P.right) a.x1 = Math.min(a.x1, f.left - P.left - 2 * MARGEM);
    }
    const ui = palco.el.querySelector('.palco-ui')?.getBoundingClientRect();
    if (celular) {
      // no alto: a linha do seletor de qualidade (com os botões de navegação) e, se à vista, a busca
      if (ui?.height) a.y0 = Math.max(a.y0, ui.bottom - P.top + 6);
      if (!palco.el.classList.contains('ficha-expandida')) {
        const b = busca.getBoundingClientRect();
        if (b.height) a.y0 = Math.max(a.y0, b.bottom - P.top + MARGEM);
      }
    } else {
      const b = barra.getBoundingClientRect();
      if (b.height && b.top - P.top > H * 0.5) a.y1 = Math.min(a.y1, b.top - P.top - MARGEM);
    }
    // nunca menor que uma faixa útil (palco muito baixo): a unidade fica visível, ainda que encostada
    if (a.y1 - a.y0 < 90) a.y1 = Math.min(H - 4, a.y0 + 90);
    if (a.x1 - a.x0 < 160) a.x1 = Math.min(W - 4, a.x0 + 160);
    return a;
  }
  /** Obstáculos da etiqueta (palco, px): a ficha no estado final e os controles sobre a cena. */
  function obstaculos() {
    const P = palco.el.getBoundingClientRect(), lista = [];
    const r = (b) => (b && b.width && b.height ? { x0: b.left - P.left - 4, y0: b.top - P.top - 4, x1: b.right - P.left + 4, y1: b.bottom - P.top + 4 } : null);
    const f = ficha.retanguloFinal();
    if (f) lista.push({ x0: f.left - P.left - 6, y0: f.top - P.top - 6, x1: f.right - P.left + 6, y1: f.bottom - P.top + 6, ficha: true });
    const expandida = palco.el.classList.contains('ficha-expandida') && innerWidth < 760;
    for (const el of [expandida ? null : busca, todos.hidden ? null : todos, virar.hidden ? null : virar, aviso.hidden ? null : aviso, ...palco.el.querySelectorAll('.palco-ui .qualidade, .palco-ui .giro-btn')]) {
      const b = el && r(el.getBoundingClientRect());
      if (b) lista.push(b);
    }
    return lista;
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
    if (!pose || !img || !c) return; // sem a vista pronta: a busca textual continua valendo
    const { unidades, dados } = c;
    // a acomodação é a da IMAGEM visível (object-position dela), não a do contêiner
    const proj = projetor(pose, pose.aspecto), aco = acomodacao(img, pose.aspecto);
    const tela = (p) => aco.paraTela(proj(p));
    if (est.vista === 'chegada-juridico') {
      for (const t of dados.torres) {
        const base = t.piso_terreo - 580.1, cantos = [];
        for (const [sx, sz] of [[-6.1, -20.4], [6.1, -20.4], [6.1, 20.4], [-6.1, 20.4]]) for (const y of [base, base + 22.9]) cantos.push(tela([t.x + sx, y, t.z + sz]));
        const pol = alvo(caminho(envoltoria(cantos)), 'alvo bloco', `Bloco ${t.bloco}: ver as unidades`, () => irParaBloco(t.bloco, 'frente'), { focavel: false });
        pol.dataset.teste = `bloco-${t.bloco}`; svg.append(pol);
        const topo = tela([t.x, base + 22.9, t.z]); // centro do telhado: o rótulo fica sobre o próprio bloco
        camada.append(h('button', { class: 'rotulo-bloco', type: 'button', style: { left: `${topo[0]}px`, top: `${topo[1]}px` }, 'data-teste': `rotulo-bloco-${t.bloco}`,
          onclick: () => irParaBloco(t.bloco, 'frente') }, `Bloco ${t.bloco}`));
      }
    } else {
      // uma região por unidade (todas as faces dela à vista num caminho só: sem linhas internas no realce)
      for (const u of unidades) {
        if (u.bloco !== est.bloco) continue;
        const faces = facesVisiveis(u, pose.pos);
        if (!faces.length) continue;
        const d = faces.map((f) => caminho(f.quad.map(tela))).join('');
        const pol = alvo(d, 'alvo unidade', `${rotulo(u)}, ${u.pavimento}º pavimento, ${FACE[u.face]}`, () => selecionar(u, { origem: 'toque' }));
        pol.dataset.unidade = u.id; pol.dataset.teste = `unidade-${u.id}`;
        if (est.sel?.id === u.id) pol.setAttribute('aria-current', 'true');
        svg.append(pol);
      }
    }
    if (focado) (svg.querySelector(`[data-unidade="${focado}"][tabindex]`) ?? camada.querySelector(`[data-teste="${focado}"]`))?.focus();
  }
  function alvo(d, classe, nome, acao, { focavel = true } = {}) {
    const p = svgEl('path', { d, class: classe });
    if (focavel) { p.setAttribute('role', 'button'); p.setAttribute('tabindex', '0'); p.setAttribute('aria-label', nome); } else p.setAttribute('aria-hidden', 'true');
    p.addEventListener('click', (e) => { e.stopPropagation(); acao(); });
    p.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); acao(); } });
    return p;
  }

  // --- silhueta da unidade selecionada (os dois níveis) ---
  /** Polígonos de tela (palco, px) das faces da unidade voltadas para a câmera, e as âncoras 3D (só no 3D em alta). */
  async function facesNaTela(u) {
    if (!u || u.semCena) return null;
    if (alta()) {
      const r = palco.vista.projetarFaces(u.id);
      return r ? { poligonos: r.poligonos, ancoras: r.ancoras } : null;
    }
    if (!leve() || est.vista !== nomeVista(u)) return null;
    const pose = await poseDe(est.vista), img = imagem();
    if (!pose || !img) return null;
    const proj = projetor(pose, pose.aspecto), aco = acomodacao(img, pose.aspecto);
    const z = est.zoom ?? { k: 1, tx: 0, ty: 0 };
    const tela = (p) => { const [x, y] = aco.paraTela(proj(p)); return [x * z.k + z.tx, y * z.k + z.ty]; };
    return { poligonos: facesVisiveis(u, pose.pos).map((f) => f.quad.map(tela)), ancoras: null };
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
    const contorno = r ? contornoDaUniao(r.poligonos, { passo: 0.5, tolerancia: 0.8 }) : null;
    if (!contorno) { selecao.ocultar(); return; }
    const P = palco.el.getBoundingClientRect();
    selecao.desenhar(contorno, { W: P.width, H: P.height, unidade: u, aquisicao, ancoras3d: r.ancoras, obstaculos: obstaculos() });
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
    pararZoom(); zoom(1); mostrarAviso('');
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
    return true;
  }
  function voltarVisao() {
    ctx.novaTrajetoria(); pararZoom(); zoom(1);
    est.vista = 'chegada-juridico'; est.bloco = null; est.face = null;
    todos.hidden = true; virar.hidden = true;
    if (palco.vista.tocarTomada) palco.vista.tocarTomada('chegada-juridico', { setor: 'juridico', direto: true });
    else palco.vista.mostrarFinal?.('chegada-juridico');
    fechar();
  }
  function virarFace() { if (est.bloco) irParaBloco(est.bloco, est.face === 'frente' ? 'fundos' : 'frente'); }

  /** Área livre em frações do palco (para o 3D em alta: poseUnidade/desvio). */
  function livreFracao() {
    const a = areaLivre();
    return { x0: a.x0 / a.W, y0: a.y0 / a.H, x1: a.x1 / a.W, y1: a.y1 / a.H };
  }
  /**
   * Modo leve: aproxima o quadro (zoom da imagem) para que a unidade — com folga para a etiqueta — fique dentro da
   * área livre. A imagem sempre cobre o palco (sem bordas vazias): se a unidade está perto da borda da imagem, a
   * aproximação cresce só o necessário para caber na área livre; entre as posições possíveis, a mais centrada.
   */
  async function enquadrarUnidade(u, opcoes) {
    if (!leve() || !u || u.semCena) return;
    const pose = await poseDe(nomeVista(u)), img = imagem();
    if (!pose || !img || fim || est.vista !== nomeVista(u)) return;
    const proj = projetor(pose, pose.aspecto), aco = acomodacao(img, pose.aspecto);
    const faces = facesVisiveis(u, pose.pos);
    const pts = (faces.length ? faces : u.faces).flatMap((f) => f.quad).map((p) => aco.paraTela(proj(p)));
    const c = caixaDe(pts), W = aco.W, H = aco.H, L = areaLivre();
    const bw = Math.max(16, c.x1 - c.x0), bh = Math.max(12, c.y1 - c.y0), cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2;
    const lw = L.x1 - L.x0, lh = L.y1 - L.y0, lx = (L.x0 + L.x1) / 2, ly = (L.y0 + L.y1) / 2;
    // tamanho desejado: a unidade com ~36% da largura e ~28% da altura livres (vizinhos à vista, lugar para a etiqueta);
    // no celular a faixa livre é baixa e estreita: um pouco mais de aproximação
    const [fw, fh] = innerWidth < 760 ? [0.5, 0.34] : [0.36, 0.28];
    const kDesejado = Math.max(1, Math.min(ZOOM_MAX, (lw * fw) / bw, (lh * fh) / bh));
    // folgas: em cima cabe a etiqueta (afastamento + altura + respiro); nos outros lados, a margem
    const folga = (k, rigor) => ({ x: MARGEM, cima: rigor ? AFASTAMENTO + 36 : MARGEM, baixo: MARGEM, k });
    const intervalo = (a0, a1) => (a0 <= a1 + 1e-6 ? [a0, a1] : null);
    const tentar = (k, rigor) => {
      const f = folga(k, rigor);
      const ix = intervalo(Math.max(W - W * k, L.x0 + f.x - k * c.x0), Math.min(0, L.x1 - f.x - k * c.x1));
      const iy = intervalo(Math.max(H - H * k, L.y0 + f.cima - k * c.y0), Math.min(0, L.y1 - f.baixo - k * c.y1));
      if (!ix || !iy) return null;
      const lim = (v, [a, b]) => Math.min(b, Math.max(a, v));
      return { k, tx: lim(lx - k * cx, ix), ty: lim(ly - k * cy, iy) };
    };
    let escolha = null;
    for (const rigor of [true, false]) {
      for (let k = kDesejado; k <= ZOOM_MAX + 1e-6 && !escolha; k *= 1.04) escolha = tentar(Math.min(k, ZOOM_MAX), rigor);
      if (escolha) break;
    }
    // sem posição que caiba (palco muito pequeno): o mais perto do centro da área livre, sem descobrir a borda
    escolha ??= { k: kDesejado, tx: Math.min(0, Math.max(W - W * kDesejado, lx - kDesejado * cx)), ty: Math.min(0, Math.max(H - H * kDesejado, ly - kDesejado * cy)) };
    await zoomPara(escolha.k, escolha.tx, escolha.ty, opcoes);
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
    palco.el.classList.toggle('ficha-expandida', ficha.el.classList.contains('aberta') && innerWidth < 760);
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
  }
  function fechar() { soltarSelecao(); ficha.fechar(); desenhar(); }
  ficha.aoFechar = () => { soltarSelecao(); zoomPara(1); desenhar(); };
  // a ficha expandiu ou recolheu (iPhone): a unidade continua visível na área que sobra
  ficha.aoMudar = (aberta) => {
    palco.el.classList.toggle('ficha-expandida', aberta && innerWidth < 760);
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
    pararZoom(); zoom(1); palco.vista.selecaoUnidades?.(true);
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
    est.tRedim = setTimeout(() => { if (fim) return; palco.el.classList.toggle('ficha-expandida', ficha.el.classList.contains('aberta') && innerWidth < 760 && !!est.sel); reenquadrar({ duracao: 0 }); desenhar(); redesenharSelecao(); }, 150);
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
      fim = true; pararZoom(); zoom(1); palco.el.classList.remove('com-unidade', 'ficha-expandida');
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
// e a etiqueta (HTML, fora de qualquer filtro) com o filete-guia até a silhueta.
function criarSelecao() {
  const svg = svgEl('svg', { class: 'juridico-selecao', 'aria-hidden': 'true', 'data-teste': 'selecao-unidade' });
  const defs = svgEl('defs');
  const filtro = svgEl('filter', { id: 'juridico-sel-brilho', x: '-50%', y: '-50%', width: '200%', height: '200%', 'color-interpolation-filters': 'sRGB' });
  filtro.append(svgEl('feGaussianBlur', { stdDeviation: '1.6' }));
  const mascara = svgEl('mask', { id: 'juridico-sel-fora', maskUnits: 'userSpaceOnUse', x: '-4000', y: '-4000', width: '12000', height: '12000' });
  const fundoMascara = svgEl('rect', { x: '-4000', y: '-4000', width: '12000', height: '12000', fill: '#fff' });
  const furoMascara = svgEl('path', { fill: '#000' });
  mascara.append(fundoMascara, furoMascara);
  defs.append(filtro, mascara);
  const veu = svgEl('path', { class: 'sel-veu', 'fill-rule': 'evenodd' });
  const preench = svgEl('path', { class: 'sel-preench' });
  const brilho = svgEl('path', { class: 'sel-brilho', mask: 'url(#juridico-sel-fora)', filter: 'url(#juridico-sel-brilho)' });
  const filete = svgEl('path', { class: 'sel-filete', 'data-teste': 'silhueta-unidade', pathLength: '1' });
  const guia = svgEl('line', { class: 'sel-guia' });
  svg.append(defs, veu, preench, brilho, filete, guia);
  const etiqueta = h('div', { class: 'etiqueta-unidade', 'data-teste': 'etiqueta-unidade', 'aria-hidden': 'true', hidden: true });
  svg.style.display = 'none';

  const api = { svg, etiqueta };
  let tFim = 0;
  api.limpar = () => {
    clearTimeout(tFim);
    svg.style.display = 'none'; svg.classList.remove('visivel', 'adquirindo');
    for (const p of [veu, preench, brilho, filete, furoMascara]) p.removeAttribute('d');
    filete.removeAttribute('data-unidade');
    etiqueta.hidden = true; etiqueta.textContent = '';
  };
  api.ocultar = () => { svg.style.display = 'none'; etiqueta.hidden = true; };
  /**
   * contorno: [[x, y], …] (palco, px). opções: W, H (palco), unidade, aquisicao (o filete percorre a silhueta uma vez),
   * ancoras3d (3D em alta: { acima: { oculta }, … }), obstaculos ([{ x0, y0, x1, y1, ficha? }]).
   */
  api.desenhar = (contorno, { W, H, unidade, aquisicao, ancoras3d, obstaculos = [] }) => {
    const d = caminho(contorno);
    veu.setAttribute('d', `M-2 -2H${(W + 2).toFixed(1)}V${(H + 2).toFixed(1)}H-2Z${d}`);
    for (const p of [preench, brilho, filete, furoMascara]) p.setAttribute('d', d);
    filete.dataset.unidade = unidade.id;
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
    posicionarEtiqueta(contorno, { W, H, ancoras3d, obstaculos });
  };

  /** Escolhe o primeiro lado (acima, à direita, à esquerda, abaixo) que cabe no palco, fora da ficha e da unidade. */
  function posicionarEtiqueta(contorno, { W, H, ancoras3d, obstaculos }) {
    etiqueta.hidden = false;
    const ew = etiqueta.offsetWidth || 76, eh = etiqueta.offsetHeight || 28;
    const caixa = caixaDe(contorno), unid = { x0: caixa.x0 - 3, y0: caixa.y0 - 3, x1: caixa.x1 + 3, y1: caixa.y1 + 3 };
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
      if (lado === 'acima') { x = ax - ew / 2; y = Math.min(ay, caixa.y0) - AFASTAMENTO - eh; }
      else if (lado === 'abaixo') { x = ax - ew / 2; y = Math.max(ay, caixa.y1) + AFASTAMENTO; }
      else if (lado === 'direita') { x = Math.max(ax, caixa.x1) + AFASTAMENTO; y = ay - eh / 2; }
      else { x = Math.min(ax, caixa.x0) - AFASTAMENTO - ew; y = ay - eh / 2; }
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
    if (innerWidth >= 760) return { left: x, top: y, right: x + r.width, bottom: y + r.height };
    const visivel = el.classList.contains('aberta') ? r.height : Math.min(r.height, sonda.offsetHeight || r.height);
    return { left: x, top: y + r.height - visivel, right: x + r.width, bottom: y + r.height };
  };

  let pedido = 0, voltarFoco = null;
  api.abrir = async (u, { parcial = true } = {}) => {
    const meu = ++pedido;
    api.unidade = u;
    voltarFoco = document.activeElement instanceof HTMLElement && !el.contains(document.activeElement) ? document.activeElement : voltarFoco;
    titulo.textContent = rotulo(u);
    el.hidden = false; void el.offsetWidth; el.classList.add('visivel'); setAberta(!parcial || innerWidth >= 760, { avisar: false });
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
