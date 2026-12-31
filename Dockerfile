# Imagem única do Rito (API + painel + landing) para PaaS com uma porta só (Vertra, Fly, Render...).
# Caddy serve o painel e a landing e manda /api para a API Node, como no INSTALAR.md.

FROM node:24-slim AS painel
WORKDIR /build/painel
COPY painel/package.json painel/package-lock.json ./
RUN npm ci
COPY painel/ ./
COPY landing/ /build/landing/
RUN npm run build

FROM node:24-slim AS api
WORKDIR /build/api
COPY api/package.json api/package-lock.json ./
RUN npm ci --omit=dev --omit=optional

FROM caddy:2 AS caddy

FROM node:24-slim
ENV NODE_ENV=production \
    HOST=127.0.0.1 \
    API_PORTA=3000 \
    TRUST_PROXY=2 \
    COOKIE_SECURE=1 \
    WHATSAPP_PROVEDOR=simulador \
    RITO_DADOS=/app/dados
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
WORKDIR /srv/rito
COPY api/ ./api/
COPY --from=api /build/api/node_modules ./api/node_modules
COPY --from=painel /build/painel/dist ./painel/dist
COPY landing/ ./landing/
COPY vendas/ ./vendas/
COPY vendas-b/ ./vendas-b/
COPY vendas-2/ ./vendas-2/
COPY admin/ ./admin/
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY deploy/iniciar.sh /usr/local/bin/rito-iniciar
RUN chmod +x /usr/local/bin/rito-iniciar && rm -f api/.env
EXPOSE 80
CMD ["rito-iniciar"]
