// Página de vendas A: mural de publicações, contagem de prazo, linha do tempo do caso, régua de honorários, busca por
// cargo e o teste grátis pelo WhatsApp. Peças inspiradas no modo "carteira" do estilo Mongarde, escritas para o Rito.
// O teste: POST /api/auth/teste devolve o link do WhatsApp com a mensagem pronta; a página acompanha o pedido
// (GET /api/auth/teste/:id) e, quando a mensagem chega, entra (POST) e abre o painel.
import { contar, motivo, somarDias, diasEntre, paraData } from './prazo.js?v=5';

document.documentElement.classList.add('js');
const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (id) => document.getElementById(id);
const el = (tag, classe, texto) => { const e = document.createElement(tag); if (classe) e.className = classe; if (texto != null) e.textContent = texto; return e; };

// ---------- navegação: marca a seção que está na tela ----------
const nav = $('nav');
const aoRolar = () => nav.classList.toggle('rolou', window.scrollY > 24);
window.addEventListener('scroll', aoRolar, { passive: true });
aoRolar();
const itensNav = [...document.querySelectorAll('.trilho a')];
if ('IntersectionObserver' in window) {
  const obs = new IntersectionObserver((vistos) => {
    for (const v of vistos) {
      const a = itensNav.find((x) => x.hash === `#${v.target.id}`);
      if (!a) continue;
      if (v.isIntersecting) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    }
  }, { rootMargin: '-45% 0px -54% 0px' });
  itensNav.forEach((a) => obs.observe(document.querySelector(a.hash)));
}

// ---------- mural: linhas de publicações inventadas (números com zeros, que não existem) ----------
const ATOS = ['Intimação', 'Despacho', 'Decisão', 'Sentença', 'Vista às partes', 'Ato ordinatório', 'Audiência designada', 'Citação', 'Acórdão'];
const TRIBUNAIS = ['TJSP', 'TJMG', 'TJRS', 'TJPR', 'TRT2', 'TRF3', 'TJBA', 'TJSC'];
let semente = 7;
const sorte = (n) => { semente = (semente * 16807) % 2147483647; return semente % n; };
const mural = $('mural');
for (let i = 0; i < 13; i++) {
  const linha = el('div', 'mural-linha'), fita = el('div', 'mural-fita');
  const itens = Array.from({ length: 9 }, () => [`0000${String(100 + sorte(899))}-00.2026`, TRIBUNAIS[sorte(TRIBUNAIS.length)], ATOS[sorte(ATOS.length)]]);
  // a fita vai duas vezes para a volta emendar sem salto
  for (let v = 0; v < 2; v++) for (const [n, t, a] of itens) { const p = el('span', 'pub'); p.append(el('b', '', n), ` ${t} ${a}`); fita.append(p); }
  linha.append(fita);
  mural.append(linha);
}
if (!calmo && 'IntersectionObserver' in window) {
  // de tempos em tempos, uma publicação que está à vista é do escritório: o Rito marca e soma
  let naTela = true, achadas = 0;
  new IntersectionObserver(([i]) => { naTela = i.isIntersecting; mural.classList.toggle('parado', !naTela); }).observe(mural);
  const texto = document.querySelector('.topo-texto'), cartaoForm = $('teste');
  const livre = (r) => r.left > 8 && r.right < innerWidth - 8 && r.top > 76 && r.bottom < innerHeight
    && [texto, cartaoForm].every((x) => { const o = x.getBoundingClientRect(); return r.right < o.left || r.left > o.right || r.bottom < o.top || r.top > o.bottom; });
  setInterval(() => {
    if (!naTela || document.hidden) return;
    const vagas = [...mural.querySelectorAll('.pub:not(.sua)')].filter((p) => livre(p.getBoundingClientRect()));
    if (!vagas.length) return;
    const p = vagas[Math.floor(Math.random() * vagas.length)];
    p.classList.add('sua');
    setTimeout(() => p.classList.remove('sua'), 5200);
    $('achadas').hidden = false;
    $('achadas-n').textContent = ++achadas;
  }, 2600);
}

// ---------- contagem de prazo ----------
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const curto = (s) => `${Number(s.slice(8))} ${MESES[Number(s.slice(5, 7)) - 1].slice(0, 3)}`;
const longo = (s) => `${Number(s.slice(8))} de ${MESES[Number(s.slice(5, 7)) - 1]}`;
const conta = $('conta'), meses = $('meses'), dito = $('dia-dito');

