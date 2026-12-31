-- Teste grátis e login pelo WhatsApp (src/acesso-whatsapp.js).
-- usuarios.whatsapp: número que entra no Rito com código (só dígitos, com DDI; um usuário por número).
-- contas.teste_ate: escritório criado pelo teste grátis; depois dessa data ninguém dele entra (o dono contrata e a
-- data vira NULL). acessos_whatsapp: pedidos de teste e de login. Sem RLS, como sessoes: é consultada antes de saber
-- de qual escritório é a pessoa.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS whatsapp text CHECK (whatsapp IS NULL OR whatsapp ~ '^[0-9]{10,15}$');
CREATE UNIQUE INDEX IF NOT EXISTS usuarios_whatsapp ON usuarios (whatsapp) WHERE whatsapp IS NOT NULL;
ALTER TABLE contas ADD COLUMN IF NOT EXISTS teste_ate timestamptz;

CREATE TABLE IF NOT EXISTS acessos_whatsapp (
  id                  text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{20,64}$'),
  tipo                text NOT NULL CHECK (tipo IN ('teste', 'login')),
  nome                text CHECK (nome IS NULL OR length(nome) <= 120),
  escritorio          text CHECK (escritorio IS NULL OR length(escritorio) <= 120),
  whatsapp            text NOT NULL CHECK (whatsapp ~ '^[0-9]{10,15}$'),
  whatsapp_confirmado text CHECK (whatsapp_confirmado IS NULL OR whatsapp_confirmado ~ '^[0-9]{10,15}$'),
  codigo_wa           text,
  otp_hash            text,
  link_hash           text,
  tentativas          integer NOT NULL DEFAULT 0,
  usuario_id          integer REFERENCES usuarios(id) ON DELETE CASCADE,
  ip                  text,
  criado_em           timestamptz NOT NULL DEFAULT now(),
  expira_em           timestamptz NOT NULL,
  confirmado_em       timestamptz,
  usado_em            timestamptz
);
CREATE INDEX IF NOT EXISTS acessos_whatsapp_link ON acessos_whatsapp (link_hash) WHERE link_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS acessos_whatsapp_expira ON acessos_whatsapp (expira_em);
