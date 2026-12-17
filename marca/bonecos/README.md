# Como os bonecos da página B foram feitos

`render.html` monta cada boneco em three.js (0.170) com pelo em 64 camadas e renderiza com fundo transparente;
`rodar.cjs` abre a página no Chromium (Playwright), salva `out/<nome>.png`, `out/<nome>-pe.png` e a posição dos olhos
em `out/olhos.json`. Depois as imagens foram recortadas e convertidas para WebP (560 px no lado maior) em `vendas-b/bonecos/`,
e as posições dos olhos foram para `vendas-b/estilo.css` (`.b-<nome> .olho`).

Para rodar: numa pasta com `npm i three@0.170`, sirva `render.html` como `index.html` em `http://127.0.0.1:8765/`, crie
`out/` e rode `node rodar.cjs prazo pasta zap balanca vitrine`. Para um boneco novo, acrescente uma função em `MASCOTES`.
