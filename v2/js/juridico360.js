// Jurídico sobre a Central 360°: os mesmos blocos, coordenadas e orientações da cena. Dois caminhos equivalentes levam
// à MESMA unidade (mesma identificação B<bloco>-<apto> do cadastro em js/cena/unidades.mjs):
//   • seleção visual — tocar um bloco aproxima a câmera dele; tocar uma unidade na fachada a seleciona;
//   • busca direta — bloco + apartamento: a câmera vai ao bloco, à face certa, aproxima o pavimento e destaca a unidade.
// O histórico é exclusivo do síndico e só é carregado depois da seleção. A busca funciona mesmo sem o 3D (sem cena,
// a ficha abre do mesmo jeito).
import { dados as lerDados, sb } from './api.js';
import { ehSindico } from './estado.js';
import { h, brl, dataBR, selo, toastErro } from './ui.js';
import { icone } from './icones.js';
import { movimentoReduzido } from './arte.js';
import { itemLista } from './molde.js';
import { regioesDasUnidades, localizar } from './cena/unidades.mjs';
import { projetor, acomodacao } from './cena/projecao.mjs';

const NS = 'http://www.w3.org/2000/svg';
const CATEGORIA = { barulho: 'Barulho', animais: 'Animais', estacionamento: 'Estacionamento', conduta: 'Conduta', outros: 'Outros' };
const STATUS = { aberta: ['Aberta', 'ambar'], notificada: ['Notificada', 'ouro'], multada: ['Multada', 'verm'], resolvida: ['Resolvida', 'verde'] };
const FACE = { frente: 'fachada de entrada', fundos: 'fachada dos fundos' };

