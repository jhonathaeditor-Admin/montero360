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
  // uma unidade com histórico (bloco 3, apto 304) e nenhuma ocorrência no bloco 4, apto 305
  ok(await s.from('m360_ocorrencias').insert([
    { bloco: 3, apto: '304', data_fato: '2026-12-01T23:00:00-03:00', categoria: 'barulho', descricao: 'Som alto após 22h (teste)', status: 'aberta' },
    { bloco: 3, apto: '304', data_fato: '2026-12-04T22:30:00-03:00', categoria: 'conduta', descricao: 'Discussão na garagem (teste)', status: 'notificada' },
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

test('Jurídico: busca e toque chegam à mesma unidade; apto inexistente pede correção; unidade sem ocorrências', async () => {
  for (const ap of [IPHONE, DESKTOP]) {
    const pg = await entrarNoApp('sindico', ap);
    await ir(pg, '#/s/juridico'); await chegou(pg);
    await pg.waitForSelector('[data-teste="busca-apto"]');
    // inexistente
    await pg.selectOption('[data-teste="busca-bloco"]', '3'); await pg.fill('[data-teste="busca-apto"]', '909'); await pg.click('[data-teste="busca-localizar"]');
    await pg.waitForSelector('.juridico-aviso:not([hidden])');
    assert.match(await pg.textContent('.juridico-aviso'), /não existe no Bloco 3/);
    assert.equal(await pg.locator('[data-teste="ficha-unidade"].visivel').count(), 0);
    // com histórico
    await pg.fill('[data-teste="busca-apto"]', '304'); await pg.click('[data-teste="busca-localizar"]');
    await pg.waitForSelector('[data-teste="ficha-unidade"].visivel');
    assert.equal((await pg.textContent('#ficha-tit')).trim(), 'Bloco 3 · Apto 304');
    await pg.waitForSelector('[data-teste="historico-lista"]');
    assert.match(await pg.textContent('[data-teste="historico-resumo"]'), /2 fato\(s\) distinto\(s\) · reincidente/);
    // no iPhone a ficha começa parcial e expande pelo botão (equivalente ao arraste)
    if (ap === IPHONE) {
      assert.equal(await pg.getAttribute('[data-teste="ficha-expandir"]', 'aria-expanded'), 'false');
      await pg.click('[data-teste="ficha-expandir"]');
      assert.equal(await pg.getAttribute('[data-teste="ficha-expandir"]', 'aria-expanded'), 'true');
      await pg.click('[data-teste="ficha-expandir"]');
    }
    // o toque na fachada (quando a vista do bloco existe) aponta para o mesmo registro
    const alvo = pg.locator('[data-teste="unidade-B3-304"]').first();
    if (await alvo.count()) {
      await pg.click('[data-teste="ficha-fechar"]');
      await alvo.click();
      await pg.waitForSelector('[data-teste="ficha-unidade"].visivel');
      assert.equal((await pg.textContent('#ficha-tit')).trim(), 'Bloco 3 · Apto 304');
    }
    // unidade válida sem ocorrências (outra face, outro bloco)
    await pg.selectOption('[data-teste="busca-bloco"]', '4'); await pg.fill('[data-teste="busca-apto"]', '305'); await pg.click('[data-teste="busca-localizar"]');
    await pg.waitForSelector('[data-teste="historico-vazio"]');
    assert.equal((await pg.textContent('#ficha-tit')).trim(), 'Bloco 4 · Apto 305');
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
