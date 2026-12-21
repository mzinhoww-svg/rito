// Página de vendas B: a pilha de segunda para limpar, a turma de pelúcia desfilando, as portas do Cadeado e o mesmo
// teste grátis pelo WhatsApp da página A (POST /api/auth/teste com origem 'b').
// A pilha segue a ideia das "cartas" do modo vitrine do estilo Mongarde (github.com/xCONEx/estilo-mongarde, MIT).
document.documentElement.classList.add('js');
const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (id) => document.getElementById(id);
const el = (tag, classe, texto) => { const e = document.createElement(tag); if (classe) e.className = classe; if (texto != null) e.textContent = texto; return e; };
const repetir = (e, classe) => { if (calmo || !e) return; e.classList.remove(classe); void e.offsetWidth; e.classList.add(classe); };

const nav = $('nav');
const aoRolar = () => nav.classList.toggle('rolou', window.scrollY > $('topo').offsetHeight - 90);
window.addEventListener('scroll', aoRolar, { passive: true });
aoRolar();

const FICHAS = {
  prazo: {
    titulo: 'Prazo cuida da sua pauta.',
    texto: 'A tela de entrada é o Radar: o que vence hoje, as audiências, as intimações para ler e os andamentos novos. Os prazos são contados com o calendário forense de cada tribunal, e o que venceu sobe para o topo em vermelho.',
    lista: ['Intimações do DJEN pela OAB de cada advogado', 'Andamentos pelo DataJud, do CNJ, sem caçar no site do tribunal'],
    foto: 'radar', alt: 'Radar do Rito: prazos de hoje, audiências, intimações e andamentos novos',
  },
  pasta: {
    titulo: 'Pasta guarda cada processo.',
    texto: 'A ficha do processo junta andamentos, prazos e documentos. O editor de peças usa os modelos do escritório e confere as citações de lei. E a petição sai pelo PJe sem sair do Rito.',
    lista: ['Peças a partir dos modelos do escritório', 'Petição pelo PJe direto da ficha'],
    foto: 'processos', alt: 'Lista de processos do Rito com tribunal, cliente e último andamento',
  },
  zap: {
    titulo: 'Zap atende o WhatsApp do escritório.',
    texto: 'Um número para a equipe inteira, com setores como Família, Trabalhista e Recepção, cada um com fila e responsável. Notas internas que o cliente não vê e respostas rápidas para o que se repete.',
    lista: ['Vários números e setores com fila própria', 'Um assistente recebe quem ainda não é cliente e passa para a pessoa certa'],
    foto: 'whatsapp', alt: 'Caixa de WhatsApp do Rito com setores, fila de conversas e a conversa aberta',
  },
  balanca: {
    titulo: 'Balança fecha as contas.',
    texto: 'Contratos de honorários, parcelas, horas, despesas e faturas no mesmo lugar. Você vê quem pagou, quem atrasou e quanto o escritório tem a receber no mês.',
    lista: ['Parcelas e atrasos à vista', 'Horas e despesas lançadas por processo'],
    foto: 'financeiro', alt: 'Financeiro do Rito com contratos de honorários, recebimentos e faturas',
  },
  martelo: {
    titulo: 'Martelo é quem junta a turma.',
    texto: 'Clientes, agenda e equipe ficam com ele. A ficha do cliente tem CPF ou CNPJ conferidos, casos, documentos pendentes e conversas. A agenda da semana mostra audiências e perícias, e lembra o cliente pelo WhatsApp.',
    lista: ['Agenda da equipe com lembrete ao cliente', 'Convites para advogados, estagiários e secretaria, cada um com o seu cargo'],
    foto: 'agenda', alt: 'Agenda semanal do Rito com audiências e compromissos da equipe',
  },
  vitrine: {
    titulo: 'Vitrine é o site do escritório.',
    texto: 'Cada escritório ganha a própria página, dentro das regras de publicidade da OAB (Provimento 205/2021). Textos, fotos, áreas de atuação e endereço você muda no painel, sem chamar ninguém.',
    lista: ['Quem preenche o formulário vira contato no Rito, com o consentimento da LGPD guardado', 'O botão de WhatsApp cai direto na fila da equipe'],
    foto: 'site', alt: 'Site de escritório feito com o Rito, com áreas de atuação em cartões',
  },
};

