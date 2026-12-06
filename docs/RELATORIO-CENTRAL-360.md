# Central 360° — relatório de entrega (desenvolvimento)

Revisão: branch `claude/central-360`. Nada foi publicado em produção nem contratado. Dados de demonstração fictícios.

## 1. Onde abrir

- **App de desenvolvimento** (com o Supabase local): `supabase start`, `npm run dev`, abrir http://127.0.0.1:8360/v2/ e
  entrar como `sindico.teste` (senha de teste em `scripts/dev/ambiente.mjs`). A página inicial já é a Central 360°.
- **Prévia navegável** (sem servidor, respostas gravadas de dados fictícios): ver o link na mensagem de entrega;
  montada por `node scripts/dev/previa360.mjs`.
- **Renders do modo leve** (usados pelo app): `v2/cena/leve/<claro|escuro>/<retrato|paisagem>/` — órbita (60 vistas),
  vídeos das tomadas (`*.mp4`), primeiro e último quadro (`*-inicio.webp`, `*-final.webp`); índice em
  `v2/cena/manifesto.json`.
- **Mestres de inspeção**: `saida/cena360/mestres/` (3840 × 2160 e 1080 × 1920, claro e escuro).
- **Gravação curta**: `saida/gravacao/central360-iphone-claro.mp4` (roteiro com tempos no `.json` ao lado).
- **Prancha privada de conferência**: `saida/fontes-privadas/conferencia/prancha-claro.html` (e `.png`).

## 2. Modelado

Ver `docs/CENTRAL-360.md` para o pipeline e a reprodução. Por zona (fontes entre parênteses):

- **Terreno e circulação**: poligonal do lote e relevo pelas 47 cotas (F01); todos os pisos da implantação como
  polígonos com material e nível (F01 + FOT); meios-fios, degraus, rampas e guias rebaixadas (F01); passeio público em
  faixas 0,70 / 1,50 / grama / 0,50 com faixa tátil (F01 + FOT); travessias e zebrado (F01 + FOT).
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

## 3. Pendências e a fonte que resolve cada uma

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

Nenhuma fachada ou altura foi apresentada como medição de drone: os vídeos do DJI Mini 5 Pro ainda não foram
fornecidos. Quando chegarem, refinam materiais, vãos, coberturas e trajetórias sem mudar os ids de áreas e unidades.

## 4. Limites do ambiente

- Sem Blender utilizável (a execução foi bloqueada) e sem GPU: a cena-mestre é procedural em three.js e o render é
  por acumulação no Chromium sem tela. O resultado é reproduzível (`docs/CENTRAL-360.md`).
- Medições feitas no Chromium com WebGL por software, iPhone 13 emulado: não equivalem a um iPhone físico, que não
  foi testado.
- O site de referência de movimento não estava acessível deste ambiente; os movimentos são originais.
