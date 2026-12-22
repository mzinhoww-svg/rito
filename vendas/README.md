# Página de vendas do Rito (`/conheca/`)

> Esta página está guardada. Quem responde neste endereço é `vendas-2/a/` (ver `vendas-2/README.md`).
> As fotos desta pasta continuam em uso: não apague.

Página estática que vende o Rito e abre o **teste grátis de 14 dias pelo WhatsApp**. O Caddy da imagem Docker serve esta
pasta em `/conheca/` (ver `deploy/Caddyfile`).

## Como o teste funciona

1. A pessoa dá nome e WhatsApp. A API (`POST /api/auth/teste`) pede ao **wa-gateway** um código `RITO-XXXX`.
2. A página abre o WhatsApp com a mensagem pronta. A pessoa envia para o número do gateway.
3. O gateway responde em ~5 s com o link pessoal (`/?acesso=...`) e avisa o Rito pelo webhook (`optin.confirmed`).
4. O Rito cria um escritório só dela, com dados de exemplo e prazo de 14 dias (`contas.teste_ate`). A página entra sozinha.

Depois, a pessoa entra no painel com o **número + código de 6 dígitos** que chega no WhatsApp (aba WhatsApp da tela de
entrada). O gateway só fala com quem escreveu primeiro, por isso o código chega como resposta a uma mensagem dela.

## Variáveis (API do Rito)

| Variável | O que é |
|---|---|
| `WA_ACESSO_URL` | endereço do wa-gateway, ex.: `https://wa-gateway-xxx.vertraweb.app` |
| `WA_ACESSO_CHAVE` | uma chave aceita pelo gateway (`API_KEY` ou uma de `EXTRA_API_KEYS`) |
| `WA_ACESSO_INSTANCIA` | id da instância (número) no gateway que responde |
| `WA_ACESSO_WEBHOOK_TOKEN` | segredo de 24+ caracteres que vai na URL do webhook |
| `WA_ACESSO_WEBHOOK_SEGREDO` | opcional: o `WEBHOOK_SECRET` do gateway, para conferir a assinatura |
| `RITO_URL_PUBLICA` | endereço público do Rito, usado no link que vai pelo WhatsApp |
| `TESTE_GRATIS=1` | abre o teste grátis (sem ela, só o login por WhatsApp funciona) |
| `TESTE_DIAS` | dias de teste (padrão 14) |

## No wa-gateway

`WEBHOOK_URL_RITO=https://<rito>/api/publico/wa-acesso?token=<WA_ACESSO_WEBHOOK_TOKEN>`. O assunto dos códigos começa
com `login.`, então a resposta sai rápida (fora do intervalo de 60 a 90 s das instâncias em `PACED_INSTANCES`).

## O que tem na página

| Peça | O que faz |
|---|---|
| Mesa do dia | Cinco tarefas inventadas para resolver; o boneco de cada assunto comenta e o medidor enche |
| Conta de prazo (`prazo.js`) | A mesma regra de `api/src/datas.js`, só com feriados nacionais. `api/testes/vendas-prazo.test.js` confere que as duas dão o mesmo dia: mudou uma, mude a outra |
| Partes do sistema | Telas reais, cada uma com quem cuida dela, e a busca por cargo |

`base.css`, `comum.js`, `teste.js` (o formulário), `fontes/`, `fotos/` e `favicon.svg` também servem a página B. Os bonecos vêm de
`vendas-b/bonecos/`.

Visual inspirado no modo "painel" do [estilo Mongarde](https://github.com/xCONEx/estilo-mongarde) (MIT), o mesmo do Rito por dentro.
Fonte Plus Jakarta Sans (OFL), servida daqui.

Ao mudar qualquer CSS ou JS, suba o `?v=` nos dois `index.html` e nos `import`: o Safari guarda o antigo.

## Fotos

Prints do próprio painel (`painel/previas`). A página B usa as mesmas.