let cadastro = null; // { dados, unidades }
async function carregarCadastro() {
  cadastro ??= fetch(new URL('../cena/dados/condominio.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then((d) => ({ dados: d, unidades: regioesDasUnidades(d) }))
    .catch(() => { cadastro = null; return null; });
  return cadastro;
}
/** Sem o cadastro da cena (falha de rede), a busca textual continua: valida pela regra das pranchas (101 a 808). */
function unidadePelaRegra(bloco, apto) {
  const b = Number(bloco), a = String(apto).replace(/\D/g, '').replace(/^0+/, '');
  if (!(b >= 1 && b <= 4) || !/^[1-8]0[1-8]$/.test(a)) return null;
  const final = Number(a.slice(-1)), pavimento = Number(a[0]);
  return { id: `B${b}-${a}`, bloco: b, apto: a, pavimento, final: `0${final}`, face: final % 2 ? 'fundos' : 'frente', quads: [], semCena: true };
}
const nomeVista = (u) => `juridico-ir-B${u.bloco}-${u.face}`;
const rotulo = (u) => `Bloco ${u.bloco} · Apto ${u.apto}`;

/**
 * Monta a camada do Jurídico no palco. `palco` = objeto de central360.obterPalco(); `ctx` dá acesso ao manifesto e à
 * troca de trajetória. Devolve { destruir, localizar(bloco, apto) }.
 */
export function montarJuridico(palco, ctx) {
  const camada = h('div', { class: 'juridico-camada', 'data-teste': 'juridico-camada' });
  const svg = document.createElementNS(NS, 'svg'); camada.append(svg);
  const aviso = h('p', { class: 'juridico-aviso', role: 'status', hidden: true });
  const bloco = h('select', { 'aria-label': 'Bloco', 'data-teste': 'busca-bloco' }, [1, 2, 3, 4].map((b) => h('option', { value: String(b) }, `Bloco ${b}`)));
  const apto = h('input', { 'aria-label': 'Apartamento', placeholder: 'Apto', inputmode: 'numeric', autocomplete: 'off', maxlength: '4', 'data-teste': 'busca-apto' });
  const busca = h('form', { class: 'juridico-busca', role: 'search', 'aria-label': 'Localizar unidade', onsubmit: (e) => { e.preventDefault(); buscar(); } },
    bloco, apto, h('button', { class: 'btn primario', type: 'submit', 'data-teste': 'busca-localizar' }, 'Localizar'));
  const todos = h('button', { class: 'btn', type: 'button', hidden: true, 'data-teste': 'juridico-todos', onclick: () => voltarVisao() }, 'Todos os blocos');
  const virar = h('button', { class: 'btn', type: 'button', hidden: true, 'data-teste': 'juridico-virar', onclick: () => virarFace() }, '');
  const barra = h('div', { class: 'juridico-barra' }, busca, todos, virar, aviso);
  const ficha = criarFicha();
  palco.el.append(camada, barra);
  document.body.append(ficha.el);

  const est = { vista: 'chegada-juridico', bloco: null, face: null, sel: null, zoom: null };
  let fim = false;

  const leve = () => palco.vista.modo !== 'alta';
  const imagem = () => palco.cena.querySelector('.vista-quadro.sobre.pronto') ?? palco.cena.querySelector('.vista-quadro');
  async function poseDe(nome) {
    const m = await ctx.manifesto();
    const f = ctx.formato(), t = ctx.tema();
    return m?.leve?.[t]?.[f]?.poses?.[nome] ?? null;
  }

  function mostrarAviso(texto) { aviso.textContent = texto ?? ''; aviso.hidden = !texto; }
  function zoom(k = 1, tx = 0, ty = 0) {
    est.zoom = k === 1 ? null : { k, tx, ty };
    for (const el of [palco.cena, svg]) { el.style.transformOrigin = '0 0'; el.style.translate = k === 1 ? '' : `${tx}px ${ty}px`; el.style.scale = k === 1 ? '' : String(k); }
  }

  // --- desenho das regiões (modo leve) ---
  async function desenhar() {
    svg.replaceChildren(); camada.querySelectorAll('.rotulo-bloco').forEach((n) => n.remove());
    if (!leve() || fim) return;
    const pose = await poseDe(est.vista); const img = imagem();
    if (!pose || !img) return; // sem a vista pronta: a busca textual continua valendo
    const c = await carregarCadastro();
    if (!c || fim) return;
    const { unidades, dados } = c;
    const proj = projetor(pose, pose.aspecto), aco = acomodacao(palco.cena, pose.aspecto);
    const tela = (p) => aco.paraTela(proj(p));
    if (est.vista === 'chegada-juridico') {
      for (const t of dados.torres) {
        const base = t.piso_terreo - 580.1, cantos = [];
        for (const [sx, sz] of [[-6.1, -20.4], [6.1, -20.4], [6.1, 20.4], [-6.1, 20.4]]) for (const y of [base, base + 22.9]) cantos.push(tela([t.x + sx, y, t.z + sz]));
        const casca = envoltoria(cantos);
        const pol = poligono(casca, `alvo bloco`, `Bloco ${t.bloco}: ver as unidades`, () => irParaBloco(t.bloco, 'frente'));
        pol.dataset.teste = `bloco-${t.bloco}`; svg.append(pol);
        const topo = tela([t.x, base + 22.9, t.z]); // centro do telhado: o rótulo fica sobre o próprio bloco
        const b = h('button', { class: 'rotulo-bloco', type: 'button', style: { left: `${topo[0]}px`, top: `${topo[1]}px` }, 'data-teste': `rotulo-bloco-${t.bloco}`,
          onclick: () => irParaBloco(t.bloco, 'frente') }, `Bloco ${t.bloco}`);
        camada.append(b);
      }
      return;
    }
    const cam = pose.pos;
    for (const u of unidades) {
      if (u.bloco !== est.bloco) continue;
      const voltada = (u.centro[0] - cam[0]) * u.normal[0] + (u.centro[2] - cam[2]) * u.normal[2] < 0;
      if (!voltada) continue;
      for (const q of u.quads) {
        const pts = q.map(tela);
        // só as regiões voltadas para a câmera (a outra face fica para a outra vista)
        const n = (pts[1][0] - pts[0][0]) * (pts[2][1] - pts[0][1]) - (pts[1][1] - pts[0][1]) * (pts[2][0] - pts[0][0]);
        if (n >= 0) continue;
        const pol = poligono(pts, `alvo unidade${est.sel?.id === u.id ? ' selecionada' : ''}`, `${rotulo(u)}, ${u.pavimento}º pavimento, ${FACE[u.face]}`, () => selecionar(u, { origem: 'toque' }));
        pol.dataset.unidade = u.id; pol.dataset.teste = `unidade-${u.id}`;
        svg.append(pol);
      }
    }
  }
  function poligono(pts, classe, nome, acao) {
    const p = document.createElementNS(NS, 'polygon');
    p.setAttribute('points', pts.map((q) => q.map((v) => v.toFixed(1)).join(',')).join(' '));
    p.setAttribute('class', classe); p.setAttribute('role', 'button'); p.setAttribute('tabindex', '0'); p.setAttribute('aria-label', nome);
    p.addEventListener('click', (e) => { e.stopPropagation(); acao(); });
    p.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); acao(); } });
    return p;
  }

  // --- percursos ---
  async function irParaBloco(b, face, { unidade } = {}) {
    const sinal = ctx.novaTrajetoria();
    zoom(1); mostrarAviso('');
    est.bloco = b; est.face = face; est.vista = `juridico-ir-B${b}-${face}`;
    todos.hidden = false; virar.hidden = false;
    virar.textContent = face === 'frente' ? 'Ver os fundos' : 'Ver a entrada';
    svg.replaceChildren(); camada.querySelectorAll('.rotulo-bloco').forEach((n) => n.remove());
    ctx.anunciar(`Bloco ${b}, ${FACE[face]}.`);
    if (palco.vista.irParaUnidade && unidade) { await palco.vista.irParaUnidade(unidade.id, { cancelar: sinal }); return !sinal.aborted; }
    const r = palco.vista.tocarTomada ? await palco.vista.tocarTomada(est.vista, { cancelar: sinal, setor: 'juridico' }) : await palco.vista.tocar(est.vista, { cancelar: sinal });
    if (sinal.aborted || r === 'cancelado') return false;
    await desenhar();
    return true;
  }
  function voltarVisao() {
    ctx.novaTrajetoria(); zoom(1);
    est.vista = 'chegada-juridico'; est.bloco = null; est.face = null;
    todos.hidden = true; virar.hidden = true;
    if (palco.vista.tocarTomada) palco.vista.tocarTomada('chegada-juridico', { setor: 'juridico', direto: true });
    else palco.vista.mostrarFinal?.('chegada-juridico');
    fechar();
    desenhar();
  }
  function virarFace() { if (est.bloco) irParaBloco(est.bloco, est.face === 'frente' ? 'fundos' : 'frente'); }

  async function enquadrarUnidade(u) {
    if (!leve()) return;
    const pose = await poseDe(nomeVista(u));
    if (!pose) return;
    const proj = projetor(pose, pose.aspecto), aco = acomodacao(palco.cena, pose.aspecto);
    const pts = u.quads.flat().map((p) => aco.paraTela(proj(p)));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const W = aco.W, H = aco.H, celular = innerWidth < 760;
    // a unidade fica na metade de cima (a ficha cobre a de baixo no celular) e com folga em volta
    const k = Math.max(1, Math.min(2.6, (W * 0.42) / Math.max(24, x1 - x0), (H * 0.22) / Math.max(18, y1 - y0)));
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, alvoX = celular ? W / 2 : W * 0.42, alvoY = celular ? H * 0.3 : H * 0.45;
    const tx = Math.min(0, Math.max(W - W * k, alvoX - k * cx)), ty = Math.min(0, Math.max(H - H * k, alvoY - k * cy));
    zoom(k, tx, ty);
  }

  async function selecionar(u, { origem }) {
    est.sel = u;
    if (u.semCena) { ficha.abrir(u, { parcial: true }); return; } // sem a cena: só a ficha
    if (palco.vista.irParaUnidade) {
      // 3D em alta: a câmera vai ao bloco e à face (ou só ajusta, se já estiver nela) e aproxima o pavimento
      est.bloco = u.bloco; est.face = u.face; todos.hidden = false; virar.hidden = false;
      virar.textContent = u.face === 'frente' ? 'Ver os fundos' : 'Ver a entrada';
      const r = await palco.vista.irParaUnidade(u.id, { cancelar: ctx.novaTrajetoria() });
      if (r === 'cancelado' || est.sel !== u) return;
    } else if (est.bloco !== u.bloco || est.face !== u.face) {
      const ok = await irParaBloco(u.bloco, u.face, { unidade: u });
      if (!ok || est.sel !== u) return;
    }
    if (palco.vista.destacarUnidade) palco.vista.destacarUnidade(u.id);
    else { await enquadrarUnidade(u); await desenhar(); }
    ctx.anunciar(`${rotulo(u)} selecionado.`);
    palco.el.classList.add('com-unidade');
    ficha.abrir(u, { parcial: true });
    bloco.value = String(u.bloco); if (origem === 'toque') apto.value = u.apto;
  }

  async function buscar() {
    const b = bloco.value, a = apto.value.trim();
    if (!a) { mostrarAviso('Digite o número do apartamento.'); apto.focus(); return; }
    const c = await carregarCadastro();
    const u = c ? localizar(c.unidades, b, a) : unidadePelaRegra(b, a);
    if (!u) {
      mostrarAviso(`O apartamento ${a} não existe no Bloco ${b}. Os apartamentos vão de 101 a 108, 201 a 208 … até 801 a 808 (pavimento e final 01 a 08).`);
      apto.setAttribute('aria-invalid', 'true'); apto.focus(); apto.select?.();
      return;
    }
    apto.removeAttribute('aria-invalid'); mostrarAviso('');
    await selecionar(u, { origem: 'busca' });
  }

  function fechar() { est.sel = null; palco.el.classList.remove('com-unidade'); ficha.fechar(); palco.vista.destacarUnidade?.(null); desenhar(); }
  ficha.aoFechar = () => { est.sel = null; palco.el.classList.remove('com-unidade'); zoom(1); palco.vista.destacarUnidade?.(null); desenhar(); };

  // eventos do 3D em alta (seleção pela geometria)
  const aoUnidade = async (e) => { const c = await carregarCadastro(); const u = c?.unidades.find((x) => x.id === e.detail.id); if (u) selecionar(u, { origem: 'toque' }); };
  palco.cena.addEventListener('unidade', aoUnidade);
  const aoTrocar = () => { zoom(1); palco.vista.selecaoUnidades?.(true); desenhar(); };
  palco.el.addEventListener('vista-trocada', aoTrocar);
  const aoRedim = () => { clearTimeout(est.tRedim); est.tRedim = setTimeout(() => { if (est.sel) enquadrarUnidade(est.sel); desenhar(); }, 150); };
  addEventListener('resize', aoRedim);

  palco.vista.selecaoUnidades?.(true);
  desenhar();

  return {
    localizar: async (b, a) => { bloco.value = String(b); apto.value = String(a); await buscar(); },
    destruir() {
      fim = true; zoom(1); palco.el.classList.remove('com-unidade');
      palco.cena.removeEventListener('unidade', aoUnidade); palco.el.removeEventListener('vista-trocada', aoTrocar); removeEventListener('resize', aoRedim);
      palco.vista.selecaoUnidades?.(false); palco.vista.destacarUnidade?.(null);
      camada.remove(); barra.remove(); ficha.el.remove();
    },
  };
}

