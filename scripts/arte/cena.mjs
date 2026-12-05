// Cenas 3D do Montero360, renderizadas fora do app (Chromium sem tela + three.js) para virar imagens WebP/AVIF.
// Uma família só: mesma câmera em três quartos, os mesmos materiais e o mesmo estúdio de luz.
//
//   maquete      os 4 blocos do Spazio Montero na posição da planta de implantação (app Vagas Montero: 1 unidade = 1 m)
//   administrativo, financeiro, juridico, manutencoes, obras   uma peça por setor
//   portao       vinheta do portão deslizante (Portaria)
//
// Nada aqui representa estado real (posição do portão, luzes acesas, ocorrências): é ilustração.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { HorizontalTiltShiftShader } from 'three/addons/shaders/HorizontalTiltShiftShader.js';
import { VerticalTiltShiftShader } from 'three/addons/shaders/VerticalTiltShiftShader.js';

// ---------------------------------------------------------------------------------------------------------------
// Planta de implantação (app Vagas Montero, "1 unidade = 1 metro"). Só posição e dimensão em planta: a altura dos
// blocos e o desenho das fachadas são conceituais (não há fotos nem cortes no projeto).
export const PLANTA = {
  sitio: [[23.2, 0.28], [115.03, 0.28], [117.0, 3.24], [117.0, 91.82], [110.37, 92.81], [7.19, 92.81], [0.49, 91.54]],
  torres: {
    1: { x: 11.71, y: 65.24, w: 40.76, h: 12.2 }, 2: { x: 59.81, y: 65.24, w: 40.76, h: 12.2 },
    3: { x: 59.81, y: 37.38, w: 40.76, h: 12.13 }, 4: { x: 59.81, y: 8.6, w: 40.76, h: 12.2 },
  },
  baixos: [ // construções térreas da planta (altura conceitual baixa)
    { nome: 'salão de festas', x: 31.6, y: 27.72, w: 17.84, h: 6.14, a: 3.6 },
    { nome: 'apoios', x: 19.89, y: 24.26, w: 9.59, h: 10.16, a: 3.2 },
    { nome: 'guarita', x: 8.82, y: 44.78, w: 3.53, h: 4.94, a: 3.0 },
    { nome: 'caixa d’água', x: 103.67, y: 6.28, w: 8.39, h: 8.39, a: 4.2 },
  ],
  lazer: { x: 23.06, y: 6.63, w: 21.37, h: 12.2 },
  centro: [58.5, 46.5],
};
const PAV = 8, PE = 2.9; // pavimentos e pé-direito usados só para a proporção da maquete

// ---------------------------------------------------------------------------------------------------------------
// Temas: o mesmo estúdio, ajustado por material.
const TEMAS = {
  claro: {
    fundo: ['#f5f1e8', '#ede7da'], concreto: '#efebe3', concreto2: '#cfc9bc', vidro: '#4d5964', vidroEmissivo: '#000000',
    perfil: '#d4d7db', base: '#c4c7cb', baseTopo: '#cfccc4', chao: '#f3eee3', sombra: 0.42, exposicao: 1.12,
    chave: { cor: '#fff9f0', intensidade: 4.4 }, preenchimento: 0.55, ambiente: 0.45, ambar: 0.0,
    papel: '#f7f5ef', tinta: '#9a9585', madeira: '#3b3d42', acentoForca: 1.0,
  },
  escuro: {
    fundo: ['#14161c', '#0b0c10'], concreto: '#7a7d84', concreto2: '#4a4d54', vidro: '#323a44', vidroEmissivo: '#1d1912',
    perfil: '#b4b8be', base: '#6c7078', baseTopo: '#33353b', chao: '#1a1c22', sombra: 0.78, exposicao: 1.0,
    chave: { cor: '#eef1f8', intensidade: 5.2 }, preenchimento: 0.32, ambiente: 0.55, ambar: 1.0,
    papel: '#dedbd2', tinta: '#76726a', madeira: '#22242a', acentoForca: 1.6,
  },
};
const COR_SETOR = { administrativo: '#6E9BFF', financeiro: '#D9B45A', juridico: '#A68BFF', manutencoes: '#3CC4D4', obras: '#E07AB3' };

