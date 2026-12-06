// Chegadas às salas (Administrativo → sala da administração no bloco de Apoios; Manutenções → antiga sala de TELECOM,
// hoje base da zeladora). Puro JavaScript (sem three.js): usado pelo pré-render do modo leve (tomadas.mjs) e pelo 3D em
// alta (visor3d.js), para a mesma câmera nos dois.
//
// Uma chegada tem três trechos:
//   1. ARCO: da pose de origem (onde a pessoa deixou a câmera) até a pose de revelação da sala (A), girando em torno do
//      centro do condomínio por fora do conjunto. Se a origem estiver baixa ou perto dos blocos, a câmera primeiro sobe
//      e recua até uma altura livre (caminho intermediário) — nunca atravessa um bloco.
//   2. APROXIMAÇÃO: de A, desce pela circulação plausível (pontos autorizados da sala, conferidos em colisoes.mjs) até a
//      frente da porta, alinhando a câmera ao vão.
//   3. VÃO E POUSO: atravessa a porta (que abre durante a aproximação), desacelera no vão e estabiliza dentro da sala.
// O horizonte fica estável (sem rolagem); a exposição sobe aos poucos do exterior ao interior.
//
// No modo leve o trecho 1 é pré-renderizado a partir de 12 ângulos da órbita (a cada 30°) e o 2+3 é um clipe comum a
// todos; no 3D em alta a origem é a pose atual, qualquer que seja.

export const CENTRO = [44.3, 7, -60];
const rad = (g) => (g * Math.PI) / 180, deg = (r) => (r * 180) / Math.PI;
const lerp = (a, b, u) => a + (b - a) * u;
const lerp3 = (a, b, u) => a.map((v, k) => v + (b[k] - v) * u);
const lim = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const suave = (t) => t * t * (3 - 2 * t);
/** Hermite com velocidade inicial v0 e final v1 (em unidades do próprio trecho): e(0)=0, e(1)=1. */
export const hermite = (u, v0, v1) => { const u2 = u * u, u3 = u2 * u; return (u3 - 2 * u2 + u) * v0 + (-2 * u3 + 3 * u2) + (u3 - u2) * v1; };
/** Ângulo b − a no intervalo (−180, 180]. */
export const difAng = (a, b) => { let d = ((b - a) % 360 + 540) % 360 - 180; if (d === -180) d = 180; return d; };

/** Pose → coordenadas esféricas em torno do centro: azimute (graus, mesma convenção de tomadas.camOrbita), elevação, raio. */
export function esfericas(pos, c = CENTRO) {
  const dx = pos[0] - c[0], dy = pos[1] - c[1], dz = pos[2] - c[2];
  const R = Math.hypot(dx, dy, dz), horiz = Math.hypot(dx, dz);
  return { phi: deg(Math.atan2(dx, -dz)), elev: deg(Math.atan2(dy, horiz)), R };
}
export function cartesianas({ phi, elev, R }, c = CENTRO) {
  const p = rad(phi), e = rad(elev);
  return [c[0] + R * Math.cos(e) * Math.sin(p), c[1] + R * Math.sin(e), c[2] - R * Math.cos(e) * Math.cos(p)];
}

/** Catmull–Rom centrípeta por comprimento de arco (velocidade uniforme no parâmetro s ∈ [0, 1]). */
export function curva(pts, n = 400) {
  const amostras = [], acum = [0];
  const cr = (t) => {
    const m = pts.length - 1, s = Math.min(m - 1e-9, Math.max(0, t * m)), i = Math.floor(s), u = s - i;
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(m, i + 2)];
    // centrípeta (alfa 0,5): sem laços nem bicos em pontos desiguais
    const d = (a, b) => Math.max(1e-4, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])));
    const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3), tt = lerp(t1, t2, u);
    const L = (a, b, ta, tb) => a.map((v, k) => (tb - tt) / (tb - ta) * v + (tt - ta) / (tb - ta) * b[k]);
    const A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
    const B1 = L(A1, A2, t0, t2), B2 = L(A2, A3, t1, t3);
    return L(B1, B2, t1, t2);
  };
  for (let i = 0; i <= n; i++) { const q = cr(i / n); if (i) { const a = amostras[i - 1]; acum.push(acum[i - 1] + Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2])); } amostras.push(q); }
  const L = acum[n];
  const em = (s) => {
    const alvo = lim(s) * L; let i = 1;
    while (i < n && acum[i] < alvo) i++;
    const f = (alvo - acum[i - 1]) / Math.max(1e-9, acum[i] - acum[i - 1]);
    return lerp3(amostras[i - 1], amostras[i], lim(f));
  };
  return { em, L };
}

/**
 * Trecho 1: arco da pose `de` até a pose `A`, por fora do conjunto. `u` ∈ [0, 1].
 * Sobe/recua primeiro se a origem estiver abaixo de `elevMin` ou dentro de `raioMin` (caminho intermediário livre).
 * O olhar passa do alvo de origem ao alvo de A; fov e descentramento acompanham. Velocidade final `vFim` (Hermite) para
 * emendar no trecho 2 sem parar.
 */
