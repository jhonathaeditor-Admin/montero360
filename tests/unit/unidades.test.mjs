// Cadastro das 256 unidades e regiões de seleção (mesma identificação para toque, busca, ficha e histórico).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { regioesDasUnidades, localizar, paraMundo, facesLocais, regioesLocais, arestas, voltadaPara, facesVisiveis, contornoDaUniao, contornosDaUniao,
  areaPoligono, oclusoresDaCena, recortarFaces, pontoVisivel, baseDaTorre } from '../../v2/js/cena/unidades.mjs';
import { projetor } from '../../v2/js/cena/projecao.mjs';
import * as THREE from 'three';
import { montarGaragens } from '../../v2/js/cena/modelo/garagens.mjs';
import { criarRelevo } from '../../v2/js/cena/modelo/geo.mjs';

const dados = JSON.parse(readFileSync(new URL('../../v2/cena/dados/condominio.json', import.meta.url), 'utf8'));
const regioes = regioesDasUnidades(dados);

test('256 unidades, ids únicos, 101 a 808 em cada bloco', () => {
  assert.equal(dados.unidades.length, 256);
  assert.equal(new Set(dados.unidades.map((u) => u.id)).size, 256);
  for (const b of [1, 2, 3, 4]) {
    const aptos = dados.unidades.filter((u) => u.bloco === b).map((u) => Number(u.apto)).sort((x, y) => x - y);
    const esperado = []; for (let p = 1; p <= 8; p++) for (let f = 1; f <= 8; f++) esperado.push(p * 100 + f);
    assert.deepEqual(aptos, esperado, `bloco ${b}`);
  }
});

test('busca: bloco + apartamento → a mesma unidade; inexistente → nada', () => {
  assert.equal(localizar(regioes, 3, '304').id, 'B3-304');
  assert.equal(localizar(regioes, 'B3', '0304').id, 'B3-304');
  assert.equal(localizar(regioes, '4', '305').id, 'B4-305');
  assert.equal(localizar(regioes, 3, '909'), null);
  assert.equal(localizar(regioes, 5, '101'), null);
  assert.equal(localizar(regioes, 1, '100'), null);
});

test('face: finais pares na Fachada 01 (entrada), ímpares nos fundos; T04 girada 180° (nenhuma espelhada)', () => {
  const r = Object.fromEntries(regioes.map((u) => [u.id, u]));
  // T01–T03: Fachada 01 voltada para +X (leste da prancha); T04: para −X (F02, mapa chave)
  for (const b of [1, 2, 3]) { assert.equal(r[`B${b}-304`].normal[0], 1); assert.equal(r[`B${b}-305`].normal[0], -1); }
  assert.equal(r['B4-304'].normal[0], -1); assert.equal(r['B4-305'].normal[0], 1);
  // finais 01/02 ficam na mesma ponta; na T04 essa ponta é a de Z menor (girada)
  assert.ok(r['B3-101'].centro[2] > r['B3-107'].centro[2]);
  assert.ok(r['B4-101'].centro[2] < r['B4-107'].centro[2]);
  // a unidade fica na faixa do seu pavimento (piso a cada 2,70 m)
  for (const id of ['B1-101', 'B2-808', 'B3-405', 'B4-602']) {
    const u = r[id], t = dados.torres.find((x) => x.bloco === u.bloco);
    const base = paraMundo(t, [0, 0, 0])[1], piso = 0.1 + (u.pavimento - 1) * 2.7;
    assert.ok(u.centro[1] > base + piso && u.centro[1] < base + piso + 2.7, id);
  }
  // pontas: 01/02/07/08 têm também a empena
  assert.ok(r['B2-101'].quads.length > r['B2-103'].quads.length);
});

test('regiões dentro do contorno da torre (no plano da fachada) e sem sobreposição entre unidades vizinhas', () => {
  for (const u of regioes) for (const q of u.quads) for (const p of q) {
    const t = dados.torres.find((x) => x.bloco === u.bloco);
    assert.ok(Math.abs(p[0] - t.x) <= 6.1 + 1e-6 && Math.abs(p[2] - t.z) <= 20.39, `${u.id} fora da caixa da torre`);
  }
  const a = regioes.find((u) => u.id === 'B3-304'), b = regioes.find((u) => u.id === 'B3-306');
  const zs = (u) => u.quads.flatMap((q) => q.map((p) => p[2]));
  assert.ok(Math.max(...zs(a)) <= Math.min(...zs(b)) + 1e-6 || Math.max(...zs(b)) <= Math.min(...zs(a)) + 1e-6);
});

