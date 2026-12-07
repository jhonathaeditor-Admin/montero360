// Central 360°: o condomínio inteiro como base visual e de navegação.
//
// Um único PALCO vive entre as telas (Central ↔ setores ↔ registros) para que a câmera continue de onde estava.
// Duas qualidades, escolhidas pelo usuário e lembradas:
//   leve   vistas pré-renderizadas da órbita (por zona, sob demanda) e vídeos das tomadas (Explorar, chegadas)
//   alta   a cena 3D interativa em metros, carregada só quando pedida (js/cena/visor3d.js)
// As duas usam as mesmas câmeras (js/cena/tomadas.mjs), então o mesmo lugar é reconhecível nas duas.
import { h } from './ui.js';
import { icone } from './icones.js';
import { movimentoReduzido } from './arte.js';

export const ORDEM = ['administrativo', 'financeiro', 'juridico', 'manutencoes', 'obras'];
export const NOMES = {
  administrativo: 'Administrativo', financeiro: 'Financeiro e Prestação de Contas', juridico: 'Jurídico',
  manutencoes: 'Manutenções', obras: 'Obras e Melhorias',
};
export const CURTOS = { administrativo: 'Administrativo', financeiro: 'Financeiro', juridico: 'Jurídico', manutencoes: 'Manutenções', obras: 'Obras' };
export const PASSOS = 60; // vistas da órbita no modo leve (6° cada)
const PASSO_ARCO = 5;   // arcos pré-renderizados até as salas: um a cada 5 vistas (30°), de 00 a 55
const RAIZ = 'cena/';
const CHAVE_Q = 'm360.qualidade';
const CHAVE_VOLTA = 'm360.exploracao';

const tema = () => (document.documentElement.dataset.tema === 'escuro' ? 'escuro' : 'claro');
export const formatoTela = () => (innerWidth >= 760 && innerWidth / innerHeight >= 1 ? 'paisagem' : 'retrato');
export const temaTela = () => tema();
export const qualidade = {
  ler: () => (localStorage.getItem(CHAVE_Q) === 'alta' ? 'alta' : 'leve'),
  gravar: (q) => localStorage.setItem(CHAVE_Q, q),
};

// Onde a exploração parou (setor e enquadramento), para "Voltar à exploração" depois de abrir um registro.
export const exploracao = {
  ler: () => { try { return JSON.parse(sessionStorage.getItem(CHAVE_VOLTA)) ?? null; } catch { return null; } },
  gravar: (v) => sessionStorage.setItem(CHAVE_VOLTA, JSON.stringify(v)),
  limpar: () => sessionStorage.removeItem(CHAVE_VOLTA),
};

