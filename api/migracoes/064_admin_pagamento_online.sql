-- Cobrança online (Asaas ou Stripe) das mensalidades do painel geral: vem desligada (src/pagamentos.js).
-- CPF/CNPJ do escritório (o Asaas exige para gerar a cobrança) e o id do cliente no provedor.
ALTER TABLE contas ADD COLUMN IF NOT EXISTS documento text CHECK (documento IS NULL OR documento ~ '^([0-9]{11}|[0-9]{14})$');
ALTER TABLE contas ADD COLUMN IF NOT EXISTS pagamento_cliente_id text;
-- link de pagamento de cada mensalidade
ALTER TABLE admin_cobrancas ADD COLUMN IF NOT EXISTS provedor text CHECK (provedor IS NULL OR provedor IN ('asaas', 'stripe'));
ALTER TABLE admin_cobrancas ADD COLUMN IF NOT EXISTS externo_id text;
ALTER TABLE admin_cobrancas ADD COLUMN IF NOT EXISTS link_pagamento text;
ALTER TABLE admin_cobrancas ADD COLUMN IF NOT EXISTS link_erro text;
CREATE INDEX IF NOT EXISTS admin_cobrancas_externo ON admin_cobrancas (provedor, externo_id) WHERE externo_id IS NOT NULL;
