# Publicação e virada — passos que dependem de autorização

Nada deste documento foi feito. Cada etapa marcada com **🔐 Autorização** muda o ambiente publicado, ativa serviço
pago ou é irreversível, e só deve ser feita com a sua autorização específica para ela. A ordem abaixo mantém o app
antigo funcionando até a virada, e cada etapa tem como voltar.

## 0. Urgente (independe da versão nova)

1. **🔐 Revogar a chave da IA (Anthropic) que está escrita no `index.html` publicado.** Ela está visível para
   qualquer pessoa que abra o site e também no histórico do Git; apagar do arquivo não basta. Em
   console.anthropic.com → API Keys, revogue a chave usada pelo app antigo. Com isso, as funções de IA do **app antigo**
   deixam de funcionar (o restante dele continua). A versão nova guarda a chave só no servidor (Supabase Secrets).
2. **Senhas do app antigo.** A tabela `usuarios` guarda senhas em texto puro e o app antigo lê essa tabela com a chave
   pública. Confira no SQL Editor se ela está protegida:
   ```sql
   select relname, relrowsecurity from pg_class where relname in ('chamados','ocorrencias','ideias','usuarios');
   select privilege_type from information_schema.role_table_grants where table_name = 'usuarios' and grantee = 'anon';
   ```
   Se `relrowsecurity` for `false` e houver `SELECT` para `anon`, considere essas senhas expostas: quem usou a mesma senha
   em outro lugar deve trocá-la lá. Na versão nova as senhas ficam no Supabase Auth (com hash) e cada pessoa escolhe a sua.

## 1. Banco de dados

1. Backup: `supabase link --project-ref <ref>` e `supabase db dump -f backup-antes-v2.sql` (+ `--data-only`).
2. **🔐 Aplicar as 6 migrações** (`supabase db push`). Aditivas: não tocam nas tabelas do app antigo nem do Vagas Montero.
   Detalhes e reversão: [MIGRACOES.md](MIGRACOES.md).
3. **🔐 Auth:** deixar **desativado o cadastro aberto** (Authentication → Sign In / Providers → "Allow new users to sign up")
   — as contas são criadas pelo síndico. *Antes, confirme que o Vagas Montero não depende de cadastro aberto*: ele usa o
   mesmo projeto Supabase. Em URL Configuration, inclua `https://jhonathaeditor-admin.github.io/montero360/v2/`.

## 2. Funções no servidor (Edge Functions)

1. **🔐 Publicar:** `supabase functions deploy ler-documento melhorar-texto admin-contas`.
2. **🔐 Serviço pago — IA:** `supabase secrets set ANTHROPIC_API_KEY=<chave nova>` (uma chave **nova**, nunca a que
   estava no app antigo). Opcionais: `M360_MODELO_IA` (padrão `claude-opus-5-5`) e `M360_ORIGENS` (endereços autorizados
   a chamar as funções; o padrão já inclui o GitHub Pages do condomínio).
   **Sem a chave, o app funciona**: cada documento mostra "Preencher manualmente", e "Revisar texto"/"Desenvolver com IA"
   avisam que a IA não está ativa.
3. Teste rápido: enviar um comprovante fictício e conferir a leitura.

## 3. Conta do síndico

Duas formas:
- pela migração de dados (passo 5): `--email-sindico=<seu e-mail>` liga a sua conta à conta "síndico" do app antigo; ou
- no painel: Authentication → Add user (seu e-mail + senha forte) e, no SQL Editor:
  ```sql
  insert into public.m360_perfis (user_id, papel, nome, login, ativo, deve_trocar_senha)
  values ((select id from auth.users where email = '<seu e-mail>'), 'sindico', '<seu nome>', '<seu usuário>', true, false);
  ```
Depois, em **Configurações e contas**, o síndico cria as contas da portaria e da zeladora (senha temporária, troca
obrigatória no primeiro acesso).

## 4. Front-end (GitHub Pages)

1. Preencher `v2/config.js` com o endereço do projeto e a chave **publicável** (anon/publishable). Ela é feita para
   ficar no navegador; a proteção é a RLS. Se for criada uma chave publicável nova, mantenha a antiga até a virada (o app
   antigo e o Vagas usam a antiga).
2. **🔐 Publicar:** levar o branch `claude/reformulacao-montero360` para o branch publicado (pull request + merge).
   A versão nova fica em `…/montero360/v2/`; o app antigo continua em `…/montero360/` (o `index.html` não foi alterado).
3. No iPhone: abrir `…/v2/`, Compartilhar → Adicionar à Tela de Início.

> **Bloqueio atual:** o envio do branch para o GitHub foi recusado (403): o app do Claude no GitHub não tem acesso ao
> repositório. Reconecte em https://claude.ai/connect-github e instale o app no repositório `jhonathaeditor-Admin/montero360`.

## 5. Dados do app antigo

**🔐 Execução em produção:** `simular` → ler o relatório → `executar --confirmo-producao` → `conferir`.
Passo a passo e reversão: [MIGRACAO.md](MIGRACAO.md). Credenciais só por variáveis de ambiente, num terminal usado só
para isso (os scripts de teste se recusam a rodar contra um Supabase que não seja o local).

## 6. Uso em paralelo e virada

1. Período de uso em paralelo (sugestão: um ciclo de caixa). O app antigo continua gravando nas tabelas antigas;
   `executar` de novo traz só o que for novo.
2. **🔐 Virada:** trocar o `index.html` da raiz por um aviso com link para `/v2/` (o arquivo antigo pode ficar como
   `antigo.html` só para consulta, **sem** a chave da IA), rodar `executar` uma última vez e `conferir`.
3. **🔐 Depois da virada:** tirar o acesso público às tabelas antigas (reversível):
   ```sql
   revoke all on public.chamados, public.ocorrencias, public.ideias, public.usuarios from anon;
   ```
   Os dados continuam no banco para consulta e para a reversão. **Irreversível — só com autorização à parte e depois de
   backup:** apagar a coluna `usuarios.senha` ou as tabelas antigas.

## Como voltar atrás em cada etapa

| Etapa | Como desfazer |
|---|---|
| Migrações do banco | `supabase/rollback/*.down.sql` de 0600 a 0100 ([MIGRACOES.md](MIGRACOES.md)) |
| Funções | `supabase functions delete <nome>`; `supabase secrets unset ANTHROPIC_API_KEY` |
| Front-end | reverter o merge; o app antigo nunca saiu do ar |
| Dados migrados | `node scripts/migracao/migrar.mjs reverter` ([MIGRACAO.md](MIGRACAO.md)) |
| Virada | restaurar o `index.html` anterior e o `grant` das tabelas antigas para `anon` |
