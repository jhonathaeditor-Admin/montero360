// Muros, portões, pórtico, guarita e cancela pela implantação detalhada (F01), pelas cotas da guarita modelo 2A
// (F07) e pelas fotos de 2023 (FOT).
//   Muros: linhas da F01 com espessura (0,15) e altura (divisa 1,90 / frontal 2,20, notas da F01). Face interna em
//   bloco pintado bege-areia com faixa marrom embaixo (2 a 3 fiadas) e pilares marrons salientes; face externa
//   branco-gelo com pilares um pouco mais escuros; cerca elétrica com hastes e 6 fios (FOT).
//   Pórtico: pilares de 0,70 nas pontas do vão de 14,70 m entre os muros; viga baixa 3,30 + 0,70 sobre a saída e o
//   portão de pedestres (com a faixa do letreiro, sem texto) e viga alta 5,00 + 0,70 sobre a entrada, encontrando o
//   volume da guarita (5,00 + 0,70) — alturas da F07; o lado de cada viga, pela foto DJI_0568.
//   Portões de ripas horizontais (FOT) nos vãos da F01: saída 3,00, pedestres 1,60, entrada 5,20; portinhola do GLP.
import * as THREE from 'three';
import { Construtor, Pecas, Sombras, lin, caixaEixo, prisma, pintarGeo, limpar, centroide } from './malhas.mjs';
import { planoDoChao } from './chao.mjs';

// Cores (FOT, achados/fotos-areas-cores.json), convertidas em albedo aproximado: as amostras incluem luz e exposição.
const COR = {
  muroBege: '#b3a48f', muroMarrom: '#6f5b4a', pilarInt: '#6c5745', // 20230928_122208 / IMG_6712
  muroExt: '#dedcd4', pilarExt: '#c3bcb3', // 20231214_165605 (amostra em sombra; real mais claro)
  guaritaBege: '#bdb3a3', guaritaBarra: '#5f544a', // 03/01.jpg (luz difusa)
  portico: '#aaa596', // DJI_0568 (#939891 na face de cima, ao fim da tarde)
};
const FAIXA_MURO = 0.5; // faixa marrom: 2 a 3 fiadas de bloco (FOT)
const PASSO_PILAR = 2.9; // provisório: pilares a cada ~6 blocos + pilar (FOT, foto da piscina)

