// Modo Leve e foco de leitura (rodada de correções da auditoria), com dados FICTÍCIOS e sem gravar nem apagar nada do
// banco (este arquivo não chama limpar()). A ligação sala → sala é SIMULADA no próprio navegador (page.route) enquanto o
// clipe não estiver renderizado:
//   • emenda arco → trecho comum sem furo (o 1º trecho só sai com o 2º já pintado) e o quadro final só no pouso;
//   • título e dado entram na desaceleração (evento 'desacelerando'), os atalhos desde o clique; Financeiro na hora;
//   • troca de destino no meio do arco: o quadro congela e a chegada nova dissolve a partir dele; o repouso da sala
//     abandonada nunca aparece;
//   • de uma sala para a outra pela ligação pré-renderizada, sem passar pela órbita (sem ela, arco + trecho comum);
//   • pôster dos trechos: o 1º quadro de um arco é a vista da órbita que já está na tela, e o de uma ligação sala → sala,
//     o repouso da sala de origem — nenhum '-inicio.webp' desses trechos é pedido (nem 404 algum da cena);
//   • contraste junto das letras ≥ 4,5:1 (3:1 no título) em Obras, Administrativo, Manutenções e Financeiro, no
//     computador e no iPhone, claro e escuro; véu 0 quando sobra, teto baixo, reforço local ≤ 0,12 e véu somado ≤ 0,40,
//     desfoque calibrado entre 3 e 5 px;
//   • a camada só acende calibrada e o halo das letras esmaece na saída;
//   • a saída do foco é suave (~250 ms) também na troca de setor e na volta à Central (o palco muda de pai); com
//     movimento reduzido, sem transição.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { entrarNoApp, fecharNavegador, IPHONE, ir, pronto, subirApp } from './apoio-e2e.mjs';

const sharp = createRequire(import.meta.url)('sharp');
const PC = { viewport: { width: 1440, height: 900 } };
const IPHONE_ALTO = { ...IPHONE, viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 } };

before(subirApp);
after(fecharNavegador);

