// FINANCEIRO E PRESTAÇÃO DE CONTAS — a pasta do mês é uma pasta sanfonada de cartão grafite (aba de trás com a
// etiqueta "Novembro 2026"). Ela abre em profundidade: a frente tomba para a câmera, as divisórias se abrem em leque
// e as camadas dão lugar aos pagamentos — em cada bolso, um comprovante (FICTÍCIO) mostra a faixa de cabeçalho
// (favorecido, data e valor); o da frente fica inteiro à vista.
//
// Coordenadas (m): piso em y = 0; a pasta de pé, com o fundo encostado no piso; camadas paralelas ao plano XY,
// cada uma girando em torno da sua aresta de baixo (eixo X). Camada 0 = frente ... camada N = traseira (com a aba).
// A câmera fica em +Z.
import * as THREE from 'three';
import { FOLHA, PAGAMENTOS, texturaComprovante, texturaEtiqueta } from './papel.mjs';
import { AREA, enquadrar, profundidade, janela, suave5, mix, catmull, orbitar, novoCanvas, texturaCor, ruido, rad, FONTE_TEXTO } from './comum.mjs';

const N = PAGAMENTOS.length;                  // bolsos (um comprovante em cada)
// soma dos valores de exemplo (formato brasileiro), para o índice da capa
const TOTAL = (PAGAMENTOS.reduce((t, p) => t + Math.round(Number(p.valor.replace(/\./g, '').replace(',', '.')) * 100), 0) / 100)
  .toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PASTA = { l: 0.24, a: 0.122, e: 0.0009, aba: 0.085, sanfona: 0.104 }; // largura, altura, espessura, aba, altura da sanfona
// Ângulo (graus; + = topo para a câmera) e posição em z da aresta de baixo de cada camada (0 = frente ... N = traseira)
// Aberta: a capa da frente deita no piso, para a câmera (é uma aba: não tem sanfona), e as divisórias deitam para
// trás em leque — as faces olham para cima (luz e câmera) e cada bolso de trás aparece acima do da frente.
const FECHADA = Array.from({ length: N + 1 }, (_, k) => ({ a: -1.5 - k * 0.5, z: 0.012 - k * 0.0045 }));
const ABERTA = [{ a: 86, z: 0.035 }, { a: -2, z: 0.03 }, { a: -14, z: 0.01 }, { a: -26, z: -0.01 }, { a: -38, z: -0.03 }, { a: -50, z: -0.05 }];
const GIRO_ABA = -10;                         // a aba de trás inclina mais um pouco para trás

export const ESTUDIO = {
  chave: { az: -40, el: 46, disco: 0.06 },
  recorte: { az: 162, el: 14 },
  ciclorama: { fundo: -0.95, raio: 0.6, largura: 6, altura: 3, frente: 3 },
  centro: new THREE.Vector3(0, 0.08, 0), raio: 0.34,
  brilho: [0.1, 0, -0.55],
  ajustes: { claro: { chave: 2.9 }, escuro: { chave: 2.4 } },
};
export const SOMBRA = { centro: new THREE.Vector3(0, 0.08, 0.02), raio: 0.34 };

// --- estado no instante t ----------------------------------------------------------------------------------------
function estado(t) {
  // as camadas abrem da frente para trás, levemente defasadas (a frente tomba primeiro)
  const camadas = FECHADA.map((f, k) => {
    const s = janela(t, 0.03 + k * 0.035, 0.6 + k * 0.035);
    return { a: mix(f.a, ABERTA[k].a, s), z: mix(f.z, ABERTA[k].z, s) };
  });
  const folhas = [];
  for (let k = 0; k < N; k++) {
    const f = camadas[k], b = camadas[k + 1];
    // a folha encosta na camada de trás do bolso
    folhas.push({ a: b.a + Math.min(2.5, (f.a - b.a) * 0.4), z: mix(f.z, b.z, 0.6), x: [0.006, -0.008, 0.01, -0.004, 0.007][k], giro: [0.01, -0.012, 0.008, -0.006, 0.012][k] });
  }
  return { camadas, folhas };
}
/** Ponto de uma camada/folha inclinada: altura h ao longo da peça a partir da aresta de baixo. */
const naCamada = (c, x, h) => [x, h * Math.cos(rad(c.a)), c.z + h * Math.sin(rad(c.a))];

