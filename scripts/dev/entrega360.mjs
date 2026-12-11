// Página de entrada da prévia da Central 360° (saida/previa360/index.html): abre a Central e mostra os renders mestres,
// as gravações (rodada 2: salas, foco de leitura e Jurídico; rodada 1: Central e setores), os pares antes/depois com a
// versão anterior (saida/comparacao-leitura/ e saida/comparacao-selecao/) e a câmera C. Só material de fachada/terreno e
// dados FICTÍCIOS — nada da pasta privada (plantas, prancha de conferência) entra aqui. Chamado por previa360.mjs ao
// montar a prévia. Com { docs: false } não copia nada para docs/entrega/ (para conferir a página fora da entrega).
import { existsSync, mkdirSync, readFileSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const RAIZ = new URL('../../', import.meta.url).pathname;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// `compacto` (prévia publicada como artefato, que aceita até 512 arquivos por versão): os mestres só na versão de tela
// (o link abre ela mesma) e cada par antes/depois vira uma imagem só — o par inteiro em cima, o recorte ampliado embaixo.
// `anteriores: false` deixa fora da página os pares antes/depois das rodadas 1 e 2 (continuam em docs/entrega/comparacao).
export async function montarEntrega(SAIDA, { docs = true, compacto = false, anteriores = true } = {}) {
  const E = join(SAIDA, 'entrega');
  mkdirSync(E, { recursive: true });
  const M = join(RAIZ, 'saida/cena360/mestres');
  const mestres = [];
  for (const [arq, titulo, l, a] of [['mestre-4k-claro', 'Plano geral, tema claro', 3840, 2160], ['mestre-4k-escuro', 'Plano geral, tema escuro (fim de tarde)', 3840, 2160],
    ['mestre-vertical-claro', 'Composição vertical, tema claro', 1080, 1920], ['mestre-vertical-escuro', 'Composição vertical, tema escuro', 1080, 1920]]) {
    const f = join(M, `${arq}.png`);
    if (!existsSync(f)) continue;
    if (!compacto) await sharp(f).jpeg({ quality: 92, mozjpeg: true }).toFile(join(E, `${arq}.jpg`));
    await sharp(f).resize(l > a ? 1600 : 720).jpeg({ quality: 84, mozjpeg: true }).toFile(join(E, `${arq}-tela.jpg`));
    mestres.push({ arq, titulo, l, a, link: compacto ? `${arq}-tela` : arq });
  }
  const videos = [];
  const G = join(RAIZ, 'saida/gravacao');
  // gravações do app (gravar360.mjs: Central e setores; gravar-salas.mjs: salas, foco de leitura e Jurídico), quando existem
  for (const [nome, titulo] of [['central360-iphone-claro', 'Central e setores'], ['central360-iphone-escuro', 'Central e setores'],
    ['central360-computador-claro', 'Central e setores'], ['central360-computador-escuro', 'Central e setores'],
    ['salas-iphone-claro', 'Salas, foco de leitura e Jurídico'], ['salas-computador-claro', 'Salas, foco de leitura e Jurídico']]) {
    if (!existsSync(join(G, `${nome}.mp4`))) continue;
    copyFileSync(join(G, `${nome}.mp4`), join(E, `${nome}.mp4`));
    const info = existsSync(join(G, `${nome}.json`)) ? JSON.parse(readFileSync(join(G, `${nome}.json`), 'utf8')) : null;
    videos.push({ nome, titulo, info, vertical: nome.includes('iphone') });
  }
  // revisão pelas fotos de drone (docs/fotos-drone/): câmera casada SÓ com os renders do modelo (3D anterior × revisado; a
  // coluna da foto e a sobreposição ficam na área privada, no Mac), mapa de cobertura (geometria derivada, sem pixel de
  // foto) e o vídeo órbita + aproximação (video-orbita.mjs) nos dois temas
  const D = join(RAIZ, 'docs/fotos-drone');
  const casadas = [], orbitas = [];
  let cobertura = null;
  if (existsSync(join(D, 'casadas/resumo.json'))) {
    const resumo = JSON.parse(readFileSync(join(D, 'casadas/resumo.json'), 'utf8'));
    mkdirSync(join(E, 'drone'), { recursive: true });
    const L = 900, V = 12; // largura de cada metade e vão entre elas
    const rotulo = (t) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="190" height="34"><rect width="190" height="34" rx="17" fill="rgba(17,18,23,.72)"/><text x="95" y="23" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="16" font-weight="700" fill="#fff">${t}</text></svg>`);
    for (const c of resumo.cameras) {
      const a = join(D, 'casadas/anterior', `${c.arq}.jpg`), r = join(D, 'casadas/revisado', `${c.arq}.jpg`);
      if (!existsSync(a) || !existsSync(r)) continue;
      const [ba, br] = await Promise.all([a, r].map((f) => sharp(f).resize({ width: L }).toBuffer()));
      const h = (await sharp(ba).metadata()).height;
      await sharp({ create: { width: 2 * L + V, height: h, channels: 3, background: '#ffffff' } })
        .composite([{ input: ba, left: 0, top: 0 }, { input: br, left: L + V, top: 0 }, { input: rotulo('3D ANTERIOR'), left: 12, top: 12 }, { input: rotulo('3D REVISADO'), left: L + V + 12, top: 12 }])
        .jpeg({ quality: 84, mozjpeg: true }).toFile(join(E, 'drone', `casada-${c.arq}.jpg`));
      casadas.push({ ...c, img: `drone/casada-${c.arq}`, l: 2 * L + V, a: h });
    }
  }
  if (existsSync(join(D, 'cobertura-mapa.png'))) {
    mkdirSync(join(E, 'drone'), { recursive: true });
    copyFileSync(join(D, 'cobertura-mapa.png'), join(E, 'drone/cobertura-mapa.png'));
    const m = await sharp(join(D, 'cobertura-mapa.png')).metadata();
    cobertura = { l: m.width, a: m.height };
  }
  for (const tema of ['claro', 'escuro']) for (const formato of ['paisagem', 'retrato']) {
    const nome = `orbita-aproximacao-${tema}-${formato}`;
    if (!existsSync(join(G, `${nome}.mp4`))) continue;
    copyFileSync(join(G, `${nome}.mp4`), join(E, `${nome}.mp4`));
    orbitas.push({ nome, tema, formato });
  }
  // pares antes/depois com a versão anterior (comparar-leitura.mjs e comparar-selecao.mjs): PNG → um JPEG por imagem
  // (até 1800 px de largura; o visualizador de artefatos limita o número de arquivos da prévia)
  const FACE = { frente: 'fachada de entrada', fundos: 'fachada dos fundos' };
  const APARELHO = { computador: 'computador 1440 × 900', iphone: 'iPhone 13' };
  const SETOR = { financeiro: 'Financeiro', obras: 'Obras', administrativo: 'Administrativo', manutencoes: 'Manutenções', juridico: 'Jurídico' };
  const comparacoes = [];
  for (const [grupo, titulo, nota] of !anteriores ? [] : [
    ['comparacao-leitura', 'Quadro de leitura no pouso de cada setor', 'Recorte: a área do título, do dado e da descrição.'],
    ['comparacao-selecao', 'Seleção da unidade no Jurídico', 'Recorte: a unidade selecionada (silhueta, etiqueta) e o entorno.']]) {
    const C = join(RAIZ, 'saida', grupo);
    if (!existsSync(join(C, 'resumo.json'))) continue;
    const resumo = JSON.parse(readFileSync(join(C, 'resumo.json'), 'utf8')), itens = [];
    mkdirSync(join(E, 'comparacao', grupo), { recursive: true });
    for (const c of resumo.casos ?? []) {
      // comparar-leitura: <setor>-<aparelho>-<tema>(.png, -texto.png); comparar-selecao: lista `arquivos`
      const arquivos = c.arquivos ?? [`${c.caso}.png`, `${c.caso}-texto.png`];
      const [, setor, aparelho, tema] = /^(.+)-(computador|iphone)-(claro|escuro)$/.exec(c.caso) ?? [];
      const legenda = c.unidade ? `${c.unidade} (${FACE[c.face] ?? c.face}) · ${APARELHO[c.aparelho] ?? c.aparelho} · tema ${c.tema}`
        : `${SETOR[setor] ?? setor ?? c.caso} · ${APARELHO[aparelho] ?? aparelho ?? ''} · tema ${tema ?? ''}`;
      if (compacto) { // uma imagem por caso: o par em cima, o recorte embaixo, na mesma largura
        const partes = arquivos.filter((a) => existsSync(join(C, a)));
        if (!partes.length) continue;
        const L = 1800, bufs = [];
        for (const a of partes) bufs.push(await sharp(join(C, a)).resize({ width: L }).png().toBuffer());
        const alturas = await Promise.all(bufs.map(async (b) => (await sharp(b).metadata()).height));
        const base = partes[0].replace(/\.png$/, ''), destino = join(E, 'comparacao', grupo, `${base}.jpg`);
        let y = 0; const comp = bufs.map((b, i) => { const o = { input: b, left: 0, top: y }; y += alturas[i] + 12; return o; });
        await sharp({ create: { width: L, height: y - 12, channels: 3, background: '#ffffff' } }).composite(comp).jpeg({ quality: 82, mozjpeg: true }).toFile(destino);
        itens.push({ arq: `comparacao/${grupo}/${base}`, legenda: partes.length > 1 ? `${legenda} · com o recorte ampliado embaixo` : legenda, l: L, a: y - 12 });
        continue;
      }
      for (const arq of arquivos) {
        if (!existsSync(join(C, arq))) continue;
        const base = arq.replace(/\.png$/, ''), recorte = /-(texto|selecao)$/.test(base);
        await sharp(join(C, arq)).resize({ width: 1800, withoutEnlargement: true }).jpeg({ quality: 84, mozjpeg: true }).toFile(join(E, 'comparacao', grupo, `${base}.jpg`));
        const m = await sharp(join(E, 'comparacao', grupo, `${base}.jpg`)).metadata();
        itens.push({ arq: `comparacao/${grupo}/${base}`, legenda: recorte ? `${legenda} · recorte` : legenda, l: m.width, a: m.height });
      }
    }
    if (itens.length) comparacoes.push({ grupo, titulo, nota, itens, resumo });
  }
  const perc = join(RAIZ, 'saida/cena360/inspecao/claro/percurso.mp4');
  const temPercurso = existsSync(perc);
  // câmera C: o mestre de inspeção (≈ 16 MB) é recomprimido para a prévia e para o Git
  if (temPercurso) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', perc, '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(E, 'percurso-claro.mp4')]);

  const heroi = mestres.find((m) => m.arq === 'mestre-4k-claro'), heroiN = mestres.find((m) => m.arq === 'mestre-4k-escuro');
  const cartaoMestre = (m) => `<figure class="cartao${m.l < m.a ? ' alto' : ''}"><a href="entrega/${m.link ?? m.arq}.jpg"><img src="entrega/${m.arq}-tela.jpg" alt="${esc(m.titulo)}" loading="lazy" width="${m.l}" height="${m.a}"></a>
      <figcaption><b>${esc(m.titulo)}</b><span>${m.l} × ${m.a}${m.link && m.link !== m.arq ? ' (nesta prévia, em tamanho de tela; o original fica no projeto)' : ` · <a href="entrega/${m.arq}.jpg">abrir em tamanho real</a>`}</span></figcaption></figure>`;
  const cartaoVideo = (v) => `<figure class="video${v.vertical ? ' alto' : ''}"><video src="entrega/${v.nome}.mp4" controls playsinline preload="metadata"></video>
      <figcaption><b>${esc(v.titulo)} · ${v.vertical ? 'iPhone 13 emulado (390 × 664)' : 'computador 1440 × 900'}${v.info?.tema ? ` · tema ${esc(v.info.tema)}` : ''}</b><span>${esc(v.info?.aparelho ?? '')}</span>
      ${v.info ? `<ol class="roteiro">${v.info.roteiro.map((r) => `<li><span class="t">${esc(r.s.toFixed(1).replace('.', ','))} s</span>${esc(r.nome)}</li>`).join('')}</ol>` : ''}</figcaption></figure>`;
  const cartaoComparacao = (i) => `<figure class="cartao"><a href="entrega/${i.arq}.jpg"><img src="entrega/${i.arq}.jpg" alt="${esc(`Antes e depois: ${i.legenda}`)}" loading="lazy" width="${i.l}" height="${i.a}"></a>
      <figcaption><b>${esc(i.legenda)}</b><span>à esquerda a versão anterior, à direita a atual · <a href="entrega/${i.arq}.jpg">abrir em tamanho real</a></span></figcaption></figure>`;
  const num = (v) => v.toFixed(2).replace('.', ',');
  const cartaoCasada = (c) => `<figure class="cartao"><a href="entrega/${c.img}.jpg"><img src="entrega/${c.img}.jpg" alt="${esc(`Câmera ${c.camera}, ${c.vista}: 3D anterior e 3D revisado`)}" loading="lazy" width="${c.l}" height="${c.a}"></a>
      <figcaption><b>${esc(c.vista)} · câmera ${esc(c.camera)}</b><span>Falta no lote: ${num(c.falta_anterior)} → <b>${num(c.falta_revisado)}</b> px${c.quadro_inteiro ? `; no quadro inteiro ${num(c.quadro_inteiro[0])} → ${num(c.quadro_inteiro[1])} px` : ''} · câmera ${c.camera_px.map((v) => v.toFixed(1).replace('.', ',')).join(' / ')} px</span></figcaption></figure>`;
  const cartaoOrbita = (o) => `<figure class="video${o.formato === 'retrato' ? ' alto' : ''}"><video src="entrega/${o.nome}.mp4" controls playsinline preload="metadata"></video>
      <figcaption><b>Órbita 360° e aproximação à Administração · tema ${o.tema}</b><span>${o.formato === 'retrato' ? 'Retrato 540 × 720 (celular)' : 'Paisagem 1280 × 720'} · quadros do modo Leve, sem corte entre a órbita e a chegada</span></figcaption></figure>`;
  const hoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Central 360° — prévia da revisão pelo drone</title>
<meta name="claude:search" content="Prévia navegável do Montero360, app de gestão de um condomínio residencial, com dados fictícios. Mostra a Central 360°, com o modelo 3D do condomínio para girar, os cinco setores e a busca de unidades, além de renders, gravações no iPhone e no computador e o modelo visto pelas câmeras de um voo de drone. Página clara com capa do modelo em 3D, cartões e vídeos; lembra uma maquete digital interativa.">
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
.cartao.alto img{max-height:560px;object-fit:contain;background:#fff}
figcaption{padding:12px 14px;display:grid;gap:2px}figcaption span{color:var(--ink2);font-size:14px}
.video.alto video{max-height:640px}
.pares{grid-template-columns:repeat(auto-fit,minmax(min(100%,520px),1fr))}
h3{font-family:Outfit,Inter,system-ui,sans-serif;font-weight:600;font-size:19px;margin:26px 0 10px}
.roteiro{list-style:none;margin:8px 0 0;padding:0;font-size:14px;display:grid;gap:2px}
.roteiro .t{display:inline-block;width:4.2em;color:var(--ouro);font-variant-numeric:tabular-nums;white-space:nowrap}
.lista{margin:0;padding-left:1.2em;display:grid;gap:6px;max-width:70ch}
.nota{color:var(--ink2);font-size:14px;max-width:70ch}
footer{border-top:1px solid var(--borda);color:var(--ink2);font-size:14px}
@media(max-width:600px){.topo{min-height:68vh}.topo::after{background:linear-gradient(to top,rgba(12,14,18,.86),rgba(12,14,18,.62) 55%,rgba(12,14,18,.42))}.btn{flex:1 1 100%;justify-content:center}}
</style>
</head>
<body>
<header class="band topo">
  ${heroi ? `<img class="claro" src="entrega/${heroi.arq}-tela.jpg" alt="Spazio Montero, plano geral renderizado (tema claro)">` : ''}
  ${heroiN ? `<img class="escuro" src="entrega/${heroiN.arq}-tela.jpg" alt="Spazio Montero, plano geral renderizado (tema escuro)">` : ''}
  <div class="max">
    <span class="selo">Prévia · dados fictícios · nada é gravado</span>
    <h1>Central 360° do Spazio Montero</h1>
    <p>Versão de desenvolvimento do Montero360${casadas.length ? ', com o modelo do condomínio revisado pelas fotos de drone de 08/12/2026' : ''}. O app abaixo é o mesmo do desenvolvimento, com respostas gravadas de um banco local com dados fictícios: navegue, gire o condomínio, abra os setores e localize unidades no Jurídico.</p>
    <div class="acoes"><a class="btn" href="v2/index.html">Abrir a Central</a>${casadas.length ? '<a class="btn sec" href="#drone">Revisão pelo drone</a>' : ''}${mestres.length ? '<a class="btn sec" href="#renders">Ver os renders</a>' : ''}${videos.length ? `<a class="btn sec" href="#gravacao">Ver ${videos.length > 1 ? 'as gravações' : 'a gravação'}</a>` : ''}${comparacoes.length ? '<a class="btn sec" href="#antes-depois">Antes e depois</a>' : ''}</div>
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

${casadas.length ? `<section class="band" id="drone"><div class="max">
  <h2>Revisão pelas fotos de drone (08/12/2026)</h2>
  <p class="nota">327 fotos do ensaio reconstruídas por fotogrametria local (todas registradas num só modelo) e alinhadas às plantas; conferência fora do ajuste nas quatro divisas do lote: rms 0,24 m. Corrigidos: coberturas das vagas brancas e contínua sobre F03–F14, cor do fibrocimento e da fachada, placas solares só nos Blocos 1 e 4, corredor viário a leste, conjunto vizinho a oeste, galpão ao sul e gramados em volta (o entorno é aproximado).</p>
  <h3>Câmera casada: o modelo visto pela câmera de cada foto</h3>
  <p class="nota">Cada par usa a posição, a direção e a lente de uma foto do drone, reconstruídas pela fotogrametria. “Falta” é a distância média, em pixels de um quadro 1280 × 720, entre as bordas da foto e a borda mais próxima do modelo dentro do lote: quanto menor, mais o modelo coincide com o que a foto mostra. A coluna com a foto e a sobreposição ficam fora desta prévia, na área privada do síndico, porque as fotos reais não saem do Mac.</p>
  <div class="grade pares">${casadas.map(cartaoCasada).join('')}</div>
  ${cobertura ? `<h3>Mapa de cobertura do ensaio</h3>
  <div class="grade"><figure class="cartao alto"><a href="entrega/drone/cobertura-mapa.png"><img src="entrega/drone/cobertura-mapa.png" alt="Mapa de cobertura do lote: reconstruído pelas fotos, visto pelas fotos e oculto" loading="lazy" width="${cobertura.l}" height="${cobertura.a}"></a>
    <figcaption><b>O que as fotos confirmam no lote</b><span>Vista de cima (desenho em células de 2 m; contagem em células de 1 m): 50,5% reconstruído em 3D pelas fotos, 49,5% visto (superfícies lisas como asfalto e telha), nada sem foto. Os pisos sob três coberturas (F04, F14, F24) ficam pela planta. Só geometria derivada, sem pixel de foto.</span></figcaption></figure></div>` : ''}
  ${orbitas.length ? `<h3>Órbita e aproximação, nos dois temas</h3>
  <div class="grade">${orbitas.map(cartaoOrbita).join('')}</div>` : ''}
</div></section>` : ''}

${mestres.length ? `<section class="band" id="renders"><div class="max">
  <h2>Renders mestres</h2>
  <div class="grade">${mestres.map(cartaoMestre).join('')}</div>
  <p class="nota">Render por acumulação (three.js, sem GPU), a partir da cena-mestre em metros.${casadas.length
    ? ' Implantação, coberturas, cores e entorno conferidos com as fotos de drone (ver acima); fachadas e alturas dos blocos continuam das plantas de 2018 e das fotos de 2023, e a altura das coberturas das vagas é provisória.'
    : ' Fachadas e alturas vêm das plantas de 2018 e das fotos de 2023; nada aqui é medição de drone.'}</p>
</div></section>` : ''}

${videos.length ? `<section class="band" id="gravacao"><div class="max">
  <h2>${videos.length > 1 ? 'Gravações curtas' : 'Gravação curta'}</h2>
  <div class="grade">${videos.map(cartaoVideo).join('')}</div>
  <p class="nota">${videos.length > 1 ? 'Gravadas' : 'Gravada'} no Chromium (sem GPU, WebGL por software), com o computador e o iPhone emulados. Não equivale a um iPhone físico, que não foi testado.</p>
</div></section>` : ''}

${comparacoes.length ? `<section class="band" id="antes-depois"><div class="max">
  <h2>Antes e depois</h2>
  <p class="nota">O mesmo quadro na versão anterior (rodada 1, à esquerda) e na atual (à direita): mesmo banco local com dados fictícios, Chromium sem GPU, qualidade Leve. A ficha fica no estado em que cada versão a abre.</p>
  ${comparacoes.map((c) => `<h3>${esc(c.titulo)}</h3>
  <div class="grade pares">${c.itens.map(cartaoComparacao).join('')}</div>
  <p class="nota">${esc(c.nota)}</p>`).join('\n  ')}
</div></section>` : ''}

${temPercurso ? `<section class="band" id="percurso"><div class="max">
  <h2>Câmera C: percurso a pé</h2>
  <div class="grade"><figure class="video"><video src="entrega/percurso-claro.mp4" controls playsinline preload="metadata"></video>
    <figcaption><b>Do portão de pedestres ao portão da piscina</b><span>Olhos a 1,43–1,60 m do piso; colisões testadas (folga mínima do corpo 0,49 m). Os portões estão modelados fechados, por isso o percurso começa do lado de dentro.</span></figcaption></figure></div>
</div></section>` : ''}

<footer class="band"><div class="max">Montado em ${esc(hoje)} a partir da branch de desenvolvimento. Sem plantas internas, dados de moradores ou históricos reais nesta prévia${casadas.length ? ', e sem as fotos do drone: aqui só renders do modelo e dados derivados delas' : ''}.${existsSync(join(SAIDA, 'v2/cena/alta/LICENCAS.txt')) ? ' <a href="v2/cena/alta/LICENCAS.txt">Licenças de terceiros</a> (three.js, supabase-js, pdf-lib, JSZip e as fontes Inter e Outfit, carregados do jsDelivr).' : ''}</div></footer>
</body>
</html>
`;
  writeFileSync(join(SAIDA, 'index.html'), html);
  const resultado = { mestres: mestres.length, videos: videos.length, percurso: temPercurso, comparacoes: comparacoes.reduce((n, c) => n + c.itens.length, 0),
    casadas: casadas.length, cobertura: !!cobertura, orbitas: orbitas.length };
  if (!docs) return resultado;
  // cópia versionada (docs/entrega/): mestres em JPEG de alta qualidade, gravações, pares antes/depois (JPEG) e
  // câmera C — sobrevivem ao ambiente
  const DOCS = join(RAIZ, 'docs/entrega');
  mkdirSync(DOCS, { recursive: true });
  for (const m of mestres) { // no modo compacto a prévia só tem a versão de tela: o JPEG cheio sai direto do original
    if (existsSync(join(E, `${m.arq}.jpg`))) copyFileSync(join(E, `${m.arq}.jpg`), join(DOCS, `${m.arq}.jpg`));
    else await sharp(join(M, `${m.arq}.png`)).jpeg({ quality: 92, mozjpeg: true }).toFile(join(DOCS, `${m.arq}.jpg`));
  }
  for (const v of videos) {
    copyFileSync(join(E, `${v.nome}.mp4`), join(DOCS, `${v.nome}.mp4`));
    if (existsSync(join(G, `${v.nome}.json`))) copyFileSync(join(G, `${v.nome}.json`), join(DOCS, `${v.nome}.json`));
  }
  for (const o of orbitas) copyFileSync(join(E, `${o.nome}.mp4`), join(DOCS, `${o.nome}.mp4`));
  // pares das rodadas anteriores: só refeitos quando entram nesta montagem (com `anteriores: false` ficam como estão)
  if (comparacoes.length) rmSync(join(DOCS, 'comparacao'), { recursive: true, force: true }); // sem pares de uma montagem anterior
  for (const c of comparacoes) {
    mkdirSync(join(DOCS, 'comparacao', c.grupo), { recursive: true });
    for (const i of c.itens) copyFileSync(join(E, `${i.arq}.jpg`), join(DOCS, `${i.arq}.jpg`));
    writeFileSync(join(DOCS, 'comparacao', c.grupo, 'resumo.json'), JSON.stringify(c.resumo, null, 1));
  }
  if (temPercurso) copyFileSync(join(E, 'percurso-claro.mp4'), join(DOCS, 'percurso-claro.mp4'));
  return resultado;
}
