// Painel geral do revendedor (src/admin-geral.js): login de admin por WhatsApp, escritórios, testes A/B e funil.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const TOKEN = 'token-do-webhook-de-teste-0123456789';
let pglite, socket, servidor, base, fecharBanco, gateway;
const pedidosGateway = [];

function sessao() {
  const jarra = new Map(); // nome → valor (o admin e o escritório têm cookies diferentes)
  const f = async (metodo, caminho, corpo, { texto = false } = {}) => {
    const cookie = [...jarra].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(`${base}${caminho}`, {
      method: metodo,
      headers: { ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
    });
    for (const sc of res.headers.getSetCookie()) {
      const [k, ...v] = sc.split(';')[0].split('=');
      if (v.join('=')) jarra.set(k, v.join('=')); else jarra.delete(k);
    }
    return { status: res.status, corpo: texto ? await res.text() : await res.json().catch(() => null), headers: res.headers };
  };
  return f;
}
const webhook = (corpo, token = TOKEN) => fetch(`${base}/api/publico/wa-acesso?token=${token}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo),
}).then((r) => r.status);
const confirmado = (subjectId, phone) => ({ type: 'optin.confirmed', instanceId: 'rito', project: 'rito', subjectId, phone, code: 'RITO-AAAA', at: new Date().toISOString() });

before(async () => {
  gateway = http.createServer((req, res) => {
    let c = '';
    req.on('data', (p) => { c += p; });
    req.on('end', () => {
      if (req.headers['x-api-key'] !== 'chave-gateway') { res.writeHead(401); return res.end('{}'); }
      const b = JSON.parse(c);
      pedidosGateway.push(b);
      const code = `RITO-${String(pedidosGateway.length).padStart(4, 'X')}`;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ code, expiresAt: new Date().toISOString(), waLink: `https://wa.me/5511900000000?text=${encodeURIComponent(code)}` }));
    });
  });
  await new Promise((ok) => gateway.listen(0, '127.0.0.1', ok));
  pglite = new PGlite();
  await pglite.exec('CREATE ROLE rito_app NOLOGIN');
  socket = new PGLiteSocketServer({ db: pglite, port: 0, host: '127.0.0.1' });
  await socket.start();
  const porta = socket.server?.address?.().port ?? Number(socket.getServerConn().split(':').pop());
  Object.assign(process.env, {
    DATABASE_URL: `postgres://postgres@127.0.0.1:${porta}/postgres?sslmode=disable`,
    DB_PAPEL: 'rito_app', PG_MAX_CONEXOES: '1', MONITOR: '0', WHATSAPP_PROVEDOR: 'simulador', IA_PROVEDOR: 'nenhum',
    RITO_CHAVE_SEGREDOS: 'chave-de-teste-do-ataque-0123456789',
    WA_ACESSO_URL: `http://127.0.0.1:${gateway.address().port}`, WA_ACESSO_CHAVE: 'chave-gateway', WA_ACESSO_INSTANCIA: 'rito',
    WA_ACESSO_WEBHOOK_TOKEN: TOKEN, TESTE_GRATIS: '1', RITO_URL_PUBLICA: 'https://rito.exemplo.test',
    ADMIN_WHATSAPP: '65 99622-7110', ADMIN_SENHA: 'senha-reserva-do-admin-123',
  });
  const db = await import('../src/db.js');
  fecharBanco = db.fecharBanco;
  db.abrirBanco();
  const { migrar } = await import('../src/migrar.js');
  await migrar(path.join(AQUI, '..', 'migracoes'));
  const { criarServidor } = await import('../server.js');
  servidor = criarServidor();
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(async () => {
  await new Promise((ok) => setTimeout(ok, 300));
  await new Promise((ok) => servidor?.close(ok));
  await new Promise((ok) => gateway?.close(ok));
  await fecharBanco?.();
  await socket?.stop();
  await pglite?.close();
});


const otpDe = (g) => g.replyText.match(/(\d{3}) (\d{3})/).slice(1).join('');
async function entrarAdmin(S, fone = '65996227110') {
  const c = await S('POST', '/api/admin/codigo', { whatsapp: fone });
  assert.equal(c.status, 201, JSON.stringify(c.corpo));
  const g = pedidosGateway.at(-1);
  assert.equal(g.subjectId, `login.admin.${c.corpo.pedido}`);
  await webhook(confirmado(g.subjectId, '556596227110')); // o WhatsApp manda sem o 9
  const e = await S('POST', '/api/admin/entrar', { pedido: c.corpo.pedido, codigo: otpDe(g) });
  assert.equal(e.status, 200, JSON.stringify(e.corpo));
  return e;
}

