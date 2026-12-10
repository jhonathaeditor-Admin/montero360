// Vistas de referência da cena com enquadramentos FIXOS e reproduzíveis — para guardar o estado de uma versão antes de
// mexer no modelo (o "3D anterior" das comparações) e renderizar as mesmas vistas depois. As câmeras ficam neste arquivo
// e no índice gravado junto das imagens; qualquer versão do repositório pode ser renderizada de novo com elas.
//   node scripts/cena360/vistas-base.mjs [--temas claro,escuro] [--n 96] [--saida saida/fotos-drone/base]
//     → <saida>/<commit>/<tema>/<id>.png e <saida>/<commit>/indice.json (commit, data, câmeras)
// As provas de câmera casada com as fotos (pose recuperada de cada foto) usam o mesmo estúdio com `pose` livre.
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { abrirEstudio, RAIZ } from './estudio.mjs';

const args = process.argv.slice(2);
const opc = (nome, padrao) => (args.includes(`--${nome}`) ? args[args.indexOf(`--${nome}`) + 1] : padrao);
const TEMAS = opc('temas', 'claro,escuro').split(',');
const N = Number(opc('n', '96'));
const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: RAIZ }).toString().trim();
const SAIDA = join(RAIZ, opc('saida', 'saida/fotos-drone/base'), commit);

export const VISTAS = [
  // implantação inteira, de cima (topo da imagem = topo da prancha F01)
  { id: 'orto', titulo: 'Projeção ortográfica do terreno inteiro', pose: { pos: [44.3, 300, -60], alvo: [44.3, 0, -60], cima: [0, 0, -1], orto: { largura: 140 } }, l: 1400, a: 1400 },
  // órbita (a câmera da Central) em quatro ângulos
  { id: 'orbita-000', titulo: 'Órbita 0° — vista aérea inicial', tomada: 'orbita', t: 0, l: 1600, a: 900 },
  { id: 'orbita-090', titulo: 'Órbita 90°', tomada: 'orbita', t: 0.25, l: 1600, a: 900 },
  { id: 'orbita-180', titulo: 'Órbita 180° — fundos', tomada: 'orbita', t: 0.5, l: 1600, a: 900 },
  { id: 'orbita-270', titulo: 'Órbita 270° — divisa lateral', tomada: 'orbita', t: 0.75, l: 1600, a: 900 },
  // oblíqua de conjunto, mais baixa que a órbita (relação entre os edifícios, beirais e coberturas)
  { id: 'obliqua-conjunto', titulo: 'Oblíqua de conjunto (sudeste, ~45 m)', pose: { pos: [118, 45, -140], alvo: [46, 4, -58], fov: 42 }, l: 1600, a: 900 },
  // as oito faces dos blocos (as vistas do Jurídico)
  ...[1, 2, 3, 4].flatMap((b) => ['frente', 'fundos'].map((f) => ({ id: `B${b}-${f}`, titulo: `Bloco ${b} — ${f}`, tomada: `juridico-B${b}-${f}`, t: 1, l: 1600, a: 900 }))),
  // áreas comuns e garagem
  { id: 'entrada', titulo: 'Entrada: guarita, portões e acesso de pedestres (1,6 m)', pose: { pos: [45.5, 1.6, -117.5], alvo: [47.5, 2.2, -100], fov: 55 }, l: 1600, a: 900 },
  { id: 'passeio', titulo: 'Passeio público e muro frontal', pose: { pos: [18, 1.6, -118.8], alvo: [40, 1.3, -113.6], fov: 55 }, l: 1600, a: 900 },
  { id: 'garagem-fileira', titulo: 'Garagem: fileira coberta (pouso de Obras)', tomada: 'chegada-obras', t: 1, l: 1600, a: 900 },
  { id: 'garagem-alto', titulo: 'Garagem e coberturas das vagas, do alto (~25 m)', pose: { pos: [10, 25, -125], alvo: [46, 0, -95], fov: 45 }, l: 1600, a: 900 },
  { id: 'lazer', titulo: 'Lazer: piscinas, deck, gradil e playground', pose: { pos: [70, 1.6, -96], alvo: [74, 1, -80], fov: 58 }, l: 1600, a: 900 },
  { id: 'lazer-alto', titulo: 'Lazer, do alto (~20 m)', pose: { pos: [92, 20, -110], alvo: [72, 0, -82], fov: 45 }, l: 1600, a: 900 },
  { id: 'tecnica', titulo: 'Área técnica (fundos)', pose: { pos: [64, 5, -24], alvo: [77, 2, -4], fov: 50 }, l: 1600, a: 900 },
  { id: 'altura', titulo: 'Relação de alturas (lateral baixa)', pose: { pos: [140, 6, -60], alvo: [44, 9, -55], fov: 30 }, l: 1600, a: 600 },
];

if (import.meta.url === `file://${process.argv[1]}`) {
  mkdirSync(SAIDA, { recursive: true });
  const e = await abrirEstudio({ largura: 1600, altura: 900 });
  const feitas = [];
  for (const tema of TEMAS) {
    mkdirSync(join(SAIDA, tema), { recursive: true });
    for (const v of VISTAS) {
      const arq = join(SAIDA, tema, `${v.id}.png`);
      if (!existsSync(arq)) {
        const t0 = Date.now();
        const png = await e.png({ tema, tomada: v.tomada ?? 'livre', t: v.t ?? 0, formato: 'paisagem', l: v.l, a: v.a, n: N, ...(v.pose ? { pose: v.pose } : {}) });
        writeFileSync(arq, png);
        console.log(`${tema}/${v.id}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      }
      feitas.push({ tema, ...v, arquivo: `${tema}/${v.id}.png` });
    }
  }
  await e.fechar();
  writeFileSync(join(SAIDA, 'indice.json'), JSON.stringify({ commit, gerado_em: new Date().toISOString(), amostras: N, vistas: feitas }, null, 1));
  console.log(`vistas em ${SAIDA}`);
}
