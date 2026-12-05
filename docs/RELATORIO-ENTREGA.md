# Relatório de entrega — Montero360 (versão nova)

Branch `claude/reformulacao-montero360`. **Nada foi publicado.** O app publicado (`index.html`) e o Vagas Montero
(`vagas-montero.html`) não foram alterados, e nenhuma tabela deles foi tocada.

## 1. Onde abrir

No computador de desenvolvimento: `supabase start`, `npm run dev`, abrir **http://127.0.0.1:8360/v2/** e entrar com
`sindico.teste`, `portaria.teste` ou `zeladora.teste`. As senhas de teste valem só no Supabase local e estão em
`scripts/dev/contas-teste.mjs`. Depois da publicação, o endereço será `https://jhonathaeditor-admin.github.io/montero360/v2/`
([PUBLICACAO.md](PUBLICACAO.md)).

| O que | Onde abrir (`#/…`) | Código |
|---|---|---|
| **Central** com a maquete dos 4 blocos, a faixa "Pede atenção" e exatamente 5 cartões com o número decisivo primeiro (o cartão inteiro abre o setor) | `#/` | `v2/js/central.js` |
| "Voltar à central" em todas as telas · tema claro/escuro lembrado · cor por setor · alertas sempre com texto | todas | `v2/js/ui.js`, `v2/css/app.css` |
| Atalhos do síndico: **Documento**, **Chamado** e **Gastos do mês** (nome completo para leitor de tela), barra fixa no iPhone com área segura; no computador, no topo · **Portaria**: "Abrir chamado" vai direto à foto, "Meus chamados" com a situação por extenso | barra fixa / `#/` | `v2/js/app.js`, `v2/js/central.js` |
| **Enviar documento**: câmera, imagem ou PDF; progresso; envio, leitura e vínculo em etapas separadas | `#/enviar` | `v2/js/enviar.js` |
| Conferência lado a lado: original × campos, origem de cada campo (lido pela IA, IA corrigido, manual), histórico de correções; emitente, pagador e favorecido separados; "ler de novo" ou "Preencher manualmente" quando a leitura falha | `#/documento/:id` | `v2/js/enviar.js` |
| **Administrativo**: a classificar, busca (assunto, fornecedor, lançamento), contratos com lembrete, fornecedores | `#/s/administrativo` | `v2/js/setores/administrativo.js` |
| **Financeiro e Prestação de Contas**: caixa aberto, pagamentos, Nota pendente, revisão, vínculos (desfazer), fechamentos | `#/s/financeiro`, `#/pagamento/:id` | `v2/js/setores/financeiro.js` |
| **Gastos e comprovantes do mês** | `#/gastos` | `v2/js/setores/financeiro.js` |
| **Fechamento**: prévia, corte no horário de Brasília, justificativa por pendência, PDF do conselho e ZIP da administradora | `#/fechamento` | `v2/js/setores/financeiro.js`, `v2/js/entregas.js` |
| **Jurídico** (só o síndico): ocorrências por bloco/apto, reincidência × duplicação, por unidade, notificações a acompanhar | `#/s/juridico`, `#/ocorrencia/:id` | `v2/js/setores/juridico.js` |
| **Manutenções**: chamados com foto, equipamentos, calendário preventivo com checklist | `#/s/manutencoes`, `#/chamado/novo`, `#/chamado/:id`, `#/preventiva/:id` | `v2/js/setores/manutencoes.js`, `v2/js/chamados.js` |
| **Obras e Melhorias**: aprovado × pago × saldo (excesso destacado); ideias com arquivar/restaurar | `#/s/obras`, `#/obra/:id` | `v2/js/setores/obras.js` |
| **Configurações e contas** (síndico): criar conta, ativar/desativar, papel, redefinir senha; "Trocar minha senha" | `#/config` | `v2/js/configuracoes.js` |
| **Assistente de voz** (microfone no topo) com as permissões do perfil (funciona digitando) | topo | `v2/js/voz.js` |
| Regras no banco (RLS, fechamento, vínculo automático, resumos) | — | `supabase/migrations/` |
| IA e contas no servidor | — | `supabase/functions/ler-documento`, `melhorar-texto`, `admin-contas` |

