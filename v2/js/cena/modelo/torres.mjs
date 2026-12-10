// Os quatro blocos pelas pranchas (dados.torre_tipos, gerados por scripts/cena360/fontes/torres.py):
//   contorno externo do pavimento (F03/F05, 36 vértices com recuos, nichos e reentrâncias das pontas), vãos por face
//   com código, posição, peitoril e altura (F04/F06 elevação 01; fundos pela planta), níveis dos cortes (piso a cada
//   2,70 m; laje de cobertura +21,70; platibanda +22,90; núcleo até +27,60; para-raios +29,04), varandas e loggias
//   da T01/02, pátios do térreo da T03/04, marquise da entrada e telhado de fibrocimento em duas águas com calha.
// Cada torre é a mesma tipologia girada (0° ou 180°, F02 mapa chave) e assentada no nível do seu térreo (F02).
// Paredes furadas de verdade: requadro, esquadria e vidro recuados fazem a sombra da fachada.
import * as THREE from 'three';
import { caixa, juntar, malha, uvMetros } from './geo.mjs';
import { arestas, baseDaTorre, regioesDasUnidades } from '../unidades.mjs';

const PROF = 0.14;          // profundidade do requadro (espessura da parede até o caixilho)
const RECUO_VIDRO = 0.09;   // vidro recuado em relação ao plano da fachada
const ENTERRADO = -1.0;     // a parede desce abaixo do 0,00 local para não flutuar em nenhum ponto do relevo
const PARAPEITO = 0.15;     // espessura da platibanda (vista de cima)

function faceComVaos(L, y0, y1, aberturas) {
  const s = new THREE.Shape([new THREE.Vector2(0, y0), new THREE.Vector2(L, y0), new THREE.Vector2(L, y1), new THREE.Vector2(0, y1)]);
  for (const o of aberturas) {
    s.holes.push(new THREE.Path([new THREE.Vector2(o.s, o.y0), new THREE.Vector2(o.s, o.y1), new THREE.Vector2(o.s + o.l, o.y1), new THREE.Vector2(o.s + o.l, o.y0)]));
  }
  const g = new THREE.ShapeGeometry(s);
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getY(i); }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Quadrilátero plano (p0..p3 no sentido anti-horário visto de fora) com UV em metros. */
function quad(p0, p1, p2, p3) {
  const g = new THREE.BufferGeometry();
  const P = [p0, p1, p2, p3].map((p) => new THREE.Vector3(...p));
  g.setAttribute('position', new THREE.Float32BufferAttribute(P.flatMap((v) => v.toArray()), 3));
  const u = P[1].clone().sub(P[0]).length(), v = P[3].clone().sub(P[0]).length();
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, v], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

