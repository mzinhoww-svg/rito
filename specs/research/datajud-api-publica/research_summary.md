# DataJud, API pública: o que a wiki permite e o que o Rito usa

Lido em 31/12/2026: todas as páginas de https://datajud-wiki.cnj.jus.br/api-publica/ (Acesso, Endpoints, Exemplos 1 a 3, Glossário) e o [Termo de Uso v1.2](https://formularios.cnj.jus.br/wp-content/uploads/2023/11/Termos-de-uso-api-publica-V1.2.pdf). Como a wiki é pequena, a leitura foi direta, sem dividir em subtemas.

## Respostas curtas

- **CPF, CNPJ, nome da parte, advogado e OAB: não existem na API.** O glossário não tem esses campos e a página inicial cita o "resguardo de processos sigilosos e dados de partes".
- **Autenticação:** `Authorization: APIKey <chave pública>`. O CNJ publica a chave em [Acesso](https://datajud-wiki.cnj.jus.br/api-publica/acesso) e pode trocá-la a qualquer momento.
- **Um endereço por tribunal:** `POST /api_publica_<tribunal>/_search`, com Query DSL do Elasticsearch. A wiki não descreve busca em todos de uma vez.
- **Termo de uso:** uso não comercial (3.3 e 3.8) e até 120 requisições por minuto (3.13). O dono do projeto decidiu manter ligado e desligar se o CNJ barrar.

## Endpoints

STJ, TST, TSE, STM; TRF1 a TRF6; 27 TJs; TRT1 a TRT24; 27 TREs (`tre-uf`, e `tre-dft`); TJMMG, TJMRS e TJMSP. O STF e o CNJ ficam fora. A lista do Rito (`indiceDataJud`, em `api/src/cnj.js`) tem os mesmos 91 endereços.

## Campos pesquisáveis e uso no Rito

| Campo | Na tela Consulta |
|---|---|
| `numeroProcesso` | busca direta; o tribunal sai do próprio número |
| `classe.codigo` / `classe.nome` | pesquisa, por código ou palavras |
| `assuntos.codigo` / `assuntos.nome` | pesquisa, por código ou palavras |
| `orgaoJulgador.codigo` / `.nome` | pesquisa, por código ou palavras |
| `orgaoJulgador.codigoMunicipioIBGE` | só na API do Rito (`municipio`) |
| `grau` | pesquisa |
| `dataAjuizamento` | pesquisa por período (ISO e compacta) |
| `movimentos`, `complementosTabelados` | mostrados na busca por número |
| `sistema`, `formato`, `nivelSigilo` | sigilo sempre escondido; os outros aparecem na capa do processo cadastrado |

Paginação: `sort` por `@timestamp` e `search_after` com o valor do último registro. O total para de ser exato em 10.000 (`relation: gte`).

## Decisões

1. Nome e OAB continuam no DJEN, que tem esses campos.
2. CPF/CNPJ de qualquer pessoa depende de API paga; a integração com o Juri+ existe no código, mas o dono do projeto decidiu não usar (31/12/2026). Na tela, o CPF/CNPJ acha só clientes do escritório.
3. Não conferido ao vivo no desenvolvimento: a pesquisa por nome (`match`) e por período em cada tribunal.