// ---------------------------------------------------------------------------------------------------------------
// Texturas procedurais (canvas): grão de concreto, metal escovado, papel impresso, régua.
function rnd(semente) { let s = semente >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function canvas(l, a, desenhar) { const c = document.createElement('canvas'); c.width = l; c.height = a; desenhar(c.getContext('2d'), l, a); return c; }
function textura(c, { srgb = false, repetir = [1, 1] } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repetir); t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const TX = {};
function texConcreto() {
  return TX.concreto ??= textura(canvas(512, 512, (g, l, a) => {
    const r = rnd(7); g.fillStyle = '#808080'; g.fillRect(0, 0, l, a);
    for (let i = 0; i < 9000; i++) { const v = 110 + r() * 40; g.fillStyle = `rgba(${v},${v},${v},${0.10 + r() * 0.12})`; g.fillRect(r() * l, r() * a, 1 + r() * 2, 1 + r() * 2); }
    for (let i = 0; i < 40; i++) { const v = 120 + r() * 20; g.fillStyle = `rgba(${v},${v},${v},0.05)`; g.beginPath(); g.arc(r() * l, r() * a, 10 + r() * 40, 0, 7); g.fill(); }
  }), { repetir: [3, 3] });
}
function texEscovado() {
  return TX.escovado ??= textura(canvas(1024, 256, (g, l, a) => {
    const r = rnd(11); g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, l, a);
    for (let i = 0; i < 2600; i++) { const v = 90 + r() * 80; g.strokeStyle = `rgba(${v},${v},${v},${0.18 + r() * 0.2})`; g.lineWidth = 0.6 + r();
      const y = r() * a; g.beginPath(); g.moveTo(0, y); g.lineTo(l, y + (r() - 0.5) * 2); g.stroke(); }
  }), { repetir: [2, 6] });
}
function texImpresso(tipo, cor) {
  return TX[`imp-${tipo}-${cor}`] ??= textura(canvas(512, 724, (g, l, a) => {
    const r = rnd(tipo.length * 31);
    g.fillStyle = cor; g.fillRect(0, 0, l, a);
    g.fillStyle = 'rgba(40,40,40,0.55)';
    if (tipo === 'carta' || tipo === 'processo') {
      g.fillRect(48, 52, 150, 16); g.fillStyle = 'rgba(40,40,40,0.35)';
      for (let y = 110; y < a - 70; y += 22) { if (r() < 0.1) { y += 14; continue; } g.fillRect(48, y, (l - 96) * (0.55 + r() * 0.45), 7); }
    } else if (tipo === 'extrato') {
      g.fillRect(40, 40, 180, 18); g.fillStyle = 'rgba(40,40,40,0.28)'; g.fillRect(40, 70, 120, 9);
      g.strokeStyle = 'rgba(40,40,40,0.22)'; g.lineWidth = 1.2;
      for (let y = 120; y < a - 40; y += 26) {
        g.beginPath(); g.moveTo(40, y); g.lineTo(l - 40, y); g.stroke();
        g.fillStyle = 'rgba(40,40,40,0.35)'; g.fillRect(48, y + 9, 60, 7); g.fillRect(126, y + 9, 150 + r() * 100, 7); g.fillRect(l - 120, y + 9, 70, 7);
      }
    } else if (tipo === 'recibo') {
      g.fillRect(l / 2 - 90, 40, 180, 22); g.fillStyle = 'rgba(40,40,40,0.38)';
      for (let y = 100; y < a - 120; y += 24) { g.fillRect(40, y, 160 + r() * 120, 8); g.fillRect(l - 140, y, 100, 8); }
      g.setLineDash([8, 6]); g.strokeStyle = 'rgba(40,40,40,0.45)'; g.lineWidth = 2; g.beginPath(); g.moveTo(30, a - 110); g.lineTo(l - 30, a - 110); g.stroke();
      g.fillStyle = 'rgba(30,30,30,0.7)'; g.fillRect(l - 200, a - 90, 160, 20);
    }
  }), { srgb: true });
}
function texRegua() {
  return TX.regua ??= textura(canvas(2048, 128, (g, l, a) => {
    g.fillStyle = '#b5b8bd'; g.fillRect(0, 0, l, a);
    g.fillStyle = 'rgba(30,32,36,0.85)';
    for (let i = 0; i <= 300; i++) { const x = 24 + i * ((l - 48) / 300); const h = i % 10 === 0 ? 52 : i % 5 === 0 ? 38 : 24; g.fillRect(x, 0, 2.2, h); }
  }), { srgb: true });
}

