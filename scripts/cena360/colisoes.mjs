// Teste de colisão das câmeras contra a cena-mestre. Câmeras ao nível dos olhos (câmera C — `percurso` — e o fim do
// Explorar) e, mais abaixo, as câmeras em voo das salas (arcos, chegadas e fecho na bancada). Ao nível dos olhos:
// portões, beirais, pilares, vegetação, gradis e piso. Para cada quadro:
//   • piso: olhos entre 1,35 e 1,85 m do chão no percurso a pé (no fim do Explorar, câmera baixa: 1,5 a 2,6 m);
//   • cabeça: nada a menos de 0,50 m acima dos olhos (beirais, marquises, copas);
//   • corpo: coluna de 0,35 m de raio (alturas 0,3 / 1,0 / 1,6 m) sem nada mais perto em 16 direções;
//   • passo: o trecho entre um quadro e o seguinte não atravessa geometria (nas três alturas).
//   node scripts/cena360/colisoes.mjs [tomada...] [--formato retrato]   → saida/cena360/colisoes.json (paisagem, 16:9:
//     computador) ou colisoes-retrato.json (retrato, 3:4: o quadro do iPhone em pé — as câmeras do iPhone são outras)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirEstudio, RAIZ } from './estudio.mjs';

const SALAS = ['administrativo', 'manutencoes'].flatMap((s) => [`chegada-${s}`, ...Array.from({ length: 12 }, (_, k) => `chegada-${s}-de-${String(k * 5).padStart(2, '0')}`)])
  .concat(['chegada-manutencoes-de-administrativo', 'chegada-administrativo-de-manutencoes']);
