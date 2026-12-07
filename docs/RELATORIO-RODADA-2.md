# Central 360° — rodada 2: órbitas até as salas, foco de leitura e seleção do Jurídico

Branch `claude/central-360` (revisão de desenvolvimento). **Nada foi publicado em produção** nem contratado. A versão
anterior fica preservada para comparação (abaixo). Demonstrações com dados fictícios; nenhum
dado real de ocorrência aparece nas gravações, capturas ou na prévia.

## Onde abrir

- **Prévia navegável desta rodada (nova, privada)**: https://claude.ai/artifact/CBH3oz4eqg6M3LwmgdBKJA — página de
  entrada com "Abrir a Central", os renders mestres, as gravações (computador e iPhone) e os pares antes/depois; o app
  roda inteiro no navegador com as respostas do banco gravadas (dados fictícios; nada é gravado). Ela começa visível só
  para o dono; o compartilhamento é decidido por você no menu da página. Ela mostra os interiores da Administração e
  da base da zeladora (do modelo do síndico e das pranchas): se for compartilhar, prefira só a organização.
- **Prévia anterior (rodada 1), preservada para comparação**: https://claude.ai/artifact/KkZwhcV8RPVRehwf4Z22La — não
  foi alterada (ela está compartilhada por link público).
- **Branch** `claude/central-360` (revisão de desenvolvimento); a versão anterior também está no branch
  `claude/central-360-r1` do repositório remoto (commit 5047b63). Nada foi para produção.
- **Local**: `supabase start`, `npm run mes-ficticio`, `npm run dev` → http://127.0.0.1:8360/v2/ (conta de teste do síndico).
- **No repositório**: gravações e pares antes/depois em `docs/entrega/` (as mesmas da prévia).

Diferenças da prévia em relação ao app local, por limite do visualizador (no máximo 512 arquivos por versão): no modo
leve, os arcos até as salas existem a cada 60° da volta (o app gira até o início mais próximo; no app completo, a cada
30°) e os trechos não têm pôster próprio (o vídeo começa sobre o quadro que já está na tela). three.js, supabase-js,
pdf-lib, JSZip e as fontes Inter/Outfit vêm do jsDelivr nas mesmas versões do projeto — a prévia não leva cópia de
biblioteca de terceiros. Isso foi testado aqui servindo esses endereços a partir dos mesmos arquivos, porque este
ambiente não alcança o jsDelivr: confira na primeira abertura. O 3D em alta da prévia gera as texturas no navegador
(a primeira carga demora mais).

## 1. As duas salas (pesquisa)

Coordenadas da cena em metros (X à direita da F01, Z para baixo da F01: −Z é a frente/avenida, que aponta para
N 18,7° L; Y = cota − 580). Fontes: F01, F07 e F08 (projeto arquitetônico de 23/11/2018), E06 e E09 (elétrico), fotos
de 2023 (FOT), informação do síndico (SIN) e o modelo 3D da sala administrativa enviado pelo síndico nesta rodada.

| | Administração (Administrativo) | Antiga TELECOM, base da zeladora (Manutenções) |
|---|---|---|
| Prédio | Apoios (F08), canto −X/−Z | Central de telecom (F07), 3,80 × 2,40 |
| Cômodo | 3,70 × 4,15, piso 579,50 (Y −0,50), forro a 2,60 | 3,50 × 2,10, piso 579,50, forro a 2,50 |
| Porta | P09 0,80 × 2,10 na face −Z (para o corredor), dobradiça no lado +X, abre para dentro — F08, F01 e E06 concordam; veneziana de alumínio branca (FOT) | P07 0,80 × 2,10 na face +X (para o gramado do lazer), dobradiça no lado +Z, abre para dentro, veneziana de alumínio branca com maçaneta preta e placa “Telecom” acima (FOT) — **as pranchas desenham a folha abrindo para fora**: vale a foto |
| Acesso e chegada | pelo corredor descoberto de 2,20 m entre Apoios e Telecom, entrando pela ponta +X; a câmera vira de frente para a porta no meio do corredor | pela faixa +X da Telecom, ao longo do gramado do lazer e do poste de globo (marco reconhecível), de frente para a porta |
| Janela | JA02 de correr, 2 folhas, peitoril 1,07 — **largura divergente** (foto/tabela 0,99 × desenho 1,50): usada a da foto | JA02 maxim-ar com vidro impresso na face −X — **altura divergente** (tabela 0,77, corte 1,00, foto ~0,90): usada 0,90 |
| Quadro elétrico | QDCP-3 embutido na divisória +X, junto à porta (E06, E09, FOT) | QDCP-2 na parede +Z, junto à porta (E06, E09, FOT) |
| Degrau na porta | 0,10 (F08) × mesmo nível (F01): soleira de granito com degrau de 0,10 (provisório) | — |
| Uso atual | administração | base da manutenção da zeladora (SIN) |

Nenhuma posição de porta ficou faltando: não foi preciso tomada provisória por falta de porta.

### Mobília e acabamentos: com foto × modelo do síndico × ambientação provisória

