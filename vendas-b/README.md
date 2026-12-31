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

- **A bagunça:** cartões e bonecos com peso, que dá para pegar e jogar. "Arrumar tudo" leva cada um para o lugar; quem só olha vê a turma arrumar sozinha depois de 4 segundos. No celular, arrastar para o lado empurra e arrastar para cima rola a página.
- **Cada tela tem um dono:** o boneco escolhido abre a tela real que ele cuida.
- **As portas do Cadeado:** o que cada cargo abre.
- **O crachá:** se preenche enquanto a pessoa digita no formulário.

A base (cores, letra, bonecos e formulário) fica em `vendas/` e é servida em `/conheca/`. Visual inspirado no estilo Mongarde (MIT, em
`LICENCA-estilo-mongarde.txt`). Os bonecos são do Rito.

Ao mudar qualquer CSS ou JS, suba o `?v=` nos dois `index.html` e nos `import`: o Safari guarda o antigo.
