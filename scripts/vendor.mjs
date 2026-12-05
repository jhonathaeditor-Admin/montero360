// Gera cópias fixas (ESM, sem dependências externas) das bibliotecas usadas no navegador.
// Rodar só quando quiser atualizar as versões: npm run vendor
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const libs = [
  { entrada: "export { createClient } from '@supabase/supabase-js';", saida: 'vendor/supabase.js', pacote: '@supabase/supabase-js' },
  { entrada: "import JSZip from 'jszip'; export default JSZip;", saida: 'vendor/jszip.js', pacote: 'jszip' },
  { entrada: "export { PDFDocument, StandardFonts, rgb, PageSizes } from 'pdf-lib';", saida: 'vendor/pdf-lib.js', pacote: 'pdf-lib' },
];
for (const l of libs) {
  const versao = JSON.parse(readFileSync(`node_modules/${l.pacote}/package.json`, 'utf8')).version;
  await build({
    stdin: { contents: l.entrada, resolveDir: process.cwd(), loader: 'js' },
    bundle: true, format: 'esm', platform: 'browser', target: ['safari15', 'chrome100'],
    minify: true, outfile: l.saida, legalComments: 'eof',
    banner: { js: `/* ${l.pacote} ${versao} — cópia fixa gerada por scripts/vendor.mjs */` },
  });
  console.log('ok', l.saida, versao);
}
