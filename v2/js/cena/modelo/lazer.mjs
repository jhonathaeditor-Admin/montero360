// Lazer pela implantação detalhada (F01) e pela F08: piscinas adulta (6 × 12, prof. 1,20) e infantil (6 × 2,
// prof. 0,45) recortadas no deck de 21,40 × 12,30, com pastilha azul-cobalto, borda de granito claro e a faixa de
// porcelanato amadeirado entre os tanques (FOT); gradil de 1,10 m (F08) bronze/oliva (FOT) com o portão da F01;
// ducha (provável, F01); playground/multiplay com piso de borracha (F01/FOT), gradil de 1,10 m e o brinquedo (FOT).
import * as THREE from 'three';
import { caixa } from './geo.mjs';
import { Construtor, Pecas, lin, pintarGeo, limpar, caixaEixo, cilindro, tubo, drapearGrade, areaPoli } from './malhas.mjs';
import { planoDoChao } from './chao.mjs';

/** Tanque: paredes internas e fundo em pastilha, água 8 cm abaixo do deck, borda de granito de 0,30 m. */
function tanque(pecas, poli, yD, prof) {
  const p = limpar(poli), xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const yF = yD - prof, c = new Construtor();
  // paredes internas (voltadas para dentro do tanque)
  const paredes = [[[x0, z0], [x1, z0], [0, 1]], [[x1, z0], [x1, z1], [-1, 0]], [[x1, z1], [x0, z1], [0, -1]], [[x0, z1], [x0, z0], [1, 0]]];
  for (const [a, b, n] of paredes) {
    const a0 = [a[0], yF, a[1]], b0 = [b[0], yF, b[1]], b1 = [b[0], yD, b[1]], a1 = [a[0], yD, a[1]];
    const ex = b[0] - a[0], ez = b[1] - a[1];
    if (-ez * n[0] + ex * n[1] > 0) c.quad(a0, b0, b1, a1); else c.quad(b0, a0, a1, b1);
  }
  pecas.add('pastilha', c.geometria(), drapearGrade(p, () => yF, 2));
  pecas.add('agua', drapearGrade(p, () => yD - 0.08, 2));
  // borda de granito (0,30 m) com 2 cm de saliência sobre o deck
  const b = 0.3, y = yD + 0.02;
  for (const [cx, cz, lx, lz] of [[(x0 + x1) / 2, z0 - b / 2, x1 - x0 + 2 * b, b], [(x0 + x1) / 2, z1 + b / 2, x1 - x0 + 2 * b, b], [x0 - b / 2, (z0 + z1) / 2, b, z1 - z0], [x1 + b / 2, (z0 + z1) / 2, b, z1 - z0]]) {
    pecas.add('granito', caixa(cx, yD - 0.03, cz, lx, y - yD + 0.03, lz));
  }
  return { x0, x1, z0, z1 };
}

/** Gradil (FOT: barras verticais chatas, montantes, corrimão e travessa inferior) ao longo de uma polilinha. */
function gradilLinha(pecas, linha, h, nivel, { montante = 2.0, barra = 0.11 } = {}) {
  for (let i = 0; i < linha.length - 1; i++) {
    const a = linha[i], b = linha[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.05) continue;
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], ang = Math.atan2(u[1], u[0]);
    const P = (s) => [a[0] + u[0] * s, a[1] + u[1] * s];
    const nm = Math.max(1, Math.round(L / montante));
    for (let k = 0; k <= nm; k++) { const q = P(L * k / nm); pecas.add('gradilBronze', caixaEixo(q[0], nivel(q) - 0.05, q[1], 0.05, h + 0.05, 0.05, ang)); }
    const nb = Math.floor(L / barra);
    for (let k = 1; k < nb; k++) { const q = P(L * k / nb); pecas.add('gradilBronze', caixaEixo(q[0], nivel(q) + 0.1, q[1], 0.012, h - 0.18, 0.03, ang)); }
    const c = P(L / 2), y = nivel(c);
    pecas.add('gradilBronze', caixaEixo(c[0], y + h - 0.05, c[1], L, 0.05, 0.035, ang), caixaEixo(c[0], y + 0.07, c[1], L, 0.04, 0.03, ang));
  }
}

