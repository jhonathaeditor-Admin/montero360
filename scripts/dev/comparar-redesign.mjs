// Folhas de comparação "antes | depois" a partir de saida/redesign/antes e saida/redesign/depois
// (gerados por scripts/dev/capturas-redesign.mjs com os mesmos dados e o mesmo tamanho de tela).
//
//   node scripts/dev/comparar-redesign.mjs
//
// Grava saida/redesign/comparacao/<tela>.png, uma imagem por tela, lado a lado e na mesma escala.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const RAIZ = new URL('../../saida/redesign/', import.meta.url).pathname;
const SAIDA = RAIZ + 'comparacao/';
mkdirSync(SAIDA, { recursive: true });

const depois = JSON.parse(readFileSync(RAIZ + 'depois/indice.json', 'utf8'));
const dataURL = (arq) => `data:image/png;base64,${readFileSync(arq).toString('base64')}`;

const navegador = await chromium.launch();
try {
  const pg = await navegador.newPage({ deviceScaleFactor: 1 });
  for (const t of depois) {
    for (const [sufixo, arqDepois] of [['', t.tela], ['-inteira', t.inteira]]) {
      if (!arqDepois) continue;
      const a = RAIZ + 'antes/' + arqDepois, d = RAIZ + 'depois/' + arqDepois;
      if (!existsSync(a)) continue;
      const desktop = t.id.includes('desktop');
      const largura = desktop ? 1440 : 390; // as duas na mesma escala da tela (CSS px)
      const escala = desktop ? 0.62 : 1;
      await pg.setViewportSize({ width: Math.round(largura * escala * 2 + 72), height: 400 });
      await pg.setContent(`<!doctype html><meta charset="utf-8"><style>
        body{margin:0;padding:20px 24px 24px;background:#E9E4D8;font:600 15px/1.3 system-ui,sans-serif;color:#1D1F25}
        h1{font-size:15px;margin:0 0 12px;font-weight:600;color:#55565c}
        .par{display:flex;gap:24px;align-items:flex-start}
        figure{margin:0;width:${Math.round(largura * escala)}px}
        figcaption{margin:0 0 8px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:#55565c}
        img{display:block;width:100%;border-radius:${desktop ? 6 : 18}px;box-shadow:0 1px 3px rgba(0,0,0,.18)}
      </style><h1>${t.titulo}${sufixo ? ' · página inteira' : ' · primeira tela'}</h1>
      <div class="par"><figure><figcaption>Antes (e074606)</figcaption><img src="${dataURL(a)}"></figure>
      <figure><figcaption>Depois</figcaption><img src="${dataURL(d)}"></figure></div>`);
      await pg.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
      await pg.screenshot({ path: `${SAIDA}${t.id}${sufixo}.png`, fullPage: true });
      console.log('comparação:', `${t.id}${sufixo}.png`);
    }
  }
} finally {
  await navegador.close();
}
