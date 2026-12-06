// Prova rápida: renderiza uma tomada (ou uma câmera livre) e grava o PNG.
//   node scripts/cena360/prova.mjs <tomada> <t> <formato> <l> <a> <n> <tema> <saida.png> [pose-json]
// tomada: nome em v2/js/cena/tomadas.mjs, 'estudio-<setor>' (v2/js/cena/pecas.mjs) ou 'livre' com pose-json:
//   '{"pos":[x,y,z],"alvo":[x,y,z],"fov":40}'   ou ortográfica:  '{"pos":[44,300,-60],"alvo":[44,0,-60],"cima":[0,0,-1],"orto":{"largura":130}}'
import { writeFileSync } from 'node:fs';
import { abrirEstudio } from './estudio.mjs';
const [tomada = 'orbita', t = '0', formato = 'paisagem', l = '960', a = '540', n = '8', tema = 'claro', saida = 'prova.png', poseJson] = process.argv.slice(2);
const e = await abrirEstudio({ largura: +l, altura: +a });
const t0 = Date.now();
const qual = tomada.startsWith('estudio-') ? tomada.split('-').slice(0, 2).join('-') : 'condominio';
const resumo = await e.chamar('carregar', tema, qual);
console.log('carregou em', Date.now() - t0, 'ms;', JSON.stringify({ triangulos: resumo?.triangulos, contagem: resumo?.contagem }));
const t1 = Date.now();
const opc = { tema, tomada: tomada === 'livre' ? 'orbita' : tomada, t: +t, formato, l: +l, a: +a, n: +n };
if (poseJson) opc.pose = JSON.parse(poseJson);
writeFileSync(saida, await e.png(opc));
console.log('quadro em', Date.now() - t1, 'ms →', saida);
if (e.erros.length) console.log('erros:', e.erros);
await e.fechar();