/** Brinquedo multiplay (FOT: plástico colorido, 2 escorregadores): torres, plataformas, telhados e escorregadores. */
function multiplay(pecas, c, y, ang) {
  const R = (dx, dz) => [c[0] + dx * Math.cos(ang) - dz * Math.sin(ang), c[1] + dx * Math.sin(ang) + dz * Math.cos(ang)];
  const cor = { laranja: lin('#e8621c'), amarelo: lin('#f2c21b'), azul: lin('#1f57c4'), roxo: lin('#6b2fa3'), vermelho: lin('#c9231f') };
  const add = (g, k) => pecas.add('plastico', pintarGeo(g, cor[k]));
  for (const [dx, dz, k, hp] of [[-0.9, 0, 'laranja', 1.0], [0.9, 0.2, 'roxo', 0.8]]) {
    const p = R(dx, dz);
    for (const [ex, ez] of [[-0.45, -0.45], [0.45, -0.45], [0.45, 0.45], [-0.45, 0.45]]) { const q = R(dx + ex, dz + ez); add(cilindro(q[0], y, q[1], 0.05, hp + 1.3, 8), 'amarelo'); }
    add(caixaEixo(p[0], y + hp, p[1], 1.0, 0.08, 1.0, ang), k);
    add(caixaEixo(p[0], y + hp + 0.1, p[1], 1.0, 0.6, 0.06, ang), 'vermelho');
    const g = new THREE.ConeGeometry(0.78, 0.55, 4, 1); g.rotateY(Math.PI / 4 - ang); g.translate(p[0], y + hp + 1.55, p[1]);
    add(g.toNonIndexed(), k === 'laranja' ? 'azul' : 'amarelo');
  }
  // escorregadores
  for (const [dx, dz, s, k, hp] of [[-0.9, 0.5, 1, 'azul', 1.0], [0.9, -0.3, -1, 'vermelho', 0.8]]) {
    const a = R(dx, dz + s * 0.0), b = R(dx + s * 0.2, dz + s * 1.7);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), g = new THREE.BoxGeometry(0.5, 0.05, L);
    g.rotateX(Math.atan2(hp - 0.25, L)); g.rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2);
    g.translate((a[0] + b[0]) / 2, y + (hp + 0.25) / 2, (a[1] + b[1]) / 2);
    add(g.toNonIndexed(), k);
  }
}

