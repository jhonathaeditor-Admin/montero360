// Plano do chão pela implantação detalhada (F01): cada polígono da prancha vira um "piso" com material, tipo e uma
// função de NÍVEL (y absoluto em metros) — o relevo das cotas de nível mais o desnível da classe (meio-fio de 15 cm,
// grama 3 cm abaixo do passeio, patamar das entradas, rampas, deck plano). Terreno, muros, edificações comuns e lazer
// consultam o mesmo plano: nada flutua nem fica enterrado porque todos leem o nível do mesmo lugar.
import { limpar, semEspinhos, areaPoli, centroide, indice, dentroPoli } from './malhas.mjs';

/** Desníveis (m) sobre o relevo. O relevo (geo.criarRelevo) é a superfície das vias; o resto se apoia nela. */
export const DESNIVEL = {
  via: 0, passeio: 0.15, patamar: 0.25, verde: 0.12, canteiro: 0.1, guia: 0.16, guiaRebaixada: 0.03,
  deck: 0.2, playground: 0.17, edificio: 0.17, base: -0.03,
};

// classe da F01 → [tipo, material]. Tipos sem piso próprio: 'torre' (agente das torres), 'edificio' (comuns.mjs),
// 'piscina' (lazer.mjs), 'rua' (o leito é procedural em terreno.mjs).
const CLASSES = {
  via_interna: ['via', 'asfalto'], vaga: ['via', 'asfalto'],
  calcada_interna: ['passeio', 'passeio'], area_lazer: ['passeio', 'passeio'], rampa: ['passeio', 'passeio'],
  grama: ['verde', 'grama'], jardim: ['verde', 'grama'], canteiro: ['canteiro', 'casca'], faixa_servico: ['verde', 'grama'],
  calcada_publica: ['publica', 'calcada'], meio_fio_rua: ['meioFio', 'meioFio'], rua: ['rua', null],
  deck_piscina: ['deck', 'deck'], playground: ['playground', 'borrachaPiso'], piscina: ['piscina', null],
  bicicletario: ['passeio', 'paver'],
  edificacao: ['edificio', null], lixeira: ['edificio', null], guarita: ['edificio', null], telecom: ['edificio', null],
  central_glp: ['edificio', null], bombas: ['edificio', null], caixa_dagua: ['edificio', null], outro: ['edificio', null],
};

// Patamares das entradas das torres (F01: cotas 580,10 nas pontas das rampas e 580,20 no meio, diante da porta).
const PATAMARES = new Set(['calc_int_00_b', 'calc_int_01_b', 'calc_int_02_b', 'calc_int_03_b', 'calc_int_05', 'calc_int_06_a', 'calc_int_06_b', 'calc_int_07_a', 'calc_int_07_b', 'calc_int_08']);

/**
 * Ruas além do lote (larguras PROVISÓRIAS, sem fonte): avenida em pista dupla, medidas a partir do alinhamento da frente
 * (d, para fora): passeio da F01 até 4,00, pista 7,00, canteiro central e a outra pista; Rua Almerinda com 10,00 de
 * leito a partir de X = 92,60 (meio-fio do lado do lote, F01). FOT: DJI_0569 mostra o canteiro estreito (≈ 2 m) diante
 * da entrada; 20230928_123115, mais largo e com defensa — adotados 3,00.
 */
export const AVENIDA = { dPista: 4.0, pista: 7, canteiro: 3, oposto: 3, ra: 10, xRA: 92.6 };

const memo = new WeakMap();

/**
 * @param {object} dados  condominio.json
 * @param {(x:number,z:number)=>number} relevo
 * @returns plano do chão: { pisos, achar(x,z), nivelEm(x,z), elemento(id), frente }
 */
