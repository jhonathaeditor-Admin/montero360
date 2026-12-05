// Percorre no navegador o roteiro de docs/ROTEIRO-MES-FICTICIO.md (depois de `npm run mes-ficticio`) e guarda capturas
// de tela em saida/roteiro/. Serve para conferir o roteiro e para mostrar a tela nova antes da publicação. Só local.
import { mkdirSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { sql } from '../../tests/apoio.mjs';
import { DESKTOP, IPHONE, entrarNoApp, fecharNavegador, ir, pronto, subirApp, pararApp } from '../../tests/e2e/apoio-e2e.mjs';

const pasta = resolve(import.meta.dirname, '../../saida/roteiro');
mkdirSync(pasta, { recursive: true });
// Navegador em português e no fuso do condomínio, como no celular do síndico (datas dd/mm/aaaa nos campos).
const BR = { locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };
const D2 = { ...DESKTOP, ...BR, deviceScaleFactor: 2 };
let n = 0;
async function foto(pg, nome, { inteira = false } = {}) {
  await pg.waitForTimeout(250);
  const arq = join(pasta, `${String(++n).padStart(2, '0')}-${nome}.png`);
  // Na captura da página inteira, a barra de atalhos (fixa no rodapé da tela) vai para o fim da página.
  const estilo = inteira ? await pg.addStyleTag({ content: '.atalhos { position: static !important; }' }) : null;
  await pg.screenshot({ path: arq, fullPage: inteira });
  await estilo?.evaluate((e) => e.remove());
  console.log('captura:', arq);
}
const docPorNome = (nome) => sql(`select d.id from public.m360_documentos d join public.m360_arquivos a on a.id = d.arquivo_id where a.nome_original = '${nome}'`);
async function preencher(pg, idDoc, campos) {
  await ir(pg, `#/documento/${idDoc}?manual=1`);
  for (const [k, v] of Object.entries(campos)) {
    const sel = `[data-teste="campo-${k}"]`;
    if (['tipo', 'setor', 'forma'].includes(k)) await pg.selectOption(sel, v); else await pg.fill(sel, v);
  }
}

await subirApp();
try {
  // 1. Central (desktop e iPhone, tema escuro no iPhone)
  let pg = await entrarNoApp('sindico', D2);
  await foto(pg, 'central-desktop', { inteira: true });
  const cel = await entrarNoApp('sindico', { ...IPHONE, ...BR }, { tema: 'escuro' });
  await foto(cel, 'central-iphone-escuro', { inteira: true });
  await cel.context().close();

  // 2. Documentos a classificar
  await ir(pg, '#/s/administrativo?aba=fila');
  await foto(pg, 'a-classificar');

  // 3. Pix da serralheria (02/12), preenchido à mão (sem IA no ambiente local) → casa com a nota de 29/11
  await preencher(pg, docPorNome('pix-serralheria.png'), { tipo: 'comprovante_pix', setor: 'manutencoes', favorecido_nome: 'Serralheria Fictícia',
    favorecido_doc: '50.505.050/0001-07', data_pagamento: '2026-12-02', hora_pagamento: '09:00', valor_centavos: '800,00' });
  await foto(pg, 'conferencia-lado-a-lado', { inteira: true });
  await pg.click('[data-teste="salvar-conferencia"]');
  await pg.waitForSelector('[data-teste="resultado-conferencia"]');
  await foto(pg, 'pix-serralheria-vinculado');

  // 4. Gastos e comprovantes do mês
  await ir(pg, '#/gastos');
  await foto(pg, 'gastos-do-mes', { inteira: true });

  // 5. Prévia do fechamento de novembro
  await ir(pg, '#/fechamento');
  await foto(pg, 'previa-fechamento', { inteira: true });

  // 6. Fechar com justificativas → PDF do conselho e ZIP da administradora
  const just = pg.locator('[data-teste="justificativa"]');
  await just.nth(0).fill('O jardineiro emite a nota até o dia 10.');
  await just.nth(1).fill('A padaria enviará o cupom fiscal por e-mail.');
  await pg.click('[data-teste="confirmar-fechamento"]');
  await foto(pg, 'confirmacao-fechamento');
  await pg.click('.modal button.primario');
  await pg.waitForSelector('[data-teste="baixar-zip"]', { timeout: 60000 });
  await foto(pg, 'caixa-fechado');
  const [dz] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-teste="baixar-zip"]')]);
  const zip = join(pasta, dz.suggestedFilename()); copyFileSync(await dz.path(), zip);
  const [dp] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-teste="baixar-pdf"]')]);
  const pdf = join(pasta, dp.suggestedFilename()); copyFileSync(await dp.path(), pdf);
  execFileSync('pdftoppm', ['-png', '-r', '110', '-f', '1', '-l', '1', pdf, join(pasta, `${String(++n).padStart(2, '0')}-pdf-conselho-p1`)]);
  console.log('entregas:', zip, pdf);

  // 7. Dezembro: a nota do jardineiro (emitida 24/11) chega e regulariza a pendência; novembro não muda
  await preencher(pg, docPorNome('nota-jardim.png'), { tipo: 'nota_fiscal', setor: 'manutencoes', emitente_nome: 'Jardinagem Fictícia',
    emitente_doc: '20.202.020/0001-52', data_emissao: '2026-11-24', valor_centavos: '350,00', numero_nota: '15' });
  await pg.click('[data-teste="salvar-conferencia"]');
  await pg.waitForSelector('[data-teste="resultado-conferencia"]');
  await ir(pg, '#/s/financeiro?aba=pendencias');
  await foto(pg, 'pendencias-depois-da-nota', { inteira: true });
  await ir(pg, '#/s/financeiro?aba=fechamentos');
  await foto(pg, 'fechamentos');

  // 8. Pix de 25/11 achado depois do fechamento → revisão; trava o próximo fechamento até ser resolvido
  await preencher(pg, docPorNome('pix-chaveiro.png'), { tipo: 'comprovante_pix', setor: 'administrativo', favorecido_nome: 'Chaveiro Fictício',
    favorecido_doc: '60.606.060/0001-84', data_pagamento: '2026-11-25', hora_pagamento: '14:00', valor_centavos: '60,00' });
  await pg.click('[data-teste="salvar-conferencia"]');
  await pg.waitForSelector('[data-teste="resultado-conferencia"]');
  await foto(pg, 'pix-retroativo-em-revisao');
  await ir(pg, '#/fechamento');
  await foto(pg, 'fechamento-travado-pela-revisao');
  await ir(pg, '#/s/financeiro?aba=revisao');
  await pg.click('[data-teste="lancar-retroativo"]');
  await pg.fill('.modal textarea', 'Comprovante achado depois do fechamento; lançado em dezembro.');
  await foto(pg, 'lancar-no-caixa-aberto');
  await pg.click('.modal button.primario');
  await pg.waitForSelector('text=Nada para revisar.');
  await ir(pg, '#/s/financeiro?aba=caixa');
  await foto(pg, 'caixa-de-dezembro', { inteira: true });
  console.log('total de novembro preservado:', sql(`select total_centavos from public.m360_fechamentos`));
  await pg.context().close();
} finally {
  await fecharNavegador();
  pararApp();
}
