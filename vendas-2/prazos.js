// A mesma contagem de api/src/datas.js (dias úteis do CPC, arts. 219, 220 e 224), só com feriados nacionais.
// Mudou lá, mude aqui. Teste: node vendas-2/prazos.teste.mjs
(function (raiz) {
  const DIA = 86400000;
  const paraData = (s) => { const [a, m, d] = s.split('-').map(Number); return new Date(Date.UTC(a, m - 1, d)); };
  const somarDias = (s, n) => new Date(paraData(s).getTime() + n * DIA).toISOString().slice(0, 10);
  const semana = (s) => paraData(s).getUTCDay();
  function pascoa(ano) {
    const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  }
  const guardados = new Map();
  function feriados(ano) {
    if (guardados.has(ano)) return guardados.get(ano);
    const p = pascoa(ano);
    const f = new Map([
      [`${ano}-01-01`, 'Confraternização Universal'], [somarDias(p, -48), 'Carnaval'], [somarDias(p, -47), 'Carnaval'],
      [somarDias(p, -2), 'Sexta-feira Santa'], [`${ano}-04-21`, 'Tiradentes'], [`${ano}-05-01`, 'Dia do Trabalho'],
      [somarDias(p, 60), 'Corpus Christi'], [`${ano}-09-07`, 'Independência'], [`${ano}-10-12`, 'Nossa Senhora Aparecida'],
      [`${ano}-11-02`, 'Finados'], [`${ano}-11-15`, 'Proclamação da República'], [`${ano}-12-25`, 'Natal'],
    ]);
    if (ano >= 2024) f.set(`${ano}-11-20`, 'Consciência Negra');
    guardados.set(ano, f);
    return f;
  }
  // 'fim' (sábado ou domingo), 'feriado', 'recesso' ou null (dia útil)
  function pula(s) {
    if (semana(s) % 6 === 0) return 'fim';
    if (feriados(Number(s.slice(0, 4))).has(s)) return 'feriado';
    const md = s.slice(5);
    return md >= '12-20' || md <= '01-20' ? 'recesso' : null;
  }
  // todos os dias depois da publicação até o vencimento: [{ data, pula, n }]
  function contar(inicio, dias) {
    const lista = [];
    for (let d = inicio, n = 0; n < dias;) {
      d = somarDias(d, 1);
      const p = pula(d);
      if (!p) n += 1;
      lista.push({ data: d, pula: p, n: p ? null : n });
    }
    return lista;
  }
  raiz.RitoPrazos = { contar, somarDias, semana, feriados };
})(typeof window === 'undefined' ? globalThis : window);
