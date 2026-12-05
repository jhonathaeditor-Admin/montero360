// Fechamento de caixa no navegador, com um mês FICTÍCIO (novembro/2026; hoje = dezembro/2026).
// Mesmo desenho do exemplo de aceite (nota 29/04 + Pix 02/05, abril fechado em 30/04), um mês adiante:
//   nota da serralheria de 29/11 e Pix de 02/12, novembro fechado com corte em 30/11.
// Confere: prévia com corte local explicado, virada de horário, justificativa obrigatória, confirmação
// idempotente, PDF do conselho e ZIP da administradora gerados e guardados, pendência que segue para o
// próximo ciclo, nota que chega depois (vínculo sem mexer no relatório emitido) e lançamento retroativo.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cnpj, documento, entrar, limpar, ok, sql } from '../apoio.mjs';
import { enviarDocumento } from '../apoio-funcoes.mjs';
import { DESKTOP, entrarNoApp, fecharNavegador, imagemFicticia, ir, pronto, subirApp } from './apoio-e2e.mjs';

const ELEV = cnpj(10101010), JARD = cnpj(20202020), PADA = cnpj(30303030), MERC = cnpj(40404040), SERR = cnpj(50505050), CONDO = cnpj(99887766);
let s, idPixJardim, idPixPadaria, idNotaSerr, idFech;

// Documento com original (imagem fictícia) no Storage privado, conferido como o síndico faria.
async function docComArquivo(nome, linhas, campos) {
  const bytes = await imagemFicticia(linhas);
  const { documento: d } = await enviarDocumento(s, { nome, mime: 'image/png', bytes });
  const r = ok(await s.rpc('m360_confirmar_documento', { p_documento: d.id, p_campos: campos }), nome);
  return { id: d.id, ...r };
}
const pix = (favorecido_nome, favorecido_doc, data_pagamento, hora_pagamento, valor_centavos, sufixo) => ({
  tipo: 'comprovante_pix', forma: 'pix', favorecido_nome, favorecido_doc, pagador_nome: 'Condomínio (fictício)', pagador_doc: CONDO,
  data_pagamento, hora_pagamento, valor_centavos, id_transacao: `E0000000020261100${sufixo}`,
});

before(async () => {
  await subirApp();
  await limpar();
  s = await entrar('sindico');
  ok(await s.rpc('m360_abrir_primeiro_caixa', { p_inicio: '2026-11-01' }));
  // Elevador: nota 03/11 + Pix 05/11 → vínculo automático (conferido)
  await docComArquivo('nota-elevador.png', ['NOTA FISCAL Nº 1001', 'Elevadores Fictícios Ltda', 'Manutenção mensal', 'R$ 1.200,00'],
    { tipo: 'nota_fiscal', emitente_nome: 'Elevadores Fictícios Ltda', emitente_doc: ELEV, data_emissao: '2026-11-03', valor_centavos: 120000, numero_nota: '1001', setor: 'manutencoes' });
  await docComArquivo('pix-elevador.png', ['Pix', 'Elevadores Fictícios Ltda', 'R$ 1.200,00', '05/11/2026'],
    { ...pix('Elevadores Fictícios Ltda', ELEV, '2026-11-05', '10:00', 120000, 'ELEV'), setor: 'manutencoes' });
  // Jardineiro: Pix 20/11 sem nota → "Nota pendente"
  idPixJardim = (await docComArquivo('pix-jardim.png', ['Pix', 'Jardinagem Fictícia', 'R$ 350,00', '20/11/2026'],
    { ...pix('Jardinagem Fictícia', JARD, '2026-11-20', '08:30', 35000, 'JARD'), setor: 'manutencoes' })).pagamento_id;
  // Virada do corte: 30/11 23:50 entra em novembro; 01/12 00:10 vai para dezembro
  idPixPadaria = (await docComArquivo('pix-padaria.png', ['Pix', 'Padaria Fictícia', 'R$ 99,90', '30/11/2026 23:50'],
    { ...pix('Padaria Fictícia', PADA, '2026-11-30', '23:50', 9990, 'PADA'), setor: 'administrativo' })).pagamento_id;
  await docComArquivo('pix-mercado.png', ['Pix', 'Mercado Fictício', 'R$ 45,00', '01/12/2026 00:10'],
    { ...pix('Mercado Fictício', MERC, '2026-12-01', '00:10', 4500, 'MERC'), setor: 'administrativo' });
  // Serralheria: nota de 29/11 (sem pagamento em novembro) e Pix de 02/12
  idNotaSerr = (await docComArquivo('nota-serralheria.png', ['NOTA FISCAL Nº 77', 'Serralheria Fictícia', 'Portão', 'R$ 800,00', 'Emissão 29/11/2026'],
    { tipo: 'nota_fiscal', emitente_nome: 'Serralheria Fictícia', emitente_doc: SERR, data_emissao: '2026-11-29', valor_centavos: 80000, numero_nota: '77', setor: 'manutencoes' })).id;
  await docComArquivo('pix-serralheria.png', ['Pix', 'Serralheria Fictícia', 'R$ 800,00', '02/12/2026'],
    { ...pix('Serralheria Fictícia', SERR, '2026-12-02', '09:00', 80000, 'SERR'), setor: 'manutencoes' });
});
after(fecharNavegador);

