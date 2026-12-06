// Jurídico na Central 360°: seleção arquitetônica da unidade nos DOIS níveis (Leve e 3D em alta), no computador e no
// iPhone, com dados FICTÍCIOS. O histórico da ficha é simulado no navegador (page.route): nada é gravado nem apagado
// no banco (este arquivo não chama limpar()).
//   • vizinhas (B3-202 → B3-204 → B3-206: só a última selecionada), fundos (B3-203, com a saliência da escada por
//     cima do começo do recuo), pontas do lado da ficha (B3-208, B3-201: a unidade INTEIRA na área livre), 1º pavimento
//     (B3-104: a cobertura das vagas fica por cima; contorno tracejado e aviso na ficha), unidade sem histórico;
//   • nenhuma região tocável de unidade da face oposta; tocar a cobertura das vagas não escolhe a unidade de trás;
//   • pilar da cobertura das vagas na frente da unidade (B4-106, Leve): a silhueta vira peças e não passa por cima dele;
//   • histórico longo (40 itens) no computador e no iPhone: a ficha cresce e rola, a unidade continua à vista;
//   • rotação 390×664 ↔ 750×342 (e 844×390) e 1440 → 700 px com a ficha aberta: a unidade fica fora da ficha e
//     o botão Localizar continua descoberto;
//   • tema escuro e movimento reduzido: o filete percorre a silhueta uma vez (nenhuma, com movimento reduzido).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { entrarNoApp, fecharNavegador, IPHONE, ir, subirApp } from './apoio-e2e.mjs';

const COMPUTADOR = { viewport: { width: 1440, height: 900 } };
before(subirApp);
after(fecharNavegador);

// --- histórico simulado (só no navegador) ---------------------------------------------------------------------
const fato = (unidade, n) => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, numero: n, categoria: n % 3 ? 'barulho' : 'conduta', status: n % 4 ? 'aberta' : 'notificada',
  data_fato: `2026-${String(1 + (n % 11)).padStart(2, '0')}-${String(1 + (n % 27)).padStart(2, '0')}T22:${String(n % 60).padStart(2, '0')}:00-03:00`,
  data_fato_aproximada: false, descricao: `Ocorrência FICTÍCIA de teste nº ${n} (${unidade}): som alto depois das 22h.`, acao: null, multa_centavos: 0,
  duplicata_de: null, enviado_juridico: false, notificacoes: [],
});
/** A ficha pede o histórico com `unidade=eq.<bloco>-<apto>`: responde com `porUnidade[unidade]` (ou nada). */
async function simularHistorico(pg, porUnidade = {}) {
  await pg.route(/\/rest\/v1\/(m360_ocorrencias|m360_v_unidades_ocorrencias)\?/, async (rota) => {
    const req = rota.request(), url = new URL(req.url()), u = url.searchParams.get('unidade');
    if (req.method() !== 'GET' || !u?.startsWith('eq.')) return rota.fallback();
    const lista = porUnidade[u.slice(3)] ?? [];
    const corpo = url.pathname.endsWith('m360_v_unidades_ocorrencias') ? (lista.length ? [{ fatos: lista.length, duplicatas: 0, ultimo_fato: lista[0].data_fato }] : []) : lista;
    await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
  });
}
const LONGO = { '3-204': Array.from({ length: 40 }, (_, i) => fato('3-204', i + 1)), '3-202': [fato('3-202', 101)] };

