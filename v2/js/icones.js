// Família de ícones do Montero360: desenhados numa grade de 24 × 24, traço de 1,6 com pontas arredondadas, na cor do
// texto (currentColor). Substituem os emojis: mesmo peso em todos os aparelhos e nos dois temas.
// Uso: icone('camera') → <svg aria-hidden="true">. Um botão só com ícone precisa de aria-label no próprio botão.
const NS = 'http://www.w3.org/2000/svg';

// Cada ícone: lista de [elemento, atributos]. Só formas simples, sem preenchimento (exceto onde indicado).
const P = (d) => ['path', { d }];
const C = (cx, cy, r) => ['circle', { cx, cy, r }];
const R = (x, y, width, height, rx = 1.5) => ['rect', { x, y, width, height, rx }];

const ICONES = {
  camera: [P('M4.5 8h2.8l1.6-2.3h6.2L16.7 8h2.8a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18V9.5A1.5 1.5 0 0 1 4.5 8z'), C(12, 13.4, 3.4)],
  documento: [P('M6.5 3.5h7.3l4.2 4.2v12.3a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z'), P('M13.5 3.5v4.5H18'), P('M9 12.5h6M9 16h6')],
  recibo: [P('M6 3.5h12v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3z'), P('M9 8h6M9 11.5h6M9 15h3.5')],
  enviar: [P('M12 20V9.5M7.5 13.5 12 9l4.5 4.5'), P('M5 4.5h14')],
  menu: [P('M4 7h16M4 12h16M4 17h16')],
  microfone: [R(9, 3.5, 6, 10.5, 3), P('M5.8 11a6.2 6.2 0 0 0 12.4 0M12 17.2v3.3M9 20.5h6')],
  sol: [C(12, 12, 3.8), P('M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4')],
  lua: [P('M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1z')],
  ajustes: [P('M4 7h9M17 7h3M4 17h3M11 17h9'), C(15, 7, 2), C(9, 17, 2)],
  chave: [C(8, 15.5, 3.6), P('M10.6 13 19 4.5M16 7.5l2.4 2.4M13.6 9.9l2 2')],
  sair: [P('M14 4h3.5A1.5 1.5 0 0 1 19 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14'), P('M10 8l-4 4 4 4M6 12h9')],
  usuario: [C(12, 8.5, 3.6), P('M5 20a7 7 0 0 1 14 0')],
  'seta-esquerda': [P('M19 12H5M11 6l-6 6 6 6')],
  'seta-direita': [P('M5 12h14M13 6l6 6-6 6')],
  'seta-diagonal': [P('M7 17 17 7M9 7h8v8')],
  avancar: [P('M9.5 6l6 6-6 6')],
  abaixo: [P('M6 9.5l6 6 6-6')],
  acima: [P('M6 14.5l6-6 6 6')],
  mais: [P('M12 5v14M5 12h14')],
  ok: [P('M5 12.5l4.5 4.5L19 7.5')],
  fechar: [P('M6 6l12 12M18 6 6 18')],
  parar: [R(6.5, 6.5, 11, 11, 2)],
  alerta: [P('M10.6 4.8a1.6 1.6 0 0 1 2.8 0l7.4 13a1.6 1.6 0 0 1-1.4 2.4H4.6a1.6 1.6 0 0 1-1.4-2.4z'), P('M12 10v4M12 17.2v.1')],
  lupa: [C(11, 11, 6.2), P('M15.6 15.6 20 20')],
  vinculo: [P('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1'), P('M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1')],
  clipe: [P('M19.5 11.5 12 19a4.9 4.9 0 0 1-7-7l8.2-8.2a3.3 3.3 0 0 1 4.7 4.7l-8.2 8.2a1.6 1.6 0 0 1-2.3-2.3L15 6.8')],
  cadeado: [R(5, 10.5, 14, 10, 1.6), P('M8 10.5V7.8a4 4 0 0 1 8 0v2.7M12 14.5v2.5')],
  baixar: [P('M12 4v11M7 10.5l5 5 5-5M5 20h14')],
  atualizar: [P('M19.4 12a7.4 7.4 0 1 1-2.1-5.2'), P('M19.5 4.5v4h-4')],
  caneta: [P('M4.5 19.5l.9-4.2L15.6 5.1a2 2 0 0 1 2.9 0l.4.4a2 2 0 0 1 0 2.9L8.7 18.6z'), P('M13.6 7.1l3.3 3.3')],
  externo: [P('M14 4h6v6M20 4l-8.5 8.5'), P('M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10')],
  imagem: [R(3.5, 4.5, 17, 15, 1.6), C(9, 9.5, 1.6), P('M3.8 17 9 12l4 4 2.5-2.5 5 5')],
  sugestao: [P('M12 3.5l1.7 5 5 1.7-5 1.7-1.7 5-1.7-5-5-1.7 5-1.7z'), P('M18.5 15.5v4M16.5 17.5h4')],
  ideia: [P('M9.5 17.5h5M10.3 20.5h3.4'), P('M12 3.5a5.9 5.9 0 0 0-3.4 10.7c.5.4.9 1 .9 1.7v.1h5v-.1c0-.7.4-1.3.9-1.7A5.9 5.9 0 0 0 12 3.5z')],
  bussola: [C(12, 12, 8.5), P('M15.4 8.6l-1.9 4.9-4.9 1.9 1.9-4.9z')],
  calendario: [R(3.5, 5, 17, 15.5, 1.6), P('M3.5 9.8h17M8 3v4M16 3v4'), P('M7.8 13.6h2M14.2 13.6h2M7.8 17h2')],
  relogio: [C(12, 12, 8.5), P('M12 7.5V12l3 2')],
  arquivar: [R(3.5, 4.5, 17, 4, 1), P('M5 8.5V18.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V8.5M10 12.5h4')],
  desfazer: [P('M9 14 4.5 9.5 9 5'), P('M4.5 9.5h10a5 5 0 0 1 0 10H11')],
  filtro: [P('M4 5h16l-6.2 7.4v5.9l-3.6 1.7v-7.6z')],
  local: [P('M12 20.5s-6.3-5.6-6.3-10.6a6.3 6.3 0 0 1 12.6 0c0 5-6.3 10.6-6.3 10.6z'), C(12, 10, 2.2)],
  portao: [P('M3.5 20.5V5.5M20.5 20.5V5.5M3.5 9h17M3.5 20.5h17'), P('M7.7 9v11.5M11.9 9v11.5M16.1 9v11.5')],
  confirmado: [C(12, 12, 8.5), P('M8 12.3l2.8 2.8L16.2 9.6')],
  lista: [P('M9 7h11M9 12h11M9 17h11'), P('M4.5 7h.1M4.5 12h.1M4.5 17h.1')],
  // Setores: cada um ecoa a sua peça 3D.
  administrativo: [P('M9 3.5h7.6l2.9 2.9v9.6'), P('M5 7h8.5l3 3v10.5H5z'), P('M8 13.5h5.5M8 17h5.5')],
  financeiro: [['ellipse', { cx: 12, cy: 6.5, rx: 7, ry: 2.6 }], P('M5 6.5v5c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6v-5'), P('M5 11.5v5.4c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6v-5.4')],
  juridico: [P('M12 4v16M8 20h8M5 7.2h14'), P('M5 7.2 2.6 13a2.4 2.4 0 0 0 4.8 0z'), P('M19 7.2 16.6 13a2.4 2.4 0 0 0 4.8 0z')],
  manutencoes: [P('M14.6 4.3a4.4 4.4 0 0 0-4.3 5.9l-5.7 5.7a1.9 1.9 0 0 0 2.7 2.7l5.7-5.7a4.4 4.4 0 0 0 5.9-4.3l-2.5 2.5-2.4-.6-.6-2.4z')],
  obras: [P('M2.8 10.6 12 5.2l9.2 5.4'), P('M4.6 12.8h14.8M6.7 12.8V20M17.3 12.8V20M3.5 20h17')],
};