// 3D em alta: chegadas a partir de poses que a pessoa pode ter na tela (fim do Explorar, órbita em vários ângulos, de
// dentro da outra sala, diante de uma fachada do Jurídico): alta-<destino>-de-<origem>
const ORIGENS_ALTA = ['explorar', 'orbita-10', 'orbita-35', 'orbita-50', 'administrativo', 'manutencoes', 'juridico-B3-frente', 'juridico-B1-fundos'];
const ALTA = ['administrativo', 'manutencoes'].flatMap((d) => ORIGENS_ALTA.filter((o) => o !== d).map((o) => `alta-${d}-de-${o}`));
const argv = process.argv.slice(2), iF = argv.indexOf('--formato');
const FORMATO = iF >= 0 ? argv[iF + 1] : 'paisagem', ASPECTO = FORMATO === 'retrato' ? 3 / 4 : 16 / 9;
const nomes = argv.filter((a, i) => i !== iF && i !== iF + 1);
const tomadas = nomes.length ? nomes : ['percurso', 'explorar', ...SALAS, 'fecho-bancada', ...ALTA];
const e = await abrirEstudio({ largura: 320, altura: 180 });
await e.chamar('carregar', 'claro', 'condominio');
const resultado = await e.pagina.evaluate(async ([lista, FORMATO, ASPECTO]) => {
  const THREE = await import('three');
  const T = await import('/app/js/cena/tomadas.mjs');
  // alta-<destino>-de-<origem>: a chegada do 3D em alta (chegadaSalaDesde) a partir da pose final da origem
  const cacheAlta = new Map();
  const pose = (tomada, t, formato, aspecto) => {
    const m = /^alta-(\w+)-de-(.+)$/.exec(tomada);
    if (!m) return T.pose(tomada, t, formato, aspecto);
    if (!cacheAlta.has(tomada)) {
      const [, destino, o] = m, om = /^orbita-(\d+)$/.exec(o);
      const de = om ? T.pose('orbita', +om[1] / 60, formato, aspecto) : o.startsWith('juridico') ? T.pose(o, 1, formato, aspecto)
        : o === 'explorar' ? T.pose('explorar', 1, formato, aspecto) : T.pose(`chegada-${o}`, 1, formato, aspecto);
      cacheAlta.set(tomada, T.chegadaSalaDesde(destino, de, formato, { origem: om || o === 'explorar' || o.startsWith('juridico') ? null : o }));
    }
    return cacheAlta.get(tomada).pose(t);
  };
  const cena = window.cena._estado.cena;
  cena.updateMatrixWorld(true);
  const visivel = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  const alvos = []; cena.traverse((o) => { if ((o.isMesh || o.isInstancedMesh) && visivel(o)) alvos.push(o); });
  const rc = new THREE.Raycaster();
  const nome = (o) => { for (let p = o; p; p = p.parent) if (p.name) return p.name; return '(sem nome)'; };
  const lanca = (orig, dir, longe) => { rc.set(orig, dir); rc.near = 0; rc.far = longe; const h = rc.intersectObjects(alvos, false); return h[0] ?? null; };
  const saida = {};
  // Câmeras em voo até as salas (Administrativo, Manutenções), o fecho na bancada e os arcos da órbita: esfera de
  // folga em volta da câmera (26 direções), passo entre quadros sem atravessar nada (batentes, marquises, pilares,
  // telhados, paredes), câmera sempre acima do piso; as portas abrem como na tomada (p.portas → modelo.antesDoQuadro).
  const modelo = window.cena._estado.modelo;
  const DIRS = []; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) DIRS.push(new THREE.Vector3(x, y, z).normalize());
  const voo = (tomada) => /^chegada-(administrativo|manutencoes)(-de-(\d\d|administrativo|manutencoes))?$|^fecho-bancada$|^alta-/.test(tomada);
  for (const tomada of lista.filter(voo)) {
    const N = 300, problemas = [], R = tomada === 'fecho-bancada' ? 0.06 : 0.2;
    let ant = null, minFolga = Infinity, minPiso = Infinity, comp = 0;
    for (let i = 0; i <= N; i++) {
      const t = i / N, p = pose(tomada, t, FORMATO, ASPECTO);
      modelo.antesDoQuadro?.({ tomada, t }, p); cena.updateMatrixWorld(true);
      const c = new THREE.Vector3(...p.pos);
      for (const d of DIRS) { const h = lanca(c, d, 2); if (h) { minFolga = Math.min(minFolga, h.distance); if (h.distance < R) problemas.push({ t: +t.toFixed(3), tipo: 'folga', distancia: +h.distance.toFixed(3), objeto: nome(h.object), ponto: h.point.toArray().map((v) => +v.toFixed(2)) }); } }
      const baixo = lanca(c, new THREE.Vector3(0, -1, 0), 50);
      if (baixo) minPiso = Math.min(minPiso, baixo.distance);
      if (!baixo && c.y < 30) problemas.push({ t: +t.toFixed(3), tipo: 'sem-piso' });
      if (ant) { const v = c.clone().sub(ant), L = v.length(); comp += L; if (L > 1e-4) { const h = lanca(ant, v.normalize(), L); if (h) problemas.push({ t: +t.toFixed(3), tipo: 'atravessa', objeto: nome(h.object), ponto: h.point.toArray().map((x) => +x.toFixed(2)) }); } }
      ant = c;
    }
    modelo.antesDoQuadro?.({}, {}); // portas fechadas de novo
    saida[tomada] = { tipo: 'voo', amostras: N + 1, comprimento_m: +comp.toFixed(1), folga_minima_m: Number.isFinite(minFolga) ? +minFolga.toFixed(3) : '> 2', menor_altura_sobre_piso_m: +minPiso.toFixed(2), raio_exigido_m: R, problemas };
  }
  for (const tomada of lista.filter((x) => !voo(x))) {
    const N = 240, quadros = [], problemas = [];
    let anterior = null, minCorpo = Infinity, minCabeca = Infinity, pisoMin = Infinity, pisoMax = -Infinity;
    // Explorar: só a parte final, ao nível dos olhos (antes disso a câmera está no ar)
    const t0 = tomada === 'explorar' ? 0.8 : 0;
    const faixa = tomada === 'explorar' ? [1.5, 2.6] : [1.35, 1.85];
    for (let i = 0; i <= N; i++) {
      const t = t0 + (1 - t0) * i / N;
      const p = pose(tomada, t, FORMATO, ASPECTO);
      const olho = new THREE.Vector3(...p.pos);
      // piso
      const baixo = lanca(olho, new THREE.Vector3(0, -1, 0), 10);
      const piso = baixo ? baixo.distance : Infinity;
      pisoMin = Math.min(pisoMin, piso); pisoMax = Math.max(pisoMax, piso);
      if (!(piso >= faixa[0] && piso <= faixa[1])) problemas.push({ t: +t.toFixed(3), tipo: 'piso', distancia: +piso.toFixed(2), objeto: baixo ? nome(baixo.object) : null });
      // cabeça
      const cima = lanca(olho, new THREE.Vector3(0, 1, 0), 0.5);
      if (cima) { minCabeca = Math.min(minCabeca, cima.distance); problemas.push({ t: +t.toFixed(3), tipo: 'cabeca', distancia: +cima.distance.toFixed(2), objeto: nome(cima.object) }); }
      // corpo: 16 direções em três alturas
      const chao = olho.y - (Number.isFinite(piso) ? piso : 1.6);
      for (const h of [0.3, 1.0, 1.6]) {
        const c = new THREE.Vector3(olho.x, chao + h, olho.z);
        for (let k = 0; k < 16; k++) {
          const a = k / 16 * Math.PI * 2, d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
          const hit = lanca(c, d, 2);
          if (hit) {
            minCorpo = Math.min(minCorpo, hit.distance);
            if (hit.distance < 0.35) problemas.push({ t: +t.toFixed(3), tipo: 'corpo', altura: h, distancia: +hit.distance.toFixed(2), objeto: nome(hit.object), ponto: [+hit.point.x.toFixed(2), +hit.point.z.toFixed(2)] });
          }
        }
        // passo: do quadro anterior a este, na mesma altura
        if (anterior) {
          const a0 = new THREE.Vector3(anterior.x, anterior.chao + h, anterior.z), v = c.clone().sub(a0), L = v.length();
          if (L > 1e-4) { const hit = lanca(a0, v.normalize(), L); if (hit) problemas.push({ t: +t.toFixed(3), tipo: 'atravessa', altura: h, objeto: nome(hit.object) }); }
        }
      }
      anterior = { x: olho.x, z: olho.z, chao };
      quadros.push([+olho.x.toFixed(2), +olho.y.toFixed(2), +olho.z.toFixed(2)]);
    }
    let comprimento = 0; for (let i = 1; i < quadros.length; i++) comprimento += Math.hypot(quadros[i][0] - quadros[i - 1][0], quadros[i][2] - quadros[i - 1][2]);
    saida[tomada] = { trecho: t0 ? `t ∈ [${t0}, 1] (nível dos olhos)` : 't ∈ [0, 1]', amostras: N + 1, comprimento_m: +comprimento.toFixed(1),
      olhos_ao_piso_m: [+pisoMin.toFixed(2), +pisoMax.toFixed(2)], folga_minima_corpo_m: Number.isFinite(minCorpo) ? +minCorpo.toFixed(2) : null,
      folga_minima_cabeca_m: Number.isFinite(minCabeca) ? +minCabeca.toFixed(2) : '> 0,5', problemas };
  }
  return saida;
}, [tomadas, FORMATO, ASPECTO]);
await e.fechar();
mkdirSync(join(RAIZ, 'saida/cena360'), { recursive: true });
writeFileSync(join(RAIZ, `saida/cena360/colisoes${FORMATO === 'retrato' ? '-retrato' : ''}.json`), JSON.stringify(resultado, null, 1));
for (const [t, r] of Object.entries(resultado)) {
  if (r.tipo === 'voo') console.log(`${t}: ${r.comprimento_m} m em voo, folga mínima ${r.folga_minima_m} m (exigido ${r.raio_exigido_m}), menor altura sobre o piso ${r.menor_altura_sobre_piso_m} m → ${r.problemas.length} problema(s)`);
  else console.log(`${t}: ${r.comprimento_m} m, olhos a ${r.olhos_ao_piso_m.join('–')} m do piso, folga do corpo ${r.folga_minima_corpo_m} m, cabeça ${r.folga_minima_cabeca_m} → ${r.problemas.length} problema(s)`);
  for (const p of r.problemas.slice(0, 12)) console.log('   ', JSON.stringify(p));
}
