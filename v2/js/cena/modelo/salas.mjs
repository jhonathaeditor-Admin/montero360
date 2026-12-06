// Salas com interior (dados.salas): a ADMINISTRAÇÃO no bloco de Apoios (F08) e a antiga sala de TELECOM (F07), hoje
// base da manutenção da zeladora. São os destinos das chegadas de Administrativo e Manutenções (tomadas.mjs →
// chegadas.mjs): a câmera vem de fora, atravessa a porta e pousa dentro.
//
// O que este módulo monta (o resto dos dois prédios continua em comuns.mjs, com a mesma fachada de antes):
//   casca     faces externas das paredes com os VÃOS REAIS da porta e da janela da sala (barra marrom e reboco bege
//             nas mesmas cores, alturas e coordenadas de textura do prisma de comuns.mjs) — cascaComVaos(), chamada
//             por comuns.mjs no lugar das paredes de volume();
//   cômodo    faces internas brancas, laje/forro branco com os painéis de LED, piso de porcelanato com rodapé, as
//             espaletas dos vãos, marco e soleira de granito da porta, caixilho com vidro da janela; caixa fechada
//             (sem frestas para o céu nem para a luz);
//   porta     a folha num THREE.Group pivô na dobradiça, com o nome de dados.salas.<sala>.porta.id: 0 = fechada,
//             1 = aberta 90° para dentro, encostando na parede indicada (antesDoQuadro);
//   luz       em cada painel, uma malha emissiva e uma PointLight com sombra (512², decaimento 2). As malhas do cômodo
//             estão também na camada CAMADA_SALAS e só elas entram no mapa de sombra dessas luzes (barato: a cena do
//             condomínio não é redesenhada 6 × por luz). No pré-render a luz percorre o quadrado do painel entre as
//             passadas (Halton 5/7: luz de área, sombra macia — antesDaPassada). Um preenchimento local imita a luz
//             rebatida (não há rebatimento múltiplo no renderizador): só para os fragmentos DENTRO da caixa do cômodo,
//             então nada vaza para fora;
//   mobília   Administração: ambientação provisória (a foto mostra a sala vazia). Zeladoria: os 4 armários de telecom
//             da foto (confirmados) e a ambientação provisória do uso atual (bancada, painel de ferramentas, estante,
//             balde, escada);
//   refinos   só no entorno imediato (corredor entre Apoios e Telecom, faixa leste da Telecom, fachadas dos dois
//             prédios e a fileira coberta F08): sombra de contato no pé das paredes e dos pilares, desgaste e
//             rugosidade locais do passeio pintado (camada sobreposta, sem mudar o material global) e vidro com
//             reflexo do céu.
// Coordenadas: X para a direita da F01, Z para baixo da F01, Y = cota − 580 (metros).
import * as THREE from 'three';
import { Construtor, Pecas, Sombras, limpar, drapearGrade, semiplano } from './malhas.mjs';
import { uvMetros } from './geo.mjs';
import * as estudioAdm from '../pecas/administrativo.mjs';
import { texturaEtiqueta } from '../pecas/papel.mjs';
import { carregarFontes, novoCanvas, texturaCor, texturaDados, ruido, FONTE_TEXTO } from '../pecas/comum.mjs';

/** Camada (THREE.Layers) das malhas que fazem sombra para as luzes das salas. */
export const CAMADA_SALAS = 5;
// Luz dos painéis: LED branco neutro (~4000 K) visto com o branco da câmera em ~5000 K (levemente quente)
const COR_LED = '#fff2e4'; // provas: as paredes brancas da foto (adm.jpg, 07.jpg) ficam brancas, só levemente quentes
// Calibração por tema (provas salas-*.png com exposição ×1,0 a ×1,6): intensidade de cada painel (cd), preenchimento
// local (irradiância da luz rebatida dentro da caixa) e brilho da face do painel.
const LUZ = {
  claro: { painel: 7.5, rebatida: 0.55, face: 5.0 },
  escuro: { painel: 3.6, rebatida: 0.24, face: 3.2 },
};
/** Escala da peça de estúdio do Administrativo (caixa 10,6 × 25 cm) sobre a mesa: caixa de arquivo de mesa. */
const ESCALA_ARQUIVO = 1.5;
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// As fontes do app (etiquetas, placa, rótulos) chegam depois da montagem: as texturas de texto são redesenhadas
// quando elas carregarem (no Node/sem documento, nada acontece).
const fontes = carregarFontes().catch(() => {});
const aoCarregarFontes = (fn) => { fontes.then(fn); };

// --- geometria básica ------------------------------------------------------------------------------------------

/** Caixa alinhada aos eixos pelos limites (m). UV em metros. */
export function bx(x0, x1, y0, y1, z0, z1) {
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return uvMetros(g);
}
/** Geometria transformada (matriz de posição/rotação) com UV em metros recalculada no lugar final. */
const colocar = (g, mat4) => { g.applyMatrix4(mat4); return uvMetros(g); };
const M = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V(1, 1, 1));
const cil = (r, h, seg = 12, r2 = r, aberto = false) => { const g = new THREE.CylinderGeometry(r2, r, h, seg, 1, aberto); g.translate(0, h / 2, 0); return g; };
const caixaL = (l, h, e) => { const g = new THREE.BoxGeometry(l, h, e); g.translate(0, h / 2, 0); return g; };

/**
 * Face plana vertical de A a B ([x, z]) entre y0 e y1, olhando para `n` ([nx, nz]), menos os furos retangulares
 * [{ s0, s1, y0, y1 }] (s em metros a partir de A). Decompõe em retângulos pela grade das bordas dos furos; `cor(y)`
 * devolve a cor por vértice da faixa (ou null). Grava no Construtor.
 */
export function faceComFuros(cons, A, B, n, y0, y1, furos = [], cor = null, cortesY = []) {
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
  const ss = new Set([0, L]), ys = new Set([y0, y1, ...cortesY.filter((y) => y > y0 && y < y1)]);
  for (const f of furos) { for (const s of [f.s0, f.s1]) if (s > 0 && s < L) ss.add(s); for (const y of [f.y0, f.y1]) if (y > y0 && y < y1) ys.add(y); }
  const S = [...ss].sort((a, b) => a - b), Y = [...ys].sort((a, b) => a - b);
  const P = (s, y) => [A[0] + u[0] * s, y, A[1] + u[1] * s];
  const virar = (-u[1] * n[0] + u[0] * n[1]) < 0; // normal da ordem a-b-c-d é (−uz, 0, ux)
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < Y.length - 1; j++) {
    const sm = (S[i] + S[i + 1]) / 2, ym = (Y[j] + Y[j + 1]) / 2;
    if (furos.some((f) => sm > f.s0 && sm < f.s1 && ym > f.y0 && ym < f.y1)) continue;
    const a = P(S[i], Y[j]), b = P(S[i + 1], Y[j]), c = P(S[i + 1], Y[j + 1]), d = P(S[i], Y[j + 1]);
    const k = cor ? cor(ym) : null;
    if (virar) cons.quad(a, d, c, b, k); else cons.quad(a, b, c, d, k);
  }
  return cons;
}

/** Vãos de uma sala, por face do prédio: [{ a, b, y0, y1, tipo }] na linha EXTERNA. */
function vaosDaSala(d, nivelFora) {
  const out = [];
  const p = d.porta;
  out.push({ tipo: 'porta', id: p.id, a: p.a, b: p.b, face: p.face, y0: Math.max(d.piso_y, nivelFora(p)), y0Dentro: d.piso_y, y1: d.piso_y + p.altura });
  for (const j of d.janelas ?? []) out.push({ tipo: 'janela', a: j.a, b: j.b, face: j.face, y0: d.piso_y + j.peitoril, y0Dentro: d.piso_y + j.peitoril, y1: d.piso_y + j.peitoril + j.altura, janela: j });
  return out;
}

/** Projeta os vãos sobre um lado A–B do contorno: furos em s (só os que estão sobre essa linha). */
function furosNoLado(A, B, vaos, usarDentro = false) {
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], nl = [-u[1], u[0]];
  const furos = [];
  for (const v of vaos) {
    const da = (v.a[0] - A[0]) * nl[0] + (v.a[1] - A[1]) * nl[1], db = (v.b[0] - A[0]) * nl[0] + (v.b[1] - A[1]) * nl[1];
    if (Math.abs(da) > 0.02 || Math.abs(db) > 0.02) continue;
    const sa = (v.a[0] - A[0]) * u[0] + (v.a[1] - A[1]) * u[1], sb = (v.b[0] - A[0]) * u[0] + (v.b[1] - A[1]) * u[1];
    furos.push({ s0: Math.min(sa, sb), s1: Math.max(sa, sb), y0: usarDentro ? v.y0Dentro : v.y0, y1: v.y1 });
  }
  return furos;
}

/**
 * Casca externa de um prédio (faces de fora das paredes) com os vãos reais das salas: substitui os dois prismas de
 * comuns.mjs/volume() (barra de y0 − 0,2 a y0 + barra; reboco até yp), com as mesmas cores por vértice e o mesmo UV.
 * @param {object} o { poli, y0, yp, barra (altura), cores: { barra, bege } (lineares), salas: [dados.salas[x]], nivelFora(porta) }
 */