Cada função do app antigo e o lugar dela na versão nova: [MAPA-FUNCOES.md](MAPA-FUNCOES.md). O redesenho visual (maquete e
peças 3D pré-renderizadas, ícones, tipografia, testes de acessibilidade, capturas antes/depois e prévia navegável) está
em [REDESENHO.md](REDESENHO.md); a versão anterior a ele ficou no commit `e074606`.

## 2. O que vi no código × o que estava só no levantamento

**Confirmado no código do repositório:**

| Achado | Onde | Consequência |
|---|---|---|
| Chave da API da Anthropic escrita no `index.html` publicado | `index.html` (não reproduzida aqui) | Qualquer pessoa que abra o site pode usá-la. **Revogar** ([PUBLICACAO.md](PUBLICACAO.md), passo 0). A versão nova guarda a chave só no servidor. |
| Login busca a linha de `usuarios` pelo nome e compara a senha **no navegador** | `index.html`, função de login | A senha chega ao navegador em texto puro: com a chave pública do site, as senhas podem ser lidas. **Considere expostas todas as senhas do app antigo.** A versão nova usa Supabase Auth (hash). |
| Foto gravada com `substring(0, 2000)` | chamados e ocorrências | Fotos antigas incompletas. A migração mede cada uma; as quebradas aparecem com "Foto antiga não recuperável — Reanexar". |
| Data/hora sugerida com `toISOString()` | ocorrências | Hora em UTC (3 h adiantada). A migração corrige usando a data de cadastro. |
| `ICATS`/`IKEYS` usados e não definidos | ideias | Categoria das ideias quebrada no app antigo. |
| "Excluir chamado" apagava o registro | chamados | Na versão nova é "Cancelar" e o histórico fica. |
| `vagas-montero.html` usa o **mesmo projeto Supabase** e já usa Supabase Auth | `vagas-montero.html` | Tabelas novas com prefixo `m360_`; nada do Vagas é alterado (teste automático confere). Cuidado ao mexer em Auth (cadastro aberto). |

**Só no levantamento (PDF), não conferido por falta de acesso ao banco publicado:** a lista de tabelas do Vagas
(`perfis`, `veiculos`, `moradores`, `vagas`), se a RLS das tabelas antigas está desligada e as contagens reais de
registros. O passo 0 de [PUBLICACAO.md](PUBLICACAO.md) traz as consultas para conferir.

## 3. Percursos testados

`npm test` roda tudo no Supabase local, com documentos fictícios. Resultado desta entrega: **76 testes, 0 falhas** (16 + 19 + 14 + 22 + 5).

| Bateria | Testes | O que cobre |
|---|---|---|
| Unidade (`tests/unit`) | 16 | CPF/CNPJ, esquema e normalização da leitura (texto do documento nunca vira instrução), conversões da migração (grafias, blocos, datas UTC, fotos cortadas, contas) |
| Regras no banco (`tests/regras`) | 19 | Acessos por papel (anônimo não lê nada; portaria e zeladora não alcançam Jurídico/Financeiro); nota e Pix em qualquer ordem; reenvio não duplica; ambiguidade vai para revisão; centavos exatos; **exemplo de aceite nota 29/04 + Pix 02/05 com abril fechado em 30/04**; retroativo vai para revisão; saldo de obra; contrato vencendo; **reverter as 6 migrações e reaplicar** |
| Funções no servidor (`tests/funcoes`) | 14 | Leitura por IA contra uma API **simulada** (nada sai da máquina): sugestões com origem, nada confirmado sozinho, validação no servidor, falha preserva o original, leituras simultâneas, permissões; sem chave → preenchimento manual; contas (senha temporária, redefinir, último síndico); melhorar texto |
| Navegador (`tests/e2e`, desktop e iPhone) | 22 | Login; Central com 5 cartões e "Voltar à central"; tema lembrado; atalhos no iPhone; zeladora e portaria só com o permitido; chamado com foto confirmado no servidor, toque duplo e queda de rede sem duplicar; preventiva com próxima data; envio → leitura → conferência lado a lado; vínculo automático e desfazer; **fechamento** (prévia, virada do horário, justificativa, idempotência, PDF e ZIP conferidos, pendência que segue, nota atrasada, Pix retroativo); jurídico; obras e ideias; busca e contratos |
| Migração dos dados (`tests/migracao`) | 5 | Simular sem gravar (senha antiga nunca lida); executar com conferência sem divergências; executar de novo sem duplicar; tela do registro migrado (autor desconhecido, situação antiga, "Reanexar"); reverter com recusas de segurança |

