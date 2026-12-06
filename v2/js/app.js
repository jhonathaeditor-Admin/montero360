// Montero360 v2 · início do app: sessão, perfil, troca de senha obrigatória, moldura e rotas.
import { AMBIENTE, configurado, DOMINIO_LOGIN, mensagemErro, rpc, sb } from './api.js';
import { ehSindico, estado, ROTULO_PAPEL } from './estado.js';
import { atual, iniciar, ir, resolver, rota } from './rotas.js';
import { aviso, carregando, entrada, h, limpar, modal, toast, toastErro } from './ui.js';
import { telaCentral, telaEquipe } from './central.js';
import { encaixarPalco, exploracao, retornoExploracao } from './central360.js';
import { telaConferencia, telaEnviar } from './enviar.js';
import { telaChamado, telaNovoChamado } from './chamados.js';
import { telaAdministrativo } from './setores/administrativo.js';
import { telaFechamento, telaFinanceiro, telaGastosMes, telaPagamento } from './setores/financeiro.js';
import { telaJuridico, telaOcorrencia } from './setores/juridico.js';
import { telaManutencoes, telaPreventiva } from './setores/manutencoes.js';
import { telaObra, telaObras } from './setores/obras.js';
import { telaConfiguracoes } from './configuracoes.js';
import { abrirAssistente } from './voz.js';
import { icone, marcaSVG } from './icones.js';
import { atualizarArtes, movimentoReduzido } from './arte.js';

const S = ['sindico'];
const EQUIPE = ['sindico', 'zeladora', 'portaria'];
rota('/', (a) => (estado.perfil.papel === 'sindico' ? telaCentral(a) : telaEquipe(a)), { papeis: EQUIPE });
rota('/s/administrativo', telaAdministrativo, { papeis: S });
rota('/s/financeiro', telaFinanceiro, { papeis: S });
rota('/s/juridico', telaJuridico, { papeis: S });
rota('/s/manutencoes', telaManutencoes, { papeis: EQUIPE });
rota('/s/obras', telaObras, { papeis: S });
rota('/enviar', telaEnviar, { papeis: S });
rota('/documento/:id', telaConferencia, { papeis: S });
rota('/gastos', telaGastosMes, { papeis: S });
rota('/fechamento', telaFechamento, { papeis: S });
rota('/pagamento/:id', telaPagamento, { papeis: S });
rota('/ocorrencia/:id', telaOcorrencia, { papeis: S });
rota('/obra/:id', telaObra, { papeis: S });
rota('/chamado/novo', telaNovoChamado, { papeis: EQUIPE });
rota('/chamado/:id', telaChamado, { papeis: EQUIPE });
rota('/preventiva/:id', telaPreventiva, { papeis: ['sindico', 'zeladora'] });
rota('/config', telaConfiguracoes, { papeis: S });

const app = document.getElementById('app');
let telaEl = null;
let topoEl = null;
let voltarEl = null;
let geracao = 0;
let caminhoAnterior = null;
let observadorBarra = null;
let rolagemInicio = 0; // onde a pessoa estava na tela inicial, para voltar ao mesmo ponto (e a peça voltar ao seu cartão)

// ---------------------------------------------------------------------------------------
const COR_TEMA = { claro: '#F6F2E9', escuro: '#111217' };
function aplicarTema(t) {
  document.documentElement.dataset.tema = t;
  localStorage.setItem('m360.tema', t);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COR_TEMA[t]);
  const v = document.querySelector('#botao-tema .valor-opcao');
  if (v) v.textContent = t === 'claro' ? 'Claro' : 'Escuro';
  atualizarArtes();
}
function alternarTema() { aplicarTema(document.documentElement.dataset.tema === 'claro' ? 'escuro' : 'claro'); }

function marca() {
  return h('a', { class: 'marca', href: '#/', 'aria-label': 'Montero360, início' }, marcaSVG(24),
    h('span', { class: 'nome-marca' }, 'Montero', h('b', {}, '360')),
    AMBIENTE === 'teste' ? h('span', { class: 'selo-teste', title: 'Versão de teste: só dados fictícios' }, 'Teste') : null);
}

