// Utilidades de geometria da cena-mestre, sempre em METROS e com coordenadas de textura em metros.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/** Relevo a partir das cotas de nível da implantação (IDW suave). Y = cota − referência. */
export function criarRelevo(niveis, referencia = 580) {
  const pts = niveis.map((n) => [n.x, n.z, n.cota - referencia]);
  const cache = new Map();
  return (x, z) => {
    const k = `${Math.round(x * 4)},${Math.round(z * 4)}`;
    if (cache.has(k)) return cache.get(k);
    let s = 0, w = 0;
    for (const [px, pz, h] of pts) {
      const d2 = (x - px) ** 2 + (z - pz) ** 2 + 36; // 6 m de suavização: sem picos nas cotas
      const p = 1 / (d2 * d2);
      s += p * h; w += p;
    }
    const v = s / w;
    cache.set(k, v);
    return v;
  };
}

/** Coordenadas de textura em metros por projeção na face dominante (triplanar simples). */
export function uvMetros(g) {
  g = g.index ? g.toNonIndexed() : g;
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (ay >= ax && ay >= az) { uv[i * 2] = x; uv[i * 2 + 1] = z; }
    else if (ax >= az) { uv[i * 2] = z; uv[i * 2 + 1] = y; }
    else { uv[i * 2] = x; uv[i * 2 + 1] = y; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Caixa com base em y0, centrada em (x, z), girada `rot` (rad) em torno de Y. UV em metros. */
export function caixa(x, y0, z, lx, ly, lz, rot = 0) {
  const g = new THREE.BoxGeometry(lx, ly, lz);
  if (rot) g.rotateY(rot);
  g.translate(x, y0 + ly / 2, z);
  return uvMetros(g);
}

/** Caixa entre dois pontos do piso (eixo), largura `e` e altura `h` a partir de y0 (paredes, muros, vigas). */
export function segmento([x0, z0], [x1, z1], e, y0, h) {
  const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz);
  const g = new THREE.BoxGeometry(L, h, e);
  g.rotateY(-Math.atan2(dz, dx));
  g.translate((x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2);
  return uvMetros(g);
}

function subdividir(tris, passo) {
  const saida = [];
  const pilha = [...tris];
  while (pilha.length) {
    const t = pilha.pop();
    const [a, b, c] = t;
    const l = [Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1])];
    const m = Math.max(...l);
    if (m <= passo) { saida.push(t); continue; }
    const i = l.indexOf(m), p = [t[i], t[(i + 1) % 3], t[(i + 2) % 3]];
    const meio = [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2];
    pilha.push([p[0], meio, p[2]], [meio, p[1], p[2]]);
  }
  return saida;
}

/**
 * Polígono do piso (lista de [x, z], com furos opcionais) estendido sobre o relevo: triangula, subdivide até `passo`
 * metros e assenta cada vértice em relevo(x, z) + dy. Normal para cima; UV em metros.
 */
export function drapear(contorno, relevo, { passo = 3, dy = 0, furos = [] } = {}) {
  const v2 = (p) => new THREE.Vector2(p[0], p[1]);
  const c = contorno.map(v2), fs = furos.map((f) => f.map(v2));
  if (THREE.ShapeUtils.isClockWise(c)) c.reverse();
  fs.forEach((f) => { if (!THREE.ShapeUtils.isClockWise(f)) f.reverse(); });
  const todos = [...c, ...fs.flat()];
  const idx = THREE.ShapeUtils.triangulateShape(c, fs);
  const tris = subdividir(idx.map((t) => t.map((i) => [todos[i].x, todos[i].y])), passo);
  const pos = new Float32Array(tris.length * 9), uv = new Float32Array(tris.length * 6);
  tris.forEach((t, i) => {
    // triangulateShape devolve no sentido de (x, y) = (x, z); com Y para cima a face precisa ficar para cima
    const ordem = [t[0], t[2], t[1]];
    ordem.forEach((p, j) => {
      pos.set([p[0], relevo(p[0], p[1]) + dy, p[1]], i * 9 + j * 3);
      uv.set([p[0], p[1]], i * 6 + j * 2);
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const m = mergeVertices(g, 1e-4);
  m.computeVertexNormals();
  return m;
}

/** Faixa ao longo de uma polilinha [x, z], largura `l`, sobre o relevo. */
export function faixa(linha, l, relevo, { dy = 0, passo = 2 } = {}) {
  const partes = [];
  for (let i = 0; i < linha.length - 1; i++) {
    const [x0, z0] = linha[i], [x1, z1] = linha[i + 1];
    const L = Math.hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / L * l / 2, nz = (x1 - x0) / L * l / 2;
    partes.push(drapear([[x0 + nx, z0 + nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz]], relevo, { dy, passo }));
  }
  return juntar(partes);
}

/** Junta geometrias (mesmos atributos) numa só; ignora vazios. */
export function juntar(gs) {
  const v = gs.filter(Boolean).map((g) => (g.index ? g.toNonIndexed() : g));
  if (!v.length) return null;
  const nomes = ['position', 'normal', 'uv'];
  v.forEach((g) => { if (!g.attributes.normal) g.computeVertexNormals(); for (const k of Object.keys(g.attributes)) if (!nomes.includes(k)) g.deleteAttribute(k); });
  return mergeGeometries(v, false);
}

/** Área (m²) e ponto interno de polígono. */
export function area(poli) {
  let s = 0;
  for (let i = 0; i < poli.length; i++) { const [x0, z0] = poli[i], [x1, z1] = poli[(i + 1) % poli.length]; s += x0 * z1 - x1 * z0; }
  return Math.abs(s) / 2;
}

export function dentro([x, z], poli) {
  let d = false;
  for (let i = 0, j = poli.length - 1; i < poli.length; j = i++) {
    const [xi, zi] = poli[i], [xj, zj] = poli[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) d = !d;
  }
  return d;
}

/** Retângulo [x, z, lx, lz] → polígono. */
export const ret = (x, z, lx, lz) => [[x - lx / 2, z - lz / 2], [x + lx / 2, z - lz / 2], [x + lx / 2, z + lz / 2], [x - lx / 2, z + lz / 2]];

/** Malha nomeada com sombra; `dados.id` estável para seleção e conferência. */
export function malha(g, mat, id, { sombra = true, recebe = true } = {}) {
  if (!g) return null;
  const m = new THREE.Mesh(g, mat);
  m.name = id; m.castShadow = sombra; m.receiveShadow = recebe;
  return m;
}
