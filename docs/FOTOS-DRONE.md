# Montero360 — reconstrução a partir das fotos de drone (ensaio de 10/12/2026)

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

## Andamento

1. Fontes e versão atual: branch criado; inventário acima; vistas de referência renderizadas.
2. Ensaio: inventário, sequências, folhas de contato e revelação das 327 fotos.
3. Fotogrametria: COLMAP (pycolmap 4.2.1, CPU; sem CUDA no Mac) num ambiente Python isolado da área de trabalho.
   Piloto com 102 fotos de todas as sequências e alturas (a cada 2ª–8ª foto) em andamento.