// ---------------------------------------------------------------------------------------------------------------
// Materiais compartilhados por tema.
function materiais(t) {
  const T = TEMAS[t];
  const m = {
    concreto: new THREE.MeshStandardMaterial({ color: T.concreto, roughness: 0.9, metalness: 0, map: null, roughnessMap: texConcreto() }),
    concreto2: new THREE.MeshStandardMaterial({ color: T.concreto2, roughness: 0.92, metalness: 0, roughnessMap: texConcreto() }),
    vidro: new THREE.MeshPhysicalMaterial({ color: T.vidro, roughness: 0.12, metalness: 0.0, reflectivity: 0.6, clearcoat: 0.6,
      clearcoatRoughness: 0.08, emissive: T.vidroEmissivo, emissiveIntensity: 1, transparent: t === 'escuro', opacity: t === 'escuro' ? 0.86 : 1 }),
    perfil: new THREE.MeshStandardMaterial({ color: T.perfil, roughness: 0.2, metalness: 1 }),
    base: new THREE.MeshPhysicalMaterial({ color: T.base, roughness: 0.34, metalness: 1, roughnessMap: texEscovado(), anisotropy: 0.75 }),
    baseTopo: new THREE.MeshStandardMaterial({ color: T.baseTopo, roughness: t === 'claro' ? 0.62 : 0.85, metalness: t === 'claro' ? 0.35 : 0.1, roughnessMap: texEscovado() }),
    lazer: new THREE.MeshStandardMaterial({ color: t === 'claro' ? '#cfcbc2' : '#22242b', roughness: 0.8, metalness: 0.2 }),
    chao: new THREE.MeshStandardMaterial({ color: T.chao, roughness: 0.95, metalness: 0 }),
    sombra: new THREE.ShadowMaterial({ opacity: T.sombra }),
    papel: new THREE.MeshStandardMaterial({ color: T.papel, roughness: 0.85, metalness: 0 }),
    aco: new THREE.MeshPhysicalMaterial({ color: '#c7cace', roughness: 0.3, metalness: 1, roughnessMap: texEscovado(), anisotropy: 0.6 }),
    acoEscuro: new THREE.MeshStandardMaterial({ color: '#5d6168', roughness: 0.42, metalness: 1 }),
    pintado: new THREE.MeshStandardMaterial({ color: t === 'claro' ? '#3e4450' : '#5a6170', roughness: 0.5, metalness: 0.35 }),
    borracha: new THREE.MeshStandardMaterial({ color: '#1c1d21', roughness: 0.75, metalness: 0 }),
    cartao: new THREE.MeshStandardMaterial({ color: t === 'claro' ? '#c8b48e' : '#a8966f', roughness: 0.8, metalness: 0 }),
    lacre: new THREE.MeshPhysicalMaterial({ color: '#6a2230', roughness: 0.38, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
    lamina: new THREE.MeshStandardMaterial({ color: T.perfil, roughness: 0.3, metalness: 1 }),
    bandeja: new THREE.MeshStandardMaterial({ color: t === 'claro' ? T.madeira : '#4a4e57', roughness: 0.5, metalness: 0.6 }),
  };
  m.regua = new THREE.MeshPhysicalMaterial({ map: texRegua(), roughness: 0.38, metalness: 0.85, anisotropy: 0.5 });
  return m;
}

// ---------------------------------------------------------------------------------------------------------------
// Estúdio: fundo, luz rasante lateral, preenchimento, ambiente (com faixa âmbar estreita no escuro) e sombras.
function ambienteEstudio(renderer, t, comAmbar = false) {
  const T = TEMAS[t];
  const cena = new THREE.Scene();
  const caixa = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ side: THREE.BackSide,
    color: t === 'claro' ? new THREE.Color('#bdb8ad') : new THREE.Color('#07080a') }));
  caixa.scale.set(20, 10, 20); caixa.position.y = 4; cena.add(caixa);
  const painel = (cor, forca, l, a, pos, olhar) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(l, a), new THREE.MeshBasicMaterial({ color: new THREE.Color(cor).multiplyScalar(forca), side: THREE.DoubleSide }));
    p.position.set(...pos); p.lookAt(...olhar); cena.add(p);
  };
  if (t === 'claro') {
    painel('#ffffff', 2.2, 8, 5, [-6, 6, 2], [0, 0, 0]);   // softbox principal, à esquerda
    painel('#fff6ea', 1.2, 10, 2, [0, 9, 0], [0, 0, 0]);   // teto
    painel('#ffffff', 0.7, 6, 4, [7, 3, 4], [0, 0, 0]);    // rebatedor
  } else {
    painel('#e6ebf5', 0.8, 6, 4, [-7, 5, 1], [0, 0, 0]);
    if (comAmbar) { // faixa âmbar estreita: só os metais usam este ambiente (o concreto não recebe o tom)
      painel('#ffb347', 40 * T.ambar, 9, 0.22, [4.8, 0.9, 6], [0, 0, 0]);
      painel('#ffb347', 30 * T.ambar, 9, 0.2, [4.8, 2.8, -6], [0, 0, 0]);
      painel('#ffb347', 30 * T.ambar, 10, 0.25, [4.8, 6, 2.6], [0, 0, 0]);
    }
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(cena, 0.02).texture;
  pmrem.dispose();
  return env;
}

function luzes(cena, t, { alvo = new THREE.Vector3(), raio = 80, revelar = 1, azimute = 0, elevacao = 16, direcao = 166, preenchimento = 1 } = {}) {
  const o_elev = elevacao;
  const T = TEMAS[t];
  const chave = new THREE.DirectionalLight(T.chave.cor, T.chave.intensidade * (0.12 + 0.88 * revelar));
  const ang = THREE.MathUtils.degToRad(direcao + azimute), elev = THREE.MathUtils.degToRad(o_elev);
  chave.position.set(alvo.x + Math.cos(ang) * Math.cos(elev) * raio * 2, alvo.y + Math.sin(elev) * raio * 2, alvo.z + Math.sin(ang) * Math.cos(elev) * raio * 2);
  chave.target.position.copy(alvo);
  chave.castShadow = true;
  chave.shadow.mapSize.set(4096, 4096);
  const s = chave.shadow.camera; s.left = -raio * 1.7; s.right = raio * 1.7; s.top = raio * 1.7; s.bottom = -raio * 1.7; s.near = 1; s.far = raio * 6;
  chave.shadow.bias = -0.0004; chave.shadow.normalBias = raio * 0.0006; chave.shadow.radius = 2.2;
  cena.add(chave, chave.target);
  const hemi = new THREE.HemisphereLight(t === 'claro' ? '#fbf7ef' : '#9aa6c4', t === 'claro' ? '#a89f8e' : '#151619', T.preenchimento * preenchimento);
  cena.add(hemi);
  const contra = new THREE.DirectionalLight(t === 'claro' ? '#e9eef7' : '#c9d3ea', t === 'claro' ? 0.5 : 0.35);
  contra.position.set(alvo.x + raio * 1.5, alvo.y + raio * 0.6, alvo.z - raio * 1.2); contra.target.position.copy(alvo);
  cena.add(contra, contra.target);
  return { chave };
}

// Luz de acento localizada na cor do setor (um ponto, nunca um halo geral).
function acento(cena, setor, t, pos, forca = 1) {
  const l = new THREE.PointLight(COR_SETOR[setor], 3.2 * forca * TEMAS[t].acentoForca, 1.3, 2);
  l.position.set(...pos); cena.add(l);
}

// ---------------------------------------------------------------------------------------------------------------
// Utilidades de geometria.
function caixa(l, a, p, mat, pos = [0, 0, 0], { sombra = true, raio = 0 } = {}) {
  const g = raio ? new RoundedBoxGeometry(l, a, p, 3, raio) : new THREE.BoxGeometry(l, a, p);
  const m = new THREE.Mesh(g, mat); m.position.set(...pos); m.castShadow = sombra; m.receiveShadow = true; return m;
}
function instancias(geo, mat, matrizes) {
  const im = new THREE.InstancedMesh(geo, mat, matrizes.length);
  matrizes.forEach((m, i) => im.setMatrixAt(i, m));
  im.castShadow = true; im.receiveShadow = true; return im;
}
const M4 = (x, y, z, sx = 1, sy = 1, sz = 1, ry = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));

