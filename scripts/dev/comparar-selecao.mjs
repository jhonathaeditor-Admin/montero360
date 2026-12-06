// A MESMA seleção do Jurídico (busca Bloco 3 / apto, ficha aberta, modo leve) na versão anterior (rodada 1, servida à
// parte) e na atual, lado a lado: a tela inteira e um recorte ampliado da unidade selecionada.
//   node scripts/dev/comparar-selecao.mjs [--anterior http://127.0.0.1:8361/v2/] [--aparelhos computador,iphone]
//     [--temas claro,escuro] [--unidades 204,203] → saida/comparacao-selecao/ (+ resumo.json)
// B3 · 204 fica na fachada de entrada; B3 · 203, a da face oposta (fundos). A versão anterior é o commit 5047b63
// (branch claude/central-360-r1) servido por scripts/servidor.mjs com PORTA=8361, contra o MESMO Supabase local (dados
// fictícios: o histórico é o mesmo nas duas). A ficha fica no estado em que cada versão a abre (computador: aberta,
// painel lateral; iPhone: folha inferior parcial). Chromium/Playwright sem GPU. Nada é gravado no banco.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONTAS_TESTE } from '../../tests/apoio.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const sharp = require('sharp');
const RAIZ = new URL('../../', import.meta.url).pathname;
const SAIDA = join(RAIZ, 'saida/comparacao-selecao');
mkdirSync(SAIDA, { recursive: true });
const args = process.argv.slice(2);
const ANTERIOR = args.includes('--anterior') ? args[args.indexOf('--anterior') + 1] : 'http://127.0.0.1:8361/v2/';
const ATUAL = 'http://127.0.0.1:8360/v2/';
const APARELHOS = { computador: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, iphone: { ...devices['iPhone 13'], deviceScaleFactor: 2 } };
const BLOCO = 3;
const filtro = (nome, todos) => (args.includes(`--${nome}`) ? args[args.indexOf(`--${nome}`) + 1].split(',') : todos);

