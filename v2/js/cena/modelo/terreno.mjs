// Terreno: chão do lote inteiro pela implantação detalhada (F01), passeios públicos da F01, leito das ruas e entorno.
// Cada polígono da prancha é um piso com material e nível (chao.mjs). As bordas são geometria de verdade: meio-fio com
// face vertical onde o passeio encontra o asfalto, blocos de borda entre grama e passeio, degraus nos patamares e
// rampas, guias rebaixadas nos acessos de veículos. Fora do lote, o que a F01 desenha (passeio em faixas 0,70 / 1,50 /
// 1,20 gramada / 0,50 e meio-fio) vale na frente do lote; além dele, as ruas continuam procedurais (largura provisória)
// e se dissolvem no fundo limpo do tema, junto com o chão neutro do entorno (sem inventar vizinhos).
// Ao pé de cada meio-fio e degrau, uma faixa estreita de sombra de contato (malhas.Sombras): recurso de imagem para a
// oclusão de 15 cm que o mapa de sombra não resolve — não é elemento físico e não entra no mapa de cobertura.
import * as THREE from 'three';
import { drapear, juntar, malha, dentro } from './geo.mjs';
import { Construtor, Pecas, Sombras, areaPoli, drapearGrade } from './malhas.mjs';
import { planoDoChao, DESNIVEL, eixoFrente, AVENIDA } from './chao.mjs';

const CENTRO = [44.3, -55];
// passo da malha (m) por tipo de piso: o relevo é suave (6 m), as rampas e os rebaixos pedem malha fina
const PASSO = { via: 4, passeio: 2, verde: 4, canteiro: 2, tampa: 2, publica: 4, meioFio: 4, deck: 4, playground: 4 }; // múltiplos: vértices comuns
// material da face lateral (degrau) por tipo de piso
const FACE = { via: 'asfalto', passeio: 'passeio', verde: 'terra', canteiro: 'terra', tampa: 'concreto', publica: 'calcada', meioFio: 'meioFio', deck: 'granito', playground: 'borrachaPiso' };
const SEM_PISO = new Set(['torre', 'edificio', 'piscina', 'rua']);

/** Chão do entorno: disco com transparência por vértice que some no fundo do tema (sem inventar vizinhos). */
function entorno(centro, raio, relevo, mat) {
  const g = new THREE.RingGeometry(0, raio, 96, 60); // anéis: o chão acompanha o relevo e a transparência é suave
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, cor = new Float32Array(p.count * 4), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + centro[0], z = p.getZ(i) + centro[1];
    p.setXYZ(i, x, relevo(x, z) - 0.08, z);
    const d = Math.hypot(x - centro[0], z - centro[1]), a = 1 - THREE.MathUtils.smoothstep(d, 82, raio * 0.92);
    cor.set([1, 1, 1, a], i * 4); uv.set([x, z], i * 2);
  }
  g.setAttribute('color', new THREE.BufferAttribute(cor, 4));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const m = mat.clone();
  m.transparent = true; m.vertexColors = true; m.depthWrite = false; m.name = 'entorno';
  const malhaE = malha(g, m, 'entorno', { sombra: false });
  malhaE.renderOrder = -1;
  return malhaE;
}

// --- bordas: degraus, meio-fio e blocos ------------------------------------------------------------------------------

/** Parede vertical de A a B (pontos do piso), de yb a yt em cada ponta, com a face voltada para `n`. */
function parede(cons, A, B, ybA, ytA, ybB, ytB, n) {
  const a0 = [A[0], ybA, A[1]], b0 = [B[0], ybB, B[1]], b1 = [B[0], ytB, B[1]], a1 = [A[0], ytA, A[1]];
  const ex = B[0] - A[0], ez = B[1] - A[1]; // normal de (a0, b0, b1) ∝ (−ez, 0, ex)
  if (-ez * n[0] + ex * n[1] > 0) cons.quad(a0, b0, b1, a1);
  else cons.quad(b0, a0, a1, b1);
}

/** Faixa horizontal de A–B até A'–B' (deslocadas por −n·w), topo em yA / yB, voltada para cima. */
function tampo(cons, A, B, A2, B2, yA, yB) {
  const p = [[A[0], yA, A[1]], [B[0], yB, B[1]], [B2[0], yB, B2[1]], [A2[0], yA, A2[1]]];
  // garante normal para cima: componente y de (p1 − p0) × (p2 − p0) = uz·vx − ux·vz
  const ux = p[1][0] - p[0][0], uz = p[1][2] - p[0][2], vx = p[2][0] - p[0][0], vz = p[2][2] - p[0][2];
  if (uz * vx - ux * vz > 0) cons.quad(p[0], p[1], p[2], p[3]); else cons.quad(p[0], p[3], p[2], p[1]);
}