const vista = (pg, fn, arg) => pg.evaluate(async ([f, a]) => { const m = await import('/v2/js/central360.js'); return new Function('p', 'a', f)(m.obterPalco(), a); }, [fn, arg]);
const ativos = (pg) => pg.evaluate(async () => {
  const m = await (await fetch('/v2/cena/manifesto.json')).json();
  const tema = document.documentElement.dataset.tema === 'escuro' ? 'escuro' : 'claro';
  const formato = innerWidth >= 760 && innerWidth / innerHeight >= 1 ? 'paisagem' : 'retrato';
  return m.leve?.[tema]?.[formato]?.tomadas ?? {};
});
/** Pedidos de arquivos da cena (e respostas com erro) a partir de agora. */
const vigiarRede = (pg) => {
  const r = { pedidos: [], erros: [] };
  pg.on('request', (q) => { if (/\/cena\//.test(q.url())) r.pedidos.push(q.url()); });
  pg.on('response', (q) => { if (/\/cena\//.test(q.url()) && q.status() >= 400) r.erros.push(`${q.status()} ${q.url()}`); });
  return r;
};
const pousou = (pg, setor, timeout = 30000) => pg.waitForFunction((s) => {
  const l = document.querySelector('[data-teste="leitura"]');
  return l?.dataset.ativa === 'true' && l.dataset.setor === s && !document.querySelector('.palco-cena')?.dataset.clip;
}, setor, { timeout });

/**
 * Registra, a cada quadro de animação, o que está visível na cena (vídeos opacos, quadro final, congelado) e os eventos
 * da chegada (trechos, desaceleração, classes do título) em window.__linha.
 */
const gravarLinha = (pg) => pg.evaluate(() => {
  const cena = document.querySelector('.palco-cena'), t0 = performance.now();
  const ev = []; window.__linha = { ev, quadros: [] };
  const log = (o) => ev.push({ t: Math.round(performance.now() - t0), ...o });
  window.__log = log;
  cena.addEventListener('desacelerando', (e) => {
    const v = [...cena.querySelectorAll('video')].find((x) => (x.getAttribute('src') ?? '').endsWith(`/${e.detail.tomada}.mp4`));
    log({ desacelerando: e.detail.tomada, falta: v && Number.isFinite(v.duration) ? v.duration - v.currentTime : null });
  });
  for (const v of cena.querySelectorAll('video')) v.addEventListener('ended', () => log({ ended: (v.getAttribute('src') ?? '').split('/').pop() }));
  new MutationObserver((ms) => {
    for (const m of ms) {
      const e = m.target;
      if (e === cena) log({ clip: cena.dataset.clip ?? null });
      else if (e.matches?.('.chegada')) log({ chegada: e.className });
    }
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class', 'data-clip'] });
  const passo = () => {
    const sobre = cena.querySelector('.vista-quadro.sobre'), cg = cena.querySelector('.vista-congelado');
    const titulo = document.querySelector('.chegada h1'), acoes = document.querySelector('.chegada-acoes');
    window.__linha.quadros.push({
      t: Math.round(performance.now() - t0), clip: cena.dataset.clip ?? null,
      videos: [...cena.querySelectorAll('video')].filter((v) => +getComputedStyle(v).opacity > 0.99 && v.getAttribute('src')).map((v) => v.getAttribute('src').split('/').pop()),
      sobre: +getComputedStyle(sobre).opacity > 0.01 ? (sobre.getAttribute('src') ?? '').split('/').pop() : null,
      congelado: +getComputedStyle(cg).opacity,
      titulo: titulo ? +getComputedStyle(titulo).opacity : null, acoes: acoes ? +getComputedStyle(acoes).opacity : null,
    });
    if (performance.now() - t0 < 12000) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
});
const linha = (pg) => pg.evaluate(() => window.__linha);

test('Leve: emenda arco → trecho comum sem furo, quadro final só no pouso; título e dado na desaceleração, atalhos desde o clique', async () => {
  const pg = await entrarNoApp('sindico', PC, { tema: 'claro' });
  const a = await ativos(pg);
  const rede = vigiarRede(pg);
  await pg.waitForSelector('[data-teste="entrar-administrativo"]');
  await vista(pg, 'return p.vista.mostrar(31, true);');
  await pg.waitForTimeout(600);
  await gravarLinha(pg);
  // pôster de cada trecho no momento em que ele é posto no vídeo
  await pg.evaluate(() => {
    window.__posters = [];
    for (const v of document.querySelectorAll('.palco-cena video')) {
      new MutationObserver(() => { const s = v.getAttribute('src'); if (s) window.__posters.push({ src: s.split('/').pop(), poster: (v.getAttribute('poster') ?? '').split('/').pop() }); })
        .observe(v, { attributes: true, attributeFilter: ['src'] });
    }
  });
  await pg.click('[data-teste="entrar-administrativo"]');
  await pousou(pg, 'administrativo');
  const { ev, quadros } = await linha(pg);
  const clipes = ev.filter((e) => 'clip' in e && e.clip).map((e) => e.clip).filter((c, i, l) => l[i - 1] !== c);
  const arco = 'chegada-administrativo-de-30';
  if (a[arco]?.video) {
    assert.deepEqual(clipes, [arco, 'chegada-administrativo'], 'arco do início 30 e trecho comum');
    // o 1º quadro do arco é a vista 30 da órbita, já na tela: ela é o pôster; o trecho comum continua com o -inicio dele
    const posters = await pg.evaluate(() => window.__posters);
    assert.deepEqual(posters.find((x) => x.src === `${arco}.mp4`)?.poster, 'orbita-30.webp', JSON.stringify(posters));
    assert.deepEqual(posters.find((x) => x.src === 'chegada-administrativo.mp4')?.poster, 'chegada-administrativo-inicio.webp');
  }
  assert.deepEqual(rede.pedidos.filter((u) => /-de-\d\d-inicio\.webp$/.test(u)), [], 'nenhum -inicio.webp de arco é pedido');
  assert.deepEqual(rede.erros, [], 'nenhum arquivo da cena falta (404)');

  // nenhum quadro sem vídeo depois que o 1º trecho apareceu (a troca só tira o 1º com o 2º já pintado), e o quadro final
  // só aparece no pouso, coberto pelo congelado (que dissolve para ele)
  const ini = quadros.findIndex((q) => q.videos.length);
  assert.ok(ini >= 0, 'algum trecho apareceu');
  const furos = quadros.slice(ini).filter((q) => q.clip && !q.videos.length && q.congelado < 0.99);
  assert.deepEqual(furos, [], 'nenhum quadro sem vídeo no meio da sequência');
  const finalCedo = quadros.filter((q) => q.clip && q.sobre && q.congelado < 0.99);
  assert.deepEqual(finalCedo, [], 'o quadro final não aparece por baixo de um trecho em curso');
  assert.ok(quadros.some((q) => q.videos.length === 2), 'na emenda os dois trechos ficam visíveis juntos por um quadro (o 1º sai depois)');

  // desaceleração: uma vez, no último trecho, ~0,8 s antes do fim; 'entrando' com ela (não no clique)
  const des = ev.filter((e) => e.desacelerando);
  assert.equal(des.length, 1, JSON.stringify(des));
  assert.equal(des[0].desacelerando, 'chegada-administrativo');
  assert.ok(des[0].falta > 0.5 && des[0].falta <= 0.85, `faltavam ${des[0].falta} s do trecho`);
  const entrando = ev.find((e) => e.chegada && /\bentrando\b/.test(e.chegada));
  assert.ok(entrando && Math.abs(entrando.t - des[0].t) < 80, `título entra com a desaceleração (${entrando?.t} × ${des[0].t})`);
  const fim = ev.find((e) => e.ended === 'chegada-administrativo.mp4');
  assert.ok(fim && fim.t - entrando.t > 450, `o título começa antes do pouso, na desaceleração (${entrando.t} → ${fim?.t})`);
  // antes disso: título invisível, atalhos visíveis (e tocáveis: ver salas360 'Ações do quadro de chegada')
  const antes = quadros.filter((q) => q.t > ev.find((e) => e.chegada)?.t + 500 && q.t < entrando.t - 50 && q.titulo !== null);
  assert.ok(antes.length, 'quadros entre o clique e a desaceleração');
  assert.ok(antes.every((q) => q.titulo === 0 && q.acoes > 0.9), `título escondido e atalhos à vista: ${JSON.stringify(antes.slice(0, 3))}`);
  assert.match(await vista(pg, 'return p.vista.sobre.getAttribute("src") ?? "";'), /chegada-administrativo-final\.webp$/);
  assert.equal(await vista(pg, 'return p.vista.atual;'), 'chegada-administrativo');

  // Financeiro (estúdio): o título entra na hora
  await ir(pg, '#/'); await pg.waitForSelector('[data-teste="entrar-financeiro"]');
  await gravarLinha(pg);
  await pg.click('[data-teste="entrar-financeiro"]');
  await pousou(pg, 'financeiro');
  const primeira = (await linha(pg)).ev.find((e) => e.chegada);
  assert.match(primeira.chegada, /\bentrando\b/, 'Financeiro: título junto com o clique');
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('Leve: troca de destino no meio do arco congela o quadro, dissolve para a chegada nova e nunca mostra o repouso abandonado', async () => {
  const pg = await entrarNoApp('sindico', PC, { tema: 'claro' });
  await pg.waitForSelector('[data-teste="entrar-administrativo"]');
  await vista(pg, 'return p.vista.mostrar(31, true);');
  await pg.waitForTimeout(600);
  await gravarLinha(pg);
  await pg.click('[data-teste="entrar-administrativo"]');
  // no meio do arco (já pintado), outro destino
  await pg.waitForFunction(() => [...document.querySelectorAll('.palco-cena video')].some((v) => /-de-\d\d\.mp4$/.test(v.getAttribute('src') ?? '') && v.currentTime > 0.15), null, { timeout: 15000 });
  await pg.evaluate(() => { window.__log({ troca: true }); location.hash = '#/s/manutencoes'; });
  await pousou(pg, 'manutencoes');
  const { ev, quadros } = await linha(pg);
  const troca = ev.find((e) => e.troca).t;
  const abandonado = quadros.filter((q) => q.sobre === 'chegada-administrativo-final.webp');
  assert.deepEqual(abandonado, [], 'o repouso da Administração (abandonada) nunca aparece');
  const depois = quadros.filter((q) => q.t > troca);
  const congelou = depois.findIndex((q) => q.congelado > 0.99);
  assert.ok(congelou >= 0, 'o último quadro do arco fica congelado por cima');
  const dissolve = depois.slice(congelou).find((q) => q.congelado > 0.05 && q.congelado < 0.95);
  assert.ok(dissolve && dissolve.videos.some((v) => /^chegada-manutencoes/.test(v)), `dissolve para a chegada nova já pintada: ${JSON.stringify(dissolve)}`);
  // entre a troca e o pouso, nunca um quadro sem nada da chegada (vídeo ou congelado) com um trecho em curso
  const furos = depois.slice(congelou).filter((q) => q.clip && !q.videos.length && q.congelado < 0.99 && q.sobre);
  assert.deepEqual(furos, []);
  assert.match(await vista(pg, 'return p.vista.sobre.getAttribute("src") ?? "";'), /chegada-manutencoes-final\.webp$/);
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('Leve: de uma sala para a outra pela ligação pré-renderizada, sem passar pela órbita; sem ela, arco + trecho comum', async () => {
  const pg = await entrarNoApp('sindico', PC, { tema: 'claro' });
  const ligacao = 'chegada-manutencoes-de-administrativo';
  // ligação SIMULADA (enquanto não renderizada): o manifesto passa a listá-la e os arquivos dela vêm de outro trecho
  const real = await ativos(pg);
  if (!real[ligacao]?.video) {
    await pg.route(/\/cena\/manifesto\.json/, async (r) => {
      const resp = await r.fetch(), j = await resp.json();
      for (const f of Object.values(j.leve.claro)) if (f?.tomadas) f.tomadas[ligacao] = { final: 1, video: 1 };
      await r.fulfill({ response: resp, json: j });
    });
    await pg.route(new RegExp(`/${ligacao}(\\.mp4|-inicio\\.webp|-final\\.webp)$`), async (r) => {
      const u = r.request().url();
      const alvo = u.endsWith('.mp4') ? u.replace(`${ligacao}.mp4`, 'chegada-manutencoes.mp4') : u.replace(/chegada-manutencoes-de-administrativo-(inicio|final)\.webp$/, 'chegada-administrativo-final.webp');
      await r.fulfill({ response: await r.fetch({ url: alvo }) });
    });
    await pg.reload(); await pronto(pg);
  }
  await ir(pg, '#/s/administrativo');
  await pousou(pg, 'administrativo');
  assert.equal(await vista(pg, 'return p.vista.atual;'), 'chegada-administrativo');
  const base = await vista(pg, 'return p.vista.img.getAttribute("src");');
  // registra os trechos e se o repouso da Administração saiu antes de a ligação cobrir a tela
  await gravarLinha(pg);
  await pg.evaluate(() => {
    window.__saiuCedo = false;
    const sobre = document.querySelector('.vista-quadro.sobre'), cena = document.querySelector('.palco-cena');
    new MutationObserver(() => { if (!sobre.classList.contains('pronto') && !cena.dataset.clip) window.__saiuCedo = true; }).observe(sobre, { attributes: true, attributeFilter: ['class'] });
  });
  const rede = vigiarRede(pg);
  await pg.evaluate(() => {
    window.__posters = [];
    for (const v of document.querySelectorAll('.palco-cena video')) {
      new MutationObserver(() => { const s = v.getAttribute('src'); if (s) window.__posters.push({ src: s.split('/').pop(), poster: (v.getAttribute('poster') ?? '').split('/').pop() }); })
        .observe(v, { attributes: true, attributeFilter: ['src'] });
    }
  });
  await ir(pg, '#/s/manutencoes');
  await pousou(pg, 'manutencoes');
  const { ev } = await linha(pg);
  const clipes = ev.filter((e) => e.clip).map((e) => e.clip).filter((c, i, l) => l[i - 1] !== c);
  assert.deepEqual(clipes, [ligacao], 'só a ligação, sem arco nem órbita');
  // o 1º quadro da ligação é o repouso da Administração, que já está na tela: ele é o pôster (nada de -inicio.webp)
  assert.equal((await pg.evaluate(() => window.__posters)).find((x) => x.src === `${ligacao}.mp4`)?.poster, 'chegada-administrativo-final.webp');
  assert.deepEqual(rede.pedidos.filter((u) => u.endsWith(`${ligacao}-inicio.webp`)), [], 'o -inicio.webp da ligação não é pedido');
  assert.deepEqual(rede.erros, [], 'nenhum arquivo da cena falta (404)');
  assert.equal(await pg.evaluate(() => window.__saiuCedo), false, 'sem dissolver para a órbita antes da ligação');
  assert.equal(await vista(pg, 'return p.vista.img.getAttribute("src");'), base, 'a vista da órbita por baixo não mudou');
  assert.match(await vista(pg, 'return p.vista.sobre.getAttribute("src") ?? "";'), /chegada-manutencoes-final\.webp$/, 'pouso no repouso comum da sala');
  assert.equal(await vista(pg, 'return p.vista.atual;'), 'chegada-manutencoes');
  assert.deepEqual(pg.erros, []);
  await pg.context().close();

  // sem a ligação no manifesto: de volta à órbita de onde se saiu, arco + trecho comum (como antes)
  const pg2 = await entrarNoApp('sindico', PC, { tema: 'claro' });
  const a2 = await ativos(pg2);
  if (!a2['chegada-administrativo-de-manutencoes']?.video) {
    await ir(pg2, '#/s/manutencoes'); await pousou(pg2, 'manutencoes');
    const i = await vista(pg2, 'return p.vista.i;'), k = (Math.round(i / 5) * 5) % 60, arco = `chegada-administrativo-de-${String(k).padStart(2, '0')}`;
    await gravarLinha(pg2);
    await ir(pg2, '#/s/administrativo'); await pousou(pg2, 'administrativo');
    const seq = (await linha(pg2)).ev.filter((e) => e.clip).map((e) => e.clip).filter((c, j, l) => l[j - 1] !== c);
    if (a2[arco]?.video) assert.deepEqual(seq, [arco, 'chegada-administrativo']);
  }
  assert.deepEqual(pg2.erros, []);
  await pg2.context().close();
});

// --- foco de leitura ----------------------------------------------------------------------------------------------
const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const razao = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** Contraste junto das letras: o mesmo método de leitura.test.mjs (duas fotos; traço + faixa de 2 px; p05). */
async function contrastes(pg, raiz, esconder) {
  const linhas = await pg.evaluate((raiz) => {
    const cv = document.createElement('canvas').getContext('2d');
    const out = [], w = document.createTreeWalker(document.querySelector(raiz), NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      const e = n.parentElement;
      if (!n.textContent.trim() || e.closest('.chegada-acoes') || !e.getClientRects().length) continue;
      const r = document.createRange(); r.selectNodeContents(n);
      const cs = getComputedStyle(e); cv.fillStyle = cs.color; cv.fillRect(0, 0, 1, 1);
      const rects = [...r.getClientRects()].filter((q) => q.width && q.height).map((q) => ({ x: q.left, y: q.top, w: q.width, h: q.height }));
      if (rects.length) out.push({ texto: n.textContent.trim(), cor: [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3), titulo: !!e.closest('h1'), rects });
    }
    return out;
  }, raiz);
  const comLetras = await pg.screenshot();
  const tag = await pg.addStyleTag({ content: `${esconder}, ${esconder} * { color: transparent !important; -webkit-text-fill-color: transparent !important; } ${esconder} .chegada-acoes { visibility: hidden !important; }` });
  await pg.waitForTimeout(150);
  const foto = await pg.screenshot();
  await tag.evaluate((t) => t.remove());
  const { data, info } = await sharp(foto).raw().toBuffer({ resolveWithObject: true });
  const { data: dl } = await sharp(comLetras).raw().toBuffer({ resolveWithObject: true });
  const k = info.width / (await pg.evaluate(() => innerWidth));
  const anel = Math.max(1, Math.round(2 * k));
  return linhas.map((l) => {
    const Lt = lum(l.cor), v = [];
    for (const q of l.rects) {
      const x0 = Math.max(0, Math.floor(q.x * k)), x1 = Math.min(info.width, Math.ceil((q.x + q.w) * k)), y0 = Math.max(0, Math.floor(q.y * k)), y1 = Math.min(info.height, Math.ceil((q.y + q.h) * k));
      const W = x1 - x0, H = y1 - y0, traco = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = ((y + y0) * info.width + x + x0) * info.channels;
        traco[y * W + x] = Math.abs(dl[i] - data[i]) + Math.abs(dl[i + 1] - data[i + 1]) + Math.abs(dl[i + 2] - data[i + 2]) > 60 ? 1 : 0;
      }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let perto = false;
        for (let dy = -anel; dy <= anel && !perto; dy++) for (let dx = -anel; dx <= anel; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < H && xx >= 0 && xx < W && traco[yy * W + xx]) { perto = true; break; } }
        if (!perto) continue;
        const i = ((y + y0) * info.width + x + x0) * info.channels; v.push(razao(Lt, lum([data[i], data[i + 1], data[i + 2]])));
      }
    }
    v.sort((a, b) => a - b);
    return { texto: l.texto, p05: v.length ? +v[Math.floor(v.length * 0.05)].toFixed(2) : 0, alvo: l.titulo ? 3 : 4.5 };
  });
}

test('Foco de leitura: contraste junto das letras em 4 setores, computador e iPhone, claro e escuro; véu só quando falta, reforço pequeno, desfoque 3–5 px', async () => {
  const VEU_MAX = { claro: 0.26, escuro: 0.28 };
  const falhas = [], desfoques = new Set();
  for (const [aparelho, opcoes] of [['computador', PC], ['iPhone', IPHONE_ALTO]]) {
    for (const tema of ['claro', 'escuro']) {
      const pg = await entrarNoApp('sindico', { ...opcoes, reducedMotion: 'reduce' }, { tema });
      for (const setor of ['obras', 'administrativo', 'manutencoes', 'financeiro']) {
        await ir(pg, `#/s/${setor}`);
        await pousou(pg, setor);
        await pg.waitForFunction(() => !/…/.test(document.querySelector('[data-teste="dado-setor"]')?.textContent ?? '…'), null, { timeout: 15000 }).catch(() => {});
        await pg.waitForTimeout(900); // recalibragem com o dado e transições de .25 s
        const est = await vista(pg, `const l = p.leitura; return { veu: Number(l.dataset.veu), desfoque: Number(l.dataset.desfoque), energia: Number(l.dataset.energia),
          reforco: Math.max(0, ...[...l.querySelectorAll('.leitura-reforco')].map((r) => parseFloat(r.style.getPropertyValue('--reforco-veu')) / 100)), reforcos: l.querySelectorAll('.leitura-reforco').length,
          base: parseFloat(getComputedStyle(p.el).getPropertyValue('--leitura-desfoque')), filtro: getComputedStyle(l).backdropFilter,
          pedidos: p.foco?.pedidos ?? [], entrando: document.querySelector('.chegada')?.classList.contains('entrando') };`);
        const onde = `${setor}, ${aparelho}, ${tema}`;
        assert.ok(est.entrando, `${onde}: movimento reduzido — o título entrou na hora`);
        // véu da elipse: 0 quando todas as linhas passam; senão o maior pedido, até o teto (baixo) do tema
        const pede = Math.max(0, ...est.pedidos.map((x) => x.precisa ?? 1));
        assert.ok(est.veu <= VEU_MAX[tema] + 1e-6, `${onde}: véu ${est.veu} acima do teto`);
        assert.equal(est.veu, pede <= 0 ? 0 : +Math.min(VEU_MAX[tema], pede).toFixed(2), `${onde}: véu ${est.veu} × pedidos ${JSON.stringify(est.pedidos)}`);
        // desfoque calibrado: 3–5 px, pela largura (base), pela textura atrás do texto e pelo tema
        assert.ok(est.desfoque >= 3 && est.desfoque <= 5, `${onde}: desfoque ${est.desfoque}`);
        const ajuste = 2 * Math.min(1, Math.max(0, (est.energia - 0.6) / 2)) - 1;
        const esperado = Math.round(Math.min(5, Math.max(3, est.base + ajuste + (tema === 'escuro' ? 0.5 : 0))) * 2) / 2;
        assert.ok(Math.abs(est.desfoque - esperado) <= 0.5, `${onde}: desfoque ${est.desfoque} × esperado ${esperado} (energia ${est.energia})`);
        assert.equal(est.filtro, `blur(${est.desfoque}px)`, `${onde}: a camada usa o desfoque calibrado`);
        // reforço local: no máximo uma elipse, com no máximo 0,12 a mais; véu somado atrás de qualquer linha ≤ 0,40
        assert.ok(est.reforcos <= 1 && est.reforco <= 0.12 + 1e-6, `${onde}: reforço ${est.reforco} (${est.reforcos} elipses)`);
        assert.ok(1 - (1 - est.veu) * (1 - est.reforco) <= 0.40 + 1e-6, `${onde}: véu somado ${1 - (1 - est.veu) * (1 - est.reforco)}`);
        desfoques.add(est.desfoque);
        for (const c of await contrastes(pg, '[data-teste="chegada-setor"]', '.chegada > :not(.chegada-acoes)')) {
          if (c.p05 < c.alvo) falhas.push(`${onde}: "${c.texto}" ${c.p05} (alvo ${c.alvo})`);
        }
      }
      assert.deepEqual(pg.erros, []);
      await pg.context().close();
    }
  }
  assert.deepEqual(falhas, [], 'todas as linhas legíveis junto das letras');
  assert.ok(desfoques.size > 1, `o desfoque varia com a tela, o fundo e o tema (${[...desfoques]})`);
});

test('Foco de leitura: a camada acende já calibrada e o halo das letras esmaece na saída', async () => {
  const pg = await entrarNoApp('sindico', PC, { tema: 'claro' });
  // ordem das mudanças na camada: o véu calibrado vem antes de ela acender
  await pg.evaluate(() => {
    window.__camada = [];
    const l = document.querySelector('[data-teste="leitura"]');
    new MutationObserver((ms) => { for (const m of ms) window.__camada.push({ attr: m.attributeName, valor: l.getAttribute(m.attributeName) }); })
      .observe(l, { attributes: true, attributeFilter: ['data-ativa', 'data-veu', 'data-desfoque'] });
  });
  await pg.click('[data-teste="explorar"]');
  await pg.waitForSelector('[data-teste="leitura"][data-ativa="true"][data-setor="central"]', { timeout: 30000 });
  const camada = await pg.evaluate(() => window.__camada);
  const acendeu = camada.findIndex((m) => m.attr === 'data-ativa' && m.valor === 'true');
  assert.ok(camada.slice(0, acendeu).some((m) => m.attr === 'data-veu'), `calibrada antes de acender: ${JSON.stringify(camada)}`);
  assert.ok(camada.slice(0, acendeu).some((m) => m.attr === 'data-desfoque'), 'desfoque calibrado antes de acender');
  await pg.waitForTimeout(500);
  // alfa do --halo (cor registrada: color(srgb … / a), rgba(…, a) ou transparent)
  await pg.evaluate(() => {
    window.__alfa = (c) => {
      if (/transparent/.test(c)) return 0;
      const m = /\/\s*([\d.]+)\s*\)\s*$/.exec(c) ?? /rgba\([^)]*,\s*([\d.]+)\s*\)\s*$/.exec(c);
      return m ? Number(m[1]) : 1;
    };
  });
  const alfa = () => pg.evaluate(() => window.__alfa(getComputedStyle(document.querySelector('.central-titulo')).getPropertyValue('--halo')));
  assert.ok(await alfa() > 0.85, 'halo aceso com o foco');
  // girar retira o foco: o halo esmaece (≈250 ms), não some de uma vez
  await pg.evaluate(() => {
    window.__halo = [];
    const t = document.querySelector('.central-titulo'), t0 = performance.now();
    const passo = () => {
      window.__halo.push({ t: performance.now() - t0, a: window.__alfa(getComputedStyle(t).getPropertyValue('--halo')) });
      if (performance.now() - t0 < 600) requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  });
  await pg.click('[data-teste="girar-direita"]');
  await pg.waitForTimeout(700);
  const halo = await pg.evaluate(() => window.__halo);
  assert.ok(halo.some((h) => h.a > 0.1 && h.a < 0.8), `halo em transição: ${JSON.stringify(halo.map((h) => +h.a.toFixed(2)))}`);
  assert.equal(halo.at(-1).a, 0, 'halo apagado ao fim da saída');
  assert.equal(await pg.evaluate(() => document.querySelector('[data-teste="leitura"]').dataset.ativa), 'false');
  assert.equal(await pg.locator('.central-titulo .leitura-halo').count(), 0, 'o contorno sai depois de transparente');
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

/**
 * Amostra, a cada quadro de animação, a opacidade calculada da camada do foco, data-ativa e quantas vezes o palco mudou
 * de pai (troca de tela: encaixarPalco) — em window.__saida.
 */
const amostrarSaida = (pg) => pg.evaluate(() => {
  const palco = document.querySelector('[data-teste="palco-360"]'), l = palco.querySelector('[data-teste="leitura"]'), t0 = performance.now();
  let pai = palco.parentElement, trocas = 0;
  window.__saida = [];
  const passo = () => {
    if (palco.parentElement !== pai) { pai = palco.parentElement; trocas++; }
    window.__saida.push({ t: performance.now() - t0, op: Number(getComputedStyle(l).opacity), ativa: l.dataset.ativa, trocas });
    if (performance.now() - t0 < 900) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
});

test('Foco de leitura: a saída é suave (~250 ms) também na troca de setor e na volta à Central, quando o palco muda de pai', async () => {
  for (const [caso, destino] of [['troca de setor', '#/s/obras'], ['volta à Central', '#/']]) {
    const pg = await entrarNoApp('sindico', PC, { tema: 'claro' });
    await pg.waitForSelector('[data-teste="entrar-manutencoes"]');
    await pg.click('[data-teste="entrar-manutencoes"]');
    await pousou(pg, 'manutencoes');
    await pg.waitForTimeout(700);
    await amostrarSaida(pg);
    await pg.evaluate((d) => { location.hash = d; }, destino);
    await pg.waitForTimeout(1000);
    const q = await pg.evaluate(() => window.__saida);
    const i0 = q.findIndex((x) => x.ativa === 'false');
    const zero = q.findIndex((x, i) => i >= i0 && x.op === 0);
    assert.ok(i0 >= 0 && zero > i0, `${caso}: a camada apaga (${JSON.stringify(q.slice(0, 8))})`);
    const curva = JSON.stringify(q.slice(i0, zero + 1).map((x) => [Math.round(x.t - q[i0].t), +x.op.toFixed(2), x.trocas]));
    // o palco mudou de pai (a tela nova entrou) e, antes disso ou depois, a camada continuou esmaecendo: nenhum quadro
    // chega a 0 antes de ~170 ms (antes, a troca de pai a levava de uma vez a 0, 20–40 ms depois de apagar)
    const troca = q.findIndex((x) => x.trocas > 0);
    assert.ok(troca >= 0, `${caso}: o palco mudou de pai`);
    assert.ok(q.slice(i0).filter((x) => x.t - q[i0].t < 170).every((x) => x.op > 0.05), `${caso}: a camada não corta na troca de pai: ${curva}`);
    if (q[troca].t - q[i0].t < 200) assert.ok(q.slice(troca).some((x) => x.op > 0.05 && x.op < 0.95), `${caso}: valores intermediários depois da troca de pai: ${curva}`);
    const dur = q[zero].t - q[i0].t;
    assert.ok(dur > 170 && dur < 480, `${caso}: saída em ${Math.round(dur)} ms (${curva})`);
    // só desce, sem degrau grande entre dois quadros (o maior salto ≪ 1)
    const saltos = q.slice(i0, zero + 1).map((x, i, a) => (i ? a[i - 1].op - x.op : 0));
    assert.ok(saltos.every((d) => d > -0.02), `${caso}: a opacidade só desce`);
    assert.ok(Math.max(...saltos) < 0.6, `${caso}: maior salto entre quadros ${Math.max(...saltos).toFixed(2)}`);
    assert.deepEqual(pg.erros, []);
    await pg.context().close();
  }
  // movimento reduzido: sem transição (de 1 a 0 de uma vez)
  const pg = await entrarNoApp('sindico', { ...PC, reducedMotion: 'reduce' }, { tema: 'claro' });
  await ir(pg, '#/s/manutencoes'); await pousou(pg, 'manutencoes'); await pg.waitForTimeout(500);
  await amostrarSaida(pg);
  await pg.evaluate(() => { location.hash = '#/s/obras'; });
  await pg.waitForTimeout(800);
  const q = await pg.evaluate(() => window.__saida);
  const i0 = q.findIndex((x) => x.ativa === 'false');
  assert.ok(i0 >= 0, 'apagou');
  assert.deepEqual(q.slice(i0).filter((x) => x.op > 0.01 && x.op < 0.99 && x.ativa === 'false'), [], 'movimento reduzido: sem valores intermediários');
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});