test('painel geral: sem sessão de admin não abre nada (nem com sessão de escritório)', async () => {
  const S = sessao();
  assert.equal((await S('GET', '/api/admin/resumo')).status, 401);
  assert.equal((await S('GET', '/api/admin/leads')).status, 401);
  // dono de escritório (teste grátis) não vira admin
  const t = await S('POST', '/api/auth/teste', { nome: 'Ana Paula', whatsapp: '(11) 98765-4321', escritorio: 'Souza Advocacia' });
  await webhook(confirmado(pedidosGateway.at(-1).subjectId, '5511987654321'));
  assert.equal((await S('POST', `/api/auth/teste/${t.corpo.pedido}`, {})).status, 200);
  assert.equal((await S('GET', '/api/eu')).status, 200);
  assert.equal((await S('GET', '/api/admin/escritorios')).status, 401);
});

test('painel geral: número que não é admin não recebe código', async () => {
  const r = await sessao()('POST', '/api/admin/codigo', { whatsapp: '11 98765-4321' });
  assert.equal(r.status, 403);
});

test('painel geral: o código só vale se quem escreveu no WhatsApp for o admin', async () => {
  const S = sessao();
  const c = await S('POST', '/api/admin/codigo', { whatsapp: '(65) 99622-7110' });
  assert.equal(c.status, 201);
  const g = pedidosGateway.at(-1);
  assert.equal((await S('POST', '/api/admin/entrar', { pedido: c.corpo.pedido, codigo: otpDe(g) })).status, 409); // falta enviar
  await webhook(confirmado(g.subjectId, '5511987654321')); // outra pessoa mandou o código
  assert.equal((await S('POST', '/api/admin/entrar', { pedido: c.corpo.pedido, codigo: otpDe(g) })).status, 401);
  // pedido de login de escritório não abre o admin
  const l = await S('POST', '/api/auth/whatsapp/codigo', { whatsapp: '65996227110' });
  await webhook(confirmado(pedidosGateway.at(-1).subjectId, '5565996227110'));
  assert.equal((await S('POST', '/api/admin/entrar', { pedido: l.corpo.pedido, codigo: '123456' })).status, 401);
});