test('projeção: o alvo da câmera cai no centro do quadro (menos o descentramento da lente)', () => {
  const pose = { pos: [100, 20, 0], alvo: [50, 10, -30], fov: 40, desvio: [0.05, -0.1] };
  const [u, v, z] = projetor(pose, 0.75)(pose.alvo);
  assert.ok(Math.abs(u - (0.5 - 0.05)) < 1e-9 && Math.abs(v - (0.5 + 0.1)) < 1e-9 && z > 0);
});

// ---------------------------------------------------------------------------------------------------------------
// Silhueta do Jurídico: faces da unidade (fachadas + retornos dos recuos) e o contorno externo da união projetada.
const unidade = (id) => dados.unidades.find((u) => u.id === id);
const tipoDe = (id) => dados.torre_tipos[dados.torres.find((t) => t.bloco === unidade(id).bloco).tipo];
const facesDe = (id) => facesLocais(tipoDe(id), unidade(id));

test('silhueta de B3-204: as duas fachadas e as faces de retorno do recuo (arestas transversais do mesmo lado)', () => {
  const f = facesDe('B3-204');
  assert.deepEqual(f.map((x) => `${x.aresta}:${x.tipo}`), ['6:fachada', '7:retorno', '8:fachada', '9:retorno']);
  const ar = arestas(tipoDe('B3-204').contorno);
  for (const x of f) {
    const e = ar[x.aresta];
    if (x.tipo === 'retorno') assert.ok(Math.abs(e.n[1]) > 0.7, 'retorno é transversal');
    // dentro do intervalo z_local da unidade e do lado da fachada de entrada (x > 0)
    for (const p of x.quad) { assert.ok(p[2] >= 1.785 - 1e-9 && p[2] <= 11.935 + 1e-9, `z ${p[2]}`); assert.ok(p[0] >= 0, 'lado da frente'); }
  }
  // as regiões de seleção (toque) são parte da silhueta
  const sel = regioesLocais(tipoDe('B3-204'), unidade('B3-204')).map((r) => r.aresta);
  assert.ok(sel.every((a) => f.some((x) => x.aresta === a)));
  // fundos (B3-203): o degrau dos fundos entra; a parede da saliência da escada (núcleo) não
  assert.deepEqual(facesDe('B3-203').map((x) => x.aresta), [30, 31, 32]);
  // ponta (B3-202): empena, paredes do recuo da ponta e o degrau da fachada. A parede lateral do recuo da ponta
  // (aresta 2, em x = +2,515) é da 202 mas olha para os fundos (−x): retorno, nunca fachada
  assert.deepEqual(facesDe('B3-202').map((x) => `${x.aresta}:${x.tipo}`), ['1:retorno', '2:retorno', '3:retorno', '4:fachada', '5:retorno', '6:fachada']);
  // idem nos fundos (B3-201: aresta 0, em x = −2,515, olha para a entrada)
  assert.deepEqual(facesDe('B3-201').filter((x) => x.tipo === 'fachada').map((x) => x.aresta), [32, 34]);
});

test('fachada sempre voltada para o lado da unidade (as paredes do recuo das pontas nunca viram alvo do outro lado)', () => {
  for (const u of dados.unidades) {
    const lado = u.face === 'frente' ? 1 : -1;
    for (const f of facesLocais(tipoDe(u.id), u)) if (f.tipo === 'fachada') assert.equal(Math.sign(f.normal[0]), lado, `${u.id}: aresta ${f.aresta}`);
  }
  // nas quatro vistas leves do Bloco 3, nenhuma unidade da face oposta tem faces "à vista" (alvos intrusos)
  const man = JSON.parse(readFileSync(new URL('../../v2/cena/manifesto.json', import.meta.url), 'utf8'));
  for (const formato of ['paisagem', 'retrato']) for (const face of ['frente', 'fundos']) {
    const pose = man.leve.claro[formato].poses[`juridico-ir-B3-${face}`];
    const intrusas = regioes.filter((u) => u.bloco === 3 && u.face !== face && facesVisiveis(u, pose.pos).length).map((u) => u.id);
    assert.deepEqual(intrusas, [], `${formato}/${face}`);
    // e as da face certa continuam todas à vista
    assert.equal(regioes.filter((u) => u.bloco === 3 && u.face === face && facesVisiveis(u, pose.pos).length).length, 32, `${formato}/${face}`);
  }
});

