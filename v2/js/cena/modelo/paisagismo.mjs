// Vegetação e iluminação externa SÓ onde as fotos de 2023 mostram (FOT), sempre provisórias na espécie, no porte e na
// posição exata: palmeiras-imperiais junto à piscina e no canteiro central da avenida, palmeiras jovens no gramado do
// lazer, árvores jovens na faixa de serviço da avenida, fileira de podocarpos com cordilines junto ao muro frontal,
// moreias nos canteiros de casca, bambus diante da central de GLP, arbustos ao pé do muro da Rua Almerinda, postes
// baixos pretos com globo nos passeios do lazer e postes galvanizados de braço duplo no canteiro central do
// estacionamento. A F01 não desenha árvores nem postes. Frondes, copas e arbustos usam folhagem procedural recortada
// por alfa (desenhada em canvas em texturas.mjs, nenhuma foto), em cartões com normais de volume.
import * as THREE from 'three';
import { juntar, malha } from './geo.mjs';
import { prng } from './texturas.mjs';
import { Pecas, lin, pintarGeo, cilindro, tubo, caixaEixo, juntarCor, drapearGrade } from './malhas.mjs';
import { planoDoChao, eixoFrente, DESNIVEL, AVENIDA } from './chao.mjs';

const CENTRO = [44.3, -55];

/** Tinge uma geometria inteira com uma cor (sRGB) multiplicada por `k`. */
const tingir = (g, hex, k = 1) => pintarGeo(g, lin(hex).map((v) => v * k));

/**
 * Fronde pinada: fita dobrada em V ao longo de uma curva arqueada, com UV (u de borda a borda, v da base à ponta) para a
 * textura recortada `fronde`. Começa em `o` com azimute `az`, ângulo inicial `sobe` (rad) e curvatura `curva` (rad/m).
 */
