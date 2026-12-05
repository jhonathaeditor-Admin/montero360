// Projeto Supabase SEPARADO para testar a versão nova no celular, só com dados FICTÍCIOS.
// Usa a API de gerenciamento do Supabase com o token pessoal guardado nos segredos de rede do ambiente: o proxy
// coloca o token nas chamadas; ele nunca aparece aqui, em arquivo ou em log. Nunca toca no projeto dos apps
// publicados (index.html e vagas-montero.html): recusa esse projeto em todas as etapas.
//
//   npm run projeto-teste -- verificar   organizações, plano e projetos (só lê)
//   npm run projeto-teste -- criar       cria "montero360-teste" em São Paulo; só em organização de plano gratuito
//   npm run projeto-teste -- banco       aplica as 6 migrações, na ordem (as já aplicadas são puladas)
//   npm run projeto-teste -- auth        cadastro aberto desligado; endereço do app para os links de login
//   npm run projeto-teste -- funcoes     publica as 3 Edge Functions (sem chave de IA: preenchimento manual)
//   npm run projeto-teste -- dados       contas e mês fictício; cada conta troca a senha no primeiro acesso
//   npm run projeto-teste -- config      escreve v2/config.js com o endereço e a chave PUBLICÁVEL do projeto de teste
//   npm run projeto-teste -- conferir    confere o que foi montado
//
// Estado (identificador do projeto, senhas temporárias) em saida/projeto-teste/estado.json, permissão 0600, fora do Git.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { projetosPublicados } from '../dev/ambiente.mjs';
import { sqlPelaApi, TOKEN_FICTICIO } from '../../tests/apoio.mjs';

const RAIZ = new URL('../../', import.meta.url).pathname;
const PASTA = RAIZ + 'saida/projeto-teste/';
const ARQ_ESTADO = PASTA + 'estado.json';
const NOME = 'montero360-teste';
const REGIAO = 'sa-east-1';
const APP = 'https://jhonathaeditor-admin.github.io/montero360/v2/';
const CONTAS = ['sindico', 'zeladora', 'portaria', 'portaria2'];

const lerEstado = () => (existsSync(ARQ_ESTADO) ? JSON.parse(readFileSync(ARQ_ESTADO, 'utf8')) : {});
function gravarEstado(e) {
  mkdirSync(PASTA, { recursive: true, mode: 0o700 });
  writeFileSync(ARQ_ESTADO, JSON.stringify(e, null, 2), { mode: 0o600 });
  chmodSync(ARQ_ESTADO, 0o600);
}
const senhaNova = () => randomBytes(12).toString('base64url') + '-Mt7';

// Chamada à API de gerenciamento. `segredo`: a resposta tem chaves; nunca é mostrada, nem em erro.
function api(metodo, caminho, corpo, { segredo = false } = {}) {
  const args = ['-sS', '--max-time', '120', '-w', '\n%{http_code}', '-X', metodo, `https://api.supabase.com${caminho}`,
    '-H', `Authorization: Bearer ${TOKEN_FICTICIO}`, '-H', 'content-type: application/json'];
  if (corpo !== undefined) args.push('--data-binary', '@-');
  const r = execFileSync('curl', args, { input: corpo === undefined ? '' : JSON.stringify(corpo), encoding: 'utf8' });
  const corte = r.lastIndexOf('\n');
  const texto = r.slice(0, corte), status = Number(r.slice(corte + 1));
  if (status === 401) throw new Error('O Supabase recusou o token (401). Confira o segredo de rede de api.supabase.com no ambiente.');
  if (status < 200 || status >= 300) throw new Error(`${metodo} ${caminho.split('?')[0]} → ${status}${segredo ? '' : ': ' + texto.slice(0, 400)}`);
  return texto.trim() ? JSON.parse(texto) : null;
}

function refDoTeste() {
  const { ref } = lerEstado();
  if (!ref) throw new Error('Projeto de teste ainda não criado: rode a etapa "criar".');
  if (projetosPublicados().has(ref)) throw new Error('Recusado: esse é o projeto do app publicado.');
  return ref;
}

function chaves(ref) {
  const lista = api('GET', `/v1/projects/${ref}/api-keys?reveal=true`, undefined, { segredo: true });
  const de = (f) => lista.find(f)?.api_key;
  const anon = de((k) => k.type === 'publishable') ?? de((k) => k.name === 'anon');
  const servico = de((k) => k.name === 'service_role') ?? de((k) => k.type === 'secret');
  if (!anon || !servico) throw new Error('Não encontrei as chaves do projeto de teste.');
  return { anon, servico };
}

