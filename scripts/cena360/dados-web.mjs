// Copia para o app (v2/cena/dados/condominio.json) só o que o navegador precisa para o 3D interativo e para as regiões
// de toque do Jurídico: geometria derivada (externa e das duas salas de destino), em metros, com o código da fonte de cada item. Ficam de fora os
// caminhos de arquivo das fontes, observações longas e qualquer referência às pastas privadas.
//   node scripts/cena360/dados-web.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const RAIZ = new URL('../../', import.meta.url).pathname;
const d = JSON.parse(readFileSync(RAIZ + 'scripts/cena360/dados/condominio.json', 'utf8'));
const limpar = (o) => JSON.parse(JSON.stringify(o, (k, v) => (['arquivo', 'cota_fonte', 'obs', 'fonte_principal'].includes(k) ? undefined : v)));
const web = {
  versao: d.versao, norte: d.norte,
  sistema: { unidade: d.sistema.unidade, eixos: d.sistema.eixos, cota_referencia: d.sistema.cota_referencia, azimute_cima_folha: d.sistema.azimute_cima_folha },
  fontes: Object.fromEntries(Object.entries(d.fontes).map(([k, f]) => [k, { prancha: f.prancha, conteudo: f.conteudo }])),
  lote: d.lote, torres: d.torres, torre_tipos: d.torre_tipos, unidades: d.unidades,
  vagas: d.vagas, fileiras: d.fileiras, motos: d.motos, visitantes: d.visitantes, areas: d.areas, niveis: d.niveis, muros: d.muros,
  cobertura_vagas: { existe: d.cobertura_vagas.existe, fonte: d.cobertura_vagas.fonte, parametros: d.cobertura_vagas.parametros, parametros_status: d.cobertura_vagas.parametros_status },
  implantacao: d.implantacao ? { sistema: d.implantacao.sistema, lote: d.implantacao.lote, elementos: d.implantacao.elementos } : undefined,
  // salas com interior (Administração; antiga TELECOM = base da zeladora): geometria e código da fonte, sem arquivos
  salas: d.salas,
};
const saida = limpar(web);
const texto = JSON.stringify(saida);
if (/drive\.google|fontes-privadas|saida\//i.test(texto)) throw new Error('dados-web: referência privada encontrada — revise o filtro');
mkdirSync(RAIZ + 'v2/cena/dados', { recursive: true });
writeFileSync(RAIZ + 'v2/cena/dados/condominio.json', texto);
console.log(`v2/cena/dados/condominio.json: ${(texto.length / 1024).toFixed(0)} KB`);
