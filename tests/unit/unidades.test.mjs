// Cadastro das 256 unidades e regiões de seleção (mesma identificação para toque, busca, ficha e histórico).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { regioesDasUnidades, localizar, paraMundo } from '../../v2/js/cena/unidades.mjs';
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
