// Câmeras nomeadas da Central 360°. O MESMO módulo serve ao render (pré-render do modo leve) e ao modo 3D interativo,
// para que posição, perspectiva e enquadramento coincidam nas duas versões.
//
//   orbita            t ∈ [0, 1) → giro de 360° em torno do conjunto (t = 0 é a vista aérea inicial; 1 ≡ 0, sem salto)
//   explorar          t ∈ [0, 1] → da vista aérea, aproxima os blocos e desce entre os blocos 03 e 04 ao nível dos olhos
//   chegada-obras     t ∈ [0, 1] → da vista aérea à fileira de vagas cobertas F18 (via entre os blocos 03 e 04)
//   obras-revelar     t ∈ [0, 1] → do close na aresta chanfrada de uma viga da F18 ao recuo que revela a fileira
//   chegada-juridico  t ∈ [0, 1] → da vista aérea à volumetria dos 4 blocos (repouso do Jurídico)
//   chegada-administrativo / chegada-manutencoes   t ∈ [0, 1] → trecho comum das salas: da revelação (A), pela
//                     circulação, alinha com a porta, atravessa o vão e pousa na sala (chegadas.mjs). Administrativo =
//                     sala da ADMINISTRAÇÃO no bloco de Apoios; Manutenções = antiga sala de TELECOM, base da zeladora
//   chegada-<setor>-de-NN   arco da vista NN da órbita (0, 5, …, 55) até a revelação A da sala (modo leve)
//   fecho-bancada     t ∈ [0, 1] → do repouso da sala da zeladora ao close da ponta do retalho de perfil na bancada
//                     (o mesmo enquadramento relativo do close da viga em obras-revelar t = 0: corte seco)
//   percurso          t ∈ [0, 1] → câmera C: a pé (1,60 m), do portão de pedestres pela guarita e pelo passeio do muro
//                     frontal até o portão da piscina (só pisos pavimentados da F01; colisões em scripts/cena360/colisoes.mjs)
//   juridico-B<n>-<frente|fundos>      repouso: um bloco, uma face (os outros blocos — e, nos fundos a oeste, as torres
//                                      vizinhas — saem de cena: `ocultar`)
//   juridico-ir-B<n>-<frente|fundos>   t ∈ [0, 1] → do repouso do Jurídico até essa vista
// Formatos: 'retrato' (celular; quadro 3:4 na web e 9:16 no mestre vertical) e 'paisagem' (16:9).
import * as THREE from 'three';
import { criarRelevo } from './modelo/geo.mjs';
import { aproximacao, poseRevelacao, chegadaDesde, planoArco, duracaoAproximacao, suave as suaveC } from './chegadas.mjs';
import { cameraFecho } from './modelo/bancada.mjs';

export const CENTRO = [44.3, 7, -60];   // centro do lote, a meia altura útil
// Pontos que precisam caber no quadro: lote com os passeios (y = 0) e o topo das torres. Substituídos pelos dados em
// configurarTomadas(dados); o padrão é a poligonal da F01.
let PONTOS = [[-3, -122], [91.6, -100], [91.6, 3], [-3, 3]].map(([x, z]) => [x, 0, z]);
let DADOS = null, RELEVO = () => 0, ANCORAS = null;
/** Âncoras da cena montada (vigas da cobertura etc.): o render e o 3D interativo chamam depois de montar a cena. */
export function definirAncoras(a) { ANCORAS = a; }
export function configurarTomadas(dados) {
  DADOS = dados;
  RELEVO = criarRelevo(dados.niveis, dados.sistema?.cota_referencia ?? 580);
  const lote = dados.lote.poligono, c = lote.reduce((a, p) => [a[0] + p[0] / lote.length, a[1] + p[1] / lote.length], [0, 0]);
  PONTOS = lote.map(([x, z]) => { const dx = x - c[0], dz = z - c[1], d = Math.hypot(dx, dz); return [x + dx / d * 4, 0, z + dz / d * 4]; });
  for (const t of dados.torres) for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) PONTOS.push([t.x + sx * t.lx / 2, 27.5, t.z + sz * t.lz / 2]);
  for (const k of Object.keys(ajustes)) delete ajustes[k];
}