function calcular() {
  const data = $('conta-data').value;
  if (!$('conta-data').validity.valid || !data) return;
  const dias = Number(conta.elements.dias.value);
  const r = contar(data, dias);
  $('vence-dia').textContent = curto(r.vence);
  $('vence-extra').textContent = `${SEMANA[paraData(r.vence).getUTCDay()]}, ${r.vence.split('-').reverse().join('/')}`;
  $('c-pub').textContent = curto(r.publicado);
  $('c-corridos').textContent = diasEntre(r.publicado, r.vence);
  $('c-parados').textContent = r.parados;
  const circulo = document.querySelector('.vence .circulo');
  circulo.classList.remove('traca'); void circulo.offsetWidth; circulo.classList.add('traca');

  meses.replaceChildren();
  for (let m = `${data.slice(0, 7)}-01`; m <= r.vence; m = `${somarDias(m, 32).slice(0, 7)}-01`) {
    const bloco = el('section', 'mes'), grade = el('div', 'grade');
    bloco.append(el('h3', '', `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`), grade);
    for (const s of ['d', 's', 't', 'q', 'q', 's', 's']) grade.append(el('span', 'semana', s));
    for (let v = paraData(m).getUTCDay(); v > 0; v--) grade.append(el('span'));
    for (let d = m; d.slice(0, 7) === m.slice(0, 7); d = somarDias(d, 1)) {
      const n = r.contados.get(d), porque = motivo(d), dentro = d > r.publicado && d <= r.vence;
      let classe = 'dia', frase;
      if (d === r.vence) { classe += ' vence'; frase = `último dia do prazo, o ${n}º dia útil`; }
      else if (n) { classe += ' conta'; frase = `${n}º dia do prazo`; }
      else if (d === r.publicado) { classe += ' publica'; frase = 'dia da publicação, que não entra na conta'; }
      else if (d === data) { classe += ' publica'; frase = 'saiu no Diário; a publicação vale a partir do próximo dia com expediente'; }
      else if (porque) { classe += dentro ? ` ${porque.tipo}` : ' fora'; frase = dentro ? `não conta: ${porque.texto}` : porque.texto; }
      else { classe += ' fora'; frase = 'fora do prazo'; }
      const b = el('button', classe, Number(d.slice(8)));
      b.type = 'button';
      b.tabIndex = d === r.vence ? 0 : -1;
      b.dataset.dia = d;
      b.dataset.frase = `${longo(d)}: ${frase}.`;
      b.setAttribute('aria-label', b.dataset.frase);
      grade.append(b);
    }
    meses.append(bloco);
  }
  const fim = meses.querySelector('.vence');
  dito.textContent = fim.dataset.frase.replace(/^./, (c) => c.toUpperCase());
}
conta.addEventListener('input', calcular);
conta.addEventListener('submit', (e) => e.preventDefault());
const dizer = (b) => { dito.textContent = b.dataset.frase; };
meses.addEventListener('click', (e) => { const b = e.target.closest('.dia'); if (b) dizer(b); });
meses.addEventListener('keydown', (e) => {
  const passo = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], b = e.target.closest('.dia');
  if (!passo || !b) return;
  const prox = meses.querySelector(`[data-dia="${somarDias(b.dataset.dia, passo)}"]`);
  if (prox) { e.preventDefault(); prox.focus(); dizer(prox); }
});
calcular();

