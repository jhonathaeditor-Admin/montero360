// Chegadas às salas (Administrativo → Administração nos Apoios; Manutenções → antiga TELECOM, base da zeladora), com
// dados FICTÍCIOS e sem apagar nada do banco (usa as contas e os dados de teste já presentes):
//   • Leve: a partir de 4 ângulos da órbita, gira até o início de arco mais próximo e emenda arco + trecho comum (nas
//     duas salas); troca de destino no meio do arco sem mostrar nada do destino abandonado; sala → sala sem órbita;
//   • toque duplo no mesmo destino; volta à Central no meio do caminho (nada do setor fica na tela, sem foco de leitura);
//   • movimento reduzido: pose final e estado legível imediatos, sem vídeo;
//   • ações do quadro de chegada por perfil, respondendo mesmo com a cena ainda em movimento;
//   • 3D em alta: de 4 ângulos, a chegada parte da pose atual (sem salto), a porta abre, o pouso é o da sala; da
//     Administração para a base da zeladora a câmera sai pela porta; troca no meio do caminho sem atravessar paredes;
//   • velocidade contínua na emenda arco → aproximação (sem parada brusca), pela própria conta das câmeras;
//   • com os vídeos e quadros do modo leve atrasados, os atalhos aparecem e levam à seção mesmo assim.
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

for (const [setor, titulo] of [['administrativo', /Administrativo/], ['manutencoes', /Manutenções/]]) {
  test(`Leve (${setor}): de 4 ângulos da órbita, o arco pré-renderizado mais próximo emenda no trecho comum`, async () => {
    const pg = await entrarNoApp('sindico', DESKTOP, { tema: 'claro' });
    const a = await ativos(pg);
    for (const i of [3, 17, 31, 46]) {
      await ir(pg, '#/'); await pg.waitForSelector('[data-teste="palco-360"]');
      await vista(pg, 'p.vista.mostrar(a, true); return p.vista.i;', i);
      await pg.waitForFunction((k) => document.querySelector('.vista-quadro')?.src?.includes(`orbita-${String(k).padStart(2, '0')}`), i, { timeout: 5000 }).catch(() => {});
      await gravarClipes(pg);
      await pg.click(`[data-teste="entrar-${setor}"]`);
      await chegou(pg);
      // pouso real: o foco de leitura só acende quando a sequência termina (e nenhum trecho está tocando)
      await pg.waitForFunction(() => document.querySelector('[data-teste="leitura"]')?.dataset.ativa === 'true' && !document.querySelector('.palco-cena')?.dataset.clip, null, { timeout: 20000 });
      const seq = await clipes(pg), k = (Math.round(i / 5) * 5) % 60, arco = `chegada-${setor}-de-${String(k).padStart(2, '0')}`;
      if (a[arco]?.video && a[`chegada-${setor}`]?.video) {
        assert.deepEqual(seq, [arco, `chegada-${setor}`], `ângulo ${i}: arco do início ${k} e trecho comum, nessa ordem`);
        assert.equal(await vista(pg, 'return p.vista.i;'), k, `girou só até o início mais próximo (${k}), sem voltar à vista padrão`);
      } else {
        assert.ok(seq.length <= 1 && (!seq.length || seq[0] === `chegada-${setor}`), `sem o arco ${arco}: o trecho comum direto (${seq})`);
      }
      assert.match(await pg.textContent('[data-teste="chegada-setor"] h1'), titulo);
      assert.match(await vista(pg, 'return p.vista.sobre.getAttribute("src") ?? "";'), new RegExp(`chegada-${setor}-final\\.webp$`), 'quadro de repouso da sala por baixo');
    }
    assert.deepEqual(pg.erros, []);
    await pg.context().close();
  });
}