// Área livre para o condomínio em cada formato (fração da tela), deixando espaço para a interface por cima.
export const AREA = {
  // phi0: ângulo da vista inicial (0 = da Avenida das Indústrias olhando para os fundos; 90 = da Rua Almerinda)
  // retrato: o condomínio ocupa a metade de cima; a de baixo fica para a lista dos setores (vidro por cima da cena)
  retrato: { x0: -0.02, x1: 1.02, y0: 0.05, y1: 0.50, fov: 32, elev: 42, phi0: 12 },
  paisagem: { x0: 0.06, x1: 0.94, y0: 0.08, y1: 0.74, fov: 28, elev: 34, phi0: 68 },
  // mestres de inspeção (sem interface por cima): plano geral vertical e horizontal ocupando o quadro
  vertical: { x0: 0.04, x1: 0.96, y0: 0.16, y1: 0.84, fov: 32, elev: 44, phi0: 40 },
  mestre: { x0: 0.08, x1: 0.92, y0: 0.10, y1: 0.86, fov: 28, elev: 32, phi0: 68 },
};

const v3 = (a) => new THREE.Vector3(...a);
const rad = THREE.MathUtils.degToRad;

function camOrbita(phiGraus, elev, R) {
  const p = rad(phiGraus), e = rad(elev);
  return [CENTRO[0] + R * Math.cos(e) * Math.sin(p), CENTRO[1] + R * Math.sin(e), CENTRO[2] - R * Math.cos(e) * Math.cos(p)];
}

/** Ajusta distância e descentramento de lente para o conjunto caber na área livre (constante ao longo do giro). */
const ajustes = {};
function ajuste(formato, aspecto) {
  const k = `${formato}:${aspecto.toFixed(3)}`;
  if (ajustes[k]) return ajustes[k];
  const A = AREA[formato];
  const cam = new THREE.PerspectiveCamera(A.fov, aspecto, 1, 5000);
  const pts = PONTOS.map((p) => v3(p));
  const medir = (R, phi) => {
    cam.position.set(...camOrbita(phi, A.elev, R)); cam.lookAt(v3(CENTRO)); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
    for (const p of pts) { const q = p.clone().project(cam); const x = (q.x + 1) / 2, y = (1 - q.y) / 2; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { x0, x1, y0, y1 };
  };
  // Distância e descentramento ajustados EXATAMENTE em 72 ângulos (5°) e interpolados por spline periódica
  // (Catmull-Rom circular): o conjunto ocupa a área livre em qualquer ângulo e não há salto entre 359° e 0°.
  const N = 72, Rs = [], Dx = [], Dy = [];
  for (let i = 0; i < N; i++) {
    const phi = A.phi0 + i * 360 / N;
    let R = 200;
    for (let it = 0; it < 30; it++) { const b = medir(R, phi); R *= Math.max((b.x1 - b.x0) / (A.x1 - A.x0), (b.y1 - b.y0) / (A.y1 - A.y0)) ** 0.9; }
    R *= 1.02; // folga de 2 %
    const b = medir(R, phi);
    Rs.push(R); Dx.push((b.x0 + b.x1) / 2 - (A.x0 + A.x1) / 2); Dy.push((b.y0 + b.y1) / 2 - (A.y0 + A.y1) / 2);
  }
  const periodica = (v) => (t) => {
    const u = ((((t % 1) + 1) % 1) * N), i = Math.floor(u), f = u - i;
    const p0 = v[(i - 1 + N) % N], p1 = v[i % N], p2 = v[(i + 1) % N], p3 = v[(i + 2) % N];
    return 0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f);
  };
  const fR = periodica(Rs), fx = periodica(Dx), fy = periodica(Dy);
  return (ajustes[k] = { R: (t) => fR(t), desvio: (t) => [fx(t), fy(t)] });
}

function suave(t) { return t * t * (3 - 2 * t); }
function suave5(t) { return t * t * t * (t * (t * 6 - 15) + 10); }

function catmull(pts, t) {
  const n = pts.length - 1, s = Math.min(n - 1e-6, Math.max(0, t * n)), i = Math.floor(s), u = s - i;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n, i + 2)];
  return p1.map((_, k) => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u * u * u));
}

