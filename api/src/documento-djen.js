// CPF/CNPJ no DJEN, sem login e sem custo. O DJEN não tem campo de documento, mas o número às vezes sai escrito no teor da
// publicação: procura o texto e só aproveita a publicação em que o número aparece mesmo, inteiro. Quem não tem o CPF
// publicado não aparece aqui: resultado vazio não é certidão negativa. Nada é guardado além do registro mascarado.
import { consultarComunicacoes } from './djen.js';

const MAX_PAGINAS = 3; // por grafia: quem pede está esperando na tela e o limite do DJEN é um só
const so = (s) => String(s).replace(/\D/g, '');
const formatar = (d) => (d.length === 11
  ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
  : d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5'));
const EM_SEGREDO = /(tramita|corre|processo|autos)\W+(\w+\W+){0,3}(em|sob)\s+segredo\s+de\s+justi[çc]a/i;

/** O documento aparece inteiro no texto (com ou sem pontuação), sem ser pedaço de um número maior? */
export function temDocumento(texto, doc) {
  const d = so(doc);
  const re = new RegExp(`(?<!\\d)${[...d].join('[.\\-/\\s]?')}(?!\\d)`);
  return re.test(String(texto || ''));
}

// { itens, completo, nomes }: nomes = destinatários dessas publicações, do que mais aparece para o que menos aparece.
// Pode ser o dono do documento ou a outra parte: quem consulta escolhe.
export async function publicacoesComDocumento(doc, { inicio, fim }) {
  const achadas = new Map();
  let completo = true;
  for (const texto of [formatar(so(doc)), so(doc)]) {
    const r = await consultarComunicacoes({ texto, inicio, fim, maxPaginas: MAX_PAGINAS });
    completo &&= r.completo;
    for (const i of r.itens) if (temDocumento(i.texto, doc) && !EM_SEGREDO.test(i.texto)) achadas.set(i.id, i);
  }
  const itens = [...achadas.values()];
  const vezes = new Map();
  for (const i of itens) {
    if (i.ativo === false) continue;
    for (const n of new Set((i.destinatarios || []).map((x) => String(x.nome || '').trim()).filter((x) => x.includes(' ')))) vezes.set(n, (vezes.get(n) || 0) + 1);
  }
  return { itens, completo, nomes: [...vezes].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n]) => n) };
}