// --- abrir o Jurídico -------------------------------------------------------------------------------------------
async function abrirJuridico(ap, { tema = 'claro', reduzido = false, historico = LONGO } = {}) {
  const pg = await entrarNoApp('sindico', ap, { tema });
  if (reduzido) await pg.emulateMedia({ reducedMotion: 'reduce' });
  await simularHistorico(pg, historico);
  await ir(pg, '#/s/juridico');
  await pg.waitForSelector('[data-teste="chegada-setor"] h1', { timeout: 20000 });
  await pg.waitForSelector('[data-teste="busca-apto"]');
  // aquisições do filete (classe "adquirindo" na camada da seleção), para conferir que ele percorre UMA vez
  await pg.evaluate(() => {
    window.__aquisicoes = 0;
    const sv = document.querySelector('.juridico-selecao');
    let antes = sv.classList.contains('adquirindo');
    new MutationObserver(() => { const agora = sv.classList.contains('adquirindo'); if (agora && !antes) window.__aquisicoes++; antes = agora; })
      .observe(sv, { attributes: true, attributeFilter: ['class'] });
  });
  return pg;
}
/** Liga o 3D em alta (false se o navegador não tem WebGL suficiente). */
async function ligarAlta(pg) {
  await pg.click('[data-teste="qualidade-alta"]');
  await pg.click('[data-teste="baixar-alta"]');
  await pg.waitForFunction(() => !document.querySelector('[data-teste="carregando-alta"]'), null, { timeout: 180000 });
  return (await pg.evaluate(() => document.querySelector('.palco').dataset.qualidade)) === 'alta';
}
const buscar = async (pg, bloco, apto) => {
  await pg.selectOption('[data-teste="busca-bloco"]', String(bloco)); await pg.fill('[data-teste="busca-apto"]', String(apto)); await pg.click('[data-teste="busca-localizar"]');
};

// --- leitura e conferência --------------------------------------------------------------------------------------
const ler = (pg) => pg.evaluate(() => {
  const caixa = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return b.width || b.height ? { x0: b.left, y0: b.top, x1: b.right, y1: b.bottom } : null; };
  const sv = document.querySelector('.juridico-selecao');
  const filetes = [...document.querySelectorAll('[data-teste="silhueta-unidade"]')].filter((e) => sv.style.display !== 'none' && e.dataset.unidade);
  const f = filetes[0], d = f?.getAttribute('d') ?? '';
  const oc = document.querySelector('[data-teste="silhueta-oculta"]'), dOc = oc?.getAttribute('d') ?? '';
  const et = document.querySelector('[data-teste="etiqueta-unidade"]');
  const palco = caixa(document.querySelector('[data-teste="palco-360"]'));
  // parte do palco à vista: a barra de atalhos (embaixo, no celular) e a janela
  const at = document.querySelector('nav.atalhos')?.getBoundingClientRect();
  const fundo = Math.min(innerHeight, at && at.height && at.top > innerHeight / 2 ? at.top : innerHeight);
  const loc = document.querySelector('[data-teste="busca-localizar"]'), lb = loc.getBoundingClientRect();
  const noLocalizar = document.elementFromPoint(lb.left + lb.width / 2, lb.top + lb.height / 2);
  return {
    n: filetes.length, unidade: f?.dataset.unidade ?? null, subcaminhos: (d.match(/M/g) ?? []).length, s: d ? caixa(f) : null, oculta: dOc ? caixa(oc) : null,
    etiqueta: et && !et.hidden ? et.textContent : null, e: et && !et.hidden ? caixa(et) : null, titulo: document.querySelector('#ficha-tit')?.textContent.trim(),
    palco, visivel: palco && { ...palco, y1: Math.min(palco.y1, fundo) }, ficha: caixa(document.querySelector('[data-teste="ficha-unidade"].visivel')),
    busca: caixa(document.querySelector('.juridico-busca')), buscaVisivel: getComputedStyle(document.querySelector('.juridico-busca')).visibility !== 'hidden',
    localizarLivre: !!noLocalizar?.closest('[data-teste="busca-localizar"]'), nota: document.querySelector('[data-teste="ficha-oculta"]')?.textContent ?? null,
    alvos: [...document.querySelectorAll('.juridico-alvos [data-unidade]')].map((n) => n.dataset.unidade), atuais: [...document.querySelectorAll('.juridico-alvos [aria-current]')].map((n) => n.dataset.unidade),
    vista: document.querySelector('.vista-quadro.sobre.pronto')?.getAttribute('src') ?? document.querySelector('.vista-quadro')?.getAttribute('src') ?? '',
    aquisicoes: window.__aquisicoes, adquirindo: sv.classList.contains('adquirindo'), qualidade: document.querySelector('.palco').dataset.qualidade,
    cor: f ? getComputedStyle(f).stroke : null,
  };
});
const cruza = (a, b) => !!a && !!b && a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5;
const dentro = (a, b) => !!a && !!b && a.x0 >= b.x0 - 1 && a.x1 <= b.x1 + 1 && a.y0 >= b.y0 - 1 && a.y1 <= b.y1 + 1;
const uniao = (a, b) => (!a ? b : !b ? a : { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
const cx = (r) => JSON.stringify(r && Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.round(v)])));

