// Edge Functions admin-contas e melhorar-texto (API da IA SIMULADA; contas fictícias locais).
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { ambiente } from '../../scripts/dev/ambiente.mjs';
import { entrar, limpar, ok, sql } from '../apoio.mjs';
import { chamarFuncao, iaSimulada, iniciarIaSimulada, pararIaSimulada, servirFuncoes } from '../apoio-funcoes.mjs';

const LOGINS_CRIADOS = ['nova.portaria', 'outra.zeladora'];
const { url, anon, service } = ambiente();
const admin = createClient(url, service, { auth: { persistSession: false } });

async function removerContasCriadas() {
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const u of data.users) {
    if (LOGINS_CRIADOS.some((l) => u.email === `${l}@contas.montero360.invalid`)) await admin.auth.admin.deleteUser(u.id);
  }
}

async function entrarCom(email, senha) {
  const c = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const r = await c.auth.signInWithPassword({ email, password: senha });
  return { c, erro: r.error };
}

let sindico;
before(async () => { await iniciarIaSimulada(); await servirFuncoes({ comChave: true }); });
after(async () => { await removerContasCriadas(); await pararIaSimulada(); });
beforeEach(async () => {
  await removerContasCriadas();
  await limpar();
  sindico = await entrar('sindico');
  iaSimulada.pedidos.length = 0;
  iaSimulada.proximas.length = 0;
});

test('criar conta: senha temporária só no primeiro acesso; sem trocar, nada é liberado', async () => {
  const r = await chamarFuncao(sindico, 'admin-contas', { acao: 'criar', nome: 'Portaria Nova (teste)', login: 'nova.portaria', papel: 'portaria' });
  assert.equal(r.status, 200, r.texto);
  assert.match(r.json.senha_temporaria, /^[A-Za-z0-9]{4}(-[A-Za-z0-9]{4}){3}$/);
  const email = 'nova.portaria@contas.montero360.invalid';

  const { c, erro } = await entrarCom(email, r.json.senha_temporaria);
  assert.ifError(erro);
  const perfil = ok(await c.rpc('m360_meu_perfil'))[0];
  assert.equal(perfil.deve_trocar_senha, true);
  // Antes de trocar a senha temporária, o banco não libera nada
  const tentativa = await c.from('m360_chamados').insert({ descricao: 'Lâmpada queimada (teste)', area: 'Hall' });
  assert.ok(tentativa.error, 'não cria chamado com senha temporária');

  // Troca a própria senha: o acesso é liberado
  const troca = await c.auth.updateUser({ password: 'Senha-Escolhida-2026!' });
  assert.ifError(troca.error);
  assert.equal(ok(await c.rpc('m360_meu_perfil'))[0].deve_trocar_senha, false);
  ok(await c.from('m360_chamados').insert({ descricao: 'Lâmpada queimada (teste)', area: 'Hall' }), 'chamado após troca');

  // Login repetido é recusado
  const dup = await chamarFuncao(sindico, 'admin-contas', { acao: 'criar', nome: 'Outra', login: 'nova.portaria', papel: 'portaria' });
  assert.equal(dup.status, 409);
});

