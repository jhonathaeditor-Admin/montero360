// Luz da cena-mestre: sol, céu (amostrado com sombra pelo acumulador), preenchimento de retorno do chão, mapa de
// ambiente para reflexos e o fundo limpo de cada tema.
//
//   claro   manhã de verão de céu limpo (sol a lés-sudeste, 36°, ~8h45 em dezembro), luz lateral (modela o relevo das fachadas e ainda entra sob as coberturas das vagas)
//   escuro  fim de tarde/início de noite: sol já baixo e quente, céu azul profundo, luminárias só onde há fonte
//
// Ângulos do sol em graus: azimute a partir do NORTE VERDADEIRO, no sentido horário; elevação acima do horizonte.
// O mundo da cena: X = leste do desenho, Z = sul do desenho, Y = para cima; `norte` (graus) gira o norte verdadeiro
// em relação ao "para cima" do desenho de implantação.
import * as THREE from 'three';

export const TEMAS = {
  claro: {
    sol: { azimute: 118, elevacao: 36, cor: '#fff3e2', intensidade: 3.4, disco: 0.012 },
    ceu: { zenite: '#4d86c6', horizonte: '#c8dceb', escala: 0.36, solar: 0.25 },
    // retorno: o chão ao sol (albedo ~0,25 sob ~2,6 de irradiância) devolve ~0,2 de radiância para as faces verticais e
    // para baixo das coberturas — sem isso as fachadas na sombra ficam quase pretas (não há rebatimento múltiplo).
    chao: { retorno: '#8e8576', intensidade: 2.1 },
    fundo: ['#e9edf0', '#dfe5ea'], // degradê do fundo limpo (topo, base)
    exposicao: 0.92,
  },
  escuro: {
    // logo depois do pôr do sol: céu azul-anil ainda claro no horizonte, um resto de sol rasante e quente que só
    // recorta as faces a oeste; leitura das vias e fachadas pelo céu (luminárias só onde houver fonte documentada)
    sol: { azimute: 250, elevacao: 7, cor: '#ffb27a', intensidade: 0.3, disco: 0.02 },
    ceu: { zenite: '#1f3460', horizonte: '#7d8fb8', escala: 0.42, solar: 0.6 },
    chao: { retorno: '#3a3c48', intensidade: 0.9 },
    fundo: ['#10131b', '#1a1d27'],
    exposicao: 1.9,
  },
  // nublado: a luz do ensaio de drone (08/12/2026, 06h07–06h20, céu encoberto) — só para a comparação de câmera casada
  // (foto × render) e a calibração das cores medidas; o app usa claro e escuro. Sol baixo e fraco na direção da hora
  // (lés-sudeste, ~10°), céu cinza-claro quase uniforme: sombras suaves, sem recorte, como nas fotos.
  nublado: {
    sol: { azimute: 112, elevacao: 10, cor: '#f4f1ec', intensidade: 0.25, disco: 0.2 },
    // céu encoberto como o CIE padrão: zênite ~3× mais claro que o horizonte (linear) — as paredes recebem ~20% menos
    // luz que com o céu uniforme e o chão quase o mesmo; conferido com as fachadas nas câmeras casadas (foto/render)
    ceu: { zenite: '#e4e7ea', horizonte: '#8b8e91', escala: 1.15, solar: 0.08 },
    chao: { retorno: '#7c776f', intensidade: 1.2 },
    fundo: ['#d9dde0', '#cfd4d8'],
    exposicao: 1.2, // calibrada: branco das coberturas, fibrocimento, grama e deck do render × ortofoto (±8%)
  },
};

export function direcaoSol({ azimute, elevacao }, norte = 0) {
  const az = THREE.MathUtils.degToRad(azimute + norte), el = THREE.MathUtils.degToRad(elevacao);
  // azimute 0 = norte (−Z no desenho, se norte = 0), 90 = leste (+X)
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
}

/** Radiância do céu numa direção (para as amostras com sombra). */
export function radianciaCeu(tema, dSol) {
  const t = TEMAS[tema].ceu, zen = new THREE.Color(t.zenite), hor = new THREE.Color(t.horizonte);
  return (d) => {
    const alt = Math.max(0, d.y);
    const c = hor.clone().lerp(zen, Math.pow(alt, 0.55));
    const circ = Math.pow(Math.max(0, d.dot(dSol)), 6) * t.solar; // claridade em volta do sol
    const quente = new THREE.Color(TEMAS[tema].sol.cor);
    return c.multiplyScalar(t.escala).add(quente.multiplyScalar(circ * t.escala));
  };
}

function cenaCeu(tema, dSol) {
  const t = TEMAS[tema];
  const cena = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { zen: { value: new THREE.Color(t.ceu.zenite) }, hor: { value: new THREE.Color(t.ceu.horizonte) }, chao: { value: new THREE.Color(t.chao.retorno) },
      sol: { value: dSol }, corSol: { value: new THREE.Color(t.sol.cor) }, escala: { value: t.ceu.escala * 3.2 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 zen, hor, chao, sol, corSol; uniform float escala; varying vec3 vD;
      void main(){ vec3 d = normalize(vD);
        vec3 c = d.y > 0.0 ? mix(hor, zen, pow(d.y, 0.55)) : mix(hor * 0.6, chao, clamp(-d.y * 6.0, 0.0, 1.0));
        float s = max(0.0, dot(d, sol));
        c += corSol * (pow(s, 8.0) * 0.6 + pow(s, 900.0) * 40.0);
        gl_FragColor = vec4(c * escala, 1.0); }`,
  });
  cena.add(new THREE.Mesh(new THREE.SphereGeometry(100, 64, 32), mat));
  return cena;
}

/**
 * Monta a luz de um tema na cena. Devolve o que o acumulador precisa e o mapa de ambiente para os materiais.
 * @param {THREE.WebGLRenderer} renderer
 */
export function montarLuz(cena, renderer, tema, { norte = 0, sombra = 4096 } = {}) {
  const t = TEMAS[tema];
  const dSol = direcaoSol(t.sol, norte);
  const pm = new THREE.PMREMGenerator(renderer);
  const ambiente = pm.fromScene(cenaCeu(tema, dSol), 0.02).texture;
  pm.dispose();

  const fazer = (cor, intensidade) => {
    const l = new THREE.DirectionalLight(cor, intensidade);
    l.castShadow = true; l.shadow.mapSize.set(sombra, sombra);
    l.shadow.bias = -0.00012; l.shadow.normalBias = 0.035;
    cena.add(l, l.target);
    return l;
  };
  const sol = fazer(t.sol.cor, t.sol.intensidade);
  const ceu = fazer('#ffffff', 0);
  ceu.shadow.mapSize.set(sombra / 2, sombra / 2);
  // Retorno do chão (luz rebatida): fraca, de baixo para cima, sem sombra.
  const retorno = new THREE.HemisphereLight('#000000', t.chao.retorno, t.chao.intensidade);
  cena.add(retorno);
  return { dSol, sol, ceu, retorno, ambiente, radiancia: radianciaCeu(tema, dSol), exposicao: t.exposicao, fundo: t.fundo, disco: t.sol.disco };
}
