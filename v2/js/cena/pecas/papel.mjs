// Papéis do estúdio (Administrativo e Financeiro): cupom térmico, comprovantes, etiquetas e papelão, desenhados em
// canvas. TODO o conteúdo é FICTÍCIO (empresas "Exemplo"/"Modelo", valores inventados): nada de CNPJ, nomes de
// pessoas, endereços ou dados reais.
import { novoCanvas, texturaCor, texturaDados, ruido, FONTE_TERMICA, FONTE_TITULO, FONTE_TEXTO } from './comum.mjs';

const PX_MM = 12; // resolução das texturas de papel (px por mm): texto nítido no close

// --- cupom térmico ------------------------------------------------------------------------------------------------
export const CUPOM = { largura: 0.08, comprimento: 0.21 };

const ITENS = [
  ['001', 'PARAFUSO SEXT M16X60', '8 UN', '2,90', '23,20'],
  ['002', 'PORCA SEXT M16 ZINC', '8 UN', '0,85', '6,80'],
  ['003', 'ARRUELA LISA M16', '16 UN', '0,40', '6,40'],
  ['004', 'FITA VEDA ROSCA 18MM', '2 UN', '6,50', '13,00'],
  ['005', 'LAMPADA LED 12W BIV', '6 UN', '11,90', '71,40'],
  ['006', 'ESMALTE CINZA 0,9L', '1 UN', '61,70', '61,70'],
];

/**
 * Cupom de loja de ferragens fictícia, impresso em papel térmico. Devolve { mapa, alfa, rug } (alfa recorta o picote
 * serrilhado de cima e de baixo). Total e itens ficam no terço de cima: é o que aparece acima da borda do arquivo.
 */
