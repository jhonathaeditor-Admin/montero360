// Prévia navegável da Central 360° SEM servidor: o próprio app (v2/) roda no navegador e as respostas do banco vêm de
// uma gravação feita no Supabase LOCAL com dados FICTÍCIOS (mês fictício + vitrine). Nada é gravado na prévia.
//
//   1. supabase local no ar, `npm run mes-ficticio && node scripts/dev/vitrine-iphone.mjs --so-dados`, `npm run dev`
//   2. node scripts/dev/previa360.mjs            (grava e monta em saida/previa360/)
//      node scripts/dev/previa360.mjs --so-montar (só recopia os arquivos, reaproveitando a gravação)
//   A página de entrada (entrega360.mjs) leva o que já estiver em saida/: renders mestres, gravações (saida/gravacao/:
//   salas-*-claro da rodada 2 e central360-*-claro da rodada 1), pares antes/depois (saida/comparacao-leitura/ e
//   saida/comparacao-selecao/: rodar antes scripts/dev/comparar-leitura.mjs e comparar-selecao.mjs) e a câmera C.
//
// O que funciona na prévia: navegar por tudo o que foi visitado na gravação (Central, setores, abas, registros), girar
// o condomínio, Explorar, chegadas, gesto lateral, qualidade Leve/Alta, Jurídico (busca e toque; histórico das unidades
// gravadas). Escritas (enviar documento, abrir chamado, salvar) respondem "prévia: nada é gravado".
import { createRequire } from 'node:module';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONTAS_TESTE } from '../../tests/apoio.mjs';
import { montarEntrega } from './entrega360.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const RAIZ = new URL('../../', import.meta.url).pathname;
const SAIDA = join(RAIZ, 'saida/previa360');
const GRAVACAO = join(RAIZ, 'saida/previa360-gravacao.json');
const BASE = 'http://127.0.0.1:8360/v2/';
const soMontar = process.argv.includes('--so-montar');
const HOST_PREVIA = 'https://previa.montero360.invalid';