/** Muro ao longo de uma polilinha da F01: painéis entre pilares, faces com cor por vértice, pilares e cerca. */
function muro(linha, { altura, espessura }, plano, centroLote, C, sombras) {
  const e = espessura, faces = C('muroBloco'), cor = { bege: lin(COR.muroBege), marrom: lin(COR.muroMarrom), ext: lin(COR.muroExt) };
  const hastes = [];
  for (let i = 0; i < linha.length - 1; i++) {
    const a = linha[i], b = linha[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.05) continue;
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    let n = [-u[1], u[0]];
    const meio = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if ((centroLote[0] - meio[0]) * n[0] + (centroLote[1] - meio[1]) * n[1] < 0) n = [-n[0], -n[1]]; // n → para dentro
    const P = (s, o = 0) => [a[0] + u[0] * s + n[0] * o, a[1] + u[1] * s + n[1] * o];
    const nv = (q) => plano.nivelEm(q[0], q[1]), nv2 = (x, z) => plano.nivelEm(x, z);
    const np = Math.max(1, Math.round(L / PASSO_PILAR));
    const topos = [];
    for (let k = 0; k < np; k++) {
      const s0 = L * k / np, s1 = L * (k + 1) / np, sm = (s0 + s1) / 2;
      const dentro = nv(P(sm, e / 2 + 0.15)), fora = nv(P(sm, -e / 2 - 0.15));
      const yb = Math.min(dentro, fora, nv(P(s0, e / 2 + 0.15)), nv(P(s1, e / 2 + 0.15))) - 0.1;
      const yt = dentro + altura, yf = dentro + FAIXA_MURO;
      topos.push(yt);
      const I0 = P(s0, e / 2), I1 = P(s1, e / 2), E0 = P(s0, -e / 2), E1 = P(s1, -e / 2);
      sombras.trecho(I0, I1, n, nv2, { largura: 0.32, alfa: 0.36 });
      sombras.trecho(E0, E1, [-n[0], -n[1]], nv2, { largura: 0.32, alfa: 0.36 });
      const v = (p, y) => [p[0], y, p[1]];
      // face interna: faixa marrom + bege (normal para dentro = n); face externa branca; topo bege
      quadFace(faces, I0, I1, yb, yf, n, cor.marrom);
      quadFace(faces, I0, I1, yf, yt, n, cor.bege);
      quadFace(faces, E0, E1, yb, yt, [-n[0], -n[1]], cor.ext);
      faces.quad(v(I0, yt), v(I1, yt), v(E1, yt), v(E0, yt), cor.bege);
      orientarTopo(faces);
      if (k === 0 && i === 0) quadFace(faces, E0, I0, yb, yt, [-u[0], -u[1]], cor.bege);
      if (k === np - 1 && i === linha.length - 2) quadFace(faces, I1, E1, yb, yt, u, cor.bege);
    }
    // pilares (marrons por dentro, claros por fora) e hastes da cerca elétrica sobre eles
    for (let k = 0; k <= np; k++) {
      const s = L * k / np, yt = Math.max(topos[Math.max(0, k - 1)], topos[Math.min(np - 1, k)]) + 0.05;
      const c = P(s), yb = nv(P(s, e / 2 + 0.15)) - 0.12, ang = Math.atan2(u[1], u[0]);
      const ci = P(s, e / 4 + 0.03), ce = P(s, -e / 4 - 0.02);
      empurrarCaixa(C('muroBloco'), ci, yb, yt - yb, 0.3, e / 2 + 0.06, ang, lin(COR.pilarInt));
      empurrarCaixa(C('muroBloco'), ce, yb, yt - yb, 0.3, e / 2 + 0.04, ang, lin(COR.pilarExt));
      hastes.push({ c, yt, ang });
    }
  }
  // cerca elétrica: haste de alumínio de 0,75 m em cada pilar; 6 fios entre hastes consecutivas
  for (let k = 0; k < hastes.length; k++) {
    const h = hastes[k];
    hastesGeo.push(caixaEixo(h.c[0], h.yt, h.c[1], 0.03, 0.75, 0.015, h.ang));
    const g = hastes[k + 1];
    if (!g || Math.hypot(g.c[0] - h.c[0], g.c[1] - h.c[1]) > PASSO_PILAR * 1.6 || Math.hypot(g.c[0] - h.c[0], g.c[1] - h.c[1]) < 0.05) continue;
    for (let f = 1; f <= 6; f++) {
      const ya = h.yt + 0.115 * f, yb2 = g.yt + 0.115 * f;
      fios.quad([h.c[0], ya - 0.003, h.c[1]], [g.c[0], yb2 - 0.003, g.c[1]], [g.c[0], yb2 + 0.003, g.c[1]], [h.c[0], ya + 0.003, h.c[1]]);
    }
  }
}
let hastesGeo = [], fios = null;

/** Quadrilátero vertical de A a B entre y0 e y1, voltado para `n`, com cor. */
function quadFace(cons, A, B, y0, y1, n, cor) {
  const a0 = [A[0], y0, A[1]], b0 = [B[0], y0, B[1]], b1 = [B[0], y1, B[1]], a1 = [A[0], y1, A[1]];
  const ex = B[0] - A[0], ez = B[1] - A[1];
  if (-ez * n[0] + ex * n[1] > 0) cons.quad(a0, b0, b1, a1, cor); else cons.quad(b0, a0, a1, b1, cor);
}
/** Garante que o último quadrilátero horizontal do construtor olhe para cima. */
function orientarTopo(cons) {
  const p = cons.p, k = p.length - 18;
  const ux = p[k + 3] - p[k], uz = p[k + 5] - p[k + 2], vx = p[k + 6] - p[k], vz = p[k + 8] - p[k + 2];
  if (uz * vx - ux * vz < 0) { // inverte os dois triângulos
    for (const t of [k, k + 9]) { for (let j = 0; j < 3; j++) { const a = p[t + 3 + j]; p[t + 3 + j] = p[t + 6 + j]; p[t + 6 + j] = a; } }
    const uv = cons.uv, ku = uv.length - 12;
    for (const t of [ku, ku + 6]) { for (let j = 0; j < 2; j++) { const a = uv[t + 2 + j]; uv[t + 2 + j] = uv[t + 4 + j]; uv[t + 4 + j] = a; } }
  }
}
/** Caixa orientada (cor por vértice) acrescentada ao construtor. */
function empurrarCaixa(cons, c, y0, h, l, e, ang, cor) {
  const g = caixaEixo(c[0], y0, c[1], l, h, e, ang); // já sem índice (uvMetros)
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { cons.p.push(p.getX(i), p.getY(i), p.getZ(i)); cons.uv.push(uv.getX(i), uv.getY(i)); cons.c.push(...cor); }
  cons.temCor = true;
}

