// Confere as emendas do modo leve nas chegadas às salas, quadro a quadro:
//   • 1º quadro de cada arco (chegada-<setor>-de-NN.mp4) × vista NN da órbita (orbita-NN.webp): a mesma pose;
//   • último quadro do arco × 1º quadro do trecho comum (chegada-<setor>.mp4): emenda sem salto;
//   • último quadro do trecho comum × repouso (chegada-<setor>-final.webp);
//   • ligação sala → sala (chegada-<destino>-de-<origem>.mp4): 1º quadro × repouso da origem, último × repouso do destino;
//   • fecho na bancada (manutencoes-obras.mp4): 1º quadro × repouso da base da zeladora;
//   • todos os demais trechos com repouso próprio (Jurídico, Obras, Explorar, Financeiro, juridico-ir-*, fecho):
//     último quadro × <nome>-final.webp.
// Diferença média absoluta (0–255) depois de levar as duas imagens ao mesmo tamanho, e o deslocamento que melhor as
// alinha (±6 px) — um salto de câmera aparece como deslocamento; ruído de amostragem, como diferença sem deslocamento.
//   node scripts/dev/conferir-emendas.mjs → saida/emendas/relatorio.json (+ folhas das piores emendas)
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const RAIZ = new URL('../../', import.meta.url).pathname;
const LEVE = join(RAIZ, 'v2/cena/leve'), SAIDA = join(RAIZ, 'saida/emendas');
mkdirSync(SAIDA, { recursive: true });
const tmp = join(SAIDA, 'tmp'); mkdirSync(tmp, { recursive: true });

const quadro = (mp4, ultimo, arq) => {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...(ultimo ? ['-sseof', '-0.08'] : []), '-i', mp4, '-frames:v', '1', '-update', '1', arq]);
  return arq;
};
const L = 160; // comparação em 160 px de largura (o que importa é a pose, não o ruído)
async function cinza(arq, w, h) { return (await sharp(arq).resize(w, h, { fit: 'fill' }).greyscale().raw().toBuffer()); }
async function comparar(a, b) {
  const m = await sharp(a).metadata(), w = L, h = Math.round(L * m.height / m.width);
  const [A, B] = [await cinza(a, w, h), await cinza(b, w, h)];
  let melhor = { dif: Infinity, dx: 0, dy: 0 };
  for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
    let s = 0, n = 0;
    for (let y = 8; y < h - 8; y++) for (let x = 8; x < w - 8; x++) { s += Math.abs(A[y * w + x] - B[(y + dy) * w + x + dx]); n++; }
    if (s / n < melhor.dif) melhor = { dif: s / n, dx, dy };
  }
  let s0 = 0, n0 = 0; for (let i = 0; i < A.length; i++) { s0 += Math.abs(A[i] - B[i]); n0++; }
  return { dif_media: +(s0 / n0).toFixed(2), deslocamento_px_em_160: [melhor.dx, melhor.dy], dif_alinhada: +melhor.dif.toFixed(2) };
}

const relatorio = [];
for (const tema of ['claro', 'escuro']) for (const formato of ['paisagem', 'retrato']) for (const setor of ['administrativo', 'manutencoes']) {
  const dir = join(LEVE, tema, formato), comum = join(dir, `chegada-${setor}.mp4`);
  if (!existsSync(comum)) { relatorio.push({ tema, formato, setor, falta: 'trecho comum' }); continue; }
  const c0 = quadro(comum, false, join(tmp, `${tema}-${formato}-${setor}-comum-0.png`));
  const c1 = quadro(comum, true, join(tmp, `${tema}-${formato}-${setor}-comum-1.png`));
  const fin = join(dir, `chegada-${setor}-final.webp`);
  if (existsSync(fin)) relatorio.push({ tema, formato, setor, emenda: 'fim do trecho comum × repouso', ...(await comparar(c1, fin)) });
  for (let k = 0; k < 60; k += 5) {
    const nn = String(k).padStart(2, '0'), arco = join(dir, `chegada-${setor}-de-${nn}.mp4`);
    if (!existsSync(arco)) { relatorio.push({ tema, formato, setor, inicio: nn, falta: 'arco' }); continue; }
    const a0 = quadro(arco, false, join(tmp, `${tema}-${formato}-${setor}-${nn}-0.png`));
    const a1 = quadro(arco, true, join(tmp, `${tema}-${formato}-${setor}-${nn}-1.png`));
    const orb = join(dir, `orbita-${nn}.webp`);
    relatorio.push({ tema, formato, setor, inicio: nn, emenda: 'órbita × 1º quadro do arco', ...(await comparar(orb, a0)) });
    relatorio.push({ tema, formato, setor, inicio: nn, emenda: 'fim do arco × 1º quadro do trecho comum', ...(await comparar(a1, c0)) });
  }
}
for (const tema of ['claro', 'escuro']) for (const formato of ['paisagem', 'retrato']) {
  const dir = join(LEVE, tema, formato), rep = (s) => join(dir, `chegada-${s}-final.webp`);
  for (const [orig, dest] of [['administrativo', 'manutencoes'], ['manutencoes', 'administrativo']]) {
    const lig = join(dir, `chegada-${dest}-de-${orig}.mp4`);
    if (!existsSync(lig)) { relatorio.push({ tema, formato, setor: dest, de: orig, falta: 'ligação sala → sala' }); continue; }
    const l0 = quadro(lig, false, join(tmp, `${tema}-${formato}-${dest}-de-${orig}-0.png`)), l1 = quadro(lig, true, join(tmp, `${tema}-${formato}-${dest}-de-${orig}-1.png`));
    relatorio.push({ tema, formato, setor: dest, de: orig, emenda: 'repouso da origem × 1º quadro da ligação', ...(await comparar(rep(orig), l0)) });
    relatorio.push({ tema, formato, setor: dest, de: orig, emenda: 'fim da ligação × repouso do destino', ...(await comparar(l1, rep(dest))) });
  }
  const fecho = join(dir, 'manutencoes-obras.mp4');
  if (existsSync(fecho)) relatorio.push({ tema, formato, setor: 'obras', de: 'manutencoes', emenda: 'repouso da base da zeladora × 1º quadro do fecho', ...(await comparar(rep('manutencoes'), quadro(fecho, false, join(tmp, `${tema}-${formato}-fecho-0.png`)))) });
}
const { readdirSync } = await import('node:fs');
for (const tema of ['claro', 'escuro']) for (const formato of ['paisagem', 'retrato']) {
  const dir = join(LEVE, tema, formato);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.mp4'))) {
    const nome = f.replace(/\.mp4$/, ''), fin = join(dir, `${nome}-final.webp`);
    if (/^chegada-(administrativo|manutencoes)$/.test(nome) || !existsSync(fin)) continue; // as salas já foram acima
    relatorio.push({ tema, formato, setor: nome, emenda: 'último quadro × repouso', ...(await comparar(quadro(join(dir, f), true, join(tmp, `${tema}-${formato}-${nome}-1.png`)), fin)) });
  }
}
writeFileSync(join(SAIDA, 'relatorio.json'), JSON.stringify(relatorio, null, 1));
const medidos = relatorio.filter((r) => r.emenda);
const saltos = medidos.filter((r) => Math.hypot(...r.deslocamento_px_em_160) > 1 || r.dif_alinhada > 6);
console.log(`${medidos.length} emendas medidas, ${relatorio.filter((r) => r.falta).length} faltando; ${saltos.length} acima do limite (deslocamento > 1 px em 160 ou diferença > 6)`);
for (const r of saltos.slice(0, 20)) console.log('  ', JSON.stringify(r));
