# Roteiro de um mês fictício (novembro/2026)

Mesmo desenho do exemplo de aceite — **nota de 29/04 + Pix de 02/05, abril fechado em 30/04** — um mês adiante:
**nota da serralheria de 29/11 + Pix de 02/12, novembro fechado em 30/11**. Todos os documentos, nomes e CNPJs são fictícios.

Este roteiro foi percorrido no navegador por `scripts/dev/roteiro-capturas.mjs`; os valores abaixo são os que a tela
mostrou. As mesmas regras estão nos testes automáticos `tests/e2e/fechamento.test.mjs`.

## Preparação (no computador de desenvolvimento)

```
supabase start          # banco local (Docker)
npm run dev             # app em http://127.0.0.1:8360/v2/
npm run mes-ficticio    # ATENÇÃO: zera os dados m360 do banco LOCAL e monta novembro/2026
```

Entre com o usuário `sindico.teste` (senha de teste em `scripts/dev/ambiente.mjs`). Hoje, no roteiro, é 05/12/2026.

O que já vem lançado (como se o síndico tivesse enviado e conferido em novembro):

| Documento | Data | Valor | Situação |
|---|---|---|---|
| Nota 1001 · Elevadores Fictícios Ltda | emissão 03/11 | R$ 1.200,00 | ligada ao Pix de 05/11 (automático) |
| Pix · Elevadores Fictícios Ltda | pago 05/11 10:00 | R$ 1.200,00 | **Conferido** |
| Pix · Jardinagem Fictícia | pago 20/11 08:30 | R$ 350,00 | **Nota pendente** |
| Pix · Padaria Fictícia | pago 30/11 **23:50** | R$ 99,90 | Nota pendente |
| Pix · Mercado Fictício | pago 01/12 **00:10** | R$ 45,00 | Nota pendente |
| Nota 77 · Serralheria Fictícia | emissão **29/11** | R$ 800,00 | aguardando pagamento |

E três documentos enviados, ainda **a classificar**: o Pix da serralheria (02/12), a nota do jardineiro (emitida
24/11) e um Pix do chaveiro de 25/11.

## Passo a passo

**1. Central.** Cinco cartões com resumo real. Administrativo: *Documentos a classificar 3*. Financeiro:
*Caixa aberto 01/11/2026 a hoje*, *Pago no caixa R$ 1.694,90* (o caixa ainda não foi cortado, então o Pix de 01/12
também aparece), *Nota pendente 3*. Barra de atalhos: Enviar documento · Fotografar e abrir chamado · Gastos e comprovantes do mês.

**2. Administrativo → A classificar.** Os 3 documentos enviados.

**3. Conferir o Pix da serralheria.** Tela lado a lado: original à esquerda (link temporário), campos à direita, com a
origem de cada campo (lido pela IA, IA corrigido, manual). Sem a IA ligada, use **Preencher manualmente**: Comprovante
de Pix · Manutenções · favorecido *Serralheria Fictícia* · CNPJ 50.505.050/0001-07 · 02/12/2026 09:00 · R$ 800,00.
Resultado: *"Vínculo automático feito: valor igual (R$ 800,00); CPF/CNPJ do emitente da nota igual ao do favorecido
(50.505.050/0001-07); pagamento 3 dia(s) após a emissão (29/11/2026 → 02/12/2026); único par possível."*
O pagamento entra no caixa **pela data efetiva (02/12)**, não pela data da nota.

**4. Gastos e comprovantes do mês.** Lista com o selo **Nota pendente** em Jardinagem, Padaria e Mercado.

**5. Financeiro → Fechar caixa…** Prévia, nada é fechado sozinho:

- Corte sugerido **30/11/2026**, explicado: *"Entram pagamentos com data efetiva de 01/11/2026 até 30/11/2026, 23h59
  (horário de Brasília). Pagamentos a partir de 01/12/2026 ficam no próximo caixa."*