// Manifesto dos ativos realmente gerados (renderizar.mjs e alta.mjs): o modo leve só pede ao servidor o que existe.
let manifesto = null, manifestoPronto = null;
export async function lerManifesto() {
  manifesto ??= fetch(`${RAIZ}manifesto.json`, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then((m) => (manifestoPronto = m))
    .catch(() => { manifesto = null; return {}; }); // falha de rede: tenta de novo na próxima vez (sem marcar tudo como inexistente)
  return manifesto;
}
/** Pré-carga por intenção (toque, foco ou mouse sobre o setor): só os quadros de início e fim daquela chegada. */
const antecipados = new Set();
export function anteciparSetor(setor) {
  const a = ativosAtuais(), nome = `chegada-${setor}`;
  if (!a?.tomadas?.[nome]) return;
  const base = `${RAIZ}leve/${tema()}/${formatoTela()}/${nome}`;
  for (const u of [a.tomadas[nome].inicio ? `${base}-inicio.webp` : null, `${base}-final.webp`]) if (u && !antecipados.has(u)) { antecipados.add(u); const i = new Image(); i.decoding = 'async'; i.src = u; }
}
/** O que existe para o tema e o formato atuais (null enquanto o manifesto não chegou: nesse caso tenta-se carregar). */
function ativosAtuais() { return manifestoPronto ? (manifestoPronto.leve?.[tema()]?.[formatoTela()] ?? {}) : null; }
const mb = (bytes) => `${(bytes / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} MB`;

// ---------------------------------------------------------------------------------------------------------------
// Vista LEVE: quadros da órbita carregados por proximidade do ângulo atual; vídeos para as tomadas.
//
// Camadas da .palco-cena, de baixo para cima: a vista da órbita, o quadro final (repouso) de uma tomada, os dois vídeos
// (buffer duplo das sequências) e o quadro congelado. O quadro final só acende no POUSO real (por baixo do último
// quadro do vídeo, que é o mesmo) — nunca por baixo de um vídeo em curso, onde um quadro sem pintura o deixaria à
// mostra no meio do voo. Um trecho interrompido (outro destino, Central) congela o último quadro decodificado num
// canvas por cima de tudo, e a chegada seguinte dissolve a partir dele: o destino abandonado não acende.
//
// Quanto antes do fim do ÚLTIMO trecho de uma chegada o título e o dado entram: o evento 'desacelerando' na .palco-cena
// (chegarAoSetor escuta). É quando a câmera desacelera para o pouso; o 3D em alta dispara o mesmo evento no mesmo
// elemento quando faltam esses segundos da animação da tomada. Sem vídeo (ou com movimento reduzido), na hora.
export const DESACELERACAO = 0.8;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
/** Para um vídeo e o deixa vazio (sem quadro nem pôster: transparente). */
function limparVideo(v) {
  v.onended = v.onerror = null; v.pause(); v.classList.remove('tocando', 'emenda');
  v.removeAttribute('src'); v.removeAttribute('poster'); v.load();
}
/** `fn` no primeiro quadro de `v` apresentado na tela (rVFC; sem ele, no quadro seguinte ao 'playing'). */
function aoPrimeiroQuadro(v, fn) {
  if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => fn());
  else v.addEventListener('playing', () => requestAnimationFrame(() => fn()), { once: true });
}
class VistaLeve {
  constructor(caixa) {
    this.caixa = caixa; this.modo = 'leve';
    this.img = h('img', { class: 'vista-quadro', alt: '', decoding: 'async', draggable: 'false', fetchpriority: 'high' });
    this.sobre = h('img', { class: 'vista-quadro sobre', alt: '', decoding: 'async', draggable: 'false' });
    this.video = h('video', { class: 'vista-video', muted: true, playsInline: true, preload: 'auto', 'aria-hidden': 'true', tabindex: '-1', disablepictureinpicture: '' });
    this.video.setAttribute('muted', ''); this.video.setAttribute('playsinline', '');
    // segundo vídeo (buffer duplo): o trecho seguinte de uma sequência já carregado e parado no 1º quadro
    this.video2 = h('video', { class: 'vista-video', muted: true, playsInline: true, preload: 'auto', 'aria-hidden': 'true', tabindex: '-1', disablepictureinpicture: '' });
    this.video2.setAttribute('muted', ''); this.video2.setAttribute('playsinline', '');
    // quadro congelado: o que estava na tela quando um trecho foi interrompido (ou no pouso, até o quadro final
    // decodificar)
    this.congelado = h('canvas', { class: 'vista-congelado', 'aria-hidden': 'true', width: 0, height: 0 });
    caixa.append(this.img, this.sobre, this.video, this.video2, this.congelado);
    // atual: a tomada cujo repouso está na tela (null em movimento); vez: conta os pedidos (um pouso que termina depois
    // de outro pedido não mexe no que já é do pedido novo)
    this.cache = new Map(); this.i = 0; this.base = ''; this.atual = null; this.encerrar = null; this.vez = 0; this.tCongelado = 0;
    this.atualizarBase();
  }
  atualizarBase() {
    const b = `${RAIZ}leve/${tema()}/${formatoTela()}/`;
    if (b === this.base) return;
    this.base = b; this.cache.clear();
    this.mostrar(this.i, true);
    this.carregarZona();
    if (this.atual) this.mostrarFinal(this.atual); // o quadro final acompanha o tema e a orientação
    this.caixa.dispatchEvent(new CustomEvent('base-trocada'));
  }
  url(i) { return `${this.base}orbita-${String(((i % PASSOS) + PASSOS) % PASSOS).padStart(2, '0')}.webp`; }
  /**
   * Pôster de um trecho (o que o vídeo mostra até o 1º quadro decodificar): o 1º quadro dele. Um ARCO até uma sala
   * ('chegada-<sala>-de-NN') começa exatamente na vista NN da órbita, e uma LIGAÇÃO sala → sala
   * ('chegada-<destino>-de-<origem>') no repouso da sala de origem ('chegada-<origem>-final.webp'): os dois já estão na
   * tela (e no cache) quando o trecho começa, então nenhum '-inicio.webp' é pedido para eles. Os demais trechos usam o
   * próprio '<nome>-inicio.webp'. Sem a vista NN no manifesto, nenhum pôster (o vídeo fica transparente sobre a vista
   * que está por baixo até o 1º quadro).
   */
  poster(nome) {
    const arco = /^chegada-[a-z]+-de-(\d\d)$/.exec(nome);
    if (arco) { const k = Number(arco[1]) % PASSOS; return this.disponivel(k) === k ? this.url(k) : null; }
    const ligacao = /^chegada-[a-z]+-de-([a-z]+)$/.exec(nome);
    if (ligacao) return `${this.base}chegada-${ligacao[1]}-final.webp`;
    // os demais: o '-inicio.webp' só se o manifesto o lista (um trecho sem ele fica transparente sobre o quadro que já
    // está na tela — a vista da órbita ou o repouso de onde ele parte — até o 1º quadro decodificar)
    // (manifesto ainda não chegou: nenhum pôster — não se adivinha arquivo)
    return ativosAtuais()?.tomadas?.[nome]?.inicio ? `${this.base}${nome}-inicio.webp` : null;
  }
  /** Põe o pôster do trecho `nome` no vídeo `v` (ou nenhum). */
  porPoster(v, nome) { const u = this.poster(nome); if (u) v.poster = u; else v.removeAttribute('poster'); }
  /** Índice disponível mais próximo (o manifesto diz quais vistas da órbita existem). */
  disponivel(k) {
    const lista = ativosAtuais()?.orbita;
    if (!lista || !lista.length || lista.includes(k)) return k;
    return lista.reduce((m, x) => (Math.min(Math.abs(x - k), PASSOS - Math.abs(x - k)) < Math.min(Math.abs(m - k), PASSOS - Math.abs(m - k)) ? x : m), lista[0]);
  }
  garantir(i) {
    const k = this.disponivel(((i % PASSOS) + PASSOS) % PASSOS);
    if (!this.cache.has(k)) {
      const im = new Image(); im.decoding = 'async'; im.src = this.url(k);
      this.cache.set(k, im.decode().then(() => im).catch(() => null));
    }
    return this.cache.get(k);
  }
  /** Carrega as vistas em volta do ângulo atual primeiro (zona), depois o resto da volta em segundo plano. */
  carregarZona() {
    const ordem = [0]; for (let d = 1; d <= PASSOS / 2; d++) ordem.push(d, -d);
    const base = this.i; let k = 0;
    const passo = () => {
      if (k >= ordem.length || base !== this.i && k > 8) return;
      this.garantir(base + ordem[k++]).then(() => (window.requestIdleCallback ?? setTimeout)(passo));
    };
    passo();
  }
  get angulo() { return this.i / PASSOS; }
  async mostrar(i, forcar = false) {
    const k = this.disponivel(((Math.round(i) % PASSOS) + PASSOS) % PASSOS);
    if (k === this.i && !forcar && this.img.src) return;
    this.i = k;
    const p = this.garantir(k);
    const im = await p;
    if (this.i !== k) return; // outro gesto já pediu outra vista
    this.img.src = im?.src ?? this.url(k);
  }
  /** Vai ao ângulo `t` (0–1) passando pelas vistas intermediárias (giro curto pelos botões). */
  async girarPara(t, { duracao = 360 } = {}) {
    const alvo = Math.round(t * PASSOS), ini = this.i;
    let d = ((alvo - ini) % PASSOS + PASSOS) % PASSOS; if (d > PASSOS / 2) d -= PASSOS;
    if (!d) return;
    if (movimentoReduzido() || !duracao) { await this.mostrar(alvo); return; }
    const n = Math.abs(d), passo = Math.max(16, duracao / n), sinal = Math.sign(d);
    for (let s = 1; s <= n; s++) { await this.mostrar(ini + s * sinal); await new Promise((r) => setTimeout(r, passo)); }
    this.carregarZona();
  }
  /**
   * Mostra o quadro final (repouso) de uma tomada, sem movimento. Devolve false se ele não existe. Um quadro congelado
   * por cima (trecho interrompido) dissolve assim que o quadro final estiver decodificado.
   */
  mostrarFinal(nome) {
    const a = ativosAtuais();
    if (a && !a.tomadas?.[nome]) return false;
    this.vez++; this.atual = nome;
    // por baixo de um quadro congelado, o quadro final entra na hora (o congelado é que dissolve)
    this.sobre.classList.toggle('na-hora', this.congelado.classList.contains('ativo'));
    this.sobre.src = `${this.base}${nome}-final.webp`; this.sobre.classList.add('pronto');
    this.sobre.decode().catch(() => {}).then(() => { if (this.atual === nome) this.dissolverCongelado(); });
    return true;
  }
  /**
   * Congela o que está na tela (o vídeo visível de cima, com quadro decodificado) num canvas por cima da cena. Devolve
   * false se nenhum vídeo tem quadro (ainda no pôster, que é o mesmo que está por baixo). Com `teto`, dissolve sozinho
   * depois de um tempo, se nenhuma chegada o fizer antes.
   */
  congelar({ teto = true } = {}) {
    const v = [this.video2, this.video].find((x) => x.classList.contains('tocando') && x.readyState >= 2 && x.videoWidth);
    if (!v) return false;
    const c = this.congelado;
    try {
      if (c.width !== v.videoWidth || c.height !== v.videoHeight) { c.width = v.videoWidth; c.height = v.videoHeight; }
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    } catch { return false; }
    c.classList.add('ativo');
    clearTimeout(this.tCongelado);
    if (teto) this.tCongelado = setTimeout(() => this.dissolverCongelado(), 2500);
    return true;
  }
  /** Dissolve o quadro congelado (.25 s no CSS) para o que já está por baixo; depois, solta a memória do quadro. */
  dissolverCongelado() {
    const c = this.congelado;
    if (!c.classList.contains('ativo')) return;
    clearTimeout(this.tCongelado);
    c.classList.remove('ativo');
    this.tCongelado = setTimeout(() => { if (!c.classList.contains('ativo')) { c.width = 0; c.height = 0; } }, 400);
  }
  /** Avisa a desaceleração (o título e o dado entram): evento 'desacelerando' na .palco-cena. */
  avisarDesaceleracao(nome) { this.caixa.dispatchEvent(new CustomEvent('desacelerando', { detail: { tomada: nome } })); }
  /**
   * Vigia o vídeo `v` (o ÚLTIMO trecho de uma chegada) e avisa a desaceleração quando faltam DESACELERACAO s para o
   * fim, uma vez. `agora()` avisa já (se ainda não avisou: fim sem o aviso); `cancelar()` desiste (trecho
   * interrompido).
   */
  vigiarDesaceleracao(v, nome) {
    let feito = false;
    const perto = (t) => Number.isFinite(v.duration) && v.duration - t <= DESACELERACAO + 0.02;
    const avisar = () => { if (feito) return; feito = true; v.removeEventListener('timeupdate', aoTempo); this.avisarDesaceleracao(nome); };
    const aoTempo = () => { if (perto(v.currentTime)) avisar(); };
    if (v.requestVideoFrameCallback) {
      const quadro = (_, m) => { if (feito) return; if (perto(m.mediaTime)) avisar(); else v.requestVideoFrameCallback(quadro); };
      v.requestVideoFrameCallback(quadro);
    } else v.addEventListener('timeupdate', aoTempo);
    return { agora: avisar, cancelar: () => { feito = true; v.removeEventListener('timeupdate', aoTempo); } };
  }
  /**
   * Pouso de um trecho (fim real, ou vídeo que falhou/travou): o quadro que está na tela fica congelado por cima, o
   * quadro final acende por baixo e, decodificado, o congelado dissolve para ele (no fim real são o mesmo quadro).
   * Sem o quadro final, o último quadro do vídeo fica no lugar. `vez`: se outro pedido chegou nesse meio-tempo, o
   * repouso e o congelado já são dele; os vídeos só são limpos se nenhum trecho novo os estiver usando.
   */
  async concluir(videos, final, vez) {
    const congelou = this.congelar({ teto: false });
    // o quadro final entra na hora, por baixo do congelado (sem esmaecer: a vista da órbita não aparece no meio)
    this.sobre.src = `${this.base}${final}-final.webp`; this.sobre.classList.add('pronto', 'na-hora');
    const ok = await Promise.race([this.sobre.decode().then(() => true, () => false), espera(900).then(() => false)]);
    if (vez !== this.vez && this.encerrar) return;
    for (const v of videos) limparVideo(v);
    delete this.caixa.dataset.clip;
    if (vez !== this.vez) return;
    if (ok) { this.atual = final; this.dissolverCongelado(); } else if (!congelou) this.dissolverCongelado();
  }
  /**
   * Trecho interrompido (outro destino, Central, troca de qualidade): congela o quadro na tela, apaga o quadro final por
   * baixo (o destino abandonado não aparece nem ao dissolver) e limpa os vídeos.
   */
  interromper(videos) {
    if (this.congelar()) { this.atual = null; this.sobre.classList.remove('pronto', 'na-hora'); }
    for (const v of videos) limparVideo(v);
    delete this.caixa.dataset.clip;
  }
  /**
   * Toca uma tomada pré-renderizada; resolve no fim (ou quando cancelada). Sem vídeo (`direto`, ainda não renderizado,
   * movimento reduzido), vai direto ao quadro final. `final`: o repouso mostrado no pouso (por padrão, o da própria
   * tomada; numa ligação entre salas, o repouso comum da sala de destino, que é a mesma pose).
   */
  tocar(nome, { cancelar, direto, final = nome } = {}) {
    return new Promise((ok) => {
      this.vez++;
      const a = ativosAtuais();
      // ainda não renderizada: fica onde está
      if (a && !a.tomadas?.[nome]) { this.dissolverCongelado(); this.avisarDesaceleracao(nome); ok('sem-video'); return; }
      const semVideo = direto ? 'direto' : a && !a.tomadas[nome].video ? 'sem-video' : movimentoReduzido() ? 'reduzido' : null;
      if (semVideo) {
        this.encerrar?.('substituido');
        if (semVideo === 'reduzido') this.caixa.classList.add('em-repouso');
        this.mostrarFinal(final);
        this.avisarDesaceleracao(nome); ok(semVideo); return;
      }
      this.encerrar?.('substituido');
      const v = this.video, vez = ++this.vez;
      let feito = false, vigia = null;
      const encerrar = (motivo) => {
        if (feito) return; feito = true; this.encerrar = null; clearTimeout(teto);
        if (motivo === 'cancelado' || motivo === 'substituido' || motivo === 'destruida') { vigia?.cancelar(); this.interromper([v]); ok(motivo); return; }
        if (vigia) vigia.agora(); else this.avisarDesaceleracao(nome); // o pouso: o título entra, no máximo agora
        this.concluir([v], final, vez).then(() => ok(motivo));
      };
      this.encerrar = encerrar;
      const teto = setTimeout(() => encerrar('tempo'), 20000); // vídeo que trava sem erro: vai ao quadro final
      cancelar?.addEventListener('abort', () => encerrar('cancelado'), { once: true });
      v.onended = () => encerrar('fim'); v.onerror = () => encerrar('sem-video');
      this.porPoster(v, nome);
      v.src = `${this.base}${nome}.mp4`;
      v.classList.add('tocando'); this.caixa.dataset.clip = nome;
      vigia = this.vigiarDesaceleracao(v, nome);
      // o primeiro quadro pintado: a câmera saiu do repouso anterior; o congelado (trecho interrompido) dissolve para ele
      aoPrimeiroQuadro(v, () => { if (!feito) { this.atual = null; this.dissolverCongelado(); } });
      v.play().catch(() => encerrar('sem-video'));
    });
  }
  /**
   * Toca uma sequência de tomadas sem emenda visível (buffer duplo): enquanto a primeira toca, a segunda já está
   * carregada e parada no 1º quadro — que é o último da anterior —, com esse quadro como pôster (poster()). A troca
   * acontece no primeiro quadro pintado do vídeo seguinte (requestVideoFrameCallback), por cima e sem transição; o
   * primeiro só sai no quadro de animação seguinte, com o segundo já pintado. Nada do quadro final aparece antes do
   * pouso (ele só acende no fim). A desaceleração é avisada pelo segundo trecho. Resolve como tocar().
   */
  tocarSequencia(nomes, { cancelar, final = nomes[1] } = {}) {
    const [n1, n2] = nomes;
    return new Promise((ok) => {
      const a = ativosAtuais();
      if (a && (!a.tomadas?.[n1]?.video || !a.tomadas?.[n2]?.video)) { this.tocar(n2, { cancelar, final }).then(ok); return; }
      this.encerrar?.('substituido');
      const v1 = this.video, v2 = this.video2, vez = ++this.vez;
      let feito = false, vigia = null;
      const encerrar = (motivo) => {
        if (feito) return; feito = true; this.encerrar = null; clearTimeout(teto);
        if (motivo === 'cancelado' || motivo === 'substituido' || motivo === 'destruida') { vigia?.cancelar(); this.interromper([v1, v2]); ok(motivo); return; }
        if (vigia) vigia.agora(); else this.avisarDesaceleracao(n2);
        this.concluir([v1, v2], final, vez).then(() => ok(motivo));
      };
      this.encerrar = encerrar;
      const teto = setTimeout(() => encerrar('tempo'), 25000);
      cancelar?.addEventListener('abort', () => encerrar('cancelado'), { once: true });
      v1.onerror = () => encerrar('sem-video'); v2.onerror = () => encerrar('sem-video');
      this.porPoster(v2, n2); v2.src = `${this.base}${n2}.mp4`; v2.load();
      v1.onended = () => {
        if (feito) return;
        vigia = this.vigiarDesaceleracao(v2, n2);
        aoPrimeiroQuadro(v2, () => {
          if (feito) return;
          v2.classList.add('emenda', 'tocando'); this.caixa.dataset.clip = n2;
          requestAnimationFrame(() => { if (!feito) { v1.classList.add('emenda'); v1.classList.remove('tocando'); } });
        });
        v2.play().catch(() => encerrar('sem-video'));
      };
      v2.onended = () => encerrar('fim');
      this.porPoster(v1, n1); v1.src = `${this.base}${n1}.mp4`;
      v1.classList.add('tocando'); this.caixa.dataset.clip = n1;
      aoPrimeiroQuadro(v1, () => { if (!feito) { this.atual = null; this.dissolverCongelado(); } });
      v1.play().catch(() => encerrar('sem-video'));
    });
  }
  /** Sai do quadro final que está na tela (repouso de um setor) de volta à vista da órbita por baixo (dissolve curto). */
  async voltarAOrbita() {
    if (!this.sobre.classList.contains('pronto')) return;
    this.atual = null;
    this.sobre.classList.remove('pronto', 'na-hora');
    await new Promise((r) => setTimeout(r, movimentoReduzido() ? 0 : 200));
  }
  /**
   * Chegada a uma sala (Administrativo, Manutenções) no modo leve.
   *  • Da OUTRA sala, em repouso nela (this.atual = 'chegada-<outra>'), com a ligação pré-renderizada no manifesto
   *    ('chegada-<setor>-de-<outra>': do repouso de uma sala, saindo pela porta, até o repouso da outra): toca a ligação
   *    direto, sem voltar à órbita — como no 3D em alta. O pouso mostra o repouso comum da sala ('chegada-<setor>'), que
   *    é a mesma pose, para o resto (foco de leitura, tema, próxima ligação) não distinguir os caminhos. Sem a ligação
   *    no manifesto (ainda não renderizada), como abaixo.
   *  • Da órbita: parte da vista que está na tela. Gira até o início de arco pré-renderizado mais próximo (no máximo
   *    12°, ~0,15 s), toca o arco desse início e, emendado, o trecho comum até a porta e o pouso. Vindo de outro setor,
   *    dissolve antes para a vista da órbita de onde a pessoa saiu. Sem os arcos (ainda não renderizados): o trecho
   *    comum, como antes.
   */
  async chegarSala(setor, { cancelar } = {}) {
    const comum = `chegada-${setor}`;
    if (movimentoReduzido()) return this.tocar(comum, { cancelar });
    this.vez++;
    const outra = setor === 'administrativo' ? 'manutencoes' : 'administrativo', ligacao = `${comum}-de-${outra}`;
    const a = ativosAtuais();
    if (this.atual === `chegada-${outra}` && a?.tomadas?.[ligacao]?.video) return this.tocar(ligacao, { cancelar, final: comum });
    await this.voltarAOrbita();
    if (cancelar?.aborted) return 'cancelado';
    // o início de arco mais próximo da vista atual entre os que existem (a cada PASSO_ARCO vistas; se faltar algum, o
    // seguinte mais perto — o giro até ele fica um pouco mais longo)
    const nome = (k) => `${comum}-de-${String(k).padStart(2, '0')}`, dist = (k) => { const d = Math.abs(k - this.i) % PASSOS; return Math.min(d, PASSOS - d); };
    const inicios = Array.from({ length: PASSOS / PASSO_ARCO }, (_, j) => j * PASSO_ARCO).filter((k) => !a || a.tomadas?.[nome(k)]?.video);
    if (!inicios.length) return this.tocar(comum, { cancelar });
    const k = inicios.reduce((m, k) => (dist(k) < dist(m) ? k : m)), arco = nome(k);
    await this.girarPara(k / PASSOS, { duracao: 160 });
    if (cancelar?.aborted) return 'cancelado';
    return this.tocarSequencia([arco, comum], { cancelar });
  }
  /**
   * Tomadas que começam na vista aérea do ângulo 0 (Jurídico, Obras): gira até lá passando pelas vistas intermediárias
   * (sem pular para a câmera padrão) e então toca. Vindo de outro setor, dissolve antes para a órbita (e um trecho
   * interrompido congelado dissolve junto, para o giro ficar à vista).
   */
  async chegarDaOrbita(nome, { cancelar } = {}) {
    if (movimentoReduzido()) return this.tocar(nome, { cancelar });
    this.vez++;
    await this.voltarAOrbita();
    if (cancelar?.aborted) return 'cancelado';
    let d = ((0 - this.i) % PASSOS + PASSOS) % PASSOS; if (d > PASSOS / 2) d -= PASSOS;
    if (d) { this.dissolverCongelado(); await this.girarPara(0, { duracao: Math.min(520, 18 * Math.abs(d)) }); }
    if (cancelar?.aborted) return 'cancelado';
    return this.tocar(nome, { cancelar });
  }
  repouso() {
    this.vez++; this.encerrar?.('substituido'); this.atual = null; this.sobre.classList.remove('pronto', 'na-hora'); this.sobre.removeAttribute('src');
    this.caixa.style.translate = ''; this.caixa.style.scale = '';
    this.dissolverCongelado(); // um trecho interrompido no caminho dissolve para a vista da órbita
  }
  destruir() { this.encerrar?.('destruida'); clearTimeout(this.tCongelado); this.video.pause(); this.video2.pause(); delete this.caixa.dataset.clip; this.caixa.replaceChildren(); }
}

