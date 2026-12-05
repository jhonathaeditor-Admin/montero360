// Migração dos dados do app antigo (tabelas fictícias do seed local): simular → executar → repetir → conferir na tela → reverter.
// Garante: tabelas antigas e do Vagas intocadas, senha antiga nunca lida, autores desconhecidos marcados, grafias antigas
// relatadas, datas UTC do app antigo convertidas, fotos inteiras recuperadas e incompletas marcadas para reanexar,
// execução repetida sem duplicar e reversão que remove só o que a migração criou.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONTAS_TESTE, entrar, limpar, ok, sql } from '../apoio.mjs';
import { rodar } from '../../scripts/migracao/migrar.mjs';
import { DESKTOP, entrarNoApp, fecharNavegador, ir, subirApp } from '../e2e/apoio-e2e.mjs';

const EMAIL_SINDICO = CONTAS_TESTE.sindico.email;
const impressaoAntigas = () => sql(`select md5(string_agg(x, '|' order by x)) from (
  select 'c' || t::text x from public.chamados t union all select 'o' || t::text from public.ocorrencias t union all
  select 'i' || t::text from public.ideias t union all select 'u' || t::text from public.usuarios t union all
  select 'v' || t::text from public.vagas t union all select 'p' || t::text from public.perfis t) z`);
const contar = () => sql(`select (select count(*) from public.m360_chamados) || '/' || (select count(*) from public.m360_ocorrencias) || '/' ||
  (select count(*) from public.m360_ideias) || '/' || (select count(*) from public.m360_anexos) || '/' || (select count(*) from public.m360_perfis where id_legado is not null)`);
let antes;

before(async () => {
  await subirApp();
  await limpar();
  await rodar('reverter', { local: true, forcar: true }); // contas de execuções anteriores
  // Casos extras (fictícios): ocorrência com bloco inválido e ideia sem texto ficam de fora, com motivo.
  sql(`insert into public.ocorrencias (id, bloco, apto, data_ocorr, data_reg, categoria, acao, descricao, status, juridico, criado_em)
       values (1751599999001, 'Bloco 9', '901', '2026-11-01T10:00', '2026-11-01T13:00', 'Conduta', 'Aviso WhatsApp', 'Bloco inexistente (teste)', 'Aberta', false, '2026-11-01 10:00-03')
       on conflict (id) do nothing;
       insert into public.ideias (id, texto, categoria, criado_em) values (1751699999001, '   ', 'Eventos', '2026-11-02 10:00-03') on conflict (id) do nothing;`);
  antes = impressaoAntigas();
});
after(async () => {
  await fecharNavegador();
  await rodar('reverter', { local: true, forcar: true });
  sql(`delete from public.ocorrencias where id = 1751599999001; delete from public.ideias where id = 1751699999001;`);
});

