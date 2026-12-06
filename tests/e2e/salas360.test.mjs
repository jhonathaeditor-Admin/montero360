// Chegadas às salas (Administrativo → Administração nos Apoios; Manutenções → antiga TELECOM, base da zeladora), com
// dados FICTÍCIOS e sem apagar nada do banco (usa as contas e os dados de teste já presentes):
//   • Leve: a partir de 4 ângulos da órbita, gira até o início de arco mais próximo e emenda arco + trecho comum;
//   • toque duplo no mesmo destino; volta à Central no meio do caminho (nada do setor fica na tela, sem foco de leitura);
//   • movimento reduzido: pose final e estado legível imediatos, sem vídeo;
//   • ações do quadro de chegada por perfil, respondendo mesmo com a cena ainda em movimento;
//   • 3D em alta: a chegada parte da pose atual (sem salto), a porta abre, o pouso é o da sala; da Administração para
//     a base da zeladora a câmera sai pela porta (nenhuma amostra atravessa a parede dos Apoios).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { DESKTOP, entrarNoApp, fecharNavegador, IPHONE, ir, pronto, subirApp } from './apoio-e2e.mjs';

before(subirApp);
after(fecharNavegador);

const chegou = (pg) => pg.waitForSelector('[data-teste="chegada-setor"] h1', { timeout: 20000 });
/** Registra as trocas de data-clip do palco (sequência de trechos do modo leve) em window.__clips. */
const gravarClipes = (pg) => pg.evaluate(() => {
  window.__clips = [];
  const cena = document.querySelector('.palco-cena');
  window.__obsClip?.disconnect();
  window.__obsClip = new MutationObserver(() => { const c = cena.dataset.clip; if (c && window.__clips.at(-1) !== c) window.__clips.push(c); });
  window.__obsClip.observe(cena, { attributes: true, attributeFilter: ['data-clip'] });
});
const clipes = (pg) => pg.evaluate(() => window.__clips ?? []);
/** Ativos do modo leve no tema/formato da tela (manifesto). */
const ativos = (pg) => pg.evaluate(async () => {
  const m = await (await fetch('/v2/cena/manifesto.json')).json();
  const tema = document.documentElement.dataset.tema === 'escuro' ? 'escuro' : 'claro';
  const formato = innerWidth >= 760 && innerWidth / innerHeight >= 1 ? 'paisagem' : 'retrato';
  return m.leve?.[tema]?.[formato]?.tomadas ?? {};
});
const vista = (pg, fn, arg) => pg.evaluate(async ([f, a]) => { const m = await import('/v2/js/central360.js'); return new Function('p', 'a', f)(m.obterPalco(), a); }, [fn, arg]);

