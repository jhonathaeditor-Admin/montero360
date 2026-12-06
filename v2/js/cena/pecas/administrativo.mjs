// ADMINISTRATIVO — a nota fotografada: um cupom térmico (fictício) que abre em close, ganha nitidez e desce para o
// arquivo do mês (caixa de papelão kraft com etiqueta 12/2026, onde já estão os outros papéis de dezembro).
//
// Coordenadas (m): piso em y = 0; a caixa corre em Z (fundo para −Z) com a parede da frente em z = ZF; o cupom fica
// de pé logo atrás dela, de frente para a câmera (+Z). O texto do cupom que importa (loja, itens, total) fica acima
// da borda da caixa no repouso.
import * as THREE from 'three';
import { caixa, juntar } from '../modelo/geo.mjs';
import { CUPOM, texturasCupom, texturasKraft, texturaEtiqueta, texturaFolhaGenerica } from './papel.mjs';
import { AREA, enquadrar, profundidade, janela, suave5, mix, catmull, v3, ruido, orbitar } from './comum.mjs';

const CX = { l: 0.106, p: 0.25, a: 0.092, e: 0.003 }; // caixa: largura (X), profundidade (Z), altura, parede
const ZF = 0.07;                                      // face externa da parede da frente
const Z_CUPOM = ZF - CX.e - 0.0125;                    // plano do cupom no repouso (eixo; girado, a ponta da frente
                                                      // fica a ~4 mm da parede)
const GIRO_CUPOM = -0.2;                              // o cupom gira na fenda para encarar a câmera (3/4 da caixa)
const Y_FUNDO = CX.e;                                  // piso interno

export const ESTUDIO = {
  chave: { az: -34, el: 38, disco: 0.06 },
  recorte: { az: 160, el: 16 },
  ciclorama: { fundo: -0.9, raio: 0.6, largura: 6, altura: 3, frente: 3 },
  centro: new THREE.Vector3(0, 0.1, 0), raio: 0.38,
  brilho: [0.15, 0, -0.45],
  ajustes: { claro: { chave: 2.9 }, escuro: { chave: 2.3 } },
};
export const SOMBRA = { centro: new THREE.Vector3(0, 0.1, 0), raio: 0.38 };

// --- cupom: estado no instante t (a mesma função posiciona a peça e a câmera) --------------------------------------
function estadoCupom(t) {
  const a = janela(t, 0, 0.58);   // alinha e endireita
  const d = janela(t, 0.4, 1);    // desce para o arquivo
  return {
    pos: [mix(0.014, 0, a), mix(Y_FUNDO + 0.2, Y_FUNDO, d), mix(Z_CUPOM + 0.05, Z_CUPOM, a)],
    rot: [mix(-0.5, -0.075, a), mix(0.1, GIRO_CUPOM, a), mix(0.1, 0.004, a)],
    curva: mix(0.12, 0.3, a),     // raio da curvatura de rolo (m): mais enrolado solto no ar
    arco: mix(0.0024, 0.0013, a), // abaulamento na largura (m)
  };
}
const matCupom = (e) => new THREE.Matrix4().compose(v3(e.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...e.rot, 'YXZ')), new THREE.Vector3(1, 1, 1));
/** Ponto do cupom (coordenadas do papel: u na largura, v ao longo, a partir de baixo) no mundo. */
function pontoCupom(e, u, v) {
  const p = deformar(u, v, e);
  return v3(p).applyMatrix4(matCupom(e)).toArray();
}

// Curvatura de rolo: reto até `v0`, depois enrola para a frente (o lado impresso fica côncavo, como o papel térmico).
function deformar(u, v, { curva, arco }) {
  const v0 = 0.1;
  let y = v, z = 0;
  if (v > v0) { const f = (v - v0) / curva; y = v0 + curva * Math.sin(f); z = curva * (1 - Math.cos(f)); }
  const w = CUPOM.largura / 2;
  z += arco * (1 - (u / w) ** 2);
  return [u, y, z];
}

function geometriaCupom() {
  const g = new THREE.PlaneGeometry(CUPOM.largura, CUPOM.comprimento, 10, 84);
  g.translate(0, CUPOM.comprimento / 2, 0);
  g.userData.base = g.attributes.position.array.slice();
  return g;
}
function aplicarDeformacao(g, e) {
  const b = g.userData.base, p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const [x, y, z] = deformar(b[i * 3], b[i * 3 + 1], e); p.setXYZ(i, x, y, z); }
  p.needsUpdate = true;
  g.computeVertexNormals();
}