function bordas(plano, relevo, pecas, sombras) {
  const D = DESNIVEL;
  const cons = new Map();
  const C = (k) => { if (!cons.has(k)) cons.set(k, new Construtor()); return cons.get(k); };
  const AMOSTRA = 0.25, FORA = 0.06;
  for (const p of plano.pisos) {
    if (SEM_PISO.has(p.tipo) || !p.mat) continue;
    const poli = p.poli, sg = areaPoli(poli) > 0 ? 1 : -1;
    for (let i = 0; i < poli.length; i++) {
      const a = poli[i], b = poli[(i + 1) % poli.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.02) continue;
      const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, n = [sg * uz, -sg * ux];
      const P = (s) => [a[0] + ux * s, a[1] + uz * s];
      const fora = (q) => [q[0] + n[0] * FORA, q[1] + n[1] * FORA];
      // decide o tipo de borda em amostras de 25 cm e agrupa trechos iguais
      const ns = Math.max(1, Math.ceil(L / AMOSTRA)), trechos = [];
      for (let k = 0; k < ns; k++) {
        const s = (k + 0.5) * L / ns, q = fora(P(s));
        const d = decidir(p, plano.achar(q[0], q[1]), q, P(s), plano, relevo);
        const ult = trechos[trechos.length - 1];
        if (ult && ult.chave === d.chave) ult.s1 = (k + 1) * L / ns; else trechos.push({ ...d, s0: k * L / ns, s1: (k + 1) * L / ns });
      }
      for (const t of trechos) {
        if (t.tipo === 'nada') continue;
        const m = Math.max(1, Math.ceil((t.s1 - t.s0) / 1.5));
        for (let j = 0; j < m; j++) {
          const A = P(t.s0 + (t.s1 - t.s0) * j / m), B = P(t.s0 + (t.s1 - t.s0) * (j + 1) / m);
          const yA = p.nivel(...A), yB = p.nivel(...B), vA = t.viz(fora(A)), vB = t.viz(fora(B));
          const alto = Math.max(yA - vA, yB - vB); // altura da face voltada para o vizinho
          if (alto > 0.025) sombras.trecho(A, B, n, (x, z) => t.viz([x, z]), { alfa: Math.min(0.4, 0.4 * alto / 0.15), largura: 0.12 + alto });
          if (t.tipo === 'degrau') {
            parede(C(FACE[p.tipo] ?? 'concreto'), A, B, Math.min(vA, yA) - 0.02, yA, Math.min(vB, yB) - 0.02, yB, n);
          } else {
            // meio-fio (guia) ou bloco de borda: faixa de largura w para dentro do piso, com faces externa e interna
            const w = t.tipo === 'guia' ? 0.12 : 0.1, k = t.tipo === 'guia' ? 'guia' : 'bloco';
            const topoA = t.topo(A, yA, vA), topoB = t.topo(B, yB, vB);
            const A2 = [A[0] - n[0] * w, A[1] - n[1] * w], B2 = [B[0] - n[0] * w, B[1] - n[1] * w];
            tampo(C(k), A, B, A2, B2, topoA, topoB);
            parede(C(k), A, B, Math.min(vA, yA) - 0.02, topoA, Math.min(vB, yB) - 0.02, topoB, n);
            parede(C(k), A2, B2, p.nivel(...A2) - 0.01, topoA, p.nivel(...B2) - 0.01, topoB, [-n[0], -n[1]]);
          }
        }
      }
    }
  }
  for (const [k, c] of cons) pecas.add(k, c.geometria());
  void D;
}

