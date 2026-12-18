// Página de vendas: navegação que muda ao rolar, revelação discreta e o teste grátis pelo WhatsApp.
// O teste: POST /api/auth/teste devolve o link do WhatsApp com a mensagem pronta; a página acompanha o pedido
// (GET /api/auth/teste/:id) e, quando a mensagem chega, entra (POST) e abre o painel.
document.documentElement.classList.add('js');

const nav = document.getElementById('nav');
const topo = document.getElementById('topo');
const aoRolar = () => nav.classList.toggle('rolou', window.scrollY > topo.offsetHeight - 80);
window.addEventListener('scroll', aoRolar, { passive: true });
aoRolar();

if ('IntersectionObserver' in window) {
  const obs = new IntersectionObserver((itens) => {
    for (const i of itens) if (i.isIntersecting) { i.target.classList.add('visto'); obs.unobserve(i.target); }
  }, { rootMargin: '0px 0px -10% 0px' });
  document.querySelectorAll('.revela').forEach((el) => obs.observe(el));
} else {
  document.querySelectorAll('.revela').forEach((el) => el.classList.add('visto'));
}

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
