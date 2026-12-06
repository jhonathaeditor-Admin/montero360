# Central 360° — relatório de entrega (desenvolvimento)

Branch `claude/central-360`. Nada foi publicado em produção nem contratado. Demonstração com dados fictícios.

## 1. Onde abrir

- **Prévia navegável** (sem servidor; respostas gravadas de um banco local com dados fictícios; nada é gravado):
  https://claude.ai/artifact/KkZwhcV8RPVRehwf4Z22La — página privada (só o dono abre até compartilhar). A entrada tem
  “Abrir a Central”, os renders mestres, as gravações e a câmera C. Montada por `node scripts/dev/previa360.mjs`. Na
  prévia o 3D em alta gera as texturas no navegador (o visualizador não serve os pacotes `.bin`), por isso anuncia
  1,0 MB em vez de 1,8/4,1 MB.
- **App de desenvolvimento** (Supabase local): `supabase start`, `npm run mes-ficticio`, `npm run dev`, abrir
  http://127.0.0.1:8360/v2/ e entrar como `sindico.teste` (senha de teste em `scripts/dev/ambiente.mjs`). A página
  inicial já é a Central 360°.
- **Renders usados pelo app (modo leve)**: `v2/cena/leve/<claro|escuro>/<retrato|paisagem>/` — órbita (60 vistas),
  vídeos das tomadas (`*.mp4`), primeiro e último quadro (`*-inicio.webp`, `*-final.webp`); índice em
  `v2/cena/manifesto.json`. 3D em alta em `v2/cena/alta/`.
- **Mestres de inspeção**: `docs/entrega/mestre-4k-<tema>.jpg` (3840 × 2160) e `mestre-vertical-<tema>.jpg`
  (1080 × 1920); os PNG originais ficam em `saida/cena360/mestres/` ao rodar o render.
- **Gravações curtas**: `docs/entrega/central360-iphone-claro.mp4` (27 s) e `central360-computador-claro.mp4`
  (roteiro com tempos no `.json` ao lado): giro, entrada direta no Financeiro, gesto lateral até o Jurídico, busca da
  B3-204 com a ficha, Manutenções → Obras. Câmera C: `docs/entrega/percurso-claro.mp4`.
- **Cena-mestre**: código em `v2/js/cena/` (fonte editável) + `node scripts/cena360/exportar-glb.mjs` →
  `saida/cena360/mestre/spazio-montero.glb` (metros, 99 malhas, 17 câmeras nomeadas A–E). Reprodução completa em
  `docs/CENTRAL-360.md`.
- **Prancha privada de conferência**: `saida/fontes-privadas/conferencia/prancha-claro.html` (fora do Git; entregue
  só ao síndico).

## 2. Modelado

Por zona (fontes entre parênteses; F01–F08 = pranchas do projeto arquitetônico assinado de 23/11/2018, FOT = fotos de
2023, SIN = informação do síndico, VAG = app de vagas):

- **Terreno e circulação**: poligonal do lote e relevo pelas 47 cotas (F01); pisos da implantação como polígonos com
  material e nível (F01 + FOT); meios-fios, degraus, rampas e guias rebaixadas (F01); passeio público em faixas
  0,70 / 1,50 / grama / 0,50 com faixa tátil (F01 + FOT); travessias e zebrado (F01 + FOT).
- **Acessos**: muros com alturas da F01 e acabamentos das fotos; guarita e pórtico (F07); portões de ripas, cancela,
  portinhola do GLP (F01 + FOT).
- **Garagens**: 256 vagas (app de vagas conferido sobre a F01), 2 vagas que faltavam no app (visitante 3, carga e
  descarga — F01); cobertura de todas as fileiras (existência confirmada pelo síndico; perfis e telha provisórios).
- **Lazer**: piscinas adulta e infantil, deck, borda de granito, gradil 1,10 com portão, ducha, playground (F01 + F08
  + FOT).
- **Áreas técnicas**: salão, apoios, telecom, lixo, GLP, gerador, caixa d’água aflorada, bombas, bicicletário, reúso
  (F01 + F07/F08 + FOT).
