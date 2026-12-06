// Bancada da sala da zeladora (antiga TELECOM): a peça que liga Manutenções a Obras.
//
// Um retalho de 0,62 m do MESMO perfil I da cobertura das vagas (garagens.mjs: perfilI 0,15 × 0,10, abas 0,012, alma
// 0,008, chanfro 0,006; material `aco` da biblioteca), atravessado no tampo da bancada com a ponta em balanço sobre o
// corredor, apoiado num calço para cair 3,08° como a viga real; dois parafusos M16 na aba de cima e a chave combinada
// 24 mm abraçando a primeira porca — as mesmas peças que estavam sobre a viga isolada do estúdio (pecas/metal.mjs).
//
// O fecho (tomada `fecho-bancada`) termina com a câmera, em relação à ponta do retalho, exatamente onde a câmera do
// close real está em relação à ponta da viga (pecas/manutencoes.mjs → CASAMENTO.REL), e a luz de chave vem da mesma
// direção relativa do sol daquele close: no tema claro, um refletor LED de tripé no corredor; no escuro, uma luminária
// de bancada. O corte seco para `obras-revelar` casa seção, tamanho, posição na tela, orientação das abas e lado da luz.
//
// Ambientação provisória (uso atual informado pelo síndico; sem foto da bancada).
import * as THREE from 'three';
import { perfilI } from './garagens.mjs';
import { porca, cabecaParafuso, arruela, rosca, chaveCombinada } from '../pecas/metal.mjs';
import { CASAMENTO } from '../pecas/manutencoes.mjs';

const { PERFIL, REL, ALFA, OBRAS, X_PONTA, PARAFUSOS, Y_ABA, ARRUELA, PORCA, PSI_REPOUSO } = CASAMENTO;
const v3 = (a) => new THREE.Vector3(...a);
const rad = (g) => (g * Math.PI) / 180;
export const COMPRIMENTO = 0.62;

/**
 * Referencial da ponta do retalho (mundo): origem no centro da seção da ponta; u = eixo para fora da ponta (−Z,
 * descendo ALFA), v = alto da seção, w = u × v = +X (lado do corredor junto da porta, onde fica a câmera).
 * `piso` = Y do piso da sala; a ponta sobressai 0,21 m da frente da bancada (tampo a 0,90 do piso).
 */
export function referencial(piso) {
  const u = v3([0, -Math.sin(ALFA), -Math.cos(ALFA)]);
  const v = v3([0, Math.cos(ALFA), -Math.sin(ALFA)]);
  const w = new THREE.Vector3().crossVectors(u, v);
  // a aba de baixo encosta no tampo na borda da bancada (Z −96,99); dali até a ponta a peça está em balanço
  const borda = v3([62.75, piso + 0.9 + PERFIL.altura / 2, -96.99]);
  const E = borda.clone().addScaledVector(u, 0.21);
  return { E, u, v, w, mundo: (r) => E.clone().addScaledVector(u, r[0]).addScaledVector(v, r[1]).addScaledVector(w, r[2]) };
}

/** Câmera do último quadro do fecho: a do close real, transportada para a ponta do retalho. */
export function cameraFecho(piso) {
  const R = referencial(piso);
  return { pos: R.mundo(REL.cam).toArray(), alvo: R.mundo(REL.alvo).toArray(), fov: OBRAS.fov, abertura: OBRAS.abertura, vinheta: OBRAS.vinheta, ponta: R.E.toArray() };
}
/** Direção (mundo) da luz de chave do fecho, por tema (a do sol relativa à viga no close real). */
export function direcaoLuz(piso, tema) {
  const R = referencial(piso), s = REL.sol[tema] ?? REL.sol.claro;
  return R.u.clone().multiplyScalar(s[0]).addScaledVector(R.v, s[1]).addScaledVector(R.w, s[2]).normalize();
}

/** Monta o retalho, os parafusos, a chave e as duas luzes de trabalho. `m` = biblioteca de materiais. */
/**
 * `interativo` (3D em alta): só a luz do tema, sem sombra própria (o sol e o céu já fazem sombra). `gancho`: o
 * preenchimento do interior das salas (salas.mjs), para a peça receber a mesma luz rebatida e os painéis da sala.
 */
