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

## Andamento

1. Fontes e versão atual: branch criado; inventário acima; vistas de referência renderizadas.
2. Acesso ao ensaio: aguardando a pasta "fotos drone" ficar disponível para esta sessão (Remote Control do Mac).