// --- portões ---------------------------------------------------------------------------------------------------------

/** Folha de portão de ripas entre a e b (linha da F01), altura h, com quadro de perfil. */
function folha(a, b, h, plano, pecas, { espessura = 0.05, montante = false } = {}) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], y0 = Math.max(plano.nivelEm(...a), plano.nivelEm(...b), plano.nivelEm(...c)) + 0.04;
  pecas.add('ripas', caixaEixo(c[0], y0 + 0.05, c[1], L - 0.08, h - 0.1, espessura, ang));
  const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  for (const s of [0.02, L - 0.02, ...(montante ? [L / 2] : [])]) {
    const p = [a[0] + u[0] * s, a[1] + u[1] * s];
    pecas.add('gradilBronze', caixaEixo(p[0], y0, p[1], 0.05, h, espessura + 0.02, ang));
  }
  for (const y of [y0, y0 + h - 0.05]) pecas.add('gradilBronze', caixaEixo(c[0], y, c[1], L, 0.05, espessura + 0.02, ang));
}

// --- pórtico e guarita -----------------------------------------------------------------------------------------------

function porticoEGuarita(plano, pecas, cobertura, sombras) {
  const g = plano.elemento('edif_guarita'), ps = plano.pisos;
  const el = (id) => plano.bruto(id);
  if (!g) return;
  const C = new Construtor();
  const bege = lin(COR.guaritaBege), barra = lin(COR.guaritaBarra), port = lin(COR.portico);
  // eixo da frente da guarita (F01): aresta de 3,00 m voltada para a avenida
  const F = [[46.91, -105.79], [43.99, -106.47]].map((p) => p);
  const poli = limpar(g.poli), y0 = g.nivel(...g.c) - 0.02;
  sombras.contorno(poli, (x, z) => plano.nivelEm(x, z), { largura: 0.35, alfa: 0.38 });
  // volume: barra marrom ~1 m (FOT, estimativa), paredes até 5,00 e faixa 5,00–5,70 (F07)
  const vol = (y1, y2, cor) => pintarGeo(prisma(poli, y1, y2, { topo: false }), cor);
  pecas.add('reboco', vol(y0 - 0.15, y0 + 0.95, barra), vol(y0 + 0.95, y0 + 5.0, bege), vol(y0 + 5.0, y0 + 5.7, bege));
  pecas.add('concreto', prisma(poli, y0 + 5.45, y0 + 5.5, { topo: true })); // laje (vista só do alto)
  pecas.add('pinturaBranca', ...rufo(poli, y0 + 5.7));
  // janela fixa de vidro na frente e janela lateral para a entrada; portas venezianas para dentro (FOT; posições estimadas)
  const fr = eixo(F[1], F[0]);
  pecas.add('vidro', cx(fr.p(1.5, -0.02), y0 + 1.05, 1.5, 1.05, 0.04, fr.ang));
  pecas.add('granito', cx(fr.p(1.5, -0.06), y0 + 0.98, 1.62, 0.06, 0.12, fr.ang));
  const lado = eixo([46.42, -103.69], [46.91, -105.79]);
  pecas.add('vidro', cx(lado.p(1.05, -0.02), y0 + 1.0, 1.1, 1.1, 0.04, lado.ang));
  const tras = eixo([44.89, -101.95], [43.03, -102.39]);
  pecas.add('veneziana', cx(tras.p(0.95, -0.02), y0, 0.8, 2.1, 0.04, tras.ang));
  const tras2 = eixo([46.42, -103.69], [45.35, -103.94]);
  pecas.add('veneziana', cx(tras2.p(0.55, -0.02), y0, 0.8, 2.1, 0.04, tras2.ang));

  // pórtico: linha dos portões (F01) e viga 0,40 à frente dela, rente à frente da guarita
  const sai = el('portao_saida'), ent = el('portao_entrada');
  const gl = eixo(sai.linha[0], ent.linha[1]);
  const off = -0.2; // eixo da viga: 0,20 m para fora da linha dos portões
  const yRef = (s) => plano.nivelEm(...gl.p(s, 0)) - 0.05;
  const sMuroE = gl.s([38.35, -108.09]) , sGuar0 = gl.s([43.99, -106.47]), sGuar1 = gl.s([46.91, -105.79]), sMuroD = gl.s([52.65, -104.34]);
  const pilar = (s0, s1, h) => { const c = gl.p((s0 + s1) / 2, -0.05); empurrarCaixa(C, c, yRef((s0 + s1) / 2) - 0.1, h + 0.1, s1 - s0, 0.7, gl.ang, port); };
  pilar(sMuroE - 0.05, gl.s(sai.linha[0]), 4.0); // pilar esquerdo: até a viga baixa
  pilar(gl.s(ent.linha[1]), sMuroD + 0.05, 5.7); // pilar direito: até a viga alta
  const viga = (s0, s1, yb, yt) => { const c = gl.p((s0 + s1) / 2, off); empurrarCaixa(C, c, yb, yt - yb, s1 - s0, 0.4, gl.ang, port); };
  const yg = y0; // nível da guarita
  viga(gl.s(sai.linha[0]) - 0.01, sGuar0 + 0.02, yg + 3.3, yg + 4.0); // viga baixa (faixa do letreiro, sem texto)
  viga(sGuar1 - 0.02, gl.s(ent.linha[1]) + 0.01, yg + 5.0, yg + 5.7); // viga alta
  pecas.add('reboco', C.geometria());
  pecas.add('pinturaBranca', cx(gl.p((sMuroE + sGuar0) / 2, off), yg + 4.0, sGuar0 - sMuroE + 0.1, 0.03, 0.44, gl.ang));
  pecas.add('pinturaBranca', cx(gl.p((sGuar1 + sMuroD) / 2, off), yg + 5.7, sMuroD - sGuar1 + 0.1, 0.03, 0.44, gl.ang));

  // portões de ripas nos vãos da F01 (fechados)
  folha(sai.linha[0], sai.linha[1], 2.2, plano, pecas);
  const ped = el('portao_pedestres'); folha(ped.linha[0], ped.linha[1], 2.2, plano, pecas, { espessura: 0.04 });
  folha(ent.linha[0], ent.linha[1], 2.2, plano, pecas);

  // cancela automática (FOT 03/01.jpg): caixa laranja junto à guarita, do lado de dentro da entrada; braço baixado
  const ce = eixo(ent.linha[0], ent.linha[1]), base = ce.p(0.35, 0.75), yb = plano.nivelEm(...base);
  pecas.add('plastico', pintarGeo(caixaEixo(base[0], yb, base[1], 0.32, 1.0, 0.3, ce.ang), lin('#e2731b')));
  const braco = [];
  for (let k = 0; k < 10; k++) {
    const s0 = 0.5 + k * 0.42, c = ce.p(s0 + 0.21, 0.75);
    braco.push(pintarGeo(caixaEixo(c[0], yb + 0.88, c[1], 0.42, 0.07, 0.05, ce.ang), lin(k % 2 ? '#f2f2f0' : '#c42b23')));
  }
  pecas.add('plastico', ...braco);

  cobertura.push(
    { zona: 'acessos', id: 'guarita', ids: ['edif_guarita'], nome: 'Guarita (modelo 2A, 1,90 × 4,19 + frente 3,00)', status: 'confirmado', fonte: 'F01 (planta) + F07 (alturas 5,00 + 0,70)', obs: 'cores FOT (bege com barra marrom); janelas e portas: posição estimada pelas fotos' },
    { zona: 'acessos', id: 'portico', nome: 'Pórtico (pilares 0,70, viga baixa 3,30 + 0,70 e viga alta 5,00 + 0,70)', status: 'confirmado', fonte: 'F07 (alturas) + F01 (vão de 14,70 m) + FOT (lado de cada viga)', obs: 'letreiro sem texto; profundidade dos pilares (0,70) e da viga (0,40) pela planta de cobertura F07' },
    { zona: 'acessos', id: 'portoes', ids: ['portao_saida', 'portao_pedestres', 'portao_entrada'], nome: 'Portões de ripas: saída 3,00, pedestres 1,60, entrada 5,20', status: 'confirmado', fonte: 'F01 (vãos) + FOT (ripas oliva)', obs: 'altura 2,20 e tipo de abertura provisórios; modelados fechados' },
    { zona: 'acessos', id: 'cancela', nome: 'Cancela automática na entrada', status: 'provisorio', fonte: 'FOT (03/01.jpg)', obs: 'posição junto à guarita estimada' },
  );
}

