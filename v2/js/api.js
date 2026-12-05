// Acesso ao Supabase: cliente, RPCs com mensagens claras, Edge Functions e Storage com progresso.
import { createClient } from '../../vendor/supabase.js';
import * as CONFIG from '../config.js';

const { SUPABASE_URL, SUPABASE_ANON_KEY } = CONFIG;
// 'teste' num projeto Supabase separado, só com dados fictícios: o app mostra o selo "Teste" ao lado do nome.
export const AMBIENTE = CONFIG.AMBIENTE === 'teste' ? 'teste' : 'producao';

export const configurado = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
export const DOMINIO_LOGIN = 'contas.montero360.invalid';

export const sb = configurado
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'm360.sessao' } })
  : null;

// Converte erros do banco, da rede e do Auth em frases para a pessoa.
export function mensagemErro(e) {
  if (!e) return 'Erro desconhecido.';
  const m = String(e.message || e.error_description || e.msg || e);
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) return 'Sem conexão com o servidor. Confira a internet e tente de novo.';
  if (e.code === '42501' || /row-level security|permission denied|Sem permissão/i.test(m)) return 'Seu perfil não tem permissão para esta ação.';
  if (e.code === '23505') return 'Este registro já existe.';
  if (/JWT expired|invalid JWT/i.test(m)) return 'Sua sessão expirou. Entre novamente.';
  return m.replace(/^Error:\s*/, '');
}

export class ErroApp extends Error {}

// Lança ErroApp com a mensagem amigável quando o Supabase devolve erro.
export function dados(r) {
  if (r.error) throw new ErroApp(mensagemErro(r.error));
  return r.data;
}

export async function rpc(nome, args = {}) {
  return dados(await sb.rpc(nome, args));
}

export async function token() {
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

// Chama uma Edge Function; devolve { status, json }.
export async function funcao(nome, corpo) {
  const t = await token();
  let r;
  try {
    r = await fetch(`${SUPABASE_URL}/functions/v1/${nome}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t}`, apikey: SUPABASE_ANON_KEY, 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
    });
  } catch {
    throw new ErroApp('Sem conexão com o servidor. Confira a internet e tente de novo.');
  }
  const json = await r.json().catch(() => null);
  if (r.status === 404 && !json?.erro) throw new ErroApp('Função do servidor não encontrada (ainda não publicada).');
  return { status: r.status, json: json ?? {} };
}

// Envio ao Storage privado com progresso (XHR permite acompanhar o upload).
export async function enviarAoStorage(bucket, caminho, arquivo, aoProgredir) {
  const t = await token();
  const url = `${SUPABASE_URL}/storage/v1/object/${bucket}/${caminho.split('/').map(encodeURIComponent).join('/')}`;
  await new Promise((ok, falha) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('Authorization', `Bearer ${t}`);
    xhr.setRequestHeader('apikey', SUPABASE_ANON_KEY);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.setRequestHeader('Content-Type', arquivo.type || 'application/octet-stream');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && aoProgredir) aoProgredir(e.loaded / e.total); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return ok();
      let msg = 'O servidor recusou o arquivo.';
      try { const j = JSON.parse(xhr.responseText); if (/size|large/i.test(j.message || j.error)) msg = 'Arquivo grande demais.'; else if (/mime|type/i.test(j.message || j.error)) msg = 'Tipo de arquivo não aceito.'; } catch { /* sem detalhes */ }
      falha(new ErroApp(msg));
    };
    xhr.onerror = () => falha(new ErroApp('A conexão caiu durante o envio. Tente de novo.'));
    xhr.send(arquivo);
  });
}

// Link temporário (assinado) para ver um original; nunca há link público.
const cacheLinks = new Map();
export async function linkTemporario(bucket, caminho, segundos = 3600) {
  const chave = `${bucket}/${caminho}`;
  const c = cacheLinks.get(chave);
  if (c && c.expira > Date.now() + 60_000) return c.url;
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(caminho, segundos);
  if (error) throw new ErroApp('Não foi possível abrir o arquivo.');
  cacheLinks.set(chave, { url: data.signedUrl, expira: Date.now() + segundos * 1000 });
  return data.signedUrl;
}

export async function baixar(bucket, caminho) {
  const { data, error } = await sb.storage.from(bucket).download(caminho);
  if (error) throw new ErroApp('Não foi possível baixar o arquivo.');
  return data;
}
