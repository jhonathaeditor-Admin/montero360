// Percursos financeiros de aceite, executados como o síndico de teste contra o banco local.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { entrar, limpar, documento, ok, cnpj, sql, randomUUID } from '../apoio.mjs';

let s;
const ACME = cnpj(11222333);   // fornecedor fictício
const BETA = cnpj(44555666);

before(async () => {
  await limpar();
  s = await entrar('sindico');
  ok(await s.rpc('m360_abrir_primeiro_caixa', { p_inicio: '2026-04-01' }));
});

const total = async () => Number(sql(`select coalesce(sum(valor_centavos),0) from m360_pagamentos where status='confirmado'`));

test('nota e Pix em ordem inversa formam um único pagamento conferido', async () => {
  const pix = await documento(s, { tipo: 'comprovante_pix', valor_centavos: 125990, data_pagamento: '2026-04-10',
    favorecido_nome: 'Acme Serviços Ltda', favorecido_doc: ACME, pagador_nome: 'Condomínio Spazio Montero',
    id_transacao: 'E00000000202604101200ACME0001' });
  assert.equal(pix.resultado, 'conferido');
  let pag = ok(await s.from('m360_v_pagamentos').select('*').eq('id', pix.pagamento_id).single());
  assert.equal(pag.situacao, 'nota_pendente');

  const nota = await documento(s, { tipo: 'nota_fiscal', valor_centavos: 125990, data_emissao: '2026-04-08',
    emitente_nome: 'ACME SERVICOS LTDA', emitente_doc: ACME, numero_nota: '1234' });
  assert.equal(nota.associacao.resultado, 'vinculado', JSON.stringify(nota));
  assert.match(nota.associacao.motivo, /único par possível/);
  pag = ok(await s.from('m360_v_pagamentos').select('*').eq('id', pix.pagamento_id).single());
  assert.equal(pag.situacao, 'conferido');
  assert.equal(await total(), 125990);
});

test('ordem normal (nota antes do Pix) também associa', async () => {
  const nota = await documento(s, { tipo: 'nota_fiscal', valor_centavos: 48000, data_emissao: '2026-04-12',
    emitente_nome: 'Beta Elétrica', emitente_doc: BETA, numero_nota: '77' });
  assert.equal(nota.associacao.resultado, 'sem_par');
  const pix = await documento(s, { tipo: 'comprovante_pix', valor_centavos: 48000, data_pagamento: '2026-04-15',
    favorecido_nome: 'Beta Eletrica ME', favorecido_doc: BETA, id_transacao: 'E00000000202604151000BETA0001' });
  assert.equal(pix.associacao.resultado, 'vinculado');
});

test('reenviar o mesmo Pix (outro formato, mesmo ID) não muda o total', async () => {
  const antes = await total();
  const de_novo = await documento(s, { tipo: 'comprovante_pix', valor_centavos: 48000, data_pagamento: '2026-04-15',
    favorecido_nome: 'Beta Eletrica ME', favorecido_doc: BETA, id_transacao: 'e00000000202604151000beta0001' });
  assert.equal(de_novo.resultado, 'duplicado');
  assert.equal(await total(), antes);
});

test('segunda compra de mesmo valor com identificação ambígua vai para revisão', async () => {
  const pix = await documento(s, { tipo: 'comprovante_pix', valor_centavos: 125990, data_pagamento: '2026-04-20',
    favorecido_nome: 'Acme', id_transacao: 'E00000000202604201500ACME0002' });
  assert.notEqual(pix.associacao.resultado, 'vinculado');
  const nota = await documento(s, { tipo: 'nota_fiscal', valor_centavos: 125990, data_emissao: '2026-04-19',
    emitente_nome: 'Acme Serviços', numero_nota: '1240' });
  assert.equal(nota.associacao.resultado, 'revisao');
  assert.equal(nota.associacao.tipo, 'fornecedor_ambiguo');
  const rev = ok(await s.from('m360_revisoes').select('*').is('resolvido_em', null));
  assert.ok(rev.some((r) => r.tipo === 'fornecedor_ambiguo'));
  // O síndico resolve manualmente; motivo fica consultável e o vínculo pode ser desfeito sem apagar originais.
  const v = ok(await s.rpc('m360_vincular_manual', { p_documento: nota.id, p_pagamento: pix.pagamento_id, p_motivo: 'Conferi com o fornecedor por telefone' }));
  assert.match(v.motivo, /Conferi/);
  const desf = ok(await s.rpc('m360_desfazer_vinculo', { p_vinculo: v.id, p_motivo: 'Teste de desfazer' }));
  assert.ok(desf.desfeito_em);
  assert.equal(sql(`select count(*) from m360_documentos where id='${nota.id}'`), '1');
  ok(await s.rpc('m360_vincular_manual', { p_documento: nota.id, p_pagamento: pix.pagamento_id, p_motivo: 'Refeito' }));
});