test('silhueta: nenhuma face duplicada e as vizinhas do mesmo pavimento não se sobrepõem (todas as unidades)', () => {
  const porPavimento = new Map();
  for (const u of dados.unidades) {
    const f = facesLocais(tipoDe(u.id), u);
    assert.ok(f.length >= 2, `${u.id}: ao menos duas faces`);
    assert.equal(new Set(f.map((x) => x.aresta)).size, f.length, `${u.id}: aresta repetida`);
    assert.ok(f.some((x) => x.tipo === 'fachada'), `${u.id}: sem fachada`);
    const chave = `${u.bloco}-${u.pavimento}`;
    if (!porPavimento.has(chave)) porPavimento.set(chave, []);
    porPavimento.get(chave).push(...f.map((x) => ({ id: u.id, ...x })));
  }
  // no mesmo pavimento, dois trechos da mesma aresta do contorno nunca se cruzam (no máximo encostam)
  const intervalo = (x) => { const [a, b] = x.quad; return Math.abs(a[0] - b[0]) > Math.abs(a[2] - b[2]) ? [Math.min(a[0], b[0]), Math.max(a[0], b[0])] : [Math.min(a[2], b[2]), Math.max(a[2], b[2])]; };
  for (const [chave, faces] of porPavimento) {
    for (let i = 0; i < faces.length; i++) for (let k = i + 1; k < faces.length; k++) {
      const a = faces[i], b = faces[k];
      if (a.aresta !== b.aresta) continue;
      const [a0, a1] = intervalo(a), [b0, b1] = intervalo(b);
      assert.ok(Math.min(a1, b1) - Math.max(a0, b0) <= 1e-6, `${chave}: ${a.id} e ${b.id} sobrepostas na aresta ${a.aresta}`);
    }
  }
  // B3-204 × B3-202 e B3-204 × B3-206: nenhuma aresta compartilhada com área em comum
  const r = Object.fromEntries(regioes.map((u) => [u.id, u]));
  for (const [x, y] of [['B3-204', 'B3-202'], ['B3-204', 'B3-206']]) {
    const zs = (u) => u.faces.flatMap((f) => f.quad.map((p) => p[2]));
    assert.ok(Math.max(...zs(r[x])) <= Math.min(...zs(r[y])) + 1e-6 || Math.max(...zs(r[y])) <= Math.min(...zs(r[x])) + 1e-6, `${x} × ${y}`);
  }
});

test('silhueta no mundo: faces voltadas para a câmera de frente e de fundos; união projetada vira UM contorno', () => {
  const u = regioes.find((x) => x.id === 'B3-204');
  assert.equal(u.faces.length, 4);
  const t = dados.torres.find((x) => x.bloco === 3);
  // câmera na frente (x > torre), ao lado de z menor: vê as fachadas e os retornos voltados para −z
  const camFrente = [t.x + 40, u.centro[1] + 6, t.z - 10];
  const vistas = u.faces.filter((f) => voltadaPara(f, camFrente));
  assert.deepEqual(vistas.map((f) => f.tipo).sort(), ['fachada', 'fachada', 'retorno', 'retorno']);
  assert.equal(facesVisiveis(u, camFrente).length, 4);
  // câmera nos fundos: nenhuma face da 204 (frente) à vista — nem os retornos, escondidos pelo próprio bloco
  assert.equal(facesVisiveis(u, [t.x - 40, u.centro[1], t.z]).length, 0);
  // câmera na frente, do lado de z maior: os retornos (voltados para −z) ficam de costas
  assert.deepEqual(facesVisiveis(u, [t.x + 40, u.centro[1], t.z + 30]).map((f) => f.tipo), ['fachada', 'fachada']);
  // projeção de verdade (mesma câmera do quadro leve) e contorno da união: um polígono simples, sem linha interna
  const pose = { pos: camFrente, alvo: u.centro, fov: 30, desvio: [0, 0] };
  const pr = projetor(pose, 16 / 9), tela = (p) => { const [x, y] = pr(p); return [x * 1280, y * 720]; };
  const poligonos = vistas.map((f) => f.quad.map(tela));
  const c = contornoDaUniao(poligonos);
  assert.ok(c && c.length >= 4, 'um contorno');
  const somaFaces = poligonos.reduce((s, p) => s + Math.abs(areaPoligono(p)), 0), areaC = Math.abs(areaPoligono(c));
  // a união não é maior que a soma das faces (elas não se sobrepõem de frente) e cobre quase tudo (fechamento/grade)
  assert.ok(areaC <= somaFaces * 1.02 && areaC >= somaFaces * 0.95, `área ${areaC.toFixed(0)} × ${somaFaces.toFixed(0)}`);
});

