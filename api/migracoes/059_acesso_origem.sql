-- De qual página de vendas veio o pedido de teste (teste A/B: NULL = /conheca/, 'b' = /conheca-b/).
-- Para comparar: SELECT origem, count(*) AS pedidos, count(usuario_id) AS confirmados FROM acessos_whatsapp
--                WHERE tipo = 'teste' GROUP BY origem;
ALTER TABLE acessos_whatsapp ADD COLUMN IF NOT EXISTS origem text CHECK (origem IS NULL OR origem ~ '^[a-z0-9-]{1,20}$');