test('valor igual com dois candidatos do mesmo fornecedor não associa sozinho', async () => {
  const p1 = await documento(s, { tipo: 'comprovante_pix', valor_centavos: 30000, data_pagamento: '2026-04-21',
    favorecido_nome: 'Acme', favorecido_doc: ACME, id_transacao: 'E0000000020260421ACME3' });
  const p2 = await documento(s, { tipo: 'comprovante_pix', valor_centavos: 30000, data_pagamento: '2026-04-22',
    favorecido_nome: 'Acme', favorecido_doc: ACME, id_transacao: 'E0000000020260422ACME4' });
  const n = await documento(s, { tipo: 'nota_fiscal', valor_centavos: 30000, data_emissao: '2026-04-20', emitente_doc: ACME, emitente_nome: 'Acme' });
  assert.equal(n.associacao.resultado, 'revisao');
  assert.equal(n.associacao.tipo, 'candidatos_multiplos');
  ok(await s.rpc('m360_vincular_manual', { p_documento: n.id, p_pagamento: p1.pagamento_id, p_motivo: 'Nota 1 paga no dia 21' }));
  const n2 = await documento(s, { tipo: 'nota_fiscal', valor_centavos: 30000, data_emissao: '2026-04-21', emitente_doc: ACME, emitente_nome: 'Acme' });
  assert.equal(n2.associacao.resultado, 'vinculado');
  assert.equal(n2.associacao.pagamento_id, p2.pagamento_id);
});

test('CPF/CNPJ inválido e valores sem centavos exatos são recusados', async () => {
  const d = ok(await s.from('m360_documentos').insert({ tipo: 'indefinido' }).select().single());
  const r = await s.rpc('m360_confirmar_documento', { p_documento: d.id, p_campos: { tipo: 'nota_fiscal', valor_centavos: 100, data_emissao: '2026-04-01', emitente_doc: '11111111111111' } });
  assert.match(r.error.message, /CPF\/CNPJ válido/);
  const r2 = await s.rpc('m360_confirmar_documento', { p_documento: d.id, p_campos: { tipo: 'nota_fiscal', valor_centavos: '10.5', data_emissao: '2026-04-01' } });
  assert.ok(r2.error);
});