// ---------------------------------------------------------------------------------------------------------------
function verificar() {
  const publicados = projetosPublicados();
  for (const o of api('GET', '/v1/organizations')) {
    const det = api('GET', `/v1/organizations/${o.id}`);
    console.log(`Organização "${o.name}" · plano ${det.plan ?? 'desconhecido'}`);
  }
  for (const p of api('GET', '/v1/projects')) {
    const marca = publicados.has(p.id ?? p.ref) ? ' (app publicado — não será tocado)' : '';
    console.log(`Projeto "${p.name}" · ${p.region} · ${p.status}${marca}`);
  }
}

function esperar(ms) { execFileSync('sleep', [String(ms / 1000)]); }

function criar() {
  const estado = lerEstado();
  const projetos = api('GET', '/v1/projects');
  let p = projetos.find((x) => (x.id ?? x.ref) === estado.ref) ?? projetos.find((x) => x.name === NOME);
  if (!p) {
    const orgs = api('GET', '/v1/organizations');
    const org = process.env.M360_ORG ? orgs.find((o) => o.id === process.env.M360_ORG || o.name === process.env.M360_ORG)
      : orgs.length === 1 ? orgs[0] : null;
    if (!org) throw new Error(`Escolha a organização com M360_ORG (há ${orgs.length}: ${orgs.map((o) => o.name).join(', ')}).`);
    const plano = api('GET', `/v1/organizations/${org.id}`).plan;
    if (plano !== 'free' && !process.argv.includes('--aceito-custo')) {
      throw new Error(`A organização "${org.name}" está no plano "${plano}": um projeto novo nela tem custo. Nada foi criado.`);
    }
    p = api('POST', '/v1/projects', { name: NOME, organization_id: org.id, region: REGIAO, db_pass: randomBytes(24).toString('base64url') });
    console.log(`Projeto "${NOME}" criado em ${REGIAO} (organização "${org.name}", plano ${plano}).`);
  } else {
    console.log(`Projeto "${NOME}" já existe; reaproveitado.`);
  }
  const ref = p.id ?? p.ref;
  if (projetosPublicados().has(ref)) throw new Error('Recusado: esse é o projeto do app publicado.');
  gravarEstado({ ...estado, ref });
  for (let i = 0; i < 90; i++) {
    const s = api('GET', `/v1/projects/${ref}`).status;
    if (s === 'ACTIVE_HEALTHY') { console.log(`Pronto: https://${ref}.supabase.co`); return; }
    if (i % 6 === 0) console.log(`… aguardando o projeto (${s})`);
    esperar(10000);
  }
  throw new Error('O projeto não ficou pronto em 15 minutos; rode "criar" de novo para continuar esperando.');
}

function banco() {
  const ref = refDoTeste();
  sqlPelaApi(ref, `create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);`);
  const feitas = new Set(sqlPelaApi(ref, 'select version from supabase_migrations.schema_migrations').split('\n').filter(Boolean));
  const dir = RAIZ + 'supabase/migrations/';
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    const [versao, ...resto] = f.replace(/\.sql$/, '').split('_');
    if (feitas.has(versao)) { console.log(`= ${f} (já aplicada)`); continue; }
    sqlPelaApi(ref, readFileSync(dir + f, 'utf8'));
    sqlPelaApi(ref, `insert into supabase_migrations.schema_migrations (version, name, statements)
      values ('${versao}', '${resto.join('_')}', '{}')`);
    console.log(`+ ${f}`);
  }
  console.log(`Funções m360: ${sqlPelaApi(ref, "select count(*) from pg_proc where proname like 'm360%'")} (esperado 48)`);
  console.log(`Buckets privados m360: ${sqlPelaApi(ref, "select count(*) from storage.buckets where id like 'm360-%' and not public")} (esperado 4)`);
}

function auth() {
  const ref = refDoTeste();
  api('PATCH', `/v1/projects/${ref}/config/auth`, { disable_signup: true, site_url: APP, uri_allow_list: `${APP}**` });
  console.log('Auth: cadastro aberto desligado; endereço do app registrado.');
}

function funcoes() {
  const ref = refDoTeste();
  const cli = process.env.SUPABASE_CLI || 'supabase';
  execFileSync(cli, ['functions', 'deploy', 'ler-documento', 'melhorar-texto', 'admin-contas', '--project-ref', ref, '--use-api',
    '--no-verify-jwt'], { cwd: RAIZ, stdio: 'inherit', env: { ...process.env, SUPABASE_ACCESS_TOKEN: TOKEN_FICTICIO } });
  // Sem verificação de JWT no portão: cada função confere a sessão e o papel no banco (m360_meu_perfil) antes de agir.
  for (const f of api('GET', `/v1/projects/${ref}/functions`)) console.log(`Função ${f.slug}: ${f.status}`);
}