export function montarBancada({ piso, m, ambiente, tema, interativo = false, gancho = (x) => x }) {
  const grupo = new THREE.Group(); grupo.name = 'bancada-peca';
  const R = referencial(piso);
  const base = new THREE.Matrix4().makeBasis(R.u, R.v, R.w).setPosition(R.E);
  const peca = new THREE.Group(); peca.name = 'retalho-perfil';
  peca.matrixAutoUpdate = false; peca.matrix.copy(base);
  grupo.add(peca);
  const aco = gancho(m.aco.clone()); aco.name = 'bancada-aco';
  const cromo = new THREE.MeshStandardMaterial({ name: 'cromo-chave', color: '#dfe2e6', roughness: 0.12, metalness: 1, envMap: ambiente, envMapIntensity: tema === 'escuro' ? 1.5 : 0.9 }); gancho(cromo);
  const zinco = gancho(new THREE.MeshStandardMaterial({ name: 'zinco', color: '#c7cdd3', roughness: 0.3, metalness: 1, envMap: ambiente }));
  const malha = (g, mat, nome) => { const o = new THREE.Mesh(g, mat); o.name = nome; o.castShadow = o.receiveShadow = true; return o; };
  // perfil: extrusão em +Z vira o eixo a (≤ 0: corpo atrás da ponta); largura das abas em c (lado w), altura em b
  const g = new THREE.ExtrudeGeometry(perfilI(PERFIL.altura, PERFIL.largura, PERFIL.aba, PERFIL.alma, PERFIL.chanfro), { depth: COMPRIMENTO, bevelEnabled: false, steps: 1 });
  g.rotateY(Math.PI / 2); // +Z → +X (eixo a); largura → −Z (eixo c)
  g.translate(-COMPRIMENTO, 0, 0);
  peca.add(malha(g, aco, 'retalho-perfil-I'));
  // calço de madeira sob a cauda (a ponta cai ALFA como a viga real)
  const calco = malha(new THREE.BoxGeometry(0.06, 0.035, 0.12), gancho((m.madeira ?? m.deck).clone()), 'calco');
  calco.position.set(-COMPRIMENTO + 0.08, -PERFIL.altura / 2 - 0.018, 0); peca.add(calco);
  // parafusos (a do primeiro com a chave), como no estúdio: no lado −w da alma
  const parafusos = PARAFUSOS.map((p, k) => {
    const c = new THREE.Group(); c.name = `parafuso-${k + 1}`;
    c.position.set(p.x - X_PONTA, 0, p.z); peca.add(c);
    const yTopo = Y_ABA - PERFIL.altura / 2;
    const add = (geo, mat, nome, y) => { const o = malha(geo, mat, nome); o.position.y = y; c.add(o); return o; };
    add(arruela(), zinco, 'arruela', yTopo);
    const pc = add(porca(), zinco, 'porca', yTopo + ARRUELA);
    add(rosca({ y0: yTopo - 0.004, y1: yTopo + ARRUELA + PORCA + 0.0075 }), zinco, 'rosca', 0);
    const yBaixo = yTopo - PERFIL.aba - ARRUELA;
    add(arruela(), zinco, 'arruela-baixo', yBaixo);
    const cab = add(cabecaParafuso(), zinco, 'cabeca', yBaixo); cab.rotation.x = Math.PI;
    return { grupo: c, porca: pc };
  });
  parafusos[1].porca.rotation.y = rad(17);
  const pivo = new THREE.Group(); pivo.name = 'chave-pivo';
  pivo.position.set(PARAFUSOS[0].x - X_PONTA, Y_ABA - PERFIL.altura / 2 + ARRUELA + PORCA / 2, PARAFUSOS[0].z);
  pivo.rotation.y = rad(180 + PSI_REPOUSO); parafusos[0].porca.rotation.y = pivo.rotation.y;
  pivo.add(malha(chaveCombinada(), cromo, 'chave-combinada'));
  peca.add(pivo);

  // luzes de trabalho: a do tema ilumina a ponta da direção do sol relativa à viga
  const luzes = {};
  for (const [qual, dist] of [['claro', 0.75], ['escuro', 0.5]].filter(([q]) => !interativo || q === tema)) {
    const d = direcaoLuz(piso, qual), pos = R.E.clone().addScaledVector(d, dist);
    const spot = new THREE.SpotLight(qual === 'claro' ? '#fff4e6' : '#ffe3c4', 0, 4, rad(34), 0.55, 2);
    spot.name = `luz-trabalho-${qual}`; spot.position.copy(pos); spot.target.position.copy(R.E);
    spot.castShadow = !interativo; spot.shadow.mapSize.set(512, 512); spot.shadow.bias = -0.0004; spot.shadow.camera.near = 0.05;
    grupo.add(spot, spot.target);
    // corpo da luminária (cabeça com face emissiva voltada para a peça)
    const cabeca = new THREE.Group(); cabeca.name = `luminaria-${qual}`;
    cabeca.position.copy(pos); cabeca.lookAt(R.E);
    const corpo = malha(new THREE.BoxGeometry(qual === 'claro' ? 0.2 : 0.09, qual === 'claro' ? 0.16 : 0.05, 0.05), m.pretoFosco, 'luminaria-corpo');
    corpo.position.z = -0.03; cabeca.add(corpo);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(qual === 'claro' ? 0.17 : 0.075, qual === 'claro' ? 0.13 : 0.035),
      new THREE.MeshBasicMaterial({ color: '#fff6ea', toneMapped: false })); face.name = 'luminaria-led'; face.position.z = 0.0; cabeca.add(face);
    grupo.add(cabeca);
    if (qual === 'claro') { // tripé até o chão do corredor
      const pe = (dx, dz) => { const a = pos.clone(), b = v3([pos.x + dx, piso, pos.z + dz]); const t = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, a.distanceTo(b), 6), m.pretoFosco); t.position.copy(a).add(b).multiplyScalar(0.5); t.lookAt(b); t.rotateX(Math.PI / 2); t.castShadow = true; grupo.add(t); };
      pe(0.28, -0.1); pe(-0.18, -0.25); pe(-0.12, 0.22);
    }
    luzes[qual] = spot;
  }
  /** Liga a luz de trabalho do tema (forte no fecho, discreta no repouso da sala). */
  function ajustar({ tema: t, fecho = 0 }) {
    for (const [qual, s] of Object.entries(luzes)) s.intensity = qual === t ? THREE.MathUtils.lerp(1.4, 5.5, fecho) : 0;
  }
  ajustar({ tema, fecho: 0 });
  return {
    grupo, ajustar, referencial: R,
    cobertura: [
      { zona: 'zeladoria', id: 'bancada-perfil', nome: 'Retalho do perfil I da cobertura das vagas sobre a bancada, com parafusos e chave combinada 24 mm', status: 'provisorio', fonte: 'SIN (uso atual da sala)', obs: 'ambientação provisória; mesma seção do modelo das garagens (provisória); peças genéricas de catálogo' },
      { zona: 'zeladoria', id: 'luzes-trabalho', nome: 'Refletor LED de tripé e luminária de bancada', status: 'provisorio', fonte: '—', obs: 'ambientação provisória; posição escolhida para o corte Manutenções → Obras casar a luz com o close da viga' },
    ],
  };
}
