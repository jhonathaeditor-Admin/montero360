// Montero360 · utilidades comuns das Edge Functions (CORS, respostas, clientes e perfil).
import { createClient } from '../_vendor/supabase.js';

// Origens que podem chamar as funções pelo navegador. Em produção, defina M360_ORIGENS
// (lista separada por vírgula) se o endereço publicado mudar.
const ORIGENS_PADRAO = [
  'https://jhonathaeditor-admin.github.io',
  'http://127.0.0.1:8360',
  'http://localhost:8360',
];

function origensPermitidas(): string[] {
  const env = Deno.env.get('M360_ORIGENS');
  return env ? env.split(',').map((s) => s.trim()).filter(Boolean) : ORIGENS_PADRAO;
}

export function cabecalhosCors(req: Request): Record<string, string> {
  const origem = req.headers.get('origin') ?? '';
  const ok = origensPermitidas().includes(origem);
  return {
    ...(ok ? { 'Access-Control-Allow-Origin': origem } : {}),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

export class ErroHttp extends Error {
  status: number;
  codigo: string;
  constructor(status: number, codigo: string, mensagem: string) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
  }
}

export function json(req: Request, status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...cabecalhosCors(req), 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

type Perfil = { user_id: string; papel: 'sindico' | 'zeladora' | 'portaria'; nome: string; login: string | null; ativo: boolean; deve_trocar_senha: boolean };

export type Contexto = {
  // deno-lint-ignore no-explicit-any
  usuario: any; // cliente com o token de quem chamou: RLS vale normalmente
  // deno-lint-ignore no-explicit-any
  admin: any;   // cliente de serviço: só para o que a função controla explicitamente
  perfil: Perfil;
};

// Chave do projeto: a antiga (JWT) quando existe; senão a nova (publicável / secreta), que o Supabase entrega às
// funções como JSON {"default": "..."} nos projetos criados sem as chaves antigas.
function chave(antiga: string, nova: string): string | undefined {
  const v = Deno.env.get(antiga);
  if (v) return v;
  const j = Deno.env.get(nova);
  if (!j) return undefined;
  try {
    const o = JSON.parse(j);
    return typeof o === 'string' ? o : (o.default ?? Object.values(o)[0]) as string | undefined;
  } catch {
    return j;
  }
}

// Identifica quem chamou pelo token do Supabase Auth e confere o papel no banco.
export async function contexto(req: Request, papeis: Perfil['papel'][]): Promise<Contexto> {
  const url = Deno.env.get('SUPABASE_URL');
  const anon = chave('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEYS');
  const servico = chave('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS');
  if (!url || !anon || !servico) throw new ErroHttp(500, 'configuracao', 'Servidor sem configuração do Supabase.');
  const auth = req.headers.get('authorization') ?? '';
  if (!/^Bearer\s+\S+/.test(auth)) throw new ErroHttp(401, 'sem_sessao', 'Entre no Montero360 para continuar.');
  const opcoes = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
  const usuario = createClient(url, anon, { ...opcoes, global: { headers: { Authorization: auth } } });
  const admin = createClient(url, servico, opcoes);
  const { data, error } = await usuario.rpc('m360_meu_perfil');
  const perfil = Array.isArray(data) ? data[0] : null;
  if (error || !perfil) throw new ErroHttp(401, 'sem_sessao', 'Sessão inválida ou expirada. Entre novamente.');
  if (!perfil.ativo) throw new ErroHttp(403, 'conta_inativa', 'Conta desativada.');
  if (perfil.deve_trocar_senha) throw new ErroHttp(403, 'trocar_senha', 'Troque a senha temporária antes de continuar.');
  if (!papeis.includes(perfil.papel)) throw new ErroHttp(403, 'sem_permissao', 'Seu perfil não tem acesso a esta função.');
  return { usuario, admin, perfil };
}

export async function lerCorpo(req: Request): Promise<Record<string, unknown>> {
  try {
    const corpo = await req.json();
    if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) throw new Error();
    return corpo as Record<string, unknown>;
  } catch {
    throw new ErroHttp(400, 'corpo_invalido', 'Requisição inválida.');
  }
}

// Envolve o tratamento: CORS, método, erros conhecidos e erros inesperados (sem vazar detalhes).
export function servir(tratar: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cabecalhosCors(req) });
    if (req.method !== 'POST') return json(req, 405, { erro: 'metodo', mensagem: 'Use POST.' });
    try {
      return await tratar(req);
    } catch (e) {
      if (e instanceof ErroHttp) return json(req, e.status, { erro: e.codigo, mensagem: e.message });
      console.error('erro inesperado', e instanceof Error ? e.message : e);
      return json(req, 500, { erro: 'interno', mensagem: 'Erro inesperado no servidor. Tente novamente.' });
    }
  });
}