/**
 * Espera a silhueta da unidade `id` (aquisição terminada) e confere: UMA silhueta com UM contorno (no 1º pavimento, um
 * pilar da cobertura das vagas na frente pode cortar a parte à vista em mais de uma peça), a etiqueta curta
 * "B3 · 204" no palco à vista, fora da ficha e fora da unidade; a unidade INTEIRA (parte à vista e contorno tracejado)
 * no palco à vista e fora da ficha; no celular, nada sob a busca; o botão Localizar descoberto.
 */
async function conferir(pg, id, rotulo = '') {
  await pg.waitForSelector(`[data-teste="silhueta-unidade"][data-unidade="${id}"]`, { state: 'attached', timeout: 40000 });
  await pg.waitForFunction(() => { const sv = document.querySelector('.juridico-selecao'); return sv.style.display !== 'none' && !sv.classList.contains('adquirindo'); }, null, { timeout: 40000 });
  await pg.waitForTimeout(700); // a ficha termina de entrar (0,35 s) e o histórico chega
  const r = await ler(pg);
  const [, b, a] = /^B(\d)-(\d+)$/.exec(id), msg = `${rotulo} ${id}`;
  assert.equal(r.n, 1, `${msg}: uma silhueta só`);
  assert.equal(r.unidade, id, msg);
  // só os pilares da cobertura das vagas (até ~3 m do chão) cortam a parte à vista em peças: no 1º pavimento
  const primeiro = /^B\d-1\d\d$/.test(id);
  assert.ok((r.subcaminhos === 1 || (primeiro && r.subcaminhos > 1) || r.oculta) && (primeiro || r.subcaminhos <= 1), `${msg}: um contorno só (${r.subcaminhos})`);
  assert.equal(r.etiqueta, `B${b} · ${a}`, msg);
  assert.equal(r.titulo, `Bloco ${b} · Apto ${a}`, msg);
  const unid = uniao(r.s, r.oculta);
  assert.ok(dentro(unid, r.visivel), `${msg}: unidade inteira no palco à vista ${cx(unid)} × ${cx(r.visivel)}`);
  assert.ok(!cruza(unid, r.ficha), `${msg}: unidade fora da ficha ${cx(unid)} × ficha ${cx(r.ficha)}`);
  assert.ok(dentro(r.e, r.visivel), `${msg}: etiqueta no palco à vista ${cx(r.e)}`);
  assert.ok(!cruza(r.e, r.ficha), `${msg}: etiqueta fora da ficha ${cx(r.e)} × ${cx(r.ficha)}`);
  assert.ok(!cruza(r.e, unid), `${msg}: a etiqueta não cobre a unidade`);
  if (r.buscaVisivel) {
    assert.ok(r.localizarLivre, `${msg}: o botão Localizar fica descoberto`);
    assert.ok(!cruza(unid, r.busca) && !cruza(r.e, r.busca), `${msg}: nem a unidade nem a etiqueta sob a busca`);
  }
  return r;
}

