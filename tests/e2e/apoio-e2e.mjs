// Apoio aos percursos no navegador (Playwright já instalado no ambiente; nada é baixado).
// Sobe o servidor local do app se ainda não estiver no ar e entra com as contas FICTÍCIAS.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { CONTAS_TESTE } from '../apoio.mjs';

const require = createRequire(import.meta.url);
export const { chromium, devices } = require('playwright');
export const BASE = 'http://127.0.0.1:8360/v2/';
export const IPHONE = devices['iPhone 13'];
export const DESKTOP = { viewport: { width: 1280, height: 860 } };

let servidor = null;
async function noAr() {
  try { return (await fetch(BASE)).ok; } catch { return false; }
}
export async function subirApp() {
  if (await noAr()) return;
  servidor = spawn(process.execPath, [fileURLToPath(new URL('../../scripts/servidor.mjs', import.meta.url))], { stdio: 'ignore', env: process.env });
  for (let i = 0; i < 40; i++) { if (await noAr()) return; await new Promise((ok) => setTimeout(ok, 250)); }
  throw new Error('O servidor do app não subiu.');
}
export function pararApp() { servidor?.kill(); servidor = null; }

let navegador = null;
// Navegador em português do Brasil (campos de data em dd/mm/aaaa e hora em 24 h, como no celular do síndico).
export async function abrirNavegador() {
  navegador ??= await chromium.launch({ args: ['--lang=pt-BR'], env: { ...process.env, LANG: 'pt_BR.UTF-8', LANGUAGE: 'pt_BR' } });
  return navegador;
}
export async function fecharNavegador() { await navegador?.close(); navegador = null; }

// Nova sessão no app: entra pelo nome de usuário (sem e-mail), como a equipe faz.
export async function entrarNoApp(papel, opcoes = DESKTOP, { tema } = {}) {
  const b = await abrirNavegador();
  const ctx = await b.newContext({ ...opcoes, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  if (tema) await ctx.addInitScript((t) => { if (!sessionStorage.getItem('tema-definido')) { localStorage.setItem('m360.tema', t); sessionStorage.setItem('tema-definido', '1'); } }, tema);
  const pg = await ctx.newPage();
  pg.erros = [];
  pg.on('pageerror', (e) => pg.erros.push(e.message));
  await pg.goto(BASE);
  const c = CONTAS_TESTE[papel];
  await pg.fill('input[name=usuario]', c.login);
  await pg.fill('input[name=senha]', c.senha);
  await pg.click('button[type=submit]');
  await pg.waitForSelector('#tela');
  await pronto(pg);
  return pg;
}

export async function pronto(pg) {
  // O app marca #tela com a rota quando termina de desenhá-la.
  await pg.waitForFunction(() => { const t = document.querySelector('#tela'); return t && t.dataset.rota === (location.hash || '#/'); }, null, { timeout: 15000 });
}
export async function ir(pg, rota) {
  // Mesmo endereço: goto não redesenha; o app redesenha num hashchange (como num link para a tela atual).
  if (pg.url() === BASE + rota) await pg.evaluate(() => dispatchEvent(new HashChangeEvent('hashchange')));
  else await pg.goto(BASE + rota);
  await pronto(pg);
}

// Comprovante/nota FICTÍCIOS desenhados no navegador e fotografados (PNG).
export async function imagemFicticia(linhas) {
  const b = await abrirNavegador();
  const pg = await b.newPage({ viewport: { width: 600, height: 380 } });
  await pg.setContent(`<body style="margin:0;font:20px Arial;background:#fff;color:#111;padding:28px">${linhas.map((l) => `<div style="margin:6px 0">${l}</div>`).join('')}<div style="margin-top:18px;color:#a00">DOCUMENTO FICTÍCIO — TESTE</div></body>`);
  const png = await pg.screenshot();
  await pg.close();
  return png;
}

// Escolhe o arquivo pelo botão real da tela (que abre o seletor de arquivo/câmera).
export async function escolherPeloBotao(pg, seletorBotao, arquivo) {
  const [seletor] = await Promise.all([pg.waitForEvent('filechooser'), pg.click(seletorBotao)]);
  await seletor.setFiles(arquivo);
}

// Sem rolagem lateral. No celular emulado, conteúdo largo demais alarga a própria janela (innerWidth cresce),
// então a comparação é com a largura da tela do aparelho, não com innerWidth.
export function semRolagemLateral(pg) {
  return pg.evaluate(() => Math.max(document.documentElement.scrollWidth, window.innerWidth) <= screen.width + 1);
}
