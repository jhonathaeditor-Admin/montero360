// Apoio aos testes: clientes por perfil, SQL direto no banco LOCAL e limpeza de dados de teste.
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { ambiente, CONTAS_TESTE } from '../scripts/dev/ambiente.mjs';
import { criarContasTeste } from '../scripts/dev/contas-teste.mjs';

export { CONTAS_TESTE };

export async function entrar(chave) {
  const { url, anon } = ambiente();
  const c = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error, data } = await c.auth.signInWithPassword({ email: CONTAS_TESTE[chave].email, password: CONTAS_TESTE[chave].senha });
  if (error) throw error;
  c.uid = data.user.id;
  return c;
}

export function anonimo() {
  const { url, anon } = ambiente();
  return createClient(url, anon, { auth: { persistSession: false } });
}

export function sql(consulta) {
  const { db, ref } = ambiente();
  if (ref) return sqlPelaApi(ref, consulta);
  return execFileSync('psql', [db, '-v', 'ON_ERROR_STOP=1', '-At', '-c', consulta], { encoding: 'utf8' }).trim();
}

// Projeto de teste remoto: SQL pela API de gerenciamento do Supabase (HTTPS). O cabeçalho leva um token FICTÍCIO;
// o proxy do ambiente o troca pelo token real, que nunca passa por aqui. Saída no mesmo formato do `psql -At`.
export const TOKEN_FICTICIO = 'sbp_' + '0'.repeat(40);
export function sqlPelaApi(ref, consulta) {
  const r = execFileSync('curl', ['-sS', '--max-time', '120', '-w', '\n%{http_code}', '-X', 'POST',
    `https://api.supabase.com/v1/projects/${ref}/database/query`, '-H', `Authorization: Bearer ${TOKEN_FICTICIO}`,
    '-H', 'content-type: application/json', '--data-binary', '@-'], { input: JSON.stringify({ query: consulta }), encoding: 'utf8' });
  const corte = r.lastIndexOf('\n');
  const corpo = r.slice(0, corte), status = Number(r.slice(corte + 1));
  if (status < 200 || status >= 300) throw new Error(`SQL recusado (${status}): ${corpo.slice(0, 400)}`);
  const linhas = corpo.trim() ? JSON.parse(corpo) : [];
  const v = (x) => (x === null ? '' : x === true ? 't' : x === false ? 'f' : typeof x === 'object' ? JSON.stringify(x) : String(x));
  return (Array.isArray(linhas) ? linhas : []).map((l) => Object.values(l).map(v).join('|')).join('\n').trim();
}

// Zera os dados do Montero360 (não toca nas tabelas antigas nem nas do Vagas).
export async function limpar() {
  sql(`truncate public.m360_pendencias, public.m360_fechamentos, public.m360_revisoes, public.m360_vinculos,
       public.m360_pagamentos, public.m360_periodos, public.m360_extracoes, public.m360_contratos, public.m360_documentos,
       public.m360_obras, public.m360_fornecedores, public.m360_ideias, public.m360_notificacoes, public.m360_ocorrencias,
       public.m360_execucoes_preventivas, public.m360_planos_preventivos, public.m360_anexos, public.m360_arquivos,
       public.m360_chamados, public.m360_equipamentos, public.m360_historico restart identity cascade;`);
  const { url, service } = ambiente();
  const admin = createClient(url, service, { auth: { persistSession: false } });
  for (const b of ['m360-operacional', 'm360-documentos', 'm360-juridico', 'm360-entregas']) {
    const nomes = sql(`select name from storage.objects where bucket_id='${b}'`).split('\n').filter(Boolean);
    for (let i = 0; i < nomes.length; i += 100) {
      const r = await admin.storage.from(b).remove(nomes.slice(i, i + 100));
      if (r.error) throw r.error;
    }
  }
  return criarContasTeste();
}

export function sha256(buf) { return createHash('sha256').update(buf).digest('hex'); }
export { randomUUID };

export function ok(r, msg = '') {
  if (r.error) throw new Error(`${msg} ${r.error.message}`);
  return r.data;
}

// Cria documento "enviado" (sem arquivo) e confirma os campos como o síndico faria na tela de conferência.
export async function documento(c, campos) {
  const d = ok(await c.from('m360_documentos').insert({ tipo: 'indefinido' }).select().single(), 'criar documento');
  const r = ok(await c.rpc('m360_confirmar_documento', { p_documento: d.id, p_campos: campos }), 'confirmar documento');
  return { id: d.id, ...r };
}

// CNPJs/CPFs fictícios com dígitos verificadores válidos.
function dv(base, pesos) { const s = base.split('').reduce((a, n, i) => a + Number(n) * pesos[i], 0); const r = s % 11; return r < 2 ? 0 : 11 - r; }
export function cnpj(raiz) {
  const b = String(raiz).padStart(8, '0') + '0001';
  const d1 = dv(b, [5,4,3,2,9,8,7,6,5,4,3,2]); const d2 = dv(b + d1, [6,5,4,3,2,9,8,7,6,5,4,3,2]);
  return b + d1 + d2;
}
