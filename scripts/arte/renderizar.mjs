// Renderiza a arte 3D do Montero360 (scripts/arte/cena.mjs) e grava WebP/AVIF/MP4 em v2/arte/.
//
//   npm install --no-save three@0.187.0 sharp@0.35.6 playwright   (uma vez; o Chromium do Playwright precisa de WebGL)
//   node scripts/arte/renderizar.mjs                 # tudo
//   node scripts/arte/renderizar.mjs maquete         # só o que começa com "maquete"
//   node scripts/arte/renderizar.mjs --teste <cena> <tema> [quadro] [largura altura]   # um PNG em saida/arte/
//
// Supersampling: cada quadro é renderizado no dobro do tamanho final e reduzido (antisserrilhado e sombras mais limpas).
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const require = createRequire(import.meta.url);
const RAIZ = new URL('../../', import.meta.url).pathname;
const DESTINO = join(RAIZ, 'v2/arte/');
const TESTE = join(RAIZ, 'saida/arte/');
let chromium, sharp;
try { ({ chromium } = require('playwright')); sharp = require('sharp'); require.resolve('three'); }
catch { console.error('Instale antes: npm install --no-save three@0.187.0 sharp@0.35.6 playwright'); process.exit(1); }
const TRES = join(require.resolve('three').split('/build/')[0], '/');

// ---------- servidor estático mínimo (cena + three.js) ----------
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
const servidor = createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  let arq;
  if (url === '/') arq = null;
  else if (url.startsWith('/three/')) arq = join(TRES, url.slice('/three/'.length));
  else arq = join(RAIZ, 'scripts/arte', url);
  if (url === '/') {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(`<!doctype html><html><head><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
      <script type="module" src="/cena.mjs"></script></head><body style="margin:0"></body></html>`);
  }
  if (!arq || !existsSync(arq)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TIPOS[extname(arq)] ?? 'application/octet-stream' });
  res.end(readFileSync(arq));
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
const BASE = `http://127.0.0.1:${servidor.address().port}/`;

const navegador = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pagina = await navegador.newPage();
pagina.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[cena]', m.text()); });
pagina.on('pageerror', (e) => console.log('[cena] erro:', e.message));
await pagina.goto(BASE);
await pagina.waitForFunction(() => window.pronto === true, null, { timeout: 60000 });

// Fundo da maquete: o mesmo marfim/grafite das superfícies do app, com uma poça de luz suave do lado da luz.
const FUNDOS = { claro: ['#F7F3EA', '#EEE8DC', '#FBF8F1'], escuro: ['#17191F', '#0E0F13', '#22252D'] };
function fundo(tema, l, a) {
  const [c1, c2, luz] = FUNDOS[tema];
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${l}" height="${a}"><defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>
    <radialGradient id="r" cx="0.62" cy="0.38" r="0.6"><stop offset="0" stop-color="${luz}" stop-opacity="0.9"/><stop offset="1" stop-color="${luz}" stop-opacity="0"/></radialGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/><rect width="100%" height="100%" fill="url(#r)"/></svg>`);
}

async function quadro(opcoes, escala = 2) {
  const o = { ...opcoes, largura: opcoes.largura * escala, altura: opcoes.altura * escala };
  const url = await pagina.evaluate((x) => window.renderizar(x), o);
  const png = await sharp(Buffer.from(url.split(',')[1], 'base64')).resize(opcoes.largura, opcoes.altura, { kernel: 'lanczos3' }).png().toBuffer();
  if (opcoes.cena !== 'maquete') return png;
  return sharp(fundo(opcoes.tema, opcoes.largura, opcoes.altura)).composite([{ input: png }]).png().toBuffer();
}

async function gravarImagem(png, nome, { qualidadeWebp = 82, qualidadeAvif = 56 } = {}) {
  mkdirSync(DESTINO, { recursive: true });
  await sharp(png).webp({ quality: qualidadeWebp, alphaQuality: 90, effort: 6, smartSubsample: true }).toFile(join(DESTINO, `${nome}.webp`));
  await sharp(png).avif({ quality: qualidadeAvif, effort: 6, chromaSubsampling: '4:4:4' }).toFile(join(DESTINO, `${nome}.avif`));
}

// Abertura da Central: ~700 ms a 30 quadros/s, terminando exatamente no pôster.
async function gravarAbertura(opcoes, nome, quadros = 21) {
  const pasta = join(TESTE, `quadros-${nome}`);
  rmSync(pasta, { recursive: true, force: true }); mkdirSync(pasta, { recursive: true });
  for (let i = 0; i < quadros; i++) {
    const png = await quadro({ ...opcoes, t: i / (quadros - 1) });
    writeFileSync(join(pasta, `q${String(i).padStart(3, '0')}.png`), png);
    if (i === 0) await gravarImagem(png, `${nome}-inicio`, { qualidadeWebp: 70, qualidadeAvif: 45 });
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', join(pasta, 'q%03d.png'), '-c:v', 'libx264', '-preset', 'slow',
    '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', join(DESTINO, `${nome}.mp4`)]);
}

const TEMAS = ['claro', 'escuro'];
const SETORES = ['administrativo', 'financeiro', 'juridico', 'manutencoes', 'obras'];
const TRABALHOS = [];
for (const tema of TEMAS) {
  TRABALHOS.push({ nome: `maquete-desktop-${tema}`, o: { cena: 'maquete', tema, quadro: 'maquete-desktop', largura: 1280, altura: 440 }, abertura: true });
  TRABALHOS.push({ nome: `maquete-iphone-${tema}`, o: { cena: 'maquete', tema, quadro: 'maquete-iphone', largura: 780, altura: 400 }, abertura: true });
  for (const s of SETORES) {
    TRABALHOS.push({ nome: `peca-${s}-${tema}`, o: { cena: s, tema, quadro: 'peca', largura: 440, altura: 330 } });
    TRABALHOS.push({ nome: `detalhe-${s}-${tema}`, o: { cena: s, tema, quadro: 'detalhe', largura: 360, altura: 200 } });
  }
  TRABALHOS.push({ nome: `portao-${tema}`, o: { cena: 'portao', tema, quadro: 'portao', largura: 520, altura: 200 } });
}

try {
  const args = process.argv.slice(2);
  if (args[0] === '--teste') {
    const [, cena, tema = 'claro', q, l = '800', a = '500', t = '1'] = args;
    mkdirSync(TESTE, { recursive: true });
    const inicio = Date.now();
    const png = await quadro({ cena, tema, quadro: q, largura: Number(l), altura: Number(a), t: Number(t) });
    const arq = join(TESTE, `teste-${cena}-${tema}${q ? `-${q}` : ''}.png`);
    writeFileSync(arq, png);
    console.log(arq, `${((Date.now() - inicio) / 1000).toFixed(1)} s`);
  } else {
    const filtro = args[0];
    for (const j of TRABALHOS.filter((x) => !filtro || x.nome.startsWith(filtro))) {
      const inicio = Date.now();
      if (j.abertura) await gravarAbertura(j.o, j.nome);
      await gravarImagem(await quadro(j.o), j.nome);
      console.log(j.nome, `${((Date.now() - inicio) / 1000).toFixed(1)} s`);
    }
  }
} finally {
  await navegador.close();
  servidor.close();
}