/** Entra, abre o Jurídico, busca a unidade e espera a seleção assentar. Devolve a tela, a caixa da seleção e o estado. */
async function quadro(b, base, aparelho, tema, apto) {
  const ctx = await b.newContext({ ...APARELHOS[aparelho], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  await ctx.addInitScript((t) => { localStorage.setItem('m360.tema', t); localStorage.setItem('m360.qualidade', 'leve'); }, tema);
  const pg = await ctx.newPage();
  const erros = [];
  pg.on('pageerror', (e) => erros.push(e.message));
  await pg.goto(base);
  await pg.fill('input[name=usuario]', CONTAS_TESTE.sindico.login);
  await pg.fill('input[name=senha]', CONTAS_TESTE.sindico.senha);
  await pg.click('button[type=submit]');
  await pg.waitForSelector('[data-teste="palco-360"]', { timeout: 60000 });
  await pg.goto(`${base}#/s/juridico`);
  await pg.waitForSelector('[data-teste="busca-apto"]', { timeout: 40000 });
  await pg.waitForFunction(() => !document.querySelector('.palco-cena')?.dataset.clip && !document.querySelector('.vista-video.tocando'), null, { timeout: 30000 }).catch(() => {});
  await pg.selectOption('[data-teste="busca-bloco"]', String(BLOCO));
  await pg.fill('[data-teste="busca-apto"]', apto);
  await pg.click('[data-teste="busca-localizar"]');
  const id = `B${BLOCO}-${apto}`;
  // a seleção: a silhueta (atual) ou a região marcada (anterior); a ficha visível; nenhum trecho tocando
  await pg.waitForFunction((u) => document.querySelector(`[data-teste="silhueta-unidade"][data-unidade="${u}"]`) || document.querySelector('.alvo.unidade.selecionada'), id, { timeout: 60000 });
  await pg.waitForSelector('[data-teste="ficha-unidade"].visivel', { timeout: 30000 });
  await pg.waitForFunction(() => !document.querySelector('.palco-cena')?.dataset.clip && !document.querySelector('.vista-video.tocando'), null, { timeout: 30000 }).catch(() => {});
  await pg.waitForFunction(() => !document.querySelector('.juridico-selecao')?.classList.contains('adquirindo'), null, { timeout: 20000 }).catch(() => {});
  await pg.waitForSelector('[data-teste="historico-lista"], [data-teste="historico-vazio"]', { timeout: 20000 }).catch(() => {});
  await pg.waitForTimeout(1500); // zoom do quadro, entrada da ficha e da etiqueta
  const info = await pg.evaluate(() => {
    const caixa = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return r.width || r.height ? { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom } : null; };
    const uniao = (a, b) => (!a ? b : !b ? a : { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
    const filete = document.querySelector('.juridico-selecao:not([style*="none"]) [data-teste="silhueta-unidade"][d]');
    const oculta = document.querySelector('.juridico-selecao:not([style*="none"]) [data-teste="silhueta-oculta"][d]');
    const etiqueta = document.querySelector('[data-teste="etiqueta-unidade"]:not([hidden])');
    // versão anterior: as faces da unidade marcadas (um polígono por face), sem silhueta nem etiqueta
    const antiga = [...document.querySelectorAll('.alvo.unidade.selecionada')].map(caixa).reduce(uniao, null);
    const ficha = document.querySelector('[data-teste="ficha-unidade"].visivel');
    return {
      selecao: uniao(uniao(caixa(filete), caixa(oculta)), uniao(caixa(etiqueta), antiga)),
      desenho: filete ? 'silhueta' : antiga ? 'regiao' : null, etiqueta: etiqueta?.textContent ?? null,
      ficha: ficha ? (ficha.classList.contains('aberta') ? 'aberta' : 'parcial') : null, fichaCaixa: caixa(ficha),
      titulo: document.querySelector('#ficha-tit')?.textContent.trim() ?? null,
      vista: (document.querySelector('.vista-quadro.sobre.pronto') ?? document.querySelector('.vista-quadro'))?.getAttribute('src') ?? null,
      janela: [innerWidth, innerHeight],
    };
  });
  const png = await pg.screenshot();
  await ctx.close();
  return { png, ...info, erros };
}

/** Recorte ampliado em volta da seleção (px da tela × escala do aparelho), com folga. */
async function recorte(q, dpr) {
  if (!q.selecao) return null;
  const meta = await sharp(q.png).metadata(), m = 48;
  const x = Math.max(0, Math.round((q.selecao.x0 - m) * dpr)), y = Math.max(0, Math.round((q.selecao.y0 - m) * dpr));
  const w = Math.min(meta.width - x, Math.round((q.selecao.x1 - q.selecao.x0 + 2 * m) * dpr)), h = Math.min(meta.height - y, Math.round((q.selecao.y1 - q.selecao.y0 + 2 * m) * dpr));
  return w > 4 && h > 4 ? sharp(q.png).extract({ left: x, top: y, width: w, height: h }).png().toBuffer() : null;
}
const rotulo = (texto, largura) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="34"><rect width="100%" height="100%" fill="#f6f2e9"/>`
  + `<text x="12" y="23" font-family="DejaVu Sans, Arial, sans-serif" font-size="16" font-weight="600" fill="#1d1f25">${texto}</text></svg>`);
/** Antes à esquerda, depois à direita (mesma altura), com uma faixa de rótulo em cima de cada um. */
async function ladoALado(a, n, arquivo, [ra, rn]) {
  let [ma, mn] = [await sharp(a).metadata(), await sharp(n).metadata()];
  const H = Math.max(ma.height, mn.height);
  // recortes de tamanhos diferentes: os dois na mesma altura
  if (ma.height !== H) { a = await sharp(a).resize({ height: H }).png().toBuffer(); ma = await sharp(a).metadata(); }
  if (mn.height !== H) { n = await sharp(n).resize({ height: H }).png().toBuffer(); mn = await sharp(n).metadata(); }
  const W = ma.width + mn.width + 12;
  await sharp({ create: { width: W, height: H + 34, channels: 3, background: '#ffffff' } })
    .composite([{ input: rotulo(ra, ma.width), left: 0, top: 0 }, { input: rotulo(rn, mn.width), left: ma.width + 12, top: 0 },
      { input: a, left: 0, top: 34 }, { input: n, left: ma.width + 12, top: 34 }])
    .png().toFile(join(SAIDA, arquivo));
}

const b = await chromium.launch();
const resumo = [];
const FACES = { 0: 'frente', 1: 'fundos' }; // final par: entrada; ímpar: fundos
for (const apto of filtro('unidades', ['204', '203'])) for (const aparelho of filtro('aparelhos', Object.keys(APARELHOS))) for (const tema of filtro('temas', ['claro', 'escuro'])) {
  const [a, n] = [await quadro(b, ANTERIOR, aparelho, tema, apto), await quadro(b, ATUAL, aparelho, tema, apto)];
  const dpr = APARELHOS[aparelho].deviceScaleFactor ?? 1;
  const nome = `B${BLOCO}-${apto}-${aparelho}-${tema}`;
  await ladoALado(a.png, n.png, `${nome}.png`, ['Antes · versão anterior', 'Depois · versão atual']);
  const [ca, cn] = [await recorte(a, dpr), await recorte(n, dpr)];
  if (ca && cn) await ladoALado(ca, cn, `${nome}-selecao.png`, ['Antes', 'Depois']);
  resumo.push({
    caso: nome, unidade: `B${BLOCO} · ${apto}`, face: FACES[Number(apto) % 2], aparelho, tema, anterior: 'esquerda', atual: 'direita',
    arquivos: [`${nome}.png`, ...(ca && cn ? [`${nome}-selecao.png`] : [])],
    antes: { desenho: a.desenho, ficha: a.ficha, titulo: a.titulo, vista: a.vista, erros: a.erros },
    depois: { desenho: n.desenho, etiqueta: n.etiqueta, ficha: n.ficha, titulo: n.titulo, vista: n.vista, erros: n.erros },
  });
  console.log('✓', nome, `antes: ${a.desenho ?? 'sem seleção'} (ficha ${a.ficha})`, `depois: ${n.desenho ?? 'sem seleção'} ${n.etiqueta ?? ''} (ficha ${n.ficha})`,
    [...a.erros, ...n.erros].length ? `erros: ${[...a.erros, ...n.erros].join(' | ')}` : '');
}
await b.close();
writeFileSync(join(SAIDA, 'resumo.json'), JSON.stringify({ anterior: ANTERIOR, atual: ATUAL, modo: 'leve', bloco: BLOCO, gerado_em: new Date().toISOString(), casos: resumo }, null, 1));