test('painel geral: entra, vê escritórios, testes A/B e mexe no funil', async () => {
  const S = sessao();
  await entrarAdmin(S);
  assert.match((await S('GET', '/api/admin/eu')).corpo.whatsapp, /\(65\) 99622-7110/);
  // um teste da página B, ainda sem confirmar
  const b = await sessao()('POST', '/api/auth/teste', { nome: 'Bruno Lima', whatsapp: '(21) 99876-5432', origem: 'b' });
  assert.equal(b.status, 201);

  const leads = (await S('GET', '/api/admin/leads')).corpo.leads;
  const ana = leads.find((l) => l.nome === 'Ana Paula');
  const bruno = leads.find((l) => l.nome === 'Bruno Lima');
  assert.equal(ana.origem, 'a');
  assert.equal(ana.situacao, 'teste');
  assert.ok(ana.dias >= 13 && ana.dias <= 14);
  assert.equal(bruno.origem, 'b');
  assert.equal(bruno.situacao, 'pendente');

  const res = (await S('GET', '/api/admin/resumo')).corpo;
  assert.equal(res.ab.find((x) => x.origem === 'a').confirmados, 1);
  assert.equal(res.ab.find((x) => x.origem === 'b').leads, 1);
  assert.ok(res.escritorios.em_teste >= 1);

  const esc = (await S('GET', '/api/admin/escritorios')).corpo.escritorios;
  const souza = esc.find((e) => e.nome === 'Souza Advocacia');
  assert.ok(souza.processos > 0, 'conta processos do escritório (RLS)');
  assert.equal(souza.origem, 'a');

  // funil: etapa, valor, próximo contato, nota
  assert.equal((await S('PATCH', `/api/admin/leads/${ana.id}`, { etapa: 'negociacao', valor_mensal: '197,90', proximo_contato: '2026-12-20' })).status, 200);
  assert.equal((await S('PATCH', `/api/admin/leads/${ana.id}`, { etapa: 'chutado' })).status, 400);
  assert.equal((await S('POST', `/api/admin/leads/${ana.id}/notas`, { texto: 'Pediu desconto anual.' })).status, 201);
  const det = (await S('GET', `/api/admin/leads/${ana.id}`)).corpo;
  assert.equal(det.lead.etapa, 'negociacao');
  assert.equal(det.lead.valor_mensal, 197.9);
  assert.equal(det.lead.proximo_contato, '2026-12-20');
  assert.equal(det.notas[0].texto, 'Pediu desconto anual.');

  // lead à mão, e não dá para repetir o número
  const m = await S('POST', '/api/admin/leads', { nome: 'Dr. Carlos', whatsapp: '(65) 98888-7777', etapa: 'contato' });
  assert.equal(m.status, 201);
  assert.equal((await S('POST', '/api/admin/leads', { nome: 'X', whatsapp: '65988887777' })).status, 409);
  assert.equal((await S('DELETE', `/api/admin/leads/${ana.id}`, {})).status, 409); // lead de teste não se apaga
  assert.equal((await S('DELETE', `/api/admin/leads/${m.corpo.id}`, {})).status, 200);

  // escritório: virar cliente, estender, suspender (o dono sai na hora), reativar
  assert.equal((await S('POST', `/api/admin/escritorios/${souza.id}/acao`, { acao: 'estender', dias: 7 })).status, 200);
  const dono = sessao();
  const cd = await dono('POST', '/api/auth/whatsapp/codigo', { whatsapp: '11987654321' });
  const gd = pedidosGateway.at(-1);
  await webhook(confirmado(gd.subjectId, '5511987654321'));
  assert.equal((await dono('POST', '/api/auth/whatsapp/entrar', { pedido: cd.corpo.pedido, codigo: otpDe(gd) })).status, 200);
  assert.equal((await S('POST', `/api/admin/escritorios/${souza.id}/acao`, { acao: 'suspender' })).status, 200);
  assert.equal((await dono('GET', '/api/eu')).status, 401);
  assert.equal((await S('POST', `/api/admin/escritorios/${souza.id}/acao`, { acao: 'cliente' })).status, 200);
  const depois = (await S('GET', '/api/admin/leads')).corpo.leads.find((l) => l.id === ana.id);
  assert.equal(depois.situacao, 'cliente');
  assert.equal(depois.etapa, 'cliente');
  assert.equal((await S('GET', '/api/admin/resumo')).corpo.mrr, 197.9);

  assert.equal((await S('POST', '/api/admin/sair', {})).status, 200);
  assert.equal((await S('GET', '/api/admin/resumo')).status, 401);
});

test('painel geral: código de outro pedido do mesmo número (pediu duas vezes) também entra', async () => {
  const S = sessao();
  const c1 = await S('POST', '/api/admin/codigo', { whatsapp: '65996227110' }); // no computador
  const c2 = await S('POST', '/api/admin/codigo', { whatsapp: '65996227110' }); // de novo, no celular
  const g2 = pedidosGateway.at(-1);
  await webhook(confirmado(g2.subjectId, '5565996227110')); // mandou só a mensagem do segundo
  assert.equal((await S('POST', '/api/admin/entrar', { pedido: c1.corpo.pedido, codigo: '000001' })).status, 401);
  assert.equal((await S('POST', '/api/admin/entrar', { pedido: c1.corpo.pedido, codigo: otpDe(g2) })).status, 200);
  assert.equal((await sessao()('POST', '/api/admin/entrar', { pedido: c2.corpo.pedido, codigo: otpDe(g2) })).status, 401); // uma vez só
});

test('painel geral: senha reserva só com número de admin', async () => {
  assert.equal((await sessao()('POST', '/api/admin/senha', { whatsapp: '11987654321', senha: 'senha-reserva-do-admin-123' })).status, 401);
  assert.equal((await sessao()('POST', '/api/admin/senha', { whatsapp: '65996227110', senha: 'errada-errada-errada-1' })).status, 401);
  const S = sessao();
  assert.equal((await S('POST', '/api/admin/senha', { whatsapp: '65996227110', senha: 'senha-reserva-do-admin-123' })).status, 200);
  assert.equal((await S('GET', '/api/admin/resumo')).status, 200);
});