/** Tipo de borda entre o piso `p` e o vizinho `nb` (do lado de fora, no ponto q). */
function decidir(p, nb, q, ponto, plano, relevo) {
  const D = DESNIVEL;
  const nada = { tipo: 'nada', chave: 'nada' };
  if (nb === p) return nada;
  const yOwn = p.nivel(...ponto);
  let viz, nt;
  if (!nb) {
    nt = plano.dentroDoLote(q[0], q[1]) ? 'vazio' : 'fora';
    viz = nt === 'vazio' ? (x) => relevo(...x) + D.base : (x) => relevo(...x); // fora: leito da rua
  } else {
    nt = nb.tipo;
    if (nt === 'piscina') return nada; // borda da piscina: lazer.mjs (pastilha e pedra)
    viz = SEM_PISO.has(nt) ? (x) => relevo(...x) - 0.15 : (x) => nb.nivel(...x);
  }
  const chave = (t) => `${t}|${nb?.id ?? nt}`;
  const yViz = viz(q);
  // meio-fio entre passeio/verde e o asfalto das vias (FOT: guias de concreto pintadas de cinza-grafite)
  if (['passeio', 'verde', 'canteiro', 'tampa'].includes(p.tipo) && nt === 'via' && p.classe !== 'faixa_servico') {
    return { tipo: 'guia', chave: chave('guia'), viz, topo: (x, y) => Math.max(relevo(...x) + D.guia, y + 0.01) };
  }
  // blocos de borda entre grama/canteiro e passeio (FOT: blocos de concreto cinza nas bordas dos passeios)
  if (['verde', 'canteiro'].includes(p.tipo) && ['passeio', 'publica', 'tampa'].includes(nt) && p.classe !== 'faixa_servico' && nb?.classe !== 'faixa_servico') {
    return { tipo: 'bloco', chave: chave('bloco'), viz, topo: (x, y, v) => Math.max(v, y) + 0.015 };
  }
  // o passeio não desenha degrau onde o vizinho já põe guia ou bloco
  if (p.tipo === 'passeio' && ['verde', 'canteiro'].includes(nt) && nb.classe !== 'faixa_servico') return nada;
  if (yOwn > yViz + 0.004) return { tipo: 'degrau', chave: chave('degrau'), viz };
  return nada;
}

// --- ruas e passeios além da F01 -------------------------------------------------------------------------------------

/** Recorta um polígono pelo semiplano a·x + b·z ≥ c (Sutherland–Hodgman). */
function recortar(poli, a, b, c) {
  const f = (p) => a * p[0] + b * p[1] - c, out = [];
  for (let i = 0; i < poli.length; i++) {
    const P = poli[i], Q = poli[(i + 1) % poli.length], fp = f(P), fq = f(Q);
    if (fp >= 0) out.push(P);
    if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]); }
  }
  return out.length >= 3 ? out : null;
}

/** Alfa por vértice que dissolve o chão no fundo (mesma lei do entorno). */
export function desvanecer(g, r0 = 95, r1 = 210) {
  const p = g.attributes.position, c = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const d = Math.hypot(p.getX(i) - CENTRO[0], p.getZ(i) - CENTRO[1]);
    c.set([1, 1, 1, 1 - THREE.MathUtils.smoothstep(d, r0, r1)], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 4));
  return g;
}

export function materialDesvanecido(base, nome) {
  const m = base.clone();
  m.onBeforeCompile = base.onBeforeCompile; m.customProgramCacheKey = base.customProgramCacheKey;
  m.transparent = true; m.vertexColors = true; m.name = nome;
  return m;
}

/**
 * Leito das ruas e passeios além do trecho desenhado na F01. Larguras PROVISÓRIAS (sem fonte): avenida em pista dupla
 * (7 + canteiro 4 + 7 m, FOT: "pista dupla com canteiro central gramado e palmeiras-imperiais"), Rua Almerinda 10 m.
 * O passeio do lado do lote repete as faixas da F01; o do outro lado é uma faixa simples de 3 m.
 */