test('prévia do fechamento: corte local explicado, virada de horário, só pagamentos efetivos até o corte', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  await ir(pg, '#/s/financeiro');
  await pg.click('[data-teste="ir-fechamento"]');
  await pronto(pg);
  assert.equal(await pg.inputValue('[data-teste="data-corte"]'), '2026-11-30');
  assert.match(await pg.textContent('[data-teste="corte-explicado"]'), /01\/11\/2026 até 30\/11\/2026, 23h59 \(horário de Brasília\)/);
  assert.match(await pg.textContent('[data-teste="previa-total"]'), /R\$\s1\.649,90/);
  const virada = await pg.textContent('[data-teste="virada"]');
  assert.match(virada, /30\/11\/2026 23:50 · Padaria Fictícia · R\$\s99,90\s*entra neste caixa/);
  assert.match(virada, /01\/12\/2026 00:10 · Mercado Fictício · R\$\s45,00\s*vai para o próximo/);
  const lista = await pg.textContent('[data-teste="previa-pagamentos"]');
  assert.match(lista, /Elevadores Fictícios Ltda/);
  assert.doesNotMatch(lista, /Serralheria/, 'nota de 29/11 sem pagamento não entra no caixa');
  assert.doesNotMatch(lista, /Mercado/, 'Pix de 01/12 00:10 fica para dezembro');
  assert.equal(await pg.locator('[data-teste="justificativa"]').count(), 2);
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('fechar novembro: justificativa obrigatória, confirmação única (idempotente), PDF e ZIP gerados, guardados e corretos', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  await ir(pg, '#/fechamento');
  await pg.click('[data-teste="confirmar-fechamento"]');
  assert.match(await pg.textContent('.msg-erro'), /justificativa de cada pendência/);
  assert.equal(sql('select count(*) from public.m360_fechamentos'), '0');

  const just = pg.locator('[data-teste="justificativa"]');
  await just.nth(0).fill('Jardineiro emite a nota até o dia 10 (teste)');
  await just.nth(1).fill('Padaria enviará o cupom por e-mail (teste)');
  await pg.click('[data-teste="confirmar-fechamento"]');
  await pg.click('.modal button.primario');
  await pg.waitForSelector('text=Caixa Novembro/2026 fechado');
  await pg.waitForSelector('[data-teste="baixar-zip"]', { timeout: 60000 });

  const f = ok(await s.from('m360_fechamentos').select('*').single());
  idFech = f.id;
  assert.deepEqual([f.total_centavos, f.qtd_pagamentos, f.qtd_pendentes, f.total_pendente_centavos, f.corte], [164990, 3, 2, 44990, '2026-11-30']);
  assert.ok(f.pdf_arquivo_id && f.zip_arquivo_id, 'entregas registradas no fechamento');
  assert.equal(sql(`select inicio || '|' || status from public.m360_periodos where status = 'aberto'`), '2026-12-01|aberto');
  // Repetir a confirmação (mesma chave ou outra) devolve o mesmo fechamento
  const p1 = ok(await s.rpc('m360_fechar_caixa', { p_periodo: f.periodo_id, p_corte: '2026-11-30', p_chave: f.chave_idempotencia, p_justificativas: [] }));
  const p2 = ok(await s.rpc('m360_fechar_caixa', { p_periodo: f.periodo_id, p_corte: '2026-11-30', p_chave: randomUUID(), p_justificativas: [] }));
  assert.equal(p1.id, f.id); assert.equal(p2.id, f.id);
  assert.equal(sql('select count(*) from public.m360_fechamentos'), '1');

  // ZIP da administradora: pastas por lançamento, nomes distintos, índice com situação e justificativa
  const [dz] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-teste="baixar-zip"]')]);
  assert.equal(dz.suggestedFilename(), 'Prestacao de contas Novembro-2026 2026-11-01_2026-11-30 originais.zip');
  const zip = await dz.path();
  const entradas = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim().split('\n');
  assert.ok(entradas.includes('00 - LEIA-ME.txt') && entradas.includes('indice.csv'), entradas.join('\n'));
  const arquivosZip = entradas.filter((e) => /^\d{3} - /.test(e) && !e.endsWith('/'));
  assert.equal(new Set(arquivosZip.map((e) => e.toLowerCase())).size, arquivosZip.length, 'nomes distintos');
  assert.ok(arquivosZip.some((e) => /^001 - 2026-11-05 - Elevadores Ficticios Ltda - 1200,00\/001-\d comprovante\.png$/.test(e)), arquivosZip.join('\n'));
  assert.ok(arquivosZip.some((e) => /^001 - .*\/001-\d nota 1001\.png$/.test(e)));
  assert.ok(arquivosZip.some((e) => /^003 - 2026-11-30 - Padaria Ficticia - 99,90\//.test(e)));
  assert.ok(!arquivosZip.some((e) => /Mercado|Serralheria/i.test(e)));
  const indice = execFileSync('unzip', ['-p', zip, 'indice.csv'], { encoding: 'utf8' });
  assert.ok(indice.startsWith('﻿'), 'CSV com BOM para abrir certo no Excel');
  assert.match(indice, /"Nota pendente";"Jardineiro emite a nota até o dia 10 \(teste\)"/);
  assert.match(indice, /"Jardinagem Fictícia";"\d{2}\.\d{3}\.\d{3}\/0001-\d{2}"/, 'CNPJ formatado (o Excel não converte em número)');
  // PDF do conselho: totais, pendências destacadas com justificativa, quem fechou
  const [dp] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-teste="baixar-pdf"]')]);
  const texto = execFileSync('pdftotext', ['-layout', await dp.path(), '-'], { encoding: 'utf8' });
  assert.match(texto, /Novembro\/2026/);
  assert.match(texto, /R\$\s1\.649,90/);
  assert.match(texto, /Pendências \(2\) — Nota pendente/);
  assert.match(texto, /Padaria enviará o cupom por e-mail \(teste\)/);
  assert.match(texto, /Fechado por/);
  // As entregas ficam guardadas em área privada
  assert.equal(sql(`select count(*) from public.m360_arquivos where bucket = 'm360-entregas'`), '2');
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('dezembro: Pix de 02/12 casa com a nota de 29/11; pendências de novembro seguem visíveis e a nota atrasada regulariza sem mudar o relatório', async () => {
  // Nota do Pix 02/12 → vínculo automático entre meses; a saída fica em dezembro
  const v = sql(`select v.origem || '|' || p.data_pagamento || '|' || per.inicio from public.m360_vinculos v join public.m360_pagamentos p on p.id = v.pagamento_id
                  join public.m360_periodos per on per.id = p.periodo_id where v.documento_id = '${idNotaSerr}' and v.desfeito_em is null`);
  assert.equal(v, 'automatico|2026-12-02|2026-12-01');

  const pg = await entrarNoApp('sindico', DESKTOP);
  await ir(pg, '#/s/financeiro?aba=pendencias');
  let pend = await pg.textContent('[data-teste="lista-pendencias"]');
  assert.match(pend, /Jardinagem Fictícia.*caixa encerrado Novembro\/2026 — “Jardineiro emite a nota até o dia 10 \(teste\)”/s);
  assert.match(pend, /Padaria Fictícia/);

  // A nota do jardineiro (emitida 24/11, dentro da janela de associação) só chega em dezembro
  const nota = await documento(s, { tipo: 'nota_fiscal', emitente_nome: 'Jardinagem Fictícia', emitente_doc: JARD, data_emissao: '2026-11-24', valor_centavos: 35000, numero_nota: '9' });
  assert.equal(nota.associacao.resultado, 'vinculado');
  await ir(pg, '#/s/financeiro?aba=pendencias');
  pend = await pg.textContent('[data-teste="lista-pendencias"]');
  assert.doesNotMatch(pend, /Jardinagem/);
  assert.match(pend, /Padaria Fictícia/, 'a outra pendência continua no próximo ciclo');

  await ir(pg, `#/pagamento/${idPixJardim}`);
  const tela = await pg.textContent('#tela');
  assert.match(tela, /Pendência em fechamento/);
  assert.match(tela, /caixa Novembro\/2026 \(encerrado\)/);
  // Relatório emitido preservado
  const f = ok(await s.from('m360_fechamentos').select('total_centavos, qtd_pendentes, retrato').eq('id', idFech).single());
  assert.equal(f.total_centavos, 164990);
  assert.equal(f.qtd_pendentes, 2);
  assert.equal(f.retrato.pagamentos.find((p) => p.pagamento_id === idPixJardim).situacao, 'nota_pendente');
  assert.ok(sql(`select regularizada_em is not null from public.m360_pendencias where pagamento_id = '${idPixJardim}'`) === 't');
  await ir(pg, '#/s/financeiro?aba=fechamentos');
  assert.match(await pg.textContent('[data-teste="fechamento"]'), /R\$\s1\.649,90/);
  await pg.context().close();
});

test('Pix de 25/11 informado depois do fechamento: vai para revisão, trava o próximo fechamento e é lançado no caixa aberto', async () => {
  const r = await documento(s, { ...pix('Chaveiro Fictício', cnpj(60606060), '2026-11-25', '14:00', 6000, 'CHAV') });
  assert.equal(r.pagamento_status, 'em_revisao');
  const pg = await entrarNoApp('sindico', DESKTOP);
  await ir(pg, '#/fechamento');
  assert.match(await pg.textContent('#tela'), /Resolva antes de fechar/);
  assert.ok(await pg.isDisabled('[data-teste="confirmar-fechamento"]'));
  await ir(pg, '#/s/financeiro?aba=revisao');
  assert.match(await pg.textContent('[data-teste="revisao-pagamento_retroativo"]'), /Chaveiro Fictício/);
  await pg.click('[data-teste="lancar-retroativo"]');
  await pg.fill('.modal textarea', 'Comprovante achado depois; lançado em dezembro (teste)');
  await pg.click('.modal button.primario');
  await pg.waitForSelector('text=Nada para revisar.');
  const [status, inicio, retro] = sql(`select p.status, per.inicio, p.retroativo from public.m360_pagamentos p join public.m360_periodos per on per.id = p.periodo_id where p.id = '${r.pagamento_id}'`).split('|');
  assert.deepEqual([status, inicio, retro], ['confirmado', '2026-12-01', 't']);
  assert.equal(sql(`select total_centavos from public.m360_fechamentos where id = '${idFech}'`), '164990', 'novembro intocado');
  await ir(pg, '#/fechamento');
  assert.equal(await pg.isDisabled('[data-teste="confirmar-fechamento"]'), false);
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});