async function gravar() {
  const navegador = await chromium.launch();
  const ctx = await navegador.newContext({ ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  const pg = await ctx.newPage();
  // descobre o endereço do Supabase local pelo config.js entregue pelo servidor de desenvolvimento
  const cfg = await (await fetch(BASE + 'config.js')).text();
  const urlSb = /SUPABASE_URL = "([^"]+)"/.exec(cfg)[1];
  const respostas = new Map();
  await pg.route(`${urlSb}/**`, async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const resp = await route.fetch();
    const corpo = await resp.body();
    const tipo = resp.headers()['content-type'] ?? '';
    const chave = `${req.method()} ${u.pathname}${u.search} ${req.method() === 'GET' ? '' : (req.postData() ?? '')}`;
    if (!u.pathname.startsWith('/auth/v1/token') && !/^(PATCH|DELETE)$/.test(req.method())) {
      respostas.set(chave, { status: resp.status(), tipo, intervalo: resp.headers()['content-range'] ?? null,
        corpo: /json|text/.test(tipo) ? corpo.toString('utf8') : corpo.toString('base64'), b64: !/json|text/.test(tipo) });
    }
    await route.fulfill({ response: resp, body: corpo });
  });
  await pg.goto(BASE);
  await pg.fill('input[name=usuario]', CONTAS_TESTE.sindico.login);
  await pg.fill('input[name=senha]', CONTAS_TESTE.sindico.senha);
  await pg.click('button[type=submit]');
  await pg.waitForSelector('#tela');
  const pronto = () => pg.waitForFunction(() => { const t = document.querySelector('#tela'); return t && t.dataset.rota === (location.hash || '#/'); }, null, { timeout: 20000 }).catch(() => {});
  const visitados = new Set(), fila = ['#/', '#/s/administrativo', '#/s/financeiro', '#/s/juridico', '#/s/manutencoes', '#/s/obras'];
  const proibido = /sair|config|nova|novo|enviar|editar|fechar|exportar/;
  while (fila.length && visitados.size < 140) {
    const rota = fila.shift();
    if (visitados.has(rota) || proibido.test(rota)) continue;
    visitados.add(rota);
    await pg.goto(BASE + rota); await pronto(); await pg.waitForTimeout(700);
    const links = await pg.$$eval('a[href^="#/"]', (as) => as.map((a) => a.getAttribute('href')));
    for (const l of links) if (!visitados.has(l) && (l.split('/').length <= 4)) fila.push(l);
  }
  // Jurídico: a ficha de todas as unidades com ocorrência e de duas sem ocorrência (busca real)
  await pg.goto(BASE + '#/s/juridico?aba=unidades'); await pronto(); await pg.waitForTimeout(800);
  // unidades com ocorrência: da resposta da visão m360_v_unidades_ocorrencias já gravada (independe do texto da tela)
  const visao = [...respostas.entries()].find(([k]) => k.startsWith('GET /rest/v1/m360_v_unidades_ocorrencias?select=*'))?.[1];
  const unidades = visao ? JSON.parse(visao.corpo).map((u) => [String(u.bloco), String(u.apto)]) : [];
  console.log(`unidades com ocorrência: ${unidades.map((u) => u.join('-')).join(', ') || 'nenhuma'}`);
  await pg.goto(BASE + '#/s/juridico'); await pronto();
  // a busca entra depois da chegada da câmera
  await pg.waitForSelector('[data-teste="busca-apto"]', { timeout: 30000 }).catch(() => console.log('ATENÇÃO: busca do Jurídico não apareceu'));
  for (const [b, a] of [...unidades, ['4', '305'], ['1', '808'], ['2', '101']]) {
    if (!(await pg.$('[data-teste="busca-apto"]'))) break;
    const antes = respostas.size;
    await pg.selectOption('[data-teste="busca-bloco"]', b); await pg.fill('[data-teste="busca-apto"]', a); await pg.click('[data-teste="busca-localizar"]');
    await pg.waitForSelector('[data-teste="historico-lista"], [data-teste="historico-vazio"]', { timeout: 15000 }).catch(() => {});
    await pg.waitForTimeout(600);
    console.log(`  ${b}-${a}: +${respostas.size - antes} respostas`);
  }
  const sessao = await pg.evaluate(() => localStorage.getItem('m360.sessao'));
  await navegador.close();
  // a sessão gravada é do banco local; na prévia os tokens são substituídos (nada é validado)
  const s = JSON.parse(sessao);
  // só o mínimo para o cliente reconhecer a sessão (sem identities nem user_metadata)
  const usuario = { id: s.user.id, aud: s.user.aud, role: s.user.role, email: 'sindico@previa.invalid', app_metadata: s.user.app_metadata ?? {}, user_metadata: {} };
  const g = { gravado_em: new Date().toISOString(), rotas: [...visitados], usuario, respostas: Object.fromEntries(respostas) };
  writeFileSync(GRAVACAO, JSON.stringify(g));
  console.log(`gravação: ${respostas.size} respostas, ${visitados.size} telas`);
}

