// Cenas de estúdio dos setores (campanha de produto). Cada setor tem um protagonista tridimensional sobre um fundo
// infinito na sua cor de ambientação, com luz de estúdio, e duas coisas que o renderizador pede:
//   montarEstudio(cena, { setor, tema, renderer, dados })  → { luz, sombraPadrao, antesDoQuadro, resumo }
//   poseEstudio(setor, t, formato, aspecto, variante)       → pose da câmera no instante t (0..1)
// variante undefined = CHEGADA do setor (~1,2 s; t = 1 é o repouso, nítido e estável);
// variante 'fecho' (só manutenções) = passagem Manutenções → Obras: do repouso ao close da seção em I do perfil.
//
//   administrativo  nota fiscal (cupom térmico fictício) que ganha nitidez e se encaixa no arquivo do mês
//   financeiro      pasta do mês que abre em profundidade; as camadas dão lugar aos comprovantes de pagamento e a
//                   capa, deitada, mostra o índice dos pagamentos do mês (tudo fictício)
//   manutencoes     chave combinada, parafusos, porcas e arruelas sobre uma barra do perfil I da cobertura das vagas;
//                   no fecho a barra sobe, assume o caimento da viga real e a câmera termina no close da seção em I
//                   igual ao de Obras (tomadas.mjs, obras-revelar t = 0)
import * as THREE from 'three';
import { montarSet } from './pecas/estudio.mjs';
import { carregarFontes, contarTriangulos } from './pecas/comum.mjs';
import * as administrativo from './pecas/administrativo.mjs';
import * as financeiro from './pecas/financeiro.mjs';
import * as manutencoes from './pecas/manutencoes.mjs';

await carregarFontes(); // os textos impressos (etiquetas, cupom, comprovantes) usam as fontes do app

// Cores do condomínio (a da estrutura metálica vale para o perfil de Manutenções, que casa com a viga das garagens).
// No render e no modo 3D o módulo já está carregado; se não carregar, a peça usa a cor de reserva.
let CORES_CONDOMINIO = null;
try { ({ CORES: CORES_CONDOMINIO } = await import('./modelo/condominio.mjs')); } catch { /* cor de reserva */ }

export const SETORES_ESTUDIO = ['administrativo', 'financeiro', 'manutencoes'];
const CENAS = { administrativo, financeiro, manutencoes };

export function montarEstudio(cena, { setor, tema = 'claro', renderer, dados }) {
  const def = CENAS[setor];
  if (!def) throw new Error(`setor sem estúdio: ${setor}`);
  const set = montarSet(cena, { setor, tema, renderer, ...def.ESTUDIO });
  const cores = dados?.cores ?? CORES_CONDOMINIO ?? {}; // mesma prioridade de montarCondominio (dados.cores ?? CORES)
  const peca = def.montar({ tema, set, dados, cores });
  cena.add(peca.grupo);
  const cobertura = [
    { id: `estudio-${setor}`, nome: `Estúdio do setor ${setor} (fundo infinito, luz de campanha)`, status: 'sem_fonte', fonte: '—', obs: 'cena gráfica de campanha; não representa o condomínio' },
    ...(peca.cobertura ?? []),
  ];
  return {
    luz: set.luz,
    sombraPadrao: def.SOMBRA,
    antesDoQuadro(o, p) {
      const variante = o.tomada?.split('-')[2];
      peca.animar(o.t ?? 1, variante, { o, p, luz: set.luz });
    },
    resumo: {
      tema, setor, cobertura,
      contagem: cobertura.reduce((c, i) => { c[i.status] = (c[i.status] ?? 0) + 1; return c; }, {}),
      triangulos: contarTriangulos(cena),
      ...(peca.resumo ?? {}),
    },
  };
}

export function poseEstudio(setor, t, formato = 'retrato', aspecto = 3 / 4, variante) {
  const def = CENAS[setor];
  if (!def) throw new Error(`setor sem estúdio: ${setor}`);
  return def.pose(Math.min(1, Math.max(0, t)), formato === 'paisagem' ? 'paisagem' : 'retrato', aspecto, variante);
}