// Ícone de linha. `tamanho` em px (padrão 20); `classe` extra; `rotulo` só quando o ícone sozinho carrega significado.
export function icone(nome, { tamanho = 20, classe = '', rotulo } = {}) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', tamanho);
  s.setAttribute('height', tamanho);
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.6');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('class', `ic ${classe}`.trim());
  if (rotulo) { s.setAttribute('role', 'img'); s.setAttribute('aria-label', rotulo); } else s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  for (const [tag, attrs] of ICONES[nome] ?? ICONES.documento) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    s.append(el);
  }
  return s;
}

// Marca: a implantação real do condomínio (o terreno em tom claro e as 4 torres nas posições da planta), em dourado.
export function marcaSVG(tamanho = 26) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', tamanho);
  s.setAttribute('height', tamanho);
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  s.setAttribute('class', 'marca-svg');
  const terreno = document.createElementNS(NS, 'path');
  terreno.setAttribute('d', 'M5.9 19.94L21.66 19.94L22 19.43L22 4.23L20.86 4.06L3.15 4.06L2 4.28Z');
  terreno.setAttribute('fill', 'currentColor');
  terreno.setAttribute('opacity', '.22');
  s.append(terreno);
  for (const [x, y] of [[3.93, 6.7], [12.18, 6.7], [12.18, 11.49], [12.18, 16.42]]) {
    const t = document.createElementNS(NS, 'rect');
    Object.entries({ x, y: y - 0.6, width: 7, height: 3.3, rx: 0.6, fill: 'currentColor' }).forEach(([k, v]) => t.setAttribute(k, v));
    s.append(t);
  }
  return s;
}

export const NOMES_ICONES = Object.keys(ICONES);