test('Leve: de 4 ângulos da órbita, o arco pré-renderizado mais próximo emenda no trecho comum até a Administração', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP, { tema: 'claro' });
  const a = await ativos(pg);
  for (const i of [3, 17, 31, 46]) {
    await ir(pg, '#/'); await pg.waitForSelector('[data-teste="palco-360"]');
    await vista(pg, 'p.vista.mostrar(a, true); return p.vista.i;', i);
    await pg.waitForFunction((k) => document.querySelector('.vista-quadro')?.src?.includes(`orbita-${String(k).padStart(2, '0')}`), i, { timeout: 5000 }).catch(() => {});
    await gravarClipes(pg);
    await pg.click('[data-teste="entrar-administrativo"]');
    await chegou(pg);
    // pouso real: o foco de leitura só acende quando a sequência termina (e nenhum trecho está tocando)
    await pg.waitForFunction(() => document.querySelector('[data-teste="leitura"]')?.dataset.ativa === 'true' && !document.querySelector('.palco-cena')?.dataset.clip, null, { timeout: 20000 });
    const seq = await clipes(pg), k = (Math.round(i / 5) * 5) % 60, arco = `chegada-administrativo-de-${String(k).padStart(2, '0')}`;
    if (a[arco]?.video && a['chegada-administrativo']?.video) {
      assert.deepEqual(seq, [arco, 'chegada-administrativo'], `ângulo ${i}: arco do início ${k} e trecho comum, nessa ordem`);
      assert.equal(await vista(pg, 'return p.vista.i;'), k, `girou só até o início mais próximo (${k}), sem voltar à vista padrão`);
    } else {
      assert.ok(seq.length <= 1 && (!seq.length || seq[0] === 'chegada-administrativo'), `sem o arco ${arco}: o trecho comum direto (${seq})`);
    }
    assert.match(await pg.textContent('[data-teste="chegada-setor"] h1'), /Administrativo/);
    assert.match(await vista(pg, 'return p.vista.sobre.getAttribute("src") ?? "";'), /chegada-administrativo-final\.webp$/, 'quadro de repouso da sala por baixo');
  }
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('Toque duplo no mesmo destino e volta à Central no meio do caminho', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  await pg.waitForSelector('[data-teste="entrar-administrativo"]');
  await pg.dblclick('[data-teste="entrar-administrativo"]');
  await chegou(pg);
  await pg.waitForFunction(() => !document.querySelector('.palco-cena')?.dataset.clip, null, { timeout: 20000 });
  assert.match(await pg.textContent('[data-teste="chegada-setor"] h1'), /Administrativo/);
  // foco de leitura do pouso: do setor certo
  await pg.waitForFunction(() => document.querySelector('[data-teste="leitura"]')?.dataset.ativa === 'true', null, { timeout: 8000 }).catch(() => {});
  const setorFoco = await pg.evaluate(() => document.querySelector('[data-teste="leitura"]')?.dataset.setor);
  if (setorFoco) assert.equal(setorFoco, 'administrativo');
  // a caminho da base da zeladora, volta à Central: nada de Manutenções fica na tela
  await ir(pg, '#/');
  await pg.click('[data-teste="entrar-manutencoes"]');
  await pg.waitForTimeout(350);
  await ir(pg, '#/');
  await pg.waitForTimeout(2500);
  assert.equal(await pg.evaluate(() => document.querySelector('[data-teste="leitura"]')?.dataset.ativa), 'false', 'sem foco de leitura na Central');
  assert.equal(await pg.locator('[data-teste="chegada-setor"]').count(), 0, 'sem o título do setor abandonado');
  assert.equal(await pg.evaluate(() => document.querySelector('.palco-cena')?.dataset.clip ?? null), null, 'nenhum trecho tocando');
  assert.match(pg.url(), /#\/$/);
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('Movimento reduzido: pose final e estado legível imediatos, sem vídeo', async () => {
  const pg = await entrarNoApp('sindico', { ...DESKTOP, reducedMotion: 'reduce' });
  await pg.waitForSelector('[data-teste="entrar-manutencoes"]');
  await gravarClipes(pg);
  const t0 = Date.now();
  await pg.click('[data-teste="entrar-manutencoes"]');
  await chegou(pg);
  await pg.waitForFunction(() => /chegada-manutencoes-final\.webp$/.test(document.querySelector('.vista-quadro.sobre')?.getAttribute('src') ?? ''), null, { timeout: 4000 });
  assert.ok(Date.now() - t0 < 4000, 'chegada sem animação');
  assert.deepEqual(await clipes(pg), [], 'nenhum vídeo tocado');
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('Ações do quadro de chegada por perfil, respondendo antes de a cena parar', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  await pg.waitForSelector('[data-teste="entrar-administrativo"]');
  await pg.click('[data-teste="entrar-administrativo"]');
  await chegou(pg);
  for (const a of ['documentos', 'fila', 'contratos', 'fornecedores']) assert.ok(await pg.locator(`[data-teste="acao-${a}"]`).first().isVisible(), `Administrativo: ${a}`);
  const t0 = Date.now();
  await pg.locator('[data-teste="acao-contratos"]').first().click();
  await pg.waitForURL(/#\/s\/administrativo\?aba=contratos/, { timeout: 4000 });
  assert.ok(Date.now() - t0 < 2500, 'o atalho responde sem esperar a câmera');
  await pronto(pg);
  await ir(pg, '#/s/manutencoes'); await chegou(pg);
  for (const a of ['chamados', 'preventivas', 'equipamentos']) assert.ok(await pg.locator(`[data-teste="acao-${a}"]`).first().isVisible(), `Manutenções (síndico): ${a}`);
  await pg.context().close();

  const pt = await entrarNoApp('portaria', IPHONE);
  await ir(pt, '#/s/manutencoes'); await chegou(pt);
  assert.ok(await pt.locator('[data-teste="acao-chamados"]').first().isVisible(), 'portaria: Chamados');
  assert.equal(await pt.locator('[data-teste="acao-preventivas"]').count(), 0, 'portaria sem Preventivas');
  await pt.context().close();
});

test('3D em alta: a chegada parte da pose atual, abre a porta e pousa; entre as salas sai pela porta', async (t) => {
  const pg = await entrarNoApp('sindico', DESKTOP, { tema: 'claro' });
  await pg.waitForSelector('[data-teste="qualidade-alta"]');
  await pg.click('[data-teste="qualidade-alta"]');
  await pg.click('[data-teste="baixar-alta"]');
  await pg.waitForFunction(() => !document.querySelector('[data-teste="carregando-alta"]'), null, { timeout: 120000 });
  if (await pg.evaluate(() => document.querySelector('.palco').dataset.qualidade) !== 'alta' || !(await vista(pg, 'return !!p.vista._interno;'))) {
    t.skip('3D em alta indisponível neste navegador'); await pg.context().close(); return;
  }
  // gira a órbita para o outro lado do conjunto e guarda a pose
  await vista(pg, 'p.vista.mostrar(31); return true;');
  await pg.waitForTimeout(400);
  const p0 = await vista(pg, 'return p.vista._interno.s.poseAtual.pos;');
  await vista(pg, 'window.__poses = []; p.vista.aoQuadro(() => { const s = p.vista._interno.s; window.__poses.push({ pos: s.poseAtual.pos.slice(), portas: s.chaveSalas ?? "", t: performance.now() }); }); return true;');
  await pg.click('[data-teste="entrar-administrativo"]');
  await chegou(pg);
  await pg.waitForFunction(() => { const v = window.__poses; return v.length > 2 && performance.now() - v.at(-1).t > 600; }, null, { timeout: 30000 }).catch(() => {});
  await pg.waitForTimeout(1500);
  const ida = await pg.evaluate(() => window.__poses);
  assert.ok(ida.length >= 3, `amostras: ${ida.length}`);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  assert.ok(dist(ida[0].pos, p0) < 6, `o 1º quadro do movimento está junto da pose de partida (${dist(ida[0].pos, p0).toFixed(2)} m), sem salto para a vista padrão`);
  const fim = ida.at(-1);
  assert.ok(Math.abs(fim.pos[0] - 61.7) < 0.6 && Math.abs(fim.pos[2] + 93.35) < 0.6 && fim.pos[1] < 2, `pouso dentro da Administração (${fim.pos.map((v) => v.toFixed(2))})`);
  assert.match(fim.portas, /porta-administracao:1\.00/, 'porta aberta no pouso');
  // da Administração para a base da zeladora: sai pela porta; nenhuma amostra dentro da parede dos Apoios
  await pg.evaluate(() => { window.__poses = []; });
  await ir(pg, '#/s/manutencoes'); await chegou(pg);
  await pg.waitForTimeout(5000);
  const volta = await pg.evaluate(() => window.__poses);
  const naSala = (p) => p[0] > 58.63 && p[0] < 62.33 && p[2] > -94.05 && p[2] < -89.75;      // Administração + vão da porta
  const noVao = (p) => p[0] > 61.43 && p[0] < 62.23 && p[2] > -94.1 && p[2] < -93.85;
  const dentroDosApoios = (p) => p[0] > 58.48 && p[0] < 65.84 && p[2] > -94.05 && p[2] < -87.36 && p[1] < 3.1;
  for (const a of volta) assert.ok(!dentroDosApoios(a.pos) || naSala(a.pos) || noVao(a.pos), `amostra ${a.pos.map((v) => v.toFixed(2))} atravessaria a parede dos Apoios`);
  const fimZ = volta.at(-1)?.pos ?? [0, 0, 0];
  assert.ok(Math.abs(fimZ[0] - 63.45) < 0.6 && Math.abs(fimZ[2] + 97.35) < 0.6, `pouso na base da zeladora (${fimZ.map((v) => v.toFixed(2))})`);
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});