export const tomadas = {
  orbita: (t, formato, aspecto) => {
    const A = AREA[formato], aj = ajuste(formato, aspecto), u = ((t % 1) + 1) % 1;
    return { fov: A.fov, pos: camOrbita(A.phi0 + u * 360, A.elev, aj.R(u)), alvo: CENTRO, desvio: aj.desvio(u), perto: 5, longe: 2500, exposicao: 1, vinheta: 0.1 };
  },
  // Explorar: parte da vista aérea, aproxima os blocos e desce entre eles até uma câmera baixa (2,1 a 2,5 m do chão, medido em colisoes.mjs), mantendo o
  // horizonte e girando pouco. Retrato: desce na via entre os blocos 03 e 04 olhando para os fundos. Paisagem: entra
  // pela Rua Almerinda e desce na via transversal entre o bloco 01 e a fileira dos blocos 02–04.
  explorar: (t, formato, aspecto) => {
    const ini = tomadas.orbita(0, formato, aspecto), ret = formato === 'retrato';
    // retrato: termina ao nível dos olhos na via entre os blocos 03 e 04, virado para a Fachada 01 do bloco 03 e a
    // fileira coberta F18 (a metade de cima do quadro, visível sobre a lista dos setores, fica com fachadas e coberturas)
    const P = ret ? [ini.pos, [92, 48, -132], [72, 20, -88], [64.2, 6, -64], [63.6, 1.65, -52.5]]
      : [ini.pos, [150, 44, -86], [112, 16, -64], [93, 5, -59], [84.5, 1.65, -58.6]];
    const L = ret ? [ini.alvo, [60, 6, -52], [61, 6, -36], [58.5, 7.5, -32], [57, 8.6, -30]]
      : [ini.alvo, [58, 6, -62], [55, 5, -59.5], [45, 4, -58.6], [30, 4.2, -58.6]];
    const u = suave5(Math.min(1, Math.max(0, t)));
    const fov = THREE.MathUtils.lerp(ini.fov, ret ? 62 : 52, suave(u));
    const desvio = ini.desvio.map((d) => d * (1 - suave(Math.min(1, u * 1.6))));
    const fim = ret ? [62, 0, -45] : [70, 0, -58];
    return { fov, pos: catmull(P, u), alvo: catmull(L, u), desvio, perto: 0.2, longe: 2500, exposicao: 1, vinheta: 0.12,
      sombra: { centro: v3(catmull([[44.3, 0, -55], [56, 0, -58], fim], u)), raio: THREE.MathUtils.lerp(95, 40, u) } };
  },
  'chegada-obras': (t, formato, aspecto) => voo(tomadas.orbita(0, formato, aspecto), obrasRepouso(formato), t, { alto: 30 }),
  'obras-revelar': (t, formato, aspecto) => obrasRevelar(t, formato, aspecto),
  'chegada-juridico': (t, formato, aspecto) => voo(tomadas.orbita(0, formato, aspecto), juridicoRepouso(formato, aspecto), t, { alto: 0 }),
  percurso: (t) => percurso(t),
  'chegada-administrativo': (t, formato) => aproximacao(salaCam('administracao', formato), t),
  'chegada-administrativo-de-manutencoes': (t, formato) => salaParaSala('manutencoes', 'administrativo', formato).pose(t),
  'chegada-manutencoes-de-administrativo': (t, formato) => salaParaSala('administrativo', 'manutencoes', formato).pose(t),
  'chegada-manutencoes': (t, formato) => aproximacao(salaCam('zeladoria', formato), t),
  'fecho-bancada': (t, formato) => fechoBancada(t, formato),
  salas: () => null, // marcador: as tomadas das salas existem (o renderizador confere por este nome)
};

