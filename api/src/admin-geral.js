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
import { excedeu, ipDe, cookieSeguro } from './auth.js';
import { configAcesso, normalizarWhatsapp, mostrarNumero, pedirCodigo } from './acesso-whatsapp.js';

const COOKIE = 'rito_admin';
const HORAS_SESSAO = 12;
const MIN_PEDIDO = 30;
const MIN_OTP = 10;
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
const SQL_LEADS = `SELECT l.*, c.nome AS conta_nome, c.ativo AS conta_ativa, c.teste_ate,
    (SELECT count(*)::int FROM admin_notas n WHERE n.lead_id = l.id) AS notas,
    (SELECT texto FROM admin_notas n WHERE n.lead_id = l.id ORDER BY criado_em DESC, id DESC LIMIT 1) AS ultima_nota,
    (SELECT max(a.criado_em) FROM acessos_whatsapp a WHERE a.tipo = 'teste' AND a.usuario_id IS NULL AND a.expira_em > now()
       AND (a.whatsapp = l.whatsapp OR a.whatsapp_confirmado = l.whatsapp)) AS pedido_aberto,
    (SELECT max(u.ultimo_acesso) FROM usuarios u WHERE u.conta_id = l.conta_id) AS ultimo_acesso
  FROM admin_leads l LEFT JOIN contas c ON c.id = l.conta_id`;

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
  ultimo_acesso: r.ultimo_acesso, ...situacao(r),
});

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
  const mrr = funil.find((f) => f.etapa === 'cliente')?.valor || 0;
  return { escritorios: esc, ab, funil, contatos_hoje: hoje.n, mrr };
}

async function escritorios() {
  const contas = (await banco().query(`SELECT c.id, c.nome, c.ativo, c.teste_ate, c.criado_em,
      (SELECT count(*)::int FROM usuarios u WHERE u.conta_id = c.id AND u.ativo) AS usuarios,
      (SELECT max(u.ultimo_acesso) FROM usuarios u WHERE u.conta_id = c.id) AS ultimo_acesso,
      d.nome AS dono_nome, d.whatsapp AS dono_whatsapp, d.email AS dono_email,
      l.id AS lead_id, l.origem, l.etapa, l.valor_mensal
    FROM contas c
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
    Object.assign(c, s, {
      dono_whatsapp_fmt: c.dono_whatsapp ? mostrarNumero(c.dono_whatsapp) : null,
      dono_email: c.dono_email && !c.dono_email.endsWith('@teste.rito') ? c.dono_email : null,
      valor_mensal: c.valor_mensal === null ? null : Number(c.valor_mensal),
    });
  }
  return contas;
}

async function acaoEscritorio(id, corpo) {
  const acao = opcao(corpo.acao, ['estender', 'cliente', 'voltar_teste', 'suspender', 'reativar'], { campo: 'a ação' });
  if (!acao) falha(400, 'Diga a ação.');
  const sqls = {
    estender: ["UPDATE contas SET teste_ate = greatest(coalesce(teste_ate, now()), now()) + make_interval(days => $2) WHERE id = $1 RETURNING id",
      [id, inteiro(corpo.dias ?? 7, { campo: 'os dias', min: 1, max: 90 })]],
    cliente: ['UPDATE contas SET teste_ate = NULL, ativo = true WHERE id = $1 RETURNING id', [id]],
    voltar_teste: ["UPDATE contas SET teste_ate = now() + make_interval(days => $2) WHERE id = $1 RETURNING id",
      [id, inteiro(corpo.dias ?? 7, { campo: 'os dias', min: 1, max: 90 })]],
    suspender: ['UPDATE contas SET ativo = false WHERE id = $1 RETURNING id', [id]],
    reativar: ['UPDATE contas SET ativo = true WHERE id = $1 RETURNING id', [id]],
  };
  const [sql, p] = sqls[acao];
  if (!(await banco().query(sql, p)).rowCount) falha(404, 'Escritório não encontrado.');
  // quem foi suspenso sai na hora; virar cliente leva o lead para "cliente"
  if (acao === 'suspender') await banco().query('DELETE FROM sessoes WHERE usuario_id IN (SELECT id FROM usuarios WHERE conta_id = $1)', [id]);
  if (acao === 'cliente') await banco().query("UPDATE admin_leads SET etapa = 'cliente', atualizado_em = now() WHERE conta_id = $1", [id]);
  console.warn(`[admin] escritório ${id}: ${acao}`);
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
  if (mEsc && req.method === 'POST') return [200, await acaoEscritorio(Number(mEsc[1]), corpo || {})];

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
    if (!campos.length) falha(400, 'Nada para mudar.');
    const r = await banco().query(`UPDATE admin_leads SET ${campos.join(', ')}, atualizado_em = now() WHERE id = $1 RETURNING id`, p);
    if (!r.rowCount) falha(404, 'Lead não encontrado.');
    return [200, { ok: true }];
  }
  if (mLead && req.method === 'DELETE') {
    const r = await banco().query('DELETE FROM admin_leads WHERE id = $1 AND origem = \'manual\' RETURNING id', [Number(mLead[1])]);
    if (!r.rowCount) falha(409, 'Só dá para apagar lead criado à mão. Lead de teste vai para "Perdido".');
    return [200, { ok: true }];
  }
  const mNota = caminho.match(/^\/api\/admin\/leads\/(\d{1,9})\/notas$/);
  if (mNota && req.method === 'POST') {
    const t = texto(corpo?.texto, { campo: 'a nota', max: 2000, obrigatorio: true });
    const r = await banco().query('INSERT INTO admin_notas (lead_id, texto) SELECT id, $2 FROM admin_leads WHERE id = $1 RETURNING id, texto, criado_em', [Number(mNota[1]), t]);
    if (!r.rowCount) falha(404, 'Lead não encontrado.');
    await banco().query('UPDATE admin_leads SET atualizado_em = now() WHERE id = $1', [Number(mNota[1])]);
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