| Sala | Item | Origem |
|---|---|---|
| Administração | paredes brancas, porcelanato cinza ~60 × 60, forro liso com tabica e luminária de embutir, porta veneziana, janela de correr, QDCP-3 | foto (adm.jpg) |
| Administração | aparador de 5 módulos na parede do fundo, duas prateleiras com vasos de arame e esferas, montantes pretos, mesa 2,28 × 0,77 encostada num painel de madeira do piso ao forro, cadeira executiva marrom, duas cadeiras de visita mostarda em balanço, bancada suspensa com bebedouro de galão e cafeteira | **modelo 3D do síndico** (3 vistas); medidas tiradas da vista de cima, ±0,10 m; cores do modelo; sem foto |
| Administração | caixa “Arquivo do mês” com a nota fiscal sobre a mesa (destino do olhar) | objeto da campanha, conteúdo fictício |
| Administração | divergências do modelo com a foto: piso creme no modelo (vale a foto, cinza), porta lisa no modelo (vale a foto, veneziana); o modelo não mostra a janela nem o quadro (mantidos) | — |
| Base da zeladora | armários de telecom cinza na parede longa, QDCP-2, painel de LED, paredes brancas, porcelanato escuro | foto (07 e 110943) |
| Base da zeladora | bancada de madeira com estrutura metálica, painel de ferramentas com contornos, estante com latas e caixas, balde, escada, refletor de tripé e luminária de bancada | **ambientação provisória** do uso atual (SIN); sem foto |
| Base da zeladora | retalho do mesmo perfil I da cobertura das vagas sobre a bancada, com dois parafusos e a chave combinada (antes numa viga isolada) | provisório; elo visual com Obras |

### Refinos de material nos planos próximos

Só nas superfícies que entram nas novas tomadas próximas (corredor entre Apoios e Telecom, faixa leste da Telecom,
fachadas dos dois prédios e a fileira coberta F08 ao lado do corredor), sem mudar os materiais globais (a vista aérea
e a órbita ficam iguais) — `v2/js/cena/modelo/salas.mjs`, "refinos do entorno imediato":

- **sombra de contato** no pé das paredes do corredor e da faixa leste (interrompida nos vãos das portas) e ao pé dos
  pilares da cobertura da F08 — uma faixa fina de oclusão abaixo da resolução do mapa de sombra;
- **rugosidade dos pisos**: uma camada local sobre o passeio pintado, com as mesmas texturas (juntas e grão casam), em
  que a rugosidade varia em manchas (onde se pisa a pintura fica mais lisa), um leve encardido junto às paredes e
  soleiras e borda que some a 0,8 m; dentro das salas, porcelanato 60 × 60 acetinado com rejunte;
- **reflexo das esquadrias**: o vidro das janelas das duas salas com reflexo do céu por Fresnel (de fora vê-se o
  interior; o da Telecom é impresso translúcido, como na foto) e reboco de perto nas espaletas.

Sombras de contato sob as coberturas das vagas no plano geral (fora destes planos próximos) não foram mexidas nesta
rodada.

## 2. Chegadas às salas (câmera)

Cálculo único em `v2/js/cena/chegadas.mjs`, usado pelo pré-render e pelo 3D em alta:

1. **Arco** por fora do conjunto, da pose de partida até a revelação da sala (um ponto alto e aberto junto da sala),
   girando em torno do centro do condomínio; o olhar só migra para a sala na segunda metade, depois de o conjunto ser
   reconhecido. Se a partida estiver baixa ou perto dos blocos (fim do Explorar, uma unidade de perto, zoom), a câmera
   primeiro **sobe na vertical acima de todos os telhados** (Y 40), gira por cima e só desce no fim, no azimute da sala.
2. **Aproximação** pela circulação real (corredor dos Apoios; faixa leste da Telecom), alinhando-se ao vão antes de
   atravessar — o olhar acompanha os pontos do caminho; a **porta abre** enquanto a câmera chega (veneziana girando para
   dentro), a **exposição sobe aos poucos** do exterior ao interior e o fov abre.
3. **Vão e pouso**: desacelera no vão e estabiliza dentro, com o horizonte estável e acomodação curta.

**Velocidade contínua nas emendas.** Os trechos usam velocidades físicas, não "por trecho": o arco termina a 34 m/s
no ponto de revelação e a aproximação começa nele aos mesmos 34 m/s (medido: 34,0–34,2 m/s × 34,0 m/s nos 12 inícios,
nos dois formatos; antes havia uma parada brusca na emenda). A câmera chega a 1,0 m da porta a 6 m/s e atravessa o vão
desacelerando até parar (0,45 s), com a porta já aberta. A caixa de sombra do sol também é interpolada sem degrau
(condomínio inteiro → em volta da sala), então o primeiro quadro do arco tem a mesma luz da vista da órbita.

**Pouso composto para o texto.** O assunto (a caixa "Arquivo do mês" com a nota; o retalho do perfil com a chave na
bancada) fica fora da área do título e dos dados: no computador no terço direito, com o texto à esquerda; no iPhone na
faixa de cima, com o texto e as ações embaixo. Isso é feito com deslocamento da lente (como um "shift" de câmera, sem
inclinar as verticais) que entra aos poucos depois do vão, e um pouco de inclinação do olhar. No iPhone de 390 × 664
(Safari com as barras) o bloco de texto do Administrativo, com os quatro atalhos em 2 × 2, começa a ~18% da altura do
palco; a primeira composição deixava a caixa na mesma altura do texto, sob o desfoque. A caixa foi levada para a
faixa de cima do quadro em pé (~6%, a ~13 px do alto do palco), acima do texto e à esquerda da escolha Leve/3D, e ali a
camada de leitura é uma faixa cujo degradê (20 px) termina 4 px acima da primeira linha (§3): a caixa inteira fica
acima da camada, nítida. A conferência final achou a borda de baixo da caixa e a etiqueta "12/2026" ainda dentro do
degradê da faixa (que era de 32 px e começava 6 px acima do texto); o degradê foi encurtado e a caixa subiu 16 px
(só a lente desloca: a posição e a direção da câmera não mudam).

