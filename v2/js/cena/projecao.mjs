// Projeção de pontos 3D numa vista pré-renderizada (sem three.js): a mesma câmera do render (posição, alvo, fov
// vertical, descentramento de lente) e a mesma acomodação da imagem na tela (object-fit: cover + object-position).
// Usada pelo modo leve do Jurídico para ligar cada unidade ao seu lugar na fachada.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };

/** Ponto do mundo → [u, v] na imagem inteira (0..1, v para baixo) e profundidade. `pose` = { pos, alvo, fov, desvio }. */
export function projetor(pose, aspecto) {
  const f = norm(sub(pose.alvo, pose.pos)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
  const t = 1 / Math.tan((pose.fov * Math.PI) / 360), [dx, dy] = pose.desvio ?? [0, 0];
  return (p) => {
    const d = sub(p, pose.pos), z = dot(d, f);
    const nx = (dot(d, r) / z) * (t / aspecto), ny = (dot(d, u) / z) * t;
    return [(nx + 1) / 2 - dx, (1 - ny) / 2 - dy, z];
  };
}

/** [u, v] da imagem → pixels do elemento que a mostra com object-fit: cover. */
export function acomodacao(el, aspectoImagem) {
  const W = el.clientWidth, H = el.clientHeight;
  const cs = getComputedStyle(el), [px, py] = (cs.objectPosition || '50% 50%').split(' ').map((v) => parseFloat(v) / 100);
  const s = Math.max(W / aspectoImagem, H), iw = aspectoImagem * s, ih = s; // altura da imagem = s (unidade: px)
  const ox = (W - iw) * (Number.isFinite(px) ? px : 0.5), oy = (H - ih) * (Number.isFinite(py) ? py : 0.5);
  return { W, H, paraTela: ([uu, vv]) => [ox + uu * iw, oy + vv * ih] };
}
