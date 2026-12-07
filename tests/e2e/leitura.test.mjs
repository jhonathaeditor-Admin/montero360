// Foco de leitura e Central no navegador, só com os dados que já estão no banco (nada é gravado nem apagado: este
// arquivo não chama limpar()). Valores longos e pendências são SIMULADOS no próprio navegador (page.route), fictícios.
//   • telas de setor que terminam de carregar fora de ordem: a chegada é sempre a da tela que entrou;
//   • fim do Explorar: foco de leitura sobre o título da Central, retirado no giro;
//   • dado do setor que chega depois do pouso: o véu é recalibrado e o texto final fica legível, com o reforço local
//     pequeno (≤ 0,12 a mais, uma elipse só) e o véu somado ≤ 0,40;
//   • cartões da Central entre 760 e 1000 px: número principal e período inteiros, sem reticências;
//   • os cinco cartões em 360, 390, 760–1000 e 1440 px, nos dois temas: resumo inteiro (sem reticências, dentro do
//     cartão, sem passar por baixo da pendência) e título/subtítulo da Central legíveis em repouso;
//   • faixa "Pede atenção": precedência do urgente e o "+N" contado por largura, que abre o resto.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { DESKTOP, entrarNoApp, fecharNavegador, IPHONE, ir, pronto, subirApp } from './apoio-e2e.mjs';

const sharp = createRequire(import.meta.url)('sharp');
const IPHONE_ALTO = { ...IPHONE, viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 } };
const D1440 = { viewport: { width: 1440, height: 900 } };

before(subirApp);
after(fecharNavegador);

const leitura = (pg) => pg.evaluate(() => {
  const l = document.querySelector('[data-teste="leitura"]');
  return { ativa: l.dataset.ativa, lugar: l.dataset.setor, veu: Number(l.dataset.veu), opacidade: getComputedStyle(l).opacity };
});
const focoEm = (pg, lugar, timeout = 25000) => pg.waitForFunction((lugar) => {
  const l = document.querySelector('[data-teste="leitura"]');
  return l?.dataset.ativa === 'true' && l.dataset.setor === lugar && getComputedStyle(l).opacity === '1';
}, lugar, { timeout });
const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const razao = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/**
 * Contraste real de cada linha de texto sobre a cena, junto das letras: ver o comentário dentro (duas fotos, traço +
 * faixa de 2 px). Devolve o 5º percentil (p05) e o alvo WCAG da linha.
 */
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
  // Duas fotos: com as letras e com a cor delas transparente (o halo, se houver, continua desenhado). Os pixels que
  // mudam entre as duas são o traço das letras; o contraste é medido no traço e numa faixa de 2 px em volta dele —
  // o fundo que de fato fica atrás e junto das letras (cena desfocada + véu + halo), não a entrelinha nem os espaços.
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
    if (!v.length) return { texto: l.texto, p05: 0, alvo: l.titulo ? 3 : 4.5 };
    return { texto: l.texto, p05: +v[Math.floor(v.length * 0.05)].toFixed(2), alvo: l.titulo ? 3 : 4.5 };
  });
}