// ---------------------------------------------------------------------------------------------------------------
// PALCO (único): vista + controles de giro na área da cena + Explorar + qualidade.
let palco = null;

export function obterPalco() {
  if (palco) return palco;
  const cena = h('div', { class: 'palco-cena' });
  // camada do foco de leitura: acima do render, abaixo de toda a interface (ver focarLeitura)
  const leitura = h('div', { class: 'palco-leitura', 'data-teste': 'leitura', 'data-ativa': 'false', 'aria-hidden': 'true' });
  const vivo = h('p', { class: 'oculto-visual', 'aria-live': 'polite' });
  const el = h('div', { class: 'palco', 'data-teste': 'palco-360', 'data-qualidade': qualidade.ler() }, cena, leitura, vivo);
  palco = { el, cena, leitura, vivo, vista: null, estado: 'central', setor: null, controle: null, extra: null, geracao: 0, foco: null, saida: null, animSaida: null };
  lerManifesto();
  palco.vista = new VistaLeve(cena);
  // uma escuta só (o palco é único): marca a qualidade escolhida em todos os seletores que estiverem nele
  el.addEventListener('qualidade', () => el.querySelectorAll('.q-opcao').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.q === qualidade.ler()))));
  if (qualidade.ler() === 'alta') ativarAlta({ silencioso: true });
  // Troca de tema ou de orientação: outras vistas (mesmo ângulo); o foco de leitura recalcula a máscara e o véu.
  new MutationObserver(() => { palco.vista.atualizarBase?.(); calibrarLeitura(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
  addEventListener('resize', () => { clearTimeout(palco.tRes); palco.tRes = setTimeout(() => { palco.vista.atualizarBase?.(); posicionarLeitura(); calibrarLeitura(); }, 200); });
  escutarLeitura(el);
  // Outra vista (Leve ↔ 3D em alta): outro fundo para a calibragem do foco de leitura. Se a troca interrompeu uma
  // chegada (o 3D em alta terminou de carregar no meio do vídeo), a vista nova já vai direto ao repouso do setor: o
  // foco acende como num pouso, assim que a chegada se der por concluída.
  el.addEventListener('vista-trocada', () => {
    acompanharQuadros(palco);
    if (palco.foco) { calibrarLeitura(); return; }
    const sinal = palco.controle?.signal, setor = palco.setor;
    if (palco.estado !== 'setor' || !setor || !sinal || sinal.aborted) return;
    const titulo = el.parentElement?.querySelector(':scope > .chegada');
    setTimeout(() => { if (titulo?.classList.contains('entrou')) focarLeitura(titulo, { sinal, lugar: setor, tomada: `chegada-${setor}` }); }, 0);
  });
  return palco;
}

export function anunciar(texto) { if (palco) palco.vivo.textContent = texto; }

/** Remove o que a tela anterior pôs sobre o palco (controles, camada do Jurídico, ficha). */
function limparPalco(p) {
  p.el.querySelectorAll('.palco-ui, .palco-toque, .q-confirmar').forEach((n) => n.remove());
  if (!ativacao) p.el.querySelectorAll('.q-carregando').forEach((n) => n.remove());
  p.extra?.destruir?.(); p.extra = null;
}


/**
 * Cancela a trajetória em curso (um gesto seguido de outro vai para a última escolha, sem empilhar). A câmera vai se
 * mover: o foco de leitura sai, e a conclusão de uma trajetória anterior nunca o acende de novo (geração + sinal).
 */
export function novaTrajetoria() {
  palco.controle?.abort();
  palco.controle = new AbortController();
  palco.geracao++;
  retirarLeitura();
  return palco.controle.signal;
}

// ---------------------------------------------------------------------------------------------------------------
// FOCO DE LEITURA NO POUSO. Durante a trajetória o render fica nítido; quando a câmera POUSA (fim real da tomada ou do
// clipe, sinal não abortado) e há texto sobre a cena, uma camada persistente do palco desfoca só o render ATRÁS do
// texto pousado (a chegada de um setor, ou o título da Central no fim do Explorar): máscara elíptica de bordas graduais
// (sem recorte retangular) e um véu da cor de fundo do tema, calibrado pelo quadro final daquele pouso (clareia atrás de
// texto escuro no claro; escurece atrás de texto claro no escuro). Uma linha que o véu leve não deixa legível (ex.: um
// valor em alerta sobre um trecho escuro) ganha o halo junto das letras e, só se ainda faltar, uma correção pequena de
// luminância na área do texto (reforço local, imperceptível como forma). É composição depois do
// render (backdrop-filter): vale igual para o quadro/vídeo do Leve e o canvas do 3D em alta, e o texto, os botões e os
// marcadores ficam por cima, nítidos. Parado, nada é redesenhado a cada quadro.
// Decisão (Leve): o mesmo backdrop-filter em tempo real sobre o quadro final, e não um quadro final já tratado
// (desfocado e com véu atrás do texto, gerado no render). Motivos: (1) um caminho só nos dois níveis — o 3D em alta não
// tem quadro pronto, e o mesmo código calibra, posiciona e retira o efeito; (2) nenhum ativo a mais por tomada, tema e
// formato (o texto sobre a cena varia com o dado, a largura e o texto ampliado: um quadro tratado teria de supor onde
// ele fica, e erraria quando o dado muda ou quebra em mais linhas); (3) com a câmera parada a camada é composta uma vez
// e nada é redesenhado a cada quadro, então o custo é o de um filtro estático, não o de uma animação.
// Girar, mover a câmera, trocar de setor, Explorar ou voltar à Central retiram o efeito suavemente (≈250 ms: a camada,
// o halo das letras e a polaridade esmaecem juntos); o arrasto lateral que só desloca a cena o suspende e ele volta no
// fim do gesto. Na entrada, a camada só acende depois da 1ª calibragem (ou num teto curto), já com o véu do pouso.
const POUSO = new Set(['fim', 'direto', 'reduzido', 'sem-video']);
// Véu da elipse, por tema: só uma correção leve de luminância, e só quando alguma linha pede (0 quando todas já passam).
// O teto fica baixo — os contornos da cena continuam reconhecíveis e a elipse não vira uma mancha leitosa —; o que ele
// não resolve fica com o que age junto das letras (o halo) e, se ainda faltar, com um reforço local pequeno.
const VEU_MAX = { claro: 0.26, escuro: 0.28 };
// Reforço local: uma correção PEQUENA de luminância na área das linhas que ainda pedem (no máximo 0,12 de alfa a mais,
// uma só elipse larga e muito suave sob elas, dentro da máscara principal, em que se funde): nada de mancha com a forma
// da linha. Véu somado atrás de qualquer linha: 1 − (1 − 0,28)(1 − 0,12) ≈ 0,37 (≤ 0,40).
const REFORCO_MAX = 0.12;
// Halo das letras: um contorno da cor do véu POR TRÁS do traço (paint-order: stroke fill) e uma sombra curta, em
// quatro níveis (largura do contorno, central360.css: 3 / 4 / 4,5 / 5 px). Quanto ele age junto das letras foi MEDIDO
// no navegador (rodada 2, segunda revisão): com a cena trocada por um cinza uniforme e o halo em todas as linhas dos cinco setores e da
// Central, nos dois temas, cada pixel do traço + faixa de 2 px (o mesmo recorte de leitura.test.mjs) dá a parte do
// halo nele (alfa da cor do véu). Aqui ficam os 20 quantis desse alfa (cada um vale 5% dos pixels; em %), o menor
// medido quantil a quantil em cada classe — por densidade da tela ('baixa': medida na densidade 1; 'alta', de 2 para
// cima: o menor entre as medidas nas densidades 2 e 3) e tamanho do texto (até 15 px, de 16 a 30 px, acima de 30 px),
// níveis 1 a 4. Na densidade 1 a faixa de 2 px tem só 2 pixels e o contorno fino quase não a cobre (no texto pequeno,
// os 20% piores pixels ficam com 4–22% de halo no nível 1 e com 27–88% no nível 4); nas densidades 2 e 3 o contorno de
// 4,5–5 px já a cobre quase toda. O modelo anterior ('texto: 0') desistia do halo no texto
// pequeno; com a medida, ele é o que age junto das letras e o reforço local fica pequeno.
const HALO_ALFA = {
  baixa: [
    [[4, 8, 10, 22, 42, 57, 69, 80, 89, 91, 92, 93, 93, 94, 94, 94, 94, 95, 95, 97],
     [6, 17, 35, 59, 79, 89, 90, 91, 91, 92, 93, 93, 94, 94, 94, 94, 95, 96, 96, 97],
     [13, 37, 54, 76, 89, 90, 90, 91, 92, 92, 93, 93, 94, 94, 94, 95, 95, 96, 97, 97],
     [27, 57, 73, 88, 89, 90, 91, 91, 92, 92, 93, 94, 94, 94, 95, 95, 96, 97, 97, 98]],
    [[11, 16, 28, 42, 49, 60, 71, 89, 92, 93, 94, 95, 96, 97, 97, 98, 98, 98, 99, 99],
     [13, 30, 56, 76, 83, 90, 92, 93, 93, 94, 94, 95, 96, 97, 97, 98, 98, 98, 99, 99],
     [16, 43, 76, 89, 91, 91, 92, 93, 93, 94, 94, 95, 96, 97, 97, 98, 98, 98, 99, 99],
     [27, 68, 88, 91, 91, 92, 92, 93, 94, 94, 94, 95, 96, 97, 97, 98, 98, 98, 99, 99]],
    [[14, 22, 32, 52, 69, 83, 91, 94, 95, 96, 97, 97, 97, 98, 98, 98, 99, 99, 99, 100],
     [19, 39, 57, 83, 91, 93, 94, 95, 95, 96, 97, 97, 98, 98, 99, 99, 99, 99, 100, 100],
     [24, 55, 74, 91, 92, 93, 94, 95, 95, 96, 97, 98, 98, 99, 99, 99, 99, 100, 100, 100],
     [36, 73, 87, 91, 92, 93, 94, 95, 95, 97, 97, 98, 98, 99, 99, 99, 100, 100, 100, 100]],
  ],
  alta: [
    [[5, 9, 12, 21, 47, 79, 89, 90, 91, 91, 92, 93, 93, 94, 94, 94, 94, 95, 95, 97],
     [7, 24, 61, 88, 89, 90, 91, 91, 92, 92, 93, 93, 94, 94, 94, 94, 95, 95, 96, 97],
     [17, 63, 87, 89, 89, 90, 91, 91, 92, 92, 93, 93, 94, 94, 94, 94, 95, 96, 97, 97],
     [42, 87, 88, 89, 90, 90, 91, 92, 92, 93, 93, 94, 94, 94, 94, 95, 96, 96, 97, 98]],
    [[10, 16, 23, 35, 58, 80, 86, 88, 89, 89, 89, 90, 92, 94, 95, 96, 97, 97, 98, 99],
     [11, 35, 68, 85, 86, 88, 89, 89, 89, 90, 90, 91, 93, 94, 96, 97, 97, 98, 98, 99],
     [16, 62, 84, 86, 87, 89, 89, 89, 89, 90, 90, 91, 93, 95, 96, 97, 98, 98, 99, 99],
     [38, 83, 85, 86, 88, 89, 89, 89, 89, 90, 91, 91, 93, 95, 96, 97, 98, 98, 99, 99]],
    [[10, 16, 23, 36, 62, 85, 86, 88, 89, 89, 89, 90, 92, 94, 95, 96, 97, 97, 98, 99],
     [11, 38, 82, 85, 86, 88, 89, 89, 89, 90, 90, 91, 93, 94, 96, 97, 97, 98, 99, 99],
     [16, 78, 84, 86, 87, 89, 89, 89, 89, 90, 90, 91, 93, 95, 96, 97, 98, 98, 99, 99],
     [42, 83, 85, 86, 88, 89, 89, 89, 89, 90, 91, 91, 93, 95, 96, 97, 98, 98, 99, 99]],
  ]
};
const HALO_NIVEIS = 4;
const PRECISA_MAX = 0.96; // até onde a calibragem procura o véu que cada linha pediria (acima disso: não legível)
// Desfoque atrás do texto, de 3 a 5 px. A base vem da largura da tela (CSS: 3 / 4 / 5 px); a calibragem soma ou tira
// até 1 px pela textura do fundo atrás do texto (energia de alta frequência: detalhe miúdo — janelas, grades, carros —
// pede mais desfoque; fundo liso pede menos, e a cena fica mais reconhecível) e pelo tema (no escuro, pontos de luz
// miúdos atrás do texto claro pedem um pouco mais).
const DESFOQUE = { min: 3, max: 5, liso: 0.6, miudo: 2.6, escuro: 0.5 }; // liso/miúdo: energia média (ΔL* a cada 2 px)
const ACENDER = 400; // teto curto para acender a camada se a 1ª calibragem demorar (quadro final ainda decodificando)

/** Onde o endereço está: o setor (#/s/…), 'central' (#/) ou null (outra tela). */
function lugarDaRota() {
  const caminho = location.hash.replace(/^#/, '').split('?')[0] || '/';
  return /^\/s\/([a-z]+)/.exec(caminho)?.[1] ?? (caminho === '/' ? 'central' : null);
}

/**
 * Acende o foco de leitura sobre `texto` (o bloco de texto pousado sobre a cena), se `sinal` ainda é a trajetória em
 * curso e o endereço ainda é `lugar` (o setor, ou 'central'). `tomada`: o quadro final que serve de fundo à calibragem.
 */
function focarLeitura(texto, { sinal, lugar, tomada }) {
  const p = palco;
  if (!p || !texto || !sinal || sinal.aborted || sinal !== p.controle?.signal || !document.contains(texto)) return;
  if (p.el.classList.contains('com-unidade')) return; // Jurídico com unidade escolhida: o título some, sem foco
  // a pessoa já pediu outro lugar (a tela nova ainda carrega): a conclusão deste pouso é descartada
  if (lugarDaRota() !== lugar) return;
  soltarFoco(p);
  const foco = { titulo: texto, lugar, tomada, geracao: p.geracao, texto: null, linhas: [], reforco: null, calibragem: 0, tCal: 0 };
  // O dado do setor chega depois (consulta) e a entrada anima: a caixa acompanha o texto, e o véu é recalibrado (com
  // uma espera curta) sempre que a área ou o conteúdo do texto mudam — o fundo atrás dele pode ser outro.
  foco.reposicionar = () => {
    if (p.foco !== foco) return;
    const antes = foco.chave;
    posicionarLeitura();
    if (foco.chave !== antes) { clearTimeout(foco.tCal); foco.tCal = setTimeout(calibrarLeitura, 120); }
  };
  p.foco = foco;
  foco.obs = new ResizeObserver(foco.reposicionar); foco.obs.observe(texto);
  foco.mut = new MutationObserver(foco.reposicionar); foco.mut.observe(texto, { childList: true, subtree: true, characterData: true });
  texto.addEventListener('animationend', foco.reposicionar);
  sinal.addEventListener('abort', () => { if (p.foco === foco) retirarLeitura(); }, { once: true });
  p.leitura.dataset.setor = lugar;
  // A camada e o halo só acendem calibrados (véu, desfoque e polaridade deste pouso): na 1ª calibragem ou, se ela
  // demorar, num teto curto. Até lá o véu fica no teto do tema, nunca no valor do pouso anterior.
  foco.acender = () => {
    if (p.foco !== foco || foco.aceso) return;
    foco.aceso = true; clearTimeout(foco.tAcender);
    getComputedStyle(p.leitura).opacity; // os valores calibrados entram já, sem transição; só a opacidade esmaece
    acenderCamada(p); texto.dataset.leitura = 'acesa';
  };
  if (p.leitura.dataset.ativa !== 'true') {
    p.leitura.replaceChildren(); // o reforço de um pouso anterior não aparece no lugar errado
    p.leitura.style.setProperty('--leitura-veu', `${Math.round(VEU_MAX[tema()] * 100)}%`);
    foco.tAcender = setTimeout(foco.acender, ACENDER);
  } else foco.acender(); // já acesa (mesmo pouso, outro texto): continua
  posicionarLeitura();
  calibrarLeitura();
}
function soltarFoco(p) {
  const f = p.foco; if (!f) return;
  f.obs?.disconnect(); f.mut?.disconnect(); clearTimeout(f.tCal); clearTimeout(f.tAcender);
  f.titulo.removeEventListener('animationend', f.reposicionar);
  // Halo e polaridade saem junto com a camada (≈250 ms): sem 'acesa', --halo e --halo-suave (registrados no CSS)
  // esmaecem até transparente e as cores voltam às do tema com transição. O contorno das letras (largura não animável)
  // só é tirado depois, já transparente; a camada guarda a polaridade dela enquanto esmaece.
  delete f.titulo.dataset.leitura;
  delete f.titulo.dataset.polaridade;
  const titulo = f.titulo, comHalo = [...titulo.querySelectorAll('.leitura-halo')];
  setTimeout(() => { if (palco?.foco?.titulo !== titulo) for (const el of comHalo) { el.classList.remove('leitura-halo'); delete el.dataset.halo; } }, 320);
  p.foco = null;
}
/** Retira o foco de leitura (a transição de saída fica no CSS; se o palco muda de pai no meio dela: continuarSaida). */
export function retirarLeitura() {
  if (!palco) return;
  soltarFoco(palco);
  apagarCamada(palco);
}
// Gesto que só desloca a cena sob a camada: o foco sai durante o gesto e volta se nada mais mudou.
const suspenderLeitura = () => { if (palco?.foco) apagarCamada(palco); };
function retomarLeitura() {
  const f = palco?.foco;
  if (f && f.geracao === palco.geracao && document.contains(f.titulo)) acenderCamada(palco);
}
// Saída da camada quando o palco muda de pai. Trocar de setor ou voltar à Central troca a tela, e o palco único passa
// para o lugar da tela nova (encaixarPalco): fora do documento por um instante, ele perde o estilo calculado e a
// transição em curso (a camada iria de uma vez a 0). Por isso a saída anota quando começou e de que opacidade; depois
// de reinserido, o palco retoma a mesma curva (.25 s, ease) do ponto em que ela estava, até apagar. O texto da tela
// nova entra pelo próprio mecanismo de chegada; o título antigo sai com a tela dele. Movimento reduzido: sem transição.
const SAIDA = 250; // ms, o mesmo .25 s da transição de opacidade da .palco-leitura (central360.css)
function apagarCamada(p) {
  const l = p.leitura;
  if (l.dataset.ativa === 'true') p.saida = { t0: performance.now(), de: l.isConnected ? Number(getComputedStyle(l).opacity) || 0 : 1 };
  l.dataset.ativa = 'false';
}
function acenderCamada(p) {
  p.saida = null; p.animSaida?.cancel(); p.animSaida = null;
  p.leitura.dataset.ativa = 'true';
}
function continuarSaida(p) {
  const s = p.saida, l = p.leitura;
  p.saida = null;
  if (!s || l.dataset.ativa === 'true' || !l.animate || movimentoReduzido()) return;
  // de uma opacidade parcial (a camada ainda acendendo), a saída é proporcionalmente mais curta, como no CSS
  const dur = SAIDA * Math.min(1, s.de), passou = performance.now() - s.t0;
  if (!(s.de > 0) || passou >= dur) return;
  p.animSaida?.cancel();
  const a = l.animate([{ opacity: s.de, visibility: 'visible' }, { opacity: 0, visibility: 'visible' }], { duration: dur, easing: 'ease' });
  a.currentTime = passou;
  p.animSaida = a;
  const fim = () => { if (p.animSaida === a) p.animSaida = null; };
  a.onfinish = fim; a.oncancel = fim;
}

/**
 * Linhas do texto do foco, por elemento: retângulo (relativo ao palco) sem a translação da animação de entrada, que
 * pode não ter terminado no pouso. Os atalhos (.chegada-acoes) ficam de fora: são botões com fundo próprio.
 */
function linhasDoFoco(f, base) {
  const r = document.createRange(), porElemento = new Map();
  const w = document.createTreeWalker(f.titulo, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const el = n.parentElement;
    if (!n.textContent.trim() || el.closest('.chegada-acoes')) continue;
    let dx = 0, dy = 0;
    for (let e = el; e && e !== f.titulo; e = e.parentElement) {
      const t = getComputedStyle(e).transform;
      if (t && t !== 'none') { const m = new DOMMatrixReadOnly(t); dx += m.e; dy += m.f; }
    }
    r.selectNodeContents(n);
    for (const q of r.getClientRects()) {
      if (!q.width || !q.height) continue;
      const c = porElemento.get(el) ?? { el, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      c.x0 = Math.min(c.x0, q.left - dx - base.left); c.x1 = Math.max(c.x1, q.right - dx - base.left);
      c.y0 = Math.min(c.y0, q.top - dy - base.top); c.y1 = Math.max(c.y1, q.bottom - dy - base.top);
      porElemento.set(el, c);
    }
  }
  return [...porElemento.values()].map((c) => ({ el: c.el, x: c.x0, y: c.y0, w: c.x1 - c.x0, h: c.y1 - c.y0 }));
}

/**
 * Caixa do véu: a elipse que cobre a união das linhas de texto (os cantos do texto ficam a ~0,7 do raio, ainda opacos
 * na máscara e sob o véu) e chega a transparente antes da borda dela. A caixa da camada fica DENTRO do palco — fora
 * dele o Chromium desenha uma faixa borrada com borda dura —, e a elipse continua centrada no texto: o véu e a máscara
 * recebem centro e raios em px (--leitura-elipse), em vez de ocupar a caixa inteira.
 */
const FAIXA_RAMPA = 20; // px de degradê acima da primeira linha, na camada em faixa (texto da largura do palco)
const FAIXA_FOLGA = 4; // px entre o fim do degradê e a primeira linha (o véu já está cheio atrás dela)
function posicionarLeitura() {
  const p = palco, f = p?.foco;
  if (!f || !document.contains(f.titulo)) return;
  const base = p.el.getBoundingClientRect();
  const linhas = linhasDoFoco(f, base);
  if (!linhas.length) return;
  const x0 = Math.min(...linhas.map((l) => l.x)), y0 = Math.min(...linhas.map((l) => l.y));
  const x1 = Math.max(...linhas.map((l) => l.x + l.w)), y1 = Math.max(...linhas.map((l) => l.y + l.h));
  f.linhas = linhas;
  f.texto = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  f.chave = `${[x0, y0, x1, y1].map(Math.round).join(',')}|${f.titulo.textContent}`;
  const rx = f.texto.w / 2 / 0.5 + 20, ry = f.texto.h / 2 / 0.5 + 20;
  const cx = x0 + f.texto.w / 2, cy = y0 + f.texto.h / 2;
  const W = p.el.clientWidth, H = p.el.clientHeight;
  // Texto que ocupa quase toda a largura (iPhone em pé): a elipse, alta como o bloco de texto, cobriria o palco inteiro
  // e desfocaria também o destino do olhar, que o pouso põe na faixa de cima. Ali a camada é uma faixa da largura do
  // palco que começa FAIXA_RAMPA px acima da primeira linha e entra em degradê (sem canto: os lados são os do palco).
  const faixa = f.texto.w > 0.72 * W;
  p.leitura.dataset.forma = faixa ? 'faixa' : 'elipse';
  let L, T, R, B;
  if (faixa) { L = 0; R = W; T = Math.max(0, Math.round(y0 - FAIXA_RAMPA - FAIXA_FOLGA)); B = H; }
  else {
    L = Math.max(0, Math.round(cx - rx)); T = Math.max(0, Math.round(cy - ry));
    R = Math.max(L, Math.min(W, Math.round(cx + rx))); B = Math.max(T, Math.min(H, Math.round(cy + ry)));
  }
  f.caixa = { x: L, y: T, w: R - L, h: B - T };
  Object.assign(p.leitura.style, { left: `${L}px`, top: `${T}px`, width: `${R - L}px`, height: `${B - T}px` });
  p.leitura.style.setProperty('--leitura-elipse', `${Math.round(rx)}px ${Math.round(ry)}px at ${Math.round(cx - L)}px ${Math.round(cy - T)}px`);
  p.leitura.style.setProperty('--leitura-rampa', `${FAIXA_RAMPA}px`);
  desenharReforcos(f);
}

/**
 * Reforço local: a correção pequena de luminância (alfa ≤ REFORCO_MAX, a cor do véu) numa só elipse larga e muito suave
 * sob as linhas que ainda pediam depois do halo leve, dentro da camada (a máscara principal recorta e funde as bordas).
 * Os cantos da união dessas linhas ficam a ~40% do raio, ainda na parte cheia; daí até a borda a máscara cai devagar
 * (CSS): sem contorno, sem mancha com a forma da linha.
 */
function desenharReforcos(f) {
  const p = palco;
  if (p.foco !== f || !f.caixa) return;
  const r = f.reforco, ls = r ? f.linhas.filter((l) => r.linhas.includes(l.el)) : [];
  if (!ls.length) { p.leitura.replaceChildren(); p.leitura.dataset.reforcos = '0'; p.leitura.dataset.reforco = '0'; return; }
  const x0 = Math.min(...ls.map((l) => l.x)), y0 = Math.min(...ls.map((l) => l.y));
  const x1 = Math.max(...ls.map((l) => l.x + l.w)), y1 = Math.max(...ls.map((l) => l.y + l.h));
  const rx = ((x1 - x0) / 2) * Math.SQRT2 / 0.4 + 24, ry = ((y1 - y0) / 2) * Math.SQRT2 / 0.4 + 24, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const d = p.leitura.querySelector(':scope > .leitura-reforco') ?? h('div', { class: 'leitura-reforco', 'data-teste': 'leitura-reforco' });
  Object.assign(d.style, { left: `${Math.round(cx - rx - f.caixa.x)}px`, top: `${Math.round(cy - ry - f.caixa.y)}px`, width: `${Math.round(2 * rx)}px`, height: `${Math.round(2 * ry)}px` });
  d.style.setProperty('--reforco-veu', `${Math.round(r.v * 100)}%`);
  if (!d.isConnected) p.leitura.replaceChildren(d);
  p.leitura.dataset.reforcos = '1'; p.leitura.dataset.reforco = r.v.toFixed(2);
}

const linear = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminancia = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
// a mesma conta por tabela (passo de 1/4 de nível), para os laços da calibragem
const LINEAR = Float32Array.from({ length: 1021 }, (_, i) => linear(i / 4));
const lum3 = (r, g, b) => 0.2126 * LINEAR[Math.round(r * 4)] + 0.7152 * LINEAR[Math.round(g * 4)] + 0.0722 * LINEAR[Math.round(b * 4)];
const contraste = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
let pintor = null;
/** Qualquer cor CSS (hex, rgb, color-mix…) → [r, g, b, a] (a de 0 a 1), pelo próprio navegador. */
function corRGBA(s) {
  if (!s) return null;
  pintor ??= h('canvas', { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  pintor.clearRect(0, 0, 1, 1); pintor.fillStyle = '#000'; pintor.fillStyle = s; pintor.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = pintor.getImageData(0, 0, 1, 1).data;
  return a ? [r, g, b, a / 255] : null;
}

/**
 * Réplica reduzida do que fica atrás da camada: o render (no Leve, o quadro final com object-fit: cover na posição do
 * quadro; no 3D em alta, a cópia do próprio canvas, que ocupa o palco inteiro) e a ambientação do palco por cima
 * (.palco::after em central360.css: o degradê do topo e, num setor, a cor dele na base). Uma amostra a cada `passo` px
 * faz as vezes do fundo já desfocado. `regiao` (px do palco): só aquele trecho (padrão: o palco inteiro).
 */
function fundoDoPalco(p, fonte, passo, regiao = null) {
  const W = p.el.clientWidth, H = p.el.clientHeight, r = regiao ?? { x: 0, y: 0, w: W, h: H };
  const cw = Math.max(1, Math.ceil(r.w / passo)), ch = Math.max(1, Math.ceil(r.h / passo));
  const cv = h('canvas', { width: cw, height: ch }), cx = cv.getContext('2d', { willReadFrequently: true });
  cx.imageSmoothingQuality = 'high';
  if (fonte instanceof HTMLCanvasElement) {
    const k = fonte.width / W; // a cópia do canvas do 3D em alta cobre o palco inteiro
    cx.drawImage(fonte, r.x * k, r.y * k, r.w * k, r.h * k, 0, 0, r.w / passo, r.h / passo);
  } else {
    // só o trecho da imagem que cai na região (object-fit: cover na posição do quadro): reduzir a imagem inteira em
    // qualidade alta custaria dezenas de ms no pouso
    const quadro = p.cena.querySelector('img');
    const [px, py] = (quadro ? getComputedStyle(quadro).objectPosition : innerWidth >= 760 ? '50% 40%' : '50% 0%').split(' ').map((v) => parseFloat(v) / 100);
    const iw = fonte.naturalWidth, ih = fonte.naturalHeight, s = Math.max(W / iw, H / ih), ox = (W - iw * s) * px, oy = (H - ih * s) * py;
    cx.drawImage(fonte, (r.x - ox) / s, (r.y - oy) / s, r.w / s, r.h / s, 0, 0, r.w / passo, r.h / passo);
  }
  cx.scale(1 / passo, 1 / passo); cx.translate(-r.x, -r.y); // daqui em diante, em px do palco
  const comAlfa = (cor, a) => (cor ? `rgba(${cor[0]}, ${cor[1]}, ${cor[2]}, ${a})` : 'transparent');
  const fundo = corRGBA(getComputedStyle(document.body).backgroundColor);
  if (p.el.dataset.setor) {
    const cor = corRGBA(getComputedStyle(p.el).getPropertyValue('--cor-setor').trim());
    if (cor) {
      cx.save(); cx.translate(W / 2, H); cx.scale(1, (0.7 * H) / (1.2 * W));
      const g = cx.createRadialGradient(0, 0, 0, 0, 0, 1.2 * W);
      g.addColorStop(0, comAlfa(cor, 0.3)); g.addColorStop(0.7, comAlfa(cor, 0));
      cx.fillStyle = g; cx.fillRect(-1.2 * W, -1.2 * W, 2.4 * W, 2.4 * W); cx.restore();
    }
  }
  const [a0, fim] = p.el.dataset.setor ? [0.55, 0.14] : [0.62, 0.15];
  const g = cx.createLinearGradient(0, 0, 0, fim * H);
  g.addColorStop(0, comAlfa(fundo, a0)); g.addColorStop(1, comAlfa(fundo, 0));
  cx.fillStyle = g; cx.fillRect(0, 0, W, fim * H);
  return { dados: cx.getImageData(0, 0, cw, ch).data, cw, ch };
}

// 3D em alta: o fundo da calibragem é o próprio render. Logo depois de um quadro desenhado com a câmera parada (é
// quando o conteúdo do canvas WebGL ainda pode ser lido), uma cópia reduzida fica guardada com a pose em que foi feita;
// com o foco aceso, a cópia nova recalibra o véu. Nada é copiado durante as animações, e a mesma pose é copiada de novo
// no máximo uma vez por segundo (texturas que terminam de carregar; destaques do Jurídico não pedem mais que isso).
const chaveCamera = (e) => `${e.base}|${e.tomada}|${e.t}|${e.zoom}`;
const cameraAlta = (p) => { const e = p.vista.estado?.(); return e ? chaveCamera(e) : null; };
function acompanharQuadros(p) {
  p.pararQuadros?.(); p.pararQuadros = null; p.quadroAlta = null;
  const vista = p.vista;
  if (!vista.aoQuadro || !vista.canvas) return;
  p.pararQuadros = vista.aoQuadro((agora) => {
    if (p.vista !== vista) return;
    const e = vista.estado?.();
    if (!e || e.animando) return;
    const fonte = vista.canvas, w = Math.max(1, Math.round(fonte.clientWidth / 3)), alt = Math.max(1, Math.round(fonte.clientHeight / 3));
    const camera = chaveCamera(e), tm = tema(), q = p.quadroAlta;
    if (q && q.camera === camera && q.tema === tm && q.cv.width === w && q.cv.height === alt && agora - q.em < 1000) return;
    const cv = q && q.cv.width === w && q.cv.height === alt ? q.cv : h('canvas', { width: w, height: alt });
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(fonte, 0, 0, w, alt);
    p.quadroAlta = { cv, camera, tema: tm, em: agora };
    if (p.foco) { clearTimeout(p.foco.tCal); p.foco.tCal = setTimeout(calibrarLeitura, 60); }
  });
}

/**
 * Cores de cada linha do texto nas duas polaridades, sem o halo e sem transições: lidas no meio de uma transição de cor,
 * viriam com a cor de antes (o título herda a cor da .chegada, que tem transição). O estado do título volta antes de as
 * transições voltarem, então nada esmaece por causa da leitura.
 */
function coresDasLinhas(f) {
  const t = f.titulo, pol = t.dataset.polaridade, acesa = t.dataset.leitura;
  t.classList.add('leitura-medindo'); delete t.dataset.leitura;
  const ler = (q) => { t.dataset.polaridade = q; return f.linhas.map((l) => corRGBA(getComputedStyle(l.el).color)); };
  const cores = { normal: ler('normal'), invertida: ler('invertida') };
  if (pol) t.dataset.polaridade = pol; else delete t.dataset.polaridade;
  if (acesa) t.dataset.leitura = acesa;
  for (const l of f.linhas) getComputedStyle(l.el).color; // o estado de volta, ainda sem transição
  t.classList.remove('leitura-medindo');
  return cores;
}

/** Lightness L* (0–100) de uma luminância relativa: diferenças iguais parecem iguais no claro e no escuro. */
const claridade = (y) => (y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y);
/**
 * Grade fina do fundo em volta do texto (o trecho do palco que o desfoque mistura atrás dele): a cada 2 px (no 3D em
 * alta, na resolução da cópia do canvas), em três canais separados.
 */
function gradeDoFundo(p, f, fonte) {
  const W = p.el.clientWidth, H = p.el.clientHeight, m = 3 * DESFOQUE.max + 4;
  const passo = fonte instanceof HTMLCanvasElement ? Math.max(2, W / fonte.width) : 2;
  const x0 = Math.max(0, Math.floor(f.texto.x - m)), y0 = Math.max(0, Math.floor(f.texto.y - m));
  const r = { x: x0, y: y0, w: Math.min(W, Math.ceil(f.texto.x + f.texto.w + m)) - x0, h: Math.min(H, Math.ceil(f.texto.y + f.texto.h + m)) - y0 };
  const { dados, cw, ch } = fundoDoPalco(p, fonte, passo, r);
  const canais = [0, 1, 2].map((k) => { const c = new Float32Array(cw * ch); for (let i = 0; i < cw * ch; i++) c[i] = dados[4 * i + k]; return c; });
  return { canais, cw, ch, passo, x: r.x, y: r.y };
}
/**
 * Desfoque do pouso (3–5 px): base pela largura (CSS), ± 1 px pela energia de alta frequência do fundo atrás do texto
 * (média da diferença de L* entre amostras vizinhas a cada 2 px) e meio pixel a mais no tema escuro.
 */
function desfoqueDoPouso(p, f, g, tm) {
  const base = parseFloat(getComputedStyle(p.el).getPropertyValue('--leitura-desfoque')) || 3;
  const { canais: [R, G, B], cw, ch, passo } = g;
  const L = new Float32Array(cw * ch);
  for (let i = 0; i < cw * ch; i++) L[i] = claridade(lum3(R[i], G[i], B[i]));
  // só atrás do texto (a grade tem uma margem em volta)
  const xa = Math.max(0, Math.floor((f.texto.x - g.x) / passo)), xb = Math.min(cw - 1, Math.ceil((f.texto.x + f.texto.w - g.x) / passo));
  const ya = Math.max(0, Math.floor((f.texto.y - g.y) / passo)), yb = Math.min(ch - 1, Math.ceil((f.texto.y + f.texto.h - g.y) / passo));
  let soma = 0, n = 0;
  for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
    const i = y * cw + x; soma += (Math.abs(L[i + 1] - L[i]) + Math.abs(L[i + cw] - L[i])) / 2; n++;
  }
  const energia = n ? (soma / n) * (2 / passo) : 0; // por 2 px, também quando a fonte é mais grossa (3D em alta)
  const ajuste = 2 * Math.min(1, Math.max(0, (energia - DESFOQUE.liso) / (DESFOQUE.miudo - DESFOQUE.liso))) - 1;
  const d = Math.min(DESFOQUE.max, Math.max(DESFOQUE.min, base + ajuste + (tm === 'escuro' ? DESFOQUE.escuro : 0)));
  return { desfoque: Math.round(d * 2) / 2, energia };
}
/** Uma passada de média móvel (raio r, borda repetida) ao longo de uma linha ou coluna da grade. */
function caixa1d(src, dst, ini, n, salto, r) {
  const k = 2 * r + 1;
  let soma = 0;
  for (let i = -r; i <= r; i++) soma += src[ini + Math.min(n - 1, Math.max(0, i)) * salto];
  for (let i = 0; i < n; i++) {
    dst[ini + i * salto] = soma / k;
    soma += src[ini + Math.min(n - 1, i + r + 1) * salto] - src[ini + Math.max(0, i - r) * salto];
  }
}
/**
 * O fundo como o backdrop-filter o deixa: desfoque gaussiano de desvio `sigma` px aproximado por três médias móveis
 * (horizontal e vertical) na grade — o que o desfoque traz da vizinhança (um telhado claro logo acima de um rótulo)
 * entra na conta. O raio fica no lado de menos desfoque (conservador: extremos sobram).
 */
function desfocarGrade(g, sigma) {
  const s = sigma / g.passo, r = Math.max(1, Math.floor((Math.sqrt(4 * s * s + 1) - 1) / 2)), { cw, ch } = g;
  const t = new Float32Array(cw * ch);
  for (const c of g.canais) {
    for (let k = 0; k < 3; k++) {
      for (let y = 0; y < ch; y++) caixa1d(c, t, y * cw, cw, 1, r);
      for (let x = 0; x < cw; x++) caixa1d(t, c, x, ch, cw, r);
    }
  }
  return g;
}

/**
 * Véu de luminância calibrado pelo fundo. Cada linha do texto (inclusive os valores em alerta) pede o menor véu que lhe
 * dá contraste WCAG — 3:1 no título grande, 4,5:1 em todo o resto (dado principal, rótulos e valores), com margem —
 * sobre o fundo real deste pouso, tolerando no máximo 4% das amostras abaixo. A elipse recebe o maior pedido até o teto
 * do tema (0 quando todas as linhas já passam: nenhum véu sem necessidade). A linha que pede mais que a elipse ganha o
 * halo nas letras (nível 1); se ainda faltar, uma correção pequena na área do texto (reforço, ≤ REFORCO_MAX) e, para o
 * resto, o contorno mais largo (níveis 2–4), pelo alfa MEDIDO de cada nível (HALO_ALFA). Das duas polaridades fica a
 * do tema, a não ser que a invertida resolva mais linhas ou poupe intervenção de verdade. O desfoque também é calibrado
 * aqui (desfoqueDoPouso). O fundo é o quadro final do Leve ou, no 3D em alta, o último quadro desenhado com a câmera
 * parada nesta pose (acompanharQuadros); enquanto ele não existe, o quadro leve serve de aproximação, com margem maior,
 * e o próximo quadro recalibra.
 */
async function calibrarLeitura() {
  const p = palco, f = p?.foco;
  if (!f?.texto) return;
  const n = ++f.calibragem;
  const tm = tema(), vmax = VEU_MAX[tm];
  const aplicar = (v, reforco = null) => {
    p.leitura.style.setProperty('--leitura-veu', `${Math.round(v * 100)}%`); p.leitura.dataset.veu = v.toFixed(2);
    p.leitura.dataset.fundo = real ? 'render' : 'quadro-leve';
    f.reforco = reforco; desenharReforcos(f);
    f.acender?.();
  };
  const real = p.vista.modo === 'alta' && p.quadroAlta?.camera === cameraAlta(p) && p.quadroAlta?.tema === tm ? p.quadroAlta.cv : null;
  let fonte = real;
  if (!fonte) {
    const a = ativosAtuais();
    if (a && !a.tomadas?.[f.tomada]) { aplicar(vmax); return; } // sem o quadro para medir: o teto do véu
    const img = new Image(); img.decoding = 'async'; img.src = `${RAIZ}leve/${tm}/${formatoTela()}/${f.tomada}-final.webp`;
    try { await img.decode(); } catch { if (p.foco === f && n === f.calibragem) aplicar(vmax); return; }
    fonte = img;
  }
  if (p.foco !== f || n !== f.calibragem || tema() !== tm) return;
  posicionarLeitura(); // a geometria de agora (o texto pode ter mudado durante a decodificação)
  if (!f.linhas.length) return;
  // Desfoque deste pouso (antes do véu: o fundo da medida do véu é o desfocado com ele)
  const grade = gradeDoFundo(p, f, fonte);
  const { desfoque, energia } = desfoqueDoPouso(p, f, grade, tm);
  p.leitura.style.setProperty('--leitura-desfoque', `${desfoque}px`);
  p.leitura.dataset.desfoque = String(desfoque); p.leitura.dataset.energia = energia.toFixed(1);
  // Polaridade: o texto da chegada pode trocar de polaridade (claro sobre véu escuro no tema claro; escuro sobre véu
  // claro no escuro) quando o fundo atrás dele pede isso — um véu leve basta e a cena não é "lavada" (manchas leitosas
  // sobre fachadas escuras). As cores de cada linha nas duas polaridades vêm do próprio CSS.
  const raizCss = getComputedStyle(document.documentElement);
  const fundos = { normal: corRGBA(getComputedStyle(document.body).backgroundColor), invertida: corRGBA(raizCss.getPropertyValue('--leitura-fundo-inv').trim()) };
  const cores = coresDasLinhas(f);
  const margem = p.vista.modo === 'alta' && !real ? 0.4 : 0;
  const linhasEm = (pol) => f.linhas.map((l, i) => {
    const cor = cores[pol][i];
    return cor && { ...l, L: luminancia(cor), alvo: (l.el.closest('h1') ? 3.3 : 4.8) + margem, fs: parseFloat(getComputedStyle(l.el).fontSize) || 16 };
  }).filter(Boolean);
  if (!fundos.normal) return;
  // o fundo desfocado como na tela; as amostras de cada linha vêm do retângulo dela (no máximo ~500 por linha)
  const { canais: [R, G, B], cw, ch, passo, x: gx, y: gy } = desfocarGrade(grade, desfoque);
  const amostrasDe = (l) => {
    const xa = Math.max(0, Math.floor((l.x - gx) / passo)), xb = Math.min(cw, Math.ceil((l.x + l.w - gx) / passo));
    const ya = Math.max(0, Math.floor((l.y - gy) / passo)), yb = Math.min(ch, Math.ceil((l.y + l.h - gy) / passo));
    const salto = Math.max(1, Math.round(Math.sqrt(((xb - xa) * (yb - ya)) / 500))), a = [];
    for (let y = ya; y < yb; y += salto) for (let x = xa; x < xb; x += salto) { const i = y * cw + x; a.push([R[i], G[i], B[i]]); }
    return a;
  };
  const amostras = new Map(f.linhas.map((l) => [l.el, amostrasDe(l)]));
  // Para cada amostra do fundo de uma linha, a menor mistura com a cor do véu (0–1) que lhe dá o contraste-alvo: com
  // elas ordenadas, a fração de amostras que falha com qualquer véu sai de uma busca binária
  const misturas = (l, fundo) => {
    const am = amostras.get(l.el) ?? [], w = new Float32Array(am.length);
    am.forEach((c, i) => {
      const ok = (t) => contraste(l.L, lum3(t * fundo[0] + (1 - t) * c[0], t * fundo[1] + (1 - t) * c[1], t * fundo[2] + (1 - t) * c[2])) >= l.alvo;
      if (ok(0)) { w[i] = 0; return; }
      if (!ok(1)) { w[i] = Infinity; return; }
      let lo = 0, hi = 1;
      for (let k = 0; k < 9; k++) { const t = (lo + hi) / 2; if (ok(t)) hi = t; else lo = t; }
      w[i] = hi;
    });
    return w.sort();
  };
  const acimaDe = (w, v) => { let lo = 0, hi = w.length; while (lo < hi) { const k = (lo + hi) >> 1; if (w[k] > v) hi = k; else lo = k + 1; } return (w.length - lo) / (w.length || 1); };
  const medir = (pol) => {
    const linhas = linhasEm(pol), fundo = fundos[pol];
    if (!fundo || !linhas.length) return null;
    for (const l of linhas) {
      l.w = misturas(l, fundo);
      // o véu uniforme que a linha pede: o menor (passo de 0,02) com no máximo 4% das amostras abaixo do alvo
      l.precisa = Infinity;
      for (let k = 0; k * 0.02 <= PRECISA_MAX + 1e-6; k++) if (acimaDe(l.w, k * 0.02) <= 0.04) { l.precisa = +(k * 0.02).toFixed(2); break; }
    }
    // o que cada polaridade pede (o maior véu das linhas) e como resolver o resto
    return plano({ pol, linhas, pede: Math.max(...linhas.map((l) => l.precisa)) });
  };
  // Plano de uma polaridade: véu da elipse, reforço e nível do halo de cada linha que o véu não resolve. Junto das letras
  // cada pixel tem a sua parte de halo (alfa); o fundo, a sua amostra. A linha passa quando, combinando as amostras com
  // os 20 quantis medidos do alfa daquele nível (HALO_ALFA), no máximo 4% dos pares ficam abaixo do alvo.
  const densidade = devicePixelRatio >= 2 ? 'alta' : 'baixa';
  const passa = (l, V, nivel) => {
    if (!nivel) return acimaDe(l.w, V) <= 0.04;
    const alfas = HALO_ALFA[densidade][l.fs <= 15 ? 0 : l.fs <= 30 ? 1 : 2][nivel - 1];
    let soma = 0;
    for (const a of alfas) soma += acimaDe(l.w, 1 - (1 - V) * (1 - (a / 100) * l.kHalo));
    return soma / alfas.length <= 0.04;
  };
  const plano = (m) => {
    // na polaridade invertida o halo tem 86% da cor (e não 90%): o alfa cai na mesma razão
    for (const l of m.linhas) l.kHalo = m.pol === 'invertida' ? 0.86 / 0.9 : 1;
    const veu = m.pede <= 1e-6 ? 0 : Math.min(vmax, m.pede);
    const pedem = m.linhas.filter((l) => l.precisa > veu + 1e-6);
    // 1) halo leve em toda linha que pede mais que o véu; 2) se ainda faltar, a correção pequena na área do texto: o
    // menor reforço (passo de 0,02, até REFORCO_MAX) que, com o halo leve, resolve a linha que mais pede
    let reforco = 0;
    for (const l of pedem) {
      l.sobReforco = !passa(l, veu, 1);
      if (!l.sobReforco) continue;
      let r = 0.02;
      while (r < REFORCO_MAX - 1e-6 && !passa(l, 1 - (1 - veu) * (1 - r), 1)) r += 0.02;
      reforco = Math.max(reforco, Math.min(REFORCO_MAX, r));
    }
    reforco = +reforco.toFixed(2);
    // 3) o que ainda faltar, com o contorno mais largo (níveis 2–4), linha a linha
    let falta = 0, custo = veu + reforco;
    for (const l of pedem) {
      const V = l.sobReforco ? 1 - (1 - veu) * (1 - reforco) : veu;
      let nivel = 1;
      while (nivel < HALO_NIVEIS && !passa(l, V, nivel)) nivel++;
      l.nivel = nivel;
      if (!passa(l, V, nivel)) falta++;
      custo += [0, 0.02, 0.05, 0.1, 0.15][nivel];
    }
    return { ...m, veu, reforco, falta, custo };
  };
  const normal = medir('normal'), invertida = medir('invertida');
  // a polaridade do tema é a preferida: só inverte quando resolve mais linhas, ou com a mesma legibilidade poupa véu,
  // reforço e halo de verdade (fundo do lado oposto do texto)
  const m = invertida && normal && (invertida.falta < normal.falta || (invertida.falta === normal.falta && invertida.custo + 0.12 < normal.custo)) ? invertida : normal;
  if (!m) return;
  f.titulo.dataset.polaridade = m.pol; p.leitura.dataset.polaridade = m.pol;
  const nivelDe = (el) => { const x = m.linhas.find((y) => y.el === el); return x && x.precisa > m.veu + 1e-6 ? x.nivel : 0; };
  for (const el of f.titulo.querySelectorAll('.leitura-halo')) if (!f.linhas.some((l) => l.el === el)) { el.classList.remove('leitura-halo'); delete el.dataset.halo; }
  for (const l of f.linhas) {
    const nivel = nivelDe(l.el);
    l.el.classList.toggle('leitura-halo', nivel > 0);
    if (nivel > 1) l.el.dataset.halo = String(nivel); else delete l.el.dataset.halo;
  }
  const sob = m.linhas.filter((l) => l.precisa > m.veu + 1e-6 && l.sobReforco).map((l) => l.el);
  p.leitura.dataset.halos = String(m.linhas.filter((l) => l.precisa > m.veu + 1e-6).length);
  p.leitura.dataset.niveis = m.linhas.map((l) => nivelDe(l.el)).join(',');
  p.leitura.dataset.falta = String(m.falta);
  f.pedidos = m.linhas.map((l) => ({ texto: l.el.textContent.trim().slice(0, 32), precisa: Number.isFinite(l.precisa) ? +l.precisa.toFixed(2) : null,
    halo: nivelDe(l.el), reforco: sob.includes(l.el) }));
  f.planos = { normal: normal && { pede: normal.pede, falta: normal.falta, custo: +normal.custo.toFixed(2) }, invertida: invertida && { pede: invertida.pede, falta: invertida.falta, custo: +invertida.custo.toFixed(2) } };
  aplicar(m.veu, m.reforco > 0 && sob.length ? { v: m.reforco, linhas: sob } : null);
}

/**
 * Escutas do palco que retiram o foco: gestos que movem a câmera, troca de endereço, unidade escolhida no Jurídico.
 * O arrasto lateral sobre a área de exploração desloca a cena sob a camada (Leve e 3D em alta): o foco é suspenso e
 * volta no fim do gesto, a não ser que o setor tenha mudado ou que a câmera do 3D em alta tenha mesmo se movido (na
 * tela do setor a área de exploração cobre o canvas, então arrastar ali não gira a câmera).
 */
function escutarLeitura(el) {
  let g = null;
  const ponteiros = new Set();
  // instantâneo da câmera do 3D em alta (pose-base, tomada, ângulo e aproximação); no Leve, null
  const camera = () => cameraAlta(palco);
  el.addEventListener('pointerdown', (e) => {
    ponteiros.add(e.pointerId);
    // dois dedos sobre a cena: no 3D em alta a pinça aproxima a câmera — o foco sai de vez; no Leve o segundo dedo
    // desfaz o deslocamento lateral (heroiSetor) — o foco suspenso volta
    if (ponteiros.size > 1) {
      const suspenso = g?.ativo; g = null;
      if (palco.foco && palco.vista.modo === 'alta') retirarLeitura(); else if (suspenso) retomarLeitura();
      return;
    }
    const canvas = !!palco.vista.canvas && e.target === palco.vista.canvas;
    g = palco.foco && (canvas || e.target.closest?.('.palco-toque')) ? { x: e.clientX, y: e.clientY, id: e.pointerId, ativo: false, canvas, camera: camera() } : null;
  });
  el.addEventListener('pointermove', (e) => {
    if (!g || g.ativo || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    // sobre o próprio canvas do alta qualquer arrasto gira a câmera; sobre a área de exploração, só o lateral desloca
    if (g.canvas ? Math.hypot(dx, dy) > 6 : Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) { g.ativo = true; suspenderLeitura(); }
  });
  const fim = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const { ativo, camera: antes } = g; g = null;
    if (!palco.foco) return;
    // o gesto pode ter trocado de setor (o endereço muda antes desta escuta) ou movido a câmera: aí o foco sai de vez
    if (lugarDaRota() !== palco.foco.lugar || (antes !== null && camera() !== antes)) retirarLeitura();
    else if (ativo) retomarLeitura();
  };
  el.addEventListener('pointerup', fim); el.addEventListener('pointercancel', fim);
  // o ponteiro pode ser solto fora do palco: a contagem dos dedos não fica presa
  for (const tipo of ['pointerup', 'pointercancel']) addEventListener(tipo, (e) => ponteiros.delete(e.pointerId), true);
  el.addEventListener('wheel', (e) => {
    const rola = (document.scrollingElement?.scrollHeight ?? 0) > innerHeight + 4;
    if (palco.foco && palco.vista.modo === 'alta' && e.target.closest?.('.palco-toque') && (!rola || e.ctrlKey || e.metaKey)) retirarLeitura();
  }, { passive: true });
  addEventListener('hashchange', () => { if (palco.foco && lugarDaRota() !== palco.foco.lugar) retirarLeitura(); });
  new MutationObserver(() => { if (palco.foco && el.classList.contains('com-unidade')) retirarLeitura(); }).observe(el, { attributes: true, attributeFilter: ['class'] });
}

const nomeVista = (t) => {
  const g = Math.round((((t % 1) + 1) % 1) * 360);
  const faces = [[0, 'esquina da Avenida das Indústrias'], [90, 'Rua Almerinda'], [180, 'fundos'], [270, 'divisa lateral']];
  const [, nome] = faces.reduce((m, f) => (Math.abs(((g - f[0] + 540) % 360) - 180) > Math.abs(((g - m[0] + 540) % 360) - 180) ? f : m), faces[0]);
  return `Vista ${Math.round(g / 6) + 1} de 60, giro de ${g}° a partir da vista inicial, lado ${nome}`;
};

/** Controles de giro (na área da cena): arrastar, botões e setas do teclado. */
function controlesGiro(alvo) {
  const p = obterPalco();
  // girar move a câmera: o foco de leitura (ex.: o do fim do Explorar) sai na hora
  const girar = (passos) => {
    retirarLeitura();
    const t = p.vista.angulo + passos / PASSOS;
    p.vista.girarPara(t, { duracao: 260 });
    alvo.setAttribute('aria-valuenow', String(Math.round((((t % 1) + 1) % 1) * 360)));
    alvo.setAttribute('aria-valuetext', nomeVista(t));
  };
  Object.assign(alvo, { tabIndex: 0 });
  alvo.setAttribute('role', 'slider');
  alvo.setAttribute('aria-label', 'Girar o condomínio');
  alvo.setAttribute('aria-valuemin', '0'); alvo.setAttribute('aria-valuemax', '359'); alvo.setAttribute('aria-valuenow', '0');
  alvo.setAttribute('aria-valuetext', nomeVista(p.vista.angulo));
  alvo.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { girar(-1); e.preventDefault(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { girar(1); e.preventDefault(); }
    else if (e.key === 'PageUp') { girar(-5); e.preventDefault(); } else if (e.key === 'PageDown') { girar(5); e.preventDefault(); }
    else if (e.key === 'Home') { retirarLeitura(); p.vista.girarPara(0); e.preventDefault(); }
  });
  // Arrasto horizontal = giro (a rolagem vertical da página continua livre: touch-action pan-y).
  let ini = null;
  alvo.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; ini = { x: e.clientX, t: p.vista.angulo, id: e.pointerId, moveu: false }; });
  alvo.addEventListener('pointermove', (e) => {
    if (!ini || e.pointerId !== ini.id) return;
    const dx = e.clientX - ini.x;
    if (!ini.moveu && Math.abs(dx) < 6) return;
    if (!ini.moveu) { ini.moveu = true; alvo.setPointerCapture?.(e.pointerId); alvo.classList.add('arrastando'); retirarLeitura(); }
    const t = ini.t - dx / Math.max(320, alvo.clientWidth) * 0.6; // largura do palco ≈ 216°
    p.vista.mostrar ? p.vista.mostrar(t * PASSOS) : p.vista.girarPara(t, { duracao: 0 });
    alvo.setAttribute('aria-valuenow', String(Math.round((((t % 1) + 1) % 1) * 360)));
  });
  const soltar = (e) => {
    if (!ini || e.pointerId !== ini.id) return;
    if (ini.moveu) { alvo.classList.remove('arrastando'); p.vista.carregarZona?.(); alvo.setAttribute('aria-valuetext', nomeVista(p.vista.angulo)); }
    ini = null;
  };
  alvo.addEventListener('pointerup', soltar); alvo.addEventListener('pointercancel', soltar);
  return h('div', { class: 'giro', role: 'group', 'aria-label': 'Girar o condomínio' },
    h('button', { class: 'giro-btn', type: 'button', 'aria-label': 'Girar para a esquerda', 'data-teste': 'girar-esquerda', onclick: () => girar(-3) }, icone('seta-esquerda', { tamanho: 20 })),
    h('button', { class: 'giro-btn', type: 'button', 'aria-label': 'Girar para a direita', 'data-teste': 'girar-direita', onclick: () => girar(3) }, icone('avancar', { tamanho: 20 })));
}

/** Seletor de qualidade: mostra o tamanho do download ANTES de baixar a cena 3D. */
function seletorQualidade() {
  const p = obterPalco();
  const botao = (q, texto) => h('button', { type: 'button', class: 'q-opcao', 'aria-pressed': String(qualidade.ler() === q), 'data-q': q, 'data-teste': `qualidade-${q}`,
    onclick: () => (q === 'alta' ? confirmarAlta() : ativarLeve()) }, texto);
  return h('div', { class: 'qualidade', role: 'group', 'aria-label': 'Qualidade da cena' }, botao('leve', 'Leve'), botao('alta', '3D em alta'));
}

async function confirmarAlta() {
  if (qualidade.ler() === 'alta' && palco.vista.modo === 'alta') return;
  const m = await lerManifesto();
  // o celular baixa texturas em meia resolução (mesma regra do visor)
  const celular = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
  const bytes = celular ? (m.alta?.bytes_celular ?? m.alta?.bytes) : m.alta?.bytes;
  const tam = bytes ? mb(bytes) : 'alguns megabytes';
  const caixa = h('div', { class: 'q-confirmar', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'q-tit', 'data-teste': 'confirmar-alta' },
    h('p', { id: 'q-tit' }, h('b', {}, '3D em alta'), ` baixa ${tam} uma vez e gira o condomínio livremente. O modo leve usa vistas prontas (${m.leve?.inicial ? mb(m.leve.inicial) : 'menos de 1 MB'} para começar).`),
    h('div', { class: 'acoes' },
      h('button', { class: 'btn primario', type: 'button', 'data-teste': 'baixar-alta', onclick: () => { caixa.remove(); ativarAlta(); } }, `Baixar ${tam}`),
      h('button', { class: 'btn', type: 'button', onclick: () => caixa.remove() }, 'Continuar no leve')));
  palco.el.querySelector('.q-confirmar')?.remove();
  palco.el.append(caixa);
  caixa.querySelector('.btn.primario').focus();
}

/** Quadro de repouso que corresponde ao lugar atual (setor, operações) — para a troca de qualidade não mudar de lugar. */
function tomadaDoLugar(p) {
  if (p.estado === 'setor' && p.setor) return `chegada-${p.setor}`;
  if (p.estado === 'operacoes') return 'explorar';
  return null;
}
function ativarLeve() {
  qualidade.gravar('leve');
  ativacao = null;
  if (palco.vista.modo === 'alta') {
    const t = palco.vista.angulo; palco.vista.destruir();
    palco.vista = new VistaLeve(palco.cena); palco.vista.mostrar(Math.round(t * PASSOS), true);
    const lugar = tomadaDoLugar(palco); if (lugar) palco.vista.mostrarFinal(lugar);
  }
  palco.el.dataset.qualidade = 'leve';
  palco.el.dispatchEvent(new Event('qualidade'));
  palco.el.dispatchEvent(new CustomEvent('vista-trocada'));
}

let ativacao = null; // uma ativação de cada vez
function ativarAlta(opcoes) { ativacao ??= ativarAltaUmaVez(opcoes).finally(() => { ativacao = null; }); return ativacao; }
async function ativarAltaUmaVez({ silencioso = false } = {}) {
  const p = obterPalco();
  qualidade.gravar('alta');
  p.el.dataset.qualidade = 'alta';
  p.el.dispatchEvent(new Event('qualidade'));
  const aviso = h('div', { class: 'q-carregando', role: 'status', 'data-teste': 'carregando-alta' }, h('span', { class: 'giro-carga' }), 'Carregando o 3D em alta…');
  p.el.append(aviso);
  try {
    const { criarVisor } = await import('../cena/alta/visor3d.min.js');
    const anterior = p.vista;
    const visor = await criarVisor(p.cena, { tema: tema(), formato: formatoTela(), angulo: anterior.angulo, setor: p.setor, estado: p.estado,
      progresso: (f) => { aviso.lastChild.textContent = `Carregando o 3D em alta… ${Math.round(f * 100)}%`; } });
    if (qualidade.ler() !== 'alta') { visor.destruir(); aviso.remove(); return; } // trocou de ideia durante o download
    anterior.destruir?.();
    p.vista = visor;
    const lugar = tomadaDoLugar(p); if (lugar) visor.tocarTomada?.(lugar, { setor: p.setor, direto: true });
    p.el.dispatchEvent(new CustomEvent('vista-trocada'));
    aviso.remove();
  } catch (erro) {
    console.warn('3D em alta indisponível:', erro);
    aviso.remove();
    qualidade.gravar('leve'); p.el.dataset.qualidade = 'leve'; p.el.dispatchEvent(new Event('qualidade'));
    if (!(p.vista instanceof VistaLeve)) { p.vista = new VistaLeve(p.cena); }
    p.vista.mostrar?.(p.vista.i ?? 0, true);
    if (silencioso) return;
    const falha = h('div', { class: 'q-confirmar', role: 'alert', 'data-teste': 'falha-alta' },
      h('p', {}, 'O 3D em alta não carregou neste aparelho. Você continua no modo leve, no mesmo lugar.'),
      h('div', { class: 'acoes' },
        h('button', { class: 'btn primario', type: 'button', onclick: () => falha.remove() }, 'Continuar no leve'),
        p.setor ? h('a', { class: 'btn', href: `#/s/${p.setor}`, onclick: () => falha.remove() }, `Ir direto a ${CURTOS[p.setor]}`) : null));
    p.el.append(falha);
  }
}

// ---------------------------------------------------------------------------------------------------------------
/**
 * Monta o palco na Central: vista aérea em repouso, giro, Explorar, qualidade. `aoExplorar` recebe a promessa da
 * tomada; ao fim, a Central entra no "ambiente de operações" (setores em destaque sobre a cena).
 */
export function palcoCentral({ aoFimExplorar } = {}) {
  const p = obterPalco();
  const area = h('div', { class: 'palco-toque', 'data-teste': 'area-giro' });
  const explorar = h('button', { class: 'btn-explorar', type: 'button', 'data-teste': 'explorar', onclick: async () => {
    const sinal = novaTrajetoria();
    p.el.classList.add('explorando');
    anunciar('Explorar: a câmera desce entre os quatro blocos.');
    await p.vista.girarPara(0, { duracao: 300 });
    if (sinal.aborted) return;
    const r = p.vista.tocarTomada ? await p.vista.tocarTomada('explorar', { cancelar: sinal }) : await p.vista.tocar('explorar', { cancelar: sinal });
    p.el.classList.remove('explorando');
    if (r === 'cancelado' || sinal.aborted) return;
    p.estado = 'operacoes'; p.el.classList.add('operacoes');
    anunciar('Você está entre os blocos. Escolha um setor.');
    aoFimExplorar?.();
    // pousou entre os blocos: o título da Central (e as duas linhas de apoio) fica sobre a cena → foco de leitura
    focarLeitura(lugar.querySelector('.central-titulo'), { sinal, lugar: 'central', tomada: 'explorar' });
  } }, icone('avancar', { tamanho: 18 }), 'Explorar');
  const sair = h('button', { class: 'btn-aerea', type: 'button', 'data-teste': 'voltar-aerea', onclick: () => irCentral() }, 'Vista aérea');
  const ui = h('div', { class: 'palco-ui' }, controlesGiro(area), h('div', { class: 'palco-acoes' }, explorar, sair, seletorQualidade()));
  const lugar = h('div', { class: 'palco-lugar', 'data-palco': '' });
  lugar.aoMontar = () => {
    const foraDaAerea = p.estado !== 'central';
    novaTrajetoria();
    limparPalco(p);
    exploracao.limpar();
    p.el.append(area, ui);
    p.el.classList.remove('operacoes', 'explorando'); delete p.el.dataset.setor;
    p.estado = 'central'; p.setor = null; p.anterior = null;
    p.vista.repouso?.();
    if (foraDaAerea) p.vista.irParaInicio ? p.vista.irParaInicio() : p.vista.girarPara(0, { duracao: 0 });
  };
  return lugar;
}

/**
 * Portaria e zeladoria: a mesma identidade de entrada (o condomínio em 360°, com giro), sem setores nem Explorar —
 * só as ações e os dados permitidos ao perfil ficam abaixo da cena.
 */
export function palcoEquipe() {
  const p = obterPalco();
  const area = h('div', { class: 'palco-toque', 'data-teste': 'area-giro' });
  const ui = h('div', { class: 'palco-ui' }, controlesGiro(area));
  const lugar = h('div', { class: 'palco-lugar', 'data-palco': '' });
  lugar.aoMontar = () => {
    novaTrajetoria();
    limparPalco(p);
    p.el.append(area, ui);
    p.el.classList.remove('operacoes', 'explorando'); delete p.el.dataset.setor;
    p.estado = 'central'; p.setor = null;
    p.vista.repouso?.();
  };
  return lugar;
}

/**
 * Coloca o palco único no lugar reservado pela tela que acabou de entrar e inicia o que ELA pediu. O que fazer ao
 * montar fica preso ao próprio lugar ([data-palco]) da tela que o criou: telas que terminam de carregar fora de ordem
 * (uma consulta mais lenta) nunca trocam a chegada uma da outra, e uma tela descartada pelo roteador não deixa nada.
 */
export function encaixarPalco(raiz) {
  const lugar = raiz?.querySelector?.('[data-palco]');
  // tela sem palco (ex.: um registro): a ficha do Jurídico e afins saem junto com a cena
  if (!lugar) { palco?.controle?.abort(); if (palco?.extra) { palco.extra.destruir?.(); palco.extra = null; } return; }
  if (!palco) return;
  lugar.prepend(palco.el);
  continuarSaida(palco); // a saída do foco de leitura, cortada pela troca de pai, continua de onde estava
  const f = lugar.aoMontar; lugar.aoMontar = null;
  f?.();
}

/** Volta à vista aérea inicial (repouso da Central). */
export function irCentral() {
  const p = obterPalco();
  novaTrajetoria();
  p.estado = 'central'; p.setor = null;
  p.el.classList.remove('operacoes', 'explorando');
  p.vista.repouso?.();
  p.vista.irParaInicio ? p.vista.irParaInicio() : p.vista.girarPara(0, { duracao: 0 });
}

// Título e dado entram na DESACELERAÇÃO da câmera, não no clique: no evento 'desacelerando' da .palco-cena (o Leve o
// dispara quando faltam DESACELERACAO s do último trecho; o 3D em alta, da animação da tomada). Se ele não vier, num teto
// de segurança — estendido enquanto a trajetória ainda corre, até um máximo —, e no pouso no mais tardar. No estúdio
// (Financeiro) e com movimento reduzido, na hora.
const TETO_ENTRADA = 2200, TETO_ENTRADA_MAX = 4000;
/**
 * Chegada a um setor a partir da Central: toca a tomada do setor (cancela a anterior), faz título e dado entrarem na
 * desaceleração e resolve quando a câmera estabiliza. Os atalhos do quadro de chegada aparecem e respondem desde o
 * clique, antes do texto ('chegando' no CSS).
 */
export async function chegarAoSetor(setor, { titulo }) {
  const p = obterPalco();
  const sinal = novaTrajetoria();
  p.setor = setor; p.estado = 'setor';
  p.el.dataset.setor = setor;
  titulo?.classList.remove('entrou', 'entrando'); void titulo?.offsetWidth; titulo?.classList.add('chegando');
  let pousou = false, tEntrada = 0;
  const t0 = performance.now();
  const aoDesacelerar = () => entrar();
  const parar = () => { clearTimeout(tEntrada); p.cena.removeEventListener('desacelerando', aoDesacelerar); };
  const entrar = () => { parar(); if (!sinal.aborted) titulo?.classList.add('entrando'); };
  const conferir = () => { if (pousou || performance.now() - t0 >= TETO_ENTRADA_MAX) entrar(); else tEntrada = setTimeout(conferir, 200); };
  sinal.addEventListener('abort', parar, { once: true });
  if (setor === 'financeiro' || movimentoReduzido()) entrar();
  else { p.cena.addEventListener('desacelerando', aoDesacelerar); tEntrada = setTimeout(conferir, TETO_ENTRADA); }
  let nome = p.anterior === 'manutencoes' && setor === 'obras' ? 'manutencoes-obras' : `chegada-${setor}`;
  const a = ativosAtuais();
  if (!p.vista.tocarTomada && a && !a.tomadas?.[nome]?.video && nome === 'manutencoes-obras') nome = 'chegada-obras'; // sem o vídeo da passagem
  p.anterior = setor;
  // 3D em alta: a chegada parte da pose atual (visor3d). Leve: salas pelo arco pré-renderizado do ângulo atual + trecho
  // comum; Jurídico e Obras giram até o ângulo de partida das tomadas; Financeiro (estúdio) e a passagem
  // Manutenções → Obras (começa na sala) tocam direto.
  const tomada = p.vista.tocarTomada ? p.vista.tocarTomada(nome, { cancelar: sinal, setor })
    : SALAS_SETOR.has(setor) && nome === `chegada-${setor}` ? p.vista.chegarSala(setor, { cancelar: sinal })
      : DA_ORBITA.has(nome) ? p.vista.chegarDaOrbita(nome, { cancelar: sinal })
        : p.vista.tocar(nome, { cancelar: sinal });
  // O foco de leitura vem só do pouso real — mesmo que chegue depois do teto abaixo — e nunca de uma conclusão
  // interrompida (sinal abortado: outro setor, Explorar, Central) nem de um vídeo substituído ou que não terminou.
  tomada.then((r) => {
    pousou = true; entrar(); // no pouso, no mais tardar
    if (POUSO.has(r) && !sinal.aborted) { titulo?.classList.add('entrou'); focarLeitura(titulo, { sinal, lugar: setor, tomada: nome }); }
  }, () => { pousou = true; entrar(); });
  // teto: mesmo se a tomada não terminar (troca de qualidade, vídeo travado), título e lista aparecem
  const r = await Promise.race([tomada, new Promise((ok) => setTimeout(() => ok('tempo'), 15000))]);
  if (sinal.aborted) return 'cancelado';
  entrar(); titulo?.classList.add('entrou');
  return r === 'cancelado' ? 'interrompido' : r;
}

// ---------------------------------------------------------------------------------------------------------------
// CHEGADA A UM SETOR: o palco sobe ao cabeçalho do setor. Título e dado principal entram na desaceleração da câmera
// (chegarAoSetor); a lista operacional entra quando a câmera estabiliza (ou em 2,5 s, se um ativo visual atrasar: os
// controles não esperam a cena). Na área de exploração (só nela) o gesto lateral, as setas e os botões ‹ › trazem o
// setor vizinho; a ordem dos cinco fica à vista. `acoes` (atalhos para as seções do setor) ficam junto do título, na
// zona limpa do quadro, nítidas e tocáveis desde o clique. `navegacao: false` (equipe, que só tem Manutenções): sem a
// ordem dos cinco, sem troca de setor e sem a escolha de qualidade.
const CONTROLES_SEM_CENA = 2500;
const SALAS_SETOR = new Set(['administrativo', 'manutencoes']);
// Os botões ‹ › da troca de setor são os MESMOS elementos de uma tela para a outra (passam para a tela que entra): um
// toque cujo pressionar cai na tela que sai e o soltar na que entra (a troca acontece no meio do toque) continua sendo
// um clique. Com dois botões diferentes, o navegador não dispara o clique e o toque se perdia (toques rápidos seguidos).
const botoesSetor = {};
function botaoSetor(qual, rotulo, acao, simbolo) {
  const b = (botoesSetor[qual] ??= h('button', { class: 'giro-btn', type: 'button', 'data-teste': `setor-${qual}` }, icone(simbolo, { tamanho: 20 })));
  b.setAttribute('aria-label', rotulo); b.onclick = acao;
  return b;
}
const DA_ORBITA = new Set(['chegada-juridico', 'chegada-obras']);
export function heroiSetor(setor, { conteudo, dado, acoes, navegacao = true } = {}) {
  const p = obterPalco();
  const i = ORDEM.indexOf(setor);
  const vizinho = (d) => ORDEM[(i + d + ORDEM.length) % ORDEM.length];
  // Passo a partir do destino mais recente (não do setor desta tela): toques seguidos antes da troca somam.
  const ir = (d) => {
    if (!navegacao) return;
    const k = ORDEM.indexOf(/^#\/s\/([a-z]+)/.exec(location.hash)?.[1]);
    location.hash = `#/s/${ORDEM[((k >= 0 ? k : i) + d + ORDEM.length) % ORDEM.length]}`;
  };
  const titulo = h('div', { class: 'chegada', 'data-teste': 'chegada-setor' },
    navegacao ? h('span', { class: 'chegada-ordem' }, `${i + 1} de 5`) : null,
    h('h1', { class: 'chegada-nome' }, NOMES[setor]),
    h('div', { class: 'chegada-dado', 'data-teste': 'dado-setor' }, dado ?? ''),
    acoes?.length ? h('nav', { class: 'chegada-acoes', 'aria-label': `Atalhos de ${CURTOS[setor]}`, 'data-teste': 'acoes-chegada' },
      acoes.map((a) => h('a', { class: 'chegada-acao', href: a.href, 'data-teste': a.teste }, a.rotulo))) : null);
  const area = h('div', navegacao
    ? { class: 'palco-toque exploracao', 'data-teste': 'area-exploracao', tabindex: '0', role: 'group',
        'aria-roledescription': 'área de exploração', 'aria-label': `${NOMES[setor]}, setor ${i + 1} de 5. Setas esquerda e direita trocam de setor.` }
    : { class: 'palco-toque exploracao', 'data-teste': 'area-exploracao', role: 'img', 'aria-label': NOMES[setor] });
  area.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { ir(-1); e.preventDefault(); } else if (e.key === 'ArrowRight') { ir(1); e.preventDefault(); }
  });
  // Gesto lateral (dedo ou mouse) restrito à área de exploração.
  let ini = null;
  let toques = 0;
  area.addEventListener('pointerdown', (e) => { toques++; if (!navegacao || !e.isPrimary || toques > 1) { ini = null; p.cena.style.removeProperty('--arrasto'); return; } ini = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
  const menos = () => { toques = Math.max(0, toques - 1); };
  area.addEventListener('pointerup', menos); area.addEventListener('pointercancel', menos);
  area.addEventListener('pointermove', (e) => {
    if (!ini || e.pointerId !== ini.id) return;
    const dx = e.clientX - ini.x;
    if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(e.clientY - ini.y)) { area.setPointerCapture?.(e.pointerId); p.cena.style.setProperty('--arrasto', `${Math.max(-1, Math.min(1, dx / area.clientWidth))}`); }
  });
  const soltar = (e) => {
    if (!ini || e.pointerId !== ini.id) return;
    const dx = e.clientX - ini.x; ini = null; p.cena.style.removeProperty('--arrasto');
    if (Math.abs(dx) > Math.min(90, area.clientWidth * 0.18)) ir(dx < 0 ? 1 : -1);
  };
  area.addEventListener('pointerup', soltar); area.addEventListener('pointercancel', () => { ini = null; p.cena.style.removeProperty('--arrasto'); });
  const nav = navegacao ? h('nav', { class: 'setores-nav', 'aria-label': 'Setores, em ordem' },
    botaoSetor('anterior', `Setor anterior: ${NOMES[vizinho(-1)]}`, () => ir(-1), 'seta-esquerda'),
    h('ol', {}, ORDEM.map((s, k) => h('li', {}, h('a', { href: `#/s/${s}`, 'aria-current': s === setor ? 'page' : null, 'data-setor': s, 'data-teste': `nav-${s}` },
      h('span', { class: 'ponto', 'aria-hidden': 'true' }), h('span', { class: 'nome' }, `${k + 1}. ${CURTOS[s]}`))))),
    botaoSetor('proximo', `Próximo setor: ${NOMES[vizinho(1)]}`, () => ir(1), 'avancar')) : null;
  const ui = navegacao ? h('div', { class: 'palco-ui' }, h('div', { class: 'palco-acoes' }, seletorQualidade())) : null;
  const lugar = h('div', { class: 'palco-lugar', 'data-palco': '' }, titulo);
  const heroi = h('div', { class: `heroi-setor${navegacao ? '' : ' sem-navegacao'}`, 'data-setor': setor }, lugar, nav);
  // Tudo o que depende de qual tela de fato entrou acontece ao montar (e só para esta tela): uma tela de outro setor
  // que terminou de carregar depois e foi descartada não grava a exploração nem a chegada dela.
  if (conteudo) conteudo.classList.add('aguardando');
  lugar.aoMontar = async () => {
    // Já estava neste setor (volta de um registro, outra seção): sem nova chegada, mesmo enquadramento.
    const mesmo = p.setor === setor && p.estado === 'setor';
    if (mesmo) conteudo?.classList.replace('aguardando', 'pronto');
    exploracao.gravar({ setor, qualidade: qualidade.ler() });
    limparPalco(p);
    p.el.append(area);
    if (ui) p.el.append(ui);
    // faixa dos setores estreita (celular): o setor atual à vista, no meio da faixa
    const ol = nav?.querySelector('ol'), atual = ol?.querySelector('[aria-current]');
    if (atual && ol.scrollWidth > ol.clientWidth) {
      const a = atual.getBoundingClientRect(), o = ol.getBoundingClientRect();
      ol.scrollLeft += a.left + a.width / 2 - (o.left + o.width / 2);
    }
    p.el.classList.remove('operacoes', 'explorando');
    p.el.dataset.setor = setor;
    if (mesmo) {
      // a câmera já está pousada aqui: o estado legível vem junto com o quadro de repouso
      const sinal = novaTrajetoria();
      titulo.classList.add('entrou'); p.vista.mostrarFinal?.(`chegada-${setor}`);
      focarLeitura(titulo, { sinal, lugar: setor, tomada: `chegada-${setor}` });
    } else {
      const chegada = chegarAoSetor(setor, { titulo });
      const sinal = p.controle.signal;
      // ativo visual atrasado (vídeo, cena 3D): a lista e as ações não esperam o teto da tomada
      const cedo = setTimeout(() => { if (!sinal.aborted) conteudo?.classList.replace('aguardando', 'pronto'); }, CONTROLES_SEM_CENA);
      const r = await chegada;
      clearTimeout(cedo);
      if (r === 'cancelado') return;
    }
    conteudo?.classList.replace('aguardando', 'pronto');
    if (!mesmo) anunciar(`${NOMES[setor]}. ${titulo.querySelector('.chegada-dado')?.textContent ?? ''}`);
    if (setor === 'juridico' && document.contains(p.el)) {
      // Jurídico: seleção de unidades e busca por bloco/apartamento sobre a mesma cena (só depois da chegada)
      const { montarJuridico } = await import('./juridico360.js');
      if (p.setor !== 'juridico' || p.extra) return;
      // pousou(sinal, tomada): depois de um passeio interno (bloco, face, "Todos os blocos") que terminou com o título
      // ainda sobre a cena, acende o foco de leitura de novo (mesmas regras de um pouso: sinal em curso, sem unidade)
      const pousou = (sinal, tomada = `chegada-${setor}`) => focarLeitura(titulo, { sinal, lugar: setor, tomada });
      p.extra = montarJuridico(p, { manifesto: lerManifesto, formato: formatoTela, tema, novaTrajetoria, anunciar, pousou });
    }
  };
  return heroi;
}

/** Barra dos registros: voltar à exploração (setor e enquadramento) ou ir à vista aérea da Central. */
export function retornoExploracao(setor) {
  const v = exploracao.ler();
  const alvo = v?.setor ?? setor;
  return h('nav', { class: 'retorno-exploracao', 'aria-label': 'Voltar', 'data-teste': 'retorno-exploracao' },
    h('a', { class: 'btn', href: `#/s/${alvo}`, 'data-teste': 'voltar-exploracao' }, icone('seta-esquerda', { tamanho: 18 }), 'Voltar à exploração'),
    h('a', { class: 'btn', href: '#/', 'data-teste': 'ir-central', onclick: () => irCentral() }, 'Ir à Central'));
}
