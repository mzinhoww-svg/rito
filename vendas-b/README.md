# Página de vendas B do Rito (`/conheca-b/`)

> Esta página está guardada. Quem responde neste endereço é `vendas-2/b/` (ver `vendas-2/README.md`).
> As imagens dos bonecos desta pasta continuam em uso: não apague.

Variante para teste A/B da página `/conheca/`: a mesma oferta (teste grátis de 14 dias pelo WhatsApp), com uma turma de
bonecos de pelúcia que representam as partes do Rito. O Caddy da imagem Docker serve esta pasta em `/conheca-b/`
(ver `deploy/Caddyfile`). O fluxo do teste é o mesmo da página A (ver `vendas/README.md`).

## A turma

| Boneco | O que representa | Tela mostrada |
|---|---|---|
| Prazo (calendário) | Radar, prazos e intimações | `/conheca/fotos/radar.webp` |
| Pasta | Processos e peças | `processos.webp` |
| Zap (balão de conversa) | WhatsApp do escritório | `whatsapp.webp` |
| Balança | Financeiro e honorários | `financeiro.webp` |
| Vitrine (casinha) | Site do escritório | `site.webp` |
| Martelo (o mascote do Rito, líder da turma) | Clientes, agenda e equipe | `agenda.webp` |
| Cadeado (só nas seções, fora do desfile) | Segurança e LGPD | |

Os bonecos são renders 3D originais feitos para o Rito (three.js com pelo em camadas), exportados como WebP com fundo
transparente. Os olhos são HTML/CSS por cima da imagem: piscam, seguem o cursor e olham para o formulário. Os pés são
outra imagem, para a turma entrar andando. Com `prefers-reduced-motion`, nada se mexe.

## Medir o A/B

O formulário manda `origem: 'b'` para `POST /api/auth/teste`, que grava em `acessos_whatsapp.origem` (a página A fica
com `NULL`). Para comparar pedidos e testes confirmados:

```sql
SELECT coalesce(origem, 'a') AS pagina, count(*) AS pedidos, count(usuario_id) AS confirmados
FROM acessos_whatsapp WHERE tipo = 'teste' GROUP BY 1;
```

Para dividir o tráfego, mande metade dos anúncios ou links para `/conheca/` e metade para `/conheca-b/`.

## O que tem na página

- **A pilha de segunda:** cinco papéis para resolver ou deixar para depois, arrastando ou nos botões. O boneco do assunto senta na borda.
- **O desfile:** a turma anda sozinha, para quando alguém é escolhido e tem botão de parar.
- **As portas do Cadeado:** o que cada cargo abre.

Composição inspirada no modo "vitrine" do [estilo Mongarde](https://github.com/xCONEx/estilo-mongarde) (MIT, em
`LICENCA-estilo-mongarde.txt`): a pilha parte da peça "cartas" dele. Os bonecos são do Rito.

## Fontes

Passion One (títulos) e Source Sans 3 (texto), licença OFL, servidas daqui mesmo. O logo é a balança em `balanca.svg`.

Ao mudar `estilo.css` ou `pagina.js`, suba o `?v=` no `index.html`: o Safari guarda o CSS antigo e a página aparece quebrada.
