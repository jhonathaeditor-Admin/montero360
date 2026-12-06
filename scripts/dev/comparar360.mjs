// Leve × 3D em alta na MESMA câmera: captura a cena do app no modo leve (quadro pré-renderizado) e no 3D interativo,
// sem a interface por cima, e mede a coerência — deslocamento de enquadramento (posição/escala), exposição (luminância
// média) e balanço de cor (R − B) — além de montar uma folha lado a lado com a diferença.
//   supabase local + `npm run dev` no ar;  node scripts/dev/comparar360.mjs  → saida/comparacao-360/
// Chromium sem GPU (WebGL por software): o 3D em alta aqui é o mesmo código do aparelho, mas não o mesmo desempenho.
// Resultado de referência (claro): deslocamento 0 px nos quatro casos, correlação de bordas 0,98–0,996.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONTAS_TESTE } from '../../tests/apoio.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const sharp = require('sharp');
const RAIZ = new URL('../../', import.meta.url).pathname;
const SAIDA = join(RAIZ, 'saida/comparacao-360');
mkdirSync(SAIDA, { recursive: true });
const BASE = 'http://127.0.0.1:8360/v2/';

const CASOS = [
  { id: 'central-computador', aparelho: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, rota: '#/' },
  { id: 'central-iphone', aparelho: { ...devices['iPhone 13'], deviceScaleFactor: 2 }, rota: '#/' },
  { id: 'obras-computador', aparelho: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, rota: '#/s/obras' },
  { id: 'juridico-computador', aparelho: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, rota: '#/s/juridico' },
];
const SO_CENA = `body *{visibility:hidden!important}.palco-cena,.palco-cena *{visibility:visible!important}.palco-cena .q-carregando{visibility:hidden!important}`;

async function capturar(pg) {
  const css = await pg.addStyleTag({ content: SO_CENA });
  const caixa = await pg.locator('.palco-cena').boundingBox();
  const png = await pg.screenshot({ clip: caixa });
  await css.evaluate((n) => n.remove());
  return png;
}

/** Cinza reduzido (largura 240) para medir deslocamento e diferença. */
async function cinza(png, l = 240) {
  const { data, info } = await sharp(png).resize(l).greyscale().raw().toBuffer({ resolveWithObject: true });
  return { d: data, l: info.width, a: info.height };
}
async function medias(png) {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let r = 0, g = 0, b = 0; const n = info.width * info.height;
  for (let i = 0; i < data.length; i += 3) { r += data[i]; g += data[i + 1]; b += data[i + 2]; }
  r /= n; g /= n; b /= n;
  return { lum: 0.2126 * r + 0.7152 * g + 0.0722 * b, rb: r - b };
}
/** Melhor deslocamento (±10 px na escala reduzida) entre as bordas das duas imagens, e a diferença média nele. */
function alinhamento(A, B) {
  const borda = (I) => { const e = new Float32Array(I.l * I.a); for (let y = 1; y < I.a - 1; y++) for (let x = 1; x < I.l - 1; x++) { const k = y * I.l + x; e[k] = Math.abs(I.d[k + 1] - I.d[k - 1]) + Math.abs(I.d[k + I.l] - I.d[k - I.l]); } return e; };
  const ea = borda(A), eb = borda(B);
  let melhor = { dx: 0, dy: 0, c: -Infinity };
  for (let dy = -10; dy <= 10; dy++) for (let dx = -10; dx <= 10; dx++) {
    let s = 0, sa = 0, sb = 0;
    for (let y = 12; y < A.a - 12; y += 1) for (let x = 12; x < A.l - 12; x += 1) { const a = ea[y * A.l + x], b = eb[(y + dy) * A.l + x + dx]; s += a * b; sa += a * a; sb += b * b; }
    const c = s / Math.sqrt(sa * sb || 1);
    if (c > melhor.c) melhor = { dx, dy, c };
  }
  let dif = 0, n = 0;
  for (let y = 12; y < A.a - 12; y++) for (let x = 12; x < A.l - 12; x++) { dif += Math.abs(A.d[y * A.l + x] - B.d[y * A.l + x]); n++; }
  return { ...melhor, diferenca_media: dif / n };
}