// ---------------------------------------------------------------------------------------
async function carregarPerfil() {
  const linhas = await rpc('m360_meu_perfil');
  estado.perfil = linhas?.[0] ?? null;
  return estado.perfil;
}

function telaSemConfiguracao() {
  limpar(app, h('div', { class: 'tela-login' }, h('div', { class: 'caixa-login' }, marca(),
    aviso('Configuração ausente', 'O endereço do servidor ainda não foi definido nesta cópia do app (arquivo config.js).', 'ambar'))));
}

function telaLogin(mensagem) {
  const usuario = entrada({ autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', name: 'usuario', required: true });
  const senha = entrada({ type: 'password', autocomplete: 'current-password', name: 'senha', required: true });
  const erro = h('div', { role: 'alert', class: 'msg-erro', style: { color: 'var(--verm)', minHeight: '22px' } }, mensagem ?? '');
  const botao = h('button', { class: 'btn primario largo', type: 'submit' }, 'Entrar');
  const form = h('form', { class: 'campos', onsubmit: async (e) => {
    e.preventDefault();
    erro.textContent = '';
    const u = usuario.value.trim().toLowerCase();
    if (!u || !senha.value) { erro.textContent = 'Informe usuário e senha.'; return; }
    const email = u.includes('@') ? u : `${u}@${DOMINIO_LOGIN}`;
    botao.disabled = true;
    try {
      const { error } = await sb.auth.signInWithPassword({ email, password: senha.value });
      if (error) { erro.textContent = /invalid|credentials/i.test(error.message) ? 'Usuário ou senha incorretos.' : mensagemErro(error); return; }
      await entrarNoApp();
    } catch (ex) { erro.textContent = mensagemErro(ex); }
    finally { botao.disabled = false; }
  } },
    h('label', { class: 'campo' }, h('span', {}, 'Usuário ou e-mail'), usuario),
    h('label', { class: 'campo' }, h('span', {}, 'Senha'), senha),
    erro, botao);
  limpar(app, h('div', { class: 'tela-login' }, h('div', { class: 'caixa-login' },
    marca(), h('p', { class: 'sub' }, 'Gestão do Condomínio Spazio Montero'), form,
    h('div', { class: 'acoes', style: { justifyContent: 'center' } },
      h('button', { class: 'btn discreto pequeno', type: 'button', onclick: alternarTema }, icone('lua'), 'Tema claro ou escuro')))));
  usuario.focus();
}

function telaTrocarSenha({ obrigatoria }) {
  const nova = entrada({ type: 'password', autocomplete: 'new-password' });
  const repetir = entrada({ type: 'password', autocomplete: 'new-password' });
  const erro = h('div', { role: 'alert', style: { color: 'var(--verm)', minHeight: '22px' } });
  const botao = h('button', { class: 'btn primario largo', type: 'submit' }, 'Salvar nova senha');
  const form = h('form', { class: 'campos', onsubmit: async (e) => {
    e.preventDefault();
    if (nova.value.length < 10) { erro.textContent = 'A senha precisa ter pelo menos 10 caracteres.'; return; }
    if (nova.value !== repetir.value) { erro.textContent = 'As senhas não conferem.'; return; }
    botao.disabled = true;
    const { error } = await sb.auth.updateUser({ password: nova.value });
    botao.disabled = false;
    if (error) { erro.textContent = /same|different/i.test(error.message) ? 'Escolha uma senha diferente da temporária.' : mensagemErro(error); return; }
    toast('Senha alterada.', 'ok');
    await entrarNoApp();
  } },
    h('label', { class: 'campo' }, h('span', {}, 'Nova senha (mínimo 10 caracteres)'), nova),
    h('label', { class: 'campo' }, h('span', {}, 'Repita a nova senha'), repetir), erro, botao,
    h('button', { class: 'btn discreto', type: 'button', onclick: sair }, 'Sair'));
  limpar(app, h('div', { class: 'tela-login' }, h('div', { class: 'caixa-login' }, marca(),
    obrigatoria ? aviso('Troque a senha temporária', 'Por segurança, escolha sua própria senha antes de continuar.', 'ambar') : null,
    h('div', { style: { height: '12px' } }), form)));
  nova.focus();
}

async function sair() {
  await sb.auth.signOut().catch(() => {});
  estado.perfil = null;
  location.hash = '';
  telaLogin();
}

// ---------------------------------------------------------------------------------------
function menuConta() {
  const opcao = (ico, texto, { classe = '', valor, ...attrs } = {}) => h(attrs.href ? 'a' : 'button', { class: `opcao ${classe}`, type: attrs.href ? null : 'button', ...attrs },
    icone(ico), h('span', {}, texto), valor ? h('span', { class: 'valor-opcao' }, valor) : null);
  modal((fechar) => [
    h('h2', {}, estado.perfil.nome),
    h('p', { class: 'quem-sou' }, ROTULO_PAPEL[estado.perfil.papel]),
    h('div', { class: 'opcoes' },
      opcao(document.documentElement.dataset.tema === 'claro' ? 'sol' : 'lua', 'Tema', {
        id: 'botao-tema', valor: document.documentElement.dataset.tema === 'claro' ? 'Claro' : 'Escuro', 'aria-label': 'Alternar tema claro ou escuro',
        onclick: (e) => { alternarTema(); const b = e.currentTarget; b.replaceChild(icone(document.documentElement.dataset.tema === 'claro' ? 'sol' : 'lua'), b.firstChild); } }),
      estado.perfil.papel === 'sindico' ? opcao('ajustes', 'Configurações e contas', { href: '#/config', onclick: () => fechar() }) : null,
      opcao('chave', 'Trocar minha senha', { onclick: () => { fechar(); telaTrocarSenha({ obrigatoria: false }); } }),
      opcao('sair', 'Sair', { classe: 'sair', onclick: () => { fechar(); sair(); } })),
  ], { rotulo: 'Conta e opções' }).caixa.classList.add('menu-conta');
}

// Atalhos de um toque. O texto visível é curto; o nome acessível começa por ele e diz a ação inteira.
function atalhos() {
  const p = estado.perfil.papel;
  const a = (href, ico, texto, nome, extra = {}) => h('a', { class: `atalho ${extra.destaque ? 'destaque' : ''}`, href, 'aria-label': nome, 'data-teste': extra.teste },
    h('span', { class: 'ico-fundo' }, icone(ico, { tamanho: 22 })), h('span', {}, texto));
  if (p === 'sindico') {
    return h('nav', { class: 'atalhos', 'aria-label': 'Atalhos' },
      a('#/enviar', 'documento', 'Documento', 'Documento: enviar documento', { destaque: true, teste: 'atalho-enviar' }),
      a('#/chamado/novo?foto=1', 'camera', 'Chamado', 'Chamado: fotografar e abrir chamado', { teste: 'atalho-chamado' }),
      a('#/gastos', 'recibo', 'Gastos do mês', 'Gastos do mês: comprovantes e pagamentos', { teste: 'atalho-gastos' }));
  }
  if (p === 'zeladora') {
    return h('nav', { class: 'atalhos', 'aria-label': 'Atalhos' },
      a('#/chamado/novo?foto=1', 'camera', 'Chamado', 'Chamado: fotografar e abrir chamado', { destaque: true, teste: 'atalho-chamado' }),
      a('#/s/manutencoes?aba=preventivas', 'calendario', 'Preventivas', 'Preventivas e checklists', { teste: 'atalho-preventivas' }),
      a('#/s/manutencoes?aba=chamados', 'lista', 'Meus serviços', 'Meus serviços: chamados atribuídos a mim', { teste: 'atalho-meus' }));
  }
  return null; // Portaria: os dois comandos dela ficam na própria tela inicial.
}

// Para onde o "voltar" do topo leva, conforme a tela e o papel.
function voltarPara(caminho) {
  const inicio = { href: '#/', texto: ehSindico() ? 'Central' : 'Início' };
  if (caminho === '/') return null;
  if (/^\/(pagamento\/|fechamento$)/.test(caminho)) return { href: '#/s/financeiro', texto: 'Financeiro' };
  if (caminho.startsWith('/ocorrencia/')) return { href: '#/s/juridico', texto: 'Jurídico' };
  if (caminho.startsWith('/obra/')) return { href: '#/s/obras', texto: 'Obras' };
  if (caminho.startsWith('/preventiva/')) return { href: '#/s/manutencoes?aba=preventivas', texto: 'Preventivas' };
  if (caminho.startsWith('/chamado/') && ehSindico()) return { href: '#/s/manutencoes?aba=chamados', texto: 'Chamados' };
  if (caminho.startsWith('/documento/')) return { href: '#/s/administrativo', texto: 'Administrativo' };
  return inicio;
}
function atualizarTopo(caminho) {
  const v = voltarPara(caminho);
  topoEl.classList.toggle('em-tela', Boolean(v));
  voltarEl.hidden = !v;
  if (!v) return;
  voltarEl.href = v.href;
  voltarEl.dataset.teste = v.href === '#/' ? 'voltar-central' : 'voltar';
  voltarEl.setAttribute('aria-label', `Voltar para ${v.texto}`);
  voltarEl.lastChild.textContent = v.texto;
}

function montarMoldura() {
  telaEl = h('main', { id: 'tela', tabindex: '-1' });
  voltarEl = h('a', { class: 'voltar-topo', href: '#/', hidden: true }, icone('seta-esquerda', { tamanho: 20 }), h('span', {}, ''));
  topoEl = h('header', { class: 'topo' }, marca(), voltarEl, h('div', { class: 'espaco' }),
    h('button', { class: 'icone-btn', 'aria-label': 'Assistente de voz', title: 'Assistente de voz', onclick: () => abrirAssistente(), 'data-teste': 'abrir-voz' }, icone('microfone', { tamanho: 22 })),
    h('button', { class: 'icone-btn', 'aria-label': 'Conta e opções', title: 'Conta e opções', onclick: menuConta, 'data-teste': 'menu-conta' }, icone('menu', { tamanho: 22 })));
  const barra = atalhos();
  document.body.classList.toggle('com-atalhos', Boolean(barra));
  // Ordem de leitura: topo, atalhos (navegação) e a tela. A barra é fixa; a ordem no documento não muda o desenho.
  limpar(app, topoEl, barra, telaEl);
  // O fim da página reserva a altura real da barra (que cresce com o texto ampliado e a área segura do iPhone).
  observadorBarra?.disconnect();
  observadorBarra = barra ? new ResizeObserver(() => document.body.style.setProperty('--altura-atalhos', `${Math.ceil(barra.getBoundingClientRect().height)}px`)) : null;
  observadorBarra?.observe(barra);
  aplicarTema(document.documentElement.dataset.tema || 'claro');
}

// A peça do cartão viaja até o cabeçalho do setor (e volta) quando o navegador sabe fazer a transição.
// Central ↔ setores: a coreografia do palco 360° (câmera, título, dado e lista) substitui a transição de tela antiga.
const comPeca = () => false;

async function mostrarRota() {
  if (!estado.perfil || !telaEl) return;
  const minha = ++geracao;
  const pronta = () => { if (minha === geracao) telaEl.dataset.rota = location.hash || '#/'; };
  delete telaEl.dataset.rota;
  const { caminho, params } = atual();
  if (caminhoAnterior === '/' && caminho !== '/') rolagemInicio = window.scrollY;
  const r = resolver(caminho);
  if (!r) { ir('/'); return; }
  atualizarTopo(caminho);
  if (r.papeis && !r.papeis.includes(estado.perfil.papel)) {
    limpar(telaEl, aviso('Sem acesso', 'Esta área não faz parte do seu perfil.', 'ambar'), h('div', { class: 'acoes' }, h('a', { class: 'btn', href: '#/' }, 'Voltar ao início')));
    caminhoAnterior = caminho;
    pronta();
    return;
  }
  // A tela anterior continua à vista (esmaecida, com uma barra fina) enquanto a próxima carrega.
  const temAnterior = telaEl.childElementCount > 0 && !telaEl.querySelector(':scope > .carregando');
  let barra = null;
  const aviso150 = setTimeout(() => { if (minha === geracao) { barra = h('div', { class: 'barra-carga', role: 'progressbar', 'aria-label': 'Carregando' }); document.body.append(barra); } }, 150);
  if (temAnterior) telaEl.setAttribute('aria-busy', 'true'); else limpar(telaEl, carregando());
  const fim = () => { clearTimeout(aviso150); barra?.remove(); telaEl.removeAttribute('aria-busy'); };
  try {
    const el = await r.tela({ ...r.args, params });
    if (minha !== geracao) return; // a pessoa já navegou para outra tela
    fim();
    const trocar = () => { comRetorno(caminho, el); limpar(telaEl, el); encaixarPalco(el); window.scrollTo(0, caminho === '/' && caminhoAnterior && caminhoAnterior !== '/' ? rolagemInicio : 0); pronta(); };
    if (temAnterior && document.startViewTransition && !movimentoReduzido() && comPeca(caminhoAnterior, caminho)) {
      // a transição pode ser abortada (ex.: a tela girou no meio): as promessas dela não podem virar erro solto
      const vt = document.startViewTransition(trocar);
      vt.ready.catch(() => {}); vt.finished.catch(() => {});
      await vt.updateCallbackDone.catch(() => {});
    } else trocar();
    caminhoAnterior = caminho;
  } catch (e) {
    if (minha !== geracao) return;
    encaixarPalco(null); // tela de erro: sem cena, sem ficha por cima
    fim();
    console.error(e);
    limpar(telaEl, aviso('Não foi possível abrir esta tela', mensagemErro(e), 'verm'),
      h('div', { class: 'acoes' }, h('button', { class: 'btn', onclick: mostrarRota }, 'Tentar de novo'), h('a', { class: 'btn', href: '#/' }, 'Voltar ao início')));
    caminhoAnterior = caminho;
    pronta();
  }
}
// Registros abertos a partir da exploração ganham os dois destinos combinados (além do voltar normal do topo).
const REGISTRO = /^\/(chamado\/(?!novo)|pagamento\/|documento\/|ocorrencia\/|obra\/|preventiva\/)/;
function comRetorno(caminho, el) {
  if (!ehSindico() || !REGISTRO.test(caminho) || !exploracao.ler() || el.querySelector?.('.retorno-exploracao')) return;
  el.prepend(retornoExploracao(exploracao.ler().setor));
}

// Telas podem pedir para recarregar (após salvar algo).
export const recarregar = () => mostrarRota();

async function entrarNoApp() {
  let perfil;
  try { perfil = await carregarPerfil(); } catch (e) { telaLogin(mensagemErro(e)); return; }
  if (!perfil) {
    await sb.auth.signOut();
    telaLogin('Esta conta não tem acesso ao Montero360. Fale com o síndico.');
    return;
  }
  if (!perfil.ativo) { await sb.auth.signOut(); telaLogin('Conta desativada. Fale com o síndico.'); return; }
  if (perfil.deve_trocar_senha) { telaTrocarSenha({ obrigatoria: true }); return; }
  montarMoldura();
  await mostrarRota();
}

async function iniciarApp() {
  if (!configurado) { telaSemConfiguracao(); return; }
  iniciar(mostrarRota);
  sb.auth.onAuthStateChange((evento) => {
    if (evento === 'SIGNED_OUT' && estado.perfil) { estado.perfil = null; telaLogin('Sua sessão terminou. Entre novamente.'); }
  });
  const { data } = await sb.auth.getSession();
  if (!data.session) { telaLogin(); return; }
  await entrarNoApp();
}

window.addEventListener('unhandledrejection', (e) => { console.error(e.reason); toastErro(e.reason); });
iniciarApp();