export function cascaComVaos(o) {
  const poli = limpar(o.poli), cons = new Construtor();
  const area = poli.reduce((s, p, i) => { const q = poli[(i + 1) % poli.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
  const sg = area > 0 ? 1 : -1;
  const vaos = o.salas.flatMap((d) => vaosDaSala(d, o.nivelFora));
  const yBarra = o.y0 + o.barra;
  for (let i = 0; i < poli.length; i++) {
    const A = poli[i], B = poli[(i + 1) % poli.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 0.03) continue;
    const n = [sg * (B[1] - A[1]) / L, -sg * (B[0] - A[0]) / L]; // para fora (mesma convenção de Sombras.contorno)
    faceComFuros(cons, A, B, n, o.y0 - 0.2, o.yp, furosNoLado(A, B, vaos), (y) => (y < yBarra ? o.cores.barra : o.cores.bege), [yBarra]);
  }
  return cons.geometria();
}

// --- materiais do interior ---------------------------------------------------------------------------------------

/**
 * Preenchimento local (luz rebatida dentro das salas): soma `salaAmb` à irradiância indireta dos fragmentos que estão
 * DENTRO de uma das caixas das salas (posição no mundo), um pouco mais forte perto do forro (que recebe o rebatimento
 * do piso). Aplicado só aos materiais do interior: fachada, porta fechada vista de fora e o resto da cena não mudam.
 */
function ganchoInterior(u) {
  return (mat) => {
    if (mat.userData.salaInterior) return mat;
    mat.userData.salaInterior = true;
    const antes = mat.onBeforeCompile, chave = mat.customProgramCacheKey;
    mat.onBeforeCompile = function (sh, r) {
      if (antes && antes !== THREE.Material.prototype.onBeforeCompile) antes.call(this, sh, r);
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPosSala;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvPosSala = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPosSala; uniform vec3 salaMin[2]; uniform vec3 salaMax[2]; uniform vec3 salaAmb; uniform vec3 salaLuzPos[4]; uniform vec3 salaLuzCor; uniform float salaLuzLiga;')
        .replace('#include <lights_fragment_end>', `{ float dentroSala = 0.0, altSala = 0.0;
          for (int k = 0; k < 2; k++) { vec3 a = step(salaMin[k], vPosSala) * step(vPosSala, salaMax[k]); float d = a.x * a.y * a.z;
            altSala = max(altSala, d * clamp((vPosSala.y - salaMin[k].y) / max(0.1, salaMax[k].y - salaMin[k].y), 0.0, 1.0)); dentroSala = max(dentroSala, d); }
          irradiance += salaAmb * dentroSala * (0.72 + 0.45 * altSala);
          // 3D em alta: os painéis como luzes locais sem sombra, só para quem está dentro da sala (sem custo no resto da cena)
          if (salaLuzLiga > 0.5 && dentroSala > 0.0) {
            vec3 nW = normalize(inverseTransformDirection(geometryNormal, viewMatrix));
            for (int k = 0; k < 2; k++) { vec3 a = step(salaMin[k], vPosSala) * step(vPosSala, salaMax[k]); float d = a.x * a.y * a.z;
              for (int j = 0; j < 2; j++) { vec3 L = salaLuzPos[k * 2 + j] - vPosSala; float d2 = max(dot(L, L), 0.05);
                irradiance += d * salaLuzCor * max(dot(nW, L * inversesqrt(d2)), 0.0) / d2; } } } }
        #include <lights_fragment_end>`);
    };
    mat.customProgramCacheKey = function () { return `${chave ? chave.call(this) : ''}|sala-interior`; };
    mat.shadowSide = THREE.DoubleSide; // o cômodo é uma casca de faces internas: as duas faces fazem sombra
    mat.needsUpdate = true;
    return mat;
  };
}

/** Madeira de tampo (pinus/eucalipto envernizado, com marcas de uso): canvas, 1,8 × 0,6 m por repetição. */
function texturaTampo(semente = 3) {
  const W = 1024, H = 512, c = novoCanvas(W, H), x = c.getContext('2d'), r = ruido(semente);
  x.fillStyle = '#b48a5c'; x.fillRect(0, 0, W, H);
  // tábuas coladas (sarrafos de ~9 cm) com tom próprio e veios ao longo de X
  const n = 7;
  for (let k = 0; k < n; k++) {
    const y0 = (k * H) / n, h = H / n, tom = 0.86 + r() * 0.22;
    x.fillStyle = `rgba(${Math.round(170 * tom)},${Math.round(128 * tom)},${Math.round(84 * tom)},1)`; x.fillRect(0, y0, W, h);
    for (let v = 0; v < 26; v++) {
      const yy = y0 + r() * h, fase = r() * 6, amp = 1 + r() * 3, esc = r() < 0.5;
      x.strokeStyle = esc ? `rgba(92,60,30,${0.12 + r() * 0.18})` : `rgba(214,176,128,${0.08 + r() * 0.12})`; x.lineWidth = 0.6 + r() * 1.6;
      x.beginPath(); for (let px = 0; px <= W; px += 16) x.lineTo(px, yy + Math.sin(px / (60 + r() * 30) + fase) * amp); x.stroke();
    }
    if (r() < 0.6) { x.fillStyle = 'rgba(70,45,22,0.35)'; x.beginPath(); x.ellipse(r() * W, y0 + h * (0.3 + r() * 0.4), 6 + r() * 7, 3 + r() * 3, 0, 0, 7); x.fill(); } // nó
    x.fillStyle = 'rgba(60,40,20,0.5)'; x.fillRect(0, y0, W, 1.2);
  }
  // uso: riscos, manchas de tinta e graxa, marca de copo, área mais gasta na frente (lado de quem trabalha)
  for (let i = 0; i < 70; i++) { x.strokeStyle = `rgba(${r() < 0.5 ? '60,40,25' : '230,205,170'},${0.15 + r() * 0.2})`; x.lineWidth = 0.6; const a = r() * W, b = r() * H, l = 10 + r() * 60, an = (r() - 0.5) * 0.8; x.beginPath(); x.moveTo(a, b); x.lineTo(a + Math.cos(an) * l, b + Math.sin(an) * l); x.stroke(); }
  for (let i = 0; i < 9; i++) { x.fillStyle = `rgba(${['40,40,40', '70,90,110', '120,120,115', '60,50,40'][i % 4]},${0.12 + r() * 0.2})`; x.beginPath(); x.ellipse(r() * W, r() * H, 4 + r() * 22, 3 + r() * 14, r() * 3, 0, 7); x.fill(); }
  x.strokeStyle = 'rgba(70,50,30,0.25)'; x.lineWidth = 3; x.beginPath(); x.arc(W * 0.3, H * 0.6, 16, 0, 5.6); x.stroke();
  const g = x.createLinearGradient(0, H, 0, H * 0.6); g.addColorStop(0, 'rgba(40,28,16,0.18)'); g.addColorStop(1, 'rgba(40,28,16,0)'); x.fillStyle = g; x.fillRect(0, H * 0.6, W, H * 0.4);
  const t = texturaCor(c, { repetir: true }); t.repeat.set(1 / 1.8, 1 / 0.6);
  return t;
}

/** Porta de armário de telecom (chapa cinza com respiros estampados): canvas, 0,8 × 1,45 m. */
function texturaArmarioTelecom() {
  const W = 256, H = 464, c = novoCanvas(W, H), x = c.getContext('2d'), r = ruido(17);
  x.fillStyle = '#b9bcbd'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '90,92,95' : '230,232,233'},${0.03 + r() * 0.05})`; x.fillRect(r() * W, r() * H, 1 + r() * 4, 1 + r() * 2); }
  // respiros: duas grades de rasgos horizontais (em cima e embaixo)
  for (const [y0, linhas] of [[34, 6], [H - 34 - 6 * 12, 6]]) for (let l = 0; l < linhas; l++) for (let k = 0; k < 4; k++) {
    const xx = 40 + k * 46, yy = y0 + l * 12;
    x.fillStyle = '#2b2d2f'; x.fillRect(xx, yy, 36, 4); x.fillStyle = 'rgba(255,255,255,0.35)'; x.fillRect(xx, yy + 4, 36, 1);
  }
  // dobra da porta (borda) e leve sujeira de mão perto do fecho
  x.strokeStyle = 'rgba(60,62,65,0.55)'; x.lineWidth = 3; x.strokeRect(4, 4, W - 8, H - 8);
  const g = x.createRadialGradient(W * 0.86, H * 0.5, 2, W * 0.86, H * 0.5, 60); g.addColorStop(0, 'rgba(70,65,55,0.18)'); g.addColorStop(1, 'rgba(70,65,55,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  return texturaCor(c);
}

// --- painel de ferramentas (zeladoria) -------------------------------------------------------------------------
// Ferramentas no sistema do painel (u da borda −X, v da base, metros): cada uma é uma lista de partes 2D com material
// e espessura; o MESMO desenho vira a geometria e o contorno pintado no painel (quadro de sombras). Algumas estão
// fora do lugar (em uso): sobra só o contorno.
const PAINEL = { x0: 61.15, x1: 62.6, v0: 1.1, v1: 1.8 }; // acima do piso
const FERRAMENTAS = [
  { nome: 'serrote', partes: [
    { f: 'poli', p: [[0.06, 0.585], [0.49, 0.6], [0.49, 0.66], [0.06, 0.615]], mat: 'lamina', esp: 0.0012 },
    { f: 'poli', p: [[0.49, 0.575], [0.6, 0.57], [0.62, 0.63], [0.6, 0.675], [0.49, 0.67]], mat: 'cabo', esp: 0.022 },
  ] },
  { nome: 'martelo', partes: [
    { f: 'ret', u: [0.72, 1.0], v: [0.6, 0.625], mat: 'madeiraCabo', esp: 0.024 },
    { f: 'ret', u: [0.68, 0.72], v: [0.55, 0.675], mat: 'ferro', esp: 0.028 },
  ] },
  { nome: 'nivel', partes: [
    { f: 'ret', u: [0.06, 0.46], v: [0.445, 0.495], mat: 'nivel', esp: 0.022 },
    { f: 'ret', u: [0.235, 0.285], v: [0.455, 0.485], mat: 'bolha', esp: 0.024 },
  ] },
  ...[0.56, 0.62, 0.68, 0.74].map((u, k) => ({ nome: `chave-fenda-${k + 1}`, ausente: k === 2, partes: [
    { f: 'ret', u: [u - 0.016, u + 0.016], v: [0.32, 0.43], mat: k % 2 ? 'caboAmarelo' : 'caboPreto', esp: 0.03 },
    { f: 'ret', u: [u - 0.0035, u + 0.0035], v: [0.17 + k * 0.012, 0.32], mat: 'ferro', esp: 0.007 },
  ] })),
  ...[[0.86, 'caboAzul'], [0.97, 'caboPreto']].map(([u, cabo], k) => ({ nome: `alicate-${k + 1}`, partes: [
    { f: 'poli', p: [[u - 0.035, 0.42], [u - 0.022, 0.42], [u - 0.004, 0.27], [u - 0.012, 0.27]], mat: cabo, esp: 0.014 },
    { f: 'poli', p: [[u + 0.022, 0.42], [u + 0.035, 0.42], [u + 0.012, 0.27], [u + 0.004, 0.27]], mat: cabo, esp: 0.014 },
    { f: 'poli', p: [[u - 0.014, 0.27], [u + 0.014, 0.27], [u + 0.008, 0.18 - k * 0.02], [u - 0.008, 0.18 - k * 0.02]], mat: 'ferro', esp: 0.012 },
  ] })),
  ...[0.13, 0.15, 0.17, 0.19, 0.215].map((l, k) => ({ nome: `chave-boca-${k + 1}`, ausente: k === 3, partes: [
    { f: 'ret', u: [1.09 + k * 0.05 - 0.007, 1.09 + k * 0.05 + 0.007], v: [0.52 - l, 0.52], mat: 'cromado', esp: 0.006 },
    { f: 'ret', u: [1.09 + k * 0.05 - 0.013, 1.09 + k * 0.05 + 0.013], v: [0.5, 0.535], mat: 'cromado', esp: 0.007 },
    { f: 'ret', u: [1.09 + k * 0.05 - 0.011, 1.09 + k * 0.05 + 0.011], v: [0.52 - l - 0.012, 0.52 - l + 0.012], mat: 'cromado', esp: 0.007 },
  ] })),
  { nome: 'trena', partes: [
    { f: 'ret', u: [1.3, 1.375], v: [0.575, 0.65], mat: 'trena', esp: 0.038 },
    { f: 'ret', u: [1.318, 1.357], v: [0.6, 0.625], mat: 'caboPreto', esp: 0.041 },
  ] },
  { nome: 'arco-de-serra', partes: [
    { f: 'ret', u: [1.08, 1.4], v: [0.13, 0.145], mat: 'ferro', esp: 0.008 },
    { f: 'ret', u: [1.08, 1.095], v: [0.06, 0.145], mat: 'ferro', esp: 0.008 },
    { f: 'ret', u: [1.385, 1.4], v: [0.06, 0.145], mat: 'ferro', esp: 0.008 },
    { f: 'ret', u: [1.09, 1.39], v: [0.07, 0.078], mat: 'lamina', esp: 0.0015 },
  ] },
];

function texturaPainel() {
  const W = 1160, H = 560, c = novoCanvas(W, H), x = c.getContext('2d'), r = ruido(23);
  const L = PAINEL.x1 - PAINEL.x0, A = PAINEL.v1 - PAINEL.v0, px = (u) => (u / L) * W, py = (v) => (1 - v / A) * H;
  x.fillStyle = '#d6d7d2'; x.fillRect(0, 0, W, H); // chapa perfurada pintada (cinza-claro)
  for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '120,118,110' : '255,255,250'},${0.03 + r() * 0.06})`; x.fillRect(r() * W, r() * H, 1 + r() * 5, 1 + r() * 3); }
  // contornos pintados (quadro de sombras): a silhueta de cada ferramenta, 6 mm maior, em grafite
  x.fillStyle = '#323a44'; x.strokeStyle = '#323a44'; x.lineJoin = 'round'; x.lineWidth = (0.012 / L) * W;
  for (const fe of FERRAMENTAS) for (const pa of fe.partes) {
    x.beginPath();
    if (pa.f === 'ret') x.rect(px(pa.u[0]), py(pa.v[1]), px(pa.u[1]) - px(pa.u[0]), py(pa.v[0]) - py(pa.v[1]));
    else { pa.p.forEach(([u, v], k) => (k ? x.lineTo(px(u), py(v)) : x.moveTo(px(u), py(v)))); x.closePath(); }
    x.fill(); x.stroke();
  }
  // furos de 1/4" a cada polegada (por cima do contorno, como na chapa real)
  const passo = 0.0254;
  for (let u = passo / 2; u < L; u += passo) for (let v = passo / 2; v < A; v += passo) {
    x.fillStyle = '#16181b'; x.beginPath(); x.arc(px(u), py(v), 2.8, 0, 7); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.25)'; x.beginPath(); x.arc(px(u) + 0.6, py(v) + 1.6, 1.6, 0, Math.PI); x.fill();
  }
  // marcas de mão e de poeira mais escuras embaixo (uso)
  const g = x.createLinearGradient(0, H, 0, H * 0.55); g.addColorStop(0, 'rgba(80,72,60,0.16)'); g.addColorStop(1, 'rgba(80,72,60,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  return texturaCor(c);
}

/** Etiqueta impressa de rótulo (caixas organizadoras, latas, pastas), com texto em fonte do app (ou de reserva). */
function rotulo(texto, { l = 60, a = 22, tam = 8, fundo = '#f4f2ea', cor = '#1d1f25', borda = null } = {}) {
  const fazer = () => texturaEtiqueta(l, a, [{ s: texto, tam, y: a / 2 + tam * 0.36, peso: 700, fonte: FONTE_TEXTO, cor }], { fundo, borda, px: 8 });
  const mat = new THREE.MeshStandardMaterial({ name: `rotulo-${texto}`, map: fazer(), roughness: 0.6 });
  aoCarregarFontes(() => { const velho = mat.map; mat.map = fazer(); velho?.dispose(); mat.needsUpdate = true; });
  return mat;
}

/** Calendário de mesa (dezembro de 2026, genérico). */
function texturaCalendario() {
  const fazer = () => {
    const W = 256, H = 180, c = novoCanvas(W, H), x = c.getContext('2d');
    x.fillStyle = '#f7f6f1'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#2c4f86'; x.fillRect(0, 0, W, 40);
    x.fillStyle = '#ffffff'; x.font = `700 24px ${FONTE_TEXTO}`; x.textAlign = 'center'; x.fillText('DEZEMBRO 2026', W / 2, 29);
    x.font = `600 13px ${FONTE_TEXTO}`; x.fillStyle = '#3a3d44';
    for (let d = 1; d <= 31; d++) { const i = (d + 1) % 7, j = Math.floor((d + 1) / 7); x.fillStyle = i === 0 ? '#b8423a' : '#3a3d44'; x.fillText(String(d), 22 + i * 35, 64 + j * 23); }
    return texturaCor(c);
  };
  const mat = new THREE.MeshStandardMaterial({ name: 'calendario', map: fazer(), roughness: 0.55, side: THREE.DoubleSide });
  aoCarregarFontes(() => { const velho = mat.map; mat.map = fazer(); velho?.dispose(); mat.needsUpdate = true; });
  return mat;
}

