// Pacote do modo "3D EM ALTA" da Central 360° e a entrada "alta" do manifesto.
//   node scripts/cena360/alta.mjs            empacota, pré-assa as texturas e escreve o manifesto
//   node scripts/cena360/alta.mjs --sem-tex  só empacota (apaga as texturas: passam a ser geradas no navegador)
//   node scripts/cena360/alta.mjs --refazer-tex  refaz as texturas mesmo que as atuais sejam deste código
//
// 1) esbuild: v2/js/cena/visor3d.js → v2/cena/alta/visor3d.min.js (+ pedaços), ESM, minificado, com divisão em
//    pedaços: o estúdio dos setores (pecas.mjs) fica num pedaço à parte, baixado só quando uma chegada de estúdio pede.
//    - Os módulos da cena que usam import.meta.url (ex.: pecas/comum.mjs → v2/fontes/) continuam resolvendo a partir do
//      lugar ORIGINAL deles (v2/js/cena/...), não do pacote. Só o visor resolve a partir do pacote (../dados/).
//    - texturas.mjs ganha um gancho (__definirGancho) para o visor trocar a geração procedural das texturas pelas
//      imagens pré-assadas (abaixo). O arquivo-fonte não muda.
// 2) Texturas pré-assadas: o próprio pacote roda no Chromium sem tela, gera as texturas procedurais (o MESMO código de
//    materiais.mjs/texturas.mjs) e as grava como WebP em v2/cena/alta/tex/ (inteira para o computador, meia resolução
//    para o celular), com um índice. O índice leva a identidade do código que as gerou: se materiais/texturas mudarem
//    sem rodar este script de novo, o visor percebe e volta a gerar tudo no navegador (mais lento, mas certo).
// 3) v2/cena/manifesto.json, chave "alta" (as outras chaves são preservadas):
//      bytes           o que o navegador do COMPUTADOR baixa até o primeiro quadro (pacote + pedaços estáticos + dados
//                      JSON + índice + texturas inteiras)
//      bytes_celular   o mesmo com as texturas em meia resolução (o que o celular baixa)
//      bytes_estudio   pedaços das cenas de estúdio (baixados só na primeira chegada a Administrativo/Financeiro/
//                      Manutenções), sem contar as fontes do app (já em cache)
//      gerado_em, id, arquivos
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, renameSync } from 'node:fs';
import { dirname, extname, join, relative, sep } from 'node:path';

const require = createRequire(import.meta.url);
const RAIZ = new URL('../../', import.meta.url).pathname;
const FONTE = join(RAIZ, 'v2/js/cena/visor3d.js');
const SAIDA = join(RAIZ, 'v2/cena/alta');
const MANIFESTO = join(RAIZ, 'v2/cena/manifesto.json');
const DADOS = join(RAIZ, 'v2/cena/dados/condominio.json');
const semTex = process.argv.includes('--sem-tex'), refazerTex = process.argv.includes('--refazer-tex');
const posix = (p) => p.split(sep).join('/');

// Identidade do código que gera as texturas (e do gancho): muda quando materiais/texturas/three mudam.
const VERSAO_GANCHO = 2;
const identidade = createHash('sha1')
  .update(readFileSync(join(RAIZ, 'v2/js/cena/modelo/texturas.mjs')))
  .update(readFileSync(join(RAIZ, 'v2/js/cena/modelo/materiais.mjs')))
  .update(JSON.parse(readFileSync(join(RAIZ, 'node_modules/three/package.json'), 'utf8')).version)
  .update(String(VERSAO_GANCHO))
  .digest('hex').slice(0, 12);

