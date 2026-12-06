// Estúdio da cena-mestre: abre o Chromium sem tela (WebGL por software), carrega a cena e devolve quadros em PNG.
// Usado por renderizar.mjs, exportar.mjs e pelas provas. O servidor HTTP vive dentro deste processo e só atende
// 127.0.0.1 (porta aleatória), e só serve: three.js, os módulos da cena, o app (/app/: câmeras compartilhadas) e — nas
// provas privadas — saida/fontes-privadas.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const require = createRequire(import.meta.url);
export const RAIZ = new URL('../../', import.meta.url).pathname;
const TRES = join(require.resolve('three').split('/build/')[0], '/');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.wasm': 'application/wasm' };

const PAGINA = `<!doctype html><html><head><meta charset="utf-8">
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">import('/cena/principal.mjs').then(() => { window.pronto = true; }).catch((e) => { window.erroCarga = String(e && e.stack || e); });</script>
</head><body style="margin:0;background:#000"></body></html>`;

function servir(privado) {
  return createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGINA); }
    const mapa = [['/three/', TRES], ['/cena/', join(RAIZ, 'scripts/cena360/web/')], ['/dados/', join(RAIZ, 'scripts/cena360/dados/')], ['/app/', join(RAIZ, 'v2/')]];
    if (privado) mapa.push(['/privado/', join(RAIZ, 'saida/fontes-privadas/')]);
    for (const [pre, dir] of mapa) {
      if (!url.startsWith(pre)) continue;
      const arq = normalize(join(dir, url.slice(pre.length)));
      if (!arq.startsWith(dir) || !existsSync(arq) || !statSync(arq).isFile()) break;
      res.writeHead(200, { 'content-type': TIPOS[extname(arq)] ?? 'application/octet-stream' });
      return res.end(readFileSync(arq));
    }
    res.writeHead(404); res.end();
  });
}

/** Abre o estúdio. `privado` libera /privado/ (pranchas) só para as provas de conferência, nunca para o que vai ao app. */
export async function abrirEstudio({ privado = false, largura = 1280, altura = 720 } = {}) {
  const { chromium } = require('playwright');
  const servidor = servir(privado);
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${servidor.address().port}/`;
  const navegador = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--max-old-space-size=6144'] });
  const pagina = await navegador.newPage({ viewport: { width: largura, height: altura } });
  const erros = [];
  pagina.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader|WebGL/i.test(m.text())) console.log('[cena]', m.text()); });
  pagina.on('pageerror', (e) => { erros.push(e.message); console.log('[cena] erro:', e.message); });
  await pagina.goto(base);
  await pagina.waitForFunction(() => window.pronto === true || window.erroCarga, null, { timeout: 120000 });
  const erroCarga = await pagina.evaluate(() => window.erroCarga);
  if (erroCarga) throw new Error('A cena não carregou:\n' + erroCarga);
  return {
    pagina, base, erros,
    /** Chama uma função exportada por principal.mjs (window.cena.<nome>) e devolve o resultado. */
    chamar: (nome, ...args) => pagina.evaluate(([n, a]) => window.cena[n](...a), [nome, args]),
    /** Renderiza e devolve o PNG (Buffer). */
    async png(opcoes) {
      const url = await pagina.evaluate((o) => window.cena.quadro(o), opcoes);
      return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
    },
    async fechar() { await navegador.close(); servidor.close(); },
  };
}
