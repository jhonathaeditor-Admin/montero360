// Gravações curtas da rodada das salas (dados FICTÍCIOS, Supabase local, `npm run dev` no ar), em tempo real:
//   1. Central já girada → clique direto em Administrativo → arco até a sala, porta, pouso legível → ação "Contratos";
//   2. Central girada para outro lado → Manutenções (antiga TELECOM, base da zeladora) → pouso → ação "Equipamentos";
//   3. Jurídico: B3 · 204 pela busca (antes de trocar) e uma unidade da face oposta (B3 · 203, fundos) pela busca.
//   node scripts/dev/gravar-salas.mjs [--tema claro|escuro] [--computador] [--alta]
// Grava em saida/gravacao/ (WebM do Playwright → MP4 H.264 a partir do primeiro quadro da Central) com o roteiro e os
// tempos medidos (clique → primeiro movimento, clique → controles tocáveis, clique → pouso) no .json ao lado.
// Aparelho: iPhone 13 emulado (390 × 664 pt) ou computador 1440 × 900; Chromium sem GPU (SwiftShader) — o 3D em alta
// aqui é bem mais lento que num aparelho com GPU; os tempos do modo leve dependem de rede/disco local.
import { createRequire } from 'node:module';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { CONTAS_TESTE } from '../../tests/apoio.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const RAIZ = new URL('../../', import.meta.url).pathname;
const SAIDA = join(RAIZ, 'saida/gravacao');
const args = process.argv.slice(2);
const tema = args.includes('--tema') ? args[args.indexOf('--tema') + 1] : 'claro';
const computador = args.includes('--computador'), alta = args.includes('--alta');
mkdirSync(SAIDA, { recursive: true });

