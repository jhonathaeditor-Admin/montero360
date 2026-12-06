// Edificações de uso comum pelas posições da implantação detalhada (F01) e pelas dimensões e alturas escritas nas
// pranchas F07/F08: salão de festas com área gourmet, apoios, central de telecom, abrigo de lixo e nicho dos
// contêineres, central de GLP, caixa d'água aflorada, casa de bombas, gerador, bicicletário e o reservatório de reúso
// enterrado (só os alçapões aparecem). Acabamento das fotos de 2023 (FOT): reboco projetado bege com barra marrom de
// ~1 m, platibanda com rufo branco e telha de fibrocimento creme escondida atrás dela.
// Muros, portões, pórtico e guarita: acessos.mjs. Piscinas, deck, gradis e playground: lazer.mjs.
import * as THREE from 'three';
import { caixa, segmento } from './geo.mjs';
import { Pecas, Sombras, lin, prisma, pintarGeo, limpar, caixaEixo, cilindro, tubo, drapearGrade, areaPoli, facetado, duasAguas } from './malhas.mjs';
import { planoDoChao } from './chao.mjs';
import { rufo } from './acessos.mjs';
import { cascaComVaos } from './salas.mjs';

const COR = { // FOT (achados/fotos-areas-cores.json), albedo aproximado
  bege: '#bcb3a2', barra: '#76665a', // salão #B8B2A9 / #94826E; lixeira #BAB29F / #7A6A58; telecom #A9A190 / #816E57
  pastilha: '#5a4031', // parede de pastilha marrom da área gourmet (FOT)
};
/** Cores (lineares) da barra e do reboco das fachadas dos prédios de apoio: as espaletas das salas usam as mesmas. */
export const coresFachada = () => ({ barra: lin(COR.barra), bege: lin(COR.bege) });
const BARRA = 0.95; // barra marrom de ~1 m (FOT, estimativa visual)

/** Recuo de um polígono simples (convexo ou ortogonal) para dentro, `d` m. */
export function recuar(poli, d) {
  const p = limpar(poli), n = p.length, sg = areaPoli(p) > 0 ? 1 : -1, r = [];
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
    const n1 = norm([-(b[1] - a[1]) * sg, (b[0] - a[0]) * sg]), n2 = norm([-(c[1] - b[1]) * sg, (c[0] - b[0]) * sg]); // para dentro
    const bis = norm([n1[0] + n2[0], n1[1] + n2[1]]), cos = bis[0] * n1[0] + bis[1] * n1[1];
    r.push([b[0] + bis[0] * d / Math.max(0.3, cos), b[1] + bis[1] * d / Math.max(0.3, cos)]);
  }
  return r;
}
const norm = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };

/**
 * Volume com barra, paredes, platibanda (anel com faces interna e externa), rufo branco e telhado escondido.
 * @param {object} o  { poli, y0, h (altura total), plat (altura da platibanda; 0 = sem), telhado: { tipo: 'fibro'|'laje', i, aguas, eixo: 'x'|'z' } }
 */
