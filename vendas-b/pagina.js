// Página de vendas B: a turma de pelúcia (entra andando, pisca, segue o cursor, pula e fala ao toque),
// a ficha de cada um e o mesmo teste grátis pelo WhatsApp da página A (POST /api/auth/teste com origem 'b').
document.documentElement.classList.add('js');
const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const nav = document.getElementById('nav');
const aoRolar = () => nav.classList.toggle('rolou', window.scrollY > 40);
window.addEventListener('scroll', aoRolar, { passive: true });
aoRolar();

// ---------- a turma ----------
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

const palco = document.getElementById('palco');
const bonecos = [...document.querySelectorAll('.boneco')];
const balao = document.getElementById('balao');
const ficha = document.getElementById('ficha');
const seletor = [...document.querySelectorAll('.seletor-item')];
let atual = null;
let timerBalao = null;

function falar(b, texto) {
  clearTimeout(timerBalao);
  const rp = palco.getBoundingClientRect();
  const rc = b.querySelector('.boneco-corpo').getBoundingClientRect();
  balao.textContent = texto;
  balao.classList.remove('mostra');
  const meia = balao.offsetWidth / 2 + 8;
  const x = Math.min(Math.max(rc.left + rc.width / 2 - rp.left, meia), rp.width - meia);
  balao.style.left = `${x}px`;
  balao.style.top = `${rc.top - rp.top - balao.offsetHeight - 14}px`;
  requestAnimationFrame(() => balao.classList.add('mostra'));
  timerBalao = setTimeout(() => balao.classList.remove('mostra'), 3200);
}

function pular(b) {
  if (calmo) return;
  b.classList.remove('pula');
  void b.offsetWidth; // reinicia a animação
  b.classList.add('pula');
}
bonecos.forEach((b) => b.addEventListener('animationend', (e) => { if (e.animationName === 'pula') b.classList.remove('pula'); }));

function escolher(nome, { rolar = false, fala = true } = {}) {
  const f = FICHAS[nome];
  if (!f) return;
  const b = bonecos.find((x) => x.dataset.boneco === nome);
  bonecos.forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  seletor.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.boneco === nome)));
  ficha.setAttribute('aria-labelledby', b.id);
  if (fala) { pular(b); falar(b, b.dataset.fala); }
  if (atual !== nome) {
    const trocar = () => {
      ficha.dataset.boneco = nome;
      document.getElementById('ficha-titulo').textContent = f.titulo;
      document.getElementById('ficha-texto').textContent = f.texto;
      const ul = document.getElementById('ficha-lista');
      ul.replaceChildren(...f.lista.map((t) => Object.assign(document.createElement('li'), { textContent: t })));
      const fb = document.getElementById('ficha-boneco');
      fb.className = `ficha-boneco b-${nome}`;
      fb.querySelector('img').src = `bonecos/${nome}.webp`;
      const img = document.getElementById('ficha-foto');
      img.src = `/conheca/fotos/${f.foto}.webp`;
      img.alt = f.alt;
      ficha.classList.remove('troca');
    };
    if (atual && !calmo) { ficha.classList.add('troca'); setTimeout(trocar, 220); } else trocar();
    atual = nome;
  }
  if (rolar) ficha.scrollIntoView({ behavior: calmo ? 'auto' : 'smooth', block: 'center' });
}

bonecos.forEach((b) => b.addEventListener('click', () => escolher(b.dataset.boneco)));
seletor.forEach((s) => s.addEventListener('click', () => {
  escolher(s.dataset.boneco, { fala: false });
  const b = bonecos.find((x) => x.dataset.boneco === s.dataset.boneco);
  pular(b);
}));
// setas no palco, como numa lista de abas
document.querySelector('.palco-fila').addEventListener('keydown', (e) => {
  const i = bonecos.indexOf(document.activeElement);
  if (i < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? bonecos.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + bonecos.length) % bonecos.length;
  bonecos[j].focus();
  escolher(bonecos[j].dataset.boneco);
});
escolher('prazo', { fala: false });

// entrada: andam até o lugar, depois cada um diz oi com um pulinho
if (!calmo) {
  palco.classList.add('entrando');
  bonecos.forEach((b) => b.classList.add('andando'));
  bonecos.forEach((b) => b.addEventListener('animationend', (e) => {
    if (e.animationName !== 'entra') return;
    b.classList.remove('andando');
    setTimeout(() => pular(b), 120 + bonecos.indexOf(b) * 90);
  }));
  setTimeout(() => { palco.classList.remove('entrando'); bonecos.forEach((b) => b.classList.remove('andando')); }, 3200);
}