test('Telas de setor que terminam de carregar fora de ordem: a chegada, a lista e a exploração são as da tela que entrou', async () => {
  const pg = await entrarNoApp('sindico', IPHONE_ALTO);
  await ir(pg, '#/s/administrativo');
  await pg.waitForSelector('[data-teste="chegada-setor"].entrou', { timeout: 20000 });
  // latência simulada: o Financeiro espera uma contagem antes de montar a tela; o Jurídico monta na hora
  await pg.route(/rest\/v1\/m360_revisoes/, async (r) => { await new Promise((ok) => setTimeout(ok, 400)); await r.continue(); });
  await pg.route(/rest\/v1\/m360_ocorrencias/, async (r) => { await new Promise((ok) => setTimeout(ok, 800)); await r.continue(); });
  await pg.click('[data-teste="setor-proximo"]');
  await pg.waitForTimeout(150);
  await pg.click('[data-teste="setor-proximo"]', { force: true, noWaitAfter: true });
  await pg.waitForURL(/#\/s\/juridico$/); await pronto(pg);
  await pg.waitForSelector('.corpo-setor.pronto', { timeout: 20000 });
  await focoEm(pg, 'juridico');
  await pg.waitForTimeout(1200); // uma conclusão atrasada do Financeiro não pode mudar nada depois
  const r = await pg.evaluate(() => ({
    titulo: document.querySelector('[data-teste="chegada-setor"] h1')?.textContent,
    palco: document.querySelector('[data-teste="palco-360"]').dataset.setor,
    area: document.querySelector('[data-teste="area-exploracao"]')?.getAttribute('aria-label'),
    quadro: document.querySelector('.vista-quadro.sobre')?.getAttribute('src') ?? '',
    exploracao: JSON.parse(sessionStorage.getItem('m360.exploracao') ?? 'null')?.setor,
    corpo: document.querySelector('.corpo-setor').className,
  }));
  assert.equal(r.titulo, 'Jurídico');
  assert.equal(r.palco, 'juridico', 'o palco é o do setor da tela');
  assert.match(r.area, /^Jurídico, setor 3 de 5/);
  assert.match(r.quadro, /chegada-juridico-final\.webp$/, `quadro de repouso do Jurídico: ${r.quadro}`);
  assert.equal(r.exploracao, 'juridico', '"Voltar à exploração" aponta para o setor que entrou');
  assert.match(r.corpo, /\bpronto\b/);
  assert.deepEqual(await leitura(pg).then(({ ativa, lugar }) => ({ ativa, lugar })), { ativa: 'true', lugar: 'juridico' });
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('Fim do Explorar: foco de leitura sobre o título da Central (legível), dentro do palco, e o giro o retira', async () => {
  const pg = await entrarNoApp('sindico', D1440, { tema: 'claro' });
  await pg.waitForSelector('[data-teste="explorar"]');
  assert.equal((await leitura(pg)).ativa, 'false', 'na vista aérea, sem foco');
  await pg.click('[data-teste="explorar"]');
  await pg.waitForSelector('.palco.operacoes', { timeout: 30000 });
  await focoEm(pg, 'central');
  await pg.waitForTimeout(400);
  // a camada cobre o título e as duas linhas de apoio, sem passar da borda do palco
  const caixa = await pg.evaluate(() => {
    const l = document.querySelector('[data-teste="leitura"]').getBoundingClientRect(), p = document.querySelector('[data-teste="palco-360"]').getBoundingClientRect();
    const t = document.querySelector('.central-titulo').getBoundingClientRect();
    return { dentro: l.left >= p.left - 0.5 && l.top >= p.top - 0.5 && l.right <= p.right + 0.5 && l.bottom <= p.bottom + 0.5,
      cobre: l.left <= t.left && l.top <= t.top && l.right >= t.right && l.bottom >= t.bottom, elipse: document.querySelector('[data-teste="leitura"]').style.getPropertyValue('--leitura-elipse') };
  });
  assert.ok(caixa.dentro, 'a caixa da camada fica dentro do palco');
  assert.ok(caixa.cobre, 'a camada cobre o texto da Central');
  assert.match(caixa.elipse, /^\d+px \d+px at -?\d+px -?\d+px$/, 'elipse posicionada em px, centrada no texto');
  for (const c of await contrastes(pg, '.central-titulo', '.central-titulo')) assert.ok(c.p05 >= c.alvo, `"${c.texto}": ${c.p05} (alvo ${c.alvo})`);
  // girar move a câmera: o foco sai
  await pg.click('[data-teste="girar-direita"]');
  await pg.waitForFunction(() => document.querySelector('[data-teste="leitura"]').dataset.ativa === 'false', null, { timeout: 1000 });
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('Dado do setor que chega depois do pouso: o véu é recalibrado com o texto final, que fica legível', async () => {
  const pg = await entrarNoApp('sindico', { ...IPHONE_ALTO, reducedMotion: 'reduce' }, { tema: 'claro' });
  await pg.addInitScript(() => {
    window.__veus = [];
    new MutationObserver(() => {
      const l = document.querySelector('[data-teste="leitura"]');
      if (l?.dataset.veu) window.__veus.push({ veu: l.dataset.veu, dado: document.querySelector('[data-teste="dado-setor"]')?.textContent.trim() ?? '' });
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-veu'] });
  });
  await pg.route(/rpc\/m360_resumo_central/, async (r) => { await new Promise((ok) => setTimeout(ok, 4000)); await r.continue(); });
  await ir(pg, '#/s/manutencoes');
  await pg.reload(); await pronto(pg);
  await focoEm(pg, 'manutencoes', 8000);
  const noPouso = await pg.evaluate(() => document.querySelector('[data-teste="dado-setor"]').textContent.trim());
  assert.equal(noPouso, '…', 'o foco acende antes do dado (consulta lenta)');
  await pg.waitForFunction(() => document.querySelector('[data-teste="dado-setor"]').textContent.trim() !== '…', null, { timeout: 15000 });
  await pg.waitForFunction(() => window.__veus.some((v) => v.dado && v.dado !== '…'), null, { timeout: 3000 });
  const veus = await pg.evaluate(() => window.__veus);
  assert.ok(veus.some((v) => v.dado === '…') && veus.some((v) => v.dado !== '…'), `calibrado no pouso e de novo com o dado: ${JSON.stringify(veus)}`);
  await pg.waitForTimeout(400);
  for (const c of await contrastes(pg, '[data-teste="chegada-setor"]', '.chegada > :not(.chegada-acoes)')) assert.ok(c.p05 >= c.alvo, `"${c.texto}": ${c.p05} (alvo ${c.alvo})`);
  // o que o véu leve não resolve fica com o halo junto das letras; o reforço local é só uma correção pequena
  const camada = await pg.evaluate(() => {
    const l = document.querySelector('[data-teste="leitura"]'), r = [...l.querySelectorAll('.leitura-reforco')];
    return { veu: Number(l.dataset.veu), n: r.length, reforco: Math.max(0, ...r.map((x) => parseFloat(x.style.getPropertyValue('--reforco-veu')) / 100)) };
  });
  assert.ok(camada.n <= 1 && camada.reforco <= 0.12 + 1e-6, `reforço ${JSON.stringify(camada)}`);
  assert.ok(1 - (1 - camada.veu) * (1 - camada.reforco) <= 0.40 + 1e-6, `véu somado ${JSON.stringify(camada)}`);
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('Cartões da Central entre 760 e 1000 px: número principal e período do Financeiro inteiros, sem reticências (Obras também)', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  await pg.route(/rpc\/m360_resumo_central/, async (r) => {
    const resp = await r.fetch(), j = await resp.json();
    j.financeiro = { ...j.financeiro, total_pago_centavos: 12345678, periodo_rotulo: '01/12/2026 a hoje', notas_pendentes: 3, revisoes_abertas: 2 };
    // obra acima do aprovado: a pendência "excedeu R$ …" também fica inteira dentro do cartão
    j.obras = { lista: [{ id: '00000000-0000-0000-0000-000000000001', titulo: 'Impermeabilização da cobertura (fictícia)', aprovado_centavos: 87654321, pago_centavos: 98765432, saldo_centavos: -11111111 }], em_andamento: 1 };
    await r.fulfill({ response: resp, json: j });
  });
  for (const largura of [760, 768, 800, 900, 1000]) {
    await pg.setViewportSize({ width: largura, height: 1000 });
    await pg.reload(); await pronto(pg);
    await pg.waitForSelector('[data-teste="cartao-financeiro"] .dado-principal');
    const r = await pg.evaluate(() => {
      const passa = [], reticencias = [];
      for (const card of document.querySelectorAll('.setor-linha')) {
        const cr = card.getBoundingClientRect(), dir = cr.right - parseFloat(getComputedStyle(card).borderRightWidth) + 0.5;
        const w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
        for (let n; (n = w.nextNode());) {
          if (!n.textContent.trim() || !n.parentElement.getClientRects().length) continue;
          const rr = document.createRange(); rr.selectNodeContents(n);
          for (const q of rr.getClientRects()) if (q.width && (q.right > dir || q.left < cr.left - 0.5)) passa.push(`${card.dataset.setor}: "${n.textContent.trim()}" (${Math.round(q.right - dir)} px)`);
        }
        if (['financeiro', 'obras'].includes(card.dataset.setor)) {
          for (const e of card.querySelectorAll('*')) {
            const s = getComputedStyle(e);
            if (e.getClientRects().length && ((s.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1) || (s.webkitLineClamp !== 'none' && e.scrollHeight > e.clientHeight + 1))) reticencias.push(`${card.dataset.setor}: ${e.className}`);
          }
        }
      }
      const linhas = (e) => { const rr = document.createRange(); rr.selectNodeContents(e); return new Set([...rr.getClientRects()].filter((q) => q.width).map((q) => Math.round(q.top))).size; };
      const fin = document.querySelector('[data-teste="cartao-financeiro"]');
      const principal = fin.querySelector('.dado-principal');
      const data = [...fin.querySelectorAll('.setor-rotulo .valor')].find((e) => e.textContent === '01/12/2026');
      const valoresObras = [...document.querySelectorAll('[data-teste="cartao-obras"] .valor')].map((e) => ({ texto: e.textContent, linhas: linhas(e) }));
      return { passa, reticencias, principal: principal.textContent, linhasPrincipal: linhas(principal), data: !!data, linhasData: data ? linhas(data) : 0, valoresObras };
    });
    const onde = `${largura} px`;
    assert.deepEqual(r.passa, [], `${onde}: nada passa da borda do cartão`);
    assert.deepEqual(r.reticencias, [], `${onde}: sem reticências em Financeiro e Obras`);
    assert.match(r.principal, /^R\$\s123\.456,78$/, onde);
    assert.equal(r.linhasPrincipal, 1, `${onde}: "${r.principal}" numa linha só`);
    assert.ok(r.data && r.linhasData === 1, `${onde}: a data do período inteira, numa linha`);
    assert.ok(r.valoresObras.length >= 2 && r.valoresObras.every((v) => v.linhas === 1), `${onde}: valores de Obras inteiros ${JSON.stringify(r.valoresObras)}`);
  }
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('Cartões da Central em 360, 390, 414, 760–1000 e 1440 px: os cinco resumos inteiros, sem reticências e sem cobrir a pílula (nem cortá-la); subtítulo legível', async () => {
  // textos longos FICTÍCIOS em todos os cartões: contrato vencendo (objeto e fornecedor longos), chamado urgente com um
  // local longo, obra acima do aprovado, várias pendências
  const vence = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
  const simular = async (pg) => {
    await pg.route(/rpc\/m360_resumo_central/, async (r) => {
      const resp = await r.fetch(), j = await resp.json();
      j.financeiro = { ...j.financeiro, total_pago_centavos: 12345678, periodo_rotulo: '01/12/2026 a hoje', notas_pendentes: 3, revisoes_abertas: 2 };
      j.administrativo = { ...j.administrativo, contratos_vencidos: 0, contratos_vencendo: 2, documentos_a_classificar: 7 };
      j.manutencoes = { ...j.manutencoes, abertos: 12, urgentes: 2 };
      j.juridico = { ...j.juridico, ocorrencias_abertas: 14, notificacoes_acompanhar: 23 }; // forma longa da pílula a partir de 414 px
      j.obras = { lista: [{ id: '00000000-0000-0000-0000-000000000001', titulo: 'Impermeabilização da cobertura (fictícia)', aprovado_centavos: 87654321, pago_centavos: 98765432, saldo_centavos: -11111111 }], em_andamento: 1 };
      await r.fulfill({ response: resp, json: j });
    });
    await pg.route(/rest\/v1\/m360_v_contratos\?/, (r) => r.fulfill({ json: [{ objeto: 'Manutenção preventiva e corretiva dos elevadores dos quatro blocos (fictício)',
      fornecedor_nome: 'Elevadores Fictícios Assistência Técnica Ltda', vencimento: vence, alerta: 'vencendo' }] }));
    await pg.route(/rest\/v1\/m360_chamados\?.*prioridade=eq\.urgente/, (r) => r.fulfill({ json: [{ id: '00000000-0000-0000-0000-000000000002',
      descricao: 'Portão de veículos não fecha (fictício). Morador avisou.', local_tipo: 'area_comum', area: 'Acesso da garagem do subsolo, junto à rampa (fictício)',
      bloco: null, apto: null, status: 'aguardando_fornecedor', atualizado_em: new Date().toISOString() }] }));
  };
  const LARGURAS = [
    ['360 px', { viewport: { width: 360, height: 740 }, screen: { width: 360, height: 740 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, true],
    ['390 px (iPhone)', IPHONE, true],
    ['414 px', { viewport: { width: 414, height: 896 }, screen: { width: 414, height: 896 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, false],
    ['760 px', { viewport: { width: 760, height: 1000 } }, false],
    ['1000 px', { viewport: { width: 1000, height: 1000 } }, false],
    ['1440 px', D1440, true],
  ];
  for (const [largura, aparelho, medirContraste] of LARGURAS) {
    const pg = await entrarNoApp('sindico', aparelho, { tema: 'claro' });
    await simular(pg);
    for (const tema of ['claro', 'escuro']) {
      await pg.evaluate((t) => localStorage.setItem('m360.tema', t), tema);
      await pg.reload(); await pronto(pg);
      await pg.waitForSelector('[data-teste="cartao-administrativo"] .setor-rotulo');
      const onde = `${largura}, tema ${tema}`;
      const problemas = await pg.evaluate(() => {
        const out = [];
        const cruza = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
        const linhas = (e) => { const rr = document.createRange(); rr.selectNodeContents(e); return new Set([...rr.getClientRects()].filter((q) => q.width).map((q) => Math.round(q.top))).size; };
        for (const card of document.querySelectorAll('.setor-linha')) {
          const st = card.dataset.setor, cr = card.getBoundingClientRect(), dir = cr.right - parseFloat(getComputedStyle(card).borderRightWidth) + 0.5;
          const pilulas = [...card.querySelectorAll('.pendencia')].filter((p) => p.getClientRects().length).map((p) => p.getBoundingClientRect());
          // cada linha de texto do cartão: dentro dele, sem "…" e sem passar por baixo de uma pendência
          const w = document.createTreeWalker(card.querySelector('.setor-link'), NodeFilter.SHOW_TEXT);
          for (let n; (n = w.nextNode());) {
            const t = n.textContent.trim();
            if (!t || !n.parentElement.getClientRects().length) continue;
            if (t.includes('…')) out.push(`${st}: "${t}" com reticências no texto`);
            const rr = document.createRange(); rr.selectNodeContents(n);
            for (const q of rr.getClientRects()) {
              if (!q.width) continue;
              if (q.right > dir || q.left < cr.left - 0.5 || q.bottom > cr.bottom + 0.5) out.push(`${st}: "${t}" passa da borda do cartão`);
              if (pilulas.some((p) => cruza(q, p))) out.push(`${st}: "${t}" cobre a pendência`);
            }
          }
          for (const p of pilulas) if (p.right > dir || p.bottom > cr.bottom + 0.5) out.push(`${st}: pendência passa da borda do cartão`);
          // a pílula inteira dentro da própria faixa de pendências (que recorta o que passa dela)
          for (const f of card.querySelectorAll('.setor-pendencias')) {
            const fr = f.getBoundingClientRect();
            for (const p of f.querySelectorAll('.pendencia')) { const q = p.getBoundingClientRect(); if (q.width && (q.right > fr.right + 0.5 || q.left < fr.left - 0.5)) out.push(`${st}: pendência cortada pela faixa (${Math.round(q.right - fr.right)} px)`); }
          }
          // nada cortado: nem reticências (uma linha ou várias), nem conteúdo escondido pelo próprio elemento
          for (const e of card.querySelectorAll('.setor-link *')) {
            if (!e.getClientRects().length) continue;
            const s = getComputedStyle(e);
            if ((s.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1) || (s.webkitLineClamp !== 'none' && e.scrollHeight > e.clientHeight + 1)) out.push(`${st}: reticências em .${e.className}`);
            else if (s.overflow !== 'visible' && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)) out.push(`${st}: .${e.className} cortado`);
          }
          // o número principal inteiro, numa linha
          const principal = card.querySelector('.dado-principal:not(.texto)');
          if (principal && linhas(principal) !== 1) out.push(`${st}: "${principal.textContent}" em ${linhas(principal)} linhas`);
        }
        return out;
      });
      assert.deepEqual(problemas, [], `${onde}: cartões`);
      if (medirContraste) {
        // título e subtítulo da Central em repouso, sobre o quadro da cena
        await pg.waitForFunction(() => { const i = document.querySelector('.vista-quadro:not(.sobre)'); return i?.complete && i.naturalWidth > 0; }, null, { timeout: 15000 });
        await pg.waitForTimeout(500);
        for (const c of await contrastes(pg, '.central-titulo', '.central-titulo')) assert.ok(c.p05 >= c.alvo, `${onde}: "${c.texto}" ${c.p05} (alvo ${c.alvo})`);
      }
    }
    assert.deepEqual(pg.erros, []);
    await pg.context().close();
  }
});

test('Faixa "Pede atenção": urgentes primeiro; o "+N" é contado por largura e abre o resto (nada some no celular)', async () => {
  const simular = (pg) => pg.route(/rpc\/m360_resumo_central/, async (r) => {
    const resp = await r.fetch(), j = await resp.json();
    j.manutencoes = { abertos: 2, urgentes: 1, proxima_preventiva: { data: '2026-11-20', titulo: 'Bombas (fictícia)', equipamento: null } };
    j.administrativo = { ...j.administrativo, contratos_vencidos: 1, contratos_vencendo: 0, documentos_a_classificar: 0 };
    j.obras = { lista: [{ id: '00000000-0000-0000-0000-000000000001', titulo: 'Pintura (fictícia)', aprovado_centavos: 2000000, pago_centavos: 2449490, saldo_centavos: -449490 }], em_andamento: 1 };
    j.financeiro = { ...j.financeiro, periodo_rotulo: j.financeiro.periodo_rotulo ?? '01/12/2026 a hoje', notas_pendentes: 3, revisoes_abertas: 2 };
    await r.fulfill({ response: resp, json: j });
  });
  const URGENTES = [/chamado urgente/, /preventiva atrasada/, /contrato vencido/, /obra acima do aprovado/];
  const visiveis = (pg) => pg.locator('[data-teste="atencao"] a:visible').allTextContents();

  // computador: a segunda pendência do Financeiro está à vista no cartão; a faixa não a conta num "+N"
  const pc = await entrarNoApp('sindico', D1440);
  await simular(pc); await pc.reload(); await pronto(pc);
  await pc.waitForSelector('[data-teste="atencao"] a');
  let faixa = await visiveis(pc);
  assert.equal(faixa.length, 4, JSON.stringify(faixa));
  URGENTES.forEach((re, i) => assert.match(faixa[i], re, `precedência do urgente: ${faixa}`));
  assert.equal(await pc.locator('[data-teste^="atencao-mais"]:visible').count(), 0, 'nenhum "+N" contando o que já está no cartão');
  assert.deepEqual(await pc.locator('[data-teste="cartao-financeiro"] .pendencia:visible').allTextContents(), ['3 notas pendentes', '2 itens para revisar']);
  assert.ok(!faixa.some((t) => /itens para revisar/.test(t)), 'o que já está no cartão não se repete na faixa');
  await pc.context().close();

  // celular: o cartão mostra só a primeira pendência; a segunda fica a um toque, no "+N" da faixa (depois dos urgentes)
  const cel = await entrarNoApp('sindico', IPHONE_ALTO);
  await simular(cel); await cel.reload(); await pronto(cel);
  await cel.waitForSelector('[data-teste="atencao"] a');
  faixa = await visiveis(cel);
  assert.equal(faixa.length, 4, JSON.stringify(faixa));
  URGENTES.forEach((re, i) => assert.match(faixa[i], re));
  assert.deepEqual(await cel.locator('[data-teste="cartao-financeiro"] .pendencia:visible').allTextContents(), ['3 notas pendentes']);
  const mais = cel.locator('[data-teste="atencao-mais-estreito"]');
  assert.equal(await mais.textContent(), '+1');
  assert.equal(await mais.getAttribute('aria-label'), 'Mostrar mais 1 pendência');
  const q = await mais.boundingBox();
  assert.ok(q.height >= 36, `alvo do "+N": ${q.height} px`);
  await mais.click();
  faixa = await visiveis(cel);
  assert.equal(faixa.length, 5);
  URGENTES.forEach((re, i) => assert.match(faixa[i], re));
  assert.match(faixa[4], /2 itens para revisar/, `a segunda pendência do Financeiro aparece: ${faixa}`);
  assert.match(await cel.evaluate(() => document.activeElement?.textContent ?? ''), /itens para revisar/, 'o foco vai para o item aberto');
  assert.equal(await cel.locator('[data-teste="atencao"] a:visible', { hasText: 'itens para revisar' }).getAttribute('href'), '#/s/financeiro?aba=revisao');
  assert.equal(await mais.isVisible(), false, 'o "+N" sai depois de abrir');
  assert.deepEqual(cel.erros, []);
  await cel.context().close();
});
