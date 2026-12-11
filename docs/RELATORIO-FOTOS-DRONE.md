# Relatório — revisão do Montero360 pelas fotos de drone (ensaio de 08/12/2026)

Branch `claude/central-360-fotos` (a partir de `dba7ab8`, fim da rodada 2). **Nada foi publicado em produção.** A
prévia navegável (artefato do claude.ai, com dados fictícios) foi atualizada com esta revisão, a pedido do síndico —
ver "Prévia" no fim. As fotos reais não saíram do Mac: o repositório (público) e a prévia só recebem dados derivados
(poses, medidas, cores, polígonos) e renders do modelo. Detalhes técnicos em `docs/FOTOS-DRONE.md`.

## O que foi feito

1. **Inventário e revelação** das 327 fotos DNG (15 sequências, 13 min de voo às 06h), com um só balanço de branco,
   exposição normalizada e JPEG sem metadado nenhum (sem GPS, câmera nem data).
2. **Fotogrametria local** (COLMAP no Mac, sem serviço externo): piloto com 102 fotos, depois as 327 — todas
   registradas num só modelo, 309 mil pontos, reprojeção média 0,81 px.
3. **Alinhamento às plantas** com 8 pontos estáveis (4 blocos + 4 prédios comuns); **conferência fora do ajuste**
   pelas quatro divisas do lote: desvios de +0,04 / −0,23 / −0,42 / +0,05 m (rms 0,24 m). Rotação 18,62° contra
   18,667° documentados. IDs de bloco, pavimento e unidade preservados.
4. **Correções do modelo** (tabela completa em `docs/FOTOS-DRONE.md`): coberturas brancas; cobertura contínua sobre
   F03–F14; fibrocimento e platibanda com a cor medida; placas solares só nos Blocos 1 e 4; corredor viário a leste
   (a Rua Almerinda é a primeira pista dele) e a avenida da frente terminando nele; conjunto vizinho a oeste (8 torres
   na mesma tipologia, 12 coberturas), galpão ao sul, gramados e terra exposta em volta; tinta da fachada menos
   amarelada; céu encoberto tipo CIE para a comparação.
5. **Mapa de cobertura**: no lote, 50,5% reconstruído pelas fotos, 49,5% visto (superfícies lisas), 0% sem foto;
   todas as faces e telhados dos blocos e todas as áreas comuns confirmados; 3 pisos sob coberturas (F04, F14, F24)
   ficam pela planta. `docs/fotos-drone/cobertura-mapa.png`.
6. **Prova de câmera casada** em 8 fotos (de cima, oblíqua geral, frente, fundos, acesso da garagem ×2, área comum,
   oblíqua baixa): FOTO | 3D ANTERIOR | 3D REVISADO na mesma câmera, com medidas que separam câmera (≤ 0,3°),
   geometria (o que falta no modelo caiu em todas as vistas) e luz (variação de até ~1 EV entre fotos do mesmo voo).
7. **Integração**: cena revisada no 3D em alta (pacote e texturas refeitos) e no modo leve (re-render completo, ver
   abaixo); recorte do Jurídico estendido às torres vizinhas nas vistas pelos fundos; máscaras de seleção das unidades
   com os mesmos pilares do modelo.

## Prova de câmera casada — números (quadro 1280 × 720)

"Falta" = distância média (px) das bordas da foto à borda mais próxima do render, dentro do lote (o que a foto tem e o
modelo não). "Câmera" = deslocamento global entre os dois mapas de bordas.

| Câmera | O que mostra | Falta — anterior | Falta — revisado | Câmera (px) |
|---|---|---|---|---|
| S13:0 | de cima, o lote inteiro | 6,62 | **4,57** | +1,9 / −0,1 |
| S11:15 | oblíqua de conjunto (127 m) | 5,93 | **2,63** | +0,5 / −0,1 |
| S05:12 | frente (avenida) | 10,36 | **7,45** | +3,0 / −0,8 |
| S02:36 | fundos | 8,40 | **4,69** | −6,8 / −1,4 |
| S14:5 | acesso da garagem | 8,29 | **7,04** | +3,0 / +1,7 |
| S14:10 | garagem e blocos | 9,67 | **5,56** | +3,3 / −6,0 |
| S05:3 | área comum e piscina | 4,73 | **3,70** | +2,1 / −2,7 |
| S04:33 | oblíqua baixa pelo corredor | 6,17 | **4,02** | +0,4 / −3,3 |

No quadro inteiro (com o entorno), a melhora é maior: S11:15 19,8 → 12,1 px; S02:36 25,8 → 20,3; S14:10 12,7 → 5,8.

## De volta ao Montero360

A Central 360° continua sendo a tela inicial. Leve e Alta saem da mesma cena-mestre, com a mesma transformação e as
mesmas câmeras.