// olhos: as pupilas seguem o cursor (ou o dedo); sem cursor, olham para o formulário
const olhos = [...document.querySelectorAll('.olho i')];
let alvo = null;
let pedidoQuadro = 0;
function olhar() {
  pedidoQuadro = 0;
  const destino = alvo || (() => { const r = document.getElementById('teste').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 80 }; })();
  for (const p of olhos) {
    const o = p.parentElement.getBoundingClientRect();
    if (o.bottom < 0 || o.top > innerHeight) continue;
    const dx = destino.x - (o.left + o.width / 2);
    const dy = destino.y - (o.top + o.height / 2);
    const d = Math.hypot(dx, dy) || 1;
    const max = o.width * 0.2;
    const k = Math.min(1, d / 220);
    p.style.setProperty('--px', `${(dx / d) * max * k}px`);
    p.style.setProperty('--py', `${(dy / d) * max * 1.2 * k}px`);
  }
}
const pedirOlhar = () => { if (!pedidoQuadro) pedidoQuadro = requestAnimationFrame(olhar); };
{
  window.addEventListener('pointermove', (e) => { alvo = { x: e.clientX, y: e.clientY }; pedirOlhar(); }, { passive: true });
  window.addEventListener('scroll', pedirOlhar, { passive: true });
  window.addEventListener('resize', pedirOlhar);
  document.addEventListener('focusin', (e) => {
    if (!e.target.closest('.cartao-teste')) return;
    const r = e.target.getBoundingClientRect();
    alvo = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    pedirOlhar();
  });
  setTimeout(pedirOlhar, 2000);
  // piscadas em horários soltos, cada um no seu tempo
  [...bonecos, ...document.querySelectorAll('.deco, .fim-b, .ficha-boneco')].forEach((b) => {
    const piscar = () => {
      b.classList.add('piscando');
      setTimeout(() => b.classList.remove('piscando'), 130);
      setTimeout(piscar, 2200 + Math.random() * 4200);
    };
    setTimeout(piscar, 1800 + Math.random() * 3000);
  });
}

// ao rolar: cada bloco aparece quando chega na tela, em grupo um atrás do outro; a turma do fim sobe
const fimTurma = document.querySelector('.fim-turma');
const GRUPOS = ['#comecar .deco-espia, #comecar .cartao-teste', '#turma .titulo, #turma .secao-lead, #turma .seletor, #turma .ficha',
  '#seguranca .deco, #seguranca .titulo, #seguranca .secao-lead', '#seguranca .cartao-claro', '#como .titulo', '#como .passos li', '#como .centro',
  '#duvidas .titulo, #duvidas .secao-lead, #duvidas .deco', '#duvidas details', '.fim h2, .fim .secao-lead, .fim .botao'];
const revelar = GRUPOS.flatMap((g) => [...document.querySelectorAll(g)].map((el, i) => { el.classList.add('revela'); el.style.setProperty('--i', String(i)); return el; }));
if ('IntersectionObserver' in window) {
  const obs = new IntersectionObserver((itens) => {
    for (const i of itens) if (i.isIntersecting) { i.target.classList.add('visto'); obs.unobserve(i.target); }
  }, { rootMargin: '0px 0px -8% 0px' });
  [...revelar, fimTurma].forEach((el) => obs.observe(el));
} else [...revelar, fimTurma].forEach((el) => el.classList.add('visto'));

// a turma conversa sozinha no topo: a cada poucos segundos um conta o que está fazendo
const FALAS = {
  prazo: ['Vence amanhã. Já avisei a equipe.', '3 prazos hoje, nenhum atrasado.', 'Contei pelo calendário do TJSP.'],
  pasta: ['Saiu andamento novo no TJSP.', 'Duas intimações novas no DJEN.', 'Processo do Silva atualizado.'],
  balanca: ['Três parcelas entram esta semana.', 'Honorário do Souza caiu hoje.', 'Repasse calculado, sem planilha.'],
  martelo: ['Audiência às 14h. Lembrete enviado.', 'Pauta de amanhã pronta.', 'Deixa comigo: hoje ninguém esquece nada.'],
  zap: ['Cliente novo na fila da Família.', 'Respondi o cliente em 2 minutos.', 'Mandei o andamento pro cliente.'],
  vitrine: ['Chegou contato pelo site.', 'Seu site já está no ar.', 'Mais um cliente achou você no Google.'],
};
let ultimoToque = 0;
let palcoNaTela = true;
palco.addEventListener('click', () => { ultimoToque = Date.now(); });
if ('IntersectionObserver' in window) new IntersectionObserver(([i]) => { palcoNaTela = i.isIntersecting; }).observe(palco);
let vez = 0;
const conversa = () => {
  if (palcoNaTela && !document.hidden && Date.now() - ultimoToque > 7000) {
    const b = bonecos[vez % bonecos.length];
    const lista = FALAS[b.dataset.boneco];
    falar(b, lista[Math.floor(vez / bonecos.length) % lista.length]);
    pular(b);
    vez += 1;
  }
  setTimeout(conversa, 3600);
};
setTimeout(conversa, calmo ? 1200 : 3600);

const zap = bonecos.find((b) => b.dataset.boneco === 'zap');
const comemorar = () => bonecos.forEach((b, i) => setTimeout(() => pular(b), i * 110));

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
    if (zap.getBoundingClientRect().bottom > 0) { pular(zap); falar(zap, 'Te espero no WhatsApp.'); }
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
