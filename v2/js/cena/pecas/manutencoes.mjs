// MANUTENÇÕES — conjunto de ferramenta e fixação sobre uma barra do perfil I da cobertura das vagas.
// O perfil é o MESMO da viga das garagens (modelo/garagens.mjs: perfilI(0,15; 0,10; 0,012; 0,008), chanfro 0,006) e
// o material reproduz o `aco` da biblioteca (tinta sobre aço, cor `estrutura` das fotos 2023, rugosidade 0,45,
// metalicidade 0,5), inclusive nas faces de corte (a viga real também é pintada na ponta).
//
// Peça (coordenadas locais do grupo, metros): barra de perfil de 2 m deitada sobre a aba inferior, eixo em X, da
// ponta de trás (x = 0,18 − 2) até a ponta +X (x = 0,18), que é a protagonista; alma em z = 0; aba superior de
// y = 0,138 a 0,150. Os dois parafusos M16 atravessam a aba superior do lado −Z da alma, a 18 e 28 cm da ponta, e a
// chave combinada 24 mm abraça o primeiro com o cabo para trás e para fora (−X, −Z): a ponta +X e o lado +Z ficam
// limpos, como a viga em balanço das garagens. A barra é longa para que, no close final, ela saia do quadro como a
// viga real (no 16:9 inclusive).
//
// Fecho (passagem Manutenções → Obras): a peça sobe do piso e assume o caimento da viga real (3,08°, ponta +X para
// baixo), a luz principal gira para a direção do sol relativa à viga e a câmera desce até o close da ponta. O quadro
// final repete, em relação à ponta da peça, a câmera do close real (tomadas.mjs, obrasClose: seção em I vista de
// fora, um pouco abaixo e de lado, a ~0,6 m, fov 24, profundidade de campo curta) — o corte seco casa seção,
// tamanho, posição na tela, orientação das abas e o lado da luz.
import * as THREE from 'three';
import { perfilI } from '../modelo/garagens.mjs';
import { porca, cabecaParafuso, arruela, rosca, chaveCombinada } from './metal.mjs';
import { AREA, enquadrar, poseDeChaves, profundidade, janela, suave5, mix, rad, v3, catmull, orbitar } from './comum.mjs';

// Cor de reserva da estrutura metálica; a cor usada vem de `cores.estrutura` do condomínio (modelo/condominio.mjs).
const COR_ESTRUTURA = '#a7adb3';
const PERFIL = { altura: 0.15, largura: 0.1, aba: 0.012, alma: 0.008, chanfro: 0.006 };
const L = 2.0;                  // comprimento da barra de perfil (m)
const X_PONTA = 0.18;           // ponta +X (a origem do grupo fica junto dos parafusos)
const X_MEIO = X_PONTA - L / 2;
const GIRO = rad(-120);         // giro em torno de Y: a ponta +X aponta para a frente-esquerda (azimute −30°), a face
                                // da ponta pega a luz principal e o cabo da chave fica de través para a câmera
const PARAFUSOS = [{ x: 0.0, z: -0.028 }, { x: -0.1, z: -0.028 }]; // lado −Z da alma; o primeiro leva a chave
const Y_ABA = PERFIL.altura;    // face de cima da aba superior
const ARRUELA = 0.003, PORCA = 0.013;
const PSI_REPOUSO = -30;        // cabo da chave: para −X, girado para −Z (sobra para fora da aba de trás)
const APERTO = 58;              // último aperto (graus): horário visto de cima, como se aperta uma rosca direita
const SUBIDA = 0.2;             // o quanto a peça sobe no fecho (m): a câmera precisa ficar abaixo da viga

