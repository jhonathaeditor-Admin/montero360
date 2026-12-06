// Prancha PRIVADA de conferência (fica em saida/fontes-privadas/conferencia/, fora do Git e fora do app):
//   • planta com o mapa de cobertura das fontes (confirmado / provisório / sem fonte) desenhado a partir dos dados;
//   • projeção ortográfica do modelo e, se existir, a sobreposição com a prancha F01;
//   • a órbita em quatro ângulos e vistas da entrada, passeio, garagem, lazer, área técnica e fachadas;
//   • a tabela de cobertura com a fonte de cada item e o que ainda é provisório.
//   node scripts/cena360/prancha.mjs [--tema claro|escuro] [--n 8]
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirEstudio, RAIZ } from './estudio.mjs';

const args = process.argv.slice(2);
const opc = (k, p) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : p; };
const TEMA = opc('tema', 'claro'), N = Number(opc('n', 8));
const SAIDA = join(RAIZ, 'saida/fontes-privadas/conferencia');
const dados = JSON.parse(readFileSync(join(RAIZ, 'scripts/cena360/dados/condominio.json'), 'utf8'));
mkdirSync(SAIDA, { recursive: true });

const VISTAS = [
  { id: 'orbita-000', titulo: 'Órbita 0° — vista aérea inicial (Av. das Indústrias e Rua Almerinda)', tomada: 'orbita', t: 0, l: 1280, a: 720 },
  { id: 'orbita-090', titulo: 'Órbita 90°', tomada: 'orbita', t: 0.25, l: 1280, a: 720 },
  { id: 'orbita-180', titulo: 'Órbita 180° — fundos', tomada: 'orbita', t: 0.5, l: 1280, a: 720 },
  { id: 'orbita-270', titulo: 'Órbita 270° — divisa lateral', tomada: 'orbita', t: 0.75, l: 1280, a: 720 },
  { id: 'entrada', titulo: 'Entrada: guarita, portões e acesso de pedestres (nível dos olhos, 1,6 m)', pose: { pos: [45.5, 1.6, -117.5], alvo: [47.5, 2.2, -100], fov: 55 }, l: 1280, a: 720 },
  { id: 'passeio', titulo: 'Passeio público da Av. das Indústrias e muro frontal', pose: { pos: [18, 1.6, -118.8], alvo: [40, 1.3, -113.6], fov: 55 }, l: 1280, a: 720 },
  { id: 'garagem', titulo: 'Garagem: fileira F06 coberta (Obras)', tomada: 'chegada-obras', t: 1, l: 1280, a: 720 },
  { id: 'lazer', titulo: 'Lazer: piscinas, deck, gradil e playground', pose: { pos: [70, 1.6, -96], alvo: [74, 1, -80], fov: 58 }, l: 1280, a: 720 },
  { id: 'tecnica', titulo: 'Área técnica: caixa d’água aflorada e casa de máquinas (fundos)', pose: { pos: [64, 5, -24], alvo: [77, 2, -4], fov: 50 }, l: 1280, a: 720 },
  { id: 'fachada-b3', titulo: 'Fachada 01 (entrada) do bloco 3 — vista do Jurídico', tomada: 'juridico-B3-frente', t: 1, l: 1280, a: 720 },
  { id: 'fachada-b4', titulo: 'Fundos do bloco 4 (voltados para a Rua Almerinda)', tomada: 'juridico-B4-fundos', t: 1, l: 1280, a: 720 },
  { id: 'altura', titulo: 'Relação de alturas: torres × edificações comuns × coberturas (vista lateral baixa)', pose: { pos: [140, 6, -60], alvo: [44, 9, -55], fov: 30 }, l: 1600, a: 600 },
  { id: 'orto', titulo: 'Projeção ortográfica do modelo (topo da imagem = topo da prancha F01)', pose: { pos: [44.3, 300, -60], alvo: [44.3, 0, -60], cima: [0, 0, -1], orto: { largura: 140 } }, l: 1400, a: 1400 },
];

