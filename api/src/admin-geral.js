// Painel geral do revendedor (página /admin/): todos os escritórios, os testes grátis das páginas de vendas (A = /conheca/,
// B = /conheca-b/) e um funil de vendas simples (etapas, notas, próximo contato, WhatsApp).
//
// Quem entra: só os números em ADMIN_WHATSAPP (separados por vírgula), com código de 6 dígitos que chega pelo WhatsApp,
// igual ao login dos escritórios (src/acesso-whatsapp.js): a pessoa manda a mensagem pronta, o gateway responde com o
// código e avisa o Rito de quem escreveu; o código só vale se quem escreveu for o número de admin. ADMIN_SENHA (opcional,
// 16+ caracteres) é a porta reserva para quando o WhatsApp cair: número de admin + senha.
// A sessão do admin é outra (tabela admin_sessoes, cookie rito_admin só em /api/admin, SameSite=Strict, 12 h): não
// abre nenhum escritório, e a sessão de um escritório não abre o admin.
import crypto from 'node:crypto';
import { banco, bancoAberto, comConta, query } from './db.js';
import { falha, texto, inteiro, opcao, data } from './http.js';
import { excedeu, ipDe, cookieSeguro, criarSessao } from './auth.js';
import { registrarAuditoria } from './auditoria.js';
import { configAcesso, normalizarWhatsapp, mostrarNumero as mostrarNumeroWa, pedirCodigo } from './acesso-whatsapp.js';
import { MODULOS_DESLIGAVEIS, modulosValidos, configPlataforma, limparCachePlataforma } from './plataforma.js';
import { configPagamento, resumoPagamento, criarLinkPagamento, cancelarLinkPagamento, lerWebhookPagamento } from './pagamentos.js';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const COOKIE = 'rito_admin';
const HORAS_SESSAO = 12;
const MIN_PEDIDO = 30;
const MIN_OTP = 10;
const mostrarNumero = (n) => (n === 'sistema' ? 'Automático' : mostrarNumeroWa(n));
const SISTEMA = { whatsapp: 'sistema' };
const ETAPAS = ['novo', 'contato', 'demo', 'negociacao', 'cliente', 'perdido'];
const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const aleatorio = (n = 24) => crypto.randomBytes(n).toString('base64url');

export const numerosAdmin = (env = process.env) => new Set(String(env.ADMIN_WHATSAPP || '').split(',')
  .map((s) => normalizarWhatsapp(s)).filter(Boolean));
const ehAdmin = (numero) => !!numero && numerosAdmin().has(numero);
const iguais = (a, b) => { const x = Buffer.from(sha(a)); const y = Buffer.from(sha(b)); return crypto.timingSafeEqual(x, y); };

// ---------- sessão ----------
function lerCookie(req) {
  for (const parte of String(req.headers.cookie || '').split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === COOKIE) return v.join('=');
  }
  return null;
}
const cookie = (valor, maxAge, req) => `${COOKIE}=${valor}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${cookieSeguro(req) ? '; Secure' : ''}`;

async function criarSessaoAdmin(res, req, numero) {
  const token = aleatorio(32);
  await banco().query(`INSERT INTO admin_sessoes (id, whatsapp, expira_em, ip, agente) VALUES ($1, $2, now() + make_interval(hours => $3), $4, $5)`,
    [sha(token), numero, HORAS_SESSAO, ipDe(req).slice(0, 60), String(req.headers['user-agent'] || '').slice(0, 300)]);
  res.setHeader('Set-Cookie', cookie(token, HORAS_SESSAO * 3600, req));
  console.warn(`[admin] entrou ${numero.slice(0, 4)}…${numero.slice(-2)} ip=${ipDe(req)}`);
  return { whatsapp: mostrarNumero(numero) };
}
async function adminDaRequisicao(req) {
  const token = lerCookie(req);
  if (!token || !/^[A-Za-z0-9_-]{30,64}$/.test(token)) return null;
  const s = (await banco().query('SELECT whatsapp FROM admin_sessoes WHERE id = $1 AND expira_em > now()', [sha(token)])).rows[0];
  // o número saiu de ADMIN_WHATSAPP: a sessão para de valer na hora
  return s && ehAdmin(s.whatsapp) ? s : null;
}

// ---------- leads: os testes grátis entram sozinhos ----------
export async function sincronizarLeads() {
  await banco().query(`INSERT INTO admin_leads (whatsapp, nome, escritorio, origem, criado_em)
    SELECT DISTINCT ON (n) n, nome, escritorio, coalesce(origem, 'a'), criado_em
      FROM (SELECT coalesce(whatsapp_confirmado, whatsapp) AS n, nome, escritorio, origem, criado_em
              FROM acessos_whatsapp WHERE tipo = 'teste') t
     ORDER BY n, criado_em
    ON CONFLICT (whatsapp) WHERE whatsapp IS NOT NULL DO NOTHING`);
  await banco().query(`UPDATE admin_leads l SET conta_id = u.conta_id, atualizado_em = now()
    FROM usuarios u WHERE u.whatsapp = l.whatsapp AND u.papel = 'dono' AND l.conta_id IS NULL`);
}

// situação do teste de um lead: cliente (pagante), em teste (dias), vencido, pendente (não mandou o código) ou sem teste
const SQL_LEADS = `SELECT l.*, pl.nome AS plano_nome, c.nome AS conta_nome, c.ativo AS conta_ativa, c.teste_ate,
    (SELECT count(*)::int FROM admin_notas n WHERE n.lead_id = l.id) AS notas,
    (SELECT texto FROM admin_notas n WHERE n.lead_id = l.id ORDER BY criado_em DESC, id DESC LIMIT 1) AS ultima_nota,
    (SELECT max(a.criado_em) FROM acessos_whatsapp a WHERE a.tipo = 'teste' AND a.usuario_id IS NULL AND a.expira_em > now()
       AND (a.whatsapp = l.whatsapp OR a.whatsapp_confirmado = l.whatsapp)) AS pedido_aberto,
    (SELECT max(u.ultimo_acesso) FROM usuarios u WHERE u.conta_id = l.conta_id) AS ultimo_acesso
  FROM admin_leads l LEFT JOIN contas c ON c.id = l.conta_id LEFT JOIN admin_planos pl ON pl.id = l.plano_id`;

function situacao(r) {
  if (r.conta_id) {
    if (r.conta_ativa === false) return { situacao: 'suspenso', dias: null };
    if (!r.teste_ate) return { situacao: 'cliente', dias: null };
    const dias = Math.ceil((new Date(r.teste_ate) - Date.now()) / 86400000);
    return dias > 0 ? { situacao: 'teste', dias } : { situacao: 'vencido', dias };
  }
  if (r.pedido_aberto) return { situacao: 'pendente', dias: null };
  return { situacao: r.origem === 'manual' ? 'sem_teste' : 'nao_confirmou', dias: null };
}
const lead = (r) => ({
  id: r.id, nome: r.nome, escritorio: r.escritorio, whatsapp: r.whatsapp, whatsapp_fmt: r.whatsapp ? mostrarNumero(r.whatsapp) : null,
  origem: r.origem, etapa: r.etapa, conta_id: r.conta_id, conta_nome: r.conta_nome, teste_ate: r.teste_ate,
  valor_mensal: r.valor_mensal === null ? null : Number(r.valor_mensal), proximo_contato: r.proximo_contato
    ? (r.proximo_contato instanceof Date ? r.proximo_contato.toISOString().slice(0, 10) : String(r.proximo_contato).slice(0, 10)) : null,
  criado_em: r.criado_em, atualizado_em: r.atualizado_em, notas: r.notas, ultima_nota: r.ultima_nota,
  ultimo_acesso: r.ultimo_acesso, motivo_perda: r.motivo_perda, plano_id: r.plano_id, plano_nome: r.plano_nome, ...situacao(r),
});

