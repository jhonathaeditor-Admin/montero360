# Versão de teste no celular (projeto Supabase separado)

Para usar a versão nova no celular **antes** da publicação de verdade, sem tocar no banco do app atual nem do Vagas
Montero: um projeto Supabase **separado**, chamado `montero360-teste`, em São Paulo, no plano gratuito, só com dados
fictícios. O app mostra o selo **Teste** ao lado do nome.

## O que o síndico faz (uma vez)

1. **Token do Supabase.** No Supabase: avatar → *Account preferences* → *Access Tokens* → *Generate new token*
   (nome: `montero360-teste`). Copie o token.
2. **Guardar o token no ambiente do Claude**, nunca no chat: no Claude Code, menu do ambiente na barra de título da
   sessão → ambiente **montero360** → *Edit* → *Network secrets*: host `api.supabase.com`, cabeçalho `Authorization`,
   tipo *Bearer*, valor = o token.
3. Avisar o Claude. Ele roda as etapas abaixo.
4. **Depois de tudo pronto, revogar o token** na mesma página do Supabase. Ele dá acesso a todos os projetos da conta;
   o script só usa o de teste e recusa o projeto do app publicado.

## O que o script faz

`npm run projeto-teste -- <etapa>` (`scripts/teste/projeto-teste.mjs`):

| Etapa | O que faz |
|---|---|
| `verificar` | Só lê: organizações, plano e projetos da conta. |
| `criar` | Cria `montero360-teste` em `sa-east-1`. **Recusa** se a organização não estiver no plano gratuito (projeto novo teria custo). |
| `banco` | Aplica as 6 migrações na ordem pela API de gerenciamento e registra cada uma; confere 48 funções e 4 buckets privados. |
| `auth` | Desliga o cadastro aberto e registra o endereço do app. |
| `funcoes` | Publica `ler-documento`, `melhorar-texto` e `admin-contas`. **Sem chave de IA** (serviço pago): os documentos usam "Preencher manualmente". |
| `dados` | Cria as contas de teste e monta o mês fictício de novembro/2026 e os outros setores. Senhas temporárias, com troca obrigatória no primeiro acesso. |
| `config` | Escreve `v2/config.js` com o endereço e a chave **publicável** do projeto de teste e `AMBIENTE = 'teste'`. |
| `conferir` | Confere projeto, cadastro aberto desligado, funções, leitura anônima bloqueada, login do síndico de teste e contagens. |

O estado (identificador do projeto e senhas temporárias) fica em `saida/projeto-teste/estado.json`, com permissão
0600 e fora do Git. Os scripts de desenvolvimento que apagam dados só aceitam o Supabase local **ou** um projeto
indicado em `M360_PROJETO_TESTE`, e recusam o projeto que aparece no `index.html`/`vagas-montero.html`.

## Publicar o app de teste

Com `v2/config.js` apontando para o projeto de teste, o app fica em
`https://jhonathaeditor-admin.github.io/montero360/v2/` depois do merge no branch publicado — **só com autorização
específica**. O `index.html` (app atual) não muda.

## Desfazer

- No Supabase: *Project settings* → *General* → *Delete project* (`montero360-teste`). Nada do app atual depende dele.
- No repositório: voltar `v2/config.js` para os valores vazios (ou para o projeto do condomínio, na publicação de verdade).
- Revogar o token do Supabase, se ainda não revogou.