function volume(pecas, o) {
  const { poli, y0, h, plat = 0.6, telhado = { tipo: 'laje' } } = o;
  const bege = lin(o.bege ?? COR.bege), barra = lin(COR.barra);
  const yp = y0 + h - plat;
  if (o.salas?.length) {
    // prédio com sala de interior (salas.mjs): faces externas com os vãos reais da porta e da janela
    pecas.add('rebocoPerto', cascaComVaos({ poli, y0, yp, barra: BARRA, cores: { barra, bege }, salas: o.salas, nivelFora: o.nivelFora }));
  } else {
    pecas.add('reboco', pintarGeo(prisma(poli, y0 - 0.2, y0 + BARRA, { topo: false }), barra));
    pecas.add('reboco', pintarGeo(prisma(poli, y0 + BARRA, yp, { topo: false }), bege));
  }
  const dentro = recuar(poli, 0.15);
  pecas.add('reboco', pintarGeo(prisma(poli, yp, y0 + h, { furos: [dentro], topo: true }), bege));
  pecas.add('pinturaBranca', ...rufo(poli, y0 + h));
  // telhado: fibrocimento em 1 ou 2 águas entre a base da platibanda e 10 cm abaixo do topo; ou laje
  if (telhado.tipo === 'laje') {
    pecas.add('concreto', drapearGrade(dentro, () => yp + 0.08, 4));
  } else {
    const xs = dentro.map((p) => p[0]), zs = dentro.map((p) => p[1]);
    const ex = telhado.eixo === 'z'; // cumeeira ao longo de z: as águas caem para os lados em x
    const [a0, a1] = ex ? [Math.min(...xs), Math.max(...xs)] : [Math.min(...zs), Math.max(...zs)];
    const meio = (a0 + a1) / 2, larg = a1 - a0, i = telhado.i ?? 0.15;
    const topo = y0 + h - 0.1, base = Math.max(yp + 0.05, topo - i * (telhado.aguas === 1 ? larg : larg / 2));
    const y = (x, z) => {
      const t = ex ? x : z;
      if (telhado.aguas === 1) return base + (topo - base) * (t - a0) / larg;
      return topo - (topo - base) * Math.abs(t - meio) / (larg / 2);
    };
    pecas.add('fibrocimentoClaro', ...(telhado.aguas === 1 ? [facetado(drapearGrade(dentro, y, 1))] : duasAguas(dentro, ex ? 'z' : 'x', meio, y)));
    pecas.add('reboco', pintarGeo(prisma(dentro, yp - 0.05, base - 0.02, { topo: true }), bege)); // fundo da caixa da platibanda
  }
}

/** Caixa orientada com centro em p = [x, z] e base em y. */
const cx = (p, y, l, h, e, ang) => caixaEixo(p[0], y, p[1], l, h, e, ang);

/**
 * Porta ou janela rente à face a–b (a `s` m de a), largura l, altura h, base em y; sai 3 cm da parede para o lado de
 * fora do polígono. Moldura (alumínio ou granito) e soleira/peitoril de granito opcionais.
 */
function vao(pecas, mat, a, b, s, l, y, h, poli, { moldura = 'aluminio', soleira = false } = {}) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  const c = [a[0] + u[0] * (s + l / 2), a[1] + u[1] * (s + l / 2)];
  const pc = limpar(poli).reduce((acc, p, _, arr) => [acc[0] + p[0] / arr.length, acc[1] + p[1] / arr.length], [0, 0]);
  let n = [-u[1], u[0]];
  if ((c[0] - pc[0]) * n[0] + (c[1] - pc[1]) * n[1] < 0) n = [-n[0], -n[1]]; // para fora
  const ang = Math.atan2(u[1], u[0]), q = (o) => [c[0] + n[0] * o, c[1] + n[1] * o];
  pecas.add(mat, cx(q(0.015), y, l, h, 0.03, ang));
  if (moldura) {
    pecas.add(moldura, cx(q(0.03), y + h - 0.02, l + 0.1, 0.05, 0.03, ang));
    for (const t of [-1, 1]) pecas.add(moldura, cx([q(0.03)[0] + u[0] * t * (l / 2 + 0.025), q(0.03)[1] + u[1] * t * (l / 2 + 0.025)], y, 0.05, h + 0.03, 0.03, ang));
  }
  if (soleira) pecas.add('granito', cx(q(0.06), y - 0.04, l + 0.12, 0.04, 0.14, ang));
}

