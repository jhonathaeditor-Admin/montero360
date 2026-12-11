# Montero360 — reconstrução a partir das fotos de drone (ensaio de 08/12/2026)

Revisão separada: branch `claude/central-360-fotos`, a partir de `dba7ab8` (fim da rodada 2, a versão "3D anterior"
das comparações). Nada é publicado em produção nesta revisão; fotos e derivados com GPS ficam fora do Git.

## Onde está cada coisa (fonte × exportação)

| Papel | Fonte editável | Exportação / derivado |
|---|---|---|
| Dados da implantação (lote, torres, vagas, coberturas, áreas comuns, salas; em metros, com a fonte de cada item) | `scripts/cena360/fontes/implantacao.py`, `torres.py` (transcrição das pranchas) | `scripts/cena360/dados/condominio.json` → `node scripts/cena360/dados-web.mjs` → `v2/cena/dados/condominio.json` (o que o navegador recebe, sem caminhos de fonte) |
| Geometria e materiais da cena-mestre (Three.js) | `v2/js/cena/modelo/*.mjs` (terreno, torres, garagens, comuns, lazer, paisagismo, acessos, salas, bancada, materiais, texturas, luz) | glTF para conferência fora do pipeline: `node scripts/cena360/exportar-glb.mjs` → `saida/cena360/mestre/spazio-montero.glb` |
| Câmeras (órbita, chegadas, Jurídico, Explorar, salas) | `v2/js/cena/tomadas.mjs`, `chegadas.mjs` | usadas pelos renders e pelo 3D em alta |
| Regiões de toque das 256 unidades | `v2/js/cena/unidades.mjs`, `projecao.mjs` (IDs de bloco/pavimento/apto de `torres.py`) | calculadas na hora (alta) ou pela pose gravada no manifesto (leve) |
| Modo leve (vistas e percursos pré-renderizados) | — | `node scripts/cena360/renderizar.mjs` → `v2/cena/leve/<tema>/<formato>/` + `v2/cena/manifesto.json` |
| Modo 3D em alta | `v2/js/cena/visor3d.js` + modelo | `node scripts/cena360/alta.mjs` → `v2/cena/alta/` |
| Renders mestres (3840 × 2160, 1080 × 1920) | — | `node scripts/cena360/renderizar.mjs mestres` |
| Estúdio de render (Chromium sem tela, WebGL por software, acumulação) | `scripts/cena360/estudio.mjs`, `scripts/cena360/web/` | — |
| Prévia navegável privada | `scripts/dev/previa360.mjs` | `saida/previa360/` → artefato privado |
| Fontes privadas (pranchas, fotos, registro) | — | `saida/fontes-privadas/` (fora do Git) |

## Enquadramentos reproduzíveis da versão atual

`node scripts/cena360/vistas-base.mjs` renderiza, nos dois temas, 22 vistas com câmeras fixas definidas no próprio
script: ortográfica do terreno inteiro, órbita em 4 ângulos, oblíqua de conjunto, as 8 faces dos blocos, entrada,
passeio, garagem (fileira e do alto), lazer (nível dos olhos e do alto), área técnica e relação de alturas. Saída em
`saida/fotos-drone/base/<commit>/` com o índice das câmeras. A comparação de câmera casada (FOTO | 3D ANTERIOR |
3D REVISADO) renderiza o "anterior" a partir do commit `dba7ab8` com a pose recuperada de cada foto, não destas vistas.

## Privacidade e processamento

- Originais só em leitura; conversões, máscaras, caches e reconstrução numa área de trabalho à parte.
- Processamento local, no Mac do síndico (MacBook Pro M5 Pro, 24 GB). Nenhuma foto sai do Mac para serviço externo
  sem autorização específica.
- Entregas sem GPS nos metadados, sem rostos, placas ou conteúdo de janelas.

## O ensaio (inventário)

Pasta no Mac: `~/Desktop/Fotos drone montero` (originais, só leitura). Área de trabalho:
`~/Desktop/CLAUDE/montero360-drone-trabalho` (inventário, miniaturas, folhas de contato, revelação, fotogrametria).
Scripts versionados em `scripts/fotos-drone/` (cópias dos que rodam lá).

