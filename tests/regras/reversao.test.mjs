// Reversão das migrações (supabase/rollback/*.down.sql), testada dentro de uma transação desfeita no fim:
// recusa apagar dados sem confirmação; com confirmação, remove todos os objetos m360 sem tocar nas tabelas do
// app antigo, do Vagas Montero nem nos arquivos do Storage; e as migrações reaplicam limpas em seguida.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { limpar, sql } from '../apoio.mjs';

const DB = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const raiz = resolve(import.meta.dirname, '../..');
const subir = readdirSync(join(raiz, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort().map((f) => join(raiz, 'supabase/migrations', f));
const descer = readdirSync(join(raiz, 'supabase/rollback')).filter((f) => f.endsWith('.down.sql')).sort().reverse().map((f) => join(raiz, 'supabase/rollback', f));

const OBJETOS = `select
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname like 'm360%') || '/' ||
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'm360%') || '/' ||
  (select count(*) from pg_policies where policyname like 'm360%') || '/' ||
  (select count(*) from pg_trigger where tgname like 'm360%') || '/' ||
  (select count(*) from storage.buckets where id like 'm360-%') || '/' ||
  (select count(*) from storage.objects where bucket_id like 'm360-%')`;
const ANTIGAS = `select md5(string_agg(x, '|' order by x)) from (
  select 'c' || t::text x from public.chamados t union all select 'o' || t::text from public.ocorrencias t union all
  select 'i' || t::text from public.ideias t union all select 'u' || t::text from public.usuarios t union all
  select 'v' || t::text from public.vagas t union all select 'p' || t::text from public.perfis t) z`;

// Roda um roteiro psql numa transação única que termina em ROLLBACK (nada fica gravado).
function roteiro(linhas) {
  const dir = mkdtempSync(join(tmpdir(), 'm360-rev-'));
  const arq = join(dir, 'roteiro.sql');
  writeFileSync(arq, ['\\set ON_ERROR_STOP 1', '\\pset tuples_only on', '\\pset format unaligned', 'begin;', ...linhas, 'rollback;', ''].join('\n'));
  return spawnSync('psql', [DB, '-q', '-f', arq], { encoding: 'utf8' });
}
const marca = (rotulo, consulta) => [`\\echo ${rotulo}`, `${consulta};`];
const valor = (saida, rotulo) => { const l = saida.split('\n'); return l[l.indexOf(rotulo) + 1]; };

test('com dados no app novo, a reversão recusa sem confirmação explícita', () => {
  sql(`insert into public.m360_fornecedores (nome) values ('Fornecedor Fictício da Reversão')`);
  try {
    const r = roteiro(descer.map((f) => `\\i ${f}`));
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /Reversão recusada: public\.m360_fornecedores tem 1 registro/);
    assert.equal(sql(`select count(*) from public.m360_fornecedores`), '1', 'nada foi apagado');
  } finally {
    sql(`delete from public.m360_fornecedores where nome = 'Fornecedor Fictício da Reversão'`);
  }
});

test('reverter todas as migrações e reaplicar: só objetos m360 saem; antigas, Vagas e arquivos ficam', async () => {
  await limpar();
  const antes = sql(OBJETOS);
  const [tab, fun, pol, trg, bkt] = antes.split('/').map(Number);
  assert.ok(tab > 30 && fun === 48 && pol > 20 && trg > 20 && bkt === 4, antes);
  const antigas = sql(ANTIGAS);
  const r = roteiro([
    "set local m360.reverter_com_dados = 'sim';",
    ...descer.map((f) => `\\i ${f}`),
    ...marca('DEPOIS_DESCER', OBJETOS),
    ...marca('ANTIGAS', ANTIGAS),
    ...marca('GATILHO_AUTH', `select count(*) from pg_trigger where tgrelid = 'auth.users'::regclass and tgname like 'm360%'`),
    ...marca('HISTORICO_CLI', `select count(*) from supabase_migrations.schema_migrations where version like '20261205%'`),
    ...subir.map((f) => `\\i ${f}`),
    ...marca('DEPOIS_SUBIR', OBJETOS),
  ]);
  assert.equal(r.status, 0, r.stderr);
  const objetosStorage = antes.split('/')[5];
  assert.equal(valor(r.stdout, 'DEPOIS_DESCER'), `0/0/0/0/4/${objetosStorage}`, 'sobram só os buckets e os arquivos');
  assert.equal(valor(r.stdout, 'ANTIGAS'), antigas, 'tabelas do app antigo e do Vagas intocadas');
  assert.equal(valor(r.stdout, 'GATILHO_AUTH'), '0');
  assert.equal(valor(r.stdout, 'HISTORICO_CLI'), '0');
  assert.equal(valor(r.stdout, 'DEPOIS_SUBIR'), antes, 'reaplicar recria exatamente os mesmos objetos');
  // A transação foi desfeita: tudo continua como antes
  assert.equal(sql(OBJETOS), antes);
  assert.equal(sql(`select count(*) from supabase_migrations.schema_migrations where version like '20261205%'`), '6');
  execFileSync('psql', [DB, '-Atc', 'select 1']);
});
