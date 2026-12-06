// Estúdio de campanha dos setores: fundo infinito (ciclorama) na cor de ambientação do setor, luz principal com sombra
// macia, preenchimento amostrado com sombra (o "céu" do acumulador), recorte colorido por trás e um mapa de ambiente
// com caixas de luz para os reflexos (metal, papel acetinado).
//
// A luz devolvida tem o MESMO formato de montarLuz (modelo/luz.mjs), porque o acumulador a usa assim:
//   sol       DirectionalLight com sombra; o acumulador o reposiciona a cada passada dentro de um disco de raio `disco`
//             em torno de `dSol` (penumbra real) — aqui é a caixa de luz principal, grande, logo o disco é largo;
//   ceu       DirectionalLight com sombra cuja direção é sorteada no hemisfério e cuja cor é `radiancia(d)`: aqui é o
//             preenchimento do estúdio (rebatedores e a luz que volta do fundo colorido, por isso levemente tingida);
//   retorno   rebatimento do piso (sem sombra), tingido pela cor do fundo;
//   ambiente  mapa de ambiente (PMREM) só para reflexos — a parcela difusa dele é desligada pelo acumulador.
// Luzes extras (recorte, brilho do fundo) entram na cena e valem em todas as passadas.
import * as THREE from 'three';
import { rad, novoCanvas } from './comum.mjs';

// Cores de ambientação por setor (tokens --s-* de v2/css/app.css). Nunca as cores de alerta.
export const COR_SETOR = {
  claro: { administrativo: '#4B6FB5', financeiro: '#A8842C', manutencoes: '#1F8090' },
  escuro: { administrativo: '#86A5EA', financeiro: '#D5B262', manutencoes: '#5CC3D0' },
};

// Ajustes de cada tema (intensidades calibradas nas provas; NeutralToneMapping preserva a cor de base).
const TEMA = {
  claro: { chave: 3.1, ceu: 0.42, tinta: 0.35, retorno: 0.25, recorte: 2.2, brilhoFundo: 0, exposicao: 1.0, fundoTom: 1.06, recorteCor: 'branco', queda: [0.6, 0.12, 0.95] },
  escuro: { chave: 2.6, ceu: 0.14, tinta: 0.5, retorno: 0.12, recorte: 6.0, brilhoFundo: 2.2, exposicao: 1.0, fundoTom: 0.13, recorteCor: 'setor', queda: [0.3, 0.12, 0.8] },
};

/** Direção (unitária, para a luz) a partir de azimute (0 = de frente, +Z; 90 = da direita, +X) e elevação. */
export function direcao(az, el) {
  const a = rad(az), e = rad(el);
  return new THREE.Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
}

/**
 * Fundo infinito: piso que sobe em curva (raio `raio`) até a parede de fundo em z = `fundo`. Extrudado em X.
 * Normais suaves ao longo da curva; UV em metros. `queda(x, y, z)` → fator (cor por vértice) que imita a queda de
 * luz de uma caixa de luz grande: mais claro junto do protagonista, mais fundo nas bordas do quadro.
 */
export function geometriaCiclorama({ largura = 8, fundo = -1.2, raio = 0.7, altura = 4, frente = 4, passos = 24, queda = null } = {}) {
  const perfil = []; // [z, y, nz, ny]
  perfil.push([frente, 0, 0, 1]);
  const z0 = fundo + raio; // fim do piso reto
  perfil.push([z0, 0, 0, 1]);
  for (let i = 1; i < passos; i++) {
    const a = (i / passos) * Math.PI / 2;
    perfil.push([z0 - Math.sin(a) * raio, raio - Math.cos(a) * raio, Math.sin(a), Math.cos(a)]);
  }
  perfil.push([fundo, raio, 1, 0]);
  perfil.push([fundo, altura, 1, 0]);
  // subdivisão em X e no piso: a queda de luz (cor por vértice) precisa de vértices para ser suave
  // colunas de 12,5 cm até ±3 m do centro e cada vez mais largas além disso (fundo largo sem malha pesada)
  const passo = 0.125, meio = [];
  for (let x = 0; x < Math.min(3, largura / 2) - 1e-6; x += passo) meio.push(x);
  for (let x = Math.min(3, largura / 2), d = passo; x < largura / 2 - 1e-6; d *= 1.35, x += d) meio.push(x);
  meio.push(largura / 2);
  const xs = [...meio.slice(1).reverse().map((x) => -x), ...meio];
  const nx = xs.length - 1;
  const denso = [];
  perfil.forEach((p, i) => {
    if (i && p[1] === 0 && perfil[i - 1][1] === 0) { // trecho reto do piso: mais fatias
      const [z0] = perfil[i - 1], n = 40;
      for (let k = 1; k < n; k++) denso.push([z0 + (p[0] - z0) * k / n, 0, 0, 1]);
    }
    if (i && p[1] >= raio && perfil[i - 1][1] >= raio) { // parede reta: mais fatias
      const y0 = perfil[i - 1][1], n = 24;
      for (let k = 1; k < n; k++) denso.push([fundo, y0 + (p[1] - y0) * k / n, 1, 0]);
    }
    denso.push(p);
  });
  const pos = [], nor = [], uv = [], cor = [], idx = [];
  let s = 0;
  denso.forEach(([z, y, nz, ny], i) => {
    if (i) s += Math.hypot(z - denso[i - 1][0], y - denso[i - 1][1]);
    for (const x of xs) {
      pos.push(x, y, z); nor.push(0, ny, nz); uv.push(x, s);
      const k = queda ? queda(x, y, z) : 1; cor.push(k, k, k);
    }
  });
  const nl = xs.length;
  for (let i = 0; i < denso.length - 1; i++) for (let j = 0; j < nx; j++) { const a = i * nl + j, b = a + nl; idx.push(a, a + 1, b + 1, a, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cor, 3));
  g.setIndex(idx);
  return g;
}

