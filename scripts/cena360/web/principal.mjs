// Entrada da cena-mestre no Chromium sem tela. Expõe window.cena com:
//   carregar(tema)            monta o condomínio e a luz do tema (uma vez por tema)
//   quadro(opcoes)            renderiza uma tomada/instante e devolve PNG (data URL)
//   projetar(pontos, tomada)  coordenadas de tela de pontos 3D na câmera de uma tomada (regiões de toque)
//   exportarGLB(opcoes)       cena leve em metros para o modo 3D interativo
import * as THREE from 'three';
import { Acumulador } from './acumulador.mjs';
import { montarLuz } from '/app/js/cena/modelo/luz.mjs';
import { montarCondominio } from '/app/js/cena/modelo/condominio.mjs';
import { tomadas, pose, configurarTomadas, definirAncoras } from '/app/js/cena/tomadas.mjs';

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; // preserva a cor de base dos materiais (fotografia de produto)
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const acumulador = new Acumulador(renderer);

const dados = await (await fetch('/dados/condominio.json')).json();
configurarTomadas(dados);
const estado = { chave: null, tema: null, cena: null, luz: null, modelo: null };
let pecas = null; // módulo das cenas de estúdio dos setores (carregado na primeira tomada de estúdio)

// `qual`: 'condominio' (padrão) ou 'estudio-<setor>' (peças de estúdio: v2/js/cena/pecas.mjs).
async function carregar(tema, qual = 'condominio') {
  const chave = `${tema}|${qual}`;
  if (estado.chave === chave) return estado.modelo.resumo;
  estado.cena?.traverse((o) => { o.geometry?.dispose?.(); });
  const cena = new THREE.Scene();
  let luz, modelo;
  if (qual.startsWith('estudio-')) {
    pecas ??= await import('/app/js/cena/pecas.mjs');
    modelo = pecas.montarEstudio(cena, { setor: qual.slice(8), tema, renderer, dados });
    luz = modelo.luz;
  } else {
    luz = montarLuz(cena, renderer, tema, { norte: dados.norte ?? 0 });
    modelo = montarCondominio(cena, dados, { tema, luz, renderer });
    definirAncoras(modelo.ancoras);
  }
  Object.assign(estado, { chave, tema, cena, luz, modelo });
  return modelo.resumo;
}

// Tomadas de estúdio: 'estudio-<setor>' (chegada) ou 'estudio-<setor>-<variante>' (ex.: estudio-manutencoes-fecho).
const cenaDaTomada = (tomada) => (tomada?.startsWith('estudio-') ? tomada.split('-').slice(0, 2).join('-') : 'condominio');
async function poseDe(o) {
  if (o.pose) return { perto: 0.3, longe: 3000, exposicao: 1, vinheta: 0.1, ...o.pose }; // câmera livre (provas)
  if (o.tomada.startsWith('estudio-')) { const [, setor, variante] = o.tomada.split('-'); return pecas.poseEstudio(setor, o.t ?? 0, o.formato, o.l / o.a, variante); }
  return pose(o.tomada, o.t ?? 0, o.formato, o.l / o.a);
}

const perspectiva = new THREE.PerspectiveCamera(35, 1, 0.1, 4000);
const ortografica = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 4000);
let camera = perspectiva;

// p.orto = { largura } (m): projeção ortográfica (conferência da implantação). p.cima: vetor "para cima" da câmera.
function aplicarPose(p, l, a) {
  if (p.orto) {
    camera = ortografica;
    const w = p.orto.largura / 2, h = w * a / l;
    Object.assign(camera, { left: -w, right: w, top: h, bottom: -h });
  } else {
    camera = perspectiva;
    camera.fov = p.fov; camera.aspect = l / a;
  }
  camera.near = p.perto ?? 0.3; camera.far = p.longe ?? 3000;
  camera.position.fromArray(p.pos); camera.up.fromArray(p.cima ?? [0, 1, 0]); camera.lookAt(new THREE.Vector3().fromArray(p.alvo));
  if (p.rolagem) camera.rotateZ(THREE.MathUtils.degToRad(p.rolagem));
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}

/**
 * @param {object} o  { tema, tomada, t (0..1), l, a, n, formato: 'retrato'|'paisagem', extra: { ... } }
 */
async function quadro(o) {
  await carregar(o.tema, cenaDaTomada(o.tomada));
  const p = await poseDe(o);
  aplicarPose(p, o.l, o.a);
  estado.modelo.antesDoQuadro?.(o, p);
  // `ocultar`: objetos que saem de cena nesta tomada (ex.: os outros blocos nas vistas do Jurídico)
  const ocultos = (p.ocultar ?? []).map((nome) => estado.cena.getObjectByName(nome)).filter((ob) => ob && ob.visible);
  for (const ob of ocultos) ob.visible = false;
  acumulador.render(estado.cena, camera, {
    l: o.l, a: o.a, n: o.n ?? 32, rot: o.rot ?? ((o.t ?? 0) * 7.31) % 1,
    sol: { luz: estado.luz.sol, direcao: estado.luz.dSol, raioDisco: estado.luz.disco },
    ceu: { luz: estado.luz.ceu, radiancia: estado.luz.radiancia },
    sombra: p.sombra ?? estado.modelo.sombraPadrao,
    dof: p.dof, desvio: p.desvio, exposicao: estado.luz.exposicao * (p.exposicao ?? 1), vinheta: p.vinheta,
    antesDaPassada: estado.modelo.antesDaPassada,
  });
  for (const ob of ocultos) ob.visible = true;
  return renderer.domElement.toDataURL('image/png');
}

async function projetar(pontos, o) {
  await carregar(o.tema, cenaDaTomada(o.tomada));
  const p = await poseDe({ t: 1, ...o });
  aplicarPose(p, o.l, o.a);
  if (p.desvio) { camera.setViewOffset(o.l, o.a, p.desvio[0] * o.l, p.desvio[1] * o.a, o.l, o.a); camera.updateProjectionMatrix(); }
  const r = pontos.map((pt) => { const v = new THREE.Vector3().fromArray(pt).project(camera); return [(v.x + 1) / 2, (1 - v.y) / 2, v.z]; });
  camera.clearViewOffset();
  return r;
}

function diagnostico() {
  const l = [];
  estado.cena.traverse((o) => { if (o.isMesh) { const b = new THREE.Box3().setFromObject(o); l.push([o.name, o.material.name, o.geometry.attributes.position.count, b.min.toArray().map((v) => +v.toFixed(1)), b.max.toArray().map((v) => +v.toFixed(1)), o.visible]); } });
  return l;
}

window.cena = { _estado: estado, _renderer: renderer, _acumulador: acumulador, carregar: (tema, qual) => carregar(tema, qual), quadro, projetar, diagnostico, tomadas: () => [...Object.keys(tomadas), ...(pecas?.SETORES_ESTUDIO ?? ['administrativo', 'financeiro', 'manutencoes']).map((s) => `estudio-${s}`)], resumo: () => estado.modelo?.resumo };
