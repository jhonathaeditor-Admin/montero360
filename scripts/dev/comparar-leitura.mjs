// O MESMO quadro de leitura (pouso de um setor, com título, dado e descrição sobre a cena) na versão anterior
// (rodada 1, servida à parte) e na atual, lado a lado e com um recorte ampliado da área do texto.
//   node scripts/dev/comparar-leitura.mjs [--anterior http://127.0.0.1:8361/v2/] [--aparelhos computador,iphone]
//     [--temas claro,escuro] [--setores financeiro,obras,…] → saida/comparacao-leitura/
// A versão anterior é o commit 5047b63 (branch claude/central-360-r1) servido por scripts/servidor.mjs com PORTA=8361,
// contra o MESMO Supabase local (dados fictícios). Chromium/Playwright sem GPU; modo leve.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONTAS_TESTE } from '../../tests/apoio.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const sharp = require('sharp');
const RAIZ = new URL('../../', import.meta.url).pathname;
const SAIDA = join(RAIZ, 'saida/comparacao-leitura');
mkdirSync(SAIDA, { recursive: true });
const args = process.argv.slice(2);
const ANTERIOR = args.includes('--anterior') ? args[args.indexOf('--anterior') + 1] : 'http://127.0.0.1:8361/v2/';
const ATUAL = 'http://127.0.0.1:8360/v2/';
const APARELHOS = { computador: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, iphone: { ...devices['iPhone 13'], deviceScaleFactor: 2 } };
const SETORES = ['financeiro', 'obras', 'administrativo', 'manutencoes'];
const filtro = (nome, todos) => (args.includes(`--${nome}`) ? args[args.indexOf(`--${nome}`) + 1].split(',') : todos);

async function quadro(b, base, aparelho, tema, setor) {
  const ctx = await b.newContext({ ...APARELHOS[aparelho], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  await ctx.addInitScript((t) => { localStorage.setItem('m360.tema', t); localStorage.setItem('m360.qualidade', 'leve'); }, tema);
  const pg = await ctx.newPage();
  await pg.goto(base);
  await pg.fill('input[name=usuario]', CONTAS_TESTE.sindico.login);
  await pg.fill('input[name=senha]', CONTAS_TESTE.sindico.senha);
  await pg.click('button[type=submit]');
  await pg.waitForSelector('[data-teste="palco-360"]', { timeout: 60000 });
  await pg.goto(`${base}#/s/${setor}`);
  await pg.waitForSelector('[data-teste="chegada-setor"] h1', { timeout: 30000 });
  // pouso: sem trecho tocando, foco de leitura aceso (na versão anterior não existe: espera o mesmo tempo)
  await pg.waitForFunction(() => !document.querySelector('.palco-cena')?.dataset.clip && !document.querySelector('.vista-video.tocando'), null, { timeout: 30000 }).catch(() => {});
  await pg.waitForFunction(() => document.querySelector('[data-teste="leitura"]')?.dataset.ativa === 'true', null, { timeout: 6000 }).catch(() => {});
  await pg.waitForTimeout(900);
  const palco = await pg.locator('[data-teste="palco-360"]').boundingBox();
  const texto = await pg.evaluate(() => {
    const els = [...document.querySelectorAll('[data-teste="chegada-setor"] h1, [data-teste="chegada-setor"] p, [data-teste="chegada-setor"] .dado-principal, [data-teste="chegada-setor"] .tres-valores')].filter((e) => e.getBoundingClientRect().width);
    const r = els.map((e) => e.getBoundingClientRect());
    return r.length ? { x0: Math.min(...r.map((q) => q.left)), y0: Math.min(...r.map((q) => q.top)), x1: Math.max(...r.map((q) => q.right)), y1: Math.max(...r.map((q) => q.bottom)) } : null;
  });
  const png = await pg.screenshot({ clip: palco });
  await ctx.close();
  return { png, palco, texto };
}

const b = await chromium.launch();
const resumo = [];
for (const aparelho of filtro('aparelhos', Object.keys(APARELHOS))) for (const tema of filtro('temas', ['claro', 'escuro'])) for (const setor of filtro('setores', SETORES)) {
  const [a, n] = [await quadro(b, ANTERIOR, aparelho, tema, setor), await quadro(b, ATUAL, aparelho, tema, setor)];
  const dpr = APARELHOS[aparelho].deviceScaleFactor ?? 1;
  const recorte = async (q) => {
    if (!q.texto) return null;
    const m = 24, x = Math.max(0, Math.round((q.texto.x0 - q.palco.x - m) * dpr)), y = Math.max(0, Math.round((q.texto.y0 - q.palco.y - m) * dpr));
    const meta = await sharp(q.png).metadata();
    const w = Math.min(meta.width - x, Math.round((q.texto.x1 - q.texto.x0 + 2 * m) * dpr)), h = Math.min(meta.height - y, Math.round((q.texto.y1 - q.texto.y0 + 2 * m) * dpr));
    return w > 4 && h > 4 ? sharp(q.png).extract({ left: x, top: y, width: w, height: h }).png().toBuffer() : null;
  };
  const nome = `${setor}-${aparelho}-${tema}`;
  const [ma, mn] = [await sharp(a.png).metadata(), await sharp(n.png).metadata()];
  const W = ma.width + mn.width + 12, H = Math.max(ma.height, mn.height);
  await sharp({ create: { width: W, height: H, channels: 3, background: '#ffffff' } })
    .composite([{ input: a.png, left: 0, top: 0 }, { input: n.png, left: ma.width + 12, top: 0 }]).png().toFile(join(SAIDA, `${nome}.png`));
  const [ra, rn] = [await recorte(a), await recorte(n)];
  if (ra && rn) {
    const [qa, qn] = [await sharp(ra).metadata(), await sharp(rn).metadata()];
    await sharp({ create: { width: qa.width + qn.width + 12, height: Math.max(qa.height, qn.height), channels: 3, background: '#ffffff' } })
      .composite([{ input: ra, left: 0, top: 0 }, { input: rn, left: qa.width + 12, top: 0 }]).png().toFile(join(SAIDA, `${nome}-texto.png`));
  }
  resumo.push({ caso: nome, anterior: 'esquerda', atual: 'direita' });
  console.log('✓', nome);
}
await b.close();
writeFileSync(join(SAIDA, 'resumo.json'), JSON.stringify({ anterior: ANTERIOR, atual: ATUAL, casos: resumo }, null, 1));
