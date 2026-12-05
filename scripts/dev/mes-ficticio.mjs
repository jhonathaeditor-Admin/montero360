// Monta, no Supabase LOCAL, um mês FICTÍCIO (novembro/2026) para percorrer o roteiro de docs/ROTEIRO-MES-FICTICIO.md
// no navegador: documentos com original no Storage privado, pagamentos (com e sem nota), virada de horário no corte,
// nota que chega depois e um lançamento retroativo para revisar. ATENÇÃO: zera os dados m360 do banco LOCAL.
//
//   npm run mes-ficticio            (com `supabase start` e `npm run dev` rodando)
//
// Nada aqui roda contra o Supabase publicado: ambiente() recusa qualquer endereço que não seja local.
import { createRequire } from 'node:module';
import { cnpj, entrar, limpar, ok, sha256 } from '../../tests/apoio.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ELEV = cnpj(10101010), JARD = cnpj(20202020), PADA = cnpj(30303030), MERC = cnpj(40404040), SERR = cnpj(50505050), CONDO = cnpj(99887766);

let navegador;
async function imagem(linhas) {
  navegador ??= await chromium.launch();
  const pg = await navegador.newPage({ viewport: { width: 600, height: 380 } });
  await pg.setContent(`<body style="margin:0;font:20px Arial;background:#fff;color:#111;padding:28px">${linhas.map((l) => `<div style="margin:6px 0">${l}</div>`).join('')}<div style="margin-top:18px;color:#a00">DOCUMENTO FICTÍCIO — TESTE</div></body>`);
  const png = await pg.screenshot();
  await pg.close();
  return png;
}

async function enviar(s, nome, linhas, campos, { conferir = true } = {}) {
  const bytes = await imagem(linhas);
  const caminho = `${s.uid}/${Date.now()}-${Math.random().toString(36).slice(2)}-${nome}`;
  ok(await s.storage.from('m360-documentos').upload(caminho, bytes, { contentType: 'image/png' }), 'upload');
  const arq = ok(await s.from('m360_arquivos').insert({ bucket: 'm360-documentos', caminho, nome_original: nome, mime: 'image/png',
    tamanho: bytes.length, sha256: sha256(bytes) }).select().single(), 'arquivo');
  const doc = ok(await s.from('m360_documentos').insert({ arquivo_id: arq.id, setor: campos.setor ?? null }).select().single(), 'documento');
  if (!conferir) return { id: doc.id };
  return { id: doc.id, ...ok(await s.rpc('m360_confirmar_documento', { p_documento: doc.id, p_campos: campos }), nome) };
}
const pix = (favorecido_nome, favorecido_doc, data_pagamento, hora_pagamento, valor_centavos, sufixo, setor) => ({
  tipo: 'comprovante_pix', forma: 'pix', favorecido_nome, favorecido_doc, pagador_nome: 'Condomínio (fictício)', pagador_doc: CONDO,
  data_pagamento, hora_pagamento, valor_centavos, id_transacao: `E0000000020261100${sufixo}`, setor,
});

try {
  await limpar();
  const s = await entrar('sindico');
  ok(await s.rpc('m360_abrir_primeiro_caixa', { p_inicio: '2026-11-01' }));

  await enviar(s, 'nota-elevador.png', ['NOTA FISCAL Nº 1001', 'Elevadores Fictícios Ltda', 'Manutenção mensal', 'R$ 1.200,00', 'Emissão 03/11/2026'],
    { tipo: 'nota_fiscal', emitente_nome: 'Elevadores Fictícios Ltda', emitente_doc: ELEV, data_emissao: '2026-11-03', valor_centavos: 120000,
      numero_nota: '1001', assunto: 'Manutenção mensal do elevador', setor: 'manutencoes' });
  await enviar(s, 'pix-elevador.png', ['Pix', 'Elevadores Fictícios Ltda', 'R$ 1.200,00', '05/11/2026 10:00'],
    pix('Elevadores Fictícios Ltda', ELEV, '2026-11-05', '10:00', 120000, 'ELEV', 'manutencoes'));
  await enviar(s, 'pix-jardim.png', ['Pix', 'Jardinagem Fictícia', 'R$ 350,00', '20/11/2026 08:30'],
    pix('Jardinagem Fictícia', JARD, '2026-11-20', '08:30', 35000, 'JARD', 'manutencoes'));
  await enviar(s, 'pix-padaria.png', ['Pix', 'Padaria Fictícia', 'R$ 99,90', '30/11/2026 23:50'],
    pix('Padaria Fictícia', PADA, '2026-11-30', '23:50', 9990, 'PADA', 'administrativo'));
  await enviar(s, 'pix-mercado.png', ['Pix', 'Mercado Fictício', 'R$ 45,00', '01/12/2026 00:10'],
    pix('Mercado Fictício', MERC, '2026-12-01', '00:10', 4500, 'MERC', 'administrativo'));
  await enviar(s, 'nota-serralheria.png', ['NOTA FISCAL Nº 77', 'Serralheria Fictícia', 'Conserto do portão', 'R$ 800,00', 'Emissão 29/11/2026'],
    { tipo: 'nota_fiscal', emitente_nome: 'Serralheria Fictícia', emitente_doc: SERR, data_emissao: '2026-11-29', valor_centavos: 80000,
      numero_nota: '77', assunto: 'Conserto do portão', setor: 'manutencoes' });
  // Enviados e ainda não conferidos (o roteiro confere no navegador): Pix da serralheria de 02/12 e nota do jardineiro.
  await enviar(s, 'pix-serralheria.png', ['Pix', 'Serralheria Fictícia', 'R$ 800,00', '02/12/2026 09:00'], {}, { conferir: false });
  await enviar(s, 'nota-jardim.png', ['NOTA FISCAL Nº 15', 'Jardinagem Fictícia', 'Poda de novembro', 'R$ 350,00', 'Emissão 24/11/2026'], {}, { conferir: false });
  // Pix de 25/11 que só aparece depois do fechamento de novembro (lançamento retroativo).
  await enviar(s, 'pix-chaveiro.png', ['Pix', 'Chaveiro Fictício', 'R$ 60,00', '25/11/2026 14:00'], {}, { conferir: false });

  console.log(`Mês fictício pronto (novembro/2026, caixa aberto desde 01/11/2026).
Abra http://127.0.0.1:8360/v2/ e entre com o usuário "sindico.teste" (senha de teste em scripts/dev/ambiente.mjs).
Siga docs/ROTEIRO-MES-FICTICIO.md a partir do passo 2.`);
} finally {
  await navegador?.close();
}
