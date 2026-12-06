// Página de entrada da prévia da Central 360° (saida/previa360/index.html): abre a Central e mostra os renders mestres,
// a gravação curta e a câmera C. Só material de fachada/terreno e dados FICTÍCIOS — nada da pasta privada (plantas,
// prancha de conferência) entra aqui. Chamado por previa360.mjs ao montar a prévia.
import { existsSync, mkdirSync, readFileSync, copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const RAIZ = new URL('../../', import.meta.url).pathname;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function montarEntrega(SAIDA) {
  const E = join(SAIDA, 'entrega');
  mkdirSync(E, { recursive: true });
  const M = join(RAIZ, 'saida/cena360/mestres');
  const mestres = [];
  for (const [arq, titulo, l, a] of [['mestre-4k-claro', 'Plano geral, tema claro', 3840, 2160], ['mestre-4k-escuro', 'Plano geral, tema escuro (fim de tarde)', 3840, 2160],
    ['mestre-vertical-claro', 'Composição vertical, tema claro', 1080, 1920], ['mestre-vertical-escuro', 'Composição vertical, tema escuro', 1080, 1920]]) {
    const f = join(M, `${arq}.png`);
    if (!existsSync(f)) continue;
    await sharp(f).jpeg({ quality: 92, mozjpeg: true }).toFile(join(E, `${arq}.jpg`));
    await sharp(f).resize(l > a ? 1600 : 720).jpeg({ quality: 84, mozjpeg: true }).toFile(join(E, `${arq}-tela.jpg`));
    mestres.push({ arq, titulo, l, a });
  }
  const videos = [];
  const G = join(RAIZ, 'saida/gravacao');
  for (const nome of ['central360-iphone-claro', 'central360-computador-claro']) {
    if (!existsSync(join(G, `${nome}.mp4`))) continue;
    copyFileSync(join(G, `${nome}.mp4`), join(E, `${nome}.mp4`));
    const info = existsSync(join(G, `${nome}.json`)) ? JSON.parse(readFileSync(join(G, `${nome}.json`), 'utf8')) : null;
    videos.push({ nome, info, vertical: nome.includes('iphone') });
  }
  const perc = join(RAIZ, 'saida/cena360/inspecao/claro/percurso.mp4');
  const temPercurso = existsSync(perc);
  // câmera C: o mestre de inspeção (≈ 16 MB) é recomprimido para a prévia e para o Git
  if (temPercurso) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', perc, '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(E, 'percurso-claro.mp4')]);

  const heroi = mestres.find((m) => m.arq === 'mestre-4k-claro'), heroiN = mestres.find((m) => m.arq === 'mestre-4k-escuro');
  const cartaoMestre = (m) => `<figure class="cartao${m.l < m.a ? ' alto' : ''}"><a href="entrega/${m.arq}.jpg"><img src="entrega/${m.arq}-tela.jpg" alt="${esc(m.titulo)}" loading="lazy" width="${m.l}" height="${m.a}"></a>
      <figcaption><b>${esc(m.titulo)}</b><span>${m.l} × ${m.a} · <a href="entrega/${m.arq}.jpg">abrir em tamanho real</a></span></figcaption></figure>`;
  const cartaoVideo = (v) => `<figure class="video${v.vertical ? ' alto' : ''}"><video src="entrega/${v.nome}.mp4" controls playsinline preload="metadata"></video>
      <figcaption><b>${v.vertical ? 'iPhone 13 emulado (390 × 664)' : 'Computador 1440 × 900'}</b><span>${esc(v.info?.aparelho ?? '')}</span>
      ${v.info ? `<ol class="roteiro">${v.info.roteiro.map((r) => `<li><span class="t">${esc(r.s.toFixed(1).replace('.', ','))} s</span>${esc(r.nome)}</li>`).join('')}</ol>` : ''}</figcaption></figure>`;
  const hoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Central 360° — prévia</title>
<style>
/* VOICE: entrega de estúdio, sóbria e direta: abrir a Central é a primeira ação.
   IDEA: folha de prova de fotografia arquitetônica — o plano mestre grande, as demais tomadas em contato.
   PICTURE: o render mestre 4K do condomínio ocupa a faixa de cima (versão escura no tema escuro).
   COLOUR and TYPE: papel #F6F2E9 / noite #111217 do próprio app, ouro #A8842C de acento; Outfit 600 + Inter.
   LAYOUT: título e ações sobre a imagem; depois renders, gravação, câmera C e limites, em uma coluna larga. */
