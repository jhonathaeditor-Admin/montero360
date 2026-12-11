// Unidades selecionáveis: a MESMA identificação para toque na fachada, busca digitada, ficha e histórico.
// Puro JavaScript (sem three.js): usado pela cena-mestre (âncoras), pelo modo leve (regiões de toque projetadas nas
// vistas pré-renderizadas), pelo 3D interativo (malhas invisíveis de seleção) e pela silhueta da unidade selecionada
// no Jurídico (faces da unidade → contorno externo da união projetada, igual nos dois níveis de qualidade).
//
// Entrada: dados com torres (x, z, rotacao, piso_terreo, tipo), torre_tipos (contorno local, níveis) e unidades
// (bloco, pavimento, final, face, ponta, z_local, y). Ver scripts/cena360/fontes/torres.py.

import { fileirasDaCobertura } from './coberturas.mjs';

export const COTA_REF = 580;

/** Altura (Y da cena) do 0,00 local da torre: piso do térreo − 0,10 (cortes F04/F06). */
export const baseDaTorre = (t) => t.piso_terreo - COTA_REF - 0.10;

/** Local (x, y, z) da torre → mundo. Rotação 0 ou 180° em torno do eixo vertical (nenhuma torre é espelhada). */
export function paraMundo(t, [x, y, z]) {
  const r = ((t.rotacao ?? 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [t.x + c * x + s * z, baseDaTorre(t) + y, t.z - s * x + c * z].map((v) => Math.round(v * 1000) / 1000);
}
export function normalParaMundo(t, [x, y, z]) {
  const r = ((t.rotacao ?? 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [c * x + s * z, y, -s * x + c * z].map((v) => Math.round(v * 1e4) / 1e4);
}

/** Arestas do contorno com comprimento, direção e normal para fora (direção × vertical). */
export function arestas(contorno) {
  return contorno.map((a, i) => {
    const b = contorno[(i + 1) % contorno.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    return { i, a, b, L, d: [dx / L, dz / L], n: [-dz / L, dx / L] };
  });
}

const sobrepor = (a0, a1, b0, b1) => [Math.max(Math.min(a0, a1), Math.min(b0, b1)), Math.min(Math.max(a0, a1), Math.max(b0, b1))];

/**
 * Regiões de seleção de uma unidade, em coordenadas locais da torre: um retângulo por trecho de fachada que a unidade
 * ocupa (faces longas do seu lado e, nas pontas, a empena), recuado 15 cm dos pisos.
 */
export function regioesLocais(tipo, u) {
  const lado = u.face === 'frente' ? 1 : -1; // FACHADA 01 (finais pares) em x > 0; fundos (ímpares) em x < 0
  const [y0, y1] = [u.y[0] + 0.15, u.y[1] - 0.15];
  const out = [];
  for (const e of arestas(tipo.contorno)) {
    const longa = Math.abs(e.n[0]) > 0.7, ponta = Math.abs(e.n[1]) > 0.7;
    let p0, p1;
    if (longa) {
      if (Math.sign(e.n[0]) !== lado || Math.sign(e.a[0]) !== lado) continue;
      const [z0, z1] = sobrepor(e.a[1], e.b[1], u.z_local[0], u.z_local[1]);
      if (z1 - z0 < 0.3) continue;
      p0 = [e.a[0], z0]; p1 = [e.a[0], z1];
    } else if (ponta && u.ponta) {
      const zm = e.a[1];
      if (zm < u.z_local[0] - 0.01 || zm > u.z_local[1] + 0.01) continue;
      if (Math.sign(e.n[1]) !== Math.sign(zm)) continue; // só as faces voltadas para fora na ponta da unidade
      const [x0, x1] = sobrepor(e.a[0], e.b[0], lado > 0 ? 0 : -99, lado > 0 ? 99 : 0);
      if (x1 - x0 < 0.3) continue;
      p0 = [x0, zm]; p1 = [x1, zm];
    } else continue;
    // ordena ao longo da direção da aresta para manter a orientação (normal para fora)
    const proj = (p) => (p[0] - e.a[0]) * e.d[0] + (p[1] - e.a[1]) * e.d[1];
    if (proj(p0) > proj(p1)) [p0, p1] = [p1, p0];
    out.push({ aresta: e.i, normal: [e.n[0], 0, e.n[1]], longa,
      quad: [[p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]]] });
  }
  return out;
}

/**
 * Faces da SILHUETA de uma unidade, em coordenadas locais: todo trecho do contorno cuja parede é dela. Uma aresta
 * pertence à unidade quando o seu lado sólido (oposto à normal) cai dentro do intervalo z_local da unidade e do lado
 * dela (frente x > 0, fundos x < 0). Assim entram, além das faces longas das regiões de seleção, as faces de retorno
 * dos recuos reais (arestas transversais — os degraus da fachada e as paredes do recuo central), as empenas das pontas
 * e as paredes do recuo das pontas; as do núcleo (recuo central, saliência da escada) não são de unidade nenhuma.
 * Cada trecho de parede pertence a uma só unidade por pavimento (as vizinhas não se sobrepõem). Recuadas 15 cm dos
 * pisos, como as regiões de seleção. `tipo`: 'fachada' (aresta longa voltada para o lado da unidade) ou 'retorno'
 * (transversal, ou aresta longa voltada para o OUTRO lado: as paredes laterais do recuo das pontas, em x = ±2,515, são
 * da unidade do lado do sólido, mas olham para a fachada oposta — escondidas pelo próprio bloco, nunca fachada).
 */
export function facesLocais(tipo, u) {
  const lado = u.face === 'frente' ? 1 : -1, [za, zb] = u.z_local;
  const [y0, y1] = [u.y[0] + 0.15, u.y[1] - 0.15];
  const SOLIDO = 0.01, TOL = 1e-6;
  const out = [];
  for (const e of arestas(tipo.contorno)) {
    const longa = Math.abs(e.n[0]) > 0.7, transversal = Math.abs(e.n[1]) > 0.7;
    let p0, p1, retorno = transversal;
    if (longa) {
      if (Math.sign(e.a[0] - e.n[0] * SOLIDO) !== lado) continue; // a parede é do outro lado do bloco
      retorno = Math.sign(e.n[0]) !== lado; // voltada para a fachada oposta (parede do recuo da ponta)
      const [z0, z1] = sobrepor(e.a[1], e.b[1], za, zb);
      if (z1 - z0 < 0.3) continue;
      p0 = [e.a[0], z0]; p1 = [e.a[0], z1];
    } else if (transversal) {
      const zs = e.a[1] - e.n[1] * SOLIDO; // o sólido atrás da parede é da unidade?
      if (zs < za - TOL || zs > zb + TOL) continue;
      const [x0, x1] = sobrepor(e.a[0], e.b[0], lado > 0 ? 0 : -99, lado > 0 ? 99 : 0);
      if (x1 - x0 < 0.05) continue;
      p0 = [x0, e.a[1]]; p1 = [x1, e.a[1]];
    } else continue;
    const proj = (p) => (p[0] - e.a[0]) * e.d[0] + (p[1] - e.a[1]) * e.d[1];
    if (proj(p0) > proj(p1)) [p0, p1] = [p1, p0];
    out.push({ aresta: e.i, normal: [e.n[0], 0, e.n[1]], tipo: retorno ? 'retorno' : 'fachada',
      quad: [[p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]]] });
  }
  return out;
}

/** Regiões no mundo + âncora (centro da maior região da face longa) e normal, para todas as unidades. */
export function regioesDasUnidades(dados) {
  const torres = Object.fromEntries(dados.torres.map((t) => [t.bloco, t]));
  return dados.unidades.map((u) => {
    const t = torres[u.bloco], tipo = dados.torre_tipos[t.tipo];
    const regs = regioesLocais(tipo, u);
    const area = (r) => Math.hypot(r.quad[1][0] - r.quad[0][0], r.quad[1][2] - r.quad[0][2]) * (r.quad[2][1] - r.quad[0][1]);
    const principal = regs.filter((r) => r.longa).sort((a, b) => area(b) - area(a))[0] ?? regs[0];
    const c = principal.quad.reduce((s, p) => s.map((v, k) => v + p[k] / 4), [0, 0, 0]);
    return {
      id: u.id, bloco: u.bloco, apto: u.apto, pavimento: u.pavimento, final: u.final, face: u.face,
      quads: regs.map((r) => r.quad.map((p) => paraMundo(t, p))),
      // silhueta: faces da unidade (inclui os retornos dos recuos), com a normal no mundo
      faces: facesLocais(tipo, u).map((f) => ({ quad: f.quad.map((p) => paraMundo(t, p)), normal: normalParaMundo(t, f.normal), tipo: f.tipo, aresta: f.aresta })),
      centro: paraMundo(t, c), normal: normalParaMundo(t, principal.normal),
    };
  });
}

/** A face está voltada para a câmera (posição `cam` no mundo)? */
export function voltadaPara(face, cam) {
  const q = face.quad, c = [0, 1, 2].map((k) => (q[0][k] + q[1][k] + q[2][k] + q[3][k]) / 4);
  return (cam[0] - c[0]) * face.normal[0] + (cam[1] - c[1]) * face.normal[1] + (cam[2] - c[2]) * face.normal[2] > 1e-6;
}
/**
 * Faces da unidade à vista de `cam`: as voltadas para a câmera, desde que a fachada da unidade esteja à vista (vista
 * do outro lado do bloco, um retorno pode estar "de frente" para a câmera e escondido pelo próprio bloco). Faces com a
 * normal oposta à da unidade (paredes do recuo das pontas que olham para a outra fachada) ficam de fora, como no 3D.
 * Só a orientação: o que fica na frente (o próprio bloco, outros blocos, as coberturas das vagas) é recortado por
 * recortarFaces, que também aponta os pilares das coberturas na frente da unidade (a máscara da seleção).
 */
export function facesVisiveis(u, cam) {
  const n = u.normal;
  const faces = (u.faces ?? []).filter((f) => voltadaPara(f, cam) && (!n || f.normal[0] * n[0] + f.normal[2] * n[2] > -0.5));
  return faces.some((f) => f.tipo === 'fachada') ? faces : [];
}

// ---------------------------------------------------------------------------------------------------------------
// OCLUSÃO: o que fica entre a câmera e a unidade. Prismas verticais (planta + faixa de altura, no mundo): o volume de
// cada bloco (contorno da torre, do térreo à platibanda) e as coberturas das vagas (o mesmo plano de
// modelo/garagens.mjs, em trechos curtos) RECORTAM a parte à vista da unidade. Os pilares das coberturas (finos, 10 cm)
// NÃO recortam: a silhueta continua uma peça só, e os pilares que ficam na frente dela saem à parte (PontosDePilar),
// para mascarar a camada de seleção por cima deles. Igual no modo leve (pose do quadro) e no 3D em alta (câmera atual).

/** Relevo do terreno: a mesma interpolação de modelo/geo.mjs (criarRelevo), sem three.js. */
export function relevoDe(niveis, referencia = COTA_REF) {
  const pts = (niveis ?? []).map((n) => [n.x, n.z, n.cota - referencia]);
  return (x, z) => {
    let s = 0, w = 0;
    for (const [px, pz, h] of pts) { const d2 = (x - px) ** 2 + (z - pz) ** 2 + 36, p = 1 / (d2 * d2); s += p * h; w += p; }
    return w ? s / w : 0;
  };
}
const dentroPol = ([x, z], pol) => {
  let d = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const [xi, zi] = pol[i], [xj, zj] = pol[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) d = !d;
  }
  return d;
};
const retangulo = (x, z, lx, lz) => [[x - lx / 2, z - lz / 2], [x + lx / 2, z - lz / 2], [x + lx / 2, z + lz / 2], [x - lx / 2, z + lz / 2]];
const caixaPlanta = (pol) => {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of pol) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return { x0, x1, z0, z1 };
};
/** Lado de fundo da fileira (onde ficam os pilares): a mesma regra de modelo/garagens.mjs (ladoDoFundo). */
function fundoDaFileira(f, obstaculos, lote) {
  const ao = f.orient === 'x';
  const amostras = (lado) => {
    let n = 0;
    for (let i = 0; i <= 6; i++) {
      const s = i / 6;
      const p = ao ? [lado < 0 ? f.x0 - 0.9 : f.x1 + 0.9, f.z0 + (f.z1 - f.z0) * s] : [f.x0 + (f.x1 - f.x0) * s, lado < 0 ? f.z0 - 0.9 : f.z1 + 0.9];
      if (!dentroPol(p, lote) || obstaculos.some((o) => dentroPol(p, o))) n++;
    }
    return n;
  };
  const a = amostras(-1), b = amostras(1);
  if (a !== b) return a > b ? -1 : 1;
  const meio = ao ? (f.x0 + f.x1) / 2 : (f.z0 + f.z1) / 2;
  return ao ? (meio < 44 ? -1 : 1) : (meio < -60 ? -1 : 1);
}

const TERCAS = 0.02, TELHA = 0.1; // m: a face de baixo das terças e o topo da telha, em relação ao plano da cobertura
/** Plano y = a·x + b·z + c pelos três primeiros cantos (planta `pol`, alturas `ys`): o plano da cobertura num trecho. */
function planoPor(pol, ys) {
  const [[x0, z0], [x1, z1], [x2, z2]] = pol, det = (x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0);
  const a = ((ys[1] - ys[0]) * (z2 - z0) - (ys[2] - ys[0]) * (z1 - z0)) / det, b = ((x1 - x0) * (ys[2] - ys[0]) - (x2 - x0) * (ys[1] - ys[0])) / det;
  return [a, b, ys[0] - a * x0 - b * z0];
}

/**
 * Oclusores da cena: [{ tipo: 'torre' | 'cobertura' | 'pilar' | 'muro', bloco?, id?, pol: [[x, z], …] (mundo), y0, y1,
 * caixa }].
 * Torre: o contorno da torre (o mesmo das faces das unidades) do térreo até a platibanda. Cobertura das vagas: o plano
 * de cada fileira (altura livre nos pilares, caimento de 5 % para a pista, beiral) em trechos de até 2,5 m × meia
 * profundidade, da face de baixo das terças ao topo da telha (a faixa y0–y1 do trecho inteiro; `plano`: o plano da
 * cobertura no trecho, para a conta exata de onde ela esconde um pilar). Pilares da cobertura: prismas finos
 * (10 × 10 cm) nas MESMAS posições de modelo/garagens.mjs (um a cada módulo, a 0,15 m do fundo da fileira, do piso ao topo da viga;
 * o pilar compartilhado por duas fileiras entra uma vez só) — com a câmera baixa, eles ficam na frente da unidade
 * (recortarFaces não recorta por eles: aponta os que ficam na frente, para a máscara da seleção). Muros (divisa e
 * frontal, pelas linhas da F01): prismas de 15 cm do chão ao topo, que só contam para saber se um pilar fica à vista
 * (atrás do muro, ele não mascara nada); a unidade não é recortada por eles.
 */
export function oclusoresDaCena(dados) {
  const lista = [], pilares = new Map();
  for (const t of dados.torres ?? []) {
    const tipo = dados.torre_tipos?.[t.tipo];
    if (!tipo) continue;
    const pol = tipo.contorno.map(([x, z]) => { const p = paraMundo(t, [x, 0, z]); return [p[0], p[2]]; });
    const y0 = baseDaTorre(t), y1 = y0 + (tipo.niveis?.topo_platibanda ?? 22.9);
    lista.push({ tipo: 'torre', bloco: t.bloco, id: t.id, pol, y0, y1, caixa: caixaPlanta(pol) });
  }
  const relevo = relevoDe(dados.niveis, dados.sistema?.cota_referencia ?? COTA_REF);
  const par = dados.cobertura_vagas?.existe ? dados.cobertura_vagas.parametros : null;
  if (par && dados.fileiras?.length) {
    const lote = dados.lote?.poligono ?? [];
    const { fileiras } = fileirasDaCobertura(dados); // com as coberturas contínuas do ensaio de drone (ver coberturas.mjs)
    const obst = [...(dados.torres ?? []).map((t) => retangulo(t.x, t.z, t.lx, t.lz)), ...(dados.areas ?? []).filter((a) => a.tipo !== 'lazer').map((a) => retangulo(a.x, a.z, a.lx, a.lz)),
      ...fileiras.map((f) => [[f.x0, f.z0], [f.x1, f.z0], [f.x1, f.z1], [f.x0, f.z1]])];
    const H = par.altura_livre, beiral = par.beiral;
    for (const f of fileiras) {
      const ao = f.orient === 'x';
      const fundo = fundoDaFileira(f, obst.filter((o) => !(o[0][0] === f.x0 && o[0][1] === f.z0)), lote);
      const s0 = ao ? f.z0 : f.x0, s1 = ao ? f.z1 : f.x1, comp = s1 - s0;
      const linhaFundo = ao ? (fundo < 0 ? f.x0 : f.x1) : (fundo < 0 ? f.z0 : f.z1);
      const prof = ao ? f.x1 - f.x0 : f.z1 - f.z0, sentido = -fundo;
      const P = (s, d) => (ao ? [linhaFundo + sentido * d, s] : [s, linhaFundo + sentido * d]);
      const altFundo = H + 0.25, altFrente = H + 0.25 - (prof + beiral) * 0.05;
      const hA = relevo(...P(s0, 0.15)), hB = relevo(...P(s1, 0.15));
      const plano = (s, d) => hA + (hB - hA) * ((s - s0) / comp) + altFundo - (altFundo - altFrente) * (d / prof);
      const sa = s0 - 0.2, sb = s1 + 0.2, n = Math.max(1, Math.ceil((sb - sa) / 2.5));
      const da = -0.05, db = prof + beiral, dm = (da + db) / 2;
      for (let i = 0; i < n; i++) {
        const u0 = sa + ((sb - sa) * i) / n, u1 = sa + ((sb - sa) * (i + 1)) / n;
        for (const [d0, d1] of [[da, dm], [dm, db]]) {
          const pol = [P(u0, d0), P(u1, d0), P(u1, d1), P(u0, d1)];
          const ys = [plano(u0, d0), plano(u1, d0), plano(u1, d1), plano(u0, d1)];
          lista.push({ tipo: 'cobertura', id: f.id, pol, y0: Math.min(...ys) - TERCAS, y1: Math.max(...ys) + TELHA, plano: planoPor(pol, ys), caixa: caixaPlanta(pol) });
        }
      }
      // pilares (a mesma conta de montarGaragens): s nas divisões do módulo, a 6 cm das pontas da fileira
      const nP = Math.max(1, Math.round(comp / par.modulo_pilares)), passoP = comp / nP;
      for (let i = 0; i <= nP; i++) {
        const s = s0 + Math.min(comp - 0.06, Math.max(0.06, i * passoP));
        const [px, pz] = P(s, 0.15), chave = `${px.toFixed(1)},${pz.toFixed(1)}`;
        if (pilares.has(chave)) continue;
        const pol = retangulo(px, pz, 0.1, 0.1);
        pilares.set(chave, { tipo: 'pilar', id: `${f.id}-V${String(i + 1).padStart(2, '0')}`, pol, y0: relevo(px, pz) - 0.1, y1: plano(s, 0), caixa: caixaPlanta(pol) });
      }
    }
  }
  // muros (as linhas da F01, como em modelo/acessos.mjs): prismas de 15 cm em trechos de até 3 m, do chão ao topo. O
  // topo sai do chão por dentro do lote (grama ou passeio: 12 a 15 cm acima do relevo das vias, modelo/chao.mjs DESNIVEL)
  for (const e of (dados.implantacao?.elementos ?? []).filter((x) => (x.classe === 'muro_divisa' || x.classe === 'muro_frontal') && x.linha)) {
    const altura = e.altura ?? (e.classe === 'muro_frontal' ? dados.muros?.frontal?.altura : dados.muros?.divisa?.altura) ?? 2, m = (e.espessura ?? 0.15) / 2;
    for (let i = 0; i + 1 < e.linha.length; i++) {
      const [a, b] = [e.linha[i], e.linha[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.05) continue;
      const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = Math.max(1, Math.ceil(L / 3));
      const P = (s, o) => [a[0] + u[0] * s - u[1] * o, a[1] + u[1] * s + u[0] * o];
      for (let k = 0; k < n; k++) {
        const s0 = (L * k) / n, s1 = (L * (k + 1)) / n, pol = [P(s0, -m), P(s1, -m), P(s1, m), P(s0, m)];
        const ys = pol.map((q) => relevo(...q));
        lista.push({ tipo: 'muro', id: e.id, pol, y0: Math.min(...ys) - 0.1, y1: Math.max(...ys) + 0.12 + altura, caixa: caixaPlanta(pol) });
      }
    }
  }
  return [...lista, ...pilares.values()];
}

const cruzamSegmentos = (a, b, c, d) => {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
};
/** O triângulo (planta) e o polígono se tocam? (vértice de um dentro do outro ou arestas que se cruzam) */
function cruzaTriangulo(tri, pol) {
  if (pol.some((p) => dentroPol(p, tri)) || tri.some((p) => dentroPol(p, pol))) return true;
  for (let i = 0; i < 3; i++) for (let k = 0, j = pol.length - 1; k < pol.length; j = k++) if (cruzamSegmentos(tri[i], tri[(i + 1) % 3], pol[j], pol[k])) return true;
  return false;
}

/** Trechos [τa, τb] (0..1) do segmento a → b dentro do polígono (planta). */
function trechosDentro(a, b, pol) {
  const dx = b[0] - a[0], dz = b[1] - a[1], ts = [0, 1];
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const p = pol[j], q = pol[i], ex = q[0] - p[0], ez = q[1] - p[1];
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((p[0] - a[0]) * ez - (p[1] - a[1]) * ex) / den, s = ((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / den;
    if (t > 0 && t < 1 && s >= 0 && s <= 1) ts.push(t);
  }
  ts.sort((m, n) => m - n);
  const out = [];
  for (let k = 0; k + 1 < ts.length; k++) {
    const t0 = ts[k], t1 = ts[k + 1];
    if (t1 - t0 < 1e-9) continue;
    const tm = (t0 + t1) / 2;
    if (!dentroPol([a[0] + dx * tm, a[1] + dz * tm], pol)) continue;
    if (out.length && Math.abs(out[out.length - 1][1] - t0) < 1e-9) out[out.length - 1][1] = t1; else out.push([t0, t1]);
  }
  return out;
}
/**
 * Faixas de altura escondidas no prumo Q (planta) vistas da câmera (C em planta, altura hc), por prisma: o raio
 * câmera → (Q, v) atravessa o prisma para v em [vmin, vmax]. Para cada trecho [ta, tb] (distância em planta) do
 * segmento C → Q dentro do prisma: v = hc + (y − hc)·D/t, monótono em t, então os extremos saem das pontas do trecho.
 */
function escondidoNoPrumo(C, hc, Q, oclusores, exato = false) {
  const D = Math.hypot(Q[0] - C[0], Q[1] - C[1]), out = [];
  if (D < 1e-6) return out;
  for (const o of oclusores) {
    for (const [τa, τb] of trechosDentro(C, Q, o.pol)) {
      if (τa <= 1e-9) continue; // a câmera dentro do prisma: ignora
      const ta = τa * D, tb = Math.min(τb * D, D - 0.01);
      if (tb <= ta) continue;
      const g = (t, y) => hc + ((y - hc) * D) / t;
      if (exato && o.plano) {
        // a cobertura pelo plano dela (e não pela faixa do trecho inteiro): a altura muda ao longo do raio, linear em t,
        // e v continua monótono em t — os extremos saem das pontas do trecho
        const y = (t) => o.plano[0] * (C[0] + ((Q[0] - C[0]) * t) / D) + o.plano[1] * (C[1] + ((Q[1] - C[1]) * t) / D) + o.plano[2];
        const ya = y(ta), yb = y(tb);
        out.push({ v0: Math.min(g(ta, ya - TERCAS), g(tb, yb - TERCAS)), v1: Math.max(g(ta, ya + TELHA), g(tb, yb + TELHA)), tipo: o.tipo });
      } else out.push({ v0: Math.min(g(ta, o.y0), g(tb, o.y0)), v1: Math.max(g(ta, o.y1), g(tb, o.y1)), tipo: o.tipo });
    }
  }
  return out;
}
/** [y0, y1] menos a união das faixas escondidas (lista de [a, b] em ordem). */
function faixasVisiveis(y0, y1, escondidas) {
  const fx = escondidas.map((e) => [Math.max(y0, e.v0), Math.min(y1, e.v1)]).filter(([a, b]) => b - a > 1e-6).sort((m, n) => m[0] - n[0]);
  const out = [];
  let y = y0;
  for (const [a, b] of fx) { if (a > y + 1e-6) out.push([y, a]); y = Math.max(y, b); }
  if (y1 > y + 1e-6) out.push([y, y1]);
  return out;
}
const AFASTAR = 0.03; // m: o prumo sai 3 cm para fora da parede (a própria parede não esconde a si mesma)

/**
 * Pontos de um pilar da cobertura das vagas que fica NA FRENTE da unidade (recortarFaces): os 8 vértices do trecho à
 * vista do prisma (as 4 quinas na base e no topo do trecho), no mundo. Não é um polígono: projetados, a envoltória
 * convexa deles é o pilar na tela — a máscara da camada de seleção. É um Array com marca (`pilar`), e a marca
 * sobrevive a `map` (a espécie do Array é a própria classe): os pontos continuam reconhecíveis depois de projetados
 * por quem só projeta as peças de recortarFaces, uma a uma (o 3D em alta: visor3d.js, projetarFaces).
 */
class PontosDePilar extends Array {
  get pilar() { return true; }
}
/**
 * Separa, numa lista de peças de recortarFaces (no mundo ou já projetadas na tela), as peças da unidade dos pilares
 * na frente dela: { pecas, pilares }.
 */
export function separarPilares(lista) {
  const pecas = [], pilares = [];
  for (const p of lista ?? []) (p?.pilar === true ? pilares : pecas).push(p);
  return { pecas, pilares };
}
/**
 * Trechos à vista, de C (planta) na altura hc, de um pilar: o eixo dele menos o que os blocos, as coberturas e os
 * muros escondem (visto de cima, o próprio telhado esconde o pilar inteiro; da rua, o muro esconde a parte de baixo).
 * As coberturas entram pelo plano de cada trecho: o pilar fica à vista até a face de baixo do telhado que ele sustenta
 * (a faixa do trecho inteiro, que serve ao recorte da unidade, desce até o lado baixo do caimento e cortaria o topo do
 * pilar). Um PontosDePilar por trecho.
 */
function trechosDoPilar(o, C, hc, oclusores) {
  const Q = [(o.caixa.x0 + o.caixa.x1) / 2, (o.caixa.z0 + o.caixa.z1) / 2];
  const naFrente = oclusores.filter((p) => p.tipo !== 'pilar' && segmentoNaCaixa(C, Q, p.caixa));
  return faixasVisiveis(o.y0, o.y1, escondidoNoPrumo(C, hc, Q, naFrente, true)).filter(([a, b]) => b - a > 0.02)
    .map(([a, b]) => PontosDePilar.from([...o.pol.map(([x, z]) => [x, a, z]), ...o.pol.map(([x, z]) => [x, b, z])]));
}
/** O segmento a → b (planta) passa pela caixa { x0, x1, z0, z1 }? (recorte de Liang–Barsky) */
function segmentoNaCaixa(a, b, c) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  let t0 = 0, t1 = 1;
  const lado = (p, q) => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  return lado(-dx, a[0] - c.x0) && lado(dx, c.x1 - a[0]) && lado(-dz, a[1] - c.z0) && lado(dz, c.z1 - a[1]);
}

/**
 * Recorta as faces (paredes verticais: quad [base a, base b, topo b, topo a], mundo) pelo que fica na frente delas
 * vistas de `cam` (mundo): `oclusores` de oclusoresDaCena (os já escondidos pela tomada ficam de fora antes). Para cada
 * prumo da face, o trecho escondido é exato; entre prumos críticos (as projeções, a partir da câmera, dos vértices dos
 * prismas sobre a linha da face) a borda do trecho visível é reta, então os pedaços também saem exatos.
 * Recortam os blocos e as coberturas das vagas; os pilares das coberturas não (a parte à vista continua uma peça só),
 * nem os muros: os pilares que ficam na frente da unidade — entre a câmera e a face, na altura dos raios até ela, e à
 * vista (não escondidos pelo próprio telhado nem por um muro) — vêm no FIM de `pecas`, um PontosDePilar por trecho à
 * vista (separarPilares os separa).
 * Devolve { pecas: [[[x, y, z], …], …] (mundo), area: { total, visivel, escondida: { torre, cobertura } } } (m²).
 */
const PILAR_BORDA = 0.6;
export function recortarFaces(faces, cam, oclusores) {
  const C = [cam[0], cam[2]], hc = cam[1];
  const pecas = [], area = { total: 0, visivel: 0, escondida: { torre: 0, cobertura: 0 } };
  const pilares = new Map(); // pilares na frente da unidade (um só, mesmo na frente de mais de uma face)
  for (const f of faces ?? []) {
    const q = f.quad, A = [q[0][0], q[0][2]], B = [q[1][0], q[1][2]], y0 = q[0][1], y1 = q[3][1];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]), alt = y1 - y0;
    if (L < 1e-6 || alt <= 0) continue;
    area.total += L * alt;
    const nx = f.normal[0], nz = f.normal[2];
    const Ao = [A[0] + nx * AFASTAR, A[1] + nz * AFASTAR], Bo = [B[0] + nx * AFASTAR, B[1] + nz * AFASTAR];
    // só os prismas que cruzam o triângulo câmera–face (em planta) na altura dos raios até a face
    const tri = [C, Ao, Bo];
    // para os pilares, o triângulo vai PILAR_BORDA m além de cada ponta da face: o brilho e a beirada de fora do filete
    // passam alguns px da silhueta, e um pilar logo ao lado dela (na frente) também precisa ficar fora da seleção
    const ex = (Bo[0] - Ao[0]) / L, ez = (Bo[1] - Ao[1]) / L;
    const triP = [C, [Ao[0] - ex * PILAR_BORDA, Ao[1] - ez * PILAR_BORDA], [Bo[0] + ex * PILAR_BORDA, Bo[1] + ez * PILAR_BORDA]];
    const cx0 = Math.min(C[0], triP[1][0], triP[2][0]), cx1 = Math.max(C[0], triP[1][0], triP[2][0]), cz0 = Math.min(C[1], triP[1][1], triP[2][1]), cz1 = Math.max(C[1], triP[1][1], triP[2][1]);
    const dA = Math.hypot(Ao[0] - C[0], Ao[1] - C[1]), dB = Math.hypot(Bo[0] - C[0], Bo[1] - C[1]);
    const Dmin = Math.min(dA, dB) * 0.98, Dmax = Math.max(dA, dB);
    const perto = (oclusores ?? []).filter((o) => {
      if (o.caixa.x1 < cx0 || o.caixa.x0 > cx1 || o.caixa.z1 < cz0 || o.caixa.z0 > cz1) return false;
      if (o.tipo === 'muro' || !cruzaTriangulo(o.tipo === 'pilar' ? triP : tri, o.pol)) return false; // os muros não recortam a unidade
      // altura dos raios na distância do prisma: hc + (y − hc)·t/D, extremos nas combinações dos extremos
      let tmin = Infinity, tmax = 0;
      for (const V of o.pol) { const t = Math.hypot(V[0] - C[0], V[1] - C[1]); tmin = Math.min(tmin, t); tmax = Math.max(tmax, t); }
      if (tri.some((p) => dentroPol(p, o.pol))) tmin = 0;
      let h0 = Infinity, h1 = -Infinity;
      for (const r of [tmin / Dmax, Math.min(1, tmax / Dmin)]) for (const y of [y0, y1]) { const h = hc + (y - hc) * r; h0 = Math.min(h0, h); h1 = Math.max(h1, h); }
      if (!(o.y1 >= h0 && o.y0 <= h1)) return false;
      if (o.tipo === 'pilar') { pilares.set(o.id ?? o, o); return false; } // na frente da face: máscara, não recorte
      return true;
    });
    const ponto = (s, y) => [A[0] + (B[0] - A[0]) * s, y, A[1] + (B[1] - A[1]) * s];
    if (!perto.length) { pecas.push([ponto(0, y0), ponto(1, y0), ponto(1, y1), ponto(0, y1)]); area.visivel += L * alt; continue; }
    // prumos: uma grade leve + as projeções dos vértices dos prismas (e um vizinho de cada lado: bordas verticais)
    const ss = new Set();
    for (let i = 0; i <= 8; i++) ss.add(i / 8);
    const ux = Bo[0] - Ao[0], uz = Bo[1] - Ao[1];
    for (const o of perto) for (const V of o.pol) {
      const vx = V[0] - C[0], vz = V[1] - C[1], den = vx * uz - vz * ux;
      if (Math.abs(den) < 1e-12) continue;
      const s = ((Ao[0] - C[0]) * vz - (Ao[1] - C[1]) * vx) / den, lam = ((Ao[0] - C[0]) * uz - (Ao[1] - C[1]) * ux) / den;
      if (lam <= 0 || s <= 0 || s >= 1) continue;
      for (const d of [-1e-4, 0, 1e-4]) if (s + d > 0 && s + d < 1) ss.add(s + d);
    }
    const prumos = [...ss].sort((a, b) => a - b);
    const noPrumo = (s) => {
      const Q = [Ao[0] + ux * s, Ao[1] + uz * s];
      const esc = escondidoNoPrumo(C, hc, Q, perto);
      const vis = faixasVisiveis(y0, y1, esc);
      const porTipo = { torre: 0, cobertura: 0 };
      for (const e of esc) porTipo[e.tipo] = (porTipo[e.tipo] ?? 0) + Math.max(0, Math.min(y1, e.v1) - Math.max(y0, e.v0));
      return { s, vis, porTipo };
    };
    const cols = prumos.map(noPrumo);
    const comp = (v) => v.reduce((m, [a, b]) => m + b - a, 0);
    let corrida = null; // pedaços de uma faixa só em prumos seguidos: um polígono (borda de baixo → borda de cima)
    const fecharCorrida = () => {
      if (corrida && corrida.length >= 2) pecas.push([...corrida.map((c) => ponto(c.s, c.a)), ...[...corrida].reverse().map((c) => ponto(c.s, c.b))]);
      corrida = null;
    };
    for (let k = 0; k + 1 < cols.length; k++) {
      const a = cols[k], b = cols[k + 1], ds = (b.s - a.s) * L;
      area.visivel += ((comp(a.vis) + comp(b.vis)) / 2) * ds;
      for (const t of ['torre', 'cobertura']) area.escondida[t] += ((a.porTipo[t] + b.porTipo[t]) / 2) * ds;
      if (a.vis.length === 1 && b.vis.length === 1) {
        if (!corrida) corrida = [{ s: a.s, a: a.vis[0][0], b: a.vis[0][1] }];
        corrida.push({ s: b.s, a: b.vis[0][0], b: b.vis[0][1] });
        continue;
      }
      fecharCorrida();
      if (a.vis.length === b.vis.length) {
        for (let i = 0; i < a.vis.length; i++) pecas.push([ponto(a.s, a.vis[i][0]), ponto(b.s, b.vis[i][0]), ponto(b.s, b.vis[i][1]), ponto(a.s, a.vis[i][1])]);
      } else {
        // a topologia muda entre os prumos (borda vertical de um oclusor): retângulos pelo prumo do meio
        const m = noPrumo((a.s + b.s) / 2);
        for (const [va, vb] of m.vis) pecas.push([ponto(a.s, va), ponto(b.s, va), ponto(b.s, vb), ponto(a.s, vb)]);
      }
    }
    fecharCorrida();
  }
  for (const o of pilares.values()) pecas.push(...trechosDoPilar(o, C, hc, oclusores ?? []));
  return { pecas, area };
}