// --- salas (Administrativo e Manutenções) ------------------------------------------------------------------------------
// Pontos de passagem (pos, alvo) da revelação ao pouso, conferidos contra colisão em scripts/cena360/colisoes.mjs. A
// revelação fica alta e oblíqua, mostrando onde a sala está no conjunto; a descida segue a circulação real (corredor de
// 2,20 m entre Apoios e Telecom; faixa leste da Telecom), alinha a câmera à porta, atravessa o vão e acomoda.
export const SETOR_SALA = { administrativo: 'administracao', manutencoes: 'zeladoria' };
const CAMINHOS = {
  administracao: {
    // do alto (sudeste) para a boca leste do corredor entre Apoios e Telecom; pelo meio do corredor (2,20 m) até a
    // frente da P09, onde a câmera vira e se alinha ao vão; atravessa e pousa dentro, olhando a caixa sobre a mesa
    comum: [
      { pos: [80, 21, -106], alvo: [62, 0.5, -94.5] },
      { pos: [71, 7, -97.2], alvo: [62.5, 0.8, -95.2] },
      { pos: [66.6, 1.75, -95.78], alvo: [61.9, 1.0, -94.6] }, // ≥ 1 m do globo do poste da boca do corredor (66,6; −94,7)
      { pos: [63.3, 1.35, -95.3], alvo: [61.7, 1.0, -92.9] },
      { pos: [61.88, 1.22, -95.05], alvo: [61.8, 1.0, -91.6] },
      { pos: [61.84, 1.17, -93.85], alvo: [61.0, 0.85, -91.7] },
    ],
    // pouso: a caixa "Arquivo do mês" na ponta da mesa mais próxima da porta (mobília do modelo do síndico)
    // pouso: a caixa "Arquivo do mês" na ponta da mesa mais próxima da porta, na zona livre do quadro — no computador
    // (no iPhone de 390 × 664, o bloco de texto do Administrativo, com os quatro atalhos em 2 × 2, começa a ~18% da
    // altura do palco e a camada em faixa começa 24 px acima dele: a caixa fica em (0,45; 0,06) do quadro retrato,
    // inteira acima da camada — nítida — e à esquerda da escolha Leve/3D)
    // no terço direito, acima da altura do texto (que fica embaixo à esquerda); no iPhone na faixa de cima (o texto
    // ocupa ~30–72% do palco). Inclinação moderada + lente deslocada (desvio: as verticais ficam retas).
    pouso: { retrato: { pos: [61.75, 1.55, -93.5], alvo: [60.3, 0.0, -91.0], desvio: [0.158, 0.449], fov: 66 },
      paisagem: { pos: [61.7, 1.42, -93.35], alvo: [60.2, 0.15, -90.9], desvio: [-0.14, 0.151], fov: 56 } },
    fov: { retrato: [46, 64], paisagem: [42, 56] }, exposicao: [1, 1.45],
  },
  zeladoria: {
    comum: [
      { pos: [84, 22, -82], alvo: [64.5, 0.6, -97.0] },
      { pos: [73, 8.5, -91.5], alvo: [64.2, 0.9, -97.0] },
      { pos: [67.8, 2.4, -97.6], alvo: [63.5, 1.0, -97.0] },
      { pos: [65.7, 1.15, -97.0], alvo: [61.0, 0.95, -97.0] },
      { pos: [64.3, 1.12, -96.99], alvo: [61.5, 0.9, -96.9] },
    ],
    // iPhone em pé: o pouso fica mais para −Z (para o retalho caber na faixa de cima), e a curva até ele virava para o
    // batente −Z ainda dentro da espessura da parede (0,13 m do alumínio do batente, < 0,20). Um ponto logo depois da
    // parede, no eixo do vão, faz a câmera atravessar a porta pelo meio e só então seguir para o pouso.
    entrada: { retrato: { pos: [64.02, 1.11, -97.05], alvo: [62.0, 0.5, -96.95] } },
    // pouso: o retalho do perfil com a chave na ponta da bancada, na zona livre (como na Administração). A folha da
    // porta abre para dentro encostada na parede +Z, entre a bancada e a porta: de qualquer ponto do lado da porta ela
    // fica à ESQUERDA da bancada — justamente o lado do texto. Por isso a lente é mais fechada (40° / 50°: ~28 mm no
    // computador, ~38 mm no iPhone em pé), o
    // olho a 1,50–1,60 m do piso a ~1,2 m da ponta, e a folha (e o tripé do refletor) ficam fora do quadro; atrás do
    // texto sobram a parede lisa e a base da bancada (computador) ou o piso (iPhone). Busca por projeção + provas
    // renderizadas (relatório, §2).
    pouso: { retrato: { pos: [63.85, 1.1, -97.6], alvo: [62.315, -0.018, -96.972], desvio: [0, 0.217], fov: 50 },
      paisagem: { pos: [63.75, 1.0, -97.45], alvo: [62.162, 0.155, -96.576], desvio: [0, 0.159], fov: 40 } },
    fov: { retrato: [46, 74], paisagem: [42, 64] }, exposicao: [1, 1.45],
  },
};
const cacheSala = new Map();
/** Sala pronta para chegadas.mjs: dados (dados.salas) + caminho da câmera do formato. */
export function salaCam(nome, formato = 'paisagem') {
  const k = `${nome}:${formato}`;
  if (cacheSala.has(k)) return cacheSala.get(k);
  const d = DADOS?.salas?.[nome], c = CAMINHOS[nome];
  if (!d || !c) throw new Error(`sala sem dados: ${nome}`);
  const [a, b] = [d.porta.a, d.porta.b], meio = [(a[0] + b[0]) / 2, d.piso_y + 1.05, (a[1] + b[1]) / 2];
  const normal = { '-Z': [0, 0, -1], '+Z': [0, 0, 1], '-X': [-1, 0, 0], '+X': [1, 0, 0] }[d.porta.face];
  const centro = d.comodo.reduce((s2, p) => [s2[0] + p[0] / d.comodo.length, s2[1] + p[1] / d.comodo.length], [0, 0]);
  const pouso = c.pouso[formato] ?? c.pouso.paisagem, fov = c.fov[formato] ?? c.fov.paisagem;
  const sala = {
    nome, caminho: [...c.comum, ...(c.entrada?.[formato] ? [c.entrada[formato]] : []), { pos: pouso.pos, alvo: pouso.alvo }], fov: [fov[0], pouso.fov ?? fov[1]], exposicao: c.exposicao, desvioPouso: pouso.desvio ?? [0, 0],
    porta: { id: d.porta.id, centro: meio, normal },
    sombra: { centro: v3([centro[0], d.piso_y, centro[1]]), raio: 14 },
  };
  cacheSala.set(k, sala);
  return sala;
}
/**
 * Chegada à sala do setor a partir de uma pose qualquer (3D em alta): { duracao, pose(t) }. `opcoes.origem`: o setor
 * cuja sala a câmera ocupa agora (sai pela porta antes do arco); `opcoes.quadro`: conversão das poses da sala para a
 * convenção de `de` (janela visível do palco no 3D em alta).
 */
