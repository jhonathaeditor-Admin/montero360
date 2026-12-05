# Redesenho visual — Montero360

Branch `claude/reformulacao-montero360`. A versão anterior ao redesenho está preservada no commit `e074606`
(`git checkout e074606 -- v2/` traz de volta as telas antigas). **Nada foi publicado.**

## O que mudou

| Onde | Antes | Agora |
|---|---|---|
| **Central** (síndico) | Saudação, 5 cartões com listas de números e botão "Entrar" | Maquete dos 4 blocos no topo; faixa **Pede atenção** (chamado urgente, preventiva atrasada, notas pendentes, contrato vencendo); 5 cartões com o **número decisivo primeiro**: Financeiro (valor pago, período, conferido × com nota pendente), Administrativo (dias até o contrato mais próximo vencer, ou a fila de documentos), Manutenções (chamado urgente ou próxima preventiva), Jurídico (ocorrências em aberto, por bloco), Obras (avanço financeiro da obra que pede atenção). O cartão inteiro abre o setor com um toque; a pendência do cartão leva direto a ela |
| **Dado indisponível × zero** | Uma consulta com erro aparecia como "0" | O cartão diz "indisponível agora", com ícone; zero só quando é zero |
| **Atalhos do síndico** (iPhone) | "Enviar documento", "Fotografar e abrir chamado", "Gastos e comprovantes do mês" | **Documento**, **Chamado**, **Gastos do mês**, com o nome completo para leitor de tela (ex.: "Documento: enviar documento"); respeitam a área segura do iPhone. No computador, sobem para o centro do topo |
| **Portaria** | "Olá, Portaria"; dois cartões; barra inferior repetindo os mesmos dois comandos | Título **Portaria**; vinheta do portão (ilustrativa); **Abrir chamado** com ícone de câmera vai **direto à foto**; "Meus chamados" com assunto · local · hora · situação por extenso, do atualizado por último para o mais antigo, concluídos em tom apagado com ✓, e "Histórico completo". Sem barra inferior. No computador, colunas alinhadas e o comando ao lado do título |
| **Envio do chamado** | Mensagens do servidor apareciam como vieram | Enviando → confirmação ("A foto foi junto") → em caso de falha, **Tentar de novo** mantendo a foto e o texto, sem duplicar; nenhum texto técnico |
| **Setores** | Emojis; filtros todos abertos | Ícones SVG; cabeçalho com o detalhe da peça 3D do setor. Administrativo: arquivo pesquisável, com "Mais filtros". Financeiro: pago, conferido e nota pendente lado a lado. Jurídico: ocorrências agrupadas por bloco e unidade. Manutenções: fila, calendário e equipamentos. Obras: aprovado, pago e disponível |
| **Tema, conta e assistente** | Botões soltos no topo | Menu do topo (tema claro/escuro, configurações, trocar senha, sair); o microfone do assistente continua no topo |
| **Tipografia e cor** | DM Mono e Outfit; dourado em muitos lugares | Inter com algarismos tabulares (valores alinham); Outfit só nos títulos. Marfim e grafite; o dourado só na marca; a cor mais forte (vermelho) só para o que pede atenção |

## Arte 3D

- **Pré-renderizada, não em tempo real.** A cena (`scripts/arte/cena.mjs`, three.js) é renderizada no computador
  e vira imagens WebP/AVIF por tema e um vídeo MP4 curto de abertura (`v2/arte/`). O celular só mostra imagens.
- **Maquete:** a implantação dos 4 blocos segue a planta usada no app de vagas; alturas e fachadas são **conceituais**
  (8 pavimentos). Luz rasante; no escuro, grafite com reflexos âmbar; no claro, marfim e alumínio.
- **Peças por setor:** uma por cartão (pasta e régua, bandeja de arquivo, bomba d'água, processo com lacre, andaime),
  com o detalhe da mesma peça no cabeçalho do setor. **Portão deslizante** só na Portaria, ilustrativo.
- **Movimento:** abertura de cerca de 0,7 s só na primeira vez da sessão; ao passar o mouse ou focar, a peça avança
  levemente; ao tocar no cartão, a peça viaja até o cabeçalho do setor e volta (View Transitions). Nada se mexe
  enquanto a pessoa lê ou rola. Com **"reduzir movimento"**, nem vídeo nem transição: a maquete aparece no quadro final.

Para renderizar de novo (uma vez: `npm install --no-save three@0.187.0 sharp@0.35.6 playwright`; precisa de `ffmpeg`):

```
node scripts/arte/renderizar.mjs            # tudo
node scripts/arte/renderizar.mjs maquete    # só a maquete
```

## Acessibilidade verificada (testes automáticos)

`tests/e2e/redesenho.test.mjs`, no Chromium emulando o iPhone 13 e um computador:

- Portaria com **0, 2 e 10 chamados**: o chamado do portão é encontrado pelo nome, a situação se lê por extenso, e
  "Abrir chamado" abre a câmera no primeiro toque;
- Central no iPhone: "Pede atenção" e o valor do Financeiro na primeira tela; os 3 atalhos pelo nome acessível;
  um toque no corpo do cartão abre o setor;
- consulta que falha mostra "indisponível", nunca zero, e sem texto técnico;
- **teclado:** Tab percorre os atalhos e os 5 setores na ordem visual, sempre com foco visível;
- **alvos de toque:** todo comando com pelo menos 44 × 44 px tocáveis (síndico, portaria, zeladoria);
- **texto a 200%:** sem rolagem lateral, nada cortado, e a barra inferior nunca cobre o fim do conteúdo;
- **reduzir movimento** × movimento normal (abertura só na primeira vez; volta à Central no mesmo ponto).

A checagem de "sem rolagem lateral" de todos os testes passou a comparar com a largura da tela do aparelho: a
anterior comparava com `innerWidth`, que no celular emulado cresce junto com o conteúdo largo e deixava passar erros.

## Capturas, gravação e prévia

Com o Supabase local e o app no ar (`npm run dev`), e os dados fictícios do mês
(`npm run mes-ficticio && node scripts/dev/vitrine-iphone.mjs --so-dados`):

```
node scripts/dev/capturas-redesign.mjs depois   # telas em saida/redesign/depois/ (o "antes" foi feito no e074606)
node scripts/dev/comparar-redesign.mjs          # folhas antes | depois em saida/redesign/comparacao/
node scripts/dev/gravar-redesign.mjs            # Central → Manutenções → Central (MP4) e o quadro com movimento reduzido
node scripts/dev/previa-redesign.mjs            # prévia navegável em saida/redesign/previa/ (telas reais + áreas de toque medidas)
```

A pasta `saida/` não vai para o repositório.

## O que foi renderizado × tempo real, emulação × aparelho

- **Arte:** renderizada antes (imagens e vídeo); nada é desenhado em 3D no aparelho.
- **Capturas e gravação:** feitas no **Chromium em emulação do iPhone 13** (390 × 664) e num computador 1440 × 900.
  A gravação é em tempo real no navegador (a abertura é o vídeo pré-renderizado tocando).
- **Não testado num iPhone de verdade nem no Safari/WebKit** (o WebKit não pôde ser instalado neste ambiente). Pontos a
  conferir no aparelho: a abertura tocando sozinha (vídeo mudo, `playsinline`), a transição da peça (o Safari só tem
  View Transitions a partir do iOS 18; antes disso a troca de tela é direta, sem animação), a área segura da barra
  inferior e o texto ampliado do iOS.
- **Prévia navegável:** feita de capturas das telas reais, com as áreas de toque medidas no próprio app; botões que
  gravam algo não funcionam nela.
