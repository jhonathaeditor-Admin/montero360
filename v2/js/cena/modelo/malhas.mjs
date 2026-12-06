// Ferramentas de malha dos módulos do chão, muros, edificações comuns e lazer (agente A).
// Complementam geo.mjs: construtor de quadriláteros com cor por vértice, prismas por contorno, junção que preserva a
// cor por vértice, índice espacial de polígonos e o acumulador de peças por material. Tudo em METROS, UV em metros.
// Só 'three' e addons: roda no Node (Chromium sem tela) e no navegador.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { uvMetros } from './geo.mjs';

/** Construtor de geometria por triângulos/quadriláteros (posição, normal plana, UV em metros, cor opcional). */
export class Construtor {
  constructor() { this.p = []; this.uv = []; this.c = []; this.temCor = false; }
  /** Triângulo a, b, c ([x, y, z]); `uv` opcional ([[u, v] × 3]); `cor` opcional ([r, g, b] lineares). */
  tri(a, b, c, uv, cor) {
    this.p.push(...a, ...b, ...c);
    if (uv) this.uv.push(...uv[0], ...uv[1], ...uv[2]);
    else this.uv.push(...uvPlano(a, b, c));
    const k = cor ?? [1, 1, 1];
    if (cor) this.temCor = true;
    this.c.push(...k, ...k, ...k);
    return this;
  }
  /** Quadrilátero a-b-c-d (anti-horário visto de fora). */
  quad(a, b, c, d, cor, uv) {
    if (uv) { this.tri(a, b, c, [uv[0], uv[1], uv[2]], cor); this.tri(a, c, d, [uv[0], uv[2], uv[3]], cor); }
    else { this.tri(a, b, c, null, cor); this.tri(a, c, d, null, cor); }
    return this;
  }
  get vazio() { return this.p.length === 0; }
  geometria() {
    if (this.vazio) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.temCor) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();
    return g;
  }
}

/** UV em metros por projeção na face dominante de um triângulo. */
function uvPlano(a, b, c) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]].map(Math.abs);
  const f = n[1] >= n[0] && n[1] >= n[2] ? (p) => [p[0], p[2]] : n[0] >= n[2] ? (p) => [p[2], p[1]] : (p) => [p[0], p[1]];
  return [...f(a), ...f(b), ...f(c)];
}

/** Junta geometrias mantendo a cor por vértice (as que não têm cor recebem branco). */
export function juntarCor(gs) {
  const v = gs.filter(Boolean).map((g) => (g.index ? g.toNonIndexed() : g));
  if (!v.length) return null;
  const algumaCor = v.some((g) => g.attributes.color);
  for (const g of v) {
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) uvMetros(g);
    if (algumaCor && !g.attributes.color) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', ...(algumaCor ? ['color'] : [])].includes(k)) g.deleteAttribute(k);
  }
  return mergeGeometries(v, false);
}

/** Pinta toda a geometria com uma cor (linear) por vértice. */
export function pintarGeo(g, cor) {
  if (!g) return g;
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set(cor, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** Cor sRGB '#rrggbb' → [r, g, b] lineares (para cor por vértice). */
export const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

/**
 * Prisma vertical de contorno [[x, z], ...] entre y0 e y1 (com furos opcionais). Faces laterais, topo e (opcional) base.
 * UV em metros. Sentido do contorno indiferente.
 */
export function prisma(contorno, y0, y1, { furos = [], base = false, topo = true } = {}) {
  const v2 = (p) => new THREE.Vector2(p[0], -p[1]);
  const forma = new THREE.Shape(limpar(contorno).map(v2)); // a extrusão acerta o sentido sozinha
  for (const f of furos) forma.holes.push(new THREE.Path(f.map(v2)));
  const g = new THREE.ExtrudeGeometry(forma, { depth: y1 - y0, bevelEnabled: false, steps: 1 });
  // a extrusão corre em +Z local; girar −90° em X leva (x, −z) do plano ao chão (x, z) e a extrusão para +Y
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  let r = g.index ? g.toNonIndexed() : g;
  if (!base || !topo) r = filtrarFaces(r, (ny) => (ny < -0.99 ? base : ny > 0.99 ? topo : true));
  return uvMetros(r);
}

function filtrarFaces(g, manter) {
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, keep = [];
  for (let i = 0; i < p.count; i += 3) {
    const ny = (n.getY(i) + n.getY(i + 1) + n.getY(i + 2)) / 3;
    if (manter(ny)) for (let k = 0; k < 3; k++) keep.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k));
  }
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
  r.computeVertexNormals();
  return r;
}

