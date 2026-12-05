// Apoio aos testes das Edge Functions: API da IA SIMULADA (nenhuma chamada real é feita),
// servidor local das funções com variáveis de teste e chamadas autenticadas.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ambiente } from '../scripts/dev/ambiente.mjs';
import { ok, sha256 } from './apoio.mjs';

export const PORTA_IA = 54399;

// ---------------------------------------------------------------------------------------
// API simulada: responde em streaming (SSE) como a API de mensagens. O teste define a próxima
// resposta em `iaSimulada.proximas` e confere em `iaSimulada.pedidos` o que a função enviou.
export const iaSimulada = { pedidos: [], proximas: [], atrasoMs: 0 };
let servidorIa = null;

function sse(res, eventos) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'request-id': 'req_simulado' });
  for (const e of eventos) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
  res.end();
}

export async function iniciarIaSimulada() {
  if (servidorIa) return;
  servidorIa = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (d) => (corpo += d));
    req.on('end', async () => {
      const pedido = { caminho: req.url, cabecalhos: req.headers, corpo: corpo ? JSON.parse(corpo) : null };
      iaSimulada.pedidos.push(pedido);
      const r = iaSimulada.proximas.shift() ?? { texto: '{}' };
      if (iaSimulada.atrasoMs) await new Promise((ok) => setTimeout(ok, iaSimulada.atrasoMs));
      if (r.status) {
        res.writeHead(r.status, { 'content-type': 'application/json', 'request-id': 'req_simulado', 'x-should-retry': 'false' });
        res.end(JSON.stringify({ type: 'error', error: { type: r.tipoErro ?? 'api_error', message: 'erro simulado' } }));
        return;
      }
      const texto = r.json !== undefined ? JSON.stringify(r.json) : (r.texto ?? '');
      const modelo = pedido.corpo?.model ?? 'modelo-simulado';
      sse(res, [
        { type: 'message_start', message: { id: 'msg_simulada', type: 'message', role: 'assistant', model: modelo, content: [],
          stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1 } } },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: texto } },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: r.stop_reason ?? 'end_turn', stop_sequence: null,
          ...(r.stop_reason === 'refusal' ? { stop_details: { type: 'refusal', category: null, explanation: null } } : {}) },
          usage: { output_tokens: 50 } },
        { type: 'message_stop' },
      ]);
    });
  });
  await new Promise((ok) => servidorIa.listen(PORTA_IA, '0.0.0.0', ok));
}

export async function pararIaSimulada() {
  if (!servidorIa) return;
  await new Promise((ok) => servidorIa.close(ok));
  servidorIa = null;
}

// ---------------------------------------------------------------------------------------
// Servidor local das funções (supabase functions serve) com as variáveis do cenário.
// Fica rodando entre arquivos de teste; um arquivo de estado evita reiniciar à toa.
const ESTADO = join(tmpdir(), 'm360-funcoes-estado.json');

function vivo(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }

async function respondendo() {
  const { url, anon } = ambiente();
  try {
    const r = await fetch(`${url}/functions/v1/admin-contas`, {
      method: 'POST', headers: { Authorization: `Bearer ${anon}`, apikey: anon, 'content-type': 'application/json' }, body: '{}' });
    const j = await r.json().catch(() => null);
    return Boolean(j && j.erro);
  } catch { return false; }
}

export async function servirFuncoes({ comChave = true } = {}) {
  const cenario = comChave ? 'com-chave' : 'sem-chave';
  let estado = null;
  try { estado = JSON.parse(readFileSync(ESTADO, 'utf8')); } catch { /* sem estado */ }
  if (estado && estado.cenario === cenario && vivo(estado.pid) && await respondendo()) return;
  await pararFuncoes();
  const dir = mkdtempSync(join(tmpdir(), 'm360-funcoes-'));
  const arquivoEnv = join(dir, '.env');
  // Chave FICTÍCIA e endereço da API simulada: nada sai da máquina.
  writeFileSync(arquivoEnv, comChave
    ? `ANTHROPIC_API_KEY=chave-ficticia-de-teste\nANTHROPIC_BASE_URL=http://host.docker.internal:${PORTA_IA}\n`
    : `ANTHROPIC_BASE_URL=http://host.docker.internal:${PORTA_IA}\n`);
  const cli = process.env.SUPABASE_CLI || 'supabase';
  const filho = spawn(cli, ['functions', 'serve', '--env-file', arquivoEnv], { stdio: 'ignore', detached: true });
  filho.unref();
  writeFileSync(ESTADO, JSON.stringify({ pid: filho.pid, cenario }));
  const limite = Date.now() + 120_000;
  while (Date.now() < limite) {
    await new Promise((ok) => setTimeout(ok, 1500));
    if (await respondendo()) return;
  }
  throw new Error('As funções locais não responderam a tempo.');
}

export async function pararFuncoes() {
  let estado = null;
  try { estado = JSON.parse(readFileSync(ESTADO, 'utf8')); } catch { return; }
  if (estado?.pid && vivo(estado.pid)) {
    try { process.kill(-estado.pid, 'SIGTERM'); } catch { try { process.kill(estado.pid, 'SIGTERM'); } catch { /* encerrado */ } }
    for (let i = 0; i < 40 && vivo(estado.pid); i++) await new Promise((ok) => setTimeout(ok, 500));
  }
  rmSync(ESTADO, { force: true });
}

// ---------------------------------------------------------------------------------------
export async function chamarFuncao(cliente, nome, corpo) {
  const { url, anon } = ambiente();
  let token = anon;
  if (cliente) token = (await cliente.auth.getSession()).data.session.access_token;
  const r = await fetch(`${url}/functions/v1/${nome}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, apikey: anon, 'content-type': 'application/json', origin: 'http://127.0.0.1:8360' },
    body: JSON.stringify(corpo),
  });
  const texto = await r.text();
  let json = null;
  try { json = JSON.parse(texto); } catch { /* resposta não JSON */ }
  return { status: r.status, json, texto, cors: r.headers.get('access-control-allow-origin') };
}

// Envia um arquivo como o app faz (Storage privado + registro com sha256) e cria o documento.
export async function enviarDocumento(c, { nome, mime, bytes, setor = null }) {
  const caminho = `${c.uid}/${Date.now()}-${Math.random().toString(36).slice(2)}-${nome}`;
  ok(await c.storage.from('m360-documentos').upload(caminho, bytes, { contentType: mime }), 'upload');
  const arq = ok(await c.from('m360_arquivos').insert({
    bucket: 'm360-documentos', caminho, nome_original: nome, mime, tamanho: bytes.length, sha256: sha256(bytes),
  }).select().single(), 'arquivo');
  const doc = ok(await c.from('m360_documentos').insert({ arquivo_id: arq.id, setor }).select().single(), 'documento');
  return { arquivo: arq, documento: doc };
}
