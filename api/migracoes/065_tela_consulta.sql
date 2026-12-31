-- Tela Consulta: pesquisa no DataJud por tribunal, classe, assunto e órgão, e busca por CPF/CNPJ numa API paga
-- (src/consulta-documento.js). O registro guarda o documento mascarado e se a busca foi cobrada: é o que conta para o
-- limite do mês do escritório e o da instalação inteira.
ALTER TABLE consultas_registro DROP CONSTRAINT IF EXISTS consultas_registro_tipo_check;
ALTER TABLE consultas_registro ADD CONSTRAINT consultas_registro_tipo_check CHECK (tipo IN ('oab', 'parte', 'processo', 'datajud', 'cpf', 'cnpj'));
ALTER TABLE consultas_registro ADD COLUMN IF NOT EXISTS cobrada boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS consultas_registro_cobradas ON consultas_registro (criado_em) WHERE cobrada;

-- só os dois números (o total soma todos os escritórios, por isso SECURITY DEFINER: não expõe nenhuma consulta)
CREATE OR REPLACE FUNCTION consultas_cobradas_no_mes() RETURNS TABLE (escritorio integer, total integer)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (count(*) FILTER (WHERE conta_id = conta_atual()))::int, count(*)::int
  FROM consultas_registro WHERE cobrada AND criado_em >= date_trunc('month', now())
$$;