function fronde(o, az, sobe, L, larg, curva, rnd, { seg = 8, dobra = 0.45, cor = '#ffffff' } = {}) {
  const dx = Math.cos(az), dz = Math.sin(az), lado = [-dz, 0, dx], pts = [];
  let [x, y, z] = o, ang = sobe;
  pts.push([x, y, z]);
  for (let s = 1; s <= seg; s++) {
    ang -= curva * L / seg;
    const d = L / seg;
    x += dx * Math.cos(ang) * d; z += dz * Math.cos(ang) * d; y += Math.sin(ang) * d;
    pts.push([x, y, z]);
  }
  const pos = [], uv = [];
  for (let s = 0; s < seg; s++) {
    const t0 = s / seg, t1 = (s + 1) / seg, w0 = larg / 2 * Math.min(1, 0.25 + t0 * 3), w1 = larg / 2 * Math.min(1, 0.25 + t1 * 3);
    const A = pts[s], B = pts[s + 1];
    const borda = (P, w, sg) => [P[0] + lado[0] * w * sg, P[1] - dobra * w, P[2] + lado[2] * w * sg];
    const Ae = borda(A, w0, 1), Be = borda(B, w1, 1), Ad = borda(A, w0, -1), Bd = borda(B, w1, -1);
    pos.push(...Ad, ...A, ...B, ...Ad, ...B, ...Bd, ...A, ...Ae, ...Be, ...A, ...Be, ...B);
    uv.push(0, t0, 0.5, t0, 0.5, t1, 0, t0, 0.5, t1, 0, t1, 0.5, t0, 1, t0, 1, t1, 0.5, t0, 1, t1, 0.5, t1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  // normais um pouco para cima: a fronde fina não deve escurecer como uma parede quando o sol vem de lado
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) { const v = new THREE.Vector3(n.getX(i), Math.abs(n.getY(i)) + 0.6, n.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return tingir(g, cor, 0.85 + rnd() * 0.3);
}

/**
 * Palmeira (FOT: palmeiras-imperiais junto à piscina e no canteiro da avenida; palmeiras jovens no gramado): estipe
 * liso levemente bojudo, palmito verde e frondes pinadas arqueadas (as de baixo pendem).
 */
function palmeira(x, y, z, altura, rnd, { folhas = 15, comp = 3.6, estipe = 0.22, palmito = 1.6, larg = 1.5 } = {}) {
  const tronco = [], solido = [], frondes = [];
  const hT = altura - palmito;
  if (hT > 0.05) {
    const t = new THREE.CylinderGeometry(estipe * 0.82, estipe, hT, 10, 4);
    const p = t.attributes.position; // bojo suave no terço inferior (palmeira-imperial)
    for (let i = 0; i < p.count; i++) { const v = p.getY(i) / hT + 0.5, k = 1 + 0.16 * Math.sin(Math.PI * Math.min(1, v * 1.6)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
    t.translate(x, y + hT / 2, z); tronco.push(t.toNonIndexed());
  }
  const pm = new THREE.CylinderGeometry(estipe * 0.62, estipe * 0.84, palmito, 10, 1); pm.translate(x, y + hT + palmito / 2, z);
  solido.push(tingir(pm.toNonIndexed(), '#6f8a45'));
  const topo = [x, y + altura, z];
  for (let f = 0; f < folhas; f++) {
    const az = (f / folhas) * Math.PI * 2 * 2.618 + rnd() * 0.3; // espiral (ângulo de ouro): sem fileiras regulares
    const nivelF = f / folhas; // 0 = mais novas (em pé), 1 = mais velhas (pendentes)
    const sobe = 1.2 - 1.5 * nivelF + (rnd() - 0.5) * 0.25, L = comp * (0.85 + rnd() * 0.25);
    frondes.push(fronde([topo[0], topo[1] - 0.15 * nivelF, topo[2]], az, sobe, L, larg * (0.85 + rnd() * 0.2), (0.32 + 0.25 * nivelF) * Math.max(1, 3.6 / comp) ** 0.8, rnd,
      { cor: rnd() < 0.15 ? '#e6e2b0' : '#ffffff' }));
  }
  return { tronco, solido, frondes };
}

/**
 * Palmeira-leque (FOT IMG_6712, junto ao bicicletário): estipe fibroso, coroa de folhas em leque sobre pecíolos e a
 * "saia" de folhas secas pendentes logo abaixo da coroa.
 */
function palmeiraLeque(x, y, z, altura, rnd, { folhas = 16, estipe = 0.2 } = {}) {
  const tronco = [], solido = [], leques = [];
  const t = new THREE.CylinderGeometry(estipe * 0.85, estipe * 1.1, altura, 9, 1); t.translate(x, y + altura / 2, z); tronco.push(t.toNonIndexed());
  const topo = [x, y + altura, z];
  const leque = (az, el, lp, cor, k) => {
    const d = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    const base = new THREE.Vector3(...topo).addScaledVector(d, lp);
    if (lp > 0.05) solido.push(tingir(tubo(topo, base.toArray(), 0.02, 4), '#7d8450'));
    const dir = d.clone().lerp(new THREE.Vector3(0, 1, 0), el > 0 ? 0.3 : 0).normalize();
    // lâmina girada ~55° em torno do pecíolo: o leque fica de pé visto de lado, e não como guarda-chuva
    const l0 = new THREE.Vector3(-Math.sin(az), 0, Math.cos(az)), lado = l0.clone().multiplyScalar(0.57).addScaledVector(new THREE.Vector3().crossVectors(dir, l0), 0.82).normalize();
    const L = 1.25 * k, W = 0.65 * k;
    const P = (s, t2) => base.clone().addScaledVector(lado, s * W).addScaledVector(dir, t2 * L);
    const q = [P(-1, -0.08), P(1, -0.08), P(1, 0.92), P(-1, 0.92)];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...q[0].toArray(), ...q[1].toArray(), ...q[2].toArray(), ...q[0].toArray(), ...q[2].toArray(), ...q[3].toArray()], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(6).fill(0).flatMap(() => d.clone().add(new THREE.Vector3(0, 0.8, 0)).normalize().toArray()), 3));
    leques.push(tingir(g, cor, 0.85 + rnd() * 0.3));
  };
  for (let f = 0; f < folhas; f++) leque(f * 2.4 + rnd() * 0.3, 1.25 - 1.45 * (f / folhas) + (rnd() - 0.5) * 0.2, 0.9 + rnd() * 0.5, '#ffffff', 0.9 + rnd() * 0.25);
  for (let f = 0; f < 8; f++) leque(f * 0.785 + rnd() * 0.3, -1.35, 0.05, '#a07a4c', 0.85); // saia seca
  return { tronco, solido, leques };
}

/** Cartões de folhagem (textura recortada) espalhados num elipsoide, com normais "esféricas" para sombrear como volume. */
function cartoes(c, rx, ry, n, tam, rnd, cor = '#ffffff') {
  const out = [];
  for (let i = 0; i < n; i++) {
    const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = 0.62 + 0.38 * Math.cbrt(rnd()), s = Math.sqrt(1 - u * u);
    const p = new THREE.Vector3(c[0] + Math.cos(a) * s * rx * r, c[1] + u * ry * r, c[2] + Math.sin(a) * s * rx * r);
    const l = tam * (0.8 + rnd() * 0.4), g = new THREE.PlaneGeometry(l, l);
    // cartão voltado para fora (como escama de folhagem na superfície da copa), com giro e inclinação aleatórios: de
    // perfil um cartão vira um traço; voltado para fora, ele lê como um tufo de folhas
    const radial = new THREE.Vector3(p.x - c[0], (p.y - c[1]) * (rx / ry), p.z - c[2]).normalize();
    radial.add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.9)).normalize();
    g.rotateZ(rnd() * Math.PI * 2);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), radial));
    g.translate(p.x, p.y, p.z);
    const q = g.toNonIndexed(), pp = q.attributes.position, nn = q.attributes.normal;
    for (let k = 0; k < pp.count; k++) {
      const v = new THREE.Vector3(pp.getX(k) - c[0], (pp.getY(k) - c[1]) * 0.7 + ry * 0.35, pp.getZ(k) - c[2]).normalize();
      nn.setXYZ(k, v.x, v.y, v.z);
    }
    out.push(tingir(q, cor, 0.8 + rnd() * 0.4));
  }
  return out;
}

