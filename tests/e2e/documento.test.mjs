// Percurso "Enviar documento" no navegador, com a leitura da IA SIMULADA (nenhuma chamada real; documentos fictícios).
// Etapas separadas (envio → leitura → conferência → vínculo), original privado ao lado dos campos,
// origem de cada campo, correção com histórico, reenvio do mesmo arquivo, falha com "ler de novo" e
// preenchimento manual, vínculo automático só com par único e "Nota pendente" para Pix sem nota.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { cnpj, entrar, limpar, ok, sql } from '../apoio.mjs';
import { iaSimulada, iniciarIaSimulada, pararIaSimulada, servirFuncoes } from '../apoio-funcoes.mjs';
import { DESKTOP, entrarNoApp, escolherPeloBotao, fecharNavegador, imagemFicticia, IPHONE, ir, pronto, subirApp } from './apoio-e2e.mjs';

const FORNECEDOR = cnpj(11222333);
const CONDOMINIO = cnpj(99887766);
const arquivos = {};

function leitura(extra = {}) {
  return {
    legivel: true, tipo: 'nota_fiscal', setor_sugerido: 'manutencoes', classificacao_sugerida: 'Manutenção de portão',
    assunto: 'Conserto do portão da garagem', emitente_nome: 'Serralheria Fictícia Ltda', emitente_doc: FORNECEDOR,
    pagador_nome: 'Condomínio (fictício)', pagador_doc: CONDOMINIO, favorecido_nome: null, favorecido_doc: null,
    data_emissao: '2026-11-20', data_pagamento: null, hora_pagamento: null, valor_centavos: 45090, numero_nota: '1234',
    id_transacao: null, descricao: 'Troca de roldanas do portão', forma_pagamento: null, agendamento: false,
    campos_incertos: [], observacao: null, ...extra,
  };
}
const png = (nome, buffer) => ({ name: nome, mimeType: 'image/png', buffer });

