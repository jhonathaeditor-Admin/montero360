// Vídeo curto do modelo revisado (revisão pelas fotos de drone): a órbita inteira (as 60 vistas do modo leve, 6° cada,
// fundidas a 24 qps) e, sem corte, a aproximação até a Administração (arco a partir da vista 0 + trecho comum até a
// sala). Só renders do modelo — nenhuma foto. Um vídeo por tema e formato.
//   node scripts/dev/video-orbita.mjs [--tema claro|escuro] [--formato paisagem|retrato]
//   → saida/gravacao/orbita-aproximacao-<tema>-<formato>.mp4
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const RAIZ = new URL('../../', import.meta.url).pathname;
const args = process.argv.slice(2);
const opc = (n, p) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : p);
const TEMAS = opc('tema') ? [opc('tema')] : ['claro', 'escuro'];
const FORMATOS = opc('formato') ? [opc('formato')] : ['paisagem', 'retrato'];
const SAIDA = join(RAIZ, 'saida/gravacao');
mkdirSync(SAIDA, { recursive: true });
const ff = (a) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a]);

for (const tema of TEMAS) for (const formato of FORMATOS) {
  const dir = join(RAIZ, 'v2/cena/leve', tema, formato);
  const orb = Array.from({ length: 60 }, (_, i) => join(dir, `orbita-${String(i).padStart(2, '0')}.webp`));
  const arco = join(dir, 'chegada-administrativo-de-00.mp4'), comum = join(dir, 'chegada-administrativo.mp4');
  if (!orb.every(existsSync) || !existsSync(arco) || !existsSync(comum)) { console.log(`(pulado ${tema}/${formato}: falta render do modo leve)`); continue; }
  const [l, a] = formato === 'paisagem' ? [1280, 720] : [540, 720];
  const tmp = join(SAIDA, `.tmp-${tema}-${formato}`); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  // órbita: 0 → 59 → 0 (volta completa), 6 vistas por segundo fundidas a 24 qps (~10 s)
  const lista = [...orb, orb[0]].map((f) => `file '${f}'\nduration 0.1667`).join('\n') + `\nfile '${orb[0]}'\n`;
  writeFileSync(join(tmp, 'orbita.txt'), lista);
  ff(['-f', 'concat', '-safe', '0', '-i', join(tmp, 'orbita.txt'), '-vf', `scale=${l}:${a},minterpolate=fps=24:mi_mode=blend,format=yuv420p`, '-c:v', 'libx264', '-crf', '20', join(tmp, '1.mp4')]);
  for (const [k, f] of [[2, arco], [3, comum]]) ff(['-i', f, '-vf', `scale=${l}:${a},fps=24,format=yuv420p`, '-c:v', 'libx264', '-crf', '20', '-an', join(tmp, `${k}.mp4`)]);
  writeFileSync(join(tmp, 'tudo.txt'), [1, 2, 3].map((k) => `file '${join(tmp, `${k}.mp4`)}'`).join('\n'));
  const out = join(SAIDA, `orbita-aproximacao-${tema}-${formato}.mp4`);
  ff(['-f', 'concat', '-safe', '0', '-i', join(tmp, 'tudo.txt'), '-c', 'copy', '-movflags', '+faststart', out]);
  rmSync(tmp, { recursive: true, force: true });
  console.log('✓', out);
}