// ---------- linha do tempo do caso ----------
const CASO = [
  { quando: '3 fev, 21h40', nome: 'Contato', foto: 'site', alt: 'Site de escritório feito com o Rito, com áreas de atuação em cartões', titulo: 'Helena acha o escritório pelo site.',
    texto: 'O escritório tem uma página própria, dentro das regras de publicidade da OAB (Provimento 205/2021). O que ela escreve no formulário vira contato no Rito, com o consentimento da LGPD guardado.', lista: ['Textos, fotos e áreas mudam no painel', 'Funciona bem no celular'] },
  { quando: '4 fev, 8h12', nome: 'Conversa', foto: 'whatsapp', alt: 'Caixa de WhatsApp do Rito com setores, fila de conversas e a conversa aberta', titulo: 'A conversa cai na fila certa.',
    texto: 'Família, Trabalhista e Recepção têm cada uma a sua fila, com responsável. A equipe responde pelo número do escritório e deixa notas que a cliente não vê.', lista: ['Vários números na mesma caixa', 'Um assistente pode receber quem ainda não é cliente'] },
  { quando: '6 fev', nome: 'Cliente', foto: 'clientes', alt: 'Ficha de clientes do Rito com casos, documentos e conversas', titulo: 'O contato vira ficha.',
    texto: 'CPF ou CNPJ conferido, casos, documentos que faltam e o histórico da conversa ficam no mesmo lugar. Ninguém pergunta de novo o que ela já respondeu.', lista: ['Documentos pendentes à vista', 'Contrato de honorários ligado ao caso'] },
  { quando: '19 fev', nome: 'Processo', foto: 'processos', alt: 'Lista de processos do Rito com tribunal, cliente e último andamento', titulo: 'A petição sai, o processo entra.',
    texto: 'A peça nasce de um modelo do escritório, com as citações de lei conferidas, e segue pelo PJe sem sair do Rito. Daí em diante o DataJud, do CNJ, traz os andamentos.', lista: ['Modelos do próprio escritório', 'Andamentos novos chegam sozinhos'] },
  { quando: '14 mai, 7h', nome: 'Intimação', foto: 'radar', alt: 'Radar do Rito: prazos de hoje, audiências, intimações a ler e andamentos novos', titulo: 'A intimação já chega com prazo.',
    texto: 'O Rito encontra a publicação no DJEN pela OAB, conta os dias e põe no Radar, a tela que abre o dia do escritório. O que venceu sobe para o topo, em vermelho.', lista: ['Pauta do dia da equipe inteira', 'Prazo contado com o calendário do tribunal'] },
  { quando: '2 jun, 14h', nome: 'Audiência', foto: 'agenda', alt: 'Agenda semanal do Rito com audiências e compromissos da equipe', titulo: 'Helena é lembrada da audiência.',
    texto: 'A agenda da semana mostra audiências, perícias e quem vai. A cliente recebe o lembrete no WhatsApp, e a equipe não precisa ligar um dia antes.', lista: ['Agenda por pessoa ou do escritório', 'Lembrete ao cliente pelo WhatsApp'] },
  { quando: '30 jun', nome: 'Honorários', foto: 'financeiro', alt: 'Financeiro do Rito com contratos de honorários, recebimentos e faturas', titulo: 'A última parcela cai.',
    texto: 'Contrato, parcelas, horas e despesas do caso fecham a conta. Você sabe quem pagou, quem atrasou e quanto o escritório ainda tem a receber.', lista: ['Parcelas com vencimento', 'Horas e despesas por processo'] },
];
const linha = $('linha'), momento = $('momento');
const pontos = CASO.map((c, i) => {
  const b = el('button', 'ponto');
  b.type = 'button'; b.id = `ponto-${i}`;
  b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 'momento');
  b.append(el('span', 'ponto-dia', c.quando.split(',')[0]), el('i'), el('span', 'ponto-nome', c.nome));
  b.addEventListener('click', () => abrir(i));
  return b;
});
linha.append(...pontos);
let vezFoto = 0;
function abrir(i, foco) {
  const c = CASO[i], img = $('m-foto'), vez = ++vezFoto;
  pontos.forEach((p, j) => { p.setAttribute('aria-selected', String(i === j)); p.tabIndex = i === j ? 0 : -1; p.classList.toggle('passou', j < i); });
  momento.setAttribute('aria-labelledby', pontos[i].id);
  $('m-quando').textContent = c.quando; $('m-titulo').textContent = c.titulo; $('m-texto').textContent = c.texto;
  $('m-lista').replaceChildren(...c.lista.map((t) => el('li', '', t)));
  // a foto antiga só sai quando a nova terminou de baixar
  const nova = new Image();
  nova.onload = () => { if (vez === vezFoto) { img.src = nova.src; img.alt = c.alt; } };
  nova.src = `fotos/${c.foto}.webp`;
  if (!calmo) momento.animate([{ opacity: 0.35, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.7,.2,1)' });
  // só a fileira de pontos anda, nunca a página
  linha.scrollTo({ left: pontos[i].offsetLeft - (linha.clientWidth - pontos[i].offsetWidth) / 2, behavior: calmo ? 'auto' : 'smooth' });
  if (foco) pontos[i].focus({ preventScroll: true });
}
linha.addEventListener('keydown', (e) => {
  const i = pontos.indexOf(document.activeElement);
  const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: CASO.length - 1 }[e.key];
  if (i < 0 || j == null) return;
  e.preventDefault(); abrir((j + CASO.length) % CASO.length, true);
});
abrir(4);

// ---------- régua de honorários ----------
const PARTES = [
  { id: 'pago', nome: 'Recebido', valor: 31240.5, itens: [['Helena Prado', 'parcela 3 de 3', 4200], ['Oficina Boa Rota', 'mensalidade de dezembro', 6800], ['Mais 9 clientes', 'dezembro', 20240.5]] },
  { id: 'vencer', nome: 'A vencer', valor: 12960, itens: [['Condomínio Ipê', 'vence 28 dez', 5400], ['Rui Camargo', 'vence 30 dez', 2160], ['Mais 4 clientes', 'até 31 dez', 5400]] },
  { id: 'atraso', nome: 'Atrasado', valor: 4300, itens: [['Livraria Aurora', '12 dias de atraso', 2800], ['Tânia Melo', '5 dias de atraso', 1500]] },
];
const total = PARTES.reduce((s, p) => s + p.valor, 0);
const dinheiro = (v) => { const [a, b] = v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(','); const s = el('span', 'dinheiro', `R$ ${a}`); s.append(el('small', '', `,${b}`)); return s; };
const regua = $('regua');
const fatias = PARTES.map((p) => {
  const b = el('button', `fatia f-${p.id}`), tracos = el('span', 'tracos');
  b.type = 'button';
  b.style.setProperty('--parte', (p.valor / total).toFixed(4));
  tracos.setAttribute('aria-hidden', 'true');
  b.append(el('span', 'fatia-nome', p.nome), dinheiro(p.valor), tracos);
  b.addEventListener('click', () => mostrarParte(p));
  return b;
});
regua.append(...fatias);
function mostrarParte(p) {
  fatias.forEach((f, i) => f.setAttribute('aria-pressed', String(PARTES[i] === p)));
  $('regua-lista').replaceChildren(...p.itens.map(([nome, nota, v]) => { const d = el('div', 'parcela'), t = el('p'); t.append(el('b', '', nome), el('span', '', nota)); d.append(t, dinheiro(v)); return d; }));
}
mostrarParte(PARTES[2]);

// ---------- a mesma busca, vista por cada cargo ----------
const ITENS = [
  ['Ficha e contatos', 'telefone, e-mail, documentos', ['adv', 'sec']],
  ['Audiência em 2 de junho', 'agenda da semana', ['adv', 'sec']],
  ['Processo 0000321-00.2026', 'liberado para o estagiário', ['adv', 'est']],
  ['Processo 0000588-00.2026', 'segredo de justiça', ['adv']],
  ['Contrato de honorários', '3 parcelas', ['adv']],
];
const CARGOS = { adv: 'Marina, advogada responsável, vê o caso todo.', sec: 'A secretária vê clientes e agenda.', est: 'O estagiário vê só o processo que foi liberado para ele.' };
const botoesCargo = [...document.querySelectorAll('#busca [data-cargo]')];
$('busca-itens').append(...ITENS.map(([nome, nota]) => { const li = el('li'); li.append(el('b', '', nome), el('span', '', nota)); return li; }));
function verComo(cargo) {
  botoesCargo.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cargo === cargo)));
  [...$('busca-itens').children].forEach((li, i) => {
    const pode = ITENS[i][2].includes(cargo);
    li.classList.toggle('some', !pode);
    li.setAttribute('aria-hidden', String(!pode));
  });
  $('busca-pe').textContent = CARGOS[cargo];
}
botoesCargo.forEach((b) => b.addEventListener('click', () => verComo(b.dataset.cargo)));
verComo('adv');

// ---------- teste grátis ----------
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

// ao clicar em "Testar grátis" o foco vai para o primeiro campo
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

// máscara leve: (11) 98765-4321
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
    });
    pedido = r.pedido;
    document.getElementById('teste-codigo').textContent = r.codigo;
    document.getElementById('teste-wa').href = r.wa_link;
    mostrar('whatsapp');
    document.getElementById('teste-wa').focus();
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

// confere a cada 2,5 s por até 30 min (o tempo do código); a aba escondida confere quando volta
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
  try {
    await api('POST', `/api/auth/teste/${pedido}`, {});
    window.location.href = '/';
  } catch {
    // outro aparelho já usou o pedido: o link do WhatsApp entra
    document.getElementById('teste-pronto-texto').textContent = 'Seu escritório foi criado. Toque no link que chegou no seu WhatsApp para entrar.';
  }
}
