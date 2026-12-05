# Mapa: cada função do app antigo → onde está na versão nova

Levantado do **código** do app publicado (`index.html`, abas Painel, Chamados, Ocorrências, Ideias e Admin, e o
assistente de voz), não só do documento de levantamento.

| App antigo (aba · função no código) | Versão nova (onde abrir) | O que mudou |
|---|---|---|
| **Login** · `doLogin`, `applyRole`, `doLogout` | Tela de entrada (usuário + senha) | Supabase Auth: senha com hash, nunca em tabela; troca obrigatória da senha temporária. Papéis síndico / portaria / zeladora; o banco (RLS) aplica as permissões, não só a tela. |
| **Painel** · `renderDash`, `updDash` (contadores clicáveis) | **Central** (`#/`) | 5 cartões (Administrativo, Financeiro e Prestação de Contas, Jurídico, Manutenções, Obras e Melhorias) com resumo real e "Entrar". Portaria e zeladora veem só o trabalho delas. |
| **Chamados** · `salvarChamado`, `toggleCLocal` (apto × área) | Manutenções → Chamados; atalho **📷 Fotografar e abrir chamado** | Mesmos campos (tipo, prioridade, bloco/apto ou área, fornecedor, atribuição). Duplo clique não duplica. |
| Chamados · `upChamFoto` (foto) | Foto anexada ao chamado (Storage privado, link temporário) | O app antigo cortava a foto em 2.000 caracteres. Agora o arquivo vai inteiro e o chamado só aparece como enviado depois que registro **e** foto são conferidos no servidor; se a foto falhar, a tela avisa e permite reenviar sem duplicar. |
| Chamados · `updChamStatus` | Página do chamado → mudar situação | Histórico de cada mudança (quem e quando). Zeladora muda o andamento dos serviços atribuídos a ela. |
| Chamados · `setFC`, `togChamArch` (filtros, concluídos) | Manutenções → Chamados (filtros e concluídos) | — |
| Chamados · `deleteChamado` (apagava) | **Cancelar chamado** | Não apaga mais: o chamado cancelado continua no histórico. |
| — | Manutenções → **Equipamentos** e **Preventivas** | Novo: equipamentos, calendário preventivo com checklist; concluir calcula a próxima data sem duplicar. |
| **Ocorrências** · `salvarOcorr`, `toggleMulta`, `setDefaultDates` | **Jurídico** → Ocorrências (só o síndico) | Multa em centavos exatos. Data e hora sempre no horário de Brasília (o app antigo sugeria a hora em UTC, 3 h adiantada). |
| Ocorrências · `checkReincid` | Jurídico: **reincidência × duplicação** | Ao registrar perto de outro registro da mesma unidade, pergunta "é o mesmo fato?" — duplicado não conta reincidência. |
| Ocorrências · `updOStatus`, `togJur`, `setFO` | Página da ocorrência; filtros; "Encaminhado ao jurídico" | — |
| Ocorrências · `openHist`, `renderHist` (histórico da unidade) | Jurídico → **Por unidade** | Fatos, reincidência e duplicados por bloco/apto. |
| Ocorrências · `prevOFoto`, `clearOFoto` (evidência) | Evidências anexadas (bucket privado do jurídico) | — |
| — | Jurídico → **A acompanhar** (notificações) | Novo. |
| **Ideias** · `salvarIdeia` | **Obras e Melhorias** → Ideias | Ideia nunca vira despesa. |
| Ideias · `chgI` (trocar categoria) | Seletor de categoria em cada ideia da lista | — |
| Ideias · `autoIC` (categoria pela IA) | Categoria escolhida ao salvar | A classificação automática não foi refeita: a categoria é uma escolha de 1 toque e pode ser trocada depois. |
| Ideias · `expandI` (expandir com IA) | **✨ Desenvolver com IA** | A chave fica no servidor; o texto é salvo na ideia. |
| Ideias · `archI`, `togIdeiaArch` | Arquivar / **Ver arquivadas** / Restaurar | — |
| — | Obras e Melhorias → **Obras** | Novo: aprovado × pago × saldo, excesso destacado. |
| **Admin** · `loadUsuarios`, `renderAdmin`, `criarUsuario`, `toggleUserAtivo`, `openEditUser`, `salvarEditUser`, `openEditSindico` | Menu ☰ → **Configurações e contas** (só o síndico) | Criar conta (senha temporária mostrada uma vez), ativar/desativar, mudar papel, **redefinir senha**. "Trocar minha senha" para cada pessoa. |
| **Melhorar texto** · `improveText`, `restoreOriginal` | **✨ Revisar texto** na descrição do chamado e da ocorrência | Mostra a sugestão e a pessoa escolhe "Usar este texto" ou "Manter o meu" (nada muda sem confirmação). |
| **Assistente de voz** · `openVA`, `processVA`, `saveFromVA`, `startMic`… | Botão **🎙️** no topo | Mesmas permissões do perfil: portaria e zeladora só abrem chamado e navegam; o síndico também registra ocorrência e ideia. Nada é salvo sem a revisão final. Funciona digitando quando o navegador não tem reconhecimento de voz. |
| Foto em tela cheia · `openPM` | "Abrir original em tela cheia" | Link temporário (expira). |
| — | **Administrativo** (documentos, busca, contratos com lembrete, fornecedores) | Novo. |
| — | **📄 Enviar documento**, **Financeiro e Prestação de Contas**, **💸 Gastos e comprovantes do mês**, **Fechamento** (PDF do conselho e ZIP da administradora) | Novo. Ver [ROTEIRO-MES-FICTICIO.md](ROTEIRO-MES-FICTICIO.md). |

Referências quebradas no app antigo (`ICATS`/`IKEYS` usados mas não definidos) não foram levadas adiante.
Registros antigos migrados mostram "autor desconhecido (sistema anterior)", a situação com a grafia antiga quando
diferente, e "Foto antiga não recuperável — Reanexar" quando a foto foi gravada cortada ([MIGRACAO.md](MIGRACAO.md)).