/** Gancho em texturas.mjs: as quatro funções que geram texturas passam por __gancho quando ele existe. */
function comGancho(fonte) {
  const nomes = ['fbm', 'worley', 'conjunto', 'texturaEscalar'];
  let s = fonte, ok = true;
  for (const n of nomes) {
    const re = new RegExp(`export function ${n}\\(`);
    if (!re.test(s)) { ok = false; break; }
    s = s.replace(re, `function __orig_${n}(`);
  }
  if (!ok) { console.warn('alta: texturas.mjs mudou de forma; sem gancho (texturas geradas no navegador)'); return { fonte, ok: false }; }
  s += `\n// --- gancho do pacote do modo alta (scripts/cena360/alta.mjs) ---
let __gancho = null;
export function __definirGancho(g) { __gancho = g; }
${nomes.map((n) => `export function ${n}(...a) { return __gancho ? __gancho.${n}(__orig_${n}, ...a) : __orig_${n}(...a); }`).join('\n')}
`;
  return { fonte: s, ok: true };
}

let ganchoOk = false;
const plugin = {
  name: 'cena-alta',
  setup(b) {
    b.onLoad({ filter: /[\\/]v2[\\/]js[\\/]cena[\\/].*\.m?js$/ }, (args) => {
      if (args.path === FONTE) return undefined; // o visor resolve a partir do pacote
      let fonte = readFileSync(args.path, 'utf8');
      if (/[\\/]modelo[\\/]texturas\.mjs$/.test(args.path)) { const r = comGancho(fonte); fonte = r.fonte; ganchoOk = r.ok; }
      if (fonte.includes('import.meta.url')) {
        const rel = posix(relative(SAIDA, args.path));
        fonte = fonte.replaceAll('import.meta.url', `new URL(${JSON.stringify(rel)}, import.meta.url).href`);
      }
      return { contents: fonte, loader: 'js', resolveDir: dirname(args.path) };
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------
// 1) pacote. A ENTRADA (visor3d.min.js) é um carregador pequeno gerado aqui: ao ser chamado, ele começa a baixar os
//    dados do condomínio (e o índice das texturas) JÁ, junto com o motor (three + modelo + visor, um pedaço à parte):
//    os dois são precisos para montar a cena. O motor pega essas respostas prontas (globalThis.__visor3dPre) pela URL.
//    O pacote de texturas NÃO é adiantado: medido no Slow 4G, disputar a banda com o motor atrasa a montagem (que é
//    CPU); baixado depois, ele chega durante a montagem e a compilação dos shaders.
const TMP = join(RAIZ, 'v2/cena/.alta-tmp');
const ENTRADA = 'alta:carregador';
const carregador = () => `// Carregador do modo 3D em alta (gerado por scripts/cena360/alta.mjs).
function prebaixar() {
  const mapa = (globalThis.__visor3dPre ??= new Map());
  for (const u of ['../dados/condominio.json', './tex/indice.json']) { const href = new URL(u, import.meta.url).href; if (!mapa.has(href)) mapa.set(href, fetch(href).catch(() => null)); }
}
const motor = () => import(${JSON.stringify(FONTE)});
export async function criarVisor(container, opcoes) { prebaixar(); return (await motor()).criarVisor(container, opcoes); }
export async function capturarTexturas(opcoes) { return (await motor()).capturarTexturas(opcoes); }
export const PASSOS = 60;
`;
async function empacotar() {
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(TMP, { recursive: true });
  const t0 = Date.now();
  const virtual = { name: 'alta-entrada', setup(b) {
    b.onResolve({ filter: /^alta:carregador$/ }, () => ({ path: ENTRADA, namespace: 'alta' }));
    b.onLoad({ filter: /.*/, namespace: 'alta' }, () => ({ contents: carregador(), loader: 'js', resolveDir: dirname(FONTE) }));
  } };
  const r = await build({
    entryPoints: { 'visor3d.min': ENTRADA },
    outdir: TMP,
    bundle: true, format: 'esm', splitting: true, minify: true, target: 'es2020',
    supported: { 'top-level-await': true }, // pecas.mjs carrega as fontes no topo do módulo (todo navegador com módulos ES dinâmicos)
    chunkNames: 'pedaco-[hash]', sourcemap: false, legalComments: 'none', metafile: true, logLevel: 'warning',
    define: { __ALTA_ID__: JSON.stringify(identidade) },
    plugins: [virtual, plugin],
  });
  // Substitui a saída anterior (tex/ fica).
  mkdirSync(SAIDA, { recursive: true });
  for (const f of readdirSync(SAIDA)) if (/\.(m?js|map)$/.test(f)) rmSync(join(SAIDA, f));
  for (const f of readdirSync(TMP)) renameSync(join(TMP, f), join(SAIDA, f));
  rmSync(TMP, { recursive: true, force: true });
  const saidas = Object.fromEntries(Object.entries(r.metafile.outputs).map(([k, v]) => [posix(relative(TMP, join(RAIZ, k))), v]));
  console.log(`pacote em ${Date.now() - t0} ms:`, Object.entries(saidas).map(([k, v]) => `${k} ${(v.bytes / 1024).toFixed(0)} KB`).join(', '));
  return saidas;
}

const saidas = await empacotar();
if (!ganchoOk && !semTex) console.warn('alta: sem gancho de texturas');

// ---------------------------------------------------------------------------------------------------------------
// 2) texturas pré-assadas
const TEX = join(SAIDA, 'tex');
let indice = null;
try { indice = JSON.parse(readFileSync(join(TEX, 'indice.json'), 'utf8')); } catch { /* sem índice */ }
if (indice && (indice.id !== identidade || !indice.pacotes || refazerTex)) indice = null;
if (semTex || !ganchoOk) {
  rmSync(TEX, { recursive: true, force: true });
  indice = null;
} else if (indice) {
  console.log(`texturas: as atuais (${indice.gerado_em}) já são deste código — mantidas (--refazer-tex para refazer)`);
} else {
  const t1 = Date.now();
  const { chromium } = require('playwright');
  const nav = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const pag = await nav.newPage();
    const erros = [];
    pag.on('pageerror', (e) => erros.push(e.message));
    pag.on('console', (m) => { if (m.type() === 'error') console.log('[alta/chromium]', m.text()); });
    const ORIGEM = 'http://alta.local/';
    const TIPOS = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp', '.html': 'text/html' };
    await pag.route(`${ORIGEM}**`, (rota) => {
      const u = new URL(rota.request().url());
      if (u.pathname === '/') return rota.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body></body>' });
      const arq = join(RAIZ, decodeURIComponent(u.pathname));
      if (!arq.startsWith(join(RAIZ, 'v2')) || !existsSync(arq) || !statSync(arq).isFile()) return rota.fulfill({ status: 404, body: '' });
      return rota.fulfill({ status: 200, contentType: TIPOS[extname(arq)] ?? 'application/octet-stream', body: readFileSync(arq) });
    });
    await pag.goto(ORIGEM);
    const res = await pag.evaluate(async () => {
      const m = await import('/v2/cena/alta/visor3d.min.js');
      return m.capturarTexturas();
    });
    if (erros.length) throw new Error(erros.join('\n'));
    if (res.id !== identidade) throw new Error(`identidade do pacote (${res.id}) ≠ ${identidade}`);
    rmSync(TEX, { recursive: true, force: true });
    mkdirSync(TEX, { recursive: true });
    // Um arquivo por resolução com todos os WebP em sequência (o índice guarda [início, tamanho] de cada mapa): um só
    // pedido HTTP em vez de ~80 — na rede do celular a latência de cada pedido pesava mais que os bytes.
    const partes = { cheia: [], meia: [] }, pos = { cheia: 0, meia: 0 };
    const juntar = (res, dataUrl) => { const b = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'); partes[res].push(b); const o = pos[res]; pos[res] += b.length; return [o, b.length]; };
    const texturas = res.texturas.map((t) => ({ px: t.px, mapas: t.mapas.map((m) => ({ canal: m.canal, cheia: juntar('cheia', m.cheia), meia: juntar('meia', m.meia) })) }));
    const pacotes = {};
    for (const r of ['cheia', 'meia']) {
      const b = Buffer.concat(partes[r]), h = createHash('sha1').update(b).digest('hex').slice(0, 10);
      const arquivo = `${r}-${h}.bin`;
      writeFileSync(join(TEX, arquivo), b);
      pacotes[r] = { arquivo, bytes: b.length };
    }
    indice = { id: res.id, cores: res.cores, gerado_em: new Date().toISOString(), pacotes, texturas };
    writeFileSync(join(TEX, 'indice.json'), JSON.stringify(indice));
    const n = indice.texturas.reduce((s, t) => s + t.mapas.length, 0);
    const kb = (k) => (indice.pacotes[k].bytes / 1024).toFixed(0);
    console.log(`texturas: ${indice.texturas.length} conjuntos, ${n} mapas; inteiras ${kb('cheia')} KB, meia resolução ${kb('meia')} KB (${Date.now() - t1} ms)`);
  } finally { await nav.close(); }
}

// Pedaços baixados antes do primeiro quadro: a entrada, o motor (import dinâmico da entrada) e o que eles importam
// estaticamente. O resto (importado dinamicamente pelo motor) é o estúdio dos setores.
const nomeDe = (p) => posix(relative(TMP, join(RAIZ, p)));
function fecho(nomes, kinds) {
  const vistos = new Set(), pilha = [...nomes];
  while (pilha.length) {
    const n = pilha.pop();
    if (vistos.has(n)) continue;
    vistos.add(n);
    for (const i of saidas[n]?.imports ?? []) if (kinds.includes(i.kind) && !i.external) pilha.push(nomeDe(i.path));
  }
  return vistos;
}
const nomeMotor = Object.entries(saidas).find(([, v]) => v.entryPoint && join(RAIZ, v.entryPoint) === FONTE)?.[0];
const estaticos = fecho(['visor3d.min.js', nomeMotor].filter(Boolean), ['import-statement']);
const todos = fecho(['visor3d.min.js'], ['import-statement', 'dynamic-import']);
const dinamicos = [...todos].filter((n) => !estaticos.has(n));
const somar = (lista) => [...lista].reduce((s, n) => s + statSync(join(SAIDA, n)).size, 0);

// ---------------------------------------------------------------------------------------------------------------
// 3) manifesto (só a chave "alta")
const bytesDados = statSync(DADOS).size;
const bytesIndice = indice ? statSync(join(TEX, 'indice.json')).size : 0;
const bytesTex = (k) => (indice ? indice.pacotes[k].bytes : 0);
const bytesPacote = somar(estaticos);
const alta = {
  bytes: bytesPacote + bytesDados + bytesIndice + bytesTex('cheia'),
  bytes_celular: bytesPacote + bytesDados + bytesIndice + bytesTex('meia'),
  bytes_estudio: somar(dinamicos),
  gerado_em: new Date().toISOString(),
  id: identidade,
  partes: { pacote: bytesPacote, dados: bytesDados, texturas: bytesTex('cheia'), texturas_celular: bytesTex('meia'), indice: bytesIndice },
  arquivos: { principal: [...estaticos], motor: nomeMotor, estudio: dinamicos, texturas_pre_assadas: !!indice },
};
let manifesto = {};
try { manifesto = JSON.parse(readFileSync(MANIFESTO, 'utf8')); } catch { /* novo */ }
// relê logo antes de gravar (outro processo pode ter escrito as outras chaves enquanto este rodava)
try { manifesto = JSON.parse(readFileSync(MANIFESTO, 'utf8')); } catch { /* novo */ }
manifesto.alta = alta;
writeFileSync(MANIFESTO, JSON.stringify(manifesto, null, 2) + '\n');
const mb = (b) => `${(b / 1048576).toFixed(2)} MB`;
console.log(`manifesto.alta: computador ${mb(alta.bytes)} · celular ${mb(alta.bytes_celular)} · estúdio ${mb(alta.bytes_estudio)} (pacote ${mb(bytesPacote)}, dados ${mb(bytesDados)})`);
