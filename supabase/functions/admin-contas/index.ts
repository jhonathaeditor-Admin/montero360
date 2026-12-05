// Montero360 · Edge Function admin-contas (somente síndico)
// POST { acao: 'listar' }
// POST { acao: 'criar', nome, login, papel, email? }        → devolve a senha temporária UMA vez
// POST { acao: 'redefinir_senha', user_id }                  → nova senha temporária; troca obrigatória no próximo acesso
// POST { acao: 'alterar', user_id, nome?, papel?, ativo? }
// Senhas nunca são gravadas fora do Supabase Auth nem aparecem em logs.
import { contexto, ErroHttp, json, lerCorpo, servir } from '../_shared/http.ts';

export const DOMINIO_LOGIN = 'contas.montero360.invalid'; // login "joana" entra como joana@contas.montero360.invalid
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAPEIS = ['sindico', 'zeladora', 'portaria'];

function senhaTemporaria(): string {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const limite = 256 - (256 % alfabeto.length);
  let s = '';
  while (s.length < 16) {
    for (const b of crypto.getRandomValues(new Uint8Array(32))) {
      if (b < limite && s.length < 16) s += alfabeto[b % alfabeto.length];
    }
  }
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}`;
}

function nomeValido(v: unknown): string {
  const n = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (n.length < 2 || n.length > 80) throw new ErroHttp(400, 'nome_invalido', 'Informe o nome (2 a 80 caracteres).');
  return n;
}

// deno-lint-ignore no-explicit-any
async function usuariosAuth(admin: any): Promise<Map<string, { email: string; ultimo_acesso: string | null }>> {
  const mapa = new Map();
  for (let pagina = 1; pagina < 50; pagina++) {
    const { data, error } = await admin.auth.admin.listUsers({ page: pagina, perPage: 1000 });
    if (error) throw new ErroHttp(500, 'auth', 'Não foi possível consultar as contas.');
    for (const u of data.users) mapa.set(u.id, { email: u.email ?? '', ultimo_acesso: u.last_sign_in_at ?? null });
    if (data.users.length < 1000) break;
  }
  return mapa;
}

// deno-lint-ignore no-explicit-any
async function garantirOutroSindico(admin: any, userId: string) {
  const { count } = await admin.from('m360_perfis').select('user_id', { count: 'exact', head: true })
    .eq('papel', 'sindico').eq('ativo', true).neq('user_id', userId);
  if (!count) throw new ErroHttp(409, 'ultimo_sindico', 'É preciso manter pelo menos uma conta de síndico ativa.');
}

servir(async (req) => {
  const ctx = await contexto(req, ['sindico']);
  const corpo = await lerCorpo(req);

  switch (corpo.acao) {
    case 'listar': {
      const { data: perfis, error } = await ctx.admin.from('m360_perfis')
        .select('user_id, papel, nome, login, ativo, deve_trocar_senha, id_legado, criado_em').order('papel').order('nome');
      if (error) throw new ErroHttp(500, 'listar', 'Não foi possível listar as contas.');
      const auth = await usuariosAuth(ctx.admin);
      return json(req, 200, {
        contas: perfis.map((p: Record<string, unknown>) => ({
          ...p, email: auth.get(p.user_id as string)?.email ?? null, ultimo_acesso: auth.get(p.user_id as string)?.ultimo_acesso ?? null,
          sou_eu: p.user_id === ctx.perfil.user_id,
        })),
      });
    }

    case 'criar': {
      const nome = nomeValido(corpo.nome);
      const login = typeof corpo.login === 'string' ? corpo.login.trim().toLowerCase() : '';
      if (!/^[a-z0-9._-]{3,40}$/.test(login)) {
        throw new ErroHttp(400, 'login_invalido', 'Login: 3 a 40 caracteres, só letras minúsculas sem acento, números, ponto, hífen ou sublinhado.');
      }
      const papel = String(corpo.papel ?? '');
      if (!PAPEIS.includes(papel)) throw new ErroHttp(400, 'papel_invalido', 'Escolha o perfil: síndico, zeladora ou portaria.');
      const emailInformado = typeof corpo.email === 'string' && corpo.email.trim() ? corpo.email.trim().toLowerCase() : null;
      if (emailInformado && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInformado)) throw new ErroHttp(400, 'email_invalido', 'E-mail inválido.');
      const email = emailInformado ?? `${login}@${DOMINIO_LOGIN}`;

      const { data: loginUsado } = await ctx.admin.from('m360_perfis').select('user_id').eq('login', login).maybeSingle();
      if (loginUsado) throw new ErroHttp(409, 'login_em_uso', 'Este login já está em uso.');

      const senha = senhaTemporaria();
      const { data: criado, error } = await ctx.admin.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome } });
      let userId = criado?.user?.id as string | undefined;
      let vinculada = false;
      if (error) {
        // Conta já existente no Auth (por exemplo, usada no Vagas Montero): só vincula se o e-mail foi informado.
        if (!emailInformado) throw new ErroHttp(409, 'login_em_uso', 'Já existe uma conta com este login.');
        const auth = await usuariosAuth(ctx.admin);
        userId = [...auth.entries()].find(([, u]) => u.email.toLowerCase() === email)?.[0];
        if (!userId) throw new ErroHttp(400, 'criar', 'Não foi possível criar a conta.');
        const { data: jaTem } = await ctx.admin.from('m360_perfis').select('user_id').eq('user_id', userId).maybeSingle();
        if (jaTem) throw new ErroHttp(409, 'ja_vinculada', 'Esta conta já tem acesso ao Montero360.');
        vinculada = true;
      }
      // Conta vinculada mantém a senha que a pessoa já usa; conta nova exige trocar a temporária.
      const { error: erroPerfil } = await ctx.admin.from('m360_perfis')
        .insert({ user_id: userId, papel, nome, login, ativo: true, deve_trocar_senha: !vinculada });
      if (erroPerfil) {
        if (!vinculada && userId) await ctx.admin.auth.admin.deleteUser(userId);
        throw new ErroHttp(400, 'criar', 'Não foi possível criar o perfil da conta.');
      }
      return json(req, 200, vinculada
        ? { user_id: userId, vinculada: true, mensagem: 'Conta existente vinculada. A pessoa entra com o e-mail e a senha que já usa.' }
        : { user_id: userId, login, senha_temporaria: senha,
            mensagem: 'Conta criada. Entregue a senha temporária pessoalmente: ela vale só para o primeiro acesso, quando a pessoa escolhe a própria senha.' });
    }

    case 'redefinir_senha': {
      const userId = String(corpo.user_id ?? '');
      if (!UUID.test(userId)) throw new ErroHttp(400, 'conta_invalida', 'Conta inválida.');
      if (userId === ctx.perfil.user_id) throw new ErroHttp(400, 'propria_conta', 'Para a sua própria senha, use "Trocar minha senha".');
      const { data: perfil } = await ctx.admin.from('m360_perfis').select('user_id').eq('user_id', userId).maybeSingle();
      if (!perfil) throw new ErroHttp(404, 'nao_encontrada', 'Conta não encontrada.');
      const senha = senhaTemporaria();
      const { error } = await ctx.admin.auth.admin.updateUserById(userId, { password: senha });
      if (error) throw new ErroHttp(500, 'redefinir', 'Não foi possível redefinir a senha.');
      // O gatilho de troca de senha libera a conta; aqui ela volta a exigir a troca no próximo acesso.
      await ctx.admin.from('m360_perfis').update({ deve_trocar_senha: true }).eq('user_id', userId);
      return json(req, 200, { user_id: userId, senha_temporaria: senha,
        mensagem: 'Senha redefinida. A senha anterior deixou de valer e a pessoa troca a temporária no próximo acesso.' });
    }

    case 'alterar': {
      const userId = String(corpo.user_id ?? '');
      if (!UUID.test(userId)) throw new ErroHttp(400, 'conta_invalida', 'Conta inválida.');
      const { data: atual } = await ctx.admin.from('m360_perfis').select('*').eq('user_id', userId).maybeSingle();
      if (!atual) throw new ErroHttp(404, 'nao_encontrada', 'Conta não encontrada.');
      const mudancas: Record<string, unknown> = {};
      if (corpo.nome !== undefined) mudancas.nome = nomeValido(corpo.nome);
      if (corpo.papel !== undefined) {
        if (!PAPEIS.includes(String(corpo.papel))) throw new ErroHttp(400, 'papel_invalido', 'Perfil inválido.');
        mudancas.papel = corpo.papel;
      }
      if (corpo.ativo !== undefined) {
        if (typeof corpo.ativo !== 'boolean') throw new ErroHttp(400, 'ativo_invalido', 'Valor inválido.');
        mudancas.ativo = corpo.ativo;
      }
      if (!Object.keys(mudancas).length) throw new ErroHttp(400, 'sem_mudancas', 'Nada para alterar.');
      const deixaDeSerSindico = atual.papel === 'sindico' && atual.ativo &&
        ((mudancas.papel !== undefined && mudancas.papel !== 'sindico') || mudancas.ativo === false);
      if (deixaDeSerSindico) await garantirOutroSindico(ctx.admin, userId);
      const { error } = await ctx.admin.from('m360_perfis').update(mudancas).eq('user_id', userId);
      if (error) throw new ErroHttp(500, 'alterar', 'Não foi possível alterar a conta.');
      return json(req, 200, { user_id: userId, ...mudancas,
        mensagem: mudancas.ativo === false ? 'Conta desativada: o acesso ao Montero360 foi bloqueado.' : 'Conta atualizada.' });
    }

    default:
      throw new ErroHttp(400, 'acao_invalida', 'Ação inválida.');
  }
});
