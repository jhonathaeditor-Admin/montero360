// Gravação curta da Central 360° (dados FICTÍCIOS, Supabase local, `npm run dev` no ar):
//   primeiro quadro da Central → giro do condomínio → entrada direta no Financeiro → gesto lateral até o Jurídico →
//   localização de uma unidade (busca e ficha) → Manutenções → Obras (passagem metal → viga → fileira coberta).
//   node scripts/dev/gravar360.mjs [--tema claro|escuro] [--computador]
// Grava em saida/gravacao/ (WebM do Playwright → MP4 H.264, cortado a partir do primeiro quadro da Central).
// Aparelho: iPhone 13 emulado (390 × 664 pt, como o Safari com barras) ou computador 1440 × 900; Chromium sem GPU.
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
const computador = args.includes('--computador');
mkdirSync(SAIDA, { recursive: true });

const aparelho = computador ? { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } : { ...devices['iPhone 13'] };
const tam = computador ? { width: 1440, height: 900 } : { width: 390 * 2, height: 664 * 2 };
const navegador = await chromium.launch();
const ctx = await navegador.newContext({ ...aparelho, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', recordVideo: { dir: SAIDA, size: tam } });
await ctx.addInitScript((t) => {
  localStorage.setItem('m360.tema', t); localStorage.setItem('m360.qualidade', 'leve');
  // marca de toque visível na gravação
  addEventListener('DOMContentLoaded', () => {
    const p = document.createElement('div');
    p.style.cssText = 'position:fixed;z-index:99999;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;background:rgba(255,255,255,.45);border:2px solid rgba(0,0,0,.45);pointer-events:none;opacity:0;transition:opacity .15s';
    document.body.append(p);
    const mostrar = (e) => { p.style.left = `${e.clientX}px`; p.style.top = `${e.clientY}px`; };
    addEventListener('pointerdown', (e) => { mostrar(e); p.style.opacity = '1'; }, true);
    addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') mostrar(e); }, true);
    addEventListener('pointerup', () => { p.style.opacity = '0'; }, true);
  });
}, tema);
const pg = await ctx.newPage();
const t0 = Date.now();
const marcas = [];
const marca = (nome) => marcas.push({ nome, s: (Date.now() - t0) / 1000 });
await pg.goto('http://127.0.0.1:8360/v2/');
await pg.fill('input[name=usuario]', CONTAS_TESTE.sindico.login);
await pg.fill('input[name=senha]', CONTAS_TESTE.sindico.senha);
await pg.click('button[type=submit]');
await pg.waitForFunction(() => { const i = document.querySelector('.palco .vista-quadro'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 60000 });
marca('primeiro quadro da Central');
await pg.waitForTimeout(1800);

// giro arrastado (≈ 200°) e volta por botão
const area = await pg.locator('[data-teste="area-giro"]').boundingBox();
const y = area.y + area.height * 0.22;
await pg.mouse.move(area.x + area.width * 0.85, y); await pg.mouse.down();
for (let k = 1; k <= 60; k++) { await pg.mouse.move(area.x + area.width * (0.85 - 0.7 * k / 60), y); await pg.waitForTimeout(30); }
await pg.mouse.up(); marca('giro'); await pg.waitForTimeout(900);
await pg.click('[data-teste="girar-direita"]'); await pg.waitForTimeout(700);
await pg.locator('[data-teste="area-giro"]').focus(); await pg.keyboard.press('Home'); await pg.waitForTimeout(900);

// entrada direta (sem Explorar)
await pg.click('[data-teste="entrar-financeiro"]'); marca('entrada direta no Financeiro');
await pg.waitForSelector('.corpo-setor.pronto', { timeout: 30000 }); await pg.waitForTimeout(1600);

// gesto lateral: Financeiro → Jurídico
const ex = await pg.locator('[data-teste="area-exploracao"]').boundingBox();
const ye = ex.y + ex.height * 0.22;
await pg.mouse.move(ex.x + ex.width * 0.85, ye); await pg.mouse.down();
for (let k = 1; k <= 14; k++) { await pg.mouse.move(ex.x + ex.width * (0.85 - 0.7 * k / 14), ye); await pg.waitForTimeout(16); }
await pg.mouse.up(); marca('gesto lateral → Jurídico');
await pg.waitForSelector('[data-teste="busca-apto"]', { timeout: 30000 }); await pg.waitForTimeout(1500);

// Jurídico: localizar a unidade 304 do bloco 3 (busca) → câmera ao bloco e à face → ficha parcial → expandir
await pg.selectOption('[data-teste="busca-bloco"]', '3'); await pg.waitForTimeout(300);
await pg.locator('[data-teste="busca-apto"]').pressSequentially('204', { delay: 120 }); await pg.waitForTimeout(300);
await pg.click('[data-teste="busca-localizar"]'); marca('Jurídico: busca B3-204 (unidade com histórico fictício)');
await pg.waitForSelector('[data-teste="ficha-unidade"].visivel', { timeout: 30000 }); await pg.waitForTimeout(2200);
if (!computador) { await pg.click('[data-teste="ficha-expandir"]'); await pg.waitForTimeout(1600); await pg.click('[data-teste="ficha-expandir"]'); await pg.waitForTimeout(900); }
await pg.click('[data-teste="ficha-fechar"]'); await pg.waitForTimeout(600);

// Manutenções → Obras
await pg.click('[data-teste="setor-proximo"]'); marca('Manutenções');
await pg.waitForSelector('.corpo-setor.pronto', { timeout: 30000 }); await pg.waitForTimeout(1500);
await pg.click('[data-teste="setor-proximo"]'); marca('Manutenções → Obras');
await pg.waitForSelector('[data-teste="chegada-setor"].entrou', { timeout: 30000 }); await pg.waitForTimeout(2500);
marca('fim');
const video = await pg.video().path();
await ctx.close(); await navegador.close();

const nome = `central360-${computador ? 'computador' : 'iphone'}-${tema}`;
const webm = join(SAIDA, `${nome}.webm`);
renameSync(video, webm);
const ini = marcas[0].s;
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(Math.max(0, ini - 0.2)), '-i', webm, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'medium', '-movflags', '+faststart', join(SAIDA, `${nome}.mp4`)]);
const roteiro = marcas.map((m) => ({ ...m, s: +(m.s - ini).toFixed(1) }));
writeFileSync(join(SAIDA, `${nome}.json`), JSON.stringify({ aparelho: computador ? 'Computador 1440 × 900 (Chromium)' : 'iPhone 13 emulado (390 × 664, DPR 3, Chromium/Playwright)', tema, qualidade: 'leve', roteiro }, null, 1));
console.log(`${nome}.mp4`, roteiro.map((m) => `${m.s}s ${m.nome}`).join(' · '));
