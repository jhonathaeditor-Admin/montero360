// Percursos do redesenho visual: Portaria com 0, 2 e 10 chamados; Central com o que pede atenção, os 5 setores e os
// 3 atalhos do iPhone; dado indisponível ≠ zero; foco pelo teclado; alvos de toque; texto ampliado; barra inferior
// sem cobrir conteúdo; abertura animada só na primeira vez e nunca com "reduzir movimento".
// Tudo com dados FICTÍCIOS.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { CONTAS_TESTE, entrar, limpar, ok } from '../apoio.mjs';
import { abrirNavegador, BASE, DESKTOP, entrarNoApp, fecharNavegador, IPHONE, ir, pronto, semRolagemLateral, subirApp } from './apoio-e2e.mjs';

// ordem da Central 360° (briefing do síndico): Administrativo, Financeiro e Prestação de Contas, Jurídico, Manutenções, Obras e Melhorias
const SETORES = ['administrativo', 'financeiro', 'juridico', 'manutencoes', 'obras'];
let portaria, sindico;

before(async () => {
  await subirApp();
  await limpar();
  portaria = await entrar('portaria');
  sindico = await entrar('sindico');
});
after(fecharNavegador);

const chamado = async (descricao, extra = {}) => ok(await portaria.from('m360_chamados')
  .insert({ tipo: 'corretiva', prioridade: 'normal', local_tipo: 'area_comum', area: 'Área comum (teste)', descricao, ...extra }).select('id').single());