export function chegadaSalaDesde(setor, de, formato, { origem = null, quadro, livre = false } = {}) {
  const o = origem && SETOR_SALA[origem] && origem !== setor ? salaCam(SETOR_SALA[origem], formato) : null;
  return chegadaDesde(salaCam(SETOR_SALA[setor], formato), de, { origem: o, quadro, livre });
}
/** Pose da aproximação de uma sala no parâmetro u (0 = revelação, 1 = pouso): saída de ré e retomada no 3D em alta. */
export function poseAproximacao(setor, u, formato) { return aproximacao(salaCam(SETOR_SALA[setor], formato), u); }
/** Trajeto de uma sala para a outra (saída pela porta + arco entre as revelações + aproximação): { duracao, pose }. */
const cacheSS = new Map();
export function salaParaSala(origem, destino, formato = 'paisagem') {
  const k = `${origem}>${destino}:${formato}`;
  if (!cacheSS.has(k)) cacheSS.set(k, chegadaSalaDesde(destino, aproximacao(salaCam(SETOR_SALA[origem], formato), 1), formato, { origem }));
  return cacheSS.get(k);
}
/** Duração (s) do trecho comum de uma sala (revelação → porta → pouso). */
export const duracaoChegadaSala = (setor, formato = 'paisagem') => duracaoAproximacao(salaCam(SETOR_SALA[setor], formato));
/** Duração do arco de uma vista da órbita até a revelação (modo leve: quantos quadros tem cada arco). */
export function duracaoArcoSala(setor, i, formato, aspecto) { return planoArco(tomadas.orbita(i / 60, formato, aspecto), poseRevelacao(salaCam(SETOR_SALA[setor], formato))).duracao; }

/** Fecho: do repouso da sala da zeladora ao close da ponta do retalho (mesmo enquadramento relativo do close da viga). */
function fechoBancada(t, formato) {
  const sala = salaCam('zeladoria', formato), rep = aproximacao(sala, 1), d = DADOS.salas.zeladoria;
  const fim = cameraFecho(d.piso_y);
  const u = suave5(Math.min(1, Math.max(0, t)));
  // aproxima-se pelo corredor, baixa até a altura da ponta e gira para o lado de fora da seção
  // ponto do meio: um pouco para o lado da porta (+X), longe dos armários de telecom da parede −Z
  const meio = [fim.pos[0] + 0.38, (rep.pos[1] + fim.pos[1]) / 2, (rep.pos[2] + fim.pos[2]) / 2 - 0.05];
  const pos = catmull([rep.pos, meio, fim.pos], u);
  const alvo = lerp3(rep.alvo, fim.alvo, suaveC(Math.min(1, u * 1.15)));
  const dist = Math.hypot(pos[0] - alvo[0], pos[1] - alvo[1], pos[2] - alvo[2]);
  const dv = rep.desvio ?? [0, 0]; // da composição do pouso (lente deslocada) ao close centrado da viga
  return { fov: THREE.MathUtils.lerp(rep.fov, fim.fov, u), pos, alvo, desvio: [dv[0] * (1 - u), dv[1] * (1 - u)], perto: THREE.MathUtils.lerp(0.05, 0.02, u), longe: 200,
    exposicao: THREE.MathUtils.lerp(rep.exposicao, 1, u), vinheta: THREE.MathUtils.lerp(rep.vinheta, fim.vinheta, u),
    dof: { foco: dist, abertura: THREE.MathUtils.lerp(0.0, fim.abertura, suaveC(Math.min(1, Math.max(0, (u - 0.3) / 0.7)))) },
    sombra: { centro: v3(fim.ponta), raio: THREE.MathUtils.lerp(4, 0.6, u) }, portas: rep.portas, luzTrabalho: u };
}