const aparelho = computador ? { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } : { ...devices['iPhone 13'] };
// a gravação do Playwright (e a transmissão de tela do Chromium sem tela) sai em pixels CSS e não amplia: no iPhone o
// vídeo fica no tamanho da tela em pontos (390 × 664), nítido 1:1 — pedir 780 × 1328 só punha a página num canto
const tam = computador ? { width: 1440, height: 900 } : { width: 390, height: 664 };
const navegador = await chromium.launch();
const ctx = await navegador.newContext({ ...aparelho, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', recordVideo: { dir: SAIDA, size: tam } });
await ctx.addInitScript(([t, q]) => {
  localStorage.setItem('m360.tema', t); localStorage.setItem('m360.qualidade', q);
  addEventListener('DOMContentLoaded', () => { // marca de toque visível
    const p = document.createElement('div');
    p.style.cssText = 'position:fixed;z-index:99999;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;background:rgba(255,255,255,.45);border:2px solid rgba(0,0,0,.45);pointer-events:none;opacity:0;transition:opacity .15s';
    document.body.append(p);
    const mostrar = (e) => { p.style.left = `${e.clientX}px`; p.style.top = `${e.clientY}px`; };
    addEventListener('pointerdown', (e) => { mostrar(e); p.style.opacity = '1'; }, true);
    addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') mostrar(e); }, true);
    addEventListener('pointerup', () => { p.style.opacity = '0'; }, true);
  });
}, [tema, alta ? 'alta' : 'leve']);
const pg = await ctx.newPage();
const erros = []; pg.on('pageerror', (e) => erros.push(e.message));
const t0 = Date.now();
const marcas = [], medidas = [];
const marca = (nome) => marcas.push({ nome, s: (Date.now() - t0) / 1000 });
await pg.goto('http://127.0.0.1:8360/v2/');
await pg.fill('input[name=usuario]', CONTAS_TESTE.sindico.login);
await pg.fill('input[name=senha]', CONTAS_TESTE.sindico.senha);
await pg.click('button[type=submit]');
await pg.waitForSelector('[data-teste="palco-360"]', { timeout: 60000 });
if (alta) await pg.waitForFunction(() => document.querySelector('canvas.visor3d') && !document.querySelector('[data-teste="carregando-alta"]'), null, { timeout: 180000 });
else await pg.waitForFunction(() => { const i = document.querySelector('.palco .vista-quadro'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 60000 });
marca('primeiro quadro da Central');
await pg.waitForTimeout(1200);

/** Gira a Central arrastando sobre a área de giro (fração da largura; + para a esquerda). */
async function girar(fracao) {
  const area = await pg.locator('[data-teste="area-giro"]').boundingBox();
  const y = area.y + area.height * 0.22, x0 = area.x + area.width * (fracao > 0 ? 0.85 : 0.15);
  await pg.mouse.move(x0, y); await pg.mouse.down();
  for (let k = 1; k <= 40; k++) { await pg.mouse.move(x0 - area.width * fracao * k / 40, y); await pg.waitForTimeout(30); }
  await pg.mouse.up(); await pg.waitForTimeout(800);
}
/** Clica no acesso do setor e mede: primeiro movimento, controles tocáveis e pouso (foco de leitura acende). */
async function chegarA(setor, rotulo) {
  await pg.evaluate(async () => {
    const { obterPalco } = await import('/v2/js/central360.js');
    window.__m = { t0: performance.now() };
    const cena = document.querySelector('.palco-cena');
    // primeiro movimento: um trecho do modo leve começa a tocar, ou o 3D em alta começa a animar a câmera
    (function f() {
      const v = obterPalco().vista;
      if (cena.dataset.clip || v?._interno?.s?.anim) { window.__m.mov = performance.now(); return; }
      if (performance.now() - window.__m.t0 < 6000) requestAnimationFrame(f);
    })();
  });
  await pg.click(`[data-teste="entrar-${setor}"]`); marca(rotulo);
  await pg.waitForSelector('[data-teste="chegada-setor"] .chegada-acoes a, [data-teste="chegada-setor"] [data-teste^="acao-"]', { timeout: 30000 });
  const controles = await pg.evaluate(() => performance.now() - window.__m.t0);
  await pg.waitForFunction(() => document.querySelector('[data-teste="leitura"]')?.dataset.ativa === 'true', null, { timeout: 30000 }).catch(() => {});
  const pouso = await pg.evaluate(() => performance.now() - window.__m.t0);
  const mov = await pg.evaluate(() => (window.__m.mov ? window.__m.mov - window.__m.t0 : null));
  medidas.push({ setor, primeiro_movimento_ms: mov && Math.round(mov), controles_ms: Math.round(controles), pouso_com_leitura_ms: Math.round(pouso) });
  marca(`${rotulo}: pouso legível`);
}

// 1. Central girada → Administrativo → porta → pouso → ação
await girar(0.42); marca('Central girada');
await chegarA('administrativo', 'Administrativo (clique direto, da vista girada)');
await pg.waitForTimeout(1600);
await pg.locator('[data-teste="acao-contratos"]').first().click(); marca('ação: Contratos');
await pg.waitForTimeout(1800);

// 2. Central girada para outro lado → Manutenções → pouso → ação
await pg.click('a[href="#/"]', { timeout: 5000 }).catch(() => pg.goto('http://127.0.0.1:8360/v2/#/'));
await pg.waitForSelector('[data-teste="entrar-manutencoes"]', { timeout: 30000 }); await pg.waitForTimeout(900);
await girar(-0.55); marca('Central girada (outro lado)');
await chegarA('manutencoes', 'Manutenções — antiga TELECOM (clique direto)');
await pg.waitForTimeout(1600);
await pg.locator('[data-teste="acao-equipamentos"]').first().click(); marca('ação: Equipamentos');
await pg.waitForTimeout(1600);

// 3. Jurídico: B3 · 204 e uma unidade da face oposta (B3 · 203, fundos), pela busca
await pg.goto('http://127.0.0.1:8360/v2/#/s/juridico');
await pg.waitForSelector('[data-teste="busca-apto"]', { timeout: 30000 }); await pg.waitForTimeout(1500);
for (const ap of ['204', '203']) {
  await pg.selectOption('[data-teste="busca-bloco"]', '3'); await pg.waitForTimeout(250);
  await pg.fill('[data-teste="busca-apto"]', ''); await pg.locator('[data-teste="busca-apto"]').pressSequentially(ap, { delay: 110 });
  await pg.click('[data-teste="busca-localizar"]'); marca(`Jurídico: B3 · ${ap}${ap === '203' ? ' (face dos fundos)' : ''}`);
  await pg.waitForSelector('[data-teste="ficha-unidade"].visivel', { timeout: 30000 }); await pg.waitForTimeout(2600);
}
marca('fim');
const video = await pg.video().path();
await ctx.close(); await navegador.close();

const nome = `salas-${computador ? 'computador' : 'iphone'}-${tema}${alta ? '-alta' : ''}`;
const webm = join(SAIDA, `${nome}.webm`);
renameSync(video, webm);
const ini = marcas[0].s;
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(Math.max(0, ini - 0.2)), '-i', webm, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'medium', '-movflags', '+faststart', join(SAIDA, `${nome}.mp4`)]);
const roteiro = marcas.map((m) => ({ ...m, s: +(m.s - ini).toFixed(1) }));
writeFileSync(join(SAIDA, `${nome}.json`), JSON.stringify({
  aparelho: computador ? 'Computador 1440 × 900 (Chromium/Playwright, sem GPU)' : 'iPhone 13 emulado (390 × 664, DPR 3, Chromium/Playwright, sem GPU)',
  tema, qualidade: alta ? '3D em alta' : 'leve', roteiro, medidas, erros,
}, null, 1));
console.log(`${nome}.mp4`, roteiro.map((m) => `${m.s}s ${m.nome}`).join(' · '), JSON.stringify(medidas), erros.length ? `ERROS: ${erros}` : '');
