# Central 360° — rodada 2: órbitas até as salas, foco de leitura e seleção do Jurídico

Branch `claude/central-360` (revisão de desenvolvimento). **Nada foi publicado em produção** nem contratado. A versão
anterior fica preservada para comparação: branch `claude/central-360-r1` (commit 5047b63) e a prévia antiga
(https://claude.ai/artifact/KkZwhcV8RPVRehwf4Z22La), que não foi alterada. Demonstrações com dados fictícios; nenhum
dado real de ocorrência aparece nas gravações, capturas ou na prévia.

<!-- ONDE-ABRIR -->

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

| | 3D em alta | Leve |
|---|---|---|
| Partida | a pose atual, qualquer que seja (com o zoom/deslocamento da pessoa absorvido em 0,1 s) | a vista da órbita na tela: gira até o início de arco pré-renderizado mais próximo (00, 05, …, 55 — no máximo 12°, ~0,15 s) |
| Arco | calculado na hora | 12 arcos por sala, um por início, renderizados com a mesma conta |
| Trecho comum | calculado | um vídeo por sala, emendado no fim do arco sem dissolver (dois vídeos: o seguinte já carregado e parado no 1º quadro) |
| De outro setor | parte de onde a câmera está | dissolve curto do quadro do setor para a vista da órbita de onde a pessoa saiu, e segue |
| Troca rápida de destino | retoma da pose visível e descarta a anterior; toque duplo na mesma sala continua o caminho; de dentro de uma sala para outro lugar, sai antes de ré pela porta | cancela o vídeo em curso e começa a nova chegada; nada do destino anterior acende |
| Duração | ~2,0 a 2,6 s (arco 0,4–1,1 s + aproximação 1,4 s); entre as duas salas ~2,9 s | a mesma |
| Movimento reduzido | pose final imediata | quadro final, sem vídeo |

Jurídico e Obras no Leve (as tomadas começam na vista aérea do ângulo 0) agora **giram até lá passando pelas vistas
intermediárias** em vez de pular para a câmera padrão. Financeiro continua no estúdio (corte por desenho).

**Manutenções → Obras**: da base da zeladora, a câmera fecha na ponta do retalho do perfil I sobre a bancada, com a
chave sobre a porca; o enquadramento relativo à ponta é o mesmo do close da viga da cobertura e a luz de trabalho vem
do mesmo lado do sol daquele close (refletor de tripé no claro, luminária de bancada no escuro). Corte seco para a viga
e recuo até a fileira coberta, como antes.

<!-- COLISOES -->

## 3. Foco de leitura no pouso e Central

<!-- LEITURA -->

## 4. Jurídico — seleção arquitetônica

<!-- JURIDICO -->

## 5. Testes e conferências

<!-- TESTES -->

## 6. Aparelhos e emuladores usados

- Chromium do Playwright, sem tela e **sem GPU** (WebGL por software, SwiftShader), em Linux.
- Computador emulado: 1440 × 900, 1280 × 860, 1024 × 768, 800 × 1000 e redimensionamentos 1440 → 700 px.
- iPhone 13 emulado (Playwright, DPR 3): 390 × 664 (Safari com barras) e 390 × 844; rotação para 750 × 342 e 844 × 390.
- Temas claro e escuro; movimento reduzido emulado (`prefers-reduced-motion: reduce`).
- **Nenhum iPhone físico nem Safari/WebKit** foi testado: os tempos e a fluidez em aparelho real não foram medidos.

## 7. Referências físicas que ainda faltam

| Falta | Onde pesa | O que resolve |
|---|---|---|
| Foto atual da mobília da Administração (o layout veio do modelo do síndico, sem foto) | cores, materiais e medidas finas dos móveis | uma ou duas fotos da sala de dentro (da porta e do fundo) |
| Foto da bancada e das ferramentas da base da zeladora (ambientação provisória) | pouso de Manutenções e o fecho na bancada | fotos da bancada, do painel e das prateleiras |
| Largura da janela da Administração (foto/tabela 0,99 × desenho 1,50) e altura da janela da Telecom (0,77 × 1,00 × ~0,90) | fachadas do corredor e da faixa leste | medição no local |
| Degrau na porta da Administração (0,10 na F08 × mesmo nível na F01) | soleira e piso interno | medição no local |
| Sentido da porta da Telecom: a obra abre para dentro, as pranchas para fora | (seguida a obra) | — confirmar na visita |
| Painéis de LED da Telecom: o projeto tem 2 pontos, a foto mostra 1 painel | luz interna | foto do forro |
| Dimensões das placas e do quadro QDCP-2 (estimadas pela foto) | detalhes do pouso | medição no local |
| Vídeos do drone (DJI Mini 5 Pro) | coberturas, telhados, cores e trajetórias aéreas | os vídeos |

