// Medições da Central 360° no Chromium (Playwright), SEM GPU (WebGL por software). Não representam um iPhone físico.
//   node scripts/dev/medir360.mjs            → saida/medicoes-360.json e .md
// Condições: iPhone 13 emulado (390 × 664, DPR 3) com CPU 4× mais lenta e rede "4G lenta" (150 ms, 1,6 Mbps de
// descida) e "Wi-Fi" (20 ms, 30 Mbps); computador 1440 × 900 sem limitação.
// Medidas: bytes transferidos até o primeiro quadro utilizável da cena, tempo até ele, resposta ao toque (girar → nova
// vista na tela), fluidez do giro arrastado (vistas exibidas e maior intervalo entre quadros), início do vídeo do
// Explorar e, se existir, o carregamento do 3D em alta.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { CONTAS_TESTE } from '../../tests/apoio.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const BASE = 'http://127.0.0.1:8360/v2/';
const REDES = {
  '4g-lenta': { latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 },
  wifi: { latency: 20, downloadThroughput: (30 * 1024 * 1024) / 8, uploadThroughput: (15 * 1024 * 1024) / 8 },
};

async function sessao(navegador, aparelho) {
  const ctx = await navegador.newContext({ ...aparelho, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  const pg = await ctx.newPage();
  await pg.goto(BASE);
  await pg.fill('input[name=usuario]', CONTAS_TESTE.sindico.login);
  await pg.fill('input[name=senha]', CONTAS_TESTE.sindico.senha);
  await pg.click('button[type=submit]');
  await pg.waitForSelector('[data-teste="palco-360"]', { timeout: 30000 });
  return { ctx, pg };
}

async function medir(navegador, nome, aparelho, rede, cpu) {
  const { ctx, pg } = await sessao(navegador, aparelho);
  const cdp = await ctx.newCDPSession(pg);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  if (rede) await cdp.send('Network.emulateNetworkConditions', { offline: false, ...REDES[rede] });
  if (cpu) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  let bytes = 0; const porTipo = {};
  let bytesAlta = 0; const urlDe = new Map();
  cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; if (/\/cena\/(alta|dados)\//.test(urlDe.get(e.requestId) ?? '')) bytesAlta += e.encodedDataLength; });
  cdp.on('Network.responseReceived', (e) => { const t = e.type; porTipo[t] = (porTipo[t] ?? 0) + 1; urlDe.set(e.requestId, e.response.url); });
  // recarrega a Central (sessão já aberta): conta do início da navegação até o primeiro quadro da cena decodificado
  const t0 = Date.now();
  await pg.reload();
  await pg.waitForFunction(() => { const i = document.querySelector('.palco .vista-quadro'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 120000 });
  const primeiroQuadro = Date.now() - t0, bytesPrimeiro = bytes;
  await pg.waitForLoadState('networkidle').catch(() => {});
  // resposta ao toque: botão girar → src da vista muda e decodifica
  const toque = await pg.evaluate(async () => {
    const img = document.querySelector('.palco .vista-quadro'), antes = img.src;
    const t = performance.now();
    document.querySelector('[data-teste="girar-direita"]').click();
    await new Promise((ok) => { const f = () => (img.src !== antes && img.complete ? ok() : requestAnimationFrame(f)); f(); });
    return performance.now() - t;
  });
  // fluidez do giro arrastado (≈ 216° em 1,5 s): vistas exibidas e maior intervalo entre quadros
  const area = await pg.locator('[data-teste="area-giro"]').boundingBox();
  await pg.evaluate(() => { window.__q = []; window.__src = new Set(); const img = document.querySelector('.palco .vista-quadro'); const f = (t) => { window.__q.push(t); window.__src.add(img.src); if (window.__q.length < 400) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  const y = area.y + area.height * 0.25;
  await pg.mouse.move(area.x + area.width * 0.9, y); await pg.mouse.down();
  for (let k = 1; k <= 45; k++) { await pg.mouse.move(area.x + area.width * (0.9 - 0.8 * k / 45), y); await pg.waitForTimeout(33); }
  await pg.mouse.up();
  const giro = await pg.evaluate(() => { const q = window.__q; let maior = 0; for (let i = 1; i < q.length; i++) maior = Math.max(maior, q[i] - q[i - 1]); const dur = q.at(-1) - q[0]; return { quadros: q.length, duracao_ms: Math.round(dur), qps: Math.round((q.length - 1) / (dur / 1000)), maior_intervalo_ms: Math.round(maior), vistas_distintas: window.__src.size }; });
  // Explorar: do toque ao primeiro quadro do vídeo (ou ao quadro final, se o vídeo não existir)
  const explorar = await pg.evaluate(async () => {
    const v = document.querySelector('.palco .vista-video'), t = performance.now();
    document.querySelector('[data-teste="explorar"]').click();
    const r = await Promise.race([new Promise((ok) => v.addEventListener('playing', () => ok('video'), { once: true })), new Promise((ok) => setTimeout(() => ok('sem-video'), 20000))]);
    return { resultado: r, ms: Math.round(performance.now() - t) };
  });
  // 3D em alta: do toque em "Baixar" até a cena interativa na tela (bytes baixados nesse intervalo)
  await pg.waitForTimeout(7000); // fim do Explorar
  const tA = Date.now(); bytesAlta = 0;
  await pg.click('[data-teste="qualidade-alta"]');
  await pg.click('[data-teste="baixar-alta"]');
  await pg.waitForFunction(() => !document.querySelector('[data-teste="carregando-alta"]'), null, { timeout: 300000 }).catch(() => {});
  const modo = await pg.evaluate(() => document.querySelector('.palco').dataset.qualidade);
  const alta = { resultado: modo === 'alta' ? 'carregado' : 'falhou (ficou no leve)', ms: Date.now() - tA, bytes: bytesAlta }; // só o pacote do 3D e os dados da cena
  await ctx.close();
  return { nome, rede: rede ?? 'sem limite', cpu: cpu ? `${cpu}× mais lenta` : 'sem limite', primeiro_quadro_ms: primeiroQuadro, bytes_ate_primeiro_quadro: bytesPrimeiro, bytes_total_central: bytes, toque_ms: Math.round(toque), giro, explorar, alta };
}

const navegador = await chromium.launch();
const resultados = [];
resultados.push(await medir(navegador, 'iPhone 13 (emulado)', devices['iPhone 13'], '4g-lenta', 4));
resultados.push(await medir(navegador, 'iPhone 13 (emulado)', devices['iPhone 13'], 'wifi', 4));
resultados.push(await medir(navegador, 'Computador 1440×900', { viewport: { width: 1440, height: 900 } }, null, null));
await navegador.close();
const kb = (b) => `${(b / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} KB`;
const md = ['# Medições da Central 360° (Chromium/Playwright, sem GPU)', '', `Gerado em ${new Date().toISOString()}. Não equivale a um iPhone físico.`, '',
  '| Aparelho | Rede | CPU | 1º quadro | Bytes até o 1º quadro | Toque → nova vista | Giro: qps / maior intervalo / vistas | Explorar (toque → 1º quadro do vídeo) | 3D em alta (Baixar → cena) |', '|---|---|---|---|---|---|---|---|---|',
  ...resultados.map((r) => `| ${r.nome} | ${r.rede} | ${r.cpu} | ${(r.primeiro_quadro_ms / 1000).toFixed(2)} s | ${kb(r.bytes_ate_primeiro_quadro)} | ${r.toque_ms} ms | ${r.giro.qps} qps / ${r.giro.maior_intervalo_ms} ms / ${r.giro.vistas_distintas} | ${r.explorar.resultado === 'video' ? `${r.explorar.ms} ms` : 'vídeo indisponível'} | ${r.alta.resultado === 'carregado' ? `${(r.alta.ms / 1000).toFixed(1)} s, ${kb(r.alta.bytes)}` : r.alta.resultado} |`),
  '', 'Servidor de desenvolvimento sem compressão (gzip/brotli): numa hospedagem com compressão os scripts chegam menores.'].join('\n');
writeFileSync(new URL('../../saida/medicoes-360.json', import.meta.url), JSON.stringify(resultados, null, 1));
writeFileSync(new URL('../../saida/medicoes-360.md', import.meta.url), md + '\n');
console.log(md);
