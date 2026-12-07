// Jurídico na Central 360°: seleção arquitetônica da unidade nos DOIS níveis (Leve e 3D em alta), no computador e no
// iPhone, com dados FICTÍCIOS. O histórico da ficha é simulado no navegador (page.route): nada é gravado nem apagado
// no banco (este arquivo não chama limpar()).
//   • vizinhas (B3-202 → B3-204 → B3-206: só a última selecionada), fundos (B3-203, com a saliência da escada por
//     cima do começo do recuo), pontas do lado da ficha (B3-208, B3-201: a unidade INTEIRA na área livre), 1º pavimento
//     (B3-104: a cobertura das vagas fica por cima; contorno tracejado e aviso na ficha), unidade sem histórico;
//   • nenhuma região tocável de unidade da face oposta; tocar a cobertura das vagas não escolhe a unidade de trás;
//   • pilares da cobertura das vagas na frente da unidade (B4-106 e B3-104; Leve e 3D em alta, computador e iPhone): a
//     silhueta continua UMA peça e a máscara dos pilares deixa o pixel do pilar com a cor da cena;
//   • histórico longo (40 itens) no computador e no iPhone: a ficha cresce e rola, a unidade continua à vista;
//   • rotação 390×664 ↔ 750×342 (e 844×390) e 1440 → 700 px com a ficha aberta: a unidade fica fora da ficha e
//     o botão Localizar continua descoberto;
//   • tema escuro e movimento reduzido: o filete percorre a silhueta uma vez (nenhuma, com movimento reduzido).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { entrarNoApp, fecharNavegador, IPHONE, ir, subirApp } from './apoio-e2e.mjs';

const sharp = createRequire(import.meta.url)('sharp');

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
 * Espera a silhueta da unidade `id` (aquisição terminada) e confere: UMA silhueta com UM contorno (os pilares da
 * cobertura das vagas não a cortam em peças), a etiqueta curta "B3 · 204" no palco à vista, fora da ficha e fora da
 * unidade; a unidade INTEIRA (parte à vista e contorno tracejado) no palco à vista e fora da ficha; no celular, nada
 * sob a busca; o botão Localizar descoberto.
 */