// --- câmera C: percurso ao nível dos olhos ---------------------------------------------------------------------------
// Pontos (x, z) sobre pisos pavimentados da F01: ilha da guarita (calc_int_guarita) → passeio da frente
// (calc_int_frente) → travessia da via de entrada (pista_03) → passeio junto ao muro frontal (piso_04_a/c, entre o
// abrigo de telecom e o muro) → piso do lazer (lazer_piso_03_b, a leste dos apoios, contornando o poste baixo) →
// diante do portão da piscina.
const PERCURSO = [[41.5, -105.6], [41.6, -102.6], [43.4, -100.2], [46.5, -99.5], [50.5, -99.4], [55, -99.4], [62.4, -99.45],
  [65.1, -98.9], [65.4, -96.7], [67.15, -94.75], [67.2, -91.6], [68.4, -88.75], [71, -88.5]];
const OLHO = 1.6;
let tabelaPercurso = null;
function percurso(t) {
  if (!tabelaPercurso) {
    // amostragem densa para andar com velocidade constante (parâmetro por comprimento de arco)
    const pts = [], acum = [0];
    for (let i = 0; i <= 600; i++) { const q = catmull(PERCURSO, i / 600); if (i) acum.push(acum[i - 1] + Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1])); pts.push(q); }
    tabelaPercurso = { pts, acum, L: acum[600] };
  }
  const { pts, acum, L } = tabelaPercurso;
  const em = (s) => {
    s = Math.min(L, Math.max(0, s));
    let i = 1; while (i < acum.length - 1 && acum[i] < s) i++;
    const f = (s - acum[i - 1]) / Math.max(1e-9, acum[i] - acum[i - 1]);
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
  };
  // chão suavizado (média de três pontos do relevo) para a altura dos olhos não tremer
  const chao = (s) => { const a = em(s - 1.5), b = em(s), c = em(s + 1.5); return (RELEVO(...a) + RELEVO(...b) + RELEVO(...c)) / 3; };
  const s = suave(Math.min(1, Math.max(0, t))) * L;
  const [x, z] = em(s);
  const pos = [x, chao(s) + OLHO, z];
  // olhar 11 m à frente no próprio caminho (paredes próximas ficam na periferia); nos 16 m finais, vira para a
  // piscina (por cima do gradil de 1,10)
  const [ax, az] = em(s + 11);
  const frente = [ax, chao(s + 11) + OLHO - 0.1, az];
  // na saída do portão, olha reto para dentro do lote (a guarita fica de lado) e só depois acompanha o caminho
  const dentro = [41.2, chao(0) + OLHO - 0.1, -90];
  const piscina = [79, RELEVO(79, -80) + 0.6, -80];
  const w0 = suave(Math.min(1, s / 7)), w = suave(Math.min(1, Math.max(0, (s - (L - 16)) / 16)));
  return { fov: 55, pos, alvo: lerp3(lerp3(dentro, frente, w0), piscina, w), perto: 0.1, longe: 1500, exposicao: 1, vinheta: 0.12,
    sombra: { centro: v3([x, 0, z]), raio: 45 } };
}

// --- trajetórias auxiliares -----------------------------------------------------------------------------------------
const lerp3 = (a, b, u) => a.map((v, k) => v + (b[k] - v) * u);
/** Voo suave entre duas poses (posição por curva com um ponto alto opcional, alvo e fov interpolados). */
function voo(a, b, t, { alto = 0 } = {}) {
  const u = suave5(Math.min(1, Math.max(0, t)));
  const meio = lerp3(a.pos, b.pos, 0.5); meio[1] = Math.max(meio[1], Math.max(a.pos[1], b.pos[1]) * 0.6 + alto * 0);
  const pos = catmull([a.pos, lerp3(a.pos, meio, 0.66), lerp3(meio, b.pos, 0.5), b.pos], u);
  const da = a.desvio ?? [0, 0], db = b.desvio ?? [0, 0];
  return { ...b, fov: THREE.MathUtils.lerp(a.fov, b.fov, u), pos, alvo: lerp3(a.alvo, b.alvo, suave(u)), desvio: [da[0] + (db[0] - da[0]) * u, da[1] + (db[1] - da[1]) * u],
    sombra: b.sombra && a.sombra ? { centro: v3(a.sombra.centro?.toArray?.() ?? [44.3, 0, -55]).lerp(b.sombra.centro, u), raio: THREE.MathUtils.lerp(a.sombra.raio ?? 95, b.sombra.raio, u) } : b.sombra,
    ocultar: u > 0.5 ? b.ocultar : a.ocultar };
}

