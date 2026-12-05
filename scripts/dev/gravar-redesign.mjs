// Gravação do percurso Central → Manutenções → Central no tamanho do iPhone 13, com o movimento ligado
// (abertura na primeira vez, peça viajando do cartão ao cabeçalho e de volta), e o quadro que aparece com
// "reduzir movimento". Mesmos dados fictícios das capturas (rode antes `npm run mes-ficticio` e
// `node scripts/dev/vitrine-iphone.mjs --so-dados`, com o Supabase LOCAL e o app em http://127.0.0.1:8360/v2/).
//
//   node scripts/dev/gravar-redesign.mjs
//
// Grava em saida/redesign/gravacao/: central-manutencoes-central.mp4 (H.264) e movimento-reduzido.png.
// É uma gravação do navegador Chromium em emulação de iPhone, em tempo real; a abertura da maquete é um vídeo
// pré-renderizado (a arte não é desenhada em 3D no aparelho).
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { CONTAS_TESTE } from '../../tests/apoio.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const BASE = 'http://127.0.0.1:8360/v2/';
const SAIDA = new URL('../../saida/redesign/gravacao/', import.meta.url).pathname;
const BRUTO = SAIDA + 'bruto/';
const IPHONE = { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function pronto(pg) {
  await pg.waitForFunction(() => { const t = document.querySelector('#tela'); return t && t.dataset.rota === (location.hash || '#/'); }, null, { timeout: 15000 });
  await pg.evaluate(() => Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((ok) => { i.onload = i.onerror = ok; })))));
}

const navegador = await chromium.launch({ args: ['--lang=pt-BR'] });
try {
  rmSync(BRUTO, { recursive: true, force: true });
  mkdirSync(BRUTO, { recursive: true });

  // 1) Entra uma vez (a sessão fica guardada) para a gravação começar já na Central, sem a tela de login.
  const login = await navegador.newContext({ ...IPHONE, reducedMotion: 'reduce' });
  const pl = await login.newPage();
  await pl.goto(BASE);
  await pl.fill('input[name=usuario]', CONTAS_TESTE.sindico.login);
  await pl.fill('input[name=senha]', CONTAS_TESTE.sindico.senha);
  await pl.click('button[type=submit]');
  await pronto(pl);
  await pl.addStyleTag({ content: '*{caret-color:transparent}' });
  await pl.waitForTimeout(400);
  await pl.screenshot({ path: SAIDA + 'movimento-reduzido.png' });
  const sessao = await login.storageState();
  await login.close();

  // 2) Gravação com o movimento ligado: primeira abertura da Central nesta aba.
  const ctx = await navegador.newContext({ ...IPHONE, reducedMotion: 'no-preference', storageState: sessao,
    recordVideo: { dir: BRUTO, size: { width: 780, height: 1328 } } });
  const pg = await ctx.newPage();
  await pg.goto(BASE);
  await pronto(pg);
  // A abertura dura cerca de 0,7 s; espera terminar e deixa a Central parada um instante, como alguém lendo.
  await pg.waitForFunction(() => !document.querySelector('video.maquete-abertura'), null, { timeout: 6000 }).catch(() => {});
  await espera(1600);
  // Rola até o cartão de Manutenções e toca nele uma vez.
  const cartao = pg.locator('[data-teste="cartao-manutencoes"]');
  for (let i = 0; i < 6 && (await cartao.boundingBox()).y > 260; i++) { await pg.mouse.wheel(0, 120); await espera(120); }
  await espera(900);
  const q = await pg.locator('[data-teste="cartao-manutencoes"] .dado-principal').boundingBox();
  await pg.touchscreen.tap(q.x + q.width / 2, q.y + q.height / 2);
  await pronto(pg);
  await espera(2200);
  await pg.locator('[data-teste="voltar-central"]').tap();
  await pronto(pg);
  await espera(2000);
  await ctx.close();

  // 3) WebM do Playwright → MP4 (H.264), que abre no iPhone e em qualquer computador.
  const webm = readdirSync(BRUTO).find((f) => f.endsWith('.webm'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', BRUTO + webm, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'slow',
    '-movflags', '+faststart', SAIDA + 'central-manutencoes-central.mp4']);
  rmSync(BRUTO, { recursive: true, force: true });
  console.log('gravação:', SAIDA + 'central-manutencoes-central.mp4');
  console.log('quadro com movimento reduzido:', SAIDA + 'movimento-reduzido.png');
} finally {
  await navegador.close();
}
