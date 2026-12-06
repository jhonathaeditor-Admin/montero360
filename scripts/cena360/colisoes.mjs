// Teste de colisão das câmeras ao nível dos olhos (câmera C — `percurso` — e o fim do Explorar) contra a cena-mestre:
// portões, beirais, pilares, vegetação, gradis e piso. Para cada quadro:
//   • piso: olhos entre 1,35 e 1,85 m do chão no percurso a pé (no fim do Explorar, câmera baixa: 1,5 a 2,6 m);
//   • cabeça: nada a menos de 0,50 m acima dos olhos (beirais, marquises, copas);
//   • corpo: coluna de 0,35 m de raio (alturas 0,3 / 1,0 / 1,6 m) sem nada mais perto em 16 direções;
//   • passo: o trecho entre um quadro e o seguinte não atravessa geometria (nas três alturas).
//   node scripts/cena360/colisoes.mjs [tomada...]   → saida/cena360/colisoes.json (e resumo no terminal)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirEstudio, RAIZ } from './estudio.mjs';

const tomadas = process.argv.slice(2).length ? process.argv.slice(2) : ['percurso', 'explorar'];
const e = await abrirEstudio({ largura: 320, altura: 180 });
await e.chamar('carregar', 'claro', 'condominio');
const resultado = await e.pagina.evaluate(async (lista) => {
  const THREE = await import('three');
  const { pose } = await import('/app/js/cena/tomadas.mjs');
  const cena = window.cena._estado.cena;
  cena.updateMatrixWorld(true);
  const visivel = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  const alvos = []; cena.traverse((o) => { if ((o.isMesh || o.isInstancedMesh) && visivel(o)) alvos.push(o); });
  const rc = new THREE.Raycaster();
  const nome = (o) => { for (let p = o; p; p = p.parent) if (p.name) return p.name; return '(sem nome)'; };
  const lanca = (orig, dir, longe) => { rc.set(orig, dir); rc.near = 0; rc.far = longe; const h = rc.intersectObjects(alvos, false); return h[0] ?? null; };
  const saida = {};
  for (const tomada of lista) {
    const N = 240, quadros = [], problemas = [];
    let anterior = null, minCorpo = Infinity, minCabeca = Infinity, pisoMin = Infinity, pisoMax = -Infinity;
    // Explorar: só a parte final, ao nível dos olhos (antes disso a câmera está no ar)
    const t0 = tomada === 'explorar' ? 0.8 : 0;
    const faixa = tomada === 'explorar' ? [1.5, 2.6] : [1.35, 1.85];
    for (let i = 0; i <= N; i++) {
      const t = t0 + (1 - t0) * i / N;
      const p = pose(tomada, t, 'paisagem', 16 / 9);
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
}, tomadas);
await e.fechar();
mkdirSync(join(RAIZ, 'saida/cena360'), { recursive: true });
writeFileSync(join(RAIZ, 'saida/cena360/colisoes.json'), JSON.stringify(resultado, null, 1));
for (const [t, r] of Object.entries(resultado)) {
  console.log(`${t}: ${r.comprimento_m} m, olhos a ${r.olhos_ao_piso_m.join('–')} m do piso, folga do corpo ${r.folga_minima_corpo_m} m, cabeça ${r.folga_minima_cabeca_m} → ${r.problemas.length} problema(s)`);
  for (const p of r.problemas.slice(0, 12)) console.log('   ', JSON.stringify(p));
}