function ruas(dados, relevo, m) {
  const [A, B] = dados.lote.poligono, F = eixoFrente(A, B);
  const R = AVENIDA;
  const xRA = R.xRA, xRA2 = xRA + R.ra; // meio-fio do lado do lote e do lado oposto da Rua Almerinda
  const g = { asfaltoRua: [], calcada: [], grama: [], meioFio: [], meioFioFace: [] };
  const faixaFrente = (s0, s1, d0, d1) => [F.p(s0, d0), F.p(s1, d0), F.p(s1, d1), F.p(s0, d1)];
  const dPista = R.dPista, dCant = dPista + R.pista, dPista2 = dCant + R.canteiro, dOposto = dPista2 + R.pista;
  const fora = (y) => (x, z) => relevo(x, z) + y;
  const add = (k, poli, dy, passo = 8) => { if (poli) g[k].push(drapearGrade(poli, fora(dy), passo)); };
  // Corredor viário a leste (DRN, ensaio de drone 08/12/2026): a Rua Almerinda é a primeira pista de um corredor largo
  // (pistas e canteiros paralelos ao lado direito do lote, de norte a sul). A avenida da frente termina nele (T), e não
  // segue para leste como antes se supunha.
  const LESTE = dados.drone?.entorno?.corredor_leste;
  const S0 = -190, S1 = LESTE ? F.s([xRA2, A[1] + (dOposto - (xRA2 - A[0]) * F.n[0]) / F.n[1]]) : 300;
  // pistas da avenida (toda a extensão) e da Rua Almerinda (do meio-fio da avenida para os fundos)
  add('asfaltoRua', faixaFrente(S0, S1, dPista, dCant), 0);
  add('asfaltoRua', faixaFrente(S0, S1, dPista2, dOposto), 0);
  const zAv = (x, d) => A[1] + (d - (x - A[0]) * F.n[0]) / F.n[1]; // z da linha d (eixo da frente) na abscissa x
  add('asfaltoRua', [[xRA, zAv(xRA, dPista)], [xRA2, zAv(xRA2, dPista)], [xRA2, 200], [xRA, 200]], 0);
  // canteiro central da avenida, aberto no cruzamento com a Rua Almerinda
  const sCruz0 = F.s([xRA - 3, zAv(xRA - 3, dCant)]), sCruz1 = F.s([xRA2 + 3, zAv(xRA2 + 3, dCant)]);
  for (const [s0, s1] of [[S0, sCruz0], [sCruz1, S1]]) {
    if (s1 <= s0) continue;
    add('grama', faixaFrente(s0, s1, dCant + 0.15, dPista2 - 0.15), DESNIVEL.verde + 0.03);
    for (const d of [dCant, dPista2 - 0.15]) add('meioFio', faixaFrente(s0, s1, d, d + 0.15), DESNIVEL.guia, 8);
    g.meioFioFace.push([F.p(s0, dCant), F.p(s1, dCant)], [F.p(s1, dPista2), F.p(s0, dPista2)]);
  }
  // passeio do lado do lote, além da F01: à esquerda do lote (x ≤ 0) e depois do cruzamento (x ≥ lado oposto da RA)
  const faixasPasseio = [[0, 2.2, 'calcada'], [2.2, 3.4, 'grama'], [3.4, 3.9, 'calcada'], [3.9, 4.0, 'meioFio']];
  for (const [d0, d1, k] of faixasPasseio) {
    const dy = k === 'grama' ? DESNIVEL.verde : k === 'meioFio' ? DESNIVEL.guia : DESNIVEL.passeio;
    add(k, recortar(faixaFrente(S0, 5, d0, d1), -1, 0, 0), dy, 4);
    add(k, recortar(faixaFrente(sCruz0, S1, d0, d1), 1, 0, xRA2 + R.oposto), dy, 4);
  }
  g.meioFioFace.push([F.p(S0, dPista), [0, zAv(0, dPista)]]);
  if (!LESTE) g.meioFioFace.push([[xRA2 + R.oposto, zAv(xRA2 + R.oposto, dPista)], F.p(S1, dPista)]);
  // passeio da Rua Almerinda além da F01 (z ≥ 0), com as mesmas faixas
  for (const [x0, x1, k] of [[88.6, 90.8, 'calcada'], [90.8, 92.0, 'grama'], [92.0, 92.5, 'calcada'], [92.5, 92.6, 'meioFio']]) {
    const dy = k === 'grama' ? DESNIVEL.verde : k === 'meioFio' ? DESNIVEL.guia : DESNIVEL.passeio;
    add(k, [[x0, 0], [x1, 0], [x1, 200], [x0, 200]], dy, 4);
  }
  g.meioFioFace.push([[xRA, 0], [xRA, 200]]);
  // passeios do lado oposto (faixa simples, provisória)
  add('calcada', faixaFrente(S0, S1, dOposto, dOposto + R.oposto), DESNIVEL.passeio);
  g.meioFioFace.push([F.p(S1, dOposto), F.p(S0, dOposto)]);
  if (!LESTE) {
    add('calcada', [[xRA2, zAv(xRA2, dPista)], [xRA2 + R.oposto, zAv(xRA2 + R.oposto, dPista)], [xRA2 + R.oposto, 200], [xRA2, 200]], DESNIVEL.passeio);
    g.meioFioFace.push([[xRA2, 200], [xRA2, zAv(xRA2, dPista)]]);
  } else {
    // a Rua Almerinda segue para o norte, além da avenida; depois dela, as faixas medidas na ortofoto (de norte a sul)
    add('asfaltoRua', [[xRA, LESTE.z0], [xRA2, LESTE.z0], [xRA2, zAv(xRA2, dPista)], [xRA, zAv(xRA, dPista)]], 0);
    const dyF = { grama: DESNIVEL.verde + 0.03, calcada: DESNIVEL.passeio, asfaltoRua: 0 };
    for (const f of LESTE.faixas) add(f.tipo, [[f.x0, LESTE.z0], [f.x1, LESTE.z0], [f.x1, LESTE.z1], [f.x0, LESTE.z1]], dyF[f.tipo] ?? 0);
    for (const f of LESTE.faixas) if (f.tipo === 'grama') g.meioFioFace.push([[f.x0, LESTE.z1], [f.x0, LESTE.z0]], [[f.x1, LESTE.z0], [f.x1, LESTE.z1]]);
  }
  // faces verticais dos meios-fios (da pista ao topo do passeio) e a sombra de contato na pista, que some com a distância
  const face = new Construtor(), sombras = new Sombras();
  for (const [a, b] of g.meioFioFace) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 6), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    for (let i = 0; i < n; i++) {
      const P0 = [a[0] + ux * L * i / n, a[1] + uz * L * i / n], P1 = [a[0] + ux * L * (i + 1) / n, a[1] + uz * L * (i + 1) / n];
      // face voltada para a direita de a→b (as linhas acima estão orientadas com a pista à direita)
      parede(face, P0, P1, relevo(...P0) - 0.02, relevo(...P0) + DESNIVEL.guia, relevo(...P1) - 0.02, relevo(...P1) + DESNIVEL.guia, [uz, -ux]);
      const dm = Math.hypot((P0[0] + P1[0]) / 2 - CENTRO[0], (P0[1] + P1[1]) / 2 - CENTRO[1]);
      if (dm < 140) sombras.trecho(P0, P1, [uz, -ux], relevo, { alfa: 0.4 * (1 - THREE.MathUtils.smoothstep(dm, 70, 140)), largura: 0.28, passo: 6 });
    }
  }
  const grupo = new THREE.Group(); grupo.name = 'ruas';
  const mats = { asfaltoRua: m.asfaltoRua, calcada: m.calcada, grama: m.grama, meioFio: m.meioFio };
  for (const k of Object.keys(mats)) {
    const gs = [...g[k]]; if (k === 'meioFio') gs.push(face.geometria());
    const geo = juntar(gs);
    if (!geo) continue;
    m[`${k}Rua`] ??= materialDesvanecido(mats[k], `${k}-rua`);
    const mm = malha(desvanecer(geo), m[`${k}Rua`], `rua-${k}`, { sombra: k === 'meioFio' });
    grupo.add(mm);
  }
  const ms = sombras.malha(m, 'rua-sombra-contato');
  if (ms) grupo.add(ms);
  return grupo;
}

