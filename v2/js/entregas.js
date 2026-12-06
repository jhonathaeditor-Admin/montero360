// Entregas do fechamento, geradas a partir do retrato gravado no banco (não do estado da tela):
//  • ZIP para a administradora: originais organizados por lançamento + índice.
//  • PDF para o conselho: identificação, período, resumo, pagamentos e pendências com justificativa.
// Módulo puro (sem acesso ao Supabase) para poder ser testado fora do navegador.
// JSZip e pdf-lib (≈ 520 KB) só são baixados quando uma entrega é gerada, não na abertura do app.
const carregarZip = () => import('../../vendor/jszip.js').then((m) => m.default);
const carregarPdf = () => import('../../vendor/pdf-lib.js');

const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const brl = (c) => fmtBRL.format(Number(c) / 100).replace(/ /g, ' ');
export const dataBR = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
// CPF/CNPJ com pontuação: no índice CSV, só dígitos virariam número no Excel (notação científica, zero à esquerda perdido).
export const docFiscal = (d) => (!d ? '' : d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
  : d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : d);
const FORMA = { pix: 'Pix', boleto: 'Boleto', transferencia: 'Transferência', dinheiro: 'Dinheiro', cartao: 'Cartão', debito_automatico: 'Débito automático', outro: 'Outro' };
const SITUACAO = { conferido: 'Conferido', nota_pendente: 'Nota pendente', nota_parcial: 'Nota parcial' };
const TIPO = { nota_fiscal: 'Nota fiscal', cupom_fiscal: 'Cupom fiscal', comprovante_pix: 'Comprovante Pix', comprovante_pagamento: 'Comprovante', boleto: 'Boleto', recibo: 'Recibo', contrato: 'Contrato', orcamento: 'Orçamento', outro: 'Outro' };