test('contorno da união: trechos contíguos viram um polígono só; peças soltas ficam de fora; furo ignorado', () => {
  // dois retângulos lado a lado (a junção não aparece no contorno)
  const a = contornoDaUniao([[[0, 0], [100, 0], [100, 50], [0, 50]], [[100, 0], [160, 0], [160, 50], [100, 50]]]);
  assert.equal(a.length, 4, JSON.stringify(a));
  assert.ok(Math.abs(Math.abs(areaPoligono(a)) - 160 * 50) < 160 * 50 * 0.02);
  assert.ok(!a.some(([x]) => x > 2 && x < 158 && Math.abs(x - 100) < 2), 'sem vértice na junção');
  // degrau (recuo): 8 vértices (as quinas internas ficam), sentido horário na tela, começa pelo ponto mais alto
  const b = contornoDaUniao([[[0, 0], [100, 0], [100, 50], [0, 50]], [[100, 10], [160, 10], [160, 70], [100, 70]]]);
  assert.equal(b.length, 8, JSON.stringify(b));
  assert.ok(areaPoligono(b) > 0, 'horário');
  assert.ok(b[0][1] <= Math.min(...b.map((p) => p[1])) + 1e-9, 'começa no topo');
  // peças separadas: fica a maior
  const c = contornoDaUniao([[[0, 0], [10, 0], [10, 10], [0, 10]], [[50, 0], [80, 0], [80, 30], [50, 30]]]);
  assert.ok(c.every(([x]) => x >= 49), 'a peça maior');
  // anel (furo): só o contorno externo
  const d = contornoDaUniao([[[0, 0], [100, 0], [100, 20], [0, 20]], [[0, 80], [100, 80], [100, 100], [0, 100]], [[0, 0], [20, 0], [20, 100], [0, 100]], [[80, 0], [100, 0], [100, 100], [80, 100]]]);
  assert.ok(Math.abs(Math.abs(areaPoligono(d)) - 100 * 100) < 100 * 100 * 0.03, 'externo');
  assert.equal(contornoDaUniao([]), null);
  // todas as peças (contornosDaUniao): da maior para a menor, cada uma horária e começando no topo; o furo não entra
  // e a fresta mínima (abaixo de `minimo` da maior) também não
  const pecas = contornosDaUniao([[[0, 0], [40, 0], [40, 60], [0, 60]], [[48, 0], [100, 0], [100, 60], [48, 60]], [[200, 0], [201.5, 0], [201.5, 3], [200, 3]]]);
  assert.equal(pecas.length, 2, JSON.stringify(pecas));
  assert.ok(Math.abs(areaPoligono(pecas[0])) > Math.abs(areaPoligono(pecas[1])), 'da maior para a menor');
  assert.ok(pecas.every((c) => areaPoligono(c) > 0 && c[0][1] <= Math.min(...c.map((q) => q[1])) + 1e-9), 'horárias, a partir do topo');
  assert.ok(pecas[0].every(([x]) => x >= 47) && pecas[1].every(([x]) => x <= 41), 'a fresta entre as peças fica vazia');
  assert.equal(contornosDaUniao([[[0, 0], [100, 0], [100, 20], [0, 20]], [[0, 80], [100, 80], [100, 100], [0, 100]], [[0, 0], [20, 0], [20, 100], [0, 100]], [[80, 0], [100, 0], [100, 100], [80, 100]]]).length, 1, 'anel: um contorno, sem o furo');
  assert.deepEqual(contornosDaUniao([]), []);
  // com `fresta`: só as peças lado a lado (o vão de um pilar); a faixa solta mais abaixo fica de fora
  const cortada = [[[0, 0], [40, 0], [40, 60], [0, 60]], [[48, 0], [100, 0], [100, 60], [48, 60]], [[0, 90], [100, 90], [100, 96], [0, 96]]];
  assert.equal(contornosDaUniao(cortada).length, 3);
  assert.equal(contornosDaUniao(cortada, { fresta: 12 }).length, 2);
  assert.equal(contornosDaUniao(cortada, { fresta: 4 }).length, 1, 'vão maior que a fresta: uma peça só');
});

