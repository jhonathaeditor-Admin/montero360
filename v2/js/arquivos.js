// Arquivos: original guardado no Storage privado (com sha256), anexos, links temporários e conferência pós-envio.
import { icone } from './icones.js';
import { dados, enviarAoStorage, ErroApp, linkTemporario, rpc, sb } from './api.js';
import { ehSindico, estado } from './estado.js';
import { h, limpar, toast, toastErro, uuid } from './ui.js';

const MIME_POR_EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf' };

export function mimeDe(arquivo) {
  if (arquivo.type) return arquivo.type === 'image/jpg' ? 'image/jpeg' : arquivo.type;
  const ext = (arquivo.name.split('.').pop() || '').toLowerCase();
  return MIME_POR_EXT[ext] || 'application/octet-stream';
}

export async function sha256Hex(arquivo) {
  const d = await crypto.subtle.digest('SHA-256', await arquivo.arrayBuffer());
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function extensao(mime) {
  return { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif', 'application/pdf': 'pdf', 'application/zip': 'zip' }[mime] || 'bin';
}

// Salva o original. Para documentos e entregas, o mesmo arquivo (mesmo sha256) não é salvo duas vezes.
export async function salvarArquivo(bucket, arquivo, { aoProgredir, nome } = {}) {
  const mime = mimeDe(arquivo);
  const sha = await sha256Hex(arquivo);
  if (bucket === 'm360-documentos' || bucket === 'm360-entregas') {
    const existentes = await rpc('m360_arquivo_existente', { p_bucket: bucket, p_sha256: sha });
    if (existentes?.length) return { arquivo: existentes[0], existente: true };
  }
  const agora = new Date();
  const caminho = `${estado.perfil.user_id}/${agora.getFullYear()}/${String(agora.getMonth() + 1).padStart(2, '0')}/${uuid()}.${extensao(mime)}`;
  const blob = arquivo.type === mime ? arquivo : new Blob([arquivo], { type: mime });
  await enviarAoStorage(bucket, caminho, blob, aoProgredir);
  const r = await sb.from('m360_arquivos').insert({
    bucket, caminho, nome_original: (nome || arquivo.name || `arquivo.${extensao(mime)}`).slice(0, 200), mime, tamanho: arquivo.size, sha256: sha,
  }).select().single();
  if (r.error?.code === '23505') {
    const existentes = await rpc('m360_arquivo_existente', { p_bucket: bucket, p_sha256: sha });
    if (existentes?.length) return { arquivo: existentes[0], existente: true };
  }
  return { arquivo: dados(r), existente: false };
}

export async function anexar(arquivoId, entidade, entidadeId, papel = 'foto') {
  return dados(await sb.from('m360_anexos').insert({ arquivo_id: arquivoId, entidade, entidade_id: entidadeId, papel }).select().single());
}

// Confere no servidor que o arquivo salvo está inteiro (mesmo tamanho) e pode ser lido de volta.
export async function conferirNoServidor(arq) {
  const pasta = arq.caminho.split('/').slice(0, -1).join('/');
  const nome = arq.caminho.split('/').pop();
  const { data, error } = await sb.storage.from(arq.bucket).list(pasta, { search: nome, limit: 5 });
  const obj = data?.find((o) => o.name === nome);
  if (error || !obj) throw new ErroApp('A foto não foi encontrada no servidor depois do envio.');
  const tamanho = obj.metadata?.size ?? obj.metadata?.contentLength;
  if (tamanho !== undefined && Number(tamanho) !== Number(arq.tamanho)) throw new ErroApp('A foto chegou incompleta ao servidor.');
  await linkTemporario(arq.bucket, arq.caminho, 600);
  return true;
}

// Cópia reduzida (JPEG) só para a leitura automática de fotos grandes; o original não muda.
export async function copiaReduzidaBase64(arquivo, maxLado = 2400, qualidade = 0.85) {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = falha; i.src = url; });
    const escala = Math.min(1, maxLado / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * escala); c.height = Math.round(img.naturalHeight * escala);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    for (const q of [qualidade, 0.75, 0.6]) {
      const b64 = c.toDataURL('image/jpeg', q).split(',')[1];
      if (b64.length * 0.75 < 3_600_000) return b64;
    }
    return null;
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}

// Campo de arquivo: câmera, foto da galeria ou PDF.
export function escolherArquivo({ aceitar = 'image/*,application/pdf', camera = false } = {}) {
  return new Promise((ok) => {
    const i = h('input', { type: 'file', accept: aceitar, class: 'oculto' });
    if (camera) i.setAttribute('capture', 'environment');
    i.addEventListener('change', () => { ok(i.files?.[0] ?? null); i.remove(); });
    document.body.append(i);
    i.click();
  });
}