@font-face{font-family:Inter;font-weight:100 900;font-display:swap;src:url(v2/fontes/inter-latin-wght-normal.woff2) format('woff2')}
@font-face{font-family:Outfit;font-weight:600;font-display:swap;src:url(v2/fontes/outfit-latin-600-normal.woff2) format('woff2')}
:root{color-scheme:light dark;--bg:light-dark(#F6F2E9,#111217);--sup:light-dark(#FFFDF8,#191B21);--ink:light-dark(#1D1F25,#ECEBE6);--ink2:light-dark(#555A65,#AEB0B8);--borda:light-dark(#E2DACB,#2A2D35);--ouro:light-dark(#7A5E1C,#DDBB6A);--acao:light-dark(#1D1F25,#ECE7DA);--sobre:light-dark(#FFFDF8,#15161B);--foco:light-dark(#3D6FD9,#8FB0FF)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Inter,system-ui,-apple-system,'Segoe UI',sans-serif;overflow-x:clip}
h1,h2{font-family:Outfit,Inter,system-ui,sans-serif;font-weight:600;line-height:1.08;text-wrap:balance;margin:0}
h1{font-size:clamp(32px,5vw,50px)}h2{font-size:clamp(22px,3vw,30px);margin-bottom:14px}
a{color:inherit}a:focus-visible,button:focus-visible,video:focus-visible{outline:3px solid var(--foco);outline-offset:3px}
.band{padding:clamp(28px,4vw,56px) max(5vw,16px)}.max{max-width:1240px;margin:0 auto}
.topo{position:relative;min-height:min(78vh,760px);display:grid;align-items:end;color:#fff;overflow:hidden;background:#20242c}
.topo img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.topo .escuro{display:none}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .topo .claro{display:none}:root:not([data-theme=light]) .topo .escuro{display:block}}
:root[data-theme=dark] .topo .claro{display:none}:root[data-theme=dark] .topo .escuro{display:block}
.topo::after{content:'';position:absolute;inset:0;background:linear-gradient(to top,rgba(12,14,18,.82),rgba(12,14,18,.25) 45%,rgba(12,14,18,0) 70%)}
.topo .max{position:relative;z-index:1;width:100%}
.selo{display:inline-block;font-size:13px;font-weight:600;padding:4px 10px;border-radius:999px;background:#c2410c;color:#fff;margin-bottom:14px}
.topo p{max-width:62ch;margin:12px 0 0;color:#e9e6df}
.acoes{display:flex;flex-wrap:wrap;gap:12px;margin-top:22px}
.btn{display:inline-flex;align-items:center;min-height:48px;padding:0 22px;border-radius:999px;font-weight:600;text-decoration:none;background:#FFFDF8;color:#1D1F25}
.btn.sec{background:rgba(255,255,255,.14);color:#fff;border:1px solid rgba(255,255,255,.4)}
.grade{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:18px;align-items:start}
figure{margin:0;background:var(--sup);border:1px solid var(--borda);border-radius:14px;overflow:hidden}
figure img,figure video{display:block;width:100%;height:auto;background:#000}
.cartao.alto img{max-height:560px;object-fit:contain}
figcaption{padding:12px 14px;display:grid;gap:2px}figcaption span{color:var(--ink2);font-size:14px}
.video.alto video{max-height:640px}
.roteiro{list-style:none;margin:8px 0 0;padding:0;font-size:14px;display:grid;gap:2px}
.roteiro .t{display:inline-block;width:4.2em;color:var(--ouro);font-variant-numeric:tabular-nums;white-space:nowrap}
.lista{margin:0;padding-left:1.2em;display:grid;gap:6px;max-width:70ch}
.nota{color:var(--ink2);font-size:14px;max-width:70ch}
footer{border-top:1px solid var(--borda);color:var(--ink2);font-size:14px}
@media(max-width:600px){.topo{min-height:68vh}.btn{flex:1 1 100%;justify-content:center}}
</style>
</head>
<body>
<header class="band topo">
  ${heroi ? `<img class="claro" src="entrega/${heroi.arq}-tela.jpg" alt="Spazio Montero, plano geral renderizado (tema claro)">` : ''}
  ${heroiN ? `<img class="escuro" src="entrega/${heroiN.arq}-tela.jpg" alt="Spazio Montero, plano geral renderizado (tema escuro)">` : ''}
  <div class="max">
    <span class="selo">Prévia · dados fictícios · nada é gravado</span>
    <h1>Central 360° do Spazio Montero</h1>
    <p>Versão de desenvolvimento do Montero360. O app abaixo é o mesmo do desenvolvimento, com respostas gravadas de um banco local com dados fictícios: navegue, gire o condomínio, abra os setores e localize unidades no Jurídico.</p>
    <div class="acoes"><a class="btn" href="v2/index.html">Abrir a Central</a>${mestres.length ? '<a class="btn sec" href="#renders">Ver os renders</a>' : ''}${videos.length ? '<a class="btn sec" href="#gravacao">Ver a gravação</a>' : ''}</div>
  </div>
</header>

<section class="band"><div class="max">
  <h2>O que experimentar</h2>
  <ol class="lista">
    <li>Na Central, arraste a área da cena (ou use as setas) para girar o condomínio; os setores ficam na lista de baixo.</li>
    <li>Toque em um setor para entrar direto, sem passar pelo Explorar; Explorar é o percurso guiado opcional.</li>
    <li>Dentro de um setor, deslize para os lados na área da cena (iPhone) ou use as setas do teclado para o vizinho.</li>
    <li>Em Manutenções, avance para Obras: o close no metal vira a viga da cobertura e a câmera recua até a fileira.</li>
    <li>No Jurídico, toque numa unidade da fachada ou busque Bloco 3 · Apto 204 (histórico fictício).</li>
  </ol>
  <p class="nota">Qualidade “Leve” usa os vídeos e quadros pré-renderizados; “Alta” baixa o 3D interativo (o tamanho aparece antes). No computador, a mesma página abre com o layout de mesa.</p>
</div></section>

${mestres.length ? `<section class="band" id="renders"><div class="max">
  <h2>Renders mestres</h2>
  <div class="grade">${mestres.map(cartaoMestre).join('')}</div>
  <p class="nota">Render por acumulação (three.js, sem GPU), a partir da cena-mestre em metros. Fachadas e alturas vêm das plantas de 2018 e das fotos de 2023; nada aqui é medição de drone.</p>
</div></section>` : ''}

${videos.length ? `<section class="band" id="gravacao"><div class="max">
  <h2>Gravação curta</h2>
  <div class="grade">${videos.map(cartaoVideo).join('')}</div>
  <p class="nota">Gravada no Chromium com o iPhone emulado (sem GPU, WebGL por software). Não equivale a um iPhone físico, que não foi testado.</p>
</div></section>` : ''}

${temPercurso ? `<section class="band" id="percurso"><div class="max">
  <h2>Câmera C: percurso a pé</h2>
  <div class="grade"><figure class="video"><video src="entrega/percurso-claro.mp4" controls playsinline preload="metadata"></video>
    <figcaption><b>Do portão de pedestres ao portão da piscina</b><span>Olhos a 1,43–1,60 m do piso; colisões testadas (folga mínima do corpo 0,49 m). Os portões estão modelados fechados, por isso o percurso começa do lado de dentro.</span></figcaption></figure></div>
</div></section>` : ''}

<footer class="band"><div class="max">Montado em ${esc(hoje)} a partir da branch de desenvolvimento. Sem plantas internas, dados de moradores ou históricos reais nesta prévia.</div></footer>
</body>
</html>
`;
  writeFileSync(join(SAIDA, 'index.html'), html);
  // cópia versionada (docs/entrega/): mestres em JPEG de alta qualidade, gravações e câmera C — sobrevivem ao ambiente
  const DOCS = join(RAIZ, 'docs/entrega');
  mkdirSync(DOCS, { recursive: true });
  for (const m of mestres) copyFileSync(join(E, `${m.arq}.jpg`), join(DOCS, `${m.arq}.jpg`));
  for (const v of videos) {
    copyFileSync(join(E, `${v.nome}.mp4`), join(DOCS, `${v.nome}.mp4`));
    if (existsSync(join(G, `${v.nome}.json`))) copyFileSync(join(G, `${v.nome}.json`), join(DOCS, `${v.nome}.json`));
  }
  if (temPercurso) copyFileSync(join(E, 'percurso-claro.mp4'), join(DOCS, 'percurso-claro.mp4'));
  return { mestres: mestres.length, videos: videos.length, percurso: temPercurso };
}
