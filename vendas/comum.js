// O que as duas páginas de venda usam: atalhos, olhos dos bonecos e repetição de animação.
export const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const $ = (id) => document.getElementById(id);
export const el = (tag, classe, texto) => { const e = document.createElement(tag); if (classe) e.className = classe; if (texto != null) e.textContent = texto; return e; };
export const repetir = (e, classe) => { if (calmo || !e) return; e.classList.remove(classe); void e.offsetWidth; e.classList.add(classe); };

export const BONECOS = '/conheca-b/bonecos/';
const MEDIDAS = { prazo: [497, 560], zap: [560, 510], balanca: [474, 560], martelo: [560, 557], pasta: [560, 526], vitrine: [492, 560], cadeado: [484, 560] };
export function boneco(nome, classe = '') {
  const b = el('span', `boneco b-${nome} ${classe}`), corpo = el('span', 'corpo'), foto = new Image();
  const pe = (lado) => { const p = new Image(160, 124); p.className = `pe pe-${lado}`; p.alt = ''; p.src = `${BONECOS}${nome}-pe.webp`; return p; };
  const olho = () => { const o = el('span', 'olho'); o.append(el('i')); return o; };
  b.setAttribute('aria-hidden', 'true');
  [foto.width, foto.height] = MEDIDAS[nome]; foto.alt = ''; foto.src = `${BONECOS}${nome}.webp`;
  corpo.append(foto, olho(), olho()); b.append(pe('e'), pe('d'), corpo);
  piscar(b);
  return b;
}

let alvo = { x: innerWidth * 0.5, y: innerHeight * 0.55 }, pedido = 0;
function olhar() {
  pedido = 0;
  const olhos = [...document.querySelectorAll('.olho')].map((o) => [o, o.getBoundingClientRect()]);
  for (const [o, r] of olhos) {
    if (!r.width || r.bottom < 0 || r.top > innerHeight) continue;
    const dx = alvo.x - (r.left + r.width / 2), dy = alvo.y - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1, max = r.width * 0.2 * Math.min(1, d / 220);
    o.firstChild.style.setProperty('--px', `${(dx / d) * max}px`);
    o.firstChild.style.setProperty('--py', `${(dy / d) * max * 1.2}px`);
  }
}
export const pedirOlhar = () => { if (!pedido) pedido = requestAnimationFrame(olhar); };
window.addEventListener('pointermove', (e) => { alvo = { x: e.clientX, y: e.clientY }; pedirOlhar(); }, { passive: true });
window.addEventListener('scroll', pedirOlhar, { passive: true });
document.addEventListener('focusin', (e) => {
  if (!e.target.closest('.cartao-teste')) return;
  const r = e.target.getBoundingClientRect();
  alvo = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; pedirOlhar();
});
function piscar(b) {
  if (calmo) return;
  const uma = () => { b.classList.add('piscando'); setTimeout(() => b.classList.remove('piscando'), 130); if (b.isConnected) setTimeout(uma, 2200 + Math.random() * 4200); };
  setTimeout(uma, 1500 + Math.random() * 3000);
}
document.querySelectorAll('.boneco').forEach(piscar);
pedirOlhar();