// ---------------------------------------------------------------------------------------------------------------
// MAQUETE: base baixa no contorno do terreno, 4 blocos laminares com fachadas em relevo e as construções térreas.
function bloco(m, L, D) {
  // Fachada horizontal: lajes salientes, faixa de vidro recuada com montantes metálicos, painéis cheios em ritmo
  // e empenas fechadas com uma fresta de vidro. Desenho conceitual (proporção, não projeto).
  const g = new THREE.Group();
  const H = PAV * PE;
  g.add(caixa(L - 1.6, H, D - 1.6, m.concreto2, [0, H / 2, 0]));                          // núcleo atrás do vidro
  const lajes = [], perfis = [], vidros = [], paineis = [], peitoris = [], montantes = [];
  for (let i = 0; i <= PAV; i++) lajes.push(M4(0, i * PE - (i ? 0.17 : -0.2), 0, L + 0.2, i ? 0.34 : 0.4, D + 0.2));
  const modulo = 1.7, mods = Math.floor((L - 2.4) / modulo), x0 = -(mods * modulo) / 2;
  for (const lado of [-1, 1]) {
    const zf = lado * (D / 2 - 0.8);
    for (let i = 0; i < PAV; i++) {
      const y0 = i * PE;
      peitoris.push(M4(0, y0 + 0.47, lado * (D / 2 - 0.45), L - 1.2, 0.78, 0.5));          // peitoril contínuo
      vidros.push(M4(0, y0 + 1.66, zf, L - 2.0, 1.6, 0.06));                                // faixa de vidro
      perfis.push(M4(0, y0 + 2.5, lado * (D / 2 - 0.62), L - 2.0, 0.08, 0.16));             // perfil metálico na verga
      for (let k = 0; k <= mods; k++) montantes.push(M4(x0 + k * modulo, y0 + 1.66, zf + lado * 0.06, 0.07, 1.6, 0.08));
      for (let k = 1; k < mods; k += 4) paineis.push(M4(x0 + k * modulo + modulo / 2, y0 + 1.66, lado * (D / 2 - 0.55), modulo * 0.96, 1.62, 0.36));
    }
  }
  for (const lado of [-1, 1]) {                                                             // empenas
    const x = lado * (L / 2 - 0.35);
    g.add(caixa(0.7, H, D - 0.6, m.concreto, [x, H / 2, 0]));
    for (let i = 0; i < PAV; i++) {
      vidros.push(new THREE.Matrix4().compose(new THREE.Vector3(x + lado * 0.36, i * PE + 1.45, 0), new THREE.Quaternion(), new THREE.Vector3(0.05, 2.1, 0.9)));
      perfis.push(new THREE.Matrix4().compose(new THREE.Vector3(x + lado * 0.39, i * PE + 2.55, 0), new THREE.Quaternion(), new THREE.Vector3(0.08, 0.07, 1.1)));
    }
  }
  const cubo = new THREE.BoxGeometry(1, 1, 1);
  g.add(instancias(cubo, m.concreto, lajes), instancias(cubo, m.concreto, peitoris), instancias(cubo, m.concreto, paineis),
    instancias(cubo, m.vidro, vidros), instancias(cubo, m.perfil, perfis), instancias(cubo, m.perfil, montantes));
  for (const [l, p, x, z] of [[L + 0.2, 0.3, 0, D / 2 - 0.05], [L + 0.2, 0.3, 0, -D / 2 + 0.05], [0.3, D + 0.2, L / 2 - 0.05, 0], [0.3, D + 0.2, -L / 2 + 0.05, 0]]) {
    g.add(caixa(l, 1.0, p, m.concreto, [x, H + 0.5, z]));                                   // platibanda
    g.add(caixa(l + 0.06, 0.07, p + 0.1, m.perfil, [x, H + 1.03, z], { sombra: false }));   // rufo metálico
  }
  return g;
}

function maquete(m) {
  const g = new THREE.Group();
  const [cx, cy] = PLANTA.centro;
  const P = (x, y) => [x - cx, y - cy];
  // Base: contorno do terreno extrudado, chanfrado; laterais em metal escovado, topo acetinado.
  const forma = new THREE.Shape(PLANTA.sitio.map(([x, y]) => { const [a, b] = P(x, y); return new THREE.Vector2(a, -b); }));
  const alturaBase = 2.2;
  const geoBase = new THREE.ExtrudeGeometry(forma, { depth: alturaBase, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.5, bevelSegments: 3, steps: 1 });
  geoBase.rotateX(-Math.PI / 2);
  const base = new THREE.Mesh(geoBase, [m.baseTopo, m.base]);
  base.position.y = -0.5; base.receiveShadow = true; base.castShadow = true; g.add(base);
  const topo = alturaBase;
  // área de lazer: placa rebaixada (sem desenho de piscina, que não está na planta)
  { const [x, z] = P(PLANTA.lazer.x + PLANTA.lazer.w / 2, PLANTA.lazer.y + PLANTA.lazer.h / 2);
    g.add(caixa(PLANTA.lazer.w, 0.08, PLANTA.lazer.h, m.lazer, [x, topo + 0.04, z], { sombra: false })); }
  for (const [n, t] of Object.entries(PLANTA.torres)) {
    const b = bloco(m, t.w, t.h);
    const [x, z] = P(t.x + t.w / 2, t.y + t.h / 2);
    b.position.set(x, topo, z); b.name = `bloco-${n}`; g.add(b);
  }
  for (const c of PLANTA.baixos) {
    const [x, z] = P(c.x + c.w / 2, c.y + c.h / 2);
    g.add(caixa(c.w, c.a, c.h, m.concreto, [x, topo + c.a / 2, z]));
    for (const [l, p, dx, dz] of [[c.w + 0.1, 0.12, 0, c.h / 2], [c.w + 0.1, 0.12, 0, -c.h / 2], [0.12, c.h + 0.1, c.w / 2, 0], [0.12, c.h + 0.1, -c.w / 2, 0]])
      g.add(caixa(l, 0.1, p, m.perfil, [x + dx, topo + c.a + 0.05, z + dz], { sombra: false }));
  }
  return g;
}