// --- close real da viga das garagens (referência do quadro final do fecho) ----------------------------------------
// Números de tomadas.mjs → obrasClose() e da viga F06-V05 (modelo/garagens.mjs) em 06/12/2026: topo do pilar em
// (43,19; 2,4004; −78,0429), viga de 4,74 m em balanço para +X (fileira F06: profundidade 4,49 m + beiral 0,35 − 0,10)
// com caimento de 5 % sobre 4,84 m em 4,49 m. Se o close de Obras mudar, atualize aqui.
const VIGA = { pilar: [43.19, 2.4004266, -78.042857], comprimento: 4.74, caimento: Math.atan(0.05 * 4.84 / 4.49) };
const OBRAS = {
  ponta: [VIGA.pilar[0] + VIGA.comprimento * Math.cos(VIGA.caimento), VIGA.pilar[1] - 0.075 - VIGA.comprimento * Math.sin(VIGA.caimento), VIGA.pilar[2]], // centro da seção na ponta
  caimento: THREE.MathUtils.radToDeg(VIGA.caimento), // graus (a viga desce para a ponta)
  pos: [48.44, 1.886413, -77.762857], alvo: [47.92, 2.036413, -78.032857], fov: 24, abertura: 0.01, vinheta: 0.12,
  sol: { claro: [0.79831, 0.58779, 0.13120], escuro: [-0.77497, 0.12187, 0.62014] }, // luz.mjs (direção para o sol)
};
// Base da ponta: u = eixo da viga para fora, v = "para cima" da seção, w = u × v (lado da câmera).
const ALFA = rad(OBRAS.caimento);
const BASE_OBRAS = [v3([Math.cos(ALFA), -Math.sin(ALFA), 0]), v3([Math.sin(ALFA), Math.cos(ALFA), 0]), v3([0, 0, 1])];
const naBase = (d) => BASE_OBRAS.map((e) => e.dot(d));
const REL = {
  cam: naBase(v3(OBRAS.pos).sub(v3(OBRAS.ponta))),
  alvo: naBase(v3(OBRAS.alvo).sub(v3(OBRAS.ponta))),
  sol: { claro: naBase(v3(OBRAS.sol.claro)), escuro: naBase(v3(OBRAS.sol.escuro)) },
};
// Na peça (local, antes do caimento), a mesma base é (+X, +Y, +Z) com origem no centro da face da ponta +X.
const PONTA = [X_PONTA, PERFIL.altura / 2, 0];
const naPeca = (r) => [PONTA[0] + r[0], PONTA[1] + r[1], PONTA[2] + r[2]];

/** Números do casamento com o close real da viga, para a peça da bancada da sala da zeladora (modelo/bancada.mjs). */
export const CASAMENTO = { PERFIL, REL, ALFA, OBRAS, X_PONTA, PARAFUSOS, Y_ABA, ARRUELA, PORCA, PSI_REPOUSO };

export const ESTUDIO = {
  chave: { az: -42, el: 50, disco: 0.06 },
  recorte: { az: 98, el: 22 },     // por trás e à direita: desenha a alma e a aba do lado da câmera do repouso
  ciclorama: { fundo: -2.9, raio: 0.8, largura: 60, altura: 14, frente: 3 }, // largo e alto: o close final olha de lado
  centro: new THREE.Vector3(0.15, 0.08, -0.25), raio: 0.9,
  brilho: [0.2, 0, -1.2],
  ajustes: {},
};

// Transformação da peça no instante t: no fecho ela sobe e assume o caimento da viga; na chegada fica no piso.
function estadoPeca(t, variante) {
  const f = variante === 'fecho' ? t : 0;
  return { subida: SUBIDA * janela(f, 0.03, 0.72), incl: ALFA * janela(f, 0.18, 0.86) };
}
function matrizPeca({ subida, incl }) {
  return new THREE.Matrix4().compose(v3([0, subida, 0]), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, GIRO, -incl)), v3([1, 1, 1]));
}
const MATRIZ_REPOUSO = matrizPeca(estadoPeca(0));
const MATRIZ_FINAL = matrizPeca(estadoPeca(1, 'fecho'));
const mundo = (p, M = MATRIZ_REPOUSO) => v3(p).applyMatrix4(M).toArray();
export const SOMBRA = { centro: v3(mundo([X_MEIO, 0.08, 0])), raio: 1.1 }; // a barra inteira e a chave