/** Envoltória convexa (monotone chain) para o contorno tocável de um bloco. */
function envoltoria(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo.at(-2), lo.at(-1), q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (hi.length >= 2 && cr(hi.at(-2), hi.at(-1), q) <= 0) hi.pop(); hi.push(q); }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}

// ---------------------------------------------------------------------------------------------------------------
// Ficha da unidade: parcial no celular (a unidade continua visível acima), expansível por arraste ou botão.
function criarFicha() {
  const titulo = h('h2', { id: 'ficha-tit' });
  const expandir = h('button', { class: 'btn', type: 'button', 'data-teste': 'ficha-expandir', 'aria-expanded': 'false' }, 'Ver histórico');
  const fecharBtn = h('button', { class: 'giro-btn', type: 'button', 'aria-label': 'Fechar a ficha', 'data-teste': 'ficha-fechar' }, icone('fechar', { tamanho: 18 }));
  const alca = h('button', { class: 'alca', type: 'button', 'aria-label': 'Expandir ou recolher a ficha', 'data-teste': 'ficha-alca' });
  const corpo = h('div', { class: 'ficha-corpo', 'data-teste': 'ficha-corpo' });
  const el = h('section', { class: 'ficha-unidade', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'ficha-tit', 'data-teste': 'ficha-unidade', hidden: true },
    alca, h('div', { class: 'ficha-cab' }, titulo, expandir, fecharBtn), corpo);
  const api = { el, aoFechar: null, unidade: null };
  const setAberta = (v) => { el.classList.toggle('aberta', v); expandir.setAttribute('aria-expanded', String(v)); expandir.textContent = v ? 'Recolher' : 'Ver histórico'; };
  expandir.onclick = () => setAberta(!el.classList.contains('aberta'));
  alca.onclick = () => setAberta(!el.classList.contains('aberta'));
  fecharBtn.onclick = () => { api.fechar(); api.aoFechar?.(); };
  // arraste da alça (para cima abre, para baixo recolhe; recolhida e arrastada para baixo, fecha)
  let ini = null;
  alca.addEventListener('pointerdown', (e) => { ini = { y: e.clientY, id: e.pointerId }; alca.setPointerCapture?.(e.pointerId); });
  alca.addEventListener('pointerup', (e) => {
    if (!ini || e.pointerId !== ini.id) return;
    const dy = e.clientY - ini.y; ini = null;
    if (dy < -30) setAberta(true);
    else if (dy > 30) { if (el.classList.contains('aberta')) setAberta(false); else { api.fechar(); api.aoFechar?.(); } }
  });

  api.abrir = async (u, { parcial = true } = {}) => {
    api.unidade = u;
    titulo.textContent = rotulo(u);
    el.hidden = false; void el.offsetWidth; el.classList.add('visivel'); setAberta(!parcial || innerWidth >= 760);
    corpo.replaceChildren(h('p', { class: 'ficha-resumo' }, `${u.pavimento}º pavimento · final ${u.final} · ${FACE[u.face]}`), h('p', { class: 'texto2' }, 'Carregando o histórico…'));
    if (!ehSindico()) { corpo.lastChild.textContent = 'O histórico das unidades é exclusivo do síndico.'; return; }
    try {
      // dados sensíveis: só agora, depois da seleção (RLS: somente o síndico lê)
      const unidade = `${u.bloco}-${u.apto}`;
      const [lista, agregado] = await Promise.all([
        lerDados(await sb.from('m360_ocorrencias').select('id, numero, categoria, status, data_fato, data_fato_aproximada, descricao, acao, multa_centavos, duplicata_de, enviado_juridico, notificacoes:m360_notificacoes(id, tipo, data, valor_centavos)')
          .eq('unidade', unidade).order('data_fato', { ascending: false, nullsFirst: false }).limit(100)),
        lerDados(await sb.from('m360_v_unidades_ocorrencias').select('fatos, duplicatas, ultimo_fato').eq('unidade', unidade).maybeSingle()),
      ]);
      if (api.unidade !== u) return; // outra unidade foi escolhida enquanto carregava
      corpo.lastChild.remove();
      if (!lista.length) {
        corpo.append(h('p', { 'data-teste': 'historico-vazio' }, 'Nenhuma ocorrência registrada para esta unidade.'),
          h('a', { class: 'btn', href: `#/ocorrencia/nova?bloco=${u.bloco}&apto=${encodeURIComponent(u.apto)}` }, icone('mais', { tamanho: 18 }), 'Registrar ocorrência'));
        return;
      }
      const multas = lista.reduce((s, o) => s + (o.multa_centavos ?? 0), 0);
      const notifs = lista.reduce((s, o) => s + (o.notificacoes?.length ?? 0), 0);
      corpo.append(
        h('p', { class: 'ficha-resumo', 'data-teste': 'historico-resumo' },
          `${agregado?.fatos ?? lista.length} fato(s) distinto(s)${(agregado?.fatos ?? 0) >= 2 ? ' · reincidente' : ''} · ${notifs} notificação(ões)${multas ? ` · multas ${brl(multas)}` : ''}`),
        h('div', { class: 'lista', 'data-teste': 'historico-lista' }, lista.map((o) => itemLista({
          titulo: `${o.data_fato ? dataBR(o.data_fato) : 'data não informada'}${o.data_fato_aproximada ? ' (aprox.)' : ''} · ${CATEGORIA[o.categoria] ?? o.categoria}`,
          sub: `${o.descricao?.slice(0, 90) ?? ''}${(o.descricao?.length ?? 0) > 90 ? '…' : ''}${o.duplicata_de ? ' · registro duplicado' : ''}`,
          lado: h('span', { class: 'chips' }, selo(...(STATUS[o.status] ?? [o.status, ''])), o.notificacoes?.length ? selo(`${o.notificacoes.length} notif.`, 'ouro') : null),
          href: `#/ocorrencia/${o.id}`, teste: 'historico-item',
        }))),
        h('a', { class: 'btn', href: `#/ocorrencia/nova?bloco=${u.bloco}&apto=${encodeURIComponent(u.apto)}` }, icone('mais', { tamanho: 18 }), 'Registrar ocorrência'));
    } catch (e) {
      if (api.unidade !== u) return;
      corpo.lastChild.textContent = 'Não foi possível carregar o histórico.';
      toastErro(e);
    }
  };
  api.fechar = () => { api.unidade = null; el.classList.remove('visivel', 'aberta'); setTimeout(() => { if (!api.unidade) el.hidden = true; }, movimentoReduzido() ? 0 : 360); };
  return api;
}