async function conferir(pg, id, rotulo = '') {
  await pg.waitForSelector(`[data-teste="silhueta-unidade"][data-unidade="${id}"]`, { state: 'attached', timeout: 40000 });
  await pg.waitForFunction(() => { const sv = document.querySelector('.juridico-selecao'); return sv.style.display !== 'none' && !sv.classList.contains('adquirindo'); }, null, { timeout: 40000 });
  await pg.waitForTimeout(700); // a ficha termina de entrar (0,35 s) e o histórico chega
  const r = await ler(pg);
  const [, b, a] = /^B(\d)-(\d+)$/.exec(id), msg = `${rotulo} ${id}`;
  assert.equal(r.n, 1, `${msg}: uma silhueta só`);
  assert.equal(r.unidade, id, msg);
  assert.ok(r.subcaminhos <= 1 && (r.subcaminhos === 1 || r.oculta), `${msg}: um contorno só (${r.subcaminhos})`);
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
    if (nivel === 'alta' && !(await ligarAlta(pg))) { t.skip('3D em alta indisponível no computador (a parte do iPhone rodou)'); await pg.context().close(); return; }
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

/**
 * Pilares da cobertura das vagas na frente da unidade selecionada (no navegador, com a pose do quadro leve ou a câmera
 * do 3D em alta): amostras do eixo de cada pilar que caem DENTRO do preenchimento da silhueta, mais perto da câmera
 * que o plano da face (o pilar está na frente da parte à vista) e não atrás de um muro (a câmera do 3D em alta pode
 * ficar do lado de fora do lote). Para cada amostra: mascarada (dentro da máscara dos pilares) e, logo ao lado do
 * pilar, a unidade marcada e fora da máscara. Devolve também os pontos (cliente, px).
 */
const pilaresNaFrente = (pg, id, nivel) => pg.evaluate(async ([id, nivel]) => {
  const U = await import('/v2/js/cena/unidades.mjs');
  const d = await (await fetch('/v2/cena/dados/condominio.json')).json();
  const u = U.regioesDasUnidades(d).find((x) => x.id === id);
  const svg = document.querySelector('.juridico-selecao'), sr = svg.getBoundingClientRect();
  let tela, cam;
  if (nivel === 'alta') {
    const { camera } = (await import('/v2/js/central360.js')).obterPalco().vista._interno; // diagnóstico (testes)
    const V3 = camera.position.constructor, cr = document.querySelector('.palco canvas').getBoundingClientRect();
    tela = (p) => { const q = new V3(...p).project(camera); return [cr.left + ((q.x + 1) / 2) * cr.width - sr.left, cr.top + ((1 - q.y) / 2) * cr.height - sr.top]; };
    cam = camera.position.toArray();
  } else {
    const { projetor, acomodacao } = await import('/v2/js/cena/projecao.mjs');
    const man = await (await fetch('/v2/cena/manifesto.json')).json();
    const img = document.querySelector('.vista-quadro.sobre.pronto') ?? document.querySelector('.vista-quadro'), src = img.getAttribute('src');
    const formato = /\/retrato\//.test(src) ? 'retrato' : 'paisagem', tema = /\/escuro\//.test(src) ? 'escuro' : 'claro';
    const pose = man.leve[tema][formato].poses[`juridico-ir-B${u.bloco}-${u.face}`];
    const proj = projetor(pose, pose.aspecto), aco = acomodacao(img, pose.aspecto), cena = document.querySelector('.palco-cena');
    const k = Number(cena.style.scale || 1), [tx, ty] = (cena.style.translate || '0px 0px').split(' ').map((v) => parseFloat(v) || 0);
    const P = document.querySelector('.palco').getBoundingClientRect();
    tela = (p) => { const [x, y] = aco.paraTela(proj(p)); return [x * k + tx + P.left - sr.left, y * k + ty + P.top - sr.top]; };
    cam = pose.pos;
  }
  const faces = U.facesVisiveis(u, cam), fq = faces.map((f) => f.quad.map(tela));
  const dentro = ([x, y], pol) => { let c = false; for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) if ((pol[i][1] > y) !== (pol[j][1] > y) && x < ((pol[j][0] - pol[i][0]) * (y - pol[i][1])) / (pol[j][1] - pol[i][1]) + pol[i][0]) c = !c; return c; };
  const preench = svg.querySelector('.sel-preench'), mascara = svg.querySelector('[data-teste="mascara-pilares"]');
  const P = (x, y) => new DOMPoint(x, y), noPreench = (x, y) => preench.isPointInFill(P(x, y));
  const mascarado = (x, y) => !!mascara.getAttribute('d') && (mascara.isPointInFill(P(x, y)) || mascara.isPointInStroke(P(x, y)));
  // atrás de um muro: o raio câmera → ponto cruza a linha do meio do muro abaixo do topo dele
  const muros = U.oclusoresDaCena(d).filter((x) => x.tipo === 'muro');
  const atrasDoMuro = (p) => muros.some((m) => {
    const a = [(m.pol[0][0] + m.pol[3][0]) / 2, (m.pol[0][1] + m.pol[3][1]) / 2], b = [(m.pol[1][0] + m.pol[2][0]) / 2, (m.pol[1][1] + m.pol[2][1]) / 2];
    const r = [p[0] - cam[0], p[2] - cam[2]], s = [b[0] - a[0], b[1] - a[1]], den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-12) return false;
    const t = ((a[0] - cam[0]) * s[1] - (a[1] - cam[2]) * s[0]) / den, w = ((a[0] - cam[0]) * r[1] - (a[1] - cam[2]) * r[0]) / den;
    return t > 0 && t < 1 && w >= 0 && w <= 1 && cam[1] + (p[1] - cam[1]) * t < m.y1;
  });
  const pilares = [], pontos = [];
  for (const o of U.oclusoresDaCena(d).filter((x) => x.tipo === 'pilar')) {
    const cx = (o.pol[0][0] + o.pol[2][0]) / 2, cz = (o.pol[0][1] + o.pol[2][1]) / 2;
    const r = { id: o.id, n: 0, mascarados: 0, ladoMarcado: 0, largura: 0 };
    for (let i = 1; i < 40; i++) {
      const y = o.y0 + ((o.y1 - o.y0) * i) / 40, q = tela([cx, y, cz]);
      const fi = fq.findIndex((f) => dentro(q, f));
      if (fi < 0 || !noPreench(...q)) continue;
      // na frente: o raio câmera → ponto do eixo chega ao plano da face depois do pilar
      const [a, b, c] = faces[fi].quad, n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
      const dir = [cx - cam[0], y - cam[1], cz - cam[2]], den = n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2];
      const t = den ? (n[0] * (a[0] - cam[0]) + n[1] * (a[1] - cam[1]) + n[2] * (a[2] - cam[2])) / den : Infinity;
      if (!(t > 1.02) || atrasDoMuro([cx, y, cz])) continue;
      const xs = o.pol.map(([px, pz]) => tela([px, y, pz])[0]), x0 = Math.min(...xs), x1 = Math.max(...xs);
      r.n++; r.largura = x1 - x0;
      if (mascarado(...q)) r.mascarados++;
      if ([x0 - 3, x1 + 3].some((x) => noPreench(x, q[1]) && !mascarado(x, q[1]))) r.ladoMarcado++;
      pontos.push([q[0] + sr.left, q[1] + sr.top]);
    }
    if (r.n) pilares.push({ ...r, largura: +r.largura.toFixed(1) });
  }
  return { pilares, pontos, comMascara: svg.querySelector('.sel-camada')?.getAttribute('mask') ?? null };
}, [id, nivel]);
/** Cor nos pontos (cliente, px) com a seleção e sem ela (antes de selecionar): diferença média e croma. */
async function corNosPontos(pg, pontos) {
  const dpr = await pg.evaluate(() => devicePixelRatio);
  const ler = async () => {
    const { data, info } = await sharp(await pg.screenshot()).raw().toBuffer({ resolveWithObject: true });
    return pontos.map(([x, y]) => { const i = (Math.round(y * dpr) * info.width + Math.round(x * dpr)) * info.channels; return [data[i], data[i + 1], data[i + 2]]; });
  };
  const com = await ler();
  await pg.evaluate(() => { const s = document.createElement('style'); s.id = 'teste-sem-selecao'; s.textContent = '.juridico-selecao { display: none !important; }'; document.head.append(s); });
  await pg.waitForTimeout(300);
  const sem = await ler();
  await pg.evaluate(() => document.getElementById('teste-sem-selecao')?.remove());
  const croma = (l) => l.reduce((s, c) => s + Math.max(...c) - Math.min(...c), 0) / l.length;
  const dif = com.reduce((s, c, i) => s + (Math.abs(c[0] - sem[i][0]) + Math.abs(c[1] - sem[i][1]) + Math.abs(c[2] - sem[i][2])) / 3, 0) / com.length;
  return { dif, croma: croma(com), cromaSem: croma(sem) };
}

