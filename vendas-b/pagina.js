// Página de vendas B: a bagunça que a turma arruma, a tela de cada boneco, as portas do Cadeado e o crachá do teste.
import { $, el, repetir, calmo, pedirOlhar } from '/conheca/comum.js?v=6';
import { iniciarTeste } from '/conheca/teste.js?v=6';

// ---------- a bagunça: cartões e bonecos com peso, que dá para jogar; "Arrumar tudo" leva cada um para a sua vaga ----------
{
  const arena = $('arena'), botao = $('arrumar'), balao = $('balao'), vagas = [...arena.querySelectorAll('.vaga')];
  const corpos = [...arena.querySelectorAll('.solto')].map((e, i) => ({ e, i, bicho: e.classList.contains('bicho'), dono: e.dataset.dono, x: 0, y: 0, vx: 0, vy: 0, a: 0, va: 0, w: 0, h: 0 }));
  const donos = corpos.filter((c) => !c.bicho).map((c) => c.dono);
  const FALAS = { zap: 'Já respondi.', prazo: 'Contei os dias.', balanca: 'Já cobrei.', martelo: 'Avisei a cliente.', pasta: 'Guardei na ficha.', vitrine: 'Contato salvo.' };
  const GRITOS = ['Uou!', 'De novo!', 'Eita!', 'Oba!'];
  let W = 0, H = 0, ordem = false, naTela = false, rodando = false, antes = 0, preso = null, mexeu = false, grito = 0, fimBalao = 0, desde = 0;

  function medir() {
    const larg = arena.clientWidth;
    if (larg === W && arena.clientHeight === H) return false;
    W = larg; H = arena.clientHeight;
    const cols = W > 720 ? 3 : 2, linhas = vagas.length / cols, p = 12, cabeca = 42, vw = (W - p * (cols + 1)) / cols, vh = (H - cabeca - p * linhas) / linhas;
    arena.style.setProperty('--lc', `${Math.min(236, cols === 3 ? W * 0.205 : vw - 20)}px`);
    arena.style.setProperty('--lb', `${Math.min(152, cols === 3 ? W * 0.125 : vw * 0.45)}px`);
    vagas.forEach((v, i) => {
      const x = p + (i % cols) * (vw + p), y = cabeca + Math.floor(i / cols) * (vh + p);
      Object.assign(v.style, { width: `${vw}px`, height: `${vh}px`, transform: `translate(${x}px, ${y}px)` });
      v.style.setProperty('--espera', `${i * 60}ms`);
    });
    corpos.forEach((c) => {
      c.w = c.e.offsetWidth; c.h = c.e.offsetHeight;
      const k = donos.indexOf(c.dono), x = p + (k % cols) * (vw + p), y = cabeca + Math.floor(k / cols) * (vh + p);
      c.ox = c.bicho ? x + vw - c.w / 2 - 14 : x + c.w / 2 + 10;
      c.oy = c.bicho ? y + vh - c.h / 2 - 8 : y + c.h / 2 + 10;
    });
    return true;
  }
  const pintar = () => {
    for (const c of corpos) c.e.style.transform = `translate(${(c.x - c.w / 2).toFixed(1)}px, ${(c.y - c.h / 2).toFixed(1)}px) rotate(${c.a.toFixed(2)}deg)`;
    pedirOlhar();
  };
  function falar(c, texto) {
    balao.textContent = texto;
    const m = balao.offsetWidth;
    balao.style.transform = `translate(${Math.min(Math.max(8, c.x - m / 2), W - m - 8)}px, ${Math.max(8, c.y - c.h / 2 - 48)}px)`;
    balao.classList.add('mostra');
    clearTimeout(fimBalao); fimBalao = setTimeout(() => balao.classList.remove('mostra'), 1500);
  }

  function espalhar(deCima) {
    ordem = false; arena.classList.remove('em-ordem'); botao.textContent = 'Arrumar tudo'; desde = performance.now();
    corpos.forEach((c, i) => {
      if (deCima) { c.x = c.w / 2 + ((i * 0.381966 * 1.7) % 1) * (W - c.w); c.y = -c.h * 0.6 - (i % 4) * 90 - i * 24; c.vx = (Math.random() - 0.5) * 500; c.vy = 0; }
      else { c.vx = (Math.random() - 0.5) * 1500; c.vy = -500 - Math.random() * 900; }
      c.va = (Math.random() - 0.5) * 320;
    });
    acordar();
  }
  function arrumar() {
    ordem = true; preso = null; desde = performance.now(); arena.classList.add('em-ordem'); botao.textContent = 'Bagunçar de novo';
    balao.classList.remove('mostra');
    corpos.forEach((c) => { c.feito = false; });
    if (calmo) { corpos.forEach((c) => { c.x = c.ox; c.y = c.oy; c.a = 0; }); pintar(); return; }
    acordar();
  }

  function passo(dt) {
    const chao = H - 6;
    for (const c of corpos) {
      if (preso?.c === c) {
        const nx = preso.x, ny = preso.y;
        c.vx = c.vx * 0.6 + ((nx - c.x) / dt) * 0.4; c.vy = c.vy * 0.6 + ((ny - c.y) / dt) * 0.4;
        c.x = nx; c.y = ny; c.a += (Math.max(-16, Math.min(16, c.vx * 0.012)) - c.a) * 0.15; continue;
      }
      c.vy += 2300 * dt; c.vx *= 0.998;
      c.x += c.vx * dt; c.y += c.vy * dt; c.a += c.va * dt; c.va *= 0.985;
      const lim = c.bicho ? 9 : 13;
      if (c.a > lim) { c.a = lim; c.va *= -0.3; } else if (c.a < -lim) { c.a = -lim; c.va *= -0.3; }
    }
    // caixas se empurram pelo lado em que se cruzam menos; quem está na mão não cede
    for (let r = 0; r < 4; r++) {
      for (let i = 0; i < corpos.length; i++) for (let j = i + 1; j < corpos.length; j++) {
        const a = corpos[i], b = corpos[j], dx = b.x - a.x, dy = b.y - a.y;
        const cx = (a.w + b.w) * 0.45 - Math.abs(dx), cy = (a.h + b.h) * 0.45 - Math.abs(dy);
        if (cx <= 0 || cy <= 0) continue;
        const fa = preso?.c === a ? 0 : preso?.c === b ? 1 : 0.5, fb = 1 - fa;
        if (cx < cy) {
          const s = dx < 0 ? -1 : 1; a.x -= s * cx * fa; b.x += s * cx * fb;
          const v = (b.vx - a.vx) * s; if (v < 0) { a.vx += v * s * 0.65 * fa * 2 * 0.8; b.vx -= v * s * 0.65 * fb * 2 * 0.8; }
        } else {
          const s = dy < 0 ? -1 : 1; a.y -= s * cy * fa; b.y += s * cy * fb;
          const v = (b.vy - a.vy) * s;
          if (v < 0) { a.vy += v * s * 0.58 * fa * 2 * 0.9; b.vy -= v * s * 0.58 * fb * 2 * 0.9; const m = (a.vx + b.vx) / 2; a.vx += (m - a.vx) * 0.12; b.vx += (m - b.vx) * 0.12; }
        }
      }
      for (const c of corpos) {
        const mx = c.w * 0.47, my = c.h * 0.49;
        if (c.x < mx) { c.x = mx; if (c.vx < 0) c.vx *= -0.45; } else if (c.x > W - mx) { c.x = W - mx; if (c.vx > 0) c.vx *= -0.45; }
        if (c.y > chao - my) { c.y = chao - my; if (c.vy > 0) { if (c.vy > 520 && c.bicho) repetir(c.e, 'bateu'); c.vy *= c.vy > 160 ? -0.34 : 0; c.va += c.vx * 0.05; } c.vx *= 0.93; c.va *= 0.8; }
      }
    }
  }
  function quadro(t) {
    if (!rodando) return;
    const dt = Math.min(0.033, (t - antes) / 1000 || 0.016); antes = t;
    let vivo = false;
    if (ordem) {
      for (const c of corpos) {
        if (t - desde < donos.indexOf(c.dono) * 60) { vivo = true; continue; }
        const k = 1 - Math.exp(-dt * 9);
        c.x += (c.ox - c.x) * k; c.y += (c.oy - c.y) * k; c.a += (0 - c.a) * k;
        if (Math.hypot(c.ox - c.x, c.oy - c.y) > 0.4) vivo = true;
        else { c.x = c.ox; c.y = c.oy; c.a = 0; }
        if (!c.feito && Math.hypot(c.ox - c.x, c.oy - c.y) < 6) { c.feito = true; if (c.bicho) repetir(c.e.firstElementChild, 'oba'); }
      }
      if (!vivo && W > 720) falar(corpos.find((c) => c.bicho && c.dono === 'balanca'), 'Pronto. Tudo no lugar.');
    } else {
      const n = 3; for (let i = 0; i < n; i++) passo(dt / n);
      vivo = preso || t - desde < 900 || corpos.some((c) => Math.abs(c.vx) + Math.abs(c.vy) > 26);
    }
    pintar();
    rodando = Boolean(vivo) && naTela;
    if (rodando) requestAnimationFrame(quadro);
  }
  function acordar() { if (rodando || !naTela) return; rodando = true; antes = performance.now(); requestAnimationFrame(quadro); }

  const ponto = (e) => { const r = arena.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  arena.addEventListener('pointerdown', (e) => {
    const alvo = e.target.closest('.solto'), c = alvo && corpos.find((k) => k.e === alvo);
    if (!c || e.button || calmo) return;
    mexeu = true;
    if (ordem) { ordem = false; arena.classList.remove('em-ordem'); botao.textContent = 'Arrumar tudo'; }
    const [x, y] = ponto(e);
    preso = { c, id: e.pointerId, x: c.x, y: c.y, dx: x - c.x, dy: y - c.y, andou: 0, rastro: [[e.timeStamp, c.x, c.y]] };
    desde = performance.now(); c.e.classList.add('pegou'); arena.setPointerCapture(e.pointerId); acordar();
  });
  arena.addEventListener('pointermove', (e) => {
    if (!preso || e.pointerId !== preso.id) return;
    const [x, y] = ponto(e), nx = x - preso.dx, ny = y - preso.dy;
    preso.andou += Math.abs(nx - preso.x) + Math.abs(ny - preso.y);
    preso.x = Math.min(Math.max(nx, preso.c.w / 2), W - preso.c.w / 2); preso.y = Math.min(Math.max(ny, preso.c.h * 0.4), H - preso.c.h / 2);
    preso.rastro.push([e.timeStamp, preso.x, preso.y]); while (preso.rastro.length > 2 && e.timeStamp - preso.rastro[0][0] > 90) preso.rastro.shift();
  });
  const largar = (e) => {
    if (!preso || e.pointerId !== preso.id) return;
    const { c, andou, rastro, x, y } = preso, [t0, x0, y0] = rastro[0], dt = Math.max(0.03, (e.timeStamp - t0) / 1000); preso = null; c.e.classList.remove('pegou'); desde = performance.now();
    if (andou < 8 && e.type === 'pointerup') { c.vy = -900; c.vx = (Math.random() - 0.5) * 420; c.va = 140; if (c.bicho) falar(c, FALAS[c.dono]); }
    else {
      // a força vem do movimento dos últimos instantes, não do quadro em que soltou
      c.x = x; c.y = y; c.vx = 1.3 * (x - x0) / dt; c.vy = 1.3 * (y - y0) / dt;
      const v = Math.hypot(c.vx, c.vy), m = 2300;
      if (v > m) { c.vx *= m / v; c.vy *= m / v; }
      if (c.bicho && v > 900) falar(c, GRITOS[grito++ % GRITOS.length]);
    }
    acordar();
  };
  arena.addEventListener('pointerup', largar); arena.addEventListener('pointercancel', largar);
  arena.addEventListener('dragstart', (e) => e.preventDefault());
  botao.addEventListener('click', () => {
    mexeu = true;
    if (!ordem) { arrumar(); return; }
    if (calmo) { corpos.forEach((c, i) => { c.x = c.w / 2 + ((i * 0.65) % 1) * (W - c.w); c.y = H - c.h / 2 - 8 - (i % 3) * H * 0.24; c.a = (i % 5) * 4 - 8; }); ordem = false; arena.classList.remove('em-ordem'); botao.textContent = 'Arrumar tudo'; pintar(); return; }
    espalhar(false);
  });

  medir();
  let caiu = false;
  if (calmo) { naTela = true; arrumar(); } else corpos.forEach((c) => { c.x = -999; c.y = -999; });
  pintar();
  new IntersectionObserver(([i]) => {
    naTela = i.isIntersecting;
    if (!naTela) return;
    if (!caiu && !calmo) {
      caiu = true; espalhar(true);
      // quem só olha também vê a turma arrumar
      setTimeout(() => { if (!mexeu && !document.hidden) arrumar(); }, 4200);
    } else acordar();
  }).observe(arena);
  new ResizeObserver(() => { if (!medir()) return; if (ordem) corpos.forEach((c) => { c.x = c.ox; c.y = c.oy; }); pintar(); acordar(); }).observe(arena);
}

// ---------- cada tela tem um dono ----------
const FICHAS = {
  prazo: ['sol', 'Prazo não deixa o dia pegar ninguém de surpresa.', 'O Radar abre com o que vence hoje, as audiências e as intimações para ler. A conta segue o calendário forense do tribunal.', ['Intimações do DJEN pela OAB de cada advogado', 'Andamentos pelo DataJud, do CNJ'], 'radar', 'Radar do Rito: prazos de hoje, audiências, intimações e andamentos novos'],
  zap: ['menta', 'Zap atende e passa para a pessoa certa.', 'O WhatsApp do escritório inteiro num lugar, com setores, fila e responsável. Nota interna o cliente não vê.', ['Vários números, cada setor com a sua fila', 'Um assistente recebe quem ainda não é cliente'], 'whatsapp', 'Caixa de WhatsApp do Rito com setores, fila de conversas e a conversa aberta'],
  pasta: ['azul', 'Pasta sabe onde está cada processo.', 'Andamentos, prazos e documentos na mesma ficha. O editor de peças usa os modelos do escritório e confere as citações de lei.', ['Peças a partir dos modelos do escritório', 'Petição pelo PJe direto da ficha'], 'processos', 'Lista de processos do Rito com tribunal, cliente e último andamento'],
  balanca: ['lilas', 'Balança lembra de quem ficou devendo.', 'Contratos de honorários, parcelas, horas e despesas. Você vê quem pagou, quem atrasou e quanto falta entrar.', ['Parcelas e atrasos à vista', 'Horas e despesas lançadas por processo'], 'financeiro', 'Financeiro do Rito com contratos de honorários, recebimentos e faturas'],
  martelo: ['coral', 'Martelo chama a pauta da semana.', 'Audiências, perícias e reuniões da equipe na mesma agenda, com lembrete para o cliente pelo WhatsApp.', ['Agenda da equipe com lembrete ao cliente', 'Convites para advogados, estagiários e secretaria'], 'agenda', 'Agenda semanal do Rito com audiências e compromissos da equipe'],
  vitrine: ['rosa', 'Vitrine cuida da porta da frente.', 'O escritório ganha um site próprio, dentro das regras de publicidade da OAB (Provimento 205/2021). Você troca textos e fotos pelo painel.', ['Quem preenche o formulário vira contato no Rito', 'O botão de WhatsApp cai direto na fila da equipe'], 'site', 'Site de escritório feito com o Rito, com áreas de atuação em cartões'],
};
const abas = [...document.querySelectorAll('#chamada button')], tela = $('tela');
let aberta = '';
function chamar(quem, conta = true) {
  const [cor, titulo, texto, lista, foto, alt] = FICHAS[quem];
  abas.forEach((b) => { const sim = b.dataset.quem === quem; b.setAttribute('aria-selected', String(sim)); b.tabIndex = sim ? 0 : -1; if (sim && conta) repetir(b.querySelector('.boneco'), 'oba'); });
  if (aberta === quem) return;
  aberta = quem;
  tela.className = `tela cor-${cor}`; tela.setAttribute('aria-labelledby', `aba-${quem}`);
  $('t-titulo').textContent = titulo; $('t-texto').textContent = texto; $('t-lista').replaceChildren(...lista.map((t) => el('li', '', t)));
  const nova = new Image();
  nova.onload = () => { if (aberta === quem) { $('t-foto').src = nova.src; $('t-foto').alt = alt; if (conta) repetir(tela, 'troca'); } };
  nova.src = `/conheca/fotos/${foto}.webp`;
}
abas.forEach((b, i) => {
  b.classList.add(`cor-${FICHAS[b.dataset.quem][0]}`);
  b.addEventListener('click', () => chamar(b.dataset.quem));
  b.addEventListener('keydown', (e) => {
    const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: abas.length - 1 }[e.key];
    if (j == null) return;
    e.preventDefault(); const outra = abas[(j + abas.length) % abas.length]; outra.focus(); chamar(outra.dataset.quem);
  });
});
chamar('prazo', false);

