// Contagem de prazo da página de vendas: a mesma regra do Rito (api/src/datas.js e api/src/intimacoes.js), sem o
// calendário de cada tribunal, que só existe dentro do sistema. O teste api/testes/vendas-prazo.test.js confere que
// as duas contas dão o mesmo dia. Datas em texto 'AAAA-MM-DD', contas em UTC.
const DIA = 86400000;
export const paraData = (s) => { const [a, m, d] = s.split('-').map(Number); return new Date(Date.UTC(a, m - 1, d)); };
export const paraTexto = (dt) => dt.toISOString().slice(0, 10);
export const somarDias = (s, n) => paraTexto(new Date(paraData(s).getTime() + n * DIA));
export const diasEntre = (de, ate) => Math.round((paraData(ate) - paraData(de)) / DIA);

function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

const guardados = new Map();
function feriados(ano) {
  if (!guardados.has(ano)) {
    const p = pascoa(ano);
    guardados.set(ano, new Map([
      [`${ano}-01-01`, 'Confraternização Universal'], [somarDias(p, -48), 'Carnaval'], [somarDias(p, -47), 'Carnaval'],
      [somarDias(p, -2), 'Sexta-feira Santa'], [`${ano}-04-21`, 'Tiradentes'], [`${ano}-05-01`, 'Dia do Trabalho'],
      [somarDias(p, 60), 'Corpus Christi'], [`${ano}-09-07`, 'Independência'], [`${ano}-10-12`, 'Nossa Senhora Aparecida'],
      [`${ano}-11-02`, 'Finados'], [`${ano}-11-15`, 'Proclamação da República'], [`${ano}-11-20`, 'Consciência Negra'],
      [`${ano}-12-25`, 'Natal'],
    ]));
  }
  return guardados.get(ano);
}

// por que o dia não conta: { tipo: 'fds' | 'feriado' | 'recesso', texto }, ou null se for dia útil
export function motivo(s) {
  const dow = paraData(s).getUTCDay(), md = s.slice(5);
  const f = feriados(Number(s.slice(0, 4))).get(s);
  if (f) return { tipo: 'feriado', texto: f };
  if (md >= '12-20' || md <= '01-20') return { tipo: 'recesso', texto: 'prazos suspensos (CPC, art. 220)' };
  if (dow === 0 || dow === 6) return { tipo: 'fds', texto: dow ? 'sábado' : 'domingo' };
  return null;
}

// publicação: primeiro dia com expediente depois da disponibilização no diário (o fórum reabre em 07/01)
export function publicacao(disponibilizado) {
  let d = disponibilizado;
  for (;;) {
    d = somarDias(d, 1);
    const dow = paraData(d).getUTCDay(), md = d.slice(5);
    if (dow && dow !== 6 && !feriados(Number(d.slice(0, 4))).has(d) && md < '12-20' && md > '01-06') return d;
  }
}

// { publicado, vence, contados: Map(dia → nº na contagem), parados: dias de suspensão atravessados }
export function contar(disponibilizado, dias) {
  const publicado = publicacao(disponibilizado);
  const contados = new Map();
  let d = publicado, parados = 0;
  while (contados.size < dias) {
    d = somarDias(d, 1);
    const m = motivo(d);
    if (!m) contados.set(d, contados.size + 1);
    else if (d.slice(5) >= '12-20' || d.slice(5) <= '01-20') parados++;
  }
  return { publicado, vence: d, contados, parados };
}