test('Jurídico: pilares da cobertura das vagas na frente da unidade (B4-106; B3-104 no 3D em alta) — uma peça só; o pilar fica com a cor da cena (máscara), no Leve e no 3D em alta, no computador e no iPhone', { timeout: 600000 }, async (t) => {
  for (const nivel of ['leve', 'alta']) for (const ap of [COMPUTADOR, IPHONE]) {
    const nome = `${nivel}/${ap === IPHONE ? 'iPhone' : 'computador'}`;
    const pg = await abrirJuridico(ap, { historico: {} });
    if (nivel === 'alta' && !(await ligarAlta(pg))) { t.diagnostic(`${nome}: 3D em alta indisponível`); await pg.context().close(); continue; }
    for (const [bl, apto] of nivel === 'alta' ? [[4, '106'], [3, '104']] : [[4, '106']]) {
      const id = `B${bl}-${apto}`;
      await buscar(pg, bl, apto);
      const r = await conferir(pg, id, nome);
      assert.equal(r.subcaminhos, 1, `${nome} ${id}: uma peça, um caminho`);
      const m = await pilaresNaFrente(pg, id, nivel);
      assert.ok(m.pilares.length >= 1, `${nome} ${id}: um pilar na frente da parte à vista`);
      assert.equal(m.comMascara, 'url(#juridico-sel-pilares)', `${nome} ${id}: a camada da seleção mascarada pelos pilares`);
      for (const p of m.pilares) {
        assert.equal(p.mascarados, p.n, `${nome} ${id}: ${p.id} — o eixo do pilar fora da máscara ${JSON.stringify(p)}`);
        assert.ok(p.ladoMarcado >= p.n * 0.8, `${nome} ${id}: ${p.id} — ao lado do pilar a unidade continua marcada ${JSON.stringify(p)}`);
      }
      // o pixel no eixo do pilar fica como na cena (a camada da seleção não pinta o pilar; o véu tem o furo da silhueta)
      const c = await corNosPontos(pg, m.pontos);
      t.diagnostic(`${nome} ${id}: ${m.pontos.length} pontos, larguras ${m.pilares.map((p) => p.largura).join('/')} px, diferença média ${c.dif.toFixed(1)}, croma ${c.croma.toFixed(0)} (sem a seleção ${c.cromaSem.toFixed(0)})`);
      assert.ok(c.dif < 6 && Math.abs(c.croma - c.cromaSem) < 6, `${nome} ${id}: a cor do pilar muda com a seleção ${JSON.stringify(c)}`);
    }
    assert.deepEqual(pg.erros, []);
    await pg.context().close();
  }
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
