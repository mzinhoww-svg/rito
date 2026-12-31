// O que o painel geral (src/admin-geral.js) decide e o Rito dos escritórios respeita: módulos desligados (pelo plano ou
// pelo escritório), limites do plano (usuários ativos e processos) e o aviso que aparece no painel de todo mundo.
import { query } from './db.js';
import { falha } from './http.js';

// módulos que dá para desligar (ids de src/cargos.js). Radar, clientes, processos, equipe e configurações são o núcleo.
export const MODULOS_DESLIGAVEIS = [
  { id: 'whatsapp', nome: 'WhatsApp e assistente' },
  { id: 'agenda', nome: 'Agenda e tarefas' },
  { id: 'documentos', nome: 'Documentos e acervo' },
  { id: 'intimacoes', nome: 'Intimações' },
  { id: 'pecas', nome: 'Peças e petições' },
  { id: 'financeiro', nome: 'Financeiro e faturamento' },
  { id: 'relatorios', nome: 'Relatórios e jurimetria' },
  { id: 'chat', nome: 'Chat da equipe' },
];
const IDS = new Set(MODULOS_DESLIGAVEIS.map((m) => m.id));
export const modulosValidos = (lista, campo = 'os módulos') => {
  if (lista === null || lista === undefined) return [];
  if (!Array.isArray(lista) || lista.some((m) => !IDS.has(m))) falha(400, `Confira ${campo}.`);
  return [...new Set(lista)];
};

// ajustes da plataforma guardados pelo painel geral (aviso, cobrança...): o admin-geral grava aqui ao carregar e salvar
export const configPlataforma = {};

// módulos desligados de um escritório: os do plano + os do próprio escritório. Cache curto (o admin limpa ao salvar).
const cache = new Map();
export const limparCachePlataforma = (contaId) => (contaId ? cache.delete(contaId) : cache.clear());
export async function modulosDesligados(contaId) {
  const c = cache.get(contaId);
  if (c && c.ate > Date.now()) return c.lista;
  const r = (await query(`SELECT c.modulos_desligados AS conta, coalesce(p.modulos_desligados, '{}') AS plano
    FROM contas c LEFT JOIN admin_planos p ON p.id = c.plano_id WHERE c.id = $1`, [contaId])).rows[0];
  const lista = r ? [...new Set([...(r.conta || []), ...(r.plano || [])])] : [];
  cache.set(contaId, { lista, ate: Date.now() + 30000 });
  return lista;
}

// limite do plano: chamado dentro da conta (comConta), antes de criar usuário, reativar usuário ou cadastrar processo
export async function exigirLimite(tipo) {
  const l = (await query(`SELECT p.nome, p.limite_usuarios, p.limite_processos FROM contas c JOIN admin_planos p ON p.id = c.plano_id
    WHERE c.id = conta_atual()`)).rows[0];
  const max = l?.[`limite_${tipo}`];
  if (!max) return;
  const uso = (await query('SELECT * FROM uso_da_conta()')).rows[0];
  if (uso[tipo] >= max) {
    falha(403, `O plano ${l.nome} permite até ${max} ${tipo === 'usuarios' ? 'usuários ativos' : 'processos'}. Fale com o Rito para mudar de plano.`);
  }
}

// o que o painel do escritório precisa saber da plataforma (vai junto com GET /api/eu)
export async function infoPlataforma(contaId) {
  const c = (await query('SELECT teste_ate FROM contas WHERE id = $1', [contaId])).rows[0];
  const a = configPlataforma.aviso;
  const emTeste = !!c?.teste_ate;
  const valeAviso = a?.texto && (!a.ate || a.ate >= new Date().toISOString().slice(0, 10))
    && (a.publico === 'todos' || !a.publico || (a.publico === 'teste' && emTeste) || (a.publico === 'pagantes' && !emTeste));
  return {
    modulos_desligados: await modulosDesligados(contaId),
    aviso: valeAviso ? { texto: a.texto, tipo: a.tipo || 'info', id: a.id || null } : null,
    teste_ate: c?.teste_ate || null,
  };
}