function dentroPoligono([x, z], poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/** Caixilho de correr: requadro, marco, montante central, vidro recuado e (janelas) pingadeira. */
function caixilho(P, m, o, { pingadeira = true, folhas = 2 } = {}) {
  const cx = o.s + o.l / 2, hy = o.y1 - o.y0, cy = (o.y0 + o.y1) / 2;
  const req = [
    caixa(cx, o.y0, -PROF / 2, o.l, 0.001, PROF), caixa(cx, o.y1 - 0.001, -PROF / 2, o.l, 0.001, PROF),
    caixa(o.s, o.y0, -PROF / 2, 0.001, hy, PROF), caixa(o.s + o.l, o.y0, -PROF / 2, 0.001, hy, PROF),
  ];
  const e = 0.05, z = -RECUO_VIDRO + 0.02;
  const fr = [caixa(cx, o.y0, z, o.l, e, 0.06), caixa(cx, o.y1 - e, z, o.l, e, 0.06), caixa(o.s + e / 2, o.y0, z, e, hy, 0.06), caixa(o.s + o.l - e / 2, o.y0, z, e, hy, 0.06)];
  for (let k = 1; k < folhas; k++) fr.push(caixa(o.s + (o.l * k) / folhas, o.y0, z + 0.01, 0.04, hy, 0.05));
  const vg = new THREE.PlaneGeometry(o.l - 2 * e, hy - 2 * e); vg.translate(cx, cy, -RECUO_VIDRO);
  for (const g of req) { g.applyMatrix4(m); P.requadro.push(g); }
  for (const g of fr) { g.applyMatrix4(m); P.esquadria.push(g); }
  vg.applyMatrix4(m); P.vidro.push(uvMetros(vg));
  if (pingadeira) { const pt = caixa(cx, o.y0 - 0.03, 0.01, o.l + 0.1, 0.03, 0.06); pt.applyMatrix4(m); P.requadro.push(pt); }
}

/** Loggia (T01/02, finais 03 a 06): nicho de 0,90 m com porta P14 ao fundo e guarda-corpo a +1,20. */
function loggia(P, m, o, piso) {
  const d = 0.9, x0 = o.s, x1 = o.s + o.l, yT = o.y1, yP = piso;
  const g = [
    quad([x0, yP, -d], [x1, yP, -d], [x1, yT, -d], [x0, yT, -d]),            // fundo
    quad([x0, yP, 0], [x0, yP, -d], [x0, yT, -d], [x0, yT, 0]),              // lateral esquerda (normal +x)
    quad([x1, yP, -d], [x1, yP, 0], [x1, yT, 0], [x1, yT, -d]),              // lateral direita (normal −x)
    quad([x0, yT, 0], [x0, yT, -d], [x1, yT, -d], [x1, yT, 0]),              // forro (normal −y)
    quad([x0, yP, -d], [x0, yP, 0], [x1, yP, 0], [x1, yP, -d]),              // piso (normal +y)
  ];
  for (const q of g) { q.applyMatrix4(m); P.fachada.push(q); }
  // porta P14 (1,80 × 2,10) ao fundo, de correr
  const porta = { s: (x0 + x1) / 2 - 0.9, l: 1.8, y0: yP, y1: yP + 2.1 };
  const pm = m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -d + RECUO_VIDRO + 0.01));
  caixilho(P, pm, porta, { pingadeira: false });
  // guarda-corpo: vidro de 0,60 a 1,15 e corrimão a 1,20 (fotos: guarda-corpo de vidro em algumas faces; provisório)
  const gv = new THREE.PlaneGeometry(o.l - 0.04, 0.55); gv.translate((x0 + x1) / 2, yP + 0.875, -0.05); gv.applyMatrix4(m); P.guarda.push(gv);
  const cr = caixa((x0 + x1) / 2, yP + 1.17, -0.05, o.l, 0.04, 0.05); cr.applyMatrix4(m); P.esquadria.push(cr);
}

