// Copia para o app (v2/cena/dados/condominio.json) só o que o navegador precisa para o 3D interativo e para as regiões
// de toque do Jurídico: geometria derivada (externa e das duas salas de destino), em metros, com o código da fonte de cada item. Ficam de fora os
// caminhos de arquivo das fontes, observações longas e qualquer referência às pastas privadas.
//   node scripts/cena360/dados-web.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const RAIZ = new URL('../../', import.meta.url).pathname;
const d = JSON.parse(readFileSync(RAIZ + 'scripts/cena360/dados/condominio.json', 'utf8'));

// Nos textos que vão para o navegador (status, divergências, fonte da mobília) a fonte aparece só pelo CÓDIGO
// (FOT = fotos, SIN = material enviado pelo síndico): nunca o nome do arquivo da foto, da vista ou do modelo enviado.
// Identificadores de foto: arquivo com extensão (adm.jpg, 03/01.jpg), nome de câmera (IMG_1234, DJI_0001,
// 20230105_101500) ou número solto de 2 ou 6 algarismos (07, 110943); anos (4 algarismos) não são identificadores.
const ID_FOTO = String.raw`(?:[\w/-]+\.(?:jpe?g|png|webp|heic|tiff?)|(?:IMG|DJI|PXL|DSC)_\d+|\d{8}_\d{6}|\d{6}(?!\d)|\d{2}(?![\d,.]))`;
const IDS = String.raw`${ID_FOTO}(?:\s*,\s*${ID_FOTO})*(?:\s+e\s+${ID_FOTO})?`;
const LISTA_FOTOS = String.raw`(?:\(${IDS}\)|${IDS})`; // "(adm.jpg)" ou "150625, 110943 e 07"
const CODIGOS = [
  // o modelo 3D do síndico: sem o título do arquivo e sem a data do envio (o código SIN já diz de onde veio)
  [/(modelo 3D)\s+"[^"]*"/g, '$1'],
  [/\s+enviad[oa] pelo síndico(?:\s+em\s+\d{1,2}\/\d{1,2}\/\d{2,4})?/g, ''],
  // vistas (capturas) do modelo do síndico
  [new RegExp(String.raw`\bvistas?\s+${LISTA_FOTOS}`, 'g'), (m) => (m.startsWith('vistas') ? 'vistas SIN' : 'vista SIN')],
  // "foto adm.jpg", "pela foto (adm.jpg)", "fotos 150625, 110943 e 07", "FOT 07.jpg"
  [new RegExp(String.raw`\b(fotos?)\s+(${LISTA_FOTOS})`, 'g'), (m, palavra, lista) => `${palavra} ${lista.startsWith('(') ? '(FOT)' : 'FOT'}`],
  [new RegExp(String.raw`\bFOT\s+${LISTA_FOTOS}`, 'g'), 'FOT'],
];
const codificar = (s) => CODIGOS.reduce((t, [re, troca]) => t.replace(re, troca), s);
// o que não pode sobrar em texto nenhum: nome de arquivo (imagem, documento, modelo), nome de câmera, foto citada pelo número
const ARQUIVO = /[\w/-]+\.(?:jpe?g|png|webp|heic|tiff?|gif|bmp|pdf|dwg|dxf|skp|glb|gltf|obj|fbx|blend|3ds|mp4|mov|docx?|xlsx?|zip)\b|\b(?:IMG|DJI|PXL|DSC|VID)_\d+|\b\d{8}_\d{6}\b|\b(?:fotos?|FOT|vistas?)\s+\(?\d{2,6}\b|modelo 3D\s+"/i;

const limpar = (o) => JSON.parse(JSON.stringify(o, (k, v) => {
  if (['arquivo', 'cota_fonte', 'obs', 'fonte_principal'].includes(k)) return undefined;
  return typeof v === 'string' ? codificar(v) : v;
}));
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
  // ensaio de drone (08/12/2026): números derivados (cores medidas, placas solares, coberturas, entorno), código DRN
  drone: d.drone,
};
const saida = limpar(web);
const texto = JSON.stringify(saida);
if (/drive\.google|fontes-privadas|saida\//i.test(texto)) throw new Error('dados-web: referência privada encontrada — revise o filtro');
// falha explícita: um texto com nome de arquivo que o filtro não soube trocar pelo código da fonte
const sobras = [];
const procurar = (o, caminho) => {
  if (typeof o === 'string') { if (ARQUIVO.test(o)) sobras.push(`${caminho}: ${o.slice(0, 120)}`); }
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) procurar(v, `${caminho}.${k}`);
};
procurar(saida, 'dados');
if (sobras.length) throw new Error(`dados-web: nome de arquivo de fonte privada no texto — troque pelo código (FOT, SIN…):\n${sobras.join('\n')}`);
mkdirSync(RAIZ + 'v2/cena/dados', { recursive: true });
writeFileSync(RAIZ + 'v2/cena/dados/condominio.json', texto);
console.log(`v2/cena/dados/condominio.json: ${(texto.length / 1024).toFixed(0)} KB`);