/**
 * O ponto `p` (mundo), na parede de normal `normal`, está à vista de `cam`? (mesmo teste de recortarFaces: blocos e
 * coberturas escondem; os pilares das coberturas e os muros não — tocar um pilar fino na frente da unidade ainda a
 * escolhe, como a região tocável do modo leve)
 */
export function pontoVisivel(p, normal, cam, oclusores) {
  const Q = [p[0] + normal[0] * AFASTAR, p[2] + normal[2] * AFASTAR];
  const esc = escondidoNoPrumo([cam[0], cam[2]], cam[1], Q, (oclusores ?? []).filter((o) => o.tipo !== 'pilar' && o.tipo !== 'muro'));
  return !esc.some((e) => p[1] >= e.v0 && p[1] <= e.v1);
}

// ---------------------------------------------------------------------------------------------------------------
// SILHUETA NA TELA: contorno externo da união das faces projetadas, sem as linhas internas entre trechos contíguos.
// A união é rasterizada numa grade fina (sem canvas: roda igual no navegador e nos testes), o contorno sai por
// marching squares e é simplificado por Douglas–Peucker.

/** Preenche na grade (amostras em ox + i·p, oy + j·p) os pontos dentro do polígono (varredura por linhas). */
function preencher(g, nx, ny, pol, ox, oy, p) {
  let ymin = Infinity, ymax = -Infinity;
  for (const q of pol) { ymin = Math.min(ymin, q[1]); ymax = Math.max(ymax, q[1]); }
  const j0 = Math.max(0, Math.ceil((ymin - oy) / p)), j1 = Math.min(ny - 1, Math.floor((ymax - oy) / p));
  const xs = [];
  for (let j = j0; j <= j1; j++) {
    const y = oy + j * p;
    xs.length = 0;
    for (let k = 0; k < pol.length; k++) {
      const a = pol[k], b = pol[(k + 1) % pol.length];
      if ((a[1] <= y) !== (b[1] <= y)) xs.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
    }
    xs.sort((m, n) => m - n);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] - ox) / p)), i1 = Math.min(nx - 1, Math.floor((xs[k + 1] - ox) / p));
      g.fill(1, j * nx + i0, j * nx + i1 + 1);
    }
  }
}

