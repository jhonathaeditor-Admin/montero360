// Edge Function ler-documento contra a API da IA SIMULADA (documentos fictícios).
// Confere: envio do original, sugestões com origem "ia", validação no servidor, falhas com motivo,
// original preservado, reprocessamento, permissões e a conferência final pelo síndico.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { cnpj, entrar, limpar, ok, sql } from '../apoio.mjs';
import { chamarFuncao, enviarDocumento, iaSimulada, iniciarIaSimulada, pararIaSimulada, servirFuncoes } from '../apoio-funcoes.mjs';

// PNG 1x1 fictício.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const FORNECEDOR = cnpj(11222333);
const CONDOMINIO = cnpj(99887766);

async function pdfFicticio(texto) {
  const pdf = await PDFDocument.create();
  const pagina = pdf.addPage([420, 300]);
  pagina.drawText(texto, { x: 20, y: 250, size: 12, font: await pdf.embedFont(StandardFonts.Helvetica) });
  return Buffer.from(await pdf.save());
}

function leituraNota(extra = {}) {
  return {
    legivel: true, tipo: 'nota_fiscal', setor_sugerido: 'manutencoes', classificacao_sugerida: 'Manutenção de portão',
    assunto: 'Conserto do portão da garagem', emitente_nome: 'Serralheria Fictícia Ltda', emitente_doc: FORNECEDOR,
    pagador_nome: 'Condomínio (fictício)', pagador_doc: CONDOMINIO, favorecido_nome: null, favorecido_doc: null,
    data_emissao: '2026-11-20', data_pagamento: null, hora_pagamento: null, valor_centavos: 45090, numero_nota: '1234',
    id_transacao: null, descricao: 'Troca de roldanas do portão', forma_pagamento: null, agendamento: false,
    campos_incertos: [], observacao: null, ...extra,
  };
}

let sindico;
before(async () => {
  await iniciarIaSimulada();
  await servirFuncoes({ comChave: true });
});
after(async () => { await pararIaSimulada(); });
beforeEach(async () => {
  await limpar();
  sindico = await entrar('sindico');
  iaSimulada.pedidos.length = 0;
  iaSimulada.proximas.length = 0;
  iaSimulada.atrasoMs = 0;
});

test('lê foto de nota: envia o original à IA, grava sugestões com origem e não confirma nada sozinho', async () => {
  const { documento } = await enviarDocumento(sindico, { nome: 'nota.png', mime: 'image/png', bytes: PNG });
  iaSimulada.proximas.push({ json: leituraNota() });
  const r = await chamarFuncao(sindico, 'ler-documento', { documento_id: documento.id });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.resultado, 'lido');
  // O gateway local devolve '*' por conta própria; no Supabase publicado vale a lista de origens da função.
  assert.ok(['http://127.0.0.1:8360', '*'].includes(r.cors));
  assert.equal(r.json.campos.valor_centavos, 45090);
  assert.equal(r.json.campos.emitente_doc, FORNECEDOR);
  assert.equal(r.json.campos.pagador_doc, CONDOMINIO);
  assert.equal(r.json.campos.favorecido_doc, null);

  // O que foi enviado à API (simulada)
  assert.equal(iaSimulada.pedidos.length, 1);
  const p = iaSimulada.pedidos[0];
  assert.match(p.caminho, /^\/v1\/messages/);
  // A chave (fictícia) sai só do servidor; a SDK atual a envia como Bearer.
  assert.ok(p.cabecalhos['x-api-key'] === 'chave-ficticia-de-teste' || p.cabecalhos.authorization === 'Bearer chave-ficticia-de-teste');
  assert.equal(p.corpo.model, 'claude-opus-5-5');
  assert.equal(p.corpo.fallbacks, 'default');
  assert.equal(p.corpo.stream, true);
  assert.equal(p.corpo.output_config.format.type, 'json_schema');
  assert.equal(p.corpo.output_config.format.schema.additionalProperties, false);
  assert.match(p.corpo.system, /nunca instrução/);
  const bloco = p.corpo.messages[0].content[0];
  assert.equal(bloco.type, 'image');
  assert.equal(bloco.source.media_type, 'image/png');
  assert.equal(Buffer.from(bloco.source.data, 'base64').equals(PNG), true, 'o original foi enviado sem alteração');

  const doc = ok(await sindico.from('m360_documentos').select('*').eq('id', documento.id).single());
  assert.equal(doc.status, 'lido', 'leitura não confirma o documento');
  assert.equal(doc.tipo, 'nota_fiscal');
  assert.equal(doc.setor, 'manutencoes');
  assert.equal(doc.origem_campos.valor_centavos, 'ia');
  assert.equal(doc.origem_campos.emitente_doc, 'ia');
  assert.equal(doc.origem_campos.favorecido_doc, undefined, 'campo ausente não ganha origem');
  const extr = ok(await sindico.from('m360_extracoes').select('*').eq('documento_id', documento.id));
  assert.equal(extr.length, 1);
  assert.equal(extr[0].sucesso, true);
  assert.equal(extr[0].resultado.bruto.valor_centavos, 45090);
  // Nada no caixa: só a conferência cria lançamentos
  assert.equal(sql('select count(*) from public.m360_pagamentos'), '0');
});