- **327 fotos DNG**, 4,1 GB, 08/12/2026 das 06h07 às 06h20 (13 min de voo). Só RAW (não há JPEG do mesmo disparo).
- Câmera única: DJI FC9313, 4096 × 2304 px (16:9), 8,67 mm (24 mm equivalente), f/1,8, ISO 130–400, 1/8000–1/3000 s.
- Com GPS (WGS-84), altitude absoluta (~672 m na 1ª foto) e **relativa à decolagem** (a decolagem fica a ~607,9 m de
  altitude absoluta: o GPS/barômetro da DJI não é referência vertical precisa — a cota vem das plantas), ângulos do
  gimbal e do drone (XMP da DJI).
- Luz: manhã nublada, difusa, sombras suaves (boa para texturas: pouca sombra impressa).

| Sequência | Fotos | Altura relativa | Inclinação | O que é |
|---|---|---|---|---|
| S00, S01 | 3 + 3 | 64 m | −21° | testes |
| S02 | 92 | 64 m | −19° a −32° | órbita completa, raio 70–180 m |
| S03 | 33 | 46 m | −13° a −17° | arco parcial (~140°) |
| S04 | 35 | 24–32 m | −5° a −10° | arco baixo parcial (~110°) |
| S05 | 31 | 24 → 83 m | −10° a −35° | subida em diagonal |
| S06–S10 | 5 | 91 → 120 m | −35° a −48° | subida (um disparo por altura) |
| S11 | 66 | 127 m | −41° a −49° | órbita completa alta |
| S12 | 13 | 136–140 m | −55° a −87° | transição para a vista de cima |
| S13 | 34 | 140 m | −87° a −89° | vista de cima, girando no mesmo ponto (não é grade) |
| S14 | 12 | 43 m | −26° a −58° | varredura vertical de um ponto (canto do lazer) |

Folhas de contato por sequência em `folhas/S<nn>.jpg` (área de trabalho). A vista de cima foi feita de um ponto só:
serve à implantação (contornos, coberturas, telhados), com o deslocamento de perspectiva dos topos dos prédios.

**Revelação** (`revelar.swift`, Core Image na GPU do Mac): um só balanço de branco para a série (4806 K, mediana do
"as shot"), a mesma exposição de base, exposição normalizada por tempo × ISO / f², correção de lente do DNG aplicada uma
vez (a fotogrametria só ajusta o resíduo, um parâmetro radial), JPEG sRGB sem nenhum metadado (conferido: sem GPS,
câmera nem data).

## Fotogrametria (COLMAP, no Mac)

Scripts em `scripts/fotos-drone/` (rodam na área de trabalho do Mac, num Python isolado com pycolmap 4.2.1 em CPU):
`inventario.py` → `folhas.py` → `revelar.swift` → `sfm.py <proj> extrair|casar|mapear|georref` → `alinhar.py` →
`ortofoto.py` → `cores.py` · `entorno.py` · `cobertura.py` · `cameras.py` → `scripts/cena360/casadas.mjs` (renders) →
`faces.py` / `regioes.py` (medidas por face e por material, dos dois lados) → prancha privada no Mac.

| | Piloto | Completo |
|---|---|---|
| Fotos registradas | 102 de 102 | **327 de 327**, num só modelo |
| Pontos 3D | 80.347 | 309.066 |
| Reprojeção média | 0,87 px | **0,81 px** (trilha média 8,6 observações) |
| GPS (Sim3, altura relativa) | resíduo mediano 1,40 m | 1,52 m (p90 2,21; máx 2,70) — só para a escala inicial |

**Alinhamento às plantas** (`alinhar.py --inicial`): semelhança 2D com 8 pontos estáveis — centros dos blocos T01–T04
e dos telhados do salão, apoios, caixa d'água e guarita. Rotação 18,62° (a prancha documenta 18,667°), escala 0,998.
**Conferência fora do ajuste:** as quatro divisas do lote, pelos pontos dos muros (0,4–3,2 m): frente +0,04 m,
lateral direita −0,23 m, fundos −0,42 m, lateral esquerda +0,05 m (rms 0,24 m). No ajuste: prédios comuns 0,06–0,56 m;
centros dos blocos 0,8–1,5 m (o retângulo dos pontos é puxado por varandas e caixas de escada, ~3 m mais largo que a
pegada). O alinhamento só do piloto, aplicado à reconstrução completa, dá divisas rms 0,26 m — os dois concordam.
A transformação fica registrada uma vez em `alinhamento.json` (Mac) e resumida nos achados privados; IDs de bloco,
pavimento e unidade continuam os da planta (nada é renumerado).

