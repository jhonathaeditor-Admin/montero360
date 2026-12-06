// Servidor estático de desenvolvimento: serve a raiz do repositório em http://127.0.0.1:8360/
// A versão nova fica em /v2/ (a publicada continua em /index.html, intocada).
// /v2/config.js é gerado na hora com o endereço e a chave pública do Supabase LOCAL.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ambiente } from './dev/ambiente.mjs';

const RAIZ = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PORTA = Number(process.env.PORTA || 8360);
const HOST = process.env.HOST || '127.0.0.1';
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};
// Nunca servir o que não é do app.
const PROIBIDO = /(^|\/)(\.|node_modules\/|supabase\/|scripts\/|tests\/|saida\/|docs\/|package(-lock)?\.json$)/; // saida/ guarda as fontes privadas

let configJs = null;
function gerarConfig() {
  if (configJs) return configJs;
  const { url, anon } = ambiente();
  configJs = `// Gerado pelo servidor de desenvolvimento (Supabase local).\nexport const SUPABASE_URL = ${JSON.stringify(url)};\nexport const SUPABASE_ANON_KEY = ${JSON.stringify(anon)};\n`;
  return configJs;
}

const servidor = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    let caminho = decodeURIComponent(url.pathname);
    if (caminho === '/') { res.writeHead(302, { location: '/v2/' }); res.end(); return; }
    if (caminho === '/v2/config.js') {
      const js = gerarConfig();
      res.writeHead(200, { 'content-type': TIPOS['.js'], 'cache-control': 'no-store' });
      res.end(js);
      return;
    }
    if (caminho.endsWith('/')) caminho += 'index.html';
    const relativo = normalize(caminho).replace(/^([/\\])+/, '');
    const arquivo = join(RAIZ, relativo);
    if (!arquivo.startsWith(RAIZ + sep) || PROIBIDO.test(relativo.split(sep).join('/'))) { res.writeHead(404); res.end('Não encontrado'); return; }
    const info = await stat(arquivo).catch(() => null);
    if (!info?.isFile()) { res.writeHead(404); res.end('Não encontrado'); return; }
    res.writeHead(200, { 'content-type': TIPOS[extname(arquivo).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
    res.end(await readFile(arquivo));
  } catch (e) {
    if (!res.headersSent) res.writeHead(500);
    res.end('Erro');
    console.error(e.message);
  }
});

servidor.listen(PORTA, HOST, () => console.log(`Montero360 (desenvolvimento): http://${HOST}:${PORTA}/v2/`));