Na base da zeladora, a folha da porta (que abre para dentro, com a dobradiça do lado +Z, como na foto) fica encostada
na mesma parede da bancada, entre a bancada e a porta: de qualquer ponto do lado da porta ela aparece à esquerda da
bancada — o lado do texto. A primeira versão do pouso (lente grande-angular) punha a veneziana listrada atrás do
título. O pouso foi refeito com lente mais fechada (40° no computador, ~28 mm equivalentes; 50° no iPhone em pé, ~38 mm), olho a
1,50–1,60 m do piso e a ~1,2 m da ponta do retalho: a folha e o tripé do refletor ficam fora do quadro, e atrás do
texto sobram a parede lisa e a base da bancada (computador) ou o piso (iPhone). A escolha saiu de uma busca por
projeção (folha, tripé e luminária fora da área do texto; assunto no ponto pedido) conferida com quadros renderizados
nos dois temas e formatos.

| Duração | Administração | Base da zeladora |
|---|---|---|
| Arco (do início mais próximo ao oposto) | 0,4–1,1 s | 0,4–1,1 s |
| Aproximação (revelação → porta → pouso) | 2,0 s | 2,1 s |
| **Total** | **2,4–3,1 s** | **2,5–3,1 s** |
| De uma sala para a outra (sai pela porta, arco curto por cima, entra) | 3,8 s | 3,8 s |

O total ficou **acima dos ~2 s pedidos**: a aproximação sozinha percorre 33–35 m, quase toda na altura do corredor/gramado, e a
6 m/s na porta. Encurtar para 2 s exigiria passar pelo corredor a mais de 40 m/s (fica vertiginoso a 1,5 m do chão)
ou começar a aproximação mais perto (a sala deixa de ser reconhecível antes de entrar). As velocidades são duas
constantes (`V_REVELACAO`, `V_PORTA` em `chegadas.mjs`); mudar exige refazer os vídeos do modo leve.

| | 3D em alta | Leve |
|---|---|---|
| Partida | a pose atual, qualquer que seja (o zoom/deslocamento que a pessoa tinha feito é absorvido no começo da trajetória, ~0,3–0,4 s) | a vista da órbita na tela: gira até o início de arco pré-renderizado mais próximo (00, 05, …, 55 — no máximo 12°, ~0,15 s) |
| Arco | calculado na hora | 12 arcos por sala, um por início, renderizados com a mesma conta |
| Trecho comum | calculado | um vídeo por sala, emendado no fim do arco sem dissolver (dois vídeos: o seguinte já carregado e parado no 1º quadro) |
| De outro setor | parte de onde a câmera está | dissolve curto do quadro do setor para a vista da órbita de onde a pessoa saiu, e segue |
| Troca rápida de destino | retoma da pose visível e descarta a anterior; toque duplo na mesma sala continua o caminho; de dentro de uma sala para outro lugar, sai antes de ré pela porta | cancela o vídeo em curso e começa a nova chegada; nada do destino anterior acende |
| De uma sala para a outra | sai de ré pela porta, arco curto por cima, entra na outra (sem passar pela órbita); se ainda não tinha pousado, sai e segue por cima | um clipe próprio por par (Administração ↔ base da zeladora), emendado no repouso da sala de origem |
| Duração | 2,5–3,3 s da pose atual (a mais longa: dos fundos do Bloco 1, no Jurídico, até Manutenções); 3,8 s de uma sala para a outra | 2,4–3,1 s (tabela acima); 3,8 s de uma sala para a outra |
| Movimento reduzido | pose final imediata | quadro final, sem vídeo |

Jurídico e Obras no Leve (as tomadas começam na vista aérea do ângulo 0) agora **giram até lá passando pelas vistas
intermediárias** em vez de pular para a câmera padrão. Financeiro continua no estúdio (corte por desenho).

**Manutenções → Obras**: da base da zeladora, a câmera fecha na ponta do retalho do perfil I sobre a bancada (a chave
fica sobre o perfil, mais atrás: ela aparece na aproximação e sai do quadro no fechamento; o elo do corte é a seção do
perfil); o enquadramento relativo à ponta é o mesmo do close da viga da cobertura e a luz de trabalho vem
do mesmo lado do sol daquele close (refletor de tripé no claro, luminária de bancada no escuro). Corte seco para a viga
e recuo até a fileira coberta, como antes.

**Colisões** (`node scripts/cena360/colisoes.mjs`; esfera de folga em 26 direções, trecho entre quadros sem
atravessar nada, câmera sempre acima do piso; portas abrindo como na tomada): **45 trajetórias no formato do computador
e 45 no do iPhone em pé (`--formato retrato`), 0 problema** (saída local, fora do git: `saida/cena360/colisoes.json` e
`colisoes-retrato.json`). As câmeras do iPhone são outras (o pouso e a composição mudam com o quadro em pé) e só foram
conferidas na conferência final: ali, as 11 trajetórias que entram na base da zeladora passavam a 0,13 m do batente de
alumínio da porta (exigido 0,20) — a curva até o pouso em pé, mais para −Z, virava para o batente ainda dentro da
espessura da parede. Um ponto de entrada logo depois da parede, no eixo do vão (só no formato em pé), faz a câmera
atravessar a porta pelo meio; os vídeos em pé desse trecho e das duas ligações foram refeitos (o pouso não mudou).

