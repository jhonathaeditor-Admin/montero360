// Montero360 · chamada à API do Claude (somente no servidor; a chave nunca vai ao navegador).
import Anthropic from '../_vendor/anthropic.js';

// Modelo padrão; pode ser trocado sem novo deploy definindo M360_MODELO_IA nos segredos das funções.
export const MODELO_PADRAO = 'claude-opus-5-5';

export function iaConfigurada(): boolean {
  return Boolean(Deno.env.get('ANTHROPIC_API_KEY'));
}

export const MOTIVO_SEM_CHAVE =
  'Leitura automática indisponível: a chave da IA não está configurada no servidor. Preencha os campos manualmente.';

export type RespostaIa =
  | { ok: true; texto: string; modelo: string; uso: unknown; fallback: boolean }
  | { ok: false; motivo: string; detalhe?: string; modelo?: string };

type Pedido = {
  // deno-lint-ignore no-explicit-any
  system: string; content: any[]; esquema?: Record<string, unknown>;
  esforco: 'low' | 'medium' | 'high'; maxTokens: number;
};

// Uma chamada, com recusa e erros tratados explicitamente. A SDK já repete erros transitórios.
export async function chamarIa(p: Pedido): Promise<RespostaIa> {
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return { ok: false, motivo: MOTIVO_SEM_CHAVE, detalhe: 'sem_chave' };
  const modelo = Deno.env.get('M360_MODELO_IA') || MODELO_PADRAO;
  const cliente = new Anthropic({ apiKey, maxRetries: 2, timeout: 120_000 });
  try {
    // Streaming evita tempo-limite de requisição com PDFs grandes; finalMessage junta a resposta.
    // `fallbacks: 'default'`: se o modelo recusar por política, a própria API tenta um modelo alternativo.
    const stream = cliente.beta.messages.stream({
      model: modelo,
      max_tokens: p.maxTokens,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: {
        effort: p.esforco,
        ...(p.esquema ? { format: { type: 'json_schema', schema: p.esquema } } : {}),
      },
      system: p.system,
      messages: [{ role: 'user', content: p.content }],
    });
    const msg = await stream.finalMessage();
    // deno-lint-ignore no-explicit-any
    const fallback = (msg.usage?.iterations ?? []).some((it: any) => it?.type === 'fallback_message');
    if (msg.stop_reason === 'refusal') {
      return { ok: false, motivo: 'A IA não leu este documento (recusa de segurança). Preencha os campos manualmente.',
               detalhe: `refusal:${msg.stop_details?.category ?? 'sem_categoria'}`, modelo: msg.model };
    }
    if (msg.stop_reason === 'max_tokens') {
      return { ok: false, motivo: 'A resposta da IA ficou incompleta. Tente ler de novo ou preencha manualmente.',
               detalhe: 'max_tokens', modelo: msg.model };
    }
    // deno-lint-ignore no-explicit-any
    const texto = msg.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').trim();
    if (!texto) return { ok: false, motivo: 'A IA não devolveu resposta. Tente de novo ou preencha manualmente.', detalhe: 'vazio', modelo: msg.model };
    return { ok: true, texto, modelo: msg.model, uso: msg.usage ?? null, fallback };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      return { ok: false, motivo: 'A chave da IA configurada no servidor foi recusada. Preencha manualmente e avise o responsável técnico.', detalhe: `http_${e.status}` };
    }
    if (e instanceof Anthropic.RateLimitError) {
      return { ok: false, motivo: 'A IA está ocupada no momento. Tente ler de novo em alguns minutos ou preencha manualmente.', detalhe: 'http_429' };
    }
    if (e instanceof Anthropic.BadRequestError) {
      return { ok: false, motivo: 'A IA não aceitou este arquivo. Preencha os campos manualmente.', detalhe: `http_400: ${String(e.message).slice(0, 300)}` };
    }
    if (e instanceof Anthropic.APIConnectionError) {
      return { ok: false, motivo: 'Sem conexão com a IA agora. Tente ler de novo ou preencha manualmente.', detalhe: 'conexao' };
    }
    if (e instanceof Anthropic.APIError) {
      return { ok: false, motivo: 'A IA respondeu com erro. Tente ler de novo ou preencha manualmente.', detalhe: `http_${e.status}` };
    }
    throw e;
  }
}
