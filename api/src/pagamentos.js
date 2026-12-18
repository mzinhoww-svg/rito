// Cobrança online das mensalidades do Rito (painel geral, aba Cobrança): link de pagamento pelo Asaas ou pelo Stripe e
// baixa automática quando o provedor avisa que foi pago. Vem DESLIGADO: só liga com PAGAMENTO_PROVEDOR e a chave do
// provedor nas variáveis de ambiente. Sem isso, a cobrança continua manual (Pix + "Marcar paga").
//
// Asaas  : PAGAMENTO_PROVEDOR=asaas, ASAAS_API_KEY, ASAAS_AMBIENTE=sandbox|producao (padrão sandbox),
//          ASAAS_WEBHOOK_TOKEN (24+ caracteres; o mesmo no cadastro do webhook no Asaas, campo "token de autenticação").
//          Webhook: <RITO_URL_PUBLICA>/api/publico/pagamento/asaas. O Asaas exige CPF ou CNPJ do cliente (ficha do escritório).
// Stripe : PAGAMENTO_PROVEDOR=stripe, STRIPE_SECRET_KEY (sk_test_... ou sk_live_...), STRIPE_WEBHOOK_SECRET (whsec_...).
//          Webhook: <RITO_URL_PUBLICA>/api/publico/pagamento/stripe, eventos checkout.session.completed e
//          checkout.session.async_payment_succeeded. Gera um Payment Link de uso único por mensalidade.
import crypto from 'node:crypto';

const limpo = (v) => String(v ?? '').trim();

export function configPagamento(env = process.env) {
  const provedor = ['asaas', 'stripe'].includes(limpo(env.PAGAMENTO_PROVEDOR).toLowerCase()) ? limpo(env.PAGAMENTO_PROVEDOR).toLowerCase() : null;
  const urlPublica = limpo(env.RITO_URL_PUBLICA).replace(/\/+$/, '');
  const asaas = {
    chave: limpo(env.ASAAS_API_KEY),
    ambiente: limpo(env.ASAAS_AMBIENTE).toLowerCase() === 'producao' ? 'producao' : 'sandbox',
    webhookToken: limpo(env.ASAAS_WEBHOOK_TOKEN),
  };
  asaas.url = limpo(env.ASAAS_URL) || (asaas.ambiente === 'producao' ? 'https://api.asaas.com/v3' : 'https://api-sandbox.asaas.com/v3');
  const stripe = { chave: limpo(env.STRIPE_SECRET_KEY), webhookSegredo: limpo(env.STRIPE_WEBHOOK_SECRET), url: limpo(env.STRIPE_URL) || 'https://api.stripe.com/v1' };
  stripe.ambiente = stripe.chave.startsWith('sk_live_') || stripe.chave.startsWith('rk_live_') ? 'producao' : 'teste';
  const faltando = [];
  if (provedor === 'asaas') {
    if (!asaas.chave) faltando.push('ASAAS_API_KEY');
    if (asaas.webhookToken.length < 24) faltando.push('ASAAS_WEBHOOK_TOKEN (24+ caracteres)');
  }
  if (provedor === 'stripe') {
    if (!stripe.chave) faltando.push('STRIPE_SECRET_KEY');
    if (!stripe.webhookSegredo) faltando.push('STRIPE_WEBHOOK_SECRET');
  }
  if (provedor && !urlPublica) faltando.push('RITO_URL_PUBLICA');
  return { provedor, ativo: Boolean(provedor) && !faltando.length, faltando, urlPublica, asaas, stripe };
}

// o que o painel mostra em Ajustes (nunca a chave)
export function resumoPagamento(cfg = configPagamento()) {
  return {
    provedor: cfg.provedor, ativo: cfg.ativo, faltando: cfg.faltando,
    ambiente: cfg.provedor === 'asaas' ? cfg.asaas.ambiente : cfg.provedor === 'stripe' ? cfg.stripe.ambiente : null,
    webhook_url: cfg.provedor && cfg.urlPublica ? `${cfg.urlPublica}/api/publico/pagamento/${cfg.provedor}` : null,
  };
}

class ErroProvedor extends Error {
  constructor(msg) { super(msg); this.status = 502; this.publico = true; }
}

async function chamar(url, opcoes) {
  let res;
  try {
    res = await fetch(url, { ...opcoes, signal: AbortSignal.timeout(15000) });
  } catch (e) {
    throw new ErroProvedor(`Não deu para falar com o provedor de pagamento (${e.name === 'TimeoutError' ? 'demorou demais' : 'sem conexão'}).`);
  }
  const corpo = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = corpo?.errors?.[0]?.description || corpo?.error?.message || `erro ${res.status}`;
    throw new ErroProvedor(`O provedor de pagamento recusou: ${String(msg).slice(0, 200)}`);
  }
  return corpo;
}

const asaasApi = (cfg, metodo, caminho, corpo) => chamar(`${cfg.asaas.url}${caminho}`, {
  method: metodo,
  headers: { access_token: cfg.asaas.chave, 'Content-Type': 'application/json', 'User-Agent': 'rito' },
  body: corpo ? JSON.stringify(corpo) : undefined,
});

// form-encoded com chaves aninhadas (a[b][c]=v), como a API do Stripe pede
function formulario(obj, prefixo = '', saida = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const chave = prefixo ? `${prefixo}[${k}]` : k;
    if (typeof v === 'object') formulario(v, chave, saida); else saida.append(chave, String(v));
  }
  return saida;
}
const stripeApi = (cfg, metodo, caminho, corpo) => chamar(`${cfg.stripe.url}${caminho}`, {
  method: metodo,
  headers: { Authorization: `Bearer ${cfg.stripe.chave}`, 'Content-Type': 'application/x-www-form-urlencoded' },
  body: corpo ? formulario(corpo).toString() : undefined,
});

