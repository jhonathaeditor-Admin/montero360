// Peças metálicas do estúdio de Manutenções, em METROS e medidas de catálogo: porca e parafuso sextavados M16
// (chave 24 mm), arruela lisa, rosca métrica grossa (passo 2 mm) e chave combinada 24 mm. Geometria real para
// silhueta, chanfros e arestas que pegam luz; acabamento no material.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/** Raio do sextavado (distância do centro à face) numa direção `a` (rad), para chave `af`. */
function raioSextavado(a, af) {
  const setor = Math.PI / 3, local = ((a % setor) + setor) % setor - setor / 2; // ângulo a partir do meio da face
  return (af / 2) / Math.cos(local);
}

/**
 * Sólido de revolução com raio dependente do ângulo: para cada ângulo, um perfil fechado [(r, y), ...] (do furo de
 * cima, por fora, até o furo de baixo). Faces planas (normais por face): arestas e chanfros nítidos.
 */
function revolucao(perfilEm, n) {
  const pos = [];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    const p0 = perfilEm(a0), p1 = perfilEm(a1);
    for (let k = 0; k < p0.length - 1; k++) {
      const P = (p, a) => [p[0] * Math.cos(a), p[1], -p[0] * Math.sin(a)];
      const A = P(p0[k], a0), B = P(p0[k + 1], a0), C = P(p1[k + 1], a1), D = P(p1[k], a1);
      pos.push(...A, ...B, ...C, ...A, ...C, ...D);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Porca sextavada com chanfro de 30° nas duas faces (o arco típico em cada face lateral). y de 0 a `altura`. */
export function porca({ af = 0.024, altura = 0.013, furo = 0.0068, n = 96 } = {}) {
  const rc = af / 2 * 0.95, tg = Math.tan(Math.PI / 6); // círculo do chanfro e inclinação (30°)
  return revolucao((a) => {
    const rh = raioSextavado(a, af);
    const dy = Math.max(0, (rh - rc) * tg); // altura do chanfro nesta direção
    return [[furo, altura], [rc, altura], [rh, altura - dy], [rh, dy], [rc, 0], [furo, 0], [furo, altura]];
  }, n);
}

/** Cabeça de parafuso sextavada (chanfro só em cima), com face de apoio. y de 0 a `altura`. */
export function cabecaParafuso({ af = 0.024, altura = 0.010, n = 96 } = {}) {
  const rc = af / 2 * 0.95, tg = Math.tan(Math.PI / 6);
  return revolucao((a) => {
    const rh = raioSextavado(a, af), dy = Math.max(0, (rh - rc) * tg);
    return [[0, altura], [rc, altura], [rh, altura - dy], [rh, 0], [0, 0]];
  }, n);
}

/** Arruela lisa: anel com as bordas levemente quebradas. y de 0 a `esp`. */
export function arruela({ de = 0.030, di = 0.017, esp = 0.003, n = 96 } = {}) {
  const re = de / 2, ri = di / 2, q = 0.0003;
  const perfil = [[ri, esp - q], [ri + q, esp], [re - q, esp], [re, esp - q], [re, q], [re - q, 0], [ri + q, 0], [ri, q], [ri, esp - q]];
  return revolucao(() => perfil, n);
}

/**
 * Haste roscada (rosca métrica, perfil de 60°) de y0 a y1, com chanfro na ponta de cima. Superfície contínua em
 * hélice: a rosca é geometria (silhueta serrilhada e sombra própria), não textura.
 */
export function rosca({ d = 0.016, passo = 0.002, y0 = 0, y1 = 0.03, nA = 64, porPasso = 10 } = {}) {
  const rMaj = d / 2, rMin = rMaj - 0.6134 * passo * 0.9;
  const nY = Math.max(2, Math.round((y1 - y0) / passo * porPasso));
  const chanfro = passo * 0.9;
  const pos = [], idx = [];
  for (let j = 0; j <= nY; j++) {
    const y = y0 + (y1 - y0) * (j / nY);
    for (let i = 0; i < nA; i++) {
      const a = (i / nA) * Math.PI * 2;
      const f = ((y / passo - a / (Math.PI * 2)) % 1 + 1) % 1;            // fase da hélice
      const tri = Math.min(1, Math.max(0, 1.25 - 2.5 * Math.abs(f - 0.5)));   // dente com crista e raiz planas
      let r = rMin + (rMaj - rMin) * tri;
      r = Math.min(r, rMin * 0.94 + (y1 - y) / chanfro * (rMaj - rMin * 0.94)); // chanfro de 45° na ponta
      pos.push(r * Math.cos(a), y, -r * Math.sin(a));
    }
  }
  for (let j = 0; j < nY; j++) for (let i = 0; i < nA; i++) {
    const a = j * nA + i, b = j * nA + (i + 1) % nA, c = (j + 1) * nA + (i + 1) % nA, e = (j + 1) * nA + i;
    idx.push(a, b, c, a, c, e);
  }
  // tampa da ponta
  const centro = pos.length / 3; pos.push(0, y1, 0);
  for (let i = 0; i < nA; i++) idx.push(nY * nA + i, nY * nA + (i + 1) % nA, centro);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Chave combinada 24 mm (boca + estria de 12 pontos), plano da chave em XZ, espessura em Y (centrada em y = 0).
 * Eixo do cabo em +X: o centro da estria fica na origem; o centro da boca em x = `entre`. Espessura maior nas
 * cabeças e menor no meio do cabo (seção de chave forjada). Bordas arredondadas (chanfro em 3 passos).
 */
export function chaveCombinada({ af = 0.024, entre = 0.252, rEstria = 0.0205, rBoca = 0.0265, anguloBoca = 15, espCabeca = 0.0105, espCabo = 0.0068 } = {}) {
  const s = new THREE.Shape();
  const hw1 = 0.0098, hw2 = 0.0112; // meia largura do cabo junto à estria e junto à boca
  const ua = 0.055, ub = entre - 0.062; // início e fim do trecho reto do cabo
  const P = (a, r, cx = 0) => [cx + r * Math.cos(a), r * Math.sin(a)];
  const g2r = THREE.MathUtils.degToRad;
  // começa no ponto mais à esquerda da estria e segue no sentido anti-horário (por baixo)
  const aE = g2r(52); // onde o cabo nasce na estria (simétrico)
  s.moveTo(...P(Math.PI, rEstria));
  s.absarc(0, 0, rEstria, Math.PI, 2 * Math.PI - aE, false);
  const pE = P(-aE, rEstria);
  s.quadraticCurveTo(pE[0] + 0.016, -hw1 - 0.0004, ua, -hw1);
  // trecho reto subdividido (a espessura varia ao longo do cabo)
  const nRet = 16;
  for (let i = 1; i <= nRet; i++) { const u = ua + (ub - ua) * (i / nRet); s.lineTo(u, -(hw1 + (hw2 - hw1) * (i / nRet))); }
  // boca: círculo com o rasgo inclinado
  const aB = g2r(128);
  const pB = P(-aB, rBoca, entre);
  s.quadraticCurveTo(pB[0] - 0.013, -hw2 - 0.0006, pB[0], pB[1]);
  const fol = 0.00015, meia = af / 2 + fol, inc = g2r(anguloBoca);
  const d = [Math.cos(inc), Math.sin(inc)], nrm = [-Math.sin(inc), Math.cos(inc)];
  const delta = -0.0015; // fundo do rasgo um pouco antes do centro da boca
  const ponta = Math.sqrt(rBoca * rBoca - meia * meia);
  const aPontaInf = inc - Math.asin(meia / rBoca), aPontaSup = inc + Math.asin(meia / rBoca);
  s.absarc(entre, 0, rBoca, -aB, aPontaInf - 0.0001, false);
  const Cb = [entre + d[0] * delta, d[1] * delta];
  // mandíbula inferior (lado −n), do bico para dentro
  s.lineTo(Cb[0] - nrm[0] * meia + d[0] * (ponta - delta) * 0.999, Cb[1] - nrm[1] * meia + d[1] * (ponta - delta) * 0.999);
  s.lineTo(Cb[0] - nrm[0] * meia, Cb[1] - nrm[1] * meia);
  // fundo do rasgo (semicírculo, sentido horário passando pelo ponto mais fundo)
  const aN = Math.atan2(nrm[1], nrm[0]);
  s.absarc(Cb[0], Cb[1], meia, aN + Math.PI, aN, true);
  s.lineTo(Cb[0] + nrm[0] * meia + d[0] * (ponta - delta) * 0.999, Cb[1] + nrm[1] * meia + d[1] * (ponta - delta) * 0.999);
  s.absarc(entre, 0, rBoca, aPontaSup + 0.0001, aB, false);
  const pB2 = P(aB, rBoca, entre);
  s.quadraticCurveTo(pB2[0] - 0.013, hw2 + 0.0006, ub, hw2);
  for (let i = nRet - 1; i >= 0; i--) { const u = ua + (ub - ua) * (i / nRet); s.lineTo(u, hw1 + (hw2 - hw1) * (i / nRet)); }
  const pE2 = P(aE, rEstria);
  s.quadraticCurveTo(pE2[0] + 0.016, hw1 + 0.0004, pE2[0], pE2[1]);
  s.absarc(0, 0, rEstria, aE, Math.PI, false);

  // estria de 12 pontos (dois sextavados girados 30°), com folga
  const furo = new THREE.Path();
  const ri = (af / 2) / Math.cos(Math.PI / 12) * 1.012, re = (af / 2) / Math.cos(Math.PI / 6) * 1.03;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2, r = k % 2 === 0 ? re : ri;
    if (k === 0) furo.moveTo(r * Math.cos(a), r * Math.sin(a)); else furo.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  furo.closePath();
  s.holes.push(furo);

  const bisel = 0.0011;
  const g = new THREE.ExtrudeGeometry(s, { depth: espCabeca - 2 * bisel, bevelEnabled: true, bevelThickness: bisel, bevelSize: bisel * 0.9, bevelSegments: 3, curveSegments: 40 });
  g.translate(0, 0, -(espCabeca - 2 * bisel) / 2);
  // afina o cabo: espessura cai das cabeças para o meio (suave)
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const k = Math.min(1, Math.max(0, Math.min((x - 0.035) / 0.045, (entre - 0.04 - x) / 0.05)));
    const sk = k * k * (3 - 2 * k);
    const fator = 1 - (1 - espCabo / espCabeca) * sk;
    p.setZ(i, p.getZ(i) * fator);
  }
  g.rotateX(-Math.PI / 2); // plano da chave em XZ, espessura em Y
  // normais suaves (o bisel em 3 passos arredonda as quinas; o cromado não mostra facetas)
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  const m = mergeVertices(g, 1e-7);
  m.computeVertexNormals();
  return m;
}