test('painel geral: ficha do escritório, usuários, ajustes, planos, ajustes da plataforma e registro', async () => {
  const S = sessao();
  assert.equal((await S('POST', '/api/admin/senha', { whatsapp: '65996227110', senha: 'senha-reserva-do-admin-123' })).status, 200);
  const souza = (await S('GET', '/api/admin/escritorios')).corpo.escritorios.find((e) => /Souza/.test(e.nome));

  // planos
  const p = await S('POST', '/api/admin/planos', { nome: 'Profissional', preco_mensal: '297', limite_usuarios: 5 });
  assert.equal(p.status, 201, JSON.stringify(p.corpo));
  assert.equal((await S('POST', '/api/admin/planos', { nome: 'profissional' })).status, 409);
  assert.equal((await S('PATCH', `/api/admin/planos/${p.corpo.id}`, { preco_mensal: '299,90' })).status, 200);
  assert.equal((await S('GET', '/api/admin/planos')).corpo.planos.find((x) => x.id === p.corpo.id).preco_mensal, 299.9);

  // ficha e edição do escritório
  let f = (await S('GET', `/api/admin/escritorios/${souza.id}`)).corpo;
  assert.ok(f.usuarios.length >= 1);
  assert.ok(f.numeros.processos > 0);
  assert.ok(f.planos.some((x) => x.id === p.corpo.id));
  const ed = await S('PATCH', `/api/admin/escritorios/${souza.id}`, { nome: 'Souza & Lima Advocacia', plano_id: p.corpo.id, nota_admin: 'Fechou no anual.', teste_ate: '2027-01-31' });
  assert.equal(ed.status, 200, JSON.stringify(ed.corpo));
  assert.equal((await S('PATCH', `/api/admin/escritorios/${souza.id}`, { plano_id: 999999 })).status, 400);
  f = (await S('GET', `/api/admin/escritorios/${souza.id}`)).corpo;
  assert.equal(f.conta.nome, 'Souza & Lima Advocacia');
  assert.equal(f.conta.plano_id, p.corpo.id);
  assert.equal(f.conta.situacao, 'teste');
  assert.equal((await S('DELETE', `/api/admin/planos/${p.corpo.id}`, {})).status, 409); // tem escritório nele

  // usuários: o único responsável não pode deixar de ser; o resto muda
  const dono = f.usuarios.find((u) => u.papel === 'dono');
  assert.equal((await S('PATCH', `/api/admin/escritorios/${souza.id}/usuarios/${dono.id}`, { papel: 'advogado' })).status, 409);
  assert.equal((await S('PATCH', `/api/admin/escritorios/${souza.id}/usuarios/${dono.id}`, { nome: 'Ana Paula Souza', oab: 'MT 12345' })).status, 200);
  assert.equal((await S('DELETE', `/api/admin/escritorios/${souza.id}/usuarios/${dono.id}/sessoes`, {})).status, 200);

  // ajustes (JSON) do escritório
  assert.equal((await S('PUT', `/api/admin/escritorios/${souza.id}/ajustes`, { dados: [1] })).status, 400);
  assert.equal((await S('PUT', `/api/admin/escritorios/${souza.id}/ajustes`, { dados: { tema: 'escuro' } })).status, 200);
  assert.equal((await S('GET', `/api/admin/escritorios/${souza.id}`)).corpo.ajustes.tema, 'escuro');

  // funil: motivo de perda e plano de interesse
  const lead = (await S('GET', '/api/admin/leads')).corpo.leads.find((l) => l.conta_id === souza.id);
  assert.equal((await S('PATCH', `/api/admin/leads/${lead.id}`, { motivo_perda: 'Preço', plano_id: p.corpo.id })).status, 200);
  assert.equal((await S('GET', `/api/admin/leads/${lead.id}`)).corpo.lead.plano_nome, 'Profissional');

  // ajustes da plataforma: fechar o teste grátis vale na hora, sem reiniciar
  const c = await S('PATCH', '/api/admin/config', { teste_gratis: false, teste_dias: 21 });
  assert.equal(c.status, 200, JSON.stringify(c.corpo));
  assert.deepEqual([c.corpo.config.teste_gratis, c.corpo.config.teste_dias, c.corpo.config.cadastro_aberto], [false, 21, false]);
  assert.equal((await sessao()('POST', '/api/auth/teste', { nome: 'Fulano', whatsapp: '(31) 99876-1111' })).status, 403);
  assert.equal((await S('PATCH', '/api/admin/config', { teste_dias: 500 })).status, 400);
  assert.equal((await S('PATCH', '/api/admin/config', { teste_gratis: true, teste_dias: 14 })).status, 200);

  // registro: cada mudança com antes e depois; o escritório vê na auditoria dele
  const reg = (await S('GET', `/api/admin/registro?conta=${souza.id}`)).corpo.registro;
  for (const a of ['escritorio.editar', 'usuario.editar', 'usuario.encerrar_sessoes', 'ajustes.editar', 'lead.editar']) assert.ok(reg.some((r) => r.acao === a), a);
  const nomeMudou = reg.find((r) => r.acao === 'escritorio.editar');
  assert.equal(nomeMudou.antes.nome, 'Souza Advocacia');
  assert.equal(nomeMudou.depois.nome, 'Souza & Lima Advocacia');
  const todos = (await S('GET', '/api/admin/registro')).corpo.registro;
  for (const a of ['plano.criar', 'plano.editar', 'config.editar']) assert.ok(todos.some((r) => r.acao === a), a);
  await pglite.query("SELECT set_config('app.conta_id', $1, false)", [String(souza.id)]);
  const aud = (await pglite.query("SELECT acao FROM auditoria WHERE acao LIKE 'admin.%'")).rows.map((r) => r.acao);
  assert.ok(aud.includes('admin.escritorio.editar'));

  // entrar no escritório como o responsável (suporte): abre a sessão normal do Rito
  const e = await S('POST', `/api/admin/escritorios/${souza.id}/entrar`, {});
  assert.equal(e.status, 200, JSON.stringify(e.corpo));
  assert.equal(e.corpo.usuario, 'Ana Paula Souza');
  assert.equal((await S('GET', '/api/eu')).status, 200);
});