export function texturasCupom() {
  const W = Math.round(CUPOM.largura * 1000 * PX_MM), H = Math.round(CUPOM.comprimento * 1000 * PX_MM);
  const c = novoCanvas(W, H), x = c.getContext('2d'), r = ruido(41);
  // papel: branco frio levemente acinzentado, com fibra fina
  x.fillStyle = '#f3f3ef'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '120,120,110' : '255,255,250'},${0.04 + r() * 0.05})`; x.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 2); }
  const mm = (v) => v * PX_MM;
  const tinta = '#232327';
  const texto = (s, y, { tam = 3.1, peso = 'normal', alinhar = 'left', xmm = 4, cor = tinta } = {}) => {
    x.font = `${peso} ${mm(tam)}px ${FONTE_TERMICA}`; x.fillStyle = cor; x.textAlign = alinhar; x.textBaseline = 'alphabetic';
    const px = alinhar === 'center' ? W / 2 : alinhar === 'right' ? W - mm(xmm) : mm(xmm);
    x.fillText(s, px, mm(y));
  };
  const tracejado = (y) => { x.fillStyle = tinta; for (let k = mm(3); k < W - mm(3); k += mm(1.6)) x.fillRect(k, mm(y), mm(0.9), mm(0.28)); };
  texto('FERRAGENS EXEMPLO LTDA', 12, { tam: 4.9, peso: 'bold', alinhar: 'center' });
  texto('Rua das Amostras, 100 - Centro', 17.5, { tam: 2.7, alinhar: 'center' });
  texto('Tel. (00) 0000-0000', 21.5, { tam: 2.7, alinhar: 'center' });
  tracejado(24.5);
  texto('CUPOM FISCAL ELETRONICO', 29.5, { tam: 3.3, peso: 'bold', alinhar: 'center' });
  texto('Extrato No 004821', 33.8, { tam: 2.7 });
  texto('05/12/2026 10:42', 33.8, { tam: 2.7, alinhar: 'right' });
  tracejado(36.5);
  texto('# DESCRICAO', 40.5, { tam: 2.5 });
  texto('QTD  VL UN   TOTAL', 40.5, { tam: 2.5, alinhar: 'right' });
  let y = 45.5;
  for (const [n, desc, q, vu, vt] of ITENS) {
    texto(`${n} ${desc}`, y, { tam: 2.75 });
    texto(`${q} x ${vu}  ${vt}`, y + 3.6, { tam: 2.75, alinhar: 'right' });
    y += 7.6;
  }
  tracejado(y - 2.2);
  texto('TOTAL R$', y + 5.6, { tam: 5.4, peso: 'bold' });
  texto('182,50', y + 5.6, { tam: 5.4, peso: 'bold', alinhar: 'right' });
  texto('PIX', y + 10.6, { tam: 2.8 });
  texto('182,50', y + 10.6, { tam: 2.8, alinhar: 'right' });
  texto('Troco', y + 14.2, { tam: 2.8 });
  texto('0,00', y + 14.2, { tam: 2.8, alinhar: 'right' });
  tracejado(y + 16.5);
  texto('Consumidor nao identificado', y + 21, { tam: 2.6, alinhar: 'center' });
  texto('Obrigado pela preferencia!', y + 25, { tam: 2.6, alinhar: 'center' });
  // padrão gráfico (não é um código real): quadrado de módulos aleatórios + barras
  const q0 = y + 30, lado = 26, mod = lado / 25, xq = (CUPOM.largura * 1000 - lado) / 2;
  x.fillStyle = tinta;
  for (let i = 0; i < 25; i++) for (let j = 0; j < 25; j++) {
    const canto = (a, b) => a < 7 && b < 7;
    const k = canto(i, j) || canto(24 - i, j) || canto(i, 24 - j);
    const borda = k && (i % 6 === 0 || j % 6 === 0 || (i > 1 && i < 5 && j > 1 && j < 5) || ((24 - i) % 6 === 0 && i > 17) || ((24 - j) % 6 === 0 && j > 17));
    if (k ? borda : r() < 0.48) x.fillRect(mm(xq + i * mod), mm(q0 + j * mod), mm(mod) + 0.5, mm(mod) + 0.5);
  }
  let xb = 6; const yb = q0 + lado + 6;
  while (xb < CUPOM.largura * 1000 - 6) { const w = [0.3, 0.5, 0.8][(r() * 3) | 0]; x.fillRect(mm(xb), mm(yb), mm(w), mm(9)); xb += w + [0.3, 0.6][(r() * 2) | 0]; }
  texto('Documento de exemplo - sem valor fiscal', yb + 14, { tam: 2.3, alinhar: 'center' });
  // densidade irregular da impressão térmica: faixas um pouco mais claras
  for (let i = 0; i < 9; i++) { x.fillStyle = `rgba(243,243,239,${0.08 + r() * 0.12})`; x.fillRect(0, r() * H, W, mm(0.4 + r() * 2.5)); }

  // alfa: picote serrilhado (dentes de 2 mm) em cima e embaixo
  const a = novoCanvas(W, H), xa = a.getContext('2d');
  xa.fillStyle = '#000'; xa.fillRect(0, 0, W, H);
  xa.fillStyle = '#fff'; xa.beginPath();
  const dente = mm(2), alt = mm(0.9);
  xa.moveTo(0, alt);
  for (let k = 0; k <= W; k += dente) { xa.lineTo(k + dente / 2, 0); xa.lineTo(k + dente, alt); }
  xa.lineTo(W, H - alt);
  for (let k = W; k >= 0; k -= dente) { xa.lineTo(k - dente / 2, H); xa.lineTo(k - dente, H - alt); }
  xa.closePath(); xa.fill();

  // verso: papel sem impressão, com a impressão aparecendo de leve por transparência (mesmas UV: vista por trás,
  // ela já sai espelhada, como no papel de verdade)
  const v = novoCanvas(W >> 1, H >> 1), xv = v.getContext('2d');
  xv.fillStyle = '#efefeb'; xv.fillRect(0, 0, v.width, v.height);
  xv.globalAlpha = 0.07; xv.drawImage(c, 0, 0, v.width, v.height); xv.globalAlpha = 1;

  return { mapa: texturaCor(c), alfa: texturaDados(a), verso: texturaCor(v) };
}

// --- papelão kraft ------------------------------------------------------------------------------------------------
/** Papelão kraft (cor + rugosidade), repetição de 10 cm; UV em metros. */
export function texturasKraft({ base = '#a97f52', semente = 5 } = {}) {
  const n = 512, c = novoCanvas(n, n), x = c.getContext('2d'), r = ruido(semente);
  x.fillStyle = base; x.fillRect(0, 0, n, n);
  for (let i = 0; i < 9000; i++) {
    const claro = r() < 0.5;
    x.fillStyle = claro ? `rgba(225,190,140,${0.05 + r() * 0.08})` : `rgba(70,45,20,${0.04 + r() * 0.08})`;
    const l = 2 + r() * 10; x.save(); x.translate(r() * n, r() * n); x.rotate(r() * Math.PI); x.fillRect(0, 0, l, 0.8 + r()); x.restore();
  }
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(60,40,20,${0.02 + r() * 0.03})`; x.beginPath(); x.arc(r() * n, r() * n, 10 + r() * 60, 0, 7); x.fill(); }
  const t = texturaCor(c, { repetir: true }); t.repeat.set(10, 10);
  return { map: t };
}