// ---------- registro (log) de tudo o que o admin muda ----------
async function registrar(req, adm, { acao, contaId = null, entidade = null, alvoId = null, antes = null, depois = null }) {
  await banco().query(`INSERT INTO admin_registro (admin, ip, acao, conta_id, entidade, alvo_id, antes, depois)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, [adm.whatsapp, req ? ipDe(req).slice(0, 60) : null, acao, contaId, entidade, alvoId,
    antes ? JSON.stringify(antes) : null, depois ? JSON.stringify(depois) : null]);
  // o escritório também vê na auditoria dele que foi o admin do Rito
  if (contaId) {
    await comConta(contaId, () => registrarAuditoria({ usuario: { id: null, nome: adm === SISTEMA ? 'Rito (automático)' : 'Admin do Rito' }, acao: `admin.${acao}`, entidade: entidade || 'escritorio',
      entidadeId: alvoId ?? contaId, antes, depois, req })).catch(() => {});
  }
}
// só os campos que mudaram (para o registro ficar legível)
function diferenca(antes, depois) {
  const a = {}; const d = {};
  for (const k of Object.keys(depois)) {
    if (JSON.stringify(antes[k] ?? null) !== JSON.stringify(depois[k] ?? null)) { a[k] = antes[k] ?? null; d[k] = depois[k] ?? null; }
  }
  return Object.keys(d).length ? { antes: a, depois: d } : null;
}

const bool = (v, campo) => { if (typeof v !== 'boolean') falha(400, `${campo} precisa ser sim ou não.`); return v; };
const num = (v) => (v === null || v === undefined ? null : Number(v));

// ---------- ajustes da plataforma: gravados no banco, valem por cima das variáveis de ambiente ----------
const CONFIG = {
  teste_gratis: { env: 'TESTE_GRATIS', ler: (v) => v === '1', gravar: (v) => (v ? '1' : '0'), validar: (v) => bool(v, 'Teste grátis ligado') },
  teste_dias: { env: 'TESTE_DIAS', ler: (v) => Math.min(90, Math.max(1, Number(v) || 14)), gravar: (v) => String(v),
    validar: (v) => inteiro(v, { campo: 'Os dias de teste', min: 1, max: 90, obrigatorio: true }) },
  cadastro_aberto: { env: 'CADASTRO_ABERTO', ler: (v) => v === '1', gravar: (v) => (v ? '1' : '0'), validar: (v) => bool(v, 'Cadastro aberto') },
  // guardados só no banco (src/plataforma.js lê da memória)
  aviso: { mem: true, padrao: null, validar: (v) => {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v !== 'object' || Array.isArray(v)) falha(400, 'Aviso inválido.');
    const t = texto(v.texto, { campo: 'o texto do aviso', max: 300 });
    if (!t) return null;
    const a = { texto: t, tipo: opcao(v.tipo, ['info', 'alerta'], { campo: 'o tipo do aviso', padrao: 'info' }),
      publico: opcao(v.publico, ['todos', 'teste', 'pagantes'], { campo: 'para quem', padrao: 'todos' }), ate: data(v.ate, { campo: 'a data final do aviso' }) };
    return { ...a, id: sha(JSON.stringify(a)).slice(0, 10) };
  } },
  dia_vencimento: { mem: true, padrao: 10, validar: (v) => inteiro(v, { campo: 'O dia do vencimento', min: 1, max: 28, obrigatorio: true }) },
  suspender_apos_dias: { mem: true, padrao: 0, validar: (v) => inteiro(v, { campo: 'Os dias de atraso', min: 0, max: 90, obrigatorio: true }) },
  pix_chave: { mem: true, padrao: null, validar: (v) => texto(v, { campo: 'a chave Pix', max: 100 }) },
  pix_nome: { mem: true, padrao: null, validar: (v) => texto(v, { campo: 'o nome do recebedor', max: 60 }) },
  dias_parado: { mem: true, padrao: 7, validar: (v) => inteiro(v, { campo: 'Os dias sem uso', min: 1, max: 90, obrigatorio: true }) },
};
export async function carregarConfigAdmin() {
  for (const r of (await banco().query('SELECT chave, valor FROM admin_config')).rows) {
    const c = CONFIG[r.chave];
    if (c?.mem) configPlataforma[r.chave] = r.valor;
    else if (c) process.env[c.env] = c.gravar(r.valor);
  }
  await cobrarAtrasados().catch((e) => console.error('[admin] cobranças atrasadas:', e.message));
}
const lerConfig = () => Object.fromEntries(Object.entries(CONFIG).map(([k, c]) => [k, c.mem ? (configPlataforma[k] ?? c.padrao) : c.ler(process.env[c.env])]));
async function editarConfig(req, adm, c) {
  const antes = lerConfig();
  const depois = { ...antes };
  for (const k of Object.keys(CONFIG)) if (k in c) depois[k] = CONFIG[k].validar(c[k]);
  const dif = diferenca(antes, depois);
  if (!dif) return { ok: true, mudou: false, config: antes };
  for (const k of Object.keys(dif.depois)) {
    await banco().query(`INSERT INTO admin_config (chave, valor, atualizado_em) VALUES ($1, $2, now())
      ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`, [k, JSON.stringify(depois[k])]);
    if (CONFIG[k].mem) configPlataforma[k] = depois[k];
    else process.env[CONFIG[k].env] = CONFIG[k].gravar(depois[k]);
  }
  await registrar(req, adm, { acao: 'config.editar', entidade: 'config', ...dif });
  return { ok: true, mudou: true, config: lerConfig() };
}

// ---------- planos de venda ----------
const SQL_PLANOS = `SELECT p.*, (SELECT count(*)::int FROM contas c WHERE c.plano_id = p.id) AS escritorios
  FROM admin_planos p ORDER BY p.ativo DESC, p.ordem, p.preco_mensal, p.id`;
const plano = (p) => ({ ...p, preco_mensal: Number(p.preco_mensal) });
const CAMPOS_PLANO = ['nome', 'descricao', 'preco_mensal', 'limite_usuarios', 'limite_processos', 'ativo', 'ordem', 'modulos_desligados'];
function dadosPlano(c, antes = null) {
  const d = antes ? Object.fromEntries(CAMPOS_PLANO.map((k) => [k, k === 'preco_mensal' ? Number(antes[k]) : antes[k]]))
    : { nome: null, descricao: null, preco_mensal: 0, limite_usuarios: null, limite_processos: null, ativo: true, ordem: 0, modulos_desligados: [] };
  if ('modulos_desligados' in c) d.modulos_desligados = modulosValidos(c.modulos_desligados);
  if ('nome' in c || !antes) d.nome = texto(c.nome, { campo: 'o nome do plano', max: 60, obrigatorio: true });
  if ('descricao' in c) d.descricao = texto(c.descricao, { campo: 'a descrição', max: 500 });
  if ('preco_mensal' in c) d.preco_mensal = valor(c.preco_mensal) ?? 0;
  if ('limite_usuarios' in c) d.limite_usuarios = inteiro(c.limite_usuarios, { campo: 'O limite de usuários', min: 1, max: 10000 });
  if ('limite_processos' in c) d.limite_processos = inteiro(c.limite_processos, { campo: 'O limite de processos', min: 1, max: 10000000 });
  if ('ativo' in c) d.ativo = bool(c.ativo, 'Plano ativo');
  if ('ordem' in c) d.ordem = inteiro(c.ordem, { campo: 'A ordem', min: 0, max: 1000 }) ?? 0;
  return d;
}
async function salvarPlano(req, adm, id, c) {
  const antes = id ? (await banco().query('SELECT * FROM admin_planos WHERE id = $1', [id])).rows[0] : null;
  if (id && !antes) falha(404, 'Plano não encontrado.');
  const d = dadosPlano(c, antes);
  const v = CAMPOS_PLANO.map((k) => d[k]);
  try {
    if (!id) {
      const r = await banco().query(`INSERT INTO admin_planos (${CAMPOS_PLANO.join(', ')}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`, v);
      await registrar(req, adm, { acao: 'plano.criar', entidade: 'plano', alvoId: r.rows[0].id, depois: d });
      return { ok: true, id: r.rows[0].id };
    }
    const dif = diferenca(Object.fromEntries(CAMPOS_PLANO.map((k) => [k, k === 'preco_mensal' ? Number(antes[k]) : antes[k]])), d);
    if (!dif) return { ok: true, mudou: false };
    await banco().query(`UPDATE admin_planos SET ${CAMPOS_PLANO.map((k, i) => `${k} = $${i + 2}`).join(', ')}, atualizado_em = now() WHERE id = $1`, [id, ...v]);
    await registrar(req, adm, { acao: 'plano.editar', entidade: 'plano', alvoId: id, ...dif });
    limparCachePlataforma();
    return { ok: true, mudou: true };
  } catch (e) {
    if (e.code === '23505') falha(409, 'Já existe um plano com este nome.');
    throw e;
  }
}
async function planoExiste(id) {
  if (id === null) return null;
  if (!(await banco().query('SELECT 1 FROM admin_planos WHERE id = $1', [id])).rowCount) falha(400, 'Plano não encontrado.');
  return id;
}

// ---------- ficha do escritório (tudo editável) ----------
const PAPEIS = ['dono', 'advogado', 'estagiario', 'secretaria'];
const CAMPOS_USUARIO = 'id, nome, email, papel, oab, ativo, whatsapp, telefone, criado_em, ultimo_acesso';
async function contaOu404(id) {
  const c = (await banco().query(`SELECT id, nome, ativo, teste_ate, criado_em, plano_id, valor_mensal, nota_admin, modulos_desligados, cupom_id,
    to_char(cupom_desde, 'YYYY-MM-DD') AS cupom_desde, suspenso_por, avisado_em, documento FROM contas WHERE id = $1`, [id])).rows[0];
  if (!c) falha(404, 'Escritório não encontrado.');
  return { ...c, valor_mensal: num(c.valor_mensal) };
}
async function fichaEscritorio(id) {
  const conta = await contaOu404(id);
  const usuarios = (await banco().query(`SELECT ${CAMPOS_USUARIO},
      (SELECT count(*)::int FROM sessoes s WHERE s.usuario_id = u.id AND s.expira_em > LOCALTIMESTAMP(0)) AS sessoes
    FROM usuarios u WHERE conta_id = $1 ORDER BY (papel = 'dono') DESC, nome`, [id])).rows
    .map((u) => ({ ...u, whatsapp_fmt: u.whatsapp ? mostrarNumero(u.whatsapp) : null, email_ficticio: /@teste\.rito$/.test(u.email) }));
  const dentro = await comConta(id, async () => {
    const [n] = (await query(`SELECT (SELECT count(*)::int FROM processos) AS processos, (SELECT count(*)::int FROM clientes) AS clientes,
      (SELECT count(*)::int FROM prazos) AS prazos`)).rows;
    const aj = (await query('SELECT dados FROM ajustes')).rows[0];
    return { numeros: n, ajustes: aj?.dados || {} };
  });
  const lead = (await banco().query('SELECT id, etapa, valor_mensal, origem FROM admin_leads WHERE conta_id = $1', [id])).rows[0] || null;
  const registro = (await banco().query(`SELECT id, criado_em, acao, entidade, alvo_id, antes, depois FROM admin_registro
    WHERE conta_id = $1 ORDER BY criado_em DESC, id DESC LIMIT 50`, [id])).rows;
  const planos = (await banco().query(`SELECT id, nome, preco_mensal, limite_usuarios, limite_processos, ativo FROM admin_planos
    WHERE ativo OR id = $1 ORDER BY ordem, preco_mensal, id`, [conta.plano_id])).rows.map(plano);
  const cupons = (await banco().query(`SELECT id, codigo, percentual, valor, meses, ativo FROM admin_cupons
    WHERE (ativo AND (validade IS NULL OR validade >= current_date)) OR id = $1 ORDER BY codigo`, [conta.cupom_id])).rows.map(cupom);
  const cobrancas = (await banco().query(`${SQL_COBRANCAS} WHERE b.conta_id = $1 ORDER BY b.vencimento DESC LIMIT 24`, [id])).rows.map(cobranca);
  return { conta: { ...conta, ...situacao({ conta_id: conta.id, conta_ativa: conta.ativo, teste_ate: conta.teste_ate }) },
    usuarios, ...dentro, lead: lead && { ...lead, valor_mensal: num(lead.valor_mensal) }, registro, planos, cupons, cobrancas, modulos: MODULOS_DESLIGAVEIS };
}

async function editarConta(req, adm, id, c) {
  const antes = await contaOu404(id);
  const depois = { nome: antes.nome, ativo: antes.ativo, teste_ate: antes.teste_ate, plano_id: antes.plano_id, valor_mensal: antes.valor_mensal, nota_admin: antes.nota_admin,
    modulos_desligados: antes.modulos_desligados, cupom_id: antes.cupom_id, documento: antes.documento };
  if ('documento' in c) {
    const d = String(c.documento ?? '').replace(/\D/g, '');
    if (d && d.length !== 11 && d.length !== 14) falha(400, 'CPF (11 números) ou CNPJ (14 números) inválido.');
    depois.documento = d || null;
  }
  if ('modulos_desligados' in c) depois.modulos_desligados = modulosValidos(c.modulos_desligados);
  if ('cupom_id' in c) {
    depois.cupom_id = inteiro(c.cupom_id, { campo: 'O cupom' });
    if (depois.cupom_id && !(await banco().query('SELECT 1 FROM admin_cupons WHERE id = $1 AND ativo AND (validade IS NULL OR validade >= current_date)', [depois.cupom_id])).rowCount) {
      falha(400, 'Cupom não encontrado, desativado ou vencido.');
    }
  }
  if ('plano_id' in c) depois.plano_id = await planoExiste(inteiro(c.plano_id, { campo: 'O plano' }));
  if ('valor_mensal' in c) depois.valor_mensal = valor(c.valor_mensal);
  if ('nota_admin' in c) depois.nota_admin = texto(c.nota_admin, { campo: 'a nota interna', max: 2000 });
  if ('nome' in c) depois.nome = texto(c.nome, { campo: 'o nome do escritório', max: 120, obrigatorio: true });
  if ('ativo' in c) { if (typeof c.ativo !== 'boolean') falha(400, 'ativo precisa ser sim ou não.'); depois.ativo = c.ativo; }
  if ('teste_ate' in c) {
    // null = cliente pagante (o teste não vence); data AAAA-MM-DD = teste até o fim desse dia (horário de Brasília)
    depois.teste_ate = c.teste_ate === null || c.teste_ate === '' ? null : new Date(`${data(c.teste_ate, { campo: 'a data do teste' })}T23:59:59-03:00`);
  }
  const iso = (d) => (d ? new Date(d).toISOString() : null);
  const dif = diferenca({ ...antes, teste_ate: iso(antes.teste_ate) }, { ...depois, teste_ate: iso(depois.teste_ate) });
  if (!dif) return { ok: true, mudou: false };
  await banco().query(`UPDATE contas SET nome = $2, ativo = $3, teste_ate = $4, plano_id = $5, valor_mensal = $6, nota_admin = $7, modulos_desligados = $8,
      cupom_id = $9, cupom_desde = CASE WHEN $9::int IS DISTINCT FROM cupom_id THEN (CASE WHEN $9::int IS NULL THEN NULL ELSE current_date END) ELSE cupom_desde END,
      suspenso_por = CASE WHEN $3 THEN NULL WHEN ativo AND NOT $3 THEN 'admin' ELSE suspenso_por END,
      pagamento_cliente_id = CASE WHEN $10::text IS DISTINCT FROM documento THEN NULL ELSE pagamento_cliente_id END, documento = $10 WHERE id = $1`,
    [id, depois.nome, depois.ativo, depois.teste_ate, depois.plano_id, depois.valor_mensal, depois.nota_admin, depois.modulos_desligados, depois.cupom_id, depois.documento]);
  limparCachePlataforma(id);
  if (antes.ativo && !depois.ativo) await banco().query('DELETE FROM sessoes WHERE usuario_id IN (SELECT id FROM usuarios WHERE conta_id = $1)', [id]);
  if (!depois.teste_ate && antes.teste_ate) await banco().query("UPDATE admin_leads SET etapa = 'cliente', atualizado_em = now() WHERE conta_id = $1", [id]);
  await registrar(req, adm, { acao: 'escritorio.editar', contaId: id, entidade: 'escritorio', alvoId: id, ...dif });
  return { ok: true, mudou: true };
}

async function editarUsuario(req, adm, contaId, uid, c) {
  const antes = (await banco().query(`SELECT ${CAMPOS_USUARIO} FROM usuarios WHERE id = $1 AND conta_id = $2`, [uid, contaId])).rows[0];
  if (!antes) falha(404, 'Usuário não encontrado neste escritório.');
  const depois = { nome: antes.nome, email: antes.email, papel: antes.papel, oab: antes.oab, ativo: antes.ativo, whatsapp: antes.whatsapp, telefone: antes.telefone };
  if ('nome' in c) depois.nome = texto(c.nome, { campo: 'o nome', max: 120, obrigatorio: true });
  if ('email' in c) {
    const e = String(c.email ?? '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || e.length > 200) falha(400, 'E-mail inválido.');
    depois.email = e;
  }
  if ('papel' in c) depois.papel = opcao(c.papel, PAPEIS, { campo: 'o papel' }) || falha(400, 'Papel inválido.');
  if ('oab' in c) depois.oab = texto(c.oab, { campo: 'a OAB', max: 30 });
  if ('telefone' in c) depois.telefone = texto(c.telefone, { campo: 'o telefone', max: 30 });
  if ('ativo' in c) { if (typeof c.ativo !== 'boolean') falha(400, 'ativo precisa ser sim ou não.'); depois.ativo = c.ativo; }
  if ('whatsapp' in c) {
    depois.whatsapp = c.whatsapp ? normalizarWhatsapp(c.whatsapp) : null;
    if (c.whatsapp && !depois.whatsapp) falha(400, 'Confira o número do WhatsApp (com DDD).');
  }
  // o escritório não pode ficar sem um responsável ativo
  if (antes.papel === 'dono' && antes.ativo && (depois.papel !== 'dono' || !depois.ativo)) {
    const outros = (await banco().query("SELECT count(*)::int AS n FROM usuarios WHERE conta_id = $1 AND papel = 'dono' AND ativo AND id <> $2", [contaId, uid])).rows[0].n;
    if (!outros) falha(409, 'Este é o único responsável ativo do escritório. Torne outro usuário responsável antes.');
  }
  const dif = diferenca(antes, depois);
  if (!dif) return { ok: true, mudou: false };
  try {
    await banco().query(`UPDATE usuarios SET nome = $3, email = $4, papel = $5, oab = $6, ativo = $7, whatsapp = $8, telefone = $9
      WHERE id = $1 AND conta_id = $2`, [uid, contaId, depois.nome, depois.email, depois.papel, depois.oab, depois.ativo, depois.whatsapp, depois.telefone]);
  } catch (e) {
    if (e.code === '23505') falha(409, /whatsapp/.test(e.constraint || e.detail || '') ? 'Este WhatsApp já é de outro usuário.' : 'Este e-mail já é de outro usuário.');
    throw e;
  }
  // desativado ou com outro papel: sai na hora (a próxima entrada já vem com o papel novo)
  if ((antes.ativo && !depois.ativo) || antes.papel !== depois.papel) await banco().query('DELETE FROM sessoes WHERE usuario_id = $1', [uid]);
  await registrar(req, adm, { acao: 'usuario.editar', contaId, entidade: 'usuario', alvoId: uid, ...dif });
  return { ok: true, mudou: true };
}

// ---------- números do painel ----------
async function resumo() {
  const q = (sql, p) => banco().query(sql, p).then((r) => r.rows);
  const [esc] = await q(`SELECT count(*) FILTER (WHERE ativo)::int AS ativos,
      count(*) FILTER (WHERE ativo AND teste_ate IS NULL)::int AS clientes,
      count(*) FILTER (WHERE ativo AND teste_ate > now())::int AS em_teste,
      count(*) FILTER (WHERE ativo AND teste_ate > now() AND teste_ate <= now() + interval '3 days')::int AS vencendo,
      count(*) FILTER (WHERE ativo AND teste_ate <= now())::int AS vencidos,
      count(*) FILTER (WHERE NOT ativo)::int AS suspensos
    FROM contas`);
  const ab = await q(`SELECT l.origem, count(*)::int AS leads, count(l.conta_id)::int AS confirmados,
      count(*) FILTER (WHERE l.etapa = 'cliente')::int AS clientes,
      count(*) FILTER (WHERE l.criado_em > now() - interval '7 days')::int AS semana
    FROM admin_leads l WHERE l.origem IN ('a', 'b') GROUP BY l.origem ORDER BY l.origem`);
  const funil = await q(`SELECT etapa, count(*)::int AS n, coalesce(sum(valor_mensal), 0)::float AS valor FROM admin_leads GROUP BY etapa`);
  const [hoje] = await q(`SELECT count(*)::int AS n FROM admin_leads WHERE proximo_contato <= current_date AND etapa NOT IN ('cliente', 'perdido')`);
  // receita: escritórios pagantes (valor combinado > preço do plano > valor do lead) + clientes do funil ainda sem escritório
  const [rec] = await q(`SELECT coalesce(sum(coalesce(c.valor_mensal, p.preco_mensal, l.valor_mensal, 0)), 0)::float AS contas,
      (SELECT coalesce(sum(valor_mensal), 0)::float FROM admin_leads WHERE etapa = 'cliente' AND conta_id IS NULL) AS leads
    FROM contas c LEFT JOIN admin_planos p ON p.id = c.plano_id LEFT JOIN admin_leads l ON l.conta_id = c.id
    WHERE c.ativo AND c.teste_ate IS NULL`);
  const planos = await q(`SELECT p.id, p.nome, count(c.id)::int AS n FROM admin_planos p LEFT JOIN contas c ON c.plano_id = p.id AND c.ativo
    GROUP BY p.id ORDER BY p.ordem, p.preco_mensal, p.id`);
  const [cob] = await q(`SELECT count(*) FILTER (WHERE vencimento < current_date)::int AS atrasadas,
      coalesce(sum(valor - desconto) FILTER (WHERE vencimento < current_date), 0)::float AS valor_atrasado,
      coalesce(sum(valor - desconto), 0)::float AS a_receber FROM admin_cobrancas WHERE situacao = 'pendente'`);
  const dias = lerConfig().dias_parado;
  const [par] = await q(`SELECT count(*)::int AS n FROM contas c WHERE c.ativo AND c.criado_em < LOCALTIMESTAMP(0) - interval '2 days'
    AND coalesce((SELECT max(u.ultimo_acesso) FROM usuarios u WHERE u.conta_id = c.id), '-infinity') < LOCALTIMESTAMP(0) - make_interval(days => $1)`, [dias]);
  return { escritorios: { ...esc, parados: par.n }, ab, funil, contatos_hoje: hoje.n, mrr: rec.contas + rec.leads, planos, cobrancas: cob, config: lerConfig() };
}

async function escritorios() {
  const contas = (await banco().query(`SELECT c.id, c.nome, c.ativo, c.teste_ate, c.criado_em,
      (SELECT count(*)::int FROM usuarios u WHERE u.conta_id = c.id AND u.ativo) AS usuarios,
      (SELECT max(u.ultimo_acesso) FROM usuarios u WHERE u.conta_id = c.id) AS ultimo_acesso,
      c.avisado_em, c.suspenso_por,
      (SELECT count(*)::int FROM admin_cobrancas b WHERE b.conta_id = c.id AND b.situacao = 'pendente' AND b.vencimento < current_date) AS cobrancas_atrasadas,
      d.nome AS dono_nome, d.whatsapp AS dono_whatsapp, d.email AS dono_email,
      l.id AS lead_id, l.origem, l.etapa, coalesce(c.valor_mensal, pl.preco_mensal, l.valor_mensal) AS valor_mensal, pl.nome AS plano_nome
    FROM contas c
    LEFT JOIN admin_planos pl ON pl.id = c.plano_id
    LEFT JOIN LATERAL (SELECT nome, whatsapp, email FROM usuarios u WHERE u.conta_id = c.id AND u.papel = 'dono' ORDER BY u.id LIMIT 1) d ON true
    LEFT JOIN admin_leads l ON l.conta_id = c.id
    ORDER BY c.criado_em DESC, c.id DESC LIMIT 500`)).rows;
  // processos e clientes de cada escritório: contados dentro da conta (essas tabelas têm RLS)
  for (const c of contas) {
    try {
      const [n] = await comConta(c.id, async () => (await query(`SELECT
          (SELECT count(*)::int FROM processos) AS processos, (SELECT count(*)::int FROM clientes) AS clientes`)).rows);
      Object.assign(c, n);
    } catch { c.processos = null; c.clientes = null; }
    const s = situacao({ conta_id: c.id, conta_ativa: c.ativo, teste_ate: c.teste_ate });
    Object.assign(c, s, { parado: estaParado(c),
      dono_whatsapp_fmt: c.dono_whatsapp ? mostrarNumero(c.dono_whatsapp) : null,
      dono_email: c.dono_email && !c.dono_email.endsWith('@teste.rito') ? c.dono_email : null,
      valor_mensal: c.valor_mensal === null ? null : Number(c.valor_mensal),
    });
  }
  return contas;
}

async function acaoEscritorio(req, adm, id, corpo) {
  const antesConta = await contaOu404(id);
  const acao = opcao(corpo.acao, ['estender', 'cliente', 'voltar_teste', 'suspender', 'reativar'], { campo: 'a ação' });
  if (!acao) falha(400, 'Diga a ação.');
  const sqls = {
    estender: ["UPDATE contas SET teste_ate = greatest(coalesce(teste_ate, now()), now()) + make_interval(days => $2) WHERE id = $1 RETURNING id",
      [id, inteiro(corpo.dias ?? 7, { campo: 'os dias', min: 1, max: 90 })]],
    cliente: ['UPDATE contas SET teste_ate = NULL, ativo = true, suspenso_por = NULL WHERE id = $1 RETURNING id', [id]],
    voltar_teste: ["UPDATE contas SET teste_ate = now() + make_interval(days => $2) WHERE id = $1 RETURNING id",
      [id, inteiro(corpo.dias ?? 7, { campo: 'os dias', min: 1, max: 90 })]],
    suspender: ["UPDATE contas SET ativo = false, suspenso_por = 'admin' WHERE id = $1 RETURNING id", [id]],
    reativar: ['UPDATE contas SET ativo = true, suspenso_por = NULL WHERE id = $1 RETURNING id', [id]],
  };
  const [sql, p] = sqls[acao];
  if (!(await banco().query(sql, p)).rowCount) falha(404, 'Escritório não encontrado.');
  // quem foi suspenso sai na hora; virar cliente leva o lead para "cliente"
  if (acao === 'suspender') await banco().query('DELETE FROM sessoes WHERE usuario_id IN (SELECT id FROM usuarios WHERE conta_id = $1)', [id]);
  if (acao === 'cliente') await banco().query("UPDATE admin_leads SET etapa = 'cliente', atualizado_em = now() WHERE conta_id = $1", [id]);
  const depoisConta = await contaOu404(id);
  const iso = (d) => (d ? new Date(d).toISOString() : null);
  const dif = diferenca({ ativo: antesConta.ativo, teste_ate: iso(antesConta.teste_ate) }, { ativo: depoisConta.ativo, teste_ate: iso(depoisConta.teste_ate) });
  await registrar(req, adm, { acao: `escritorio.${acao}`, contaId: id, entidade: 'escritorio', alvoId: id, ...(dif || {}) });
  return { ok: true };
}

// ---------- escritório parado (risco de cancelar) ----------
function estaParado(c) {
  if (!c.ativo) return false;
  const dia = 86400000;
  if (Date.now() - new Date(c.criado_em) < 2 * dia) return false;
  return !c.ultimo_acesso || Date.now() - new Date(c.ultimo_acesso) > lerConfig().dias_parado * dia;
}

// ---------- cupons ----------
const cupom = (r) => ({ ...r, percentual: num(r.percentual), valor: num(r.valor),
  validade: r.validade instanceof Date ? r.validade.toISOString().slice(0, 10) : r.validade ?? null });
const CAMPOS_CUPOM = ['codigo', 'percentual', 'valor', 'meses', 'validade', 'ativo', 'descricao'];
async function salvarCupom(req, adm, id, c) {
  const antes = id ? (await banco().query('SELECT * FROM admin_cupons WHERE id = $1', [id])).rows[0] : null;
  if (id && !antes) falha(404, 'Cupom não encontrado.');
  const d = antes ? Object.fromEntries(CAMPOS_CUPOM.map((k) => [k, cupom(antes)[k]])) : { codigo: null, percentual: null, valor: null, meses: null, validade: null, ativo: true, descricao: null };
  if ('codigo' in c || !antes) {
    d.codigo = String(c.codigo ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9_-]{2,30}$/.test(d.codigo)) falha(400, 'Código do cupom: 2 a 30 letras, números, - ou _ (sem espaço).');
  }
  if ('percentual' in c || 'valor' in c) {
    const pct = c.percentual === '' || c.percentual == null ? null : Number(String(c.percentual).replace(',', '.'));
    const val = c.valor === '' || c.valor == null ? null : valor(c.valor);
    if ((pct === null) === (val === null)) falha(400, 'Diga o desconto em % ou em R$ (um dos dois).');
    if (pct !== null && !(pct > 0 && pct <= 100)) falha(400, 'Percentual entre 1 e 100.');
    d.percentual = pct; d.valor = val;
  }
  if (d.percentual === null && d.valor === null) falha(400, 'Diga o desconto em % ou em R$.');
  if ('meses' in c) d.meses = inteiro(c.meses, { campo: 'Os meses', min: 1, max: 120 });
  if ('validade' in c) d.validade = data(c.validade, { campo: 'a validade' });
  if ('ativo' in c) d.ativo = bool(c.ativo, 'Cupom ativo');
  if ('descricao' in c) d.descricao = texto(c.descricao, { campo: 'a descrição', max: 200 });
  const v = CAMPOS_CUPOM.map((k) => d[k]);
  try {
    if (!id) {
      const r = await banco().query(`INSERT INTO admin_cupons (${CAMPOS_CUPOM.join(', ')}) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, v);
      await registrar(req, adm, { acao: 'cupom.criar', entidade: 'cupom', alvoId: r.rows[0].id, depois: d });
      return { ok: true, id: r.rows[0].id };
    }
    const dif = diferenca(Object.fromEntries(CAMPOS_CUPOM.map((k) => [k, cupom(antes)[k]])), d);
    if (!dif) return { ok: true, mudou: false };
    await banco().query(`UPDATE admin_cupons SET ${CAMPOS_CUPOM.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [id, ...v]);
    await registrar(req, adm, { acao: 'cupom.editar', entidade: 'cupom', alvoId: id, ...dif });
    return { ok: true, mudou: true };
  } catch (e) {
    if (e.code === '23505') falha(409, 'Já existe um cupom com este código.');
    throw e;
  }
}
// desconto do cupom numa mensalidade (meses contados do mês em que o cupom entrou no escritório)
function descontoDe(cp, base, desde, referencia) {
  if (!cp?.id || !cp.ativo || !base) return 0;
  if (cp.meses && desde) {
    const [ay, am] = String(desde).slice(0, 7).split('-').map(Number);
    const [by, bm] = referencia.split('-').map(Number);
    if ((by - ay) * 12 + (bm - am) >= cp.meses) return 0;
  }
  const d = cp.percentual ? Math.round(base * Number(cp.percentual)) / 100 : Math.min(Number(cp.valor), base);
  return Math.round(d * 100) / 100;
}

// ---------- cobranças (mensalidades) ----------
const hojeBR = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const SQL_COBRANCAS = `SELECT b.*, to_char(b.vencimento, 'YYYY-MM-DD') AS venc, to_char(b.pago_em, 'YYYY-MM-DD') AS pago,
    c.nome AS conta_nome, c.ativo AS conta_ativa, c.suspenso_por, d.nome AS dono_nome, d.whatsapp AS dono_whatsapp
  FROM admin_cobrancas b JOIN contas c ON c.id = b.conta_id
  LEFT JOIN LATERAL (SELECT nome, whatsapp FROM usuarios u WHERE u.conta_id = c.id AND u.papel = 'dono' ORDER BY u.id LIMIT 1) d ON true`;
function cobranca(r) {
  const atrasada = r.situacao === 'pendente' && r.venc < hojeBR();
  return { id: r.id, conta_id: r.conta_id, conta_nome: r.conta_nome, conta_ativa: r.conta_ativa, suspenso_por: r.suspenso_por, referencia: r.referencia,
    valor: num(r.valor), desconto: num(r.desconto), total: Math.round((num(r.valor) - num(r.desconto)) * 100) / 100, vencimento: r.venc,
    situacao: r.situacao, atrasada, dias_atraso: atrasada ? Math.round((new Date(hojeBR()) - new Date(r.venc)) / 86400000) : 0,
    pago_em: r.pago, forma: r.forma, obs: r.obs, avisado_em: r.avisado_em, dono_nome: r.dono_nome, dono_whatsapp: r.dono_whatsapp,
    provedor: r.provedor || null, link_pagamento: r.situacao === 'pendente' ? r.link_pagamento || null : null, link_erro: r.situacao === 'pendente' ? r.link_erro || null : null,
    dono_whatsapp_fmt: r.dono_whatsapp ? mostrarNumero(r.dono_whatsapp) : null };
}
const referenciaValida = (v) => {
  const ref = v ? String(v) : hojeBR().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ref)) falha(400, 'Mês inválido (use AAAA-MM).');
  return ref;
};
async function gerarCobrancas(req, adm, c) {
  const ref = referenciaValida(c.referencia);
  const dia = String(lerConfig().dia_vencimento).padStart(2, '0');
  const contas = (await banco().query(`SELECT c.id, coalesce(c.valor_mensal, p.preco_mensal, l.valor_mensal) AS base, c.cupom_desde,
      cp.id AS cp_id, cp.percentual, cp.valor AS cp_valor, cp.meses, cp.ativo AS cp_ativo
    FROM contas c LEFT JOIN admin_planos p ON p.id = c.plano_id LEFT JOIN admin_leads l ON l.conta_id = c.id
    LEFT JOIN admin_cupons cp ON cp.id = c.cupom_id WHERE c.ativo AND c.teste_ate IS NULL`)).rows;
  let criadas = 0;
  const novas = [];
  for (const k of contas) {
    const base = num(k.base);
    if (!base) continue;
    const desc = descontoDe({ id: k.cp_id, ativo: k.cp_ativo, percentual: k.percentual, valor: k.cp_valor, meses: k.meses }, base, k.cupom_desde, ref);
    const r = await banco().query(`INSERT INTO admin_cobrancas (conta_id, referencia, valor, desconto, vencimento) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (conta_id, referencia) WHERE situacao <> 'cancelado' DO NOTHING RETURNING id`, [k.id, ref, base, desc, `${ref}-${dia}`]);
    criadas += r.rowCount;
    if (r.rowCount) novas.push(r.rows[0].id);
  }
  await registrar(req, adm, { acao: 'cobranca.gerar', entidade: 'cobranca', depois: { referencia: ref, criadas } });
  // cobrança online ligada: já cria o link de cada uma (o erro fica guardado na cobrança e aparece no painel)
  let links = 0;
  if (configPagamento().ativo) {
    for (const id of novas) links += (await gerarLink(req, adm, id).then((x) => (x.link ? 1 : 0), () => 0));
  }
  return { ok: true, criadas, referencia: ref, links };
}
async function criarCobranca(req, adm, c) {
  const contaId = inteiro(c.conta_id, { campo: 'O escritório', obrigatorio: true });
  await contaOu404(contaId);
  const ref = referenciaValida(c.referencia);
  const v = valor(c.valor);
  if (v === null) falha(400, 'Diga o valor.');
  const venc = data(c.vencimento, { campo: 'o vencimento', obrigatorio: true });
  try {
    const r = await banco().query(`INSERT INTO admin_cobrancas (conta_id, referencia, valor, desconto, vencimento, obs) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [contaId, ref, v, valor(c.desconto) ?? 0, venc, texto(c.obs, { campo: 'a observação', max: 500 })]);
    await registrar(req, adm, { acao: 'cobranca.criar', contaId, entidade: 'cobranca', alvoId: r.rows[0].id, depois: { referencia: ref, valor: v, vencimento: venc } });
    return { ok: true, id: r.rows[0].id };
  } catch (e) {
    if (e.code === '23505') falha(409, 'Já existe cobrança deste mês para este escritório.');
    throw e;
  }
}
async function reativarSePagou(req, adm, contaId) {
  const n = lerConfig().suspender_apos_dias;
  const c = (await banco().query('SELECT ativo, suspenso_por FROM contas WHERE id = $1', [contaId])).rows[0];
  if (!c || c.ativo || c.suspenso_por !== 'cobranca') return;
  const ainda = (await banco().query(`SELECT 1 FROM admin_cobrancas WHERE conta_id = $1 AND situacao = 'pendente'
    AND vencimento < current_date - $2::int`, [contaId, n || 0])).rowCount;
  if (ainda) return;
  await banco().query('UPDATE contas SET ativo = true, suspenso_por = NULL WHERE id = $1', [contaId]);
  await registrar(req, adm, { acao: 'escritorio.reativar', contaId, entidade: 'escritorio', alvoId: contaId, antes: { ativo: false }, depois: { ativo: true, motivo: 'cobrança paga' } });
}
async function editarCobranca(req, adm, id, c) {
  const antesR = (await banco().query(`${SQL_COBRANCAS} WHERE b.id = $1`, [id])).rows[0];
  if (!antesR) falha(404, 'Cobrança não encontrada.');
  const a = cobranca(antesR);
  const antes = { situacao: a.situacao, valor: a.valor, desconto: a.desconto, vencimento: a.vencimento, pago_em: a.pago_em, forma: a.forma, obs: a.obs };
  const d = { ...antes };
  if ('situacao' in c) d.situacao = opcao(c.situacao, ['pendente', 'pago', 'cancelado'], { campo: 'a situação' }) || falha(400, 'Situação inválida.');
  if ('valor' in c) d.valor = valor(c.valor) ?? falha(400, 'Diga o valor.');
  if ('desconto' in c) d.desconto = valor(c.desconto) ?? 0;
  if ('vencimento' in c) d.vencimento = data(c.vencimento, { campo: 'o vencimento', obrigatorio: true });
  if ('forma' in c) d.forma = texto(c.forma, { campo: 'a forma de pagamento', max: 30 });
  if ('obs' in c) d.obs = texto(c.obs, { campo: 'a observação', max: 500 });
  if ('pago_em' in c) d.pago_em = data(c.pago_em, { campo: 'a data do pagamento' });
  if (d.situacao === 'pago' && !d.pago_em) d.pago_em = hojeBR();
  if (d.situacao !== 'pago') d.pago_em = null;
  const dif = diferenca(antes, d);
  const avisado = c.avisado === true;
  if (!dif && !avisado) return { ok: true, mudou: false };
  try {
    await banco().query(`UPDATE admin_cobrancas SET situacao = $2, valor = $3, desconto = $4, vencimento = $5, pago_em = $6, forma = $7, obs = $8,
      avisado_em = CASE WHEN $9 THEN now() ELSE avisado_em END WHERE id = $1`, [id, d.situacao, d.valor, d.desconto, d.vencimento, d.pago_em, d.forma, d.obs, avisado]);
  } catch (e) {
    if (e.code === '23505') falha(409, 'Já existe outra cobrança deste mês para este escritório.');
    throw e;
  }
  if (dif) await registrar(req, adm, { acao: 'cobranca.editar', contaId: a.conta_id, entidade: 'cobranca', alvoId: id, ...dif });
  // o link antigo não vale mais (valor, vencimento ou situação mudou): cancela no provedor para não pagarem duas vezes
  if (antesR.externo_id && (d.situacao !== 'pendente' || d.valor !== antes.valor || d.desconto !== antes.desconto || d.vencimento !== antes.vencimento)) {
    await descartarLink(req, adm, antesR, a.conta_id);
  }
  if (avisado) await registrar(req, adm, { acao: 'aviso.whatsapp', contaId: a.conta_id, entidade: 'cobranca', alvoId: id, depois: { tipo: 'cobranca', referencia: a.referencia } });
  if (d.situacao !== 'pendente') await reativarSePagou(req, adm, a.conta_id);
  return { ok: true, mudou: true };
}
// ---------- cobrança online (Asaas ou Stripe; src/pagamentos.js) ----------
async function descartarLink(req, adm, r, contaId) {
  let erro = null;
  await cancelarLinkPagamento(r.provedor, r.externo_id).catch((e) => { erro = e.message; });
  await banco().query('UPDATE admin_cobrancas SET provedor = NULL, externo_id = NULL, link_pagamento = NULL, link_erro = NULL WHERE id = $1', [r.id]);
  await registrar(req, adm, { acao: 'cobranca.link_cancelar', contaId, entidade: 'cobranca', alvoId: r.id,
    antes: { provedor: r.provedor, externo_id: r.externo_id }, depois: erro ? { aviso: `não cancelou no provedor: ${erro}` } : null });
}
async function gerarLink(req, adm, id, { refazer = false } = {}) {
  const cfg = configPagamento();
  if (!cfg.ativo) falha(409, cfg.provedor ? `Cobrança online incompleta: falta ${cfg.faltando.join(', ')}.` : 'A cobrança online está desligada.');
  const r = (await banco().query(`${SQL_COBRANCAS} WHERE b.id = $1`, [id])).rows[0];
  if (!r) falha(404, 'Cobrança não encontrada.');
  if (r.situacao !== 'pendente') falha(409, 'Só dá para gerar link de cobrança em aberto.');
  if (r.link_pagamento && r.provedor === cfg.provedor && !refazer) return { ok: true, link: r.link_pagamento };
  if (r.externo_id) await descartarLink(req, adm, r, r.conta_id);
  const extra = (await banco().query(`SELECT c.documento, c.pagamento_cliente_id, (SELECT email FROM usuarios u WHERE u.conta_id = c.id AND u.papel = 'dono'
      AND u.email NOT LIKE '%@teste.rito' ORDER BY u.id LIMIT 1) AS email FROM contas c WHERE c.id = $1`, [r.conta_id])).rows[0] || {};
  const b = cobranca(r);
  try {
    const l = await criarLinkPagamento({ id, conta_id: r.conta_id, referencia: b.referencia, total: b.total, vencimento: b.vencimento, conta_nome: b.conta_nome,
      documento: extra.documento, email: extra.email, whatsapp: r.dono_whatsapp, cliente_id: cfg.provedor === 'asaas' ? extra.pagamento_cliente_id : null }, cfg);
    await banco().query('UPDATE admin_cobrancas SET provedor = $2, externo_id = $3, link_pagamento = $4, link_erro = NULL WHERE id = $1', [id, l.provedor, l.externo_id, l.link]);
    if (l.cliente_id && l.cliente_id !== extra.pagamento_cliente_id) await banco().query('UPDATE contas SET pagamento_cliente_id = $2 WHERE id = $1', [r.conta_id, l.cliente_id]);
    await registrar(req, adm, { acao: 'cobranca.link', contaId: r.conta_id, entidade: 'cobranca', alvoId: id, depois: { provedor: l.provedor, externo_id: l.externo_id } });
    return { ok: true, link: l.link };
  } catch (e) {
    await banco().query('UPDATE admin_cobrancas SET link_erro = $2 WHERE id = $1', [id, String(e.message).slice(0, 300)]);
    if (e.publico) falha(502, e.message);
    throw e;
  }
}
// aviso do provedor: POST /api/publico/pagamento/(asaas|stripe). Sem login; o provedor se identifica (token ou assinatura).
export async function rotaWebhookPagamento(req, res, caminho, lerCru, responder) {
  const m = caminho.match(/^\/api\/publico\/pagamento\/(asaas|stripe)$/);
  if (!m) return false;
  if (req.method !== 'POST') { responder(res, 404, { erro: 'Rota não encontrada.' }); return true; }
  const cru = await lerCru(req, 256 * 1024);
  let ev;
  try {
    ev = lerWebhookPagamento(m[1], req.headers, cru);
  } catch (e) {
    responder(res, e.status || 400, { erro: e.status === 404 ? 'Rota não encontrada.' : 'Não autorizado.' }); return true;
  }
  if (ev) await baixarPeloProvedor(m[1], ev);
  responder(res, 200, { ok: true });
  return true;
}
async function baixarPeloProvedor(provedor, ev) {
  // acha pela referência (id da cobrança) e confere que o link é o mesmo; senão, pelo id no provedor
  let r = ev.cobranca_id ? (await banco().query('SELECT * FROM admin_cobrancas WHERE id = $1', [ev.cobranca_id])).rows[0] : null;
  if (r && ev.externo_id && r.externo_id && r.externo_id !== ev.externo_id) r = null;
  if (!r && ev.externo_id) r = (await banco().query('SELECT * FROM admin_cobrancas WHERE provedor = $1 AND externo_id = $2', [provedor, ev.externo_id])).rows[0];
  if (!r || r.situacao === 'pago') return;
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(ev.data || '') ? ev.data : hojeBR();
  await banco().query(`UPDATE admin_cobrancas SET situacao = 'pago', pago_em = $2, forma = $3 WHERE id = $1`, [r.id, dia, ev.forma]);
  await registrar(null, SISTEMA, { acao: 'cobranca.paga_online', contaId: r.conta_id, entidade: 'cobranca', alvoId: r.id,
    antes: { situacao: r.situacao }, depois: { situacao: 'pago', forma: ev.forma, provedor } });
  await reativarSePagou(null, SISTEMA, r.conta_id);
}