- Virada do corte: *30/11/2026 23:50 · Padaria · R$ 99,90 — entra neste caixa*; *01/12/2026 00:10 · Mercado · R$ 45,00 — vai para o próximo*.
- **Total pago R$ 1.649,90** · 3 pagamentos · 1 conferido · **Nota pendente 2 · R$ 449,90**.
- A serralheria **não** entra em novembro: a nota é de 29/11, mas o pagamento é de 02/12.
- Cada pendência pede **justificativa obrigatória**. Sem ela, o botão recusa.

**6. Fechar.** Justificativas: *"O jardineiro emite a nota até o dia 10."* e *"A padaria enviará o cupom fiscal por e-mail."*
→ confirmação → *Caixa Novembro/2026 fechado*. Saem e ficam guardados (área privada):

- **PDF do conselho** `Prestacao de contas Novembro-2026 2026-11-01_2026-11-30.pdf`: identificação do condomínio,
  período e regra do corte, quem fechou e quando, totais, tabela de pagamentos e as **Pendências (2) — Nota pendente**
  com a justificativa de cada uma.
- **ZIP da administradora** `Prestacao de contas Novembro-2026 2026-11-01_2026-11-30 originais.zip`: uma pasta por
  lançamento (`001 - 2026-11-05 - Elevadores Ficticios Ltda - 1200,00/` com comprovante e nota), `indice.csv`
  (abre direto no Excel: acentos e CPF/CNPJ formatados) e `00 - LEIA-ME.txt`.
- Confirmar de novo (duplo clique, recarregar, outra aba) devolve **o mesmo** fechamento: não existe fechamento duplicado.
- Abre o caixa seguinte em **01/12/2026**, já com o Mercado (01/12) e a serralheria (02/12).

**7. Dezembro: chega a nota do jardineiro.** Conferir *nota-jardim*: Nota fiscal · Jardinagem Fictícia ·
20.202.020/0001-52 · emitida 24/11/2026 · R$ 350,00 · nº 15 → vínculo automático com o Pix de 20/11.
Em **Financeiro → Nota pendente** sobram só a Padaria (*do caixa encerrado Novembro/2026 — "A padaria enviará o cupom
fiscal por e-mail."*) e o Mercado (caixa atual). **Fechamentos** continua mostrando novembro com R$ 1.649,90 e as 2
pendências como estavam: o relatório emitido não muda; a pendência fica marcada como regularizada.

**8. Um Pix de 25/11 aparece depois do fechamento.** Conferir *pix-chaveiro*: Pix · Chaveiro Fictício ·
60.606.060/0001-84 · 25/11/2026 14:00 · R$ 60,00 → aviso âmbar *"Salvo — falta uma decisão sua: pagamento com data de
um caixa já encerrado: foi para revisão (não entrou no caixa sem sua decisão)."*
Em **Fechar caixa** aparece *"Resolva antes de fechar"* e o botão fica travado. Em **Financeiro → Revisão →
Lançar no caixa aberto**, com motivo, o pagamento entra em dezembro marcado *retroativo*. Caixa aberto desde
01/12/2026: **R$ 905,00** (60,00 + 45,00 + 800,00). Novembro segue **R$ 1.649,90**.

## O que o roteiro comprova

| Regra pedida | Onde aparece |
|---|---|
| A data do pagamento decide o caixa | passos 3, 5 e 8 |
| Pix conta mesmo sem nota ("Nota pendente") | passos 4 e 5 |
| Centavos exatos | R$ 99,90 / R$ 1.649,90 / R$ 449,90 |
| Corte no horário local, com explicação e virada | passo 5 |
| Vínculo automático só com par único; explicado | passos 3 e 7 |
| Fechamento explícito, com prévia e idempotente | passos 5 e 6 |
| Justificativa obrigatória por pendência | passos 5 e 6 |
| ZIP para a administradora e PDF para o conselho | passo 6 |
| Pendência segue para o próximo ciclo; retrato preservado | passo 7 |
| Pagamento retroativo sinalizado e decidido pelo síndico | passo 8 |