// ---------- as portas do Cadeado ----------
const PORTAS = [['Clientes', ['adv', 'sec']], ['Agenda', ['adv', 'sec']], ['Processo liberado', ['adv', 'est']], ['Processo em segredo', ['adv']], ['Honorários', ['adv']], ['Registro de acessos', ['adv']]];
const DITOS = { adv: 'É a responsável pelo escritório. Pode entrar em tudo.', sec: 'Clientes e agenda, sim. O resto fica fechado.', est: 'Só o processo que liberaram para ele.', fora: 'Nem a maçaneta. Cada escritório é separado no próprio banco de dados.' };
const crachas = [...document.querySelectorAll('.crachas button')];
$('portas').append(...PORTAS.map(([nome]) => { const li = el('li'), folha = el('span', 'folha', nome); folha.setAttribute('aria-hidden', 'true'); folha.append(el('i')); li.append(el('b', '', nome), el('span', 'estado'), folha); return li; }));
function bater(cargo, conta = true) {
  crachas.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.cargo === cargo)));
  [...$('portas').children].forEach((li, i) => { const abre = PORTAS[i][1].includes(cargo); li.classList.toggle('aberta', abre); li.querySelector('.estado').textContent = abre ? 'pode entrar' : 'fechada'; });
  $('portas-fala').textContent = DITOS[cargo];
  if (conta) repetir(document.querySelector('.porteiro'), 'oba');
}
crachas.forEach((c) => c.addEventListener('click', () => bater(c.dataset.cargo)));
bater('sec', false);

// ---------- crachá e teste grátis ----------
const campos = $('form-teste').elements, naFoto = document.querySelector('.cracha .boneco');
campos.nome.addEventListener('input', () => { $('cracha-nome').textContent = campos.nome.value.trim().split(/\s+/).slice(0, 2).join(' ').slice(0, 28) || 'Seu nome aqui'; });
campos.escritorio.addEventListener('input', () => { $('cracha-casa').textContent = campos.escritorio.value.trim().slice(0, 40) || 'Seu escritório'; });
const festa = () => repetir(naFoto, 'oba');
iniciarTeste({ origem: 'b', aoPedir: festa, aoEntrar: festa });

const fim = $('fim-turma');
new IntersectionObserver(([i], o) => { if (i.isIntersecting) { repetir(fim, 'oba'); o.disconnect(); } }, { threshold: 0.3 }).observe(fim);
