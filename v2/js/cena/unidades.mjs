// Unidades selecionáveis: a MESMA identificação para toque na fachada, busca digitada, ficha e histórico.
// Puro JavaScript (sem three.js): usado pela cena-mestre (âncoras), pelo modo leve (regiões de toque projetadas nas
// vistas pré-renderizadas), pelo 3D interativo (malhas invisíveis de seleção) e pela silhueta da unidade selecionada
// no Jurídico (faces da unidade → contorno externo da união projetada, igual nos dois níveis de qualidade).
//
// Entrada: dados com torres (x, z, rotacao, piso_terreo, tipo), torre_tipos (contorno local, níveis) e unidades
// (bloco, pavimento, final, face, ponta, z_local, y). Ver scripts/cena360/fontes/torres.py.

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
 * pisos, como as regiões de seleção. `tipo`: 'fachada' (aresta longa) ou 'retorno' (transversal).
 */
export function facesLocais(tipo, u) {
  const lado = u.face === 'frente' ? 1 : -1, [za, zb] = u.z_local;
  const [y0, y1] = [u.y[0] + 0.15, u.y[1] - 0.15];
  const SOLIDO = 0.01, TOL = 1e-6;
  const out = [];
  for (const e of arestas(tipo.contorno)) {
    const longa = Math.abs(e.n[0]) > 0.7, transversal = Math.abs(e.n[1]) > 0.7;
    let p0, p1;
    if (longa) {
      if (Math.sign(e.a[0] - e.n[0] * SOLIDO) !== lado) continue; // a parede é do outro lado do bloco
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
    out.push({ aresta: e.i, normal: [e.n[0], 0, e.n[1]], tipo: longa ? 'fachada' : 'retorno',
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
 * do outro lado do bloco, um retorno pode estar "de frente" para a câmera e escondido pelo próprio bloco).
 */
export function facesVisiveis(u, cam) {
  const faces = (u.faces ?? []).filter((f) => voltadaPara(f, cam));
  return faces.some((f) => f.tipo === 'fachada') ? faces : [];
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
 * começando pelo ponto mais alto (ou null se não sobra nada). `passo` = lado da célula da grade (px; cresce se a
 * figura for grande, até `maxCelulas` por lado); `tolerancia` = Douglas–Peucker (px).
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
