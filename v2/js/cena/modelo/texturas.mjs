// Texturas procedurais (determinísticas) para os materiais PBR da cena-mestre.
// Cada textura nasce de um campo de altura em escala física: `tam` metros por repetição. O mapa de cor, o de
// rugosidade e o normal saem do mesmo campo, para que relevo, brilho e cor concordem.
import * as THREE from 'three';

export function prng(semente) {
  let a = semente >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Ruído de valor periódico (a textura repete sem emenda).
function grade(n, rnd) { const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = rnd(); return g; }
function amostra(g, n, x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const i = (a, b) => g[((b % n) + n) % n * n + ((a % n) + n) % n];
  const a = i(x0, y0) + (i(x0 + 1, y0) - i(x0, y0)) * sx, b = i(x0, y0 + 1) + (i(x0 + 1, y0 + 1) - i(x0, y0 + 1)) * sx;
  return a + (b - a) * sy;
}
/** Campo fBm periódico de tamanho `px`, com frequência base `f` (células por repetição) e `oit` oitavas. */
export function fbm(px, { semente = 1, f = 4, oit = 5, ganho = 0.5 } = {}) {
  const rnd = prng(semente), camadas = [];
  for (let o = 0; o < oit; o++) { const n = f << o; camadas.push({ n, g: grade(n, rnd), amp: ganho ** o }); }
  const h = new Float32Array(px * px); let soma = 0; camadas.forEach((c) => { soma += c.amp; });
  for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
    let v = 0; for (const c of camadas) v += amostra(c.g, c.n, (x / px) * c.n, (y / px) * c.n) * c.amp;
    h[y * px + x] = v / soma;
  }
  return h;
}

function canvas(px) { const c = document.createElement('canvas'); c.width = c.height = px; return c; }

function texDeDados(px, preencher, { srgb = false } = {}) {
  const c = canvas(px), ctx = c.getContext('2d'), img = ctx.createImageData(px, px);
  for (let i = 0; i < px * px; i++) { const [r, g, b] = preencher(i); img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255; }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Normal map a partir do campo de altura (Sobel), `forca` em unidades de relevo por pixel. */
export function normalDeAltura(h, px, forca = 2) {
  const H = (x, y) => h[((y + px) % px) * px + ((x + px) % px)];
  return texDeDados(px, (i) => {
    const x = i % px, y = (i / px) | 0;
    const dx = (H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x - 1, y) + H(x - 1, y + 1));
    const dy = (H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x, y - 1) + H(x + 1, y - 1));
    const n = new THREE.Vector3(-dx * forca, dy * forca, 1).normalize();
    return [(n.x * 0.5 + 0.5) * 255, (n.y * 0.5 + 0.5) * 255, (n.z * 0.5 + 0.5) * 255];
  });
}

const misturar = (a, b, t) => a.clone().lerp(b, Math.min(1, Math.max(0, t)));

/**
 * Ruído celular periódico (Worley): `n` células por repetição. Devolve, por pixel, a distância à semente mais próxima
 * (f1, em unidades de célula), a diferença para a segunda (borda = f2 − f1) e um número estável da célula (id ∈ [0, 1)).
 * Serve para agregado de asfalto, lascas de casca, grãos de granito.
 */
export function worley(px, n, semente = 1) {
  const rnd = prng(semente), sx = new Float32Array(n * n), sy = new Float32Array(n * n), sid = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { sx[i] = rnd(); sy[i] = rnd(); sid[i] = rnd(); }
  const f1 = new Float32Array(px * px), borda = new Float32Array(px * px), id = new Float32Array(px * px);
  for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
    const u = (x / px) * n, v = (y / px) * n, ci = Math.floor(u), cj = Math.floor(v);
    let d1 = 9, d2 = 9, k1 = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const i = ci + di, j = cj + dj, ii = ((i % n) + n) % n, jj = ((j % n) + n) % n, k = jj * n + ii;
      const dx = i + sx[k] - u, dy = j + sy[k] - v, d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; d1 = d; k1 = k; } else if (d < d2) d2 = d;
    }
    const o = y * px + x;
    f1[o] = Math.sqrt(d1); borda[o] = Math.sqrt(d2) - Math.sqrt(d1); id[o] = sid[k1];
  }
  return { f1, borda, id };
}

/** Hash estável [0, 1) de dois inteiros (tom de peças, placas, ripas). */
export function hash2(a, b) { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }

/** Textura de dados escalar (canal R) periódica, para variação de grande escala nos materiais (ver materiais.mjs). */
export function texturaEscalar(h, px) {
  return texDeDados(px, (i) => { const v = Math.max(0, Math.min(255, h[i] * 255)); return [v, v, v]; });
}

/**
 * Conjunto PBR a partir de uma função de altura/cor.
 * @param {number} px      resolução
 * @param {(x:number,y:number)=>{h:number,cor:THREE.Color,rug:number}} campo  x,y em [0,1)
 */
