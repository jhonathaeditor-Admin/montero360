// Capturas para comparar o antes e o depois do redesign com os MESMOS dados fictícios e o mesmo tamanho de tela.
// Rode depois de `npm run mes-ficticio && node scripts/dev/vitrine-iphone.mjs --so-dados` (Supabase LOCAL, `npm run dev`):
//
//   node scripts/dev/capturas-redesign.mjs antes     # com o código anterior
//   node scripts/dev/capturas-redesign.mjs depois    # com o código novo
//
// Grava em saida/redesign/<pasta>/: a primeira tela como o iPhone 13 mostra (barra fixa incluída), a página inteira e
// as vistas de computador. O movimento de abertura é desligado (quadro final) para as capturas serem comparáveis.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { CONTAS_TESTE } from '../../tests/apoio.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const BASE = 'http://127.0.0.1:8360/v2/';
const pasta = process.argv[2];
if (!['antes', 'depois'].includes(pasta)) { console.error('Use: node scripts/dev/capturas-redesign.mjs antes|depois'); process.exit(1); }
const SAIDA = new URL(`../../saida/redesign/${pasta}/`, import.meta.url).pathname;
const IPHONE = { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };
const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };

const indice = [];
let navegador;

async function sessao(papel, { tema = 'claro', aparelho = IPHONE } = {}) {
  navegador ??= await chromium.launch({ args: ['--lang=pt-BR'], env: { ...process.env, LANG: 'pt_BR.UTF-8', LANGUAGE: 'pt_BR' } });
  const ctx = await navegador.newContext({ ...aparelho, reducedMotion: 'reduce' });
  await ctx.addInitScript((t) => localStorage.setItem('m360.tema', t), tema);
  const pg = await ctx.newPage();
  await pg.goto(BASE);
  const c = CONTAS_TESTE[papel];
  await pg.fill('input[name=usuario]', c.login);
  await pg.fill('input[name=senha]', c.senha);
  await pg.click('button[type=submit]');
  await pronto(pg);
  return pg;
}
async function pronto(pg) {
  await pg.waitForFunction(() => { const t = document.querySelector('#tela'); return t && t.dataset.rota === (location.hash || '#/'); },
    null, { timeout: 15000 });
  await pg.waitForLoadState('networkidle');
  await pg.evaluate(() => Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((ok) => { i.onload = i.onerror = ok; })))));
  await pg.waitForTimeout(400);
}
async function ir(pg, rota) { await pg.goto(BASE + rota); await pronto(pg); }

async function capturar(pg, id, titulo, { inteira = true } = {}) {
  await pg.evaluate(() => window.scrollTo(0, 0));
  await pg.waitForTimeout(150);
  await pg.screenshot({ path: `${SAIDA}${id}.png` });
  if (inteira) await pg.screenshot({ path: `${SAIDA}${id}-inteira.png`, fullPage: true });
  indice.push({ id, titulo, tela: `${id}.png`, inteira: inteira ? `${id}-inteira.png` : null });
  console.log('captura:', id);
}

try {
  mkdirSync(SAIDA, { recursive: true });
  let pg = await sessao('portaria');
  await capturar(pg, 'portaria', 'Portaria · iPhone 13 · claro');
  await pg.context().close();

  pg = await sessao('portaria', { tema: 'escuro' });
  await capturar(pg, 'portaria-escuro', 'Portaria · iPhone 13 · escuro');
  await pg.context().close();

  pg = await sessao('sindico');
  await capturar(pg, 'central', 'Central do síndico · iPhone 13 · claro');
  await ir(pg, '#/s/manutencoes');
  await capturar(pg, 'manutencoes', 'Manutenções · iPhone 13 · claro');
  await ir(pg, '#/s/financeiro');
  await capturar(pg, 'financeiro', 'Financeiro · iPhone 13 · claro');
  await ir(pg, '#/s/administrativo');
  await capturar(pg, 'administrativo', 'Administrativo · iPhone 13 · claro');
  await ir(pg, '#/s/juridico');
  await capturar(pg, 'juridico', 'Jurídico · iPhone 13 · claro');
  await ir(pg, '#/s/obras');
  await capturar(pg, 'obras', 'Obras · iPhone 13 · claro');
  await pg.context().close();

  pg = await sessao('sindico', { tema: 'escuro' });
  await capturar(pg, 'central-escuro', 'Central do síndico · iPhone 13 · escuro');
  await pg.context().close();

  pg = await sessao('sindico', { aparelho: DESKTOP });
  await capturar(pg, 'central-desktop', 'Central do síndico · computador 1440 × 900 · claro', { inteira: true });
  await pg.context().close();

  pg = await sessao('sindico', { aparelho: DESKTOP, tema: 'escuro' });
  await capturar(pg, 'central-desktop-escuro', 'Central do síndico · computador 1440 × 900 · escuro', { inteira: false });
  await pg.context().close();

  pg = await sessao('portaria', { aparelho: DESKTOP });
  await capturar(pg, 'portaria-desktop', 'Portaria · computador 1440 × 900 · claro', { inteira: false });
  await pg.context().close();

  writeFileSync(SAIDA + 'indice.json', JSON.stringify(indice, null, 2));
  console.log(`${indice.length} telas em ${SAIDA}`);
} finally {
  await navegador?.close();
}
