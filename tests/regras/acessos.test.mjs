// Restrições por perfil validadas no serviço de dados e no de arquivos (não só na tela).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { entrar, anonimo, limpar, ok, sql, sha256, randomUUID } from '../apoio.mjs';

let s, z, p, p2, ids;
const foto = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108020000009077' +
  '53de0000000c4944415408d763f8cfc0f000000301010018dd8db00000000049454e44ae426082', 'hex');

async function enviarFoto(c, entidade, entidadeId) {
  const caminho = `${c.uid}/${randomUUID()}.png`;
  ok(await c.storage.from('m360-operacional').upload(caminho, foto, { contentType: 'image/png' }), 'upload');
  const a = ok(await c.from('m360_arquivos').insert({ bucket: 'm360-operacional', caminho, nome_original: 'foto.png',
    mime: 'image/png', tamanho: foto.length, sha256: sha256(foto), enviado_por: c.uid }).select().single(), 'arquivo');
  ok(await c.from('m360_anexos').insert({ arquivo_id: a.id, entidade, entidade_id: entidadeId, papel: 'foto_abertura', criado_por: c.uid }), 'anexo');
  return { caminho, arquivo: a };
}

before(async () => {
  ids = await limpar();
  [s, z, p, p2] = await Promise.all([entrar('sindico'), entrar('zeladora'), entrar('portaria'), entrar('portaria2')]);
});

test('anônimo não lê nada do Montero360 (nem tabelas, nem arquivos)', async () => {
  const a = anonimo();
  for (const t of ['m360_chamados', 'm360_ocorrencias', 'm360_pagamentos', 'm360_perfis', 'm360_documentos']) {
    const r = await a.from(t).select('*').limit(1);
    assert.ok(r.error || r.data.length === 0, t);
  }
  const r = await a.rpc('m360_resumo_central');
  assert.ok(r.error);
});

test('portaria abre chamado com foto e acompanha só os próprios', async () => {
  const c1 = ok(await p.from('m360_chamados').insert({ descricao: 'Lâmpada queimada no hall do bloco 1', area: 'Hall bloco 1' }).select().single());
  assert.equal(c1.criado_por, p.uid);
  assert.equal(c1.status, 'aberto');
  const { caminho } = await enviarFoto(p, 'chamado', c1.id);
  // Confirmação só depois de recuperar registro e anexo.
  const relido = ok(await p.from('m360_chamados').select('*').eq('id', c1.id));
  assert.equal(relido.length, 1);
  const anexosP = ok(await p.from('m360_anexos').select('*').eq('entidade_id', c1.id));
  assert.equal(anexosP.length, 1);
  const url = ok(await p.storage.from('m360-operacional').createSignedUrl(caminho, 60));
  const baixado = Buffer.from(await (await fetch(url.signedUrl)).arrayBuffer());
  assert.equal(sha256(baixado), sha256(foto));

  const c2 = ok(await p2.from('m360_chamados').insert({ descricao: 'Interfone do bloco 3 mudo' }).select().single());
  const vistosP = ok(await p.from('m360_chamados').select('id'));
  assert.deepEqual(vistosP.map((x) => x.id), [c1.id]);
  const vistosP2 = ok(await p2.from('m360_chamados').select('id'));
  assert.deepEqual(vistosP2.map((x) => x.id), [c2.id]);
  // Arquivo de outra portaria: negado pelo serviço de arquivos.
  const neg = await p2.storage.from('m360-operacional').createSignedUrl(caminho, 60);
  assert.ok(neg.error, 'portaria2 não pode abrir a foto da portaria');
  // Portaria não altera chamado (nem o próprio).
  const alt = await p.from('m360_chamados').update({ status: 'concluido' }).eq('id', c1.id).select();
  assert.ok(alt.error || alt.data.length === 0);
  assert.equal(sql(`select status from m360_chamados where id='${c1.id}'`), 'aberto');
  // Tentar se atribuir fornecedor/atribuição ao criar é ignorado.
  const c3 = ok(await p.from('m360_chamados').insert({ descricao: 'Teste de campos', fornecedor_nome: 'X', atribuido_a: ids.zeladora, status: 'concluido' }).select().single());
  assert.equal(c3.fornecedor_nome, null); assert.equal(c3.atribuido_a, null); assert.equal(c3.status, 'aberto');
});