// suspensão automática: cobrança pendente vencida há mais de N dias (ajuste "suspender_apos_dias"; 0 = desligado)
export async function cobrarAtrasados() {
  const n = lerConfig().suspender_apos_dias;
  if (!n || !bancoAberto()) return 0;
  const r = await banco().query(`UPDATE contas SET ativo = false, suspenso_por = 'cobranca' WHERE ativo AND id IN (
      SELECT conta_id FROM admin_cobrancas WHERE situacao = 'pendente' AND vencimento < current_date - $1::int) RETURNING id`, [n]);
  for (const { id } of r.rows) {
    await banco().query('DELETE FROM sessoes WHERE usuario_id IN (SELECT id FROM usuarios WHERE conta_id = $1)', [id]);
    await registrar(null, SISTEMA, { acao: 'escritorio.suspender', contaId: id, entidade: 'escritorio', alvoId: id,
      antes: { ativo: true }, depois: { ativo: false, motivo: `cobrança atrasada há mais de ${n} dias` } });
  }
  return r.rowCount;
}
setInterval(() => { cobrarAtrasados().catch((e) => console.error('[admin] cobranças atrasadas:', e.message)); }, 3600000).unref();

// ---------- avisar hoje (WhatsApp com mensagem pronta) ----------
async function avisos() {
  const q = (sql, p = []) => banco().query(sql, p).then((r) => r.rows);
  const dono = `LEFT JOIN LATERAL (SELECT nome, whatsapp FROM usuarios u WHERE u.conta_id = c.id AND u.papel = 'dono' ORDER BY u.id LIMIT 1) d ON true`;
  const item = (tipo) => (r) => ({ tipo, conta_id: r.id, escritorio: r.nome, pessoa: r.dono_nome, whatsapp: r.dono_whatsapp,
    whatsapp_fmt: r.dono_whatsapp ? mostrarNumero(r.dono_whatsapp) : null, teste_ate: r.teste_ate, avisado_em: r.avisado_em,
    dias: r.teste_ate ? Math.ceil((new Date(r.teste_ate) - Date.now()) / 86400000) : null, ultimo_acesso: r.ultimo_acesso });
  const base = `SELECT c.id, c.nome, c.teste_ate, c.avisado_em, d.nome AS dono_nome, d.whatsapp AS dono_whatsapp,
      (SELECT max(u.ultimo_acesso) FROM usuarios u WHERE u.conta_id = c.id) AS ultimo_acesso, c.criado_em, c.ativo FROM contas c ${dono}`;
  const vencendo = (await q(`${base} WHERE c.ativo AND c.teste_ate > now() AND c.teste_ate <= now() + interval '3 days' ORDER BY c.teste_ate`)).map(item('teste_vencendo'));
  const vencidos = (await q(`${base} WHERE c.ativo AND c.teste_ate <= now() AND c.teste_ate > now() - interval '7 days' ORDER BY c.teste_ate DESC`)).map(item('teste_vencido'));
  const parados = (await q(`${base} WHERE c.ativo AND (c.teste_ate IS NULL OR c.teste_ate > now() + interval '3 days') ORDER BY c.id`))
    .filter(estaParado).map(item('parado'));
  const cobr = (await q(`${SQL_COBRANCAS} WHERE b.situacao = 'pendente' AND b.vencimento <= current_date + 3 ORDER BY b.vencimento`)).map(cobranca)
    .map((b) => ({ tipo: b.atrasada ? 'cobranca_atrasada' : 'cobranca', conta_id: b.conta_id, cobranca_id: b.id, escritorio: b.conta_nome, pessoa: b.dono_nome,
      whatsapp: b.dono_whatsapp, whatsapp_fmt: b.dono_whatsapp_fmt, valor: b.total, vencimento: b.vencimento, dias_atraso: b.dias_atraso, referencia: b.referencia, avisado_em: b.avisado_em, link: b.link_pagamento }));
  const cfg = lerConfig();
  return { avisos: [...cobr.filter((a) => a.tipo === 'cobranca_atrasada'), ...vencendo, ...cobr.filter((a) => a.tipo === 'cobranca'), ...vencidos, ...parados],
    pix: cfg.pix_chave ? { chave: cfg.pix_chave, nome: cfg.pix_nome } : null };
}

