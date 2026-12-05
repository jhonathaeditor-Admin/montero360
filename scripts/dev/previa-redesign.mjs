// Prévia navegável do redesenho: captura as telas reais do app (dados fictícios, Supabase LOCAL) e mede, no próprio
// DOM, onde ficam os links de cada tela. A página scripts/dev/previa/index.html usa essas medidas para que um toque
// na prévia leve à mesma tela que o app abriria.
//
//   npm run mes-ficticio && node scripts/dev/vitrine-iphone.mjs --so-dados
//   node scripts/dev/previa-redesign.mjs
//
// Grava em saida/redesign/previa/: index.html, telas.json, as imagens (JPEG) e os vídeos de abertura da maquete.
// `--so-pagina` só recopia a página e os extras (antes/depois e gravação), sem capturar de novo.
import { createRequire } from 'node:module';
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { CONTAS_TESTE } from '../../tests/apoio.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const BASE = 'http://127.0.0.1:8360/v2/';
const RAIZ = new URL('../../', import.meta.url).pathname;
const SAIDA = RAIZ + 'saida/redesign/previa/';
const APARELHOS = {
  iphone: { ...devices['iPhone 13'], deviceScaleFactor: 2 },
  computador: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};
// Quem, em que aparelho, a partir de qual tela: a prévia leva a tela inicial e tudo o que ela abre com um toque
// (um nível), mais as telas de setor e o voltar de cada uma.
const ROTEIROS = [
  { papel: 'sindico', aparelho: 'iphone', extras: ['#/s/financeiro', '#/s/administrativo', '#/s/manutencoes', '#/s/juridico', '#/s/obras'] },
  { papel: 'portaria', aparelho: 'iphone', extras: [] },
  { papel: 'sindico', aparelho: 'computador', extras: ['#/s/financeiro', '#/s/administrativo', '#/s/manutencoes', '#/s/juridico', '#/s/obras'], soDiretos: true },
  { papel: 'portaria', aparelho: 'computador', extras: [], soDiretos: true },
];
const TEMAS = ['claro', 'escuro'];

const nomeArquivo = (rota) => (rota.replace(/^#\//, '') || 'inicio').replace(/[^a-z0-9]+/gi, '-').replace(/-+$/, '').slice(0, 60);

async function pronto(pg) {
  await pg.waitForFunction(() => { const t = document.querySelector('#tela'); return t && t.dataset.rota === (location.hash || '#/'); }, null, { timeout: 15000 });
  await pg.waitForLoadState('networkidle');
  await pg.evaluate(() => Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((ok) => { i.onload = i.onerror = ok; })))));
  await pg.waitForTimeout(250);
}

// Mede a tela atual: título, altura do topo fixo, links (com a área tocável real) e, na Central, a caixa da maquete.
function medir() {
  const r = (e) => { const q = e.getBoundingClientRect(); return { x: Math.round(q.left + scrollX), y: Math.round(q.top + scrollY), l: Math.round(q.width), a: Math.round(q.height) }; };
  const links = [];
  const area = (e) => (e.closest('.atalhos') ? 'barra' : e.closest('.topo') ? 'topo' : 'tela');
  for (const a of document.querySelectorAll('#app a[href^="#/"], #app [data-teste="abrir-chamado"]')) {
    if (!a.getClientRects().length) continue;
    const href = a.matches('[data-teste="abrir-chamado"]') ? '#/chamado/novo?foto=1' : a.getAttribute('href');
    const caixa = a.classList.contains('cartao-link') ? a.closest('.cartao') : a; // o cartão inteiro abre o setor
    const ar = area(a);
    const q = r(caixa);
    if (ar === 'barra') { const b = document.querySelector('.atalhos').getBoundingClientRect(), c = caixa.getBoundingClientRect(); q.x = Math.round(c.left - b.left); q.y = Math.round(c.top - b.top); }
    links.push({ href, area: ar, nome: a.getAttribute('aria-label') || a.textContent.trim().replace(/\s+/g, ' ').slice(0, 60), ...q, cartao: caixa !== a });
  }
  const m = document.querySelector('.maquete');
  return {
    titulo: document.querySelector('#tela h1')?.textContent.trim() ?? '',
    topo: Math.round(document.querySelector('.topo')?.getBoundingClientRect().height ?? 0),
    altura: document.documentElement.scrollHeight,
    links,
    maquete: m ? { ...r(m), gradiente: getComputedStyle(m, '::after').backgroundImage } : null,
  };
}