test('Leve: troca de destino no meio do arco — nada do destino abandonado aparece, e de uma sala para a outra não passa pela órbita', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP, { tema: 'claro' });
  const a = await ativos(pg);
  await pg.waitForSelector('[data-teste="entrar-administrativo"]');
  // registra todo quadro final que acender por baixo da cena
  await pg.evaluate(() => {
    window.__finais = [];
    const sobre = document.querySelector('.vista-quadro.sobre');
    new MutationObserver(() => { if (sobre.classList.contains('pronto')) window.__finais.push(sobre.getAttribute('src')); }).observe(sobre, { attributes: true, attributeFilter: ['class', 'src'] });
  });
  await gravarClipes(pg);
  await pg.click('[data-teste="entrar-administrativo"]');
  await pg.waitForTimeout(450);
  await ir(pg, '#/s/manutencoes');
  await pg.waitForFunction(() => document.querySelector('[data-teste="leitura"]')?.dataset.ativa === 'true' && !document.querySelector('.palco-cena')?.dataset.clip, null, { timeout: 25000 });
  const finais = await pg.evaluate(() => window.__finais);
  assert.ok(!finais.some((f) => /chegada-administrativo-final/.test(f ?? '')), `o repouso da Administração (abandonada) não acendeu: ${finais}`);
  // agora, da base da zeladora direto para a Administração (clipe sala → sala, se já renderizado)
  await gravarClipes(pg);
  await ir(pg, '#/s/administrativo');
  await pg.waitForFunction(() => document.querySelector('[data-teste="leitura"]')?.dataset.ativa === 'true' && !document.querySelector('.palco-cena')?.dataset.clip, null, { timeout: 25000 });
  const seq = await clipes(pg);
  if (a['chegada-administrativo-de-manutencoes']?.video) assert.deepEqual(seq, ['chegada-administrativo-de-manutencoes'], `sala → sala sem órbita (${seq})`);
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