// Nome de arquivo seguro e legível (sem acentos problemáticos nem barras).
export function nomeSeguro(t, max = 60) {
  return String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ._-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim() || 'sem-nome';
}
const extensao = (nome, mime) => {
  const m = /\.([A-Za-z0-9]{1,5})$/.exec(nome ?? '');
  if (m) return m[1].toLowerCase();
  return { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' }[mime] ?? 'bin';
};
const seq3 = (n) => String(n).padStart(3, '0');
const csv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

// Lista de arquivos do ZIP com nomes distintos, na ordem dos lançamentos.
export function planoZip(retrato) {
  const usados = new Set();
  const itens = [];
  const linhas = [['Lançamento', 'Data do pagamento', 'Favorecido', 'CPF/CNPJ', 'Valor', 'Forma', 'Situação', 'Justificativa', 'Arquivo', 'Tipo do arquivo', 'Nº nota', 'Emissão'].map(csv).join(';')];
  for (const p of retrato.pagamentos) {
    const pasta = `${seq3(p.seq)} - ${p.data_pagamento} - ${nomeSeguro(p.favorecido, 40)} - ${brl(p.valor_centavos).replace(/[^\d,]/g, '')}`;
    const base = [seq3(p.seq), dataBR(p.data_pagamento), p.favorecido, docFiscal(p.favorecido_doc), brl(p.valor_centavos), FORMA[p.forma] ?? p.forma, SITUACAO[p.situacao] ?? p.situacao, p.justificativa ?? p.justificativa_manual ?? ''];
    if (!p.documentos.length) linhas.push([...base, '(sem arquivo)', '', '', ''].map(csv).join(';'));
    for (const [i, d] of p.documentos.entries()) {
      if (!d.arquivo) { linhas.push([...base, '(original indisponível)', TIPO[d.tipo] ?? d.tipo, d.numero ?? '', dataBR(d.data_emissao)].map(csv).join(';')); continue; }
      let nome = `${pasta}/${seq3(p.seq)}-${i + 1} ${d.papel === 'comprovante' ? 'comprovante' : `nota${d.numero ? ` ${nomeSeguro(d.numero, 20)}` : ''}`}.${extensao(d.arquivo.nome, d.arquivo.mime)}`;
      for (let n = 2; usados.has(nome.toLowerCase()); n++) nome = nome.replace(/(\.[a-z0-9]+)$/, ` (${n})$1`);
      usados.add(nome.toLowerCase());
      itens.push({ caminhoZip: nome, arquivo: d.arquivo });
      linhas.push([...base, nome, TIPO[d.tipo] ?? d.tipo, d.numero ?? '', dataBR(d.data_emissao)].map(csv).join(';'));
    }
  }
  return { itens, indiceCsv: `﻿${linhas.join('\r\n')}\r\n` };
}

export async function gerarZip(retrato, baixar, aoProgredir) {
  const JSZip = await carregarZip();
  const zip = new JSZip();
  const { itens, indiceCsv } = planoZip(retrato);
  const t = retrato.totais;
  zip.file('00 - LEIA-ME.txt', [
    `${retrato.condominio?.nome ?? 'Condomínio'} — Prestação de contas`,
    `Período: ${retrato.periodo.rotulo} (${dataBR(retrato.periodo.inicio)} a ${dataBR(retrato.periodo.corte)}, horário de Brasília)`,
    `Pagamentos: ${t.qtd_pagamentos} · Total pago: ${brl(t.total_centavos)} · Pendências: ${t.qtd_pendentes} (${brl(t.total_pendente_centavos)})`,
    `Fechado por ${retrato.emitido_por ?? '—'} em ${retrato.emitido_em ? new Date(retrato.emitido_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—'}`,
    '', 'Cada pasta é um lançamento (pagamento), na ordem da data efetiva. O índice (indice.csv) lista todos os arquivos.',
  ].join('\r\n'));
  zip.file('indice.csv', indiceCsv);
  let feitos = 0;
  for (const it of itens) {
    zip.file(it.caminhoZip, await baixar(it.arquivo));
    aoProgredir?.(++feitos / itens.length);
  }
  return zip.generateAsync({ type: 'blob', mimeType: 'application/zip', compression: 'DEFLATE' });
}

// ---------------------------------------------------------------------------------------
// PDF (fonte padrão Helvetica: texto convertido para o conjunto WinAnsi, que cobre o português)
const WINANSI_EXTRA = new Set([...'€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ']);
export function textoPdf(t) {
  return String(t ?? '').replace(/[→⇒]/g, '->').replace(/[\u2028\u2029\r\n\t]+/g, ' ').replace(/./gu, (c) => {
    const n = c.codePointAt(0);
    if ((n >= 0x20 && n <= 0x7e) || (n >= 0xa0 && n <= 0xff) || WINANSI_EXTRA.has(c)) return c;
    return '';
  }).replace(/ {2,}/g, ' ').trim();
}

export async function gerarPdf(retrato) {
  const { PageSizes, PDFDocument, rgb, StandardFonts } = await carregarPdf();
  const pdf = await PDFDocument.create();
  pdf.setTitle(textoPdf(`Prestação de contas — ${retrato.periodo.rotulo}`));
  pdf.setAuthor(textoPdf(retrato.condominio?.nome ?? 'Condomínio'));
  pdf.setCreator('Montero360');
  const fonte = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [L, A] = PageSizes.A4;
  const M = 42;
  const ouro = rgb(0.54, 0.42, 0.12), cinza = rgb(0.35, 0.36, 0.4), verm = rgb(0.75, 0.15, 0.2), preto = rgb(0.08, 0.09, 0.12), claro = rgb(0.97, 0.95, 0.9), ambarFundo = rgb(1, 0.95, 0.85);
  let pg, y;
  const novaPagina = () => { pg = pdf.addPage([L, A]); y = A - M; };
  const largura = (t, f, s) => f.widthOfTextAtSize(textoPdf(t), s);
  const caber = (t, f, s, w) => { let x = textoPdf(t); while (x.length > 1 && f.widthOfTextAtSize(x, s) > w) x = x.slice(0, -2) + '…'; return x; };
  const quebrar = (t, f, s, w) => {
    const palavras = textoPdf(t).split(' '); const linhas = []; let l = '';
    for (const p of palavras) { const tent = l ? `${l} ${p}` : p; if (f.widthOfTextAtSize(tent, s) > w && l) { linhas.push(l); l = p; } else l = tent; }
    if (l) linhas.push(l); return linhas;
  };
  const escrever = (t, x, s = 10, f = fonte, cor = preto) => pg.drawText(textoPdf(t), { x, y, size: s, font: f, color: cor });
  const garantir = (h) => { if (y - h < M + 20) novaPagina(); };

  novaPagina();
  // Identificação
  escrever(retrato.condominio?.nome ?? 'Condomínio', M, 16, negrito);
  y -= 16; escrever([retrato.condominio?.cidade, retrato.condominio?.blocos && `${retrato.condominio.blocos} blocos`, retrato.condominio?.unidades && `${retrato.condominio.unidades} unidades`].filter(Boolean).join(' · '), M, 9, fonte, cinza);
  y -= 26; escrever('Prestação de contas ao conselho', M, 13, negrito, ouro);
  y -= 16; escrever(`Período: ${retrato.periodo.rotulo} — pagamentos com data efetiva de ${dataBR(retrato.periodo.inicio)} a ${dataBR(retrato.periodo.corte)}, até 23h59 (horário de Brasília).`, M, 9.5);
  y -= 13; escrever(`Fechado por ${retrato.emitido_por ?? '—'} em ${retrato.emitido_em ? new Date(retrato.emitido_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—'}.`, M, 9.5, fonte, cinza);

  // Resumo
  const t = retrato.totais;
  y -= 24;
  pg.drawRectangle({ x: M, y: y - 44, width: L - 2 * M, height: 56, color: claro });
  const col = (L - 2 * M) / 4;
  [['Total pago', brl(t.total_centavos)], ['Pagamentos', String(t.qtd_pagamentos)], ['Conferidos', String(t.qtd_conferidos)], ['Pendências', `${t.qtd_pendentes} · ${brl(t.total_pendente_centavos)}`]].forEach(([r, v], i) => {
    pg.drawText(textoPdf(r), { x: M + 10 + i * col, y: y - 6, size: 8.5, font: fonte, color: cinza });
    pg.drawText(textoPdf(v), { x: M + 10 + i * col, y: y - 26, size: 12, font: negrito, color: i === 3 && t.qtd_pendentes ? verm : preto });
  });
  y -= 70;

  // Tabela de pagamentos
  const colunas = [['Nº', 24], ['Data', 56], ['Favorecido / descrição', 214], ['Forma', 58], ['Situação', 80], ['Valor', 79]];
  const cabecalho = () => {
    garantir(30);
    let x = M;
    for (const [c, w] of colunas) { pg.drawText(textoPdf(c), { x: c === 'Valor' ? x + w - largura(c, negrito, 8.5) : x, y, size: 8.5, font: negrito, color: cinza }); x += w; }
    y -= 6; pg.drawLine({ start: { x: M, y }, end: { x: L - M, y }, thickness: 0.6, color: cinza }); y -= 12;
  };
  escrever('Pagamentos do período', M, 11.5, negrito); y -= 18;
  cabecalho();
  for (const p of retrato.pagamentos) {
    const pend = p.situacao !== 'conferido';
    const desc = [p.descricao, p.obra && `obra: ${p.obra}`, p.retroativo && 'lançamento retroativo'].filter(Boolean).join(' · ');
    const altura = desc ? 24 : 14;
    if (y - altura < M + 20) { novaPagina(); cabecalho(); }
    if (pend) pg.drawRectangle({ x: M - 3, y: y - altura + 10, width: L - 2 * M + 6, height: altura + 1, color: ambarFundo });
    const celulas = [seq3(p.seq), dataBR(p.data_pagamento), p.favorecido, FORMA[p.forma] ?? p.forma, SITUACAO[p.situacao] ?? p.situacao, brl(p.valor_centavos)];
    let x = M;
    celulas.forEach((c, i) => {
      const [, w] = colunas[i];
      const f = i === 4 && pend ? negrito : fonte;
      const txt = caber(c, f, 9, w - 6);
      pg.drawText(txt, { x: i === 5 ? x + w - f.widthOfTextAtSize(txt, 9) : x, y, size: 9, font: f, color: i === 4 && pend ? verm : preto });
      x += w;
    });
    if (desc) pg.drawText(caber(desc, fonte, 7.5, 290), { x: M + 80, y: y - 11, size: 7.5, font: fonte, color: cinza });
    y -= altura;
  }
  y -= 4; pg.drawLine({ start: { x: M, y: y + 8 }, end: { x: L - M, y: y + 8 }, thickness: 0.6, color: cinza });
  escrever('Total', M + 80, 10, negrito);
  pg.drawText(textoPdf(brl(t.total_centavos)), { x: L - M - largura(brl(t.total_centavos), negrito, 10), y, size: 10, font: negrito, color: preto });
  y -= 28;

  // Pendências com justificativa (em destaque)
  const pendentes = retrato.pagamentos.filter((p) => p.situacao !== 'conferido');
  garantir(40);
  escrever(pendentes.length ? `Pendências (${pendentes.length}) — Nota pendente` : 'Pendências', M, 11.5, negrito, pendentes.length ? verm : preto);
  y -= 16;
  if (!pendentes.length) { escrever('Nenhuma: todos os pagamentos do período têm nota/comprovante vinculado.', M, 9.5); y -= 14; }
  for (const p of pendentes) {
    const linhas = quebrar(`Justificativa: ${p.justificativa ?? p.justificativa_manual ?? '—'}`, fonte, 9, L - 2 * M - 16);
    garantir(20 + linhas.length * 12);
    pg.drawRectangle({ x: M, y: y - 6 - linhas.length * 12, width: 3, height: 18 + linhas.length * 12, color: verm });
    escrever(`${seq3(p.seq)} · ${dataBR(p.data_pagamento)} · ${p.favorecido} · ${brl(p.valor_centavos)} · ${SITUACAO[p.situacao] ?? p.situacao}`, M + 10, 9.5, negrito);
    for (const l of linhas) { y -= 12; escrever(l, M + 10, 9); }
    y -= 18;
  }
  garantir(30);
  y -= 6;
  escrever('Pendências seguem em aberto no próximo ciclo até a nota chegar; este relatório não é alterado depois de emitido.', M, 8, fonte, cinza);

  // Rodapé com numeração
  const paginas = pdf.getPages();
  paginas.forEach((p, i) => p.drawText(textoPdf(`${retrato.periodo.rotulo} · página ${i + 1} de ${paginas.length}`), { x: M, y: 24, size: 7.5, font: fonte, color: cinza }));
  return pdf.save();
}

export function nomesEntregas(retrato) {
  const base = `Prestacao de contas ${nomeSeguro(retrato.periodo.rotulo).replace(/ /g, '-')} ${retrato.periodo.inicio}_${retrato.periodo.corte}`;
  return { pdf: `${base}.pdf`, zip: `${base} originais.zip` };
}
