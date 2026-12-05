// Montero360 v2 · início do app: sessão, perfil, troca de senha obrigatória, moldura e rotas.
import { AMBIENTE, configurado, DOMINIO_LOGIN, mensagemErro, rpc, sb } from './api.js';
import { estado, ROTULO_PAPEL } from './estado.js';
import { atual, iniciar, ir, resolver, rota } from './rotas.js';
import { aviso, carregando, entrada, h, limpar, modal, toast, toastErro } from './ui.js';
import { telaCentral, telaEquipe } from './central.js';
import { telaConferencia, telaEnviar } from './enviar.js';
import { telaChamado, telaNovoChamado } from './chamados.js';
import { telaAdministrativo } from './setores/administrativo.js';
import { telaFechamento, telaFinanceiro, telaGastosMes, telaPagamento } from './setores/financeiro.js';
import { telaJuridico, telaOcorrencia } from './setores/juridico.js';
import { telaManutencoes, telaPreventiva } from './setores/manutencoes.js';
import { telaObra, telaObras } from './setores/obras.js';
import { telaConfiguracoes } from './configuracoes.js';
import { abrirAssistente } from './voz.js';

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
let geracao = 0;

// ---------------------------------------------------------------------------------------
function aplicarTema(t) {
  document.documentElement.dataset.tema = t;
  localStorage.setItem('m360.tema', t);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'claro' ? '#F6F4EE' : '#07080d');
  const b = document.getElementById('botao-tema');
  if (b) { b.textContent = t === 'claro' ? '🌙' : '☀️'; b.setAttribute('aria-label', t === 'claro' ? 'Usar tema escuro' : 'Usar tema claro'); }
}
function alternarTema() { aplicarTema(document.documentElement.dataset.tema === 'claro' ? 'escuro' : 'claro'); }

function marca() {
  return h('a', { class: 'marca', href: '#/' }, h('span', { class: 'logo', 'aria-hidden': 'true' }, '🏢'), h('span', {}, 'Montero', h('b', {}, '360')),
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
      h('button', { class: 'btn discreto pequeno', type: 'button', onclick: alternarTema }, 'Alternar tema claro/escuro')))));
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
  modal((fechar) => [
    h('h2', {}, estado.perfil.nome),
    h('p', {}, ROTULO_PAPEL[estado.perfil.papel]),
    h('div', { class: 'campos' },
      estado.perfil.papel === 'sindico' ? h('a', { class: 'btn largo', href: '#/config', onclick: () => fechar() }, '⚙️ Configurações e contas') : null,
      h('button', { class: 'btn largo', onclick: () => { fechar(); telaTrocarSenha({ obrigatoria: false }); } }, '🔑 Trocar minha senha'),
      h('button', { class: 'btn largo', onclick: () => { alternarTema(); } }, '🌓 Alternar tema claro/escuro'),
      h('button', { class: 'btn perigo largo', onclick: () => { fechar(); sair(); } }, 'Sair')),
  ], { rotulo: 'Conta' });
}

function atalhos() {
  const p = estado.perfil.papel;
  const a = (href, ico, texto, extra = {}) => h('a', { class: `atalho ${extra.destaque ? 'destaque' : ''}`, href, 'data-teste': extra.teste }, h('span', { class: 'ico', 'aria-hidden': 'true' }, ico), h('span', {}, texto));
  if (p === 'sindico') {
    return h('nav', { class: 'atalhos', 'aria-label': 'Atalhos' },
      a('#/enviar', '📄', 'Enviar documento', { destaque: true, teste: 'atalho-enviar' }),
      a('#/chamado/novo?foto=1', '📷', 'Fotografar e abrir chamado', { teste: 'atalho-chamado' }),
      a('#/gastos', '💸', 'Gastos e comprovantes do mês', { teste: 'atalho-gastos' }));
  }
  return h('nav', { class: 'atalhos', 'aria-label': 'Atalhos' },
    a('#/chamado/novo?foto=1', '📷', 'Fotografar e abrir chamado', { destaque: true, teste: 'atalho-chamado' }),
    p === 'zeladora' ? a('#/s/manutencoes?aba=preventivas', '🗓️', 'Preventivas', { teste: 'atalho-preventivas' }) : null,
    a('#/s/manutencoes?aba=chamados', '🔧', p === 'zeladora' ? 'Meus serviços' : 'Meus chamados', { teste: 'atalho-meus' }));
}

function montarMoldura() {
  const botaoTema = h('button', { class: 'icone-btn', id: 'botao-tema', onclick: alternarTema });
  telaEl = h('main', { id: 'tela', tabindex: '-1' });
  limpar(app,
    h('header', { class: 'topo' }, marca(), h('div', { class: 'espaco' }),
      h('div', { class: 'quem' }, estado.perfil.nome, h('small', {}, ROTULO_PAPEL[estado.perfil.papel])),
      h('button', { class: 'icone-btn', 'aria-label': 'Assistente de voz', title: 'Assistente de voz', onclick: () => abrirAssistente(), 'data-teste': 'abrir-voz' }, '🎙️'),
      botaoTema,
      h('button', { class: 'icone-btn', 'aria-label': 'Conta e opções', onclick: menuConta, 'data-teste': 'menu-conta' }, '☰')),
    telaEl, atalhos());
  aplicarTema(document.documentElement.dataset.tema || 'escuro');
}

async function mostrarRota() {
  if (!estado.perfil || !telaEl) return;
  const minha = ++geracao;
  const pronta = () => { if (minha === geracao) telaEl.dataset.rota = location.hash || '#/'; };
  delete telaEl.dataset.rota;
  const { caminho, params } = atual();
  const r = resolver(caminho);
  if (!r) { ir('/'); return; }
  if (r.papeis && !r.papeis.includes(estado.perfil.papel)) {
    limpar(telaEl, aviso('Sem acesso', 'Esta área não faz parte do seu perfil.', 'ambar'), h('div', { class: 'acoes' }, h('a', { class: 'btn', href: '#/' }, 'Voltar à central')));
    pronta();
    return;
  }
  limpar(telaEl, carregando());
  try {
    const el = await r.tela({ ...r.args, params });
    if (minha !== geracao) return; // a pessoa já navegou para outra tela
    limpar(telaEl, el);
    window.scrollTo(0, 0);
    pronta();
  } catch (e) {
    if (minha !== geracao) return;
    console.error(e);
    limpar(telaEl, aviso('Não foi possível abrir esta tela', mensagemErro(e), 'verm'),
      h('div', { class: 'acoes' }, h('button', { class: 'btn', onclick: mostrarRota }, 'Tentar de novo'), h('a', { class: 'btn', href: '#/' }, 'Voltar à central')));
    pronta();
  }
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