function dados() {
  const ref = refDoTeste();
  const estado = lerEstado();
  estado.senhas ??= Object.fromEntries(CONTAS.map((c) => [c, senhaNova()]));
  gravarEstado(estado);
  const { anon, servico } = chaves(ref);
  const env = { ...process.env, NODE_USE_ENV_PROXY: '1', M360_PROJETO_TESTE: ref, M360_TESTE_ANON: anon, M360_TESTE_SERVICE: servico,
    M360_TESTE_SENHAS: JSON.stringify(estado.senhas) };
  execFileSync('node', ['scripts/dev/mes-ficticio.mjs'], { cwd: RAIZ, stdio: 'inherit', env });
  execFileSync('node', ['scripts/dev/vitrine-iphone.mjs', '--so-dados'], { cwd: RAIZ, stdio: 'inherit', env });
  // Senha temporária: cada pessoa escolhe a sua no primeiro acesso.
  sqlPelaApi(ref, `update public.m360_perfis set deve_trocar_senha = true
                   where login in (${CONTAS.map((c) => `'${c}.teste'`).join(', ')})`);
  console.log('\nContas de teste (senha temporária; troca obrigatória no primeiro acesso):');
  for (const c of CONTAS) console.log(`  ${c.padEnd(10)} usuário ${c}.teste   senha ${estado.senhas[c]}`);
}

function config() {
  const ref = refDoTeste();
  const { anon } = chaves(ref);
  writeFileSync(RAIZ + 'v2/config.js', `// Montero360 v2 · endereço do Supabase e chave PUBLICÁVEL (anon), que é feita para ficar no navegador.
// VERSÃO DE TESTE: projeto Supabase separado ("${NOME}"), só com dados fictícios. Na publicação de verdade, troque
// pelo endereço e pela chave publicável do projeto do condomínio e deixe AMBIENTE vazio.
// No desenvolvimento local, o servidor (npm run dev) entrega este arquivo com os dados do Supabase local.
export const SUPABASE_URL = 'https://${ref}.supabase.co';
export const SUPABASE_ANON_KEY = '${anon}';
// 'teste' só quando o endereço acima for de um projeto Supabase separado, com dados fictícios.
export const AMBIENTE = 'teste';
`);
  if (!/^(sb_publishable_|eyJ)/.test(anon)) throw new Error('A chave escrita não parece publicável: confira antes de publicar.');
  if (anon.startsWith('eyJ') && JSON.parse(Buffer.from(anon.split('.')[1], 'base64url')).role !== 'anon') {
    throw new Error('A chave escrita não é a anon: NÃO publique.');
  }
  console.log('v2/config.js aponta para o projeto de teste (chave publicável).');
}

async function conferir() {
  const ref = refDoTeste();
  const { anon } = chaves(ref);
  const estado = lerEstado();
  const { createClient } = await import('@supabase/supabase-js');
  console.log(`Projeto: ${api('GET', `/v1/projects/${ref}`).status}`);
  console.log(`Cadastro aberto desligado: ${api('GET', `/v1/projects/${ref}/config/auth`).disable_signup === true ? 'sim' : 'NÃO'}`);
  console.log(`Funções m360: ${sqlPelaApi(ref, "select count(*) from pg_proc where proname like 'm360%'")}`);
  const anonimo = createClient(`https://${ref}.supabase.co`, anon, { auth: { persistSession: false } });
  const lido = await anonimo.from('m360_pagamentos').select('id');
  console.log(`Anônimo lê pagamentos: ${lido.data?.length ? 'SIM — PROBLEMA' : 'não'}`);
  if (estado.senhas?.sindico) {
    const c = createClient(`https://${ref}.supabase.co`, anon, { auth: { persistSession: false } });
    const r = await c.auth.signInWithPassword({ email: 'sindico.teste@contas.montero360.invalid', password: estado.senhas.sindico });
    const perfil = r.error ? null : (await c.rpc('m360_meu_perfil')).data?.[0];
    console.log(`Login do síndico de teste: ${r.error ? 'falhou — ' + r.error.message : `ok (troca de senha pendente: ${perfil?.deve_trocar_senha ? 'sim' : 'não'})`}`);
  }
  console.log(`Dados: ${sqlPelaApi(ref, `select (select count(*) from public.m360_pagamentos) || ' pagamentos, ' ||
    (select count(*) from public.m360_chamados) || ' chamados, ' || (select count(*) from public.m360_obras) || ' obras'`)}`);
}

const ETAPAS = { verificar, criar, banco, auth, funcoes, dados, config, conferir };
const etapa = process.argv[2];
if (!ETAPAS[etapa]) {
  console.log(`Etapas: ${Object.keys(ETAPAS).join(', ')}`);
  process.exit(1);
}
try {
  await ETAPAS[etapa]();
} catch (e) {
  console.error(`Erro: ${e.message}`);
  process.exit(1);
}