// Unidades conferidas nos dois níveis: vizinhas, fundos, pontas do lado da ficha, 1º pavimento, sem histórico.
const SEQUENCIA = ['B3-202', 'B3-204', 'B3-206', 'B3-203', 'B3-208', 'B3-201', 'B3-104'];

for (const nivel of ['leve', 'alta']) {
  test(`Jurídico (${nivel === 'leve' ? 'Leve' : '3D em alta'}): vizinhas, fundos, pontas do lado da ficha, 1º pavimento e sem histórico — computador e iPhone`, { timeout: 600000 }, async (t) => {
    for (const ap of [COMPUTADOR, IPHONE]) {
      const celular = ap === IPHONE, nome = `${nivel}/${celular ? 'iPhone' : 'computador'}`;
      const pg = await abrirJuridico(ap);
      if (nivel === 'alta' && !(await ligarAlta(pg))) { t.skip('3D em alta indisponível neste navegador'); await pg.context().close(); return; }
      let aquisicoes = 0;
      for (const id of SEQUENCIA) {
        await buscar(pg, 3, id.slice(3));
        const r = await conferir(pg, id, nome);
        aquisicoes++;
        assert.equal(r.aquisicoes, aquisicoes, `${nome} ${id}: o filete percorre a silhueta uma vez por seleção`);
        if (nivel === 'leve') assert.deepEqual(r.atuais, [id], `${nome} ${id}: só a nova região marcada`);
        assert.equal(await pg.locator('[data-teste="etiqueta-unidade"]:not([hidden])').count(), 1, 'uma etiqueta só');
        if (id === 'B3-203') {
          assert.equal(await pg.getAttribute('[data-teste="juridico-virar"]', 'aria-label'), 'Ver a entrada', 'a câmera virou para os fundos');
          if (nivel === 'leve') assert.match(r.vista, /juridico-ir-B3-fundos/);
        }
        // histórico: B3-202 tem um fato simulado; as outras, nenhum (unidade sem histórico)
        if (id === 'B3-202') await pg.waitForSelector('[data-teste="historico-lista"]');
        if (id === 'B3-206' || id === 'B3-208') await pg.waitForSelector('[data-teste="historico-vazio"]');
        if (id === 'B3-104') {
          if (nivel === 'leve') {
            // a cobertura das vagas esconde boa parte da unidade nesta vista: a parte à vista é recortada (a silhueta
            // não cobre o telhado), o contorno inteiro fica tracejado e a ficha avisa
            assert.ok(r.oculta, `${nome}: contorno tracejado`);
            assert.ok(r.s && r.s.y1 < r.oculta.y1 - 8, `${nome}: a parte à vista termina acima da cobertura ${cx(r.s)} × ${cx(r.oculta)}`);
            assert.match(r.nota ?? '', /cobertura das vagas/);
            const telhado = await pg.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest?.('[data-unidade]')?.dataset.unidade ?? null,
              [(r.oculta.x0 + r.oculta.x1) / 2, r.oculta.y1 - 6]);
            assert.notEqual(telhado, 'B3-104', `${nome}: tocar a cobertura das vagas não escolhe a unidade de trás`);
          } else assert.equal(!!r.oculta, !!r.nota, `${nome}: contorno tracejado e aviso andam juntos`);
        }
        // regiões tocáveis (Leve): só as unidades da face à vista (nenhuma parede do recuo da ponta da face oposta)
        if (nivel === 'leve') {
          const par = id.endsWith('3') || id.endsWith('1') ? 1 : 0;
          const intrusas = r.alvos.filter((u) => Number(u.slice(-1)) % 2 !== par);
          assert.deepEqual(intrusas, [], `${nome} ${id}: alvos da face oposta`);
        }
      }
      // fundos: a saliência da escada fica por cima do começo do recuo de B3-203 (a silhueta começa na quina dela)
      if (nivel === 'leve') {
        await buscar(pg, 3, '203'); await conferir(pg, 'B3-203', nome);
        const m = await pg.evaluate(async () => {
          const { projetor, acomodacao } = await import('/v2/js/cena/projecao.mjs');
          const { paraMundo } = await import('/v2/js/cena/unidades.mjs');
          const man = await (await fetch('/v2/cena/manifesto.json')).json(), d = await (await fetch('/v2/cena/dados/condominio.json')).json();
          const src = (document.querySelector('.vista-quadro.sobre.pronto') ?? document.querySelector('.vista-quadro')).getAttribute('src');
          const formato = /\/retrato\//.test(src) ? 'retrato' : 'paisagem', tema = /\/escuro\//.test(src) ? 'escuro' : 'claro';
          const pose = man.leve[tema][formato].poses['juridico-ir-B3-fundos'];
          const P = document.querySelector('.palco').getBoundingClientRect(), img = document.querySelector('.vista-quadro.sobre.pronto') ?? document.querySelector('.vista-quadro');
          const proj = projetor(pose, pose.aspecto), aco = acomodacao(img, pose.aspecto), cena = document.querySelector('.palco-cena');
          const k = Number(cena.style.scale || 1), [tx, ty] = (cena.style.translate || '0px 0px').split(' ').map((v) => parseFloat(v) || 0);
          const t = d.torres.find((x) => x.bloco === 3), u = d.unidades.find((x) => x.id === 'B3-203');
          const [x] = aco.paraTela(proj(paraMundo(t, [-5.935, (u.y[0] + u.y[1]) / 2, 1.785])));
          return { quina: x * k + tx + P.left, contorno: document.querySelector('[data-teste="silhueta-unidade"]').getBoundingClientRect().left };
        });
        assert.ok(m.contorno >= m.quina - 1.5, `${nome}: a silhueta de B3-203 começa na quina da saliência (${m.contorno.toFixed(1)} × ${m.quina.toFixed(1)})`);
      }
      // toque ≡ busca: com a ficha fechada, tocar a parte à vista de uma ponta (B3-208) abre a mesma unidade
      await buscar(pg, 3, '208');
      const r = await conferir(pg, 'B3-208', nome);
      await pg.click('[data-teste="ficha-fechar"]');
      await pg.waitForFunction(() => !document.querySelector('[data-teste="ficha-unidade"].visivel'));
      if (nivel === 'leve') await pg.locator('[data-teste="unidade-B3-208"]').click();
      else await pg.mouse.click((r.s.x0 + r.s.x1) / 2, (r.s.y0 + r.s.y1) / 2);
      await conferir(pg, 'B3-208', `${nome} (toque)`);
      assert.deepEqual(pg.erros, []);
      await pg.context().close();
    }
  });
}