- **Blocos**: contorno real do pavimento, vãos da Fachada 01 (F04/F06), fundos pela planta, níveis dos cortes,
  varandas e loggias da T01/02, pátios da T03/04, núcleo até +27,60 e para-raios (F03–F06); rotação pelo mapa chave
  (F02); cores e molduras pelas fotos de 2023.
- **Unidades**: 256, com bloco, pavimento, final, face e posição (F03/F05, F02, F01 quadro APTO × VAGA).
- **Paisagismo**: vegetação e postes só onde as fotos mostram (provisório).

Cobertura da cena: 86 itens — 53 confirmados, 32 provisórios, 1 sem fonte (mapa na prancha privada).

### Câmeras com função (briefing 4B)

| Câmera | Onde | Situação |
|---|---|---|
| A — aérea de orientação | `orbita` t = 0, composições próprias para retrato e paisagem | no app e nos mestres |
| B — órbita 360° | `orbita` t 0..1; 60 vistas no leve, giro livre no 3D em alta | no app; sem salto 359° → 0° |
| C — percurso a pé | `percurso`: portão de pedestres → guarita → travessia → passeio do muro → portão da piscina | vídeo de inspeção; colisões testadas |
| D — garagem, lazer, área técnica | repouso de Obras (fileira F18), vistas da prancha, câmeras `cam-D-…` no GLB | quadros legíveis de cada zona |
| E — fachada selecionável e corte Manutenções → Obras | Jurídico por bloco e face; close no metal → viga → fileira | no app |

Colisões (`node scripts/cena360/colisoes.mjs`): percurso de 41,9 m com os olhos a 1,43–1,60 m do piso, folga mínima
do corpo 0,49 m, nada acima da cabeça a menos de 0,5 m, nenhum passo atravessando geometria. O fim do Explorar é uma
câmera baixa (2,1–2,5 m do chão), sem colisões.

## 3. Medições

### Leve × 3D em alta na mesma câmera (`node scripts/dev/comparar360.mjs`)

Captura da cena do app sem a interface, primeiro no modo leve (quadro pré-renderizado) e depois no 3D em alta, no
mesmo lugar. Chromium com WebGL por software, tema claro.

| Caso | Palco | Deslocamento | Correlação de bordas | Luminância média (leve × alta) | R − B (leve × alta) |
|---|---|---|---|---|---|
| Central, computador | 1148 × 630 | 0 px | 0,994 | 136,0 × 134,9 | 6,5 × 7,7 |
| Central, iPhone 13 emulado | 390 × 536 pt | 0 px | 0,979 | 129,1 × 127,7 | 0,1 × 1,6 |
| Obras (fileira coberta) | 1148 × 522 | 0 px | 0,992 | 90,8 × 91,3 | −10,8 × −11,3 |
| Jurídico (volumetria) | 1148 × 522 | 0 px | 0,996 | 140,6 × 138,9 | 9,7 × 10,7 |

A primeira rodada mostrou desvios de 5 a 29 px nos setores: o 3D em alta enquadrava para a proporção do palco, e o
quadro leve é uma imagem 3:4 ou 16:9 recortada pelo CSS. O visor passou a calcular as tomadas na proporção da imagem
e a aplicar o mesmo recorte; as folhas lado a lado ficam em `saida/comparacao-360/`.

### Abertura, giro, Explorar e 3D em alta (`node scripts/dev/medir360.mjs`)

Chromium (Playwright) sem GPU, WebGL por software; servidor de desenvolvimento sem compressão; cache desligado.
**Não equivale a um iPhone físico, que não foi testado.**

