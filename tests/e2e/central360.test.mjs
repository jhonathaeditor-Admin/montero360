// Central 360° no navegador (iPhone e computador), com dados FICTÍCIOS:
//   giro do condomínio, entrada direta nos cinco setores, envio de documento sem Explorar, Explorar, gesto lateral,
//   setas, arraste e teclado, toques rápidos (vai para a última escolha), movimento reduzido, Jurídico (busca e toque
//   apontam para a mesma unidade; apartamento inexistente; unidade sem ocorrências; perfil sem permissão), troca Leve ×
//   3D em alta e os destinos "Voltar à exploração" e "Ir à Central".
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { entrar, limpar, ok } from '../apoio.mjs';
import { DESKTOP, entrarNoApp, fecharNavegador, IPHONE, ir, pronto, subirApp, semRolagemLateral } from './apoio-e2e.mjs';

const SETORES = ['administrativo', 'financeiro', 'juridico', 'manutencoes', 'obras'];
const NOMES = { administrativo: 'Administrativo', financeiro: 'Financeiro e Prestação de Contas', juridico: 'Jurídico', manutencoes: 'Manutenções', obras: 'Obras e Melhorias' };
let s;
before(async () => {
  await subirApp();
  await limpar();
  s = await entrar('sindico');
  ok(await s.rpc('m360_abrir_primeiro_caixa', { p_inicio: '2026-12-01' }));
  // unidades com histórico (bloco 3, aptos 304 e 204) e nenhuma ocorrência no bloco 4, apto 305 nem no 202/203/206
  ok(await s.from('m360_ocorrencias').insert([
    { bloco: 3, apto: '304', data_fato: '2026-12-01T23:00:00-03:00', categoria: 'barulho', descricao: 'Som alto após 22h (teste)', status: 'aberta' },
    { bloco: 3, apto: '304', data_fato: '2026-12-04T22:30:00-03:00', categoria: 'conduta', descricao: 'Discussão na garagem (teste)', status: 'notificada' },
    { bloco: 3, apto: '204', data_fato: '2026-11-29T22:40:00-03:00', categoria: 'barulho', descricao: 'Som alto depois das 22h (teste, fictício)', status: 'aberta' },
  ]), 'ocorrências fictícias');
});
after(fecharNavegador);

const chegou = (pg) => pg.waitForSelector('[data-teste="chegada-setor"] h1', { timeout: 15000 });
const tituloSetor = (pg) => pg.textContent('[data-teste="chegada-setor"] h1');

test('Central 360° no iPhone: cena e os cinco setores legíveis no primeiro quadro, giro e atalhos ao alcance', async () => {
  const pg = await entrarNoApp('sindico', IPHONE, { tema: 'claro' });
  await pg.waitForSelector('[data-teste="palco-360"]');
  // os cinco acessos, com nome e resumo, dentro da área visível
  for (const st of SETORES) {
    const c = pg.locator(`[data-teste="cartao-${st}"]`);
    assert.equal(await c.count(), 1, st);
    const box = await c.boundingBox();
    assert.ok(box && box.y + box.height <= 664 + 1, `${st} visível sem rolar (y=${box?.y})`);
    assert.match(await c.textContent(), new RegExp(NOMES[st].split(' ')[0]));
  }
  assert.ok(await semRolagemLateral(pg), 'sem rolagem lateral');
  // Documento, Chamado e Gastos do mês ao alcance, sem giro nem passeio
  for (const a of ['Documento', 'Chamado', 'Gastos do mês']) assert.ok(await pg.locator('nav.atalhos', { hasText: a }).isVisible(), a);
  // giro: botões e teclado mudam o ângulo (slider acessível)
  const area = pg.locator('[data-teste="area-giro"]');
  assert.equal(await area.getAttribute('aria-valuenow'), '0');
  await pg.click('[data-teste="girar-direita"]');
  await pg.waitForFunction(() => document.querySelector('[data-teste="area-giro"]').getAttribute('aria-valuenow') !== '0');
  await area.focus(); await pg.keyboard.press('Home');
  // entrada direta num setor, sem Explorar
  await pg.click('[data-teste="entrar-financeiro"]');
  await chegou(pg);
  assert.equal(await tituloSetor(pg), NOMES.financeiro);
  await pg.waitForSelector('.corpo-setor.pronto');
});