Além dos testes, o mês fictício completo foi percorrido no navegador e capturado (`scripts/dev/roteiro-capturas.mjs`).

## 4. Migrações do banco: ordem e reversão

6 migrações **aditivas** (`supabase/migrations/20261205000100` a `…0600`), aplicadas de 1 a 6; cada uma tem o seu
`.down.sql` em `supabase/rollback/`, aplicado de 6 a 1. A reversão recusa apagar tabelas com dados sem confirmação
explícita e preserva buckets, arquivos e contas. Detalhes e comandos: [MIGRACOES.md](MIGRACOES.md).

Dados do app antigo: `scripts/migracao/migrar.mjs` com `simular`, `executar`, `conferir` e `reverter`; idempotente
(cada registro guarda o id antigo), autores e situações originais preservados, relatório com impressões digitais das
tabelas antigas e do Vagas antes e depois: [MIGRACAO.md](MIGRACAO.md).

## 5. Roteiro do mês fictício

[ROTEIRO-MES-FICTICIO.md](ROTEIRO-MES-FICTICIO.md): `npm run mes-ficticio` monta novembro/2026 e o roteiro segue em 8 passos
o mesmo desenho do exemplo de aceite (**nota da serralheria de 29/11 + Pix de 02/12, novembro fechado em 30/11**), com os
valores que a tela mostrou: R$ 1.649,90 no caixa de novembro, 2 pendências justificadas (R$ 449,90), Pix de 30/11 23:50 dentro
e de 01/12 00:10 fora, PDF e ZIP gerados, nota atrasada regularizando sem mudar o relatório emitido e um Pix retroativo
decidido pelo síndico.

## 6. O que depende de acesso, credenciais ou publicação

| Pendência | Quem / o quê | Sem isso |
|---|---|---|
| **Revogar a chave da IA exposta no app antigo** | Você, em console.anthropic.com | A chave continua utilizável por qualquer pessoa |
| Aplicar as migrações no Supabase publicado | Sua autorização + backup | — |
| Chave **nova** da IA no servidor (serviço pago) | Sua autorização; `supabase secrets set` | Tudo funciona com preenchimento manual. **A leitura por IA real ainda não foi testada com a API de verdade** — só com a API simulada |
| Publicar as Edge Functions | Sua autorização | Envio de documento funciona, sem leitura automática; contas só pelo painel |
| Desligar o cadastro aberto no Auth | Sua autorização, depois de conferir o Vagas | — |
| Publicar `/v2/` (merge) | Sua autorização | — |
| Executar a migração dos dados reais | Sua autorização; chave de serviço só no ambiente | — |
| Virada e retirada do acesso público às tabelas antigas | Sua autorização; apagar senhas antigas exige autorização à parte | — |

Passo a passo, com como voltar atrás em cada etapa: [PUBLICACAO.md](PUBLICACAO.md).

## 7. Limites conhecidos

- A categoria automática das ideias (`autoIC`, que já estava quebrada) não foi refeita: a categoria é escolhida ao salvar e pode ser trocada na lista.
- Arquivos HEIC não são lidos automaticamente (o original fica guardado, com aviso claro e preenchimento manual). Foto tirada pelo atalho do app não passa por isso: o navegador do iPhone costuma entregá-la em JPEG, mas isso não foi testado num iPhone real — só no navegador emulando o iPhone.
- Os arquivos dos buckets não são apagados pela reversão por SQL (o Supabase bloqueia); isso é de propósito.