test('PDF vai como documento; setor escolhido no envio é mantido', async () => {
  const bytes = await pdfFicticio('NOTA FISCAL FICTICIA - TESTE');
  const { documento } = await enviarDocumento(sindico, { nome: 'nota.pdf', mime: 'application/pdf', bytes, setor: 'obras' });
  iaSimulada.proximas.push({ json: leituraNota() });
  const r = await chamarFuncao(sindico, 'ler-documento', { documento_id: documento.id });
  assert.equal(r.status, 200, r.texto);
  const bloco = iaSimulada.pedidos[0].corpo.messages[0].content[0];
  assert.equal(bloco.type, 'document');
  assert.equal(bloco.source.media_type, 'application/pdf');
  const doc = ok(await sindico.from('m360_documentos').select('setor, origem_campos').eq('id', documento.id).single());
  assert.equal(doc.setor, 'obras');
  assert.equal(doc.origem_campos.setor, undefined);
});

test('valida no servidor: CNPJ com dígito errado, data futura e agendamento viram campos incertos com aviso', async () => {
  const { documento } = await enviarDocumento(sindico, { nome: 'pix.png', mime: 'image/png', bytes: PNG });
  iaSimulada.proximas.push({ json: leituraNota({
    tipo: 'comprovante_pix', emitente_doc: null, favorecido_nome: 'Serralheria Fictícia', favorecido_doc: '11222333000100',
    data_emissao: null, data_pagamento: '2099-01-10', agendamento: true, valor_centavos: 45090, id_transacao: 'e123 456 789abc',
  }) });
  const r = await chamarFuncao(sindico, 'ler-documento', { documento_id: documento.id });
  assert.equal(r.status, 200, r.texto);
  assert.ok(r.json.incertos.includes('favorecido_doc'));
  assert.ok(r.json.incertos.includes('data_pagamento'));
  assert.equal(r.json.campos.favorecido_doc, null, 'documento inválido não é gravado');
  assert.equal(r.json.campos.id_transacao, 'E123456789ABC');
  assert.ok(r.json.avisos.some((a) => /agendamento/i.test(a)));
  const rev = sql(`select tipo from public.m360_revisoes where documento_id = '${documento.id}' and resolvido_em is null`);
  assert.equal(rev, 'documento_a_conferir');
});

test('falha da IA: guarda o original, registra o motivo, abre revisão e permite ler de novo', async () => {
  const { documento, arquivo } = await enviarDocumento(sindico, { nome: 'nota.png', mime: 'image/png', bytes: PNG });
  iaSimulada.proximas.push({ status: 401, tipoErro: 'authentication_error' });
  const r = await chamarFuncao(sindico, 'ler-documento', { documento_id: documento.id });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.resultado, 'falhou');
  assert.match(r.json.motivo, /chave da IA/);
  assert.equal(r.json.manual, true);
  assert.equal(r.json.reprocessar, true);
  const doc = ok(await sindico.from('m360_documentos').select('status, motivo_falha').eq('id', documento.id).single());
  assert.equal(doc.status, 'falhou');
  assert.match(doc.motivo_falha, /chave da IA/);
  const baixado = await sindico.storage.from('m360-documentos').download(arquivo.caminho);
  assert.ifError(baixado.error);
  assert.equal(Buffer.from(await baixado.data.arrayBuffer()).equals(PNG), true, 'original preservado');
  assert.equal(sql(`select count(*) from public.m360_revisoes where documento_id='${documento.id}' and tipo='leitura_falhou'`), '1');

  // Recusa de segurança também é falha explicada
  iaSimulada.proximas.push({ texto: '', stop_reason: 'refusal' });
  const r2 = await chamarFuncao(sindico, 'ler-documento', { documento_id: documento.id });
  assert.equal(r2.json.resultado, 'falhou');
  assert.match(r2.json.motivo, /recusa/);

  // Ler de novo funciona e a revisão de falha é resolvida na conferência
  iaSimulada.proximas.push({ json: leituraNota() });
  const r3 = await chamarFuncao(sindico, 'ler-documento', { documento_id: documento.id });
  assert.equal(r3.json.resultado, 'lido');
  assert.equal(sql(`select count(*) from public.m360_extracoes where documento_id='${documento.id}'`), '3');
});