// ---------- a pilha de segunda ----------
const CARTAS = [
  { quem: 'prazo', de: 'Diário de Justiça', sobre: 'Intimação nova, TJSP', destaque: 'Contestar em 15 dias úteis.', texto: 'Cliente: Oficina Boa Rota.', sim: 'Contei os dias. Já está na pauta.', nao: 'Fica em “não lidas”, bem à vista.' },
  { quem: 'zap', de: 'WhatsApp', sobre: 'Contato novo, 8h12', destaque: '“Fui demitido ontem. E agora?”', texto: 'Ainda não é cliente.', sim: 'Passei para a fila da Trabalhista.', nao: 'Fica na fila da Recepção.' },
  { quem: 'balanca', de: 'Honorários', sobre: 'Livraria Aurora', destaque: 'Parcela atrasada há 12 dias.', texto: 'R$ 2.800,00', sim: 'Virou tarefa de hoje.', nao: 'Continua na lista de atrasados.' },
  { quem: 'martelo', de: 'Agenda', sobre: 'Audiência amanhã, 14h', destaque: 'Falta avisar a Helena.', texto: 'O lembrete vai pelo WhatsApp.', sim: 'Lembrete enviado para a Helena.', nao: 'Tudo bem. A audiência segue na agenda.' },
  { quem: 'vitrine', de: 'Site do escritório', sobre: 'Formulário, ontem à noite', destaque: '“Vocês cuidam de inventário?”', texto: 'Ela deixou nome e telefone.', sim: 'Virou contato, com o consentimento guardado.', nao: 'Fica nos contatos novos.' },
];
{
  const caixa = $('pilha'), mascote = $('mascote');
  const conta = el('span', 'caixa-conta'), pilha = el('div', 'pilha'), nao = el('button', 'botao botao-fosco', 'Depois'), sim = el('button', 'botao botao-cheio', 'Resolver'), fala = el('p', 'caixa-fala');
  const topo = el('div', 'caixa-topo'), pe = el('div', 'caixa-pe');
  topo.append(el('b', '', 'A pilha de segunda'), conta);
  fala.setAttribute('role', 'status'); nao.type = 'button'; sim.type = 'button';
  pe.append(nao, sim, fala); caixa.append(topo, pilha, pe);
  let n = 0, feitas = 0, gesto = null;
  CARTAS.forEach((c) => { new Image().src = `bonecos/${c.quem}.webp`; });

  // quem cuida daquele assunto senta na borda da caixa
  const senta = (quem) => { mascote.className = `mascote b-${quem}`; mascote.querySelector('img').src = `bonecos/${quem}.webp`; repetir(mascote, 'chega'); };
  const atual = () => pilha.querySelector('.carta:not(.foi)');
  const arrumar = () => {
    pilha.querySelectorAll('.carta:not(.foi)').forEach((c, i) => { c.style.setProperty('--n', Math.min(i, 3)); c.setAttribute('aria-hidden', String(i > 0)); });
    const r = CARTAS.length - n;
    conta.textContent = r ? `${r} para decidir` : 'nada pendente';
  };
  function comecar() {
    n = 0; feitas = 0; nao.hidden = false; sim.textContent = 'Resolver'; fala.textContent = 'Arraste o papel ou use os botões.';
    pilha.replaceChildren(...CARTAS.map((c, i) => {
      const a = el('article', `carta c-${c.quem}`);
      a.style.zIndex = CARTAS.length - i;
      a.append(el('b', '', c.de), el('small', '', c.sobre), el('strong', '', c.destaque), el('p', '', c.texto), el('i', 'sela sim', 'Resolvido'), el('i', 'sela nao', 'Depois'));
      return a;
    }));
    arrumar(); senta(CARTAS[0].quem);
  }
  function decidir(ok) {
    const a = atual(), c = CARTAS[n];
    if (!a) return;
    a.classList.add('foi');
    a.style.transform = `translateX(${ok ? 130 : -130}%) rotate(${ok ? 14 : -14}deg)`;
    setTimeout(() => a.remove(), 400);
    n++; if (ok) feitas++;
    fala.textContent = ok ? c.sim : c.nao;
    arrumar();
    if (n < CARTAS.length) { senta(CARTAS[n].quem); return; }
    const f = el('div', 'pilha-fim'), link = el('a', 'botao botao-cheio', 'Fazer isso no meu escritório');
    link.href = '#teste'; link.addEventListener('click', focarTeste);
    f.append(el('h2', '', 'Mesa limpa.'), el('p', '', `${feitas === 1 ? '1 resolvida' : `${feitas} resolvidas`} de ${CARTAS.length}. No Rito, a pilha é a do seu escritório.`), link);
    pilha.append(f); nao.hidden = true; sim.textContent = 'Jogar de novo'; senta('martelo');
    setTimeout(() => repetir(mascote, 'oba'), 350);
  }
  nao.addEventListener('click', () => decidir(false));
  sim.addEventListener('click', () => (n === CARTAS.length ? comecar() : decidir(true)));
  const marcar = (a, dx) => { a.querySelector('.sim').style.opacity = Math.min(1, Math.max(0, dx / 90)); a.querySelector('.nao').style.opacity = Math.min(1, Math.max(0, -dx / 90)); };
  pilha.addEventListener('pointerdown', (e) => { const a = atual(); if (a && !e.button && a.contains(e.target)) { gesto = { a, x: e.clientX, dx: 0 }; pilha.setPointerCapture(e.pointerId); } });
  pilha.addEventListener('pointermove', (e) => { if (!gesto) return; gesto.dx = e.clientX - gesto.x; gesto.a.classList.add('solta'); gesto.a.style.transform = `translateX(${gesto.dx}px) rotate(${gesto.dx / 22}deg)`; marcar(gesto.a, gesto.dx); });
  const largar = (e) => {
    if (!gesto) return;
    const { a, dx } = gesto; gesto = null; a.classList.remove('solta');
    if (e.type === 'pointerup' && Math.abs(dx) > 90) { decidir(dx > 0); return; }
    a.style.transform = ''; marcar(a, 0);
  };
  pilha.addEventListener('pointerup', largar); pilha.addEventListener('pointercancel', largar);
  comecar();
}

