// Sem a chave da IA configurada no servidor: o caminho manual continua completo.
// Roda por último (reinicia as funções sem a chave).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { cnpj, entrar, limpar, ok } from '../apoio.mjs';
import { chamarFuncao, enviarDocumento, iaSimulada, iniciarIaSimulada, pararIaSimulada, servirFuncoes } from '../apoio-funcoes.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

before(async () => { await iniciarIaSimulada(); await servirFuncoes({ comChave: false }); });
after(async () => { await pararIaSimulada(); await servirFuncoes({ comChave: true }); });

test('sem chave: leitura informa o motivo, original fica salvo e o preenchimento manual confirma o documento', async () => {
  await limpar();
  const s = await entrar('sindico');
  const { documento } = await enviarDocumento(s, { nome: 'nota.png', mime: 'image/png', bytes: PNG });
  const r = await chamarFuncao(s, 'ler-documento', { documento_id: documento.id });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.resultado, 'falhou');
  assert.match(r.json.motivo, /chave da IA não está configurada/);
  assert.equal(r.json.manual, true);
  assert.equal(iaSimulada.pedidos.length, 0);

  const campos = { tipo: 'nota_fiscal', setor: 'manutencoes', emitente_nome: 'Fornecedor Fictício', emitente_doc: cnpj(5544332),
                   data_emissao: '2026-11-10', valor_centavos: 12000, numero_nota: '77', origem_campos: { valor_centavos: 'manual' } };
  const conf = ok(await s.rpc('m360_confirmar_documento', { p_documento: documento.id, p_campos: campos }));
  assert.equal(conf.resultado, 'conferido');

  const ideia = ok(await s.from('m360_ideias').insert({ texto: 'Ideia fictícia' }).select().single());
  const exp = await chamarFuncao(s, 'melhorar-texto', { modo: 'expandir_ideia', ideia_id: ideia.id });
  assert.equal(exp.status, 503);
  assert.match(exp.json.mensagem, /chave da IA/);
  // Contas não dependem da IA
  assert.equal((await chamarFuncao(s, 'admin-contas', { acao: 'listar' })).status, 200);
});