| Trajetórias (computador / iPhone em pé) | Folga mínima (exigida) | Menor altura sobre o piso |
|---|---|---|
| Chegada à Administração (trecho comum) | 0,32 / 0,32 m (0,20) | 1,57 / 1,55 m |
| Chegada à base da zeladora (trecho comum) | 0,22 / 0,22 m (0,20) | 1,50 / 1,51 m |
| 24 arcos do modo leve (12 por sala) | > 2 m (0,20) | 7,5 m |
| 2 clipes sala → sala (sai de ré pela porta, arco por cima, entra na outra) | 0,22 / 0,22 m (0,20) | 1,50 / 1,51 m |
| 14 chegadas do 3D em alta: do fim do Explorar, da órbita em 3 ângulos, de dentro da outra sala e de duas vistas do Jurídico | 0,21 / 0,22 m (0,20) | 1,50 / 1,51 m |
| Fecho na bancada (Manutenções → Obras) | 0,18 / 0,16 m (0,06) | 0,78 m |
| Percurso a pé e Explorar (rodada 1, conferidos de novo) | 0,49 m (corpo) | olhos a 1,43–2,52 m |


## 3. Foco de leitura no pouso e Central

- **Quando acende**: só no pouso real (fim da tomada ou do clipe, sinal não interrompido) e com texto sobre a cena,
  inclusive no fim do Explorar (título da Central); durante a trajetória o render fica nítido. A camada acende já
  calibrada (véu, desfoque e polaridade daquele pouso); se a calibragem passar de 0,4 s, acende com o véu no teto do
  tema (nunca com o valor do pouso anterior), e os valores calibrados entram quando ela termina. Sem o quadro final
  para medir (não listado ou sem decodificar), fica no teto do tema. Interrupção: a conclusão anterior é descartada (nenhum foco ou
  dado do setor errado). Movimento reduzido: pose final e estado legível imediatos.
- **Título e dado na desaceleração**: no clique, os atalhos (Documentos, A classificar…; Chamados, Preventivas,
  Equipamentos) já entram e respondem; ordem, nome e dado ficam reservados e entram quando faltam ~0,8 s da trajetória
  (Leve: pelo tempo do último trecho de vídeo; 3D em alta: pelo próprio visor). No Leve, o teste automatizado exige o
  aviso com 0,5–0,85 s restantes; no 3D em alta foi medido à parte (script fora do repositório, Chromium sem GPU):
  0,7–1,1 s antes do fim — inclusive saindo de uma sala (antes, no 3D em alta, a saída curta pela porta avisava logo no começo e o
  título entrava no clique) e no fecho na bancada antes do corte para Obras. Financeiro (estúdio) e movimento reduzido:
  na hora.
- **Saída suave em todos os casos (~250 ms)**: ao girar, Explorar, trocar de setor ou voltar à Central, a camada
  (desfoque + véu) esmaece em ~250 ms. Na troca de setor e na volta à Central o palco único muda de pai (a tela nova o
  recebe), o que reiniciava o estilo e cortava a transição — a camada ia de 1 a 0 entre dois quadros, 20–40 ms depois
  de apagar. Agora a saída anota quando começou e de que opacidade e, reinserido o palco, retoma a mesma curva do
  ponto em que estava. O teste automatizado exige a saída entre 170 e 480 ms com valores intermediários; medido a cada
  quadro (à parte): 8 a 16 valores intermediários e 0 em 240–325 ms, com a máquina carregada (como o giro no lugar,
  250 ms); antes, 1 → 0 em 40 ms. O texto da tela seguinte entra pelo
  próprio mecanismo de chegada; o título antigo sai com a tela dele. Um gesto que não move a câmera só suspende o foco,
  que volta no fim do gesto. Movimento reduzido: sem transição.
- **Desfoque**: 3 a 5 px, **calibrado em cada pouso**: a base vem da largura da tela (3 / 4 / 5 px) e a calibragem
  soma ou tira até 1 px pela textura do fundo atrás do texto (energia de alta frequência: detalhe miúdo — janelas,
  grades — pede mais; fundo liso pede menos e a cena fica mais reconhecível) e meio pixel no tema escuro. A densidade
  de pixels da tela não entra na conta (o desfoque é em px CSS). Máscara elíptica ampla com bordas graduais, recortada
  ao palco (sem recorte retangular no canto do título). Quando o texto ocupa quase toda a largura do palco (iPhone em
  pé), a elipse — alta como o bloco de texto — cobriria o palco inteiro e desfocaria também o destino do olhar; ali a
  camada é uma faixa da largura do palco cujo degradê de 20 px termina 4 px acima da primeira linha: a faixa de cima,
  onde o pouso põe o assunto, fica nítida, e os lados coincidem com os do palco (sem canto). Entre o pouso e a camada
  acesa há até 0,4 s de calibragem (depois disso ela acende com o véu no teto do tema, como acima), e então os 250 ms
  de entrada.
- **Véu leve**: da cor de fundo do tema, 0 quando todas as linhas já passam e no máximo **26% (claro) / 28%
  (escuro)**, calibrado pelo quadro final do pouso (Leve) ou pelo próprio render (3D em alta).
- **Halo junto das letras**: a linha que o véu leve não resolve ganha um contorno da cor do véu **por trás do traço**
  e uma sombra curta, em quatro níveis (3 / 4 / 4,5 / 5 px de contorno). O alcance de cada nível foi **medido no
  navegador**: com a cena trocada por um cinza uniforme e o halo em todas as linhas dos cinco setores e da Central, nos
  dois temas, nas densidades 1 e 2 (computador) e 3 (iPhone), cada pixel do traço + faixa de 2 px — o mesmo
  recorte da medida de contraste — dá a parte de halo nele. A calibragem combina esses quantis medidos com as amostras
  do fundo de cada linha e escolhe o menor nível que dá o contraste. O modelo anterior não contava com o halo no
  texto pequeno ("texto: 0") e compensava com reforço local denso.
