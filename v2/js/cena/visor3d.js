// Modo "3D EM ALTA" da Central 360°: a cena procedural do condomínio, em metros, desenhada em tempo real no navegador.
//
// O app carrega o PACOTE (v2/cena/alta/visor3d.min.js, gerado por scripts/cena360/alta.mjs), nunca este arquivo direto:
// o navegador não resolve o especificador 'three'. A cena é a mesma do pré-render do modo leve (modelo/*.mjs), com as
// mesmas câmeras (tomadas.mjs) e as mesmas regiões de unidade (unidades.mjs). A interface do objeto devolvido é a da
// VistaLeve de js/central360.js (modo, angulo, mostrar, girarPara, carregarZona, atualizarBase, irParaInicio, repouso,
// destruir) mais as tomadas animadas e a seleção de unidades do Jurídico.
//
// Luz (equivalente em tempo real do acumulador de scripts/cena360/web/acumulador.mjs):
//   sol      a mesma DirectionalLight de montarLuz, com sombra PCF (mapa 4096 no computador, 2048 no celular) na caixa
//            da tomada (pose.sombra) — o pré-render soma o disco solar; aqui a penumbra é o raio do filtro PCF;
//   céu      o pré-render soma direções do céu COM sombra (oclusão). Aqui o céu entra como sonda de luz (harmônicos
//            esféricos) calculada da MESMA radiância (luz.radiancia), sem oclusão; um fator por tema compensa a média;
//   retorno  a mesma HemisphereLight de montarLuz;
//   reflexos o mesmo mapa de ambiente (PMREM). Como no acumulador, a parcela difusa dele fica desligada (patch abaixo):
//            ela seria a mesma luz do céu contada duas vezes (e 3,2× mais forte, pela escala dos reflexos).
//   saída    NeutralToneMapping, exposição do tema, degradê do fundo (cena.userData.fundo) e vinheta da pose.
// Por que uma sonda e não a IBL difusa do mapa de ambiente: o mapa (luz.mjs) é 3,2× a radiância do céu e inclui o chão
// no hemisfério de baixo (que já entra pela luz de retorno); a sonda usa exatamente a radiância que o acumulador amostra.
//
// Tempo real × pré-render (o que muda de propósito):
//   - texturas: as MESMAS procedurais, pré-assadas em WebP por alta.mjs (inteiras no computador, meia resolução no
//     celular), num arquivo só por resolução; sem o índice certo, são geradas aqui como no pré-render;
//   - relevos periódicos dos mapas normais (telha, aletas, ripas) somem aos poucos quando a onda fica menor que ~2 px
//     (o pré-render faz a média de 8–32 passadas por pixel; aqui viraria moiré);
//   - resolução adaptativa: em movimento, se o aparelho não sustenta ~22 quadros/s, a densidade de pixels baixa (até
//     45% da máxima); parado, o quadro é redesenhado na máxima (2 no computador, 1,5 no celular).
//
// Interface (ver o objeto `visor` no fim de criarVisor):
//   criarVisor(container, { tema, formato, angulo, setor, estado, progresso }) → Promise<visor>  (após o 1º quadro)
//   visor.modo = 'alta'; visor.angulo (0..1); mostrar(i); girarPara(t, { duracao }); carregarZona(); atualizarBase();
//   irParaInicio({ duracao }); repouso(); destruir(); mostrarFinal(nome);
//   tocarTomada(nome, { cancelar, setor, direto }) → 'fim' | 'cancelado' | 'reduzido' | 'direto' | 'sem-estudio' | 'sem-tomada'
//   selecaoUnidades(bool); irParaUnidade(id, { cancelar, livre }) → 'fim' | 'cancelado' | 'reduzido' | 'sem-unidade'
//   projetarFaces(id) → faces da unidade voltadas para a câmera, na tela, recortadas pelo que fica na frente delas (o
//   próprio bloco, blocos visíveis, coberturas das vagas: unidades.mjs recortarFaces) — a silhueta do Jurídico é
//   desenhada pelo app, em SVG, igual no modo leve; ajustarLivre(livre) → reenquadra a unidade na área livre;
//   destacarUnidade(id | null) → destaque antigo por malhas, só como reserva (o app usa a silhueta)
//   evento 'unidade' no container: detail { id, bloco, apto, face, pavimento }
//   extras: unidadeEm(x, y), projetarUnidade(id), escolherEm(x, y), aproximar(f), estado(), aoQuadro(fn), canvas
import * as THREE from 'three';
import * as texturas from './modelo/texturas.mjs';
import { montarLuz } from './modelo/luz.mjs';
import { montarCondominio, CORES } from './modelo/condominio.mjs';
import { biblioteca } from './modelo/materiais.mjs';
import { pose as poseDaTomada, configurarTomadas, definirAncoras, chegadaSalaDesde, poseAproximacao, SETOR_SALA } from './tomadas.mjs';
import { regioesDasUnidades, facesVisiveis, oclusoresDaCena, recortarFaces, pontoVisivel } from './unidades.mjs';

/* global __ALTA_ID__ */
// Identidade do pacote (alta.mjs a injeta): as texturas pré-assadas só valem para o código que as gerou.
const ALTA_ID = typeof __ALTA_ID__ !== 'undefined' ? __ALTA_ID__ : 'fonte';

// Mesmo patch do acumulador: sem a irradiância difusa do mapa de ambiente (o céu difuso vem da sonda calibrada).
THREE.ShaderChunk.lights_fragment_maps = THREE.ShaderChunk.lights_fragment_maps.replace(
  'iblIrradiance += getIBLIrradiance( geometryNormal );',
  '#ifndef IBL_DIFUSA\n#define IBL_DIFUSA 0.0\n#endif\n\t\t\tiblIrradiance += getIBLIrradiance( geometryNormal ) * IBL_DIFUSA;',
);

export const PASSOS = 60; // vistas da órbita no modo leve (6° cada): mostrar(i) usa a mesma escala
const DURACAO = { explorar: 6000, 'obras-revelar': 2500, chegada: 1400, ir: 1200, vista: 1100, estudio: 1250, fecho: 1300, unidade: 950, inicio: 800 };
// Sonda do céu: fração da irradiância do céu sem oclusão que chega em média (o pré-render tem a oclusão de verdade).
// Calibrada contra o pré-render (mesma câmera, comparação pixel a pixel com scripts/cena360/prova.mjs, n = 8): 0,9
// minimiza a diferença média nas vistas aérea e do Jurídico, nos dois temas (as próximas pediriam ~0,8; a aérea, ~0,9).
const CEU = { claro: 0.9, escuro: 0.9, estudio: 0.85 };
// Reflexos: fator sobre o mapa de ambiente. No pré-render o céu amostrado também brilha no metal, mas com sombra;
// medido, o fator 1 (o mesmo mapa, sem acréscimo) é o que mais se aproxima.
const REFLEXO = 1;
// Parâmetros ajustáveis em tempo de execução (diagnóstico e calibração contra o pré-render).
export const AJUSTE = { ceu: { ...CEU }, reflexo: REFLEXO, vies: 1.6 };
// Setores que chegam a um estúdio (peça isolada). Administrativo e Manutenções chegam às salas de verdade do condomínio
// (salas.mjs, chegadas.mjs): a câmera parte da pose atual, entra pela porta e pousa dentro.
const ESTUDIOS = new Set(['financeiro']);
const DESTAQUE = { claro: '#7357B8', escuro: '#AE96EC' }; // --s-juridico de v2/css/app.css

const temaDoDocumento = () => (document.documentElement.dataset.tema === 'escuro' ? 'escuro' : 'claro');
const formatoDaTela = () => (innerWidth >= 760 && innerWidth / innerHeight >= 1 ? 'paisagem' : 'retrato');
const movimentoReduzido = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const ehCelular = () => !!globalThis.matchMedia?.('(pointer: coarse)').matches || innerWidth < 760;
const lim = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const suave = (t) => { t = lim(t); return t * t * (3 - 2 * t); };
const mod1 = (t) => ((t % 1) + 1) % 1;
const V = (a) => new THREE.Vector3().fromArray(a);

// ---------------------------------------------------------------------------------------------------------------
// TEXTURAS PRÉ-ASSADAS. As texturas procedurais (materiais.mjs → texturas.mjs) custam segundos de CPU no navegador.
// alta.mjs injeta em texturas.mjs um gancho (__definirGancho) e as gera UMA vez, com este mesmo pacote, gravando-as
// como WebP (v2/cena/alta/tex/). Aqui, enquanto biblioteca() monta os materiais, o gancho devolve texturas vazias
// na mesma ordem das chamadas e elas recebem as imagens baixadas. Sem o índice (ou de outro pacote, ou de outras
// cores), tudo volta a ser gerado no navegador, como no pré-render.
const VAZIO = new Float32Array(0);
const assado = { modo: null, fila: [], capturas: [], imagens: null, contadas: 0 };
const gancho = {
  conjunto(orig, px, campo, op) {
    if (assado.modo === 'assado') return { map: texturaVazia(true), roughnessMap: texturaVazia(false), normalMap: texturaVazia(false) };
    const r = orig(px, campo, op);
    if (assado.modo === 'captura') assado.capturas.push({ px, mapas: [['cor', r.map.image], ['rug', r.roughnessMap.image], ['nor', r.normalMap.image]] });
    else assado.contadas++;
    return r;
  },
  texturaEscalar(orig, h, px) {
    if (assado.modo === 'assado') return texturaVazia(false);
    const r = orig(h, px);
    if (assado.modo === 'captura') assado.capturas.push({ px, mapas: [['esc', r.image]] });
    else assado.contadas++;
    return r;
  },
  fbm(orig, ...a) { return assado.modo === 'assado' ? VAZIO : orig(...a); },
  worley(orig, ...a) { return assado.modo === 'assado' ? { f1: VAZIO, borda: VAZIO, id: VAZIO } : orig(...a); },
};
texturas.__definirGancho?.(gancho);

function texturaVazia(srgb) {
  const t = new THREE.Texture();
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  assado.fila.push(t);
  return t;
}

/** Hash curto e estável (FNV-1a) de um texto. */
function hash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); }
const coresDe = (dados) => dados.cores ?? CORES;

/**
 * Para alta.mjs: gera as texturas procedurais com o código deste pacote e devolve cada mapa em WebP (data URL), na
 * resolução inteira e em meia resolução (celular).
 */
export async function capturarTexturas({ qualidade = { cor: 0.85, rug: 0.8, nor: 0.8, esc: 0.9 } } = {}) {
  const dados = await (await fetch(new URL('../dados/condominio.json', import.meta.url))).json();
  assado.modo = 'captura'; assado.capturas = [];
  try { biblioteca(coresDe(dados), null); } finally { assado.modo = null; }
  const meia = (cv) => {
    const px = Math.max(64, cv.width >> 1), c = document.createElement('canvas'); c.width = c.height = px;
    const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(cv, 0, 0, px, px);
    return c;
  };
  return {
    id: ALTA_ID, cores: hash(JSON.stringify(coresDe(dados))),
    texturas: assado.capturas.map((c) => ({ px: c.px, mapas: c.mapas.map(([canal, cv]) => ({
      canal, cheia: cv.toDataURL('image/webp', qualidade[canal]), meia: meia(cv).toDataURL('image/webp', qualidade[canal]) })) })),
  };
}