test('simular: relata tudo e não grava nada; a senha antiga não é lida', async () => {
  const c0 = contar();
  const rel = await rodar('simular', { local: true, emailSindico: EMAIL_SINDICO });
  assert.equal(rel.erro, undefined);
  assert.equal(contar(), c0, 'nada gravado');
  const md = readFileSync(`${rel.pasta}/relatorio.md`, 'utf8');
  assert.doesNotMatch(md + readFileSync(`${rel.pasta}/relatorio.json`, 'utf8'), /senha-ficticia/, 'senha antiga nunca aparece');
  assert.match(md, /\| chamados \| 6 \| 6 \| 0 \| 0 \| 0 \|/);
  assert.match(md, /\| ocorrencias \| 5 \| 4 \| 0 \| 1 \| 0 \|/);
  assert.match(md, /“Status Estranho” \| aberto \| 1 \| \*\*não — confira\*\*/);
  assert.match(md, /“Concluído” \| concluido \| 1 \| sim/);
  assert.match(md, /ocorrencias #1751599999001: não migrado — bloco "Bloco 9" inválido/);
  assert.match(md, /ideias #1751699999001: não migrado — ideia sem texto/);
  assert.match(md, /Recuperadas .*\*\*2\*\*.*Irrecuperáveis .*\*\*2\*\*/);
  assert.equal(rel.impressoes.chamados.antes, rel.impressoes.chamados.depois);
});

test('executar: contas, chamados, ocorrências e ideias migrados com origem preservada; conferência sem divergências', async () => {
  const rel = await rodar('executar', { local: true, emailSindico: EMAIL_SINDICO });
  assert.equal(rel.erro, undefined, rel.erro);
  assert.deepEqual(Object.values(rel.tabelas).map((t) => t.falhas.length), [0, 0, 0, 0]);
  assert.equal(rel.conferencia.divergencias.length, 0, JSON.stringify(rel.conferencia.divergencias));
  assert.equal(rel.conferencia.faltando.length, 0);
  assert.equal(rel.conferencia.iguais, 6 + 4 + 3);
  assert.equal(impressaoAntigas(), antes, 'tabelas antigas e do Vagas intocadas');
  assert.equal(rel.senha_sindico, null, 'síndico ligado à conta existente: nenhuma senha nova');

  // Contas
  const perfis = sql(`select login || ':' || papel || ':' || ativo || ':' || deve_trocar_senha from public.m360_perfis where id_legado is not null order by id_legado`).split('\n');
  assert.deepEqual(perfis, ['sindico.teste:sindico:true:false', 'zeladora:zeladora:true:true', 'portaria:portaria:true:true', 'porteiro2:portaria:false:true']);
  // Chamados
  const ch = sql(`select id_legado || '|' || status || '|' || coalesce(status_legado,'') || '|' || autor_desconhecido || '|' || coalesce(bloco::text,'') || '|' || coalesce(apto,'')
                  from public.m360_chamados order by id_legado`).split('\n');
  assert.deepEqual(ch, [
    '1751400000001|em_execucao|Em Execucao|true||', '1751400000002|concluido|Concluido|true||', '1751400000003|aguardando_fornecedor|Aguardando Fornecedor|true|3|304',
    '1751400000004|aberto|Aberto|true||', '1751400000005|concluido|Concluído|true||', '1751400000006|aberto|Status Estranho|true||']);
  const zeladora = sql(`select user_id from public.m360_perfis where login = 'zeladora'`);
  assert.equal(sql(`select count(*) from public.m360_chamados where atribuido_a = '${zeladora}'`), '3', '"Zeladora" do app antigo → conta migrada da zeladora');
  assert.equal(sql(`select criado_em from public.m360_chamados where id_legado = 1751400000001`), '2026-07-01 12:10:00+00');
  // Ocorrências: multa em centavos, datas (registro em UTC convertido; fato digitado em hora local)
  assert.equal(sql(`select multa_centavos || '|' || data_fato || '|' || data_registro || '|' || enviado_juridico from public.m360_ocorrencias where id_legado = 1751500000002`),
    '15050|2026-08-21 01:10:00+00|2026-08-21 01:15:00+00|true');
  // Ideias
  assert.equal(sql(`select string_agg(categoria || ':' || arquivada, ',' order by id_legado) from public.m360_ideias`), 'melhorias:false,automacoes:true,outros:false');
  // Fotos: inteiras guardadas e iguais ao original; incompletas marcadas como irrecuperáveis
  const [caminho, tamanho] = sql(`select a.caminho, a.tamanho from public.m360_arquivos a where a.origem_legado = 'chamados.foto#1751400000002'`).split('|');
  assert.equal(caminho, 'legado/chamados/1751400000002.png');
  assert.equal(sql(`select metadata->>'size' from storage.objects where bucket_id = 'm360-operacional' and name = '${caminho}'`), tamanho);
  assert.equal(sql(`select count(*) from public.m360_anexos where legado_irrecuperavel`), '2');
  assert.equal(sql(`select count(*) from public.m360_arquivos where origem_legado like 'ocorrencias.foto#%' and bucket = 'm360-juridico'`), '1');
});

test('executar de novo não duplica nada', async () => {
  const c = contar();
  const rel = await rodar('executar', { local: true, emailSindico: EMAIL_SINDICO });
  assert.equal(rel.erro, undefined, rel.erro);
  assert.equal(contar(), c);
  assert.deepEqual(Object.values(rel.tabelas).map((t) => t.migrados_agora), [0, 0, 0, 0]);
  assert.deepEqual(Object.values(rel.tabelas).map((t) => t.ja_migrados), [4, 6, 4, 3]);
  const conf = await rodar('conferir', { local: true });
  assert.equal(conf.conferencia.iguais, 13);
});

test('na tela: chamado migrado mostra autor desconhecido, situação antiga e foto irrecuperável com "Reanexar"', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  const id = sql(`select id from public.m360_chamados where id_legado = 1751400000003`);
  await ir(pg, `#/chamado/${id}`);
  const tela = await pg.textContent('#tela');
  assert.match(tela, /autor desconhecido \(sistema anterior\)/);
  assert.match(tela, /situação antiga: Aguardando Fornecedor/);
  const perdida = pg.locator('[data-teste="foto-perdida"]');
  await perdida.waitFor();
  assert.match(await perdida.textContent(), /Foto antiga não recuperável/);
  assert.equal(await perdida.locator('text=Reanexar').count(), 1);
  // Foto recuperada abre por link temporário
  const idFoto = sql(`select id from public.m360_chamados where id_legado = 1751400000002`);
  await ir(pg, `#/chamado/${idFoto}`);
  await pg.waitForSelector('#tela img[src*="/storage/v1/object/sign/m360-operacional/legado/chamados/"]');
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('reverter: recusa com registro novo dependente; pede --forcar se houve alteração; remove só o que a migração criou', async () => {
  const s = await entrar('sindico');
  const chamado = sql(`select id from public.m360_chamados where id_legado = 1751400000001`);
  // Um documento novo ligado a um chamado migrado bloqueia a reversão
  const doc = ok(await s.from('m360_documentos').insert({ tipo: 'indefinido', chamado_id: chamado }).select('id').single());
  let r = await rodar('reverter', { local: true, forcar: true });
  assert.equal(r.reversao.executada, false);
  assert.match(r.reversao.bloqueios.join(), /documentos ligados a chamados migrados: 1/);
  ok(await s.from('m360_documentos').update({ chamado_id: null }).eq('id', doc.id));
  // Alteração depois da migração: sem --forcar não reverte
  ok(await s.from('m360_chamados').update({ status: 'concluido' }).eq('id', chamado));
  r = await rodar('reverter', { local: true });
  assert.equal(r.reversao.executada, false);
  assert.match(r.reversao.motivo, /--forcar/);
  // Simulação da reversão não apaga
  r = await rodar('reverter', { local: true, simular: true, forcar: true });
  assert.equal(r.reversao.executada, false);
  assert.notEqual(sql('select count(*) from public.m360_chamados where id_legado is not null'), '0');

  r = await rodar('reverter', { local: true, forcar: true });
  assert.equal(r.reversao.executada, true, r.reversao.motivo);
  assert.equal(contar(), `0/0/0/0/0`);
  assert.equal(sql(`select count(*) from public.m360_documentos`), '1', 'documento novo preservado');
  assert.equal(sql(`select count(*) from public.m360_arquivos where origem_legado is not null`), '0');
  assert.equal(sql(`select count(*) from storage.objects where name like 'legado/%'`), '0');
  assert.equal(sql(`select count(*) from auth.users where raw_user_meta_data->>'origem' = 'migracao-legado'`), '0', 'contas criadas pela migração removidas');
  assert.equal(sql(`select count(*) from public.m360_perfis where login = 'sindico.teste' and ativo`), '1', 'conta existente do síndico mantida');
  assert.equal(impressaoAntigas(), antes, 'tabelas antigas e do Vagas intocadas');
});