/** Caixa orientada por um eixo no piso: centro (x, z), comprimento `l` ao longo de `ang` (rad, a partir de +X para +Z), largura `e`. */
export function caixaEixo(x, y0, z, l, h, e, ang = 0) {
  const g = new THREE.BoxGeometry(l, h, e);
  g.rotateY(-ang);
  g.translate(x, y0 + h / 2, z);
  return uvMetros(g);
}

/** Cilindro vertical (eixo Y) de raio r, de y0 a y1. */
export function cilindro(x, y0, z, r, h, seg = 12, r2 = r) {
  const g = new THREE.CylinderGeometry(r2, r, h, seg, 1);
  g.translate(x, y0 + h / 2, z);
  return uvMetros(g);
}

/** Tubo reto entre dois pontos 3D (raio r). */
export function tubo(a, b, r, seg = 6) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const g = new THREE.CylinderGeometry(r, r, L, seg, 1, true);
  g.translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate(A.x, A.y, A.z);
  return uvMetros(g);
}

// --- polígonos --------------------------------------------------------------------------------------------------------

/** Remove pontos repetidos (< 1 mm) e o fechamento duplicado. */
export function limpar(poli) {
  const r = [];
  for (const p of poli) { const q = r[r.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-3) r.push(p); }
  while (r.length > 2 && Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) < 1e-3) r.pop();
  return r;
}

/** Remove "espinhos" da digitalização (vértice onde o contorno vai e volta, ângulo < 4°). */
export function semEspinhos(poli) {
  let p = limpar(poli), mudou = true;
  while (mudou && p.length > 3) {
    mudou = false;
    for (let i = 0; i < p.length; i++) {
      const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length];
      const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]], lu = Math.hypot(...u), lv = Math.hypot(...v);
      if (lu < 1e-6 || lv < 1e-6 || (u[0] * v[0] + u[1] * v[1]) / (lu * lv) > 0.9976) { p.splice(i, 1); mudou = true; break; }
    }
  }
  return p;
}

export function areaPoli(poli) {
  let s = 0;
  for (let i = 0; i < poli.length; i++) { const [x0, z0] = poli[i], [x1, z1] = poli[(i + 1) % poli.length]; s += x0 * z1 - x1 * z0; }
  return s / 2; // com sinal: > 0 = anti-horário no plano (x, z)
}

export function dentroPoli(x, z, poli) {
  let d = false;
  for (let i = 0, j = poli.length - 1; i < poli.length; j = i++) {
    const [xi, zi] = poli[i], [xj, zj] = poli[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) d = !d;
  }
  return d;
}

export function centroide(poli) {
  let x = 0, z = 0;
  for (const p of poli) { x += p[0]; z += p[1]; }
  return [x / poli.length, z / poli.length];
}

/** Índice em grade (células de `cel` m) de itens com polígono; `achar(x, z)` devolve o item que contém o ponto. */
export function indice(itens, cel = 4) {
  const g = new Map();
  const chave = (i, j) => `${i},${j}`;
  for (const it of itens) {
    const xs = it.poli.map((p) => p[0]), zs = it.poli.map((p) => p[1]);
    it.bb = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
    for (let i = Math.floor(it.bb[0] / cel); i <= Math.floor(it.bb[2] / cel); i++) {
      for (let j = Math.floor(it.bb[1] / cel); j <= Math.floor(it.bb[3] / cel); j++) {
        const k = chave(i, j); if (!g.has(k)) g.set(k, []); g.get(k).push(it);
      }
    }
  }
  return {
    achar(x, z) {
      for (const it of g.get(chave(Math.floor(x / cel), Math.floor(z / cel))) ?? []) {
        if (x < it.bb[0] || x > it.bb[2] || z < it.bb[1] || z > it.bb[3]) continue;
        if (dentroPoli(x, z, it.poli)) return it;
      }
      return null;
    },
  };
}