const INTERCEPTADOR = (usuario) => `// Prévia sem servidor: responde às chamadas do app com a gravação (dados fictícios). Nada é gravado.
(() => {
  const HOST = ${JSON.stringify(HOST_PREVIA)};
  const agora = Math.floor(Date.now() / 1000);
  const usuario = ${JSON.stringify(usuario)};
  try { localStorage.setItem('m360.sessao', JSON.stringify({ access_token: 'previa', token_type: 'bearer', expires_in: 315360000, expires_at: agora + 315360000, refresh_token: 'previa', user: usuario })); } catch {}
  let G = null;
  const carregar = () => (G ??= fetch('previa-dados.json').then((r) => r.json()));
  const resp = (status, corpo, tipo = 'application/json', extra = {}) => new Response(corpo, { status, headers: { 'content-type': tipo, ...extra } });
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const original = window.fetch.bind(window);
  window.fetch = async (entrada, init = {}) => {
    const url = entrada instanceof Request ? entrada.url : String(entrada);
    if (!url.startsWith(HOST)) return original(entrada, init);
    const u = new URL(url), metodo = (init.method ?? (entrada instanceof Request ? entrada.method : 'GET')).toUpperCase();
    const cab = new Headers(init.headers ?? (entrada instanceof Request ? entrada.headers : undefined));
    const objeto = /vnd\.pgrst\.object/.test(cab.get('accept') ?? '');
    const corpo = typeof init.body === 'string' ? init.body : '';
    if (u.pathname === '/auth/v1/user') return resp(200, JSON.stringify(usuario));
    if (u.pathname === '/auth/v1/token') return resp(200, JSON.stringify({ access_token: 'previa', token_type: 'bearer', expires_in: 315360000, expires_at: agora + 315360000, refresh_token: 'previa', user: usuario }));
    if (u.pathname.startsWith('/auth/v1/')) return resp(200, '{}');
    const g = await carregar();
    // consulta gravada exatamente igual; senão, vazio (nunca o resultado de outra consulta)
    const busca = u.search.replace(/token=[\\w.-]+/g, 'token=previa');
    const r = g.respostas[\`\${metodo} \${u.pathname}\${busca} \${metodo === 'GET' ? '' : corpo}\`]
      ?? (u.pathname.startsWith('/rest/v1/rpc/') ? Object.entries(g.respostas).find(([k]) => k.startsWith(\`POST \${u.pathname} \`))?.[1] : null);
    if (r) return resp(r.status, r.b64 ? b64(r.corpo) : r.corpo, r.tipo || 'application/json', r.intervalo ? { 'content-range': r.intervalo } : {});
    if (metodo === 'GET' || metodo === 'HEAD') {
      if (objeto) return resp(406, JSON.stringify({ code: 'PGRST116', details: 'The result contains 0 rows', hint: null, message: 'JSON object requested, multiple (or no) rows returned' }));
      return resp(200, '[]', 'application/json', { 'content-range': '*/0' });
    }
    return resp(400, JSON.stringify({ code: 'PREVIA', message: 'Prévia: nada é gravado. No app de desenvolvimento esta ação funciona.' }));
  };
  // se o navegador não guardar a sessão, a tela de entrada aparece já preenchida (qualquer senha entra na prévia)
  new MutationObserver(() => {
    const u = document.querySelector('input[name=usuario]'), s = document.querySelector('input[name=senha]');
    if (!u || u.dataset.previa) return;
    u.dataset.previa = '1'; u.value = 'sindico'; if (s) s.value = 'previa';
    const n = document.createElement('p'); n.textContent = 'Prévia: toque em Entrar (dados fictícios).'; n.style.cssText = 'font-size:.875rem;opacity:.75;margin:8px 0 0';
    u.closest('form')?.append(n);
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
`;