// ---------- o desfile ----------
const calcada = $('calcada'), balao = $('balao'), ficha = $('ficha');
const bonecos = [...calcada.querySelectorAll('.boneco')];
const FALAS = {
  prazo: ['Vence amanhã. Já avisei a equipe.', 'Contei pelo calendário do TJSP.'], pasta: ['Saiu andamento novo no TJSP.', 'Achei o contrato. Estava na ficha.'],
  balanca: ['Três parcelas entram esta semana.', 'Honorário do Souza caiu hoje.'], martelo: ['Audiência às 14h. Lembrete enviado.', 'Pauta de amanhã pronta.'],
  zap: ['Cliente novo na fila da Família.', 'Mandei o andamento para a cliente.'], vitrine: ['Chegou contato pelo site.', 'Troquei a foto da fachada.'],
};
let largura = 0, passo = 0, volta = 0, desloca = 0, alvoDesloca = null, parado = calmo, descansaAte = 0, naTela = false, escolhido = null, fimBalao = 0, falando = null;

function medir() {
  largura = calcada.clientWidth;
  const w = bonecos[3].offsetWidth;
  passo = Math.max(w * 1.28, (largura + w * 1.3) / bonecos.length);
  volta = passo * bonecos.length;
  posicionar();
}
const xDe = (i) => { const w = bonecos[i].offsetWidth; return ((((i * passo + desloca) % volta) + volta) % volta) - passo / 2 - w / 2; };
function posicionar() {
  bonecos.forEach((b, i) => { b.style.transform = `translateX(${xDe(i).toFixed(1)}px)`; });
  if (falando) {
    const i = bonecos.indexOf(falando), meia = balao.offsetWidth / 2 + 10, c = xDe(i) + falando.offsetWidth / 2;
    balao.style.left = `${Math.min(Math.max(c, meia), largura - meia)}px`;
  }
}
function falar(b, texto) {
  falando = b; balao.textContent = texto;
  const corpo = b.querySelector('.boneco-corpo');
  balao.style.bottom = `${calcada.clientHeight - (b.offsetTop + corpo.offsetTop) + 14}px`;
  balao.classList.add('mostra'); posicionar();
  clearTimeout(fimBalao);
  fimBalao = setTimeout(() => { balao.classList.remove('mostra'); }, 3000);
}
const andar = (sim) => calcada.classList.toggle('andando', sim);