// --- arquivo do mês -----------------------------------------------------------------------------------------------
function paredeFrente() {
  // parede com o recorte de dedo (meia-lua) no topo, extrudada na espessura
  const s = new THREE.Shape(), w = CX.l / 2, r = 0.017;
  s.moveTo(-w, 0); s.lineTo(w, 0); s.lineTo(w, CX.a); s.lineTo(r, CX.a);
  s.absarc(0, CX.a, r, 0, Math.PI, true);
  s.lineTo(-w, CX.a); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: CX.e, bevelEnabled: false, curveSegments: 24 });
  g.translate(0, 0, ZF - CX.e);
  return g;
}

function montarArquivo(m, tema) {
  const g = new THREE.Group(); g.name = 'arquivo-do-mes';
  const zc = ZF - CX.p / 2;
  const paredes = [
    caixa(0, 0, zc, CX.l, CX.e, CX.p),                                   // fundo
    caixa(-(CX.l - CX.e) / 2, 0, zc, CX.e, CX.a, CX.p),                  // laterais
    caixa((CX.l - CX.e) / 2, 0, zc, CX.e, CX.a, CX.p),
    caixa(0, 0, ZF - CX.p + CX.e / 2, CX.l, CX.a, CX.e),                 // traseira
  ];
  const corpo = new THREE.Mesh(juntar([...paredes, paredeFrente()]), m.kraft);
  corpo.name = 'arquivo-caixa'; corpo.castShadow = corpo.receiveShadow = true;
  g.add(corpo);
  // etiqueta da frente
  const et = new THREE.Mesh(new THREE.PlaneGeometry(0.076, 0.05), m.etiqueta);
  et.position.set(0, 0.038, ZF + 0.0002); et.name = 'arquivo-etiqueta'; et.receiveShadow = true;
  g.add(et);
  // os papéis de dezembro já arquivados (genéricos, ilegíveis): folhas finas de pé, inclinando para trás
  const r = ruido(12), grupos = m.folhas.map(() => []);
  let z = Z_CUPOM - 0.016;
  for (let i = 0; i < 13; i++) {
    const larg = 0.074 + r() * 0.022, alt = 0.105 + r() * 0.075, k = (r() * m.folhas.length) | 0;
    const f = new THREE.BoxGeometry(larg, alt, 0.0005);
    f.translate(0, alt / 2, 0);
    f.rotateX(-(0.06 + i * 0.012 + r() * 0.03));
    f.rotateY((r() - 0.5) * 0.08);
    f.translate((r() - 0.5) * (CX.l - larg - 0.01) * 0.8, Y_FUNDO, z);
    grupos[k].push(f);
    z -= 0.011 + r() * 0.008;
  }
  grupos.forEach((gs, k) => { if (!gs.length) return; const o = new THREE.Mesh(juntar(gs.map((x) => x.toNonIndexed())), m.folhas[k]); o.name = `arquivo-papeis-${k}`; o.castShadow = o.receiveShadow = true; g.add(o); });
  return g;
}