// ---------------------------------------------------------------------------------------------------------------
// Oclusão: a silhueta é recortada pelo que fica na frente da unidade (o próprio bloco, as coberturas das vagas).
const manifesto = JSON.parse(readFileSync(new URL('../../v2/cena/manifesto.json', import.meta.url), 'utf8'));
const oclusores = oclusoresDaCena(dados);
const r = Object.fromEntries(regioes.map((u) => [u.id, u]));
const recorte = (id, formato = 'paisagem') => {
  const u = r[id], pose = manifesto.leve.claro[formato].poses[`juridico-ir-B${u.bloco}-${u.face}`];
  // como na tomada do Jurídico: os outros blocos ficam escondidos
  const oc = oclusores.filter((o) => o.tipo !== 'torre' || o.bloco === u.bloco);
  return { u, pose, ...recortarFaces(facesVisiveis(u, pose.pos), pose.pos, oc), oc };
};

test('oclusores: o volume dos quatro blocos, as coberturas das vagas (na altura da telha) e os pilares delas', () => {
  const torres = oclusores.filter((o) => o.tipo === 'torre');
  assert.deepEqual(torres.map((o) => o.bloco), [1, 2, 3, 4]);
  for (const o of torres) assert.ok(o.y1 - o.y0 > 22 && o.pol.length === 36);
  const cob = oclusores.filter((o) => o.tipo === 'cobertura');
  assert.ok(cob.length > 100, 'coberturas em trechos');
  // a fileira em frente à entrada do Bloco 3 (F18): telha a ~2,6–3,0 m do chão
  const f18 = cob.filter((o) => o.id === 'F18');
  assert.ok(f18.length > 10);
  for (const o of f18) assert.ok(o.y0 > 1.5 && o.y1 < 4.5 && o.y1 - o.y0 < 0.6, `${o.y0} ${o.y1}`);
});

test('auto-oclusão: nos fundos, a saliência da escada esconde o começo do recuo de B3-203 (pose juridico-ir-B3-fundos)', () => {
  for (const formato of ['paisagem', 'retrato']) {
    const { u, pose, pecas, area, oc } = recorte('B3-203', formato);
    const fracao = area.visivel / area.total;
    assert.ok(fracao > 0.85 && fracao < 0.99, `${formato}: fração visível ${fracao.toFixed(3)}`);
    assert.ok(area.escondida.torre > 0.5 && area.escondida.cobertura === 0, JSON.stringify(area.escondida));
    // o recuo (aresta 30, x local −4,695, z local 1,785 a 4,295): a parte junto da saliência (z local 1,785) fica
    // escondida; o resto continua à vista
    const t = dados.torres.find((x) => x.bloco === 3);
    const f30 = u.faces.find((f) => f.aresta === 30), ym = (f30.quad[0][1] + f30.quad[3][1]) / 2;
    const noRecuo = (z) => paraMundo(t, [-4.695, ym - baseDaTorre(t), z]);
    assert.equal(pontoVisivel(noRecuo(1.85), f30.normal, pose.pos, oc), false, 'junto da saliência');
    assert.equal(pontoVisivel(noRecuo(4.2), f30.normal, pose.pos, oc), true, 'longe da saliência');
    // nenhum pedaço da silhueta fica sobre a saliência: projetados, os pedaços não passam da quina da saliência
    const pr = projetor(pose, pose.aspecto), W = 1000, tela = (p) => { const [x, y] = pr(p); return [x * W, (y * W) / pose.aspecto]; };
    const quina = tela(paraMundo(t, [-5.935, ym - baseDaTorre(t), 1.785]));
    const xs = pecas.flatMap((p) => p.map((q) => tela(q)[0]));
    const lado = Math.sign(tela(noRecuo(4.2))[0] - quina[0]); // de que lado da quina fica o recuo na tela
    assert.ok(xs.every((x) => (x - quina[0]) * lado >= -0.5), `pedaço além da quina: ${Math.min(...xs)} × ${quina[0]}`);
  }
});