// Relevos periódicos nos mapas normais (ondas da telha, aletas, ripas): o pré-render os supera-amostra (8 a 32
// passadas por pixel); em tempo real, quando uma onda cabe em menos de ~2 pixels, ela vira moiré nos reflexos. O
// relevo some aos poucos conforme a pegada do pixel na textura (ondas por pixel), como faria a média das passadas.
const ONDAS = { telha: 4, veneziana: 8, ripas: 4.2, fibrocimento: 8, fibrocimentoClaro: 8 };
function suavizarOndas(mat, ondasPorRepeticao) {
  if (!mat?.normalMap || mat.userData.ondas) return;
  mat.userData.ondas = ondasPorRepeticao;
  const antes = mat.onBeforeCompile, chave = mat.customProgramCacheKey;
  mat.onBeforeCompile = function (sh, r) {
    antes?.call(this, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;',
      `mapN.xy *= normalScale * (1.0 - smoothstep(0.28, 0.55, max(length(dFdx(vNormalMapUv)), length(dFdy(vNormalMapUv))) * ${ondasPorRepeticao.toFixed(2)}));`));
  };
  mat.customProgramCacheKey = function () { return `${chave ? chave.call(this) : ''}|ondas${ondasPorRepeticao}`; };
  mat.needsUpdate = true;
}

// ---------------------------------------------------------------------------------------------------------------
// downloads com progresso. O carregador do pacote (alta.mjs) já pode ter começado alguns deles, em paralelo com o
// download deste motor: a resposta adiantada é usada uma vez, pela URL.
function adiantado(url) {
  const mapa = globalThis.__visor3dPre, href = String(url);
  const p = mapa?.get(href);
  if (!p) return null;
  mapa.delete(href);
  return p.then((r) => r ?? fetch(url));
}
async function baixar(url, aoBytes) {
  const r = await (adiantado(url) ?? fetch(url));
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  if (!r.body?.getReader) { const b = await r.blob(); aoBytes?.(b.size); return b; }
  const leitor = r.body.getReader(), partes = [];
  for (;;) { const { done, value } = await leitor.read(); if (done) break; partes.push(value); aoBytes?.(value.length); }
  return new Blob(partes, { type: r.headers.get('content-type') ?? '' });
}
async function carregarImagem(blob) {
  const url = URL.createObjectURL(blob), img = new Image();
  img.decoding = 'async'; img.src = url;
  try { await img.decode(); } finally { URL.revokeObjectURL(url); }
  return img;
}

// ---------------------------------------------------------------------------------------------------------------
// luz e sombra
/** Harmônicos esféricos (L2) da radiância do céu no hemisfério de cima, como o acumulador o amostra (y ≥ 0,04). */
function sondaDoCeu(radiancia, intensidade) {
  const sh = new THREE.SphericalHarmonics3(), base = new Array(9), d = new THREE.Vector3(), n = 40, m = 80, corte = 0.04;
  const w = (2 * Math.PI) / (n * m); // o acumulador pesa cada amostra por 2π (hemisfério inteiro)
  for (let i = 0; i < n; i++) {
    const y = corte + (1 - corte) * (i + 0.5) / n, r = Math.sqrt(1 - y * y);
    for (let j = 0; j < m; j++) {
      const fi = 2 * Math.PI * (j + 0.5) / m;
      d.set(r * Math.cos(fi), y, r * Math.sin(fi));
      const L = radiancia(d);
      THREE.SphericalHarmonics3.getBasisAt(d, base);
      for (let k = 0; k < 9; k++) { const c = sh.coefficients[k]; c.x += L.r * base[k] * w; c.y += L.g * base[k] * w; c.z += L.b * base[k] * w; }
    }
  }
  const s = new THREE.LightProbe(sh, intensidade);
  s.name = 'sonda-ceu';
  return s;
}

/** Prepara a luz de montarLuz/montarSet para o tempo real: sol com sombra PCF, céu amostrado desligado, sonda. */
function prepararLuz(cena, luz, { mapa, fatorCeu }) {
  luz.sol.castShadow = true;
  if (mapa) luz.sol.shadow.mapSize.set(mapa, mapa);
  luz.sol.shadow.autoUpdate = true;
  luz.ceu.castShadow = false; luz.ceu.intensity = 0; luz.ceu.visible = false;
  const sonda = sondaDoCeu(luz.radiancia, fatorCeu);
  cena.add(sonda);
  luz.sonda = sonda;
  luz.caixa = null;
  return luz;
}

/** Caixa de sombra do sol na tomada (mesma regra do acumulador). Só refaz o mapa quando a caixa muda de verdade. */
function ajustarSombra(luz, sombra, { forcar = false, penumbra = 0.16 } = {}) {
  if (!sombra) return false;
  const c = sombra.centro?.isVector3 ? sombra.centro : V(sombra.centro ?? [0, 0, 0]), R = sombra.raio ?? 10;
  const a = luz.caixa;
  if (!forcar && a && a.c.distanceTo(c) < 0.06 * a.R && Math.abs(R - a.R) < 0.08 * a.R) return false;
  const dir = luz.dSol, l = luz.sol;
  l.position.copy(c).addScaledVector(dir, R * 3);
  l.target.position.copy(c); l.target.updateMatrixWorld(); l.updateMatrixWorld();
  Object.assign(l.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: R * 0.5, far: R * 6 });
  l.shadow.camera.updateProjectionMatrix();
  const texel = (2 * R) / l.shadow.mapSize.x;
  l.shadow.radius = lim((penumbra * Math.min(1, R / 30)) / texel, 1, 4); // ~penumbra do disco solar, em texels
  // sem o sorteio do disco solar do pré-render, a auto-sombra das coberturas em leve caimento vira listras: o desvio
  // pela normal acompanha o tamanho do texel (e o raio do filtro)
  l.userData.vies0 ??= { normal: l.shadow.normalBias, bias: l.shadow.bias };
  l.shadow.normalBias = Math.max(l.userData.vies0.normal, texel * AJUSTE.vies * Math.max(1, l.shadow.radius * 0.5));
  l.shadow.bias = l.userData.vies0.bias;
  luz.caixa = { c: c.clone(), R };
  return true;
}