| Aparelho | Rede | CPU | 1º quadro da Central | Bytes até ele | Toque → nova vista | Giro arrastado | Explorar (toque → vídeo) | 3D em alta (Baixar → cena) |
|---|---|---|---|---|---|---|---|---|
| iPhone 13 emulado (390 × 664) | 4G lenta (150 ms, 1,6 Mbps) | 4× mais lenta | 4,5 s | 693 KB | 6 ms | 60 qps, maior intervalo 33 ms, 30 vistas | 1,5 s | 15,9 s, 1,86 MB |
| iPhone 13 emulado | Wi-Fi (20 ms, 30 Mbps) | 4× mais lenta | 0,6 s | 729 KB | 7 ms | 60 qps, 17 ms, 30 vistas | 0,6 s | 10,4 s, 1,86 MB |
| Computador 1440 × 900 | sem limite | sem limite | 0,16 s | 722 KB | 1 ms | 60 qps, 17 ms, 30 vistas | 0,56 s | 9,0 s, 4,17 MB |

Antes desta rodada o primeiro quadro na 4G lenta levava 7,2 s (1,21 MB): JSZip e pdf-lib (≈ 520 KB) eram baixados na
abertura e agora só vêm quando uma entrega é gerada. O tempo do 3D em alta aqui é dominado pela renderização por
software; num aparelho com GPU deve ser menor, mas isso não foi medido.

### Testes

- Unidade 21/21, regras do banco 19/19, funções 14/14, migração 5/5, ponta a ponta 42/42 (Playwright, iPhone e
  computador), mais o fechamento (ZIP/PDF) depois do carregamento sob demanda.
- Renders: 60 vídeos conferidos (quadros e cadência 24/s), 15 tomadas e 9 poses do Jurídico por tema e formato.
- Prévia: aberta no visualizador de artefatos — Central no modo leve e busca da B3-204 com o histórico fictício, sem
  erros; o 3D em alta foi conferido na prévia servida localmente.

## 4. Pendências e a fonte que resolve cada uma

| Pendência | Situação no modelo | Fonte que resolve |
|---|---|---|
| Cobertura das vagas: altura livre, módulo dos pilares, perfil e telha | existência confirmada; dimensões provisórias | foto atual ou vídeo do drone; projeto da cobertura, se houver |
| Fundos dos blocos (sem elevação desenhada) | janelas pela planta (rótulos JC) | fotos dos fundos ou vídeo do drone |
| Cores e materiais das fachadas | cores medidas nas fotos de 2023 | fotos atuais com referência de branco ou o memorial de acabamentos |
| Empenas T03/04: janela 180 × 120 (elevação) × JC18 (planta); térreo P14 × janela | segue a elevação | fotos das pontas |
| Nível do térreo da T02 (580,25 × 580,50) | 580,50 | levantamento ou prancha de implantação revisada |
| Altura da caixa d’água aflorada e da casa de bombas | 4,20 / 2,40 estimadas | corte da F08 ou medição no local |
| Muros: F01 diz 1,90; as fiadas na foto sugerem ~2,6 | 1,90 (F01) | medição no local |
| Telhado do salão: F07 em 2 águas × foto em 1 água | foto | foto atual/drone |
| Larguras das ruas | provisórias | levantamento da via ou prancha de arruamento |
| Vegetação, postes e luminárias (tema escuro) | onde as fotos mostram | levantamento paisagístico, fotos atuais ou drone |
| Canteiro central do estacionamento depois das coberturas | estado de 2023 | foto atual |
| Topo das torres (telhado, barrilete) | pela planta de cobertura | drone (vista alta) |
| Portões: tipo de abertura e altura | modelados fechados, 2,20 provisório | foto ou medição no local |
| Desempenho em iPhone físico | não testado | teste no aparelho (Safari) com a prévia |

Nenhuma fachada ou altura foi apresentada como medição de drone: os vídeos do DJI Mini 5 Pro ainda não foram
fornecidos. Quando chegarem, refinam materiais, vãos, coberturas e trajetórias sem mudar os ids de áreas e unidades.

## 5. Limites do ambiente

- Sem Blender utilizável (a execução foi bloqueada) e sem GPU: a cena-mestre é procedural em three.js e o render é
  por acumulação no Chromium sem tela. O resultado é reproduzível (`docs/CENTRAL-360.md`).
- Medições feitas no Chromium com WebGL por software, iPhone 13 emulado: não equivalem a um iPhone físico, que não
  foi testado.
- O site de referência de movimento não estava acessível deste ambiente; os movimentos são originais.
