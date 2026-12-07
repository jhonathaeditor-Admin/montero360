// Utilidades das cenas de estúdio dos setores (campanha de produto): curvas de câmera, enquadramento automático,
// texturas de canvas e contagem. Roda no Chromium sem tela (render) e no navegador (modo 3D): só 'three'.
import * as THREE from 'three';

export const v3 = (a) => new THREE.Vector3(...a);
export const rad = THREE.MathUtils.degToRad;
export const grau = THREE.MathUtils.radToDeg;
export const lim = (t, a = 0, b = 1) => Math.min(b, Math.max(a, t));
export const mix = (a, b, t) => a + (b - a) * t;
export const suave = (t) => { t = lim(t); return t * t * (3 - 2 * t); };
export const suave5 = (t) => { t = lim(t); return t * t * t * (t * (t * 6 - 15) + 10); };
/** Trecho [a, b] de t remapeado para 0..1 (com suavização de 5ª ordem). */
export const janela = (t, a, b) => suave5((t - a) / (b - a));

/** Catmull-Rom uniforme sobre uma lista de vetores (arrays) ou números; t ∈ [0, 1] percorre a lista inteira. */
export function catmull(pts, t) {
  const escalar = typeof pts[0] === 'number';
  const P = escalar ? pts.map((v) => [v]) : pts;
  const n = P.length - 1, s = Math.min(n - 1e-6, Math.max(0, t * n)), i = Math.floor(s), u = s - i;
  const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(n, i + 2)];
  const r = p1.map((_, k) => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u * u * u));
  return escalar ? r[0] : r;
}

/** Posição da câmera a partir do alvo: azimute (0 = de frente, +Z; 90 = da direita, +X), elevação e distância. */
export function orbitar(alvo, az, el, R) {
  const a = rad(az), e = rad(el);
  return [alvo[0] + R * Math.cos(e) * Math.sin(a), alvo[1] + R * Math.sin(e), alvo[2] + R * Math.cos(e) * Math.cos(a)];
}

// Áreas da tela (frações; y a partir do topo) reservadas ao protagonista. Retrato: metade de cima, faixa de baixo
// (~35 %) calma para título e dado principal. Paisagem: protagonista à direita, esquerda calma para o texto.
export const AREA = {
  retrato: { x0: 0.07, x1: 0.93, y0: 0.07, y1: 0.63 },
  paisagem: { x0: 0.43, x1: 0.95, y0: 0.08, y1: 0.92 },
};

const camTmp = new THREE.PerspectiveCamera();
/**
 * Enquadra `pontos` (lista de [x, y, z]) na `area` da tela olhando de `az`/`el` para `alvo` com `fov`: devolve a
 * distância, a posição e o descentramento de lente (desvio) que põem a caixa projetada dos pontos dentro da área.
 */
export function enquadrar({ pontos, alvo, az, el, fov, aspecto, area, folga = 1 }) {
  camTmp.fov = fov; camTmp.aspect = aspecto; camTmp.near = 0.01; camTmp.far = 100; camTmp.updateProjectionMatrix();
  const medir = (R) => {
    camTmp.position.fromArray(orbitar(alvo, az, el, R)); camTmp.up.set(0, 1, 0); camTmp.lookAt(v3(alvo)); camTmp.updateMatrixWorld();
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of pontos) { const q = v3(p).project(camTmp); const x = (q.x + 1) / 2, y = (1 - q.y) / 2; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { x0, x1, y0, y1 };
  };
  let R = 1;
  for (let i = 0; i < 30; i++) { const b = medir(R); R *= Math.max((b.x1 - b.x0) / (area.x1 - area.x0), (b.y1 - b.y0) / (area.y1 - area.y0)) ** 0.9; }
  R *= folga;
  const b = medir(R);
  return { R, pos: orbitar(alvo, az, el, R), desvio: [(b.x0 + b.x1) / 2 - (area.x0 + area.x1) / 2, (b.y0 + b.y1) / 2 - (area.y0 + area.y1) / 2], caixa: b };
}

/** Profundidade (ao longo do eixo da câmera) de um ponto: o `foco` da profundidade de campo. */
export function profundidade(pos, alvo, ponto) {
  const f = v3(alvo).sub(v3(pos)).normalize();
  return v3(ponto).sub(v3(pos)).dot(f);
}

/** Interpola chaves de pose { az, el, R, alvo, fov, desvio } com Catmull-Rom; `u` já suavizado. */
export function poseDeChaves(chaves, u) {
  const k = (nome) => catmull(chaves.map((c) => c[nome]), u);
  const alvo = k('alvo'), az = k('az'), el = k('el'), R = k('R');
  return { pos: orbitar(alvo, az, el, R), alvo, fov: k('fov'), desvio: k('desvio') };
}

// --- canvas -----------------------------------------------------------------------------------------------------
export function novoCanvas(l, a) {
  if (typeof OffscreenCanvas !== 'undefined' && typeof document === 'undefined') return new OffscreenCanvas(l, a);
  const c = document.createElement('canvas'); c.width = l; c.height = a; return c;
}

/** Textura de cor (sRGB) a partir de um canvas, com mipmaps e anisotropia. */
export function texturaCor(c, { repetir = false } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  if (repetir) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Textura de dados (linear) a partir de um canvas: rugosidade (canal G), relevo etc. */
export function texturaDados(c, { repetir = false } = {}) {
  const t = texturaCor(c, { repetir });
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/**
 * Fontes do app (Inter, Outfit), carregadas uma vez para os textos impressos nas peças. Falha silenciosa. A prévia sem
 * servidor aponta os mesmos arquivos para o jsDelivr (globalThis.M360_FONTES: nome do arquivo → URL).
 */
export async function carregarFontes() {
  if (typeof document === 'undefined' || !document.fonts || typeof FontFace === 'undefined') return;
  const base = new URL('../../../fontes/', import.meta.url);
  const lista = [['Inter', 'inter-latin-wght-normal.woff2', { weight: '100 900' }], ['Outfit', 'outfit-latin-600-normal.woff2', { weight: '600' }], ['Outfit', 'outfit-latin-700-normal.woff2', { weight: '700' }]];
  const tarefas = lista.map(async ([familia, arq, desc]) => {
    try { const f = new FontFace(familia, `url(${globalThis.M360_FONTES?.[arq] ?? new URL(arq, base)})`, desc); await f.load(); document.fonts.add(f); } catch { /* sem a fonte: usa a de reserva */ }
  });
  await Promise.race([Promise.all(tarefas), new Promise((ok) => setTimeout(ok, 4000))]);
}

export const FONTE_TEXTO = "Inter, 'Helvetica Neue', Arial, sans-serif";
export const FONTE_TITULO = "Outfit, Inter, 'Helvetica Neue', Arial, sans-serif";
export const FONTE_TERMICA = "'DejaVu Sans Mono', 'Liberation Mono', Menlo, Consolas, monospace";

/** Ruído de valor simples e determinístico para texturas de canvas (0..1). */
export function ruido(semente = 1) {
  let a = semente >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Triângulos de um objeto (soma das malhas). */
export function contarTriangulos(obj) {
  let n = 0;
  obj.traverse((o) => { if (o.isMesh) { const g = o.geometry; n += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  return Math.round(n);
}
