// Arte 3D do Montero360: imagens renderizadas (scripts/arte/) em AVIF com WebP de reserva, uma por tema.
// Os caminhos guardam o modelo com {tema}; ao trocar o tema, atualizarArtes() troca só os arquivos.
// A arte é decorativa (o texto e os números ficam em HTML) e nunca atrasa a tela: largura e altura reservam o espaço.
import { h } from './ui.js';

const PASTA = 'arte/';
const temaAtual = () => (document.documentElement.dataset.tema === 'claro' ? 'claro' : 'escuro');
const caminho = (modelo) => PASTA + modelo.replaceAll('{tema}', temaAtual());
export const movimentoReduzido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const MEDIA_LARGA = '(min-width: 760px)';

function fonte(modelo, tipo, media) {
  return h('source', { type: tipo, srcset: caminho(modelo), media, 'data-modelo': modelo });
}

// Uma imagem com a variante do tema atual. `nome` sem tema nem extensão, ex.: 'peca-financeiro'.
export function arte(nome, { largura, altura, classe = '', alt = '', prioridade = false } = {}) {
  const modelo = `${nome}-{tema}`;
  return h('picture', { class: `arte ${classe}`.trim() },
    fonte(`${modelo}.avif`, 'image/avif'),
    h('img', { src: caminho(`${modelo}.webp`), 'data-modelo': `${modelo}.webp`, alt, width: largura, height: altura, decoding: 'async',
      loading: prioridade ? 'eager' : 'lazy', fetchpriority: prioridade ? 'high' : null, draggable: 'false' }));
}

// Troca os arquivos de todas as artes na tela quando o tema muda (sem recriar a tela).
export function atualizarArtes(raiz = document) {
  raiz.querySelectorAll('[data-modelo]').forEach((el) => el.setAttribute(el.tagName === 'SOURCE' ? 'srcset' : 'src', caminho(el.dataset.modelo)));
  raiz.querySelectorAll('video.maquete-abertura').forEach((v) => v.remove());
}

// Maquete da Central: enquadramento próprio para o iPhone (faixa baixa) e para telas largas (título de um lado).
// Na primeira abertura da sessão toca a aproximação de ~700 ms com a luz entrando e termina exatamente no quadro
// final, que já está por baixo. Com movimento reduzido, ou se o vídeo não começar logo, fica só o quadro final.
export function maquete({ abertura = false } = {}) {
  const larga = matchMedia(MEDIA_LARGA).matches;
  const quadro = (q) => `maquete-${q}-{tema}`;
  const img = h('img', { src: caminho(`${quadro('iphone')}.webp`), 'data-modelo': `${quadro('iphone')}.webp`, alt: '', width: 780, height: 400,
    decoding: 'async', fetchpriority: 'high', draggable: 'false' });
  const caixa = h('div', { class: 'maquete', 'data-teste': 'maquete' },
    h('picture', { class: 'arte maquete-final' },
      fonte(`${quadro('desktop')}.avif`, 'image/avif', MEDIA_LARGA), fonte(`${quadro('desktop')}.webp`, 'image/webp', MEDIA_LARGA),
      fonte(`${quadro('iphone')}.avif`, 'image/avif'), img));
  if (!abertura || movimentoReduzido() || typeof HTMLVideoElement === 'undefined') return caixa;

  const q = larga ? 'desktop' : 'iphone';
  const video = h('video', { class: 'maquete-abertura', muted: true, playsInline: true, autoplay: true, preload: 'auto',
    poster: caminho(`${quadro(q)}-inicio.webp`), 'aria-hidden': 'true', tabindex: '-1', disablepictureinpicture: '' });
  video.setAttribute('muted', '');       // o Safari do iPhone só toca sozinho com o atributo presente
  video.setAttribute('playsinline', '');
  const encerrar = () => {
    if (!video.isConnected) return;
    caixa.classList.add('abertura-fim');
    setTimeout(() => video.remove(), 320);
  };
  video.addEventListener('ended', encerrar);
  video.addEventListener('error', () => video.remove());
  // Sem começar em 1,2 s (rede lenta, economia de dados): fica o quadro final.
  const espera = setTimeout(() => { if (video.currentTime === 0) video.remove(); }, 1200);
  video.addEventListener('playing', () => clearTimeout(espera), { once: true });
  video.src = caminho(`${quadro(q)}.mp4`);
  caixa.append(video);
  video.play?.().catch(() => video.remove());
  return caixa;
}
