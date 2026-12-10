// Renders de câmera casada: cada câmera recuperada de uma foto do ensaio de drone (pose já no sistema do projeto, ver
// scripts/fotos-drone/cameras.py) renderizada com a MESMA posição, orientação, distância focal e proporção, sem lente.
//   node scripts/cena360/casadas.mjs <cameras.json> <pasta-saida> [--tema nublado] [--largura 1600] [--n 96]
//     → <saida>/<id>.png (id com ':' trocado por '-'), na proporção da foto
// O "3D anterior" é este mesmo script rodado numa cópia do repositório no commit anterior (git worktree), com o tema
// de luz da comparação acrescentado só ao módulo de luz — geometria e materiais ficam os daquela versão.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { abrirEstudio } from './estudio.mjs';

const args = process.argv.slice(2);
const opc = (n, p) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : p);
const [arqCameras, saida] = args;
const TEMA = opc('tema', 'nublado'), L = Number(opc('largura', '1600')), N = Number(opc('n', '96'));
const cameras = JSON.parse(readFileSync(arqCameras, 'utf8'));
mkdirSync(saida, { recursive: true });
const e = await abrirEstudio({ largura: L, altura: Math.round(L / (cameras[0]?.aspecto ?? 16 / 9)) });
for (const c of cameras) {
  const arq = join(saida, `${c.id.replace(':', '-')}.png`);
  if (existsSync(arq)) continue;
  const A = Math.round(L / c.aspecto);
  const t0 = Date.now();
  const png = await e.png({ tema: TEMA, tomada: 'livre', t: 0, formato: 'paisagem', l: L, a: A, n: N,
    pose: { pos: c.pos, alvo: c.alvo, cima: c.cima, fov: c.fov, desvio: c.desvio?.some((v) => Math.abs(v) > 1e-4) ? c.desvio : undefined, perto: 0.5, longe: 4000, vinheta: 0 } });
  writeFileSync(arq, png);
  console.log(`${c.id}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
await e.fechar();