export function montarComuns(dados, relevo, m) {
  const grupo = new THREE.Group(); grupo.name = 'comuns';
  const cobertura = [];
  const plano = planoDoChao(dados, relevo);
  const pecas = new Pecas('comuns');
  const E = (id) => plano.elemento(id);
  const yDe = (p) => p.nivel(...p.c);
  const sombras = new Sombras(), nv = (x, z) => plano.nivelEm(x, z);
  // salas com interior (Administração nos Apoios, base da zeladora na Telecom): vãos reais na casca (salas.mjs)
  const FORA = { '-Z': [0, -1], '+Z': [0, 1], '-X': [-1, 0], '+X': [1, 0] };
  const nivelFora = (p) => { const f = FORA[p.face]; return plano.nivelEm((p.a[0] + p.b[0]) / 2 + f[0] * 0.35, (p.a[1] + p.b[1]) / 2 + f[1] * 0.35); };
  const salasDe = (id) => Object.values(dados.salas ?? {}).filter((d) => d.predio === id);
  for (const id of ['edif_salao', 'edif_apoios', 'edif_telecom', 'edif_lixo', 'edif_glp', 'edif_caixa', 'edif_bombas', 'edif_gerador']) {
    const e = E(id); if (e) sombras.contorno(e.poli, nv, { largura: 0.38, alfa: 0.38 });
  }

  // Salão de festas (F07): parte fechada 9,60 × 7,00 e área gourmet 8,28 × 8,50 (2 I.S. PNE); 3,50 = 2,70 + 0,80;
  // fibrocimento i = 15 % em 2 águas (F07; a foto aérea sugere 1 água — registrado como divergência)
  const sal = E('edif_salao');
  if (sal) {
    const y0 = yDe(sal), [x0, x1, x2] = [58.52, 65.51, 67.02], [zS, zI, zG, zN] = [-83.51, -73.9, -71.2, -65.62];
    const fechado = [[x0, zS], [x1, zS], [x1, zI], [x2, zI], [x2, zG], [x0, zG]];
    pecas.add('reboco', pintarGeo(prisma(fechado, y0 - 0.2, y0 + BARRA, { topo: false }), lin(COR.barra)));
    pecas.add('reboco', pintarGeo(prisma(fechado, y0 + BARRA, y0 + 2.7, { topo: false }), lin(COR.bege)));
    // varanda gourmet aberta para o lazer (norte e leste), parede da churrasqueira em pastilha marrom (FOT)
    pecas.add('reboco', pintarGeo(segmento([x0 + 0.08, zG], [x0 + 0.08, zN], 0.16, y0 - 0.2, 2.9), lin(COR.bege)));
    pecas.add('reboco', pintarGeo(segmento([x0 + 0.17, zG - 0.2], [x0 + 0.17, zN + 0.3], 0.02, y0, 2.6), lin(COR.pastilha)));
    for (const [x, z] of [[x2 - 0.18, zN + 0.18], [x2 - 0.18, (zN + zG) / 2]]) pecas.add('reboco', pintarGeo(caixa(x, y0 - 0.2, z, 0.3, 2.9, 0.3), lin(COR.bege)));
    pecas.add('pinturaBranca', caixa((x0 + x2) / 2, y0 + 2.62, (zG + zN) / 2, x2 - x0 - 0.1, 0.08, zN - zG - 0.1)); // forro da varanda
    pecas.add('granito', caixa(x0 + 0.5, y0, (zN + zG) / 2 - 0.5, 0.6, 0.9, 3.2)); // bancada (FOT: granito preto)
    const contorno = limpar(sal.poli);
    const dentro = recuar(contorno, 0.15);
    pecas.add('reboco', pintarGeo(prisma(contorno, y0 + 2.7, y0 + 3.5, { furos: [dentro], topo: true }), lin(COR.bege)));
    pecas.add('pinturaBranca', ...rufo(contorno, y0 + 3.5));
    const xs = dentro.map((p) => p[0]), meio = (Math.min(...xs) + Math.max(...xs)) / 2, larg = Math.max(...xs) - Math.min(...xs);
    pecas.add('fibrocimentoClaro', ...duasAguas(dentro, 'z', meio, (x) => y0 + 3.4 - 0.15 * Math.abs(x - meio)));
    pecas.add('reboco', pintarGeo(prisma(dentro, y0 + 2.68, y0 + 3.4 - 0.15 * larg / 2 - 0.02, { topo: true }), lin(COR.bege)));
    pecas.add('galvanizado', caixa(x0 + 0.7, y0 + 3.2, (zN + zG) / 2 - 1.2, 0.45, 0.9, 0.45)); // chaminé (F07 / FOT)
    // janela de correr e porta dupla de vidro com moldura de granito na face leste (FOT; posições estimadas)
    vao(pecas, 'vidro', [x1, zI], [x1, zS], 3.0, 2.0, y0 + 1.0, 1.2, fechado, { soleira: true });
    vao(pecas, 'vidro', [x1, zI], [x1, zS], 7.4, 1.6, y0 + 0.02, 2.1, fechado, { moldura: 'granito' });
    vao(pecas, 'veneziana', [x2, zG], [x0, zG], 1.4, 0.8, y0 + 0.02, 2.1, fechado); // I.S. (posição estimada)
    vao(pecas, 'veneziana', [x2, zG], [x0, zG], 4.2, 0.8, y0 + 0.02, 2.1, fechado);
    cobertura.push({ zona: 'lazer', id: 'salao', ids: ['edif_salao'], nome: 'Salão de festas com área gourmet (3,50 = 2,70 + 0,80)', status: 'confirmado', fonte: 'F01 (planta) + F07 (alturas e cobertura)', obs: 'telhado F07 (2 águas, 15 %) × foto aérea (1 água): divergente; portas, janela, chaminé e bancada com posição estimada pelas fotos' });
  }

  // Apoios (F08): 7,36 × 6,69; 3,60 = 2,60 + platibanda 1,00; fibrocimento 12 % (planta) × 17 % (corte)
  const ap = E('edif_apoios');
  if (ap) {
    const y0 = yDe(ap);
    volume(pecas, { poli: ap.poli, y0, h: 3.6, plat: 1.0, telhado: { tipo: 'fibro', i: 0.12, aguas: 1, eixo: 'z' }, salas: salasDe('edif_apoios'), nivelFora });
    const [N0, N1, S0, S1] = [[58.48, -87.36], [65.84, -87.36], [65.84, -94.05], [58.48, -94.05]];
    for (const s of [1.0, 4.6]) vao(pecas, 'veneziana', N0, N1, s, 0.8, y0 + 0.02, 2.1, ap.poli);
    for (const s of [0.8, 3.6]) vao(pecas, 'veneziana', N1, S0, s, 0.8, y0 + 0.02, 2.1, ap.poli);
    vao(pecas, 'vidro', N1, S0, 2.0, 0.6, y0 + 1.6, 0.6, ap.poli);
    vao(pecas, 'vidro', N1, S0, 5.0, 0.6, y0 + 1.6, 0.6, ap.poli);
    vao(pecas, 'veneziana', S1, N0, 2.5, 0.8, y0 + 0.02, 2.1, ap.poli);
    // face −Z (corredor): só a porta P09 e a janela JA02 da Administração, com vãos reais (salas.mjs)
    if (!salasDe('edif_apoios').length) vao(pecas, 'veneziana', S0, S1, 3.0, 1.2, y0 + 0.02, 2.1, ap.poli);
    cobertura.push({ zona: 'lazer', id: 'apoios', ids: ['edif_apoios'], nome: 'Apoios (refeitório, administração, vestiários, DML)', status: 'confirmado', fonte: 'F01 (planta) + F08 (3,60 = 2,60 + 1,00)', obs: 'inclinação do telhado divergente na F08 (12 % × 17 %): usado 12 %; portas venezianas (FOT, ~8) e janelas com posição estimada' });
  }

  // Central de telecom (F07): 3,80 × 2,40; 3,50 = 2,50 + 1,00; fibrocimento 12 %; porta 0,80 × 2,10 e janela 0,97 × 0,77
  const tel = E('edif_telecom');
  if (tel) {
    const y0 = yDe(tel);
    volume(pecas, { poli: tel.poli, y0, h: 3.5, plat: 1.0, telhado: { tipo: 'fibro', i: 0.12, aguas: 1, eixo: 'x' }, salas: salasDe('edif_telecom'), nivelFora });
    if (!salasDe('edif_telecom').length) { // sem os dados da sala: porta e janela estimadas, como antes
      vao(pecas, 'veneziana', [64.28, -96.24], [60.48, -96.24], 1.4, 0.8, y0 + 0.02, 2.1, tel.poli);
      vao(pecas, 'vidro', [60.48, -96.24], [60.48, -98.64], 0.7, 0.97, y0 + 1.33, 0.77, tel.poli, { soleira: true });
    }
    cobertura.push({ zona: 'áreas técnicas', id: 'telecom', ids: ['edif_telecom'], nome: 'Central de telecom (3,80 × 2,40; 3,50 = 2,50 + 1,00)', status: 'confirmado', fonte: 'F01 + F07', obs: dados.salas?.zeladoria ? 'porta P07 na face +X (leste) e janela maxim-ar na face −X, pelas fotos e pela F07 (ver sala-zeladoria-*)' : 'faces da porta e da janela estimadas (FOT: porta de alumínio branca)' });
  }

  // Abrigo de lixo (F08): trapézio, 3,60 = 2,70 + telhado de fibrocimento em 2 águas (15–17 %); porta para o nicho
  const lx = E('edif_lixo');
  if (lx) {
    const y0 = yDe(lx), poli = limpar(lx.poli);
    pecas.add('reboco', pintarGeo(prisma(poli, y0 - 0.2, y0 + BARRA, { topo: false }), lin(COR.barra)));
    pecas.add('reboco', pintarGeo(prisma(poli, y0 + BARRA, y0 + 2.7, { topo: true }), lin(COR.bege)));
    // telhado aparente em 2 águas com cumeeira ao longo de z (no meio da largura de 7,26 m), beiral de 0,20
    const xa = 0.14, xb = 7.4, xm = (xa + xb) / 2, yc = y0 + 2.7 + 0.62;
    const beiral = [[xa - 0.05, -108.15], [xb + 0.2, -108.15], [xb + 0.2, -112.82], [xa - 0.05, -114.62]];
    pecas.add('fibrocimentoClaro', ...duasAguas(beiral, 'z', xm, (x) => yc - (yc - (y0 + 2.62)) * Math.abs(x - xm) / ((xb - xa) / 2 + 0.2) + 0.02));
    // oitões (paredes triangulares sob as águas) nas duas pontas
    for (const [za, zb] of [[-108.35, -108.35], [-114.56, -112.77]]) {
      const g = new THREE.BufferGeometry();
      const pts = [[xa, y0 + 2.7, za], [xb, y0 + 2.7, zb], [xm, yc - 0.02, (za + zb) / 2]];
      g.setAttribute('position', new THREE.Float32BufferAttribute([...pts[0], ...pts[1], ...pts[2], ...pts[0], ...pts[2], ...pts[1]], 3));
      pecas.add('reboco', pintarGeo(g, lin(COR.bege)));
    }
    vao(pecas, 'veneziana', [7.4, -112.77], [0.14, -114.56], 2.6, 1.6, y0 + 0.02, 2.1, poli);
    // porta "Lixeira" para dentro do lote, na face leste junto à ponta sul, e um contêiner ao lado (FOT IMG_6712;
    // a planta do executivo de 2021 também põe uma porta nessa face)
    vao(pecas, 'veneziana', [7.4, -108.35], [7.4, -112.77], 1.15, 0.9, y0 + 0.02, 2.1, poli);
    const yCt = plano.nivelEm(8.25, -108.75);
    pecas.add('conteiner', caixaEixo(8.25, yCt + 0.2, -108.75, 1.05, 1.05, 1.3, 0), caixaEixo(8.25, yCt + 1.25, -108.75, 1.12, 0.08, 1.36, 0));
    for (const [dx, dz] of [[-0.4, -0.5], [0.4, -0.5], [-0.4, 0.5], [0.4, 0.5]]) pecas.add('borracha', cilindro(8.25 + dx, yCt, -108.75 + dz, 0.1, 0.2, 8));
    cobertura.push({ zona: 'áreas técnicas', id: 'lixo', ids: ['edif_lixo'], nome: 'Abrigo de lixo (trapézio; 3,60 = 2,70 + telhado em 2 águas)', status: 'confirmado', fonte: 'F01 + F08', obs: 'inclinação 17 % adotada (F08: 15 a 17 %); porta para o nicho (F01) e porta "Lixeira" na face leste com um contêiner ao lado (FOT IMG_6712, posição estimada)' });
  }
  // nicho externo dos contêineres (F01, provisório) e contêineres verdes de 1000 L (FOT)
  const ni = E('nicho_lixo');
  if (ni) {
    for (const [x, z] of [[2.2, -116.6], [3.75, -116.3], [5.3, -116.0]]) {
      const y = plano.nivelEm(x, z);
      pecas.add('conteiner', caixaEixo(x, y + 0.2, z, 1.3, 1.05, 1.05, 0.24));
      pecas.add('conteiner', caixaEixo(x, y + 1.25, z, 1.36, 0.08, 1.12, 0.24));
      for (const [dx, dz] of [[-0.5, -0.4], [0.5, -0.4], [-0.5, 0.4], [0.5, 0.4]]) pecas.add('borracha', cilindro(x + dx, y, z + dz, 0.1, 0.2, 8));
    }
    cobertura.push({ zona: 'áreas técnicas', id: 'nicho_lixo', ids: ['nicho_lixo'], nome: 'Nicho dos contêineres de lixo com 3 contêineres de 1000 L', status: 'provisorio', fonte: 'F01 (nicho) + FOT (contêineres verdes)', obs: 'número e posição dos contêineres estimados' });
  }

  // Central de GLP (F08): 8,45 × 1,35; 3,00 = 2,50 + 0,50; laje i = 5 %; paredes de concreto; portas de tela 1,00 × 2,30
  const glp = E('edif_glp');
  if (glp) {
    const y0 = yDe(glp);
    volume(pecas, { poli: glp.poli, y0, h: 3.0, plat: 0.5, telhado: { tipo: 'laje' } });
    const a = [77.09, -97.15], b = [85.29, -95.11]; // face voltada para dentro do lote (F01)
    for (let k = 0; k < 4; k++) vao(pecas, 'tela', a, b, 0.6 + k * 1.85, 1.0, y0 + 0.02, 2.3, glp.poli, { moldura: 'gradilBronze' });
    cobertura.push({ zona: 'áreas técnicas', id: 'glp', ids: ['edif_glp'], nome: 'Central de GLP (8,45 × 1,35; 3,00 = 2,50 + 0,50; portas de tela 1,00 × 2,30)', status: 'confirmado', fonte: 'F01 + F08 + FOT', obs: 'número de portas (4) pela foto; acabamento bege como os muros (FOT)' });
  }

  // Caixa d'água aflorada (F08: recinto 8,40 × 8,40 com 4 reservatórios Ø 3,20; altura não informada) e casa de bombas
  const cx = E('edif_caixa');
  if (cx) {
    const y0 = yDe(cx);
    volume(pecas, { poli: cx.poli, y0, h: 4.2, plat: 0.8, telhado: { tipo: 'fibro', i: 0.15, aguas: 2, eixo: 'x' } });
    vao(pecas, 'veneziana', [77.2, -11.39], [77.2, -3.0], 3.6, 1.2, y0 + 0.02, 2.1, cx.poli);
    cobertura.push({ zona: 'áreas técnicas', id: 'caixa_aflorada', ids: ['edif_caixa'], nome: "Caixa d'água aflorada (recinto 8,40 × 8,40)", status: 'provisorio', fonte: 'F01 + F08 (planta) + FOT (DJI_0542: platibanda branca e telha)', obs: 'altura 4,20 sem fonte; F08 indica policarbonato 15 %, a foto mostra telha de fibrocimento: usada a foto; reservatórios internos não modelados (cobertos)' });
  }
  const bo = E('edif_bombas');
  if (bo) {
    const y0 = yDe(bo);
    volume(pecas, { poli: bo.poli, y0, h: 2.4, plat: 0.3, telhado: { tipo: 'laje' } });
    vao(pecas, 'veneziana', [81.6, -1.5], [81.6, -3.0], 0.35, 0.8, y0 + 0.02, 2.0, bo.poli);
    cobertura.push({ zona: 'áreas técnicas', id: 'bombas', ids: ['edif_bombas'], nome: 'Casa de bombas (4,00 × 1,50, laje)', status: 'provisorio', fonte: 'F01 + F08', obs: 'altura 2,40 sem fonte (FOT: volume mais baixo, laje)' });
  }

  // Gerador (F08): 2,50 × 2,50 × 1,90, laje i = 1,5 %; porta voltada para a pista (estimada)
  const ge = E('edif_gerador');
  if (ge) {
    const y0 = yDe(ge);
    volume(pecas, { poli: ge.poli, y0, h: 1.9, plat: 0.15, telhado: { tipo: 'laje' } });
    vao(pecas, 'veneziana', [9.45, -80.97], [9.45, -83.47], 0.45, 1.6, y0 + 0.05, 1.6, ge.poli);
    cobertura.push({ zona: 'áreas técnicas', id: 'gerador', ids: ['edif_gerador'], nome: 'Abrigo do gerador (2,50 × 2,50 × 1,90)', status: 'confirmado', fonte: 'F01 + F08', obs: 'acabamento e porta sem fonte (padrão das demais edificações)' });
  }

  // Bicicletário descoberto (F01: 22 paraciclos em 2 fileiras) com paraciclos em "U" invertido grafite (FOT)
  const bi = E('edif_bici');
  if (bi) {
    const tubos = [];
    for (const z of [-106.55, -108.45]) for (let k = 0; k < 11; k++) {
      const x = 16.05 + k * 0.9, y = plano.nivelEm(x, z) - 0.05, r = 0.024, h = 0.8, w = 0.25;
      tubos.push(tubo([x, y, z - w], [x, y + h, z - w], r), tubo([x, y, z + w], [x, y + h, z + w], r), tubo([x, y + h, z - w], [x, y + h, z + w], r));
    }
    pecas.add('aco', ...tubos);
    cobertura.push({ zona: 'áreas técnicas', id: 'bicicletario', ids: ['edif_bici'], nome: 'Bicicletário descoberto (22 paraciclos) sobre bloquete terracota', status: 'confirmado', fonte: 'F01 (quantidade e área) + FOT (paraciclo em U, piso terracota)', obs: 'a foto de 2023 mostra ~8 paraciclos: quantidade da F01 mantida' });
  }

  // Reservatório de reúso enterrado (F08: 7,72 × 3,00, 2,70 de profundidade): só a tampa em nível e os alçapões
  const re = E('reserv_reuso');
  if (re) {
    for (const z of [-73.0, -77.4]) { const x = 71.54, y = plano.nivelEm(x, z); pecas.add('gradilBronze', caixa(x, y, z, 0.8, 0.03, 0.8)); }
    cobertura.push({ zona: 'áreas técnicas', id: 'reuso', ids: ['reserv_reuso'], nome: 'Reservatório de reúso enterrado (tampa em nível e 2 alçapões)', status: 'confirmado', fonte: 'F01 + F08', obs: 'posição dos alçapões estimada (FOT: alçapões verde-oliva junto à piscina)' });
  }

  pecas.montar(grupo, m, { semSombra: ['vidro'], nomes: { reboco: 'comuns-paredes', fibrocimentoClaro: 'comuns-telhados', pinturaBranca: 'comuns-rufos' } });
  const ms = sombras.malha(m, 'comuns-sombra-contato');
  if (ms) grupo.add(ms);
  return { grupo, cobertura };
}

/** Gradil de barras verticais (barra 2 cm a cada 12 cm) com montantes e travessas (mantido para outros módulos). */
export function gradil(a, b, h, relevo) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(L / 0.12), out = [];
  const y = relevo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) + 0.1;
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
    out.push(caixa(x, y, z, 0.02, h, 0.02));
  }
  out.push(segmento(a, b, 0.04, y + h - 0.04, 0.04), segmento(a, b, 0.04, y + 0.08, 0.04));
  return out;
}