/** Árvore jovem (FOT: faixa de grama da calçada): tronco fino com tutores, poucos galhos e copa rala de cartões. */
function arvoreJovem(x, y, z, h, rnd) {
  const lenho = [], folhas = [];
  const t = new THREE.CylinderGeometry(0.03, 0.045, h - 0.7, 6, 1); t.translate(x, y + (h - 0.7) / 2, z); lenho.push(t.toNonIndexed());
  lenho.push(tubo([x - 0.12, y, z], [x - 0.12, y + 1.3, z], 0.018, 5), tubo([x + 0.12, y, z], [x + 0.12, y + 1.3, z], 0.018, 5), tubo([x - 0.14, y + 1.1, z], [x + 0.14, y + 1.1, z], 0.012, 4));
  const yc = y + h - 0.85, r = 0.75 + rnd() * 0.25;
  for (let k = 0; k < 4; k++) {
    const a = rnd() * Math.PI * 2;
    lenho.push(tubo([x, yc - 0.5, z], [x + Math.cos(a) * r * 0.7, yc + 0.2 + rnd() * 0.4, z + Math.sin(a) * r * 0.7], 0.014, 4));
  }
  folhas.push(...cartoes([x, yc + 0.15, z], r, 0.7, 13, 0.75, rnd));
  return { lenho, folhas };
}

/** Arbusto: miolo escuro e cartões de folhas finas por fora (podocarpo em coluna; arbustos baixos). */
function arbusto(x, y, z, h, r, rnd, { cartoesN = 7, tam = 0.45, cor = '#4c6a32' } = {}) {
  // miolo menor que a copa (os cartões fazem a silhueta) e com normais de elipsoide (sem facetas)
  const miolo = new THREE.IcosahedronGeometry(1, 1), p = miolo.attributes.position, nn = miolo.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)).normalize(); nn.setXYZ(i, v.x, v.y, v.z);
    const k = 0.9 + 0.2 * Math.sin(v.x * 7 + v.y * 5 + v.z * 3 + x);
    p.setXYZ(i, v.x * r * 0.62 * k, v.y * h * 0.4 * k, v.z * r * 0.62 * k);
  }
  miolo.translate(x, y + h / 2, z);
  return { miolo: tingir(miolo, cor, 0.7), folhas: cartoes([x, y + h / 2, z], r, h * 0.45, cartoesN, tam, rnd) };
}