test('redefinir senha invalida a anterior e volta a exigir troca; desativar bloqueia o acesso', async () => {
  const criada = (await chamarFuncao(sindico, 'admin-contas', { acao: 'criar', nome: 'Zeladora Nova (teste)', login: 'outra.zeladora', papel: 'zeladora' })).json;
  const email = 'outra.zeladora@contas.montero360.invalid';
  const { c } = await entrarCom(email, criada.senha_temporaria);
  await c.auth.updateUser({ password: 'Senha-Da-Zeladora-2026!' });

  const r = await chamarFuncao(sindico, 'admin-contas', { acao: 'redefinir_senha', user_id: criada.user_id });
  assert.equal(r.status, 200, r.texto);
  assert.ok((await entrarCom(email, 'Senha-Da-Zeladora-2026!')).erro, 'senha anterior deixou de valer');
  const nova = await entrarCom(email, r.json.senha_temporaria);
  assert.ifError(nova.erro);
  assert.equal(ok(await nova.c.rpc('m360_meu_perfil'))[0].deve_trocar_senha, true);
  await nova.c.auth.updateUser({ password: 'Outra-Senha-Zeladora-2026!' });
  assert.equal(ok(await nova.c.from('m360_planos_preventivos').select('id')).length, 0, 'acesso liberado (lista vazia, sem erro)');

  const des = await chamarFuncao(sindico, 'admin-contas', { acao: 'alterar', user_id: criada.user_id, ativo: false });
  assert.equal(des.status, 200, des.texto);
  const bloqueada = await nova.c.from('m360_chamados').insert({ descricao: 'Teste', area: 'Hall' });
  assert.ok(bloqueada.error, 'conta desativada não grava');

  const lista = (await chamarFuncao(sindico, 'admin-contas', { acao: 'listar' })).json.contas;
  const linha = lista.find((x) => x.login === 'outra.zeladora');
  assert.equal(linha.ativo, false);
  assert.equal(linha.email, email);
  assert.equal(/"senha(_temporaria)?"/.test(JSON.stringify(lista)), false, 'a lista não traz senhas');
});

test('protege o último síndico e a própria senha; só o síndico administra contas', async () => {
  const eu = sindico.uid;
  const r = await chamarFuncao(sindico, 'admin-contas', { acao: 'alterar', user_id: eu, papel: 'portaria' });
  assert.equal(r.status, 409);
  assert.equal(sql(`select papel from public.m360_perfis where user_id='${eu}'`), 'sindico');
  const propria = await chamarFuncao(sindico, 'admin-contas', { acao: 'redefinir_senha', user_id: eu });
  assert.equal(propria.status, 400);
  for (const quem of ['zeladora', 'portaria']) {
    const c = await entrar(quem);
    assert.equal((await chamarFuncao(c, 'admin-contas', { acao: 'listar' })).status, 403);
  }
});

test('melhorar-texto: síndico expande ideia (salva na ideia); equipe revisa descrição sem gravar', async () => {
  const ideia = ok(await sindico.from('m360_ideias').insert({ texto: 'Lembrete automático de vencimento de contratos', categoria: 'automacoes' }).select().single());
  iaSimulada.proximas.push({ texto: 'Sugestão fictícia.\n1. Passo um.\n2. Passo dois.\n3. Passo três.' });
  const r = await chamarFuncao(sindico, 'melhorar-texto', { modo: 'expandir_ideia', ideia_id: ideia.id });
  assert.equal(r.status, 200, r.texto);
  const salva = ok(await sindico.from('m360_ideias').select('expansao_ia').eq('id', ideia.id).single());
  assert.match(salva.expansao_ia, /Passo dois/);
  const pedido = iaSimulada.pedidos[0].corpo;
  assert.equal(pedido.model, 'claude-opus-5-5');
  assert.equal(pedido.output_config.effort, 'low');
  assert.match(pedido.messages[0].content[0].text, /Lembrete automático/);

  const portaria = await entrar('portaria');
  assert.equal((await chamarFuncao(portaria, 'melhorar-texto', { modo: 'expandir_ideia', ideia_id: ideia.id })).status, 403);
  iaSimulada.proximas.push({ texto: 'Lâmpada do hall do bloco 2 queimada.' });
  const rev = await chamarFuncao(portaria, 'melhorar-texto', { modo: 'revisar_descricao', texto: 'lampada do hall bloco 2 queimou' });
  assert.equal(rev.status, 200, rev.texto);
  assert.equal(rev.json.texto, 'Lâmpada do hall do bloco 2 queimada.');

  iaSimulada.proximas.push({ status: 401, tipoErro: 'authentication_error' });
  const falha = await chamarFuncao(portaria, 'melhorar-texto', { modo: 'revisar_descricao', texto: 'teste' });
  assert.equal(falha.status, 502);
  assert.match(falha.json.mensagem, /chave da IA/);
});