// --- materiais ----------------------------------------------------------------------------------------------------
function materiais(ambiente, cores, tema) {
  return {
    // `aco` da biblioteca do condomínio (modelo/materiais.mjs): mesmos parâmetros, para o reflexo casar no corte.
    aco: new THREE.MeshStandardMaterial({ name: 'aco', color: cores.estrutura ?? COR_ESTRUTURA, roughness: 0.45, metalness: 0.5, envMap: ambiente }),
    // no escuro o cromo reflete um estúdio quase preto: mais reflexo para a chave não virar silhueta
    cromo: new THREE.MeshStandardMaterial({ name: 'cromo', color: '#dfe2e6', roughness: 0.1, metalness: 1, envMap: ambiente, envMapIntensity: tema === 'escuro' ? 1.7 : 0.8 }),
    zinco: new THREE.MeshStandardMaterial({ name: 'zinco', color: '#c7cdd3', roughness: 0.3, metalness: 1, envMap: ambiente }),
    rosca: new THREE.MeshStandardMaterial({ name: 'zinco-rosca', color: '#bfc5cb', roughness: 0.36, metalness: 1, envMap: ambiente }),
  };
}

// --- montagem -----------------------------------------------------------------------------------------------------
function trechoPerfil(m) {
  const { altura, largura, aba, alma, chanfro } = PERFIL;
  const g = new THREE.ExtrudeGeometry(perfilI(altura, largura, aba, alma, chanfro), { depth: L, bevelEnabled: false, steps: 1 });
  g.rotateY(Math.PI / 2);           // extrusão (+Z) vira +X; largura da aba em Z
  g.translate(X_PONTA - L, altura / 2, 0);
  const malha = new THREE.Mesh(g, m.aco);
  malha.name = 'perfil-I'; malha.castShadow = true; malha.receiveShadow = true;
  return malha;
}

