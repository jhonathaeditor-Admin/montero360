// Configurações (somente síndico): contas da equipe, caixa inicial, parâmetros do condomínio e tema.
import { icone } from './icones.js';
import { dados, funcao, rpc, sb } from './api.js';
import { ROTULO_PAPEL } from './estado.js';
import { moldeSetor } from './molde.js';
import { ir } from './rotas.js';
import { aviso, campo, comBotao, confirmar, dataBR, dataHoraBR, entrada, h, hojeISO, modal, selo, seletor, toast } from './ui.js';

async function admin(corpo) {
  const { status, json } = await funcao('admin-contas', corpo);
  if (status !== 200) throw new Error(json.mensagem || 'Não foi possível concluir.');
  return json;
}

function mostrarSenha(titulo, r) {
  modal((fechar) => [
    h('h2', {}, titulo),
    h('p', {}, r.mensagem),
    r.login ? h('p', {}, 'Usuário: ', h('b', { class: 'mono' }, r.login)) : null,
    h('p', {}, 'Senha temporária: ', h('b', { class: 'mono', 'data-teste': 'senha-temporaria', style: { fontSize: '18px', letterSpacing: '1px' } }, r.senha_temporaria)),
    aviso('Ela não será mostrada de novo', 'Anote e entregue pessoalmente. No primeiro acesso a pessoa escolhe a própria senha.', 'ambar'),
    h('div', { class: 'acoes fim' },
      h('button', { class: 'btn', onclick: () => navigator.clipboard?.writeText(r.senha_temporaria).then(() => toast('Copiada.')).catch(() => toast('Não foi possível copiar.', 'erro')) }, 'Copiar'),
      h('button', { class: 'btn primario', onclick: () => fechar() }, 'Já anotei')),
  ], { rotulo: titulo });
}

export async function telaConfiguracoes() {
  const tela = moldeSetor('administrativo', { titulo: 'Configurações', subtitulo: 'Contas de acesso, caixa e dados do condomínio (somente síndico)' });

  // Contas
  const blocoContas = h('div', { class: 'bloco', 'data-teste': 'contas' }, h('h3', {}, 'Contas de acesso'));
  tela.area.append(blocoContas);
  try {
    const { contas } = await admin({ acao: 'listar' });
    for (const c of contas) {
      blocoContas.append(h('div', { class: 'item', 'data-teste': 'conta' },
        h('div', { class: 'principal' },
          h('div', { class: 't' }, c.nome, ' ', selo(ROTULO_PAPEL[c.papel]), c.ativo ? null : selo('desativada', 'verm'), c.deve_trocar_senha ? selo('aguardando troca de senha', 'ambar') : null, c.sou_eu ? selo('você', 'ouro') : null),
          h('div', { class: 's' }, `${c.login ? `usuário ${c.login}` : c.email ?? '—'} · último acesso ${c.ultimo_acesso ? dataHoraBR(c.ultimo_acesso) : 'nunca'}`)),
        h('div', { class: 'lado' }, c.sou_eu ? null : h('button', { class: 'btn pequeno', onclick: () => editarConta(c) }, 'Gerenciar'))));
    }
    blocoContas.append(h('div', { class: 'acoes' }, h('button', { class: 'btn primario', 'data-teste': 'nova-conta', onclick: novaConta }, icone('mais', { tamanho: 18 }), 'Nova conta')));
  } catch (e) {
    blocoContas.append(aviso('Contas indisponíveis', `${e.message} A função de administração de contas precisa estar publicada no servidor.`, 'ambar'));
  }

  // Caixa
  const per = dados(await sb.from('m360_periodos').select('*').eq('status', 'aberto').maybeSingle());
  const fechados = (await sb.from('m360_periodos').select('id', { count: 'exact', head: true }).eq('status', 'fechado')).count ?? 0;
  const inicio = entrada({ type: 'date', value: per?.inicio ?? `${hojeISO().slice(0, 8)}01` });
  const bCaixa = h('button', { class: 'btn', onclick: () => comBotao(bCaixa, async () => { const p = await rpc('m360_abrir_primeiro_caixa', { p_inicio: inicio.value }); toast(`Caixa aberto desde ${dataBR(p.inicio)}.`, 'ok'); ir('/config'); }) }, per ? 'Ajustar início' : 'Abrir caixa');
  tela.area.append(h('div', { class: 'bloco' }, h('h3', {}, 'Caixa'),
    per ? h('p', {}, `Caixa aberto desde ${dataBR(per.inicio)}.`) : aviso('Nenhum caixa aberto', 'Informe o início do primeiro caixa.', 'ambar'),
    fechados ? h('p', { class: 'texto2' }, 'O início só pode ser ajustado antes do primeiro fechamento e antes de haver pagamentos.') : h('div', { class: 'acoes' }, campo('Início do caixa', inicio), bCaixa)));

  // Condomínio e janela de associação
  const cfg = Object.fromEntries(dados(await sb.from('m360_config').select('chave, valor')).map((x) => [x.chave, x.valor]));
  const c = cfg.condominio ?? {};
  const j = cfg.associacao_janela_dias ?? { antes_emissao: 7, depois_emissao: 120 };
  const nome = entrada({ value: c.nome ?? '' });
  const cidade = entrada({ value: c.cidade ?? '' });
  const antes = entrada({ type: 'number', min: '0', max: '60', value: String(j.antes_emissao) });
  const depois = entrada({ type: 'number', min: '1', max: '365', value: String(j.depois_emissao) });
  const bCfg = h('button', { class: 'btn', onclick: () => comBotao(bCfg, async () => {
    dados(await sb.from('m360_config').update({ valor: { ...c, nome: nome.value.trim(), cidade: cidade.value.trim() } }).eq('chave', 'condominio'));
    dados(await sb.from('m360_config').update({ valor: { antes_emissao: Number(antes.value), depois_emissao: Number(depois.value) } }).eq('chave', 'associacao_janela_dias'));
    toast('Configurações salvas.', 'ok');
  }) }, 'Salvar');
  tela.area.append(h('div', { class: 'bloco' }, h('h3', {}, 'Condomínio e regras'),
    h('div', { class: 'grade2' }, campo('Nome (aparece nos relatórios)', nome), campo('Cidade', cidade)),
    h('div', { class: 'grade2' }, campo('Pagamento pode vir até X dias antes da nota', antes), campo('…e até Y dias depois da emissão', depois)),
    h('p', { class: 'texto2' }, 'Vínculo automático só acontece com valor exato, mesmo CPF/CNPJ, datas dentro dessa janela e um único candidato.'), bCfg));
  return tela;
}