// ---------------------------------------------------------------------------------------------------------------
// PEÇAS DOS SETORES (unidade: decímetro; uma folha A4 = 2,1 × 2,97).
function folha(m, tipo, cor, l = 2.1, p = 2.97) {
  const mat = m.papel.clone(); mat.map = texImpresso(tipo, cor);
  const f = caixa(l, 0.012, p, [m.papel, m.papel, mat, m.papel, m.papel, m.papel], [0, 0, 0]);
  return f;
}

function pecaAdministrativo(m, t) {
  const g = new THREE.Group();
  const esp = 0.06, L = 2.6, P = 3.4, A = 0.55;
  g.add(caixa(L, esp, P, m.bandeja, [0, esp / 2, 0], { raio: 0.02 }));
  g.add(caixa(L, A, esp, m.bandeja, [0, A / 2, -P / 2 + esp / 2], { raio: 0.02 }));
  g.add(caixa(L, A * 0.55, esp, m.bandeja, [0, A * 0.275, P / 2 - esp / 2], { raio: 0.02 }));
  for (const s of [-1, 1]) g.add(caixa(esp, A, P, m.bandeja, [s * (L / 2 - esp / 2), A / 2, 0], { raio: 0.02 }));
  const cor = TEMAS[t].papel;
  for (let i = 0; i < 6; i++) {
    const f = folha(m, 'carta', cor);
    f.position.set(-0.02 + i * 0.012, esp + 0.02 + i * 0.05, 0.12 - i * 0.24);
    f.rotation.set(-0.06 - i * 0.012, (i - 2.5) * 0.012, 0);
    g.add(f);
  }
  // divisória com orelha (o azul do setor fica na luz de acento, não na peça)
  const div = caixa(2.0, 0.42, 0.02, m.cartao, [0.05, esp + 0.38, -0.55]); div.rotation.x = -0.12; g.add(div);
  g.add(caixa(0.5, 0.18, 0.02, m.cartao, [0.65, esp + 0.66, -0.58]));
  acento(g, 'administrativo', t, [1.2, 1.4, -1.2], 1.1);
  return g;
}

function pecaFinanceiro(m, t) {
  const g = new THREE.Group();
  const extrato = folha(m, 'extrato', TEMAS[t].papel); extrato.position.set(-0.25, 0.006, 0); extrato.rotation.y = 0.08; g.add(extrato);
  // comprovante: tira estreita com picote em zigue-zague na base
  const forma = new THREE.Shape(); const lw = 1.0, lh = 2.3;
  forma.moveTo(-lw / 2, lh / 2); forma.lineTo(lw / 2, lh / 2);
  for (let i = 0; i <= 10; i++) forma.lineTo(lw / 2 - i * (lw / 10), -lh / 2 + (i % 2 ? 0.06 : 0));
  forma.lineTo(-lw / 2, lh / 2);
  const geo = new THREE.ExtrudeGeometry(forma, { depth: 0.01, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  // UV do topo para a textura do recibo
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + lw / 2) / lw, (pos.getZ(i) * -1 + lh / 2) / lh);
  const matRec = m.papel.clone(); matRec.map = texImpresso('recibo', t === 'claro' ? '#fbfcfd' : '#e6e7ea');
  const recibo = new THREE.Mesh(geo, matRec); recibo.castShadow = recibo.receiveShadow = true;
  recibo.position.set(0.45, 0.05, -0.1); recibo.rotation.y = -0.22; g.add(recibo);
  // régua metálica de conferência atravessando os dois
  const regua = caixa(3.6, 0.045, 0.32, [m.aco, m.aco, m.regua, m.aco, m.aco, m.aco], [0.1, 0.08, 0.55], { raio: 0 });
  regua.rotation.y = 0.42; g.add(regua);
  acento(g, 'financeiro', t, [-1.4, 1.2, 1.3], 0.8);
  return g;
}

