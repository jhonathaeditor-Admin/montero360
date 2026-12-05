// Endereço e chaves do Supabase LOCAL (as chaves de demonstração públicas do `supabase start`).
// Para outro Supabase LOCAL (outra porta), defina SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY e SUPABASE_DB_URL.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

let cache = null;
const local = (u) => { try { return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(u).hostname); } catch { return false; } };

// Projetos Supabase usados pelos apps PUBLICADOS (lidos do index.html e do vagas-montero.html): nunca são alvo
// dos scripts de desenvolvimento, que apagam dados.
export function projetosPublicados() {
  const refs = new Set();
  for (const f of ['index.html', 'vagas-montero.html']) {
    let txt = '';
    try { txt = readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'); } catch { continue; }
    for (const m of txt.matchAll(/https:\/\/([a-z0-9]{20})\.supabase\.co/g)) refs.add(m[1]);
  }
  return refs;
}

// Projeto Supabase SEPARADO, só de teste (dados fictícios): M360_PROJETO_TESTE=<ref>, com as chaves do projeto em
// M360_TESTE_ANON / M360_TESTE_SERVICE e as senhas das contas de teste em M360_TESTE_SENHAS (JSON). Recusa o projeto
// dos apps publicados. O SQL vai pela API de gerenciamento (o token fica no proxy do ambiente, nunca aqui).
function projetoTeste() {
  const ref = process.env.M360_PROJETO_TESTE;
  if (!/^[a-z0-9]{20}$/.test(ref)) throw new Error('M360_PROJETO_TESTE deve ser o identificador (ref) do projeto de teste.');
  if (projetosPublicados().has(ref)) throw new Error('Esse é o projeto do app publicado: os scripts de teste nunca rodam nele.');
  if (!process.env.M360_TESTE_ANON || !process.env.M360_TESTE_SERVICE) throw new Error('Faltam M360_TESTE_ANON e M360_TESTE_SERVICE.');
  if (!process.env.M360_TESTE_SENHAS) throw new Error('Faltam as senhas das contas de teste (M360_TESTE_SENHAS): as do repositório são públicas.');
  for (const [chave, senha] of Object.entries(JSON.parse(process.env.M360_TESTE_SENHAS))) {
    if (CONTAS_TESTE[chave]) CONTAS_TESTE[chave].senha = senha;
  }
  return { url: `https://${ref}.supabase.co`, anon: process.env.M360_TESTE_ANON, service: process.env.M360_TESTE_SERVICE, db: null, ref };
}

export function ambiente() {
  if (cache) return cache;
  if (process.env.M360_PROJETO_TESTE) return (cache = projetoTeste());
  if (process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY) {
    // Mesmo com variáveis definidas (por exemplo, no terminal usado para a migração em produção), os scripts de
    // desenvolvimento e os testes — que APAGAM dados — só aceitam um Supabase local.
    if (!local(process.env.SUPABASE_URL) || (process.env.SUPABASE_DB_URL && !local(process.env.SUPABASE_DB_URL))) {
      throw new Error('Scripts de desenvolvimento e testes só rodam contra o Supabase local (SUPABASE_URL aponta para outro endereço).');
    }
    cache = { url: process.env.SUPABASE_URL, anon: process.env.SUPABASE_ANON_KEY,
              service: process.env.SUPABASE_SERVICE_ROLE_KEY, db: process.env.SUPABASE_DB_URL };
    return cache;
  }
  const cli = process.env.SUPABASE_CLI || 'supabase';
  const saida = execFileSync(cli, ['status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const j = JSON.parse(saida.slice(saida.indexOf('{')));
  if (!local(j.API_URL)) throw new Error('Scripts de desenvolvimento só rodam contra o Supabase local.');
  cache = { url: j.API_URL, anon: j.ANON_KEY, service: j.SERVICE_ROLE_KEY, db: j.DB_URL };
  return cache;
}

// Contas FICTÍCIAS de teste (somente no banco local). O e-mail segue a convenção do app:
// usuário `x` entra como `x@contas.montero360.invalid`, então o login digitado é só o usuário.
export const CONTAS_TESTE = {
  sindico:   { email: 'sindico.teste@contas.montero360.invalid',   senha: 'Teste-Sindico-2026!',   papel: 'sindico',  nome: 'Síndico (teste)',   login: 'sindico.teste' },
  zeladora:  { email: 'zeladora.teste@contas.montero360.invalid',  senha: 'Teste-Zeladora-2026!',  papel: 'zeladora', nome: 'Zeladora (teste)',  login: 'zeladora.teste' },
  portaria:  { email: 'portaria.teste@contas.montero360.invalid',  senha: 'Teste-Portaria-2026!',  papel: 'portaria', nome: 'Portaria (teste)',  login: 'portaria.teste' },
  portaria2: { email: 'portaria2.teste@contas.montero360.invalid', senha: 'Teste-Portaria2-2026!', papel: 'portaria', nome: 'Portaria noturna (teste)', login: 'portaria2.teste' },
};
