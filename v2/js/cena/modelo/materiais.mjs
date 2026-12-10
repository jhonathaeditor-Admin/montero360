// Materiais PBR da cena-mestre, em escala física: as coordenadas de textura da geometria estão em METROS, então
// `repeat = 1 / tamanho da repetição em metros`. Cores dos materiais do condomínio vêm de `cores` (dados), que registram
// a fonte; quando não há fonte, a cor é neutra e o material fica marcado como provisório no mapa de cobertura.
// Cores das áreas comuns: amostras das fotos de 2023 (FOT, achados/fotos-areas-cores.json), convertidas em albedo
// aproximado (a foto inclui luz e exposição: a cor é provisória como cor de tinta).
//
// Pisos vistos de perto (nível dos olhos, 1,6 m): o grão do asfalto, as juntas da calçada e as folhas da grama estão
// na escala real (milímetros a centímetros); a variação de grande escala (manchas, remendos, partes secas) vem de uma
// segunda textura amostrada em outra escala no próprio shader (`variacao`), para a repetição não aparecer de longe.
import * as THREE from 'three';
import { conjunto, fbm, misturar, worley, hash2, texturaEscalar, texFronde, texRamo, texLeque, campoPorcelanato } from './texturas.mjs';

const C = (h) => new THREE.Color(h);
const L = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }; // sRGB → linear
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const mix = (a, b, t) => { t = Math.min(1, Math.max(0, t)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
const cache = new Map();

function repetir(set, metros) {
  for (const t of Object.values(set)) { t.repeat.set(1 / metros, 1 / metros); }
  return set;
}

// --- variação de grande escala ---------------------------------------------------------------------------------------
let texMacro = null;
function macroTex() {
  if (!texMacro) { const px = 256; texMacro = texturaEscalar(fbm(px, { semente: 909, f: 3, oit: 5, ganho: 0.55 }), px); }
  return texMacro;
}
/**
 * Multiplica a cor de base por uma mancha de grande escala (`metros` por repetição; `forca` 0..1) amostrada sobre as
 * mesmas coordenadas em metros. Quebra a repetição das texturas de piso vistas de longe.
 */
function variacao(mat, repeticao, metros, forca) {
  const t = macroTex();
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.texVar = { value: t };
    sh.uniforms.escVar = { value: repeticao / metros };
    sh.uniforms.forVar = { value: forca };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D texVar; uniform float escVar; uniform float forVar;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        { float vA = texture2D(texVar, vMapUv * escVar).r, vB = texture2D(texVar, vMapUv * escVar * 3.7 + 0.31).r;
          diffuseColor.rgb *= 1.0 + forVar * ((vA - 0.5) * 1.6 + (vB - 0.5) * 0.7); }`);
  };
  mat.customProgramCacheKey = () => `variacao-${metros}-${forca}`;
  return mat;
}

// --- campos ------------------------------------------------------------------------------------------------------
function campoReboco(cor, semente) {
  const px = 512, g = fbm(px, { semente, f: 8, oit: 5 }), m = fbm(px, { semente: semente + 7, f: 2, oit: 3 });
  const base = C(cor);
  return conjunto(px, (x, y) => {
    const i = ((y * px) | 0) * px + ((x * px) | 0), v = g[i], mancha = m[i];
    return { h: v * 0.6, cor: base.clone().multiplyScalar(0.94 + 0.1 * mancha + 0.03 * (v - 0.5)), rug: 0.86 + 0.08 * (v - 0.5) };
  }, { normal: 1.2 });
}

/** Textura projetada (reboco salpicado das edificações comuns e da guarita, FOT): branca, tingida pela cor do vértice. */
function campoProjetado(semente) {
  const px = 512, w = worley(px, 90, semente), g = fbm(px, { semente: semente + 1, f: 64, oit: 3 }), m = fbm(px, { semente: semente + 2, f: 3, oit: 3 });
  return conjunto(px, (x, y) => {
    const i = ((y * px) | 0) * px + ((x * px) | 0);
    const gota = Math.max(0, 0.55 - w.f1[i]) * 1.2 + g[i] * 0.3;
    return { h: gota, cor: mul([0.93, 0.93, 0.93], 0.97 + 0.04 * m[i] - 0.03 * (0.5 - gota)), rug: 0.92 };
  }, { normal: 0.9 });
}

/** Bloco de concreto pintado (muros, FOT): juntas a cada 0,40 × 0,20 m; base branca tingida pela cor do vértice. */
function campoBloco(semente) {
  const px = 512, rep = 1.6, g = fbm(px, { semente, f: 48, oit: 4 }), m = fbm(px, { semente: semente + 5, f: 4, oit: 3 });
  const bl = 0.4 / rep, ba = 0.2 / rep;
  return conjunto(px, (x, y) => {
    const i = ((y * px) | 0) * px + ((x * px) | 0);
    const fiada = Math.floor(y / ba), u = (x + (fiada % 2) * bl / 2) % bl, v = y % ba;
    const borda = Math.min(u, bl - u, v, ba - v) * rep; // metros até a junta
    const junta = borda < 0.004 ? 1 : 0, chanfro = Math.min(1, borda / 0.01);
    const k = 0.95 + 0.06 * m[i] + 0.04 * (g[i] - 0.5) - (junta ? 0.12 : 0);
    return { h: junta ? 0 : 0.5 + 0.5 * chanfro + 0.15 * g[i], cor: [0.9 * k, 0.9 * k, 0.9 * k], rug: 0.9 };
  }, { normal: 2.4 });
}

function campoConcreto(cor, semente, { juntas = 0 } = {}) {
  const px = 512, g = fbm(px, { semente, f: 16, oit: 5 }), m = fbm(px, { semente: semente + 3, f: 3, oit: 3 });
  const base = C(cor);
  return conjunto(px, (x, y) => {
    const i = ((y * px) | 0) * px + ((x * px) | 0);
    let h = g[i] * 0.5, k = 0.92 + 0.12 * m[i] + 0.05 * (g[i] - 0.5);
    if (juntas) { const jx = Math.min(x % (1 / juntas), (1 / juntas) - (x % (1 / juntas))), jy = Math.min(y, 1 - y); if (Math.min(jx, jy) < 0.004) { h -= 0.6; k *= 0.7; } }
    return { h, cor: base.clone().multiplyScalar(k), rug: 0.8 + 0.12 * (g[i] - 0.5) };
  }, { normal: 1.6 });
}

/**
 * Placas de concreto moldado no local com juntas serradas a cada `placa` m (`rep` = metros por repetição). `vassoura`
 * dá o risco do acabamento (calçada pública); sem ela, superfície desempenada e pintada (passeios internos, FOT).
 */
function campoPlacas(cor, semente, { rep = 3, placa = 1.5, vassoura = 0, pintado = false } = {}) {
  const px = 512, g = fbm(px, { semente, f: 24, oit: 5 }), m = fbm(px, { semente: semente + 3, f: 2, oit: 4 }), r = fbm(px, { semente: semente + 8, f: 96, oit: 2 });
  const base = L(cor), n = rep / placa;
  return conjunto(px, (x, y) => {
    const i = ((y * px) | 0) * px + ((x * px) | 0);
    const ux = (x * n) % 1, uy = (y * n) % 1, borda = Math.min(ux, 1 - ux, uy, 1 - uy) * placa; // m até a junta
    const junta = borda < 0.0045, sombra = Math.min(1, borda / 0.012);
    const pl = hash2(Math.floor(x * n), Math.floor(y * n));
    const risco = vassoura ? (Math.sin((y * rep * 260) + g[i] * 6) * 0.5 + 0.5) * vassoura : 0;
    let k = (pintado ? 0.97 + 0.04 * m[i] : 0.9 + 0.14 * m[i] + 0.05 * (pl - 0.5)) + 0.05 * (r[i] - 0.5) - 0.04 * risco;
    if (junta) k *= 0.55; else k *= 0.93 + 0.07 * sombra;
    return { h: junta ? 0 : 0.6 + 0.25 * g[i] + 0.15 * risco, cor: mul(base, k), rug: pintado ? 0.62 + 0.1 * r[i] : 0.86 + 0.08 * (g[i] - 0.5) };
  }, { normal: 2.0 });
}

/**
 * Asfalto em escala real: ligante escuro com agregado de 4–10 mm (Worley), poros finos e leve variação. 2 m por
 * repetição em 1024 px (≈ 2 mm por pixel): a 1,6 m de altura o grão é fino e a superfície dá escala.
 */
function campoAsfalto(semente, { base = '#555452', pedra = '#8a867f' } = {}) {
  const px = 1024, w = worley(px, 260, semente), g = fbm(px, { semente: semente + 1, f: 128, oit: 3 }), m = fbm(px, { semente: semente + 2, f: 4, oit: 3 });
  const B = L(base), P = L(pedra);
  return conjunto(px, (x, y) => {
    const i = ((y * px) | 0) * px + ((x * px) | 0);
    const aflora = w.id[i] > 0.55; // agregado à mostra (o resto fica coberto de ligante)
    const topo = Math.max(0, 0.46 - w.f1[i]) / 0.46; // cúpula da pedra
    const poro = g[i] < 0.28 ? 1 : 0;
    let cor = aflora && topo > 0.12 ? mix(B, mul(P, 0.85 + 0.3 * w.id[i]), 0.45 + 0.5 * topo) : mul(B, 0.92 + 0.16 * g[i]);
    cor = mul(cor, (0.93 + 0.1 * m[i]) * (poro ? 0.7 : 1));
    return { h: topo * (aflora ? 1 : 0.55) - poro * 0.3 + 0.1 * g[i], cor, rug: aflora && topo > 0.3 ? 0.78 : 0.93 };
  }, { normal: 3.2 });
}

// Piso intertravado retangular 20 × 10 cm (fiadas alternadas).
function campoIntertravado(cor, semente, peca = [0.2, 0.1]) {
  const px = 1024, g = fbm(px, { semente, f: 32, oit: 4 }), rnd = fbm(px, { semente: semente + 9, f: 40, oit: 1 });
  const base = C(cor), rep = 1.6; // metros por repetição (usado em `repetir`)
  const [pl, pa] = peca.map((v) => v / rep);
  return conjunto(px, (x, y) => {
    const i = ((y * px) | 0) * px + ((x * px) | 0);
    const fiada = Math.floor(y / pa), desl = (fiada % 2) * pl / 2;
    const u = (x + desl) % pl, v = y % pa, borda = Math.min(u, pl - u, v, pa - v);
    const junta = borda < 0.0035 ? 1 : 0, chanfro = Math.min(1, borda / 0.008);
    const idPeca = Math.floor((x + desl) / pl) * 31 + fiada * 17;
    const tom = 0.9 + 0.16 * ((Math.sin(idPeca * 12.9898) * 43758.5453) % 1 + 1) % 1;
    return { h: junta ? 0 : 0.4 + 0.6 * chanfro + g[i] * 0.2, cor: junta ? C('#55524c') : base.clone().multiplyScalar(tom * (0.96 + 0.08 * rnd[i])), rug: junta ? 0.95 : 0.78 };
  }, { normal: 3.5 });
}

/**
 * Grama batatais/esmeralda aparada (FOT): folhas finas (≈ 3–6 mm) em 2 m por repetição, com fundo mais escuro entre as
 * folhas. A mancha de grande escala (partes mais secas) vem da `variacao` do material.
 */
function campoGrama(semente, cor = '#6f7d3b') {
  const px = 1024, w = worley(px, 340, semente), g = fbm(px, { semente: semente + 3, f: 160, oit: 3, ganho: 0.6 }), m = fbm(px, { semente: semente + 4, f: 3, oit: 4 });
  const verde = L(cor), seco = L('#9c9455'), escuro = L('#36421f');
  return conjunto(px, (x, y) => {
    const i = ((y * px) | 0) * px + ((x * px) | 0);
    const folha = Math.max(0, 0.6 - w.f1[i]) / 0.6 * (0.6 + 0.4 * w.id[i]);
    let c = mix(verde, seco, (m[i] - 0.5) * 1.4 + (w.id[i] - 0.5) * 0.35);
    c = mix(escuro, c, 0.45 + 0.75 * folha * (0.7 + 0.5 * g[i]));
    return { h: folha * 0.8 + g[i] * 0.4, cor: c, rug: 0.88 + 0.08 * (1 - folha) };
  }, { normal: 2.6 });
}

function campoTerra(semente, cor = '#6e4433') {
  const px = 256, g = fbm(px, { semente, f: 24, oit: 4 });
  return conjunto(px, (x, y) => { const i = ((y * px) | 0) * px + ((x * px) | 0); return { h: g[i], cor: C(cor).multiplyScalar(0.8 + 0.4 * g[i]), rug: 0.97 }; }, { normal: 2 });
}

/** Casca de pinus (canteiros de moreia, FOT): lascas de 1–3 cm em tons de marrom. */
function campoCasca(semente) {
  const px = 512, w = worley(px, 90, semente), g = fbm(px, { semente: semente + 1, f: 64, oit: 3 });
  const a = L('#6b4630'), b = L('#8a5f3e'), fundo = L('#2e2119');
  return conjunto(px, (x, y) => {
    const i = ((y * px) | 0) * px + ((x * px) | 0);
    const lasca = Math.min(1, w.borda[i] * 6);
    const c = lasca < 0.15 ? fundo : mul(mix(a, b, w.id[i]), 0.8 + 0.35 * g[i]);
    return { h: lasca * (0.6 + 0.4 * w.id[i]), cor: c, rug: 0.95 };
  }, { normal: 3 });
}

/** Ladrilhos quadrados de `lado` m (`rep` m por repetição) com rejunte; base de cor e salpicado opcional (granito). */
function campoLadrilho(cor, semente, { rep = 1.2, lado = 0.6, rejunte = '#8d877c', salpico = 0, junta = 0.003, rug = 0.7, normal = 2 } = {}) {
  const px = 512, g = fbm(px, { semente, f: 32, oit: 4 }), w = salpico ? worley(px, Math.round(rep / 0.006), semente + 4) : null, m = fbm(px, { semente: semente + 2, f: 4, oit: 3 });
  const base = L(cor), rj = L(rejunte), n = rep / lado;
  return conjunto(px, (x, y) => {
    const i = ((y * px) | 0) * px + ((x * px) | 0);
    const ux = (x * n) % 1, uy = (y * n) % 1, borda = Math.min(ux, 1 - ux, uy, 1 - uy) * lado;
    if (borda < junta) return { h: 0, cor: rj, rug: 0.95 };
    const pl = hash2(Math.floor(x * n) + semente, Math.floor(y * n));
    let c = mul(base, 0.95 + 0.06 * pl + 0.05 * (m[i] - 0.5) + 0.04 * (g[i] - 0.5));
    if (w) { const s = w.id[i]; if (s > 0.86) c = mul(c, 0.45); else if (s < 0.1) c = mul(c, 1.18); }
    return { h: 0.7 + 0.3 * Math.min(1, borda / 0.004) + 0.05 * g[i], cor: c, rug };
  }, { normal });
}

/** Porcelanato amadeirado (faixa entre os tanques, FOT): réguas de 0,20 × 1,20 m com veio. */
function campoMadeira(semente) {
  const px = 512, rep = 1.2, g = fbm(px, { semente, f: 6, oit: 4 }), f = fbm(px, { semente: semente + 1, f: 48, oit: 2 });
  const base = L('#a88a66'), escuro = L('#7a5f43');
  return conjunto(px, (x, y) => {
    const i = ((y * px) | 0) * px + ((x * px) | 0);
    const col = Math.floor(x * rep / 0.2), u = (x * rep / 0.2) % 1, v = ((y + hash2(col, 3) * 0.5) * rep / 1.2) % 1;
    const junta = Math.min(u, 1 - u) * 0.2 < 0.0025 || Math.min(v, 1 - v) * 1.2 < 0.0025;
    const veio = Math.sin((x * 40 + g[i] * 8 + f[i]) * 6.0) * 0.5 + 0.5;
    const c = junta ? mul(escuro, 0.6) : mul(mix(base, escuro, 0.35 * veio + 0.25 * hash2(col, 7)), 1);
    return { h: junta ? 0 : 0.8 + 0.1 * veio, cor: c, rug: 0.6 };
  }, { normal: 1.5 });
}

/**
 * Piso tátil direcional de concreto vermelho (FOT #8A4551): placas de 25 × 25 cm com 4 barras em relevo no sentido do
 * percurso (v). 0,5 m por repetição; o UV da faixa é girado para o eixo do percurso (terreno.mjs).
 */
function campoTatil(cor = '#8a4048') {
  const px = 512, rep = 0.5, g = fbm(px, { semente: 91, f: 48, oit: 3 }), base = L(cor);
  return conjunto(px, (x, y) => {
    const i = ((y * px) | 0) * px + ((x * px) | 0), lado = 0.25 / rep;
    const ux = (x % lado) / lado, uy = (y % lado) / lado; // posição dentro da placa
    const junta = Math.min(ux, 1 - ux, uy, 1 - uy) * 0.25 < 0.003;
    const b = (ux * 4) % 1, barra = Math.abs(b - 0.5) < 0.24 && uy > 0.06 && uy < 0.94;
    const k = (junta ? 0.55 : barra ? 1.04 : 0.9) * (0.94 + 0.1 * g[i]) * (0.97 + 0.06 * hash2(Math.floor(x / lado), Math.floor(y / lado)));
    return { h: junta ? 0 : barra ? 1 : 0.55, cor: mul(base, k), rug: 0.82 };
  }, { normal: 3 });
}

/** Pastilha/azulejo da piscina 10 × 10 cm (azul-cobalto, FOT). */
function campoPastilha(semente) {
  return campoLadrilho('#1b4f92', semente, { rep: 1, lado: 0.1, rejunte: '#c9d3dd', junta: 0.0025, rug: 0.25, normal: 1.5 });
}

/** Placas de borracha 50 × 50 cm (piso do playground, FOT). */
function campoBorracha(semente) {
  const px = 512, rep = 1, g = fbm(px, { semente, f: 96, oit: 2 });
  const base = L('#9a5a4c');
  return conjunto(px, (x, y) => {
    const i = ((y * px) | 0) * px + ((x * px) | 0), n = rep / 0.5, ux = (x * n) % 1, uy = (y * n) % 1;
    const borda = Math.min(ux, 1 - ux, uy, 1 - uy) * 0.5, junta = borda < 0.003;
    return { h: junta ? 0 : 0.7 + 0.3 * g[i], cor: mul(base, junta ? 0.6 : 0.92 + 0.12 * g[i] + 0.05 * hash2(Math.floor(x * n), Math.floor(y * n))), rug: 0.92 };
  }, { normal: 1.5 });
}

/** Veneziana de alumínio branco (portas das edificações comuns, FOT): aletas horizontais de 4 cm. */
function campoVeneziana() {
  const px = 256;
  return conjunto(px, (x, y) => {
    const t = (y * 8) % 1; // 0,5 m por repetição → 8 aletas de 6,25 cm... (rep 0,5)
    const h = t < 0.75 ? t / 0.75 : (1 - t) / 0.25;
    return { h, cor: mul([0.86, 0.87, 0.88], 0.9 + 0.1 * h), rug: 0.45 };
  }, { normal: 4 });
}

/** Ripas horizontais dos portões de veículos (perfil metálico, FOT): 10 cm de ripa, 2 cm de fresta. */
function campoRipas(cor) {
  const px = 256, base = L(cor);
  return conjunto(px, (x, y) => {
    const t = (y * 0.5 / 0.12) % 1; // rep 0,5 m
    const fresta = t > 0.83;
    return { h: fresta ? 0 : 0.6 + 0.4 * Math.sin(t / 0.83 * Math.PI), cor: fresta ? mul(base, 0.25) : mul(base, 0.92 + 0.1 * Math.sin(t / 0.83 * Math.PI)), rug: fresta ? 0.9 : 0.5 };
  }, { normal: 3 });
}

/** Tela galvanizada em quadros (portas da central de GLP, FOT). */
function campoTela() {
  const px = 256;
  return conjunto(px, (x, y) => {
    const ux = (x * 0.5 / 0.05) % 1, uy = (y * 0.5 / 0.05) % 1, fio = Math.min(ux, 1 - ux, uy, 1 - uy) < 0.12;
    return { h: fio ? 1 : 0, cor: fio ? [0.42, 0.44, 0.45] : [0.06, 0.06, 0.06], rug: fio ? 0.45 : 1 };
  }, { normal: 2 });
}

// Fachada vista de longe (volumes do entorno, DRN): quadro de 5,40 m = 2 pavimentos de 2,70 m × 2 janelas de 1,40 ×
// 1,20 m (peitoril a 1,0 m), vidro escuro com requadro branco; só textura — os vizinhos são volumes simples.
function campoFachadaJanelas(cor, semente) {
  const px = 256, g = fbm(px, { semente, f: 6, oit: 3 }), base = L(cor), vidro = L('#3a434c'), requadro = L('#ecece8');
  return conjunto(px, (x, y) => {
    const i = ((y * px) | 0) * px + ((x * px) | 0);
    const u = (x * 2) % 1, v = (y * 2) % 1;              // um quarto do quadro: 2,70 × 2,70 m
    const jx = u > 0.24 && u < 0.76, jy = v > 0.37 && v < 0.81; // janela 1,40 × 1,20 (de 1,0 a 2,2 m)
    const rq = (u > 0.22 && u < 0.78 && v > 0.35 && v < 0.83) && !(jx && jy);
    if (jx && jy) return { h: 0, cor: mul(vidro, 0.9 + 0.2 * g[i]), rug: 0.15 };
    if (rq) return { h: 0.7, cor: requadro, rug: 0.6 };
    return { h: 0.5 + 0.1 * g[i], cor: mul(base, 0.95 + 0.08 * g[i]), rug: 0.9 };
  });
}

// Telha metálica trapezoidal: ondas de 25 cm (o relevo real das ondas fica no normal map; a espessura e o recorte da
// borda são geometria de verdade na cobertura).
function campoTelha(cor, semente) {
  const px = 512, g = fbm(px, { semente, f: 4, oit: 3 }), base = C(cor);
  return conjunto(px, (x, y) => {
    const t = (x * 4) % 1, perfil = t < 0.3 ? 1 : t < 0.42 ? 1 - (t - 0.3) / 0.12 : t < 0.88 ? 0 : (t - 0.88) / 0.12;
    const i = ((y * px) | 0) * px + ((x * px) | 0);
    return { h: perfil, cor: base.clone().multiplyScalar(0.95 + 0.08 * g[i]), rug: 0.42 + 0.1 * g[i] };
  }, { normal: 6 });
}

// Telha de fibrocimento ondulada (ondas de 18 cm, perfil senoidal) — coberturas dos blocos e das edificações comuns.
function campoFibrocimento(semente, cor = '#a9a7a0') {
  const px = 512, g = fbm(px, { semente, f: 6, oit: 4 }), m = fbm(px, { semente: semente + 2, f: 2, oit: 3 });
  const base = C(cor);
  return conjunto(px, (x, y) => {
    const i = ((y * px) | 0) * px + ((x * px) | 0);
    return { h: 0.5 + 0.5 * Math.sin(x * Math.PI * 2 * 8), cor: base.clone().multiplyScalar(0.86 + 0.16 * m[i] + 0.05 * g[i]), rug: 0.9 };
  }, { normal: 5 });
}

// --- biblioteca -----------------------------------------------------------------------------------------------------
/**
 * @param {object} cores  cores do condomínio por elemento (ex.: { fachada: '#e8e2d6', faixa: '#8c7b6a', esquadria: '#e9e9e6' })
 * @param {THREE.Texture} ambiente  mapa de ambiente (PMREM) para reflexos
 */
export function biblioteca(cores, ambiente) {
  const chave = JSON.stringify(cores);
  if (cache.has(chave)) return cache.get(chave);
  const std = (p) => new THREE.MeshStandardMaterial({ envMap: ambiente, ...p });
  const asf = repetir(campoAsfalto(31), 2);
  const m = {
    fachada: std({ ...repetir(campoReboco(cores.fachada, 11), 3), roughness: 1 }),
    faixa: std({ ...repetir(campoReboco(cores.faixa, 12), 3), roughness: 1 }),
    concreto: std({ ...repetir(campoConcreto(cores.concreto ?? '#9d9a94', 21), 4), roughness: 1 }),
    // calçada pública: concreto cinza com acabamento vassourado, placas de 1,50 m (FOT: "calçada de concreto cinza")
    calcada: variacao(std({ ...repetir(campoPlacas('#a29f97', 22, { rep: 3, placa: 1.5, vassoura: 0.6 }), 3), roughness: 1 }), 1 / 3, 19, 0.12),
    // passeios internos: concreto desempenado pintado de cinza médio (FOT #959894 ao sol), juntas a cada 1,50 m
    passeio: variacao(std({ ...repetir(campoPlacas('#7f8486', 24, { rep: 3, placa: 1.5, pintado: true }), 3), roughness: 1 }), 1 / 3, 17, 0.08),
    meioFio: std({ ...repetir(campoConcreto('#c4c0b8', 23), 1), roughness: 1 }),
    // guias de concreto pintadas de cinza-grafite (FOT) e blocos de borda dos passeios e canteiros (FOT)
    guia: std({ ...repetir(campoConcreto('#56595b', 25), 1), roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    bloco: std({ ...repetir(campoLadrilho('#8e9396', 26, { rep: 0.8, lado: 0.2, rejunte: '#5c5f60', junta: 0.004, rug: 0.88, normal: 2.5 }), 0.8), roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    // asfalto novo das vias internas (FOT 2023: preto, novo) e asfalto mais gasto das ruas públicas (mesmo grão)
    // tons pelo ensaio de drone (DRN, quando houver): vias internas mais escuras que as ruas públicas, que estão gastas
    asfalto: variacao(std({ ...asf, roughness: 1, color: C(cores.asfalto_tom ?? '#f2f2f2') }), 1 / 2, 23, 0.14),
    asfaltoRua: variacao(std({ map: asf.map, roughnessMap: asf.roughnessMap, normalMap: asf.normalMap, roughness: 1, color: C(cores.asfalto_rua_tom ?? '#ffffff') }), 1 / 2, 31, 0.2),
    intertravado: std({ ...repetir(campoIntertravado(cores.piso ?? '#9a948b', 41), 1.6), roughness: 1 }),
    paver: std({ ...repetir(campoIntertravado('#b38c7b', 42), 1.6), roughness: 1 }), // bloquete terracota (FOT #CEBAB3, desbotado)
    grama: variacao(std({ ...repetir(campoGrama(51, cores.grama ?? '#6f7d3b'), 2), roughness: 1 }), 1 / 2, 9, 0.3),
    terra: std({ ...repetir(campoTerra(52, cores.terra ?? '#6e4433'), 2), roughness: 1 }),
    casca: std({ ...repetir(campoCasca(53), 1.2), roughness: 1 }),
    deck: variacao(std({ ...repetir(campoLadrilho(cores.deck ?? '#b9b1a3', 71, { rep: 1.2, lado: 0.6, rejunte: '#9c968c', rug: 0.72 }), 1.2), roughness: 1 }), 1 / 1.2, 9, 0.06),
    granito: std({ ...repetir(campoLadrilho('#c2bfb9', 72, { rep: 1.2, lado: 1.2, salpico: 1, junta: 0.0015, rug: 0.4 }), 1.2), roughness: 1 }),
    madeira: std({ ...repetir(campoMadeira(73), 1.2), roughness: 1 }),
    pastilha: std({ ...repetir(campoPastilha(74), 1), roughness: 1 }),
    borrachaPiso: std({ ...repetir(campoBorracha(75), 1), roughness: 1 }),
    // telha das coberturas das vagas: metálica crua (planta) ou pintada de branco (ensaio de drone, DRN: brilho baixo)
    telha: std({ ...repetir(campoTelha(cores.telha ?? '#c9ccce', 61), 1), roughness: 1, metalness: cores.telha_pintada ? 0.15 : 0.65 }),
    fibrocimento: std({ ...repetir(campoFibrocimento(62, cores.fibrocimento ?? '#a9a7a0'), 1.44), roughness: 1 }),
    fachadaVizinha: std({ ...repetir(campoFachadaJanelas(cores.fachada_vizinha ?? cores.fachada ?? '#d9d3c6', 81), 5.4), roughness: 1 }),
    // fibrocimento creme das edificações comuns (FOT: telha #E4E0DC ao sol, "bege-rosada" no salão)
    fibrocimentoClaro: std({ ...repetir(campoFibrocimento(63, '#cfc4b8'), 1.44), roughness: 1, side: THREE.DoubleSide }),
    // reboco projetado (edificações comuns) e bloco pintado (muros): brancos, tingidos pela cor por vértice
    reboco: std({ ...repetir(campoProjetado(81), 1), roughness: 1, vertexColors: true }),
    // o mesmo reboco nas faces que entram nos planos fechados das chegadas (Apoios e Telecom): relevo mais baixo de perto
    rebocoPerto: std({ ...repetir(campoProjetado(81), 1), roughness: 1, vertexColors: true, normalScale: new THREE.Vector2(0.35, 0.35) }),
    muroBloco: std({ ...repetir(campoBloco(82), 1.6), roughness: 1, vertexColors: true }),
    veneziana: std({ ...repetir(campoVeneziana(), 0.5), roughness: 1, metalness: 0.2 }),
    ripas: std({ ...repetir(campoRipas('#5f5c47'), 0.5), roughness: 1, metalness: 0.45 }),
    tela: std({ ...repetir(campoTela(), 0.5), roughness: 1, metalness: 0.5 }),
    aco: std({ color: C(cores.estrutura ?? '#5f6368'), roughness: 0.45, metalness: 0.5 }),
    aluminio: std({ color: C(cores.esquadria ?? '#d9dad7'), roughness: 0.32, metalness: 0.85 }),
    gradil: std({ color: C(cores.gradil ?? '#2f3134'), roughness: 0.5, metalness: 0.6 }),
    gradilBronze: std({ color: C('#5e5d36'), roughness: 0.42, metalness: 0.55 }), // FOT #6E6D3E (máscara oliva)
    galvanizado: std({ color: C('#9aa4ab'), roughness: 0.38, metalness: 0.85 }), // postes (FOT #8898A5)
    pretoFosco: std({ color: C('#2b2623'), roughness: 0.6, metalness: 0.3 }), // postes baixos com globo (FOT #302925)
    globo: std({ color: C('#eceef0'), roughness: 0.25, emissive: C('#000000') }),
    plastico: std({ color: C('#ffffff'), roughness: 0.45, vertexColors: true }), // brinquedo e cancela (cor por vértice)
    conteiner: std({ color: C('#2a3a2f'), roughness: 0.55 }), // contêineres de 1000 L (FOT #2D3C31)
    // Vidro: reflexo do ambiente com Fresnel; atrás dele, um volume interno neutro e escuro (nenhum detalhe interno:
    // privacidade). Opaco de propósito — transmissão real pediria o interior dos apartamentos.
    vidro: new THREE.MeshPhysicalMaterial({ color: C('#1c2328'), roughness: 0.04, metalness: 0, envMap: ambiente, envMapIntensity: 1.15, ior: 1.52, specularIntensity: 1, clearcoat: 0.3, clearcoatRoughness: 0.05 }),
    interior: std({ color: C('#3b3934'), roughness: 0.95 }),
    // água da piscina sobre pastilha azul-cobalto (FOT #145D96): opaca, com reflexo
    agua: new THREE.MeshPhysicalMaterial({ color: C(cores.agua ?? '#0d4a86'), roughness: 0.06, metalness: 0, envMap: ambiente, envMapIntensity: 0.55, ior: 1.33, specularIntensity: 0.6, clearcoat: 0.5, clearcoatRoughness: 0.05 }),
    azulejo: std({ color: C('#d8ecef'), roughness: 0.3 }),
    folha: std({ color: C('#4f6b33'), roughness: 0.8, vertexColors: true }),
    tronco: std({ color: C('#5a4a3c'), roughness: 0.95 }),
    pintura: std({ color: C('#efefea'), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), // faixas brancas no piso
    pinturaAmarela: std({ color: C('#e9c43c'), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), // FOT #FAE153
    faixaTatil: std({ ...repetir(campoTatil(), 0.5), roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), // FOT #8A4551
    pinturaBranca: std({ color: C('#eae8e3'), roughness: 0.55 }), // platibandas, rufos, requadros (FOT)
    borracha: std({ color: C('#1f1f20'), roughness: 0.9 }),
    // folhagem procedural recortada por alfa (frondes de palmeira, cartões das copas jovens e dos arbustos), tingida
    // pela cor por vértice; o recorte vale também para a sombra (o mapa de sombra respeita map + alphaTest)
    fronde: std({ map: texFronde(5), alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.72, vertexColors: true }),
    leque: std({ map: texLeque(7), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.7, vertexColors: true }),
    ramo: std({ map: texRamo(9), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.8, vertexColors: true }),
    ramoFino: std({ map: texRamo(13, { folhas: 420, comp: [14, 22], larg: [5, 7], cores: [[46, 74, 34], [58, 88, 40], [38, 62, 30]] }), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.8, vertexColors: true }),
    // porcelanato 60 × 60 das salas (FOT: cinza na Administração, cinza escuro na base da zeladora), acetinado; o
    // rodapé é do mesmo piso (salas.mjs)
    porcelanato: std({ ...repetir(campoPorcelanato('#a19f9a', 91, { rug: 0.4 }), 1.2), roughness: 1, envMapIntensity: 0.35 }),
    porcelanatoEscuro: std({ ...repetir(campoPorcelanato('#5c5b58', 92, { rug: 0.46, rejunte: '#45443f' }), 1.2), roughness: 1, envMapIntensity: 0.35 }),
    // sombra de contato (oclusão fina junto a meios-fios, muros e paredes, abaixo da resolução do mapa de sombra)
    sombraContato: new THREE.MeshBasicMaterial({ color: C('#000000'), transparent: true, vertexColors: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }),
  };
  for (const [nome, mat] of Object.entries(m)) mat.name = nome;
  cache.set(chave, m);
  return m;
}

export { misturar };
