# Central 360° — cena do Spazio Montero, câmeras, modos Leve e 3D em alta

Depois do login, a página inicial do síndico é a Central 360°: o condomínio inteiro em 3D é a base visual e de
navegação. Portaria e zeladoria recebem a mesma cena (com giro), só com as ações do perfil.

## Onde está cada parte

| Parte | Arquivo |
|---|---|
| Palco único, giro, qualidade Leve/Alta, chegada aos setores, gesto lateral, retorno | `v2/js/central360.js`, `v2/css/central360.css` |
| Central (linhas dos 5 setores) e início da equipe | `v2/js/central.js`, resumos em `v2/js/resumos.js` |
| Cabeçalho dos setores com a cena | `v2/js/molde.js` (`moldeSetor` → `heroiSetor`) |
| Jurídico sobre a cena: blocos, unidades, busca, ficha | `v2/js/juridico360.js` |
| Cena (geometria em metros, materiais, luz) — a MESMA no render e no 3D em alta | `v2/js/cena/modelo/*.mjs` |
| Câmeras nomeadas (compartilhadas) | `v2/js/cena/tomadas.mjs` |
| Cenas de estúdio dos setores (Administrativo, Financeiro, Manutenções) | `v2/js/cena/pecas.mjs`, `v2/js/cena/pecas/` |
| Cadastro das unidades → regiões de toque, busca | `v2/js/cena/unidades.mjs`, projeção nas vistas prontas em `v2/js/cena/projecao.mjs` |
| 3D em alta (visor interativo) | fonte `v2/js/cena/visor3d.js`, pacote `v2/cena/alta/` (gerado) |
| Ativos do modo leve (órbita, vídeos, quadros finais) e manifesto | `v2/cena/leve/<tema>/<formato>/`, `v2/cena/manifesto.json` (gerados) |
| Dados da cena para o navegador (sem caminhos das fontes) | `v2/cena/dados/condominio.json` (gerado) |

## Cena-mestre e reprodução

Não há Blender/GPU utilizáveis neste ambiente: a cena-mestre é **procedural em three.js** (metros), montada a partir de
`scripts/cena360/dados/condominio.json`, e renderizada por **acumulação** (anti-serrilhado, disco solar, céu amostrado
com sombras, profundidade de campo) no Chromium sem tela (WebGL por software).

```bash
# 1. dados da cena (lê os achados privados em saida/fontes-privadas/, grava só geometria externa com o código da fonte)
python3 scripts/cena360/fontes/implantacao.py
node scripts/cena360/dados-web.mjs                 # cópia sem caminhos de arquivo para o app

# 2. provas rápidas (câmera, exposição): uma tomada ou câmera livre
node scripts/cena360/prova.mjs orbita 0 paisagem 960 540 8 claro prova.png
node scripts/cena360/prova.mjs livre 0 paisagem 960 540 8 claro prova.png '{"pos":[45,1.6,-117],"alvo":[47,2,-100],"fov":55}'

# 3. render do modo leve + mestres (recuperável: quadros já feitos são pulados) e manifesto
node scripts/cena360/renderizar.mjs                # todos os lotes, temas e formatos
node scripts/cena360/renderizar.mjs repouso orbita --tema claro --formato retrato
node scripts/cena360/renderizar.mjs mestres        # 3840 × 2160 e 1080 × 1920 em saida/cena360/mestres/

# 4. 3D em alta: pacote do visor e tamanho no manifesto
node scripts/cena360/alta.mjs

# 5. prancha PRIVADA de conferência (saida/fontes-privadas/conferencia/); o nome e o caminho de cada prancha vêm do
#    registro privado saida/fontes-privadas/registro-fontes.json (gerado no passo 1, fora do Git)
node scripts/cena360/prancha.mjs --tema claro

# 6. cena-mestre exportada (glTF binário, metros, câmeras A–E nomeadas) para abrir em Blender ou outro programa
node scripts/cena360/exportar-glb.mjs              # saida/cena360/mestre/spazio-montero.glb

# 7. colisões das câmeras ao nível dos olhos (percurso a pé e fim do Explorar)
node scripts/cena360/colisoes.mjs                  # saida/cena360/colisoes.json

# 8. app: comparação Leve × 3D em alta na mesma câmera, medições, gravação e prévia (Supabase local + npm run dev)
node scripts/dev/comparar360.mjs                   # saida/comparacao-360/
node scripts/dev/medir360.mjs                      # saida/medicoes-360.{json,md}
node scripts/dev/gravar360.mjs [--computador]      # saida/gravacao/
node scripts/dev/previa360.mjs                     # saida/previa360/ (dados fictícios gravados; nada é gravado)
```

