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
/**
 * Caixa das sombras do sol. Na vista geral é a do condomínio inteiro (condominio.mjs → sombraPadrao, o MESMO valor);
 * perto da sala, uma caixa justa em volta dela (nitidez nas sombras do interior). A transição é contínua: no arco vai
 * da caixa de partida à caixa média da revelação; na aproximação o raio acompanha a distância da câmera à sala. (Uma
 * caixa justa desde o 1º quadro deixava sem sombra tudo fora dela: o arco começava ~7% mais claro que a órbita.)
 */
export const SOMBRA_PADRAO = { centro: [44.3, 0, -55], raio: 95 };
const vetor = (c) => (Array.isArray(c) ? c : [c.x, c.y, c.z]);
const raioPerto = (sala, d) => Math.min(70, Math.max(sala.sombra.raio, 4 + 1.6 * d));
const sombraDaSala = (sala, pos) => { const c = vetor(sala.sombra.centro); return { centro: c, raio: raioPerto(sala, Math.hypot(pos[0] - c[0], pos[1] - c[1], pos[2] - c[2])) }; };
const sombraEntre = (a, b, k) => ({ centro: lerp3(vetor(a.centro), vetor(b.centro), k), raio: lerp(a.raio, b.raio, k) });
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

/** Catmull–Rom centrípeta no parâmetro dos nós (t ∈ [0, 1]: t = i/m passa pelo ponto i). */
export function catmull(pts, t) {
  const m = pts.length - 1, s = Math.min(m - 1e-9, Math.max(0, t * m)), i = Math.floor(s), u = s - i;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(m, i + 2)];
  // centrípeta (alfa 0,5): sem laços nem bicos em pontos desiguais
  const d = (a, b) => Math.max(1e-4, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])));
  const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3), tt = lerp(t1, t2, u);
  const L = (a, b, ta, tb) => a.map((v, k) => (tb - tt) / (tb - ta) * v + (tt - ta) / (tb - ta) * b[k]);
  const A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
  const B1 = L(A1, A2, t0, t2), B2 = L(A2, A3, t1, t3);
  return L(B1, B2, t1, t2);
}

/**
 * Catmull–Rom centrípeta por comprimento de arco (velocidade uniforme no parâmetro s ∈ [0, 1]). `param(s)` devolve o
 * parâmetro dos nós no ponto s: o olhar (outra curva, com os mesmos nós) é avaliado nele para passar por cada alvo no
 * instante em que a câmera passa pelo ponto correspondente.
 */
export function curva(pts, n = 400) {
  const amostras = [], acum = [0];
  for (let i = 0; i <= n; i++) { const q = catmull(pts, i / n); if (i) { const a = amostras[i - 1]; acum.push(acum[i - 1] + Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2])); } amostras.push(q); }
  const L = acum[n];
  const busca = (s) => {
    const alvo = lim(s) * L; let i = 1;
    while (i < n && acum[i] < alvo) i++;
    return [i, lim((alvo - acum[i - 1]) / Math.max(1e-9, acum[i] - acum[i - 1]))];
  };
  const em = (s) => { const [i, f] = busca(s); return lerp3(amostras[i - 1], amostras[i], f); };
  const param = (s) => { const [i, f] = busca(s); return (i - 1 + f) / n; };
  return { em, param, L };
}

/** Altura (Y, m) acima de todos os telhados: blocos de 8 pavimentos com platibanda e caixa d'água chegam a ~31. */
export const Y_LIVRE = 40;

/**
 * Trecho 1: arco da pose `de` até a pose `A`, por fora do conjunto. `u` ∈ [0, 1].
 * Origem alta e afastada (a órbita, a vista aérea): arco em coordenadas esféricas em torno do centro, conferido em
 * colisoes.mjs a partir dos 12 inícios da órbita. Origem baixa ou perto dos blocos (Explorar, uma unidade de perto,
 * depois de aproximar com o zoom): caminho intermediário livre — a câmera primeiro SOBE na vertical até acima de todos
 * os telhados (Y_LIVRE), gira por cima do conjunto mantendo essa altura e só desce na parte final, já no azimute de A
 * (as quinas de A são abertas: o arco da órbita chega por ali). Nunca atravessa um bloco.
 * O olhar passa do alvo de origem ao alvo de A; fov e descentramento acompanham. Velocidades inicial `vIni` e final
 * `vFim` (Hermite) para emendar sem parar.
 */