/** Distância e descentramento para que `pontos` caibam em `area` olhando na direção `dir` para `alvo`. */
function enquadrar({ pontos, alvo, dir, fov, aspecto, area }) {
  const cam = new THREE.PerspectiveCamera(fov, aspecto, 0.5, 5000), d = v3(dir).normalize(), al = v3(alvo), pts = pontos.map((p) => v3(p));
  const medir = (R) => {
    cam.position.copy(al).addScaledVector(d, -R); cam.lookAt(al); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
    for (const p of pts) { const q = p.clone().project(cam); const x = (q.x + 1) / 2, y = (1 - q.y) / 2; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { x0, x1, y0, y1 };
  };
  let R = 60;
  for (let it = 0; it < 30; it++) { const b = medir(R); R *= Math.max((b.x1 - b.x0) / (area.x1 - area.x0), (b.y1 - b.y0) / (area.y1 - area.y0)) ** 0.9; }
  const b = medir(R);
  return { pos: al.clone().addScaledVector(d, -R).toArray(), alvo: al.toArray(), desvio: [(b.x0 + b.x1) / 2 - (area.x0 + area.x1) / 2, (b.y0 + b.y1) / 2 - (area.y0 + area.y1) / 2] };
}

// Obras: fileira F06 (fileiras duplas centrais, de costas para a F05), vista da via a leste — a face das vagas recebe o
// sol da manhã e a luz entra sob a cobertura. A viga do close é a do meio da fileira (âncora F06-V05 de garagens.mjs).
function vigaObras() {
  // âncora da viga do meio da fileira F06 (topo do pilar e sentido do balanço), vinda da cena montada
  const a = ANCORAS?.cobertura?.find((x) => x.id === 'F06-V05');
  const f = DADOS.fileiras.find((x) => x.id === 'F06');
  const sx = a ? a.sentido[0] : 1, xPilar = a ? a.pos[0] : f.x0 + 0.15, z = a ? a.pos[2] : (f.z0 + f.z1) / 2;
  const yTopo = a ? a.pos[1] : RELEVO(xPilar, z) + 2.55;
  const prof = f.x1 - f.x0, queda = ((prof + 0.35) * 0.05) / prof;
  return { z, xPilar, sx, y0: yTopo - 2.55, topo: (x) => yTopo - queda * Math.abs(x - xPilar), ponta: xPilar + sx * 4.75 };
}
function obrasRepouso(formato) {
  const ret = formato === 'retrato', v = vigaObras();
  const y = v.y0;
  return ret
    ? { fov: 50, pos: [50.9, y + 4.2, -104.0], alvo: [44.4, y + 1.6, -84.0], desvio: [0, 0.04], perto: 0.2, longe: 2500, exposicao: 1, vinheta: 0.12, sombra: { centro: v3([46, 0, -84]), raio: 30 } }
    : { fov: 42, pos: [51.2, y + 3.4, -105.0], alvo: [43.0, y + 1.7, -83.0], desvio: [-0.1, 0.02], perto: 0.2, longe: 2500, exposicao: 1, vinheta: 0.12, sombra: { centro: v3([46, 0, -84]), raio: 30 } };
}
/** Close extremo na aresta chanfrada da aba superior da viga (lado iluminado) → recuo até o repouso de Obras. */
export function obrasClose() {
  // a ponta da viga em balanço recebe o sol da manhã de frente: a seção em I e os chanfros das abas brilham
  const v = vigaObras(), yAba = v.topo(v.ponta) - 0.138;
  return { fov: 24, pos: [v.ponta + v.sx * 0.5, yAba - 0.12, v.z + 0.28], alvo: [v.ponta - v.sx * 0.02, yAba + 0.03, v.z + 0.01] };
}
function obrasRevelar(t, formato, aspecto) {
  const fim = obrasRepouso(formato), close = obrasClose(), v = vigaObras();
  const u = Math.min(1, Math.max(0, t)), k = suave5(u);
  const P = [close.pos, [v.ponta + v.sx * 0.9, v.y0 + 2.3, v.z + 1.4], [v.ponta + v.sx * 2.6, v.y0 + 2.9, v.z - 5], fim.pos];
  const L = [close.alvo, [v.ponta - v.sx * 1.2, v.y0 + 2.3, v.z - 0.4], [v.ponta - v.sx * 3.5, v.y0 + 2.0, v.z - 2.5], fim.alvo];
  const dofA = THREE.MathUtils.lerp(0.01, 0, suave(Math.min(1, u * 2.4)));
  const pos = catmull(P, k), alvo = catmull(L, k);
  return { fov: THREE.MathUtils.lerp(close.fov, fim.fov, suave(u)), pos, alvo, desvio: [fim.desvio[0] * k, fim.desvio[1] * k],
    dof: dofA > 0.0005 ? { foco: v3(pos).distanceTo(v3(alvo)), abertura: dofA } : undefined,
    perto: 0.02, longe: 2500, exposicao: 1, vinheta: 0.12, sombra: { centro: v3([46, 0, -84]), raio: THREE.MathUtils.lerp(5, 30, k) } };
}

// Jurídico: a volumetria dos 4 blocos vista da Rua Almerinda (faces de entrada dos blocos 01–03 e fundos do 04).
function juridicoRepouso(formato, aspecto) {
  const ret = formato === 'retrato';
  const area = ret ? { x0: 0.04, x1: 0.96, y0: 0.06, y1: 0.50 } : { x0: 0.30, x1: 0.97, y0: 0.08, y1: 0.86 };
  const pontos = (DADOS?.torres ?? []).flatMap((t) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([sx, sz]) => [[t.x + sx * 6.1, 0, t.z + sz * 20.4], [t.x + sx * 6.1, 22.9, t.z + sz * 20.4]]));
  const fov = ret ? 38 : 32, az = rad(ret ? 70 : 62), el = rad(ret ? 30 : 24);
  const dir = [-Math.sin(az) * Math.cos(el), -Math.sin(el), Math.cos(az) * Math.cos(el) * -1];
  const e = enquadrar({ pontos, alvo: [48, 10, -52], dir, fov, aspecto, area });
  return { fov, ...e, perto: 1, longe: 2500, exposicao: 1, vinheta: 0.1 };
}

