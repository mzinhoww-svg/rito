// Páginas de vendas 2 (planos A e B): os bonecos, a contagem de prazo (A), a mesa de segunda e a turma na calçada (B).
// Carregue depois de vitrine.js. O formulário do teste fica em teste.js.
{
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const { el, repete, parado } = MongardeVitrine.util;

  // ---------- bonecos: <span class="bn" data-b="prazo"> vira imagem, pés e olhos ----------
  const TAMANHO = { prazo: [497, 560], pasta: [560, 526], zap: [560, 510], balanca: [474, 560], vitrine: [492, 560], martelo: [560, 557], cadeado: [484, 560] };
  const imagem = (arquivo, l, a, classe = '') => { const i = el('img', classe); Object.assign(i, { width: l, height: a, alt: '', draggable: false, src: `/conheca-b/bonecos/${arquivo}.webp` }); return i; };
  function veste(b) {
    const nome = b.dataset.b, corpo = el('span', 'bn-corpo');
    corpo.append(imagem(nome, ...TAMANHO[nome]));
    for (let n = 0; n < 2; n += 1) { const o = el('span', 'olho'); o.append(el('i')); corpo.append(o); }
    b.replaceChildren(imagem(`${nome}-pe`, 160, 124, 'pe'), imagem(`${nome}-pe`, 160, 124, 'pe'), corpo);
    b.classList.add(`b-${nome}`);
    return b;
  }
  const boneco = (nome) => { const b = el('span', 'bn'); b.dataset.b = nome; b.setAttribute('aria-hidden', 'true'); return veste(b); };
  $$('.bn').forEach(veste);
  const pula = (b) => b && !parado && repete(b, 'pula');

  // olhos: seguem o cursor ou o campo em foco, e piscam cada um no seu tempo
  let alvo = null, quadro = 0;
  const olhar = () => {
    quadro = 0;
    if (!alvo) return;
    for (const p of $$('.olho i')) {
      const o = p.parentElement.getBoundingClientRect();
      if (!o.width || o.bottom < 0 || o.top > innerHeight) continue;
      const dx = alvo.x - (o.left + o.width / 2), dy = alvo.y - (o.top + o.height / 2), d = Math.hypot(dx, dy) || 1, k = o.width * .2 * Math.min(1, d / 220);
      p.style.setProperty('--px', `${(dx / d) * k}px`); p.style.setProperty('--py', `${(dy / d) * k * 1.2}px`);
    }
  };
  const pedeOlhar = () => { if (!quadro) quadro = requestAnimationFrame(olhar); };
  addEventListener('pointermove', (e) => { alvo = { x: e.clientX, y: e.clientY }; pedeOlhar(); }, { passive: true });
  document.addEventListener('focusin', (e) => { const r = e.target.getBoundingClientRect(); alvo = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; pedeOlhar(); });
  if (!parado) setInterval(() => {
    const todos = $$('.bn'), b = todos[Math.floor(Math.random() * todos.length)];
    b.classList.add('piscando'); setTimeout(() => b.classList.remove('piscando'), 130);
  }, 900);

  // comemora quando o pedido do teste anda (evento de teste.js)
  document.addEventListener('rito-teste', (e) => { if (e.detail === 'whatsapp' || e.detail === 'pronto') pula($('.espia')); });
  // barra do celular: aparece quando o botão do topo já passou e o formulário não está na tela
  const visto = new Map(), fixa = $('.fixa');
  const olho = new IntersectionObserver((l) => {
    l.forEach((x) => visto.set(x.target.id, x));
    const p = visto.get('principal'), t = visto.get('teste');
    fixa.classList.toggle('is-ja', !!p && !p.isIntersecting && p.boundingClientRect.top < 0 && !(t && t.isIntersecting));
  });
  olho.observe($('#principal')); olho.observe($('#teste'));

  // ---------- plano A: conta um prazo com a mesma regra da API ----------
  const contador = $('#contador');
  if (contador) {
    const { contar, somarDias, semana, feriados } = RitoPrazos;
    const campo = $('#publicado'), folhinha = $('#folhinha'), mascote = $('#mascote .bn'), botoes = $$('.dias button');
    const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const porExtenso = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).replace('-feira', '');
    const agora = new Date();
    campo.value = [agora.getFullYear(), String(agora.getMonth() + 1).padStart(2, '0'), String(agora.getDate()).padStart(2, '0')].join('-');
    let dias = 15;
    const frase = (n, um, varios) => (n ? `${n} ${n === 1 ? um : varios}` : '');
    function conta() {
      if (!campo.value || !campo.checkValidity()) return; // data pela metade: espera a pessoa terminar
      const lista = contar(campo.value, dias), fim = lista.at(-1).data, por = (t) => lista.filter((d) => d.pula === t).length;
      $('#vence').textContent = porExtenso(fim);
      const pulos = [frase(por('fim'), 'dia de fim de semana', 'dias de fim de semana'), frase(por('feriado'), 'feriado', 'feriados'), frase(por('recesso'), 'dia de recesso', 'dias de recesso')].filter(Boolean);
      $('#pulou').textContent = pulos.length ? `Pulei ${pulos.length > 1 ? `${pulos.slice(0, -1).join(', ')} e ${pulos.at(-1)}` : pulos[0]}.` : 'Nenhum dia pulado.';
      // folhinha: uma semana por linha, juntando as semanas inteiras de recesso numa faixa só
      const mapa = new Map(lista.map((d) => [d.data, d])), semanas = [];
      for (let d = somarDias(campo.value, -semana(campo.value)); d <= fim; d = somarDias(d, 7)) semanas.push(d);
      let atraso = 0, juntas = 0;
      const linhas = [];
      const fecha = () => { if (juntas) linhas.push(el('p', 'pausa', `${juntas} ${juntas === 1 ? 'semana' : 'semanas'} de recesso`)); juntas = 0; };
      for (const s of semanas) {
        const sete = Array.from({ length: 7 }, (_, i) => somarDias(s, i));
        if (sete.every((d) => mapa.get(d)?.pula) && sete.some((d) => mapa.get(d).pula === 'recesso')) { juntas += 1; continue; }
        fecha();
        const linha = el('div', 'semana');
        sete.forEach((d) => {
          const x = mapa.get(d), numero = Number(d.slice(8)), c = el('i', '', numero === 1 ? `1 ${MES[Number(d.slice(5, 7)) - 1]}` : numero);
          if (d === campo.value) c.className = 'publicado';
          else if (!x) c.className = 'fora';
          else if (x.pula) { c.className = x.pula; if (x.pula === 'feriado') c.title = feriados(Number(d.slice(0, 4))).get(d); }
          else { c.className = d === fim ? 'conta vence' : 'conta'; c.style.setProperty('--i', atraso); atraso += 1; }
          linha.append(c);
        });
        linhas.push(linha);
      }
      fecha();
      folhinha.replaceChildren(...linhas);
      pula(mascote);
    }
    botoes.forEach((b) => b.addEventListener('click', () => { dias = Number(b.dataset.dias); botoes.forEach((x) => x.setAttribute('aria-pressed', String(x === b))); conta(); }));
    campo.addEventListener('change', conta);
    conta();
  }

  // ---------- plano B: a mesa de segunda ----------
  const mesa = $('#mesa');
  if (mesa) {
    const bilhetes = $$('.bilhete'), arruma = $('#arruma'), mascote = $('#mascote .bn');
    const baguncados = bilhetes.map((b) => b.querySelector('.bilhete-texto').textContent);
    const placar = () => {
      const n = bilhetes.filter((b) => !b.classList.contains('certo')).length;
      $('#faltam').textContent = n;
      $('#faltam-nome').textContent = n === 1 ? 'coisa fora do lugar' : 'coisas fora do lugar';
      $('#mesa-titulo').textContent = n ? 'Segunda, 8h. Arrume esta mesa.' : 'Segunda, 8h05. Mesa limpa.';
      $('#mesa-sub').textContent = n ? 'Toque em cada bilhete e veja quem resolve.' : 'No Rito, cada assunto já tem o seu lugar.';
      $('#mesa-teste').hidden = n > 0;
      arruma.textContent = n ? 'Arrumar tudo' : 'Bagunçar';
      arruma.classList.toggle('is-fosco', !n);
      if (!n) { pula(mascote); bilhetes.forEach((b, i) => setTimeout(() => pula(b.querySelector('.bn')), i * 90)); }
    };
    const resolve = (b) => {
      if (b.classList.contains('certo')) { pula(b.querySelector('.bn')); return; }
      b.classList.add('certo'); b.querySelector('.bilhete-texto').textContent = b.dataset.certo;
      placar();
    };
    bilhetes.forEach((b) => b.addEventListener('click', () => resolve(b)));
    arruma.addEventListener('click', () => {
      const falta = bilhetes.filter((b) => !b.classList.contains('certo'));
      if (falta.length) falta.forEach((b, i) => setTimeout(() => resolve(b), parado ? 0 : i * 140));
      else { bilhetes.forEach((b, i) => { b.classList.remove('certo'); b.querySelector('.bilhete-texto').textContent = baguncados[i]; }); placar(); }
    });
  }

  // ---------- plano B: a turma na calçada ----------
  const calcada = $('#calcada');
  if (calcada) {
    const TURMA = [
      ['prazo', 'Prazo', 'Abre o dia no Radar: o que vence, as audiências, as intimações do DJEN e os andamentos novos.', 'radar', 'Radar do Rito, com prazos para hoje, audiências, intimações e andamentos novos'],
      ['zap', 'Zap', 'Divide o WhatsApp do escritório em setores, cada um com fila, responsável e notas que o cliente não vê.', 'whatsapp', 'Caixa de WhatsApp do Rito, com setores e fila de conversas'],
      ['pasta', 'Pasta', 'Junta andamentos, prazos, documentos e peças na ficha do processo. A petição sai pelo PJe.', 'processos', 'Lista de processos do Rito, com tribunal, cliente e último andamento'],
      ['balanca', 'Balança', 'Mostra quem pagou, quem atrasou e quanto o escritório ainda tem a receber no mês.', 'financeiro', 'Financeiro do Rito, com valores recebidos, a receber e em atraso'],
      ['martelo', 'Martelo', 'Cuida da agenda e dos clientes. Audiências e perícias na semana, com lembrete pelo WhatsApp.', 'agenda', 'Agenda semanal do Rito, com audiências e compromissos da equipe'],
      ['vitrine', 'Vitrine', 'É o site do escritório, nas regras da OAB. Quem preenche o formulário já vira contato no Rito.', 'site', 'Site de escritório feito com o Rito, com áreas de atuação em cartões'],
    ];
    const n = TURMA.length, todos = [];
    for (let volta = 0; volta < 3; volta += 1) TURMA.forEach(([id, nome], i) => {
      const b = el('button', 'passeia'); b.type = 'button';
      b.append(boneco(id), el('span', 'nome', nome));
      if (volta) { b.tabIndex = -1; b.setAttribute('aria-hidden', 'true'); }
      b.addEventListener('click', () => escolhe(i, b));
      calcada.append(b); todos.push({ b, i });
    });
    // a turma fica parada e só anda para trazer quem foi escolhido até o meio
    let passo = 0, largura = 0, x = 0, atual = 0, destino = null, ultimo = 0, rodando = 0;
    const lugar = (k) => ((k * passo + x) % largura + largura) % largura - passo;
    const pinta = () => todos.forEach(({ b }, k) => { b.style.transform = `translateX(${Math.round(lugar(k))}px)`; });
    const centro = () => calcada.clientWidth / 2 - passo / 2;
    const anda = (t) => {
      const falta = destino - x;
      x += falta * Math.min(1, Math.min(50, t - (ultimo || t)) / 130); ultimo = t;
      if (Math.abs(falta) < 1) { x = destino; destino = null; }
      pinta();
      rodando = destino === null ? 0 : requestAnimationFrame(anda);
    };
    function escolhe(i, b, soTexto = false) {
      atual = i;
      const [, nome, texto, foto, alt] = TURMA[i], tela = $('#tela');
      $('#quem').textContent = nome; $('#faz').textContent = texto; repete($('.vt-guia-texto'), 'is-troca');
      if (!tela.src.endsWith(`/${foto}.webp`)) { tela.src = `/conheca/fotos/${foto}.webp`; repete(tela, 'troca'); }
      tela.alt = alt;
      todos.forEach(({ b: c, i: j }) => { c.classList.toggle('is-vez', j === i); c.setAttribute('aria-pressed', String(j === i)); });
      if (soTexto) return;
      // leva o mais perto do centro até o meio da calçada
      const perto = b ? todos.findIndex((q) => q.b === b) : todos.map((q, k) => [Math.abs(lugar(k) - centro()), k]).filter(([, k]) => todos[k].i === i).sort((p, q) => p[0] - q[0])[0][1];
      const vai = x + centro() - lugar(perto);
      if (parado) { x = vai; pinta(); } else { destino = vai; if (!rodando) { ultimo = 0; rodando = requestAnimationFrame(anda); } pula(todos[perto].b.querySelector('.bn')); }
    }
    $('#antes').addEventListener('click', () => escolhe((atual - 1 + n) % n)); $('#depois').addEventListener('click', () => escolhe((atual + 1) % n));
    // no começo e quando a tela muda de tamanho, quem está escolhido já nasce no meio
    const mede = () => { passo = todos[0].b.offsetWidth; largura = passo * todos.length; destino = null; x = centro() - (atual + n) * passo + passo; pinta(); };
    escolhe(0, null, true);
    new ResizeObserver(mede).observe(calcada); mede();
    // um pulinho de cada um, uma vez só, quando a rua aparece
    const chegou = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      chegou.disconnect();
      todos.filter(({ b }) => { const r = b.getBoundingClientRect(); return r.right > 0 && r.left < innerWidth; }).sort((p, q) => p.b.getBoundingClientRect().left - q.b.getBoundingClientRect().left)
        .forEach(({ b }, i) => setTimeout(() => pula(b.querySelector('.bn')), i * 110));
    }, { threshold: .6 });
    chegou.observe(calcada);
  }
}
