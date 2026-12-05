# Migrações do banco (Supabase) — ordem, aplicação e reversão

Todas as migrações são **aditivas**: criam tabelas, funções e políticas com o prefixo `m360_`. Não alteram as
tabelas do app antigo (`chamados`, `ocorrencias`, `ideias`, `usuarios`) nem as do Vagas Montero (`perfis`, `vagas`).
Por isso o app publicado continua funcionando enquanto a versão nova é aplicada e testada.

## Ordem

| # | Arquivo (`supabase/migrations/`) | O que cria | Reversão (`supabase/rollback/`) |
|---|---|---|---|
| 1 | `20261205000100_m360_base.sql` | Perfis e papéis (síndico, portaria, zeladora), histórico de alterações, configurações (janela de associação nota × pagamento, fuso), funções de apoio, troca obrigatória de senha | `20261205000100_m360_base.down.sql` |
| 2 | `20261205000200_m360_arquivos.sql` | 4 buckets **privados** (`m360-operacional`, `m360-documentos`, `m360-juridico`, `m360-entregas`), registro de arquivos (sha256, tamanho) e anexos | `20261205000200_m360_arquivos.down.sql` |
| 3 | `20261205000300_m360_manutencoes.sql` | Equipamentos, chamados (com regras de quem muda o quê), planos preventivos com checklist e execuções | `20261205000300_m360_manutencoes.down.sql` |
| 4 | `20261205000400_m360_juridico.sql` | Ocorrências por bloco/apartamento (reincidência × duplicação), notificações — só o síndico | `20261205000400_m360_juridico.down.sql` |
| 5 | `20261205000500_m360_financeiro.sql` | Fornecedores, obras, documentos, leituras da IA, períodos de caixa, pagamentos, vínculos, revisões, fechamentos, pendências, contratos, ideias | `20261205000500_m360_financeiro.down.sql` |
| 6 | `20261205000600_m360_funcoes.sql` | Regras de negócio: confirmação de documento, associação automática, vínculos, revisão, prévia e fechamento idempotente, resumos da central, políticas de arquivos (links temporários) | `20261205000600_m360_funcoes.down.sql` |

Aplique sempre de 1 a 6. Reverta sempre de 6 a 1.

## Aplicar

**Local (desenvolvimento):** `supabase start` aplica as 6 migrações e o `supabase/seed.sql` (dados fictícios).
`supabase db reset` refaz tudo do zero.

**Supabase publicado — precisa de autorização específica.** Passo a passo em [PUBLICACAO.md](PUBLICACAO.md). Resumo:

1. Faça uma cópia de segurança antes (por exemplo `supabase db dump -f backup-antes-v2.sql` e
   `supabase db dump --data-only -f dados-antes-v2.sql`, com o projeto ligado por `supabase link`).
2. `supabase db push` aplica as migrações pendentes na ordem. Sem a CLI, cole cada arquivo no SQL Editor do painel, na ordem.
3. Confira: `select count(*) from pg_proc where proname like 'm360%'` deve dar **48**; os 4 buckets `m360-*` devem
   aparecer como privados em Storage.

## Reverter

Cada arquivo `.down.sql` desfaz exatamente a sua migração. A reversão completa foi testada
(`tests/regras/reversao.test.mjs`): desfaz as 6, confere que não sobra nenhum objeto `m360` (fora os buckets e
arquivos), que as tabelas antigas e do Vagas ficaram idênticas, e reaplica as 6 com o mesmo resultado.

- **Proteção contra perda de dados:** se as tabelas da migração tiverem registros, o script **recusa** e diz qual
  tabela tem dados. Para apagar mesmo assim, depois do backup, rode no mesmo script/sessão, antes do `.down.sql`:
  `set m360.reverter_com_dados = 'sim';`
- **O que fica depois da reversão (de propósito):**
  - os buckets `m360-*` e **os arquivos originais** (privados; sem as políticas, só a chave de serviço os lê).
    O Supabase bloqueia apagar arquivos por SQL; baixe-os antes de esvaziar ou excluir os buckets pelo painel;
  - as contas de acesso (Supabase Auth) — remova pelo painel, se quiser;
  - as extensões `pgcrypto` e `unaccent` (podem ser usadas por outros sistemas).
- O histórico da CLI (`supabase_migrations.schema_migrations`) é limpo pelo próprio script, para que
  `supabase db push` possa reaplicar depois.

Ordem para reverter tudo (com `psql` ou no SQL Editor):

```
supabase/rollback/20261205000600_m360_funcoes.down.sql
supabase/rollback/20261205000500_m360_financeiro.down.sql
supabase/rollback/20261205000400_m360_juridico.down.sql
supabase/rollback/20261205000300_m360_manutencoes.down.sql
supabase/rollback/20261205000200_m360_arquivos.down.sql
supabase/rollback/20261205000100_m360_base.down.sql
```

Reverter só a 0600 não apaga dados (remove funções, visões e políticas; o app novo para de funcionar e os dados ficam).

> Se a migração dos dados antigos já tiver sido executada, reverta-a primeiro
> (`node scripts/migracao/migrar.mjs reverter`, veja [MIGRACAO.md](MIGRACAO.md)) — ela remove também as fotos que copiou.
