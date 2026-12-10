// Monta o Spazio Montero inteiro na cena: terreno e entorno, garagens cobertas, áreas comuns e os quatro blocos.
// Organização da cena (nomes estáveis): terreno / garagens / comuns / torres / paisagismo / salas / bancada-peca.
// As regiões de toque (unidades, setores) NÃO são geometria renderizável: saem como âncoras em `resumo`.
import * as THREE from 'three';
import { biblioteca } from './materiais.mjs';
import { criarRelevo } from './geo.mjs';
import { montarTerreno } from './terreno.mjs';
import { montarGaragens } from './garagens.mjs';
import { montarComuns, coresFachada } from './comuns.mjs';
import { montarSalas } from './salas.mjs';
import { montarBancada } from './bancada.mjs';
import { planoDoChao } from './chao.mjs';
import { montarTorres } from './torres.mjs';
import { montarPaisagismo } from './paisagismo.mjs';
import { montarAcessos } from './acessos.mjs';
import { montarLazer } from './lazer.mjs';
import { montarEntorno } from './entorno.mjs';

// Cores observadas nas fotos de 2023 (FOT); as que o ensaio de drone de 08/12/2026 mediu (DRN: telha branca das
// coberturas das vagas, fibrocimento dos telhados, grama, terra, deck, vidro das placas solares) entram por cima.
export const CORES = {
  fachada: '#d9d3c6', faixa: '#8a7a69', concreto: '#a29f98', piso: '#9d978d', telha: '#b9bcbd',
  estrutura: '#a7adb3', esquadria: '#ecece8', gradil: '#26282a',
};

export function montarCondominio(cena, dados, { tema, luz, interativo = false }) {
  const { nota, ...medidas } = dados.drone?.cores_modelo ?? {};
  const m = biblioteca(dados.cores ?? { ...CORES, ...medidas }, luz.ambiente);
  const relevo = criarRelevo(dados.niveis, dados.sistema.cota_referencia);
  cena.userData.fundo = luz.fundo; // [topo, base] em sRGB
  const partes = [montarTerreno(dados, relevo, m), montarGaragens(dados, relevo, m), montarComuns(dados, relevo, m), montarTorres(dados, relevo, m), montarPaisagismo(dados, relevo, m),
    montarAcessos(dados, relevo, m), montarLazer(dados, relevo, m), montarEntorno(dados, relevo, m)];
  const [, garagens, , torres] = partes;
  // interiores da Administração e da base da zeladora (destinos das chegadas) e a peça da bancada (Manutenções → Obras)
  // interativo (3D em alta): luzes das salas no shader do interior, sem PointLights com sombra (ver salas.mjs)
  const salas = montarSalas(dados, planoDoChao(dados, relevo), m, { tema, cores: coresFachada(), ancoras: garagens.ancoras, luzesReais: !interativo });
  const bancada = dados.salas?.zeladoria ? montarBancada({ piso: dados.salas.zeladoria.piso_y, m, ambiente: luz.ambiente, tema, interativo, gancho: salas?.gancho }) : null;
  if (salas) partes.push(salas);
  if (bancada) partes.push(bancada);
  for (const p of partes) cena.add(p.grupo);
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
    salas: salas?.salas ?? null,
    /** Antes de cada quadro: portas das salas (p.portas = { id: fração }) e a luz de trabalho da bancada (p.luzTrabalho). */
    antesDoQuadro(o, p) {
      salas?.antesDoQuadro(o, p);
      bancada?.ajustar({ tema, fecho: Number(p?.luzTrabalho ?? 0) || 0 });
    },
    /** Entre as passadas do acumulador: as luzes dos painéis percorrem a área do painel (sombra macia). */
    antesDaPassada(i, n, rot) { salas?.antesDaPassada(i, n, rot); },
  };
}

function contarTriangulos(cena) {
  let n = 0;
  cena.traverse((o) => { if (o.isMesh) { const g = o.geometry; n += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  return Math.round(n);
}
