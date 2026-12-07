// Grade de contraste do foco de leitura no pouso: 5 setores × claro/escuro × iPhone 390 e computador 820, 1024, 1280,
// 1440 e 1920 px (60 pousos), no modo leve, com o mesmo método de tests/e2e/leitura.test.mjs: a tela com e sem as
// letras (só a cor da letra sai: o halo — contorno por trás do traço e sombra — fica, porque é parte do fundo que a
// letra tem); o contraste de cada linha é medido no traço + 2 px em volta (5º percentil), contra o alvo (título 3:1,
// demais 4,5:1). Também registra o estado do foco (véu, reforço, véu somado, halos, polaridade, desfoque, forma).
//   node scripts/dev/grade-leitura.mjs [--larguras 390,820,…] [--temas claro,escuro] [--setores …] [--movimento]
//     → saida/grade-leitura/grade.jsonl (uma linha por pouso) e resumo.json
// Sem --movimento, entra direto em cada setor com movimento reduzido (pose final e foco imediatos); com ele, clica no
// setor a partir da Central e espera o pouso real. Supabase local com o mês fictício, `npm run dev` no ar.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DESKTOP, IPHONE, entrarNoApp, fecharNavegador, pronto } from '../../tests/e2e/apoio-e2e.mjs';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const RAIZ = new URL('../../', import.meta.url).pathname;
const SAIDA = join(RAIZ, 'saida/grade-leitura');
mkdirSync(SAIDA, { recursive: true });
const args = process.argv.slice(2);
const lista = (nome, padrao) => (args.includes(`--${nome}`) ? args[args.indexOf(`--${nome}`) + 1].split(',') : padrao);
const LARGURAS = lista('larguras', ['390', '820', '1024', '1280', '1440', '1920']).map(Number);
const TEMAS = lista('temas', ['claro', 'escuro']);
const SETORES = lista('setores', ['administrativo', 'financeiro', 'juridico', 'manutencoes', 'obras']);
const movimento = args.includes('--movimento');

const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const razao = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

async function contrastes(pg) {
  const linhas = await pg.evaluate(() => {
    const cv = document.createElement('canvas').getContext('2d'), out = [];
    const w = document.createTreeWalker(document.querySelector('[data-teste="chegada-setor"]'), NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      const e = n.parentElement;
      if (!n.textContent.trim() || e.closest('.chegada-acoes') || !e.getClientRects().length) continue;
      const r = document.createRange(); r.selectNodeContents(n);
      const cs = getComputedStyle(e); cv.fillStyle = cs.color; cv.fillRect(0, 0, 1, 1);
      const rects = [...r.getClientRects()].filter((q) => q.width && q.height).map((q) => ({ x: q.left, y: q.top, w: q.width, h: q.height }));
      if (rects.length) out.push({ texto: n.textContent.trim(), cor: [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3), titulo: !!e.closest('h1'), rects });
    }
    return out;
  });
  const comLetras = await pg.screenshot();
  const tag = await pg.addStyleTag({ content: '.chegada > :not(.chegada-acoes), .chegada > :not(.chegada-acoes) * { color: transparent !important; -webkit-text-fill-color: transparent !important; } .chegada .chegada-acoes { visibility: hidden !important; }' });
  await pg.waitForTimeout(150);
  const semLetras = await pg.screenshot();
  await tag.evaluate((t) => t.remove());
  const { data, info } = await sharp(semLetras).raw().toBuffer({ resolveWithObject: true });
  const { data: dl } = await sharp(comLetras).raw().toBuffer({ resolveWithObject: true });
  const k = info.width / (await pg.evaluate(() => innerWidth)), anel = Math.max(1, Math.round(2 * k));
  return linhas.map((l) => {
    const Lt = lum(l.cor), v = [];
    for (const q of l.rects) {
      const x0 = Math.max(0, Math.floor(q.x * k)), x1 = Math.min(info.width, Math.ceil((q.x + q.w) * k)), y0 = Math.max(0, Math.floor(q.y * k)), y1 = Math.min(info.height, Math.ceil((q.y + q.h) * k));
      const W = x1 - x0, H = y1 - y0, traco = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = ((y + y0) * info.width + x + x0) * info.channels;
        traco[y * W + x] = Math.abs(dl[i] - data[i]) + Math.abs(dl[i + 1] - data[i + 1]) + Math.abs(dl[i + 2] - data[i + 2]) > 60 ? 1 : 0;
      }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let perto = false;
        for (let dy = -anel; dy <= anel && !perto; dy++) for (let dx = -anel; dx <= anel; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < H && xx >= 0 && xx < W && traco[yy * W + xx]) { perto = true; break; } }
        if (!perto) continue;
        const i = ((y + y0) * info.width + x + x0) * info.channels; v.push(razao(Lt, lum([data[i], data[i + 1], data[i + 2]])));
      }
    }
    v.sort((a, b) => a - b);
    const alvo = l.titulo ? 3 : 4.5;
    return { texto: l.texto.slice(0, 40), p05: v.length ? +v[Math.floor(v.length * 0.05)].toFixed(2) : 0, alvo };
  });
}

