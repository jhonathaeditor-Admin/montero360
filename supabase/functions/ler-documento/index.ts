// Montero360 · Edge Function ler-documento
// Etapa 2 de "Enviar documento": lê o original já salvo no Storage privado e grava SUGESTÕES
// de campos no documento (status "lido"). Nada entra no caixa aqui: a pessoa confere os campos
// ao lado do original e confirma (m360_confirmar_documento). Se a leitura falhar, o original
// continua salvo, o motivo fica registrado e a tela oferece "Ler de novo" ou "Preencher manualmente".
//
// POST { documento_id, copia_reduzida? }   (copia_reduzida: JPEG em base64, só para fotos grandes)
import { contexto, ErroHttp, json, lerCorpo, servir } from '../_shared/http.ts';
import { chamarIa, iaConfigurada, MOTIVO_SEM_CHAVE } from '../_shared/ia.ts';
import {
  ESQUEMA_LEITURA, hojeSaoPaulo, INSTRUCOES_LEITURA, LIMITE_IMAGEM, LIMITE_PDF, normalizarLeitura, paraBase64,
  PEDIDO_LEITURA, tipoMidia,
} from '../_shared/leitura.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEITURA_TRAVADA_MS = 3 * 60 * 1000; // leitura interrompida há mais que isso pode ser refeita