test('zeladora: abre chamados, vê os seus e os atribuídos, atualiza serviço e anexa foto da execução', async () => {
  const meu = ok(await z.from('m360_chamados').insert({ descricao: 'Vazamento na torneira da área gourmet' }).select().single());
  const atrib = ok(await s.from('m360_chamados').insert({ descricao: 'Trocar resistência da sauna', atribuido_a: ids.zeladora, prioridade: 'urgente' }).select().single());
  const outro = ok(await s.from('m360_chamados').insert({ descricao: 'Revisar bomba (fornecedor)' }).select().single());
  const vistos = ok(await z.from('m360_chamados').select('id')).map((x) => x.id).sort();
  assert.deepEqual(vistos, [meu.id, atrib.id].sort());
  assert.ok(!vistos.includes(outro.id));
  const upd = ok(await z.from('m360_chamados').update({ status: 'concluido' }).eq('id', atrib.id).select().single());
  assert.equal(upd.status, 'concluido'); assert.ok(upd.concluido_em);
  const proib = await z.from('m360_chamados').update({ descricao: 'mudei' }).eq('id', atrib.id);
  assert.match(proib.error.message, /só pode atualizar o andamento/);
  const naoAtrib = await z.from('m360_chamados').update({ status: 'concluido' }).eq('id', meu.id).select();
  assert.ok(naoAtrib.error || naoAtrib.data.length === 0, 'chamado aberto por ela mas não atribuído: só acompanha');
  await enviarFoto(z, 'chamado', atrib.id);
  const anexos = ok(await s.from('m360_anexos').select('*').eq('entidade_id', atrib.id));
  assert.equal(anexos.length, 1);
  // Histórico do chamado com autoria.
  const hist = ok(await z.from('m360_historico').select('*').eq('registro_id', atrib.id));
  assert.ok(hist.some((h) => h.acao === 'alterado' && h.por === z.uid));
});

test('zeladora e portaria não alcançam Jurídico, Financeiro, documentos, custos nem perfis alheios', async () => {
  ok(await s.from('m360_ocorrencias').insert({ bloco: 2, apto: '201', categoria: 'barulho', descricao: 'Som alto (teste)', nota_interna: 'sigilo' }));
  ok(await s.from('m360_obras').insert({ titulo: 'Obra (teste)', valor_aprovado_centavos: 100 }));
  const doc = Buffer.from('%PDF-1.4 documento ficticio');
  const cam = `${s.uid}/${randomUUID()}.pdf`;
  ok(await s.storage.from('m360-documentos').upload(cam, doc, { contentType: 'application/pdf' }));
  for (const c of [z, p]) {
    for (const t of ['m360_ocorrencias', 'm360_notificacoes', 'm360_pagamentos', 'm360_documentos', 'm360_obras', 'm360_contratos',
                     'm360_fechamentos', 'm360_ideias', 'm360_revisoes', 'm360_v_pagamentos', 'm360_v_obras', 'm360_v_unidades_ocorrencias']) {
      const r = await c.from(t).select('*');
      assert.ok(r.error || r.data.length === 0, `${t} deveria estar fechado`);
    }
    const perfis = ok(await c.from('m360_perfis').select('user_id'));
    assert.deepEqual(perfis.map((x) => x.user_id), [c.uid]);
    assert.ok((await c.rpc('m360_resumo_central')).error);
    assert.ok((await c.storage.from('m360-documentos').createSignedUrl(cam, 60)).error, 'documento do síndico');
    const up = await c.storage.from('m360-documentos').upload(`${c.uid}/x.pdf`, doc, { contentType: 'application/pdf' });
    assert.ok(up.error, 'envio para documentos administrativos negado');
    const ins = await c.from('m360_ocorrencias').insert({ bloco: 1, apto: '1', categoria: 'outros', descricao: 'x' });
    assert.ok(ins.error, 'registrar ocorrência negado no banco');
    const hist = ok(await c.from('m360_historico').select('tabela'));
    assert.ok(hist.every((h) => h.tabela === 'm360_chamados'));
  }
  // Ninguém apaga originais, nem o síndico pelo navegador.
  const del = await s.storage.from('m360-documentos').remove([cam]);
  assert.ok(del.error || del.data.length === 0);
  assert.equal(sql(`select count(*) from storage.objects where name='${cam}'`), '1');
});