export function arco(de, A, u, { elevMin = 24, raioMin = 62, vIni = 0, vFim = 1.6, yLivre = Y_LIVRE, livre = false } = {}) {
  const s0 = esfericas(de.pos), sA = esfericas(A.pos);
  // `livre`: a origem já é um ponto conferido (a revelação de outra sala): arco direto
  const precisaSubir = !livre && (s0.elev < elevMin || s0.R < raioMin);
  const dPhi = difAng(s0.phi, sA.phi);
  const e = hermite(lim(u), vIni, vFim);
  let pos;
  if (precisaSubir) {
    const corte = 0.28; // subida vertical
    const yTopo = Math.max(de.pos[1], yLivre);
    const rho0 = Math.hypot(de.pos[0] - CENTRO[0], de.pos[2] - CENTRO[2]), rhoA = Math.hypot(A.pos[0] - CENTRO[0], A.pos[2] - CENTRO[2]);
    if (e < corte) pos = [de.pos[0], lerp(de.pos[1], yTopo, suave(e / corte)), de.pos[2]];
    else {
      const k = (e - corte) / (1 - corte), phi = rad(s0.phi + dPhi * k), rho = lerp(rho0, rhoA, suave(k));
      const y = lerp(yTopo, A.pos[1], suave(lim((k - 0.55) / 0.45))); // desce só no fim
      pos = [CENTRO[0] + rho * Math.sin(phi), y, CENTRO[2] - rho * Math.cos(phi)];
    }
  } else {
    pos = cartesianas({ phi: s0.phi + dPhi * e, elev: lerp(s0.elev, sA.elev, e), R: lerp(s0.R, sA.R, e) });
  }
  // o olhar só migra para a sala na segunda metade (primeiro se reconhece o conjunto girando)
  const w = suave(lim((e - 0.25) / 0.75));
  const d0 = de.desvio ?? [0, 0], dA = A.desvio ?? [0, 0];
  return {
    pos, alvo: lerp3(de.alvo, A.alvo, w), fov: lerp(de.fov, A.fov, suave(e)), desvio: [lerp(d0[0], dA[0], suave(e)), lerp(d0[1], dA[1], suave(e))],
    perto: Math.min(de.perto ?? 5, A.perto ?? 5, 0.3), longe: 2500, exposicao: lerp(de.exposicao ?? 1, A.exposicao ?? 1, e), vinheta: lerp(de.vinheta ?? 0.1, A.vinheta ?? 0.1, e),
    sombra: sombraEntre(de.sombra ?? SOMBRA_PADRAO, A.sombra ?? SOMBRA_PADRAO, suave(e)),
  };
}
/** Duração (s) do arco no modo leve e no 3D em alta: mais longo para giros maiores, nunca lento. */
export const duracaoArco = (de, A, { livre = false } = {}) => 0.38 + 0.72 * Math.abs(difAng(esfericas(de.pos).phi, esfericas(A.pos).phi)) / 180 + (!livre && (esfericas(de.pos).elev < 24 || esfericas(de.pos).R < 62) ? 0.35 : 0);

/**
 * Trechos 2+3 de uma sala. `sala` (dados.salas[nome], ver fontes/implantacao.py):
 *   caminho: [{ pos, alvo }...]  de A (primeiro) até o pouso (último), já conferidos contra colisão
 *   porta: { id, centro: [x, y, z], normal: [nx, 0, nz] (para fora), abre: segundos antes do vão }
 *   fov: [externo, interno]; exposicao: [externa, interna]; sombra: { centro, raio }
 * `u` ∈ [0, 1]; começa em movimento (vIni, para emendar no arco) e pousa com acomodação curta.
 */
export function aproximacao(sala, u, { vIni = 1.6 } = {}) {
  const P = curva(sala.caminho.map((c) => c.pos)), alvos = sala.caminho.map((c) => c.alvo);
  // aceleração herdada do arco, desaceleração ao atravessar o vão e acomodação curta no fim
  const e = hermite(lim(u), vIni, 0);
  const pos = P.em(e), alvo = catmull(alvos, P.param(e)); // o olhar acompanha os pontos do caminho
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
    sombra: sombraDaSala(sala, pos), portas: { [sala.porta.id]: abertura },
  };
}
/** Pose de revelação (A) de uma sala: o primeiro ponto do caminho. */
export const poseRevelacao = (sala) => ({ pos: sala.caminho[0].pos, alvo: sala.caminho[0].alvo, fov: sala.fov[0], desvio: [0, 0], perto: 1, longe: 2500, exposicao: sala.exposicao[0], vinheta: 0.1, sombra: sombraDaSala(sala, sala.caminho[0].pos) });

/**
 * Chegada completa a partir de uma pose qualquer (3D em alta): [saída da sala atual] + arco + aproximação, no mesmo
 * tempo. `quadro(p)` converte as poses da sala para a convenção da pose `de` (o 3D em alta usa a janela visível do palco;
 * ver visor3d.comoQuadro). `origem`: a sala onde a câmera está agora (Administração ↔ base da zeladora): a câmera sai
 * pelo mesmo caminho por onde entrou (porta, corredor) antes do arco — nunca atravessa parede nem forro.
 * Devolve { duracao (s), pose(t) }.
 */
export function chegadaDesde(sala, de, { durAprox = 1.4, quadro = (p) => p, origem = null, livre = false } = {}) {
  const A = quadro(poseRevelacao(sala));
  const durSaida = origem ? 0.8 : 0;
  const inicioArco = origem ? quadro(poseRevelacao(origem)) : de;
  const semSubir = !!origem || livre; // `livre`: `de` é um ponto conferido (a revelação de outra sala)
  const dArco = duracaoArco(inicioArco, A, { livre: semSubir }), total = durSaida + dArco + durAprox;
  const c1 = durSaida / total, c2 = (durSaida + dArco) / total;
  return {
    duracao: total, cortes: [c1, c2],
    /** Parâmetro da aproximação (0 = revelação, 1 = pouso) no instante t, ou null antes dela (no arco, por fora). */
    aproximacaoEm: (t) => (t >= c2 ? (t - c2) / (1 - c2) : null),
    pose: (t) => {
      if (t < c1) return quadro(aproximacao(origem, 1 - t / c1, { vIni: 0 })); // sai de ré pela porta, ganhando velocidade
      if (t < c2) return arco(inicioArco, A, (t - c1) / (c2 - c1), origem ? { vIni: 1.2, livre: true } : { livre });
      return quadro(aproximacao(sala, (t - c2) / (1 - c2)));
    },
  };
}