// ---------------------------------------------------------------------------------------------------------------
test('Portaria sem chamados: "Abrir chamado" na primeira tela, frase de lista vazia, sem barra inferior', async () => {
  const pg = await entrarNoApp('portaria', IPHONE);
  assert.equal(await pg.textContent('h1'), 'Portaria');
  const botao = await pg.locator('[data-teste="abrir-chamado"]').boundingBox();
  assert.ok(botao.y + botao.height <= IPHONE.viewport.height, '"Abrir chamado" visível sem rolar');
  assert.match(await pg.textContent('[data-teste="sem-chamados"]'), /Você ainda não abriu nenhum chamado/);
  assert.equal(await pg.locator('[data-teste="historico-chamados"]').count(), 0);
  assert.equal(await pg.locator('.atalhos').count(), 0);
  // Sem texto de desenvolvimento, saudação ou slogan
  assert.doesNotMatch(await pg.textContent('#tela'), /Olá|Bom dia|Boa tarde|Bem-vind|supabase|teste de|lorem/i);
  assert.ok(await semRolagemLateral(pg));
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

let portaoId;
test('Portaria com 2 chamados: o do portão aparece primeiro, com assunto, local · hora e situação por extenso', async () => {
  const lampada = await chamado('Lâmpada queimada no hall do bloco 2. Trocar por LED.', { area: 'Hall do bloco 2' });
  const portao = await chamado('Portão de veículos não fecha. O motor faz barulho e para no meio.', { area: 'Acesso da garagem', prioridade: 'urgente' });
  portaoId = portao.id;
  // O síndico conclui a lâmpada e depois põe o portão aguardando fornecedor: o portão é o atualizado por último.
  ok(await sindico.from('m360_chamados').update({ status: 'concluido' }).eq('id', lampada.id));
  ok(await sindico.from('m360_chamados').update({ status: 'aguardando_fornecedor' }).eq('id', portao.id));

  const pg = await entrarNoApp('portaria', IPHONE);
  const itens = pg.locator('[data-teste="meu-chamado"]');
  assert.equal(await itens.count(), 2);
  const primeiro = await itens.nth(0).innerText();
  assert.match(primeiro, /Urgente · Portão de veículos não fecha/);
  assert.doesNotMatch(primeiro, /motor faz barulho/, 'o assunto é a primeira frase, não a descrição inteira');
  assert.match(primeiro, /Acesso da garagem · hoje, \d{2}h\d{2}/);
  assert.match(primeiro, /Aguardando fornecedor/);
  const segundo = itens.nth(1);
  assert.match(await segundo.innerText(), /Lâmpada queimada no hall do bloco 2[\s\S]*Concluído/);
  assert.ok(await segundo.evaluate((e) => e.classList.contains('fechado')), 'concluído se distingue dos abertos');
  // Quem procura o chamado do portão o acha pelo nome e lê a situação dentro dele.
  await pg.getByRole('link', { name: /Portão de veículos não fecha/ }).click();
  await pronto(pg);
  assert.equal(await pg.evaluate(() => location.hash), `#/chamado/${portaoId}`);
  assert.match(await pg.textContent('#tela'), /Aguardando fornecedor/);
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('Portaria com 10 chamados: lista por atualização, histórico completo leva à lista inteira, nada cobre o fim', async () => {
  for (let i = 1; i <= 8; i++) await chamado(`Interfone do apartamento ${100 + i} sem som (teste ${i}). Morador avisou.`, { local_tipo: 'apartamento', area: null, bloco: 1 + (i % 4), apto: String(100 + i) });
  const pg = await entrarNoApp('portaria', IPHONE);
  const itens = pg.locator('[data-teste="meu-chamado"]');
  assert.equal(await itens.count(), 10);
  const naTela = await itens.evaluateAll((els) => els.map((e) => e.getAttribute('href').split('/').pop()));
  const doBanco = ok(await portaria.from('m360_chamados').select('id').order('atualizado_em', { ascending: false })).map((c) => c.id);
  assert.deepEqual(naTela, doBanco, 'ordem: o atualizado por último primeiro');
  // Um nome de local longo não estoura a linha
  assert.ok(await semRolagemLateral(pg));
  await pg.evaluate(() => scrollTo(0, document.body.scrollHeight));
  const ultimo = await itens.nth(9).boundingBox();
  assert.ok(ultimo.y + ultimo.height <= IPHONE.viewport.height, 'o último chamado aparece inteiro no fim da rolagem');
  await pg.click('[data-teste="historico-chamados"]');
  await pronto(pg);
  assert.doesNotMatch(await pg.textContent('#tela'), /Sem acesso/);
  assert.ok(await pg.locator('#tela >> text=Portão de veículos não fecha').count() >= 1);
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

// ---------------------------------------------------------------------------------------------------------------
test('Central no iPhone: pede atenção e o primeiro setor na primeira tela; 3 atalhos com nome completo; um toque no cartão abre o setor', async () => {
  ok(await sindico.rpc('m360_abrir_primeiro_caixa', { p_inicio: '2026-12-01' }));
  ok(await sindico.rpc('m360_registrar_pagamento_manual', { p_campos: { justificativa: 'Pago em dinheiro (teste)', data_pagamento: '2026-12-02', valor_centavos: 25000, forma: 'dinheiro', favorecido_nome: 'Chaveiro Fictício', setor: 'manutencoes' } }));
  ok(await sindico.from('m360_ocorrencias').insert({ bloco: 3, apto: '201', categoria: 'barulho', descricao: 'Som alto (teste)', data_fato: '2026-12-01T23:00:00-03:00' }));

  const pg = await entrarNoApp('sindico', IPHONE);
  const altura = IPHONE.viewport.height;
  const barra = await pg.locator('.atalhos').boundingBox();
  // Central 360°: o que pede atenção aparece na linha do próprio setor, na primeira tela (o resumo completo vem logo abaixo)
  const urg = await pg.locator('[data-teste="cartao-manutencoes"] .pendencia').first().boundingBox();
  assert.ok(urg && urg.y + urg.height <= barra.y, 'o que pede atenção aparece na primeira tela');
  assert.match(await pg.textContent('[data-teste="atencao"]'), /1 chamado urgente/);
  const fin = await pg.locator('[data-teste="cartao-financeiro"] .dado-principal').boundingBox();
  assert.ok(fin.y + fin.height <= barra.y, 'o valor do Financeiro aparece na primeira tela, acima da barra');
  // Os 3 atalhos pelo nome acessível completo, visíveis, com área de toque de 44 px
  for (const nome of ['Documento: enviar documento', 'Chamado: fotografar e abrir chamado', 'Gastos do mês: comprovantes e pagamentos']) {
    const a = pg.getByRole('link', { name: nome, exact: true });
    assert.ok(await a.isVisible(), nome);
    const q = await a.boundingBox();
    assert.ok(q.height >= 44 && q.width >= 44, `${nome}: ${q.width}×${q.height}`);
    assert.ok(q.y + q.height <= altura, `${nome} dentro da tela`);
  }
  // A barra respeita a área segura do iPhone (a regra usa env(safe-area-inset-bottom) e a página usa viewport-fit=cover).
  assert.match(await pg.getAttribute('meta[name=viewport]', 'content'), /viewport-fit=cover/);
  assert.ok(await pg.evaluate(() => [...document.styleSheets].some((f) => { try { return [...f.cssRules].some((r) => r.selectorText === '.atalhos' && /safe-area-inset-bottom/.test(r.cssText)); } catch { return false; } })));
  // Um toque no corpo do cartão (fora do "Entrar") já abre o setor
  const valor = await pg.locator('[data-teste="cartao-financeiro"] .dado-principal').boundingBox();
  await pg.touchscreen.tap(valor.x + valor.width / 2, valor.y + valor.height / 2);
  await pronto(pg);
  assert.equal(await pg.evaluate(() => location.hash), '#/s/financeiro');
  await pg.click('[data-teste="voltar-central"]');
  await pronto(pg);
  // A pendência do cartão leva direto às notas
  await pg.locator('[data-teste="cartao-manutencoes"] .pendencia').tap();
  await pronto(pg);
  assert.equal(await pg.evaluate(() => location.hash), `#/chamado/${portaoId}`);
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('Central: consulta que falha mostra "indisponível", nunca um zero', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  // a decisão do cartão: o valor com nota pendente (ou o conferido, sem pendência)
  assert.match(await pg.textContent('[data-teste="cartao-financeiro"]'), /Com nota pendente R\$|Conferido R\$/);
  assert.match(await pg.textContent('[data-teste="cartao-juridico"]'), /Bloco 3 · 1/);
  await pg.route(/\/rest\/v1\/(m360_v_pagamentos|m360_ocorrencias)\?/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"indisponível (teste)"}' }));
  await ir(pg, '#/');
  const fin = await pg.textContent('[data-teste="cartao-financeiro"]');
  assert.match(fin, /indisponível agora/);
  assert.doesNotMatch(fin, /(Conferido|nota pendente) R\$\s0,00/);
  const jur = await pg.textContent('[data-teste="cartao-juridico"]');
  assert.match(jur, /Divisão por bloco indisponível agora/);
  assert.match(jur, /1\s*ocorrência em aberto/, 'o total que veio do resumo continua certo');
  assert.doesNotMatch(jur + fin, /503|indisponível \(teste\)|PGRST|status/i, 'sem texto técnico');
  await pg.context().close();
});

// ---------------------------------------------------------------------------------------------------------------
test('teclado: Tab percorre atalhos e os 5 setores na ordem, sempre com foco visível', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  const visitados = [];
  for (let i = 0; i < 40 && visitados.filter((v) => v.startsWith('entrar-')).length < 5; i++) {
    await pg.keyboard.press('Tab');
    const f = await pg.evaluate(() => {
      const e = document.activeElement;
      const anel = (s) => s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2;
      return { teste: e.dataset.teste ?? e.className, visivel: e.matches(':focus-visible') && (anel(getComputedStyle(e)) || anel(getComputedStyle(e, '::after'))) };
    });
    visitados.push(f.teste);
    assert.ok(f.visivel, `foco visível em ${f.teste}`);
  }
  const ordem = visitados.filter((v) => /^(atalho|entrar)-/.test(v));
  assert.deepEqual(ordem, ['atalho-enviar', 'atalho-chamado', 'atalho-gastos', ...SETORES.map((s) => `entrar-${s}`)]);
  // Enter no "Entrar" abre o setor
  await pg.keyboard.press('Enter');
  await pronto(pg);
  assert.equal(await pg.evaluate(() => location.hash), '#/s/obras');
  await pg.context().close();

  const pp = await entrarNoApp('portaria', IPHONE);
  for (let i = 0; i < 10; i++) {
    await pp.keyboard.press('Tab');
    if (await pp.evaluate(() => document.activeElement.dataset.teste === 'abrir-chamado')) break;
  }
  assert.ok(await pp.evaluate(() => document.activeElement.dataset.teste === 'abrir-chamado' && getComputedStyle(document.activeElement).outlineStyle !== 'none'));
  await pp.context().close();
});

test('alvos de toque no iPhone: todo comando tem ao menos 44 × 44 px tocáveis', async () => {
  for (const papel of ['sindico', 'portaria', 'zeladora']) {
    const pg = await entrarNoApp(papel, IPHONE);
    const pequenos = await pg.evaluate(() => [...document.querySelectorAll('#app a, #app button, #app summary')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')
      .map((e) => {
        const q = e.getBoundingClientRect();
        // A área tocável pode ir além do desenho (pseudo-elemento ::after posicionado), como nos avisos da Central.
        const d = getComputedStyle(e, '::after');
        const extra = d.content !== 'none' && d.position === 'absolute' ? -parseFloat(d.top) - parseFloat(d.bottom) : 0;
        return { nome: e.dataset.teste || e.getAttribute('aria-label') || e.textContent.trim().slice(0, 30), l: Math.round(q.width), a: Math.round(q.height + Math.max(0, extra)) };
      })
      .filter((x) => x.l < 44 || x.a < 44));
    assert.deepEqual(pequenos, [], `${papel}: ${JSON.stringify(pequenos)}`);
    await pg.context().close();
  }
});

test('texto ampliado a 200%: sem rolagem lateral, nada cortado e a barra inferior não cobre o fim da Central', async () => {
  for (const papel of ['sindico', 'portaria', 'zeladora']) {
    const pg = await entrarNoApp(papel, IPHONE);
    await pg.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await pg.waitForTimeout(150);
    assert.ok(await semRolagemLateral(pg), `${papel}: sem rolagem lateral`);
    const cortados = await pg.evaluate(() => [...document.querySelectorAll('#app h1, #app h2, #app .btn, #app .atalho, #app .dado-principal, #app .chamado-item')]
      .filter((e) => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1).map((e) => e.dataset.teste || e.textContent.trim().slice(0, 30)));
    assert.deepEqual(cortados, [], `${papel}: ${cortados}`);
    if (papel !== 'portaria') {
      await pg.evaluate(() => scrollTo(0, document.body.scrollHeight));
      await pg.waitForTimeout(100);
      const barra = await pg.locator('.atalhos').boundingBox();
      assert.ok(barra.y + barra.height <= IPHONE.viewport.height + 1, `${papel}: a barra inteira cabe na tela`);
      const fim = await pg.evaluate(() => Math.max(...[...document.querySelectorAll('#tela *')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect().bottom)));
      assert.ok(fim <= barra.y + 1, `${papel}: o fim do conteúdo (${fim}) fica acima da barra (${barra.y})`);
    }
    await pg.context().close();
  }
});

// ---------------------------------------------------------------------------------------------------------------
async function sessaoCom(movimento) {
  const b = await abrirNavegador();
  const ctx = await b.newContext({ ...IPHONE, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', reducedMotion: movimento });
  // Registra se o vídeo de abertura chegou a ser posto na página e quantas transições de tela foram pedidas.
  await ctx.addInitScript(() => {
    window.__abertura = 0; window.__transicoes = 0;
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && (n.matches('video.maquete-abertura') || n.querySelector?.('video.maquete-abertura'))) window.__abertura++; })
      .observe(document, { childList: true, subtree: true });
    const vt = document.startViewTransition?.bind(document);
    if (vt) document.startViewTransition = (f) => { window.__transicoes++; return vt(f); };
  });
  const pg = await ctx.newPage();
  await pg.goto(BASE);
  await pg.fill('input[name=usuario]', CONTAS_TESTE.sindico.login);
  await pg.fill('input[name=senha]', CONTAS_TESTE.sindico.senha);
  await pg.click('button[type=submit]');
  await pronto(pg);
  return pg;
}

test('"reduzir movimento": sem vídeo nem transição; a cena aparece parada no quadro final', async () => {
  const pg = await sessaoCom('reduce');
  const img = pg.locator('.palco .vista-quadro').first();
  await pg.waitForFunction(() => { const i = document.querySelector('.palco .vista-quadro'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 15000 });
  assert.ok(await img.isVisible(), 'quadro da cena carregado');
  await pg.locator('[data-teste="entrar-manutencoes"]').tap();
  await pronto(pg);
  await pg.waitForSelector('[data-teste="chegada-setor"]');
  assert.equal(await pg.locator('.vista-video.tocando').count(), 0, 'nenhum vídeo tocando');
  assert.equal(await pg.evaluate(() => window.__transicoes), 0);
  await pg.context().close();
});

test('movimento normal: título e dado compõem a chegada; voltar à Central reencontra o setor de onde saiu', async () => {
  const pg = await sessaoCom('no-preference');
  await pg.locator('[data-teste="entrar-manutencoes"]').tap();
  await pronto(pg);
  await pg.waitForSelector('[data-teste="chegada-setor"].entrou', { timeout: 15000 });
  await pg.waitForSelector('.corpo-setor.pronto');
  await pg.click('[data-teste="voltar-central"]');
  await pronto(pg);
  const volta = await pg.locator('[data-teste="cartao-manutencoes"]').boundingBox();
  assert.ok(volta.y >= 0 && volta.y < IPHONE.viewport.height - 80, `linha de Manutenções à vista ao voltar (y=${volta.y})`);
  assert.equal(await pg.locator('.palco').count(), 1, 'um palco só');
  await pg.context().close();
});
