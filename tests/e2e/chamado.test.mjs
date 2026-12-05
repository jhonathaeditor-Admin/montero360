// Percursos de Manutenções no navegador (iPhone): chamado com foto pela portaria, confirmado só depois
// de o registro e a foto serem lidos de volta; nova tentativa sem duplicar; zeladora atualiza o serviço
// atribuído; preventiva concluída calcula a próxima data sem duplicar execução.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { entrar, limpar, ok, sql } from '../apoio.mjs';
import { entrarNoApp, escolherPeloBotao, fecharNavegador, imagemFicticia, IPHONE, ir, pronto, subirApp, semRolagemLateral } from './apoio-e2e.mjs';

let FOTO, plano, zeladoraUid;

before(async () => {
  await subirApp();
  await limpar();
  FOTO = { name: 'vazamento.png', mimeType: 'image/png', buffer: await imagemFicticia(['FOTO FICTÍCIA', 'Vazamento no teto da garagem', 'Bloco 3']) };
  const s = await entrar('sindico');
  const equip = ok(await s.from('m360_equipamentos').insert({ nome: 'Bomba d’água (teste)', local: 'Casa de máquinas' }).select().single());
  plano = ok(await s.from('m360_planos_preventivos').insert({
    equipamento_id: equip.id, titulo: 'Revisão mensal da bomba (teste)', intervalo: 1, unidade: 'mes', proximo_vencimento: '2026-12-01',
    checklist: [{ id: 'i1', texto: 'Verificar ruído' }, { id: 'i2', texto: 'Conferir pressão' }],
  }).select().single());
  zeladoraUid = (await entrar('zeladora')).uid;
});
after(fecharNavegador);

let chamadoId;