test('Jurídico: histórico longo (40 fatos simulados) — no computador a ficha cresce até a altura útil e rola; no iPhone expande e rola, com a unidade à vista', { timeout: 300000 }, async () => {
  for (const ap of [COMPUTADOR, IPHONE]) {
    const celular = ap === IPHONE, nome = celular ? 'iPhone' : 'computador';
    const pg = await abrirJuridico(ap);
    await buscar(pg, 3, '204');
    await pg.waitForSelector('[data-teste="historico-lista"]');
    let r = await conferir(pg, 'B3-204', nome);
    assert.equal(await pg.locator('[data-teste="historico-item"]').count(), 40);
    const rolagem = () => pg.evaluate(() => { const c = document.querySelector('[data-teste="ficha-corpo"]'); return { total: c.scrollHeight, visivel: c.clientHeight }; });
    if (!celular) {
      // aberta: até a altura útil da janela, sem passar do fim dela; o corpo rola
      assert.ok(r.ficha.y1 <= 900 + 1 && r.ficha.y1 - r.ficha.y0 > 400, `ficha alta: ${cx(r.ficha)}`);
      const c = await rolagem();
      assert.ok(c.total > c.visivel + 100, `o histórico rola dentro da ficha (${c.total} × ${c.visivel})`);
      // recolhida: até 360 px; a unidade e a etiqueta continuam fora dela
      await pg.click('[data-teste="ficha-expandir"]'); await pg.waitForTimeout(600);
      r = await conferir(pg, 'B3-204', `${nome} recolhida`);
      assert.ok(r.ficha.y1 - r.ficha.y0 <= 362, `recolhida: ${cx(r.ficha)}`);
      await pg.click('[data-teste="ficha-expandir"]'); await pg.waitForTimeout(600);
      await conferir(pg, 'B3-204', `${nome} aberta de novo`);
    } else {
      await pg.click('[data-teste="ficha-expandir"]');
      assert.equal(await pg.getAttribute('[data-teste="ficha-expandir"]', 'aria-expanded'), 'true');
      await pg.waitForTimeout(700);
      const e = await conferir(pg, 'B3-204', `${nome} expandida`);
      assert.ok(e.ficha.y0 < r.ficha.y0 - 40, 'a ficha subiu');
      const c = await rolagem();
      assert.ok(c.total > c.visivel + 100, `o histórico rola dentro da ficha (${c.total} × ${c.visivel})`);
      const alca = await pg.evaluate(() => document.querySelector('[data-teste="ficha-alca"]').getBoundingClientRect().height);
      assert.ok(alca >= 24, `a alça de arraste mantém o tamanho com o histórico longo (${alca})`);
      await pg.click('[data-teste="ficha-expandir"]'); await pg.waitForTimeout(700);
      await conferir(pg, 'B3-204', `${nome} recolhida`);
    }
    assert.deepEqual(pg.erros, []);
    await pg.context().close();
  }
});