test('Gesto lateral no iPhone percorre os cinco setores em ordem; botões equivalentes', async () => {
  const pg = await entrarNoApp('sindico', IPHONE);
  await ir(pg, '#/s/administrativo'); await chegou(pg);
  const area = await pg.locator('[data-teste="area-exploracao"]').boundingBox();
  for (let k = 1; k < SETORES.length; k++) {
    // deslize da direita para a esquerda dentro da área de exploração
    const y = area.y + area.height * 0.25;
    await pg.mouse.move(area.x + area.width * 0.85, y); await pg.mouse.down();
    await pg.mouse.move(area.x + area.width * 0.45, y, { steps: 6 }); await pg.mouse.move(area.x + area.width * 0.15, y, { steps: 6 }); await pg.mouse.up();
    await pg.waitForURL(new RegExp(`#/s/${SETORES[k]}$`)); await pronto(pg); await chegou(pg);
    assert.equal(await tituloSetor(pg), NOMES[SETORES[k]]);
    assert.match(await pg.textContent('[data-teste="chegada-setor"] .chegada-ordem'), new RegExp(`${k + 1} de 5`));
  }
  await pg.click('[data-teste="setor-proximo"]'); await pg.waitForURL(/#\/s\/administrativo$/); await pronto(pg); await chegou(pg);
  await pg.click('[data-teste="setor-anterior"]'); await pg.waitForURL(/#\/s\/obras$/); await pronto(pg); await chegou(pg);
  // o gesto não vale fora da área de exploração (a lista rola normalmente)
  await pg.evaluate(() => window.scrollTo(0, 0));
  assert.match(pg.url(), /#\/s\/obras$/);
});

test('Computador: o mesmo setor pelo nome, pelas setas, pelo arraste e pelo teclado', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  await pg.click('[data-teste="entrar-manutencoes"]'); await chegou(pg);
  assert.equal(await tituloSetor(pg), NOMES.manutencoes);
  await pg.click('[data-teste="nav-juridico"]'); await pg.waitForURL(/#\/s\/juridico$/); await pronto(pg); await chegou(pg);
  await pg.click('[data-teste="setor-proximo"]'); await pg.waitForURL(/#\/s\/manutencoes$/); await pronto(pg); await chegou(pg);
  const a = await pg.locator('[data-teste="area-exploracao"]').boundingBox();
  await pg.mouse.move(a.x + a.width * 0.2, a.y + 60); await pg.mouse.down(); await pg.mouse.move(a.x + a.width * 0.8, a.y + 60, { steps: 10 }); await pg.mouse.up();
  await pg.waitForURL(/#\/s\/juridico$/); await pronto(pg); await chegou(pg);
  await pg.locator('[data-teste="area-exploracao"]').focus(); await pg.keyboard.press('ArrowRight');
  await pg.waitForURL(/#\/s\/manutencoes$/); await pronto(pg); await chegou(pg);
  assert.equal(await tituloSetor(pg), NOMES.manutencoes);
});

test('Toques rápidos vão para a última escolha, sem empilhar títulos nem trajetórias', async () => {
  const pg = await entrarNoApp('sindico', IPHONE);
  await ir(pg, '#/s/administrativo'); await chegou(pg);
  for (let k = 0; k < 3; k++) await pg.click('[data-teste="setor-proximo"]', { noWaitAfter: true });
  await pg.waitForURL(/#\/s\/manutencoes$/); await pronto(pg); await chegou(pg);
  await pg.waitForTimeout(600);
  assert.equal(await pg.locator('[data-teste="chegada-setor"]').count(), 1, 'um título só');
  assert.equal(await tituloSetor(pg), NOMES.manutencoes);
  assert.equal(await pg.locator('.palco').count(), 1, 'um palco só');
});

test('Movimento reduzido: quadros finais e as mesmas ações', async () => {
  const pg = await entrarNoApp('sindico', { ...IPHONE, reducedMotion: 'reduce' });
  await pg.click('[data-teste="entrar-obras"]'); await chegou(pg);
  await pg.waitForSelector('.corpo-setor.pronto', { timeout: 3000 });
  assert.equal(await pg.locator('.vista-video.tocando').count(), 0, 'nenhum vídeo tocando');
  await pg.click('[data-teste="setor-anterior"]'); await pg.waitForURL(/#\/s\/manutencoes$/); await pronto(pg); await chegou(pg);
});

test('Explorar: parte da vista aérea e termina no ambiente de operações, com os setores à mão', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  await pg.click('[data-teste="explorar"]');
  await pg.waitForSelector('.palco.operacoes', { timeout: 30000 });
  assert.ok(await pg.locator('[data-teste="voltar-aerea"]').isVisible());
  await pg.click('[data-teste="entrar-administrativo"]'); await chegou(pg);
  assert.equal(await tituloSetor(pg), NOMES.administrativo);
});

// --- Jurídico: seleção arquitetônica da unidade (uma silhueta, a etiqueta "B3 · 204", a ficha sem cobrir a unidade) ---
const buscarUnidade = async (pg, bloco, apto) => {
  await pg.selectOption('[data-teste="busca-bloco"]', String(bloco)); await pg.fill('[data-teste="busca-apto"]', String(apto)); await pg.click('[data-teste="busca-localizar"]');
};
/** Lê a seleção desenhada e os retângulos (viewport) do palco, da ficha, da busca, da silhueta e da etiqueta. */
const lerSelecao = (pg) => pg.evaluate(() => {
  const caixa = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x0: b.left, y0: b.top, x1: b.right, y1: b.bottom }; };
  const filetes = [...document.querySelectorAll('[data-teste="silhueta-unidade"]')].filter((e) => e.getClientRects().length && e.closest('svg').style.display !== 'none');
  const et = document.querySelector('[data-teste="etiqueta-unidade"]');
  return { n: filetes.length, subcaminhos: (filetes[0]?.getAttribute('d')?.match(/M/g) ?? []).length, unidade: filetes[0]?.dataset.unidade ?? null,
    etiqueta: et && !et.hidden ? et.textContent : null, e: caixa(et), s: caixa(filetes[0]), palco: caixa(document.querySelector('[data-teste="palco-360"]')),
    ficha: caixa(document.querySelector('[data-teste="ficha-unidade"].visivel')), busca: caixa(document.querySelector('.juridico-busca')),
    buscaVisivel: getComputedStyle(document.querySelector('.juridico-busca')).visibility !== 'hidden',
    atuais: [...document.querySelectorAll('.juridico-alvos [aria-current]')].map((n) => n.dataset.unidade), titulo: document.querySelector('#ficha-tit')?.textContent.trim() };
});
const cruza = (a, b) => a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5;
const dentro = (a, b) => a.x0 >= b.x0 - 1 && a.x1 <= b.x1 + 1 && a.y0 >= b.y0 - 1 && a.y1 <= b.y1 + 1;
/**
 * Espera a silhueta da unidade `id` e confere: UM caminho de contorno com UM subcaminho (sem linha interna), a
 * etiqueta curta dentro do palco, fora da ficha e fora da unidade, e a unidade inteira na área livre (fora da ficha).
 */
async function conferirSelecao(pg, id, { celular }) {
  await pg.waitForSelector(`[data-teste="silhueta-unidade"][data-unidade="${id}"]`, { state: 'visible', timeout: 25000 });
  await pg.waitForTimeout(800); // a ficha termina de entrar (0,35 s) e a aquisição do contorno (0,6 s)
  const r = await lerSelecao(pg);
  const [, b, a] = /^B(\d)-(\d+)$/.exec(id);
  assert.equal(r.n, 1, `${id}: uma silhueta só`);
  assert.equal(r.subcaminhos, 1, `${id}: um contorno só (sem linhas internas entre os trechos)`);
  assert.equal(r.unidade, id);
  assert.equal(r.etiqueta, `B${b} · ${a}`);
  assert.equal(r.titulo, `Bloco ${b} · Apto ${a}`);
  assert.ok(dentro(r.e, r.palco), `etiqueta dentro do palco: ${JSON.stringify(r.e)} × ${JSON.stringify(r.palco)}`);
  assert.ok(!cruza(r.e, r.ficha), `etiqueta fora da ficha: ${JSON.stringify(r.e)} × ${JSON.stringify(r.ficha)}`);
  assert.ok(!cruza(r.e, r.s), 'a etiqueta não cobre a unidade');
  assert.ok(dentro(r.s, r.palco) && !cruza(r.s, r.ficha), `unidade na área livre: ${JSON.stringify(r.s)} × ficha ${JSON.stringify(r.ficha)}`);
  if (celular && r.buscaVisivel) assert.ok(!cruza(r.s, r.busca) && !cruza(r.e, r.busca), 'nem a unidade nem a etiqueta sob a busca');
  return r;
}

test('Jurídico: B3-204 pela busca e pelo toque — o mesmo registro, UMA silhueta e a etiqueta fora da ficha; apto inexistente; unidade sem histórico', async () => {
  for (const ap of [IPHONE, DESKTOP]) {
    const celular = ap === IPHONE;
    const pg = await entrarNoApp('sindico', ap);
    await ir(pg, '#/s/juridico'); await chegou(pg);
    await pg.waitForSelector('[data-teste="busca-apto"]');
    // inexistente
    await buscarUnidade(pg, 3, '909');
    await pg.waitForSelector('.juridico-aviso:not([hidden])');
    assert.match(await pg.textContent('.juridico-aviso'), /não existe no Bloco 3/);
    assert.equal(await pg.locator('[data-teste="ficha-unidade"].visivel').count(), 0);
    assert.equal((await lerSelecao(pg)).n, 0, 'nada selecionado');
    // B3-204 pela busca: ficha, histórico (só agora, depois da seleção) e a silhueta
    await buscarUnidade(pg, 3, '204');
    await pg.waitForSelector('[data-teste="ficha-unidade"].visivel');
    await pg.waitForSelector('[data-teste="historico-lista"]');
    const registro = await pg.getAttribute('[data-teste="historico-item"]', 'href');
    const pelaBusca = await conferirSelecao(pg, 'B3-204', { celular });
    assert.deepEqual(pelaBusca.atuais, ['B3-204'], 'a região tocável da unidade marcada como atual');
    if (celular) {
      // ficha parcial; ao subir (botão equivalente ao arraste), a unidade continua visível acima dela
      assert.equal(await pg.getAttribute('[data-teste="ficha-expandir"]', 'aria-expanded'), 'false');
      await pg.click('[data-teste="ficha-expandir"]');
      assert.equal(await pg.getAttribute('[data-teste="ficha-expandir"]', 'aria-expanded'), 'true');
      await pg.waitForTimeout(700);
      const r = await lerSelecao(pg);
      assert.ok(r.ficha.y0 < pelaBusca.ficha.y0 - 40, 'a ficha subiu');
      assert.equal(r.n, 1);
      assert.ok(dentro(r.s, r.palco) && r.s.y1 <= r.ficha.y0 + 1, `o alvo continua visível com a ficha expandida: ${JSON.stringify(r.s)} × ${JSON.stringify(r.ficha)}`);
      assert.ok(dentro(r.e, r.palco) && !cruza(r.e, r.ficha), 'etiqueta à vista com a ficha expandida');
      await pg.click('[data-teste="ficha-expandir"]');
      await pg.waitForTimeout(600);
      await conferirSelecao(pg, 'B3-204', { celular });
    } else {
      // computador: a ficha acompanha o conteúdo curto (sem painel alto e vazio)
      const f = pelaBusca.ficha, alturaUtil = await pg.evaluate(() => innerHeight);
      assert.ok(f.y1 - f.y0 < alturaUtil * 0.6, `ficha na altura do conteúdo: ${f.y1 - f.y0}px`);
    }
    // o toque na fachada aponta para o mesmo registro (mesmo id, mesma ficha)
    await pg.click('[data-teste="ficha-fechar"]');
    await pg.waitForFunction(() => !document.querySelector('[data-teste="ficha-unidade"].visivel'));
    assert.equal((await lerSelecao(pg)).n, 0, 'fechar a ficha tira a seleção');
    await pg.locator('[data-teste="unidade-B3-204"]').click();
    await pg.waitForSelector('[data-teste="historico-lista"]');
    assert.equal(await pg.getAttribute('[data-teste="historico-item"]', 'href'), registro, 'mesmo registro');
    await conferirSelecao(pg, 'B3-204', { celular });
    // unidade válida sem ocorrências (outra face, outro bloco): histórico vazio e a silhueta dela
    await buscarUnidade(pg, 4, '305');
    await pg.waitForSelector('[data-teste="historico-vazio"]');
    assert.equal((await pg.textContent('#ficha-tit')).trim(), 'Bloco 4 · Apto 305');
    await conferirSelecao(pg, 'B4-305', { celular });
    assert.deepEqual(pg.erros, []);
    await pg.context().close();
  }
});

test('Jurídico: vizinhas (B3-202 → B3-204 → B3-206) — só a última fica selecionada; B3-203 (fundos) vira a câmera', async () => {
  for (const ap of [IPHONE, DESKTOP]) {
    const celular = ap === IPHONE;
    const pg = await entrarNoApp('sindico', ap);
    await ir(pg, '#/s/juridico'); await chegou(pg);
    await pg.waitForSelector('[data-teste="busca-apto"]');
    await buscarUnidade(pg, 3, '202');
    await conferirSelecao(pg, 'B3-202', { celular });
    for (const id of ['B3-204', 'B3-206']) {
      await buscarUnidade(pg, 3, id.slice(3));
      const r = await conferirSelecao(pg, id, { celular });
      assert.deepEqual(r.atuais, [id], 'só a nova região marcada');
      assert.equal(await pg.locator('[data-teste="etiqueta-unidade"]:not([hidden])').count(), 1, 'uma etiqueta só');
    }
    // vizinha pelo toque: a mesma troca
    await pg.click('[data-teste="ficha-fechar"]');
    await pg.waitForFunction(() => !document.querySelector('[data-teste="ficha-unidade"].visivel'));
    await pg.locator('[data-teste="unidade-B3-204"]').click();
    const r = await conferirSelecao(pg, 'B3-204', { celular });
    assert.deepEqual(r.atuais, ['B3-204']);
    // fundos: a câmera vira para os fundos e a silhueta aparece lá
    await buscarUnidade(pg, 3, '203');
    await pg.waitForFunction(() => document.querySelector('[data-teste="juridico-virar"]')?.getAttribute('aria-label') === 'Ver a entrada', null, { timeout: 25000 });
    await conferirSelecao(pg, 'B3-203', { celular });
    assert.match(await pg.evaluate(() => document.querySelector('.vista-quadro.sobre.pronto')?.getAttribute('src') ?? ''), /juridico-ir-B3-fundos/);
    await pg.waitForSelector('[data-teste="historico-vazio"]');
    assert.deepEqual(pg.erros, []);
    await pg.context().close();
  }
});

test('Jurídico no 3D em alta: B3-204 pela busca e pelo toque, a mesma silhueta (projetada a cada quadro) e a etiqueta', async (t) => {
  for (const ap of [DESKTOP, IPHONE]) {
    const celular = ap === IPHONE;
    const pg = await entrarNoApp('sindico', ap);
    await ir(pg, '#/s/juridico'); await chegou(pg);
    await pg.click('[data-teste="qualidade-alta"]');
    await pg.click('[data-teste="baixar-alta"]');
    await pg.waitForFunction(() => !document.querySelector('[data-teste="carregando-alta"]'), null, { timeout: 120000 });
    if (await pg.evaluate(() => document.querySelector('.palco').dataset.qualidade) !== 'alta') { t.skip('3D em alta indisponível neste navegador'); await pg.context().close(); return; }
    await pg.waitForSelector('[data-teste="busca-apto"]');
    await buscarUnidade(pg, 3, '204');
    await pg.waitForSelector('[data-teste="historico-lista"]');
    const registro = await pg.getAttribute('[data-teste="historico-item"]', 'href');
    const r = await conferirSelecao(pg, 'B3-204', { celular });
    assert.equal(await pg.locator('canvas.visor3d').count(), 1, 'a cena 3D por baixo');
    // o toque no mesmo ponto da fachada (ficha fechada, câmera parada) chega à mesma unidade e ao mesmo registro
    const x = (r.s.x0 + r.s.x1) / 2, y = (r.s.y0 + r.s.y1) / 2;
    await pg.click('[data-teste="ficha-fechar"]');
    await pg.waitForFunction(() => !document.querySelector('[data-teste="ficha-unidade"].visivel'));
    assert.equal((await lerSelecao(pg)).n, 0);
    await pg.mouse.click(x, y);
    await pg.waitForSelector('[data-teste="historico-lista"]');
    assert.equal(await pg.getAttribute('[data-teste="historico-item"]', 'href'), registro, 'mesmo registro pelo toque');
    await conferirSelecao(pg, 'B3-204', { celular });
    if (celular) {
      // a ficha sobe: a câmera reenquadra e a silhueta acompanha
      await pg.click('[data-teste="ficha-expandir"]');
      await pg.waitForTimeout(900);
      const e = await lerSelecao(pg);
      assert.equal(e.n, 1);
      assert.ok(dentro(e.s, e.palco) && e.s.y1 <= e.ficha.y0 + 1, `o alvo continua visível com a ficha expandida (3D): ${JSON.stringify(e.s)} × ${JSON.stringify(e.ficha)}`);
    }
    assert.deepEqual(pg.erros, []);
    await pg.context().close();
  }
});

test('Jurídico é exclusivo do síndico: portaria e zeladora não veem a área nem o histórico', async () => {
  for (const papel of ['portaria', 'zeladora']) {
    const pg = await entrarNoApp(papel, IPHONE);
    await ir(pg, '#/s/juridico');
    assert.match(await pg.textContent('#tela'), /Sem acesso/);
    assert.equal(await pg.locator('[data-teste="ficha-unidade"]').count(), 0);
    const r = await entrar(papel);
    const { data } = await r.from('m360_ocorrencias').select('id');
    assert.equal((data ?? []).length, 0, `${papel} não lê ocorrências`);
    await pg.context().close();
  }
});

test('Leve × 3D em alta: tamanho antes de baixar, escolha lembrada e o mesmo setor depois da troca', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  await pg.click('[data-teste="entrar-juridico"]'); await chegou(pg);
  await pg.click('[data-teste="qualidade-alta"]');
  await pg.waitForSelector('[data-teste="confirmar-alta"]');
  assert.match(await pg.textContent('[data-teste="confirmar-alta"]'), /baixa .*(MB|megabytes)/);
  await pg.click('[data-teste="baixar-alta"]');
  // carrega o 3D ou, se falhar, oferece continuar no leve / ir ao setor — nos dois casos o setor é o mesmo
  await pg.waitForFunction(() => !document.querySelector('[data-teste="carregando-alta"]'), null, { timeout: 120000 });
  assert.match(pg.url(), /#\/s\/juridico$/);
  assert.equal(await tituloSetor(pg), NOMES.juridico);
  const modo = await pg.evaluate(() => document.querySelector('.palco').dataset.qualidade);
  if (modo === 'alta') assert.equal(await pg.evaluate(() => localStorage.getItem('m360.qualidade')), 'alta');
  else assert.equal(await pg.locator('[data-teste="falha-alta"]').count(), 1);
  await pg.click('[data-teste="qualidade-leve"]');
  assert.equal(await pg.evaluate(() => localStorage.getItem('m360.qualidade')), 'leve');
  assert.equal(await tituloSetor(pg), NOMES.juridico);
});

test('Registro → "Voltar à exploração" retoma o setor; "Ir à Central" volta à vista aérea', async () => {
  const pg = await entrarNoApp('sindico', IPHONE);
  await pg.click('[data-teste="entrar-juridico"]'); await chegou(pg);
  // com a ficha de uma unidade aberta, abrir o registro: a ficha sai junto com a cena
  await pg.waitForSelector('[data-teste="busca-apto"]');
  await pg.selectOption('[data-teste="busca-bloco"]', '3'); await pg.fill('[data-teste="busca-apto"]', '304'); await pg.click('[data-teste="busca-localizar"]');
  await pg.waitForSelector('[data-teste="ficha-unidade"].visivel');
  const { data } = await s.from('m360_ocorrencias').select('id').eq('unidade', '3-304').limit(1).single();
  await ir(pg, `#/ocorrencia/${data.id}`);
  await pg.waitForSelector('[data-teste="retorno-exploracao"]');
  assert.equal(await pg.locator('[data-teste="ficha-unidade"]').count(), 0, 'a ficha não fica por cima do registro');
  await pg.click('[data-teste="voltar-exploracao"]');
  await pg.waitForURL(/#\/s\/juridico$/); await pronto(pg); await chegou(pg);
  await ir(pg, `#/ocorrencia/${data.id}`);
  await pg.click('[data-teste="ir-central"]');
  await pg.waitForURL(/#\/$/); await pronto(pg);
  await pg.waitForSelector('[data-teste="cartao-administrativo"]');
  assert.equal(await pg.locator('.palco.operacoes').count(), 0, 'vista aérea inicial');
});

// ---------------------------------------------------------------------------------------------------------------
// Central: foco de leitura no pouso, atalhos no quadro de chegada (pelo perfil) e cartões sem reticências.
// Dados FICTÍCIOS acrescentados aqui (depois dos percursos acima, que não dependem deles).
const leitura = (pg) => pg.evaluate(() => { const l = document.querySelector('[data-teste="leitura"]'); return { ativa: l?.dataset.ativa, setor: l?.dataset.setor }; });
/** Registra cada vez que o foco acende: o setor dele e o do endereço, se a chegada já pousou e se havia vídeo em curso. */
const gravarFocos = (pg) => pg.evaluate(() => {
  window.__focos = [];
  const l = document.querySelector('[data-teste="leitura"]');
  new MutationObserver(() => {
    if (l.dataset.ativa !== 'true') return;
    const c = document.querySelector('[data-teste="chegada-setor"]');
    window.__focos.push({ setor: l.dataset.setor, endereco: /^#\/s\/([a-z]+)/.exec(location.hash)?.[1] ?? null,
      pousou: !!c?.classList.contains('entrou'), video: !!document.querySelector('.vista-video.tocando'), titulo: c?.querySelector('h1')?.textContent ?? null });
  }).observe(l, { attributes: true, attributeFilter: ['data-ativa'] });
});
const focos = (pg) => pg.evaluate(() => window.__focos);
const focoEm = (pg, setor, timeout = 20000) => pg.waitForSelector(`[data-teste="leitura"][data-ativa="true"][data-setor="${setor}"]`, { timeout });

test('Foco de leitura: acende só no pouso, sai ao trocar de setor e nunca no setor errado (toque duplo rápido)', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  await gravarFocos(pg);
  assert.equal((await leitura(pg)).ativa, 'false', 'na Central (sem texto de chegada) não há foco');
  await pg.click('[data-teste="entrar-administrativo"]');
  // durante a trajetória o render fica nítido
  await pg.waitForSelector('[data-teste="chegada-setor"]');
  if (await pg.locator('.vista-video.tocando').count()) assert.equal((await leitura(pg)).ativa, 'false', 'sem foco com o vídeo em curso');
  await focoEm(pg, 'administrativo');
  for (const f of await focos(pg)) {
    assert.ok(f.pousou && !f.video, `acende só com a câmera pousada: ${JSON.stringify(f)}`);
    assert.equal(f.setor, f.endereco);
  }
  // a camada fica atrás do texto: o texto e os atalhos ficam fora dela, sem filtro
  const camadas = await pg.evaluate(() => {
    const l = document.querySelector('[data-teste="leitura"]'), c = document.querySelector('[data-teste="chegada-setor"]');
    const z = (e) => Number(getComputedStyle(e).zIndex) || 0;
    return { dentro: l.contains(c), zLeitura: z(l), zTexto: z(c), filtroTexto: getComputedStyle(c).filter, mascara: getComputedStyle(l).maskImage || getComputedStyle(l).webkitMaskImage };
  });
  assert.equal(camadas.dentro, false);
  assert.ok(camadas.zLeitura < camadas.zTexto, 'camada abaixo do texto');
  assert.equal(camadas.filtroTexto, 'none');
  assert.match(camadas.mascara, /radial-gradient/, 'máscara gradual, sem recorte retangular');
  // troca de setor: o foco sai assim que o destino muda, e volta só no pouso do novo setor
  await pg.click('[data-teste="setor-proximo"]');
  await pg.waitForFunction(() => document.querySelector('[data-teste="leitura"]').dataset.ativa === 'false', null, { timeout: 1000 });
  await pg.waitForURL(/#\/s\/financeiro$/); await pronto(pg);
  await focoEm(pg, 'financeiro');
  // toque duplo rápido: o segundo passo chega antes do primeiro pousar
  await pg.evaluate(() => { window.__focos = []; });
  await pg.click('[data-teste="setor-proximo"]', { noWaitAfter: true });
  await pg.click('[data-teste="setor-proximo"]', { noWaitAfter: true });
  await pg.waitForURL(/#\/s\/manutencoes$/); await pronto(pg); await chegou(pg);
  await focoEm(pg, 'manutencoes');
  await pg.waitForTimeout(1500); // uma conclusão atrasada do Jurídico não pode acender depois
  const lista = await focos(pg);
  assert.ok(lista.length >= 1 && lista.every((f) => f.setor === 'manutencoes' && f.endereco === 'manutencoes' && f.pousou && f.titulo === NOMES.manutencoes), JSON.stringify(lista));
  assert.deepEqual(await leitura(pg), { ativa: 'true', setor: 'manutencoes' });
  // voltar à Central tira o foco
  await pg.click('[data-teste="voltar-central"]'); await pronto(pg);
  assert.equal((await leitura(pg)).ativa, 'false');
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('Foco de leitura com movimento reduzido: pose final e estado legível imediatos, sem transição', async () => {
  const pg = await entrarNoApp('sindico', { ...IPHONE, reducedMotion: 'reduce' });
  await pg.click('[data-teste="entrar-obras"]'); await pronto(pg);
  await focoEm(pg, 'obras', 3000);
  const l = await pg.evaluate(() => { const cs = getComputedStyle(document.querySelector('[data-teste="leitura"]')); return { duracao: cs.transitionDuration, opacidade: cs.opacity }; });
  assert.match(l.duracao, /^0s(, 0s)*$/, 'sem transição');
  assert.equal(l.opacidade, '1', 'legível de imediato');
  assert.equal(await pg.locator('.vista-video.tocando').count(), 0, 'nenhum vídeo');
  // a lista do setor também não espera
  await pg.waitForSelector('.corpo-setor.pronto', { timeout: 1000 });
  await pg.context().close();
});

test('Atalhos no quadro de chegada: Administrativo e Manutenções levam às seções certas, pelo perfil', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  await ir(pg, '#/s/administrativo'); await chegou(pg);
  const acoes = pg.locator('[data-teste="acoes-chegada"] a');
  assert.deepEqual(await acoes.allTextContents(), ['Documentos', 'A classificar', 'Contratos', 'Fornecedores']);
  // mede depois da entrada dos atalhos (um translate em curso dá 43,99997 px por arredondamento do transform)
  const semAnimar = (p) => p.evaluate(() => Promise.all((document.querySelector('[data-teste="acoes-chegada"]')?.getAnimations({ subtree: true }) ?? []).map((x) => x.finished.catch(() => {}))));
  await semAnimar(pg);
  for (const a of await acoes.all()) {
    const q = await a.boundingBox();
    assert.ok(q.width >= 43.99 && q.height >= 43.99, `alvo de toque: ${q.width}×${q.height}`);
    assert.equal(await a.evaluate((e) => getComputedStyle(e).pointerEvents), 'auto');
  }
  // pelo teclado, com foco visível
  for (let i = 0; i < 30 && !(await pg.evaluate(() => document.activeElement?.dataset.teste === 'acao-documentos')); i++) await pg.keyboard.press('Tab');
  assert.ok(await pg.evaluate(() => { const e = document.activeElement; return e.dataset.teste === 'acao-documentos' && e.matches(':focus-visible') && getComputedStyle(e).outlineStyle !== 'none'; }), 'foco visível no atalho');
  // cada atalho abre a seção certa (o quadro e o enquadramento continuam; o foco de leitura volta junto)
  for (const [aba, rotulo] of [['contratos', 'Contratos'], ['fila', 'A classificar'], ['fornecedores', 'Fornecedores'], ['documentos', 'Documentos']]) {
    await pg.click(`[data-teste="acao-${aba}"]`);
    await pg.waitForURL(new RegExp(`#/s/administrativo\\?aba=${aba}$`)); await pronto(pg);
    assert.equal(await pg.getAttribute('.aba[aria-current="page"]', 'data-aba'), aba, rotulo);
    await focoEm(pg, 'administrativo', 3000);
  }
  // o atalho direto de uma pendência da Central continua levando ao lugar dela
  await pg.click('[data-teste="voltar-central"]'); await pronto(pg);
  await ir(pg, '#/s/manutencoes'); await chegou(pg);
  assert.deepEqual(await acoes.allTextContents(), ['Chamados', 'Preventivas', 'Equipamentos']);
  await pg.click('[data-teste="acao-preventivas"]');
  await pg.waitForURL(/#\/s\/manutencoes\?aba=preventivas$/); await pronto(pg);
  assert.equal(await pg.getAttribute('.aba[aria-current="page"]', 'data-aba'), 'preventivas');
  await pg.context().close();

  // Zeladora: a chegada à base de Manutenções com "Meus serviços", Preventivas e Equipamentos; sem os outros setores
  const z = await entrarNoApp('zeladora', IPHONE);
  await ir(z, '#/s/manutencoes'); await chegou(z);
  assert.deepEqual(await z.locator('[data-teste="acoes-chegada"] a').allTextContents(), ['Meus serviços', 'Preventivas', 'Equipamentos']);
  assert.equal(await z.locator('.setores-nav, [data-teste="setor-proximo"], .chegada-ordem').count(), 0, 'sem a navegação entre os cinco setores');
  await semAnimar(z);
  for (const a of await z.locator('[data-teste="acoes-chegada"] a').all()) { const q = await a.boundingBox(); assert.ok(q.width >= 43.99 && q.height >= 43.99, `alvo de toque: ${q.width}×${q.height}`); }
  await z.click('[data-teste="acao-preventivas"]');
  await z.waitForURL(/aba=preventivas$/); await pronto(z);
  assert.equal(await z.getAttribute('.aba[aria-current="page"]', 'data-aba'), 'preventivas');
  assert.doesNotMatch(await z.textContent('#tela'), /Sem acesso/);
  await z.click('[data-teste="acao-chamados"]');
  await z.waitForURL(/aba=chamados$/); await pronto(z);
  assert.match(await z.textContent('.aba[aria-current="page"]'), /Meus serviços/);
  assert.deepEqual(z.erros, []);
  await z.context().close();

  // Portaria: sem Preventivas, como nas seções
  const pt = await entrarNoApp('portaria', IPHONE);
  await ir(pt, '#/s/manutencoes'); await chegou(pt);
  assert.deepEqual(await pt.locator('[data-teste="acoes-chegada"] a').allTextContents(), ['Meus chamados', 'Equipamentos']);
  await pt.context().close();
});

test('Cartões Financeiro e Obras: uma decisão por cartão, valores inteiros, sem reticências (1440 e iPhone)', async () => {
  const obra = ok(await s.from('m360_obras').insert({ titulo: 'Pintura da fachada (teste)', valor_aprovado_centavos: 4800000, status: 'em_andamento' }).select().single());
  ok(await s.rpc('m360_registrar_pagamento_manual', { p_campos: { justificativa: 'Pago em dinheiro (teste)', data_pagamento: '2026-12-02', valor_centavos: 1249490, forma: 'dinheiro', favorecido_nome: 'Pintor Fictício', obra_id: obra.id, setor: 'obras' } }));
  for (const ap of [{ viewport: { width: 1440, height: 900 } }, IPHONE]) {
    const pg = await entrarNoApp('sindico', ap);
    for (const st of ['financeiro', 'obras']) {
      const r = await pg.evaluate((st) => {
        const c = document.querySelector(`[data-teste="cartao-${st}"]`), cr = c.getBoundingClientRect();
        const cortados = [...c.querySelectorAll('.setor-link *')].filter((e) => e.getClientRects().length && getComputedStyle(e).overflow !== 'visible'
          && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)).map((e) => `${e.className}: ${e.textContent}`);
        const reticencias = [...c.querySelectorAll('.setor-link *')].filter((e) => e.getClientRects().length && getComputedStyle(e).webkitLineClamp !== 'none' && e.scrollHeight > e.clientHeight + 1).map((e) => e.className);
        const valores = [...c.querySelectorAll('.setor-decisao .valor')].map((e) => {
          const q = e.getBoundingClientRect();
          return { texto: e.textContent, linhas: e.getClientRects().length, dentro: q.left >= cr.left - 1 && q.right <= cr.right + 1 && q.bottom <= cr.bottom + 1 };
        });
        return { cortados, reticencias, valores, decisoes: c.querySelectorAll('.setor-decisao').length, decisao: c.querySelector('.setor-decisao')?.textContent };
      }, st);
      const onde = `${st} em ${ap.viewport.width}`;
      assert.deepEqual(r.cortados, [], `${onde}: nada cortado`);
      assert.deepEqual(r.reticencias, [], `${onde}: sem reticências`);
      assert.equal(r.decisoes, 1, `${onde}: uma informação de decisão`);
      assert.ok(r.valores.length >= 1 && r.valores.every((v) => v.linhas === 1 && v.dentro), `${onde}: valores inteiros ${JSON.stringify(r.valores)}`);
      if (st === 'financeiro') assert.match(r.decisao, /^Com nota pendente R\$\s[\d.]+,\d{2}$/, onde);
      else assert.match(r.decisao, /^R\$\s12\.494,90 pagos de R\$\s48\.000,00$/, onde);
    }
    assert.ok(await semRolagemLateral(pg));
    await pg.context().close();
  }
});

test('Faixa "Pede atenção": o urgente tem precedência; o comum que já está no cartão não se repete', async () => {
  // uma nota pendente (comum: atalho no cartão do Financeiro) e um chamado urgente (precedência na faixa)
  ok(await s.from('m360_chamados').insert({ tipo: 'corretiva', prioridade: 'urgente', local_tipo: 'area_comum', area: 'Garagem (teste)', descricao: 'Portão travado (teste).' }));
  for (const ap of [DESKTOP, IPHONE]) {
    const pg = await entrarNoApp('sindico', ap);
    const faixa = await pg.locator('[data-teste="atencao"] a:visible').allTextContents();
    assert.ok(faixa.some((t) => /chamado urgente/.test(t)), `urgente na faixa: ${faixa}`);
    assert.ok(!faixa.some((t) => /nota.? pendente/.test(t)), `a nota pendente fica só no cartão: ${faixa}`);
    assert.match(await pg.locator('[data-teste="cartao-financeiro"] .pendencia').first().textContent(), /nota.? pendente/);
    assert.equal(await pg.locator('[data-teste="cartao-financeiro"] .pendencia').first().getAttribute('href'), '#/s/financeiro?aba=pendencias');
    await pg.context().close();
  }
});