function conjuntoParafuso(m) {
  const g = new THREE.Group();
  const add = (geo, mat, nome, y) => { const o = new THREE.Mesh(geo, mat); o.name = nome; o.position.y = y; o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  add(arruela(), m.zinco, 'arruela', Y_ABA);
  const p = add(porca(), m.zinco, 'porca', Y_ABA + ARRUELA);
  add(rosca({ y0: Y_ABA - 0.004, y1: Y_ABA + ARRUELA + PORCA + 0.0075 }), m.rosca, 'rosca', 0);
  // por baixo da aba: arruela e cabeça (chanfro para baixo, face de apoio contra a arruela)
  const yBaixo = Y_ABA - PERFIL.aba - ARRUELA;
  add(arruela(), m.zinco, 'arruela-baixo', yBaixo);
  const cab = add(cabecaParafuso(), m.zinco, 'cabeca', yBaixo);
  cab.rotation.x = Math.PI;
  return { grupo: g, porca: p };
}

export function montar({ tema, set, cores = {} }) {
  const m = materiais(set.ambiente, cores, tema);
  const grupo = new THREE.Group(); grupo.name = 'estudio-manutencoes';
  const peca = new THREE.Group(); peca.name = 'peca';
  grupo.add(peca);
  peca.add(trechoPerfil(m));

  const conjuntos = PARAFUSOS.map((p, k) => {
    const c = conjuntoParafuso(m);
    c.grupo.position.set(p.x, 0, p.z); c.grupo.name = `parafuso-${k + 1}`;
    peca.add(c.grupo);
    return c;
  });
  conjuntos[1].porca.rotation.y = rad(17);

  // chave: estria centrada no eixo do primeiro parafuso, à meia altura da porca
  const chave = new THREE.Mesh(chaveCombinada(), m.cromo);
  chave.name = 'chave-combinada'; chave.castShadow = chave.receiveShadow = true;
  const pivo = new THREE.Group(); pivo.name = 'chave-pivo';
  pivo.position.set(PARAFUSOS[0].x, Y_ABA + ARRUELA + PORCA / 2, PARAFUSOS[0].z);
  pivo.add(chave);
  peca.add(pivo);

  // luz: no fecho a principal gira até a direção do sol do close real, relativa à ponta da viga
  const L0 = { dir: set.luz.dSol.clone(), sol: set.luz.sol.intensity, cor: set.luz.sol.color.clone(), recorte: set.luz.recorte.intensity, retorno: set.luz.retorno.intensity };
  // preenchimento (céu do estúdio) com fator: no close final do tema claro ele baixa (a sombra sob a aba fica funda
  // como a da viga real); no escuro ele sobe (o céu do anoitecer clareia a viga real por baixo)
  const radiancia = set.luz.radiancia;
  let fatorCeu = 1;
  set.luz.radiancia = (d) => radiancia(d).multiplyScalar(fatorCeu);
  const dFinal = v3(REL.sol[tema] ?? REL.sol.claro).transformDirection(MATRIZ_FINAL);
  const corFinal = new THREE.Color(tema === 'escuro' ? '#ffc79a' : '#fff3e2'); // tom do sol de luz.mjs (escuro: amaciado)
  const forcaFinal = tema === 'escuro' ? 3.2 : 3.3;

  // fundo do close final: poça de luz macia na parede do ciclorama atrás da seção (o céu claro / azul do close real
  // fica atrás da viga; aqui o fundo infinito ganha valor no mesmo lugar). Fora do cone a peça não é atingida.
  const cf = cameraFinal(), eixo = v3(cf.alvo).sub(v3(cf.pos));
  const naParede = v3(cf.pos).addScaledVector(eixo, (ESTUDIO.ciclorama.fundo - cf.pos[2]) / eixo.z).add(v3([0, 0.3, 0]));
  const fundoFecho = new THREE.SpotLight(tema === 'escuro' ? set.corSetor : '#ffffff', 0, 0, rad(48), 1, 0);
  fundoFecho.name = 'fundo-fecho'; fundoFecho.castShadow = false;
  fundoFecho.position.copy(naParede).add(v3([-0.2, 1.3, 1.5])); fundoFecho.target.position.copy(naParede);
  grupo.add(fundoFecho, fundoFecho.target);
  const FUNDO = tema === 'escuro' ? { forca: 14, ceu: 2.2, ponta: 1.1 } : { forca: 2.6, ceu: 0.55, ponta: 0 };
  // tema escuro: no close real a face da ponta fica azulada (céu do anoitecer); aqui, a cor do setor rebatida nela
  const luzPonta = new THREE.DirectionalLight(set.corSetor, 0);
  luzPonta.name = 'ponta-fecho'; luzPonta.castShadow = false;
  luzPonta.position.copy(v3(naPeca([0.9, 0.35, -0.45])).applyMatrix4(MATRIZ_FINAL)); luzPonta.target.position.copy(v3(PONTA).applyMatrix4(MATRIZ_FINAL));
  grupo.add(luzPonta, luzPonta.target);

  function animar(t, variante, { luz }) {
    const e = estadoPeca(t, variante);
    peca.position.set(0, e.subida, 0);
    peca.rotation.set(0, GIRO, -e.incl);
    // chegada: a chave dá o último aperto (a porca gira junto) enquanto a câmera chega; no fecho fica em repouso
    const u = variante === 'fecho' ? 1 : suave5(t);
    pivo.rotation.y = rad(180 + PSI_REPOUSO + APERTO * (1 - u)); // cabo da estria para −X; o giro diminui: horário
    conjuntos[0].porca.rotation.y = pivo.rotation.y;               // a estria de 12 pontos abraça a porca
    // fecho: a luz principal gira para a direção do sol da tomada real (relativa à ponta) e o recorte baixa
    const w = variante === 'fecho' ? janela(t, 0.1, 0.9) : 0;
    luz.dSol.copy(L0.dir).lerp(dFinal, w).normalize();
    luz.sol.intensity = mix(L0.sol, forcaFinal, w);
    luz.sol.color.copy(L0.cor).lerp(corFinal, w);
    luz.recorte.intensity = L0.recorte * (1 - 0.7 * w);
    fatorCeu = mix(1, FUNDO.ceu, w);
    fundoFecho.intensity = FUNDO.forca * w;
    luzPonta.intensity = FUNDO.ponta * w;
    luz.retorno.intensity = L0.retorno * (1 - 0.6 * w);
  }

  return {
    grupo, animar,
    cobertura: [
      { id: 'estudio-manutencoes-perfil', nome: 'Barra de 2 m do perfil I da cobertura das vagas (seção e chanfro iguais à viga do modelo)', status: 'provisorio', fonte: '—', obs: 'mesma seção de modelo/garagens.mjs, que é provisória (parametros_status da cobertura das vagas); acabamento estimado (FOT: cor)' },
      { id: 'estudio-manutencoes-fixacao', nome: 'Chave combinada 24 mm, parafusos M16, porcas e arruelas', status: 'sem_fonte', fonte: '—', obs: 'peças genéricas de catálogo, sem relação com um serviço real' },
    ],
    resumo: { fecho: { retrato: dadosFecho(3 / 4), paisagem: dadosFecho(16 / 9) } },
  };
}

// --- câmera -------------------------------------------------------------------------------------------------------
const direcaoCabo = (psi) => [-Math.cos(rad(psi)), 0, Math.sin(rad(psi))];
// Pontos que o enquadramento de repouso precisa conter: a ponta, os primeiros 60 cm da barra e a chave (o resto da
// barra foge para o fundo, desfocado).
function pontosPeca() {
  const pts = [];
  for (const x of [X_PONTA - 0.6, X_PONTA]) for (const y of [0, PERFIL.altura]) for (const z of [-PERFIL.largura / 2, PERFIL.largura / 2]) pts.push(mundo([x, y, z]));
  const d = direcaoCabo(PSI_REPOUSO), yC = Y_ABA + ARRUELA + PORCA / 2, p = PARAFUSOS[0];
  for (const k of [-0.022, 0.252 + 0.028]) pts.push(mundo([p.x + d[0] * k, yC, p.z + d[2] * k]));
  pts.push(mundo([p.x, Y_ABA + 0.025, p.z]));
  return pts;
}

const ALVO = [0, 0.085, 0.0];
const REPOUSO = {
  retrato: { az: -8, el: 24, fov: 30 },
  paisagem: { az: -2, el: 21, fov: 26 },
};
const cache = new Map();
function repouso(formato, aspecto) {
  const k = `${formato}:${aspecto.toFixed(3)}`;
  if (!cache.has(k)) {
    const r = REPOUSO[formato];
    const e = enquadrar({ pontos: pontosPeca(), alvo: ALVO, az: r.az, el: r.el, fov: r.fov, aspecto, area: AREA[formato] });
    cache.set(k, { ...r, alvo: ALVO, R: e.R, desvio: e.desvio });
  }
  return cache.get(k);
}

export function pose(t, formato, aspecto, variante) {
  const r = repouso(formato, aspecto);
  if (variante === 'fecho') return poseFecho(t, r);
  // chegada: abre perto da porca, com a chave terminando o aperto, e recua em arco até a peça inteira
  const p = PARAFUSOS[0], nPorca = mundo([p.x, Y_ABA + 0.012, p.z]);
  const ini = { az: r.az - 30, el: r.el + 17, R: r.R * 0.34, alvo: nPorca, fov: r.fov, desvio: [0, -0.04] };
  const meio = { az: r.az - 11, el: r.el + 6, R: r.R * 0.72, alvo: mix3(nPorca, ALVO, 0.65), fov: r.fov, desvio: r.desvio.map((d) => d * 0.7) };
  const u = suave5(t);
  const q = poseDeChaves([ini, meio, r], u);
  const foco = profundidade(q.pos, q.alvo, mix3(nPorca, [ALVO[0], ALVO[1] + 0.05, ALVO[2]], u));
  return { ...q, dof: { foco, abertura: mix(0.0018, 0.0009, u) }, perto: 0.01, longe: 20, exposicao: 1, vinheta: 0.14 };
}

/** Câmera do quadro final do fecho (mundo): a do close real, transportada para a ponta da peça. */
function cameraFinal() {
  return { pos: mundo(naPeca(REL.cam), MATRIZ_FINAL), alvo: mundo(naPeca(REL.alvo), MATRIZ_FINAL), fov: OBRAS.fov };
}

function poseFecho(t, r) {
  const fim = cameraFinal();
  const Mt = matrizPeca(estadoPeca(t, 'fecho'));
  const P0 = orbitar(r.alvo, r.az, r.el, r.R);
  const u = suave5(t);
  // trajetória: aproxima-se pela frente da ponta e desce para baixo da viga enquanto a peça sobe
  const passagem = mix3(P0, fim.pos, 0.55); passagem[1] = mix(P0[1], fim.pos[1], 0.42);
  const pos = catmull([P0, passagem, fim.pos], u);
  // alvo: do miolo da peça para o centro da ponta, acompanhando a peça que sobe
  const miolo = mundo(v3(r.alvo).applyMatrix4(MATRIZ_REPOUSO.clone().invert()).toArray(), Mt);
  const ponta = mundo(naPeca(REL.alvo), Mt);
  const alvo = mix3(miolo, ponta, janela(t, 0, 0.9));
  const fov = mix(r.fov, fim.fov, u);
  const desvio = r.desvio.map((d) => d * (1 - janela(t, 0, 0.75)));
  const foco = profundidade(pos, alvo, alvo);
  const dof = { foco, abertura: mix(0.0009, OBRAS.abertura, janela(t, 0.3, 1)) };
  const sombra = { centro: v3(mundo([mix(X_MEIO, X_PONTA - 0.25, u), 0.075, 0], Mt)), raio: mix(1.1, 0.4, u) };
  return { pos, alvo, fov, desvio, dof, sombra, perto: mix(0.01, 0.02, u), longe: 20, exposicao: 1, vinheta: mix(0.14, OBRAS.vinheta, u) };
}
const mix3 = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

/** Dados do quadro final do fecho (para conferir o casamento com o close da viga real). */
export function dadosFecho(aspecto = 3 / 4) {
  const c = cameraFinal();
  const cam = new THREE.PerspectiveCamera(c.fov, aspecto, 0.01, 10);
  cam.position.fromArray(c.pos); cam.lookAt(v3(c.alvo)); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const tela = (p) => { const q = v3(mundo(p, MATRIZ_FINAL)).project(cam); return [+((q.x + 1) / 2).toFixed(3), +((1 - q.y) / 2).toFixed(3)]; };
  const { altura: h, largura: b } = PERFIL, x = X_PONTA;
  const cantos = [[x, h, -b / 2], [x, h, b / 2], [x, 0, b / 2], [x, 0, -b / 2]].map(tela); // aba de cima (trás, frente), de baixo
  const a0 = tela([x, 0.012, 0]), a1 = tela([x, h - 0.012, 0]);
  const almaGraus = Math.atan2(-(a1[1] - a0[1]) / aspecto, a1[0] - a0[0]) * 180 / Math.PI;
  const r3 = (v) => v.map((n) => +n.toFixed(4));
  return {
    camera: { pos: r3(c.pos), alvo: r3(c.alvo), fov: c.fov, abertura: OBRAS.abertura, foco: +v3(c.pos).distanceTo(v3(c.alvo)).toFixed(4) },
    relativoPonta: { camera: r3(REL.cam), alvo: r3(REL.alvo), base: 'u = eixo para fora da ponta, v = alto da seção, w = lado da câmera' },
    secaoNaTela: { abaDeCima: [cantos[0], cantos[1]], abaDeBaixo: [cantos[3], cantos[2]], almaGraus: +almaGraus.toFixed(1) },
    luz: { claro: r3(REL.sol.claro), escuro: r3(REL.sol.escuro) },
  };
}
