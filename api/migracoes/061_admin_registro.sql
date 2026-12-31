-- Registro do painel geral (src/admin-geral.js): toda alteração feita pelo admin, com antes e depois. Só inclusão.
CREATE TABLE IF NOT EXISTS admin_registro (
  id         bigserial PRIMARY KEY,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  admin      text NOT NULL,              -- número de quem fez
  ip         text,
  acao       text NOT NULL CHECK (length(acao) <= 60),
  conta_id   integer,                    -- sem FK: o registro fica mesmo se o escritório sumir
  entidade   text,
  alvo_id    integer,
  antes      jsonb,
  depois     jsonb
);
CREATE INDEX IF NOT EXISTS admin_registro_conta ON admin_registro (conta_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS admin_registro_data ON admin_registro (criado_em DESC);
COMMENT ON TABLE admin_registro IS 'somente-inclusao: registro do painel geral';