test('exemplo de aceite: nota 29/04, Pix 02/05, abril encerrado em 30/04', async () => {
  // Fecha abril com tudo conferido.
  const prev = ok(await s.rpc('m360_previa_fechamento', { p_corte: '2026-04-30' }));
  assert.equal(prev.totais.qtd_pendentes, 0, JSON.stringify(prev.totais));
  const per = sql(`select id from m360_periodos where status='aberto'`);
  const chave = randomUUID();
  const f1 = ok(await s.rpc('m360_fechar_caixa', { p_periodo: per, p_corte: '2026-04-30', p_chave: chave, p_justificativas: [] }));
  // Clique duplo / nova tentativa: mesmo fechamento, nenhum novo.
  const [f2, f3] = await Promise.all([
    s.rpc('m360_fechar_caixa', { p_periodo: per, p_corte: '2026-04-30', p_chave: chave, p_justificativas: [] }),
    s.rpc('m360_fechar_caixa', { p_periodo: per, p_corte: '2026-04-30', p_chave: randomUUID(), p_justificativas: [] }),
  ]);
  assert.equal(ok(f2).id, f1.id); assert.equal(ok(f3).id, f1.id);
  assert.equal(sql(`select count(*) from m360_fechamentos`), '1');
  const totalAbril = f1.total_centavos;
  assert.equal(totalAbril, Number(sql(`select sum(valor_centavos) from m360_pagamentos where periodo_id='${per}'`)));

  // Pix de 02/05 chega antes da nota → "Nota pendente" no caixa de maio.
  const GAMA = cnpj(77888999);
  const pix = await documento(s, { tipo: 'comprovante_pix', valor_centavos: 89050, data_pagamento: '2026-05-02', hora_pagamento: '00:15',
    favorecido_nome: 'Gama Jardinagem', favorecido_doc: GAMA, id_transacao: 'E0000000020260502GAMA1' });
  const pag = ok(await s.from('m360_v_pagamentos').select('*').eq('id', pix.pagamento_id).single());
  assert.equal(pag.situacao, 'nota_pendente');
  assert.equal(pag.periodo_status, 'aberto');

  // Fechar maio exige justificativa da pendência.
  const per2 = sql(`select id from m360_periodos where status='aberto'`);
  const semJust = await s.rpc('m360_fechar_caixa', { p_periodo: per2, p_corte: '2026-05-31', p_chave: randomUUID(), p_justificativas: [] });
  assert.match(semJust.error.message, /Falta justificativa/);
  const fMaio = ok(await s.rpc('m360_fechar_caixa', { p_periodo: per2, p_corte: '2026-05-31', p_chave: randomUUID(),
    p_justificativas: [{ pagamento_id: pix.pagamento_id, texto: 'Fornecedor enviará a nota em junho' }] }));
  assert.equal(fMaio.qtd_pendentes, 1);
  assert.equal(fMaio.total_centavos, 89050);
  const itemRetrato = fMaio.retrato.pagamentos.find((p) => p.pagamento_id === pix.pagamento_id);
  assert.equal(itemRetrato.situacao, 'nota_pendente');
  assert.equal(itemRetrato.justificativa, 'Fornecedor enviará a nota em junho');

  // Próximo caixa abre sem repetir saídas.
  const per3 = sql(`select id from m360_periodos where status='aberto'`);
  assert.equal(sql(`select inicio from m360_periodos where id='${per3}'`), '2026-06-01');
  assert.equal(sql(`select count(*) from m360_pagamentos where periodo_id='${per3}'`), '0');
  const resumo = ok(await s.rpc('m360_resumo_central'));
  assert.equal(resumo.financeiro.total_pago_centavos, 0);
  assert.equal(resumo.financeiro.notas_pendentes, 1);

  // A nota de 29/04 chega em junho: só vínculo e situação documental mudam.
  const nota = await documento(s, { tipo: 'nota_fiscal', valor_centavos: 89050, data_emissao: '2026-04-29',
    emitente_nome: 'Gama Jardinagem', emitente_doc: GAMA, numero_nota: '555' });
  assert.equal(nota.associacao.resultado, 'vinculado');
  const pend = ok(await s.from('m360_pendencias').select('*').eq('pagamento_id', pix.pagamento_id).single());
  assert.ok(pend.regularizada_em, 'pendência regularizada');
  const pag2 = ok(await s.from('m360_v_pagamentos').select('*').eq('id', pix.pagamento_id).single());
  assert.equal(pag2.situacao, 'conferido');
  assert.equal(pag2.periodo_id, per2, 'a saída continua no caixa que inclui 02/05');
  // Retrato emitido preserva o que estava pendente na data de emissão.
  const retrato = ok(await s.from('m360_fechamentos').select('retrato').eq('id', fMaio.id).single()).retrato;
  assert.equal(retrato.pagamentos[0].situacao, 'nota_pendente');
  // A despesa foi contada uma única vez.
  assert.equal(Number(sql(`select count(*) from m360_pagamentos where id_transacao='E0000000020260502GAMA1'`)), 1);
  // Pagamento de caixa encerrado não pode ter valor alterado.
  const alt = await s.from('m360_pagamentos').update({ valor_centavos: 1 }).eq('id', pix.pagamento_id);
  assert.ok(alt.error);
});