function pecaJuridico(m, t) {
  const g = new THREE.Group();
  // pasta de processo: capa em cartão com lombada e folhas visíveis na borda
  const L = 2.4, P = 3.2;
  g.add(caixa(L, 0.03, P, m.cartao, [0, 0.015, 0], { raio: 0.012 }));
  for (let i = 0; i < 7; i++) { const f = folha(m, 'processo', TEMAS[t].papel, L - 0.12, P - 0.1); f.position.set(0.04 + i * 0.004, 0.04 + i * 0.016, 0.01 * i); g.add(f); }
  const capa = caixa(L, 0.03, P, m.cartao, [0, 0.17, 0], { raio: 0.012 }); capa.rotation.z = 0.0; g.add(capa);
  g.add(caixa(0.06, 0.2, P, m.cartao, [-L / 2, 0.09, 0], { raio: 0.02 }));
  // etiqueta e cordão
  g.add(caixa(1.2, 0.006, 0.5, m.papel, [0.25, 0.19, -0.9]));
  const cordao = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.012, 8, 48), m.borracha); cordao.rotation.x = Math.PI / 2; cordao.position.set(0.2, 0.19, 0.55); g.add(cordao);
  // lacre em relevo: perfil girado (borda irregular, anel, centro com colunas)
  const perfil = [[0, 0], [0.42, 0], [0.46, 0.03], [0.44, 0.07], [0.38, 0.09], [0.33, 0.1], [0.31, 0.08], [0.27, 0.075], [0.25, 0.1], [0.2, 0.11], [0, 0.11]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const lacre = new THREE.Mesh(new THREE.LatheGeometry(perfil, 64), m.lacre); lacre.castShadow = lacre.receiveShadow = true;
  lacre.position.set(0.2, 0.185, 0.55); g.add(lacre);
  for (let i = -1; i <= 1; i++) g.add(caixa(0.045, 0.05, 0.2, m.lacre, [0.2 + i * 0.07, 0.31, 0.55], { raio: 0.01 }));
  g.add(caixa(0.26, 0.04, 0.04, m.lacre, [0.2, 0.31, 0.43], { raio: 0.01 }));
  acento(g, 'juridico', t, [-1.5, 0.7, -1.7], 1.1);
  return g;
}

function pecaManutencoes(m, t) {
  // conjunto motor-bomba em vista explodida ao longo do eixo X
  const g = new THREE.Group();
  const eixo = (geo) => { geo.rotateZ(Math.PI / 2); return geo; };
  const add = (geo, mat, x, y = 0.75) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, 0); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  // motor com aletas
  add(eixo(new THREE.CylinderGeometry(0.55, 0.55, 1.5, 48)), m.pintado, -1.35);
  const aletas = [];
  for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; aletas.push(new THREE.Matrix4().compose(new THREE.Vector3(-1.35, 0.75 + Math.sin(a) * 0.58, Math.cos(a) * 0.58),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(-a, 0, 0)), new THREE.Vector3(1.4, 0.05, 0.1))); }
  g.add(instancias(new THREE.BoxGeometry(1, 1, 1), m.pintado, aletas));
  add(eixo(new THREE.CylinderGeometry(0.6, 0.6, 0.12, 48)), m.acoEscuro, -0.55);
  add(eixo(new THREE.CylinderGeometry(0.07, 0.07, 1.2, 16)), m.aco, -0.1);                      // eixo
  // flange com furos (8 parafusos soltos)
  const flange = (x, r = 0.5) => {
    add(eixo(new THREE.CylinderGeometry(r, r, 0.09, 64)), m.aco, x);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; add(eixo(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 12)), m.borracha, x + 0.001, 0.75 + Math.sin(a) * r * 0.78).position.z = Math.cos(a) * r * 0.78; }
  };
  flange(0.3);
  const junta = add(new THREE.TorusGeometry(0.36, 0.03, 12, 64), m.borracha, 0.6); junta.rotation.y = Math.PI / 2;
  flange(0.9);
  // corpo da bomba (voluta) e bocal
  const voluta = add(new THREE.TorusGeometry(0.38, 0.24, 24, 64), m.pintado, 1.55); voluta.rotation.y = Math.PI / 2;
  add(eixo(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 48)), m.pintado, 1.55);
  const bocal = add(new THREE.CylinderGeometry(0.18, 0.18, 0.7, 32), m.pintado, 1.55, 1.35); bocal.position.z = 0.25;
  add(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 48), m.aco, 1.55, 1.72).position.z = 0.25;
  // parafusos explodidos acima da flange
  for (let i = 0; i < 4; i++) { const p = add(new THREE.CylinderGeometry(0.04, 0.04, 0.32, 12), m.aco, 0.6 + (i - 1.5) * 0.18, 1.55 + (i % 2) * 0.12); p.position.z = -0.1 + i * 0.05;
    add(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 6), m.aco, p.position.x, p.position.y + 0.18).position.z = p.position.z; }
  g.add(caixa(4.4, 0.1, 1.5, m.acoEscuro, [0, 0.05, 0], { raio: 0.03 }));                     // base comum
  acento(g, 'manutencoes', t, [1.6, 1.5, 1.4], 1.0);
  return g;
}