Sistema de coordenadas (o mesmo da cena, das câmeras, das vistas leves e das regiões de toque): metros; origem no
canto D do lote (F01); X para a direita da prancha F01; Z para baixo da prancha (frente do lote em Z negativo);
Y para cima = cota − 580,00. "Para cima" da prancha aponta para o azimute 18,7°.

## Câmeras (`tomadas.mjs`)

| Tomada | Uso |
|---|---|
| `orbita` t 0..1 | câmeras A e B: t = 0 é a vista aérea de orientação; giro de 360° (60 vistas no leve, 6° cada); distância e descentramento ajustados exatamente em 72 ângulos e interpolados por spline periódica (sem salto 359°→0°) |
| `explorar` | da vista aérea desce entre os blocos (retrato: via entre os blocos 03 e 04; paisagem: entra pela Rua Almerinda) até uma câmera baixa, a 2,1–2,5 m do chão (horizonte e orientação preservados) |
| `percurso` | câmera C, a pé (olhos a 1,43–1,60 m do piso): do portão de pedestres pela ilha da guarita, travessia da via de entrada e passeio do muro frontal até o portão da piscina; colisões testadas por `node scripts/cena360/colisoes.mjs` (folga mínima do corpo 0,49 m); vídeo de inspeção em `saida/cena360/inspecao/` (fora do app) |
| `chegada-<setor>` | chegada direta da Central; Administrativo, Financeiro e Manutenções em estúdio (`estudio-<setor>`) |
| `estudio-manutencoes-fecho` + `obras-revelar` | corte Manutenções → Obras: close no metal → viga da cobertura (F06) → recuo até a fileira coberta |
| `chegada-juridico`, `juridico-B<n>-<face>`, `juridico-ir-B<n>-<face>` | câmera E: volumetria dos 4 blocos; cada bloco e face (os outros blocos saem de cena) |
| câmera D (zonas) | garagem (`chegada-obras`), lazer e área técnica: poses fixas na prancha de conferência e no GLB (`cam-D-…`) |

Formatos: `retrato` (celular, 3:4 — o condomínio ocupa a metade de cima; a lista dos setores fica por cima da metade de
baixo), `paisagem` (16:9), `mestre` (4K) e `vertical` (9:16).

## Modos de qualidade

- **Leve** (padrão): quadros WebP da órbita carregados por proximidade do ângulo atual (zona), vídeos H.264 (MP4,
  `faststart`) para as tomadas, quadro final nítido por baixo. O app consulta `v2/cena/manifesto.json` e só pede o que
  existe. Movimento reduzido: quadros finais, sem vídeo.
- **3D em alta**: carregado só quando pedido, com o tamanho mostrado antes. Mesma cena, câmeras e unidades. Se falhar,
  oferece continuar no leve ou ir direto ao setor, mantendo o lugar.

## Jurídico

As 256 unidades vêm de `scripts/cena360/fontes/torres.py`: rótulos "UNIDADE FINAL 0X" das plantas F03/F05, mapa chave
da F02 (rotação; T04 girada 180°, nenhuma espelhada) e quadro APTO × VAGA da F01 (101 a 808). Toque na fachada e
busca por bloco + apartamento usam o mesmo id (`B3-304`) e a mesma ficha. O histórico só é carregado depois da
seleção e só para o síndico (RLS do banco). Apartamento inexistente pede correção; unidade sem ocorrências mostra
histórico vazio; a busca funciona mesmo sem a cena.

## Fontes e privacidade

As pranchas, fotos e transcrições ficam em `saida/fontes-privadas/` (fora do Git). O app e o repositório recebem só
números derivados (contornos, alturas, posições, cores medidas) com o código da fonte (F01–F08, FOT, SIN, VAG). O mapa
de cobertura (confirmado / provisório / sem fonte) sai da própria cena e está na prancha privada de conferência.
Nome, caminho e data de cada arquivo de prancha ficam só no registro privado `saida/fontes-privadas/registro-fontes.json`;
o dado versionado descreve o documento pelo código (ex.: "Projeto arquitetônico, prancha F01").