// ---------------------------------------------------------------------------------------
// Galeria de anexos de um registro (fotos e arquivos), com aviso para fotos antigas perdidas.
export async function galeria(entidade, entidadeId, { papeis, titulo = 'Fotos e arquivos', podeAdicionar = false, papelNovo = 'foto', bucket = 'm360-operacional', aoMudar } = {}) {
  const caixa = h('div', { class: 'bloco', 'data-teste': `galeria-${entidade}` });
  async function carregar() {
    let q = sb.from('m360_anexos').select('id, papel, arquivo_id, legado_irrecuperavel, legado_detalhe, substituido_por, criado_em')
      .eq('entidade', entidade).eq('entidade_id', entidadeId).order('criado_em');
    if (papeis) q = q.in('papel', papeis);
    const anexos = dados(await q);
    const ids = anexos.filter((a) => a.arquivo_id).map((a) => a.arquivo_id);
    const arquivos = ids.length ? dados(await sb.from('m360_arquivos').select('id, bucket, caminho, mime, nome_original').in('id', ids)) : [];
    const porId = Object.fromEntries(arquivos.map((a) => [a.id, a]));
    const itens = [];
    for (const a of anexos) {
      if (a.legado_irrecuperavel) {
        if (a.substituido_por) continue;
        itens.push(h('div', { class: 'foto perdida', 'data-teste': 'foto-perdida' },
          h('div', {}, icone('alerta', { tamanho: 18 }), ' Foto antiga não recuperável', h('br'), h('small', {}, a.legado_detalhe || 'Foi salva incompleta no sistema anterior.'),
            ehSindico() ? h('div', { style: { marginTop: '6px' } }, h('button', { class: 'btn pequeno', onclick: () => reanexar(a) }, 'Reanexar')) : null)));
        continue;
      }
      const arq = porId[a.arquivo_id];
      if (!arq) continue;
      const tile = h('button', { class: 'foto', type: 'button', title: arq.nome_original, onclick: () => abrirOriginal(arq) }, arq.mime.startsWith('image/') ? '…' : [icone('documento', { tamanho: 22 }), arq.nome_original]);
      if (arq.mime.startsWith('image/') && !/heic|heif/.test(arq.mime)) {
        linkTemporario(arq.bucket, arq.caminho).then((url) => limpar(tile, h('img', { src: url, alt: `Foto (${a.papel.replace('_', ' ')})`, loading: 'lazy' }))).catch(() => limpar(tile, 'Não abriu'));
      } else if (arq.mime.startsWith('image/')) limpar(tile, icone('imagem', { tamanho: 22 }), arq.nome_original);
      itens.push(tile);
    }
    limpar(caixa, h('h3', {}, titulo, podeAdicionar ? h('button', { class: 'btn pequeno', onclick: adicionar, 'data-teste': 'adicionar-foto' }, icone('camera', { tamanho: 18 }), 'Adicionar foto') : null),
      itens.length ? h('div', { class: 'fotos' }, itens) : h('div', { class: 'vazio' }, 'Nenhuma foto ou arquivo.'));
  }
  async function adicionar() {
    const f = await escolherArquivo({ aceitar: 'image/*', camera: true });
    if (!f) return;
    try {
      toast('Enviando foto…');
      const { arquivo } = await salvarArquivo(bucket, f);
      await anexar(arquivo.id, entidade, entidadeId, papelNovo);
      await conferirNoServidor(arquivo);
      toast('Foto salva e conferida no servidor.', 'ok');
      await carregar(); aoMudar?.();
    } catch (e) { toastErro(e); }
  }
  async function reanexar(perdido) {
    const f = await escolherArquivo({ aceitar: 'image/*,application/pdf' });
    if (!f) return;
    try {
      const { arquivo } = await salvarArquivo(bucket, f);
      const novo = await anexar(arquivo.id, entidade, entidadeId, perdido.papel);
      dados(await sb.from('m360_anexos').update({ substituido_por: novo.id }).eq('id', perdido.id));
      await conferirNoServidor(arquivo);
      toast('Arquivo reanexado neste registro.', 'ok');
      await carregar(); aoMudar?.();
    } catch (e) { toastErro(e); }
  }
  await carregar();
  return caixa;
}

export async function abrirOriginal(arq) {
  try {
    const url = await linkTemporario(arq.bucket, arq.caminho, 600);
    window.open(url, '_blank', 'noopener');
  } catch (e) { toastErro(e); }
}