export function montarPaisagismo(dados, relevo, m) {
  const grupo = new THREE.Group(); grupo.name = 'paisagismo';
  const cobertura = [];
  const rnd = prng(77);
  const plano = planoDoChao(dados, relevo);
  const nv = (x, z) => plano.nivelEm(x, z);
  const estipes = [], lenhos = [];
  const pecas = new Pecas('paisagismo');
  if (!m.folhaPalmeira) { m.folhaPalmeira = Object.assign(m.folha.clone(), { side: THREE.DoubleSide, name: 'folhaPalmeira' }); m.folhaPalmeira.color.set('#ffffff'); }
  m.estipe ??= new THREE.MeshStandardMaterial({ color: '#a39d92', roughness: 0.85, envMap: m.folha.envMap, name: 'estipe' });
  if (!m.miolo) { m.miolo = m.folha.clone(); m.miolo.color.set('#ffffff'); m.miolo.roughness = 1; m.miolo.name = 'miolo'; }
  const addPalmeira = (x, z, h, opc) => {
    const p = palmeira(x, nv(x, z) - 0.05, z, h, rnd, opc);
    estipes.push(...p.tronco);
    pecas.add('miolo', ...p.solido);
    pecas.add('fronde', ...p.frondes);
  };

  // palmeiras-imperiais entre o gradil da piscina e o muro da Rua Almerinda (FOT 04/20230928_112538: duas, altas,
  // a primeira junto à faixa amadeirada e a segunda na metade da piscina adulta)
  addPalmeira(86.85, -84.8, 14 + rnd(), { folhas: 16, comp: 3.8, estipe: 0.25, palmito: 1.8 });
  addPalmeira(86.85, -78.6, 13 + rnd(), { folhas: 16, comp: 3.8, estipe: 0.25, palmito: 1.8 });
  // palmeiras jovens no gramado do lazer (FOT 112538: duas ladeando o playground e duas no gramado junto ao salão)
  for (const [x, z] of [[71.6, -67.4], [78.3, -67.2], [69.2, -71.0], [69.0, -86.5]]) {
    addPalmeira(x, z, 1.1 + rnd() * 0.5, { folhas: 11, comp: 1.8 + rnd() * 0.4, estipe: 0.07, palmito: 0.5, larg: 0.6 });
  }
  // palmeiras-leque no jardim entre o bicicletário e o muro frontal (FOT IMG_6712: duas, de estipe alto, com saia seca)
  for (const [x, z, h] of [[18.0, -111.0, 7.2], [21.6, -110.7, 8.4]]) {
    const p = palmeiraLeque(x, nv(x, z) - 0.05, z, h, rnd);
    estipes.push(...p.tronco); pecas.add('miolo', ...p.solido); pecas.add('leque', ...p.leques);
  }
  cobertura.push({ zona: 'paisagismo', id: 'palmeiras-leque', nome: 'Palmeiras-leque no jardim junto ao bicicletário (2)', status: 'provisorio', fonte: 'FOT (01/IMG_6712)', obs: 'posição no jardim da F01 (verde_06) e altura estimadas pela foto; espécie identificada visualmente' });
  cobertura.push({ zona: 'paisagismo', id: 'palmeiras-lazer', nome: 'Palmeiras-imperiais junto à piscina (2) e palmeiras jovens no gramado do lazer (4)', status: 'provisorio', fonte: 'FOT (04/20230928_112538, 03/20230929-150519)', obs: 'posições e alturas estimadas pelas fotos; espécie identificada visualmente; a F01 não desenha vegetação' });

  // palmeiras-imperiais no canteiro central da avenida (FOT DJI_0569): visíveis a partir de ~15 m à esquerda da entrada
  // (quem olha da avenida), rumo à divisa esquerda e além; diante da entrada e rumo à Rua Almerinda as fotos não mostram
  // palmeiras no canteiro — fica sem nenhuma ali
  const [A, B] = dados.lote.poligono, F = eixoFrente(A, B), dMed = AVENIDA.dPista + AVENIDA.pista + AVENIDA.canteiro / 2;
  for (let s = -64; s <= 30; s += 10.5) {
    const [x, z] = F.p(s + (rnd() - 0.5) * 1.2, dMed);
    if (Math.hypot(x - CENTRO[0], z - CENTRO[1]) > 125) continue;
    addPalmeira(x, z, 12 + rnd() * 3, { folhas: 15, comp: 3.6, estipe: 0.24, palmito: 1.7 });
  }
  cobertura.push({ zona: 'paisagismo', id: 'palmeiras-avenida', nome: 'Palmeiras-imperiais no canteiro central da avenida (trecho à esquerda da entrada)', status: 'provisorio', fonte: 'FOT (DJI_0569; 01/20230928_123115)', obs: 'trecho com palmeiras pela DJI_0569; espaçamento ~10 m, altura 12–15 m e largura do canteiro (3,00) sem fonte; fora do lote' });

  // árvores jovens na faixa de serviço gramada da avenida (FOT DJI_0569: tronco fino com tutor, copa rala), fora dos rebaixos
  for (let s = 4; s < 92; s += 8.5) {
    if (plano.rebaixos.some(([s0, s1]) => s > s0 - 2.5 && s < s1 + 2.5)) continue;
    const [x, z] = F.p(s, 2.8), p = plano.achar(x, z);
    if (!p || p.classe !== 'faixa_servico') continue;
    const a = arvoreJovem(x, nv(x, z), z, 3.6 + rnd() * 1.0, rnd);
    lenhos.push(...a.lenho); pecas.add('ramo', ...a.folhas);
  }
  cobertura.push({ zona: 'paisagismo', id: 'arvores-calcada', nome: 'Árvores jovens com tutores na faixa de serviço da avenida', status: 'provisorio', fonte: 'FOT (DJI_0569)', obs: 'espaçamento ~8,5 m e porte (3,6–4,6 m) estimados; espécie não identificada; faixa de serviço da F01' });

  // podocarpos em fileira e cordilines junto à face externa do muro frontal (FOT: canteiro do muro frontal)
  const cordilines = [];
  const muroFrontal = (dados.implantacao?.elementos ?? []).filter((e) => e.classe === 'muro_frontal' && e.id !== 'muro_frontal_glp' && e.id !== 'muro_chanfro');
  let nPodo = 0;
  for (const e of muroFrontal) {
    for (let i = 0; i < e.linha.length - 1; i++) {
      const a = e.linha[i], b = e.linha[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 3) continue;
      const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      for (let s = 0.6; s < L - 0.4; s += 0.85) {
        for (const lado of [-1, 1]) {
          const o = 0.55 * lado, x = a[0] + u[0] * s - u[1] * o, z = a[1] + u[1] * s + u[0] * o, p = plano.achar(x, z);
          if (!p || !['verde_00', 'verde_03'].includes(p.id)) continue; // só nos jardins do lado de fora (F01)
          const y = nv(x, z), h = 1.3 + rnd() * 0.4;
          const ar = arbusto(x, y, z, h, 0.3, rnd, { cartoesN: 26, tam: 0.34, cor: '#22351b' });
          pecas.add('miolo', ar.miolo); pecas.add('ramoFino', ...ar.folhas); nPodo++;
          if (rnd() < 0.5) { const xc = x - u[1] * o * 0.9, zc = z + u[0] * o * 0.9; cordilines.push(...touceira(xc, nv(xc, zc), zc, 0.7, rnd, 7)); }
        }
      }
    }
  }
  cobertura.push({ zona: 'paisagismo', id: 'sebe-muro-frontal', nome: `Fileira de podocarpos (${nPodo}) e cordilines junto ao muro frontal (lado de fora)`, status: 'provisorio', fonte: 'FOT (01/01.jpg, DJI_0568, DJI_0569)', obs: 'espaçamento e porte estimados; jardins da F01 (verde_00, verde_03)' });

  // arbustos ao pé da face externa do muro da Rua Almerinda (FOT DJI_0660)
  for (let z = -92; z < -1; z += 1.1 + rnd() * 0.8) {
    const x = 88.95, y = nv(x, z), r = 0.3 + rnd() * 0.15;
    const ar = arbusto(x + (rnd() - 0.5) * 0.15, y - 0.05, z, r * 1.7, r * 1.2, rnd, { cartoesN: 4, tam: 0.5, cor: '#4c6a32' });
    pecas.add('miolo', ar.miolo); pecas.add('ramo', ...ar.folhas);
  }
  cobertura.push({ zona: 'paisagismo', id: 'arbustos-muro-ra', nome: 'Arbustos ao pé do muro da Rua Almerinda (face externa)', status: 'provisorio', fonte: 'FOT (DJI_0660; 01/20230928_123115)', obs: 'extensão e porte estimados' });

  // moreias nos canteiros de casca de pinus (FOT)
  const moreias = [];
  for (const p of plano.pisos.filter((q) => q.tipo === 'canteiro')) {
    const xs = p.poli.map((q) => q[0]), zs = p.poli.map((q) => q[1]);
    for (let x = Math.min(...xs) + 0.3; x < Math.max(...xs) - 0.2; x += 0.55) for (let z = Math.min(...zs) + 0.3; z < Math.max(...zs) - 0.2; z += 0.55) {
      if (plano.achar(x, z) !== p) continue;
      moreias.push(...touceira(x + (rnd() - 0.5) * 0.15, p.nivel(x, z), z + (rnd() - 0.5) * 0.15, 0.55, rnd, 6));
    }
  }
  cobertura.push({ zona: 'paisagismo', id: 'moreias', nome: 'Moreias nos canteiros de casca de pinus', status: 'provisorio', fonte: 'FOT', obs: 'densidade estimada; canteiros da F01' });

  // bambus diante da central de GLP (FOT 02/20230928_112340)
  for (let s = 0.3; s < 8.2; s += 0.45) {
    const x = 77.25 + 0.97 * s, z = -96.3 + 0.24 * s + 1.0, y = nv(x, z), h = 2.6 + rnd() * 1.2;
    lenhos.push(tubo([x, y, z], [x + (rnd() - 0.5) * 0.3, y + h, z + (rnd() - 0.5) * 0.3], 0.015, 5));
    pecas.add('ramoFino', ...cartoes([x, y + h * 0.62, z], 0.35, h * 0.32, 3, 0.55, rnd, '#9cbc58'));
  }
  cobertura.push({ zona: 'paisagismo', id: 'bambus-glp', nome: 'Cortina de bambus diante da central de GLP', status: 'provisorio', fonte: 'FOT (02/20230928_112340)', obs: 'altura e densidade estimadas' });

  // postes baixos pretos com globo branco (FOT IMG_6712, aérea do apoio) nos passeios do lazer — posições estimadas
  const postes = [], globos = [];
  for (const [x, z] of [[66.6, -86.6], [66.6, -94.7], [72.6, -95.6], [72.2, -66.6], [68.2, -66.0], [57.8, -86.0], [15.2, -106.2], [25.9, -110.4]]) {
    const y = nv(x, z);
    postes.push(caixaEixo(x, y, z, 0.3, 0.06, 0.3, 0), cilindro(x, y, z, 0.04, 2.6, 8));
    const g = new THREE.SphereGeometry(0.18, 12, 8); g.translate(x, y + 2.75, z); globos.push(g.toNonIndexed());
  }
  cobertura.push({ zona: 'paisagismo', id: 'postes-globo', nome: 'Postes baixos pretos com globo nos passeios do lazer (6) e no bicicletário (2)', status: 'provisorio', fonte: 'FOT (IMG_6712; 03/20230929-150519)', obs: 'quantidade e posições estimadas' });

  // canteiro central do estacionamento (FOT 01/20230928_122704): faixa de grama com guias entre as duas fileiras do
  // bloco central e postes galvanizados de braço duplo. Ausente da F01 (vagas de 4,50 encostadas): provisório.
  const cc = { x: 43.04, z0: -98.2, z1: -63.0, l: 0.5 };
  const yC = (x, z) => relevo(x, z) + DESNIVEL.guia;
  for (let z = cc.z0; z < cc.z1 - 0.01; z += 4) {
    const z2 = Math.min(cc.z1, z + 4), zm = (z + z2) / 2, y0 = relevo(cc.x, zm) - 0.02;
    for (const s of [-1, 1]) pecas.add('guia', caixaEixo(cc.x + s * (cc.l / 2 + 0.06), y0, zm, 0.12, DESNIVEL.guia + 0.02, z2 - z, 0));
  }
  for (const z of [cc.z0 + 0.06, cc.z1 - 0.06]) pecas.add('guia', caixaEixo(cc.x, relevo(cc.x, z) - 0.02, z, cc.l, DESNIVEL.guia + 0.02, 0.12, 0));
  pecas.add('grama', drapearGrade([[cc.x - cc.l / 2, cc.z0 + 0.12], [cc.x + cc.l / 2, cc.z0 + 0.12], [cc.x + cc.l / 2, cc.z1 - 0.12], [cc.x - cc.l / 2, cc.z1 - 0.12]], (x, z) => yC(x, z) - 0.03, 2));
  for (const z of [-90.5, -80.5, -70.5]) {
    const y = yC(cc.x, z);
    pecas.add('galvanizado', cilindro(cc.x, y, z, 0.07, 8.0, 10, 0.05));
    for (const s of [-1, 1]) {
      pecas.add('galvanizado', tubo([cc.x, y + 7.6, z], [cc.x + s * 0.9, y + 8.15, z], 0.035), tubo([cc.x + s * 0.9, y + 8.15, z], [cc.x + s * 1.5, y + 8.1, z], 0.03));
      pecas.add('galvanizado', caixaEixo(cc.x + s * 1.75, y + 8.02, z, 0.55, 0.08, 0.22, 0));
    }
  }
  cobertura.push({ zona: 'paisagismo', id: 'canteiro-central', nome: 'Canteiro central do estacionamento com postes de braço duplo', status: 'provisorio', fonte: 'FOT (01/20230928_122704, DJI_0568)', obs: 'ausente da F01; largura 0,50 + guias e posição dos postes estimadas; as árvores jovens da foto de 2023 ficaram de fora porque hoje há cobertura sobre as vagas (SIN)' });

  const gl = juntar(lenhos);
  if (gl) grupo.add(malha(gl, m.tronco, 'vegetacao-troncos'));
  const ge = juntar(estipes);
  if (ge) grupo.add(malha(ge, m.estipe, 'vegetacao-estipes'));
  const gm = juntarCor([...moreias, ...cordilines]);
  if (gm) grupo.add(malha(gm, m.folhaPalmeira, 'vegetacao-touceiras', { sombra: false }));
  pecas.add('pretoFosco', ...postes);
  pecas.add('globo', ...globos);
  pecas.montar(grupo, m, { nomes: { leque: 'vegetacao-palmeiras-leque', fronde: 'vegetacao-palmeiras', ramo: 'vegetacao-copas', ramoFino: 'vegetacao-arbustos', miolo: 'vegetacao-miolos', pretoFosco: 'postes-baixos', globo: 'postes-globos', galvanizado: 'postes-galvanizados', guia: 'canteiro-central-guias', grama: 'canteiro-central-grama' } });
  return { grupo, cobertura };
}

/** Touceira de folhas finas (moreia, cordiline, bambu): fitas cruzadas com cor por vértice. */
function touceira(x, y, z, h, rnd, n = 6, cor = null) {
  const out = [];
  const base = cor ?? (rnd() < 0.5 ? '#5d7a35' : '#6c8a3c');
  const cv = lin(cor ?? base), cr = lin('#7a2a3e');
  const ehCordiline = !cor && n === 7;
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, inc = 0.25 + rnd() * 0.5, L = h * (0.7 + rnd() * 0.4), w = ehCordiline ? 0.06 : 0.025;
    const tx = Math.cos(a) * Math.sin(inc) * L, tz = Math.sin(a) * Math.sin(inc) * L, ty = Math.cos(inc) * L;
    const nx = -Math.sin(a) * w, nz = Math.cos(a) * w;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([x - nx, y, z - nz, x + nx, y, z + nz, x + tx, y + ty, z + tz], 3));
    g.computeVertexNormals();
    out.push(pintarGeo(g, ehCordiline ? cr : cv.map((v) => v * (0.8 + rnd() * 0.4))));
  }
  return out;
}