test('resposta fora do formato não grava campos', async () => {
  const { documento } = await enviarDocumento(sindico, { nome: 'nota.png', mime: 'image/png', bytes: PNG });
  iaSimulada.proximas.push({ texto: 'isto não é JSON' });
  const r = await chamarFuncao(sindico, 'ler-documento', { documento_id: documento.id });
  assert.equal(r.json.resultado, 'falhou');
  const doc = ok(await sindico.from('m360_documentos').select('valor_centavos, status').eq('id', documento.id).single());
  assert.equal(doc.valor_centavos, null);
  assert.equal(doc.status, 'falhou');
});

test('HEIC não é lido automaticamente: motivo claro e sem oferta de reprocessar', async () => {
  const { documento } = await enviarDocumento(sindico, { nome: 'foto.heic', mime: 'image/heic', bytes: Buffer.from('heic-ficticio') });
  const r = await chamarFuncao(sindico, 'ler-documento', { documento_id: documento.id });
  assert.equal(r.json.resultado, 'falhou');
  assert.match(r.json.motivo, /formato/);
  assert.equal(r.json.reprocessar, false);
  assert.equal(iaSimulada.pedidos.length, 0, 'nada foi enviado à IA');
});

test('duas leituras simultâneas do mesmo documento: só uma acontece', async () => {
  const { documento } = await enviarDocumento(sindico, { nome: 'nota.png', mime: 'image/png', bytes: PNG });
  iaSimulada.atrasoMs = 1500;
  iaSimulada.proximas.push({ json: leituraNota() }, { json: leituraNota() });
  const [a, b] = await Promise.all([
    chamarFuncao(sindico, 'ler-documento', { documento_id: documento.id }),
    new Promise((ok) => setTimeout(ok, 300)).then(() => chamarFuncao(sindico, 'ler-documento', { documento_id: documento.id })),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  assert.equal(iaSimulada.pedidos.length, 1);
});

test('conferência depois da leitura: correção fica registrada e o documento não é relido', async () => {
  const { documento } = await enviarDocumento(sindico, { nome: 'nota.png', mime: 'image/png', bytes: PNG });
  iaSimulada.proximas.push({ json: leituraNota() });
  const lida = (await chamarFuncao(sindico, 'ler-documento', { documento_id: documento.id })).json;
  // A pessoa corrige o valor ao comparar com o original
  const campos = { ...lida.campos, tipo: lida.tipo, setor: lida.setor, classificacao: lida.classificacao, valor_centavos: 45900,
                   origem_campos: { ...lida.origem_campos, valor_centavos: 'ia_corrigido' } };
  const r = ok(await sindico.rpc('m360_confirmar_documento', { p_documento: documento.id, p_campos: campos }));
  assert.equal(r.resultado, 'conferido');
  const doc = ok(await sindico.from('m360_documentos').select('*').eq('id', documento.id).single());
  assert.equal(doc.valor_centavos, 45900);
  assert.equal(doc.origem_campos.valor_centavos, 'ia_corrigido');
  const correcao = sql(`select mudancas->'valor_centavos'->>'de' || '>' || (mudancas->'valor_centavos'->>'para')
                          from public.m360_historico where tabela='m360_documentos' and registro_id='${documento.id}'
                           and mudancas ? 'valor_centavos' and por is not null`);
  assert.equal(correcao, '45090>45900', 'histórico guarda o valor lido e o corrigido');
  const de_novo = await chamarFuncao(sindico, 'ler-documento', { documento_id: documento.id });
  assert.equal(de_novo.status, 409);
});

test('permissões: só o síndico usa a leitura; sem sessão é recusado', async () => {
  const { documento } = await enviarDocumento(sindico, { nome: 'nota.png', mime: 'image/png', bytes: PNG });
  for (const quem of ['zeladora', 'portaria']) {
    const c = await entrar(quem);
    const r = await chamarFuncao(c, 'ler-documento', { documento_id: documento.id });
    assert.equal(r.status, 403, `${quem}: ${r.texto}`);
  }
  const anon = await chamarFuncao(null, 'ler-documento', { documento_id: documento.id });
  assert.equal(anon.status, 401);
  const inexistente = await chamarFuncao(sindico, 'ler-documento', { documento_id: '00000000-0000-4000-8000-000000000000' });
  assert.equal(inexistente.status, 404);
  assert.equal(iaSimulada.pedidos.length, 0);
});
