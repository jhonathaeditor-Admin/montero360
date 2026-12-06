// Percursos de navegação: central com 5 setores, "Voltar à central", temas, atalhos do iPhone e perfis.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { entrar, limpar, ok } from '../apoio.mjs';
import { BASE, DESKTOP, entrarNoApp, fecharNavegador, IPHONE, ir, pronto, subirApp } from './apoio-e2e.mjs';

// Ordem da Central: o dinheiro primeiro, depois prazos, serviços, ocorrências e obras.
// ordem da Central 360° (briefing do síndico): Administrativo, Financeiro e Prestação de Contas, Jurídico, Manutenções, Obras e Melhorias
const SETORES = ['administrativo', 'financeiro', 'juridico', 'manutencoes', 'obras'];

before(async () => {
  await subirApp();
  await limpar();
  const s = await entrar('sindico');
  // Obra fictícia com gasto acima do aprovado, para o resumo mostrar o excesso.
  const obra = ok(await s.from('m360_obras').insert({ titulo: 'Pintura (teste)', valor_aprovado_centavos: 100000, status: 'em_andamento' }).select().single());
  ok(await s.rpc('m360_abrir_primeiro_caixa', { p_inicio: '2026-12-01' }));
  ok(await s.rpc('m360_registrar_pagamento_manual', { p_campos: { justificativa: 'Pago em dinheiro (teste)', data_pagamento: '2026-12-02', valor_centavos: 150000, forma: 'dinheiro', favorecido_nome: 'Pintor Fictício', obra_id: obra.id, setor: 'obras' } }));
  ok(await s.from('m360_ocorrencias').insert({ bloco: 2, apto: '304', categoria: 'barulho', descricao: 'Som alto (teste)', data_fato: '2026-12-01T23:00:00-03:00' }));
});
after(fecharNavegador);

test('login pelo nome de usuário; senha errada mostra mensagem clara', async () => {
  const pg = await (await (await import('./apoio-e2e.mjs')).abrirNavegador()).newPage();
  await pg.goto(BASE);
  await pg.fill('input[name=usuario]', 'sindico.teste');
  await pg.fill('input[name=senha]', 'senha-errada-123');
  await pg.click('button[type=submit]');
  await pg.waitForSelector('text=Usuário ou senha incorretos.');
  await pg.close();
});

test('central do síndico: exatamente 5 cartões com resumo real e "Entrar"; cada setor tem "Voltar à central"', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  const cartoes = await pg.$$eval('[data-teste^="cartao-"]', (els) => els.map((e) => e.dataset.teste));
  assert.deepEqual(cartoes, SETORES.map((s) => `cartao-${s}`));
  // Resumos calculados no banco
  assert.match(await pg.textContent('[data-teste="cartao-financeiro"]'), /R\$\s1\.500,00/);
  assert.match(await pg.textContent('[data-teste="cartao-obras"]'), /excedeu R\$\s500,00/);
  assert.match(await pg.textContent('[data-teste="cartao-juridico"]'), /1\s*ocorrência em aberto/);
  for (const s of SETORES) {
    await pg.click(`[data-teste="entrar-${s}"]`);
    await pronto(pg);
    assert.equal(new URL(pg.url()).hash, `#/s/${s}`);
    const voltar = pg.locator('[data-teste="voltar-central"]');
    assert.ok(await voltar.isVisible(), `Voltar à central visível em ${s}`);
    await voltar.click();
    await pronto(pg);
    assert.equal(await pg.locator('[data-teste^="cartao-"]').count(), 5);
  }
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('tema claro/escuro: alternado e lembrado depois de recarregar', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP, { tema: 'escuro' });
  assert.equal(await pg.getAttribute('html', 'data-tema'), 'escuro');
  await pg.click('[data-teste="menu-conta"]');
  await pg.click('#botao-tema');
  assert.equal(await pg.getAttribute('html', 'data-tema'), 'claro');
  assert.match(await pg.textContent('#botao-tema'), /Claro/);
  await pg.reload();
  await pg.waitForSelector('#tela');
  assert.equal(await pg.getAttribute('html', 'data-tema'), 'claro');
  assert.equal(await pg.getAttribute('meta[name="theme-color"]', 'content'), '#F6F2E9');
  await pg.context().close();
});