// ---------- planilhas (CSV para Excel: ; e BOM) ----------
function csv(linhas, colunas) {
  const cel = (v) => {
    let t = v === null || v === undefined ? '' : v instanceof Date ? v.toISOString().slice(0, 16).replace('T', ' ') : typeof v === 'boolean' ? (v ? 'sim' : 'não') : String(v);
    if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; // a planilha não executa fórmula vinda de dado digitado por terceiros
    return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return `\ufeff${[colunas.map(([, r]) => r).join(';'), ...linhas.map((l) => colunas.map(([k]) => cel(l[k])).join(';'))].join('\r\n')}\r\n`;
}
async function exportar(req, res, adm, tipo) {
  let linhas; let colunas;
  if (tipo === 'leads') {
    await sincronizarLeads();
    linhas = (await banco().query(`${SQL_LEADS} ORDER BY l.criado_em DESC`)).rows.map(lead).map((l) => ({ ...l, etapa: l.etapa, origem: l.origem === 'manual' ? 'à mão' : `página ${l.origem.toUpperCase()}` }));
    colunas = [['id', 'ID'], ['nome', 'Nome'], ['escritorio', 'Escritório'], ['whatsapp', 'WhatsApp'], ['origem', 'Origem'], ['etapa', 'Etapa'], ['situacao', 'Situação do teste'],
      ['valor_mensal', 'Valor mensal'], ['plano_nome', 'Plano de interesse'], ['proximo_contato', 'Próximo contato'], ['motivo_perda', 'Motivo da perda'], ['ultima_nota', 'Última nota'], ['criado_em', 'Entrou em']];
  } else if (tipo === 'escritorios') {
    linhas = await escritorios();
    colunas = [['id', 'ID'], ['nome', 'Escritório'], ['situacao', 'Situação'], ['plano_nome', 'Plano'], ['valor_mensal', 'Valor mensal'], ['dono_nome', 'Responsável'],
      ['dono_whatsapp', 'WhatsApp'], ['dono_email', 'E-mail'], ['usuarios', 'Usuários'], ['processos', 'Processos'], ['clientes', 'Clientes'], ['parado', 'Parado'],
      ['ultimo_acesso', 'Último acesso'], ['teste_ate', 'Teste até'], ['origem', 'Página'], ['criado_em', 'Entrou em']];
  } else {
    linhas = (await banco().query(`${SQL_COBRANCAS} ORDER BY b.vencimento DESC`)).rows.map(cobranca).map((b) => ({ ...b, situacao: b.atrasada ? 'atrasada' : b.situacao }));
    colunas = [['id', 'ID'], ['conta_nome', 'Escritório'], ['referencia', 'Mês'], ['valor', 'Valor'], ['desconto', 'Desconto'], ['total', 'Total'], ['vencimento', 'Vencimento'],
      ['situacao', 'Situação'], ['pago_em', 'Pago em'], ['forma', 'Forma'], ['obs', 'Observação']];
  }
  await registrar(req, adm, { acao: `exportar.${tipo}`, entidade: 'planilha', depois: { linhas: linhas.length } });
  res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="rito-${tipo}-${hojeBR()}.csv"`,
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(csv(linhas, colunas));
  return null;
}

// ---------- apagar escritório por completo (LGPD) ----------
const PASTA_API = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
async function apagarEscritorio(req, adm, id, c) {
  const conta = await contaOu404(id);
  if (String(c?.confirmar ?? '').trim() !== conta.nome.trim()) falha(400, 'Digite o nome exato do escritório para confirmar.');
  const numeros = await comConta(id, async () => (await query(`SELECT (SELECT count(*)::int FROM processos) AS processos,
    (SELECT count(*)::int FROM clientes) AS clientes`)).rows[0]).catch(() => ({}));
  const zaps = (await banco().query('SELECT whatsapp FROM usuarios WHERE conta_id = $1 AND whatsapp IS NOT NULL', [id])).rows.map((r) => r.whatsapp);
  const nUsu = (await banco().query('SELECT count(*)::int AS n FROM usuarios WHERE conta_id = $1', [id])).rows[0].n;
  await banco().query('DELETE FROM admin_leads WHERE conta_id = $1 OR whatsapp = ANY($2::text[])', [id, zaps]);
  await banco().query('DELETE FROM acessos_whatsapp WHERE whatsapp = ANY($1::text[]) OR whatsapp_confirmado = ANY($1::text[])', [zaps]);
  await banco().query('DELETE FROM contas WHERE id = $1', [id]);
  for (const pasta of [process.env.DOCS_PASTA || path.join(PASTA_API, '.documentos-privados'), process.env.WA_MIDIA_PASTA || path.join(PASTA_API, '.whatsapp-midias')]) {
    await fsp.rm(path.join(path.resolve(pasta), `conta-${Number(id)}`), { recursive: true, force: true }).catch(() => {});
  }
  limparCachePlataforma(id);
  // o registro guarda só o nome e as contagens (os dados pessoais saíram)
  await registrar(req, adm, { acao: 'escritorio.apagar', contaId: id, entidade: 'escritorio', alvoId: id,
    antes: { nome: conta.nome, usuarios: nUsu, processos: numeros.processos ?? null, clientes: numeros.clientes ?? null } });
  return { ok: true };
}

// ---------- rotas: /api/admin/... ----------
export async function rotasAdmin(req, res, caminho, corpo, url) {
  if (!caminho.startsWith('/api/admin/')) return null;
  const ip = ipDe(req);
  const cfg = configAcesso();

  // entrar: número de admin → código pelo WhatsApp
  if (caminho === '/api/admin/codigo' && req.method === 'POST') {
    if (excedeu(`adm-cod-ip:${ip}`, 6, 15)) falha(429, 'Muitos pedidos. Espere alguns minutos.');
    const numero = normalizarWhatsapp(corpo?.whatsapp);
    if (!numero) falha(400, 'Confira o número do WhatsApp (com DDD).');
    if (!ehAdmin(numero)) falha(403, 'Este número não tem acesso ao painel geral.');
    const id = aleatorio();
    const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const resposta = `Código do painel geral do Rito: ${otp.slice(0, 3)} ${otp.slice(3)}\n\nVale ${MIN_OTP} minutos. Não passe para ninguém.`;
    const { codigo, waLink } = await pedirCodigo(cfg, { assunto: `login.admin.${id}`, resposta, mensagem: 'Entrar no painel geral do Rito. Código: {{code}}' });
    await banco().query(`INSERT INTO acessos_whatsapp (id, tipo, whatsapp, codigo_wa, otp_hash, ip, expira_em)
      VALUES ($1, 'admin', $2, $3, $4, $5, now() + make_interval(mins => $6))`, [id, numero, codigo, sha(`${id}:${otp}`), ip.slice(0, 60), MIN_PEDIDO]);
    return [201, { pedido: id, codigo, wa_link: waLink, numero: mostrarNumero(numero) }];
  }
  if (caminho === '/api/admin/entrar' && req.method === 'POST') {
    if (excedeu(`adm-ent-ip:${ip}`, 20, 15)) falha(429, 'Muitas tentativas. Espere alguns minutos.');
    const id = typeof corpo?.pedido === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(corpo.pedido) ? corpo.pedido : '';
    const p = id && (await banco().query('SELECT * FROM acessos_whatsapp WHERE id = $1', [id])).rows[0];
    const otp = String(corpo?.codigo ?? '').replace(/\D/g, '');
    if (!p || p.tipo !== 'admin' || p.usado_em || new Date(p.expira_em) < new Date()) falha(401, 'Código vencido. Peça outro.');
    if (p.tentativas >= 5) falha(429, 'Muitas tentativas com este código. Peça outro.');
    await banco().query('UPDATE acessos_whatsapp SET tentativas = tentativas + 1 WHERE id = $1', [p.id]);
    // o código pode ter vindo de outro pedido do mesmo número (pediu no computador e de novo no celular, e mandou a
    // mensagem do segundo): vale qualquer pedido de admin desse número já confirmado por ele nos últimos minutos
    const candidatos = otp.length === 6 ? (await banco().query(`SELECT * FROM acessos_whatsapp WHERE tipo = 'admin' AND whatsapp = $1
      AND usado_em IS NULL AND expira_em > now() AND whatsapp_confirmado = whatsapp AND confirmado_em > now() - make_interval(mins => $2)
      ORDER BY confirmado_em DESC LIMIT 5`, [p.whatsapp, MIN_OTP])).rows : [];
    const ok = candidatos.find((c) => crypto.timingSafeEqual(Buffer.from(sha(`${c.id}:${otp}`)), Buffer.from(c.otp_hash || ''.padEnd(64, '0'))));
    if (!ok && !candidatos.length && !p.confirmado_em) falha(409, 'Envie a mensagem no WhatsApp primeiro: o código chega na resposta.');
    if (!ok || !ehAdmin(ok.whatsapp)) falha(401, 'Código incorreto ou vencido.');
    const r = await banco().query('UPDATE acessos_whatsapp SET usado_em = now() WHERE id = $1 AND usado_em IS NULL RETURNING id', [ok.id]);
    if (!r.rowCount) falha(401, 'Código já usado. Peça outro.');
    return [200, await criarSessaoAdmin(res, req, ok.whatsapp)];
  }
  // porta reserva (WhatsApp fora do ar): número de admin + ADMIN_SENHA
  if (caminho === '/api/admin/senha' && req.method === 'POST') {
    const senha = String(process.env.ADMIN_SENHA || '');
    if (senha.length < 16) falha(404, 'Rota não encontrada.');
    if (excedeu(`adm-senha-ip:${ip}`, 5, 15) || excedeu('adm-senha', 20, 60)) falha(429, 'Muitas tentativas. Espere alguns minutos.');
    const numero = normalizarWhatsapp(corpo?.whatsapp);
    if (!ehAdmin(numero) || typeof corpo?.senha !== 'string' || !iguais(corpo.senha, senha)) falha(401, 'Número ou senha incorretos.');
    return [200, await criarSessaoAdmin(res, req, numero)];
  }

  const adm = await adminDaRequisicao(req);
  if (!adm) return [401, { erro: 'Entre no painel geral para continuar.' }];

  if (caminho === '/api/admin/sair' && req.method === 'POST') {
    await banco().query('DELETE FROM admin_sessoes WHERE id = $1', [sha(lerCookie(req))]);
    res.setHeader('Set-Cookie', cookie('', 0, req));
    return [200, { ok: true }];
  }
  if (caminho === '/api/admin/eu' && req.method === 'GET') {
    return [200, { whatsapp: mostrarNumero(adm.whatsapp), senha_reserva: String(process.env.ADMIN_SENHA || '').length >= 16 }];
  }
  if (caminho === '/api/admin/resumo' && req.method === 'GET') {
    await sincronizarLeads();
    return [200, await resumo()];
  }
  if (caminho === '/api/admin/escritorios' && req.method === 'GET') {
    await sincronizarLeads();
    return [200, { escritorios: await escritorios() }];
  }
  const mEsc = caminho.match(/^\/api\/admin\/escritorios\/(\d{1,9})\/acao$/);
  if (mEsc && req.method === 'POST') return [200, await acaoEscritorio(req, adm, Number(mEsc[1]), corpo || {})];

  const mFicha = caminho.match(/^\/api\/admin\/escritorios\/(\d{1,9})$/);
  if (mFicha && req.method === 'GET') return [200, await fichaEscritorio(Number(mFicha[1]))];
  if (mFicha && req.method === 'PATCH') return [200, await editarConta(req, adm, Number(mFicha[1]), corpo || {})];
  const mUsu = caminho.match(/^\/api\/admin\/escritorios\/(\d{1,9})\/usuarios\/(\d{1,9})$/);
  if (mUsu && req.method === 'PATCH') return [200, await editarUsuario(req, adm, Number(mUsu[1]), Number(mUsu[2]), corpo || {})];
  const mSair = caminho.match(/^\/api\/admin\/escritorios\/(\d{1,9})\/usuarios\/(\d{1,9})\/sessoes$/);
  if (mSair && req.method === 'DELETE') {
    const [cid, uid] = [Number(mSair[1]), Number(mSair[2])];
    const r = await banco().query('DELETE FROM sessoes WHERE usuario_id = (SELECT id FROM usuarios WHERE id = $1 AND conta_id = $2)', [uid, cid]);
    await registrar(req, adm, { acao: 'usuario.encerrar_sessoes', contaId: cid, entidade: 'usuario', alvoId: uid, depois: { sessoes_encerradas: r.rowCount } });
    return [200, { ok: true, encerradas: r.rowCount }];
  }
  const mAj = caminho.match(/^\/api\/admin\/escritorios\/(\d{1,9})\/ajustes$/);
  if (mAj && req.method === 'PUT') {
    const cid = Number(mAj[1]);
    await contaOu404(cid);
    const dados = corpo?.dados;
    if (!dados || typeof dados !== 'object' || Array.isArray(dados)) falha(400, 'Os ajustes precisam ser um objeto JSON ({ ... }).');
    if (JSON.stringify(dados).length > 50000) falha(400, 'Ajustes grandes demais.');
    const antes = await comConta(cid, async () => {
      const a = (await query('SELECT dados FROM ajustes')).rows[0]?.dados || {};
      await query(`INSERT INTO ajustes (dados) VALUES ($1) ON CONFLICT (conta_id) DO UPDATE SET dados = EXCLUDED.dados`, [JSON.stringify(dados)]);
      return a;
    });
    await registrar(req, adm, { acao: 'ajustes.editar', contaId: cid, entidade: 'ajustes', alvoId: cid, antes, depois: dados });
    return [200, { ok: true }];
  }
  // entrar no escritório como um usuário dele (suporte): abre a sessão normal do Rito neste navegador
  const mEntrar = caminho.match(/^\/api\/admin\/escritorios\/(\d{1,9})\/entrar$/);
  if (mEntrar && req.method === 'POST') {
    const cid = Number(mEntrar[1]);
    const uid = inteiro(corpo?.usuario_id, { campo: 'o usuário' });
    const u = (await banco().query(`SELECT u.id, u.nome FROM usuarios u JOIN contas c ON c.id = u.conta_id WHERE u.conta_id = $1 AND u.ativo AND c.ativo
      ${uid ? 'AND u.id = $2' : "ORDER BY (u.papel = 'dono') DESC, u.id LIMIT 1"}`, uid ? [cid, uid] : [cid])).rows[0];
    if (!u) falha(409, 'Nenhum usuário ativo para entrar (o escritório ou o usuário está suspenso).');
    await criarSessao(res, u.id, req);
    // o cookie do admin também vai: Set-Cookie múltiplo
    await registrar(req, adm, { acao: 'escritorio.entrar_como', contaId: cid, entidade: 'usuario', alvoId: u.id, depois: { usuario: u.nome } });
    return [200, { ok: true, usuario: u.nome }];
  }
  if (caminho === '/api/admin/registro' && req.method === 'GET') {
    const cid = url?.searchParams.get('conta');
    const rows = (await banco().query(`SELECT r.id, r.criado_em, r.admin, r.acao, r.conta_id, c.nome AS conta_nome, r.entidade, r.alvo_id, r.antes, r.depois
      FROM admin_registro r LEFT JOIN contas c ON c.id = r.conta_id
      ${cid && /^\d{1,9}$/.test(cid) ? 'WHERE r.conta_id = $1' : ''} ORDER BY r.criado_em DESC, r.id DESC LIMIT 300`, cid && /^\d{1,9}$/.test(cid) ? [Number(cid)] : [])).rows;
    return [200, { registro: rows.map((r) => ({ ...r, admin: mostrarNumero(r.admin) })) }];
  }

  if (caminho === '/api/admin/config' && req.method === 'GET') return [200, { config: lerConfig(), pagamento: resumoPagamento() }];
  if (caminho === '/api/admin/config' && req.method === 'PATCH') return [200, await editarConfig(req, adm, corpo || {})];
  if (caminho === '/api/admin/planos' && req.method === 'GET') return [200, { planos: (await banco().query(SQL_PLANOS)).rows.map(plano) }];
  if (caminho === '/api/admin/planos' && req.method === 'POST') return [201, await salvarPlano(req, adm, null, corpo || {})];
  const mPlano = caminho.match(/^\/api\/admin\/planos\/(\d{1,9})$/);
  if (mPlano && req.method === 'PATCH') return [200, await salvarPlano(req, adm, Number(mPlano[1]), corpo || {})];
  if (mPlano && req.method === 'DELETE') {
    const pid = Number(mPlano[1]);
    const p = (await banco().query(SQL_PLANOS.replace('ORDER BY', 'WHERE p.id = $1 ORDER BY'), [pid])).rows[0];
    if (!p) falha(404, 'Plano não encontrado.');
    if (p.escritorios) falha(409, `Tem ${p.escritorios} escritório(s) neste plano: desative o plano em vez de apagar.`);
    await banco().query('DELETE FROM admin_planos WHERE id = $1', [pid]);
    await registrar(req, adm, { acao: 'plano.apagar', entidade: 'plano', alvoId: pid, antes: plano(p) });
    return [200, { ok: true }];
  }

  // escritório: apagar por completo (LGPD)
  if (mFicha && req.method === 'DELETE') return [200, await apagarEscritorio(req, adm, Number(mFicha[1]), corpo || {})];
  if (caminho === '/api/admin/modulos' && req.method === 'GET') return [200, { modulos: MODULOS_DESLIGAVEIS }];
  // cupons
  if (caminho === '/api/admin/cupons' && req.method === 'GET') {
    return [200, { cupons: (await banco().query(`SELECT p.*, (SELECT count(*)::int FROM contas c WHERE c.cupom_id = p.id) AS escritorios
      FROM admin_cupons p ORDER BY p.ativo DESC, p.codigo`)).rows.map(cupom) }];
  }
  if (caminho === '/api/admin/cupons' && req.method === 'POST') return [201, await salvarCupom(req, adm, null, corpo || {})];
  const mCupom = caminho.match(/^\/api\/admin\/cupons\/(\d{1,9})$/);
  if (mCupom && req.method === 'PATCH') return [200, await salvarCupom(req, adm, Number(mCupom[1]), corpo || {})];
  // cobranças
  if (caminho === '/api/admin/cobrancas' && req.method === 'GET') {
    const rows = (await banco().query(`${SQL_COBRANCAS} ORDER BY (b.situacao = 'pendente') DESC, b.vencimento DESC, b.id DESC LIMIT 1000`)).rows.map(cobranca);
    return [200, { cobrancas: rows, pix: lerConfig().pix_chave ? { chave: lerConfig().pix_chave, nome: lerConfig().pix_nome } : null, pagamento: resumoPagamento() }];
  }
  if (caminho === '/api/admin/cobrancas' && req.method === 'POST') return [201, await criarCobranca(req, adm, corpo || {})];
  if (caminho === '/api/admin/cobrancas/gerar' && req.method === 'POST') return [200, await gerarCobrancas(req, adm, corpo || {})];
  const mCob = caminho.match(/^\/api\/admin\/cobrancas\/(\d{1,9})$/);
  if (mCob && req.method === 'PATCH') return [200, await editarCobranca(req, adm, Number(mCob[1]), corpo || {})];
  const mLink = caminho.match(/^\/api\/admin\/cobrancas\/(\d{1,9})\/link$/);
  if (mLink && req.method === 'POST') return [200, await gerarLink(req, adm, Number(mLink[1]), { refazer: corpo?.refazer === true })];
  // avisar hoje
  if (caminho === '/api/admin/avisos' && req.method === 'GET') return [200, await avisos()];
  if (caminho === '/api/admin/avisos/marcar' && req.method === 'POST') {
    const cid = inteiro(corpo?.conta_id, { campo: 'O escritório', obrigatorio: true });
    const tipo = opcao(corpo?.tipo, ['teste_vencendo', 'teste_vencido', 'parado'], { campo: 'o tipo' }) || falha(400, 'Diga o tipo.');
    if (!(await banco().query('UPDATE contas SET avisado_em = now() WHERE id = $1', [cid])).rowCount) falha(404, 'Escritório não encontrado.');
    await registrar(req, adm, { acao: 'aviso.whatsapp', contaId: cid, entidade: 'escritorio', alvoId: cid, depois: { tipo } });
    return [200, { ok: true }];
  }
  // planilhas
  const mExp = caminho.match(/^\/api\/admin\/exportar\/(leads|escritorios|cobrancas)$/);
  if (mExp && req.method === 'GET') return exportar(req, res, adm, mExp[1]);

  if (caminho === '/api/admin/leads' && req.method === 'GET') {
    await sincronizarLeads();
    const rows = (await banco().query(`${SQL_LEADS} ORDER BY l.atualizado_em DESC, l.id DESC LIMIT 1000`)).rows;
    return [200, { leads: rows.map(lead), etapas: ETAPAS }];
  }
  if (caminho === '/api/admin/leads' && req.method === 'POST') {
    const c = corpo || {};
    const nome = texto(c.nome, { campo: 'o nome', max: 120, obrigatorio: true });
    const whatsapp = c.whatsapp ? normalizarWhatsapp(c.whatsapp) : null;
    if (c.whatsapp && !whatsapp) falha(400, 'Confira o número do WhatsApp (com DDD).');
    const conta = whatsapp ? (await banco().query("SELECT conta_id FROM usuarios WHERE whatsapp = $1 AND papel = 'dono'", [whatsapp])).rows[0] : null;
    try {
      const r = await banco().query(`INSERT INTO admin_leads (nome, escritorio, whatsapp, origem, etapa, conta_id, valor_mensal, proximo_contato)
        VALUES ($1, $2, $3, 'manual', $4, $5, $6, $7) RETURNING id`, [nome, texto(c.escritorio, { campo: 'o escritório', max: 120 }), whatsapp,
        opcao(c.etapa, ETAPAS, { campo: 'a etapa', padrao: 'novo' }), conta?.conta_id ?? null, valor(c.valor_mensal), data(c.proximo_contato, { campo: 'a data' })]);
      await registrar(req, adm, { acao: 'lead.criar', contaId: conta?.conta_id ?? null, entidade: 'lead', alvoId: r.rows[0].id, depois: { nome, whatsapp } });
      return [201, { id: r.rows[0].id }];
    } catch (e) {
      if (e.code === '23505') falha(409, 'Já existe um lead com este WhatsApp.');
      throw e;
    }
  }
  const mLead = caminho.match(/^\/api\/admin\/leads\/(\d{1,9})$/);
  if (mLead && req.method === 'GET') {
    const r = (await banco().query(`${SQL_LEADS} WHERE l.id = $1`, [Number(mLead[1])])).rows[0];
    if (!r) falha(404, 'Lead não encontrado.');
    const notas = (await banco().query('SELECT id, texto, criado_em FROM admin_notas WHERE lead_id = $1 ORDER BY criado_em DESC, id DESC LIMIT 200', [r.id])).rows;
    return [200, { lead: lead(r), notas }];
  }
  if (mLead && req.method === 'PATCH') {
    const c = corpo || {};
    const campos = [];
    const p = [Number(mLead[1])];
    const por = (col, v) => { p.push(v); campos.push(`${col} = $${p.length}`); };
    if ('etapa' in c) por('etapa', opcao(c.etapa, ETAPAS, { campo: 'a etapa' }) || falha(400, 'Etapa inválida.'));
    if ('nome' in c) por('nome', texto(c.nome, { campo: 'o nome', max: 120, obrigatorio: true }));
    if ('escritorio' in c) por('escritorio', texto(c.escritorio, { campo: 'o escritório', max: 120 }));
    if ('valor_mensal' in c) por('valor_mensal', valor(c.valor_mensal));
    if ('proximo_contato' in c) por('proximo_contato', data(c.proximo_contato, { campo: 'a data' }));
    if ('motivo_perda' in c) por('motivo_perda', texto(c.motivo_perda, { campo: 'o motivo', max: 200 }));
    if ('plano_id' in c) por('plano_id', await planoExiste(inteiro(c.plano_id, { campo: 'O plano' })));
    if (!campos.length) falha(400, 'Nada para mudar.');
    const COLS = 'etapa, nome, escritorio, valor_mensal, proximo_contato, motivo_perda, plano_id';
    const norm = (x) => x && { ...x, valor_mensal: num(x.valor_mensal), proximo_contato: x.proximo_contato instanceof Date ? x.proximo_contato.toISOString().slice(0, 10) : x.proximo_contato };
    const antesL = (await banco().query(`SELECT ${COLS}, conta_id FROM admin_leads WHERE id = $1`, [p[0]])).rows[0];
    if (!antesL) falha(404, 'Lead não encontrado.');
    const r = await banco().query(`UPDATE admin_leads SET ${campos.join(', ')}, atualizado_em = now() WHERE id = $1 RETURNING ${COLS}`, p);
    const { conta_id: contaLead, ...antesSem } = antesL;
    const dif = diferenca(norm(antesSem), norm(r.rows[0]));
    if (dif) await registrar(req, adm, { acao: 'lead.editar', contaId: contaLead, entidade: 'lead', alvoId: p[0], ...dif });
    return [200, { ok: true }];
  }
  if (mLead && req.method === 'DELETE') {
    const r = await banco().query('DELETE FROM admin_leads WHERE id = $1 AND origem = \'manual\' RETURNING id, nome, whatsapp, conta_id', [Number(mLead[1])]);
    if (!r.rowCount) falha(409, 'Só dá para apagar lead criado à mão. Lead de teste vai para "Perdido".');
    const { conta_id: cid, ...ap } = r.rows[0];
    await registrar(req, adm, { acao: 'lead.apagar', contaId: cid, entidade: 'lead', alvoId: ap.id, antes: ap });
    return [200, { ok: true }];
  }
  const mNota = caminho.match(/^\/api\/admin\/leads\/(\d{1,9})\/notas$/);
  if (mNota && req.method === 'POST') {
    const t = texto(corpo?.texto, { campo: 'a nota', max: 2000, obrigatorio: true });
    const r = await banco().query('INSERT INTO admin_notas (lead_id, texto) SELECT id, $2 FROM admin_leads WHERE id = $1 RETURNING id, texto, criado_em', [Number(mNota[1]), t]);
    if (!r.rowCount) falha(404, 'Lead não encontrado.');
    const lc = (await banco().query('UPDATE admin_leads SET atualizado_em = now() WHERE id = $1 RETURNING conta_id', [Number(mNota[1])])).rows[0];
    await registrar(req, adm, { acao: 'lead.nota', contaId: lc?.conta_id ?? null, entidade: 'lead', alvoId: Number(mNota[1]), depois: { texto: t } });
    return [201, { nota: r.rows[0] }];
  }
  return [404, { erro: 'Rota não encontrada.' }];
}

function valor(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n < 0 || n > 99999999) falha(400, 'Valor mensal inválido.');
  return Math.round(n * 100) / 100;
}

// sessões do admin vencidas saem do banco
setInterval(() => { if (bancoAberto()) banco().query('DELETE FROM admin_sessoes WHERE expira_em < now()').catch(() => {}); }, 3600000).unref();