export function planoDoChao(dados, relevo) {
  const porRelevo = memo.get(dados) ?? new Map();
  memo.set(dados, porRelevo);
  if (porRelevo.has(relevo)) return porRelevo.get(relevo);

  const els = dados.implantacao?.elementos ?? [];
  const [A, B] = dados.lote.poligono;
  const frente = eixoFrente(A, B);
  const rebaixos = els.filter((e) => e.id.startsWith('ext_guia_rebaixada')).map((e) => { const s = e.poligono.map((p) => frente.s(p)); return [Math.min(...s), Math.max(...s)]; });
  const pisos = [];
  for (const e of els) {
    if (!e.poligono) continue;
    const poli = semEspinhos(e.poligono);
    if (poli.length < 3 || Math.abs(areaPoli(poli)) < 0.02) continue;
    const [tipoBase, mat] = CLASSES[e.classe] ?? ['edificio', null];
    let tipo = tipoBase;
    if (e.classe === 'edificacao' && /^edif_T\d/.test(e.id)) tipo = 'torre';
    if (e.id === 'reserv_reuso') tipo = 'tampa'; // reservatório enterrado: piso em nível, com alçapões (lazer.mjs)
    if (e.id === 'ducha_piscina') tipo = 'deck';
    if (e.id === 'nicho_lixo') tipo = 'publica';
    if (e.id === 'chanfro_esquina') tipo = 'publica';
    const p = { id: e.id, classe: e.classe, nome: e.nome, tipo, mat: mat ?? null, poli, area: Math.abs(areaPoli(poli)), c: centroide(poli), fonte: e.fonte, status: e.status, el: e };
    if (e.id === 'ducha_piscina') p.mat = 'deck';
    if (e.id === 'nicho_lixo') p.mat = 'concreto';
    if (e.id === 'reserv_reuso') p.mat = 'concreto';
    p.nivel = funcaoNivel(p, relevo, { frente, rebaixos });
    pisos.push(p);
  }
  // rampas das entradas das torres: sobem do passeio (pontas) ao patamar (meio), no sentido do comprimento (F01)
  const rampas = pisos.filter((p) => p.classe === 'rampa');
  for (const r of rampas) {
    const par = rampas.find((o) => o !== r && o.id.slice(0, -1) === r.id.slice(0, -1));
    const xs = r.poli.map((q) => q[0]), zs = r.poli.map((q) => q[1]);
    const z0 = Math.min(...zs), z1 = Math.max(...zs), meio = par ? (par.c[1] + r.c[1]) / 2 : (z0 + z1) / 2;
    const alto = Math.abs(z0 - meio) < Math.abs(z1 - meio) ? z0 : z1, baixo = alto === z0 ? z1 : z0;
    r.nivel = (x, z) => relevo(x, z) + DESNIVEL.passeio + (DESNIVEL.patamar - DESNIVEL.passeio) * clamp01((z - baixo) / (alto - baixo));
    r.inclinada = true;
    void xs;
  }
  const idx = indice(pisos.map((p) => Object.assign(p, { poli: p.poli })), 4);
  const lote = dados.lote.poligono;
  const plano = {
    pisos, frente, rebaixos, lote, elementos: els,
    bruto: (id) => els.find((e) => e.id === id) ?? null,
    achar: (x, z) => idx.achar(x, z),
    elemento: (id) => pisos.find((p) => p.id === id),
    /** Nível do piso acabado em (x, z): o do piso que contém o ponto; fora dos pisos, o relevo (leito das vias). */
    nivelEm(x, z) { const p = idx.achar(x, z); return p && p.nivel ? p.nivel(x, z) : relevo(x, z); },
    dentroDoLote: (x, z) => dentroPoli(x, z, lote),
  };
  porRelevo.set(relevo, plano);
  return plano;
}

const clamp01 = (t) => Math.min(1, Math.max(0, t));

/** Eixo da frente (A → B): s ao longo do alinhamento, d para FORA do lote (rumo à avenida). */
export function eixoFrente(A, B) {
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L, nx = uz, nz = -ux;
  return {
    A, B, L, u: [ux, uz], n: [nx, nz],
    s: ([x, z]) => (x - A[0]) * ux + (z - A[1]) * uz,
    d: ([x, z]) => (x - A[0]) * nx + (z - A[1]) * nz,
    p: (s, d) => [A[0] + ux * s + nx * d, A[1] + uz * s + nz * d],
  };
}

function funcaoNivel(p, relevo, { frente, rebaixos }) {
  const D = DESNIVEL;
  const plano = (dy) => { const ys = p.poli.map((q) => relevo(q[0], q[1])); const y = ys.reduce((a, b) => a + b, 0) / ys.length + dy; return () => y; };
  switch (p.tipo) {
    case 'via': {
      // acessos de veículos entre o portão e a calçada: sobem do pátio (portão) ao nível do passeio no alinhamento
      if (/^acesso_(saida|entrada)$/.test(p.id)) {
        const dMin = Math.min(...p.poli.map((q) => -frente.d(q))); // distância (para dentro) do alinhamento
        const dMax = Math.max(...p.poli.map((q) => -frente.d(q)));
        void dMin;
        return (x, z) => relevo(x, z) + D.passeio * clamp01(1 - (-frente.d([x, z]) - 0.15) / Math.max(0.5, dMax - 0.45));
      }
      return (x, z) => relevo(x, z) + D.via;
    }
    case 'passeio': return (x, z) => relevo(x, z) + (PATAMARES.has(p.id) ? D.patamar : D.passeio);
    case 'verde': return (x, z) => relevo(x, z) + D.verde;
    case 'canteiro': return (x, z) => relevo(x, z) + D.canteiro;
    case 'tampa': return (x, z) => relevo(x, z) + D.verde;
    case 'deck': return plano(D.deck);
    case 'playground': return plano(D.playground);
    case 'edificio': return plano(D.edificio);
    case 'torre': return (x, z) => relevo(x, z) + D.passeio;
    case 'piscina': return plano(D.deck);
    case 'meioFio': {
      if (p.id.startsWith('ext_guia_rebaixada')) return (x, z) => relevo(x, z) + D.guiaRebaixada;
      return (x, z) => relevo(x, z) + D.guia;
    }
    case 'publica': {
      // passeio público: 15 cm sobre o leito; nas guias rebaixadas a faixa de serviço e a faixa junto ao meio-fio
      // descem até a guia (a faixa livre e a de acesso continuam planas, como pede a NBR 9050)
      return (x, z) => {
        const d = frente.d([x, z]), s = frente.s([x, z]);
        let dy = D.passeio;
        if (d > 2.2 && d < 4.2) {
          for (const [s0, s1] of rebaixos) {
            const aba = 0.6, w = clamp01(Math.min(s - (s0 - aba), (s1 + aba) - s) / aba);
            if (w > 0) dy = Math.min(dy, D.passeio - (D.passeio - D.guiaRebaixada) * clamp01((d - 2.2) / 1.7) * w);
          }
        }
        return relevo(x, z) + dy;
      };
    }
    default: return (x, z) => relevo(x, z);
  }
}