/** Pontos ao longo de uma polilinha a cada `passo` m (inclui as pontas). */
export function amostrarLinha(linha, passo) {
  const out = [];
  for (let i = 0; i < linha.length - 1; i++) {
    const [x0, z0] = linha[i], [x1, z1] = linha[i + 1], L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / passo));
    for (let k = i ? 1 : 0; k <= n; k++) out.push([x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n]);
  }
  return out;
}

// --- chão sobre o relevo ------------------------------------------------------------------------------------------

/** Recorta um polígono (côncavo ou não) pelo retângulo [x0, x1] × [z0, z1] (Sutherland–Hodgman, 4 semiplanos). */
function recorteCelula(poli, x0, x1, z0, z1) {
  let r = poli;
  for (const [eixo, lim, sinal] of [[0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]]) {
    const out = [];
    for (let i = 0; i < r.length; i++) {
      const P = r[i], Q = r[(i + 1) % r.length], fp = (P[eixo] - lim) * sinal, fq = (Q[eixo] - lim) * sinal;
      if (fp >= 0) out.push(P);
      if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]); }
    }
    r = out;
    if (r.length < 3) return null;
  }
  return r;
}

/**
 * Polígono do piso [[x, z], ...] assentado na função de nível `nivel(x, z)` (y absoluto): recortado numa grade GLOBAL
 * de `passo` m (os vizinhos que usam o mesmo passo, ou múltiplos, compartilham os vértices das linhas da grade — sem
 * frestas entre pisos vizinhos) e triangulado célula a célula. Faixas finas e compridas saem com poucos triângulos.
 * Normal para cima, UV em metros (x, z).
 */
export function drapearGrade(contorno, nivel, passo = 2) {
  const poli = limpar(contorno);
  if (poli.length < 3) return null;
  const xs = poli.map((p) => p[0]), zs = poli.map((p) => p[1]);
  const i0 = Math.floor(Math.min(...xs) / passo), i1 = Math.floor(Math.max(...xs) / passo);
  const j0 = Math.floor(Math.min(...zs) / passo), j1 = Math.floor(Math.max(...zs) / passo);
  const pos = [];
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const c = recorteCelula(poli, i * passo, (i + 1) * passo, j * passo, (j + 1) * passo);
    if (!c || Math.abs(areaPoli(c)) < 1e-6) continue;
    const v = limpar(c).map((p) => new THREE.Vector2(p[0], p[1]));
    if (v.length < 3) continue;
    if (THREE.ShapeUtils.isClockWise(v)) v.reverse();
    for (const t of THREE.ShapeUtils.triangulateShape(v, [])) {
      // (x, z) anti-horário com Y para cima pede a ordem invertida para a face olhar para cima
      for (const k of [t[0], t[2], t[1]]) { const p = v[k]; pos.push(p.x, nivel(p.x, p.y), p.y); }
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uv = new Float32Array(pos.length / 3 * 2);
  for (let i = 0; i < pos.length / 3; i++) { uv[i * 2] = pos[i * 3]; uv[i * 2 + 1] = pos[i * 3 + 2]; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const m = mergeVertices(g, 1e-4);
  m.computeVertexNormals();
  return m;
}

/** Recorta um polígono pelo semiplano a·x + b·z ≥ c (Sutherland–Hodgman). */
export function semiplano(poli, a, b, c) {
  const f = (p) => a * p[0] + b * p[1] - c, out = [];
  for (let i = 0; i < poli.length; i++) {
    const P = poli[i], Q = poli[(i + 1) % poli.length], fp = f(P), fq = f(Q);
    if (fp >= 0) out.push(P);
    if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]); }
  }
  return out.length >= 3 ? out : null;
}

/** Telhado em 2 águas sobre o contorno: cumeeira na linha x = meio (eixo 'z') ou z = meio (eixo 'x'); y(x, z) dado. */
export function duasAguas(contorno, eixoCumeeira, meio, y, passo = 1) {
  const [a, b] = eixoCumeeira === 'z' ? [1, 0] : [0, 1];
  return [semiplano(contorno, a, b, meio), semiplano(contorno, -a, -b, -meio)].filter(Boolean).map((p) => facetado(drapearGrade(p, y, passo)));
}