/** Pintura acrílica fosca (rolo): variação fina e suave para as paredes e o forro não parecerem chapados. */
function texturaPintura() {
  const W = 256, c = novoCanvas(W, W), x = c.getContext('2d'), r = ruido(31);
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, W);
  for (let i = 0; i < 2200; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '170,168,162' : '255,255,255'},${0.01 + r() * 0.018})`; x.beginPath(); x.ellipse(r() * W, r() * W, 1 + r() * 4, 1 + r() * 2, r() * 3, 0, 7); x.fill(); }
  for (let i = 0; i < 18; i++) { x.fillStyle = `rgba(180,176,168,${0.01 + r() * 0.012})`; x.fillRect(r() * W, 0, 20 + r() * 40, W); } // passadas de rolo
  const t = texturaCor(c, { repetir: true }); t.repeat.set(1 / 1.6, 1 / 1.6);
  return t;
}

/** Malha de arame (losangos) para os vasos: alfa recortado. */
function texturaArame() {
  const W = 128, c = novoCanvas(W, W), x = c.getContext('2d');
  x.clearRect(0, 0, W, W); x.strokeStyle = '#ffffff'; x.lineWidth = 7;
  for (let k = -W; k <= 2 * W; k += 32) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + W, W); x.stroke(); x.beginPath(); x.moveTo(k, W); x.lineTo(k + W, 0); x.stroke(); }
  const t = texturaCor(c, { repetir: true }); t.repeat.set(6, 3);
  return t;
}

/** Desloca o UV (m) de uma geometria (alinha as juntas do porcelanato ao meio do cômodo). */
function deslocarUV(g, du, dv) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) - du, uv.getY(i) - dv); return g; }

// --- materiais do interior ----------------------------------------------------------------------------------------
function materiaisInterior(m, gancho) {
  const env = m.aco.envMap;
  const std = (p) => gancho(new THREE.MeshStandardMaterial({ envMap: env, ...p }));
  const copia = (mat, p) => gancho(Object.assign(mat.clone(), p));
  const pintura = texturaPintura();
  const I = {
    parede: std({ name: 'sala-parede', color: '#efeee8', map: pintura, roughness: 0.92, envMapIntensity: 0.15 }),
    forro: std({ name: 'sala-forro', color: '#f3f2ed', map: pintura, roughness: 0.95, envMapIntensity: 0.1 }),
    porcelanato: copia(m.porcelanato, { name: 'sala-porcelanato' }),
    porcelanatoEscuro: copia(m.porcelanatoEscuro, { name: 'sala-porcelanato-escuro' }),
    granito: copia(m.granito, { name: 'sala-granito' }),
    rebocoPerto: copia(m.rebocoPerto, { name: 'sala-reboco' }), // espaleta externa da janela (bege da fachada, cor por vértice)
    aluminioBranco: std({ name: 'sala-aluminio-branco', color: '#ecece8', roughness: 0.34, metalness: 0.2, envMapIntensity: 0.6 }),
    veneziana: copia(m.veneziana, { name: 'sala-veneziana' }),
    acoCinza: std({ name: 'sala-aco-cinza', color: '#8e9398', roughness: 0.42, metalness: 0.35, envMapIntensity: 0.5 }),   // arquivo, armário, estante (epóxi)
    acoClaro: std({ name: 'sala-aco-claro', color: '#c4c7c8', roughness: 0.4, metalness: 0.3, envMapIntensity: 0.5 }),
    acoAzul: std({ name: 'sala-aco-azul', color: '#3f4c5a', roughness: 0.5, metalness: 0.35, envMapIntensity: 0.4 }),   // estrutura da bancada
    preto: std({ name: 'sala-preto', color: '#1d1e20', roughness: 0.45, metalness: 0.1, envMapIntensity: 0.4 }),
    tecido: std({ name: 'sala-tecido', color: '#3a3f47', roughness: 0.97, envMapIntensity: 0.05 }),
    tecidoAzul: std({ name: 'sala-tecido-azul', color: '#2f3d55', roughness: 0.97, envMapIntensity: 0.05 }),
    melamina: std({ name: 'sala-melamina', color: '#d9d5cc', roughness: 0.5, envMapIntensity: 0.35 }),                    // mesa, gaveteiro
    melaminaBorda: std({ name: 'sala-melamina-borda', color: '#7d776d', roughness: 0.55, envMapIntensity: 0.3 }),
    tampo: std({ name: 'sala-tampo', map: texturaTampo(5), roughness: 0.62, envMapIntensity: 0.3 }),
    tela: std({ name: 'sala-tela', color: '#0d0f12', roughness: 0.18, metalness: 0.0, envMapIntensity: 0.8 }),
    plasticoCinza: std({ name: 'sala-plastico-cinza', color: '#55595e', roughness: 0.55, envMapIntensity: 0.3 }),
    papel: std({ name: 'sala-papel', color: '#f1efe8', roughness: 0.85, envMapIntensity: 0.1 }),
    kraft: std({ name: 'sala-kraft', color: '#a47c50', roughness: 0.9, envMapIntensity: 0.1 }),
    polionda: std({ name: 'sala-polionda', color: '#2f62a8', roughness: 0.55, envMapIntensity: 0.25 }),
    pastaVermelha: std({ name: 'sala-pasta-vermelha', color: '#8e2f2c', roughness: 0.5 }),
    pastaAzul: std({ name: 'sala-pasta-azul', color: '#27477a', roughness: 0.5 }),
    pastaPreta: std({ name: 'sala-pasta-preta', color: '#26272b', roughness: 0.5 }),
    pastaVerde: std({ name: 'sala-pasta-verde', color: '#2f5a45', roughness: 0.5 }),
    armarioTelecom: std({ name: 'sala-armario-telecom', map: texturaArmarioTelecom(), roughness: 0.45, metalness: 0.3, envMapIntensity: 0.45 }),
    painel: std({ name: 'sala-painel-ferramentas', map: texturaPainel(), roughness: 0.7, metalness: 0.1, envMapIntensity: 0.2 }),
    // ferramentas
    ferro: std({ name: 'sala-ferro', color: '#6c7074', roughness: 0.35, metalness: 0.85, envMapIntensity: 0.6 }),
    cromado: std({ name: 'sala-cromado', color: '#c9cdd1', roughness: 0.22, metalness: 1, envMapIntensity: 0.7 }),
    lamina: std({ name: 'sala-lamina', color: '#a9adb0', roughness: 0.3, metalness: 0.9, envMapIntensity: 0.6 }),
    madeiraCabo: std({ name: 'sala-madeira-cabo', color: '#a8794a', roughness: 0.55, envMapIntensity: 0.2 }),
    caboPreto: std({ name: 'sala-cabo-preto', color: '#1c1c1e', roughness: 0.5 }),
    caboAmarelo: std({ name: 'sala-cabo-amarelo', color: '#d7a91f', roughness: 0.45 }),
    caboAzul: std({ name: 'sala-cabo-azul', color: '#2b5aa0', roughness: 0.45 }),
    cabo: std({ name: 'sala-cabo-serrote', color: '#8b3a2a', roughness: 0.5 }),
    nivel: std({ name: 'sala-nivel', color: '#d9b232', roughness: 0.4, metalness: 0.2 }),
    bolha: std({ name: 'sala-bolha', color: '#76c26a', roughness: 0.15, emissive: '#1b3a16' }),
    trena: std({ name: 'sala-trena', color: '#e0b72a', roughness: 0.4 }),
    borracha: std({ name: 'sala-borracha', color: '#2a2b2d', roughness: 0.9 }),
    lataTinta: std({ name: 'sala-lata', color: '#c9ccce', roughness: 0.3, metalness: 0.8, envMapIntensity: 0.6 }),
    plasticoAzul: std({ name: 'sala-plastico-azul', color: '#3b6fb0', roughness: 0.45 }),
    plasticoLaranja: std({ name: 'sala-plastico-laranja', color: '#d0682c', roughness: 0.45 }),
    plasticoTransl: std({ name: 'sala-plastico-translucido', color: '#d8dee2', roughness: 0.3, transparent: true, opacity: 0.7 }),
    balde: std({ name: 'sala-balde', color: '#2f4f8a', roughness: 0.45 }),
    rolo: std({ name: 'sala-rolo', color: '#e8e2d2', roughness: 0.98 }),
    fita: std({ name: 'sala-fita', color: '#e9dcae', roughness: 0.6 }),
    caixaLampada: std({ name: 'sala-caixa-lampada', color: '#e9eef2', roughness: 0.7 }),
    // Administração (cores do modelo 3D do síndico)
    madeiraClara: std({ name: 'sala-madeira-clara', color: '#b49e88', roughness: 0.55, envMapIntensity: 0.3 }),
    frenteClara: std({ name: 'sala-frente-clara', color: '#e2d8cf', roughness: 0.5, envMapIntensity: 0.3 }),
    madeiraPainel: std({ name: 'sala-madeira-painel', color: '#77604f', roughness: 0.6, envMapIntensity: 0.25 }),
    couro: std({ name: 'sala-couro', color: '#5a3a26', roughness: 0.45, envMapIntensity: 0.35 }),
    couroEscuro: std({ name: 'sala-couro-escuro', color: '#3b2619', roughness: 0.5, envMapIntensity: 0.3 }),
    tecidoMostarda: std({ name: 'sala-tecido-mostarda', color: '#9b7615', roughness: 0.95, envMapIntensity: 0.05 }),
    arame: std({ name: 'sala-arame', color: '#1f2022', map: texturaArame(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4, envMapIntensity: 0.4 }),
    rattan: std({ name: 'sala-rattan', color: '#a8673f', roughness: 0.85, envMapIntensity: 0.15 }),
    plasticoBranco: std({ name: 'sala-plastico-branco', color: '#eef0ee', roughness: 0.4, envMapIntensity: 0.35 }),
    galao: new THREE.MeshPhysicalMaterial({ name: 'sala-galao', color: '#7fb6d8', roughness: 0.15, metalness: 0, transparent: true, opacity: 0.62, depthWrite: false, envMap: env, envMapIntensity: 0.9 }),
    torneiraAzul: std({ name: 'sala-torneira-azul', color: '#2f6fb7', roughness: 0.4 }),
    torneiraVermelha: std({ name: 'sala-torneira-vermelha', color: '#c03030', roughness: 0.4 }),
    vermelho: std({ name: 'sala-vermelho', color: '#b8262b', roughness: 0.35, envMapIntensity: 0.5 }),
    vidroEscuro: std({ name: 'sala-vidro-escuro', color: '#1c1a18', roughness: 0.1, envMapIntensity: 0.9 }),
  };
  gancho(I.galao);
  for (const [k, mat] of Object.entries(I)) if (!mat.name) mat.name = `sala-${k}`;
  return I;
}

// --- cômodo -------------------------------------------------------------------------------------------------------
const PARA_FORA = { '-Z': [0, -1], '+Z': [0, 1], '-X': [-1, 0], '+X': [1, 0] };

/** Sistema de um vão: s ao longo da face (de a para b), t da linha EXTERNA para dentro (0 → espessura), y absoluto. */
function sistemaVao(v) {
  const a = v.a, b = v.b, L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  const fora = PARA_FORA[v.face], ni = [-fora[0], -fora[1]];
  const P = (s, t) => [a[0] + u[0] * s + ni[0] * t, a[1] + u[1] * s + ni[1] * t];
  const caixa = (s0, s1, t0, t1, y0, y1) => {
    const p = P(s0, t0), q = P(s1, t1);
    return bx(Math.min(p[0], q[0]), Math.max(p[0], q[0]), y0, y1, Math.min(p[1], q[1]), Math.max(p[1], q[1]));
  };
  return { L, u, ni, fora, P, caixa };
}

/** Folha da porta num pivô na dobradiça (fechada = 0; `abrir(f)` gira até 90° para dentro). */
function montarPorta(d, v, S, ySol, I) {
  const p = d.porta, e = d.espessura_parede, esp = 0.035;
  const lc = S.L - 0.06 - 0.006, hc = (v.y1 - 0.03) - ySol - 0.012;
  const dobradicaEmB = (p.dobradica ?? 'b') === 'b';
  const sH = dobradicaEmB ? S.L - 0.032 : 0.032, tH = e - 0.004;
  // direção da folha fechada (da dobradiça para a ponta livre) e para dentro
  const w = dobradicaEmB ? [-S.u[0], -S.u[1]] : [S.u[0], S.u[1]];
  const fi0 = Math.atan2(w[1], -w[0]), fi1 = Math.atan2(S.ni[1], -S.ni[0]);
  let delta = fi1 - fi0; while (delta > Math.PI) delta -= 2 * Math.PI; while (delta <= -Math.PI) delta += 2 * Math.PI;
  // a espessura vai para o lado de fora (a folha fica rente à face interna)
  const foraLocal = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), fi0);
  const sz = foraLocal.x * S.fora[0] + foraLocal.z * S.fora[1] > 0 ? 1 : -1;
  const zF = sz > 0 ? [-esp, 0] : [0, esp]; // z local da folha (dentro = z = 0 quando sz > 0)
  const zDentro = 0, zFora = sz > 0 ? -esp : esp; // faces da folha; a de dentro olha para +sz (z local)
  const pivo = new THREE.Group(); pivo.name = p.id;
  const [hx, hz] = S.P(sH, tH);
  pivo.position.set(hx, ySol + 0.006, hz);
  pivo.rotation.y = fi0;
  pivo.userData = { fechada: fi0, giro: delta, id: p.id };
  const malha = (g, mat, nome) => { const o = new THREE.Mesh(uvMetros(g), mat); o.name = nome; o.castShadow = o.receiveShadow = true; pivo.add(o); return o; };
  const lb = (x0, x1, y0, y1, z0, z1) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return g; };
  const yMac = d.piso_y + 1.02 - (ySol + 0.006); // maçaneta a 1,02 m do piso da sala
  const xMac = -lc + 0.065;
  if (/veneziana/i.test(p.tipo)) {
    // P09 e P07: veneziana de alumínio branco (FOT): requadro (montantes e travessas) e aletas no miolo
    malha(lb(-lc + 0.09, -0.09, 0.12, hc - 0.1, zF[0] + 0.004, zF[1] - 0.004), I.veneziana, `${p.id}-aletas`);
    const req = [lb(-lc, -lc + 0.09, 0, hc, zF[0], zF[1]), lb(-0.09, 0, 0, hc, zF[0], zF[1]), lb(-lc + 0.09, -0.09, 0, 0.12, zF[0], zF[1]), lb(-lc + 0.09, -0.09, hc - 0.1, hc, zF[0], zF[1]),
      lb(-lc + 0.09, -0.09, hc * 0.52 - 0.04, hc * 0.52 + 0.04, zF[0], zF[1])];
    malha(juntarGeo(req), I.aluminioBranco, `${p.id}-requadro`);
  } else {
    // folha lisa de alumínio branco (nenhuma das duas salas hoje; mantida para outras portas)
    malha(lb(-lc, 0, 0, hc, zF[0], zF[1]), I.aluminioBranco, `${p.id}-folha`);
  }
  // maçaneta de alavanca nas duas faces e espelho com a fechadura; dobradiças
  const corMac = /preta/i.test(p.tipo) ? I.preto : I.cromado;
  const mac = [];
  const faixa = (z, a, b) => [Math.min(z + a, z + b), Math.max(z + a, z + b)];
  for (const [z, s] of [[zDentro, sz], [zFora, -sz]]) { // s: sentido para fora da face
    mac.push(lb(xMac - 0.022, xMac + 0.022, yMac - 0.09, yMac + 0.05, ...faixa(z, 0, s * 0.008)));       // espelho
    mac.push(lb(xMac - 0.008, xMac + 0.008, yMac - 0.008, yMac + 0.008, ...faixa(z, 0, s * 0.055)));   // haste
    mac.push(lb(xMac - 0.01, xMac + 0.115, yMac - 0.009, yMac + 0.009, ...faixa(z, s * 0.045, s * 0.063))); // alavanca
  }
  malha(juntarGeo(mac), corMac, `${p.id}-macaneta`);
  const dob = [0.2, hc / 2, hc - 0.2].map((y) => lb(-0.006, 0.012, y - 0.05, y + 0.05, ...faixa(zDentro, -sz * 0.004, sz * 0.008)));
  malha(juntarGeo(dob), I.cromado, `${p.id}-dobradicas`);
  for (const o of pivo.children) o.layers.enable(CAMADA_SALAS);
  return pivo;
}

function placaTexto(texto, { fundo = '#f4f4f0', letra = '#1d1f25', borda = '#2a2d33' } = {}) {
  const fazer = () => texturaEtiqueta(240, 80, [{ s: texto, tam: 34, y: 52, peso: 700, fonte: FONTE_TEXTO, espaco: 2.5, cor: letra }], { fundo, borda, px: 4 });
  const mat = new THREE.MeshStandardMaterial({ name: `placa-${texto}`, map: fazer(), roughness: 0.35, metalness: 0.1 });
  aoCarregarFontes(() => { const velho = mat.map; mat.map = fazer(); velho?.dispose(); mat.needsUpdate = true; });
  return mat;
}

function juntarGeo(gs) {
  const v = gs.filter(Boolean).map((g) => uvMetros(g.index ? g.toNonIndexed() : g));
  const r = new THREE.BufferGeometry();
  const n = v.reduce((s, g) => s + g.attributes.position.count, 0);
  for (const nome of ['position', 'normal', 'uv']) {
    const k = nome === 'uv' ? 2 : 3, arr = new Float32Array(n * k); let o = 0;
    for (const g of v) { arr.set(g.attributes[nome].array, o); o += g.attributes[nome].array.length; }
    r.setAttribute(nome, new THREE.BufferAttribute(arr, k));
  }
  return r;
}

/** Janela: espaletas (meia externa no reboco da fachada, meia interna branca), marco, folhas com vidro e peitoris. */
function montarJanela(v, S, e, P, cores) {
  const j = v.janela, L = S.L, y0 = v.y0, y1 = v.y1, tf = [0.035, 0.085];
  // espaleta externa (reboco bege da fachada) e interna (branca)
  for (const [t0, t1, chave] of [[0, tf[0], 'externa'], [tf[1], e, 'interna']]) {
    const g = [S.caixa(-0.005, 0, t0, t1, y0, y1), S.caixa(L, L + 0.005, t0, t1, y0, y1), S.caixa(-0.005, L + 0.005, t0, t1, y1, y1 + 0.005)];
    if (chave === 'externa') for (const gg of g) P.add('rebocoPerto', pintarGeoLocal(gg, cores.bege)); else P.add('parede', ...g);
  }
  // peitoris de granito: o de fora com pingadeira (3,5 cm para fora), o de dentro rente
  P.add('granito', S.caixa(-0.03, L + 0.03, -0.035, tf[0], y0 - 0.025, y0), S.caixa(-0.01, L + 0.01, tf[1], e + 0.015, y0 - 0.02, y0 + 0.004));
  // marco
  const b = 0.03;
  P.add('aluminioBranco', S.caixa(0, b, tf[0], tf[1], y0, y1), S.caixa(L - b, L, tf[0], tf[1], y0, y1), S.caixa(b, L - b, tf[0], tf[1], y1 - b, y1), S.caixa(b, L - b, tf[0], tf[1], y0, y0 + b));
  const vidro = j.vidro === 'impresso' ? 'vidroImpresso' : 'vidroSala'; // Telecom: vidro impresso translúcido (FOT)
  const folha = (s0, s1, t0, t1, ya, yb) => {
    const p = 0.032;
    P.add('aluminioBranco', S.caixa(s0, s0 + p, t0, t1, ya, yb), S.caixa(s1 - p, s1, t0, t1, ya, yb), S.caixa(s0 + p, s1 - p, t0, t1, ya, ya + p), S.caixa(s0 + p, s1 - p, t0, t1, yb - p, yb));
    P.add(vidro, S.caixa(s0 + p, s1 - p, (t0 + t1) / 2 - 0.002, (t0 + t1) / 2 + 0.002, ya + p, yb - p));
  };
  if (/correr/i.test(j.tipo)) {
    const w = (L - 2 * b) / 2 + 0.02;
    folha(b, b + w, 0.04, 0.058, y0 + b, y1 - b);           // folha de fora (trilho externo)
    folha(L - b - w, L - b, 0.062, 0.08, y0 + b, y1 - b);   // folha de dentro
  } else {
    // maxim-ar: duas folhas sobrepostas na altura, fechadas, com travessa no meio
    const ym = (y0 + y1) / 2;
    P.add('aluminioBranco', S.caixa(b, L - b, tf[0], tf[1], ym - 0.015, ym + 0.015));
    folha(b, L - b, 0.05, 0.07, y0 + b, ym - 0.015);
    folha(b, L - b, 0.05, 0.07, ym + 0.015, y1 - b);
  }
}

function pintarGeoLocal(g, cor) {
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set(cor, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/**
 * Monta um cômodo: casca interna fechada com os vãos, porta (pivô), janela, painéis de LED com as luzes e a sombra
 * de contato no pé das paredes. Devolve o grupo, o pivô, as luzes, o Pecas (a mobília entra nele) e as medidas.
 */
function montarComodo(nome, d, ctx) {
  const { I, plano, cores, cal } = ctx;
  const py = d.piso_y, ty = d.teto_y, e = d.espessura_parede;
  const xs = d.comodo.map((p) => p[0]), zs = d.comodo.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const pisoMat = /escuro/i.test(d.acabamentos?.piso ?? '') ? 'porcelanatoEscuro' : 'porcelanato';
  const grupo = new THREE.Group(); grupo.name = `sala-${nome}`;
  const P = new Pecas(`sala-${nome}`);
  const sombras = new Sombras();
  // nível do passeio diante da porta (35 cm para fora do meio do vão)
  const nivelFora = (p) => { const f = PARA_FORA[p.face]; return plano.nivelEm((p.a[0] + p.b[0]) / 2 + f[0] * 0.35, (p.a[1] + p.b[1]) / 2 + f[1] * 0.35); };
  const vaos = vaosDaSala(d, nivelFora);

  // faces internas das quatro paredes (normal para dentro), com os vãos
  const lados = [
    { face: '-Z', A: [x0, z0], B: [x1, z0], n: [0, 1] }, { face: '+X', A: [x1, z0], B: [x1, z1], n: [-1, 0] },
    { face: '+Z', A: [x1, z1], B: [x0, z1], n: [0, -1] }, { face: '-X', A: [x0, z1], B: [x0, z0], n: [1, 0] },
  ];
  const naLinha = (p, l) => (l.face === '-Z' || l.face === '+Z' ? [p[0], l.A[1]] : [l.A[0], p[1]]);
  const cons = new Construtor();
  for (const l of lados) {
    const proj = vaos.filter((v) => v.face === l.face).map((v) => ({ ...v, a: naLinha(v.a, l), b: naLinha(v.b, l) }));
    l.furos = furosNoLado(l.A, l.B, proj, true);
    faceComFuros(cons, l.A, l.B, l.n, py - 0.01, ty + 0.01, l.furos);
    // rodapé do mesmo porcelanato (7 cm × 1,2 cm) e sombra de contato no piso, fora do vão da porta
    const L = Math.hypot(l.B[0] - l.A[0], l.B[1] - l.A[1]), u = [(l.B[0] - l.A[0]) / L, (l.B[1] - l.A[1]) / L];
    const portas = l.furos.filter((f) => f.y0 <= py + 0.2).sort((a, b) => a.s0 - b.s0);
    let s = 0;
    for (const f of [...portas, { s0: L, s1: L }]) {
      if (f.s0 - s > 0.02) {
        const pa = [l.A[0] + u[0] * s, l.A[1] + u[1] * s], pb = [l.A[0] + u[0] * f.s0, l.A[1] + u[1] * f.s0];
        const q = [pa, pb, [pb[0] + l.n[0] * 0.012, pb[1] + l.n[1] * 0.012], [pa[0] + l.n[0] * 0.012, pa[1] + l.n[1] * 0.012]];
        P.add(pisoMat, bx(Math.min(...q.map((t) => t[0])), Math.max(...q.map((t) => t[0])), py, py + 0.07, Math.min(...q.map((t) => t[1])), Math.max(...q.map((t) => t[1]))));
        const k = 0.012;
        sombras.trecho([pa[0] + l.n[0] * k, pa[1] + l.n[1] * k], [pb[0] + l.n[0] * k, pb[1] + l.n[1] * k], l.n, () => py, { largura: 0.2, alfa: 0.24, dy: 0.0015, passo: 0.5 });
      }
      s = f.s1;
    }
  }
  P.add('parede', cons.geometria());
  // piso (juntas alinhadas ao meio do cômodo) e laje do forro: caixas que entram 2 cm nas paredes (sem frestas)
  P.add(pisoMat, deslocarUV(bx(x0 - 0.02, x1 + 0.02, py - 0.12, py, z0 - 0.02, z1 + 0.02), cx - 0.3, cz - 0.3));
  P.add('forro', bx(x0 - 0.02, x1 + 0.02, ty, ty + 0.1, z0 - 0.02, z1 + 0.02));

  // porta: soleira de granito (no nível do passeio; degrau para o piso da sala), marco com guarnições e a folha
  const vp = vaos.find((v) => v.tipo === 'porta'), Sp = sistemaVao(vp);
  const ySol = Math.max(vp.y0, py + 0.006) + 0.004;
  P.add('granito', Sp.caixa(-0.02, Sp.L + 0.02, -0.03, e, py - 0.04, ySol));
  const g = [];
  g.push(Sp.caixa(0, 0.03, -0.012, e + 0.012, ySol, vp.y1), Sp.caixa(Sp.L - 0.03, Sp.L, -0.012, e + 0.012, ySol, vp.y1), Sp.caixa(0, Sp.L, -0.012, e + 0.012, vp.y1 - 0.03, vp.y1));
  for (const [t0, t1, yb] of [[-0.012, 0, vp.y0], [e, e + 0.012, py]]) { // guarnições de fora e de dentro
    g.push(Sp.caixa(-0.045, 0, t0, t1, yb, vp.y1 + 0.045), Sp.caixa(Sp.L, Sp.L + 0.045, t0, t1, yb, vp.y1 + 0.045), Sp.caixa(0, Sp.L, t0, t1, vp.y1, vp.y1 + 0.045));
  }
  P.add('aluminioBranco', ...g);
  const pivo = montarPorta(d, vp, Sp, ySol, I);
  grupo.add(pivo);
  // placa acima do vão, do lado de fora (P07: "Telecom", cinza com letra branca — foto 07; medidas estimadas)
  const pl = d.porta.placa;
  if (pl) {
    const [px, pz] = Sp.P(Sp.L / 2, -0.004), yPl = vp.y1 + 0.045 + (pl.acima_do_vao ?? 0.1) + pl.altura / 2;
    const placa = new THREE.Mesh(new THREE.PlaneGeometry(pl.largura, pl.altura), placaTexto(pl.texto, { fundo: pl.fundo, letra: pl.letra, borda: null }));
    placa.name = `${d.porta.id}-placa`; placa.position.set(px, yPl, pz); placa.rotation.y = Math.atan2(Sp.fora[0], Sp.fora[1]);
    placa.castShadow = false; placa.receiveShadow = true; grupo.add(placa);
    const [ax, az] = Sp.P(Sp.L / 2, -0.002), meia = pl.largura / 2 + 0.006, ao = Sp.fora[1] !== 0; // face ao longo de X?
    P.add('aluminioBranco', bx(ax - (ao ? meia : 0.002), ax + (ao ? meia : 0.002), yPl - pl.altura / 2 - 0.006, yPl + pl.altura / 2 + 0.006,
      az - (ao ? 0.002 : meia), az + (ao ? 0.002 : meia))); // moldura fina atrás da placa
  }

  // janelas
  for (const v of vaos.filter((x) => x.tipo === 'janela')) montarJanela(v, sistemaVao(v), e, P, cores);

  // painéis de LED 60 × 60 embutidos (face emissiva + aro) e as luzes
  const face = new THREE.MeshBasicMaterial({ name: 'sala-led', color: new THREE.Color(COR_LED).multiplyScalar(cal.face) });
  const paineis = [], luzes = [];
  for (const [lx, lz] of d.luzes) {
    const pl = new THREE.PlaneGeometry(0.595, 0.595); pl.rotateX(Math.PI / 2); pl.translate(lx, ty - 0.003, lz);
    paineis.push(pl);
    P.add('aluminioBranco', bx(lx - 0.31, lx + 0.31, ty - 0.008, ty, lz - 0.31, lz - 0.297), bx(lx - 0.31, lx + 0.31, ty - 0.008, ty, lz + 0.297, lz + 0.31),
      bx(lx - 0.31, lx - 0.297, ty - 0.008, ty, lz - 0.297, lz + 0.297), bx(lx + 0.297, lx + 0.31, ty - 0.008, ty, lz - 0.297, lz + 0.297));
    if (!ctx.luzesReais) { luzes.push({ userData: { centro: [lx, ty - 0.06, lz] }, position: V(lx, ty - 0.06, lz), virtual: true }); continue; }
    const luz = new THREE.PointLight(COR_LED, cal.painel, 7, 2);
    luz.name = `sala-${nome}-luz-${luzes.length + 1}`;
    luz.position.set(lx, ty - 0.06, lz);
    luz.castShadow = true; luz.shadow.mapSize.set(512, 512);
    luz.shadow.bias = -0.004; luz.shadow.normalBias = 0.015; luz.shadow.radius = 2;
    luz.shadow.camera.near = 0.02; luz.shadow.camera.far = 7;
    luz.shadow.camera.layers.set(CAMADA_SALAS); // só as malhas do cômodo entram no mapa de sombra desta luz
    luz.userData.centro = [lx, ty - 0.06, lz];
    luzes.push(luz); grupo.add(luz);
  }
  const mp = new THREE.Mesh(juntarGeo(paineis), face); mp.name = `sala-${nome}-paineis-led`; mp.castShadow = false; mp.receiveShadow = false;
  grupo.add(mp);

  const centroPorta = [(vp.a[0] + vp.b[0]) / 2, py + 1.05, (vp.a[1] + vp.b[1]) / 2];
  return {
    grupo, P, sombras, pivo, luzes, pisoMat,
    medidas: { x0, x1, z0, z1, cx, cz, py, ty, e },
    info: {
      setor: d.setor, predio: d.predio, nome_planta: d.nome_planta,
      centro: [+cx.toFixed(3), +((py + ty) / 2).toFixed(3), +cz.toFixed(3)], piso_y: py, teto_y: ty,
      comodo: { x: [x0, x1], z: [z0, z1] },
      porta: { id: d.porta.id, codigo: d.porta.codigo, centro: centroPorta.map((v) => +v.toFixed(3)), normal_fora: [PARA_FORA[d.porta.face][0], 0, PARA_FORA[d.porta.face][1]], soleira_y: +ySol.toFixed(3) },
      luzes: d.luzes.map(([x, z]) => [x, +(ty - 0.06).toFixed(3), z]),
    },
  };
}

// --- mobília -------------------------------------------------------------------------------------------------------
/** Barra (tubo) de seção circular entre dois pontos locais. */
function tubo(a, b, r = 0.011, seg = 8) {
  const A = V(...a), B = V(...b), L = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(r, r, L, seg, 1, false);
  g.translate(0, L / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), B.clone().sub(A).normalize());
  g.applyQuaternion(q); g.translate(A.x, A.y, A.z);
  return g;
}

/** Cadeira de visita em balanço (modelo do síndico): estrutura cromada em S, assento e encosto estofados mostarda. Local: frente para −Z. */
function cadeiraBalanco(add, x, z, py, ang) {
  const T = (g) => colocar(g, M(x, py, z, ang));
  for (const s of [-1, 1]) {
    const lx = s * 0.235, r = 0.0105;
    const pts = [[lx, 0.011, 0.2], [lx, 0.011, -0.24], [lx, 0.06, -0.285], [lx, 0.35, -0.29], [lx, 0.415, -0.25], [lx, 0.425, 0.14], [lx, 0.47, 0.2], [lx, 0.86, 0.255]];
    for (let k = 0; k < pts.length - 1; k++) add('cromado', T(tubo(pts[k], pts[k + 1], r)));
  }
  add('cromado', T(tubo([-0.235, 0.011, 0.2], [0.235, 0.011, 0.2], 0.0105)));
  const assento = bx(-0.225, 0.225, 0.425, 0.49, -0.27, 0.17); add('tecidoMostarda', T(assento));
  const enc = bx(-0.22, 0.22, 0, 0.34, -0.03, 0.025); enc.rotateX(-0.12); enc.translate(0, 0.5, 0.23); add('tecidoMostarda', T(enc));
}

/** Cadeira executiva (modelo do síndico): couro marrom com gomos horizontais, base preta de 5 pés com rodízios. Local: frente para −Z. */
function cadeiraExecutiva(add, x, z, py, ang) {
  const T = (g) => colocar(g, M(x, py, z, ang));
  for (let k = 0; k < 5; k++) {
    const a = (k * 2 * Math.PI) / 5 + 0.3;
    const pe = caixaL(0.036, 0.03, 0.31); pe.translate(0, 0.055, 0.155); pe.rotateY(a); add('preto', T(pe));
    const ro = new THREE.CylinderGeometry(0.025, 0.025, 0.04, 10); ro.rotateZ(Math.PI / 2); ro.rotateY(a); ro.translate(Math.sin(a) * 0.3, 0.025, Math.cos(a) * 0.3); add('preto', T(ro));
  }
  add('cromado', T(cil(0.024, 0.34).translate(0, 0.08, 0)));
  add('preto', T(bx(-0.13, 0.13, 0.41, 0.45, -0.14, 0.13)));
  add('couro', T(bx(-0.26, 0.26, 0.45, 0.54, -0.27, 0.23)));
  // encosto alto em gomos (costuras horizontais: frisos escuros entre os gomos)
  const n = 5, h0 = 0.58, h1 = 1.2;
  for (let k = 0; k < n; k++) {
    const y0 = h0 + (h1 - h0) * k / n + 0.006, y1 = h0 + (h1 - h0) * (k + 1) / n - 0.006;
    const g = bx(-0.245, 0.245, y0, y1, -0.045, 0.035); g.rotateX(-0.1); g.translate(0, 0, 0.3); add('couro', T(g));
  }
  const fundo = bx(-0.24, 0.24, h0, h1, 0.03, 0.06); fundo.rotateX(-0.1); fundo.translate(0, 0, 0.3); add('couroEscuro', T(fundo));
  for (const s of [-1, 1]) { // braços
    add('preto', T(bx(s * 0.275 - 0.015, s * 0.275 + 0.015, 0.5, 0.7, -0.05, 0.02)));
    add('couro', T(bx(s * 0.275 - 0.035, s * 0.275 + 0.035, 0.7, 0.74, -0.22, 0.1)));
  }
}

/** Vaso de arame (perfil de revolução, malha vazada). */
function vasoArame(add, x, y, z, h = 0.22) {
  const perfil = [[0.012, 0], [0.06, 0.012], [0.095, 0.07], [0.1, 0.11], [0.08, 0.17], [0.03, 0.205], [0.032, h]].map(([r, yy]) => new THREE.Vector2(r, yy));
  const g = new THREE.LatheGeometry(perfil, 24); g.translate(x, y, z);
  add('arame', g);
  add('arame', cil(0.05, 0.004, 16).translate(x, y, z));
}

function mobiliaAdministracao(c, ctx) {
  const { P, sombras, medidas: { py, x0, x1, z0, z1, ty } } = c;
  const add = (k, ...g) => P.add(k, ...g), caixas = [];
  const caixa = (nome, a0, a1, y0, y1, b0, b1) => caixas.push({ nome, min: [a0, py + y0, b0], max: [a1, py + y1, b1] });
  const base = (a0, a1, b0, b1, alfa = 0.32, largura = 0.12) => sombras.contorno([[a0, b0], [a1, b0], [a1, b1], [a0, b1]], () => py, { largura, alfa, dy: 0.0015, passo: 0.4 });
  const Y = (h) => py + h;
  // Layout do modelo 3D "Sala administrativa" do síndico (dados.salas.administracao.mobilia; ±0,10 m)
  const mb = ctx.dados.mobilia ?? {};

  // aparador baixo ao longo da parede +Z: 5 módulos de 2 gavetas, frentes claras sem puxador (frisos), tampo amadeirado
  const ap = mb.aparador ?? { x: [x0, x1], profundidade: 0.5, altura: 0.75, modulos: 5 };
  const [ax0, ax1] = [Math.max(x0, ap.x[0]), Math.min(x1, ap.x[1])], az1 = z1, az0 = z1 - ap.profundidade, ah = ap.altura;
  add('madeiraClara', bx(ax0, ax1, Y(ah - 0.03), Y(ah), az0 - 0.01, az1));
  add('frenteClara', bx(ax0, ax1, Y(0.08), Y(ah - 0.03), az0 + 0.02, az1)); // caixa
  add('preto', bx(ax0 + 0.02, ax1 - 0.02, Y(0), Y(0.08), az0 + 0.06, az1)); // rodapé recuado
  const nm = ap.modulos ?? 5, lm = (ax1 - ax0) / nm, hf = (ah - 0.03 - 0.08) / 2;
  for (let k = 0; k < nm; k++) for (let j = 0; j < 2; j++) {
    const a0 = ax0 + k * lm + 0.002, a1 = ax0 + (k + 1) * lm - 0.002, b0 = 0.08 + j * hf + 0.002, b1 = 0.08 + (j + 1) * hf - 0.002;
    add('frenteClara', bx(a0, a1, Y(b0), Y(b1), az0, az0 + 0.02));
  }
  caixa('aparador', ax0, ax1, 0, ah, az0 - 0.01, az1); base(ax0, ax1, az0, az1, 0.3, 0.1);
  add('papel', colocar(bx(-0.12, 0.12, 0, 0.012, -0.08, 0.08), M(60.9, Y(ah), az0 + 0.22, 0.2))); // bandeja de papéis

  // prateleiras sobre o aparador, com dois montantes pretos na ponta +X; vasos de arame e esferas decorativas
  const prat = mb.prateleiras ?? [{ x: [59.83, x1], altura: 2.2, profundidade: 0.28 }, { x: [60.36, x1], altura: 1.85, profundidade: 0.28 }];
  for (const pr of prat) {
    const [p0, p1] = [Math.max(x0, pr.x[0]), Math.min(x1, pr.x[1])];
    add('madeiraClara', bx(p0, p1, Y(pr.altura - 0.03), Y(pr.altura), z1 - pr.profundidade, z1));
    caixa('prateleira', p0, p1, pr.altura - 0.03, pr.altura, z1 - pr.profundidade, z1);
  }
  const hMin = Math.min(...prat.map((pr) => pr.altura)) - 0.06;
  for (const dx of [0.04, 0.2]) add('preto', bx(x1 - dx - 0.03, x1 - dx, Y(hMin), ty, z1 - 0.2, z1 - 0.185));
  const [pa, pb] = prat;
  if (pa) { vasoArame(add, x1 - 0.42, Y(pa.altura), z1 - 0.14, 0.24); vasoArame(add, x1 - 0.68, Y(pa.altura), z1 - 0.13, 0.19); }
  if (pb) for (const [dx, r] of [[1.45, 0.055], [1.62, 0.048]]) { const g = new THREE.SphereGeometry(r, 16, 12); g.translate(x1 - dx, Y(pb.altura) + r, z1 - 0.14); add('rattan', g); }

  // painel de madeira na parede −X, do piso ao forro; a mesa encosta nele
  const pn = mb.painel ?? { z: [-92.35, -91.43], espessura: 0.025 };
  add('madeiraPainel', bx(x0, x0 + pn.espessura, Y(0), ty, pn.z[0], pn.z[1]));
  caixa('painel', x0, x0 + pn.espessura, 0, ty - py, pn.z[0], pn.z[1]);

  // mesa (2,28 × 0,77): tampo amadeirado, painel frontal e pé-painel claros; gaveteiro branco sob a ponta −X
  const me = mb.mesa ?? { x: [x0 + pn.espessura, 60.93], z: [-92.28, -91.51], altura: 0.75 };
  const [mx0, mx1] = me.x, [mz0, mz1] = me.z, T = Y(me.altura);
  add('madeiraClara', bx(mx0, mx1, T - 0.03, T, mz0, mz1));
  add('frenteClara', bx(mx1 - 0.03, mx1, Y(0), T - 0.03, mz0 + 0.03, mz1 - 0.03)); // pé-painel (+X)
  add('frenteClara', bx(mx0 + 0.01, mx1 - 0.03, Y(0.12), T - 0.03, mz0 + 0.04, mz0 + 0.06)); // painel frontal (lado das visitas)
  add('frenteClara', bx(mx0 + 0.02, mx0 + 0.44, Y(0.03), Y(0.62), mz1 - 0.55, mz1 - 0.03)); // gaveteiro
  for (const [h0, h1] of [[0.05, 0.24], [0.25, 0.43], [0.44, 0.61]]) add('papel', bx(mx0 + 0.03, mx0 + 0.43, Y(h0), Y(h1), mz1 - 0.032, mz1 - 0.028));
  caixa('mesa', mx0, mx1, 0, me.altura, mz0, mz1);
  base(mx1 - 0.03, mx1, mz0 + 0.03, mz1 - 0.03, 0.28, 0.08); base(mx0 + 0.01, mx1 - 0.03, mz0 + 0.04, mz0 + 0.06, 0.2, 0.1);

  // cadeira executiva atrás da mesa e duas de visita (balanço) do lado da porta
  const ce = mb.cadeira_executiva?.centro ?? [59.55, -91.1];
  cadeiraExecutiva(add, ce[0], ce[1], py, 0.05); // de frente para a mesa (−Z)
  caixa('cadeira', ce[0] - 0.33, ce[0] + 0.33, 0, 1.22, ce[1] - 0.3, ce[1] + 0.38); base(ce[0] - 0.26, ce[0] + 0.26, ce[1] - 0.26, ce[1] + 0.26, 0.16, 0.2);
  for (const [cx, cz] of mb.cadeiras_visita?.centros ?? [[60.06, -92.55], [59.12, -92.55]]) {
    cadeiraBalanco(add, cx, cz, py, Math.PI); // de frente para a mesa (+Z)
    caixa('cadeira-visita', cx - 0.26, cx + 0.26, 0, 0.87, cz - 0.3, cz + 0.27);
    base(cx - 0.24, cx + 0.24, cz - 0.27, cz + 0.2, 0.14, 0.1);
  }

  // bancada suspensa na parede da porta (sob a janela): bebedouro de galão e cafeteira vermelha
  const bq = mb.bancada_agua ?? { x: [x0, 60.16], profundidade: 0.44, topo: 0.8, base: 0.6, bebedouro: [58.93, -93.66], cafeteira: [59.7, -93.7] };
  const [qx0, qx1] = [Math.max(x0, bq.x[0]), bq.x[1]], qz0 = z0, qz1 = z0 + bq.profundidade;
  add('madeiraClara', bx(qx0, qx1, Y(bq.topo - 0.03), Y(bq.topo), qz0, qz1));
  add('frenteClara', bx(qx0, qx1, Y(bq.base), Y(bq.topo - 0.03), qz0, qz1 - 0.005));
  add('madeiraClara', bx(qx0, qx1, Y(bq.base - 0.02), Y(bq.base), qz0, qz1));
  for (let k = 1; k < 3; k++) { const xx = qx0 + (qx1 - qx0) * k / 3; add('preto', bx(xx - 0.002, xx + 0.002, Y(bq.base + 0.01), Y(bq.topo - 0.04), qz1 - 0.006, qz1 - 0.003)); }
  caixa('bancada-agua', qx0, qx1, bq.base - 0.02, bq.topo, qz0, qz1);
  const [wx, wz] = bq.bebedouro, tq = Y(bq.topo);
  add('plasticoCinza', bx(wx - 0.15, wx + 0.15, tq, tq + 0.36, wz - 0.16, wz + 0.16));
  add('plasticoBranco', bx(wx - 0.11, wx + 0.11, tq + 0.06, tq + 0.24, wz + 0.16, wz + 0.165));
  for (const [dx, mat] of [[-0.05, 'torneiraAzul'], [0.05, 'torneiraVermelha']]) add(mat, cil(0.014, 0.05, 10).rotateX(Math.PI / 2).translate(wx + dx, tq + 0.2, wz + 0.185));
  const galao = new THREE.LatheGeometry([[0.03, 0], [0.03, 0.05], [0.12, 0.09], [0.135, 0.13], [0.135, 0.42], [0.12, 0.47], [0.01, 0.49]].map(([r, yy]) => new THREE.Vector2(r, yy)), 28);
  galao.translate(wx, tq + 0.36, wz); add('galao', galao);
  const [cfx, cfz] = bq.cafeteira;
  add('vermelho', bx(cfx - 0.11, cfx + 0.11, tq, tq + 0.34, cfz - 0.15, cfz + 0.11));
  add('preto', bx(cfx - 0.1, cfx + 0.1, tq + 0.3, tq + 0.36, cfz - 0.14, cfz + 0.1), bx(cfx - 0.09, cfx + 0.09, tq + 0.01, tq + 0.03, cfz + 0.11, cfz + 0.2));
  add('vidroEscuro', cil(0.06, 0.15, 16).translate(cfx, tq + 0.03, cfz + 0.15));
  caixa('bebedouro', wx - 0.16, wx + 0.16, bq.topo, bq.topo + 0.85, wz - 0.17, wz + 0.19); caixa('cafeteira', cfx - 0.12, cfx + 0.12, bq.topo, bq.topo + 0.36, cfz - 0.16, cfz + 0.22);

  // interruptores (duas placas à esquerda da porta, vista de dentro)
  for (const sx of [61.1, 60.95]) add('plasticoBranco', bx(sx - 0.04, sx + 0.04, Y(1.01), Y(1.13), z0, z0 + 0.008));

  // quadro de distribuição QDCP-3 (E06; FOT adm.jpg) embutido na divisória +X, junto da porta: a folha aberta encosta
  // na frente dele
  const q = ctx.quadro, qx = x1;
  add('acoClaro', bx(qx - 0.01, qx + 0.002, q.y[0], q.y[1], q.z[0], q.z[1]));
  add('acoCinza', bx(qx - 0.013, qx - 0.01, q.y[0] + 0.015, q.y[1] - 0.015, q.z[0] + 0.015, q.z[1] - 0.015));
  add('preto', bx(qx - 0.02, qx - 0.013, (q.y[0] + q.y[1]) / 2 - 0.025, (q.y[0] + q.y[1]) / 2 + 0.025, q.z[1] - 0.045, q.z[1] - 0.03));
  caixa('quadro-QDCP-3', qx - 0.02, qx, q.y[0] - py, q.y[1] - py, q.z[0], q.z[1]);

  // destino do olhar: a caixa "Arquivo do mês" e a nota fiscal (fictícia) da peça de estúdio do Administrativo,
  // sobre a ponta +X da mesa (a mais próxima da porta), de frente para quem entra; papéis e porta-canetas discretos
  const [bxA, bzA] = [mx1 - 0.4, mz0 + 0.4];
  add('papel', colocar(bx(-0.105, 0.105, 0, 0.004, -0.15, 0.15), M(mx1 - 0.95, T, mz0 + 0.38, 0.3)), colocar(bx(-0.105, 0.105, 0.004, 0.006, -0.15, 0.15), M(mx1 - 0.94, T, mz0 + 0.37, 0.38)));
  add('preto', cil(0.034, 0.1, 14).translate(mx1 - 0.12, T, mz1 - 0.12));
  for (const [dx, dz, a] of [[0.012, 0.0, 0.12], [-0.01, 0.01, -0.1], [0.0, -0.014, 0.06]]) { const pe = cil(0.004, 0.15, 6); pe.rotateZ(a); pe.translate(mx1 - 0.12 + dx, T + 0.01, mz1 - 0.12 + dz); add(a > 0.1 ? 'caboAzul' : 'preto', pe); }
  const est = estudioAdm.montar({ tema: ctx.tema, set: { ambiente: ctx.env } });
  est.animar(1);
  const arq = est.grupo; arq.name = 'arquivo-do-mes-mesa';
  arq.scale.setScalar(ESCALA_ARQUIVO); // caixa de arquivo de mesa (~16 × 38 cm), destino do olhar da chegada
  arq.position.set(bxA, T, bzA); arq.rotation.y = Math.atan2(61.7 - bxA, -93.35 - bzA);
  arq.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; for (const m of [].concat(o.material)) { reduzirTexturas(m, 3); ctx.gancho(m); } } });
  c.grupo.add(arq);
  base(bxA - 0.1, bxA + 0.1, bzA - 0.16, bzA + 0.16, 0.22, 0.05);
  caixa('arquivo-do-mes', bxA - 0.2, bxA + 0.2, me.altura, me.altura + 0.25, bzA - 0.25, bzA + 0.25);
  return caixas;
}


/** Reduz as texturas de canvas grandes de um material (as do estúdio são feitas para o close de câmera). */
function reduzirTexturas(m, k) {
  for (const chave of ['map', 'alphaMap', 'emissiveMap', 'roughnessMap']) {
    const t = m[chave];
    if (!t?.image || !(t.image.width > 600)) continue;
    const c = novoCanvas(Math.round(t.image.width / k), Math.round(t.image.height / k)), x = c.getContext('2d');
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(t.image, 0, 0, c.width, c.height);
    const n = t.colorSpace === THREE.SRGBColorSpace ? texturaCor(c) : texturaDados(c);
    n.wrapS = t.wrapS; n.wrapT = t.wrapT; n.repeat.copy(t.repeat);
    if (m.emissiveMap === t && chave !== 'emissiveMap') m.emissiveMap = n;
    m[chave] = n; t.dispose();
  }
}

/** Lata de tinta (corpo metálico, rótulo em volta, tampa e alça). */
function lata(add, x, y, z, r, h, rot) {
  add('lataTinta', cil(r, h, 20).translate(x, y, z), cil(r * 1.02, 0.012, 20).translate(x, y + h - 0.012, z));
  const rot0 = new THREE.CylinderGeometry(r * 1.004, r * 1.004, h * 0.62, 24, 1, true); rot0.translate(x, y + h * 0.45, z);
  add(rot, rot0);
}

function mobiliaZeladoria(c, ctx) {
  const { P, sombras, medidas: { py } } = c;
  const add = (k, ...g) => P.add(k, ...g), caixas = [];
  const caixa = (nome, x0, x1, y0, y1, z0, z1) => caixas.push({ nome, min: [x0, py + y0, z0], max: [x1, py + y1, z1] });
  const base = (x0, x1, z0, z1, alfa = 0.32, largura = 0.12) => sombras.contorno([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], () => py, { largura, alfa, dy: 0.0015, passo: 0.4 });
  const Y = (h) => py + h;
  const d = ctx.dados;

  // 4 armários de telecom de chapa cinza na parede −Z (FOT 07.jpg), do piso + 0,30 ao piso + 1,75, com respiros
  const at = d.armarios_telecom, n = at.quantidade ?? 4, [tx0, tx1] = at.x, [tz0, tz1] = at.z, [ty0, ty1] = at.y, lw = (tx1 - tx0) / n;
  const portas = [];
  for (let k = 0; k < n; k++) {
    const a0 = tx0 + k * lw + 0.008, a1 = tx0 + (k + 1) * lw - 0.008;
    add('acoClaro', bx(a0, a1, ty0, ty1, tz0, tz1 - 0.014));
    const pl = new THREE.PlaneGeometry(a1 - a0 - 0.01, ty1 - ty0 - 0.01); pl.translate((a0 + a1) / 2, (ty0 + ty1) / 2, tz1 - 0.004);
    portas.push(pl);
    add('acoClaro', bx(a0 + 0.002, a1 - 0.002, ty0 + 0.002, ty1 - 0.002, tz1 - 0.014, tz1 - 0.005));
    add('preto', bx(a1 - 0.06, a1 - 0.04, (ty0 + ty1) / 2 - 0.09, (ty0 + ty1) / 2 + 0.09, tz1 - 0.004, tz1 + 0.012));
    add('cromado', cil(0.011, 0.012, 12).rotateX(Math.PI / 2).translate(a1 - 0.05, (ty0 + ty1) / 2 + 0.14, tz1 + 0.002));
    for (const y of [ty0 + 0.25, ty1 - 0.25]) add('preto', bx(a0 + 0.004, a0 + 0.016, y - 0.04, y + 0.04, tz1 - 0.004, tz1 + 0.004));
  }
  const mp = new THREE.Mesh(juntarGeo(portas), ctx.I.armarioTelecom); mp.name = 'sala-zeladoria-armarios-telecom-portas'; mp.castShadow = mp.receiveShadow = true; c.grupo.add(mp);
  caixa('armarios-telecom', tx0, tx1, ty0 - py, ty1 - py, tz0, tz1 + 0.015);

  // bancada 1,80 × 0,60 encostada na parede +Z: tampo de madeira a 0,90, estrutura metálica e prateleira de baixo.
  // A ponta +X fica livre (X 62,60–62,90 sobre o tampo e até 0,60 acima dele): lugar do retalho de perfil com a chave.
  const [bx0, bx1, bz0, bz1] = [61.1, 62.9, -96.99, -96.39];
  add('tampo', deslocarUV(bx(bx0, bx1, Y(0.86), Y(0.9), bz0, bz1), bx0, bz0));
  for (const x of [bx0 + 0.03, bx1 - 0.07]) for (const z of [bz0 + 0.03, bz1 - 0.07]) add('acoAzul', bx(x, x + 0.04, Y(0), Y(0.86), z, z + 0.04));
  add('acoAzul', bx(bx0 + 0.03, bx1 - 0.03, Y(0.8), Y(0.86), bz0 + 0.03, bz0 + 0.05), bx(bx0 + 0.03, bx1 - 0.03, Y(0.8), Y(0.86), bz1 - 0.05, bz1 - 0.03));
  add('acoAzul', bx(bx0 + 0.03, bx0 + 0.05, Y(0.8), Y(0.86), bz0 + 0.05, bz1 - 0.05), bx(bx1 - 0.05, bx1 - 0.03, Y(0.8), Y(0.86), bz0 + 0.05, bz1 - 0.05));
  add('acoAzul', bx(bx0 + 0.07, bx1 - 0.07, Y(0.14), Y(0.155), bz0 + 0.05, bz1 - 0.05));
  for (const x of [bx0 + 0.03, bx1 - 0.07]) for (const z of [bz0 + 0.03, bz1 - 0.07]) add('borracha', bx(x - 0.005, x + 0.045, Y(0), Y(0.008), z - 0.005, z + 0.045));
  caixa('bancada', bx0, bx1, 0, 0.9, bz0, bz1);
  for (const x of [bx0 + 0.03, bx1 - 0.07]) for (const z of [bz0 + 0.03, bz1 - 0.07]) base(x, x + 0.04, z, z + 0.04, 0.3, 0.07);
  base(bx0 + 0.07, bx1 - 0.07, bz0 + 0.05, bz1 - 0.05, 0.1, 0.25);
  const T = Y(0.9);
  // morsa na ponta −X, caixa de ferramentas e organizador de parafusos ao fundo, chave de fenda e fita isolante em uso
  add('acoAzul', bx(61.17, 61.37, T, T + 0.06, -96.98, -96.84), bx(61.2, 61.34, T + 0.06, T + 0.1, -97.0, -96.94));
  add('ferro', bx(61.18, 61.36, T + 0.06, T + 0.12, -96.945, -96.93), bx(61.18, 61.36, T + 0.06, T + 0.12, -96.905, -96.89), cil(0.006, 0.17, 8).rotateX(Math.PI / 2).translate(61.27, T + 0.08, -97.08));
  add('plasticoAzul', bx(61.5, 61.98, T, T + 0.17, -96.62, -96.42)); add('plasticoLaranja', bx(61.5, 61.98, T + 0.17, T + 0.19, -96.625, -96.415));
  add('preto', bx(61.6, 61.88, T + 0.22, T + 0.235, -96.53, -96.51), bx(61.6, 61.615, T + 0.19, T + 0.235, -96.53, -96.51), bx(61.865, 61.88, T + 0.19, T + 0.235, -96.53, -96.51));
  add('plasticoTransl', bx(62.08, 62.42, T, T + 0.16, -96.56, -96.42));
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) add('plasticoLaranja', bx(62.1 + i * 0.08, 62.165 + i * 0.08, T + 0.012 + j * 0.05, T + 0.05 + j * 0.05, -96.565, -96.558));
  const ch = (g) => colocar(g, M(61.78, T, -96.82, 0.7));
  add('caboAmarelo', ch(cil(0.015, 0.1, 10).rotateZ(Math.PI / 2).translate(0.05, 0.015, 0))); add('ferro', ch(cil(0.0035, 0.13, 6).rotateZ(Math.PI / 2).translate(-0.08, 0.015, 0)));
  add('preto', cil(0.03, 0.019, 18).translate(62.28, T, -96.83)); add('fita', cil(0.016, 0.0195, 14).translate(62.28, T, -96.83));
  add('caixaLampada', bx(62.37, 62.45, T, T + 0.13, -96.8, -96.72));
  caixa('bancada-objetos', 61.15, 62.45, 0.9, 1.15, -97.0, -96.42);

  // painel de ferramentas (chapa perfurada) acima da bancada, 2 cm afastado da parede, com o contorno das ferramentas
  const zb = bz1 - 0.026, yb0 = Y(PAINEL.v0), yb1 = Y(PAINEL.v1);
  const cons = new Construtor();
  cons.quad([PAINEL.x1, yb0, zb], [PAINEL.x0, yb0, zb], [PAINEL.x0, yb1, zb], [PAINEL.x1, yb1, zb], null, [[1, 0], [0, 0], [0, 1], [1, 1]]);
  const placa = new THREE.Mesh(cons.geometria(), ctx.I.painel); placa.name = 'sala-zeladoria-painel-ferramentas'; placa.castShadow = placa.receiveShadow = true; c.grupo.add(placa);
  add('acoAzul', bx(PAINEL.x0 - 0.02, PAINEL.x1 + 0.02, yb0 - 0.02, yb0, zb, bz1), bx(PAINEL.x0 - 0.02, PAINEL.x1 + 0.02, yb1, yb1 + 0.02, zb, bz1),
    bx(PAINEL.x0 - 0.02, PAINEL.x0, yb0, yb1, zb, bz1), bx(PAINEL.x1, PAINEL.x1 + 0.02, yb0, yb1, zb, bz1));
  const zf = zb - 0.012; // ferramentas penduradas 12 mm à frente da chapa (ganchos)
  for (const fe of FERRAMENTAS) {
    if (fe.ausente) continue;
    for (const pa of fe.partes) {
      let g;
      if (pa.f === 'ret') g = bx(PAINEL.x0 + pa.u[0], PAINEL.x0 + pa.u[1], yb0 + pa.v[0], yb0 + pa.v[1], zf - pa.esp, zf);
      else {
        const s = new THREE.Shape(pa.p.map(([u, v]) => new THREE.Vector2(PAINEL.x0 + u, yb0 + v)));
        g = new THREE.ExtrudeGeometry(s, { depth: pa.esp, bevelEnabled: false }); g.translate(0, 0, zf - pa.esp); uvMetros(g);
      }
      add(pa.mat, g);
    }
    // gancho de arame no alto da peça principal
    const p0 = fe.partes[0], uu = p0.f === 'ret' ? (p0.u[0] + p0.u[1]) / 2 : p0.p.reduce((s, q) => s + q[0], 0) / p0.p.length;
    const vv = p0.f === 'ret' ? p0.v[1] : Math.max(...p0.p.map((q) => q[1]));
    add('cromado', bx(PAINEL.x0 + uu - 0.002, PAINEL.x0 + uu + 0.002, yb0 + vv - 0.004, yb0 + vv + 0.002, zf - 0.03, zb));
  }
  caixa('painel-ferramentas', PAINEL.x0 - 0.02, PAINEL.x1 + 0.02, PAINEL.v0 - 0.02, PAINEL.v1 + 0.02, zf - 0.05, bz1);

  // estante metálica junto da janela (cantoneiras e 5 prateleiras) com os materiais de uso
  const [sx0, sx1, sz0, sz1] = [60.63, 61.03, -96.94, -96.39], ns = [0.06, 0.46, 0.86, 1.26, 1.66];
  for (const x of [sx0, sx1 - 0.03]) for (const z of [sz0, sz1 - 0.03]) add('acoClaro', bx(x, x + 0.03, Y(0), Y(1.8), z, z + 0.03));
  for (const h of ns) add('acoClaro', bx(sx0, sx1, Y(h), Y(h + 0.012), sz0, sz1), bx(sx0, sx1, Y(h - 0.03), Y(h), sz0, sz0 + 0.006), bx(sx0, sx1, Y(h - 0.03), Y(h), sz1 - 0.006, sz1));
  const rot = (t, o) => ctx.rotulo(t, o);
  const L1 = Y(ns[0] + 0.012), L2 = Y(ns[1] + 0.012), L3 = Y(ns[2] + 0.012), L4 = Y(ns[3] + 0.012), L5 = Y(ns[4] + 0.012);
  const rotTinta = rot('TINTA ACRÍLICA', { l: 90, a: 40, tam: 7, fundo: '#eef0f1', cor: '#2b4f86' });
  ctx.I.rotuloTinta = rotTinta;
  lata(add, 60.83, L1, -96.75, 0.15, 0.36, 'rotuloTinta');
  lata(add, 60.8, L1, -96.5, 0.085, 0.19, 'rotuloTinta');
  for (const [z, k] of [[-96.84, 0], [-96.66, 1], [-96.5, 2]]) lata(add, 60.82 + (k === 1 ? 0.03 : 0), L2, z, 0.085, 0.19, 'rotuloTinta');
  for (const [z, a] of [[-96.82, 0.1], [-96.55, -0.15]]) { // rolos de pintura deitados na prateleira de cima das latas
    const rg = (g) => colocar(g, M(60.86, L3, z, a));
    add('rolo', rg(cil(0.03, 0.23, 14).rotateZ(Math.PI / 2).translate(0.115, 0.03, 0)));
    add('caboAmarelo', rg(cil(0.012, 0.13, 8).rotateZ(Math.PI / 2).translate(-0.06, 0.03, -0.0)));
  }
  const etiquetas = [['ELÉTRICA', L4, -96.86], ['HIDRÁULICA', L4, -96.62], ['PARAFUSOS', L5, -96.86], ['LÂMPADAS', L5, -96.62]];
  for (const [t, y, z] of etiquetas) {
    add(t === 'HIDRÁULICA' || t === 'LÂMPADAS' ? 'plasticoAzul' : 'plasticoLaranja', bx(60.66, 61.0, y, y + 0.15, z, z + 0.22));
    const chave = `rotulo-${t}`; ctx.I[chave] = rot(t, { l: 70, a: 24, tam: 9.5 });
    const g = new THREE.PlaneGeometry(0.11, 0.038); g.rotateY(Math.PI / 2); g.translate(61.003, y + 0.09, z + 0.11); add(chave, g);
  }
  add('fita', cil(0.05, 0.048, 18).translate(60.78, L3, -96.42 - 0.08), cil(0.05, 0.048, 18).translate(60.9, L3, -96.42 - 0.08));
  for (let k = 0; k < 3; k++) add('caixaLampada', bx(60.68 + k * 0.1, 60.76 + k * 0.1, L3, L3 + 0.13, -96.68, -96.6));
  caixa('estante', sx0, sx1, 0, 1.8, sz0, sz1); base(sx0, sx1, sz0, sz1, 0.28);

  // balde e escada dobrável (fechada) encostados na lateral da estante
  const [bxb, bzb] = [61.27, -97.32];
  const corpo = new THREE.CylinderGeometry(0.15, 0.122, 0.27, 24, 1, true); corpo.translate(bxb, py + 0.135, bzb);
  const fundo = new THREE.CircleGeometry(0.122, 24); fundo.rotateX(-Math.PI / 2); fundo.translate(bxb, py + 0.01, bzb);
  const borda = new THREE.TorusGeometry(0.15, 0.006, 6, 28); borda.rotateX(Math.PI / 2); borda.translate(bxb, py + 0.27, bzb);
  const alca = new THREE.TorusGeometry(0.145, 0.003, 4, 20, Math.PI); alca.rotateY(0.6); alca.translate(bxb, py + 0.25, bzb);
  add('balde', corpo, fundo, borda); add('cromado', alca);
  caixa('balde', bxb - 0.16, bxb + 0.16, 0, 0.3, bzb - 0.16, bzb + 0.16); base(bxb - 0.12, bxb + 0.12, bzb - 0.12, bzb + 0.12, 0.25, 0.08);
  const esc = (g) => colocar(g, M(60.84, py, -97.16, 0, 0.165));
  for (const s of [-1, 1]) add('lamina', esc(bx(s * 0.2 - 0.02, s * 0.2 + 0.02, 0, 1.24, -0.012, 0.012)), esc(bx(s * 0.19 - 0.018, s * 0.19 + 0.018, 0.02, 1.15, 0.016, 0.04)));
  for (let k = 0; k < 4; k++) add('lamina', esc(bx(-0.18, 0.18, 0.25 + k * 0.25, 0.27 + k * 0.25, -0.04, 0.012)));
  add('borracha', esc(bx(-0.22, 0.22, 1.24, 1.27, -0.015, 0.045)));
  for (const s of [-1, 1]) add('borracha', esc(bx(s * 0.2 - 0.024, s * 0.2 + 0.024, 0, 0.03, -0.016, 0.016)));
  caixa('escada', 60.6, 61.08, 0, 1.27, -97.2, -96.94);

  // quadro de distribuição QDCP-2 (E06) embutido na parede +Z, junto da porta (atrás da folha aberta)
  const q = d.quadro, qz = d.comodo.reduce((m, p) => Math.max(m, p[1]), -Infinity);
  add('acoClaro', bx(q.x[0], q.x[1], q.y[0], q.y[1], qz - 0.008, qz + 0.002));
  add('acoCinza', bx(q.x[0] + 0.015, q.x[1] - 0.015, q.y[0] + 0.015, q.y[1] - 0.015, qz - 0.011, qz - 0.008));
  add('preto', bx(q.x[0] + 0.03, q.x[0] + 0.045, (q.y[0] + q.y[1]) / 2 - 0.025, (q.y[0] + q.y[1]) / 2 + 0.025, qz - 0.018, qz - 0.011));
  caixa('quadro-QDCP-2', q.x[0], q.x[1], q.y[0] - py, q.y[1] - py, qz - 0.02, qz);
  return caixas;
}

// --- refinos do entorno imediato -------------------------------------------------------------------------------------
const ZONA_PASSEIO = [ // núcleos do desgaste: corredor de 2,20 m entre Apoios e Telecom; faixa leste da Telecom
  { x: [58.48, 65.88], z: [-96.24, -94.05] },
  { x: [64.28, 65.92], z: [-100.23, -94.05] },
];
/**
 * Camada local do passeio pintado (piso_04_b e piso_04_c) no corredor e na faixa leste da Telecom: as MESMAS texturas
 * do passeio (juntas e grão casam), com rugosidade que varia em manchas (a pintura gasta onde se pisa fica mais lisa),
 * leve encardido junto às paredes e soleiras, e alfa que some a 0,8 m dos núcleos (sem emenda). O material global do
 * passeio não muda (vista aérea igual).
 */
function camadaPasseio(plano, m) {
  const fade = 0.8, xs = [57.5, 66.8], zs = [-101.1, -93.2];
  const gs = [];
  for (const id of ['piso_04_b', 'piso_04_c']) {
    const pe = plano.elemento(id); if (!pe) continue;
    let poli = pe.poli;
    for (const [a, b, c] of [[1, 0, xs[0]], [-1, 0, -xs[1]], [0, 1, zs[0]], [0, -1, -zs[1]]]) { poli = poli && semiplano(poli, a, b, c); }
    if (!poli) continue;
    const g = drapearGrade(poli, (x, z) => pe.nivel(x, z) + 0.0015, 0.25);
    if (g) gs.push(g);
  }
  if (!gs.length) return null;
  const g = juntarGeo(gs.map((x) => x.toNonIndexed()));
  const p = g.attributes.position, cor = new Float32Array(p.count * 4);
  const dist = (x, z, r) => Math.hypot(Math.max(r.x[0] - x, 0, x - r.x[1]), Math.max(r.z[0] - z, 0, z - r.z[1]));
  const paredes = [[58.48, 65.84, -94.05], [60.48, 64.28, -96.24]]; // faces de Apoios (−Z) e Telecom (+Z) no corredor
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const a = Math.max(...ZONA_PASSEIO.map((r) => 1 - THREE.MathUtils.smoothstep(dist(x, z, r), 0, fade)));
    let dp = Math.min(...paredes.map(([x0, x1, zz]) => (x >= x0 && x <= x1 ? Math.abs(z - zz) : 9)));
    if (x >= 64.28 && z <= -96.24 && z >= -98.64) dp = Math.min(dp, x - 64.28); // face leste da Telecom
    const enc = 1 - 0.1 * (1 - THREE.MathUtils.smoothstep(dp, 0, 0.45));
    cor.set([enc, enc, enc * 0.99, a], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(cor, 4));
  const base = m.passeio;
  const mat = new THREE.MeshStandardMaterial({
    name: 'passeio-local', map: base.map, normalMap: base.normalMap, roughnessMap: base.roughnessMap, roughness: 1, envMap: base.envMap, envMapIntensity: base.envMapIntensity,
    vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  const antes = base.onBeforeCompile, chave = base.customProgramCacheKey;
  mat.onBeforeCompile = function (sh, r) {
    antes.call(this, sh, r); // a mesma variação de grande escala do passeio (materiais.mjs → variacao)
    sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      { float w1 = texture2D(texVar, vMapUv * 1.9 + 0.13).r, w2 = texture2D(texVar, vMapUv * 7.3 + 0.71).r;
        float gasto = smoothstep(0.42, 0.68, w1 * 0.7 + w2 * 0.3);
        roughnessFactor = clamp(roughnessFactor * mix(1.08, 0.72, gasto), 0.32, 1.0);
        diffuseColor.rgb *= mix(0.985, 1.035, gasto) * (0.97 + 0.06 * w2); }`);
  };
  mat.customProgramCacheKey = () => `${chave ? chave.call(base) : ''}|passeio-local`;
  const malha = new THREE.Mesh(g, mat);
  malha.name = 'salas-passeio-local'; malha.receiveShadow = true; malha.castShadow = false; malha.renderOrder = 1;
  return malha;
}

