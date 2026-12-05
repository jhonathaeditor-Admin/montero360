# Migração dos dados do app antigo

Script: `scripts/migracao/migrar.mjs` (funções puras em `scripts/migracao/legado.mjs`).
Testes: `tests/unit/legado.test.mjs` e `tests/migracao/legado.test.mjs` (percurso completo no banco local).

## O que é migrado

| App antigo (tabela) | App novo | Como |
|---|---|---|
| `usuarios` | contas do Supabase Auth + `m360_perfis` | **A senha antiga (texto puro) não é lida nem copiada.** O síndico é ligado à conta que já usa (`--email-sindico`). As demais contas recebem senha nova aleatória e troca obrigatória no primeiro acesso; a senha temporária nova é entregue pelo síndico em **Configurações e contas → Redefinir senha**. Papel desconhecido (ex.: `custom`) vira portaria **inativa** até o síndico decidir. |
| `chamados` | `m360_chamados` | Situação, tipo, prioridade, local, bloco/apto, fornecedor, data. "Zeladora" no campo de atribuição → conta migrada da zeladora. Sem autor no app antigo → **"autor desconhecido (sistema anterior)"**. A grafia original da situação fica guardada e aparece como "situação antiga". |
| `ocorrencias` | `m360_ocorrencias` (só síndico) | Multa em reais → centavos exatos. Datas: o app antigo preenchia a data com a hora **em UTC** (3 h adiantada) sem avisar; o script usa a data de cadastro (que tem fuso) para descobrir qual foi gravada e converte. Bloco/apartamento inválido → não migra, com motivo no relatório. |
| `ideias` | `m360_ideias` | Texto, categoria, arquivada, desenvolvimento da IA. Ideia sem texto não migra (com motivo). |
| fotos (`foto`) | Storage privado + anexos | O app antigo cortava a foto em 2.000 caracteres: quase todas ficaram **incompletas**. Só a foto inteira é copiada (com sha256). A incompleta aparece no registro como **"Foto antiga não recuperável — Reanexar"**. |

Cada registro novo guarda `id_legado` (o id antigo). Por isso a execução é **idempotente**: rodar de novo não duplica.
As tabelas antigas e as do Vagas Montero **só são lidas**; o relatório traz a impressão digital (sha256) delas antes e depois.

## Modos

```
node scripts/migracao/migrar.mjs simular  [--email-sindico=EMAIL]   # só lê e relata (padrão seguro)
node scripts/migracao/migrar.mjs executar [--email-sindico=EMAIL] --confirmo-producao
node scripts/migracao/migrar.mjs conferir                           # compara antigo × novo, campo a campo
node scripts/migracao/migrar.mjs reverter [--simular] [--forcar] [--confirmo-producao]
```

- Credenciais **só pelo ambiente**: `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` (chave de serviço, nunca no código
  nem em arquivo do repositório). `--local` usa o Supabase local.
- `executar` no Supabase publicado exige `--confirmo-producao`. `reverter` no publicado sem essa opção só **simula**.
- Relatório em `saida/migracao/<data-hora>-<modo>-<código>/relatorio.md` e `relatorio.json` (permissão 0600;
  `saida/` não vai para o Git). **Contém dados de moradores: guarde em local privado.** Seções: resumo por tabela,
  datas corrigidas, autores, grafias antigas (marcadas "não — confira" quando desconhecidas), contas, fotos,
  não migrados e falhas (com motivo), avisos, amostras, conferência, impressões digitais, reversão.

## Como fazer no Supabase publicado (precisa de autorização)

1. Migrações do banco aplicadas ([MIGRACOES.md](MIGRACOES.md)) e backup feito.
2. `simular` com `--email-sindico=<e-mail da sua conta>` e ler o relatório: contagens, grafias "não — confira",
   registros não migrados, fotos irrecuperáveis.
3. `executar --confirmo-producao`. O relatório termina com a conferência: **0 divergências** e **0 faltando** é o esperado.
4. `conferir` a qualquer momento depois (por exemplo, após dias de uso em paralelo).
5. Durante o uso em paralelo, o app antigo continua gravando nas tabelas antigas. Rodar `executar` de novo traz só o que for novo
   (o que já foi migrado não é tocado). Por isso, na virada, congele o app antigo antes da última execução ([PUBLICACAO.md](PUBLICACAO.md)).

## Reverter a migração de dados

`reverter` remove **somente o que a migração criou**: registros com `id_legado`, o histórico deles, os anexos e as
fotos copiadas (`legado/…` no Storage), e as contas que ela criou (contas criadas e nunca usadas são excluídas;
contas já usadas são desativadas; a conta existente do síndico é só desligada do `id_legado`).

Ele **recusa** quando há algo novo dependendo dos dados migrados (documento ligado a chamado migrado, notificação de
ocorrência migrada, ocorrência nova marcada como duplicata de uma migrada, anexo novo) e diz o quê. Também recusa,
sem `--forcar`, se algum registro migrado foi alterado depois da migração — para não perder alterações feitas no app novo.

Testado: `reverter --simular` não apaga; com dependente, recusa; com alteração, pede `--forcar`; ao final, nada
migrado sobra, o documento novo é preservado e as tabelas antigas e do Vagas ficam idênticas.