- **Reforço local pequeno**: só se, com o halo leve, ainda faltar contraste: uma correção de **no máximo 0,12** de alfa
  a mais, numa única elipse larga e muito suave sob as linhas que pedem, dentro da máscara principal (funde-se nela;
  nada com a forma da linha). Na grade abaixo: reforço em 12 de 60 pousos, no máximo 0,12; véu somado atrás de qualquer
  linha no máximo 0,37 (≤ 0,40). Na verificação da correção anterior (medida fora do repositório) o reforço entrava em
  cerca de 30 de 60 pousos, até 0,47 (0,62 somado, Financeiro no iPhone escuro), com manchas escuras atrás de
  "1 DE 5" (Administrativo, escuro, 1024) e "4 DE 5" (Manutenções, escuro, 1440); nesses recortes não há mais mancha.
- **Ordem do setor ("4 DE 5")**: com o contorno de 3–5 px, as letras pequenas, em maiúsculas espaçadas, viravam blocos
  escuros no iPhone escuro; o contorno do halo dessa linha passou a ser sempre de 1,5 px, em todos os aparelhos e
  temas, e a sombra curta faz o resto. A calibragem ainda escolhe para ela um nível do modelo de 3–5 px (o modelo não
  tem um nível de 1,5 px), então o nível anotado para essa linha não é o desenhado; o contraste dela é medido como
  desenhado e fica no alvo — é a menor folga da grade (abaixo).
- **Polaridade**: quando o fundo pede, o texto troca de polaridade (claro sobre véu escuro no tema claro; escuro sobre
  véu claro no escuro). Fica a do tema, a não ser que a invertida resolva mais linhas ou poupe véu, reforço e halo de
  verdade — p. ex. texto claro pequeno sobre a parede clara da Administração e da base da zeladora no tema escuro
  (invertida em 17 dos 60 pousos da grade).
- **Contraste medido junto das letras** (traço + 2 px, com e sem a cor do texto — o halo fica no fundo, porque é parte
  dele —, 5º percentil): título ≥ 3:1 e demais linhas, inclusive descrição, valores e alertas, ≥ 4,5:1 em **todos os
  60 pousos** da grade `scripts/dev/grade-leitura.mjs` (5 setores × claro/escuro × iPhone 390 × 844 e computador 820,
  1024, 1280, 1440 e 1920 px, modo leve; saída local em `saida/grade-leitura/`). Menor folga: "3 DE 5" do Jurídico no
  iPhone claro, 4,55 para 4,5. A camada em faixa entra nos 6 pousos do iPhone em que o texto ocupa a largura
  (Administrativo, Manutenções e Obras, nos dois temas). O teste automatizado (`leve-leitura2`) refaz 16 desses pousos a
  cada execução. Na densidade 2 (1280 px) e no 3D em alta (Administração e Manutenções, escuro) a medida foi feita só
  na verificação, fora do repositório.
- **Decisão — `backdrop-filter` também no Leve**, em vez de um quadro final já tratado (desfocado e com véu atrás do
  texto, gerado no render): (1) um caminho só nos dois níveis — o 3D em alta não tem quadro pronto, e o mesmo código
  calibra, posiciona e retira o efeito; (2) nenhum ativo a mais por tomada, tema e formato — o texto sobre a cena varia
  com o dado, a largura e o texto ampliado, e um quadro tratado teria de supor onde ele fica (erraria quando o dado muda
  ou quebra em mais linhas); (3) com a câmera parada a camada é composta uma vez e nada é redesenhado a cada quadro: o
  custo é o de um filtro estático, não o de uma animação.
