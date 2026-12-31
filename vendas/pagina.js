// Página de vendas A: a mesa do dia, a conta de prazo, a busca por cargo e o teste grátis.
import { contar, motivo, somarDias, diasEntre, paraData } from './prazo.js?v=6';
import { $, el, repetir, calmo, boneco, pedirOlhar } from './comum.js?v=6';
import { iniciarTeste } from './teste.js?v=6';

// ---------- a mesa do dia ----------
{
  const agora = new Date(), hora = agora.getHours();
  $('saudacao').textContent = hora < 5 || hora >= 18 ? 'Boa noite.' : hora < 12 ? 'Bom dia.' : 'Boa tarde.';
  $('hoje').textContent = agora.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

  const TAREFAS = [
    ['prazo', 'sol', 'Contestação da Oficina Boa Rota', 'vence hoje, TJSP', 'Cumprir', 'Este vence hoje. Eu começaria por ele.', 'Prazo cumprido. Risquei da pauta.'],
    ['zap', 'menta', '“Fui demitido ontem. E agora?”', 'contato novo no WhatsApp', 'Passar', 'Chegou gente nova. Passo para a Trabalhista?', 'Já está na fila da Trabalhista.'],
    ['balanca', 'lilas', 'Parcela da Livraria Aurora', 'R$ 2.800, atrasada há 12 dias', 'Cobrar', 'Doze dias de atraso. Mando um lembrete gentil?', 'Lembrete enviado. Bem gentil.'],
    ['martelo', 'coral', 'Avisar a Clara da audiência', 'hoje, 14h30', 'Avisar', 'A Clara ainda não sabe o endereço. Aviso?', 'Clara avisada pelo WhatsApp.'],
    ['pasta', 'azul', 'Andamento novo no caso Prado', 'decisão publicada ontem', 'Ler', 'Saiu decisão. Deixei no alto da ficha.', 'Lido e guardado na ficha.'],
  ];
  const NOMES = { prazo: 'Prazo, dos prazos', zap: 'Zap, do WhatsApp', balanca: 'Balança, dos honorários', martelo: 'Martelo, da agenda', pasta: 'Pasta, dos processos' };
  const lista = $('pauta'), palavra = $('palavra'), ator = $('ator');
  let feitas = new Set(), em = '', vez = 0;

  function subir(quem, texto, pula) {
    $('fala').textContent = texto; $('ator-nome').textContent = NOMES[quem];
    if (em !== quem) { em = quem; ator.replaceChildren(boneco(quem, 'entra')); pedirOlhar(); }
    if (pula) repetir(ator.firstChild, 'oba');
  }
  function medir() {
    const n = feitas.size, t = TAREFAS.length, p = Math.round((n / t) * 100);
    $('nivel').style.strokeDasharray = `${p} 100`; $('nivel').style.visibility = p ? 'visible' : 'hidden';
    $('porcento').textContent = `${p}%`; $('faltam').textContent = n === t ? 'mesa limpa' : n === t - 1 ? 'falta 1' : `faltam ${t - n}`;
  }
  function festejar() {
    palavra.classList.add('acabou'); em = '';
    $('fala').textContent = 'Mesa limpa. Dá tempo de um café.'; $('ator-nome').textContent = '';
    ator.replaceChildren(boneco('martelo', 'entra')); repetir(ator.firstChild, 'oba');
    const b = el('button', 'botao botao-pequeno', 'Encher a mesa de novo'); b.type = 'button'; b.addEventListener('click', () => { comecar(); lista.querySelector('button').focus({ preventScroll: true }); }); $('ator-nome').append(b);
    if (calmo) return;
    const cores = ['--menta', '--lilas', '--azul', '--coral', '--rosa', '--acento'];
    $('confete').replaceChildren(...Array.from({ length: 46 }, (_, i) => { const c = el('i'); Object.assign(c.style, { left: `${(i * 61.8) % 100}%`, background: `var(${cores[i % cores.length]})`, animationDuration: `${1300 + (i * 379) % 1300}ms`, animationDelay: `${(i * 137) % 700}ms` }); return c; }));
    setTimeout(() => $('confete').replaceChildren(), 3600);
  }
  function resolver(i, li) {
    const [quem, , , , , , depois] = TAREFAS[i], minha = ++vez, foco = li.contains(document.activeElement);
    feitas.add(i); li.classList.add('feito'); li.querySelector('button').replaceWith(Object.assign(el('span', 'ok'), { role: 'img', ariaLabel: 'feito' }));
    subir(quem, depois, true); medir();
    const prox = TAREFAS.findIndex((_, k) => !feitas.has(k));
    if (foco && prox >= 0) lista.children[prox].querySelector('button').focus({ preventScroll: true });
    setTimeout(() => { if (minha !== vez) return; if (prox < 0) festejar(); else subir(TAREFAS[prox][0], TAREFAS[prox][5]); }, prox < 0 ? 1100 : 1900);
  }
  function comecar() {
    vez++; feitas = new Set(); palavra.classList.remove('acabou'); $('ator-nome').replaceChildren();
    lista.replaceChildren(...TAREFAS.map(([quem, cor, titulo, nota, acao, antes], i) => {
      const li = el('li', `cor-${cor}`), t = el('span'), b = el('button', 'botao botao-pequeno', acao);
      t.append(el('b', '', titulo), el('span', '', nota)); b.type = 'button'; b.setAttribute('aria-label', `${acao}: ${titulo}`);
      li.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !feitas.has(i) && feitas.size < TAREFAS.length) { vez++; subir(quem, antes); } });
      b.addEventListener('click', () => resolver(i, li)); li.append(t, b); return li;
    }));
    em = ''; subir(TAREFAS[0][0], TAREFAS[0][5]); medir();
  }
  comecar();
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

// ---------- a mesma busca, por cargo ----------
const ITENS = [
  ['Ficha e contatos', 'telefone, e-mail, documentos', ['adv', 'sec']],
  ['Audiência em 2 de junho', 'agenda da semana', ['adv', 'sec']],
  ['Processo 0000321-00.2026', 'liberado para o estagiário', ['adv', 'est']],
  ['Processo 0000588-00.2026', 'segredo de justiça', ['adv']],
  ['Contrato de honorários', '3 parcelas', ['adv']],
];
const CARGOS = { adv: 'A advogada responsável vê o caso todo.', sec: 'A secretária vê clientes e agenda.', est: 'O estagiário vê só o processo liberado.' };
const botoesCargo = [...document.querySelectorAll('#busca [data-cargo]')];
$('busca-itens').append(...ITENS.map(([nome, nota]) => { const li = el('li'); li.append(el('b', '', nome), el('span', '', nota)); return li; }));
function verComo(cargo) {
  botoesCargo.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cargo === cargo)));
  [...$('busca-itens').children].forEach((li, i) => { const pode = ITENS[i][2].includes(cargo); li.classList.toggle('some', !pode); li.setAttribute('aria-hidden', String(!pode)); });
  $('busca-pe').textContent = CARGOS[cargo];
}
botoesCargo.forEach((b) => b.addEventListener('click', () => verComo(b.dataset.cargo)));
verComo('adv');

const festa = () => document.querySelectorAll('.plateia .boneco').forEach((b, i) => setTimeout(() => repetir(b, 'oba'), i * 120));
iniciarTeste({ aoPedir: festa, aoEntrar: festa });
