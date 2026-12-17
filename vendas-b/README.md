# Página de vendas B do Rito (`/conheca-b/`)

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
| Cadeado (só nas seções, fora do palco) | Segurança e LGPD | |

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

## Fontes

Libre Caslon Text (títulos, serifa de livro jurídico) e Figtree (texto), licença OFL, servidas daqui mesmo. O logo é a balança da justiça em `balanca.svg` (dourado #e2b85c sobre azul-marinho #0b1324).

Ao mudar `estilo.css` ou `pagina.js`, suba o `?v=` no `index.html`: o Safari guarda o CSS antigo e a página aparece quebrada.