/** Caixa orientada com centro em p = [x, z] e base em y. */
const cx = (p, y, l, h, e, ang) => caixaEixo(p[0], y, p[1], l, h, e, ang);

function eixo(a, b) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-u[1], u[0]];
  return { L, u, n, ang: Math.atan2(u[1], u[0]), p: (s, o = 0) => [a[0] + u[0] * s + n[0] * o, a[1] + u[1] * s + n[1] * o], s: (q) => (q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1] };
}

/** Rufo branco (arremate da platibanda) sobre o contorno, 4 cm de altura, 6 cm de aba. */
export function rufo(poli, y) {
  const gs = [];
  const p = limpar(poli);
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.05) continue;
    gs.push(caixaEixo((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, L + 0.06, 0.04, 0.2, Math.atan2(b[1] - a[1], b[0] - a[0])));
  }
  return gs;
}

// --- montagem --------------------------------------------------------------------------------------------------------

export function montarAcessos(dados, relevo, m) {
  const grupo = new THREE.Group(); grupo.name = 'acessos';
  const cobertura = [];
  const plano = planoDoChao(dados, relevo);
  const pecas = new Pecas('acessos');
  const cons = new Map(); const C = (k) => { if (!cons.has(k)) cons.set(k, new Construtor()); return cons.get(k); };
  hastesGeo = []; fios = new Construtor();
  const sombras = new Sombras();
  const centroLote = centroide(dados.lote.poligono);
  const muros = (dados.implantacao?.elementos ?? []).filter((e) => (e.classe === 'muro_divisa' || e.classe === 'muro_frontal') && e.linha);
  for (const e of muros) {
    const altura = e.altura ?? (e.classe === 'muro_frontal' ? dados.muros.frontal.altura : dados.muros.divisa.altura);
    muro(e.linha, { altura, espessura: e.espessura ?? 0.15 }, plano, centroLote, C, sombras);
  }
  for (const [k, c] of cons) pecas.add(k, c.geometria());
  pecas.add('aluminio', ...hastesGeo);
  m.fio ??= Object.assign(m.aluminio.clone(), { side: THREE.DoubleSide, name: 'fio' });
  pecas.add('fio', fios.geometria());
  cobertura.push(
    { zona: 'acessos', id: 'muros', nome: `Muros pelas linhas da F01 (${muros.length} trechos; divisa 1,90 / frontal 2,20; espessura 0,15)`, status: 'confirmado', fonte: 'F01', ids: muros.map((e) => e.id), obs: 'altura divergente das fotos (≈ 13 fiadas ≈ 2,6 m na face interna): mantida a nota da F01' },
    { zona: 'acessos', id: 'muros-acabamento', nome: 'Muros: bege com faixa marrom e pilares marrons por dentro, branco-gelo por fora', status: 'confirmado', fonte: 'FOT', obs: `cores medidas nas fotos (provisórias como tinta); pilares a cada ${PASSO_PILAR} m e faixa de ${FAIXA_MURO} m estimados` },
    { zona: 'acessos', id: 'cerca-eletrica', nome: 'Cerca elétrica (hastes e 6 fios)', status: 'confirmado', fonte: 'FOT', obs: 'espaçamento das hastes estimado (nos pilares)' },
  );
  porticoEGuarita(plano, pecas, cobertura, sombras);
  // portinhola de serviço da central de GLP no muro do chanfro (F01, largura estimada pelas marcas de batente)
  const port = (dados.implantacao?.elementos ?? []).find((e) => e.id === 'portinhola_glp');
  if (port) {
    const [a, b] = port.linha, c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], y = plano.nivelEm(c[0] + 0.3, c[1]);
    pecas.add('ripas', caixaEixo(c[0] - 0.09, y + 0.02, c[1], Math.hypot(b[0] - a[0], b[1] - a[1]), 2.1, 0.04, Math.atan2(b[1] - a[1], b[0] - a[0])));
    cobertura.push({ zona: 'acessos', id: 'portinhola_glp', ids: ['portinhola_glp'], nome: 'Portinhola de serviço da central de GLP', status: 'provisorio', fonte: 'F01', obs: 'largura 1,20 estimada; acabamento de ripas como os portões (sem fonte)' });
  }
  pecas.montar(grupo, m, { semSombra: ['fio', 'vidro'], nomes: { muroBloco: 'muros', reboco: 'guarita-portico', aluminio: 'muros-cerca-hastes', fio: 'muros-cerca-fios' } });
  const ms = sombras.malha(m, 'muros-sombra-contato');
  if (ms) grupo.add(ms);
  return { grupo, cobertura };
}