test('oclusão pelas coberturas das vagas: 1º pavimento quase todo escondido; pavimentos de cima inteiros', () => {
  for (const formato of ['paisagem', 'retrato']) {
    for (const id of ['B3-103', 'B3-104']) {
      const { area } = recorte(id, formato);
      const fracao = area.visivel / area.total;
      assert.ok(fracao < 0.4, `${formato} ${id}: ${fracao.toFixed(3)}`);
      assert.ok(area.escondida.cobertura > area.escondida.torre, `${id}: a cobertura é o que esconde`);
    }
    for (const id of ['B3-208', 'B3-201', 'B3-206', 'B3-804']) {
      const { area } = recorte(id, formato);
      assert.ok(area.visivel / area.total > 0.9, `${formato} ${id}`);
      assert.equal(area.escondida.cobertura, 0, `${formato} ${id}: nenhuma cobertura na frente`);
    }
  }
  // pedaços recortados: dentro das faces originais e com área igual à visível
  const { pecas, area, u } = recorte('B3-104');
  const somaPecas = pecas.reduce((s, p) => {
    const [a, b] = p, L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    // área de um polígono plano vertical: projeta no plano da face (s ao longo da aresta, y)
    const d = [(b[0] - a[0]) / L, (b[2] - a[2]) / L], pl = p.map((q) => [(q[0] - a[0]) * d[0] + (q[2] - a[2]) * d[1], q[1]]);
    return s + Math.abs(areaPoligono(pl));
  }, 0);
  assert.ok(Math.abs(somaPecas - area.visivel) < 0.02 * area.total, `${somaPecas} × ${area.visivel}`);
  const ys = u.faces.flatMap((f) => f.quad.map((q) => q[1]));
  for (const p of pecas) for (const q of p) assert.ok(q[1] >= Math.min(...ys) - 1e-6 && q[1] <= Math.max(...ys) + 1e-6);
});

test('oclusão: sem oclusores a face sai inteira; outro bloco na frente esconde (blocos não ocultos pela tomada)', () => {
  const u = r['B3-204'], t = dados.torres.find((x) => x.bloco === 3);
  const cam = [t.x + 40, u.centro[1] + 6, t.z - 10];
  const sem = recortarFaces(facesVisiveis(u, cam), cam, []);
  assert.equal(sem.pecas.length, facesVisiveis(u, cam).length);
  assert.ok(Math.abs(sem.area.visivel - sem.area.total) < 1e-9);
  // câmera atrás do Bloco 2 (que fica entre ela e a fachada dos fundos do Bloco 3), na altura da unidade 305
  const v = r['B3-305'], cam2 = [dados.torres.find((x) => x.bloco === 2).x - 30, v.centro[1], v.centro[2]];
  const com = recortarFaces(facesVisiveis(v, cam2), cam2, oclusores);
  assert.ok(com.area.visivel < 0.05 * com.area.total, `escondida pelo Bloco 2: ${com.area.visivel}`);
  const semOutros = recortarFaces(facesVisiveis(v, cam2), cam2, oclusores.filter((o) => o.tipo !== 'torre' || o.bloco === 3));
  assert.ok(semOutros.area.visivel > 0.9 * semOutros.area.total, 'com os outros blocos escondidos, à vista');
});

// ---------------------------------------------------------------------------------------------------------------
// Pilares da cobertura das vagas: prismas finos nas MESMAS posições do modelo (modelo/garagens.mjs).
const pilares = oclusores.filter((o) => o.tipo === 'pilar');
const centroDe = (o) => [(o.pol[0][0] + o.pol[2][0]) / 2, (o.pol[0][1] + o.pol[2][1]) / 2];

