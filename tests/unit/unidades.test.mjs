// Cadastro das 256 unidades e regiões de seleção (mesma identificação para toque, busca, ficha e histórico).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { regioesDasUnidades, localizar, paraMundo, facesLocais, regioesLocais, arestas, voltadaPara, facesVisiveis, contornoDaUniao, areaPoligono } from '../../v2/js/cena/unidades.mjs';
import { projetor } from '../../v2/js/cena/projecao.mjs';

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
  // ponta (B3-202): empena, paredes do recuo da ponta e o degrau da fachada
  assert.deepEqual(facesDe('B3-202').map((x) => x.aresta), [1, 2, 3, 4, 5, 6]);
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
});