for (const nivel of ['leve', 'alta']) {
  test(`Jurídico (${nivel === 'leve' ? 'Leve' : '3D em alta'}): girar o iPhone (390×664 ↔ 750×342 e 844×390) e estreitar o computador (1440 → 700 px) com a ficha aberta`, { timeout: 400000 }, async (t) => {
    // iPhone: a ficha recolhida; deitado, ela vira painel lateral e a busca sobe para a linha do seletor
    let pg = await abrirJuridico(IPHONE);
    if (nivel === 'alta' && !(await ligarAlta(pg))) { t.skip('3D em alta indisponível neste navegador'); await pg.context().close(); return; }
    await buscar(pg, 3, '204');
    await conferir(pg, 'B3-204', `${nivel} 390×664`);
    for (const [w, h] of [[750, 342], [390, 664], [844, 390], [750, 342], [390, 664]]) {
      await pg.setViewportSize({ width: w, height: h });
      await pg.waitForTimeout(nivel === 'alta' ? 2200 : 1500);
      const r = await conferir(pg, 'B3-204', `${nivel} ${w}×${h}`);
      assert.ok(r.buscaVisivel && r.localizarLivre, `${nivel} ${w}×${h}: Localizar à vista e descoberto`);
      if (h < 500) assert.ok(r.ficha.x0 > r.s.x1, `${nivel} ${w}×${h}: ficha lateral, à direita da unidade`);
    }
    // a ficha expandida no iPhone em pé e a volta para deitado: a unidade continua fora dela
    await pg.click('[data-teste="ficha-expandir"]'); await pg.waitForTimeout(800);
    await conferir(pg, 'B3-204', `${nivel} 390×664 expandida`);
    await pg.setViewportSize({ width: 750, height: 342 }); await pg.waitForTimeout(nivel === 'alta' ? 2200 : 1500);
    await conferir(pg, 'B3-204', `${nivel} 750×342 depois de expandida`);
    assert.deepEqual(pg.erros, []);
    await pg.context().close();

    // computador: ponta do lado da ficha (B3-208) e a janela estreitando até virar layout de celular
    pg = await abrirJuridico(COMPUTADOR);
    if (nivel === 'alta' && !(await ligarAlta(pg))) { await pg.context().close(); return; }
    await buscar(pg, 3, '208');
    await conferir(pg, 'B3-208', `${nivel} 1440×900`);
    for (const [w, h] of [[1024, 768], [800, 600], [700, 900], [1440, 900]]) {
      await pg.setViewportSize({ width: w, height: h });
      await pg.waitForTimeout(nivel === 'alta' ? 2200 : 1500);
      const r = await conferir(pg, 'B3-208', `${nivel} ${w}×${h}`);
      if (w < 760) assert.equal(await pg.getAttribute('[data-teste="ficha-expandir"]', 'aria-expanded'), 'false', 'ficha recolhida ao virar folha inferior');
      // os botões da barra não ficam sob a ficha lateral
      if (w >= 760) for (const sel of ['[data-teste="juridico-todos"]', '[data-teste="juridico-virar"]']) {
        const b = await pg.locator(sel).boundingBox();
        assert.ok(b && !cruza({ x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height }, r.ficha), `${nivel} ${w}×${h}: ${sel} fora da ficha`);
      }
    }
    assert.deepEqual(pg.erros, []);
    await pg.context().close();
  });
}