const soDigitos = (v) => String(v || '').replace(/\D/g, '');

// cria a cobrança no provedor. c = { id, referencia, total, vencimento, conta_nome, documento, email, whatsapp, cliente_id }
// devolve { provedor, externo_id, link, cliente_id }
export async function criarLinkPagamento(c, cfg = configPagamento()) {
  if (!cfg.ativo) throw new ErroProvedor('A cobrança online está desligada.');
  if (!(c.total > 0)) throw new ErroProvedor('Mensalidade sem valor a pagar.');
  const descricao = `Rito ${c.referencia} - ${c.conta_nome}`.slice(0, 200);
  if (cfg.provedor === 'asaas') {
    const doc = soDigitos(c.documento);
    if (doc.length !== 11 && doc.length !== 14) throw new ErroProvedor('O Asaas pede o CPF ou CNPJ do escritório. Preencha na ficha do escritório.');
    let cliente = c.cliente_id;
    if (!cliente) {
      const novo = await asaasApi(cfg, 'POST', '/customers', {
        name: c.conta_nome, cpfCnpj: doc, email: c.email || undefined,
        mobilePhone: c.whatsapp ? soDigitos(c.whatsapp).replace(/^55/, '') : undefined,
        externalReference: `rito-conta-${c.conta_id}`, notificationDisabled: true,
      });
      cliente = novo.id;
    }
    const p = await asaasApi(cfg, 'POST', '/payments', {
      customer: cliente, billingType: 'UNDEFINED', value: c.total, dueDate: c.vencimento, description: descricao,
      externalReference: `rito-cob-${c.id}`,
    });
    return { provedor: 'asaas', externo_id: p.id, link: p.invoiceUrl, cliente_id: cliente };
  }
  // Stripe: preço avulso + Payment Link de uso único (não expira como o Checkout, que dura 24 h)
  const preco = await stripeApi(cfg, 'POST', '/prices', {
    currency: 'brl', unit_amount: Math.round(c.total * 100), product_data: { name: descricao },
  });
  const link = await stripeApi(cfg, 'POST', '/payment_links', {
    line_items: { 0: { price: preco.id, quantity: 1 } },
    metadata: { cobranca_id: c.id }, payment_intent_data: { metadata: { cobranca_id: c.id } },
    restrictions: { completed_sessions: { limit: 1 } },
    after_completion: { type: 'hosted_confirmation', hosted_confirmation: { custom_message: 'Pagamento recebido. Obrigado!' } },
  });
  return { provedor: 'stripe', externo_id: link.id, link: link.url, cliente_id: c.cliente_id || null };
}

// cancela no provedor (melhor esforço: se falhar, só registra)
export async function cancelarLinkPagamento(provedor, externoId, cfg = configPagamento()) {
  if (!externoId || provedor !== cfg.provedor || !cfg.ativo) return false;
  if (provedor === 'asaas') await asaasApi(cfg, 'DELETE', `/payments/${encodeURIComponent(externoId)}`);
  else await stripeApi(cfg, 'POST', `/payment_links/${encodeURIComponent(externoId)}`, { active: false });
  return true;
}

const iguais = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

// confere o webhook e traduz para { pago: true, cobranca_id?, externo_id, forma } ou null (evento que não interessa).
// Lança { status } quando a origem não confere.
export function lerWebhookPagamento(provedor, headers, cru, cfg = configPagamento()) {
  const negado = (status) => Object.assign(new Error('webhook recusado'), { status });
  if (provedor !== cfg.provedor || !cfg.ativo) throw negado(404);
  if (provedor === 'asaas') {
    const veio = String(headers['asaas-access-token'] || '');
    if (!iguais(veio, cfg.asaas.webhookToken)) throw negado(401);
    const e = JSON.parse(cru.toString('utf8'));
    if (!['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED_IN_CASH'].includes(e?.event)) return null;
    const p = e.payment || {};
    const m = String(p.externalReference || '').match(/^rito-cob-(\d{1,9})$/);
    const forma = { PIX: 'pix', BOLETO: 'boleto', CREDIT_CARD: 'cartão', DEBIT_CARD: 'cartão' }[p.billingType] || 'asaas';
    return { pago: true, cobranca_id: m ? Number(m[1]) : null, externo_id: p.id || null, forma, data: p.paymentDate || p.clientPaymentDate || null };
  }
  // Stripe: cabeçalho Stripe-Signature "t=...,v1=..." = HMAC-SHA256 de "t.corpo" com o segredo do webhook; 5 min de tolerância
  const partes = Object.fromEntries(String(headers['stripe-signature'] || '').split(',').map((p) => p.split('=')).filter((p) => p.length === 2).map(([k, v]) => [k.trim(), v]));
  const assinaturas = String(headers['stripe-signature'] || '').split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  const t = Number(partes.t);
  if (!t || !assinaturas.length || Math.abs(Date.now() / 1000 - t) > 300) throw negado(401);
  const esperado = crypto.createHmac('sha256', cfg.stripe.webhookSegredo).update(`${t}.`).update(cru).digest('hex');
  if (!assinaturas.some((s) => iguais(s, esperado))) throw negado(401);
  const e = JSON.parse(cru.toString('utf8'));
  if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(e?.type)) return null;
  const s = e.data?.object || {};
  if (s.payment_status !== 'paid') return null;
  const id = Number(s.metadata?.cobranca_id);
  return { pago: true, cobranca_id: Number.isInteger(id) && id > 0 ? id : null, externo_id: s.payment_link || null, forma: 'stripe', data: null };
}