## O que as fotos corrigiram (planta × modelo anterior × foto)

| # | Item | Modelo anterior (dba7ab8) | Foto (evidência) | Revisado | Status |
|---|---|---|---|---|---|
| 1 | Coberturas das vagas | telha metálica azulada | brancas, pintadas (S13/S12 ortofoto 2,6 m; S14) | telha branca, cor medida | confirmado |
| 2 | Cobertura sobre F03–F14 | 8 trechos com vãos de 1–2,4 m | uma cobertura contínua (ortofoto 2,6 m; S14:5) | contínua | confirmado |
| 3 | Telhados dos blocos | fibrocimento genérico | fibrocimento cinza-bege, platibanda branca (ortofoto 22,3 m) | cor medida | confirmado |
| 4 | Placas solares | — | só nos Blocos 1 e 4 (ortofoto 22,3 m; S11, S14:10) | grupos medidos | confirmado |
| 5 | Lado leste (Rua Almerinda) | rua de 10 m e chão neutro | a Rua Almerinda é a 1ª pista de um corredor de ~50 m (pistas, canteiros, marginal) (ortofoto 0 m; S04, S05) | corredor medido | provisório (larguras pela ortofoto) |
| 6 | Avenida da frente | seguia para leste além da Rua Almerinda | termina no corredor (T); larguras e canteiro com palmeiras conferem (±1 m) | corrigida | confirmado |
| 7 | Vizinho a oeste | nada (chão neutro) | conjunto residencial com torres da mesma tipologia e coberturas brancas (S11:15, S14:10, S05:16–31) | 8 torres (geometria dos nossos blocos, sem requadros) + 12 coberturas | provisório (posição, giro e altura medidos) |
| 8 | Galpão ao sul | nada | galpão branco ~101 × 110 m, beiral ~10,8 m, cumeeira ~14,8 m (S11:15, S05:24–31, S04:20–35) | caixa com duas águas | provisório (contorno pelas bordas) |
| 9 | Chão em volta | cinza neutro | gramados/pastos e terra roxa exposta (ortofoto ampla 0 m) | 10 manchas de grama, 19 de terra | provisório |
| 10 | Tinta das fachadas | #d9d3c6 (mais amarelada) | razão foto/render em 32 faces de 4 câmeras casadas | #d6d3ca | medido |
| 11 | Céu encoberto (só para a comparação) | uniforme (horizonte mais claro) | paredes ~20% escuras demais em relação ao chão | gradiente CIE (zênite ≈ 3× horizonte) | calibrado |

Cores medidas (ortofotos, revelação única): coberturas #e4f0f7, fibrocimento #a29b94, placas #565c63, asfalto interno
#424040, grama #4a5237, água #1f657e, deck #d2d4d3, terra #60544f; calibração render × ortofoto entre 0,92 e 1,08
em 8 materiais. A reconstrução completa (outro conjunto de fotos de cima) dá 0,87–1,00 nos foscos; água, placas e
asfalto variam com o ângulo da foto.

**Não modelado / ainda provisório:** altura livre, perfis e módulo das coberturas (sem projeto; as fotos confirmam
posição e cor); passarela metálica sobre o corredor leste; árvores e palmeiras fora do que as plantas desenham;
letreiros e outdoors; detalhes das fachadas vizinhas (só tipologia); interiores do galpão e prédios baixos.

## Mapa de cobertura

`docs/fotos-drone/cobertura-mapa.png` (só geometria derivada, sem pixel de foto; números em
`docs/fotos-drone/cobertura.json`). No lote, em células de 1 m: **50,5% reconstruído** (pontos 3D vistos de várias
fotos e direções), **49,5% visto** (superfície lisa — asfalto, telha branca, água — dentro de ≥ 3 fotos, sem ponto 3D),
**0% não visto**. Por elemento: as 20 faces e telhados dos blocos e as 10 áreas comuns confirmados; coberturas 16
confirmadas e 9 vistas; pisos sob as coberturas: 11 confirmados, 11 vistos e 3 sem foto (F04, F14, F24 — ficam pela
planta).