test('pilares: um prisma de 10 × 10 cm por pilar de modelo/garagens.mjs, na mesma posição, do piso ao topo da viga', () => {
  const material = new THREE.MeshBasicMaterial();
  const relevo = criarRelevo(dados.niveis, dados.sistema.cota_referencia);
  const g = montarGaragens(dados, relevo, { asfalto: { envMap: null }, aco: material, aluminio: material, telha: material });
  // âncoras do modelo: uma por pilar de cada fileira (o pilar entre duas fileiras aparece nas duas)
  const doModelo = new Map();
  for (const a of g.ancoras) { const k = `${a.pos[0].toFixed(1)},${a.pos[2].toFixed(1)}`; if (!doModelo.has(k)) doModelo.set(k, a); }
  assert.ok(pilares.length > 100, `${pilares.length} pilares`);
  assert.equal(pilares.length, doModelo.size, 'um oclusor por pilar do modelo');
  for (const o of pilares) {
    const [x, z] = centroDe(o), a = doModelo.get(`${x.toFixed(1)},${z.toFixed(1)}`);
    assert.ok(a, `${o.id}: sem pilar no modelo em ${x.toFixed(2)}, ${z.toFixed(2)}`);
    assert.ok(Math.hypot(a.pos[0] - x, a.pos[2] - z) < 1e-6, `${o.id}: posição`);
    assert.ok(Math.abs(a.pos[1] - o.y1) < 0.02, `${o.id}: topo ${o.y1.toFixed(3)} × viga ${a.pos[1].toFixed(3)}`);
    assert.ok(Math.abs(o.y0 + 0.1 - relevo(x, z)) < 0.05, `${o.id}: base no piso`);
    assert.ok(Math.abs(o.caixa.x1 - o.caixa.x0 - 0.1) < 1e-6 && Math.abs(o.caixa.z1 - o.caixa.z0 - 0.1) < 1e-6, `${o.id}: 10 × 10 cm`);
  }
  // a malha dos pilares cobre a mesma faixa de altura
  const m = g.grupo.getObjectByName('cobertura-pilares');
  m.geometry.computeBoundingBox();
  assert.ok(Math.abs(m.geometry.boundingBox.min.y - Math.min(...pilares.map((o) => o.y0))) < 0.05);
  assert.ok(Math.abs(m.geometry.boundingBox.max.y - Math.max(...pilares.map((o) => o.y1))) < 0.05);
});

/**
 * Silhueta de `u` vista de `pose` com e sem os pilares, em px (1440 de largura). Devolve as peças, as áreas e os
 * pilares que ficam NA FRENTE da parte à vista (o centro do pilar, na altura do meio da unidade na tela, cai dentro
 * da silhueta calculada sem os pilares).
 */
function silhuetaComPilares(u, pose, oc) {
  const W = 1440, pr = projetor(pose, pose.aspecto), tela = (p) => { const [x, y] = pr(p); return [x * W, (y * W) / pose.aspecto]; };
  const faces = facesVisiveis(u, pose.pos);
  const com = recortarFaces(faces, pose.pos, oc), sem = recortarFaces(faces, pose.pos, oc.filter((o) => o.tipo !== 'pilar'));
  // como em juridico360.js: peças lado a lado, com a fresta de até 8 % da largura da unidade na tela
  const xs = faces.flatMap((f) => f.quad.map((q) => tela(q)[0])), fresta = Math.max(4, 0.08 * (Math.max(...xs) - Math.min(...xs)));
  const pecas = contornosDaUniao(com.pecas.map((q) => q.map(tela)), { minimo: 0.03, fresta });
  const semPilar = contornosDaUniao(sem.pecas.map((q) => q.map(tela)), { minimo: 0.03, fresta });
  const dentro = ([x, y], pol) => {
    let d = false;
    for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) if ((pol[i][1] > y) !== (pol[j][1] > y) && x < ((pol[j][0] - pol[i][0]) * (y - pol[i][1])) / (pol[j][1] - pol[i][1]) + pol[i][0]) d = !d;
    return d;
  };
  const naSilhueta = (q, lista) => lista.some((c) => dentro(q, c));
  // pilares na frente: amostra o eixo do pilar na tela; fica a altura em que ele passa no meio da parte à vista
  const naFrente = [];
  for (const o of oc.filter((x) => x.tipo === 'pilar')) {
    const [x, z] = centroDe(o);
    if (Math.hypot(x - pose.pos[0], z - pose.pos[2]) > Math.hypot(u.centro[0] - pose.pos[0], u.centro[2] - pose.pos[2])) continue;
    for (let k = 1; k < 20; k++) {
      const y = o.y0 + ((o.y1 - o.y0) * k) / 20, q = tela([x, y, z]);
      if (!naSilhueta(q, semPilar)) continue;
      // o pilar na tela nessa altura: da quina mais à esquerda à mais à direita
      const xs = o.pol.map(([px, pz]) => tela([px, y, pz])[0]);
      naFrente.push({ id: o.id, q, x0: Math.min(...xs), x1: Math.max(...xs) });
      break;
    }
  }
  return { pecas, semPilar, area: com.area, naFrente, naSilhueta, todas: contornosDaUniao(com.pecas.map((q) => q.map(tela)), { minimo: 0.03 }) };
}