// --- texturas -----------------------------------------------------------------------------------------------------
function texturaCartao(tom, semente = 23) {
  // cartão tingido na massa: cor lisa com fibra curta e leve mosqueado
  const n = 256, c = novoCanvas(n, n), x = c.getContext('2d'), r = ruido(semente);
  x.fillStyle = tom; x.fillRect(0, 0, n, n);
  for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.02 + r() * 0.03})`; x.fillRect(r() * n, r() * n, 1 + r() * 3, 1); }
  const t = texturaCor(c, { repetir: true }); t.repeat.set(5, 5);
  return t;
}

// --- geometria ----------------------------------------------------------------------------------------------------
function placa(l, a, e) { const g = new THREE.BoxGeometry(l, a, e); g.translate(0, a / 2, 0); return g; }

function geometriaFolha() {
  // folha de pé (face para +Z, topo da página para cima), aresta de baixo na origem, com leve abaulamento
  const g = new THREE.PlaneGeometry(FOLHA.largura, FOLHA.comprimento, 8, 8);
  g.translate(0, FOLHA.comprimento / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const sx = p.getX(i) / (FOLHA.largura / 2), sy = p.getY(i) / FOLHA.comprimento; p.setZ(i, 0.0012 * (1 - sx * sx) * Math.sin(Math.PI * sy) + 0.0008 * sy * sy); }
  g.computeVertexNormals();
  return g;
}

// Sanfona lateral de cada bolso: dobra em V para dentro entre as arestas laterais de duas camadas. A largura do pano
// é a abertura máxima; com o bolso fechado, a dobra entra fundo; aberto, quase plana.
const NS = 8;
function geometriaSanfonas() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((N - 1) * 2 * NS * 12 * 3), 3));
  return g;
}
function atualizarSanfonas(g, camadas) {
  const p = g.attributes.position.array; let i = 0;
  const put = (v) => { p[i++] = v[0]; p[i++] = v[1]; p[i++] = v[2]; };
  for (let k = 1; k < N; k++) for (const lado of [-1, 1]) { // a capa da frente (k = 0) abre como aba, sem sanfona
    const x = lado * (PASTA.l / 2 - 0.0005);
    const A = [], B = [], P = [];
    for (let j = 0; j <= NS; j++) {
      const h = PASTA.sanfona * j / NS;
      const a = naCamada(camadas[k], x, h), b = naCamada(camadas[k + 1], x, h);
      const amax = naCamada(ABERTA[k], x, h), bmax = naCamada(ABERTA[k + 1], x, h);
      const larg = Math.hypot(amax[1] - bmax[1], amax[2] - bmax[2]) / 2 * 1.04 + 0.002; // meia largura do pano
      const gap = Math.hypot(a[1] - b[1], a[2] - b[2]) / 2;
      const d = Math.sqrt(Math.max(0, larg * larg - gap * gap));
      A.push(a); B.push(b); P.push([x - lado * d, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    }
    for (let j = 0; j < NS; j++) {
      put(A[j]); put(A[j + 1]); put(P[j + 1]); put(A[j]); put(P[j + 1]); put(P[j]);
      put(P[j]); put(P[j + 1]); put(B[j + 1]); put(P[j]); put(B[j + 1]); put(B[j]);
    }
  }
  g.attributes.position.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingSphere();
}

export function montar({ tema, set }) {
  const amb = set.ambiente;
  const cartao = (tom, s) => ({ map: texturaCartao(tom, s), roughness: 0.7, metalness: 0, envMap: amb, envMapIntensity: 0.55 });
  const m = {
    capa: new THREE.MeshStandardMaterial({ name: 'cartao-grafite', ...cartao('#2d2f35', 23) }),
    divisoria: new THREE.MeshStandardMaterial({ name: 'cartao-grafite-claro', ...cartao('#3b3e46', 24) }),
    sanfona: new THREE.MeshStandardMaterial({ name: 'cartao-sanfona', ...cartao('#26282d', 25), side: THREE.DoubleSide }),
    etiquetaFrente: new THREE.MeshStandardMaterial({ name: 'etiqueta', roughness: 0.42, envMap: amb, envMapIntensity: 0.45, map: texturaEtiqueta(150, 66, [
      { s: 'PRESTAÇÃO DE CONTAS', tam: 6.4, y: 17, peso: 600, espaco: 0.8, cor: '#4a4d55' },
      { s: 'Novembro 2026', tam: 16, y: 41, peso: 700 },
      { s: 'FINANCEIRO · PASTA DO MÊS', tam: 5, y: 56, peso: 600, espaco: 0.5, cor: '#7a5e1c' },
    ], { borda: '#1d1f25' }) }),
    etiquetaAba: new THREE.MeshStandardMaterial({ name: 'etiqueta-aba', roughness: 0.42, envMap: amb, envMapIntensity: 0.45, map: texturaEtiqueta(170, 44, [
      { s: 'NOVEMBRO 2026', tam: 15.5, y: 23, peso: 700, espaco: 0.9 },
      { s: 'PRESTAÇÃO DE CONTAS · PAGAMENTOS', tam: 5.2, y: 36, peso: 600, espaco: 0.5, cor: '#7a5e1c' },
    ]) }),
    indice: new THREE.MeshStandardMaterial({ name: 'etiqueta-indice', roughness: 0.5, envMap: amb, envMapIntensity: 0.4, map: texturaEtiqueta(200, 98, [
      { s: 'PAGAMENTOS · NOVEMBRO 2026', tam: 6.2, y: 14, peso: 700, espaco: 0.7, alinhar: 'left', x: 9 },
      ...PAGAMENTOS.flatMap((p, k) => [
        { s: `${String(k + 1).padStart(2, '0')}  ${p.fav}`, tam: 5.6, y: 29 + k * 10.5, peso: 500, alinhar: 'left', x: 9, fonte: FONTE_TEXTO, cor: '#3b3f48' },
        { s: p.valor, tam: 5.6, y: 29 + k * 10.5, peso: 600, alinhar: 'right', x: 9, fonte: FONTE_TEXTO },
      ]),
      { s: 'Total pago', tam: 6.4, y: 88, peso: 700, alinhar: 'left', x: 9 },
      { s: `R$ ${TOTAL}`, tam: 6.4, y: 88, peso: 700, alinhar: 'right', x: 9, cor: '#7a5e1c' },
    ], { borda: '#1d1f25' }) }),
    folhas: PAGAMENTOS.map((p, k) => new THREE.MeshStandardMaterial({ name: 'papel-comprovante', map: texturaComprovante(p, { semente: 31 + k }), roughness: 0.78, envMap: amb, envMapIntensity: 0.25, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide })),
  };

  const grupo = new THREE.Group(); grupo.name = 'estudio-financeiro';
  const sombra = (o) => { o.castShadow = o.receiveShadow = true; return o; };
  // camadas: frente (capa com etiqueta), divisórias, traseira (capa com aba e etiqueta)
  const camadas = [];
  for (let k = 0; k <= N; k++) {
    const g = new THREE.Group(); g.name = k === 0 ? 'pasta-frente' : k === N ? 'pasta-traseira' : `pasta-divisoria-${k}`;
    const capa = k === 0 || k === N;
    g.add(sombra(new THREE.Mesh(placa(PASTA.l, capa ? PASTA.a : PASTA.a - 0.012, PASTA.e), capa ? m.capa : m.divisoria)));
    camadas.push(g); grupo.add(g);
  }
  const et = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.066), m.etiquetaFrente);
  et.position.set(0, 0.06, PASTA.e / 2 + 0.0003); et.name = 'pasta-etiqueta'; et.receiveShadow = true;
  camadas[0].add(et);
  // face de dentro da capa da frente (fica para cima quando a aba deita): índice dos pagamentos do mês, fictícios
  const indice = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.098).rotateX(Math.PI), m.indice);
  indice.position.set(0, 0.062, -PASTA.e / 2 - 0.0003); indice.name = 'pasta-indice'; indice.receiveShadow = true;
  camadas[0].add(indice);
  const aba = new THREE.Group(); aba.name = 'pasta-aba'; aba.position.y = PASTA.a; aba.rotation.x = rad(GIRO_ABA);
  aba.add(sombra(new THREE.Mesh(placa(PASTA.l, PASTA.aba, PASTA.e), m.capa)));
  const ea = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.044), m.etiquetaAba);
  ea.position.set(0, PASTA.aba - 0.03, PASTA.e / 2 + 0.0003); ea.receiveShadow = true; ea.name = 'pasta-aba-etiqueta';
  aba.add(ea);
  camadas[N].add(aba);
  // sanfonas laterais
  const gS = geometriaSanfonas();
  const sanf = sombra(new THREE.Mesh(gS, m.sanfona)); sanf.name = 'pasta-sanfonas'; sanf.frustumCulled = false;
  grupo.add(sanf);
  // comprovantes
  const gF = geometriaFolha();
  const folhas = m.folhas.map((mat, k) => { const f = sombra(new THREE.Mesh(gF, mat)); f.name = `comprovante-${k + 1}`; grupo.add(f); return f; });

  function animar(t) {
    const e = estado(t);
    e.camadas.forEach((c, k) => { camadas[k].position.set(0, 0, c.z); camadas[k].rotation.x = rad(c.a); });
    e.folhas.forEach((s, k) => { folhas[k].position.set(s.x, 0.0015, s.z); folhas[k].rotation.set(rad(s.a), s.giro, 0, 'YXZ'); });
    atualizarSanfonas(gS, e.camadas);
  }
  animar(1);

  return {
    grupo, animar,
    cobertura: [
      { id: 'estudio-financeiro-pasta', nome: 'Pasta do mês (sanfonada, cartão grafite, etiqueta Novembro 2026)', status: 'sem_fonte', fonte: '—', obs: 'objeto gráfico de campanha' },
      { id: 'estudio-financeiro-comprovantes', nome: `${N} comprovantes de pagamento de exemplo`, status: 'sem_fonte', fonte: '—', obs: 'fornecedores e valores fictícios; sem CNPJ, nomes ou dados reais' },
    ],
  };
}

// --- câmera -------------------------------------------------------------------------------------------------------
function pontosRepouso() {
  const e = estado(1), pts = [];
  for (const x of [-PASTA.l / 2, PASTA.l / 2]) {
    pts.push(naCamada(e.camadas[0], x, 0), naCamada(e.camadas[0], x, PASTA.a * 0.8), naCamada(e.camadas[N], x, 0), naCamada(e.camadas[1], x, FOLHA.comprimento));
    const c = e.camadas[N], topo = naCamada(c, x, PASTA.a), a2 = rad(c.a + GIRO_ABA);
    pts.push([x, topo[1] + PASTA.aba * Math.cos(a2), topo[2] + PASTA.aba * Math.sin(a2)]);
  }
  return pts;
}
const REPOUSO = { retrato: { az: -15, el: 45, fov: 30 }, paisagem: { az: -21, el: 41, fov: 26 } };
const cache = new Map();
function repouso(formato, aspecto) {
  const k = `${formato}:${aspecto.toFixed(3)}`;
  if (!cache.has(k)) {
    const r = REPOUSO[formato], alvo = [0, 0.08, -0.01];
    const e = enquadrar({ pontos: pontosRepouso(), alvo, az: r.az, el: r.el, fov: r.fov, aspecto, area: AREA[formato] });
    cache.set(k, { ...r, alvo, R: e.R, desvio: e.desvio });
  }
  return cache.get(k);
}

export function pose(t, formato, aspecto) {
  const r = repouso(formato, aspecto);
  const u = suave5(t);
  // abre perto da etiqueta da pasta fechada e recua, subindo, enquanto o leque abre
  const etiqueta = [0, 0.08, -0.01];
  const alvo = catmull([etiqueta, [0, 0.16, 0.0], r.alvo], u);
  const az = catmull([r.az + 12, r.az + 3, r.az], u), el = catmull([r.el - 22, r.el - 8, r.el], u);
  const R = catmull([r.R * 0.52, r.R * 0.82, r.R], u);
  const pos = orbitar(alvo, az, el, R);
  const desvio = r.desvio.map((d) => d * janela(t, 0.1, 1));
  const foco = profundidade(pos, alvo, mix3(etiqueta, [0, 0.1, 0.03], u));
  return { fov: r.fov, pos, alvo, desvio, dof: { foco, abertura: mix(0.0014, 0.0003, u) }, perto: 0.01, longe: 20, exposicao: 1, vinheta: 0.14 };
}
const mix3 = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