// --- etiquetas ------------------------------------------------------------------------------------------------------
/** Etiqueta impressa (papel branco acetinado) com linhas de texto: [{ s, tam (mm), peso, cor, y (mm) }]. */
export function texturaEtiqueta(lmm, amm, linhas, { fundo = '#f6f4ee', borda = null, px = 16 } = {}) {
  const W = Math.round(lmm * px), H = Math.round(amm * px), c = novoCanvas(W, H), x = c.getContext('2d');
  x.fillStyle = fundo; x.fillRect(0, 0, W, H);
  if (borda) { x.strokeStyle = borda; x.lineWidth = px * 0.4; x.strokeRect(px * 1.2, px * 1.2, W - px * 2.4, H - px * 2.4); }
  for (const l of linhas) {
    x.font = `${l.peso ?? 600} ${l.tam * px}px ${l.fonte ?? FONTE_TITULO}`; x.fillStyle = l.cor ?? '#1d1f25';
    x.textAlign = l.alinhar ?? 'center'; x.textBaseline = 'alphabetic';
    if (l.espaco) x.letterSpacing = `${l.espaco * px}px`; else x.letterSpacing = '0px';
    const xx = l.alinhar === 'left' ? (l.x ?? 3) * px : l.alinhar === 'right' ? W - (l.x ?? 3) * px : W / 2;
    x.fillText(l.s, xx, l.y * px);
  }
  return texturaCor(c);
}

// --- folhas genéricas (o "resto do mês" no arquivo, ilegível de propósito) -------------------------------------------
export function texturaFolhaGenerica(semente, { tom = '#f1efe8', l = 256, a = 384 } = {}) {
  const c = novoCanvas(l, a), x = c.getContext('2d'), r = ruido(semente);
  x.fillStyle = tom; x.fillRect(0, 0, l, a);
  x.fillStyle = 'rgba(40,40,45,0.55)';
  x.fillRect(l * 0.2, a * 0.05, l * (0.4 + r() * 0.3), a * 0.025);
  for (let y = a * 0.12; y < a * 0.9; y += a * (0.03 + r() * 0.012)) {
    if (r() < 0.12) continue;
    x.fillStyle = `rgba(40,40,45,${0.25 + r() * 0.25})`;
    x.fillRect(l * 0.08, y, l * (0.3 + r() * 0.55), a * 0.008);
  }
  return texturaCor(c);
}

export { PX_MM };

// --- comprovantes de pagamento (Financeiro) -------------------------------------------------------------------------
/** Comprovante em meia folha (A5 deitada): cabe na pasta sanfonada do mês. */
export const FOLHA = { largura: 0.21, comprimento: 0.148 };