// --- pintura no piso -------------------------------------------------------------------------------------------------

function retEixo(c, u, l, w) { // retângulo centrado em c, comprimento l ao longo de u, largura w
  const n = [-u[1], u[0]];
  return [[c[0] - u[0] * l / 2 - n[0] * w / 2, c[1] - u[1] * l / 2 - n[1] * w / 2], [c[0] + u[0] * l / 2 - n[0] * w / 2, c[1] + u[1] * l / 2 - n[1] * w / 2],
    [c[0] + u[0] * l / 2 + n[0] * w / 2, c[1] + u[1] * l / 2 + n[1] * w / 2], [c[0] - u[0] * l / 2 + n[0] * w / 2, c[1] - u[1] * l / 2 + n[1] * w / 2]];
}

function pintura(plano, relevo, pecas, cobertura) {
  const nivel = (dy) => (x, z) => plano.nivelEm(x, z) + dy;
  const pinta = (k, poli, passo = 2) => pecas.add(k, drapearGrade(poli, nivel(0.004), passo));
  // piso tátil: UV girado para o eixo do percurso (as barras em relevo correm ao longo dele)
  const tatil = (poli, dir) => {
    const g = drapearGrade(poli, nivel(0.006), 1), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); uv.setXY(i, x * dir[1] - z * dir[0], x * dir[0] + z * dir[1]); }
    pecas.add('faixaTatil', g);
  };
  // faixas de pedestres: travessias da F01 (pista_travessia_*) e zebrado logo depois dos portões (FOT, DJI_0568)
  const zebra = (x0, x1, z0, z1) => { for (let x = x0 + 0.3; x + 0.4 <= x1 - 0.1; x += 0.8) pinta('pintura', [[x, z0], [x + 0.4, z0], [x + 0.4, z1], [x, z1]], 4); };
  for (const id of ['pista_travessia_0', 'pista_travessia_1']) {
    const e = plano.elemento(id); if (!e) continue;
    const xs = e.poli.map((p) => p[0]), zs = e.poli.map((p) => p[1]);
    zebra(Math.min(...xs), Math.max(...xs), Math.min(...zs) + 0.1, Math.max(...zs) - 0.1);
  }
  cobertura.push({ zona: 'circulação', id: 'travessias', nome: 'Faixas de pedestres nas travessias da calçada transversal', status: 'confirmado', fonte: 'F01', obs: 'posição F01; desenho das faixas (0,40 / 0,80 m) estimado' });
  zebra(32.52, 38.51, -100.8, -98.7); zebra(47.51, 53.51, -100.8, -98.7);
  cobertura.push({ zona: 'acessos', id: 'zebrado-portoes', nome: 'Faixas zebradas logo depois dos portões', status: 'provisorio', fonte: 'FOT (DJI_0568) + F01', obs: 'existência FOT; posição alinhada ao passeio da guarita (calc_int_frente, F01)' });

  // faixa tátil direcional vermelha na faixa livre dos passeios públicos (FOT), na extensão desenhada na F01
  const F = plano.frente, dT = 0.7 + 0.75, wT = 0.25;
  const sCanto = F.s([92.6 - 2.2, F.p(0, dT)[1]]);
  const tatilAv = [F.p(0.3, dT - wT / 2), F.p(sCanto, dT - wT / 2), F.p(sCanto, dT + wT / 2), F.p(0.3, dT + wT / 2)];
  tatil(tatilAv, F.u);
  const xT = 88.6 + dT, zCanto = F.p(sCanto, dT + wT / 2)[1];
  tatil([[xT - wT / 2, zCanto], [xT + wT / 2, zCanto], [xT + wT / 2, -0.3], [xT - wT / 2, -0.3]], [0, 1]);
  // ramal até o portão de pedestres (FOT: a faixa vermelha dobra para o acesso de pedestres)
  const pp = plano.pisos.find((p) => p.id === 'acesso_pedestres');
  if (pp) {
    const s = F.s(pp.c);
    tatil([F.p(s - wT / 2, -2.6), F.p(s + wT / 2, -2.6), F.p(s + wT / 2, dT - wT / 2), F.p(s - wT / 2, dT - wT / 2)], F.n);
  }
  cobertura.push({ zona: 'circulação', id: 'faixa-tatil', nome: 'Faixa tátil direcional vermelha nos passeios públicos', status: 'provisorio', fonte: 'FOT (DJI_0568)', obs: 'existência e cor FOT; posição no eixo da faixa livre e ramal ao portão de pedestres estimados' });

  // as duas vagas que faltam no app de vagas: visitante 3 e carga/descarga (contorno amarelo, F01)
  for (const id of ['vaga_visitante_3', 'vaga_carga_descarga']) {
    const e = plano.elemento(id); if (!e) continue;
    const poli = simplificarRet(e.poli);
    for (let i = 0; i < poli.length; i++) {
      const a = poli[i], b = poli[(i + 1) % poli.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 1) continue;
      const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], cen = areaPoli(poli) > 0 ? 1 : -1, n = [cen * u[1], -cen * u[0]];
      const c = [(a[0] + b[0]) / 2 - n[0] * 0.06, (a[1] + b[1]) / 2 - n[1] * 0.06];
      pinta('pinturaAmarela', retEixo(c, u, L - 0.02, 0.1), 1);
    }
    cobertura.push({ zona: 'garagens', id, nome: e.nome, status: 'confirmado', fonte: 'F01', obs: 'ausente do app de vagas; pintura do contorno no estilo das demais vagas (FOT), sem o letreiro' });
  }
}

