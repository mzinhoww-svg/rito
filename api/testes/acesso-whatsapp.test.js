// Teste grátis e login pelo WhatsApp (src/acesso-whatsapp.js), com o wa-gateway simulado:
//   - o teste cria um escritório isolado (com dados de exemplo) só depois que o WhatsApp confirma quem escreveu
//   - o link que vai no WhatsApp entra; o pedido da landing entra uma vez só
//   - login: código de 6 dígitos só vale para o dono do número digitado
//   - webhook sem o token certo não existe; teste vencido não entra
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
  let cookie = null;
  const f = async (metodo, caminho, corpo) => {
    const res = await fetch(`${base}${caminho}`, {
      method: metodo,
      headers: { ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
    });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: res.status, corpo: await res.json().catch(() => null) };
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

test('números: DDI, 9º dígito e lixo', async () => {
  const { normalizarWhatsapp } = await import('../src/acesso-whatsapp.js');
  assert.equal(normalizarWhatsapp('(11) 98765-4321'), '5511987654321');
  assert.equal(normalizarWhatsapp('+55 11 8765-4321'), '5511987654321'); // celular antigo sem o 9
  assert.equal(normalizarWhatsapp('551133334444'), '551133334444'); // fixo: fica
  assert.equal(normalizarWhatsapp('015 65 98765-4321'), '5565987654321'); // 0 + operadora + DDD
  assert.equal(normalizarWhatsapp('015 65 8765-4321'), '5565987654321'); // idem, sem o 9
  assert.equal(normalizarWhatsapp('065 98765-4321'), '5565987654321'); // 0 + DDD
  assert.equal(normalizarWhatsapp('065 3333-4444'), '556533334444');
  assert.equal(normalizarWhatsapp('0055 65 98765-4321'), '5565987654321');
  assert.equal(normalizarWhatsapp('0 98765-4321'), null); // sem DDD
  assert.equal(normalizarWhatsapp('123'), null);
});

test('estado avisa que o WhatsApp e o teste estão ligados', async () => {
  const r = await sessao()('GET', '/api/auth/estado');
  assert.equal(r.corpo.whatsapp, true);
  assert.equal(r.corpo.teste, true);
});

let linkDoTeste;
test('teste grátis: escritório só nasce quando o WhatsApp confirma, e entra uma vez', async () => {
  const S = sessao();
  const r = await S('POST', '/api/auth/teste', { nome: 'Ana Paula Souza', whatsapp: '(11) 98765-4321', escritorio: 'Souza Advocacia' });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.match(r.corpo.wa_link, /^https:\/\/wa\.me\//);
  const g = pedidosGateway.at(-1);
  assert.equal(g.subjectId, `login.teste.${r.corpo.pedido}`); // "login." = resposta rápida no gateway
  assert.match(g.replyText, /Olá, Ana!/);
  linkDoTeste = g.replyText.match(/\?acesso=([A-Za-z0-9_-]+)/)[1];

  assert.deepEqual((await S('GET', `/api/auth/teste/${r.corpo.pedido}`)).corpo, { confirmado: false, expirado: false });
  assert.equal((await S('POST', `/api/auth/teste/${r.corpo.pedido}`, {})).status, 409);
  assert.equal(await webhook(confirmado(g.subjectId, '5511987654321'), 'token-errado-token-errado-token-errad'), 404);
  assert.equal((await S('POST', '/api/auth/acesso', { acesso: linkDoTeste })).status, 401); // link só vale depois

  assert.equal(await webhook(confirmado(g.subjectId, '551187654321')), 200); // o WhatsApp manda sem o 9
  assert.equal((await S('GET', `/api/auth/teste/${r.corpo.pedido}`)).corpo.confirmado, true);
  const e = await S('POST', `/api/auth/teste/${r.corpo.pedido}`, {});
  assert.equal(e.status, 200);
  assert.equal(e.corpo.conta.nome, 'Souza Advocacia');
  assert.equal(e.corpo.usuario.papel, 'dono');
  const clientes = await S('GET', '/api/clientes');
  assert.equal(clientes.status, 200);
  assert.ok((clientes.corpo.clientes || clientes.corpo.itens || clientes.corpo).length >= 5, 'vem com dados de exemplo');
  assert.equal((await sessao()('POST', `/api/auth/teste/${r.corpo.pedido}`, {})).status, 409); // pedido não serve 2x
});

test('teste grátis guarda de qual página de vendas veio (A/B), e ignora origem estranha', async () => {
  const b = await sessao()('POST', '/api/auth/teste', { nome: 'Bruno Lima', whatsapp: '(21) 99876-5432', origem: 'b' });
  assert.equal(b.status, 201, JSON.stringify(b.corpo));
  const x = await sessao()('POST', '/api/auth/teste', { nome: 'Carla Dias', whatsapp: '(31) 99876-5432', origem: "b'; DROP" });
  assert.equal(x.status, 201, JSON.stringify(x.corpo));
  const linhas = (await pglite.query('SELECT id, origem FROM acessos_whatsapp WHERE id = ANY($1)', [[b.corpo.pedido, x.corpo.pedido]])).rows;
  assert.equal(linhas.find((l) => l.id === b.corpo.pedido).origem, 'b');
  assert.equal(linhas.find((l) => l.id === x.corpo.pedido).origem, null);
});

test('o link do WhatsApp entra (em outro aparelho também)', async () => {
  const A = sessao();
  const r = await A('POST', '/api/auth/acesso', { acesso: linkDoTeste });
  assert.equal(r.status, 200);
  assert.equal((await A('GET', '/api/eu')).corpo.conta.nome, 'Souza Advocacia');
  assert.equal((await sessao()('POST', '/api/auth/acesso', { acesso: 'x'.repeat(43) })).status, 401);
});

test('login por número + código: só o dono do número entra', async () => {
  const S = sessao();
  const c1 = await S('POST', '/api/auth/whatsapp/codigo', { whatsapp: '11 98765-4321' });
  assert.equal(c1.status, 201);
  const g1 = pedidosGateway.at(-1);
  assert.equal(g1.subjectId, `login.entrar.${c1.corpo.pedido}`);
  const otp1 = g1.replyText.match(/(\d{3}) (\d{3})/).slice(1).join('');
  assert.equal((await S('POST', '/api/auth/whatsapp/entrar', { pedido: c1.corpo.pedido, codigo: otp1 })).status, 409); // falta enviar
  await webhook(confirmado(g1.subjectId, '5521999990000')); // alguém mandou o código do PRÓPRIO WhatsApp
  assert.equal((await S('POST', '/api/auth/whatsapp/entrar', { pedido: c1.corpo.pedido, codigo: otp1 })).status, 401);

  const c2 = await S('POST', '/api/auth/whatsapp/codigo', { whatsapp: '5511987654321' });
  const g2 = pedidosGateway.at(-1);
  const otp2 = g2.replyText.match(/(\d{3}) (\d{3})/).slice(1).join('');
  await webhook(confirmado(g2.subjectId, '5511987654321'));
  assert.equal((await S('POST', '/api/auth/whatsapp/entrar', { pedido: c2.corpo.pedido, codigo: otp2 === '000000' ? '111111' : '000000' })).status, 401);
  const ok = await S('POST', '/api/auth/whatsapp/entrar', { pedido: c2.corpo.pedido, codigo: otp2 });
  assert.equal(ok.status, 200);
  assert.equal(ok.corpo.conta.nome, 'Souza Advocacia');
  assert.equal((await S('POST', '/api/auth/whatsapp/entrar', { pedido: c2.corpo.pedido, codigo: otp2 })).status, 401); // uma vez só
});

test('número sem conta recebe o convite para o teste', async () => {
  const S = sessao();
  const r = await S('POST', '/api/auth/whatsapp/codigo', { whatsapp: '31 99999-0000' });
  assert.equal(r.status, 201);
  const g = pedidosGateway.at(-1);
  assert.match(g.replyText, /Não achamos conta no Rito com o número \(31\) 99999-0000/);
  assert.match(g.replyText, /\/conheca\/#teste/);

  // a tela só fica sabendo depois que o dono do número escreveu
  const ver = async (id) => (await S('GET', `/api/auth/whatsapp/pedido/${id}`));
  assert.deepEqual((await ver(r.corpo.pedido)).corpo, { situacao: 'aguardando' });
  await webhook(confirmado(g.subjectId, '5531999990000'));
  assert.deepEqual((await ver(r.corpo.pedido)).corpo, { situacao: 'sem_conta' });

  // quem escreveu de outro número não descobre se o número digitado tem conta
  const o = await S('POST', '/api/auth/whatsapp/codigo', { whatsapp: '31 99999-0000' });
  await webhook(confirmado(pedidosGateway.at(-1).subjectId, '5521999990000'));
  assert.deepEqual((await ver(o.corpo.pedido)).corpo, { situacao: 'outro_numero' });

  const c = await S('POST', '/api/auth/whatsapp/codigo', { whatsapp: '11 98765-4321' });
  await webhook(confirmado(pedidosGateway.at(-1).subjectId, '5511987654321'));
  assert.deepEqual((await ver(c.corpo.pedido)).corpo, { situacao: 'codigo_enviado' });

  await pglite.query("UPDATE acessos_whatsapp SET expira_em = now() - interval '1 minute' WHERE id = $1", [c.corpo.pedido]);
  assert.deepEqual((await ver(c.corpo.pedido)).corpo, { situacao: 'expirado' });
  assert.equal((await ver('x'.repeat(24))).status, 404);
});

test('teste vencido não entra', async () => {
  const A = sessao();
  await A('POST', '/api/auth/acesso', { acesso: linkDoTeste });
  const { banco } = await import('../src/db.js');
  await pglite.exec("UPDATE contas SET teste_ate = now() - interval '1 day' WHERE nome = 'Souza Advocacia'");
  void banco;
  assert.equal((await A('GET', '/api/eu')).status, 401);
  assert.equal((await sessao()('POST', '/api/auth/acesso', { acesso: linkDoTeste })).status, 403);
});