| Item | Resultado |
|---|---|
| 3D em alta | pacote e texturas refeitos: 4,37 MB no computador, 1,99 MB no celular |
| Modo leve | re-render completo, 5.488 quadros nos dois temas (3 h 40 min), manifesto com as poses reescrito |
| Mestres | 3840 × 2160 e 1080 × 1920, temas claro e escuro (`saida/cena360/mestres/`; JPEG em `docs/entrega/`) |
| Órbita + aproximação | 12,5 s sem corte, paisagem 1280 × 720 e retrato 540 × 720, nos dois temas |
| Colisões das câmeras | 45 trajetórias em paisagem e 45 em retrato: 0 problema; nenhuma câmera dentro do entorno novo |
| Emendas do leve (inclui 359° → 0°) | 272 medidas, nenhum salto de câmera; 5 trechos noturnos do Jurídico com diferença de ruído 6,1–7,1 (rodada 2: 6), cobertos pela dissolução de 0,25 s |
| Escala Leve × Alta | mesma câmera e mesma transformação; o teste "Leve × 3D em alta" confere o mesmo setor depois da troca |
| Seleção de unidades | máscaras com as mesmas fileiras de cobertura do modelo; B3-204, vizinhas e unidade de fundos conferidas nos testes |

## Testes e aparelhos

Todos com dados fictícios, no Supabase local, depois do re-render.

| Conjunto | Resultado |
|---|---|
| Unidade (`npm test`) | 35 de 35 |
| Regras no banco e no Storage | 19 de 19 |
| Funções (IA e contas) | 14 de 14 |
| Migração e reversão | 5 de 5 |
| Percursos no navegador (`npm run test:e2e`) | 78 de 78 (Central 360° 17; chamado, documento, fechamento, Jurídico, leitura, navegação, redesenho, salas e setores 61) |

Aparelhos: emulação do iPhone 13 (390 × 844, toque) e computador (1280 × 860 e 1440 × 900) no Chromium sem GPU
(renderização por software). **Não houve teste em iPhone físico nem no Safari** — desempenho e aparência no
aparelho real continuam a conferir.

## Onde estão as coisas

| O quê | Onde |
|---|---|
| Cena-mestre editável | `v2/js/cena/modelo/*.mjs` + dados `scripts/cena360/dados/condominio.json` (gerados por `npm run cena:dados`) |
| Achados privados do ensaio (fonte dos dados DRN) | `saida/fontes-privadas/achados/drone-2026.json` (fora do Git) |
| Pipeline de fotogrametria | `scripts/fotos-drone/` (roda no Mac) |
| Área de trabalho no Mac (fotos reveladas, reconstrução, ortofotos — privado) | `~/Desktop/CLAUDE/montero360-drone-trabalho/` |
| Prancha e sobreposição com as fotos reais (privado) | Mac: `~/Desktop/CLAUDE/montero360-drone-trabalho/prova-casada/` (`*-prancha.jpg`, `sobreposicao.html`, `medidas.json`) |
| Renders casados (só modelo) | `docs/fotos-drone/casadas/{anterior,revisado}/` |
| Mapa de cobertura | `docs/fotos-drone/cobertura-mapa.png`, `cobertura.json` |
| Versão anterior preservada | commit `dba7ab8`; quadros do leve em `saida/cena360/quadros-dba7ab8/` |
| Gravações do app (iPhone e computador, claro e escuro) e órbita | `saida/gravacao/`; cópias em `docs/entrega/` |
| Prévia montada | `saida/previa360/` (fora do Git) |
| Checkpoints | `saida/fotos-drone/CHECKPOINT.md` |

## Limitações

- O ensaio foi de manhã, com sol baixo entre nuvens: as cores foram calibradas pela vista de cima (base mais
  robusta); vistas oblíquas variam até ~1 EV entre fotos do mesmo ponto — não é erro do modelo.
- Coberturas das vagas: posição, extensão e cor confirmadas; altura livre, perfis e módulo continuam provisórios
  (sem projeto, e as fotos de cima não medem altura de telha fina com segurança).
- Entorno (vizinho, galpão, corredor leste, gramados) é aproximado e marcado como provisório no mapa de cobertura;
  passarela metálica, árvores fora das plantas e letreiros não foram modelados.
- As fachadas vizinhas repetem a tipologia dos nossos blocos (vista nas fotos), sem levantamento próprio.
- Nenhum teste em iPhone físico: emulação do iPhone 13 no Chromium (ver "Testes e aparelhos").
- O galpão vizinho (sul) é uma caixa simples, sem detalhe de fachada.
- O histórico público do Git ainda tem as coordenadas de referência do terreno no commit `4468d94`; reescrever o
  histórico fica para decisão do síndico.

## Prévia

https://claude.ai/artifact/CBH3oz4eqg6M3LwmgdBKJA — artefato do claude.ai, versão `1797000736-391b`
(título "Central 360° — prévia da revisão pelo drone"), publicado a pedido do síndico. O link está **público**
(quem tiver o link abre). Tem o app com respostas gravadas de um banco local com **dados fictícios**, a seção
"Revisão pelas fotos de drone" (8 câmeras casadas só com o modelo, mapa de cobertura, órbita nos dois temas), os
mestres, as 6 gravações novas e o percurso. Nenhuma foto real, nenhuma chave e nenhum dado de morador. Os 501
arquivos publicados foram conferidos um a um (sha256) contra `saida/previa360/`, que se refaz com
`node scripts/dev/previa360.mjs` (Supabase local no ar). As comparações das rodadas 1 e 2 saíram desta prévia e
continuam em `docs/entrega/comparacao/`.
