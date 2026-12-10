// Entorno do lote pelo ensaio de drone de 08/12/2026 (DRN): o que se vê da Central em volta do condomínio e ajuda a
// reconhecê-lo — as torres do conjunto residencial vizinho (a oeste), galpões e prédios baixos e as coberturas brancas
// de fora do lote, além do campo de terra dos fundos. Tudo VOLUME APROXIMADO: contorno e altura pela reconstrução
// esparsa (ver scripts/fotos-drone/entorno.py), fachada só em textura (janelas sem geometria), sem detalhe de projeto.
// Marcado assim no mapa de cobertura. Nada aqui entra nas regiões de toque nem nas colisões das câmeras de perto.
import * as THREE from 'three';
import { caixa, juntar, malha, drapear } from './geo.mjs';
import { desvanecer, materialDesvanecido } from './terreno.mjs';
import { torresVizinhas } from './torres.mjs';

/** Telhado em duas águas sobre a caixa (cumeeira ao longo do lado comprido), prisma de altura h a partir de y. */
function duasAguas(p, y, h, rot) {
  const forma = new THREE.Shape([new THREE.Vector2(-p.larg / 2, 0), new THREE.Vector2(p.larg / 2, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(forma, { depth: p.comp, bevelEnabled: false });
  g.translate(0, 0, -p.comp / 2);            // perfil no plano XY, extrudado em Z: o comprimento fica em Z
  g.rotateY(Math.PI / 2 + rot);              // leva o comprimento (Z local) para o eixo X da caixa, depois o giro dela
  g.translate(p.x, y, p.z);
  g.deleteAttribute('uv'); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}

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
  // torres do conjunto vizinho: mesma tipologia dos nossos blocos (ver torres.mjs); a caixa só fica como reserva
  const vizinhas = (e.predios ?? []).filter((p) => p.tipo === 'torre' && dados.torre_tipos);
  if (vizinhas.length) grupo.add(torresVizinhas(dados, relevo, m, vizinhas.map((p) => ({ x: p.x, z: p.z, dir: p.dir ?? [0, 1], base: base(p) }))));
  for (const p of e.predios ?? []) {
    const y0 = base(p) - 0.3, r = giro(p.dir), alto = p.altura + 0.3;
    if (p.tipo === 'torre' && dados.torre_tipos) continue;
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
      if (p.cumeeira > p.altura) galpoes.push(duasAguas(p, y0 + alto, p.cumeeira - p.altura, r)); // telhado em duas águas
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
  // uso do solo em volta (ortofoto do chão): gramados e pastos, terra vermelha exposta. Abaixo das ruas (que ficam por
  // cima) e acima do chão neutro; somem no fundo do tema com a mesma lei das ruas.
  for (const [k, base, dy] of [['grama', m.grama, -0.05], ['terra', m.terra, -0.045]]) {
    const geo = juntar((e.uso?.[k] ?? []).map((u) => drapear(u.contorno, relevo, { passo: 6, dy })));
    if (!geo) continue;
    if (!m[`${k}Entorno`]) {
      m[`${k}Entorno`] = materialDesvanecido(base, `${k}-entorno`);
      // cor medida dos campos e da terra em volta (mais escura e saturada que a do jardim): fator sobre a textura
      const alvo = dados.drone?.cores_modelo?.[`${k}_entorno`], ref = dados.drone?.cores_modelo?.[k];
      if (alvo && ref) { const a = new THREE.Color(alvo), r = new THREE.Color(ref); m[`${k}Entorno`].color.setRGB(a.r / r.r, a.g / r.g, a.b / r.b); }
    }
    grupo.add(malha(desvanecer(geo, 150, 290), m[`${k}Entorno`], `entorno-${k}`, { sombra: false }));
  }
  return {
    grupo,
    cobertura: [{ id: 'entorno-drone', nome: 'Entorno: torres do conjunto vizinho, galpões, coberturas de fora do lote, gramados e terra exposta', status: 'provisorio',
      fonte: 'DRN (volumes aproximados pela reconstrução)', obs: 'posição, giro e altura medidos; as torres vizinhas repetem a tipologia dos nossos blocos (vista nas fotos, sem planta); galpões e prédios em caixa', zona: 'entorno' }],
  };
}