test('pagamento antigo informado depois do fechamento vai para revisão e não entra no caixa atual em silêncio', async () => {
  const antes = ok(await s.rpc('m360_resumo_central')).financeiro.total_pago_centavos;
  const pix = await documento(s, { tipo: 'comprovante_pix', valor_centavos: 15000, data_pagamento: '2026-05-20',
    favorecido_nome: 'Delta', favorecido_doc: cnpj(12312312), id_transacao: 'E0000000020260520DELTA' });
  assert.equal(pix.pagamento_status, 'em_revisao');
  assert.equal(ok(await s.rpc('m360_resumo_central')).financeiro.total_pago_centavos, antes);
  const rev = ok(await s.from('m360_revisoes').select('*').eq('tipo', 'pagamento_retroativo').is('resolvido_em', null).single());
  assert.match(rev.mensagem, /Maio\/2026/);
  const per = sql(`select id from m360_periodos where status='aberto'`);
  const bloqueado = await s.rpc('m360_fechar_caixa', { p_periodo: per, p_corte: '2026-06-30', p_chave: randomUUID(), p_justificativas: [] });
  assert.match(bloqueado.error.message, /Resolva antes/);
  ok(await s.rpc('m360_resolver_revisao', { p_revisao: rev.id, p_acao: 'lancar_no_caixa_aberto', p_observacao: 'Comprovante achado depois; lançado em junho' }));
  const depois = ok(await s.rpc('m360_resumo_central')).financeiro.total_pago_centavos;
  assert.equal(depois, antes + 15000);
  const fMaio = sql(`select total_centavos from m360_fechamentos where rotulo='Maio/2026'`);
  assert.equal(fMaio, '89050', 'fechamento de maio preservado');
});

test('obra: saldo = aprovado − pagamentos; nota sem pagamento não reduz; vínculo não conta duas vezes', async () => {
  const obra = ok(await s.from('m360_obras').insert({ titulo: 'Pintura da fachada (teste)', valor_aprovado_centavos: 1000000, status: 'em_andamento' }).select().single());
  const ver = async () => ok(await s.from('m360_v_obras').select('*').eq('id', obra.id).single());
  const n = await documento(s, { tipo: 'nota_fiscal', valor_centavos: 400000, data_emissao: '2026-06-02', emitente_doc: cnpj(99000111), emitente_nome: 'Tintas', obra_id: obra.id });
  assert.equal((await ver()).saldo_centavos, 1000000);
  assert.equal((await ver()).notas_aguardando_centavos, 400000);
  const pix = await documento(s, { tipo: 'comprovante_pix', valor_centavos: 400000, data_pagamento: '2026-06-05',
    favorecido_doc: cnpj(99000111), favorecido_nome: 'Tintas', id_transacao: 'E0000000020260605TINTA' });
  assert.equal(pix.associacao.resultado, 'vinculado');
  let o = await ver();
  assert.equal(o.pago_centavos, 400000);
  assert.equal(o.saldo_centavos, 600000);
  // Pagamento confirmado sem nota reduz o saldo e carrega a pendência.
  ok(await s.rpc('m360_registrar_pagamento_manual', { p_campos: { valor_centavos: 700000, data_pagamento: '2026-06-06', forma: 'transferencia',
    favorecido_nome: 'Empreiteira (teste)', obra_id: obra.id, justificativa: 'TED conferida no internet banking' } }));
  o = await ver();
  assert.equal(o.pago_centavos, 1100000);
  assert.equal(o.saldo_centavos, -100000);
  assert.equal(o.excesso_centavos, 100000);
  assert.equal(o.qtd_sem_nota, 1);
});

test('contrato com vencimento próximo aparece no resumo do Administrativo', async () => {
  const hoje = sql(`select public.m360_hoje()`);
  ok(await s.from('m360_contratos').insert({ fornecedor_nome: 'Elevadores Sul (fictício)', objeto: 'Manutenção mensal dos elevadores',
    vencimento: sql(`select (public.m360_hoje() + 20)::text`), antecedencia_dias: 30 }));
  ok(await s.from('m360_contratos').insert({ fornecedor_nome: 'Seguradora (fictício)', objeto: 'Seguro predial',
    vencimento: sql(`select (public.m360_hoje() + 200)::text`), antecedencia_dias: 30 }));
  const r = ok(await s.rpc('m360_resumo_central'));
  assert.equal(r.administrativo.contratos_vencendo, 1, hoje);
});