/** Vista de um bloco e uma face para a seleção de unidades (Jurídico). */
export function juridicoVista(bloco, face, formato, aspecto) {
  const t = DADOS.torres.find((x) => x.bloco === bloco);
  const rot = (t.rotacao ?? 0) === 180 ? -1 : 1;
  const nx = (face === 'frente' ? 1 : -1) * rot; // normal da face no mundo (±X)
  const ret = formato === 'retrato';
  const xF = t.x + nx * 6.1, base = t.piso_terreo - 580.1;
  const pontos = [];
  for (const sx of [-6.1, 6.1]) for (const sz of [-20.4, 20.4]) for (const y of [base, base + 22.9]) pontos.push([t.x + sx, y, t.z + sz]);
  const area = ret ? { x0: 0.05, x1: 0.95, y0: 0.07, y1: 0.52 } : { x0: 0.30, x1: 0.97, y0: 0.08, y1: 0.90 };
  // oblíqua (a fachada foge um pouco: cabe no retrato e mostra a profundidade dos vãos), olhando de cima para o meio
  const guinada = rad(ret ? 34 : 18) * (nx > 0 ? 1 : -1), el = rad(ret ? 12 : 8);
  const dir = [-nx * Math.cos(guinada) * Math.cos(el), -Math.sin(el), -Math.sin(guinada) * Math.cos(el)];
  const fov = ret ? 46 : 36;
  const e = enquadrar({ pontos, alvo: [xF, base + 11.4, t.z], dir, fov, aspecto, area });
  // Câmera do lado de fora do lote a oeste (fundos dos Blocos 1–3): ali ficam as torres do conjunto vizinho (entorno do
  // ensaio de drone), que tapariam a fachada ou engoliriam a câmera — saem de cena junto com os outros blocos.
  const vizinhas = e.pos[0] < 0 && DADOS.drone?.entorno?.predios?.some((p) => p.tipo === 'torre') ? ['entorno-torres-vizinhas'] : [];
  return { fov, ...e, perto: 0.5, longe: 2500, exposicao: 1, vinheta: 0.08, ocultar: [...DADOS.torres.filter((x) => x.bloco !== bloco).map((x) => x.id), ...vizinhas],
    sombra: { centro: v3([t.x, 0, t.z]), raio: 45 } };
}

/** Pose de uma tomada num instante; `aspecto` = largura / altura do quadro. */
export function pose(nome, t, formato = 'paisagem', aspecto = 16 / 9) {
  const j = /^juridico-(ir-)?B(\d)-(frente|fundos)$/.exec(nome);
  if (j) {
    const vista = juridicoVista(Number(j[2]), j[3], formato, aspecto);
    return j[1] ? voo(juridicoRepouso(formato, aspecto), vista, t) : vista;
  }
  if (nome === 'juridico') return juridicoRepouso(formato, aspecto);
  const a = /^chegada-(administrativo|manutencoes)-de-(\d\d)$/.exec(nome);
  if (a) return planoArco(tomadas.orbita(Number(a[2]) / 60, formato, aspecto), poseRevelacao(salaCam(SETOR_SALA[a[1]], formato))).pose(t);
  // de uma sala para a outra (modo leve): do repouso da origem, saindo pela porta, até o repouso do destino
  const ss = /^chegada-(administrativo|manutencoes)-de-(administrativo|manutencoes)$/.exec(nome);
  if (ss && ss[1] !== ss[2]) return salaParaSala(ss[2], ss[1], formato).pose(t);
  const f = tomadas[nome];
  if (!f) throw new Error(`tomada desconhecida: ${nome}`);
  return f(t, formato, aspecto);
}
