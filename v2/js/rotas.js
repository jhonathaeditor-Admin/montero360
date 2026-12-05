// Rotas por hash: #/caminho/partes?param=valor
const rotas = [];
let aoTrocar = null;

export function rota(padrao, tela, { papeis } = {}) {
  const nomes = [];
  const re = new RegExp('^' + padrao.replace(/:([a-z_]+)/g, (_, n) => { nomes.push(n); return '([^/]+)'; }) + '$');
  rotas.push({ re, nomes, tela, papeis });
}

export function atual() {
  const bruto = location.hash.replace(/^#/, '') || '/';
  const [caminho, busca = ''] = bruto.split('?');
  return { caminho: caminho || '/', params: Object.fromEntries(new URLSearchParams(busca)) };
}

export function resolver(caminho) {
  for (const r of rotas) {
    const m = caminho.match(r.re);
    if (m) return { ...r, args: Object.fromEntries(r.nomes.map((n, i) => [n, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

export function ir(caminho, params) {
  const busca = params ? '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString() : '';
  const destino = '#' + caminho + (busca === '?' ? '' : busca);
  if (location.hash === destino) aoTrocar?.();
  else location.hash = destino;
}

// Atualiza só os parâmetros (filtros, abas) sem empilhar histórico.
export function trocarParams(params) {
  const { caminho } = atual();
  const busca = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
  history.replaceState(null, '', '#' + caminho + (busca ? '?' + busca : ''));
}

export function iniciar(funcao) {
  aoTrocar = funcao;
  addEventListener('hashchange', funcao);
  // Link para a tela em que já se está (ex.: "Ver documento" logo depois de salvar) não dispara
  // hashchange: redesenha mesmo assim, para mostrar o estado atualizado.
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href^="#"]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.getAttribute('href') === location.hash) { e.preventDefault(); funcao(); }
  });
}
