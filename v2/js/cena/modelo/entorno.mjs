// Entorno do lote pelo ensaio de drone de 08/12/2026 (DRN): o que se vê da Central em volta do condomínio e ajuda a
// reconhecê-lo — as torres do conjunto residencial vizinho (a oeste), galpões e prédios baixos e as coberturas brancas
// de fora do lote, além do campo de terra dos fundos. Tudo VOLUME APROXIMADO: contorno e altura pela reconstrução
// esparsa (ver scripts/fotos-drone/entorno.py), fachada só em textura (janelas sem geometria), sem detalhe de projeto.
// Marcado assim no mapa de cobertura. Nada aqui entra nas regiões de toque nem nas colisões das câmeras de perto.
import * as THREE from 'three';
import { caixa, juntar, malha, drapear } from './geo.mjs';

export function montarEntorno(dados, relevo, m) {
  const grupo = new THREE.Group(); grupo.name = 'entorno';
  const e = dados.drone?.entorno;
  if (!e) return { grupo, cobertura: [] };
  const fachadas = [], telhados = [], galpoes = [], coberturas = [], pilares = [];
  // `dir` é a direção do lado comprido no plano (X, Z) do modelo; a caixa tem `comp` no eixo X local, e girar θ em Y
  // leva (1, 0, 0) a (cos θ, 0, −sen θ) — então θ = atan2(−dz, dx).
  const giro = (d) => Math.atan2(-(d?.[1] ?? 0), d?.[0] ?? 1);
  // A altura é a do relevo mais baixo sob a planta (o terreno vizinho cai para oeste; o volume não pode flutuar).
  const base = (p) => {
    const d = p.dir ?? [1, 0], n = [-d[1], d[0]], hx = p.comp / 2, hz = p.larg / 2;
    return Math.min(...[[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 0]].map(([a, b]) => relevo(p.x + d[0] * hx * a + n[0] * hz * b, p.z + d[1] * hx * a + n[1] * hz * b)));
  };
  for (const p of e.predios ?? []) {
    const y0 = base(p) - 0.3, r = giro(p.dir), alto = p.altura + 0.3;
    if (p.tipo === 'torre') {
      fachadas.push(caixa(p.x, y0, p.z, p.comp, alto - 1.2, p.larg, r));
      telhados.push(caixa(p.x, y0 + alto - 1.2, p.z, p.comp - 0.4, 0.5, p.larg - 0.4, r));      // laje + fibrocimento
      const d = p.dir ?? [1, 0], n = [-d[1], d[0]];
      for (const s of [-1, 1]) {                                                                // platibanda nas quatro bordas
        fachadas.push(caixa(p.x + n[0] * s * (p.larg / 2 - 0.1), y0 + alto - 1.2, p.z + n[1] * s * (p.larg / 2 - 0.1), p.comp, 1.2, 0.2, r));
        fachadas.push(caixa(p.x + d[0] * s * (p.comp / 2 - 0.1), y0 + alto - 1.2, p.z + d[1] * s * (p.comp / 2 - 0.1), 0.2, 1.2, p.larg, r));
      }
    } else if (p.tipo === 'galpao' || p.tipo === 'predio') {
      galpoes.push(caixa(p.x, y0, p.z, p.comp, alto, p.larg, r));
    }
  }
  for (const c of e.coberturas ?? []) {
    const y0 = relevo(c.x, c.z), rot = giro(c.dir), d = c.dir ?? [1, 0];
    coberturas.push(caixa(c.x, y0 + 2.45, c.z, c.comp, 0.06, c.larg, rot));
    const n = Math.max(2, Math.round(c.comp / 5) + 1);
    for (let i = 0; i < n; i++) {
      const t = -c.comp / 2 + 0.2 + (i * (c.comp - 0.4)) / (n - 1);
      pilares.push(caixa(c.x + d[0] * t, y0, c.z + d[1] * t, 0.1, 2.45, 0.1, rot));
    }
  }
  m.galpao ??= new THREE.MeshStandardMaterial({ color: '#e6e7e5', roughness: 0.55, metalness: 0.1, envMap: m.fachada.envMap, name: 'galpao' });
  if (fachadas.length) grupo.add(malha(juntar(fachadas), m.fachadaVizinha ?? m.fachada, 'entorno-torres'));
  if (telhados.length) grupo.add(malha(juntar(telhados), m.fibrocimento, 'entorno-telhados'));
  if (galpoes.length) grupo.add(malha(juntar(galpoes), m.galpao, 'entorno-galpoes'));
  if (coberturas.length) grupo.add(malha(juntar(coberturas), m.telha, 'entorno-coberturas'));
  if (pilares.length) grupo.add(malha(juntar(pilares), m.aco, 'entorno-coberturas-pilares'));
  // campo de terra dos fundos (contorno medido na ortofoto)
  if (e.terra?.length > 2) grupo.add(malha(drapear(e.terra, relevo, { passo: 6, dy: 0.02 }), m.terra, 'entorno-terra', { sombra: false }));
  return {
    grupo,
    cobertura: [{ id: 'entorno-drone', nome: 'Entorno: torres do conjunto vizinho, galpões, coberturas de fora do lote e campo de terra', status: 'provisorio',
      fonte: 'DRN (volumes aproximados pela reconstrução)', obs: 'contorno e altura medidos; fachada só em textura, sem detalhe', zona: 'entorno' }],
  };
}