test('zeladora consulta o calendário completo e conclui preventiva no celular sem duplicar', async () => {
  const eq = ok(await s.from('m360_equipamentos').insert({ nome: 'Bomba da piscina (teste)', local: 'Casa de máquinas' }).select().single());
  const plano = ok(await s.from('m360_planos_preventivos').insert({ equipamento_id: eq.id, titulo: 'Limpar pré-filtro', intervalo: 1, unidade: 'mes',
    proximo_vencimento: '2026-12-10', checklist: [{ id: 'a', texto: 'Desligar bomba' }, { id: 'b', texto: 'Limpar cesto' }] }).select().single());
  const planos = ok(await z.from('m360_planos_preventivos').select('*'));
  assert.equal(planos.length, 1);
  assert.ok((await p.from('m360_planos_preventivos').select('*')).data.length === 0, 'portaria não precisa do calendário');
  const incompleto = await z.rpc('m360_concluir_preventiva', { p_plano: plano.id, p_data_prevista: '2026-12-10', p_respostas: [{ item: 'a', ok: true }] });
  assert.match(incompleto.error.message, /Responda todos/);
  const args = { p_plano: plano.id, p_data_prevista: '2026-12-10', p_respostas: [{ item: 'a', ok: true }, { item: 'b', ok: true, obs: 'muita folha' }], p_observacoes: 'ok' };
  const [e1, e2] = await Promise.all([z.rpc('m360_concluir_preventiva', args), z.rpc('m360_concluir_preventiva', args)]);
  assert.equal(ok(e1).id, ok(e2).id);
  assert.equal(sql(`select count(*) from m360_execucoes_preventivas where plano_id='${plano.id}'`), '1');
  assert.equal(sql(`select proximo_vencimento from m360_planos_preventivos where id='${plano.id}'`), '2027-01-10');
  const e3 = await z.rpc('m360_concluir_preventiva', args);
  assert.equal(ok(e3).id, ok(e1).id, 'reenvio devolve a mesma execução');
  await enviarFoto(z, 'execucao', ok(e1).id);
  assert.equal((await p.from('m360_execucoes_preventivas').select('*')).data.length, 0);
});

test('conta inativa ou com troca de senha pendente não acessa dados', async () => {
  sql(`update m360_perfis set deve_trocar_senha = true where user_id = '${ids.portaria2}'`);
  const r = await p2.from('m360_chamados').select('*');
  assert.equal(r.data.length, 0);
  assert.ok((await p2.from('m360_chamados').insert({ descricao: 'x' })).error);
  const perfil = ok(await p2.rpc('m360_meu_perfil'));
  assert.equal(perfil[0].deve_trocar_senha, true);
  // Trocar a própria senha libera.
  ok(await p2.auth.updateUser({ password: 'Teste-Portaria2-2026!-nova' }));
  assert.equal(sql(`select deve_trocar_senha from m360_perfis where user_id = '${ids.portaria2}'`), 'f');
  sql(`update m360_perfis set ativo = false where user_id = '${ids.portaria2}'`);
  assert.equal((await p2.from('m360_chamados').select('*')).data.length, 0);
});

test('as tabelas do Vagas Montero e do app antigo continuam intactas', () => {
  assert.equal(sql(`select count(*) from public.vagas`), '2');
  assert.equal(sql(`select count(*) from public.chamados`), '6');
});
