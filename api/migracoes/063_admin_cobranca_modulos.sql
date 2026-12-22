-- Painel geral, parte 3: módulos desligados (por plano e por escritório), cupons, cobranças, avisos e o contador de uso
-- que respeita os limites do plano sem esbarrar na RLS (a pessoa pode não ver todos os processos do escritório).
ALTER TABLE admin_planos ADD COLUMN IF NOT EXISTS modulos_desligados text[] NOT NULL DEFAULT '{}';
ALTER TABLE contas ADD COLUMN IF NOT EXISTS modulos_desligados text[] NOT NULL DEFAULT '{}';
ALTER TABLE contas ADD COLUMN IF NOT EXISTS cupom_id integer;
ALTER TABLE contas ADD COLUMN IF NOT EXISTS cupom_desde date;
ALTER TABLE contas ADD COLUMN IF NOT EXISTS suspenso_por text CHECK (suspenso_por IS NULL OR suspenso_por IN ('admin', 'cobranca'));

CREATE TABLE IF NOT EXISTS admin_cupons (
  id         serial PRIMARY KEY,
  codigo     text NOT NULL CHECK (codigo ~ '^[A-Z0-9_-]{2,30}$'),
  percentual numeric(5, 2) CHECK (percentual IS NULL OR (percentual > 0 AND percentual <= 100)),
  valor      numeric(10, 2) CHECK (valor IS NULL OR valor > 0),
  meses      integer CHECK (meses IS NULL OR meses > 0),          -- NULL = para sempre
  validade   date,                                                -- até quando dá para aplicar
  ativo      boolean NOT NULL DEFAULT true,
  descricao  text CHECK (descricao IS NULL OR length(descricao) <= 200),
  criado_em  timestamptz NOT NULL DEFAULT now(),
  CHECK ((percentual IS NULL) <> (valor IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS admin_cupons_codigo ON admin_cupons (codigo);
DO $$ BEGIN
  ALTER TABLE contas ADD CONSTRAINT contas_cupom_fk FOREIGN KEY (cupom_id) REFERENCES admin_cupons(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS admin_cobrancas (
  id          serial PRIMARY KEY,
  conta_id    integer NOT NULL REFERENCES contas(id) ON DELETE CASCADE,
  referencia  text NOT NULL CHECK (referencia ~ '^[0-9]{4}-[0-9]{2}$'),
  valor       numeric(10, 2) NOT NULL CHECK (valor >= 0),
  desconto    numeric(10, 2) NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  vencimento  date NOT NULL,
  situacao    text NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente', 'pago', 'cancelado')),
  pago_em     date,
  forma       text CHECK (forma IS NULL OR length(forma) <= 30),
  obs         text CHECK (obs IS NULL OR length(obs) <= 500),
  avisado_em  timestamptz,
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS admin_cobrancas_mes ON admin_cobrancas (conta_id, referencia) WHERE situacao <> 'cancelado';
CREATE INDEX IF NOT EXISTS admin_cobrancas_venc ON admin_cobrancas (situacao, vencimento);

-- quando o admin avisou cada escritório/lead pelo WhatsApp (fim do teste, cobrança, parado)
ALTER TABLE admin_leads ADD COLUMN IF NOT EXISTS avisado_em timestamptz;
ALTER TABLE contas ADD COLUMN IF NOT EXISTS avisado_em timestamptz;

ALTER TABLE admin_config DROP CONSTRAINT IF EXISTS admin_config_chave_check;
ALTER TABLE admin_config ADD CONSTRAINT admin_config_chave_check CHECK (chave IN ('teste_gratis', 'teste_dias', 'cadastro_aberto',
  'aviso', 'dia_vencimento', 'suspender_apos_dias', 'pix_chave', 'pix_nome', 'dias_parado'));

-- uso do escritório atual (usuários ativos e processos), contado por cima da RLS: só da própria conta (conta_atual())
CREATE OR REPLACE FUNCTION uso_da_conta() RETURNS TABLE (usuarios integer, processos integer)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (SELECT count(*)::int FROM usuarios WHERE conta_id = conta_atual() AND ativo),
         (SELECT count(*)::int FROM processos WHERE conta_id = conta_atual())
$$;

-- apagar um escritório por completo (LGPD, painel geral): a trilha de auditoria continua só inclusão, mas sai junto
-- quando a própria conta é apagada (remoção em cascata), como já acontece com documento assinado (026)
CREATE OR REPLACE FUNCTION bloquear_alteracao_auditoria() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM contas WHERE id = OLD.conta_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'A trilha de auditoria é somente inclusão e não pode ser alterada ou apagada.';
END;
$$ LANGUAGE plpgsql;
