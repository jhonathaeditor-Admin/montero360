// Gera cópias fixas (ESM, sem dependências externas) das bibliotecas usadas no navegador
// e nas Edge Functions. Rodar só quando quiser atualizar as versões: npm run vendor
// As funções importam estas cópias (e não `npm:`) para que o deploy e o ambiente local
// usem exatamente o mesmo código, sem baixar pacotes no momento da execução.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const navegador = { platform: 'browser', target: ['safari15', 'chrome100'] };
// Para as funções usa o mapeamento `browser` dos pacotes: troca os módulos do Node (não usados aqui) por versões neutras.
const funcoes = { platform: 'browser', target: ['es2022'] };

const libs = [
  { entrada: "export { createClient } from '@supabase/supabase-js';", saida: 'vendor/supabase.js', pacote: '@supabase/supabase-js', alvo: navegador },
  { entrada: "import JSZip from 'jszip'; export default JSZip;", saida: 'vendor/jszip.js', pacote: 'jszip', alvo: navegador },
  { entrada: "export { PDFDocument, StandardFonts, rgb, PageSizes } from 'pdf-lib';", saida: 'vendor/pdf-lib.js', pacote: 'pdf-lib', alvo: navegador },
  { entrada: "export { createClient } from '@supabase/supabase-js';", saida: 'supabase/functions/_vendor/supabase.js', pacote: '@supabase/supabase-js', alvo: funcoes },
  { entrada: "import Anthropic from '@anthropic-ai/sdk'; export default Anthropic;", saida: 'supabase/functions/_vendor/anthropic.js', pacote: '@anthropic-ai/sdk', alvo: funcoes },
];
for (const l of libs) {
  const versao = JSON.parse(readFileSync(`node_modules/${l.pacote}/package.json`, 'utf8')).version;
  await build({
    stdin: { contents: l.entrada, resolveDir: process.cwd(), loader: 'js' },
    bundle: true, format: 'esm', ...l.alvo,
    minify: true, outfile: l.saida, legalComments: 'eof',
    banner: { js: `/* ${l.pacote} ${versao} — cópia fixa gerada por scripts/vendor.mjs */` },
  });
  console.log('ok', l.saida, versao);
}
