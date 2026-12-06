// Unidades selecionáveis: a MESMA identificação para toque na fachada, busca digitada, ficha e histórico.
// Puro JavaScript (sem three.js): usado pela cena-mestre (âncoras), pelo modo leve (regiões de toque projetadas nas
// vistas pré-renderizadas) e pelo 3D interativo (malhas invisíveis de seleção).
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
      centro: paraMundo(t, c), normal: normalParaMundo(t, principal.normal),
    };
  });
}

/** Procura a unidade pelo bloco e apartamento digitados ("3", "304" ou "B3-304"). */
export function localizar(unidades, bloco, apto) {
  const b = Number(String(bloco).replace(/\D/g, '')), a = String(apto).replace(/\D/g, '').replace(/^0+/, '');
  return unidades.find((u) => u.bloco === b && u.apto === a) ?? null;
}
