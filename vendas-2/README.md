# Páginas de vendas do Rito (`/conheca/` e `/conheca-b/`)

Planos A e B do teste A/B, no modo vitrine do [estilo-mongarde](https://github.com/xCONEx/estilo-mongarde). O Caddy serve
`a/index.html` em `/conheca/`, `b/index.html` em `/conheca-b/` e os arquivos desta pasta em `/conheca-2/`.

As páginas anteriores (`vendas/index.html` e `vendas-b/index.html`) ficam guardadas: só abrem pelo endereço completo, com `index.html` no fim.

| | Plano A | Plano B |
|---|---|---|
| Ideia | o medo de perder prazo | a bagunça da segunda-feira |
| Demo no topo | conta um prazo de verdade, em dias úteis | seis bilhetes que a turma arruma |
| Depois do formulário | painéis com as telas do Rito | a turma na calçada; escolher um mostra a tela dele |
| Cor do topo | coral `#ff937a`, texto `#2b0a03` | dourado `#f3c14b`, texto `#241700` |

## Arquivos

- `a/index.html`, `b/index.html`: os textos. `pagina.css` e `pagina.js` servem as duas.
- `teste.js`: o teste grátis, com o fluxo de `/conheca/` (ver `vendas/README.md`). Manda `origem: 'a'` ou `'b'`, lida do
  `<body data-origem>`, e é o que o funil do `/admin/` soma. Ele não separa a versão da página: os pedidos de antes da troca
  entram na mesma letra.
- `prazos.js`: a contagem de `api/src/datas.js`, com feriados nacionais e a suspensão de 20/12 a 20/01. Mudou lá, mude aqui e
  rode `node vendas-2/prazos.teste.mjs`.
- `vitrine.css` e `vitrine.js`: cópia do estilo-mongarde 2.7.0 (MIT). O que é do Rito fica em `pagina.*`.
- Bonecos vêm de `/conheca-b/bonecos/` e fotos de `/conheca/fotos/`: não apague essas pastas.

## Voltar às anteriores

No `deploy/Caddyfile`, apague os blocos `handle /conheca/` e `handle /conheca-b/`: as pastas `vendas/` e `vendas-b/` voltam a
responder nesses endereços.

Ao mudar um `.css` ou `.js`, suba o `?v=` nos dois `index.html`.