test('Ativo visual atrasado (vídeos e quadros do modo leve lentos): os atalhos aparecem e respondem mesmo assim', async () => {
  const pg = await entrarNoApp('sindico', DESKTOP);
  await pg.waitForSelector('[data-teste="entrar-administrativo"]');
  // a partir daqui, cada vídeo e quadro do modo leve demora 6 s para chegar
  await pg.route(/\/v2\/cena\/leve\/.*\.(mp4|webp)$/, async (r) => { await new Promise((ok) => setTimeout(ok, 6000)); await r.continue().catch(() => {}); });
  const t0 = Date.now();
  await pg.click('[data-teste="entrar-administrativo"]');
  await pg.locator('[data-teste="acao-contratos"]').first().waitFor({ state: 'visible', timeout: 3000 });
  assert.ok(Date.now() - t0 < 2500, `atalhos à vista em ${Date.now() - t0} ms, sem esperar o vídeo`);
  await pg.locator('[data-teste="acao-contratos"]').first().click();
  await pg.waitForURL(/#\/s\/administrativo\?aba=contratos/, { timeout: 4000 });
  assert.ok(Date.now() - t0 < 4000, 'o atalho leva à seção antes de o vídeo atrasado chegar');
  await pronto(pg);
  assert.equal(await pg.getAttribute('.aba[aria-current="page"]', 'data-aba'), 'contratos');
  assert.deepEqual(pg.erros, []);
  await pg.unrouteAll({ behavior: 'ignoreErrors' });
  await pg.context().close();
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
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  await vista(pg, 'window.__poses = []; p.vista.aoQuadro(() => { const s = p.vista._interno.s; window.__poses.push({ pos: s.poseAtual.pos.slice(), portas: s.chaveSalas ?? "", t: performance.now() }); }); return true;');
  // 4 ângulos da órbita em volta do conjunto: o 1º quadro do movimento parte da pose em que a pessoa deixou a vista
  let ida = [];
  for (const i of [7, 22, 38, 53]) {
    await ir(pg, '#/'); await pg.waitForSelector('[data-teste="entrar-administrativo"]');
    await vista(pg, 'p.vista.mostrar(a); return true;', i);
    await pg.waitForTimeout(400);
    const p0 = await vista(pg, 'return p.vista._interno.s.poseAtual.pos;');
    await pg.evaluate(() => { window.__poses = []; });
    await pg.click('[data-teste="entrar-administrativo"]');
    await chegou(pg);
    await pg.waitForFunction(() => { const v = window.__poses; return v.length > 2 && performance.now() - v.at(-1).t > 700; }, null, { timeout: 30000 }).catch(() => {});
    await pg.waitForTimeout(1200);
    ida = await pg.evaluate(() => window.__poses);
    assert.ok(ida.length >= 3, `ângulo ${i}: amostras ${ida.length}`);
    assert.ok(dist(ida[0].pos, p0) < 2, `ângulo ${i}: o 1º quadro do movimento está junto da pose de partida (${dist(ida[0].pos, p0).toFixed(2)} m), sem salto para a vista padrão`);
  }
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
  assert.ok(Math.abs(fimZ[0] - 63.75) < 0.5 && Math.abs(fimZ[2] + 97.45) < 0.5, `pouso na base da zeladora (${fimZ.map((v) => v.toFixed(2))})`);
  // troca de destino no meio do caminho (da zeladora para a Administração, interrompida na saída): retoma da pose
  // visível e nenhuma amostra atravessa paredes dos dois prédios
  await pg.evaluate(() => { window.__poses = []; });
  await ir(pg, '#/s/administrativo');
  await pg.waitForTimeout(700);
  await ir(pg, '#/s/obras');
  await pg.waitForTimeout(4500);
  const troca = await pg.evaluate(() => window.__poses);
  const naZel = (p) => p[0] > 60.63 && p[0] < 64.13 && p[2] > -98.49 && p[2] < -96.39, vaoZel = (p) => p[0] > 64.0 && p[0] < 64.45 && p[2] > -97.39 && p[2] < -96.59;
  const dentroDaTelecom = (p) => p[0] > 60.48 && p[0] < 64.28 && p[2] > -98.64 && p[2] < -96.24 && p[1] < 3.0;
  for (const a of troca) {
    assert.ok(!dentroDosApoios(a.pos) || naSala(a.pos) || noVao(a.pos), `troca: amostra ${a.pos.map((v) => v.toFixed(2))} atravessaria os Apoios`);
    assert.ok(!dentroDaTelecom(a.pos) || naZel(a.pos) || vaoZel(a.pos), `troca: amostra ${a.pos.map((v) => v.toFixed(2))} atravessaria a Telecom`);
  }
  assert.deepEqual(pg.erros, []);
  await pg.context().close();
});

test('Câmeras: a velocidade é contínua na emenda arco → aproximação e o vão é atravessado devagar', async () => {
  const T = await import('../../v2/js/cena/tomadas.mjs');
  const { readFileSync } = await import('node:fs');
  T.configurarTomadas(JSON.parse(readFileSync(new URL('../../v2/cena/dados/condominio.json', import.meta.url), 'utf8')));
  const v = (a, b, dt) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / dt, e = 1e-4;
  for (const setor of ['administrativo', 'manutencoes']) for (const formato of ['paisagem', 'retrato']) {
    const asp = formato === 'retrato' ? 3 / 4 : 16 / 9, P = (n, t) => T.pose(n, t, formato, asp).pos, dP = T.duracaoChegadaSala(setor, formato);
    const v0 = v(P(`chegada-${setor}`, 0), P(`chegada-${setor}`, e), e * dP);
    for (const i of [0, 15, 30, 45]) {
      const n = `chegada-${setor}-de-${String(i).padStart(2, '0')}`, dA = T.duracaoArcoSala(setor, i, formato, asp);
      const v1 = v(P(n, 1 - e), P(n, 1), e * dA);
      assert.ok(Math.abs(v1 - v0) / v0 < 0.05, `${setor}/${formato}/${i}: fim do arco ${v1.toFixed(1)} m/s × início da aproximação ${v0.toFixed(1)} m/s`);
    }
    assert.ok(dP < 2.4, `${setor}/${formato}: aproximação de ${dP.toFixed(2)} s`);
  }
});
