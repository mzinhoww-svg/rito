-- Painel geral (src/admin-geral.js): planos de venda, plano/valor/nota de cada escritório, motivo de perda no funil
-- e ajustes da plataforma que o admin muda sem mexer em variável de ambiente (teste grátis, dias de teste, cadastro).
CREATE TABLE IF NOT EXISTS admin_planos (
  id               serial PRIMARY KEY,
  nome             text NOT NULL CHECK (length(nome) BETWEEN 1 AND 60),
  descricao        text CHECK (descricao IS NULL OR length(descricao) <= 500),
  preco_mensal     numeric(10, 2) NOT NULL DEFAULT 0 CHECK (preco_mensal >= 0),
  limite_usuarios  integer CHECK (limite_usuarios IS NULL OR limite_usuarios > 0),
  limite_processos integer CHECK (limite_processos IS NULL OR limite_processos > 0),
  ativo            boolean NOT NULL DEFAULT true,
  ordem            integer NOT NULL DEFAULT 0,
  criado_em        timestamptz NOT NULL DEFAULT now(),
  atualizado_em    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS admin_planos_nome ON admin_planos (lower(nome));

ALTER TABLE contas ADD COLUMN IF NOT EXISTS plano_id integer REFERENCES admin_planos(id) ON DELETE SET NULL;
ALTER TABLE contas ADD COLUMN IF NOT EXISTS valor_mensal numeric(10, 2) CHECK (valor_mensal IS NULL OR valor_mensal >= 0);
ALTER TABLE contas ADD COLUMN IF NOT EXISTS nota_admin text CHECK (nota_admin IS NULL OR length(nota_admin) <= 2000);

ALTER TABLE admin_leads ADD COLUMN IF NOT EXISTS motivo_perda text CHECK (motivo_perda IS NULL OR length(motivo_perda) <= 200);
ALTER TABLE admin_leads ADD COLUMN IF NOT EXISTS plano_id integer REFERENCES admin_planos(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS admin_config (
  chave         text PRIMARY KEY CHECK (chave IN ('teste_gratis', 'teste_dias', 'cadastro_aberto')),
  valor         jsonb NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