// Junta à prévia o antes/depois (scripts/dev/comparar-redesign.mjs) e a gravação (scripts/dev/gravar-redesign.mjs), se já existirem.
function juntarExtras() {
  copyFileSync(new URL('./previa/index.html', import.meta.url).pathname, SAIDA + 'index.html');
  const R = RAIZ + 'saida/redesign/';
  const jpg = (de, para) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', de, '-q:v', '3', para]);
  mkdirSync(SAIDA + 'comparacao', { recursive: true });
  for (const id of ['central', 'central-escuro', 'portaria', 'portaria-escuro', 'central-desktop', 'central-desktop-escuro', 'portaria-desktop', 'manutencoes', 'financeiro', 'administrativo', 'juridico', 'obras']) {
    if (existsSync(`${R}comparacao/${id}.png`)) jpg(`${R}comparacao/${id}.png`, `${SAIDA}comparacao/${id}.jpg`);
  }
  if (existsSync(R + 'gravacao/central-manutencoes-central.mp4')) copyFileSync(R + 'gravacao/central-manutencoes-central.mp4', SAIDA + 'gravacao.mp4');
  if (existsSync(R + 'gravacao/movimento-reduzido.png')) jpg(R + 'gravacao/movimento-reduzido.png', SAIDA + 'movimento-reduzido.jpg');
}
if (process.argv.includes('--so-pagina')) { juntarExtras(); console.log('página e extras atualizados em', SAIDA); process.exit(0); }

const telas = [];
const navegador = await chromium.launch({ args: ['--lang=pt-BR'] });
try {
  rmSync(SAIDA, { recursive: true, force: true });
  mkdirSync(SAIDA + 'telas', { recursive: true });
  for (const v of ['iphone', 'desktop']) for (const t of TEMAS) copyFileSync(`${RAIZ}v2/arte/maquete-${v}-${t}.mp4`, `${SAIDA}maquete-${v === 'desktop' ? 'computador' : v}-${t}.mp4`);

  for (const roteiro of ROTEIROS) {
    for (const tema of TEMAS) {
      const ctx = await navegador.newContext({ ...APARELHOS[roteiro.aparelho], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', reducedMotion: 'reduce' });
      await ctx.addInitScript((t) => localStorage.setItem('m360.tema', t), tema);
      const pg = await ctx.newPage();
      await pg.goto(BASE);
      await pg.fill('input[name=usuario]', CONTAS_TESTE[roteiro.papel].login);
      await pg.fill('input[name=senha]', CONTAS_TESTE[roteiro.papel].senha);
      await pg.click('button[type=submit]');
      await pronto(pg);
      await pg.addStyleTag({ content: '*{caret-color:transparent!important}' });

      const fila = ['#/'];
      const vistas = new Set();
      for (let i = 0; i < fila.length && i < 24; i++) {
        const rota = fila[i];
        if (vistas.has(rota)) continue;
        vistas.add(rota);
        if (rota !== '#/') { await pg.goto(BASE + rota); await pronto(pg); }
        await pg.evaluate(() => scrollTo(0, 0));
        const id = `${roteiro.aparelho}-${tema}-${roteiro.papel}-${nomeArquivo(rota)}`;
        const tela = { id, papel: roteiro.papel, aparelho: roteiro.aparelho, tema, rota, img: `telas/${id}.jpg`, ...(await pg.evaluate(medir)) };
        // A barra de atalhos (fixa) é fotografada à parte, sobre o fundo liso, e some da foto da página.
        const barra = pg.locator('.atalhos');
        if (await barra.count()) {
          await pg.addStyleTag({ content: '#tela{visibility:hidden}' }).then((h) => h.evaluate((s) => { s.id = 'oculta-tela'; }));
          await barra.screenshot({ path: `${SAIDA}telas/${id}-barra.jpg`, type: 'jpeg', quality: 82 });
          const cx = await barra.boundingBox();
          tela.barra = { img: `telas/${id}-barra.jpg`, x: Math.round(cx.x), y: Math.round(cx.y), largura: Math.round(cx.width), altura: Math.round(cx.height) };
          await pg.evaluate(() => { document.getElementById('oculta-tela')?.remove(); document.querySelector('.atalhos').style.visibility = 'hidden'; });
        }
        await pg.screenshot({ path: `${SAIDA}${tela.img}`, type: 'jpeg', quality: 80, fullPage: true });
        await pg.evaluate(() => { const b = document.querySelector('.atalhos'); if (b) b.style.visibility = ''; });
        telas.push(tela);
        console.log('tela:', id, tela.titulo);
        // Próximas: as que esta tela abre com um toque (só a partir da inicial) e as extras do roteiro.
        if (rota === '#/') {
          const destinos = roteiro.soDiretos ? [] : tela.links.map((l) => l.href);
          for (const d of [...destinos, ...roteiro.extras]) if (!fila.includes(d)) fila.push(d);
        }
      }
      await ctx.close();
    }
  }
  writeFileSync(SAIDA + 'telas.json', JSON.stringify({ gerado: new Date().toISOString(), telas }));
  juntarExtras();
  console.log(`${telas.length} telas em ${SAIDA}`);
} finally {
  await navegador.close();
}