test('painel geral: limites e módulos do plano, aviso, cupons, cobranças, avisos, planilhas e apagar escritório', async () => {
  const S = sessao();
  assert.equal((await S('POST', '/api/admin/senha', { whatsapp: '65996227110', senha: 'senha-reserva-do-admin-123' })).status, 200);
  const souza = (await S('GET', '/api/admin/escritorios')).corpo.escritorios.find((e) => /Souza/.test(e.nome));
  const f = (await S('GET', `/api/admin/escritorios/${souza.id}`)).corpo;

  // plano com limite no uso atual e sem WhatsApp; escritório vira pagante com cupom de 10% por 2 meses
  const p = await S('POST', '/api/admin/planos', { nome: 'Básico', preco_mensal: 100, limite_usuarios: 1, limite_processos: f.numeros.processos, modulos_desligados: ['whatsapp'] });
  assert.equal(p.status, 201, JSON.stringify(p.corpo));
  assert.equal((await S('POST', '/api/admin/planos', { nome: 'X', modulos_desligados: ['nao-existe'] })).status, 400);
  const cp = await S('POST', '/api/admin/cupons', { codigo: 'bemvindo10', percentual: 10, meses: 2 });
  assert.equal(cp.status, 201, JSON.stringify(cp.corpo));
  assert.equal((await S('POST', '/api/admin/cupons', { codigo: 'DUPLO', percentual: 10, valor: 5 })).status, 400);
  assert.equal((await S('PATCH', `/api/admin/escritorios/${souza.id}`, { plano_id: p.corpo.id, valor_mensal: null, teste_ate: null, cupom_id: cp.corpo.id, modulos_desligados: ['chat'] })).status, 200);

  // cobranças: gera o mês (100 - 10%), não duplica, paga
  const ref = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 7);
  const g = await S('POST', '/api/admin/cobrancas/gerar', { referencia: ref });
  assert.equal(g.status, 200, JSON.stringify(g.corpo));
  assert.ok(g.corpo.criadas >= 1);
  assert.equal((await S('POST', '/api/admin/cobrancas/gerar', { referencia: ref })).corpo.criadas, 0);
  let cob = (await S('GET', '/api/admin/cobrancas')).corpo.cobrancas.find((b) => b.conta_id === souza.id);
  assert.equal(cob.total, 90);
  // atrasada há 10 dias + suspensão automática em 5 dias: o escritório é suspenso e volta quando paga
  assert.equal((await S('PATCH', `/api/admin/cobrancas/${cob.id}`, { vencimento: new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10) })).status, 200);
  assert.equal((await S('PATCH', '/api/admin/config', { suspender_apos_dias: 5, pix_chave: 'pix@rito.test', aviso: { texto: 'Manutenção domingo às 22h.', publico: 'todos' } })).status, 200);
  const { cobrarAtrasados } = await import('../src/admin-geral.js');
  assert.ok((await cobrarAtrasados()) >= 1);
  assert.equal((await S('GET', `/api/admin/escritorios/${souza.id}`)).corpo.conta.ativo, false);
  const av = (await S('GET', '/api/admin/avisos')).corpo;
  assert.ok(av.avisos.some((a) => a.tipo === 'cobranca_atrasada' && a.conta_id === souza.id));
  assert.equal(av.pix.chave, 'pix@rito.test');
  assert.equal((await S('PATCH', `/api/admin/cobrancas/${cob.id}`, { situacao: 'pago', forma: 'Pix', avisado: true })).status, 200);
  const fr = (await S('GET', `/api/admin/escritorios/${souza.id}`)).corpo;
  assert.equal(fr.conta.ativo, true, 'pagou: volta sozinho');
  assert.equal(fr.cobrancas[0].situacao, 'pago');
  assert.equal((await S('PATCH', '/api/admin/config', { suspender_apos_dias: 0 })).status, 200);
  assert.equal((await S('POST', '/api/admin/avisos/marcar', { conta_id: souza.id, tipo: 'parado' })).status, 200);

  // planilhas
  const x = await S('GET', '/api/admin/exportar/escritorios', undefined, { texto: true });
  assert.equal(x.status, 200);
  assert.match(x.headers.get('content-type'), /text\/csv/);
  assert.match(x.corpo, /Escritório;Situação/);
  assert.match((await S('GET', '/api/admin/exportar/cobrancas', undefined, { texto: true })).corpo, /90/);
  assert.equal((await S('GET', '/api/admin/exportar/leads', undefined, { texto: true })).status, 200);
  const reg = (await S('GET', '/api/admin/registro')).corpo.registro;
  for (const a of ['cupom.criar', 'cobranca.gerar', 'cobranca.editar', 'aviso.whatsapp', 'exportar.escritorios', 'escritorio.suspender', 'escritorio.reativar']) assert.ok(reg.some((r) => r.acao === a), a);
  assert.ok(reg.some((r) => r.admin === 'Automático'));

  // dentro do escritório: limite de usuários e processos, módulos desligados, aviso
  assert.equal((await S('POST', `/api/admin/escritorios/${souza.id}/entrar`, {})).status, 200);
  const eu = (await S('GET', '/api/eu')).corpo;
  assert.deepEqual(eu.plataforma.modulos_desligados.sort(), ['chat', 'whatsapp']);
  assert.equal(eu.plataforma.aviso.texto, 'Manutenção domingo às 22h.');
  const eq = await S('POST', '/api/equipe', { nome: 'Nova Pessoa', email: 'nova@souza.test' });
  assert.equal(eq.status, 403, JSON.stringify(eq.corpo));
  assert.match(eq.corpo.erro, /plano Básico permite até 1/);
  const pr = await S('POST', '/api/processos', { numero_cnj: '1000123-35.2024.8.26.0100' });
  assert.equal(pr.status, 403, JSON.stringify(pr.corpo));
  assert.equal((await S('GET', '/api/chat/mensagens')).status, 403);
  assert.match((await S('GET', '/api/whatsapp/conversas')).corpo.erro, /plano/);

  await cobrancaOnline(S, souza.id);

  // apagar por completo: pede o nome exato; some tudo, fica só o registro
  assert.equal((await S('DELETE', `/api/admin/escritorios/${souza.id}`, { confirmar: 'outro nome' })).status, 400);
  const ap = await S('DELETE', `/api/admin/escritorios/${souza.id}`, { confirmar: fr.conta.nome });
  assert.equal(ap.status, 200, JSON.stringify(ap.corpo));
  assert.equal((await S('GET', `/api/admin/escritorios/${souza.id}`)).status, 404);
  assert.equal((await S('GET', '/api/eu')).status, 401, 'a sessão do escritório apagado morre');
  assert.equal((await pglite.query('SELECT count(*)::int AS n FROM usuarios WHERE conta_id = $1', [souza.id])).rows[0].n, 0);
  assert.equal((await pglite.query("SELECT count(*)::int AS n FROM admin_leads WHERE nome LIKE 'Ana Paula%'")).rows[0].n, 0);
  assert.ok((await S('GET', '/api/admin/registro')).corpo.registro.some((r) => r.acao === 'escritorio.apagar'));
  await S('PATCH', '/api/admin/config', { aviso: null });
});