## Prova de câmera casada

Oito fotos com a câmera recuperada (posição, orientação, distância focal; a foto passa pelo mesmo modelo sem lente do
render): S13:0 (de cima, o lote inteiro), S11:15 (oblíqua de conjunto, 127 m), S05:12 (frente), S02:36 (fundos),
S14:5 e S14:10 (acesso da garagem), S05:3 (área comum e piscina), S04:33 (oblíqua baixa pelo corredor). Renders do
3D anterior (dba7ab8) e do revisado, tema `nublado`, em `docs/fotos-drone/casadas/`. A prancha FOTO | ANTERIOR |
REVISADO e a página de sobreposição (alternar / opacidade, com a opção "foto equalizada") ficam **só no Mac** (têm a
foto real): `~/Desktop/CLAUDE/montero360-drone-trabalho/prova-casada/`.

Separação dos erros (quadro de 1280 × 720):
- **Câmera:** deslocamento global entre os mapas de bordas de 0,4 a 6 px (≤ 0,3°); tirá-lo quase não muda o resto —
  a pose não é a fonte do erro.
- **Geometria:** bordas da foto sem par no modelo ("falta"), no lote: ver a tabela em `medidas` abaixo; caiu em todas
  as 8 vistas. Bordas do modelo sem par na foto ("sobra") ficam iguais ou sobem pouco (o entorno novo traz arestas).
- **Luz:** o mesmo ponto 3D aparece até ~1 EV mais claro ou mais escuro de uma foto para outra do mesmo voo (sol baixo
  entre nuvens às 06h; medido pelos pontos em comum): é a variação de luz do ensaio, não do modelo. Na foto de cima,
  que é a base da calibração, cobertura, fibrocimento e asfalto batem (1,05 / 0,98 / 1,17).

## Integração ao Montero360

A Central 360° continua sendo a tela inicial; Leve e Alta saem da mesma cena-mestre, com a mesma transformação
(planta = origem no canto D do lote, metros) e as mesmas câmeras.
- **Alta:** pacote e texturas refeitos (`node scripts/cena360/alta.mjs`): 4,37 MB no computador, 1,99 MB no celular.
- **Leve:** re-render completo (`renderizar.mjs`, os dois temas em paralelo, retomável): 5.488 quadros em 3 h 40 min,
  manifesto reescrito com as poses. A versão anterior ficou em `saida/cena360/quadros-dba7ab8/`.
- **Mestres:** 3840 × 2160 e 1080 × 1920 nos dois temas (`saida/cena360/mestres/`, cópia em JPEG em `docs/entrega/`).
- **Vídeo órbita + aproximação** (`scripts/dev/video-orbita.mjs`): a volta completa (60 vistas fundidas a 24 qps) e,
  sem corte, a chegada à Administração; 12,5 s, paisagem 1280 × 720 e retrato 540 × 720, nos dois temas
  (`saida/gravacao/orbita-aproximacao-*.mp4`, cópia em `docs/entrega/`).
- **Câmeras do app:** colisões (`colisoes.mjs`) em paisagem e retrato, 45 trajetórias cada, 0 problema; câmeras ×
  volumes do entorno novo (`conferir-entorno.mjs`), nenhuma dentro de volume nem visada cruzando um (as vistas do
  Jurídico pelos fundos de B1–B3 recortam as torres vizinhas, como já faziam com os outros blocos).
- **Emendas do modo leve** (`conferir-emendas.mjs`): 272 medidas, nenhum salto de câmera (deslocamento 0 em todas);
  as 5 marcadas são trechos noturnos `juridico-ir-*` no tema escuro (diferença de ruído 6,1–7,1 em 0–255, a mesma
  situação da rodada 2, que tinha 6) — o app passa do último quadro ao repouso com dissolução de 0,25 s.
- **Seleção das unidades:** as máscaras usam as mesmas fileiras de cobertura do modelo (`v2/js/cena/coberturas.mjs`),
  com a cobertura contínua F03–F14 — os pilares que escondem unidades batem um a um com o modelo.

Resultados de testes, aparelhos e prévia: `docs/RELATORIO-FOTOS-DRONE.md`. Último lote concluído:
`saida/fotos-drone/CHECKPOINT.md` (fora do Git).
