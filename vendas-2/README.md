# Páginas de vendas 2 (`/conheca-2/a/` e `/conheca-2/b/`)

Versões novas dos planos A e B, no modo vitrine do [estilo-mongarde](https://github.com/xCONEx/estilo-mongarde). As atuais
(`vendas/` em `/conheca/` e `vendas-b/` em `/conheca-b/`) continuam no ar e iguais.

| | Plano A | Plano B |
|---|---|---|
| Ideia | o medo de perder prazo | a bagunça da segunda-feira |
| Demo no topo | conta um prazo de verdade, em dias úteis | seis bilhetes que a turma arruma |
| Depois do formulário | painéis com as telas do Rito | a turma na calçada; escolher um mostra a tela dele |
| Cor do topo | coral `#ff937a`, texto `#2b0a03` | dourado `#f3c14b`, texto `#241700` |

## Arquivos

- `a/index.html`, `b/index.html`: os textos. `pagina.css` e `pagina.js` servem as duas.
- `teste.js`: o teste grátis, com o fluxo de `/conheca/` (ver `vendas/README.md`). Manda `origem: 'a'` ou `'b'`, lida do
  `<body data-origem>`, e por isso o funil do `/admin/` já soma os pedidos daqui. Ele não separa a versão 2 da atual:
  para comparar, não deixe as duas versões da mesma letra recebendo anúncio ao mesmo tempo.
- `prazos.js`: a contagem de `api/src/datas.js`, com feriados nacionais e a suspensão de 20/12 a 20/01. Mudou lá, mude aqui e
  rode `node vendas-2/prazos.teste.mjs`.
- `vitrine.css` e `vitrine.js`: cópia do estilo-mongarde 2.7.0 (MIT). O que é do Rito fica em `pagina.*`.
- Bonecos vêm de `/conheca-b/bonecos/` e fotos de `/conheca/fotos/`: não apague essas pastas.

## Para pôr no ar no lugar das atuais

No `deploy/Caddyfile`, troque os blocos de `/conheca/` e `/conheca-b/` por `redir` para `/conheca-2/a/` e `/conheca-2/b/`,
mantendo `/conheca/fotos/*` e `/conheca-b/bonecos/*` (e `/conheca-b/balanca.svg`) servidos. Tire o `noindex` da página A.

Ao mudar um `.css` ou `.js`, suba o `?v=` nos dois `index.html`.
