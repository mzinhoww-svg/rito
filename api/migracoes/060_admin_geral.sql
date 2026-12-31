-- Painel geral do revendedor (src/admin-geral.js, página /admin/): todos os escritórios, os testes grátis das páginas de
-- vendas e um funil de vendas simples. Fica fora dos escritórios: sem RLS e sem conta_id; nenhuma rota de escritório lê
-- estas tabelas. Quem entra é o número em ADMIN_WHATSAPP, com código pelo WhatsApp (pedido tipo 'admin').
ALTER TABLE acessos_whatsapp DROP CONSTRAINT IF EXISTS acessos_whatsapp_tipo_check;
ALTER TABLE acessos_whatsapp ADD CONSTRAINT acessos_whatsapp_tipo_check CHECK (tipo IN ('teste', 'login', 'admin'));

CREATE TABLE IF NOT EXISTS admin_sessoes (
  id         text PRIMARY KEY,               -- SHA-256 do token do cookie rito_admin
  whatsapp   text NOT NULL,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  expira_em  timestamptz NOT NULL,
  ip         text,
  agente     text
);

-- Lead do funil. Os testes grátis entram sozinhos (um por número); dá para criar à mão também.
CREATE TABLE IF NOT EXISTS admin_leads (
  id              serial PRIMARY KEY,
  whatsapp        text CHECK (whatsapp IS NULL OR whatsapp ~ '^[0-9]{10,15}$'),
  nome            text CHECK (nome IS NULL OR length(nome) <= 120),
  escritorio      text CHECK (escritorio IS NULL OR length(escritorio) <= 120),
  origem          text NOT NULL DEFAULT 'manual' CHECK (origem ~ '^[a-z0-9-]{1,20}$'),
  etapa           text NOT NULL DEFAULT 'novo' CHECK (etapa IN ('novo', 'contato', 'demo', 'negociacao', 'cliente', 'perdido')),
  conta_id        integer REFERENCES contas(id) ON DELETE SET NULL,
  valor_mensal    numeric(10, 2) CHECK (valor_mensal IS NULL OR valor_mensal >= 0),
  proximo_contato date,
  criado_em       timestamptz NOT NULL DEFAULT now(),
  atualizado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS admin_leads_whatsapp ON admin_leads (whatsapp) WHERE whatsapp IS NOT NULL;
CREATE INDEX IF NOT EXISTS admin_leads_etapa ON admin_leads (etapa);

CREATE TABLE IF NOT EXISTS admin_notas (
  id        serial PRIMARY KEY,
  lead_id   integer NOT NULL REFERENCES admin_leads(id) ON DELETE CASCADE,
  texto     text NOT NULL CHECK (length(texto) BETWEEN 1 AND 2000),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_notas_lead ON admin_notas (lead_id, criado_em DESC);