// Cena do mapa de ambiente: esfera com o fundo colorido embaixo e no horizonte, teto neutro, e caixas de luz
// (principal, faixas laterais, recorte) — o que o metal e o papel acetinado refletem.
function cenaAmbiente({ corFundo, corRecorte, dChave, dRecorte, tema }) {
  const cena = new THREE.Scene();
  const escuro = tema === 'escuro';
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { fundo: { value: corFundo.clone() }, teto: { value: new THREE.Color(escuro ? '#1b1d22' : '#d9dde2') }, k: { value: escuro ? 0.5 : 0.9 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 fundo, teto; uniform float k; varying vec3 vD;
      void main(){ vec3 d = normalize(vD);
        vec3 c = mix(fundo * 0.9, teto, smoothstep(-0.05, 0.75, d.y));
        gl_FragColor = vec4(c * k, 1.0); }`,
  });
  cena.add(new THREE.Mesh(new THREE.SphereGeometry(20, 48, 24), mat));
  // caixa de luz com difusor: centro mais forte, borda caindo (o reflexo no cromo ganha volume, não uma chapa branca)
  const difusor = (() => {
    const c = novoCanvas(64, 64), x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 4, 32, 32, 34);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#d8d8d8'); g.addColorStop(0.92, '#6a6a6a'); g.addColorStop(1, '#202020');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const painel = (dir, l, a, cor, forca, dist = 8) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(l, a), new THREE.MeshBasicMaterial({ color: new THREE.Color(cor).multiplyScalar(forca), map: difusor, side: THREE.DoubleSide }));
    m.position.copy(dir).multiplyScalar(dist); m.lookAt(0, 0, 0);
    cena.add(m);
  };
  painel(dChave, 5, 4, '#fff6ec', escuro ? 6 : 8);                  // caixa de luz principal
  painel(direcao(-95, 18), 1.2, 7, '#ffffff', escuro ? 3 : 5);      // faixa lateral esquerda (brilho de aresta)
  painel(direcao(80, 22), 1.0, 7, '#ffffff', escuro ? 2.2 : 4);     // faixa lateral direita
  painel(direcao(0, 88), 6, 6, '#ffffff', escuro ? 1.6 : 3);        // teto (rebatedor)
  painel(direcao(200, 34), 10, 5, '#ffffff', escuro ? 3.2 : 3.6);  // caixa alta atrás (o topo das peças cromadas a reflete)
  painel(direcao(20, 8), 7, 0.8, '#ffffff', escuro ? 1.2 : 2.5);    // faixa baixa da frente (filete nas quinas de baixo)
  painel(dRecorte, 3, 5, corRecorte, escuro ? 5 : 4);               // recorte por trás
  return cena;
}

/**
 * Monta o estúdio na cena e devolve { luz, ciclorama, cores, extras }.
 * @param {object} o  { setor, tema, renderer, chave: {az, el, disco}, recorte: {az, el}, ciclorama: {...}, centro, raio }
 */
export function montarSet(cena, o) {
  const { setor, tema, renderer } = o;
  const T = { ...TEMA[tema], ...(o.ajustes?.[tema] ?? {}) };
  const corSetor = new THREE.Color(COR_SETOR[tema][setor]);         // linear (o hex é sRGB)
  const corClaroSetor = new THREE.Color(COR_SETOR.claro[setor]);
  // Fundo: no claro, a própria cor do setor (intensa); no escuro, a cor do setor do tema claro rebaixada (profunda).
  const corFundo = tema === 'claro' ? corSetor.clone().multiplyScalar(T.fundoTom) : corClaroSetor.clone().multiplyScalar(T.fundoTom);
  const corRecorte = T.recorteCor === 'setor' ? corSetor.clone() : new THREE.Color('#f4f7ff');

  const chave = { az: -38, el: 52, disco: 0.06, ...(o.chave ?? {}) };
  const recorte = { az: 155, el: 28, ...(o.recorte ?? {}) };
  const dSol = direcao(chave.az, chave.el);
  const dRecorte = direcao(recorte.az, recorte.el);

  // Mapa de ambiente (reflexos).
  const pm = new THREE.PMREMGenerator(renderer);
  const ambiente = pm.fromScene(cenaAmbiente({ corFundo, corRecorte, dChave: dSol, dRecorte, tema }), 0, 0.1, 100).texture;
  pm.dispose();

  // Ciclorama (recebe sombra; não projeta).
  const matFundo = new THREE.MeshStandardMaterial({ color: corFundo, roughness: 0.94, metalness: 0, vertexColors: true, name: 'ciclorama' });
  const cq = o.centro ?? new THREE.Vector3();
  const [qMin, qR0, qR1] = T.queda;
  const queda = (x, y, z) => {
    const d = Math.hypot(x - cq.x, (y - cq.y) * 0.8, (z - cq.z) * 0.9);
    const u = Math.min(1, Math.max(0, (d - qR0) / (qR1 - qR0)));
    return 1 - (1 - qMin) * u * u * (3 - 2 * u);
  };
  const ciclorama = new THREE.Mesh(geometriaCiclorama({ ...o.ciclorama, queda }), matFundo);
  ciclorama.name = 'ciclorama'; ciclorama.receiveShadow = true; ciclorama.castShadow = false;
  cena.add(ciclorama);

  const fazer = (cor, intensidade, mapa) => {
    const l = new THREE.DirectionalLight(cor, intensidade);
    l.castShadow = true; l.shadow.mapSize.set(mapa, mapa);
    l.shadow.bias = -0.0004; l.shadow.normalBias = 0.0008; l.shadow.radius = 3;
    cena.add(l, l.target);
    return l;
  };
  const sol = fazer('#fff5ea', T.chave, 2048);
  sol.shadow.radius = 3.5; // junta os degraus da penumbra (o disco é amostrado em poucas passadas)
  const ceu = fazer('#ffffff', 0, 512);
  ceu.shadow.radius = 6; // texel grande e filtro largo: as poucas direções do céu viram uma sombra de contato macia
  const retorno = new THREE.HemisphereLight('#000000', corFundo.clone().lerp(new THREE.Color('#ffffff'), 0.25), T.retorno);
  cena.add(retorno);

  // Recorte por trás (sem sombra própria: só desenha a borda do protagonista).
  const luzRecorte = new THREE.DirectionalLight(corRecorte, T.recorte);
  luzRecorte.position.copy(dRecorte).multiplyScalar(3); luzRecorte.target.position.set(0, 0, 0);
  // sem sombra: projetada para a frente, ela sujaria a faixa calma de baixo do quadro (onde entra o texto)
  luzRecorte.castShadow = false; luzRecorte.shadow.mapSize.set(1024, 1024); luzRecorte.shadow.radius = 6;
  luzRecorte.shadow.bias = -0.0004; luzRecorte.shadow.normalBias = 0.0008;
  const R = o.raio ?? 0.5;
  Object.assign(luzRecorte.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 0.1, far: 8 });
  const c = o.centro ?? new THREE.Vector3();
  luzRecorte.position.copy(c).addScaledVector(dRecorte, 3); luzRecorte.target.position.copy(c);
  cena.add(luzRecorte, luzRecorte.target);
  luzRecorte.name = 'recorte';

  // Brilho no fundo atrás do protagonista (tema escuro): poça de luz na cor do setor no piso/curva por trás da peça,
  // vista pela câmera — a silhueta se destaca contra ela. `o.brilho` = ponto (mundo) onde a poça se centra.
  let brilho = null;
  if (T.brilhoFundo > 0) {
    brilho = new THREE.SpotLight(corSetor, T.brilhoFundo, 0, rad(26), 1, 0);
    const alvoB = new THREE.Vector3(...(o.brilho ?? [c.x, 0, c.z - 0.5]));
    brilho.position.copy(alvoB).add(new THREE.Vector3(0, 1.6, 0.25));
    brilho.target.position.copy(alvoB);
    cena.add(brilho, brilho.target);
    brilho.name = 'brilho-fundo';
  }

  // Preenchimento: claridade neutra vinda de cima + luz rebatida do fundo colorido (horizonte). A parte neutra pesa
  // mais perto do zênite (alt^1,5, com a mesma irradiância no piso): as direções rasantes, de sombra longa, quase não
  // contam — com poucas passadas, elas é que desenhariam sombras em degraus no fundo infinito.
  const neutro = new THREE.Color('#ffffff'), tinta = corFundo.clone().lerp(corSetor, 0.5);
  const radiancia = (d) => {
    const alt = Math.max(0, d.y);
    return neutro.clone().multiplyScalar(T.ceu * 1.75 * alt ** 1.5).add(tinta.clone().multiplyScalar(T.ceu * T.tinta * 0.6 * (1 - alt)));
  };

  // Degradê do fundo limpo (só aparece onde não há geometria): os tons aproximados do ciclorama no quadro.
  const s = (cor, k) => '#' + cor.clone().multiplyScalar(k).getHexString();
  cena.userData.fundo = tema === 'claro' ? [s(corFundo, 0.75), s(corFundo, 0.95)] : [s(corFundo, 0.5), s(corFundo, 0.9)];
  cena.background = null;

  const luz = { dSol, sol, ceu, retorno, ambiente, radiancia, exposicao: T.exposicao, fundo: cena.userData.fundo, disco: chave.disco, recorte: luzRecorte, brilho };
  return { luz, ciclorama, corSetor, corFundo, ambiente, tema };
}