servir(async (req) => {
  const ctx = await contexto(req, ['sindico']);
  const corpo = await lerCorpo(req);
  const id = String(corpo.documento_id ?? '');
  if (!UUID.test(id)) throw new ErroHttp(400, 'documento_invalido', 'Documento inválido.');

  // Acesso conferido com o token de quem chamou (RLS).
  const { data: visivel } = await ctx.usuario.from('m360_documentos').select('id').eq('id', id).maybeSingle();
  if (!visivel) throw new ErroHttp(404, 'nao_encontrado', 'Documento não encontrado.');

  // Reserva o documento para esta leitura (evita duas leituras simultâneas do mesmo arquivo).
  let { data: doc } = await ctx.admin.from('m360_documentos').update({ status: 'lendo', motivo_falha: null })
    .eq('id', id).in('status', ['enviado', 'lido', 'falhou']).select('*').maybeSingle();
  if (!doc) {
    const { data: atual } = await ctx.admin.from('m360_documentos').select('status, atualizado_em').eq('id', id).single();
    if (atual?.status === 'lendo' && Date.now() - Date.parse(atual.atualizado_em) > LEITURA_TRAVADA_MS) {
      ({ data: doc } = await ctx.admin.from('m360_documentos').update({ status: 'lendo' })
        .eq('id', id).eq('status', 'lendo').eq('atualizado_em', atual.atualizado_em).select('*').maybeSingle());
    }
    if (!doc) {
      if (atual?.status === 'lendo') throw new ErroHttp(409, 'em_leitura', 'Este documento já está sendo lido. Aguarde.');
      throw new ErroHttp(409, 'ja_conferido', 'Documento já conferido: a leitura automática não é refeita.');
    }
  }

  const falhar = async (motivo: string, detalhe?: string, modelo?: string) => {
    await ctx.admin.from('m360_extracoes').insert({ documento_id: id, modelo: modelo ?? null, sucesso: false, erro: detalhe ?? motivo });
    await ctx.admin.from('m360_documentos').update({ status: 'falhou', motivo_falha: motivo }).eq('id', id);
    const { error } = await ctx.admin.from('m360_revisoes').insert({
      tipo: 'leitura_falhou', documento_id: id, mensagem: `Leitura automática não concluída: ${motivo}`,
      detalhes: { detalhe: detalhe ?? null },
    });
    if (error && error.code !== '23505') console.error('revisao', error.message);
    return json(req, 200, { resultado: 'falhou', documento_id: id, motivo, manual: true, reprocessar: detalhe !== 'formato' });
  };

  try {
    if (!iaConfigurada()) return await falhar(MOTIVO_SEM_CHAVE, 'sem_chave');
    if (!doc.arquivo_id) return await falhar('O documento não tem arquivo original salvo.', 'sem_arquivo');

    const { data: arq } = await ctx.admin.from('m360_arquivos').select('bucket, caminho, mime, tamanho').eq('id', doc.arquivo_id).single();
    const midia = arq ? tipoMidia(arq.mime) : null;
    if (!arq || !midia) {
      return await falhar('Este formato de arquivo não é lido automaticamente (use JPEG, PNG ou PDF). Preencha manualmente.', 'formato');
    }

    let base64: string;
    let mimeLeitura = arq.mime;
    let usouCopia = false;
    if (midia === 'imagem' && arq.tamanho > LIMITE_IMAGEM) {
      const copia = typeof corpo.copia_reduzida === 'string' ? corpo.copia_reduzida : '';
      if (!copia || copia.length > Math.ceil(LIMITE_IMAGEM * 4 / 3) + 4 || !/^[A-Za-z0-9+/]+=*$/.test(copia)) {
        return await falhar('Foto grande demais para a leitura automática. Toque em "Ler de novo" pelo app (ele reduz a foto só para a leitura) ou preencha manualmente.', 'imagem_grande');
      }
      base64 = copia; mimeLeitura = 'image/jpeg'; usouCopia = true;
    } else {
      if (midia === 'pdf' && arq.tamanho > LIMITE_PDF) {
        return await falhar('PDF grande demais para a leitura automática (máximo 22 MB). Preencha manualmente.', 'pdf_grande');
      }
      const { data: blob, error } = await ctx.admin.storage.from(arq.bucket).download(arq.caminho);
      if (error || !blob) return await falhar('Não foi possível abrir o original salvo. Tente ler de novo.', 'download');
      base64 = paraBase64(new Uint8Array(await blob.arrayBuffer()));
    }

    const bloco = midia === 'pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64 } }
      : { type: 'image', source: { type: 'base64', media_type: mimeLeitura, data: base64 } };

    const r = await chamarIa({
      system: INSTRUCOES_LEITURA, esquema: ESQUEMA_LEITURA, esforco: 'medium', maxTokens: 16000,
      content: [bloco, { type: 'text', text: PEDIDO_LEITURA }],
    });
    if (!r.ok) return await falhar(r.motivo, r.detalhe, r.modelo);

    let bruto: unknown;
    try { bruto = JSON.parse(r.texto); } catch { return await falhar('A resposta da IA veio em formato inválido. Tente ler de novo.', 'json', r.modelo); }
    let leitura;
    try { leitura = normalizarLeitura(bruto, hojeSaoPaulo()); } catch (e) {
      return await falhar('A resposta da IA veio em formato inesperado. Tente ler de novo.', String(e), r.modelo);
    }

    await ctx.admin.from('m360_extracoes').insert({
      documento_id: id, modelo: r.modelo, sucesso: true,
      resultado: { bruto, normalizado: leitura, uso: r.uso, fallback: r.fallback, copia_reduzida: usouCopia },
    });

    // Sugestões gravadas no documento, com a origem de cada campo. Só a conferência confirma.
    // Setor, classificação e assunto já escolhidos no envio são mantidos.
    for (const k of ['setor', 'classificacao', 'assunto']) if (doc[k]) delete leitura.origem_campos[k];
    const atualizacao: Record<string, unknown> = {
      ...leitura.campos,
      tipo: leitura.tipo,
      setor: doc.setor ?? leitura.setor,
      classificacao: doc.classificacao ?? leitura.classificacao,
      origem_campos: leitura.origem_campos,
      campos_incertos: leitura.incertos,
      status: 'lido', motivo_falha: null,
    };
    if (doc.assunto) delete atualizacao.assunto;
    const { error: erroAtualizar } = await ctx.admin.from('m360_documentos').update(atualizacao).eq('id', id);
    if (erroAtualizar) return await falhar('Não foi possível guardar a leitura. Tente de novo.', erroAtualizar.message, r.modelo);

    if (leitura.incertos.length || leitura.avisos.length || !leitura.legivel) {
      const { error } = await ctx.admin.from('m360_revisoes').insert({
        tipo: 'documento_a_conferir', documento_id: id,
        mensagem: leitura.avisos[0] ?? 'Leitura com campos incertos: confira com o original.',
        detalhes: { incertos: leitura.incertos, avisos: leitura.avisos },
      });
      if (error && error.code !== '23505') console.error('revisao', error.message);
    }

    return json(req, 200, {
      resultado: 'lido', documento_id: id, tipo: leitura.tipo, setor: atualizacao.setor,
      classificacao: atualizacao.classificacao, forma_pagamento: leitura.forma_pagamento, agendamento: leitura.agendamento,
      campos: leitura.campos, origem_campos: leitura.origem_campos, incertos: leitura.incertos, avisos: leitura.avisos,
      legivel: leitura.legivel, modelo: r.modelo,
    });
  } catch (e) {
    console.error('ler-documento', e instanceof Error ? e.message : e);
    return await falhar('Erro inesperado na leitura. Tente ler de novo ou preencha manualmente.', 'interno');
  }
});
