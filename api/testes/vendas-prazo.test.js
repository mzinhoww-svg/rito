// A calculadora da página de vendas (vendas/prazo.js) precisa dar o mesmo dia que o Rito dá por dentro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularVencimento, somarDias } from '../src/datas.js';
import { dataPublicacao } from '../src/intimacoes.js';
import { contar } from '../../vendas/prazo.js';

test('página de vendas: publicação e vencimento iguais aos do sistema, dia a dia, de 2026 a 2028', () => {
  for (let d = '2026-01-01'; d <= '2028-12-31'; d = somarDias(d, 1)) {
    for (const dias of [5, 10, 15, 30]) {
      const r = contar(d, dias);
      const publicado = dataPublicacao(d);
      assert.equal(r.publicado, publicado, `publicação de ${d}`);
      assert.equal(r.vence, calcularVencimento(publicado, dias), `${dias} dias a partir de ${d}`);
    }
  }
});

test('página de vendas: disponibilizado em 17/12/2026, 15 dias úteis atravessam o recesso e o Carnaval', () => {
  assert.equal(contar('2026-12-17', 15).vence, '2027-02-12');
});