/** Fechamento morfológico 3×3 (dilata e erode): costura frestas de arredondamento entre faces vizinhas. */
function fechar(g, nx, ny) {
  const t = new Uint8Array(g.length);
  // passes separáveis (horizontal e vertical); a borda da grade conta como vazia
  const horiz = (de, para, max) => {
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, k++) {
        const a = i > 0 ? de[k - 1] : 0, b = i < nx - 1 ? de[k + 1] : 0;
        para[k] = max ? de[k] | a | b : de[k] & a & b;
      }
    }
  };
  const vert = (de, para, max) => {
    const n = de.length;
    for (let k = 0; k < n; k++) {
      const a = k >= nx ? de[k - nx] : 0, b = k + nx < n ? de[k + nx] : 0;
      para[k] = max ? de[k] | a | b : de[k] & a & b;
    }
  };
  horiz(g, t, true); vert(t, g, true);   // dilatação
  horiz(g, t, false); vert(t, g, false); // erosão
}

// Marching squares: cada célula (cantos a=TL, b=TR, c=BR, d=BL) liga pontos médios das arestas onde o valor muda.
// [ponto inicial, ponto final, canto de dentro] — a orientação é corrigida pelo canto de dentro; nos casos de sela
// (5 e 10) as amostras na diagonal ficam ligadas (a união prefere uma peça só).
const CASOS = {
  1: [['L', 'B', 'd']], 2: [['B', 'R', 'c']], 3: [['L', 'R', 'c']], 4: [['T', 'R', 'b']],
  5: [['L', 'T', 'b'], ['R', 'B', 'b']], 6: [['T', 'B', 'b']], 7: [['L', 'T', 'b']], 8: [['L', 'T', 'a']],
  9: [['T', 'B', 'a']], 10: [['T', 'R', 'a'], ['B', 'L', 'a']], 11: [['T', 'R', 'a']], 12: [['L', 'R', 'a']],
  13: [['B', 'R', 'a']], 14: [['L', 'B', 'a']],
};
function lacosDaGrade(g, nx, ny) {
  const prox = new Map();
  const chave = { T: (i, j) => 2 * (j * nx + i), B: (i, j) => 2 * ((j + 1) * nx + i), L: (i, j) => 2 * (j * nx + i) + 1, R: (i, j) => 2 * (j * nx + i + 1) + 1 };
  const ponto = { T: [0.5, 0], B: [0.5, 1], L: [0, 0.5], R: [1, 0.5] }, canto = { a: [0, 0], b: [1, 0], c: [1, 1], d: [0, 1] };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const k = j * nx + i;
    const caso = (g[k] << 3) | (g[k + 1] << 2) | (g[k + nx + 1] << 1) | g[k + nx];
    if (caso === 0 || caso === 15) continue;
    for (const [p, q, dentro] of CASOS[caso]) {
      const [px, py] = ponto[p], [qx, qy] = ponto[q], [kx, ky] = canto[dentro];
      // o canto de dentro fica sempre do mesmo lado (produto vetorial positivo)
      const ok = (qx - px) * (ky - py) - (qy - py) * (kx - px) > 0;
      const [de, para] = ok ? [p, q] : [q, p];
      prox.set(chave[de](i, j), chave[para](i, j));
    }
  }
  const lacos = [];
  const coord = (c) => { const idx = c >> 1, i = idx % nx, j = (idx - i) / nx; return c & 1 ? [i, j + 0.5] : [i + 0.5, j]; };
  for (const inicio of [...prox.keys()]) {
    if (!prox.has(inicio)) continue;
    const laco = [];
    let c = inicio;
    while (prox.has(c)) { const n = prox.get(c); prox.delete(c); laco.push(coord(c)); c = n; }
    if (laco.length >= 3) lacos.push(laco);
  }
  return lacos;
}