function novaConta() {
  modal((fechar) => {
    const nome = entrada({ 'data-teste': 'conta-nome' });
    const login = entrada({ autocapitalize: 'none', spellcheck: 'false', placeholder: 'ex.: portaria.noite', 'data-teste': 'conta-login' });
    const papel = seletor([['portaria', 'Portaria'], ['zeladora', 'Zeladora'], ['sindico', 'Síndico']], 'portaria', { 'data-teste': 'conta-papel' });
    const email = entrada({ type: 'email', placeholder: 'opcional — só se a pessoa já entra com e-mail' });
    const b = h('button', { class: 'btn primario', 'data-teste': 'criar-conta', onclick: () => comBotao(b, async () => {
      if (!/^[a-z0-9._-]{3,40}$/.test(login.value.trim().toLowerCase())) { toast('Usuário: 3 a 40 letras minúsculas, números, ponto, hífen ou sublinhado.', 'erro'); return; }
      const r = await admin({ acao: 'criar', nome: nome.value.trim(), login: login.value.trim().toLowerCase(), papel: papel.value, email: email.value.trim() || undefined });
      fechar();
      if (r.senha_temporaria) mostrarSenha('Conta criada', r); else toast(r.mensagem, 'ok');
      ir('/config');
    }, 'Criando…') }, 'Criar conta');
    return [h('h2', {}, 'Nova conta'), h('div', { class: 'campos' }, campo('Nome', nome), campo('Usuário (para entrar)', login), campo('Perfil', papel), campo('E-mail (opcional)', email)),
      h('div', { class: 'acoes fim' }, h('button', { class: 'btn discreto', onclick: () => fechar() }, 'Voltar'), b)];
  }, { rotulo: 'Nova conta' });
}

function editarConta(c) {
  modal((fechar) => {
    const nome = entrada({ value: c.nome });
    const papel = seletor([['portaria', 'Portaria'], ['zeladora', 'Zeladora'], ['sindico', 'Síndico']], c.papel);
    const salvar = h('button', { class: 'btn primario', onclick: () => comBotao(salvar, async () => {
      const r = await admin({ acao: 'alterar', user_id: c.user_id, nome: nome.value.trim() !== c.nome ? nome.value.trim() : undefined, papel: papel.value !== c.papel ? papel.value : undefined });
      fechar(); toast(r.mensagem, 'ok'); ir('/config');
    }) }, 'Salvar');
    const redefinir = h('button', { class: 'btn', 'data-teste': 'redefinir-senha', onclick: () => comBotao(redefinir, async () => {
      if (!(await confirmar('Redefinir a senha?', `A senha atual de ${c.nome} deixa de valer agora. Será gerada uma senha temporária.`, { sim: 'Redefinir' }))) return;
      const r = await admin({ acao: 'redefinir_senha', user_id: c.user_id });
      fechar(); mostrarSenha('Senha redefinida', r); ir('/config');
    }) }, icone('chave', { tamanho: 18 }), 'Redefinir senha');
    const ativar = h('button', { class: `btn ${c.ativo ? 'perigo' : ''}`, onclick: () => comBotao(ativar, async () => {
      if (c.ativo && !(await confirmar('Desativar a conta?', `${c.nome} perde o acesso imediatamente. O histórico é mantido.`, { sim: 'Desativar', perigo: true }))) return;
      const r = await admin({ acao: 'alterar', user_id: c.user_id, ativo: !c.ativo });
      fechar(); toast(r.mensagem, 'ok'); ir('/config');
    }) }, c.ativo ? 'Desativar conta' : 'Reativar conta');
    return [h('h2', {}, c.nome), h('div', { class: 'campos' }, campo('Nome', nome), campo('Perfil', papel)),
      h('div', { class: 'acoes' }, redefinir, ativar),
      h('div', { class: 'acoes fim' }, h('button', { class: 'btn discreto', onclick: () => fechar() }, 'Voltar'), salvar)];
  }, { rotulo: 'Gerenciar conta' });
}