export function montar({ tema, set }) {
  const amb = set.ambiente;
  const cup = texturasCupom();
  const kraft = texturasKraft();
  const m = {
    frente: new THREE.MeshStandardMaterial({ name: 'papel-termico', map: cup.mapa, alphaMap: cup.alfa, alphaTest: 0.5, roughness: 0.52, metalness: 0, envMap: amb, envMapIntensity: 0.35,
      emissive: '#ffffff', emissiveMap: cup.mapa, emissiveIntensity: tema === 'escuro' ? 0.015 : 0.03, shadowSide: THREE.DoubleSide }), // emissão leve: translucidez do papel fino
    verso: new THREE.MeshStandardMaterial({ name: 'papel-termico-verso', map: cup.verso, alphaMap: cup.alfa, alphaTest: 0.5, roughness: 0.7, side: THREE.BackSide, envMap: amb, envMapIntensity: 0.2 }),
    kraft: new THREE.MeshStandardMaterial({ name: 'papelao-kraft', ...kraft, roughness: 0.88, metalness: 0, envMap: amb, envMapIntensity: 0.3 }),
    etiqueta: new THREE.MeshStandardMaterial({ name: 'etiqueta', roughness: 0.45, envMap: amb, envMapIntensity: 0.4, map: texturaEtiqueta(76, 50, [
      { s: 'ARQUIVO DO MÊS', tam: 4.2, y: 11, peso: 600, espaco: 0.6, cor: '#4a4d55' },
      { s: '12/2026', tam: 15, y: 31, peso: 700 },
      { s: 'DEZEMBRO · ADMINISTRATIVO', tam: 3.6, y: 42, peso: 600, espaco: 0.3, cor: '#4a4d55' },
    ], { borda: '#1d1f25' }) }),
    folhas: [['#f3f1ea', 3], ['#efe6cf', 4], ['#e4eaee', 5], ['#f7f6f2', 6]].map(([tom, s]) => new THREE.MeshStandardMaterial({ name: 'papel', map: texturaFolhaGenerica(s, { tom }), roughness: 0.85, envMap: amb, envMapIntensity: 0.2 })),
  };

  const grupo = new THREE.Group(); grupo.name = 'estudio-administrativo';
  grupo.add(montarArquivo(m, tema));
  const gCup = geometriaCupom();
  const cupom = new THREE.Group(); cupom.name = 'cupom';
  const fr = new THREE.Mesh(gCup, m.frente); fr.name = 'cupom-frente'; fr.castShadow = true; fr.receiveShadow = true;
  const vs = new THREE.Mesh(gCup, m.verso); vs.name = 'cupom-verso'; vs.castShadow = false; vs.receiveShadow = true;
  cupom.add(fr, vs);
  grupo.add(cupom);

  function animar(t) {
    const e = estadoCupom(t);
    cupom.position.fromArray(e.pos); cupom.rotation.set(...e.rot, 'YXZ');
    aplicarDeformacao(gCup, e);
  }
  animar(1);

  return {
    grupo, animar,
    cobertura: [
      { id: 'estudio-administrativo-cupom', nome: 'Cupom fiscal de exemplo (loja, itens e valores fictícios)', status: 'sem_fonte', fonte: '—', obs: 'conteúdo inventado; sem CNPJ, nomes ou dados reais' },
      { id: 'estudio-administrativo-arquivo', nome: 'Arquivo do mês (caixa kraft, etiqueta 12/2026)', status: 'sem_fonte', fonte: '—', obs: 'objeto gráfico de campanha' },
    ],
  };
}

// --- câmera -------------------------------------------------------------------------------------------------------
function pontosRepouso() {
  const e = estadoCupom(1), pts = [];
  for (const u of [-CUPOM.largura / 2, CUPOM.largura / 2]) for (const v of [0.13, CUPOM.comprimento]) pts.push(pontoCupom(e, u, v));
  for (const x of [-CX.l / 2, CX.l / 2]) for (const z of [ZF, ZF - CX.p]) for (const y of [0, CX.a]) pts.push([x, y, z]);
  return pts;
}
const REPOUSO = { retrato: { az: -17, el: 17, fov: 30 }, paisagem: { az: -24, el: 15, fov: 26 } };
const cache = new Map();
function repouso(formato, aspecto) {
  const k = `${formato}:${aspecto.toFixed(3)}`;
  if (!cache.has(k)) {
    const r = REPOUSO[formato], pts = pontosRepouso();
    const alvo = [0, 0.1, ZF - 0.06];
    const e = enquadrar({ pontos: pts, alvo, az: r.az, el: r.el, fov: r.fov, aspecto, area: AREA[formato] });
    cache.set(k, { ...r, alvo, R: e.R, desvio: e.desvio });
  }
  return cache.get(k);
}

export function pose(t, formato, aspecto) {
  const r = repouso(formato, aspecto);
  const e = estadoCupom(t);
  const centro = pontoCupom(e, 0, 0.15);             // miolo legível do cupom (itens e total)
  const g = janela(t, 0.3, 1);                       // a câmera passa do cupom para o conjunto
  const alvo = centro.map((v, i) => mix(v, r.alvo[i], g));
  const u = suave5(t);
  const az = catmull([r.az + 14, r.az + 5, r.az], u), el = catmull([r.el + 16, r.el + 6, r.el], u);
  const R = catmull([r.R * 0.3, r.R * 0.55, r.R], u);
  const pos = orbitar(alvo, az, el, R);
  const desvio = r.desvio.map((d) => d * janela(t, 0.25, 1));
  // nitidez: abre fora de foco (foco atrás do papel) e o papel "acende" na nitidez até ~40 % da chegada
  const nit = janela(t, 0.04, 0.42);
  const dPapel = profundidade(pos, alvo, centro);
  const foco = dPapel * mix(1.35, 1, nit) * (1 - g) + profundidade(pos, alvo, pontoCupom(e, 0, 0.16)) * g;
  const abertura = mix(0.0026, 0.00035, nit);
  return { fov: r.fov, pos, alvo, desvio, dof: { foco, abertura }, perto: 0.01, longe: 20, exposicao: 1, vinheta: 0.14 };
}