export function conjunto(px, campo, { normal = 2 } = {}) {
  // guarda só arrays tipados (texturas de 1024² não cabem como milhões de objetos Color)
  const h = new Float32Array(px * px), rgb = new Float32Array(px * px * 3), rg = new Float32Array(px * px);
  for (let i = 0; i < px * px; i++) {
    const s = campo((i % px) / px, ((i / px) | 0) / px);
    h[i] = s.h; rg[i] = s.rug;
    const c = s.cor; rgb[i * 3] = c.r ?? c[0]; rgb[i * 3 + 1] = c.g ?? c[1]; rgb[i * 3 + 2] = c.b ?? c[2];
  }
  const cor = texDeDados(px, (i) => [srgb8(rgb[i * 3]), srgb8(rgb[i * 3 + 1]), srgb8(rgb[i * 3 + 2])], { srgb: true });
  const rug = texDeDados(px, (i) => [0, Math.max(0, Math.min(1, rg[i])) * 255, 0]); // canal G = rugosidade
  return { map: cor, roughnessMap: rug, normalMap: normalDeAltura(h, px, normal) };
}

/** Linear → sRGB em 0..255. */
function srgb8(v) {
  v = Math.max(0, Math.min(1, v));
  return 255 * (v < 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
}

export { misturar };

// --- folhagem recortada por alfa (desenho em canvas 2D) ------------------------------------------------------------

/** Textura RGBA desenhada num canvas `l` × `a` (sRGB, alfa recortado no material com alphaTest). */
export function texturaDesenho(l, a, desenhar) {
  const c = document.createElement('canvas'); c.width = l; c.height = a;
  const ctx = c.getContext('2d');
  desenhar(ctx, l, a);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

const hexDe = (r, g, b) => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;

/**
 * Fronde pinada de palmeira (palmeira-imperial e palmeiras jovens, FOT): ráquis no meio (u = 0,5), base embaixo
 * (v = 0) e ponta em cima (v = 1); folíolos finos e longos, inclinados para a ponta, com tons variados.
 */
export function texFronde(semente = 5) {
  const rnd = prng(semente);
  return texturaDesenho(256, 1024, (ctx, l, a) => {
    ctx.clearRect(0, 0, l, a);
    const meio = l / 2, n = 120;
    for (let i = 0; i < n; i++) {
      const t = 0.1 + 0.88 * (i / n), y = a * (1 - t);
      const comp = (l / 2 - 4) * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.02)), 0.55) * (0.85 + rnd() * 0.15);
      for (const lado of [-1, 1]) {
        const ang = (0.62 + rnd() * 0.25) * (1 - 0.35 * t); // folíolos mais deitados para a ponta
        const dx = Math.cos(ang) * comp * lado, dy = -Math.sin(ang) * comp;
        const w = 5.5 + rnd() * 3, k = 0.75 + rnd() * 0.4; // folíolos largos o bastante para o alfa sobreviver aos mipmaps
        const verde = [62 * k + rnd() * 10, 94 * k + rnd() * 16, 38 * k + rnd() * 8];
        ctx.fillStyle = hexDe(...verde);
        ctx.beginPath();
        ctx.moveTo(meio, y);
        ctx.quadraticCurveTo(meio + dx * 0.5 - lado * w, y + dy * 0.5 + w, meio + dx, y + dy);
        ctx.quadraticCurveTo(meio + dx * 0.5 + lado * w, y + dy * 0.5 - w, meio, y - 2);
        ctx.fill();
      }
    }
    // ráquis: mais grossa e clara na base, afinando para a ponta
    for (let y = 0; y < a; y += 2) {
      const t = 1 - y / a, w = 1.5 + 4 * (1 - t);
      ctx.fillStyle = hexDe(150 - 40 * t, 160 - 30 * t, 96 - 30 * t);
      ctx.fillRect(meio - w / 2, y, w, 2);
    }
  });
}