let antes = 0;
function quadro(t) {
  const dt = Math.min(50, t - antes); antes = t;
  if (naTela && !document.hidden) {
    let anda = false;
    if (alvoDesloca != null) {
      const falta = alvoDesloca - desloca;
      if (Math.abs(falta) < 1) { desloca = alvoDesloca; alvoDesloca = null; } else { desloca += falta * Math.min(1, dt / 160); anda = Math.abs(falta) > 12; }
      posicionar();
    } else if (!parado && !arrasto && t > descansaAte) { desloca += dt * 0.055; anda = true; posicionar(); }
    andar(anda);
  }
  requestAnimationFrame(quadro);
}

function escolher(nome, { centro = true } = {}) {
  const f = FICHAS[nome], i = bonecos.findIndex((b) => b.dataset.boneco === nome), b = bonecos[i];
  bonecos.forEach((x) => { x.setAttribute('aria-selected', String(x === b)); x.tabIndex = x === b ? 0 : -1; });
  ficha.setAttribute('aria-labelledby', b.id);
  if (centro) {
    // leva o escolhido ao meio pelo caminho mais curto e deixa a turma parada um pouco
    const d = largura / 2 - (xDe(i) + b.offsetWidth / 2);
    alvoDesloca = desloca + d;
    if (calmo) { desloca = alvoDesloca; alvoDesloca = null; posicionar(); }
    descansaAte = performance.now() + 9000;
    repetir(b, 'pula');
    const falas = FALAS[nome];
    falar(b, falas[Math.floor(Math.random() * falas.length)]);
  }
  if (escolhido === nome) return;
  escolhido = nome;
  ficha.dataset.boneco = nome;
  $('ficha-titulo').textContent = f.titulo; $('ficha-texto').textContent = f.texto;
  $('ficha-lista').replaceChildren(...f.lista.map((t) => el('li', '', t)));
  const nova = new Image();
  nova.onload = () => { if (escolhido === nome) { $('ficha-foto').src = nova.src; $('ficha-foto').alt = f.alt; } };
  nova.src = `/conheca/fotos/${f.foto}.webp`;
  if (centro) repetir(ficha, 'troca');
}

let arrasto = null, arrastou = false;
calcada.addEventListener('pointerdown', (e) => { if (e.button) return; arrasto = { x: e.clientX, d: desloca, id: e.pointerId }; arrastou = false; alvoDesloca = null; });
window.addEventListener('pointermove', (e) => {
  if (!arrasto || e.pointerId !== arrasto.id) return;
  const dx = e.clientX - arrasto.x;
  if (Math.abs(dx) > 6) arrastou = true;
  if (arrastou) { desloca = arrasto.d + dx; posicionar(); }
});
const soltar = () => { if (arrasto) { arrasto = null; if (arrastou) descansaAte = performance.now() + 2500; } };
window.addEventListener('pointerup', soltar); window.addEventListener('pointercancel', soltar);
bonecos.forEach((b) => {
  b.addEventListener('click', (e) => { if (arrastou && e.detail) return; escolher(b.dataset.boneco); });
  b.addEventListener('dragstart', (e) => e.preventDefault());
  b.addEventListener('focus', () => { descansaAte = performance.now() + 9000; });
});
calcada.addEventListener('keydown', (e) => {
  const i = bonecos.indexOf(document.activeElement);
  const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: bonecos.length - 1 }[e.key];
  if (i < 0 || j == null) return;
  e.preventDefault();
  const b = bonecos[(j + bonecos.length) % bonecos.length];
  b.focus({ preventScroll: true }); escolher(b.dataset.boneco);
});
const botaoParar = $('parar');
botaoParar.hidden = calmo;
botaoParar.addEventListener('click', () => {
  parado = !parado; descansaAte = 0;
  botaoParar.textContent = parado ? 'Pôr a turma para andar' : 'Parar a turma';
});
new ResizeObserver(medir).observe(calcada);
new IntersectionObserver(([i]) => { naTela = i.isIntersecting; }).observe(calcada);
medir();
escolher('prazo', { centro: false });
requestAnimationFrame(quadro);
// de vez em quando alguém que está à vista conta o que está fazendo
let vez = 0;
setInterval(() => {
  if (!naTela || document.hidden || parado || arrasto || performance.now() < descansaAte) return;
  const aVista = bonecos.filter((b, i) => { const x = xDe(i); return x > largura * 0.08 && x + b.offsetWidth < largura * 0.8; });
  const b = aVista[vez++ % (aVista.length || 1)];
  if (b) { const falas = FALAS[b.dataset.boneco]; falar(b, falas[vez % falas.length]); }
}, 4600);