/** Normais por face (telhados: arestas vivas na cumeeira em vez do sombreado arredondado do chão). */
export function facetado(g) {
  if (!g) return g;
  const r = g.index ? g.toNonIndexed() : g;
  r.deleteAttribute('normal');
  r.computeVertexNormals();
  return r;
}

// --- peças por material -----------------------------------------------------------------------------------------------

/** Acumula geometrias por chave de material e monta uma malha por chave (nomes estáveis `${prefixo}-${chave}`). */
export class Pecas {
  constructor(prefixo) { this.prefixo = prefixo; this.mapa = new Map(); }
  add(chave, ...gs) { if (!this.mapa.has(chave)) this.mapa.set(chave, []); this.mapa.get(chave).push(...gs.filter(Boolean)); return this; }
  montar(grupo, m, { semSombra = [], nomes = {} } = {}) {
    for (const [k, gs] of this.mapa) {
      const g = juntarCor(gs);
      if (!g || !m[k]) { if (g && !m[k]) console.warn(`material ausente: ${k}`); continue; }
      const malhaM = new THREE.Mesh(g, m[k]);
      malhaM.name = nomes[k] ?? `${this.prefixo}-${k}`;
      malhaM.castShadow = !semSombra.includes(k); malhaM.receiveShadow = true;
      grupo.add(malhaM);
    }
    return grupo;
  }
}

// --- sombra de contato -----------------------------------------------------------------------------------------------

/**
 * Faixas de sombra de contato no piso junto à base de faces verticais (meio-fio, degrau, muro, parede): o mapa de
 * sombra não resolve os 15 cm de um meio-fio, e a fotografia de arquitetura mostra essa linha escura. Cada trecho A–B
 * é a linha da base; `n` aponta para o lado do piso que recebe a faixa; `nivel(x, z)` é o y desse piso. A cor é preta
 * e o alfa cai de `alfa` na base a zero em `largura` m (material `sombraContato`, sem sombra própria).
 */
export class Sombras {
  constructor() { this.p = []; this.c = []; }
  trecho(A, B, n, nivel, { largura = 0.22, alfa = 0.42, dy = 0.004, passo = 1.5 } = {}) {
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 0.03) return this;
    const m = Math.max(1, Math.ceil(L / passo)), fr = [0, 0.3, 1], al = [alfa, alfa * 0.4, 0];
    for (let j = 0; j < m; j++) {
      const P = (t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
      const a = P(j / m), b = P((j + 1) / m);
      for (let k = 0; k < 2; k++) {
        const o0 = fr[k] * largura, o1 = fr[k + 1] * largura;
        const q = [[a[0] + n[0] * o0, a[1] + n[1] * o0, al[k]], [b[0] + n[0] * o0, b[1] + n[1] * o0, al[k]], [b[0] + n[0] * o1, b[1] + n[1] * o1, al[k + 1]], [a[0] + n[0] * o1, a[1] + n[1] * o1, al[k + 1]]];
        // nível lido 3 cm para fora da base: a linha da base fica no piso de fora, não no da edificação ou do degrau
        for (const i of [0, 1, 2, 0, 2, 3]) { const [x, z, w] = q[i]; this.p.push(x, nivel(x + n[0] * 0.03, z + n[1] * 0.03) + dy, z); this.c.push(0, 0, 0, w); }
      }
    }
    return this;
  }
  /** Contorno de um polígono (base de uma edificação): faixa para fora de cada lado. */
  contorno(poli, nivel, opc) {
    const p = limpar(poli), sg = areaPoli(p) > 0 ? 1 : -1;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.03) continue;
      this.trecho(a, b, [sg * (b[1] - a[1]) / L, -sg * (b[0] - a[0]) / L], nivel, opc);
    }
    return this;
  }
  malha(m, nome) {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 4));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(this.p.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const mm = new THREE.Mesh(g, m.sombraContato);
    mm.name = nome; mm.castShadow = false; mm.receiveShadow = false; mm.renderOrder = 1;
    return mm;
  }
}