async function idDaUrl(pg) {
  await pg.waitForURL(/#\/documento\/[0-9a-f-]{36}/, { timeout: 30000 });
  await pronto(pg);
  return new URL(pg.url()).hash.match(/[0-9a-f-]{36}/)[0];
}

before(async () => {
  await subirApp();
  await iniciarIaSimulada();
  await servirFuncoes({ comChave: true });
  await limpar();
  arquivos.nota = png('nota-portao.png', await imagemFicticia(['NOTA FISCAL Nº 1234', 'Serralheria Fictícia Ltda', 'Conserto do portão da garagem', 'Total R$ 459,00']));
  arquivos.pix = png('pix-serralheria.png', await imagemFicticia(['Comprovante de Pix', 'Para: Serralheria Fictícia Ltda', 'Valor R$ 459,00', '03/12/2026 10:15']));
  arquivos.jardim = png('pix-jardim.png', await imagemFicticia(['Comprovante de Pix', 'Para: Jardineiro Fictício', 'Valor R$ 80,00', '04/12/2026']));
});
after(async () => { await fecharNavegador(); await pararIaSimulada(); });
beforeEach(() => { iaSimulada.pedidos.length = 0; iaSimulada.proximas.length = 0; iaSimulada.atrasoMs = 0; });

let idNota;

test('desktop: foto da nota → original salvo → leitura sugere → conferência lado a lado; correção fica com origem e histórico', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  await ir(pg, '#/enviar');
  iaSimulada.proximas.push({ json: leitura() }); // a IA "leu" 450,90; o original diz 459,00
  await escolherPeloBotao(pg, '[data-teste="escolher-foto"]', arquivos.nota);
  idNota = await idDaUrl(pg);

  // Original privado ao lado dos campos (link temporário assinado)
  const img = pg.locator('[data-teste="original"] img');
  await img.waitFor();
  assert.match(await img.getAttribute('src'), /\/storage\/v1\/object\/sign\/m360-documentos\//);
  const caixaOriginal = await pg.locator('[data-teste="original"]').boundingBox();
  const caixaCampos = await pg.locator('form.campos').boundingBox();
  assert.ok(caixaCampos.x >= caixaOriginal.x + caixaOriginal.width - 2, 'original e campos lado a lado');

  // Sugestões com origem; emitente, pagador e favorecido separados
  assert.equal(await pg.inputValue('[data-teste="campo-valor_centavos"]'), '450,90');
  assert.equal(await pg.inputValue('[data-teste="campo-emitente_nome"]'), 'Serralheria Fictícia Ltda');
  assert.equal(await pg.inputValue('[data-teste="campo-pagador_nome"]'), 'Condomínio (fictício)');
  assert.equal(await pg.inputValue('[data-teste="campo-favorecido_nome"]'), '');
  const rotuloValor = pg.locator('.campo', { has: pg.locator('[data-teste="campo-valor_centavos"]') });
  assert.match(await rotuloValor.textContent(), /lido pela IA/);
  assert.equal(await pg.inputValue('[data-teste="campo-tipo"]'), 'nota_fiscal');

  // Validação na tela: CNPJ com dígito errado não passa
  await pg.fill('[data-teste="campo-emitente_doc"]', '11.222.333/0001-00');
  await pg.click('[data-teste="salvar-conferencia"]');
  assert.match(await pg.textContent('.msg-erro'), /CPF\/CNPJ inválido/);
  await pg.fill('[data-teste="campo-emitente_doc"]', FORNECEDOR);

  // Correção do valor e salvamento
  await pg.fill('[data-teste="campo-valor_centavos"]', '459,00');
  await pg.click('[data-teste="salvar-conferencia"]');
  await pg.waitForSelector('[data-teste="resultado-conferencia"]');
  assert.match(await pg.textContent('#tela'), /aguardando pagamento/);

  const d = ok(await (await entrar('sindico')).from('m360_documentos').select('status, valor_centavos, origem_campos').eq('id', idNota).single());
  assert.equal(d.status, 'conferido');
  assert.equal(d.valor_centavos, 45900);
  assert.equal(d.origem_campos.valor_centavos, 'ia_corrigido');
  assert.equal(d.origem_campos.emitente_nome, 'ia');

  // Detalhe (pelo botão "Ver documento", que aponta para a rota atual): origem visível e histórico da correção
  await pg.click('[data-teste="resultado-conferencia"] >> text=Ver documento');
  await pronto(pg);
  await pg.waitForSelector('[data-teste="historico"]');
  assert.match(await pg.textContent('#tela'), /R\$\s459,00\s*IA · corrigido/);
  assert.match(await pg.textContent('[data-teste="historico"]'), /valor_centavos: 45090 → 45900/);
  assert.match(await pg.textContent('#tela'), /Aguardando pagamento/);
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('o mesmo arquivo enviado de novo não duplica: a tela aponta o documento existente', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  await ir(pg, '#/enviar');
  await escolherPeloBotao(pg, '[data-teste="escolher-foto"]', arquivos.nota);
  await pg.waitForSelector('text=Este arquivo já foi enviado');
  await pg.click('[data-teste="abrir-existente"]');
  assert.equal(await idDaUrl(pg), idNota);
  assert.equal(iaSimulada.pedidos.length, 0, 'não leu de novo');
  assert.equal(sql('select count(*) from public.m360_arquivos'), '1');
  assert.equal(sql('select count(*) from public.m360_documentos'), '1');
  await pg.context().close();
});

test('iPhone: Pix fotografado, leitura falha → original preservado → "ler de novo" → vínculo automático com a nota (par único)', async () => {
  const pg = await entrarNoApp('sindico', IPHONE);
  await ir(pg, '#/enviar');
  iaSimulada.proximas.push({ status: 500 });
  await escolherPeloBotao(pg, '[data-teste="fotografar-doc"]', arquivos.pix);
  await pg.waitForSelector('[data-teste="falha-leitura"]', { timeout: 30000 });
  assert.match(await pg.textContent('[data-teste="falha-leitura"]'), /O original está salvo/);
  const [id, status, caminho] = sql(`select d.id, d.status, a.caminho from public.m360_documentos d join public.m360_arquivos a on a.id = d.arquivo_id where a.nome_original = 'pix-serralheria.png'`).split('|');
  assert.equal(status, 'falhou');
  assert.equal(sql(`select count(*) from storage.objects where bucket_id = 'm360-documentos' and name = '${caminho}'`), '1', 'original guardado');

  iaSimulada.proximas.push({ json: leitura({
    tipo: 'comprovante_pix', setor_sugerido: 'manutencoes', emitente_nome: null, emitente_doc: null, numero_nota: null,
    pagador_nome: 'Condomínio (fictício)', pagador_doc: CONDOMINIO, favorecido_nome: 'Serralheria Fictícia Ltda', favorecido_doc: FORNECEDOR,
    data_emissao: null, data_pagamento: '2026-12-03', hora_pagamento: '10:15', valor_centavos: 45900, id_transacao: 'E00000000202612031015FICTICIO', forma_pagamento: 'pix',
  }) });
  await pg.click('[data-teste="reprocessar"]');
  assert.equal(await idDaUrl(pg), id);
  assert.equal(await pg.inputValue('[data-teste="campo-valor_centavos"]'), '459,00');
  assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'sem rolagem lateral na conferência');
  await pg.click('[data-teste="salvar-conferencia"]');
  await pg.waitForSelector('[data-teste="resultado-conferencia"]');
  const texto = await pg.textContent('#tela');
  assert.match(texto, /Pagamento registrado no caixa pela data efetiva/);
  assert.match(texto, /Vínculo automático feito/);

  const v = sql(`select v.origem, p.valor_centavos, p.data_pagamento from public.m360_vinculos v join public.m360_pagamentos p on p.id = v.pagamento_id
                  where v.documento_id = '${idNota}' and v.desfeito_em is null`);
  assert.equal(v, 'automatico|45900|2026-12-03');
  await pg.context().close();
});

test('vínculo pode ser desfeito sem apagar nada: o Pix volta a "Nota pendente" e a nota a "aguardando pagamento"', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  await ir(pg, `#/documento/${idNota}`);
  assert.match(await pg.textContent('[data-teste="vinculos"]'), /automático/);
  await pg.click('[data-teste="desfazer-vinculo"]');
  await pg.fill('.modal textarea', 'Teste: vínculo conferido errado');
  await pg.click('.modal button.primario');
  await pg.waitForSelector('[data-teste="vinculos"] >> text=desfeito');
  assert.match(await pg.textContent('[data-teste="vinculos"]'), /Teste: vínculo conferido errado/);
  assert.equal(sql('select count(*) from public.m360_documentos'), '2', 'documentos intactos');
  assert.equal(sql(`select count(*) from public.m360_vinculos where desfeito_em is not null`), '1', 'vínculo guardado como desfeito');
  await ir(pg, '#/s/financeiro?aba=pendencias');
  assert.match(await pg.textContent('[data-teste="lista-pendencias"]'), /Serralheria Fictícia/);

  // Vincular de novo, à mão, a partir da nota
  await ir(pg, `#/documento/${idNota}`);
  await pg.click('[data-teste="vincular-manual"]');
  await pg.locator('.modal label.item', { hasText: 'Serralheria' }).first().locator('input[type=radio]').check();
  await pg.fill('.modal input[placeholder^="Ex.: Pix único"]', 'Conferido no extrato: mesmo valor e CNPJ');
  await pg.click('.modal button.primario');
  await pg.waitForSelector('[data-teste="vinculos"] >> text=manual');
  assert.equal(sql(`select count(*) from public.m360_vinculos where desfeito_em is null and origem = 'manual'`), '1');
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('iPhone: chave da IA recusada → preencher manualmente; Pix sem nota entra no caixa como "Nota pendente"', async () => {
  const pg = await entrarNoApp('sindico', IPHONE);
  await ir(pg, '#/enviar');
  iaSimulada.proximas.push({ status: 401, tipoErro: 'authentication_error' });
  await escolherPeloBotao(pg, '[data-teste="fotografar-doc"]', arquivos.jardim);
  await pg.waitForSelector('[data-teste="falha-leitura"]', { timeout: 30000 });
  assert.match(await pg.textContent('[data-teste="falha-leitura"]'), /Preencha manualmente/);
  await pg.click('[data-teste="preencher-manual"]');
  const id = await idDaUrl(pg);
  await pg.selectOption('[data-teste="campo-tipo"]', 'comprovante_pix');
  await pg.selectOption('[data-teste="campo-setor"]', 'administrativo');
  await pg.fill('[data-teste="campo-favorecido_nome"]', 'Jardineiro Fictício');
  await pg.fill('[data-teste="campo-data_pagamento"]', '2026-12-04');
  await pg.fill('[data-teste="campo-valor_centavos"]', '80,00');
  await pg.click('[data-teste="salvar-conferencia"]');
  await pg.waitForSelector('[data-teste="resultado-conferencia"]');
  assert.match(await pg.textContent('#tela'), /Nota pendente/);

  const d = ok(await (await entrar('sindico')).from('m360_documentos').select('status, origem_campos').eq('id', id).single());
  assert.equal(d.status, 'conferido');
  assert.equal(d.origem_campos.valor_centavos, 'manual');
  assert.equal(d.origem_campos.favorecido_nome, 'manual');
  assert.equal(sql(`select count(*) from public.m360_pagamentos where valor_centavos = 8000 and status = 'confirmado'`), '1');
  await ir(pg, '#/s/financeiro?aba=pendencias');
  assert.match(await pg.textContent('[data-teste="lista-pendencias"]'), /Jardineiro Fictício/);
  assert.match(await pg.textContent('[data-teste="lista-pendencias"]'), /Nota pendente/);
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});