// ---------- olhos: seguem o cursor (ou o campo que está sendo preenchido) e piscam ----------
const donos = [...document.querySelectorAll('.boneco, .mascote, .deco, .fim-b')];
let alvo = { x: innerWidth * 0.4, y: innerHeight * 0.6 }, pedidoOlhar = 0;
function olhar() {
  pedidoOlhar = 0;
  for (const dono of donos) for (const o of dono.querySelectorAll('.olho')) {
    const r = o.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) continue;
    const dx = alvo.x - (r.left + r.width / 2), dy = alvo.y - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1, max = r.width * 0.2 * Math.min(1, d / 220);
    o.firstChild.style.setProperty('--px', `${(dx / d) * max}px`);
    o.firstChild.style.setProperty('--py', `${(dy / d) * max * 1.2}px`);
  }
}
const pedirOlhar = () => { if (!pedidoOlhar) pedidoOlhar = requestAnimationFrame(olhar); };
window.addEventListener('pointermove', (e) => { alvo = { x: e.clientX, y: e.clientY }; pedirOlhar(); }, { passive: true });
window.addEventListener('scroll', pedirOlhar, { passive: true });
document.addEventListener('focusin', (e) => {
  if (!e.target.closest('.cartao-teste')) return;
  const r = e.target.getBoundingClientRect();
  alvo = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; pedirOlhar();
});
pedirOlhar();
if (!calmo) donos.forEach((b) => {
  const piscar = () => { b.classList.add('piscando'); setTimeout(() => b.classList.remove('piscando'), 130); setTimeout(piscar, 2200 + Math.random() * 4200); };
  setTimeout(piscar, 1500 + Math.random() * 3000);
});

// ---------- as portas do Cadeado ----------
const PORTAS = [['Clientes', ['adv', 'sec']], ['Agenda', ['adv', 'sec']], ['Processo liberado', ['adv', 'est']], ['Processo em segredo', ['adv']], ['Honorários', ['adv']], ['Registro de acessos', ['adv']]];
const DITOS = { adv: 'É a responsável pelo escritório. Pode entrar em tudo.', sec: 'Clientes e agenda, sim. O resto fica fechado.', est: 'Só o processo que liberaram para ele.', fora: 'Nem a maçaneta. Cada escritório é separado no próprio banco de dados.' };
const crachas = [...document.querySelectorAll('.crachas button')], cadeado = document.querySelector('.deco-cadeado');
$('portas').append(...PORTAS.map(([nome]) => { const li = el('li'), folha = el('span', 'folha'); folha.append(el('i')); li.append(el('b', '', nome), el('span', 'estado'), folha); return li; }));
function bater(cargo, conta = true) {
  crachas.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.cargo === cargo)));
  [...$('portas').children].forEach((li, i) => { const abre = PORTAS[i][1].includes(cargo); li.classList.toggle('aberta', abre); li.querySelector('.estado').textContent = abre ? 'aberta' : 'fechada'; });
  $('portas-fala').textContent = DITOS[cargo];
  if (conta) repetir(cadeado, 'oba');
}
crachas.forEach((c) => c.addEventListener('click', () => bater(c.dataset.cargo)));
bater('sec', false);

// a turma do fim sobe quando a seção chega
const fimTurma = document.querySelector('.fim-turma');
new IntersectionObserver(([i], o) => { if (i.isIntersecting) { fimTurma.classList.add('visto'); o.disconnect(); } }, { threshold: 0.2 }).observe(fimTurma);

const espia = document.querySelector('.deco-espia');
const comemorar = () => repetir(espia, 'oba');
function focarTeste() { setTimeout(() => (form.hidden ? cartao : form.elements.nome).focus({ preventScroll: true }), 450); }

// ---------- teste grátis (o mesmo fluxo da página A) ----------
const cartao = document.getElementById('teste');
const form = document.getElementById('form-teste');
const erroGeral = form.querySelector('.teste-erro');
const botao = form.querySelector('button[type=submit]');
let pedido = null;
let acompanhando = null;

function mostrar(passo) {
  cartao.querySelectorAll('.teste-passo').forEach((el) => { el.hidden = el.dataset.passo !== passo; });
}

async function api(metodo, caminho, corpo) {
  const res = await fetch(caminho, {
    method: metodo,
    credentials: 'same-origin',
    headers: corpo ? { 'Content-Type': 'application/json' } : {},
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.erro || 'Não deu certo agora. Tente de novo.'), { status: res.status });
  return json;
}

