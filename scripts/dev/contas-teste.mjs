// Cria (ou recria) as contas fictícias de teste no Supabase LOCAL.
import { createClient } from '@supabase/supabase-js';
import { ambiente, CONTAS_TESTE } from './ambiente.mjs';

export async function criarContasTeste() {
  const { url, service } = ambiente();
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: lista } = await admin.auth.admin.listUsers({ perPage: 200 });
  const ids = {};
  for (const [chave, c] of Object.entries(CONTAS_TESTE)) {
    // Procura pelo e-mail ou pelo usuário (a conta pode ter sido criada com outro e-mail antes).
    const { data: perfil } = await admin.from('m360_perfis').select('user_id').eq('login', c.login).maybeSingle();
    let u = lista.users.find((x) => x.email === c.email) ?? lista.users.find((x) => x.id === perfil?.user_id);
    if (u && u.email !== c.email) {
      const r = await admin.auth.admin.updateUserById(u.id, { email: c.email, email_confirm: true });
      if (r.error) throw r.error;
    }
    if (!u) {
      const r = await admin.auth.admin.createUser({ email: c.email, password: c.senha, email_confirm: true });
      if (r.error) throw r.error;
      u = r.data.user;
    } else {
      const r = await admin.auth.admin.updateUserById(u.id, { password: c.senha });
      if (r.error) throw r.error;
    }
    const p = await admin.from('m360_perfis').upsert({ user_id: u.id, papel: c.papel, nome: c.nome, login: c.login,
                                                       ativo: true, deve_trocar_senha: false }, { onConflict: 'user_id' });
    if (p.error) throw p.error;
    ids[chave] = u.id;
  }
  return ids;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ids = await criarContasTeste();
  console.log('Contas de teste prontas:', Object.keys(ids).join(', '));
}
