// Teste grátis e login pelo WhatsApp, usando o wa-gateway (opt-in por código: o gateway só fala com quem escreveu
// primeiro, o que protege o número contra banimento).
//
// Teste grátis (landing de vendas):
//   1. a pessoa dá nome e WhatsApp → POST /api/auth/teste cria o pedido e pede ao gateway um código (RITO-XXXX);
//   2. a página abre o WhatsApp com a mensagem pronta; a pessoa envia;
//   3. o gateway responde em ~5 s com o link pessoal e avisa o Rito (webhook optin.confirmed, com o número de quem
//      escreveu) → o Rito cria um escritório só dela, com dados de exemplo, e libera o link;
//   4. a página, que acompanha o pedido, entra sozinha; o link do WhatsApp serve para entrar de outro aparelho.
// Login: número + código de 6 dígitos. O código vai na resposta do gateway, e só vale se quem escreveu for o dono do
// número digitado (o webhook diz quem escreveu). Sem isso, qualquer um digitava o número de outro e mandava o código
// do próprio WhatsApp.
//
// Variáveis: WA_ACESSO_URL (endereço do gateway), WA_ACESSO_CHAVE (x-api-key), WA_ACESSO_INSTANCIA (número no gateway),
// WA_ACESSO_WEBHOOK_TOKEN (vai na URL do webhook), WA_ACESSO_WEBHOOK_SEGREDO (opcional: confere x-wa-signature),
// RITO_URL_PUBLICA (endereço do Rito nos links), TESTE_GRATIS=1 (abre o teste), TESTE_DIAS (padrão 14).
import crypto from 'node:crypto';
import { banco, bancoAberto } from './db.js';
import { falha, texto } from './http.js';
import { criarSessao, publicoSessao, excedeu, ipDe, hashSenha } from './auth.js';

const PREFIXO = 'RITO';
const MIN_PEDIDO = 30; // o código RITO-XXXX vale 30 min
const MIN_OTP = 10;
const DIAS_LINK = 7;
const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const aleatorio = (n = 24) => crypto.randomBytes(n).toString('base64url');

export const configAcesso = (env = process.env) => ({
  url: String(env.WA_ACESSO_URL || '').replace(/\/+$/, ''),
  chave: String(env.WA_ACESSO_CHAVE || ''),
  instancia: String(env.WA_ACESSO_INSTANCIA || ''),
  webhookToken: String(env.WA_ACESSO_WEBHOOK_TOKEN || ''),
  webhookSegredo: String(env.WA_ACESSO_WEBHOOK_SEGREDO || ''),
  testeAberto: env.TESTE_GRATIS === '1',
  diasTeste: Math.min(90, Math.max(1, Number(env.TESTE_DIAS) || 14)),
});
export const whatsappLigado = (c = configAcesso()) => !!(c.url && c.chave && c.instancia && c.webhookToken.length >= 24);

// ---------- números ----------
// Só dígitos, com DDI. Número brasileiro sem DDI (10 ou 11 dígitos) ganha o 55. Celular brasileiro antigo, sem o 9
// (o WhatsApp às vezes informa assim), ganha o 9: "55 11 9xxxx-xxxx" é a forma guardada.
export function normalizarWhatsapp(v) {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  // discagem de longa distância, como fica salvo em muita agenda: 0 + DDD + número, ou 0 + operadora + DDD + número
  else if (d.startsWith('0')) {
    d = d.slice(d.length >= 13 ? 3 : 1);
    if (d.length !== 10 && d.length !== 11) return null;
  }
  if ((d.length === 10 || d.length === 11) && !d.startsWith('55')) d = `55${d}`;
  if (d.startsWith('55') && d.length === 12 && /[6-9]/.test(d[4])) d = `${d.slice(0, 4)}9${d.slice(4)}`;
  return /^\d{12,15}$/.test(d) ? d : null;
}
function exigirWhatsapp(v) {
  const n = normalizarWhatsapp(v);
  if (!n) falha(400, 'Confira o número do WhatsApp (com DDD).');
  return n;
}
export const mostrarNumero = (n) => (n?.startsWith('55') && n.length === 13 ? `(${n.slice(2, 4)}) ${n.slice(4, 9)}-${n.slice(9)}` : `+${n}`);