function montar() {
  const g = JSON.parse(readFileSync(GRAVACAO, 'utf8'));
  rmSync(SAIDA, { recursive: true, force: true });
  mkdirSync(SAIDA, { recursive: true });
  for (const d of ['css', 'js', 'fontes', 'icones', 'arte', 'cena']) if (existsSync(join(RAIZ, 'v2', d))) cpSync(join(RAIZ, 'v2', d), join(SAIDA, 'v2', d), { recursive: true });
  // nada de arquivos de teste/perfil do 3D na prévia
  rmSync(join(SAIDA, 'v2/cena/alta/_perfil.js'), { force: true });
  // só WebP na arte antiga (o visualizador de artefatos não revisa AVIF para compartilhar fora da organização)
  const arteJs = join(SAIDA, 'v2/js/arte.js');
  const arteSrc = readFileSync(arteJs, 'utf8');
  if (!arteSrc.includes('function fonte(modelo, tipo, media) {\n')) throw new Error('arte.js mudou: revisar o filtro de AVIF da prévia');
  writeFileSync(arteJs, arteSrc.replace('function fonte(modelo, tipo, media) {\n', "function fonte(modelo, tipo, media) {\n  if (tipo === 'image/avif') return null; // prévia: só WebP\n"));
  for (const f of readdirSync(join(SAIDA, 'v2/arte'))) if (f.endsWith('.avif')) rmSync(join(SAIDA, 'v2/arte', f));
  // Só o que o app carrega: os módulos da cena chegam empacotados no 3D em alta (unidades/projeção ficam soltos) e a
  // arte antiga de maquete, peças e portão não é mais usada (o visualizador de artefatos limita 512 arquivos).
  for (const d of ['v2/js/cena/modelo', 'v2/js/cena/pecas']) rmSync(join(SAIDA, d), { recursive: true, force: true });
  for (const f of ['v2/js/cena/pecas.mjs', 'v2/js/cena/tomadas.mjs', 'v2/js/cena/visor3d.js']) rmSync(join(SAIDA, f), { force: true });
  for (const f of readdirSync(join(SAIDA, 'v2/arte'))) if (/^(maquete|peca|portao)-/.test(f)) rmSync(join(SAIDA, 'v2/arte', f));
  // 3D em alta sem as texturas pré-assadas (pacotes .bin não são servidos pelo visualizador de artefatos): o visor
  // gera as mesmas texturas no navegador. O tamanho anunciado no aviso desconta os pacotes.
  const TEX = join(SAIDA, 'v2/cena/alta/tex');
  if (existsSync(TEX)) {
    const indice = JSON.parse(readFileSync(join(TEX, 'indice.json'), 'utf8'));
    const manArq = join(SAIDA, 'v2/cena/manifesto.json'), man = JSON.parse(readFileSync(manArq, 'utf8'));
    if (man.alta && indice.pacotes) {
      man.alta.bytes -= indice.pacotes.cheia?.bytes ?? 0;
      man.alta.bytes_celular -= indice.pacotes.meia?.bytes ?? 0;
      man.alta.texturas_pre_assadas = false;
      writeFileSync(manArq, JSON.stringify(man, null, 1));
    }
    rmSync(TEX, { recursive: true, force: true });
  }
  cpSync(join(RAIZ, 'v2/manifest.webmanifest'), join(SAIDA, 'v2/manifest.webmanifest'));
  mkdirSync(join(SAIDA, 'vendor'), { recursive: true });
  for (const f of ['supabase.js', 'jszip.js', 'pdf-lib.js']) cpSync(join(RAIZ, 'vendor', f), join(SAIDA, 'vendor', f));
  writeFileSync(join(SAIDA, 'v2/config.js'), `export const SUPABASE_URL = ${JSON.stringify(HOST_PREVIA)};\nexport const SUPABASE_ANON_KEY = 'previa';\nexport const AMBIENTE = 'teste';\n`);
  writeFileSync(join(SAIDA, 'v2/previa.js'), INTERCEPTADOR(g.usuario));
  // URLs assinadas do armazenamento local: o token (JWT do banco local) vira 'previa' nas chaves e nos corpos
  const semToken = (t) => t.replace(/token=[\w.-]+/g, 'token=previa');
  const respostas = Object.fromEntries(Object.entries(g.respostas).map(([k, r]) => [semToken(k), r.b64 ? r : { ...r, corpo: semToken(r.corpo) }]));
  writeFileSync(join(SAIDA, 'v2/previa-dados.json'), JSON.stringify({ respostas }));
  let html = readFileSync(join(RAIZ, 'v2/index.html'), 'utf8');
  html = html.replace('<link rel="stylesheet" href="css/app.css">', '<script src="previa.js"></script>\n<link rel="stylesheet" href="css/app.css">');
  // aviso permanente: prévia com dados fictícios
  html = html.replace('</body>', '<div style="position:fixed;right:8px;bottom:calc(var(--atalhos-h, 0px) + 8px + env(safe-area-inset-bottom));z-index:30;font:600 11px/1.3 system-ui,sans-serif;padding:3px 8px;border-radius:999px;background:#c2410c;color:#fff;pointer-events:none">Prévia · dados fictícios · nada é gravado</div>\n</body>');
  writeFileSync(join(SAIDA, 'v2/index.html'), html);
  // página de entrada: abrir a Central, renders mestres, gravações, antes/depois e câmera C (sem material privado)
  return montarEntrega(SAIDA).then((r) => {
    // o visualizador de artefatos aceita até 512 arquivos: avisa (não corta nada) quando a prévia passa disso
    const contar = (d) => readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? contar(join(d, e.name)) : 1), 0);
    const n = contar(SAIDA);
    if (n > 512) console.warn(`ATENÇÃO: a prévia tem ${n} arquivos (o visualizador de artefatos aceita até 512): v2/cena/leve tem ${contar(join(SAIDA, 'v2/cena/leve'))}`);
    return r;
  }).then((r) => console.log(`prévia montada em ${SAIDA} (${Object.keys(g.respostas).length} respostas gravadas; entrada: ${r.mestres} mestres, ${r.videos} gravações, ${r.comparacoes} imagens antes/depois${r.percurso ? ', percurso' : ''})`));
}

if (!soMontar) await gravar();
await montar();