async function semRolagemLateral(pg) {
  return pg.evaluate(() => Math.max(document.documentElement.scrollWidth, window.innerWidth) <= screen.width + 1);
}
async function atalhoAlcancavel(pg, teste) {
  const caixa = await pg.locator(`[data-teste="${teste}"]`).boundingBox();
  const vp = pg.viewportSize();
  assert.ok(caixa, `${teste} existe`);
  assert.ok(caixa.y + caixa.height <= vp.height && caixa.y >= 0, `${teste} dentro da tela`);
  assert.ok(caixa.height >= 44 && caixa.width >= 44, `${teste} com área de toque confortável`);
}

test('iPhone (tela estreita): os 3 atalhos do síndico ficam visíveis em todas as telas e abrem o lugar certo', async () => {
  const pg = await entrarNoApp('sindico', IPHONE);
  for (const rota of ['#/', '#/s/financeiro', '#/s/juridico', '#/s/obras?aba=ideias']) {
    await ir(pg, rota);
    for (const t of ['atalho-enviar', 'atalho-chamado', 'atalho-gastos']) await atalhoAlcancavel(pg, t);
    assert.ok(await semRolagemLateral(pg), `sem rolagem lateral em ${rota}`);
  }
  await pg.click('[data-teste="atalho-enviar"]'); await pronto(pg);
  assert.ok(await pg.isVisible('[data-teste="fotografar-doc"]'));
  await pg.click('[data-teste="atalho-chamado"]'); await pronto(pg);
  assert.ok(await pg.isVisible('[data-teste="tirar-foto"]'));
  await pg.click('[data-teste="atalho-gastos"]'); await pronto(pg);
  assert.match(await pg.textContent('[data-teste="gastos-total"]'), /R\$\s1\.500,00/);
  assert.ok(await pg.isVisible('[data-teste="voltar-central"]'));
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('iPhone zeladora: só o trabalho permitido (chamado com foto, preventivas, meus serviços)', async () => {
  const pg = await entrarNoApp('zeladora', IPHONE);
  for (const t of ['atalho-chamado', 'atalho-preventivas', 'atalho-meus']) await atalhoAlcancavel(pg, t);
  assert.equal(await pg.locator('[data-teste="atalho-enviar"]').count(), 0);
  assert.equal(await pg.locator('[data-teste^="cartao-"]').count(), 0);
  for (const rota of ['#/s/financeiro', '#/s/juridico', '#/fechamento', '#/config', '#/s/obras']) {
    await ir(pg, rota);
    assert.match(await pg.textContent('#tela'), /Sem acesso/);
  }
  await ir(pg, '#/s/manutencoes?aba=preventivas');
  assert.match(await pg.textContent('#tela'), /Preventivas/);
  await pg.context().close();
});

test('iPhone portaria: abre chamados e vê os seus; Jurídico bloqueado na tela e no banco', async () => {
  const pg = await entrarNoApp('portaria', IPHONE);
  // Sem barra inferior: os dois comandos da portaria estão na própria tela.
  assert.equal(await pg.locator('.atalhos').count(), 0);
  await atalhoAlcancavel(pg, 'abrir-chamado');
  assert.ok(await pg.locator('[data-teste="meus-chamados"], [data-teste="sem-chamados"]').first().isVisible());
  assert.equal(await pg.locator('[data-teste="atalho-preventivas"]').count(), 0);
  await ir(pg, '#/s/juridico');
  assert.match(await pg.textContent('#tela'), /Sem acesso/);
  await ir(pg, '#/s/manutencoes');
  assert.equal(await pg.locator('.aba[data-aba="preventivas"]').count(), 0);
  await pg.context().close();
  // Mesmo chamando o banco direto, a portaria não lê ocorrências (há 1 registrada).
  const portaria = await entrar('portaria');
  assert.deepEqual(ok(await portaria.from('m360_ocorrencias').select('id')), []);
});