// ---------- mapa de cobertura (2D, pelos dados) ----------
const COR = { confirmado: '#2e8b57', provisorio: '#d79a1d', divergente: '#c2662d', sem_fonte: '#c0392b' };
const estado = (s) => { const k = String(s ?? 'sem_fonte').split(' ')[0].toLowerCase(); return COR[k] ? k : k.startsWith('prov') ? 'provisorio' : k.startsWith('conf') ? 'confirmado' : 'sem_fonte'; };
function mapaCobertura() {
  const [xmin, xmax, zmin, zmax] = [-8, 98, -128, 8], k = 9, W = (xmax - xmin) * k, H = (zmax - zmin) * k;
  const P = ([x, z]) => `${((x - xmin) * k).toFixed(1)},${((z - zmin) * k).toFixed(1)}`;
  const el = [];
  el.push(`<polygon points="${dados.lote.poligono.map(P).join(' ')}" fill="#f4f1ea" stroke="#333" stroke-width="2"/>`);
  for (const e of dados.implantacao?.elementos ?? []) {
    const c = COR[estado(e.status)];
    if (e.poligono) el.push(`<polygon points="${e.poligono.map(P).join(' ')}" fill="${c}" fill-opacity=".28" stroke="${c}" stroke-width=".8"><title>${e.nome} — ${e.status} — ${(e.fonte ?? '').replace(/"/g, '')}</title></polygon>`);
    else if (e.linha) el.push(`<polyline points="${e.linha.map(P).join(' ')}" fill="none" stroke="${c}" stroke-width="${Math.max(2, (e.espessura ?? 0.15) * k)}"><title>${e.nome} — ${e.status}</title></polyline>`);
  }
  // cobertura das vagas: existência confirmada (SIN), detalhes provisórios (hachura)
  for (const f of dados.fileiras) el.push(`<rect x="${(f.x0 - xmin) * k}" y="${(f.z0 - zmin) * k}" width="${(f.x1 - f.x0) * k}" height="${(f.z1 - f.z0) * k}" fill="url(#hach)" stroke="${COR.provisorio}" stroke-width="1.2"><title>Cobertura ${f.id}: existência confirmada (síndico); altura, perfis e telha provisórios</title></rect>`);
  for (const t of dados.torres) {
    const r = [[t.x - 6.085, t.z - 20.385], [t.x + 6.085, t.z - 20.385], [t.x + 6.085, t.z + 20.385], [t.x - 6.085, t.z + 20.385]];
    el.push(`<polygon points="${r.map(P).join(' ')}" fill="${COR.confirmado}" fill-opacity=".45" stroke="#1d5e3a" stroke-width="2"><title>Bloco ${t.bloco}: posição, contorno, níveis e vãos da Fachada 01 confirmados (F01–F06); fundos e cores provisórios</title></polygon>`);
    el.push(`<text x="${(t.x - xmin) * k}" y="${(t.z - zmin) * k}" font-size="34" font-weight="700" text-anchor="middle" fill="#fff" stroke="#1d5e3a" stroke-width="1">B${t.bloco}</text>`);
  }
  const leg = Object.entries({ confirmado: 'confirmado', provisorio: 'provisório', divergente: 'divergente', sem_fonte: 'sem fonte' })
    .map(([k2, t], i) => `<rect x="${20 + i * 190}" y="${H - 44}" width="26" height="26" fill="${COR[k2]}" fill-opacity=".6"/><text x="${54 + i * 190}" y="${H - 24}" font-size="22">${t}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui,sans-serif">
<defs><pattern id="hach" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="10" fill="${COR.provisorio}" fill-opacity=".12"/><line x1="0" y1="0" x2="0" y2="10" stroke="${COR.provisorio}" stroke-width="3" stroke-opacity=".5"/></pattern></defs>
<rect width="100%" height="100%" fill="#fff"/>${el.join('\n')}${leg}
<text x="20" y="34" font-size="22" font-weight="700">Mapa de cobertura — Spazio Montero (topo = topo da F01)</text></svg>`;
}

const e = await abrirEstudio({ privado: true, largura: 1400, altura: 1400 });
const resumo = await e.chamar('carregar', TEMA, 'condominio');
const imagens = [];
for (const v of VISTAS) {
  const arq = `vista-${v.id}-${TEMA}.png`;
  const o = { tema: TEMA, tomada: v.tomada ?? 'orbita', t: v.t ?? 0, formato: 'paisagem', l: v.l, a: v.a, n: N };
  if (v.pose) o.pose = v.pose;
  writeFileSync(join(SAIDA, arq), await e.png(o));
  imagens.push({ ...v, arq });
  console.log('✓', v.id);
}
await e.fechar();
writeFileSync(join(SAIDA, 'mapa-cobertura.svg'), mapaCobertura());

const cob = resumo.cobertura ?? [];
const grupos = {};
for (const c of cob) (grupos[estado(c.status)] ??= []).push(c);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const tabela = (lista) => `<table><tr><th>Item</th><th>Situação</th><th>Fonte</th><th>Observação</th></tr>${lista.map((c) => `<tr><td>${esc(c.nome)}</td><td><span class="st ${estado(c.status)}">${esc(c.status)}</span></td><td>${esc(c.fonte)}</td><td>${esc(c.obs)}</td></tr>`).join('')}</table>`;
// nome e caminho do arquivo de cada prancha: registro privado (gerado por fontes/implantacao.py, fora do Git)
const REG = join(RAIZ, 'saida/fontes-privadas/registro-fontes.json');
const registro = existsSync(REG) ? JSON.parse(readFileSync(REG, 'utf8')) : {};
const arquivoDe = (k, f) => (registro[k]?.length ? registro[k].map((r) => r.caminho ?? r.arquivo).join(' · ') : f.documento ?? f.arquivo ?? '');
const fontes = Object.entries(dados.fontes).map(([k, f]) => `<tr><td><b>${k}</b></td><td>${esc(f.prancha)}</td><td>${esc(f.conteudo)}</td><td>${esc(arquivoDe(k, f))}</td></tr>`).join('');
const sobreposicao = ['ortografica-x-F01.png', 'ortografica-x-F01-lado-a-lado.png'].filter((f) => existsSync(join(SAIDA, f)));
const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Prancha de conferência — Spazio Montero (PRIVADA)</title>
<style>body{font:15px/1.45 system-ui,sans-serif;margin:24px;color:#222;max-width:1500px}h1{margin:0 0 4px}h2{margin:28px 0 8px;border-bottom:2px solid #ddd}
.aviso{background:#fff4d6;border:1px solid #e0c070;padding:8px 12px;border-radius:8px}.grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(440px,1fr));gap:14px}
figure{margin:0}figure img{width:100%;border-radius:8px;border:1px solid #ddd}figcaption{font-size:13px;color:#555;margin-top:4px}
table{border-collapse:collapse;width:100%;font-size:13px}td,th{border-bottom:1px solid #eee;padding:5px 8px;text-align:left;vertical-align:top}
.st{padding:1px 8px;border-radius:999px;color:#fff;font-size:12px}.st.confirmado{background:${COR.confirmado}}.st.provisorio{background:${COR.provisorio}}.st.divergente{background:${COR.divergente}}.st.sem_fonte{background:${COR.sem_fonte}}
.contagem span{margin-right:16px}</style>
<h1>Prancha de conferência — Spazio Montero</h1>
<p class="aviso"><b>Documento privado de produção.</b> Relaciona o modelo às pranchas e fotos do condomínio. Não publicar. Tema: ${TEMA}; ${resumo.triangulos?.toLocaleString('pt-BR')} triângulos; render por acumulação (${N} amostras) em Chromium sem GPU.</p>
<p class="contagem">${Object.entries(grupos).map(([k, l]) => `<span class="st ${k}">${k}</span> ${l.length}`).join(' ')}</p>
<h2>1. Conjunto inteiro em planta: mapa de cobertura</h2><figure><img src="mapa-cobertura.svg" alt="Mapa de cobertura"><figcaption>Cores pelo estado de cada elemento da implantação digitalizada (F01). Coberturas das vagas: existência confirmada pelo síndico; dimensões, perfis e telha provisórios (hachura).</figcaption></figure>
<h2>2. Projeção ortográfica × prancha F01</h2><div class="grade">${imagens.filter((i) => i.id === 'orto').map((i) => `<figure><img src="${i.arq}"><figcaption>${esc(i.titulo)}</figcaption></figure>`).join('')}${sobreposicao.map((f) => `<figure><img src="${f}"><figcaption>${f}</figcaption></figure>`).join('')}</div>
<h2>3. Órbita</h2><div class="grade">${imagens.filter((i) => i.id.startsWith('orbita')).map((i) => `<figure><img src="${i.arq}"><figcaption>${esc(i.titulo)}</figcaption></figure>`).join('')}</div>
<h2>4. Entrada, passeio, garagem, lazer, área técnica, fachadas e alturas</h2><div class="grade">${imagens.filter((i) => !i.id.startsWith('orbita') && i.id !== 'orto').map((i) => `<figure><img src="${i.arq}"><figcaption>${esc(i.titulo)}</figcaption></figure>`).join('')}</div>
<h2>5. Provisório e sem fonte (o que falta confirmar)</h2>${tabela([...(grupos.sem_fonte ?? []), ...(grupos.divergente ?? []), ...(grupos.provisorio ?? [])])}
<h2>6. Confirmado</h2>${tabela(grupos.confirmado ?? [])}
<h2>7. Fontes</h2><table><tr><th>Código</th><th>Prancha</th><th>Conteúdo</th><th>Arquivo</th></tr>${fontes}</table>
</html>`;
writeFileSync(join(SAIDA, `prancha-${TEMA}.html`), html);
console.log(`prancha: ${join(SAIDA, `prancha-${TEMA}.html`)} (${cob.length} itens de cobertura)`);