// cobrança online (Stripe e Asaas): desligada por padrão, link de pagamento e baixa pelo webhook.
// Roda dentro do teste anterior (mesma sessão de admin: o login tem limite de tentativas).
async function cobrancaOnline(S, contaId) {
  const crypto = await import('node:crypto');
  const esc = { id: contaId };
  assert.equal((await S('PATCH', `/api/admin/escritorios/${esc.id}`, { teste_ate: null, valor_mensal: 50, documento: '123' })).status, 400, 'CPF/CNPJ inválido');
  const nova = await S('POST', '/api/admin/cobrancas', { conta_id: esc.id, referencia: '2030-01', valor: 50, vencimento: '2030-01-10' });
  assert.equal(nova.status, 201, JSON.stringify(nova.corpo));
  const id = nova.corpo.id;

  // desligada: sem link e o webhook nem existe
  let r = await S('GET', '/api/admin/cobrancas');
  assert.equal(r.corpo.pagamento.provedor, null);
  assert.equal((await S('POST', `/api/admin/cobrancas/${id}/link`, {})).status, 409);
  assert.equal((await fetch(`${base}/api/publico/pagamento/stripe`, { method: 'POST', body: '{}' })).status, 404);

  // Stripe falso
  const pedidos = [];
  const fake = http.createServer((req, res) => {
    let c = ''; req.on('data', (p) => { c += p; });
    req.on('end', () => {
      pedidos.push({ url: req.url, auth: req.headers.authorization, corpo: new URLSearchParams(c) });
      res.writeHead(200, { 'content-type': 'application/json' });
      if (req.url === '/v1/prices') return res.end(JSON.stringify({ id: 'price_1' }));
      if (req.url === '/v1/payment_links') return res.end(JSON.stringify({ id: `plink_${pedidos.length}`, url: `https://buy.stripe.test/${pedidos.length}` }));
      if (req.url === '/v1/customers') return res.end(JSON.stringify({ id: 'cus_asaas_1' }));
      if (req.url === '/v1/payments') return res.end(JSON.stringify({ id: 'pay_1', invoiceUrl: 'https://asaas.test/i/pay_1' }));
      res.end('{}');
    });
  });
  await new Promise((ok) => fake.listen(0, '127.0.0.1', ok));
  const urlFake = `http://127.0.0.1:${fake.address().port}/v1`;
  Object.assign(process.env, { PAGAMENTO_PROVEDOR: 'stripe', STRIPE_URL: urlFake, STRIPE_SECRET_KEY: 'sk_test_falsa', STRIPE_WEBHOOK_SECRET: 'whsec_teste' });
  try {
    r = await S('GET', '/api/admin/cobrancas');
    assert.deepEqual([r.corpo.pagamento.ativo, r.corpo.pagamento.ambiente], [true, 'teste']);
    assert.equal(r.corpo.pagamento.webhook_url, 'https://rito.exemplo.test/api/publico/pagamento/stripe');
    assert.ok(!JSON.stringify(r.corpo).includes('sk_test_falsa'), 'a chave nunca vai para o painel');
    const l = await S('POST', `/api/admin/cobrancas/${id}/link`, {});
    assert.equal(l.status, 200, JSON.stringify(l.corpo));
    assert.match(l.corpo.link, /^https:\/\/buy\.stripe\.test\//);
    assert.equal(pedidos[0].corpo.get('unit_amount'), '5000');
    assert.equal(pedidos[0].corpo.get('currency'), 'brl');
    assert.equal(pedidos[1].corpo.get('metadata[cobranca_id]'), String(id));
    assert.equal(pedidos[0].auth, 'Bearer sk_test_falsa');
    const plink = (await pglite.query('SELECT externo_id FROM admin_cobrancas WHERE id = $1', [id])).rows[0].externo_id;

    // mudar o valor cancela o link antigo no Stripe
    assert.equal((await S('PATCH', `/api/admin/cobrancas/${id}`, { valor: 60 })).status, 200);
    assert.ok(pedidos.some((p) => p.url === `/v1/payment_links/${plink}` && p.corpo.get('active') === 'false'));
    assert.equal((await S('GET', '/api/admin/cobrancas')).corpo.cobrancas.find((b) => b.id === id).link_pagamento, null);
    const l2 = await S('POST', `/api/admin/cobrancas/${id}/link`, {});
    assert.equal(l2.status, 200);
    const plink2 = (await pglite.query('SELECT externo_id FROM admin_cobrancas WHERE id = $1', [id])).rows[0].externo_id;

    // webhook: assinatura errada não baixa; certa baixa e registra como automático
    const ev = JSON.stringify({ type: 'checkout.session.completed', data: { object: { payment_status: 'paid', payment_link: plink2, metadata: { cobranca_id: String(id) } } } });
    const assinar = (corpo, seg = 'whsec_teste') => { const t = Math.floor(Date.now() / 1000); return `t=${t},v1=${crypto.createHmac('sha256', seg).update(`${t}.${corpo}`).digest('hex')}`; };
    const enviar = (sig) => fetch(`${base}/api/publico/pagamento/stripe`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': sig }, body: ev }).then((x) => x.status);
    assert.equal(await enviar(assinar(ev, 'whsec_outro')), 401);
    assert.equal(await enviar('t=1,v1=abc'), 401);
    assert.equal((await pglite.query('SELECT situacao FROM admin_cobrancas WHERE id = $1', [id])).rows[0].situacao, 'pendente');
    assert.equal(await enviar(assinar(ev)), 200);
    const paga = (await pglite.query("SELECT situacao, forma FROM admin_cobrancas WHERE id = $1", [id])).rows[0];
    assert.deepEqual([paga.situacao, paga.forma], ['pago', 'stripe']);
    assert.ok((await S('GET', '/api/admin/registro')).corpo.registro.some((x) => x.acao === 'cobranca.paga_online' && x.admin === 'Automático'));

    // Asaas: pede CPF/CNPJ; com ele cria cliente + cobrança; o webhook confere o token
    Object.assign(process.env, { PAGAMENTO_PROVEDOR: 'asaas', ASAAS_URL: urlFake, ASAAS_API_KEY: 'chave-asaas-falsa', ASAAS_WEBHOOK_TOKEN: 'token-asaas-de-teste-0123456789' });
    const n2 = (await S('POST', '/api/admin/cobrancas', { conta_id: esc.id, referencia: '2030-02', valor: 50, vencimento: '2030-02-10' })).corpo.id;
    const semDoc = await S('POST', `/api/admin/cobrancas/${n2}/link`, {});
    assert.equal(semDoc.status, 502);
    assert.match(semDoc.corpo.erro, /CPF ou CNPJ/);
    assert.equal((await S('PATCH', `/api/admin/escritorios/${esc.id}`, { documento: '12.345.678/0001-90' })).status, 200);
    const la = await S('POST', `/api/admin/cobrancas/${n2}/link`, {});
    assert.equal(la.status, 200, JSON.stringify(la.corpo));
    assert.equal(la.corpo.link, 'https://asaas.test/i/pay_1');
    const evA = (tok) => fetch(`${base}/api/publico/pagamento/asaas`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': tok },
      body: JSON.stringify({ event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1', externalReference: `rito-cob-${n2}`, billingType: 'PIX', paymentDate: '2030-02-08' } }) }).then((x) => x.status);
    assert.equal(await evA('errado'), 401);
    assert.equal(await evA('token-asaas-de-teste-0123456789'), 200);
    const pa = (await pglite.query("SELECT situacao, forma, to_char(pago_em, 'YYYY-MM-DD') AS d FROM admin_cobrancas WHERE id = $1", [n2])).rows[0];
    assert.deepEqual([pa.situacao, pa.forma, pa.d], ['pago', 'pix', '2030-02-08']);
  } finally {
    for (const k of ['PAGAMENTO_PROVEDOR', 'STRIPE_URL', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'ASAAS_URL', 'ASAAS_API_KEY', 'ASAAS_WEBHOOK_TOKEN']) delete process.env[k];
    await new Promise((ok) => fake.close(ok));
  }
}

test('painel geral: tirar o número de ADMIN_WHATSAPP derruba a sessão', async () => {
  const S = sessao();
  await entrarAdmin(S);
  const antes = process.env.ADMIN_WHATSAPP;
  process.env.ADMIN_WHATSAPP = '5511900000000';
  assert.equal((await S('GET', '/api/admin/resumo')).status, 401);
  process.env.ADMIN_WHATSAPP = antes;
});