// ---------- gateway ----------
export async function pedirCodigo(cfg, { assunto, resposta, mensagem }) {
  if (!whatsappLigado(cfg)) falha(503, 'O acesso pelo WhatsApp não está ligado nesta instalação.');
  let res;
  try {
    res = await fetch(`${cfg.url}/v1/optin/codes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': cfg.chave },
      body: JSON.stringify({
        instanceId: cfg.instancia, project: 'rito', subjectId: assunto, prefix: PREFIXO, replyText: resposta,
        ttlMinutes: MIN_PEDIDO, messageTemplate: mensagem,
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    falha(503, 'O WhatsApp não respondeu agora. Tente de novo em instantes.');
  }
  const corpo = await res.json().catch(() => ({}));
  if (!res.ok || !corpo.code || !/^https:\/\/wa\.me\//.test(corpo.waLink || '')) {
    console.error(`[acesso-whatsapp] gateway respondeu ${res.status} ${String(corpo.error || '').slice(0, 40)}`);
    falha(503, 'O WhatsApp está indisponível agora. Tente de novo em alguns minutos.');
  }
  return { codigo: corpo.code, waLink: corpo.waLink };
}

function urlPublica(req) {
  const env = String(process.env.RITO_URL_PUBLICA || '').replace(/\/+$/, '');
  if (env) return env;
  if (process.env.NODE_ENV === 'production') falha(503, 'Falta RITO_URL_PUBLICA (endereço do Rito para os links).');
  return `http://${req.headers.host || 'localhost'}`;
}
const primeiroNome = (nome) => String(nome || '').trim().split(/\s+/)[0] || '';

// ---------- pedidos ----------
async function pedido(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{20,64}$/.test(id)) return null;
  return (await banco().query('SELECT * FROM acessos_whatsapp WHERE id = $1', [id])).rows[0] || null;
}
const usuarioPorWhatsapp = async (numero) => (await banco().query(`SELECT u.*, c.nome AS conta_nome, c.teste_ate FROM usuarios u
  JOIN contas c ON c.id = u.conta_id WHERE u.whatsapp = $1 AND u.ativo AND c.ativo AND (c.teste_ate IS NULL OR c.teste_ate > now())`, [numero])).rows[0] || null;

async function entrarComo(req, res, usuarioId) {
  const u = (await banco().query(`SELECT u.*, c.nome AS conta_nome FROM usuarios u JOIN contas c ON c.id = u.conta_id
    WHERE u.id = $1 AND u.ativo AND c.ativo AND (c.teste_ate IS NULL OR c.teste_ate > now())`, [usuarioId])).rows[0];
  if (!u) falha(403, 'Este acesso não vale mais. Fale com a gente pelo WhatsApp.');
  await criarSessao(res, u.id, req);
  u.cargo = await (await import('./cargos.js')).cargoDoUsuario(u);
  return publicoSessao(u);
}

// Escritório do teste: conta + responsável (entra pelo número; e-mail e senha de mentira, trocáveis em Minha conta)
// + dados de exemplo. Se o número já tem conta, usa a conta que existe.
async function provisionarTeste(p, numero, cfg) {
  const existente = (await banco().query('SELECT id FROM usuarios WHERE whatsapp = $1', [numero])).rows[0];
  if (existente) return existente.id; // já tem conta (até um teste vencido): o login mostra se ainda vale
  const nome = p.nome || 'Advogado(a)';
  const escritorio = p.escritorio || `Escritório de ${primeiroNome(nome)}`;
  const cliente = await banco().connect();
  let esc;
  try {
    await cliente.query('BEGIN');
    const conta = (await cliente.query(`INSERT INTO contas (nome, teste_ate) VALUES ($1, now() + make_interval(days => $2)) RETURNING id`,
      [escritorio, cfg.diasTeste])).rows[0];
    const u = (await cliente.query(`INSERT INTO usuarios (conta_id, nome, email, senha_hash, papel, whatsapp, telefone)
      VALUES ($1, $2, $3, $4, 'dono', $5, $6) RETURNING id`,
    [conta.id, nome, `wa${numero}@teste.rito`, await hashSenha(aleatorio(18)), numero, mostrarNumero(numero)])).rows[0];
    await cliente.query('COMMIT');
    esc = { contaId: conta.id, donoId: u.id, porPapel: { dono: u.id } };
  } catch (e) {
    await cliente.query('ROLLBACK').catch(() => {});
    if (e.code === '23505') { const u = (await banco().query('SELECT id FROM usuarios WHERE whatsapp = $1', [numero])).rows[0]; if (u) return u.id; }
    throw e;
  } finally { cliente.release(); }
  if (cfg.semExemplo) return esc.donoId;
  try {
    const { popularExemplo } = await import('../scripts/seed.js');
    await popularExemplo(esc);
  } catch (e) {
    // sem os dados de exemplo o escritório some (popularExemplo apaga a conta): recria vazio, que é melhor que nada
    console.error('[acesso-whatsapp] dados de exemplo falharam:', e.message);
    if (!(await banco().query('SELECT 1 FROM contas WHERE id = $1', [esc.contaId])).rowCount) return provisionarTeste(p, numero, { ...cfg, semExemplo: true });
  }
  return esc.donoId;
}

// ---------- rotas públicas: /api/auth/... ----------
export async function rotasAcessoWhatsapp(req, res, caminho, corpo) {
  const cfg = configAcesso();
  const ip = ipDe(req);

  // teste grátis: nome + WhatsApp → código para mandar pelo WhatsApp
  if (caminho === '/api/auth/teste' && req.method === 'POST') {
    if (!cfg.testeAberto || !whatsappLigado(cfg)) falha(403, 'O teste grátis não está aberto agora.');
    const nome = texto(corpo.nome, { campo: 'seu nome', max: 120, obrigatorio: true });
    if (nome.length < 2) falha(400, 'Escreva seu nome.');
    const escritorio = texto(corpo.escritorio, { campo: 'o nome do escritório', max: 120 });
    const numero = exigirWhatsapp(corpo.whatsapp);
    // página de vendas que trouxe a pessoa (teste A/B); valor fora do padrão é ignorado, não barra o teste
    const origem = typeof corpo.origem === 'string' && /^[a-z0-9-]{1,20}$/.test(corpo.origem) ? corpo.origem : null;
    if (excedeu(`teste-ip:${ip}`, 6, 60) || excedeu(`teste-num:${numero}`, 4, 60)) falha(429, 'Muitos pedidos. Tente de novo mais tarde.');
    const id = aleatorio();
    const link = aleatorio(32);
    const resposta = `Olá, ${primeiroNome(nome)}! Seu Rito está pronto, com um escritório de exemplo para você explorar.\n\n`
      + `Toque para entrar: ${urlPublica(req)}/?acesso=${link}\n\n`
      + `Nas próximas vezes, entre com este número: o código chega aqui. O teste vale ${cfg.diasTeste} dias.`;
    const { codigo, waLink } = await pedirCodigo(cfg, { assunto: `login.teste.${id}`, resposta, mensagem: 'Quero testar o Rito. Código: {{code}}' });
    await banco().query(`INSERT INTO acessos_whatsapp (id, tipo, nome, escritorio, whatsapp, codigo_wa, link_hash, ip, origem, expira_em)
      VALUES ($1, 'teste', $2, $3, $4, $5, $6, $7, $8, now() + make_interval(mins => $9))`, [id, nome, escritorio, numero, codigo, sha(link), ip.slice(0, 60), origem, MIN_PEDIDO]);
    // o pedido entra no funil do painel geral na hora (o pedido some do banco 8 dias depois de vencer; o lead fica)
    await (await import('./admin-geral.js')).sincronizarLeads().catch((e) => console.error('[acesso-whatsapp] funil:', e.message));
    return [201, { pedido: id, codigo, wa_link: waLink, numero: mostrarNumero(numero) }];
  }

  // a landing acompanha o pedido; quando o WhatsApp confirma, entra (o id do pedido só existe neste navegador)
  const mTeste = caminho.match(/^\/api\/auth\/teste\/([A-Za-z0-9_-]{20,64})$/);
  if (mTeste && req.method === 'GET') {
    const p = await pedido(mTeste[1]);
    if (!p || p.tipo !== 'teste') falha(404, 'Pedido não encontrado.');
    return [200, { confirmado: !!p.usuario_id, expirado: !p.usuario_id && new Date(p.expira_em) < new Date() }];
  }
  if (mTeste && req.method === 'POST') {
    const p = await pedido(mTeste[1]);
    if (!p || p.tipo !== 'teste' || !p.usuario_id) falha(409, 'Ainda não chegou a confirmação do WhatsApp.');
    if (p.usado_em) falha(409, 'Este pedido já foi usado. Entre pelo link que chegou no WhatsApp.');
    const r = await banco().query('UPDATE acessos_whatsapp SET usado_em = now() WHERE id = $1 AND usado_em IS NULL RETURNING usuario_id', [p.id]);
    if (!r.rowCount) falha(409, 'Este pedido já foi usado.');
    return [200, await entrarComo(req, res, p.usuario_id)];
  }

  // link do WhatsApp (?acesso=...): vale 7 dias, em quantos aparelhos a pessoa quiser
  if (caminho === '/api/auth/acesso' && req.method === 'POST') {
    if (excedeu(`acesso-ip:${ip}`, 20, 15)) falha(429, 'Muitas tentativas. Espere alguns minutos.');
    const link = typeof corpo.acesso === 'string' && /^[A-Za-z0-9_-]{30,64}$/.test(corpo.acesso) ? corpo.acesso : '';
    const p = link && (await banco().query(`SELECT * FROM acessos_whatsapp WHERE link_hash = $1 AND usuario_id IS NOT NULL
      AND confirmado_em > now() - make_interval(days => $2)`, [sha(link), DIAS_LINK])).rows[0];
    if (!p) falha(401, 'Este link venceu. Entre com seu número do WhatsApp.');
    return [200, await entrarComo(req, res, p.usuario_id)];
  }

  // login: número → código de 6 dígitos pelo WhatsApp
  if (caminho === '/api/auth/whatsapp/codigo' && req.method === 'POST') {
    if (!whatsappLigado(cfg)) falha(503, 'O acesso pelo WhatsApp não está ligado nesta instalação.');
    const numero = exigirWhatsapp(corpo.whatsapp);
    if (excedeu(`wa-cod-ip:${ip}`, 10, 15) || excedeu(`wa-cod-num:${numero}`, 5, 15)) falha(429, 'Muitos pedidos de código. Espere alguns minutos.');
    const id = aleatorio();
    const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const tem = !!(await usuarioPorWhatsapp(numero));
    // quem não tem conta recebe o convite para o teste (só o dono do número lê: não revela nada a quem digitou)
    const resposta = tem
      ? `Seu código do Rito: ${otp.slice(0, 3)} ${otp.slice(3)}\n\nVale ${MIN_OTP} minutos. Não passe para ninguém.`
      : `Não achamos conta no Rito com o número ${mostrarNumero(numero)}. Para criar a sua, com teste grátis: ${urlPublica(req)}/conheca/#teste`;
    const { codigo, waLink } = await pedirCodigo(cfg, { assunto: `login.entrar.${id}`, resposta, mensagem: 'Quero entrar no Rito. Código: {{code}}' });
    await banco().query(`INSERT INTO acessos_whatsapp (id, tipo, whatsapp, codigo_wa, otp_hash, ip, expira_em)
      VALUES ($1, 'login', $2, $3, $4, $5, now() + make_interval(mins => $6))`, [id, numero, codigo, sha(`${id}:${otp}`), ip.slice(0, 60), MIN_PEDIDO]);
    return [201, { pedido: id, codigo, wa_link: waLink, numero: mostrarNumero(numero) }];
  }

  // a tela acompanha o pedido. "sem_conta" só aparece depois que o próprio número digitado escreveu:
  // quem digita o número de outra pessoa não descobre se ela usa o Rito
  const mLogin = caminho.match(/^\/api\/auth\/whatsapp\/pedido\/([A-Za-z0-9_-]{20,64})$/);
  if (mLogin && req.method === 'GET') {
    const p = await pedido(mLogin[1]);
    if (!p || p.tipo !== 'login') falha(404, 'Pedido não encontrado.');
    if (p.usado_em || new Date(p.expira_em) < new Date()) return [200, { situacao: 'expirado' }];
    if (!p.confirmado_em) return [200, { situacao: 'aguardando' }];
    if (p.whatsapp_confirmado !== p.whatsapp) return [200, { situacao: 'outro_numero' }];
    return [200, { situacao: (await usuarioPorWhatsapp(p.whatsapp)) ? 'codigo_enviado' : 'sem_conta' }];
  }

  if (caminho === '/api/auth/whatsapp/entrar' && req.method === 'POST') {
    const p = await pedido(corpo.pedido);
    const otp = String(corpo.codigo ?? '').replace(/\D/g, '');
    if (excedeu(`wa-ent-ip:${ip}`, 30, 15)) falha(429, 'Muitas tentativas. Espere alguns minutos.');
    if (!p || p.tipo !== 'login' || p.usado_em || new Date(p.expira_em) < new Date()) falha(401, 'Código vencido. Peça outro.');
    if (p.tentativas >= 5) falha(429, 'Muitas tentativas com este código. Peça outro.');
    await banco().query('UPDATE acessos_whatsapp SET tentativas = tentativas + 1 WHERE id = $1', [p.id]);
    const otpOk = otp.length === 6 && crypto.timingSafeEqual(Buffer.from(sha(`${p.id}:${otp}`)), Buffer.from(p.otp_hash || ''.padEnd(64, '0')));
    if (!p.confirmado_em) falha(409, 'Envie a mensagem no WhatsApp primeiro: o código chega na resposta.');
    if (!otpOk || p.whatsapp_confirmado !== p.whatsapp || new Date(p.confirmado_em) < new Date(Date.now() - MIN_OTP * 60000)) {
      falha(401, 'Código incorreto ou vencido.');
    }
    const u = await usuarioPorWhatsapp(p.whatsapp);
    if (!u) falha(401, 'Não achamos conta com este número.');
    const r = await banco().query('UPDATE acessos_whatsapp SET usado_em = now(), usuario_id = $2 WHERE id = $1 AND usado_em IS NULL RETURNING id', [p.id, u.id]);
    if (!r.rowCount) falha(401, 'Código já usado. Peça outro.');
    return [200, await entrarComo(req, res, u.id)];
  }
  return null;
}

// ---------- webhook do gateway: POST /api/publico/wa-acesso?token=... ----------
export async function rotaWebhookAcesso(req, res, caminho, url, lerCru, responder) {
  if (caminho !== '/api/publico/wa-acesso') return false;
  const cfg = configAcesso();
  const token = url.searchParams.get('token') || '';
  const ok = cfg.webhookToken.length >= 24 && token.length === cfg.webhookToken.length
    && crypto.timingSafeEqual(Buffer.from(token), Buffer.from(cfg.webhookToken));
  if (req.method !== 'POST' || !ok) { responder(res, 404, { erro: 'Rota não encontrada.' }); return true; }
  const cru = await lerCru(req);
  if (cfg.webhookSegredo) {
    const esperado = `sha256=${crypto.createHmac('sha256', cfg.webhookSegredo).update(cru).digest('hex')}`;
    const veio = String(req.headers['x-wa-signature'] || '');
    if (veio.length !== esperado.length || !crypto.timingSafeEqual(Buffer.from(veio), Buffer.from(esperado))) {
      responder(res, 401, { erro: 'Assinatura inválida.' }); return true;
    }
  }
  let e;
  try { e = JSON.parse(cru.toString('utf8')); } catch { responder(res, 400, { erro: 'JSON inválido.' }); return true; }
  await tratarEvento(e, cfg);
  responder(res, 200, { ok: true });
  return true;
}

export async function tratarEvento(e, cfg = configAcesso()) {
  if (e?.type !== 'optin.confirmed' || e.project !== 'rito') return;
  const m = String(e.subjectId || '').match(/^login\.(teste|entrar|admin)\.([A-Za-z0-9_-]{20,64})$/);
  const numero = normalizarWhatsapp(e.phone);
  if (!m || !numero) return;
  const p = (await banco().query(`UPDATE acessos_whatsapp SET whatsapp_confirmado = $2, confirmado_em = now()
    WHERE id = $1 AND confirmado_em IS NULL RETURNING *`, [m[2], numero])).rows[0];
  if (!p || p.tipo !== 'teste') return;
  // o escritório é de quem escreveu (o número confirmado), mesmo que tenha digitado outro na página
  const usuarioId = await provisionarTeste(p, numero, cfg);
  await banco().query('UPDATE acessos_whatsapp SET usuario_id = $2 WHERE id = $1', [p.id, usuarioId]);
  await (await import('./admin-geral.js')).sincronizarLeads().catch((err) => console.error('[acesso-whatsapp] funil:', err.message));
}

// limpeza: pedidos vencidos há mais de 8 dias
setInterval(() => {
  if (bancoAberto()) banco().query("DELETE FROM acessos_whatsapp WHERE expira_em < now() - interval '8 days'").catch(() => {});
}, 6 * 3600000).unref();
