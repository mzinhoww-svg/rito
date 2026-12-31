// Busca de processos por CPF/CNPJ de qualquer pessoa. O DataJud e o DJEN não buscam por documento (o CNJ protege os
// dados das partes): usa a API paga do Juri+ (https://jurimais.com.br/docs), desligada até existir JURIMAIS_API_KEY.
//   GET /api/v1/processos/busca?cpf=|cnpj=   Authorization: Bearer <chave>
//   → { total, total_disponivel?, processos: [{ numero, tribunal, classe, assunto, data_ajuizamento,
//        partes: [{ nome, tipo, polo }], possivel_homonimo }] }   404 = nada encontrado (não cobra)
// Formato lido na documentação em 31/12/2026; ainda não conferido com chave de verdade.
// Cada busca custa dinheiro de quem hospeda o Rito: há limite por mês (escritório e instalação) e a mesma busca
// repetida em 24 h sai da memória, sem cobrar. Os termos do Juri+ pedem autorização por escrito para revender.
import { linha, query } from './db.js';
import { falha } from './http.js';
import { cpfValido, cnpjValido } from './sigilo.js';
import { lerNumeroCnj } from './cnj.js';

const VALIDADE_MS = 24 * 3600000;
const MAX_MEMORIA = 300;
const MAX_ESPERA = 3; // cada pedido esperando segura uma conexão do banco
const memoria = new Map(); // conta:documento → { ate, dados }
let fila = Promise.resolve(); // uma busca por vez: o limite é conferido e gasto sem corrida
let naFila = 0;

const limite = (nome, padrao) => { const n = Number(process.env[nome] || padrao); return Number.isInteger(n) && n >= 0 ? n : padrao; };
export const documentoLigado = () => !!process.env.JURIMAIS_API_KEY;
export const mascararDocumento = (d) => (d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : `**.***.${d.slice(5, 8)}/${d.slice(8, 12)}-**`);

export async function situacaoDocumento() {
  if (!documentoLigado()) return { ligado: false, limite: 0, restantes: 0 };
  const uso = await linha('SELECT * FROM consultas_cobradas_no_mes()');
  const max = limite('CONSULTA_DOC_LIMITE_ESCRITORIO', 10);
  return { ligado: true, limite: max, restantes: Math.max(0, Math.min(max - uso.escritorio, limite('CONSULTA_DOC_LIMITE_TOTAL', 100) - uso.total)) };
}

const txt = (v, max = 200) => (v === null || v === undefined || typeof v === 'object' ? null : String(v).slice(0, max) || null);
export function normalizarJurimais(j) {
  if (!j || !Array.isArray(j.processos)) return null;
  const processos = new Map();
  for (const p of j.processos) {
    const cnj = lerNumeroCnj(p?.numero);
    if (cnj.erro || processos.has(cnj.limpo)) continue;
    processos.set(cnj.limpo, {
      numero_limpo: cnj.limpo, numero_cnj: cnj.formatado, tribunal: txt(p.tribunal, 20), classe: txt(p.classe), assunto: txt(p.assunto),
      data_ajuizamento: /^\d{4}-\d{2}-\d{2}/.test(String(p.data_ajuizamento || '')) ? String(p.data_ajuizamento).slice(0, 10) : null,
      possivel_homonimo: p.possivel_homonimo === true,
      partes: (Array.isArray(p.partes) ? p.partes : []).slice(0, 20).map((x) => ({ nome: txt(x?.nome), polo: txt(x?.polo, 40) || txt(x?.tipo, 40) })).filter((x) => x.nome),
    });
  }
  return { total: Math.max(Number(j.total_disponivel) || 0, Number(j.total) || 0, processos.size), processos: [...processos.values()] };
}

// { dados, cobrada } ou { erro, cobrada }: na dúvida (tempo esgotado, resposta estranha) conta como cobrada
async function chamar(tipo, doc) {
  let resp;
  try {
    resp = await fetch(`${process.env.JURIMAIS_URL || 'https://jurimais.com.br'}/api/v1/processos/busca?${tipo}=${doc}`, {
      headers: { Authorization: `Bearer ${process.env.JURIMAIS_API_KEY}`, Accept: 'application/json' },
      redirect: 'error', signal: AbortSignal.timeout(Number(process.env.JURIMAIS_TEMPO_LIMITE_MS) || 40000),
    });
  } catch (e) {
    return { erro: 'A busca por CPF/CNPJ demorou ou está fora do ar. Tente de novo em alguns minutos.', cobrada: e.name === 'TimeoutError' };
  }
  if (resp.status === 404) return { dados: { total: 0, processos: [] }, cobrada: false };
  if (!resp.ok) {
    await resp.body?.cancel().catch(() => {});
    console.error(`Busca por CPF/CNPJ: o fornecedor respondeu HTTP ${resp.status}.`); // nunca o documento
    return { erro: resp.status === 429 ? 'Muitas buscas ao mesmo tempo. Tente de novo em um minuto.' : 'A busca por CPF/CNPJ está indisponível agora. Avise o suporte do Rito.', cobrada: false };
  }
  const dados = normalizarJurimais(await resp.json().catch(() => null));
  return dados ? { dados, cobrada: true } : { erro: 'A busca por CPF/CNPJ devolveu uma resposta que o Rito não entendeu.', cobrada: true };
}

export async function consultarDocumento(doc, u) {
  if (!documentoLigado()) falha(503, 'A busca por CPF/CNPJ ainda não está ligada neste Rito.');
  const tipo = cpfValido(doc) ? 'cpf' : cnpjValido(doc) ? 'cnpj' : falha(400, 'CPF ou CNPJ inválido. Confira os números.');
  if (naFila >= MAX_ESPERA) falha(503, 'Muitas buscas ao mesmo tempo. Tente de novo em um minuto.');
  naFila++;
  const vez = fila.then(async () => {
    const chave = `${u.conta_id}:${doc}`;
    const salvo = memoria.get(chave);
    const repetida = !!salvo && salvo.ate > Date.now();
    if (!repetida && (await situacaoDocumento()).restantes < 1) falha(429, 'O limite de buscas por CPF/CNPJ deste mês acabou.');
    const r = repetida ? { dados: salvo.dados, cobrada: false } : await chamar(tipo, doc);
    if (r.dados || r.cobrada) {
      await query('INSERT INTO consultas_registro (usuario_id, tipo, termo, resultados, cobrada) VALUES ($1, $2, $3, $4, $5)',
        [u.id, tipo, mascararDocumento(doc), r.dados ? r.dados.processos.length : null, r.cobrada]);
    }
    if (!r.dados) falha(503, r.erro);
    if (!repetida) {
      if (memoria.size >= MAX_MEMORIA) memoria.delete(memoria.keys().next().value);
      memoria.set(chave, { ate: Date.now() + VALIDADE_MS, dados: r.dados });
    }
    return { tipo, termo: mascararDocumento(doc), ...r.dados, repetida };
  }).finally(() => { naFila--; });
  fila = vez.catch(() => {});
  return vez;
}