test('Jurídico (Leve): pilar da cobertura das vagas na frente da unidade (B4-106) — nem o filete nem o preenchimento passam por cima dele', { timeout: 120000 }, async () => {
  const pg = await abrirJuridico(COMPUTADOR, { historico: {} });
  await buscar(pg, 4, '106');
  const r = await conferir(pg, 'B4-106', 'computador');
  assert.ok(r.subcaminhos >= 2, `o pilar corta a parte à vista em peças (${r.subcaminhos})`);
  // os pilares na frente da parte à vista, projetados como no quadro (a mesma conta do teste da saliência de B3-203):
  // o eixo do pilar fica fora do preenchimento e do filete; logo ao lado dele, a unidade continua marcada
  const m = await pg.evaluate(async () => {
    const { projetor, acomodacao } = await import('/v2/js/cena/projecao.mjs');
    const U = await import('/v2/js/cena/unidades.mjs');
    const man = await (await fetch('/v2/cena/manifesto.json')).json(), d = await (await fetch('/v2/cena/dados/condominio.json')).json();
    const img = document.querySelector('.vista-quadro.sobre.pronto') ?? document.querySelector('.vista-quadro'), src = img.getAttribute('src');
    const formato = /\/retrato\//.test(src) ? 'retrato' : 'paisagem', tema = /\/escuro\//.test(src) ? 'escuro' : 'claro';
    const pose = man.leve[tema][formato].poses['juridico-ir-B4-frente'];
    const proj = projetor(pose, pose.aspecto), aco = acomodacao(img, pose.aspecto), cena = document.querySelector('.palco-cena');
    const k = Number(cena.style.scale || 1), [tx, ty] = (cena.style.translate || '0px 0px').split(' ').map((v) => parseFloat(v) || 0);
    const tela = (p) => { const [x, y] = aco.paraTela(proj(p)); return [x * k + tx, y * k + ty]; };
    const u = U.regioesDasUnidades(d).find((x) => x.id === 'B4-106');
    const oc = U.oclusoresDaCena(d).filter((o) => o.tipo !== 'torre' || o.bloco === 4);
    const faces = U.facesVisiveis(u, pose.pos);
    const sem = U.contornosDaUniao(U.recortarFaces(faces, pose.pos, oc.filter((o) => o.tipo !== 'pilar')).pecas.map((q) => q.map(tela)), { minimo: 0.05 });
    const dentro = ([x, y], pol) => { let c = false; for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) if ((pol[i][1] > y) !== (pol[j][1] > y) && x < ((pol[j][0] - pol[i][0]) * (y - pol[i][1])) / (pol[j][1] - pol[i][1]) + pol[i][0]) c = !c; return c; };
    const preench = document.querySelector('.juridico-selecao .sel-preench'), filete = document.querySelector('[data-teste="silhueta-unidade"]');
    const P = (x, y) => new DOMPoint(x, y), dist = Math.hypot(u.centro[0] - pose.pos[0], u.centro[2] - pose.pos[2]);
    const pilares = [];
    for (const o of oc.filter((x) => x.tipo === 'pilar')) {
      const cx = (o.pol[0][0] + o.pol[2][0]) / 2, cz = (o.pol[0][1] + o.pol[2][1]) / 2;
      if (Math.hypot(cx - pose.pos[0], cz - pose.pos[2]) > dist) continue;
      for (let i = 1; i < 20; i++) {
        const y = o.y0 + ((o.y1 - o.y0) * i) / 20, q = tela([cx, y, cz]);
        if (!sem.some((c) => dentro(q, c))) continue; // sem o pilar, este ponto seria da silhueta
        const xs = o.pol.map(([px, pz]) => tela([px, y, pz])[0]), x0 = Math.min(...xs), x1 = Math.max(...xs);
        pilares.push({ id: o.id, largura: x1 - x0, sobre: preench.isPointInFill(P(...q)) || filete.isPointInStroke(P(...q)),
          ladoE: preench.isPointInFill(P(x0 - 3, q[1])), ladoD: preench.isPointInFill(P(x1 + 3, q[1])) });
        break;
      }
    }
    return pilares;
  });
  assert.ok(m.length >= 1, 'um pilar na frente da parte à vista');
  for (const p of m) {
    assert.ok(!p.sobre, `${p.id}: a silhueta passa por cima do pilar ${JSON.stringify(p)}`);
    assert.ok(p.ladoE || p.ladoD, `${p.id}: ao lado do pilar a unidade continua marcada ${JSON.stringify(p)}`);
  }
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('Jurídico: tema escuro e movimento reduzido (Leve) — cores da seleção do tema, sem animação, e a mesma área livre', { timeout: 240000 }, async () => {
  for (const ap of [IPHONE, COMPUTADOR]) {
    const nome = ap === IPHONE ? 'iPhone' : 'computador';
    const pg = await abrirJuridico(ap, { tema: 'escuro', reduzido: true });
    for (const id of ['B3-204', 'B3-208', 'B3-104']) {
      await buscar(pg, 3, id.slice(3));
      const r = await conferir(pg, id, `${nome} escuro/reduzido`);
      assert.equal(r.aquisicoes, 0, 'movimento reduzido: o filete não percorre a silhueta');
      assert.equal(r.cor, 'rgb(198, 173, 255)', 'violeta da seleção no tema escuro');
      assert.match(r.vista, /\/escuro\//, 'quadro do tema escuro');
    }
    const r = await ler(pg);
    assert.ok(r.oculta && r.nota, 'B3-104: contorno tracejado e aviso também no tema escuro');
    // trocar o tema com a unidade escolhida: a mesma unidade, readquirida no quadro novo, nas cores do tema
    await pg.evaluate(() => { document.documentElement.dataset.tema = 'claro'; });
    await pg.waitForFunction(() => /\/claro\//.test(document.querySelector('.vista-quadro.sobre.pronto')?.getAttribute('src') ?? ''), null, { timeout: 20000 });
    await pg.waitForTimeout(800);
    const c = await conferir(pg, 'B3-104', `${nome} tema claro`);
    assert.equal(c.cor, 'rgb(106, 61, 232)', 'violeta da seleção no tema claro');
    assert.ok(c.oculta && c.nota, 'B3-104 no quadro claro: contorno tracejado e aviso');
    assert.deepEqual(pg.erros, []);
    await pg.context().close();
  }
});

test('Jurídico continua exclusivo do síndico (portaria: sem acesso à área nem à ficha)', async () => {
  const pg = await entrarNoApp('portaria', IPHONE);
  await ir(pg, '#/s/juridico');
  assert.match(await pg.textContent('#tela'), /Sem acesso/);
  assert.equal(await pg.locator('[data-teste="ficha-unidade"]').count(), 0);
  await pg.context().close();
});