/** Reduz um polígono quase retangular aos 4 cantos mais afastados (contorno da pintura de vaga). */
function simplificarRet(poli) {
  const r = [];
  for (let i = 0; i < poli.length; i++) {
    const a = poli[(i + poli.length - 1) % poli.length], b = poli[i], c = poli[(i + 1) % poli.length];
    const u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]];
    if (Math.hypot(...u) < 0.05) continue;
    if (Math.abs(u[0] * v[1] - u[1] * v[0]) > 0.05 * Math.hypot(...u) * Math.hypot(...v)) r.push(b);
  }
  return r.length >= 4 ? r : poli;
}

// --- montagem --------------------------------------------------------------------------------------------------------

const ZONA_CLASSE = {
  via_interna: 'circulação', calcada_interna: 'circulação', rampa: 'circulação', area_lazer: 'lazer', calcada_publica: 'circulação',
  meio_fio_rua: 'circulação', faixa_servico: 'paisagismo', grama: 'paisagismo', jardim: 'paisagismo', canteiro: 'paisagismo',
  deck_piscina: 'lazer', playground: 'lazer', bicicletario: 'áreas técnicas', caixa_dagua: 'áreas técnicas', vaga: 'garagens',
  lixeira: 'áreas técnicas', outro: 'lazer',
};
/** Código curto da fonte de um elemento da F01 (a digitalização registra a origem de cada polígono). */
const codigoFonte = (f = '') => (/vagas-app/.test(f) ? 'VAG' : f.startsWith('F01') ? 'F01' : f || '—');
const ACABAMENTO = {
  asfalto: 'asfalto (FOT: preto, novo em 2023)', passeio: 'concreto pintado cinza com juntas de 1,50 m (FOT)', grama: 'grama (FOT)',
  casca: 'casca de pinus (FOT: canteiros de moreia)', calcada: 'concreto cinza (FOT)', meioFio: 'concreto (meio-fio público)', deck: 'placas bege 60 × 60 (FOT)',
  borrachaPiso: 'placas de borracha terracota (FOT)', paver: 'bloquete terracota (FOT)', concreto: 'concreto',
};