test('portaria no iPhone: "Abrir chamado" vai direto à foto → chamado confirmado no servidor (registro + foto lidos de volta), sem duplicar no toque duplo', async () => {
  const pg = await entrarNoApp('portaria', IPHONE);
  // O primeiro toque abre a câmera; a foto escolhida já chega pronta no formulário.
  await escolherPeloBotao(pg, '[data-teste="abrir-chamado"]', FOTO);
  await pronto(pg);
  assert.match(await pg.evaluate(() => location.hash), /^#\/chamado\/novo/);
  await pg.waitForSelector('[data-teste="previa-foto"] img');
  // A prévia de uma foto larga não pode empurrar a página para o lado (defeito encontrado neste teste).
  assert.ok(await semRolagemLateral(pg), 'sem rolagem lateral com a prévia da foto');
  await pg.selectOption('[data-teste="local-tipo"]', 'apartamento');
  await pg.selectOption('[data-teste="bloco"]', '3');
  await pg.fill('[data-teste="apto"]', '101');
  await pg.fill('[data-teste="descricao"]', 'Vazamento no teto do banheiro (teste)');
  await pg.dblclick('[data-teste="enviar-chamado"]');
  await pg.waitForSelector('[data-teste="chamado-confirmado"]', { timeout: 20000 });
  assert.match(await pg.textContent('[data-teste="chamado-confirmado"]'), /Chamado nº \d+ registrado.*A foto foi junto/s);

  const portaria = await entrar('portaria');
  const chs = ok(await portaria.from('m360_chamados').select('id, criado_por, bloco, apto, status').eq('descricao', 'Vazamento no teto do banheiro (teste)'));
  assert.equal(chs.length, 1, 'um único chamado');
  chamadoId = chs[0].id;
  assert.equal(chs[0].criado_por, portaria.uid);
  assert.deepEqual([chs[0].bloco, chs[0].apto, chs[0].status], [3, '101', 'aberto']);
  const [tamanho, caminho, papel] = sql(`select a.tamanho, a.caminho, x.papel from public.m360_anexos x join public.m360_arquivos a on a.id = x.arquivo_id
                                         where x.entidade = 'chamado' and x.entidade_id = '${chamadoId}'`).split('|');
  assert.equal(papel, 'foto_abertura');
  assert.equal(Number(tamanho), FOTO.buffer.length, 'foto inteira');
  assert.equal(sql(`select (metadata->>'size') from storage.objects where bucket_id = 'm360-operacional' and name = '${caminho}'`), String(FOTO.buffer.length));

  // Ver o chamado: a foto abre por link temporário; a portaria não muda a situação
  await pg.click('[data-teste="chamado-confirmado"] >> text=Ver este chamado');
  await pronto(pg);
  await pg.waitForSelector('#tela img[src*="/storage/v1/object/sign/m360-operacional/"]');
  assert.equal(await pg.locator('[data-teste^="status-"]').count(), 0);
  assert.ok(await semRolagemLateral(pg));
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('rede caiu ao ligar a foto: a tela diz que não confirmou; "Enviar" de novo completa sem duplicar chamado nem foto', async () => {
  const pg = await entrarNoApp('portaria', IPHONE);
  await ir(pg, '#/chamado/novo?foto=1');
  await escolherPeloBotao(pg, '[data-teste="tirar-foto"]', { ...FOTO, name: 'portao.png', buffer: await imagemFicticia(['FOTO FICTÍCIA', 'Portão emperrado']) });
  await pg.fill('[data-teste="area"]', 'Portão de pedestres');
  await pg.fill('[data-teste="descricao"]', 'Portão emperrando (teste de rede)');
  let bloqueou = false;
  await pg.route('**/rest/v1/m360_anexos*', (r) => {
    if (r.request().method() === 'POST' && !bloqueou) { bloqueou = true; return r.abort('internetdisconnected'); }
    return r.continue();
  });
  await pg.click('[data-teste="enviar-chamado"]');
  await pg.waitForSelector('text=criado, mas o envio não terminou');
  assert.equal(await pg.locator('[data-teste="chamado-confirmado"]').count(), 0);
  // Sem texto técnico do servidor; a foto continua na tela para a nova tentativa.
  const erro = await pg.textContent('#tela');
  assert.doesNotMatch(erro, /Failed to fetch|TypeError|NetworkError|status \d{3}|JWT|PGRST/i);
  assert.match(erro, /A foto e o texto continuam aqui/);
  assert.equal(await pg.locator('[data-teste="previa-foto"] img').count(), 1);
  await pg.click('[data-teste="tentar-de-novo"]');
  await pg.waitForSelector('[data-teste="chamado-confirmado"]', { timeout: 20000 });
  assert.equal(sql(`select count(*) from public.m360_chamados where descricao = 'Portão emperrando (teste de rede)'`), '1');
  assert.equal(sql(`select count(*) from public.m360_anexos x join public.m360_chamados c on c.id = x.entidade_id where c.descricao = 'Portão emperrando (teste de rede)'`), '1');
  assert.equal(sql(`select count(*) from public.m360_arquivos where nome_original = 'portao.png'`), '1');
  await pg.context().close();
});

test('zeladora no iPhone: vê o serviço atribuído, muda a situação até concluir; histórico registra', async () => {
  ok(await (await entrar('sindico')).from('m360_chamados').update({ atribuido_a: zeladoraUid }).eq('id', chamadoId));
  const pg = await entrarNoApp('zeladora', IPHONE);
  await pg.click('[data-teste="atalho-meus"]');
  await pronto(pg);
  await pg.locator('[data-teste="item-chamado"]', { hasText: 'Vazamento no teto do banheiro' }).click();
  await pronto(pg);
  await pg.click('[data-teste="status-em_execucao"]');
  await pg.waitForSelector('[data-teste="status-em_execucao"][disabled]');
  await pg.click('[data-teste="status-concluido"]');
  await pg.waitForSelector('text=Concluído em');
  const [status, concluido] = sql(`select status, concluido_em is not null from public.m360_chamados where id = '${chamadoId}'`).split('|');
  assert.deepEqual([status, concluido], ['concluido', 't']);
  const passos = sql(`select mudancas->'status'->>'para' from public.m360_historico where tabela = 'm360_chamados' and registro_id = '${chamadoId}'
                      and acao = 'alterado' and mudancas ? 'status' order by em`).split('\n');
  assert.deepEqual(passos, ['em_execucao', 'concluido'], 'cada mudança de situação no histórico');
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('zeladora conclui a preventiva com checklist: uma execução só (toque duplo), próxima data calculada', async () => {
  const pg = await entrarNoApp('zeladora', IPHONE);
  await pg.click('[data-teste="atalho-preventivas"]');
  await pronto(pg);
  await pg.locator('[data-teste="item-preventiva"]', { hasText: 'Revisão mensal da bomba' }).click();
  await pronto(pg);
  await pg.click('[data-teste="concluir-preventiva"]');
  await pg.waitForSelector('text=Responda todos os itens');
  const itens = pg.locator('[data-teste="item-checklist"]');
  await itens.nth(0).locator('text=OK').click();
  await itens.nth(1).locator('text=Problema').click();
  await pg.dblclick('[data-teste="concluir-preventiva"]');
  await pg.waitForSelector('[data-teste="concluir-preventiva"] >> text=01/01/2027');
  assert.equal(sql(`select count(*) from public.m360_execucoes_preventivas where plano_id = '${plano.id}'`), '1');
  assert.equal(sql(`select proximo_vencimento from public.m360_planos_preventivos where id = '${plano.id}'`), '2027-01-01');
  assert.match(await pg.textContent('#tela'), /1 problema\(s\)/);
  // Reenvio da mesma ocorrência (ex.: rede lenta) devolve a mesma execução
  const z = await entrar('zeladora');
  const de_novo = ok(await z.rpc('m360_concluir_preventiva', { p_plano: plano.id, p_data_prevista: '2026-12-01', p_respostas: [{ item: 'i1', ok: true }, { item: 'i2', ok: true }] }));
  assert.equal(sql(`select count(*) from public.m360_execucoes_preventivas where plano_id = '${plano.id}'`), '1');
  assert.equal(sql(`select id from public.m360_execucoes_preventivas where plano_id = '${plano.id}'`), de_novo.id);
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});