/** Área com sinal (positiva no sentido horário da tela, y para baixo). */
export function areaPoligono(pts) {
  let a = 0;
  for (let k = 0; k < pts.length; k++) { const p = pts[k], q = pts[(k + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}

/** Douglas–Peucker num polígono fechado (corta em dois pelo par de pontos mais distantes). */
export function simplificar(pts, tol) {
  if (pts.length <= 4) return pts;
  const dist = (p, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    return L < 1e-12 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs(dx * (a[1] - p[1]) - dy * (a[0] - p[0])) / L;
  };
  const dp = (lista) => {
    const marcados = new Uint8Array(lista.length); marcados[0] = marcados[lista.length - 1] = 1;
    const pilha = [[0, lista.length - 1]];
    while (pilha.length) {
      const [i0, i1] = pilha.pop();
      let m = -1, dm = tol;
      for (let k = i0 + 1; k < i1; k++) { const d = dist(lista[k], lista[i0], lista[i1]); if (d > dm) { dm = d; m = k; } }
      if (m >= 0) { marcados[m] = 1; pilha.push([i0, m], [m, i1]); }
    }
    return lista.filter((_, k) => marcados[k]);
  };
  let far = 0, dmax = -1;
  for (let k = 1; k < pts.length; k++) { const d = Math.hypot(pts[k][0] - pts[0][0], pts[k][1] - pts[0][1]); if (d > dmax) { dmax = d; far = k; } }
  const a = dp(pts.slice(0, far + 1)), b = dp([...pts.slice(far), pts[0]]);
  return [...a, ...b.slice(1, -1)];
}

/**
 * Contorno EXTERNO da união de polígonos de tela ([[x, y], …] cada um): um polígono só, no sentido horário da tela,
 * começando pelo ponto mais alto (ou null se não sobra nada). Furos e peças soltas (menores que a maior) ficam de
 * fora. `passo` = lado da célula da grade (px; cresce se a figura for grande, até `maxCelulas` por lado);
 * `tolerancia` = Douglas–Peucker (px).
 */
export function contornoDaUniao(poligonos, { passo = 0.5, tolerancia = 0.8, maxCelulas = 640 } = {}) {
  const pols = poligonos.filter((p) => p && p.length >= 3 && p.every((q) => Number.isFinite(q[0]) && Number.isFinite(q[1])));
  if (!pols.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const pol of pols) for (const [x, y] of pol) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (x1 - x0 < 1e-6 || y1 - y0 < 1e-6) return null;
  const p = Math.max(passo, (x1 - x0) / maxCelulas, (y1 - y0) / maxCelulas);
  // amostras no centro das células (meia célula de deslocamento): o contorno não engorda para fora
  const borda = 3; // células vazias em volta (o contorno fecha dentro da grade)
  const ox = x0 - (borda - 0.5) * p, oy = y0 - (borda - 0.5) * p;
  const nx = Math.ceil((x1 - x0) / p) + 2 * borda + 1, ny = Math.ceil((y1 - y0) / p) + 2 * borda + 1;
  const g = new Uint8Array(nx * ny);
  for (const pol of pols) preencher(g, nx, ny, pol, ox, oy, p);
  fechar(g, nx, ny);
  const lacos = lacosDaGrade(g, nx, ny);
  if (!lacos.length) return null;
  // o laço de maior área é o contorno externo da maior peça (furos e peças soltas ficam de fora)
  let melhor = null, am = 0;
  for (const l of lacos) { const a = Math.abs(areaPoligono(l)); if (a > am) { am = a; melhor = l; } }
  let pts = melhor.map(([i, j]) => [ox + i * p, oy + j * p]);
  if (areaPoligono(pts) < 0) pts.reverse();
  // a escada da grade tem a altura de uma célula: a tolerância nunca fica abaixo dela (senão os degraus ficam)
  pts = simplificar(pts, Math.max(tolerancia, 1.1 * p));
  let topo = 0;
  for (let k = 1; k < pts.length; k++) if (pts[k][1] < pts[topo][1] - 1e-9 || (Math.abs(pts[k][1] - pts[topo][1]) <= 1e-9 && pts[k][0] < pts[topo][0])) topo = k;
  return [...pts.slice(topo), ...pts.slice(0, topo)];
}

/** Procura a unidade pelo bloco e apartamento digitados ("3", "304" ou "B3-304"). */
export function localizar(unidades, bloco, apto) {
  const b = Number(String(bloco).replace(/\D/g, '')), a = String(apto).replace(/\D/g, '').replace(/^0+/, '');
  return unidades.find((u) => u.bloco === b && u.apto === a) ?? null;
}