/**
 * @returns {{ grupo: THREE.Group, cobertura: object[], dentroDoLote: Function }}
 */
export function montarTerreno(dados, relevo, m) {
  const grupo = new THREE.Group(); grupo.name = 'terreno';
  const cobertura = [];
  const lote = dados.lote.poligono;
  m.entorno ??= new THREE.MeshStandardMaterial({ color: '#cfccc4', roughness: 1, envMap: m.calcada.envMap, name: 'entorno' });
  grupo.add(entorno(CENTRO, 300, relevo, m.entorno));
  cobertura.push({ zona: 'terreno', id: 'lote', nome: 'Poligonal do lote', status: 'confirmado', fonte: 'F01' },
    { zona: 'terreno', id: 'relevo', nome: `Relevo pelas ${dados.niveis.length} cotas de nível`, status: 'confirmado', fonte: 'F01', obs: 'interpolação suave entre as cotas; desníveis locais (meio-fio 15 cm, grama 3 cm abaixo do passeio, patamares +10 cm) estimados' },
    { zona: 'terreno', id: 'entorno', nome: 'Chão neutro do entorno (sem vizinhos)', status: 'sem_fonte', fonte: '—', obs: 'neutro de propósito; dissolve no fundo do tema' });
  if (dados.drone?.entorno?.corredor_leste) cobertura.push({ zona: 'terreno', id: 'corredor-leste', nome: 'Corredor viário a leste: pistas e canteiros além da Rua Almerinda; a avenida da frente termina nele',
    status: 'provisorio', fonte: 'DRN', obs: 'larguras medidas na ortofoto do ensaio de drone (sem projeto); antes a avenida seguia para leste e não havia o corredor' });

  const plano = planoDoChao(dados, relevo);
  const pecas = new Pecas('piso');
  // base sob tudo (frestas da digitalização sob os muros): 3 cm abaixo das vias
  pecas.add('asfalto', drapearGrade(lote, (x, z) => relevo(x, z) + DESNIVEL.base, 4));
  const grupos = new Map();
  for (const p of plano.pisos) {
    if (SEM_PISO.has(p.tipo) || !p.mat) continue;
    const perto = p.tipo === 'publica' && p.poli.some((q) => { const d = plano.frente.d(q); return d > 2.1 && d < 4.3; });
    const passo = /^acesso_/.test(p.id) || p.inclinada ? 0.5 : perto ? 1 : PASSO[p.tipo] ?? 2;
    pecas.add(p.mat, drapearGrade(p.poli, p.nivel, passo));
    const ch = `${p.classe}|${p.status}`;
    if (!grupos.has(ch)) grupos.set(ch, { classe: p.classe, status: p.status, ids: [], mat: p.mat, fontes: new Set(), area: 0 });
    const gr = grupos.get(ch); gr.ids.push(p.id); gr.area += p.area; gr.fontes.add(codigoFonte(p.fonte));
  }
  for (const gr of grupos.values()) {
    const fonteCurta = [...gr.fontes].sort().join(' + ');
    cobertura.push({
      zona: ZONA_CLASSE[gr.classe] ?? 'terreno', id: `piso-${gr.classe}${gr.status === 'confirmado' ? '' : '-' + gr.status}`,
      nome: `Pisos: ${gr.classe.replace(/_/g, ' ')} (${gr.ids.length} polígono${gr.ids.length > 1 ? 's' : ''}, ${gr.area.toFixed(0)} m²)`,
      status: gr.status, fonte: `${fonteCurta} (geometria) + FOT (acabamento)`, ids: gr.ids,
      obs: `geometria ${fonteCurta === 'F01' ? 'F01' : 'F01 (VAG: envoltória das vagas do app transformada para a F01)'}; acabamento ${ACABAMENTO[gr.mat] ?? gr.mat}${gr.status !== 'confirmado' ? '; classe provisória na digitalização' : ''}`,
    });
  }
  const sombras = new Sombras();
  bordas(plano, relevo, pecas, sombras);
  cobertura.push({ zona: 'circulação', id: 'meios-fios', nome: 'Meios-fios e blocos de borda (faces verticais)', status: 'provisorio', fonte: 'F01 (onde) + FOT (como)', obs: 'traçado pelas divisas entre classes da F01; altura 15–16 cm e cor cinza-grafite estimadas pelas fotos' },
    { zona: 'circulação', id: 'rampas-patamares', nome: 'Rampas e patamares das entradas das torres', status: 'confirmado', fonte: 'F01 (cotas 580,10 / 580,20 e inclinações)', obs: 'desnível de 10 cm entre passeio e patamar pelas cotas' },
    { zona: 'circulação', id: 'guias-rebaixadas', nome: 'Guias rebaixadas dos acessos de veículos (3,50 m)', status: 'confirmado', fonte: 'F01', obs: 'rebaixo de 3 cm e rampa na faixa de serviço estimados' });
  pintura(plano, relevo, pecas, cobertura);
  pecas.montar(grupo, m, { semSombra: ['asfalto', 'passeio', 'grama', 'casca', 'calcada', 'deck', 'borrachaPiso', 'paver', 'concreto', 'pintura', 'pinturaAmarela', 'faixaTatil', 'meioFio'] });
  for (const o of grupo.children) if (o.name.startsWith('piso-pintura') || o.name === 'piso-faixaTatil') o.receiveShadow = true;

  const ms = sombras.malha(m, 'piso-sombra-contato');
  if (ms) grupo.add(ms);
  grupo.add(ruas(dados, relevo, m));
  cobertura.push({ zona: 'circulação', id: 'passeio-publico', nome: 'Passeios públicos na frente do lote (faixas 0,70 / 1,50 / 1,20 gramada / 0,50 e meio-fio)', status: 'confirmado', fonte: 'F01', obs: 'acabamento FOT (concreto cinza, faixa de grama)' },
    { zona: 'circulação', id: 'ruas', nome: 'Leito das ruas e passeios além da F01', status: 'provisorio', fonte: 'FOT (aspecto: DJI_0569, 01/20230928_123115, 02/DJI_0660)', ids: ['ext_rua_av', 'ext_rua_ra'],
      obs: `avenida em pista dupla ${AVENIDA.pista} + ${AVENIDA.canteiro} + ${AVENIDA.pista} m e Rua Almerinda ${AVENIDA.ra} m: larguras sem fonte (a F01 só traz a borda do leito, faixas de 4 m provisórias); dissolvem no fundo. Resolveria: levantamento da via ou a prancha de arruamento` },
    { zona: 'terreno', id: 'limite_lazer', nome: 'Limite da área de lazer (linha tracejada da F01)', status: 'confirmado', fonte: 'F01', ids: ['limite_lazer'], obs: 'linha de referência, não é elemento físico: não modelada (as áreas dentro dela entram como pisos de lazer)' },
    { zona: 'terreno', id: 'linha_laranja', nome: 'Linha laranja da F01 (limite frontal de recuo, interpretado)', status: 'provisorio', fonte: 'F01', ids: ['linha_laranja'], obs: 'não é elemento físico: não modelada; interpretação da linha provisória na digitalização' });
  return { grupo, cobertura, dentroDoLote: (p) => dentro(p, lote), plano };
}