// Fundo (degradê do tema, sem curva de tons: o branco do tema continua branco) e vinheta da lente (multiplicativa).
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
function quadroTela(material) {
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    .setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const m = new THREE.Mesh(g, material); m.frustumCulled = false;
  const s = new THREE.Scene(); s.add(m);
  return s;
}
function criarTela() {
  const fundo = new THREE.ShaderMaterial({
    uniforms: { topo: { value: new THREE.Color() }, base: { value: new THREE.Color() } }, vertexShader: VERT, depthTest: false, depthWrite: false,
    fragmentShader: `uniform vec3 topo, base; varying vec2 vUv;
      float pont(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ vec3 c = mix(base, topo, smoothstep(0.0, 1.0, vUv.y)); gl_FragColor = vec4(c + (pont(gl_FragCoord.xy) - 0.5) / 255.0, 1.0); }`,
  });
  const vinheta = new THREE.ShaderMaterial({
    uniforms: { k: { value: 0.1 } }, vertexShader: VERT, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    fragmentShader: 'uniform float k; varying vec2 vUv; void main(){ vec2 d = vUv - 0.5; gl_FragColor = vec4(vec3(1.0 - k * dot(d, d) * 1.6), 1.0); }',
  });
  return { fundo, vinheta, cenaFundo: quadroTela(fundo), cenaVinheta: quadroTela(vinheta), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
}
function corFundo(hex) { return new THREE.Color(hex).convertLinearToSRGB(); } // como no acumulador: valores sRGB diretos

// ---------------------------------------------------------------------------------------------------------------
// poses
function misturarPose(a, b, w) {
  if (w >= 1) return b;
  const l3 = (x, y) => x.map((v, k) => v + (y[k] - v) * w);
  return { ...b, pos: l3(a.pos, b.pos), alvo: l3(a.alvo, b.alvo), fov: a.fov + (b.fov - a.fov) * w,
    desvio: l3(a.desvio ?? [0, 0], b.desvio ?? [0, 0]), perto: Math.min(a.perto ?? 0.3, b.perto ?? 0.3), longe: Math.max(a.longe ?? 2500, b.longe ?? 2500),
    vinheta: (a.vinheta ?? 0.1) + ((b.vinheta ?? 0.1) - (a.vinheta ?? 0.1)) * w, exposicao: (a.exposicao ?? 1) + ((b.exposicao ?? 1) - (a.exposicao ?? 1)) * w,
    ocultar: w > 0.5 ? b.ocultar : a.ocultar, sombra: b.sombra ?? a.sombra };
}
const distanciaPose = (a, b) => V(a.pos).distanceTo(V(b.pos)) + V(a.alvo).distanceTo(V(b.alvo)) + Math.abs(a.fov - b.fov) * 0.5;

// ---------------------------------------------------------------------------------------------------------------
/**
 * Cria o visor 3D dentro de `container` (a div .palco-cena) e resolve quando o primeiro quadro está desenhado.
 * @param {HTMLElement} container
 * @param {object} o  { tema, formato, angulo (0..1), setor, estado ('central'|'operacoes'|'setor'), progresso(f 0..1) }
 */
export async function criarVisor(container, o = {}) {
  const progresso = o.progresso ?? (() => {});
  let fProg = 0;
  const avancar = (f) => { if (f > fProg + 0.004 || f >= 1) { fProg = Math.max(fProg, Math.min(1, f)); try { progresso(fProg); } catch { /* interface */ } } };
  const celular = ehCelular();
  const base = import.meta.url;

  // 1) downloads em paralelo: dados do condomínio e índice das texturas pré-assadas
  let baixados = 0, total = 0;
  const contar = (n) => { baixados += n; if (total) avancar(0.78 * Math.min(1, baixados / total)); };
  const T0 = performance.now(), tempos = {};
  const marcar = (nome) => { tempos[nome] = Math.round(performance.now() - T0); };
  const pDados = baixar(new URL('../dados/condominio.json', base), contar).then((b) => b.text()).then(JSON.parse);
  const urlIndice = new URL('./tex/indice.json', base);
  const pIndice = (adiantado(urlIndice) ?? fetch(urlIndice)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [dados, indice] = await Promise.all([pDados, pIndice]);
  const coresOk = !!indice?.pacotes && indice.id === ALTA_ID && indice.cores === hash(JSON.stringify(coresDe(dados)));
  const resolucao = celular ? 'meia' : 'cheia';
  const pacote = coresOk ? indice.pacotes?.[resolucao] : null;
  if (pacote) total = baixados + pacote.bytes; // dados (já baixados) + pacote de texturas
  else console.info('[visor3d] sem texturas pré-assadas válidas para este pacote: gerando no navegador', indice ? '(índice de outro pacote ou outras cores)' : '');

  // 2) renderizador
  const canvas = document.createElement('canvas');
  canvas.className = 'visor3d';
  canvas.setAttribute('aria-hidden', 'true');
  // invisível até o primeiro quadro: enquanto carrega, o quadro do modo leve continua à vista por baixo
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:pan-y;outline:none;-webkit-tap-highlight-color:transparent;opacity:0';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.autoClear = false;
  renderer.info.autoReset = false; // contagem por quadro inteiro (fundo + sombras + cena + vinheta)
  const prMax = Math.min(globalThis.devicePixelRatio || 1, celular ? 1.5 : 2);
  renderer.setPixelRatio(prMax);
  container.append(canvas);
  let W = Math.max(1, container.clientWidth), H = Math.max(1, container.clientHeight);
  renderer.setSize(W, H, false);
  const tela = criarTela();
  const camera = new THREE.PerspectiveCamera(30, W / H, 1, 2500);
  const mapaSombra = celular ? 2048 : 4096;

  // 3) cena do condomínio
  const s = {
    tema: o.tema === 'escuro' || o.tema === 'claro' ? o.tema : temaDoDocumento(),
    formato: o.formato === 'paisagem' || o.formato === 'retrato' ? o.formato : formatoDaTela(),
    dados, cena: new THREE.Scene(), luz: null, modelo: null,
    ativa: 'condominio', estudio: null, estudios: new Map(), pecas: null, pecasFalhou: false,
    base: { tipo: 'orbita', t: mod1(o.angulo ?? 0) }, orbitaT: mod1(o.angulo ?? 0),
    ajuste: { zoom: 1, pan: new THREE.Vector3() }, poseAtual: null,
    ocultos: new Set(), anim: null, destaque: null, selecao: false, unidades: null,
    sujo: true, raf: 0, visivel: true, destruido: false, emMovimento: false, ultimoQuadro: 0, quadros: 0,
  };
  s.cena.name = 'condominio';
  configurarTomadas(dados);
  s.luz = prepararLuz(s.cena, montarLuz(s.cena, renderer, s.tema, { norte: dados.norte ?? 0, sombra: mapaSombra }), { mapa: mapaSombra, fatorCeu: AJUSTE.ceu[s.tema] });

  // materiais: com o índice válido, as texturas vêm prontas (gancho em modo 'assado')
  assado.fila = []; assado.contadas = 0;
  let pTexturas = Promise.resolve();
  if (coresOk) {
    assado.modo = 'assado';
    try { biblioteca(coresDe(dados), s.luz.ambiente); } finally { assado.modo = null; }
    const fila = assado.fila; assado.fila = [];
    const arquivos = indice.texturas.flatMap((t) => t.mapas);
    if (fila.length && fila.length !== arquivos.length) console.warn('[visor3d] índice de texturas com', arquivos.length, 'mapas; a biblioteca pediu', fila.length);
    // um arquivo com todos os mapas desta resolução; cada um é um pedaço [início, tamanho] dele
    pTexturas = baixar(new URL(`./tex/${pacote.arquivo}`, base), contar).then((blob) => Promise.all(fila.map(async (tex, k) => {
      const m = arquivos[k]?.[resolucao];
      if (!m) return;
      tex.image = await carregarImagem(blob.slice(m[0], m[0] + m[1], 'image/webp'));
      tex.needsUpdate = true;
    })));
  } else avancar(0.05);
  await new Promise((r) => setTimeout(r, 0));
  marcar('dados');
  s.modelo = montarCondominio(s.cena, dados, { tema: s.tema, luz: s.luz, renderer, interativo: true });
  marcar('montagem');
  if (assado.contadas) console.info(`[visor3d] ${assado.contadas} textura(s) geradas no navegador (fora do pré-assado)`);
  definirAncoras(s.modelo.ancoras);
  for (const [nome, n] of Object.entries(ONDAS)) suavizarOndas(s.modelo.materiais?.[nome], n);
  trocarAmbiente(s.cena, s.luz.ambiente, AJUSTE.reflexo); // biblioteca() guarda os materiais em cache (ambiente do 1º tema que os criou)
  const nomes = new Map(); // objetos que as tomadas escondem (ex.: os outros blocos no Jurídico)
  for (const t of dados.torres) { const ob = s.cena.getObjectByName(t.id); if (ob) nomes.set(t.id, ob); }
  { const ob = s.cena.getObjectByName('entorno-torres-vizinhas'); if (ob) nomes.set(ob.name, ob); } // Jurídico, fundos a oeste
  const caixasTorres = dados.torres.map((t) => ({ bloco: t.bloco, id: t.id, caixa: nomes.get(t.id) ? new THREE.Box3().setFromObject(nomes.get(t.id)) : null }));
  avancar(Math.max(fProg, coresOk ? 0.3 : 0.6));
  await pTexturas;
  marcar('texturas');
  avancar(0.82);

  // ---------------------------------------------------------------------------------------------------------------
  // câmera e quadro
  const aspecto = () => W / H;
  // Mesmo enquadramento do modo leve: as tomadas são calculadas na proporção da IMAGEM pré-renderizada (3:4 no
  // retrato, 16:9 na paisagem) e convertidas para a janela visível do palco, com o mesmo recorte do quadro leve
  // (object-fit: cover + object-position do CSS, lido de uma sonda). Sai uma pose comum (fov + descentramento), então
  // as animações entre tomadas, unidades e poses livres continuam interpolando sem salto.
  const ASPECTO_IMAGEM = { retrato: 3 / 4, paisagem: 16 / 9 };
  const sonda = document.createElement('img');
  sonda.className = 'sonda-quadro'; sonda.alt = ''; sonda.hidden = true; sonda.setAttribute('aria-hidden', 'true');
  container.append(sonda);
  function posicaoQuadro() {
    // a VistaLeve esvazia o palco ao sair (replaceChildren): sem a sonda no documento, o estilo viria vazio
    if (!sonda.isConnected) container.append(sonda);
    const [px, py] = (getComputedStyle(sonda).objectPosition || '50% 50%').split(' ').map((v) => parseFloat(v) / 100);
    return [Number.isFinite(px) ? px : 0.5, Number.isFinite(py) ? py : 0.5];
  }
  const aspectoImagem = () => ASPECTO_IMAGEM[s.formato] ?? aspecto();
  function comoQuadro(p) {
    const ai = ASPECTO_IMAGEM[s.formato];
    if (!ai || !p) return p;
    const [px, py] = posicaoQuadro();
    const esc = Math.max(W / ai, H), iw = ai * esc, ih = esc;      // imagem escalada para cobrir o palco (px)
    const x0 = (iw - W) * px, y0 = (ih - H) * py;                  // janela do palco dentro da imagem
    const [dx, dy] = p.desvio ?? [0, 0];
    const fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(p.fov) / 2) * H / ih));
    return { ...p, fov, desvio: [(x0 + W / 2 + dx * iw - iw / 2) / W, (y0 + H / 2 + dy * ih - ih / 2) / H] };
  }
  const tomadaComoQuadro = (nome, t) => comoQuadro(poseDaTomada(nome, t, s.formato, aspectoImagem()));
  function poseBase(b = s.base) {
    switch (b.tipo) {
      case 'orbita': return tomadaComoQuadro('orbita', b.t);
      case 'tomada': return tomadaComoQuadro(b.nome, b.t);
      case 'unidade': return poseUnidade(b.u);
      case 'estudio': return comoQuadro(s.pecas.poseEstudio(b.setor, b.t, s.formato, aspectoImagem(), b.variante));
      case 'fixa': return b.pose;
      default: return tomadaComoQuadro('orbita', 0);
    }
  }
  /** Zoom (aproximação rumo ao alvo) e deslocamento do usuário sobre a pose de repouso. */
  function comAjuste(p) {
    const a = s.ajuste;
    if (a.zoom === 1 && a.pan.lengthSq() === 0) return p;
    const pos = V(p.pos), alvo = V(p.alvo);
    pos.sub(alvo).multiplyScalar(a.zoom).add(alvo);
    pos.add(a.pan); alvo.add(a.pan);
    return { ...p, pos: pos.toArray(), alvo: alvo.toArray(), perto: Math.min(p.perto ?? 0.3, 0.5) };
  }
  function aplicarCamera(p) {
    camera.fov = p.fov; camera.aspect = aspecto();
    camera.near = Math.max(0.005, p.perto ?? 0.3); camera.far = Math.min(p.longe ?? 2500, 3000);
    camera.position.fromArray(p.pos); camera.up.set(0, 1, 0); camera.lookAt(V(p.alvo));
    const [dx, dy] = p.desvio ?? [0, 0];
    if (dx || dy) camera.setViewOffset(W, H, dx * W, dy * H, W, H); else camera.clearViewOffset();
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    s.poseAtual = p;
    s.mudou = performance.now();
  }
  function aplicarOcultos(lista) {
    const novos = new Set(s.ativa === 'condominio' ? (lista ?? []) : []);
    let mudou = false;
    for (const [nome, ob] of nomes) { const v = !novos.has(nome); if (ob.visible !== v) { ob.visible = v; mudou = true; } }
    s.ocultos = novos;
    if (mudou) renderer.shadowMap.needsUpdate = true;
  }
  /** Calcula e aplica a pose do estado atual (base + ajuste do usuário, ou a mistura de uma animação). */
  /** Portas das salas e luz de trabalho da bancada (p.portas, p.luzTrabalho): só quando mudam (e então as sombras). */
  function aplicarSalas(p) {
    const chave = `${Object.entries(p.portas ?? {}).map(([k, v]) => `${k}:${(+v).toFixed(2)}`).join(',')}|${(+(p.luzTrabalho ?? 0)).toFixed(2)}`;
    if (chave === s.chaveSalas) return;
    s.chaveSalas = chave;
    try { s.modelo.antesDoQuadro?.({}, { portas: p.portas, luzTrabalho: p.luzTrabalho ?? 0 }); } catch (erro) { console.warn('[visor3d] salas:', erro); }
    renderer.shadowMap.needsUpdate = true;
  }
  function atualizarCamera(p) {
    p ??= comAjuste(poseBase());
    aplicarCamera(p);
    if (s.ativa === 'condominio') {
      aplicarSalas(p);
      aplicarOcultos(p.ocultar);
      if (ajustarSombra(s.luz, p.sombra ?? s.modelo.sombraPadrao)) renderer.shadowMap.needsUpdate = true;
    } else if (s.estudio) {
      if (ajustarSombra(s.estudio.luz, p.sombra ?? s.estudio.sombraPadrao, { penumbra: 0.03 })) renderer.shadowMap.needsUpdate = true;
    }
    pedir();
  }

  function desenhar() {
    const cena = s.ativa === 'estudio' && s.estudio ? s.estudio.cena : s.cena;
    const luz = s.ativa === 'estudio' && s.estudio ? s.estudio.luz : s.luz;
    const p = s.poseAtual ?? {};
    renderer.info.reset();
    const [fTopo, fBase] = cena.userData.fundo ?? luz.fundo ?? ['#000000', '#000000'];
    tela.fundo.uniforms.topo.value.copy(corFundo(fTopo)); tela.fundo.uniforms.base.value.copy(corFundo(fBase));
    tela.vinheta.uniforms.k.value = p.vinheta ?? 0.1;
    renderer.toneMappingExposure = (luz.exposicao ?? 1) * (p.exposicao ?? 1);
    renderer.setRenderTarget(null);
    renderer.clear(true, true, false);
    renderer.render(tela.cenaFundo, tela.cam);
    renderer.render(cena, camera);
    renderer.render(tela.cenaVinheta, tela.cam);
    s.quadros++;
  }

  // laço sob demanda: só desenha quando algo mudou ou durante animações; para com a aba oculta ou o palco fora da tela
  const ativo = () => !s.destruido && s.visivel && !document.hidden;
  function pedir() { s.sujo = true; agendar(); }
  function agendar() {
    if (s.destruido || s.raf) return;
    if (ativo()) s.raf = requestAnimationFrame(quadro);
    else if (s.anim && !s.tAnim) s.tAnim = setTimeout(() => { s.tAnim = 0; passoAnimacao(performance.now()); agendar(); }, 120); // aba oculta: a animação termina sem desenhar
  }
  // Resolução adaptativa: em movimento (animação, arrasto), se o aparelho não sustenta ~22 quadros/s, a densidade de
  // pixels baixa aos poucos (até 45% da máxima); parado, o quadro é sempre redesenhado na resolução máxima.
  const PR = { max: prMax, min: Math.max(0.5, prMax * 0.45), mov: prMax, ema: 0, ultimo: 0 };
  const aplicarPR = (pr) => { if (Math.abs(renderer.getPixelRatio() - pr) > 0.01) renderer.setPixelRatio(pr); };
  function quadro(agora) {
    s.raf = 0;
    if (!ativo()) { agendar(); return; }
    passoAnimacao(agora);
    if (s.sujo) {
      s.sujo = false;
      const movendo = !!s.anim || s.arrastando || agora - (s.mudou ?? -1e9) < 350;
      if (movendo) {
        const dt = PR.ultimo ? agora - PR.ultimo : 0;
        if (dt > 0 && dt < 1500) {
          PR.ema = PR.ema ? PR.ema * 0.6 + dt * 0.4 : dt;
          if (PR.ema > 45 && PR.mov > PR.min) PR.mov = Math.max(PR.min, PR.mov * 0.8);
          else if (PR.ema < 24 && PR.mov < PR.max) PR.mov = Math.min(PR.max, PR.mov * 1.1);
        }
        PR.ultimo = agora;
        aplicarPR(PR.mov);
        clearTimeout(s.tRepouso);
        s.tRepouso = setTimeout(() => { s.tRepouso = 0; pedir(); }, 260); // parado: um quadro na resolução máxima
      } else { PR.ultimo = 0; PR.ema = 0; aplicarPR(PR.max); }
      const t0 = performance.now();
      desenhar();
      s.ultimoQuadro = performance.now() - t0;
      s.aoQuadro?.forEach((f) => f(agora));
    }
    if (s.anim) agendar();
  }

  // ---------------------------------------------------------------------------------------------------------------
  // animações (uma de cada vez: a nova cancela a anterior e parte de onde a câmera está)
  function cancelarAnimacao(motivo = 'cancelado') {
    const a = s.anim;
    if (!a) return;
    s.anim = null;
    if (s.poseAtual) s.base = { tipo: 'fixa', pose: s.poseAtual, origem: a.base?.(a.ultimoT ?? 0) };
    a.resolver(motivo);
  }
  /**
   * @param {object} a { duracao, base(t) → estado base, misturar (pose inicial) ou null, antes(t, pose), fim(), sinal }
   */
  function animar(a) {
    cancelarAnimacao();
    return new Promise((resolver) => {
      const anim = { ...a, inicio: performance.now(), resolver, ultimoT: 0 };
      if (a.sinal) {
        if (a.sinal.aborted) { resolver('cancelado'); return; }
        a.sinal.addEventListener('abort', () => { if (s.anim === anim) cancelarAnimacao('cancelado'); }, { once: true });
      }
      s.anim = anim; s.emMovimento = true;
      passoAnimacao(anim.inicio);
      agendar();
    });
  }
  function passoAnimacao(agora) {
    const a = s.anim;
    if (!a) return;
    const t = a.duracao > 0 ? lim((agora - a.inicio) / a.duracao) : 1;
    a.ultimoT = t;
    s.base = a.base(t);
    let p = poseBase();
    if (a.de) p = misturarPose(a.de, p, a.peso ? a.peso(t) : suave(Math.min(1, t / 0.6)));
    a.antes?.(t, p);
    atualizarCamera(p);
    // título e dado entram na desaceleração: o app ouve 'desacelerando' no palco (faltando ~0,8 s da trajetória). Um
    // trecho intermediário de uma sequência (sair da sala antes de ir a outro lugar, o fecho na bancada antes do corte
    // para Obras) não avisa: quem avisa é o último trecho, o que de fato pousa.
    if (!a.desacelerou && !a.intermediaria && a.duracao - (agora - a.inicio) <= 800) { a.desacelerou = true; avisarDesaceleracao(); }
    if (t >= 1) {
      s.anim = null; s.emMovimento = false;
      a.fim?.();
      a.resolver(a.resultado ?? 'fim');
      pedir();
    }
  }
  function avisarDesaceleracao() { container.dispatchEvent(new CustomEvent('desacelerando', { bubbles: true })); }
  /** Pose inicial da mistura: nenhuma se a câmera já está (quase) no começo do caminho. */
  function deOnde(p0) {
    const atual = s.poseAtual;
    if (!atual || !p0) return null;
    return distanciaPose(atual, p0) < 0.05 ? null : { ...atual };
  }

  // ---------------------------------------------------------------------------------------------------------------
  // estúdios dos setores (pecas.mjs: pedaço separado do pacote, baixado só quando preciso)
  async function carregarPecas() {
    if (s.pecas) return s.pecas;
    if (s.pecasFalhou) return null;
    try { s.pecas = await import('./pecas.mjs'); return s.pecas; } catch (e) { s.pecasFalhou = true; console.warn('[visor3d] estúdios indisponíveis:', e); return null; }
  }
  async function prepararEstudio(setor) {
    const pecas = await carregarPecas();
    if (!pecas?.montarEstudio || !pecas?.poseEstudio) return null;
    const chave = `${setor}|${s.tema}`;
    if (s.estudios.has(chave)) { const e = s.estudios.get(chave); s.estudios.delete(chave); s.estudios.set(chave, e); return e; }
    try {
      const cena = new THREE.Scene(); cena.name = `estudio-${setor}`;
      const r = pecas.montarEstudio(cena, { setor, tema: s.tema, renderer, dados });
      const e = { setor, tema: s.tema, cena, luz: prepararLuz(cena, r.luz, { mapa: celular ? 1024 : null, fatorCeu: AJUSTE.ceu.estudio }), sombraPadrao: r.sombraPadrao, antesDoQuadro: r.antesDoQuadro };
      if (e.luz.recorte) e.luz.recorte.shadow.autoUpdate = true;
      r.antesDoQuadro?.({ t: 1, tema: s.tema, formato: s.formato, tomada: `estudio-${setor}` }, pecas.poseEstudio(setor, 1, s.formato, aspecto()));
      ajustarSombra(e.luz, e.sombraPadrao, { forcar: true, penumbra: 0.03 });
      const camTmp = camera.clone(); aplicarPoseEm(camTmp, pecas.poseEstudio(setor, 1, s.formato, aspecto()));
      await renderer.compileAsync(cena, camTmp).catch(() => renderer.compile(cena, camTmp));
      s.estudios.set(chave, e);
      while (s.estudios.size > 2) { const [k, velho] = s.estudios.entries().next().value; if (velho === s.estudio) break; s.estudios.delete(k); descartarCena(velho.cena, velho.luz); }
      return e;
    } catch (erro) { console.warn('[visor3d] estúdio', setor, 'falhou:', erro); return null; }
  }
  function aplicarPoseEm(cam, p) {
    cam.fov = p.fov; cam.aspect = aspecto(); cam.near = Math.max(0.005, p.perto ?? 0.3); cam.far = p.longe ?? 2500;
    cam.position.fromArray(p.pos); cam.lookAt(V(p.alvo)); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  function mostrarCena(qual, estudio = null) {
    if (s.ativa === qual && s.estudio === estudio) return;
    s.ativa = qual; s.estudio = estudio;
    if (qual === 'estudio') aplicarOcultos([]);
    renderer.shadowMap.needsUpdate = true;
    if (s.luz) s.luz.caixa = null;
    if (estudio) estudio.luz.caixa = null;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // tomadas
  const duracaoDe = (nome) => (nome === 'explorar' ? DURACAO.explorar : nome === 'obras-revelar' ? DURACAO['obras-revelar'] : nome === 'fecho-bancada' ? DURACAO.fecho
    : nome.startsWith('juridico-ir-') ? DURACAO.ir : nome.startsWith('juridico') ? DURACAO.vista : DURACAO.chegada);
  const ehAnimada = (nome) => nome === 'explorar' || nome === 'obras-revelar' || nome === 'fecho-bancada' || nome.startsWith('chegada-') || nome.startsWith('juridico-ir-');

  async function tomadaCondominio(nome, { sinal, direto, duracao, corte = false, intermediaria = false } = {}) {
    try { poseDaTomada(nome, 1, s.formato, aspectoImagem()); } catch { return 'sem-tomada'; }
    // dentro de uma sala (ou a caminho dela): sai pela porta antes de ir a outro lugar; o fecho na bancada é ali mesmo
    if (s.lugarSala && nome !== 'fecho-bancada' && !corte && !direto && !movimentoReduzido() && s.ativa === 'condominio') {
      const r = await sairDaSala(sinal);
      if (r === 'cancelado') return 'cancelado';
    }
    if (nome !== 'fecho-bancada') s.lugarSala = null;
    const vindoDoEstudio = s.ativa !== 'condominio' || corte; // corte seco: sem mistura com a pose anterior
    mostrarCena('condominio');
    s.ajuste.zoom = 1; s.ajuste.pan.set(0, 0, 0);
    const animada = ehAnimada(nome);
    if (direto || movimentoReduzido()) {
      cancelarAnimacao();
      s.base = animada ? { tipo: 'tomada', nome, t: 1 } : { tipo: 'tomada', nome, t: 0 };
      atualizarCamera(); avisarDesaceleracao();
      return direto ? 'direto' : 'reduzido';
    }
    const p0 = tomadaComoQuadro(nome, 0);
    const de = vindoDoEstudio ? null : deOnde(animada ? p0 : null) ?? (animada ? null : { ...s.poseAtual });
    return animar({
      duracao: duracao ?? duracaoDe(nome), sinal, de, intermediaria,
      base: animada ? (t) => ({ tipo: 'tomada', nome, t }) : () => ({ tipo: 'tomada', nome, t: 0 }),
      peso: animada ? undefined : (t) => suave(t),
    });
  }

  /**
   * Chegada à sala do setor (Administrativo → Administração; Manutenções → base da zeladora) a partir da pose ATUAL,
   * qualquer que seja: arco por fora do conjunto (ou subida acima dos telhados, se a câmera estiver baixa), aproximação
   * pela circulação, porta abrindo, vão e pouso — chegadas.mjs, a mesma conta do pré-render. Vindo de um estúdio
   * (Financeiro), parte da órbita no ângulo em que a pessoa a deixou. Uma mistura curta absorve o zoom/deslocamento da
   * pessoa sobre a pose de repouso.
   * `s.lugarSala` = { setor, u }: a câmera está no caminho de aproximação daquela sala (u: 0 revelação … 1 pouso).
   *   – pedido de novo da MESMA sala no meio do caminho (toque duplo): continua de onde está, sem refazer o arco;
   *   – pedido de OUTRA sala ou de qualquer outro lugar: primeiro sai de ré pelo mesmo caminho (porta, corredor) até a
   *     revelação — nunca atravessa parede, forro nem telhado — e então segue.
   */
  async function tomadaSala(setor, nome, { sinal, direto } = {}) {
    if (!SETOR_SALA[setor]) return 'sem-tomada';
    const vindoDoEstudio = s.ativa !== 'condominio';
    mostrarCena('condominio');
    s.ajuste.zoom = 1; s.ajuste.pan.set(0, 0, 0);
    if (direto || movimentoReduzido()) {
      cancelarAnimacao();
      s.base = { tipo: 'tomada', nome, t: 1 }; s.lugarSala = { setor, u: 1 };
      atualizarCamera(); avisarDesaceleracao();
      return direto ? 'direto' : 'reduzido';
    }
    const aqui = s.lugarSala;
    if (aqui?.setor === setor) { // já está nela (ou a caminho): completa a aproximação
      const u0 = aqui.u;
      if (u0 >= 0.999) { cancelarAnimacao(); s.base = { tipo: 'tomada', nome, t: 1 }; atualizarCamera(); return 'fim'; }
      return animar({
        duracao: Math.max(300, 1400 * (1 - u0)), sinal, de: { ...s.poseAtual }, peso: (t) => suave(Math.min(1, t / 0.15)),
        base: (t) => { const u = u0 + (1 - u0) * t; s.lugarSala = { setor, u }; return { tipo: 'fixa', pose: comoQuadro(poseAproximacao(setor, u, s.formato)) }; },
        fim: () => { s.base = { tipo: 'tomada', nome, t: 1 }; s.lugarSala = { setor, u: 1 }; },
      });
    }
    let livre = false, origem = null;
    if (aqui && aqui.u >= 0.999) origem = aqui.setor; // repousando na outra sala: trajeto contínuo (porta → arco → porta)
    else if (aqui) { // a caminho da outra sala: volta de ré pelo mesmo caminho até a revelação dela
      const r = await sairDaSala(sinal);
      if (r === 'cancelado') return 'cancelado';
      livre = true;
    }
    const de = vindoDoEstudio || !s.poseAtual ? tomadaComoQuadro('orbita', s.orbitaT ?? 0) : { ...s.poseAtual };
    const traj = chegadaSalaDesde(setor, de, s.formato, { quadro: comoQuadro, livre, origem });
    s.lugarSala = null;
    return animar({
      duracao: traj.duracao * 1000, sinal, de: vindoDoEstudio || livre ? null : de, peso: (t) => suave(Math.min(1, t / 0.12)),
      base: (t) => {
        // onde a câmera está (para um novo pedido no meio do caminho): saindo da sala de origem, no arco (por fora) ou
        // na aproximação do destino
        const c1 = traj.cortes[0], u = traj.aproximacaoEm(t);
        s.lugarSala = origem && t < c1 ? { setor: origem, u: 1 - t / c1 } : u === null ? null : { setor, u };
        return { tipo: 'fixa', pose: traj.pose(t) };
      },
      fim: () => { s.base = { tipo: 'tomada', nome, t: 1 }; s.lugarSala = { setor, u: 1 }; },
    });
  }
  /** Sai da sala de ré pelo caminho de aproximação, até a revelação (ponto aberto, por fora). Sem sala: nada. */
  function sairDaSala(sinal) {
    const aqui = s.lugarSala;
    if (!aqui || s.ativa !== 'condominio') { s.lugarSala = null; return Promise.resolve('fim'); }
    if (movimentoReduzido()) { s.lugarSala = null; return Promise.resolve('reduzido'); }
    const u0 = aqui.u;
    return animar({
      duracao: Math.max(250, 800 * u0), sinal, de: { ...s.poseAtual }, peso: (t) => suave(Math.min(1, t / 0.15)), intermediaria: true,
      base: (t) => { const u = u0 * (1 - suave(t)); s.lugarSala = u > 0.001 ? { setor: aqui.setor, u } : null; return { tipo: 'fixa', pose: comoQuadro(poseAproximacao(aqui.setor, u, s.formato)) }; },
      fim: () => { s.lugarSala = null; },
    });
  }

  async function tomadaEstudio(setor, variante, { sinal, direto } = {}) {
    const e = s.estudio?.setor === setor && s.estudio.tema === s.tema && s.ativa === 'estudio' ? s.estudio : await prepararEstudio(setor);
    if (!e) return 'sem-estudio';
    if (sinal?.aborted || s.destruido) return 'cancelado';
    const tomada = `estudio-${setor}${variante ? `-${variante}` : ''}`;
    const antes = (t, p) => { try { e.antesDoQuadro?.({ t, tema: s.tema, formato: s.formato, tomada }, p); } catch (erro) { console.warn('[visor3d] antesDoQuadro:', erro); } renderer.shadowMap.needsUpdate = true; };
    cancelarAnimacao();
    mostrarCena('estudio', e);
    s.ajuste.zoom = 1; s.ajuste.pan.set(0, 0, 0);
    if (direto || movimentoReduzido()) {
      s.base = { tipo: 'estudio', setor, variante, t: 1 };
      const p = poseBase(); antes(1, p); atualizarCamera(p);
      return direto ? 'direto' : 'reduzido';
    }
    return animar({ duracao: variante === 'fecho' ? DURACAO.fecho : DURACAO.estudio, sinal, de: null, base: (t) => ({ tipo: 'estudio', setor, variante, t }), antes });
  }

  async function tocarTomada(nome, { cancelar, setor, direto } = {}) {
    if (s.destruido) return 'cancelado';
    s.pedidoTomada = (s.pedidoTomada ?? 0) + 1;
    const pedido = s.pedidoTomada;
    const sinal = cancelar;
    if (nome === 'manutencoes-obras') {
      // da sala da zeladora: fecho na ponta do retalho do perfil sobre a bancada e corte seco para a viga da cobertura
      // (mesma seção, tamanho, posição na tela e lado da luz)
      if (s.ativa === 'condominio' && s.lugarSala?.setor === 'manutencoes' && s.lugarSala.u > 0.999 && !s.anim && !direto && !movimentoReduzido()) {
        const r = await tomadaCondominio('fecho-bancada', { sinal, intermediaria: true });
        if (r === 'cancelado' || pedido !== s.pedidoTomada) return 'cancelado';
        return tomadaCondominio('obras-revelar', { sinal, corte: true });
      }
      return tomadaCondominio('obras-revelar', { sinal, direto });
    }
    const sala = /^chegada-(administrativo|manutencoes)$/.exec(nome);
    if (sala) return tomadaSala(sala[1], nome, { sinal, direto });
    const m = /^chegada-(\w+)$/.exec(nome);
    if (m && ESTUDIOS.has(m[1])) return tomadaEstudio(m[1], undefined, { sinal, direto });
    if (ESTUDIOS.has(setor) && !nome.startsWith('juridico') && nome !== 'explorar' && !nome.startsWith('chegada-') && !nome.startsWith('obras')) return tomadaEstudio(setor, undefined, { sinal, direto });
    return tomadaCondominio(nome, { sinal, direto });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // unidades (Jurídico): malhas invisíveis de seleção a partir das MESMAS regiões do modo leve
  function garantirUnidades() {
    if (s.unidades) return s.unidades;
    const lista = regioesDasUnidades(dados), porId = new Map(lista.map((u) => [u.id, u]));
    const pos = [], dono = [];
    lista.forEach((u, k) => {
      // as faces da silhueta (regiões de seleção + retornos dos recuos): tocar um retorno também escolhe a unidade
      for (const { quad: q } of u.faces) { pos.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]); dono.push(k, k); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeBoundingSphere(); g.computeBoundingBox();
    const malha = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    malha.name = 'selecao-unidades'; malha.updateMatrixWorld();
    s.unidades = { lista, porId, malha, dono, oclusores: oclusoresDaCena(dados) };
    return s.unidades;
  }
  /** Oclusores da silhueta com a cena atual: os blocos escondidos pela tomada (ex.: os outros, no Jurídico) saem. */
  const oclusoresAtivos = () => garantirUnidades().oclusores.filter((o) => o.tipo !== 'torre' || !s.ocultos.has(o.id));
  const raio = new THREE.Raycaster();
  /**
   * Unidade sob um ponto da tela (coordenadas de cliente), ou null. Respeita os blocos escondidos e a oclusão: tocar a
   * cobertura das vagas (ou a saliência da escada) na frente de uma unidade não a escolhe — o mesmo recorte da silhueta.
   */
  function unidadeEm(x, y) {
    if (s.ativa !== 'condominio') return null;
    const U = garantirUnidades(), r = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    raio.setFromCamera(ndc, camera);
    for (const hit of raio.intersectObject(U.malha, false)) {
      const u = U.lista[U.dono[hit.faceIndex]];
      if (s.ocultos.has(caixasTorres.find((c) => c.bloco === u.bloco)?.id)) continue;
      if (raio.ray.direction.x * u.normal[0] + raio.ray.direction.z * u.normal[2] > 0.05) continue; // de costas
      // oclusão grosseira: outro bloco visível na frente
      const ocl = caixasTorres.some((c) => c.caixa && c.bloco !== u.bloco && !s.ocultos.has(c.id) && (() => { const p = raio.ray.intersectBox(c.caixa, new THREE.Vector3()); return p && p.distanceTo(raio.ray.origin) < hit.distance - 0.5; })());
      if (ocl) return null;
      // o ponto tocado está escondido (cobertura das vagas, saliência da escada)? então o toque foi no que está na frente
      const n = hit.face?.normal ? hit.face.normal.clone() : new THREE.Vector3(u.normal[0], 0, u.normal[2]);
      if (n.dot(raio.ray.direction) > 0) n.negate();
      if (!pontoVisivel(hit.point.toArray(), n.toArray(), raio.ray.origin.toArray(), oclusoresAtivos())) return null;
      return u;
    }
    return null;
  }
  function escolherEm(x, y) {
    const u = unidadeEm(x, y);
    if (u) container.dispatchEvent(new CustomEvent('unidade', { bubbles: true, detail: { id: u.id, bloco: u.bloco, apto: u.apto, face: u.face, pavimento: u.pavimento } }));
    return u ? { id: u.id, bloco: u.bloco, apto: u.apto } : null;
  }

  /**
   * Silhueta da unidade com a câmera ATUAL: as faces dela voltadas para a câmera, recortadas pelo que fica na frente
   * (o próprio bloco, os blocos visíveis e as coberturas das vagas — o mesmo recorte do modo leve), projetadas em px do
   * palco (`poligonos`); as faces inteiras sem recorte (`inteiras`, para o contorno tracejado quando quase tudo se
   * esconde); as áreas (m²: total, visível, escondida por tipo); e as âncoras da etiqueta (acima, direita, esquerda,
   * abaixo) com `oculta` quando o raio da câmera até a âncora bate antes em outro bloco visível. O app une os pedaços e
   * desenha o contorno (SVG), como no modo leve.
   */
  function projetarFaces(id) {
    const U = garantirUnidades(), u = U.porId.get(id);
    if (!u || s.destruido) return null;
    const vazio = { poligonos: [], inteiras: [], area: null, ancoras: {}, largura: W, altura: H };
    if (s.ativa !== 'condominio' || s.ocultos.has(caixasTorres.find((c) => c.bloco === u.bloco)?.id)) return vazio;
    const cam = camera.position.toArray();
    const naTela = (p) => { const v = V(p).project(camera); return v.z > 1 || v.z < -1 ? null : [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H]; };
    const inteiras = [], visiveis = [];
    for (const f of facesVisiveis(u, cam)) {
      const pts = f.quad.map(naTela);
      if (pts.some((q) => !q)) continue; // atrás da câmera (não acontece no enquadramento da unidade)
      inteiras.push(pts); visiveis.push({ f, pts });
    }
    if (!visiveis.length) return vazio;
    const recorte = recortarFaces(visiveis.map((v) => v.f), cam, oclusoresAtivos());
    const poligonos = [];
    for (const q of recorte.pecas) { const pts = q.map(naTela); if (!pts.some((p) => !p)) poligonos.push(pts); }
    const areaTela = (pts) => Math.abs(pts.reduce((a, p, k) => { const q = pts[(k + 1) % pts.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    const principal = visiveis.filter((v) => v.f.tipo === 'fachada').sort((a, b) => areaTela(b.pts) - areaTela(a.pts))[0] ?? visiveis[0];
    const meio = (a, b) => a.map((v, k) => (v + b[k]) / 2);
    const q = principal.f.quad;
    const candidatos = { acima: meio(q[2], q[3]), abaixo: meio(q[0], q[1]) };
    // laterais: o meio da aresta vertical mais à direita/esquerda NA TELA, entre todas as faces à vista
    let dir = null, esq = null;
    for (const { f } of visiveis) for (const [a, b] of [[f.quad[0], f.quad[3]], [f.quad[1], f.quad[2]]]) {
      const m = meio(a, b), t = naTela(m);
      if (!t) continue;
      if (!dir || t[0] > dir.t[0]) dir = { m, t };
      if (!esq || t[0] < esq.t[0]) esq = { m, t };
    }
    if (dir) candidatos.direita = dir.m;
    if (esq) candidatos.esquerda = esq.m;
    const ancoras = {}, origem = camera.position, alvoRaio = new THREE.Vector3(), ponto = new THREE.Vector3();
    for (const [nome, m] of Object.entries(candidatos)) {
      const t = naTela(m);
      if (!t) continue;
      const P = V(m), d = P.distanceTo(origem);
      raio.ray.origin.copy(origem); raio.ray.direction.copy(alvoRaio.subVectors(P, origem).normalize());
      const oculta = caixasTorres.some((c) => c.caixa && c.bloco !== u.bloco && !s.ocultos.has(c.id) && !!raio.ray.intersectBox(c.caixa, ponto) && ponto.distanceTo(origem) < d - 0.5);
      ancoras[nome] = { x: t[0], y: t[1], oculta };
    }
    return { poligonos, inteiras, area: recorte.area, ancoras, largura: W, altura: H };
  }

  let grupoDestaque = null;
  function destacarUnidade(id) {
    if (grupoDestaque) { s.cena.remove(grupoDestaque); grupoDestaque.traverse((ob) => { ob.geometry?.dispose(); ob.material?.dispose(); }); grupoDestaque = null; }
    s.destaque = id ?? null;
    const u = id ? garantirUnidades().porId.get(id) : null;
    if (u) {
      const cor = new THREE.Color(DESTAQUE[s.tema]);
      const mat = (opacidade) => new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: opacidade, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
      const preench = [], borda = [];
      for (const q of u.quads) {
        const P = q.map(V), n = new THREE.Vector3().subVectors(P[1], P[0]).cross(new THREE.Vector3().subVectors(P[3], P[0])).normalize();
        const off = P.map((p) => p.clone().addScaledVector(n, 0.07));
        preench.push(...off[0].toArray(), ...off[1].toArray(), ...off[2].toArray(), ...off[0].toArray(), ...off[2].toArray(), ...off[3].toArray());
        const e = 0.11; // largura do contorno (m)
        const t = new THREE.Vector3().subVectors(off[1], off[0]).normalize(), up = new THREE.Vector3(0, 1, 0);
        const lado = (a, b, dentro) => { const a2 = a.clone().add(dentro), b2 = b.clone().add(dentro); borda.push(...a.toArray(), ...b.toArray(), ...b2.toArray(), ...a.toArray(), ...b2.toArray(), ...a2.toArray()); };
        lado(off[0], off[1], up.clone().multiplyScalar(e)); lado(off[2], off[3], up.clone().multiplyScalar(-e));
        lado(off[3], off[0], t.clone().multiplyScalar(e)); lado(off[1], off[2], t.clone().multiplyScalar(-e));
      }
      const geo = (arr) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      grupoDestaque = new THREE.Group(); grupoDestaque.name = 'destaque-unidade';
      const a = new THREE.Mesh(geo(preench), mat(0.42)), b = new THREE.Mesh(geo(borda), mat(1));
      a.renderOrder = 10; b.renderOrder = 11;
      grupoDestaque.add(a, b);
      s.cena.add(grupoDestaque);
    }
    pedir();
  }

  /**
   * Enquadra a unidade de frente, dentro da ÁREA LIVRE (s.livre, frações do palco: o que a ficha aberta não cobre;
   * sem ela, na metade de cima no retrato e à esquerda na paisagem, como antes).
   */
  function poseUnidade(u) {
    const ret = s.formato === 'retrato', asp = aspecto();
    const C = V(u.centro), N = new THREE.Vector3(u.normal[0], 0, u.normal[2]).normalize(), T = new THREE.Vector3(-N.z, 0, N.x);
    let t0 = Infinity, t1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of u.quads) for (const p of q) { const d = new THREE.Vector3().fromArray(p).sub(C); const t = d.dot(T); t0 = Math.min(t0, t); t1 = Math.max(t1, t); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    const fov = ret ? 40 : 32, tg = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const larg = Math.max(4, t1 - t0) * 2.6, alt = Math.max(2.2, y1 - y0) * 4; // a unidade com os vizinhos e os pavimentos de cima e de baixo
    const L = s.livre;
    // a moldura (unidade + vizinhos) cabe na área livre inteira, por menor que ela seja: a câmera se afasta em vez de
    // deixar a unidade passar para baixo da ficha (o app nunca estende a área livre sobre a ficha)
    const fx = L ? lim((L.x1 - L.x0) * 0.92, 0.02, 1) : ret ? 0.9 : 0.5, fy = L ? lim((L.y1 - L.y0) * 0.92, 0.02, 1) : ret ? 0.44 : 0.5;
    let D = Math.max(larg / (fx * 2 * tg * asp), alt / (fy * 2 * tg), 9), fovU = fov;
    // a câmera fica DENTRO do lote (a 1,5 m dos muros): nas unidades voltadas para as ruas ou divisas, afastar ao
    // longo da normal a levaria para trás do muro, que esconderia os pavimentos de baixo. Nesse caso ela para antes do
    // muro e a lente abre o necessário para a mesma moldura (até 72°).
    const Dmax = alcanceNoLote(C, N, 1.5);
    if (D > Dmax && Dmax > 4) {
      D = Dmax;
      const precisa = Math.max(larg / (fx * 2 * asp), alt / (fy * 2)) / D;
      fovU = Math.min(72, THREE.MathUtils.radToDeg(2 * Math.atan(precisa)));
    }
    const relevo = s.modelo.relevo ?? (() => 0);
    const pos = C.clone().addScaledVector(N, D);
    pos.y = Math.max(C.y, relevo(pos.x, pos.z) + 2.2);
    const vista = poseDaTomada(`juridico-B${u.bloco}-${u.face}`, 1, s.formato, asp);
    // retrato: metade de cima (a ficha cobre a de baixo); paisagem: à esquerda e acima (a ficha fica à direita)
    const cx = L ? (L.x0 + L.x1) / 2 : ret ? 0.5 : 0.36, cy = L ? (L.y0 + L.y1) / 2 : ret ? 0.27 : 0.4;
    return { fov: fovU, pos: pos.toArray(), alvo: C.toArray(), desvio: [0.5 - cx, 0.5 - cy], perto: 0.5, longe: 2500, exposicao: 1, vinheta: 0.08,
      ocultar: vista.ocultar, sombra: vista.sombra };
  }
  /** Quanto se pode andar de C na direção horizontal N sem sair do lote (polígono da F01, recuado `folga` m). */
  function alcanceNoLote(C, N, folga) {
    const pol = dados.lote?.poligono;
    if (!pol?.length) return Infinity;
    const dentro = (x, z) => {
      let ok = false;
      for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
        const [xi, zi] = pol[i], [xj, zj] = pol[j];
        if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ok = !ok;
      }
      if (!ok) return false;
      for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) { // distância às bordas ≥ folga
        const [ax, az] = pol[j], [bx, bz] = pol[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
        const t = lim(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
        if (Math.hypot(x - (ax + t * dx), z - (az + t * dz)) < folga) return false;
      }
      return true;
    };
    if (!dentro(C.x + N.x * 0.5, C.z + N.z * 0.5)) return Infinity; // unidade fora do polígono (dado incompleto): não limita
    let a = 0.5, b = 400;
    if (dentro(C.x + N.x * b, C.z + N.z * b)) return Infinity;
    for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (dentro(C.x + N.x * m, C.z + N.z * m)) a = m; else b = m; }
    return a;
  }
  const vistaAtual = () => {
    const b = s.base.tipo === 'fixa' ? s.base.origem ?? {} : s.base;
    if (b.tipo === 'unidade') return `B${b.u.bloco}-${b.u.face}`;
    const m = b.tipo === 'tomada' && /^juridico-(?:ir-)?B(\d)-(frente|fundos)$/.exec(b.nome);
    return m && (b.nome.includes('-ir-') ? b.t >= 1 : true) ? `B${m[1]}-${m[2]}` : null;
  };
  async function irParaUnidade(id, { cancelar, livre } = {}) {
    const U = garantirUnidades(), u = U.porId.get(id);
    if (!u || s.destruido) return 'sem-unidade';
    if (livre !== undefined) s.livre = livre ? { ...livre } : null;
    const sinal = cancelar;
    const reduzido = movimentoReduzido();
    if (vistaAtual() !== `B${u.bloco}-${u.face}` || s.ativa !== 'condominio') {
      const r = await tomadaCondominio(`juridico-ir-B${u.bloco}-${u.face}`, { sinal });
      if (r === 'cancelado' || sinal?.aborted) return 'cancelado';
    }
    s.ajuste.zoom = 1; s.ajuste.pan.set(0, 0, 0);
    if (reduzido) { cancelarAnimacao(); s.base = { tipo: 'unidade', u }; atualizarCamera(); return 'reduzido'; }
    return animar({ duracao: DURACAO.unidade, sinal, de: { ...s.poseAtual }, base: () => ({ tipo: 'unidade', u }), peso: (t) => suave(t) });
  }
  /**
   * Nova área livre (a ficha abriu, expandiu ou recolheu): a unidade em repouso é reenquadrada com um movimento curto
   * (pronto, em movimento reduzido). Durante a ida até ela, a pose já é recalculada a cada quadro.
   */
  function ajustarLivre(livre) {
    const novo = livre ? { x0: livre.x0, y0: livre.y0, x1: livre.x1, y1: livre.y1 } : null;
    if (JSON.stringify(novo) === JSON.stringify(s.livre ?? null) || s.destruido) return Promise.resolve('igual');
    s.livre = novo;
    if (s.anim || s.base.tipo !== 'unidade') return Promise.resolve('fim');
    const u = s.base.u, de = { ...s.poseAtual };
    s.ajuste.zoom = 1; s.ajuste.pan.set(0, 0, 0);
    if (movimentoReduzido()) { atualizarCamera(); return Promise.resolve('reduzido'); }
    return animar({ duracao: 450, de, base: () => ({ tipo: 'unidade', u }), peso: (t) => suave(t) });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // órbita
  function girarPara(t, opcoes = {}) {
    if (s.destruido) return Promise.resolve('cancelado');
    if (s.lugarSala && s.ativa === 'condominio' && !movimentoReduzido()) return sairDaSala().then((r) => (r === 'cancelado' ? r : girarParaJa(t, opcoes)));
    return girarParaJa(t, opcoes);
  }
  function girarParaJa(t, { duracao = 360 } = {}) {
    s.lugarSala = null;
    const naOrbita = s.base.tipo === 'orbita' && s.ativa === 'condominio' && !s.anim;
    const t0 = naOrbita ? s.base.t : s.orbitaT;
    let d = mod1(t) - mod1(t0); if (d > 0.5) d -= 1; if (d < -0.5) d += 1;
    if (!naOrbita) mostrarCena('condominio');
    if (!duracao || movimentoReduzido() || (naOrbita && Math.abs(d) < 1e-4)) {
      cancelarAnimacao(); s.base = { tipo: 'orbita', t: mod1(t) }; s.orbitaT = mod1(t); atualizarCamera();
      return Promise.resolve(movimentoReduzido() ? 'reduzido' : 'fim');
    }
    const de = naOrbita ? null : { ...s.poseAtual };
    return animar({ duracao, de, peso: (k) => suave(k), base: (k) => { const tt = mod1(t0 + d * suave(k)); s.orbitaT = tt; return { tipo: 'orbita', t: tt }; } });
  }
  function mostrar(i) {
    if (s.destruido) return;
    cancelarAnimacao();
    s.lugarSala = null;
    if (s.ativa !== 'condominio') mostrarCena('condominio');
    const t = mod1(i / PASSOS);
    s.base = { tipo: 'orbita', t }; s.orbitaT = t;
    atualizarCamera();
  }
  function irParaInicio(opcoes = {}) {
    if (s.destruido) return Promise.resolve('cancelado');
    if (s.lugarSala && s.ativa === 'condominio' && !movimentoReduzido() && (opcoes.duracao ?? 1)) return sairDaSala().then((r) => (r === 'cancelado' ? r : irParaInicioJa(opcoes)));
    return irParaInicioJa(opcoes);
  }
  function irParaInicioJa({ duracao = DURACAO.inicio } = {}) {
    s.lugarSala = null;
    const vindo = s.ativa !== 'condominio';
    mostrarCena('condominio');
    const de = vindo ? null : comAjuste(s.poseAtual ?? poseBase());
    s.ajuste.zoom = 1; s.ajuste.pan.set(0, 0, 0);
    s.orbitaT = 0;
    if (!de || movimentoReduzido() || !duracao) { cancelarAnimacao(); s.base = { tipo: 'orbita', t: 0 }; atualizarCamera(); return Promise.resolve('fim'); }
    return animar({ duracao, de, peso: (k) => suave(k), base: () => ({ tipo: 'orbita', t: 0 }) });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // gestos: arrastar gira a órbita (largura do palco ≈ 216°, como a VistaLeve); pinça e roda aproximam (com a página
  // rolável, Ctrl/⌘ + roda); dois dedos ou botão direito/Shift deslocam (com limites); toque escolhe a unidade.
  // Ouve no canvas e também no palco (pai), porque a camada de toque do app (.palco-toque) fica por cima do canvas:
  // ali o giro de um dedo continua com o app (mostrar()), e o visor só trata pinça, roda e toque.
  const alvoEventos = container.parentElement ?? container;
  const INTERATIVOS = 'button, a, input, select, textarea, label, form, [role="dialog"], .alvo, .rotulo-bloco, .palco-ui, .juridico-barra, .q-confirmar';
  const nossoAlvo = (e) => e.target === canvas || e.target === container || (e.target instanceof Element && e.target.closest('.palco-toque') && !e.target.closest(INTERATIVOS));
  const ponteiros = new Map();
  let gesto = null, toque = null;
  const limitarAjuste = () => {
    s.ajuste.zoom = lim(s.ajuste.zoom, 0.22, 1.12);
    const p = poseBase(), dist = V(p.pos).distanceTo(V(p.alvo)), max = s.lugarSala ? Math.min(0.25, 0.5 * dist) : 0.5 * dist; // na sala: pouco (paredes perto)
    if (s.lugarSala) s.ajuste.zoom = Math.min(s.ajuste.zoom, 1.05);
    if (s.ajuste.pan.length() > max) s.ajuste.pan.setLength(max);
    const yCam = p.pos[1] + s.ajuste.pan.y; if (yCam < 2) s.ajuste.pan.y += 2 - yCam;
  };
  const deslocar = (dx, dy) => {
    const p = s.poseAtual ?? poseBase(), dist = V(p.pos).distanceTo(V(p.alvo));
    const mpp = (2 * dist * Math.tan(THREE.MathUtils.degToRad(p.fov / 2))) / H; // metros por pixel no alvo
    const dir = V(p.alvo).sub(V(p.pos)).normalize(), dirX = new THREE.Vector3().crossVectors(dir, camera.up).normalize(), dirY = new THREE.Vector3().crossVectors(dirX, dir).normalize();
    s.ajuste.pan.addScaledVector(dirX, -dx * mpp).addScaledVector(dirY, dy * mpp);
    limitarAjuste();
  };
  const ajustar = (fn) => { if (s.anim) cancelarAnimacao(); if (s.base.tipo === 'fixa') s.base = { tipo: 'fixa', pose: s.base.pose, origem: s.base.origem }; fn(); atualizarCamera(); };
  function aoBaixar(e) {
    if (!nossoAlvo(e)) return;
    ponteiros.set(e.pointerId, { x: e.clientX, y: e.clientY, alvo: e.target });
    toque = ponteiros.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } : null;
    if (ponteiros.size === 2) {
      const [a, b] = [...ponteiros.values()];
      s.arrastando = true;
      gesto = { tipo: 'pinca', d0: Math.hypot(a.x - b.x, a.y - b.y), z0: s.ajuste.zoom, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    } else if (e.target === canvas) {
      const desloca = e.button === 2 || e.shiftKey || (s.base.tipo !== 'orbita' && s.ajuste.zoom < 0.98);
      gesto = { tipo: desloca ? 'pan' : 'giro', x: e.clientX, y: e.clientY, t0: s.base.tipo === 'orbita' ? s.base.t : s.orbitaT, moveu: false, id: e.pointerId };
    }
  }
  function aoMover(e) {
    const pt = ponteiros.get(e.pointerId);
    if (!pt) return;
    pt.x = e.clientX; pt.y = e.clientY;
    if (toque && (Math.abs(e.clientX - toque.x) > 10 || Math.abs(e.clientY - toque.y) > 10)) toque = null;
    if (!gesto) return;
    if (gesto.tipo === 'pinca' && ponteiros.size >= 2) {
      const [a, b] = [...ponteiros.values()], d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      ajustar(() => { s.ajuste.zoom = gesto.z0 * (gesto.d0 / Math.max(20, d)); limitarAjuste(); deslocar(cx - gesto.cx, cy - gesto.cy); });
      gesto.cx = cx; gesto.cy = cy;
      e.preventDefault?.();
      return;
    }
    if (e.pointerId !== gesto.id) return;
    const dx = e.clientX - gesto.x, dy = e.clientY - gesto.y;
    if (!gesto.moveu && Math.hypot(dx, dy) < 6) return;
    if (!gesto.moveu) { gesto.moveu = true; s.arrastando = true; canvas.setPointerCapture?.(e.pointerId); }
    if (gesto.tipo === 'giro') {
      if (!(s.base.tipo === 'orbita' || s.base.tipo === 'fixa') && s.ativa !== 'condominio') return;
      if (s.lugarSala) return; // dentro de uma sala o arrasto não pula para a órbita (sairia atravessando a parede)
      const t = gesto.t0 - (dx / Math.max(320, canvas.clientWidth)) * 0.6;
      if (s.anim) cancelarAnimacao();
      s.base = { tipo: 'orbita', t: mod1(t) }; s.orbitaT = mod1(t); atualizarCamera();
    } else {
      ajustar(() => deslocar(e.clientX - gesto.x, e.clientY - gesto.y));
      gesto.x = e.clientX; gesto.y = e.clientY;
    }
  }
  function aoSoltar(e) {
    if (!ponteiros.has(e.pointerId)) return;
    ponteiros.delete(e.pointerId);
    if (e.type === 'pointerup' && toque && toque.id === e.pointerId && performance.now() - toque.t < 650 && s.selecao) escolherEm(e.clientX, e.clientY);
    toque = null;
    if (ponteiros.size < 2 && gesto?.tipo === 'pinca') gesto = null;
    if (!ponteiros.size) { gesto = null; if (s.arrastando) { s.arrastando = false; pedir(); } }
  }
  function aoRolar(e) {
    // A roda aproxima quando a página não rola; se ela rola, a roda continua rolando a página e quem aproxima é
    // Ctrl/⌘ + roda (é também o que a pinça do trackpad envia).
    const rola = (document.scrollingElement?.scrollHeight ?? 0) > innerHeight + 4;
    if (!nossoAlvo(e) || (rola && !(e.ctrlKey || e.metaKey))) return;
    e.preventDefault();
    ajustar(() => { s.ajuste.zoom *= Math.exp(e.deltaY * 0.0025); limitarAjuste(); });
  }
  const aoMenu = (e) => { if (e.target === canvas) e.preventDefault(); };
  alvoEventos.addEventListener('pointerdown', aoBaixar);
  alvoEventos.addEventListener('pointermove', aoMover);
  alvoEventos.addEventListener('pointerup', aoSoltar);
  alvoEventos.addEventListener('pointercancel', aoSoltar);
  alvoEventos.addEventListener('wheel', aoRolar, { passive: false });
  canvas.addEventListener('contextmenu', aoMenu);

  // ---------------------------------------------------------------------------------------------------------------
  // tema, formato e tamanho
  function trocarTema(tema) {
    if (tema === s.tema) return;
    s.tema = tema;
    const velha = s.luz;
    for (const ob of [velha.sol, velha.sol.target, velha.ceu, velha.ceu.target, velha.retorno, velha.sonda]) ob?.parent?.remove(ob);
    velha.sol.shadow.dispose?.(); velha.ceu.shadow.dispose?.(); velha.ambiente?.dispose?.();
    s.luz = prepararLuz(s.cena, montarLuz(s.cena, renderer, tema, { norte: dados.norte ?? 0, sombra: mapaSombra }), { mapa: mapaSombra, fatorCeu: AJUSTE.ceu[tema] });
    s.cena.userData.fundo = s.luz.fundo;
    trocarAmbiente(s.cena, s.luz.ambiente, AJUSTE.reflexo);
    if (s.destaque) destacarUnidade(s.destaque);
    for (const [k, e] of s.estudios) { if (e !== s.estudio) { descartarCena(e.cena, e.luz); s.estudios.delete(k); } }
    renderer.shadowMap.needsUpdate = true;
    if (s.ativa === 'estudio' && s.estudio) {
      const { setor } = s.estudio, b = s.base.tipo === 'estudio' ? s.base : { tipo: 'estudio', setor, t: 1 };
      prepararEstudio(setor).then((e) => {
        if (!e || s.destruido) return;
        const velho = s.estudio; mostrarCena('estudio', e);
        if (velho && velho !== e) { for (const [k, x] of s.estudios) if (x === velho) s.estudios.delete(k); descartarCena(velho.cena, velho.luz); }
        if (!s.anim) { s.base = { ...b, t: 1 }; const p = poseBase(); e.antesDoQuadro?.({ t: 1, tema: s.tema, formato: s.formato, tomada: `estudio-${setor}` }, p); atualizarCamera(p); }
      });
    }
    pedir();
  }
  function redimensionar() {
    const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
    if (w === W && h === H) return false;
    W = w; H = h;
    renderer.setSize(W, H, false);
    return true;
  }
  function atualizarBase() {
    if (s.destruido) return;
    trocarTema(temaDoDocumento());
    const f = formatoDaTela(), mudouFormato = f !== s.formato;
    s.formato = f;
    if (redimensionar() || mudouFormato) { if (!s.anim) atualizarCamera(); }
    pedir();
  }
  const obsTamanho = new ResizeObserver(() => { if (redimensionar() && !s.anim) atualizarCamera(); pedir(); });
  obsTamanho.observe(container);
  const obsVisivel = new IntersectionObserver((es) => { s.visivel = es.some((x) => x.isIntersecting); if (ativo()) pedir(); }, { threshold: 0 });
  obsVisivel.observe(container);
  const aoVisibilidade = () => { if (ativo()) pedir(); };
  document.addEventListener('visibilitychange', aoVisibilidade);
  // A VistaLeve.destruir() esvazia o container inteiro (replaceChildren): o canvas volta para o lugar dele.
  const obsFilhos = new MutationObserver(() => {
    if (s.destruido) return;
    if (sonda.parentNode !== container) container.append(sonda);
    if (canvas.parentNode !== container) { container.append(canvas); pedir(); }
  });
  obsFilhos.observe(container, { childList: true });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(s.raf); s.raf = 0; });
  canvas.addEventListener('webglcontextrestored', () => { const t = s.tema; s.tema = null; trocarTema(t); pedir(); });

  // ---------------------------------------------------------------------------------------------------------------
  // estado inicial e primeiro quadro
  s.formato = o.formato === 'paisagem' || o.formato === 'retrato' ? o.formato : formatoDaTela();
  const setorInicial = o.estado === 'setor' ? o.setor : null;
  if (o.estado === 'operacoes') s.base = { tipo: 'tomada', nome: 'explorar', t: 1 };
  else if (setorInicial === 'juridico') s.base = { tipo: 'tomada', nome: 'chegada-juridico', t: 1 };
  else if (setorInicial === 'obras') s.base = { tipo: 'tomada', nome: 'chegada-obras', t: 1 };
  atualizarCamera();
  renderer.shadowMap.needsUpdate = true;
  try { await renderer.compileAsync(s.cena, camera); } catch { renderer.compile(s.cena, camera); }
  marcar('shaders');
  avancar(0.95);
  if (ESTUDIOS.has(setorInicial)) await tomadaEstudio(setorInicial, undefined, { direto: true });
  desenhar(); s.sujo = false;
  canvas.style.transition = movimentoReduzido() ? '' : 'opacity .25s ease';
  canvas.style.opacity = '1';
  marcar('primeiroQuadro');
  globalThis.__visor3dPre?.clear(); // respostas adiantadas que sobraram (ex.: índice de outro pacote)
  await new Promise((r) => requestAnimationFrame(() => r()));
  avancar(1);

  // ---------------------------------------------------------------------------------------------------------------
  const visor = {
    modo: 'alta',
    get angulo() { return s.base.tipo === 'orbita' ? s.base.t : s.orbitaT; },
    mostrar, girarPara, irParaInicio, tocarTomada, irParaUnidade, destacarUnidade, escolherEm, projetarFaces, ajustarLivre,
    tocar: (nome, op) => tocarTomada(nome, op),
    /** Vai direto ao repouso de uma tomada (sem movimento), como a VistaLeve.mostrarFinal. */
    mostrarFinal: (nome) => { tocarTomada(nome, { direto: true }); return true; },
    carregarZona() {},
    atualizarBase,
    repouso() {},
    selecaoUnidades(ativa) { s.selecao = !!ativa; if (ativa) garantirUnidades(); canvas.style.cursor = ativa ? 'pointer' : ''; },
    /** Unidade sob um ponto da tela, sem disparar o evento (para a camada do app conferir antes). */
    unidadeEm: (x, y) => { const u = unidadeEm(x, y); return u ? { id: u.id, bloco: u.bloco, apto: u.apto } : null; },
    /** Centro da unidade projetado na tela (coordenadas de cliente) e se está à vista; para testes e rótulos. */
    projetarUnidade(id) {
      const u = garantirUnidades().porId.get(id); if (!u) return null;
      const r = canvas.getBoundingClientRect(), v = V(u.centro).project(camera);
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, naTela: Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z < 1 };
    },
    aproximar(fator = 0.8) { ajustar(() => { s.ajuste.zoom *= fator; limitarAjuste(); }); },
    /** Diagnóstico (testes e medições). */
    estado: () => ({ tema: s.tema, formato: s.formato, cena: s.ativa, base: s.base.tipo === 'fixa' ? 'fixa' : s.base.tipo, tomada: s.base.nome ?? s.base.setor ?? null,
      t: s.base.t ?? null, zoom: s.ajuste.zoom, quadros: s.quadros, ultimoQuadroMs: s.ultimoQuadro, animando: !!s.anim, ocultos: [...s.ocultos],
      destaque: s.destaque, selecao: s.selecao, pixelRatio: renderer.getPixelRatio(), pixelRatioMovimento: +PR.mov.toFixed(2), tamanho: [W, H], texturasPreAssadas: !!coresOk, tempos,
      memoria: { ...renderer.info.memory }, desenho: { ...renderer.info.render }, programas: renderer.info.programs?.length ?? null }),
    /** Diagnóstico e calibração (testes): internos do visor. Não faz parte da interface do app. */
    get _interno() { return { s, renderer, camera, pedir, AJUSTE, recalibrar() {
      s.luz.sonda.intensity = AJUSTE.ceu[s.tema]; trocarAmbiente(s.cena, s.luz.ambiente, AJUSTE.reflexo);
      s.luz.caixa = null; atualizarCamera(); renderer.shadowMap.needsUpdate = true; pedir();
    } }; },
    aoQuadro(f) { (s.aoQuadro ??= new Set()).add(f); return () => s.aoQuadro.delete(f); },
    get canvas() { return canvas; },
    destruir() {
      if (s.destruido) return;
      cancelarAnimacao('cancelado');
      s.destruido = true;
      cancelAnimationFrame(s.raf); clearTimeout(s.tAnim); clearTimeout(s.tRepouso);
      obsTamanho.disconnect(); obsVisivel.disconnect(); obsFilhos.disconnect();
      document.removeEventListener('visibilitychange', aoVisibilidade);
      alvoEventos.removeEventListener('pointerdown', aoBaixar); alvoEventos.removeEventListener('pointermove', aoMover);
      alvoEventos.removeEventListener('pointerup', aoSoltar); alvoEventos.removeEventListener('pointercancel', aoSoltar);
      alvoEventos.removeEventListener('wheel', aoRolar); canvas.removeEventListener('contextmenu', aoMenu);
      if (grupoDestaque) destacarUnidade(null);
      for (const e of s.estudios.values()) descartarCena(e.cena, e.luz);
      s.estudios.clear();
      descartarCena(s.cena, s.luz);
      s.unidades?.malha.geometry.dispose(); s.unidades?.malha.material.dispose();
      for (const m of [tela.fundo, tela.vinheta]) m.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
      canvas.remove(); sonda.remove();
      s.cena = null; s.estudio = null; s.aoQuadro?.clear();
    },
  };
  return visor;
}

/** Troca o mapa de ambiente (reflexos) de todos os materiais da cena e aplica o fator dos reflexos. */
function trocarAmbiente(cena, ambiente, fator = 1) {
  cena.traverse((ob) => {
    for (const m of [].concat(ob.material ?? [])) {
      if (!m || !('envMap' in m) || !(m.envMap || m.isMeshStandardMaterial)) continue;
      m.envMap = ambiente;
      m.userData.reflexo0 ??= m.envMapIntensity ?? 1;
      m.envMapIntensity = m.userData.reflexo0 * fator;
    }
  });
}

/** Libera a GPU (geometrias, materiais, texturas, sombras e o mapa de ambiente). */
function descartarCena(cena, luz) {
  if (!cena) return;
  const texs = new Set();
  cena.traverse((ob) => {
    ob.geometry?.dispose?.();
    for (const m of [].concat(ob.material ?? [])) {
      if (!m) continue;
      for (const v of Object.values(m)) if (v?.isTexture) texs.add(v);
      for (const u of Object.values(m.uniforms ?? {})) if (u?.value?.isTexture) texs.add(u.value);
      m.dispose();
    }
    if (ob.isLight) ob.shadow?.dispose?.();
  });
  for (const t of texs) t.dispose();
  luz?.ambiente?.dispose?.();
}