// --- montagem --------------------------------------------------------------------------------------------------------
/** Posição do QDCP-3 (divisória +X da Administração; ver salas.json). */
function quadroAdministracao(d) {
  const q = d.quadro;
  return { x: q.x, y: q.y, z: q.z, conflito: false };
}

/**
 * @param {object} dados  condominio.json (dados.salas)
 * @param {object} plano  planoDoChao (níveis)
 * @param {object} m      biblioteca de materiais
 * @param {object} o      { tema, cores: { barra, bege } (lineares), ancoras (garagens.ancoras) }
 */
/*
 * `luzesReais`: no pré-render (acumulador) os painéis são PointLights com sombra; no 3D em alta (false) viram luzes
 * locais no shader dos materiais do interior — a cena inteira não paga 4 luzes com sombra em cada fragmento.
 */
export function montarSalas(dados, plano, m, { tema = 'claro', cores, ancoras = [], luzesReais = true } = {}) {
  const salas = dados.salas;
  if (!salas) return null;
  const grupo = new THREE.Group(); grupo.name = 'salas';
  const cal = LUZ[tema] ?? LUZ.claro;
  const u = { salaMin: { value: [V(0, 0, 0), V(0, 0, 0)] }, salaMax: { value: [V(-1, -1, -1), V(-1, -1, -1)] }, salaAmb: { value: new THREE.Color(COR_LED).multiplyScalar(cal.rebatida) },
    salaLuzPos: { value: [V(0, -99, 0), V(0, -99, 0), V(0, -99, 0), V(0, -99, 0)] }, salaLuzCor: { value: new THREE.Color(COR_LED).multiplyScalar(cal.painel) }, salaLuzLiga: { value: luzesReais ? 0 : 1 } };
  const gancho = ganchoInterior(u);
  const I = materiaisInterior(m, gancho);
  // vidro das janelas das salas: transparente (vê-se o interior e, de dentro, o corredor), reflexo do céu com Fresnel
  I.vidroSala = new THREE.MeshPhysicalMaterial({ name: 'sala-vidro', color: '#9db1b6', roughness: 0.03, metalness: 0, envMap: m.aco.envMap, envMapIntensity: 4.2,
    ior: 1.52, specularIntensity: 1, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  // vidro impresso (Telecom, FOT 07 e 122841): translúcido, deixa passar a luz e borra a vista
  // de dia o vidro impresso brilha com a luz de fora (o mesmo no pré-render e no 3D em alta); à noite, quase nada
  I.vidroImpresso = new THREE.MeshPhysicalMaterial({ name: 'sala-vidro-impresso', color: '#e3e8e6', roughness: 0.42, metalness: 0, envMap: m.aco.envMap, envMapIntensity: 1.4,
    ior: 1.52, specularIntensity: 0.8, transparent: true, opacity: 0.86, depthWrite: false, side: THREE.DoubleSide,
    emissive: tema === 'escuro' ? '#1a1d22' : '#d9dfdd', emissiveIntensity: tema === 'escuro' ? 0.3 : 0.55 });
  const ctx = { I, plano, cores, cal, tema, env: m.aco.envMap, gancho, luzesReais, rotulo: (t, o) => gancho(rotulo(t, o)) };
  const info = {}, portas = new Map(), luzes = [], cobertura = [];
  let k = 0;
  for (const [nome, d] of Object.entries(salas)) {
    const c = montarComodo(nome, d, ctx);
    const { x0, x1, z0, z1, py, ty } = c.medidas;
    u.salaMin.value[k].set(x0 - 0.02, py - 0.02, z0 - 0.02); u.salaMax.value[k].set(x1 + 0.02, ty + 0.02, z1 + 0.02);
    let caixas = [], quadro = null;
    if (nome === 'administracao') { quadro = quadroAdministracao(d); caixas = mobiliaAdministracao(c, { ...ctx, quadro, dados: d }); }
    else caixas = mobiliaZeladoria(c, { ...ctx, dados: d });
    c.P.montar(c.grupo, I, { semSombra: ['vidroSala', 'vidroImpresso'] });
    const ms = c.sombras.malha(m, `sala-${nome}-sombra-contato`); if (ms) c.grupo.add(ms);
    c.grupo.traverse((o) => { if (o.isMesh && o.castShadow) o.layers.enable(CAMADA_SALAS); });
    grupo.add(c.grupo);
    portas.set(d.porta.id, c.pivo);
    for (const l of c.luzes) if (!l.virtual) { l.userData.sala = nome; luzes.push(l); }
    c.luzes.filter((l) => l.virtual).slice(0, 2).forEach((l, j) => u.salaLuzPos.value[k * 2 + j].copy(l.position));
    // paredes (colisão das câmeras: as malhas já entram no raycast de colisoes.mjs; aqui as caixas para quem precisar)
    const paredes = [
      { nome: 'parede-Z-', min: [x0 - d.espessura_parede, py, z0 - d.espessura_parede], max: [x1 + d.espessura_parede, ty, z0] },
      { nome: 'parede-Z+', min: [x0 - d.espessura_parede, py, z1], max: [x1 + d.espessura_parede, ty, z1 + d.espessura_parede] },
      { nome: 'parede-X-', min: [x0 - d.espessura_parede, py, z0], max: [x0, ty, z1] },
      { nome: 'parede-X+', min: [x1, py, z0], max: [x1 + d.espessura_parede, ty, z1] },
    ];
    info[nome] = { ...c.info, caixas: caixas.map((b) => ({ nome: b.nome, min: b.min.map((v) => +v.toFixed(3)), max: b.max.map((v) => +v.toFixed(3)) })), paredes,
      ...(quadro ? { quadro: { x: quadro.x.map((v) => +v.toFixed(2)), y: quadro.y, z: quadro.z.map((v) => +v.toFixed(2)) } } : {}) };
    cobertura.push(...coberturaDaSala(nome, d, quadro));
    k++;
  }

  // refinos do entorno: sombra de contato junto às paredes do corredor e da faixa leste e ao pé dos pilares da F08,
  // camada local do passeio
  const sombras = new Sombras(), nv = (x, z) => plano.nivelEm(x, z);
  const vaosPortas = Object.values(salas).map((d) => d.porta);
  const trechoSemPortas = (A, B, n) => {
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]), uu = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    const cortes = vaosPortas.map((p) => [p.a, p.b].map((q) => (q[0] - A[0]) * uu[0] + (q[1] - A[1]) * uu[1]))
      .filter(([a, b]) => Math.abs((vaosPortas[0] && 0) || 0) === 0 && Math.min(a, b) < L && Math.max(a, b) > 0)
      .filter((_, i) => { const p = vaosPortas[i]; const d0 = Math.abs((p.a[0] - A[0]) * -uu[1] + (p.a[1] - A[1]) * uu[0]); return d0 < 0.05; })
      .map(([a, b]) => [Math.min(a, b) - 0.06, Math.max(a, b) + 0.06]).sort((a, b) => a[0] - b[0]);
    let s = 0;
    for (const [a, b] of [...cortes, [L, L]]) {
      if (a - s > 0.05) sombras.trecho([A[0] + uu[0] * s, A[1] + uu[1] * s], [A[0] + uu[0] * a, A[1] + uu[1] * a], n, nv, { largura: 0.13, alfa: 0.26, passo: 0.5 });
      s = Math.max(s, b);
    }
  };
  trechoSemPortas([58.48, -94.05], [65.84, -94.05], [0, -1]); // Apoios, face do corredor
  trechoSemPortas([60.48, -96.24], [64.28, -96.24], [0, 1]);  // Telecom, face do corredor
  trechoSemPortas([64.28, -98.64], [64.28, -96.24], [1, 0]);  // Telecom, face leste (porta P07)
  for (const a of ancoras.filter((x) => x.fileira === 'F08')) {
    const [px, , pz] = a.pos, h = 0.05;
    sombras.contorno([[px - h, pz - h], [px + h, pz - h], [px + h, pz + h], [px - h, pz + h]], nv, { largura: 0.2, alfa: 0.36, passo: 0.2 });
  }
  const ms = sombras.malha(m, 'salas-sombra-contato-entorno'); if (ms) grupo.add(ms);
  const pas = camadaPasseio(plano, m); if (pas) grupo.add(pas);

  // Pré-render: as luzes dos painéis (PointLights com sombra, 6 mapas por luz em cada passada) só acendem na sala de que
  // a câmera se aproxima (a mais próxima, a menos de PERTO_LUZ m). De longe (arcos aéreos, órbita) não aparecem; a
  // outra sala está fechada nesse percurso (porta fechada, janela para o outro lado).
  const PERTO_LUZ = 16;
  function antesDoQuadro(o, p) {
    if (p?.pos && luzes.length) {
      let qual = null, dMin = PERTO_LUZ;
      for (const [nome, i] of Object.entries(info)) { const d = Math.hypot(p.pos[0] - i.centro[0], p.pos[1] - i.centro[1], p.pos[2] - i.centro[2]); if (d < dMin) { dMin = d; qual = nome; } }
      for (const l of luzes) l.visible = l.userData.sala === qual;
    }
    const fr = p?.portas ?? o?.portas ?? null;
    for (const [id, pv] of portas) {
      const f = Math.min(1, Math.max(0, Number(fr?.[id] ?? 0) || 0));
      pv.rotation.y = pv.userData.fechada + pv.userData.giro * f;
      pv.updateMatrixWorld(true);
    }
    for (const l of luzes) l.position.fromArray(l.userData.centro);
  }
  function antesDaPassada(i, n, rot = 0) {
    luzes.forEach((l, j) => {
      const [x, y, z] = l.userData.centro;
      const a = (halton(i + 1, 5) + rot + j * 0.618) % 1, b = (halton(i + 1, 7) + rot * 1.7 + j * 0.382) % 1;
      l.position.set(x + (a - 0.5) * 0.56, y, z + (b - 0.5) * 0.56);
    });
  }
  return { grupo, cobertura, salas: info, portas, luzes, gancho, antesDoQuadro, antesDaPassada };
}