fetch('/api/auth/estado').then((r) => r.json()).then((e) => { if (!e.teste) mostrar('fechado'); }).catch(() => {});

document.querySelectorAll('a[href="#teste"]').forEach((a) => a.addEventListener('click', () => {
  setTimeout(() => (form.hidden ? cartao : form.elements.nome).focus({ preventScroll: true }), 450);
}));

function erroCampo(nome, msg) {
  const input = form.elements[nome];
  const el = document.getElementById(`erro-${nome}`);
  input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  if (msg) input.setAttribute('aria-describedby', el.id); else input.removeAttribute('aria-describedby');
  el.textContent = msg || '';
  el.hidden = !msg;
  return !msg;
}
const digitos = (v) => String(v || '').replace(/\D/g, '');
const validarNome = () => erroCampo('nome', form.elements.nome.value.trim().length < 2 ? 'Escreva seu nome.' : '');
const validarWhats = () => {
  const d = digitos(form.elements.whatsapp.value);
  return erroCampo('whatsapp', d.length < 10 || d.length > 13 ? 'Confira o número, com DDD.' : '');
};
form.elements.nome.addEventListener('blur', () => form.elements.nome.value && validarNome());
form.elements.whatsapp.addEventListener('blur', () => form.elements.whatsapp.value && validarWhats());

form.elements.whatsapp.addEventListener('input', (e) => {
  const d = digitos(e.target.value).replace(/^55(?=\d{10,11}$)/, '').slice(0, 11);
  if (d.length < 3) return;
  const meio = d.length > 10 ? 7 : 6;
  e.target.value = `(${d.slice(0, 2)}) ${d.slice(2, meio)}${d.length > meio ? `-${d.slice(meio)}` : ''}`;
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  erroGeral.hidden = true;
  const ok = [validarNome(), validarWhats()].every(Boolean);
  if (!ok) { form.querySelector('[aria-invalid=true]').focus(); return; }
  botao.setAttribute('aria-busy', 'true');
  botao.disabled = true;
  botao.textContent = 'Preparando seu acesso…';
  try {
    const r = await api('POST', '/api/auth/teste', {
      nome: form.elements.nome.value.trim(),
      whatsapp: form.elements.whatsapp.value,
      escritorio: form.elements.escritorio.value.trim() || undefined,
      origem: 'b',
    });
    pedido = r.pedido;
    document.getElementById('teste-codigo').textContent = r.codigo;
    document.getElementById('teste-wa').href = r.wa_link;
    mostrar('whatsapp');
    document.getElementById('teste-wa').focus();
    repetir(espia, 'oba');
    acompanhar();
  } catch (err) {
    if (err.status === 403) { mostrar('fechado'); return; }
    erroGeral.textContent = err.message;
    erroGeral.hidden = false;
  } finally {
    botao.removeAttribute('aria-busy');
    botao.disabled = false;
    botao.textContent = 'Receber meu acesso';
  }
});

document.getElementById('teste-voltar').addEventListener('click', () => {
  clearTimeout(acompanhando);
  pedido = null;
  mostrar('dados');
  form.elements.whatsapp.focus();
});

function acompanhar(inicio = Date.now()) {
  clearTimeout(acompanhando);
  if (!pedido) return;
  const espera = document.getElementById('teste-espera');
  if (Date.now() - inicio > 30 * 60000) { espera.textContent = 'O código venceu. Corrija os dados e peça outro.'; return; }
  acompanhando = setTimeout(async () => {
    if (document.hidden) return acompanhar(inicio);
    try {
      const s = await api('GET', `/api/auth/teste/${pedido}`);
      if (s.confirmado) return entrar();
      if (s.expirado) { espera.textContent = 'O código venceu. Corrija os dados e peça outro.'; return; }
    } catch { /* rede oscilou: tenta de novo */ }
    acompanhar(inicio);
  }, 2500);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && pedido) acompanhar(); });

async function entrar() {
  mostrar('pronto');
  comemorar();
  try {
    await api('POST', `/api/auth/teste/${pedido}`, {});
    setTimeout(() => { window.location.href = '/'; }, calmo ? 0 : 900);
  } catch {
    document.getElementById('teste-pronto-texto').textContent = 'Seu escritório foi criado. Toque no link que chegou no seu WhatsApp para entrar.';
  }
}
