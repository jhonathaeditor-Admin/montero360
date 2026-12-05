// Endereço e chaves do Supabase LOCAL (as chaves de demonstração públicas do `supabase start`).
// Para outro Supabase LOCAL (outra porta), defina SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY e SUPABASE_DB_URL.
import { execFileSync } from 'node:child_process';

let cache = null;
const local = (u) => { try { return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(u).hostname); } catch { return false; } };
export function ambiente() {
  if (cache) return cache;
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