function coberturaDaSala(nome, d, quadro) {
  const st = (s) => String(s ?? 'provisorio').split(/[\s:(]/)[0];
  const zona = nome === 'administracao' ? 'administração' : 'zeladoria';
  const prov = nome === 'administracao' ? 'ambientação provisória, sem foto da mobília' : 'ambientação provisória do uso atual (SIN); sem foto';
  const [x0, x1] = [Math.min(...d.comodo.map((p) => p[0])), Math.max(...d.comodo.map((p) => p[0]))], [z0, z1] = [Math.min(...d.comodo.map((p) => p[1])), Math.max(...d.comodo.map((p) => p[1]))];
  const f2 = (v) => v.toFixed(2).replace('.', ',');
  const geo = nome === 'administracao' ? 'F08 + F01 + E06' : 'F07 + F01 + E06';
  const out = [
    { zona, id: `sala-${nome}`, ids: [d.predio], nome: `${d.nome_planta} (${d.predio}): cômodo ${f2(x1 - x0)} × ${f2(z1 - z0)}, piso ${f2(d.piso_y)}, forro ${f2(d.teto_y)}, paredes ${f2(d.espessura_parede)}`, status: 'confirmado', fonte: geo,
      obs: 'paredes com vãos reais, laje/forro e piso; o passeio modelado diante da porta fica ~7 cm acima do piso da sala: soleira de granito no nível do passeio, com degrau para dentro' },
    { zona, id: `sala-${nome}-porta`, ids: [d.porta.id], nome: `Porta ${d.porta.codigo} (${f2(d.porta.largura)} × ${f2(d.porta.altura)}, ${d.porta.tipo}), abre para dentro, dobradiça na ponta ${d.porta.dobradica}`, status: st(d.porta.status), fonte: geo + ' + FOT', obs: d.porta.status },
    ...(d.janelas ?? []).map((j) => ({ zona, id: `sala-${nome}-janela-${j.codigo}`, nome: `Janela ${j.codigo} (${j.tipo}; peitoril ${f2(j.peitoril)}, altura ${f2(j.altura)})`, status: st(j.status), fonte: geo + ' + FOT', obs: j.status })),
    { zona, id: `sala-${nome}-acabamentos`, nome: `Acabamentos: ${d.acabamentos.piso}; ${d.acabamentos.paredes}; ${d.acabamentos.forro}`, status: 'confirmado', fonte: 'FOT', obs: d.acabamentos.status },
    { zona, id: `sala-${nome}-luzes`, nome: `${d.luzes.length} painéis de LED 60 × 60 embutidos (posição)`, status: 'confirmado', fonte: 'E06', obs: 'intensidade e temperatura de cor (~4000 K) provisórias, calibradas nas provas' },
  ];
  if (nome === 'administracao') {
    out.push({ zona, id: 'sala-administracao-quadro', nome: 'Quadro QDCP-3', status: quadro?.conflito ? 'divergente' : st(d.quadro.status), fonte: 'E06 + FOT',
      obs: quadro?.conflito ? `os dados põem o quadro em X ${d.quadro.x.map(f2).join('–')}, sobre o vão da P09: posto em X ${quadro.x.map(f2).join('–')}, na mesma parede, entre a janela e a porta; altura ${d.quadro.y.map(f2).join(' a ')} (Y absoluto, como os armários da Telecom)` : d.quadro.status });
    const mb = d.mobilia;
    out.push({ zona, id: 'sala-administracao-mobilia', nome: 'Mobília da Administração: aparador de 5 módulos na parede do fundo, duas prateleiras com vasos e esferas, mesa 2,28 × 0,77 encostada no painel de madeira, cadeira executiva marrom, duas cadeiras de visita mostarda em balanço, bancada suspensa com bebedouro de galão e cafeteira', status: mb ? 'confirmado' : 'provisorio', fonte: mb ? 'SIN (modelo 3D da sala)' : '—',
      obs: mb ? 'disposição e cores do modelo enviado pelo síndico, medidas na vista de cima (±0,10 m); sem foto da mobília; ' + (mb.divergencias ?? []).join('; ') : prov });
    out.push({ zona, id: 'sala-administracao-arquivo-do-mes', nome: 'Caixa "Arquivo do mês" e nota fiscal fictícia sobre a mesa (peça de estúdio do Administrativo em escala real)', status: 'provisorio', fonte: '—', obs: 'objeto gráfico de campanha; conteúdo fictício' });
  } else {
    out.push({ zona, id: 'sala-zeladoria-uso', nome: 'Uso atual da antiga sala TELECOM: base da manutenção (zeladora), ferramentas e materiais', status: 'confirmado', fonte: 'SIN', obs: d.uso_atual });
    out.push({ zona, id: 'sala-zeladoria-armarios', nome: `${d.armarios_telecom.quantidade} armários de telecom de chapa cinza com respiros (parede −Z)`, status: 'confirmado', fonte: 'FOT', obs: d.armarios_telecom.status });
    out.push({ zona, id: 'sala-zeladoria-quadro', nome: 'Quadro QDCP-2 embutido na parede +Z', status: st(d.quadro.status), fonte: 'E06', obs: `${d.quadro.status}; altura ${d.quadro.y.map(f2).join(' a ')} (Y absoluto)` });
    out.push({ zona, id: 'sala-zeladoria-bancada', nome: 'Bancada 1,80 × 0,60 (tampo de madeira a 0,90, estrutura metálica), com morsa, caixa de ferramentas e organizador; ponta +X livre para a peça de Obras', status: 'provisorio', fonte: 'SIN', obs: prov });
    out.push({ zona, id: 'sala-zeladoria-painel', nome: 'Painel de ferramentas com contornos pintados (martelo, chaves de fenda, alicates, serrote, arco de serra, trena, chaves de boca, nível)', status: 'provisorio', fonte: 'SIN', obs: prov + '; ferramentas genéricas, sem marcas' });
    out.push({ zona, id: 'sala-zeladoria-estante', nome: 'Estante metálica com latas de tinta, rolos, caixas organizadoras rotuladas, fitas e lâmpadas; balde e escada dobrável', status: 'provisorio', fonte: 'SIN', obs: prov });
  }
  return out;
}