export function arco(de, A, u, { elevMin = 24, raioMin = 62, vFim = 1.6 } = {}) {
  const s0 = esfericas(de.pos), sA = esfericas(A.pos);
  const precisaSubir = s0.elev < elevMin || s0.R < raioMin;
  const livre = { phi: s0.phi, elev: Math.max(s0.elev, elevMin), R: Math.max(s0.R, raioMin) };
  const dPhi = difAng(s0.phi, sA.phi);
  // origem → (subida) → arco → A, com a mesma velocidade final
  const e = hermite(lim(u), 0, vFim);
  let pos, k;
  if (precisaSubir) {
    const corte = 0.3; // 30% do tempo para subir/recuar
    if (e < corte) { k = suave(e / corte); pos = lerp3(de.pos, cartesianas(livre), k); }
    else { k = (e - corte) / (1 - corte); pos = cartesianas({ phi: s0.phi + dPhi * k, elev: lerp(livre.elev, sA.elev, k), R: lerp(livre.R, sA.R, k) }); }
  } else {
    k = e; pos = cartesianas({ phi: s0.phi + dPhi * k, elev: lerp(s0.elev, sA.elev, k), R: lerp(s0.R, sA.R, k) });
  }
  // o olhar só migra para a sala na segunda metade (primeiro se reconhece o conjunto girando)
  const w = suave(lim((e - 0.25) / 0.75));
  const d0 = de.desvio ?? [0, 0], dA = A.desvio ?? [0, 0];
  return {
    pos, alvo: lerp3(de.alvo, A.alvo, w), fov: lerp(de.fov, A.fov, suave(e)), desvio: [lerp(d0[0], dA[0], suave(e)), lerp(d0[1], dA[1], suave(e))],
    perto: Math.min(de.perto ?? 5, A.perto ?? 5), longe: 2500, exposicao: lerp(de.exposicao ?? 1, A.exposicao ?? 1, e), vinheta: lerp(de.vinheta ?? 0.1, A.vinheta ?? 0.1, e),
    sombra: A.sombra,
  };
}
/** Duração (s) do arco no modo leve e no 3D em alta: mais longo para giros maiores, nunca lento. */
export const duracaoArco = (de, A) => 0.38 + 0.72 * Math.abs(difAng(esfericas(de.pos).phi, esfericas(A.pos).phi)) / 180 + (esfericas(de.pos).elev < 24 ? 0.25 : 0);

/**
 * Trechos 2+3 de uma sala. `sala` (dados.salas[nome], ver fontes/implantacao.py):
 *   caminho: [{ pos, alvo }...]  de A (primeiro) até o pouso (último), já conferidos contra colisão
 *   porta: { id, centro: [x, y, z], normal: [nx, 0, nz] (para fora), abre: segundos antes do vão }
 *   fov: [externo, interno]; exposicao: [externa, interna]; sombra: { centro, raio }
 * `u` ∈ [0, 1]; começa em movimento (vIni, para emendar no arco) e pousa com acomodação curta.
 */
export function aproximacao(sala, u, { vIni = 1.6 } = {}) {
  const P = curva(sala.caminho.map((c) => c.pos)), T = curva(sala.caminho.map((c) => c.alvo));
  // aceleração herdada do arco, desaceleração ao atravessar o vão e acomodação curta no fim
  const e = hermite(lim(u), vIni, 0);
  const pos = P.em(e), alvo = T.em(e);
  // posição relativa ao plano da porta: < 0 fora, > 0 dentro (metros ao longo da normal para dentro)
  const n = sala.porta.normal, c = sala.porta.centro;
  const dentro = -((pos[0] - c[0]) * n[0] + (pos[2] - c[2]) * n[2]);
  const k = suave(lim((dentro + 1.5) / 2.2)); // de 1,5 m antes a 0,7 m depois do vão: dentro, valores do interior
  // a porta abre enquanto a câmera se aproxima dela (pela distância horizontal ao meio do vão) e fica aberta depois
  const dh = Math.hypot(pos[0] - c[0], pos[2] - c[2]);
  const abertura = dentro > 0 ? 1 : suave(lim((4.2 - dh) / 2.4));
  return {
    pos, alvo, fov: lerp(sala.fov[0], sala.fov[1], k), desvio: [0, 0], perto: lerp(1, 0.05, suave(lim((dentro + 6) / 5))), longe: 1500,
    exposicao: lerp(sala.exposicao[0], sala.exposicao[1], k), vinheta: lerp(0.1, 0.16, k),
    sombra: sala.sombra, portas: { [sala.porta.id]: abertura },
  };
}
/** Pose de revelação (A) de uma sala: o primeiro ponto do caminho. */
export const poseRevelacao = (sala) => ({ pos: sala.caminho[0].pos, alvo: sala.caminho[0].alvo, fov: sala.fov[0], desvio: [0, 0], perto: 1, longe: 2500, exposicao: sala.exposicao[0], vinheta: 0.1, sombra: sala.sombra });

/**
 * Chegada completa a partir de uma pose qualquer (3D em alta): arco + aproximação no mesmo tempo, com a emenda na
 * fração da duração do arco. Devolve { duracao (s), pose(t) }.
 */
export function chegadaDesde(sala, de, { durAprox = 1.5 } = {}) {
  const A = poseRevelacao(sala), dArco = duracaoArco(de, A), total = dArco + durAprox, corte = dArco / total;
  return {
    duracao: total,
    pose: (t) => (t < corte ? arco(de, A, t / corte) : aproximacao(sala, (t - corte) / (1 - corte))),
  };
}
