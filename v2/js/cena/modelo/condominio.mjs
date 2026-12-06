// Monta o Spazio Montero inteiro na cena: terreno e entorno, garagens cobertas, áreas comuns e os quatro blocos.
// Organização da cena (nomes estáveis): terreno / garagens / comuns / torres / paisagismo. As regiões de toque
// (unidades, setores) NÃO são geometria renderizável: saem como âncoras em `resumo`.
import * as THREE from 'three';
import { biblioteca } from './materiais.mjs';
import { criarRelevo } from './geo.mjs';
import { montarTerreno } from './terreno.mjs';
import { montarGaragens } from './garagens.mjs';
import { montarComuns } from './comuns.mjs';
import { montarTorres } from './torres.mjs';
import { montarPaisagismo } from './paisagismo.mjs';
import { montarAcessos } from './acessos.mjs';
import { montarLazer } from './lazer.mjs';

// Cores observadas nas fotos de 2023 (FOT) — conferir com o vídeo do drone quando chegar.
export const CORES = {
  fachada: '#d9d3c6', faixa: '#8a7a69', concreto: '#a29f98', piso: '#9d978d', telha: '#b9bcbd',
  estrutura: '#a7adb3', esquadria: '#ecece8', gradil: '#26282a',
};

export function montarCondominio(cena, dados, { tema, luz }) {
  const m = biblioteca(dados.cores ?? CORES, luz.ambiente);
  const relevo = criarRelevo(dados.niveis, dados.sistema.cota_referencia);
  cena.userData.fundo = luz.fundo; // [topo, base] em sRGB
  const partes = [montarTerreno(dados, relevo, m), montarGaragens(dados, relevo, m), montarComuns(dados, relevo, m), montarTorres(dados, relevo, m), montarPaisagismo(dados, relevo, m),
    montarAcessos(dados, relevo, m), montarLazer(dados, relevo, m)];
  for (const p of partes) cena.add(p.grupo);
  const [, garagens, , torres] = partes;
  const cobertura = partes.flatMap((p) => p.cobertura ?? []);
  return {
    relevo, materiais: m,
    sombraPadrao: { centro: new THREE.Vector3(44.3, 0, -55), raio: 95 },
    resumo: {
      tema,
      cobertura,
      contagem: cobertura.reduce((c, i) => { const k = String(i.status).split(' ')[0]; c[k] = (c[k] ?? 0) + 1; return c; }, {}),
      ancorasCobertura: garagens.ancoras,
      torres: torres.torres.map((t) => ({ id: t.id, bloco: t.bloco, tipo: t.tipo, rotacao: t.rotacao })),
      unidades: torres.unidades.length,
      triangulos: contarTriangulos(cena),
    },
    torres: torres.torres,
    ancoras: { cobertura: garagens.ancoras, unidades: torres.unidades },
  };
}

function contarTriangulos(cena) {
  let n = 0;
  cena.traverse((o) => { if (o.isMesh) { const g = o.geometry; n += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  return Math.round(n);
}