export function montarLazer(dados, relevo, m) {
  const grupo = new THREE.Group(); grupo.name = 'lazer';
  const cobertura = [];
  const plano = planoDoChao(dados, relevo);
  const pecas = new Pecas('lazer');
  const E = (id) => plano.elemento(id);
  const el = (id) => (dados.implantacao?.elementos ?? []).find((e) => e.id === id);

  const deck = E('deck_piscina_a') ?? E('deck_piscina_b');
  if (deck) {
    const yD = deck.nivel(...deck.c);
    const ad = E('piscina_adulto'), inf = E('piscina_infantil');
    const A = ad ? tanque(pecas, ad.poli, yD, 1.2) : null;
    const I = inf ? tanque(pecas, inf.poli, yD, 0.45) : null;
    if (A && I) {
      // faixa amadeirada entre os tanques (FOT: vista aérea e foto do deck)
      pecas.add('madeira', drapearGrade([[A.x0 - 0.3, I.z1 + 0.3], [A.x1 + 0.3, I.z1 + 0.3], [A.x1 + 0.3, A.z0 - 0.3], [A.x0 - 0.3, A.z0 - 0.3]], () => yD + 0.012, 2));
      // escada inox no canto indicado na F01 (X 76,1–77,1; Z −76,8…−73,4)
      for (const x of [76.35, 76.85]) {
        pecas.add('galvanizado', tubo([x, yD - 1.0, A.z1 - 0.18], [x, yD + 0.75, A.z1 - 0.18], 0.022), tubo([x, yD + 0.75, A.z1 - 0.18], [x, yD + 0.75, A.z1 + 0.25], 0.022), tubo([x, yD + 0.75, A.z1 + 0.25], [x, yD, A.z1 + 0.25], 0.022));
      }
      for (let k = 1; k <= 3; k++) pecas.add('galvanizado', caixa(76.6, yD - 0.3 * k, A.z1 - 0.15, 0.5, 0.03, 0.08));
    }
    cobertura.push(
      { zona: 'lazer', id: 'piscinas', ids: ['piscina_adulto', 'piscina_infantil'], nome: 'Piscinas adulta (6,00 × 12,00, prof. 1,20) e infantil (6,00 × 2,00, prof. 0,45)', status: 'confirmado', fonte: 'F01 (polígonos) + F08 (profundidades) + FOT (placa: 1,2 / 0,45 m)', obs: 'pastilha azul-cobalto e borda de granito claro (FOT); água 8 cm abaixo do deck estimada' },
      { zona: 'lazer', id: 'deck', ids: ['deck_piscina_a', 'deck_piscina_b'], nome: 'Deck da piscina (21,40 × 12,30) em placas bege', status: 'confirmado', fonte: 'F01 + F08 + FOT', obs: 'paginação 60 × 60 estimada; deck plano 20 cm acima do relevo' },
      { zona: 'lazer', id: 'faixa-amadeirada', nome: 'Faixa de porcelanato amadeirado entre os tanques', status: 'confirmado', fonte: 'FOT (aérea 20230929-150519 e foto do deck)', obs: 'largura = espaço entre os tanques na F01' },
      { zona: 'lazer', id: 'escada-piscina', nome: 'Escada inox da piscina adulta', status: 'provisorio', fonte: 'F01 (posição) + FOT (escada inox)', obs: 'forma simplificada' },
    );
    // gradil de 1,10 m (F08) na linha da F01, com o portão de 1,25 m
    const g = el('gradil_piscina');
    const nivel = (q) => plano.nivelEm(q[0], q[1]);
    if (g) gradilLinha(pecas, g.linha, 1.1, nivel);
    const pt = el('portao_piscina');
    if (pt) {
      const [a, b] = pt.linha;
      gradilLinha(pecas, [[a[0], a[1] - 0.05], [b[0], b[1] + 0.05]], 1.1, nivel, { montante: 1.2 });
    }
    cobertura.push({ zona: 'lazer', id: 'gradil-piscina', ids: ['gradil_piscina', 'portao_piscina'], nome: 'Gradil da piscina (1,10 m) com portão de 1,25 m', status: 'confirmado', fonte: 'F01 (linha e portão) + F08 (1,10) + FOT (bronze/oliva, barras chatas)', obs: 'a F01 assume 1,20; usada a altura escrita na F08' });
    // ducha (F01: símbolo provável; FOT: coluna revestida de pastilha azul)
    const du = E('ducha_piscina');
    if (du) {
      const [x, z] = du.c;
      pecas.add('pastilha', caixa(x + 0.2, yD, z, 0.3, 2.2, 0.3));
      pecas.add('galvanizado', tubo([x + 0.05, yD + 2.05, z], [x - 0.3, yD + 2.05, z], 0.02), cilindro(x - 0.32, yD + 1.98, z, 0.09, 0.05, 10));
      cobertura.push({ zona: 'lazer', id: 'ducha', ids: ['ducha_piscina'], nome: 'Ducha junto à piscina infantil', status: 'provisorio', fonte: 'F01 (símbolo) + FOT (coluna de pastilha azul)', obs: 'forma e altura estimadas' });
    }
  }

  // playground / multiplay (F01: 4,61 × 8,10; F08: guarda-corpo 1,10); o "multiplay" do app de vagas está deslocado
  const pg = E('playground');
  if (pg) {
    const p = limpar(pg.poli), y = pg.nivel(...pg.c);
    const nivel = () => y;
    const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    // portão de 1,00 m na face voltada para o passeio (oeste), como na foto (posição estimada)
    const zp = (z0 + z1) / 2;
    gradilLinha(pecas, [[x0, zp - 0.5], [x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, zp + 0.5]], 1.1, nivel);
    gradilLinha(pecas, [[x0 + 0.03, zp - 0.48], [x0 + 0.03, zp + 0.48]], 1.1, nivel, { montante: 1 });
    multiplay(pecas, [(x0 + x1) / 2 + 0.3, zp + 0.6], y, Math.PI / 2);
    // banco plástico colorido (FOT)
    pecas.add('plastico', pintarGeo(caixaEixo(x0 + 0.8, y + 0.4, z0 + 1.2, 1.4, 0.06, 0.35, Math.PI / 2), lin('#6b2fa3')));
    for (const dz of [-0.55, 0.55]) pecas.add('plastico', pintarGeo(caixaEixo(x0 + 0.8, y, z0 + 1.2 + dz, 0.3, 0.4, 0.3, Math.PI / 2), lin('#1f57c4')));
    cobertura.push(
      { zona: 'lazer', id: 'playground', ids: ['playground'], nome: 'Playground (polígono da F01) com piso de borracha e gradil de 1,10 m', status: 'confirmado', fonte: 'F01 + F08 + FOT', obs: 'posição pela F01 (o app de vagas está deslocado ~1,6 m em X e 3 m em Z); portão: posição estimada' },
      { zona: 'lazer', id: 'multiplay-brinquedo', nome: 'Brinquedo multiplay e banco (plástico colorido)', status: 'provisorio', fonte: 'FOT (04/20230928_112912)', obs: 'forma simplificada; cores da foto' },
    );
  }
  pecas.montar(grupo, m, { semSombra: ['agua'], nomes: { gradilBronze: 'lazer-gradis', agua: 'lazer-piscina', pastilha: 'lazer-piscina-pastilha' } });
  void areaPoli;
  return { grupo, cobertura };
}