function pecaObras(m, t) {
  // fragmento de cobertura: laje quebrada, dois pilares, viga I e telha ondulada apoiada em terças
  const g = new THREE.Group();
  const laje = new THREE.Shape([[-2, -1.2], [1.9, -1.35], [2.1, -0.2], [1.7, 1.3], [-1.6, 1.25], [-2.15, 0.3]].map(([x, y]) => new THREE.Vector2(x, y)));
  const gl = new THREE.ExtrudeGeometry(laje, { depth: 0.22, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 }); gl.rotateX(-Math.PI / 2);
  const ml = new THREE.Mesh(gl, m.concreto); ml.castShadow = ml.receiveShadow = true; g.add(ml);
  for (const x of [-1.2, 1.15]) g.add(caixa(0.3, 1.9, 0.3, m.concreto, [x, 0.22 + 0.95, 0]));
  // viga I em aço
  const I = new THREE.Shape(); const w = 0.22, hgt = 0.34, tf = 0.04, tw = 0.03;
  I.moveTo(-w / 2, -hgt / 2); I.lineTo(w / 2, -hgt / 2); I.lineTo(w / 2, -hgt / 2 + tf); I.lineTo(tw / 2, -hgt / 2 + tf); I.lineTo(tw / 2, hgt / 2 - tf); I.lineTo(w / 2, hgt / 2 - tf);
  I.lineTo(w / 2, hgt / 2); I.lineTo(-w / 2, hgt / 2); I.lineTo(-w / 2, hgt / 2 - tf); I.lineTo(-tw / 2, hgt / 2 - tf); I.lineTo(-tw / 2, -hgt / 2 + tf); I.lineTo(-w / 2, -hgt / 2 + tf);
  const gi = new THREE.ExtrudeGeometry(I, { depth: 3.4, bevelEnabled: false }); gi.rotateY(Math.PI / 2); gi.translate(-1.7, 0, 0);
  const viga = new THREE.Mesh(gi, m.acoEscuro); viga.position.set(0, 2.29, 0); viga.castShadow = viga.receiveShadow = true; g.add(viga);
  // terças e telha ondulada inclinada (fragmento com borda irregular)
  const telha = new THREE.Group(); telha.position.set(0, 2.5, 0); telha.rotation.x = -0.24; g.add(telha);
  for (const z of [-0.9, -0.1, 0.7]) telha.add(caixa(3.3, 0.08, 0.1, m.acoEscuro, [0, -0.05, z]));
  const ondas = 22, larg = 3.1, prof = 1.9, seg = 220;
  const geo = new THREE.PlaneGeometry(larg, prof, seg, 1); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setY(i, Math.sin((x / larg) * ondas * Math.PI * 2) * 0.035 + 0.04); }
  geo.computeVertexNormals();
  const mt = m.aco.clone(); mt.side = THREE.DoubleSide; mt.roughness = 0.42;
  const tm = new THREE.Mesh(geo, mt); tm.castShadow = tm.receiveShadow = true; tm.position.set(-0.15, 0, -0.15); telha.add(tm);
  acento(g, 'obras', t, [-1.7, 1.2, -1.0], 1.1);
  return g;
}

function pecaPortao(m, t) {
  // portão deslizante baixo: trilho no chão, folha com lâminas verticais, roldanas, pilar e guia superior
  const g = new THREE.Group();
  g.add(caixa(9.5, 0.12, 1.2, m.concreto, [0.6, -0.06, 0]));                              // soleira
  const trilho = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 9.2, 4), m.aco); trilho.rotation.z = Math.PI / 2; trilho.rotation.x = Math.PI / 4;
  trilho.position.set(0.6, 0.04, 0); trilho.castShadow = trilho.receiveShadow = true; g.add(trilho);
  const L = 5.2, A = 1.9, x0 = -0.6;
  const folhaG = new THREE.Group(); folhaG.position.set(x0, 0.26, 0); g.add(folhaG);
  for (const [l, a, x, y] of [[L, 0.1, 0, 0], [L, 0.1, 0, A], [0.12, A, -L / 2, A / 2], [0.12, A, L / 2, A / 2], [L, 0.06, 0, A * 0.48]]) folhaG.add(caixa(l, a, 0.1, m.pintado, [x, y, 0]));
  const laminas = [];
  const n = 34;
  for (let i = 0; i < n; i++) laminas.push(M4(-L / 2 + 0.12 + i * ((L - 0.24) / (n - 1)), A / 2, 0, 0.07, A - 0.08, 0.16, 0.5));
  folhaG.add(instancias(new THREE.BoxGeometry(1, 1, 1), m.lamina, laminas));
  for (const x of [-L / 2 + 0.5, L / 2 - 0.5]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 32), m.acoEscuro); r.rotation.x = Math.PI / 2; r.position.set(x, -0.08, 0); r.castShadow = true; folhaG.add(r); }
  // pilar com guia de roletes e caixa do motor (sem luz de estado)
  g.add(caixa(0.6, 2.6, 0.6, m.concreto, [3.0, 1.3, -0.45]));
  g.add(caixa(0.5, 0.18, 0.4, m.acoEscuro, [2.75, 2.25, 0.05]));
  for (const z of [-0.08, 0.18]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 16), m.borracha); r.position.set(2.6, 2.1, z); r.castShadow = true; g.add(r); }
  g.add(caixa(0.6, 0.45, 0.45, m.acoEscuro, [2.2, 0.22, -0.5], { raio: 0.03 }));
  g.add(caixa(0.6, 2.4, 0.6, m.concreto, [-3.9, 1.2, -0.45]));
  return g;
}

// close de cada peça para o cabeçalho do setor (alvo em unidades da peça, já escalada)
const DETALHE = { administrativo: [0.1, 0.4, -0.2], financeiro: [0.4, 0.1, 0.3], juridico: [0.3, 0.3, 0.5], manutencoes: [0.4, 0.8, 0], obras: [0.2, 1.9, 0] };
const ESCALA = { administrativo: 1.0, financeiro: 1.28, juridico: 1.08, manutencoes: 0.98, obras: 0.86 };
const PECAS = { administrativo: pecaAdministrativo, financeiro: pecaFinanceiro, juridico: pecaJuridico, manutencoes: pecaManutencoes, obras: pecaObras, portao: pecaPortao };

// ---------------------------------------------------------------------------------------------------------------
// Enquadramentos. Câmera em três quartos para todas as peças; a maquete tem um quadro por formato de tela.
const QUADROS = {
  // maquete: alvo e câmera em metros (origem no centro da planta)
  'maquete-desktop': { fov: 15.5, alvo: [-2, 6, 4], cam: [-200, 112, 262], deslocX: -0.16 },
  'maquete-iphone': { fov: 18.5, alvo: [0, 6, 4], cam: [-200, 112, 262], deslocX: -0.15 },
  peca: { fov: 26, alvo: [0.35, 0.45, -0.1], cam: [4.6, 6.2, 8.4] },
  detalhe: { fov: 15, alvo: [0.2, 0.5, 0], cam: [4.6, 6.2, 8.4] },
  portao: { fov: 15, alvo: [-0.1, 0.95, 0], cam: [7.5, 3.4, 13.5] },
};