/** Cacho de folhas miúdas para os cartões das copas jovens e dos arbustos (FOT: árvores jovens, podocarpos). */
export function texRamo(semente = 9, { folhas = 260, comp = [18, 28], larg = [8, 12], cores = [[70, 104, 44], [92, 120, 52], [56, 84, 36]] } = {}) {
  const rnd = prng(semente);
  return texturaDesenho(256, 256, (ctx, l, a) => {
    ctx.clearRect(0, 0, l, a);
    ctx.strokeStyle = 'rgb(84,70,52)'; ctx.lineWidth = 2;
    for (let k = 0; k < 5; k++) { // galhinhos
      const an = rnd() * Math.PI * 2; ctx.beginPath(); ctx.moveTo(l / 2, a / 2); ctx.lineTo(l / 2 + Math.cos(an) * 95, a / 2 + Math.sin(an) * 95); ctx.stroke();
    }
    for (let i = 0; i < folhas; i++) {
      const r = Math.sqrt(rnd()) * 108, an = rnd() * Math.PI * 2;
      const x = l / 2 + Math.cos(an) * r, y = a / 2 + Math.sin(an) * r;
      const c = cores[Math.floor(rnd() * cores.length)], k = 0.8 + rnd() * 0.4;
      ctx.fillStyle = hexDe(c[0] * k, c[1] * k, c[2] * k);
      ctx.save(); ctx.translate(x, y); ctx.rotate(rnd() * Math.PI * 2);
      ctx.beginPath(); ctx.ellipse(0, 0, (comp[0] + rnd() * (comp[1] - comp[0])) / 2, (larg[0] + rnd() * (larg[1] - larg[0])) / 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  });
}

/** Folha em leque (palmeira-leque, FOT IMG_6712): segmentos radiais a partir do pecíolo (embaixo, no meio). */
export function texLeque(semente = 7) {
  const rnd = prng(semente);
  return texturaDesenho(256, 256, (ctx, l, a) => {
    ctx.clearRect(0, 0, l, a);
    const cx = l / 2, cy = a - 20, n = 44;
    for (let i = 0; i < n; i++) {
      const ang = Math.PI * (1.08 + 0.84 * (i / (n - 1))) + (rnd() - 0.5) * 0.03, R = 96 + rnd() * 18, w = 0.05;
      const k = 0.8 + rnd() * 0.35, verde = [86 * k, 112 * k, 60 * k];
      ctx.fillStyle = hexDe(...verde);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * 10, cy + Math.sin(ang) * 10);
      ctx.lineTo(cx + Math.cos(ang - w) * R * 0.8, cy + Math.sin(ang - w) * R * 0.8);
      ctx.lineTo(cx + Math.cos(ang - 0.01) * R, cy + Math.sin(ang - 0.01) * R + 8); // ponta caída
      ctx.lineTo(cx + Math.cos(ang + w) * R * 0.8, cy + Math.sin(ang + w) * R * 0.8);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgb(120,128,80)'; ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.fill();
  });
}

// --- porcelanato das salas (Administração e base da zeladora) ------------------------------------------------------

/**
 * Porcelanato retificado de `lado` m (FOT adm.jpg / 07.jpg: cinza ~60 × 60, acabamento acetinado) com rejunte fino de
 * `junta` m, `rep` m por repetição (múltiplo do lado). Mesma convenção dos outros campos (materiais.mjs): devolve o
 * conjunto PBR { map, roughnessMap, normalMap }. Cada placa tem um tom e um veio "cimentício" próprios (nuvens largas
 * e pintas finas), uma leve diferença de plano nas bordas (dente de 0,3 mm, o normal map pega a luz rasante) e um
 * brilho que varia pouco entre as placas; o rejunte é fosco e um pouco mais escuro que a peça.
 * @param {string} cor     cor média da peça (sRGB)
 * @param {number} semente
 */
export function campoPorcelanato(cor, semente, { rep = 1.2, lado = 0.6, junta = 0.002, rejunte = null, rug = 0.42, px = 512 } = {}) {
  const nuvem = fbm(px, { semente, f: 6, oit: 5, ganho: 0.55 }), fino = fbm(px, { semente: semente + 1, f: 96, oit: 2 });
  const pinta = worley(px, Math.round(rep / 0.004), semente + 2);
  const base = new THREE.Color(cor), rj = rejunte ? new THREE.Color(rejunte) : base.clone().multiplyScalar(0.62);
  const n = rep / lado;
  return conjunto(px, (x, y) => {
    const i = ((y * px) | 0) * px + ((x * px) | 0);
    const ux = (x * n) % 1, uy = (y * n) % 1, borda = Math.min(ux, 1 - ux, uy, 1 - uy) * lado; // m até a junta
    if (borda < junta / 2) return { h: 0, cor: rj.clone().multiplyScalar(0.96 + 0.08 * fino[i]), rug: 0.92 };
    const ci = Math.floor(x * n), cj = Math.floor(y * n), tom = hash2(ci + semente, cj), giro = hash2(cj + 3, ci + semente);
    // veio da peça: a nuvem de grande escala lida em outro lugar para cada placa (as placas não se repetem)
    const j = ((((y + giro * 0.37) % 1) * px) | 0) * px + ((((x + tom * 0.53) % 1) * px) | 0);
    const v = nuvem[j];
    let k = 0.93 + 0.08 * tom + 0.16 * (v - 0.5) + 0.03 * (fino[i] - 0.5);
    if (pinta.id[i] > 0.93) k *= 0.82; else if (pinta.id[i] < 0.05) k *= 1.08;
    const chanfro = Math.min(1, (borda - junta / 2) / 0.0012); // quina boleada da peça retificada
    return { h: 0.75 + 0.25 * chanfro + 0.02 * v, cor: base.clone().multiplyScalar(k), rug: rug + 0.06 * (tom - 0.5) + 0.05 * (v - 0.5) };
  }, { normal: 1.4 });
}