- **Central**: os cinco cartões sem reticências e sem nada passando da borda de 360 a 1440 px (também 414 px, com a
  forma longa das pílulas), nos dois temas, inclusive com textos fictícios longos: o resumo quebra em mais linhas em
  vez de ser cortado, e no celular o cartão mostra a forma curta — Administrativo "até vencer em 27/12/2026" (o objeto
  do contrato só a partir de 760 px), Manutenções a situação do chamado (o local só a partir de 760 px); a chegada ao
  setor mostra o texto inteiro (objeto e fornecedor; local e situação). No celular a pílula de pendência ganhou uma
  linha própria sob o nome, e o resumo não passa mais por baixo dela (antes, "até vencer em…" cobria "1 contrato
  vencendo"; a 360 px, "Com nota pendente" cobria "3 notas pendentes"). O título "Central 360°" e o subtítulo, em
  repouso sobre a cena, ganharam um véu suave em volta das letras: ≥ 3:1 e ≥ 4,5:1 em 12 ângulos do giro, em pé e
  deitado (antes, no tema claro, o subtítulo chegava a 1,1:1 a 760 px e o título a 2,2:1). O número principal fica
  inteiro em todos (cartões estreitos de 760–1000 px com número de ordem acima do nome e fonte ajustada); uma informação de decisão por cartão; a faixa "Pede atenção" põe urgentes e vencidos primeiro e conta o
  "+N" pela largura (nada some no celular). Telas que terminam de carregar fora de ordem não trocam mais a chegada
  de setor (cada tela leva a sua).


## 4. Jurídico — seleção arquitetônica

- Silhueta derivada das peças de fachada da unidade (perímetro externo com as reentrâncias reais, sem linhas internas),
  recortada pelo que está na frente (blocos, coberturas das vagas e a própria saliência da escada); filete violeta que
  percorre a silhueta uma vez e estabiliza, brilho externo estreito, preenchimento translúcido com as janelas visíveis,
  entorno levemente esmaecido; parte escondida em tracejado com aviso discreto.
- Etiqueta "B3 · 204" afastada das janelas, recalculada com perspectiva, oclusão, tamanho da tela e ficha aberta.
- A ficha (lateral no computador, inferior no iPhone; painel lateral no celular deitado) mantém a unidade inteira na
  área livre — também nas pontas do lado da ficha e ao girar/estreitar a tela; altura ajustada ao conteúdo curto,
  histórico longo com expansão e rolagem.
- Só a nova unidade fica selecionada depois de uma troca; toque e busca equivalentes; acesso só do síndico.
- **Pilares da cobertura das vagas** na frente da unidade (1º pavimento, câmera baixa): não dividem a silhueta (uma
  peça, um filete) — a camada de seleção inteira (preenchimento, filete, brilho) é mascarada pelo desenho do pilar na
  tela, com 1 px de folga, também para o pilar logo ao lado da borda. O pilar fica com a cor da cena (diferença média
  0,0–0,8 em 0–255 com e sem seleção, também com pilares de 1,4 px no iPhone); antes ele aparecia como uma barra
  violeta entre dois filetes.
- No 3D em alta, a câmera da unidade fica dentro do lote (a 1,5 m do muro); nas unidades voltadas para a rua ela
  parava atrás do muro de divisa, que escondia os pavimentos de baixo. Quando precisa, a lente abre (até 72°) para a
  mesma moldura.
- Testado (Leve e 3D em alta, computador e iPhone): B3-204, as vizinhas 202 e 206, os fundos 203, uma sem histórico,
  as pontas 208/201 e o 1º pavimento (104 e B4-106, com pilares na frente).
- **Rótulos "Bloco N" na vista geral** (só no modo leve, como antes): nasciam no centro do telhado, sem conferir o que
  havia ali — no iPhone em pé o "Bloco 1" ficava sob a escolha Leve/3D (o toque ia para ela) e "Bloco 2" e "Bloco 3"
  se sobrepunham. Agora cada rótulo desliza para o ponto livre mais perto (de preferência ainda no telhado, senão sobre
  o próprio bloco, nunca sobre outro bloco), longe dos controles do palco, dos atalhos e, quando há lugar, do texto da
  chegada; a conta não depende da rolagem da página e o rótulo fica numa linha só. Conferido em 320 a 1440 px, em pé e
  deitado, nos dois temas, com a página rolada e redimensionada.
- Celular deitado e baixo (ex.: 750 × 342): a busca sobe para o alto do palco e cobria a linha "3 DE 5" da chegada;
  ali a chegada começa no nome do setor.


## 5. Testes e conferências

**Automatizados** (`npm test`, Supabase local com dados fictícios): **150 de 150** — unidade 35, regras de acesso no
banco/Storage 19, funções 14, ponta a ponta no navegador 77, migração 5. Entre os de ponta a ponta, os desta rodada:

| Arquivo | O que confere |
|---|---|
| `tests/e2e/salas360.test.mjs` (9) | Leve, nas duas salas, a partir de 4 ângulos da órbita: gira só até o início de arco mais próximo e emenda arco + trecho comum; troca de destino no meio do arco sem mostrar nada do destino abandonado; sala → sala pela ligação, sem órbita; toque duplo e volta à Central no meio do caminho; movimento reduzido; ações por perfil antes de a cena parar; atalhos com os vídeos e quadros do modo leve atrasados 6 s; 3D em alta de 4 ângulos (1º quadro a < 2 m da pose de partida, porta abrindo, pouso na sala, saída pela porta, troca no meio do caminho sem atravessar parede); velocidade contínua nas emendas |
| `tests/e2e/leve-leitura2.test.mjs` (6) | emenda sem furo e quadro final só no pouso; troca no meio do arco congela e dissolve; ligação sala → sala; contraste junto das letras em 4 setores × computador/iPhone × claro/escuro; camada acesa já calibrada; saída suave na troca de setor e na volta à Central |
| `tests/e2e/leitura.test.mjs` (6) | foco no fim do Explorar e o giro que o retira; dado que chega depois do pouso; cartões da Central de 760 a 1000 px sem nada passando da borda e, no Financeiro e em Obras, sem reticências; os cinco cartões em 360, 390, 414, 760, 1000 e 1440 px, nos dois temas, com textos fictícios longos: sem reticências, sem texto sobre a pílula nem pílula cortada, título e subtítulo legíveis; faixa "Pede atenção" |
| `tests/e2e/juridico-selecao.test.mjs` (8) | Leve e 3D em alta, computador e iPhone: vizinhas, fundos, pontas, 1º pavimento, sem histórico; histórico longo; girar/estreitar com a ficha aberta; pilares na frente da unidade (máscara, uma peça só); tema escuro e movimento reduzido; portaria sem acesso |

**Conferências medidas**

- **Colisões**: 45 trajetórias × 2 formatos (computador e iPhone em pé), 0 problema (§2).
- **Emendas do modo leve**, quadro a quadro nos 4 temas/formatos (`scripts/dev/conferir-emendas.mjs`): **272
  emendas, nenhum salto de câmera** (deslocamento 0 px em todas). Nas 220 das salas — órbita × 1º quadro de cada arco,
  fim do arco × trecho comum, fim do trecho comum × repouso, as duas ligações sala → sala nas duas pontas e o 1º quadro
  do fecho na bancada — a diferença média fica entre 1,6 e 5,1 em 0–255 (ruído de amostragem). Nas outras 52 (último
  quadro × repouso de todos os demais trechos: Jurídico, Obras, Explorar, Financeiro, fecho), entre 1,8 e 6,9: as cinco
  acima de 6 são trechos noturnos `juridico-ir-*` da rodada 1 no tema escuro, diferença de brilho/ruído (vídeo com
  menos passadas × repouso em resolução cheia), sem deslocamento — pela diferença depois de alinhar, a medida que o
  script usa para marcar "acima do limite", são seis (todas `juridico-ir-*` escuro) e ele as marca; o app passa do último quadro ao repouso com uma
  dissolução de 0,25 s. Esta conferência pegou um salto real depois da troca do pouso em pé da Administração (a
  ligação Administração → Manutenções ainda partia do pouso antigo), refeito.
- **Renders do modo leve**: completos nos 4 temas/formatos (claro/escuro × paisagem/retrato) — por formato, 24 arcos,
  os 2 trechos comuns, as 2 ligações sala → sala e o fecho na bancada, todos refeitos depois da última mudança de
  câmera. As 60 vistas da órbita são da rodada 1 (a câmera da órbita não mudou; a vista 00, de repouso, foi refeita):
  foram feitas antes dos interiores e dos refinos desta rodada, que não aparecem do alto, e a emenda órbita × 1º
  quadro de cada arco (renderizado com a cena nova) confere sem salto, com diferença média de 1,6 a 5,1. Os arcos e as ligações não têm mais pôster nem repouso próprios (são quadros que o app já
  tem na tela): 112 arquivos a menos.
- **Contraste do texto no pouso**: grade de 60 pousos (§3), 0 linha abaixo do alvo; menor folga 1,01× ("3 DE 5",
  Jurídico, iPhone claro).
- **Tempos** (gravações abaixo, Chromium sem GPU, modo leve, tema claro, do clique na Central girada; no 3D em alta
  não foram medidos — sem GPU ele não é representativo):

| | Primeiro movimento | Controles respondendo | Pouso legível (foco aceso) |
|---|---|---|---|
| Computador 1440 × 900 — Administrativo / Manutenções | 116 / 82 ms | 194 / 120 ms | 3,1 / 3,2 s |
| iPhone 13 emulado — Administrativo / Manutenções | 119 / 89 ms | 189 / 116 ms | 2,9 / 3,3 s |

- **Verificação independente** (processo; os registros ficaram fora do repositório): cada correção desta rodada passou
  por um segundo agente encarregado de provar que ela não estava resolvida. Ele reprovou — e foi corrigido e
  verificado de novo — o título que no 3D em alta entrava no clique ao sair de uma sala, a saída do foco que ainda
  cortava na troca de setor, o reforço de contraste que deixava manchas atrás de "1 DE 5"/"4 DE 5", e os pilares que
  dividiam a silhueta e ficavam violetas. Uma conferência final, item a item contra o pedido, apontou a caixa da
  Administração sob o desfoque no iPhone, o contorno em blocos na ordem do setor e afirmações deste relatório sem base
  ou com números que não batiam; tudo isso foi corrigido aqui. Uma segunda conferência, com três agentes independentes
  (os números deste relatório contra os arquivos; a prévia servida, aberta como o síndico no computador e no iPhone; a
  privacidade e as restrições do pedido), achou e levou a corrigir: as câmeras do iPhone que passavam rente ao batente
  da porta da base da zeladora (não conferidas antes, §2), a borda de baixo da caixa da Administração ainda no
  degradê da faixa, os rótulos "Bloco N" sob a escolha Leve/3D e sobrepostos, o cartão do Administrativo com texto
  sobre a pílula e reticências, o subtítulo e o título da Central abaixo do contraste em repouso, o selo fixo da prévia
  cobrindo conteúdo, o topo da página de entrada pouco legível no iPhone claro, a Inter fora do `package.json`, o
  texto das licenças e uma dúzia de frases imprecisas deste relatório. As correções de interface passaram por um
  verificador próprio, que reprovou a primeira versão (rótulos que dependiam da rolagem da página; pílula cortada a
  414 px; subtítulo a 4,3:1 com o celular deitado) — corrigidas e conferidas de novo. A suíte completa pegou ainda
  um toque perdido nos toques rápidos de troca de setor (1 em 4 a 8 repetições): quando a troca de tela acontecia
  entre o pressionar e o soltar, os dois caíam em botões diferentes (o da tela que sai e o da que entra) e o navegador
  não gerava o clique. Os botões ‹ › agora são os mesmos elementos de uma tela para a outra; 16 de 16 repetições
  certas depois. Nenhuma credencial, link do
  Drive, caminho privado nem dado real foi achado na prévia; as senhas das contas de teste locais (fictícias, só no
  banco local, recusadas no projeto remoto) continuam no código de teste, por escolha.

**Gravações e comparações** (na página de entrada da prévia):

- `salas-computador-claro.mp4` (1440 × 900) e `salas-iphone-claro.mp4` (iPhone 13, 390 × 664 pt), em tempo real:
  Central girada → clique direto em Administrativo → arco, corredor, porta abrindo, pouso legível → ação Contratos;
  Central girada para o outro lado → Manutenções (antiga TELECOM) → poste de globo, porta, pouso na bancada → ação
  Equipamentos; Jurídico: B3 · 204 e B3 · 203 (fachada dos fundos) pela busca.
- Quadro de leitura, versão anterior × atual, mesmo pouso: 4 setores × computador/iPhone × claro/escuro, com recorte
  ampliado do texto.
- Seleção B3 · 204 e B3 · 203 (face oposta), anterior × atual, computador/iPhone × claro/escuro.
- Dados fictícios em tudo; nenhum dado real de ocorrência.

**Lista do pedido**: modo leve e 3D em alta, temas claro e escuro, movimento reduzido, toque duplo de destino e volta
durante uma órbita (testes acima); "Ir à Central", "Voltar à exploração" e navegação por teclado preservados
(`tests/e2e/central360.test.mjs`); primeiro e último quadros dos clipes (emendas); texto nítido durante e depois do
pouso — por construção, não por medida: o texto, os atalhos e os marcadores são HTML por cima da camada, e o
`backdrop-filter` desfoca só o que está atrás dela; continuidade do destaque (seleção do Jurídico nos dois níveis, ao
girar e estreitar); tempo até os controles responderem (tabela); controles com ativo visual atrasado (teste com os
vídeos e quadros do modo leve atrasados 6 s: os atalhos aparecem e levam à seção mesmo assim).

## 6. Aparelhos e emuladores usados

- Chromium do Playwright, sem tela e **sem GPU** (WebGL por software, SwiftShader), em Linux.
- Computador emulado: 1920 × 900, 1440 × 900, 1280 × 900 e 1280 × 860 (também com densidade 2), 1024 × 768, 820 e
  800 px de largura, e redimensionamentos 1440 → 700 px.
- iPhone 13 emulado (Playwright, densidade 3; densidade 2 nas comparações antes/depois): 390 × 664 (Safari com
  barras) e 390 × 844; rotação para 750 × 342 e 844 × 390. As gravações do iPhone saem no tamanho da tela em pontos (390 × 664): sem GPU, o Chromium não grava nos
  pixels do aparelho.
- Temas claro e escuro; movimento reduzido emulado (`prefers-reduced-motion: reduce`).
- **Nenhum iPhone físico nem Safari/WebKit** foi testado: os tempos e a fluidez em aparelho real não foram medidos. No
  3D em alta, este Chromium sem GPU leva ~0,5 s por quadro logo depois de uma troca de tela, então a suavidade das
  transições ali só pode ser conferida num aparelho com GPU. A retomada da saída suave do foco usa a Web Animations
  API (Safari 13.1 ou mais novo), não testada no Safari.

## 7. O que ficou parcial ou de fora

| Item | Situação |
|---|---|
| Trajetória de ~2 s (Administrativo) | 2,4–3,1 s (§2): mais curta, a passagem pelo corredor fica vertiginosa |
| Troca rápida de destino no modo leve | o trecho em curso congela e dissolve para a nova chegada (a partir da vista da órbita), sem nada do destino abandonado; não retoma da pose exata do quadro visível, que só o 3D em alta conhece |
| Sombras de contato sob as coberturas das vagas no plano geral | não mexidas (os refinos ficaram nos planos próximos novos, §1) |
| Medidas no 3D em alta | medidos à parte e sem GPU: o aviso de desaceleração (0,7–1,1 s antes do fim) e o contraste em 2 pousos; os tempos da tabela do §5 e a suavidade das transições não foram medidos nele |
| Aparelho real | nenhum iPhone físico nem Safari (§6) |
| Gravação do iPhone | 390 × 664 pontos (o Chromium sem GPU não grava nos pixels do aparelho) |
| Prévia | arcos a cada 60° e bibliotecas pelo jsDelivr (limite de 512 arquivos; "Onde abrir") |
| Assunto de chamado muito longo | o assunto do chamado urgente (1ª frase da descrição) ainda é cortado em 72 caracteres com "…", no cartão de Manutenções e na chegada (regra antiga de `chamados.js`, não mexida); com os dados fictícios atuais ele cabe inteiro |
| Cartões no celular | a forma curta tira do cartão o objeto do contrato e o local do chamado (ficam na chegada ao setor e no computador), para a primeira tela do iPhone continuar mostrando os cinco cartões |
| Navegadores sem subgrid (Safari < 16, Chrome < 117) | a pílula de pendência continua posta sob o nome; o resumo reserva a altura dela (o cartão fica ~24 px mais alto) para não passar por baixo |
| Texto ampliado a 200% no iPhone | o nome do setor ainda encosta no número principal em alguns cartões (já era assim; ficou melhor: sem reticências) |
| Rótulos "Bloco N" no 3D em alta | não existem (só no modo leve, como antes); no 3D em alta a busca e o toque na fachada continuam valendo |

## 8. Referências físicas que ainda faltam

| Falta | Onde pesa | O que resolve |
|---|---|---|
| Foto atual da mobília da Administração (o layout veio do modelo do síndico, sem foto) | cores, materiais e medidas finas dos móveis | uma ou duas fotos da sala de dentro (da porta e do fundo) |
| Foto da bancada e das ferramentas da base da zeladora (ambientação provisória) | pouso de Manutenções e o fecho na bancada | fotos da bancada, do painel e das prateleiras |
| Largura da janela da Administração (foto/tabela 0,99 × desenho 1,50) e altura da janela da Telecom (0,77 × 1,00 × ~0,90) | fachadas do corredor e da faixa leste | medição no local |
| Degrau na porta da Administração (0,10 na F08 × mesmo nível na F01) | soleira e piso interno | medição no local |
| Sentido da porta da Telecom: a obra abre para dentro, as pranchas para fora | (seguida a obra) | — confirmar na visita |
| Painéis de LED da Telecom: o projeto tem 2 pontos, a foto mostra 1 painel | luz interna | foto do forro |
| Dimensões das placas e do quadro QDCP-2 (estimadas pela foto) | detalhes do pouso | medição no local |
| Posição exata dos postes baixos de globo (há foto; posição estimada) — um deles é o marco do caminho até a base da zeladora | percurso de Manutenções | foto aérea ou medição |
| Vídeos do drone (DJI Mini 5 Pro) | coberturas, telhados, cores e trajetórias aéreas | os vídeos |