test('oclusão pelos pilares (3D em alta, câmera à altura do 1º pavimento): o pilar na frente corta a silhueta de B3-104, que não passa por cima dele', () => {
  const u = r['B3-104'];
  const oc = oclusores.filter((o) => o.tipo !== 'torre' || o.bloco === 3);
  for (const dist of [16, 20]) {
    // como no 3D em alta: a câmera de frente para a unidade, na altura do meio dela (por baixo da telha)
    const cam = [u.centro[0] + u.normal[0] * dist, u.centro[1], u.centro[2] + u.normal[2] * dist];
    const pose = { pos: cam, alvo: u.centro, fov: 50, desvio: [0, 0], aspecto: 1.6 };
    const { pecas, semPilar, area, naFrente, naSilhueta } = silhuetaComPilares(u, pose, oc);
    assert.ok(area.escondida.pilar > 0.3, `${dist} m: área atrás dos pilares ${area.escondida.pilar.toFixed(2)} m²`);
    assert.equal(semPilar.length, 1, `${dist} m: sem os pilares, uma peça (o filete passaria por cima deles)`);
    assert.ok(naFrente.length >= 2, `${dist} m: pilares na frente da unidade: ${naFrente.map((p) => p.id)}`);
    assert.equal(pecas.length, naFrente.length + 1, `${dist} m: cada pilar corta a parte à vista de cima a baixo`);
    for (const p of naFrente) {
      assert.ok(!naSilhueta(p.q, pecas), `${dist} m: ${p.id} — nem filete nem preenchimento sobre o pilar`);
      // logo ao lado do pilar a unidade continua marcada (a fresta é só a largura do pilar)
      for (const x of [p.x0 - 2, p.x1 + 2]) assert.ok(naSilhueta([x, p.q[1]], pecas), `${dist} m: ${p.id}, ao lado (${x.toFixed(1)} px)`);
    }
  }
});

test('oclusão pelos pilares (Leve): no quadro do Bloco 4 (entrada), o pilar entre as duas coberturas corta a parte à vista de B4-106', () => {
  const u = r['B4-106'], pose = manifesto.leve.claro.paisagem.poses['juridico-ir-B4-frente'];
  const { pecas, semPilar, naFrente, naSilhueta } = silhuetaComPilares(u, pose, oclusores.filter((o) => o.tipo !== 'torre' || o.bloco === 4));
  assert.ok(naFrente.length >= 1, 'um pilar na frente da parte à vista');
  assert.ok(pecas.length > semPilar.length, `${semPilar.length} → ${pecas.length} peças`);
  for (const p of naFrente) assert.ok(!naSilhueta(p.q, pecas), `${p.id}: nada da silhueta sobre o pilar`);
  // a faixa da fachada vista por baixo da cobertura (solta, longe da parte de cima) continua de fora, como antes dos
  // pilares: nos fundos do Bloco 3, B3-103 tem uma peça só (a faixa é cortada pelos pilares, mas não entra)
  const v = r['B3-103'], pf = manifesto.leve.claro.paisagem.poses['juridico-ir-B3-fundos'];
  const f103 = silhuetaComPilares(v, pf, oclusores.filter((o) => o.tipo !== 'torre' || o.bloco === 3));
  assert.ok(f103.todas.length >= 3, `B3-103: ${f103.todas.length} pedaços à vista`);
  assert.equal(f103.pecas.length, 1, 'B3-103: só a parte de cima');
  // pavimentos de cima: os pilares (até a viga, ~3 m) não alcançam a unidade nas vistas do Jurídico
  for (const id of ['B4-206', 'B3-204', 'B3-203']) {
    const v = r[id], pv = manifesto.leve.claro.paisagem.poses[`juridico-ir-B${v.bloco}-${v.face}`];
    const ocv = oclusores.filter((o) => o.tipo !== 'torre' || o.bloco === v.bloco);
    const { area, pecas: pv2 } = silhuetaComPilares(v, pv, ocv);
    assert.ok(area.escondida.pilar < 1e-6, `${id}: nada atrás de pilar`);
    assert.equal(pv2.length, 1, `${id}: uma peça`);
  }
});