/** Pagamentos FICTÍCIOS de novembro/2026 (fornecedores "Exemplo"/"Modelo"; valores inventados). */
export const PAGAMENTOS = [
  { n: '2026-11-014', fav: 'Limpeza Exemplo Serviços', ref: 'Limpeza e conservação — novembro', valor: '4.380,00', data: '05/11/2026', forma: 'PIX' },
  { n: '2026-11-021', fav: 'Elevadores Modelo Ltda', ref: 'Manutenção preventiva mensal', valor: '1.290,00', data: '10/11/2026', forma: 'Boleto' },
  { n: '2026-11-027', fav: 'Energia — áreas comuns', ref: 'Conta de energia (exemplo)', valor: '2.847,63', data: '12/11/2026', forma: 'Débito' },
  { n: '2026-11-033', fav: 'Água e esgoto — áreas comuns', ref: 'Conta de água (exemplo)', valor: '1.512,40', data: '18/11/2026', forma: 'Débito' },
  { n: '2026-11-040', fav: 'Jardinagem Verde Modelo', ref: 'Jardinagem e poda — novembro', valor: '980,00', data: '25/11/2026', forma: 'PIX' },
];

/**
 * Comprovante (210 × 148 mm): o que importa (favorecido, data e valor) fica na faixa de cima — é o que aparece de
 * cada camada na pasta aberta; o da frente mostra também os detalhes.
 */
export function texturaComprovante(p, { px = 7, semente = 1 } = {}) {
  const W = Math.round(210 * px), H = Math.round(148 * px), c = novoCanvas(W, H), x = c.getContext('2d'), r = ruido(semente);
  const mm = (v) => v * px;
  x.fillStyle = '#f7f6f2'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 1200; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '130,125,115' : '255,255,252'},${0.025 + r() * 0.03})`; x.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2); }
  const t = (s, xmm, ymm, tam, { peso = 500, cor = '#1d1f25', alinhar = 'left', fonte = FONTE_TITULO, espaco = 0 } = {}) => {
    x.font = `${peso} ${mm(tam)}px ${fonte}`; x.fillStyle = cor; x.textAlign = alinhar; x.textBaseline = 'alphabetic'; x.letterSpacing = `${mm(espaco)}px`;
    x.fillText(s, mm(xmm), mm(ymm));
  };
  // faixa de cabeçalho (os 30 mm de cima)
  x.fillStyle = '#1d1f25'; x.fillRect(mm(10), mm(7), mm(3.2), mm(21));
  t('COMPROVANTE DE PAGAMENTO', 17, 11.6, 3.4, { peso: 600, cor: '#555a65', espaco: 0.45 });
  t(`Nº ${p.n}`, 200, 11.6, 3.4, { peso: 500, cor: '#555a65', alinhar: 'right' });
  t(p.fav, 17, 20.4, 7.2, { peso: 700 });
  t(`${p.data} · ${p.forma}`, 17, 27.6, 4.4, { peso: 500, cor: '#3b3f48' });
  t(`R$ ${p.valor}`, 200, 27.6, 8.4, { peso: 700, alinhar: 'right' });
  x.fillStyle = '#1d1f25'; x.fillRect(mm(10), mm(33), mm(190), mm(0.45));
  // detalhes (fictícios)
  const linhas = [['Referência', p.ref], ['Forma de pagamento', p.forma], ['Data do pagamento', p.data], ['Centro de custo', 'Despesas ordinárias'], ['Autenticação', `EX${p.n.replace(/-/g, '')}${(r() * 1e6) | 0}`]];
  let y = 43;
  for (const [k, v] of linhas) {
    t(k, 14, y, 3.7, { peso: 500, cor: '#7e828c', fonte: FONTE_TEXTO });
    t(v, 196, y, 3.9, { peso: 500, cor: '#1d1f25', alinhar: 'right', fonte: FONTE_TEXTO });
    x.fillStyle = 'rgba(29,31,37,0.12)'; x.fillRect(mm(14), mm(y + 2.8), mm(182), mm(0.28));
    y += 9;
  }
  x.strokeStyle = 'rgba(29,31,37,0.5)'; x.lineWidth = mm(0.3); x.strokeRect(mm(14), mm(y + 1), mm(72), mm(26));
  t('Conferido — prestação de contas 11/2026', 17, y + 7.5, 3.1, { peso: 500, cor: '#555a65', fonte: FONTE_TEXTO });
  t('Documento de exemplo', 17, y + 23, 3, { peso: 500, cor: '#7e828c', fonte: FONTE_TEXTO });
  t(`Valor pago  R$ ${p.valor}`, 196, y + 15, 5, { peso: 700, alinhar: 'right' });
  return texturaCor(c);
}