const navegador = await chromium.launch();
const resultados = [];
for (const c of CASOS) {
  const ctx = await navegador.newContext({ ...c.aparelho, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  await ctx.addInitScript(() => { localStorage.setItem('m360.tema', 'claro'); localStorage.setItem('m360.qualidade', 'leve'); });
  const pg = await ctx.newPage();
  await pg.goto(BASE);
  await pg.fill('input[name=usuario]', CONTAS_TESTE.sindico.login);
  await pg.fill('input[name=senha]', CONTAS_TESTE.sindico.senha);
  await pg.click('button[type=submit]');
  await pg.waitForFunction(() => { const i = document.querySelector('.palco .vista-quadro'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 60000 });
  if (c.rota !== '#/') {
    await pg.evaluate((r) => { location.hash = r; }, c.rota);
    await pg.waitForSelector('[data-teste="chegada-setor"].entrou', { timeout: 60000 });
  }
  await pg.waitForTimeout(2500);
  const leve = await capturar(pg);
  await pg.click('[data-teste="qualidade-alta"]');
  await pg.click('[data-teste="baixar-alta"]');
  await pg.waitForFunction(() => !document.querySelector('[data-teste="carregando-alta"]'), null, { timeout: 180000 });
  const modo = await pg.evaluate(() => document.querySelector('.palco').dataset.qualidade);
  if (modo !== 'alta') { resultados.push({ caso: c.id, erro: '3D em alta não carregou' }); await ctx.close(); continue; }
  // o visor acumula alguns quadros parado; espera estabilizar
  await pg.waitForTimeout(6000);
  const alta = await capturar(pg);
  const [mL, mA] = await Promise.all([medias(leve), medias(alta)]);
  const [gL, gA] = await Promise.all([cinza(leve), cinza(alta)]);
  const al = alinhamento(gL, gA);
  const escala = (await sharp(leve).metadata()).width / gL.l;
  const r = { caso: c.id, rota: c.rota, tamanho: `${(await sharp(leve).metadata()).width}×${(await sharp(leve).metadata()).height}`,
    deslocamento_px: [+(al.dx * escala).toFixed(1), +(al.dy * escala).toFixed(1)], correlacao_bordas: +al.c.toFixed(3),
    luminancia: { leve: +mL.lum.toFixed(1), alta: +mA.lum.toFixed(1), razao: +(mA.lum / mL.lum).toFixed(3) },
    balanco_r_menos_b: { leve: +mL.rb.toFixed(1), alta: +mA.rb.toFixed(1) }, diferenca_media_cinza: +al.diferenca_media.toFixed(1) };
  resultados.push(r);
  // folha: leve | alta | diferença
  const meta = await sharp(leve).metadata(), L = Math.min(900, meta.width), A = Math.round(L * meta.height / meta.width);
  const [a1, a2] = await Promise.all([sharp(leve).resize(L, A).toBuffer(), sharp(alta).resize(L, A).toBuffer()]);
  const d1 = await sharp(a1).greyscale().raw().toBuffer(), d2 = await sharp(a2).greyscale().raw().toBuffer();
  const dif = Buffer.alloc(d1.length); for (let i = 0; i < d1.length; i++) dif[i] = Math.min(255, Math.abs(d1[i] - d2[i]) * 3);
  const difPng = await sharp(dif, { raw: { width: L, height: A, channels: 1 } }).png().toBuffer();
  await sharp({ create: { width: L * 3 + 20, height: A, channels: 3, background: '#111' } })
    .composite([{ input: a1, left: 0, top: 0 }, { input: a2, left: L + 10, top: 0 }, { input: difPng, left: 2 * L + 20, top: 0 }]).png().toFile(join(SAIDA, `${c.id}.png`));
  console.log(`${c.id}: deslocamento ${r.deslocamento_px.join(', ')} px · bordas ${r.correlacao_bordas} · luminância ${r.luminancia.leve} × ${r.luminancia.alta} · R−B ${r.balanco_r_menos_b.leve} × ${r.balanco_r_menos_b.alta}`);
  await ctx.close();
}
await navegador.close();
writeFileSync(join(SAIDA, 'comparacao.json'), JSON.stringify({ navegador: 'Chromium (Playwright), WebGL por software', tema: 'claro', resultados }, null, 1));
