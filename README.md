# Montero360

Gestão do Condomínio Spazio Montero (Maringá · 4 blocos · 256 unidades).

| Onde | O quê |
|---|---|
| `index.html` | App antigo, **publicado** (GitHub Pages). Não foi alterado. |
| `vagas-montero.html` | App Vagas Montero. Não foi alterado. |
| `v2/` | **Versão nova**: Central com 5 setores, envio de documentos, financeiro e fechamento, jurídico, manutenções, obras. |
| `supabase/` | Banco (migrações `m360_*` com reversão), Edge Functions (IA e contas), configuração local. |
| `scripts/migracao/` | Migração dos dados do app antigo: simular, executar, conferir, reverter. |
| `tests/` | Testes de unidade, regras no banco, funções, percursos no navegador (desktop e iPhone) e migração. |
| `docs/` | Documentação de entrega (abaixo). |

## Rodar no computador de desenvolvimento

Requisitos: Node 20+, Docker e a [CLI do Supabase](https://supabase.com/docs/guides/local-development/cli/getting-started).
Para os percursos no navegador e o mês fictício: `npm install --no-save playwright && npx playwright install chromium`.

```
npm install
supabase start            # banco, Auth e Storage locais; aplica as migrações e o seed fictício
npm run contas:teste      # cria as contas de teste (síndico, portaria, zeladora) no Supabase LOCAL
npm run dev               # http://127.0.0.1:8360/v2/
```

Para ver um mês inteiro pronto para fechar: `npm run mes-ficticio` (zera os dados `m360` do banco **local** e monta
novembro/2026 com documentos fictícios) e siga [docs/ROTEIRO-MES-FICTICIO.md](docs/ROTEIRO-MES-FICTICIO.md).
Depois dele, `npm run vitrine-iphone` acrescenta dados fictícios aos outros setores e grava as telas no tamanho do
iPhone em `saida/iphone/`.

As funções de IA usam a chave `ANTHROPIC_API_KEY` **só no servidor** (Supabase Secrets). Sem ela, tudo funciona com
preenchimento manual.

## Testes

```
npm test                  # unit, regras, funcoes, e2e, migracao (nessa ordem)
npm run test:e2e          # só os percursos no navegador
```

Rodam contra o Supabase local, um de cada vez (compartilham o banco). Os scripts de desenvolvimento e de teste
**recusam** endereços que não sejam locais.

## Documentação

- [docs/CENTRAL-360.md](docs/CENTRAL-360.md) — Central 360°: cena do condomínio, câmeras, modos Leve e 3D em alta, Jurídico, reprodução dos renders.

- [docs/RELATORIO-ENTREGA.md](docs/RELATORIO-ENTREGA.md) — o que foi feito, onde abrir, o que foi testado, o que falta
- [docs/REDESENHO.md](docs/REDESENHO.md) — redesenho visual: o que mudou, arte 3D, testes, capturas e prévia
- [docs/MAPA-FUNCOES.md](docs/MAPA-FUNCOES.md) — cada função do app antigo e onde ela está na versão nova
- [docs/MIGRACOES.md](docs/MIGRACOES.md) — migrações do banco: ordem, aplicação e reversão
- [docs/MIGRACAO.md](docs/MIGRACAO.md) — migração dos dados do app antigo, com conferência e reversão
- [docs/ROTEIRO-MES-FICTICIO.md](docs/ROTEIRO-MES-FICTICIO.md) — um mês fictício do envio ao fechamento
- [docs/PUBLICACAO.md](docs/PUBLICACAO.md) — publicação e virada, com os passos que dependem de autorização
- [docs/PROJETO-TESTE.md](docs/PROJETO-TESTE.md) — versão de teste no celular, num projeto Supabase separado