let renderer;
function prepararRenderer(l, a, transparente) {
  renderer ??= new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(l, a, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, transparente ? 0 : 1);
  if (!renderer.domElement.isConnected) document.body.append(renderer.domElement);
  return renderer;
}

function fundoGradiente(t, l, a) {
  const [c1, c2] = TEMAS[t].fundo;
  const c = canvas(64, 256, (g) => { const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, c1); gr.addColorStop(1, c2); g.fillStyle = gr; g.fillRect(0, 0, 64, 256); });
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx;
}

// opcoes: { cena, tema, largura, altura, quadro, t (0..1: abertura), transparente, ao }
export function renderizar(o) {
  const { cena: nome, tema = 'claro', largura = 800, altura = 600, t = 1 } = o;
  const transparente = o.transparente ?? true;
  const r = prepararRenderer(largura, altura, transparente);
  const T = TEMAS[tema];
  r.toneMappingExposure = T.exposicao;
  const m = materiais(tema);
  const cena = new THREE.Scene();
  cena.environment = ambienteEstudio(r, tema);
  cena.environmentIntensity = T.ambiente;
  if (tema === 'escuro') {
    const envMetal = ambienteEstudio(r, tema, true);
    for (const k of ['perfil', 'base']) { m[k].envMap = envMetal; m[k].envMapIntensity = T.ambiente; }
  }
  if (!transparente) cena.background = new THREE.Color(TEMAS[tema].fundo[1]);

  const q = QUADROS[o.quadro ?? (nome === 'maquete' ? 'maquete-desktop' : nome === 'portao' ? 'portao' : 'peca')];
  const ease = (x) => 1 - Math.pow(1 - x, 3);
  const k = ease(Math.min(1, Math.max(0, t)));
  let obj, raio;
  if (nome === 'maquete') {
    obj = maquete(m); raio = 85;
    // a sombra cai num plano transparente; o fundo (gradiente exato do tema) é composto depois, fora do WebGL
    const chao = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), m.sombra); chao.rotation.x = -Math.PI / 2; chao.position.y = -0.5; chao.receiveShadow = true; cena.add(chao);
  } else {
    obj = PECAS[nome](m, tema); raio = nome === 'portao' ? 7 : 3.2;
    obj.scale.setScalar(ESCALA[nome] ?? 1);
    const chao = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), m.sombra); chao.rotation.x = -Math.PI / 2; chao.position.y = nome === 'portao' ? -0.12 : -0.001; chao.receiveShadow = true; cena.add(chao);
  }
  cena.add(obj);
  const alvo = new THREE.Vector3(...(o.quadro === 'detalhe' && DETALHE[nome] ? DETALHE[nome] : q.alvo));
  // maquete: luz rasante lateral; peças: a mesma luz vinda da esquerda-frente da câmera, com sombra curta para trás
  luzes(cena, tema, { alvo, raio, revelar: k, azimute: (1 - k) * -14, elevacao: nome === 'maquete' ? 16 : 40,
    direcao: nome === 'maquete' ? 166 : 118, preenchimento: nome === 'maquete' ? 1 : tema === 'escuro' ? 2.4 : 1.2 });

  const cam = new THREE.PerspectiveCamera(q.fov, largura / altura, 0.1, 5000);
  const fim = new THREE.Vector3(...q.cam);
  // abertura: a câmera chega de um pouco mais longe e mais à direita, e para no quadro final
  const inicio = fim.clone().sub(alvo).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(7)).multiplyScalar(1.1).add(alvo).add(new THREE.Vector3(0, 6, 0));
  cam.position.lerpVectors(inicio, fim, k);
  cam.lookAt(alvo);
  if (q.deslocX) cam.setViewOffset(largura, altura, q.deslocX * largura, 0, largura, altura); // abre espaço limpo à esquerda
  cam.updateProjectionMatrix();

  if (o.ao === false) {
    r.render(cena, cam);
  } else {
    const comp = new EffectComposer(r, new THREE.WebGLRenderTarget(largura, altura, { type: THREE.HalfFloatType, samples: 4 }));
    comp.setPixelRatio(1); comp.setSize(largura, altura);
    comp.addPass(new RenderPass(cena, cam));
    const ao = new GTAOPass(cena, cam, largura, altura);
    ao.updateGtaoMaterial({ radius: nome === 'maquete' ? 4.0 : 0.25, distanceExponent: 1.6, thickness: nome === 'maquete' ? 3 : 0.3, scale: 1.15, samples: 16 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6 });
    ao.blendIntensity = tema === 'claro' ? 0.85 : 0.7;
    comp.addPass(ao);
    comp.addPass(new OutputPass());
    if (nome === 'maquete') {
      const hz = new ShaderPass(HorizontalTiltShiftShader), vt = new ShaderPass(VerticalTiltShiftShader);
      hz.uniforms.h.value = 0.9 / largura; vt.uniforms.v.value = 0.9 / altura; hz.uniforms.r.value = vt.uniforms.r.value = 0.52;
      comp.addPass(hz); comp.addPass(vt);
    }
    comp.render();
    comp.dispose();
  }
  const url = r.domElement.toDataURL('image/png');
  cena.traverse((x) => { x.geometry?.dispose?.(); });
  cena.environment.dispose();
  return url;
}
window.renderizar = renderizar;
window.pronto = true;