const arq = join(SAIDA, 'grade.jsonl'); rmSync(arq, { force: true });
const pousos = [];
for (const W of LARGURAS) for (const tema of TEMAS) {
  const ap = W <= 430 ? { ...IPHONE, viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 } } : { ...DESKTOP, viewport: { width: W, height: W >= 1200 ? 900 : 768 } };
  if (!movimento) ap.reducedMotion = 'reduce';
  const pg = await entrarNoApp('sindico', ap, { tema });
  for (const s of SETORES) {
    if (movimento) { await pg.goto(new URL('#/', pg.url()).href); await pronto(pg); await pg.waitForTimeout(1200); await pg.click(`[data-teste="entrar-${s}"]`); }
    else { await pg.goto(new URL(`#/s/${s}`, pg.url()).href); await pronto(pg); }
    await pg.waitForFunction((s) => { const l = document.querySelector('[data-teste="leitura"]'); return l?.dataset.ativa === 'true' && l.dataset.setor === s && l.dataset.veu && !document.querySelector('.palco-cena')?.dataset.clip; }, s, { timeout: 60000 }).catch(() => {});
    await pg.waitForFunction(() => !/…/.test(document.querySelector('[data-teste="dado-setor"]')?.textContent ?? '…'), null, { timeout: 15000 }).catch(() => {});
    await pg.waitForTimeout(900);
    const est = await pg.evaluate(() => { const l = document.querySelector('[data-teste="leitura"]');
      return { veu: +(l.dataset.veu ?? 0), reforco: +(l.dataset.reforco ?? 0), polaridade: l.dataset.polaridade, niveis: l.dataset.niveis, desfoque: l.dataset.desfoque, forma: l.dataset.forma }; });
    const linhas = await contrastes(pg);
    const reg = { setor: s, largura: W, tema, ...est, veuSomado: +(1 - (1 - est.veu) * (1 - est.reforco)).toFixed(3), falhas: linhas.filter((x) => x.p05 < x.alvo).map((x) => `${x.texto}=${x.p05}`), menorFolga: +linhas.reduce((m, x) => Math.min(m, x.p05 / x.alvo), 9).toFixed(2), linhas };
    appendFileSync(arq, JSON.stringify(reg) + '\n'); pousos.push(reg);
    console.log(`${W} ${tema} ${s}: véu ${est.veu} reforço ${est.reforco} ${est.polaridade ?? ''} ${est.forma ?? ''} · menor folga ${reg.menorFolga}${reg.falhas.length ? ' · FALHAS ' + reg.falhas.join('; ') : ''}`);
  }
  if (pg.erros.length) console.log('erros', pg.erros);
  await pg.context().close();
}
await fecharNavegador();
const resumo = { pousos: pousos.length, falhas: pousos.flatMap((p) => p.falhas.map((f) => `${p.largura} ${p.tema} ${p.setor}: ${f}`)), menorFolga: Math.min(...pousos.map((p) => p.menorFolga)),
  veuMax: Math.max(...pousos.map((p) => p.veu)), reforcoMax: Math.max(...pousos.map((p) => p.reforco)), comReforco: pousos.filter((p) => p.reforco > 0).length,
  veuSomadoMax: Math.max(...pousos.map((p) => p.veuSomado)), invertidos: pousos.filter((p) => p.polaridade === 'invertida').length, emFaixa: pousos.filter((p) => p.forma === 'faixa').length };
writeFileSync(join(SAIDA, 'resumo.json'), JSON.stringify(resumo, null, 1));
console.log(JSON.stringify(resumo));
