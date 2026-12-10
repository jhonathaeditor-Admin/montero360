// Confere as câmeras do app contra os volumes do entorno (torres vizinhas, galpão, prédios): câmera dentro de volume
// (+3 m) e visada da câmera ao alvo atravessando volume — respeitando o que a pose já oculta (`ocultar`).
//   node scripts/cena360/conferir-entorno.mjs [--faixas]   (--faixas: trechos de t com problema por tomada)
import { readFileSync } from 'node:fs';
const RAIZ = new URL('../../', import.meta.url).pathname;
const T = await import(RAIZ + 'v2/js/cena/tomadas.mjs');
const dados = JSON.parse(readFileSync(RAIZ + 'v2/cena/dados/condominio.json', 'utf8'));
T.configurarTomadas(dados);
const vols = (dados.drone?.entorno?.predios ?? []).map((p) => {
  const d = p.dir ?? [1, 0], n = [-d[1], d[0]];
  const comp = p.tipo === 'torre' ? 40.77 : p.comp, larg = p.tipo === 'torre' ? 12.17 : p.larg, alt = (p.cumeeira ?? p.altura) + (p.tipo === 'torre' ? 5 : 0.5);
  return { p, d, n, hc: comp / 2, hl: larg / 2, alt, nome: p.tipo === 'torre' ? 'entorno-torres-vizinhas' : 'entorno' };
});
const dentro = (v, [x, y, z], m = 0) => { const rx = x - v.p.x, rz = z - v.p.z; const a = rx * v.d[0] + rz * v.d[1], b = rx * v.n[0] + rz * v.n[1]; return Math.abs(a) <= v.hc + m && Math.abs(b) <= v.hl + m && y <= v.alt + m && y >= -1; };
const nomes = ['orbita', 'explorar', 'juridico', ...[1, 2, 3, 4].flatMap((b) => ['frente', 'fundos'].flatMap((l) => [`juridico-B${b}-${l}`, `juridico-ir-B${b}-${l}`])),
  'chegada-administrativo', 'chegada-manutencoes', 'chegada-financeiro', 'chegada-juridico', 'chegada-obras', 'manutencoes-obras', 'percurso'];
const faixas = process.argv.includes('--faixas');
const problemas = new Map();
for (const formato of ['paisagem', 'retrato']) for (const nome of nomes) {
  for (let i = 0; i <= 60; i++) {
    let p; try { p = T.pose(nome, i / 60, formato, formato === 'paisagem' ? 16 / 9 : 3 / 4); } catch { continue; }
    if (!p?.pos) continue;
    const oc = new Set(p.ocultar ?? []);
    for (const v of vols) {
      if (oc.has(v.nome) || oc.has('entorno')) continue;
      let ruim = dentro(v, p.pos, 3) ? 'câmera dentro/perto' : null;
      if (!ruim) for (let k = 1; k < 40; k++) { const u = k / 40; if (dentro(v, p.pos.map((c, j) => c + (p.alvo[j] - c) * u))) { ruim = 'visada cruza'; break; } }
      if (ruim) { const ch = `${formato} ${nome}`; const r = problemas.get(ch) ?? { t: [], o: new Set() }; r.t.push(i / 60); r.o.add(`${ruim} ${v.p.tipo} (${v.p.x}, ${v.p.z})`); problemas.set(ch, r); }
    }
  }
}
if (!problemas.size) console.log('ok: nenhuma câmera dentro de volume do entorno nem visada cruzando um');
for (const [k, r] of problemas) console.log(k, faixas ? `t ${r.t[0].toFixed(2)}–${r.t.at(-1).toFixed(2)} (${r.t.length} de 61)` : '', [...r.o].join('; '));
process.exit(problemas.size ? 1 : 0);