function pecasDoTipo(tp) {
  const N = tp.niveis, topo = N.topo_platibanda, laje = N.laje_cobertura;
  const P = { fachada: [], faixa: [], branco: [], requadro: [], esquadria: [], vidro: [], guarda: [], laje: [], telha: [], metal: [] };
  const lados = arestas(tp.contorno);
  const piso = (pav) => N.piso_terreo + (pav - 1) * N.entre_pisos;
  const zPonta = Math.max(...tp.contorno.map((p) => Math.abs(p[1])));            // empena (20,385)
  const xRecesso = Math.min(...tp.contorno.filter((p) => Math.abs(Math.abs(p[1]) - zPonta) < 0.01).map((p) => Math.abs(p[0]))); // 2,515
  const zRecesso = Math.max(...tp.contorno.filter((p) => Math.abs(p[0]) < xRecesso + 0.01 && Math.abs(p[0]) > 0.01 && Math.abs(p[1]) < zPonta - 0.01).map((p) => Math.abs(p[1]))); // 17,575

  const nucleoZ = [tp.nucleo.ret[0][1], tp.nucleo.ret[1][1]], zNucleoMin = Math.min(...nucleoZ), zNucleoMax = Math.max(...nucleoZ);
  for (const e of lados) {
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(e.d[0], 0, e.d[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(e.n[0], 0, e.n[1])).setPosition(e.a[0], 0, e.a[1]);
    const lista = [];
    for (const v of tp.vaos) {
      if (v.face !== e.i) continue;
      for (const pav of v.pavs) {
        const y0 = piso(pav) + v.peitoril;
        lista.push({ s: v.s, l: v.l, y0, y1: y0 + v.h, tipo: v.tipo, pav, piso: piso(pav) });
      }
    }
    // Núcleo (escada, elevador, hall e entrada) inteiro em taupe; demais paredes creme (fotos dos blocos, 2023).
    const zs = [e.a[1], e.b[1]], noNucleo = Math.min(...zs) >= zNucleoMin - 0.01 && Math.max(...zs) <= zNucleoMax + 0.01 && Math.abs(e.a[0]) > 3;
    (noNucleo ? P.faixa : P.fachada).push(faceComVaos(e.L, ENTERRADO, topo, lista).applyMatrix4(m));
    for (const o of lista) {
      if (o.tipo === 'loggia') loggia(P, m, o, o.piso);
      else caixilho(P, m, o, { pingadeira: false, folhas: o.l < 0.9 ? 1 : 2 }); // fotos: sem peitoril saliente
    }
    const lamina = (alvo, s0, s1, y0, y1, dz = 0.012) => {
      if (s1 - s0 < 0.02) return;
      const g = new THREE.PlaneGeometry(s1 - s0, y1 - y0); g.translate((s0 + s1) / 2, (y0 + y1) / 2, dz); g.applyMatrix4(m); alvo.push(uvMetros(g));
    };
    // platibanda branca (contorno branco com rufo metálico branco) — fora do núcleo, que sobe taupe
    if (!noNucleo) lamina(P.branco, 0, e.L, laje - 0.1, topo, 0.014);
    // posição s ao longo da aresta para um z local (arestas das faces longas correm em z)
    const sDe = (z) => ((z - e.a[1]) * e.d[1]);
    const longa = Math.abs(e.n[0]) > 0.7 && Math.abs(e.a[0]) > 3 && !noNucleo;
    if (longa) {
      // moldura "[" taupe na coluna das unidades das pontas (2º ao 8º pav.): horizontal sob a platibanda, vertical
      // junto à unidade do meio (entre as janelas das cozinhas, X 820–860 da planta) e horizontal na laje do 2º pav.
      for (const sinal of [1, -1]) {
        const zIn = sinal * 11.785, zVi = sinal * 12.185, zCanto = sinal * zPonta;
        const [za, zb] = [Math.min(zIn, zCanto), Math.max(zIn, zCanto)];
        const ea = Math.min(e.a[1], e.b[1]), eb = Math.max(e.a[1], e.b[1]);
        const o0 = Math.max(za, ea), o1 = Math.min(zb, eb);
        if (o1 - o0 > 0.02) {
          const s0 = Math.min(sDe(o0), sDe(o1)), s1 = Math.max(sDe(o0), sDe(o1));
          lamina(P.faixa, s0, s1, 21.33, 21.63);
          lamina(P.faixa, s0, s1, 2.5, 2.78);
        }
        const v0 = Math.max(Math.min(zIn, zVi), ea), v1 = Math.min(Math.max(zIn, zVi), eb);
        if (v1 - v0 > 0.02) lamina(P.faixa, Math.min(sDe(v0), sDe(v1)), Math.max(sDe(v0), sDe(v1)), 2.5, 21.63);
      }
    }
    // Empenas (T03/04 e T01/02): cada ala cega tem a mesma moldura, aberta para a quina, com a vertical junto à reentrância.
    const naEmpena = Math.abs(Math.abs(e.a[1]) - zPonta) < 0.01 && Math.abs(Math.abs(e.b[1]) - zPonta) < 0.01;
    if (naEmpena) {
      const ini = Math.abs(e.a[0]) <= xRecesso + 0.01, s0 = ini ? 0 : e.L - 0.4;
      lamina(P.faixa, s0, s0 + 0.4, 2.5, 21.63);
      lamina(P.faixa, 0, e.L, 21.33, 21.63);
      lamina(P.faixa, 0, e.L, 2.5, 2.78);
    }
  }

  // Platibanda vista por dentro e por cima: parede interna + rufo, contínua nos cantos convexos.
  for (const e of lados) {
    const ext = (fim) => {
      const p = fim ? e.b : e.a, sentido = fim ? 1 : -1;
      const teste = [p[0] + e.d[0] * sentido * PARAPEITO / 2 - e.n[0] * PARAPEITO / 2, p[1] + e.d[1] * sentido * PARAPEITO / 2 - e.n[1] * PARAPEITO / 2];
      return dentroPoligono(teste, tp.contorno) ? PARAPEITO : 0;
    };
    const s0 = -ext(false), s1 = e.L + ext(true);
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(e.d[0], 0, e.d[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(e.n[0], 0, e.n[1])).setPosition(e.a[0], 0, e.a[1]);
    const parede = caixa((s0 + s1) / 2, laje - 0.05, -PARAPEITO / 2 - 0.004, s1 - s0, topo - laje + 0.05, PARAPEITO - 0.008);
    const rufo = caixa((s0 + s1) / 2, topo, -PARAPEITO / 2 + 0.02, s1 - s0, 0.03, PARAPEITO + 0.04);
    parede.applyMatrix4(m); rufo.applyMatrix4(m);
    P.branco.push(parede); P.branco.push(rufo);
  }

  // Laje de cobertura (impermeabilizada) no contorno.
  const forma = new THREE.Shape(tp.contorno.map(([x, z]) => new THREE.Vector2(x, -z)));
  const lj = new THREE.ShapeGeometry(forma); lj.rotateX(-Math.PI / 2); lj.translate(0, laje, 0); P.laje.push(uvMetros(lj));

  // Telhado de fibrocimento: duas águas das fachadas longas para a calha central (i ≈ 10%), em cada ala e nas pontas.
  const xs = tp.contorno.map((p) => p[0]), xMin = Math.min(...xs), xMax = Math.max(...xs);
  const nc = tp.nucleo.ret, zNucleo = [Math.min(nc[0][1], nc[1][1]), Math.max(nc[0][1], nc[1][1])];
  const calha = tp.telhado.calha_x, inc = tp.telhado.inclinacao, yC = laje + 0.12;
  const agua = (x0, x1, z0, z1) => {
    // x0 → x1 desce até a calha: altura proporcional à distância da calha
    const h = (x) => yC + inc * Math.abs(x - calha);
    const [a, b] = x0 < x1 ? [x0, x1] : [x1, x0];
    P.telha.push(quad([a, h(a), z1], [b, h(b), z1], [b, h(b), z0], [a, h(a), z0]));
  };
  const margem = 0.35;
  const alas = [[zNucleo[1] + 2.5, zRecesso - margem], [-zRecesso + margem, zNucleo[0] - 2.5]];
  for (const [z0, z1] of alas) { agua(xMin + 0.4 + margem, calha, z0, z1); agua(calha, xMax - 0.4 - margem, z0, z1); }
  for (const sinal of [1, -1]) {
    const z0 = sinal > 0 ? zRecesso - margem : -zPonta + margem, z1 = sinal > 0 ? zPonta - margem : -zRecesso + margem;
    agua(xMin + margem, -xRecesso - margem, z0, z1); agua(xRecesso + margem, xMax - margem, z0, z1);
  }

  // Núcleo acima da cobertura (barrilete +21,70 e caixa d'água +24,20 até +27,60) e para-raios até +29,04.
  const [cx0, cz0] = nc[0], [cx1, cz1] = nc[1];
  const ncx = (cx0 + cx1) / 2, ncz = (cz0 + cz1) / 2, nlx = Math.abs(cx1 - cx0) - 0.01, nlz = Math.abs(cz1 - cz0) - 0.01;
  P.faixa.push(uvMetros(caixa(ncx, laje, ncz, nlx, tp.nucleo.topo - laje, nlz))); // núcleo taupe até o topo da caixa d'água (fotos)
  P.branco.push(caixa(ncx, tp.nucleo.topo, ncz, nlx + 0.06, 0.05, nlz + 0.06)); // rufo branco
  P.metal.push(caixa(ncx, tp.nucleo.topo, ncz, 0.03, N.para_raios - tp.nucleo.topo, 0.03));

  // Marquise da entrada (180 × 120, +2,69 a +2,99).
  const [mq0, mq1] = tp.marquise.ret;
  // marquise: placa de vidro incolor com tirantes de inox (fotos); medidas da planta
  P.guarda.push(caixa((mq0[0] + mq1[0]) / 2, tp.marquise.z1 - 0.025, (mq0[1] + mq1[1]) / 2, Math.abs(mq1[0] - mq0[0]), 0.025, Math.abs(mq1[1] - mq0[1])));

  // T01/02: varandas das pontas (pav. 2 a 8) e avanço das salas no térreo.
  for (const v of tp.varandas ?? []) {
    const [[ax, az], [bx, bz]] = v.ret;
    const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
    const zFora = Math.abs(z0) > Math.abs(z1) ? z0 : z1, xDentro = Math.abs(x0) < Math.abs(x1) ? x0 : x1;
    for (const pav of v.pavs) {
      const y = piso(pav);
      P.laje.push(caixa((x0 + x1) / 2, y - 0.12, (z0 + z1) / 2, x1 - x0, 0.12, z1 - z0));
      // parapeito cheio até 0,60 na borda externa e no lado do vazio; vidro até 1,15; corrimão a 1,20
      P.fachada.push(uvMetros(caixa((x0 + x1) / 2, y, zFora - Math.sign(zFora) * 0.05, x1 - x0, v.peitoril_cheio, 0.1)));
      P.fachada.push(uvMetros(caixa(xDentro - Math.sign(xDentro || 1) * -0.05, y, (z0 + z1) / 2, 0.1, v.peitoril_cheio, z1 - z0)));
      const gv1 = new THREE.PlaneGeometry(x1 - x0, 0.55); gv1.translate((x0 + x1) / 2, y + v.peitoril_cheio + 0.275, 0); gv1.translate(0, 0, zFora - Math.sign(zFora) * 0.05); P.guarda.push(gv1);
      P.esquadria.push(caixa((x0 + x1) / 2, y + v.guarda - 0.04, zFora - Math.sign(zFora) * 0.05, x1 - x0, 0.04, 0.06));
    }
  }
  for (const a of tp.terreo_avanco ?? []) {
    const [[ax, az], [bx, bz]] = a.ret;
    const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
    P.fachada.push(uvMetros(caixa((x0 + x1) / 2, ENTERRADO, (z0 + z1) / 2, x1 - x0, N.entre_pisos - ENTERRADO, z1 - z0)));
    const zFora = Math.abs(z0) > Math.abs(z1) ? z0 : z1, sz = Math.sign(zFora);
    // porta P14 na face externa: base com x ao longo da face e normal para fora (±z)
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(sz, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, sz)).setPosition(sz > 0 ? x0 : x1, 0, zFora + sz * 0.002);
    const L = x1 - x0;
    caixilho(P, m, { s: L / 2 - a.porta.l / 2, l: a.porta.l, y0: 0.12, y1: 0.12 + a.porta.h }, { pingadeira: false });
  }
  // T03/04: fechamento dos pátios do térreo (muro baixo de bloco pintado bege nas fotos; altura sem fonte).
  for (const pt of tp.patios ?? []) {
    const [[ax, az], [bx, bz]] = pt.linha;
    P.fachada.push(uvMetros(caixa((ax + bx) / 2, ENTERRADO, az - Math.sign(az) * 0.07, Math.abs(bx - ax), pt.altura - ENTERRADO, 0.14)));
  }
  return P;
}

/**
 * Torres do conjunto vizinho (entorno, DRN): as fotos mostram a mesma tipologia dos nossos blocos (duas alas, núcleo
 * taupe, telhado de fibrocimento com platibanda). Reaproveita a geometria do primeiro tipo de torre, compartilhada (sem
 * memória nova), só com o que se vê de longe: paredes, faixas, vidros, lajes e telhado — sem esquadrias, guarda-corpos
 * nem serralheria. Volume aproximado (posição e giro pela reconstrução); não entra em seleção nem em unidades.
 */
const geoVizinha = new WeakMap();
export function torresVizinhas(dados, relevo, m, lista) {
  const grupo = new THREE.Group(); grupo.name = 'entorno-torres-vizinhas';
  const tipo = Object.keys(dados.torre_tipos ?? {})[0];
  if (!tipo || !lista.length) return grupo;
  if (!geoVizinha.has(dados)) {
    const pec = pecasDoTipo(dados.torre_tipos[tipo]);
    geoVizinha.set(dados, Object.fromEntries(['fachada', 'faixa', 'branco', 'requadro', 'vidro', 'laje', 'telha'].map((k) => [k, pec[k]?.length ? juntar(pec[k]) : null])));
  }
  const geo = geoVizinha.get(dados);
  m.brancoTorre ??= new THREE.MeshStandardMaterial({ color: '#eeede8', roughness: 0.8, envMap: m.fachada.envMap, name: 'brancoTorre' });
  const matDe = { fachada: m.fachada, faixa: m.faixa, branco: m.brancoTorre, requadro: m.fachada, vidro: m.vidro, laje: m.concreto ?? m.faixa, telha: m.fibrocimento };
  for (const [i, v] of lista.entries()) {
    const g = new THREE.Group(); g.name = `vizinha-${i + 1}`; g.matrixAutoUpdate = false;
    // eixo comprido local = Z; girar θ em Y leva (0, 0, 1) a (sen θ, 0, cos θ) = dir
    g.matrix.makeRotationY(Math.atan2(v.dir[0], v.dir[1])).setPosition(v.x, v.base, v.z);
    for (const [k, gg] of Object.entries(geo)) if (gg) g.add(malha(gg, matDe[k], `vizinha-${i + 1}-${k}`, { sombra: k !== 'vidro' }));
    grupo.add(g);
  }
  return grupo;
}

export function montarTorres(dados, relevo, m) {
  const grupo = new THREE.Group(); grupo.name = 'torres';
  m.guarda ??= new THREE.MeshPhysicalMaterial({ color: '#9fb4b8', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.35, envMap: m.vidro.envMap, envMapIntensity: 1, side: THREE.DoubleSide, depthWrite: false, name: 'guarda' });
  m.brancoTorre ??= new THREE.MeshStandardMaterial({ color: '#eeede8', roughness: 0.8, envMap: m.fachada.envMap, name: 'brancoTorre' });
  const matDe = { fachada: m.fachada, faixa: m.faixa, branco: m.brancoTorre, requadro: m.fachada, esquadria: m.aluminio, vidro: m.vidro, guarda: m.guarda, laje: m.concreto ?? m.faixa, telha: m.fibrocimento, metal: m.gradil };
  const geoDe = {};
  for (const [id, tp] of Object.entries(dados.torre_tipos)) {
    geoDe[id] = Object.fromEntries(Object.entries(pecasDoTipo(tp)).map(([k, gs]) => [k, gs.length ? juntar(gs) : null]));
  }
  const torres = [];
  for (const t of dados.torres) {
    const g = new THREE.Group(); g.name = t.id;
    g.matrixAutoUpdate = false;
    g.matrix.makeRotationY(THREE.MathUtils.degToRad(t.rotacao ?? 0)).setPosition(t.x, baseDaTorre(t), t.z);
    for (const [k, gg] of Object.entries(geoDe[t.tipo])) if (gg) g.add(malha(gg, matDe[k], `${t.id}-${k}`, { sombra: k !== 'vidro' && k !== 'guarda' }));
    grupo.add(g);
    torres.push({ id: t.id, bloco: t.bloco, tipo: t.tipo, rotacao: t.rotacao, matriz: g.matrix.toArray() });
  }
  // Placas solares nos telhados (ensaio de drone, DRN): grupos medidos na ortofoto do plano dos telhados, em
  // coordenadas do mundo; módulos de ~1,13 × 1,72 m com frestas, levemente acima das ondas do fibrocimento.
  const ps = dados.drone?.placas_solares;
  if (ps) {
    m.placaSolar ??= new THREE.MeshStandardMaterial({ color: dados.drone.cores_modelo?.placa_solar ?? '#1e2530', roughness: 0.22, metalness: 0.35, envMap: m.vidro.envMap, envMapIntensity: 1.1, name: 'placaSolar' });
    m.molduraPlaca ??= new THREE.MeshStandardMaterial({ color: '#b8bcc0', roughness: 0.4, metalness: 0.7, envMap: m.vidro.envMap, name: 'molduraPlaca' });
    const mod = ps.modulo ?? { largura: 1.13, comprimento: 1.72, fresta: 0.02 };
    const placas = [], molduras = [];
    for (const t of dados.torres) {
      const tp = dados.torre_tipos[t.tipo], sg = Math.abs((t.rotacao ?? 0) % 360) === 180 ? -1 : 1;
      // altura do fibrocimento sob o módulo: sobe da calha central para as fachadas longas (mesma conta do telhado)
      const yTelha = (X) => baseDaTorre(t) + tp.niveis.laje_cobertura + 0.12 + tp.telhado.inclinacao * Math.abs(sg * (X - t.x) - tp.telhado.calha_x);
      for (const g of ps[t.id] ?? []) {
        const nx = Math.max(1, Math.round((g.x1 - g.x0 + mod.fresta) / (mod.largura + mod.fresta)));
        const nz = Math.max(1, Math.round((g.z1 - g.z0 + mod.fresta) / (mod.comprimento + mod.fresta)));
        const lx = (g.x1 - g.x0 - (nx - 1) * mod.fresta) / nx, lz = (g.z1 - g.z0 - (nz - 1) * mod.fresta) / nz;
        for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
          const cx = g.x0 + lx / 2 + i * (lx + mod.fresta), cz = g.z0 + lz / 2 + k * (lz + mod.fresta);
          const y = Math.max(yTelha(cx - lx / 2), yTelha(cx + lx / 2)) + 0.12; // suportes de 12 cm sobre a onda mais alta
          placas.push(caixa(cx, y + 0.035, cz, lx - 0.04, 0.008, lz - 0.04));
          molduras.push(caixa(cx, y, cz, lx, 0.035, lz));
        }
      }
    }
    if (placas.length) {
      grupo.add(malha(juntar(placas), m.placaSolar, 'placas-solares', { sombra: true }));
      grupo.add(malha(juntar(molduras), m.molduraPlaca, 'placas-solares-molduras', { sombra: true }));
    }
  }
  grupo.updateMatrixWorld(true);
  const unidades = regioesDasUnidades(dados);
  const c = (id, nome, status, fonte, obs = '') => ({ id, nome, status, fonte, obs, zona: 'blocos', ids: ['edif_T1', 'edif_T2', 'edif_T3', 'edif_T4'] });
  return {
    grupo, torres, unidades,
    cobertura: [
      c('torres-posicao', 'Posição e contorno externo dos 4 blocos', 'confirmado', 'F01 (posição; contorno digitalizado, erro médio ≤ 0,2 m) + F03/F05 (contorno do pavimento)'),
      c('torres-rotacao', 'Orientação de cada bloco (T04 girada 180°, nenhuma espelhada)', 'confirmado', 'F02 mapa chave (finais escritos)'),
      c('torres-niveis', 'Pisos a cada 2,70 m, cobertura +21,70, platibanda +22,90, núcleo +27,60, para-raios +29,04', 'confirmado', 'F04/F06 cortes; F01 altura total 29,04'),
      c('torres-terreo', 'Nível do térreo de cada bloco', 'confirmado', 'F02 cortes AA′/BB′', 'T02: 580,50 (AA′) × 580,25 (BB′) — divergente'),
      c('torres-fachada01', 'Vãos da FACHADA 01 (entrada, finais pares)', 'confirmado', 'F04/F06 elevação 01 (±2 cm)'),
      c('torres-fundos', 'Vãos dos fundos (escada, finais ímpares)', 'provisorio', 'F03/F05 planta (rótulos JC)', 'sem elevação desenhada; peitoril da escada estimado'),
      c('torres-empenas', 'Janelas e varandas das pontas', 'provisorio', 'F04/F06 elevação 02', 'T03/04: elevação 180 × 120 × planta JC18; térreo P14 × janela (divergente)'),
      c('torres-varandas', 'Varandas e loggias da T01/02', 'confirmado', 'F05/F06', 'geometria confirmada; guarda-corpo de vidro pelas fotos (provisório)'),
      c('torres-cobertura', 'Telhado de fibrocimento em duas águas, calha central, platibanda 1,20', 'confirmado', 'F03/F05 planta de cobertura' + (dados.drone ? ' + DRN (vista de cima: fibrocimento e platibanda branca; cor medida)' : ''), 'sentido da água do núcleo provisório'),
      ...(dados.drone?.placas_solares ? [c('torres-placas-solares', 'Placas solares nos telhados (Blocos 1 e 4)', 'confirmado', 'DRN (ortofoto no plano dos telhados)', 'posição dos grupos ±0,3 m; número de módulos pela largura dos grupos (aproximado)')] : []),
      c('torres-cores', 'Cores da fachada (bege) e faixas taupe das pontas', 'provisorio', 'FOT (2023)', 'elevações sem materiais; cor medida em foto, posição das faixas pela foto da piscina'),
      c('unidades', '256 unidades: bloco, pavimento, final, face e posição', 'confirmado', 'F03/F05 (rótulo FINAL 0X), F02 (mapa chave), F01 (quadro APTO × VAGA: 101 a 808)', 'conferido por levantamento independente (mesma rotação, faixas e transformação)'),
    ],
  };
}
