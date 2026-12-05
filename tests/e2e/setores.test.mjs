// Percursos dos demais setores no navegador: Jurídico (reincidência × duplicação), Obras (aprovado, pago,
// saldo e excesso; ideias arquivadas e restauradas sem gerar despesa) e Administrativo (busca de documentos
// e contrato com lembrete de vencimento). Dados fictícios.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { cnpj, documento, entrar, limpar, ok, sql } from '../apoio.mjs';
import { DESKTOP, entrarNoApp, fecharNavegador, IPHONE, ir, pronto, subirApp, semRolagemLateral } from './apoio-e2e.mjs';

let s;
before(async () => {
  await subirApp();
  await limpar();
  s = await entrar('sindico');
  ok(await s.rpc('m360_abrir_primeiro_caixa', { p_inicio: '2026-12-01' }));
});
after(fecharNavegador);

async function registrarOcorrencia(pg, { bloco, apto, data, categoria = 'barulho', descricao }) {
  await ir(pg, '#/s/juridico');
  await pg.click('[data-teste="nova-ocorrencia"]');
  await pronto(pg);
  await pg.selectOption('[data-teste="oc-bloco"]', String(bloco));
  await pg.fill('[data-teste="oc-apto"]', apto);
  await pg.fill('[data-teste="oc-data"]', data);
  await pg.selectOption('[data-teste="oc-categoria"]', categoria);
  await pg.fill('[data-teste="oc-descricao"]', descricao);
  assert.equal(await pg.locator('[data-teste="oc-revisar"]').count(), 1, 'revisão de texto pela IA disponível na descrição');
  await pg.click('[data-teste="salvar-ocorrencia"]');
}
async function aguardarOcorrenciaSalva(pg) {
  await pg.waitForURL(/#\/ocorrencia\/[0-9a-f-]{36}$/);
  await pronto(pg);
}

test('Jurídico: o mesmo fato registrado duas vezes não conta reincidência; fatos distintos contam', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  await registrarOcorrencia(pg, { bloco: 2, apto: '304', data: '2026-12-01T23:00', descricao: 'Som alto após 22h (teste)' });
  await aguardarOcorrenciaSalva(pg);
  assert.match(await pg.textContent('#tela'), /primeiro fato da unidade/);

  // Portaria e síndico registram o mesmo barulho com 30 min de diferença → "É o mesmo fato"
  await registrarOcorrencia(pg, { bloco: 2, apto: '304', data: '2026-12-01T23:30', descricao: 'Barulho no 304 (registro repetido, teste)' });
  await pg.waitForSelector('[data-teste="e-mesmo-fato"]');
  await pg.click('[data-teste="e-mesmo-fato"]');
  await aguardarOcorrenciaSalva(pg);

  // Dois dias depois: outro fato, sem pergunta → reincidência
  await registrarOcorrencia(pg, { bloco: 2, apto: '304', data: '2026-12-03T22:30', descricao: 'Festa com som alto (teste)' });
  await aguardarOcorrenciaSalva(pg);
  assert.match(await pg.textContent('#tela'), /reincidência: 2 fatos nesta unidade/);

  // Perto no tempo, mas o síndico confirma que é outro fato → conta
  await registrarOcorrencia(pg, { bloco: 2, apto: '304', data: '2026-12-04T01:00', descricao: 'Briga no apartamento (teste)' });
  await pg.click('[data-teste="e-outro-fato"]');
  await aguardarOcorrenciaSalva(pg);
  assert.match(await pg.textContent('#tela'), /reincidência: 3 fatos nesta unidade/);

  await ir(pg, '#/s/juridico?aba=unidades');
  const u = await pg.textContent('[data-teste="lista-unidades"]');
  assert.match(u, /Bloco 2 · Apto 304/);
  assert.match(u, /1 registro\(s\) duplicado\(s\)/);
  assert.match(u, /3 fato\(s\)/);
  assert.equal(sql(`select count(*) from public.m360_ocorrencias where duplicata_de is not null`), '1');
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('Obras: aprovado × pago × saldo, excesso destacado; ideias arquivadas e restauradas sem virar despesa', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  await ir(pg, '#/s/obras');
  await pg.click('[data-teste="nova-obra"]');
  await pg.fill('[data-teste="obra-titulo"]', 'Troca do piso do hall (teste)');
  await pg.fill('[data-teste="obra-aprovado"]', '1.000,00');
  await pg.selectOption('[data-teste="obra-status"]', 'em_andamento');
  await pg.click('[data-teste="salvar-obra"]');
  await pg.waitForURL(/#\/obra\/[0-9a-f-]{36}$/);
  await pronto(pg);
  const obraId = new URL(pg.url()).hash.split('/').pop();
  assert.equal(sql(`select valor_aprovado_centavos || '|' || status from public.m360_obras where id = '${obraId}'`), '100000|em_andamento');
  assert.match(await pg.textContent('[data-teste="saldo-obra"]'), /R\$\s1\.000,00/);
  const pagar = (valor, data) => s.rpc('m360_registrar_pagamento_manual', { p_campos: {
    justificativa: 'Pago em dinheiro ao pedreiro (teste)', data_pagamento: data, valor_centavos: valor, forma: 'dinheiro', favorecido_nome: 'Pedreiro Fictício', obra_id: obraId, setor: 'obras' } });
  ok(await pagar(60000, '2026-12-02'));
  // Nota sem pagamento não reduz o saldo
  await documento(s, { tipo: 'nota_fiscal', emitente_nome: 'Loja de Pisos Fictícia', emitente_doc: cnpj(70707070), data_emissao: '2026-12-02', valor_centavos: 30000, obra_id: obraId, setor: 'obras' });
  await ir(pg, `#/obra/${obraId}`);
  assert.match(await pg.textContent('[data-teste="saldo-obra"]'), /R\$\s400,00/);
  ok(await pagar(50000, '2026-12-03'));
  await ir(pg, `#/obra/${obraId}`);
  assert.match(await pg.textContent('[data-teste="saldo-obra"]'), /R\$\s100,00 acima do aprovado/);
  assert.match(await pg.textContent('[data-teste="pagamentos-obra"]'), /Pedreiro Fictício/);

  // Ideias
  const pagamentosAntes = sql('select count(*) from public.m360_pagamentos');
  await ir(pg, '#/s/obras?aba=ideias');
  await pg.fill('[data-teste="ideia-texto"]', 'Bicicletário coberto no bloco 4 (teste)');
  await pg.click('[data-teste="salvar-ideia"]');
  const ideia = pg.locator('[data-teste="item-ideia"]', { hasText: 'Bicicletário coberto' });
  await ideia.waitFor();
  await ideia.locator('[data-teste="ideia-mudar-categoria"]').selectOption('eventos');
  await pg.waitForSelector('text=Categoria alterada.');
  assert.equal(sql(`select categoria from public.m360_ideias where texto like 'Bicicletário%'`), 'eventos', 'categoria trocada depois de salva');
  await ideia.locator('[data-teste="arquivar-ideia"]').click();
  await ideia.waitFor({ state: 'detached' });
  await pg.click('[data-teste="ver-arquivadas"]');
  await pronto(pg);
  await pg.locator('[data-teste="item-ideia"]', { hasText: 'Bicicletário coberto' }).locator('[data-teste="restaurar-ideia"]').click();
  await pg.locator('[data-teste="item-ideia"]', { hasText: 'Bicicletário coberto' }).waitFor({ state: 'detached' });
  await ir(pg, '#/s/obras?aba=ideias');
  await pg.locator('[data-teste="item-ideia"]', { hasText: 'Bicicletário coberto' }).waitFor();
  assert.equal(sql('select count(*) from public.m360_pagamentos'), pagamentosAntes, 'ideia não gera despesa');
  assert.equal(sql(`select arquivada from public.m360_ideias where texto like 'Bicicletário%'`), 'f');
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('Administrativo (iPhone): busca por assunto, fornecedor e lançamento; contrato com lembrete de vencimento', async () => {
  const ELEV = cnpj(10101010);
  await documento(s, { tipo: 'nota_fiscal', emitente_nome: 'Elevadores Fictícios Ltda', emitente_doc: ELEV, data_emissao: '2026-12-01', valor_centavos: 120000,
    numero_nota: '1001', assunto: 'Manutenção mensal do elevador', setor: 'manutencoes' });
  await documento(s, { tipo: 'comprovante_pix', forma: 'pix', favorecido_nome: 'Elevadores Fictícios Ltda', favorecido_doc: ELEV, data_pagamento: '2026-12-03',
    valor_centavos: 120000, id_transacao: 'E00000000202612031200ELEV', setor: 'manutencoes' });
  const pg = await entrarNoApp('sindico', IPHONE);
  await ir(pg, '#/s/administrativo');
  await pg.fill('[data-teste="busca-assunto"]', 'elevador');
  await pg.click('[data-teste="buscar"]');
  await pronto(pg);
  assert.match(await pg.textContent('[data-teste="resultado-busca"]'), /Manutenção mensal do elevador/);
  await ir(pg, '#/s/administrativo');
  await pg.click('[data-teste="mais-filtros"]');
  await pg.fill('[data-teste="busca-fornecedor"]', ELEV);
  await pg.click('[data-teste="buscar"]');
  await pronto(pg);
  assert.equal(await pg.locator('[data-teste="resultado-busca"] [data-teste="item-documento"]').count(), 2, 'nota e comprovante do mesmo fornecedor');
  await ir(pg, '#/s/administrativo');
  await pg.click('[data-teste="mais-filtros"]');
  await pg.fill('[data-teste="busca-lancamento"]', '1.200,00');
  await pg.click('[data-teste="buscar"]');
  await pronto(pg);
  assert.equal(await pg.locator('[data-teste="resultado-busca"] [data-teste="item-documento"]').count(), 2, 'o lançamento leva ao comprovante e à nota vinculada');
  assert.ok(await semRolagemLateral(pg));

  // Contrato que vence em 20 dias com lembrete de 30 dias
  await ir(pg, '#/s/administrativo?aba=contratos');
  await pg.click('[data-teste="novo-contrato"]');
  await pg.fill('[data-teste="contrato-fornecedor"]', 'Elevadores Fictícios Ltda');
  await pg.fill('[data-teste="contrato-objeto"]', 'Manutenção dos elevadores (teste)');
  await pg.fill('[data-teste="contrato-vencimento"]', '2026-12-25');
  await pg.fill('[data-teste="contrato-antecedencia"]', '30');
  await pg.click('[data-teste="salvar-contrato"]');
  await pg.waitForSelector('[data-teste="lista-contratos"] >> text=Manutenção dos elevadores');
  assert.match(await pg.textContent('[data-teste="lista-contratos"]'), /vencendo/);
  await ir(pg, '#/s/administrativo');
  assert.match(await pg.textContent('#tela'), /Lembrete de contratos.*Elevadores Fictícios Ltda \(Manutenção dos elevadores \(teste\)\): vence em 25\/12\/2026/s);
  await ir(pg, '#/');
  assert.match(await pg.textContent('[data-teste="cartao-administrativo"]'), /1/);
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});
