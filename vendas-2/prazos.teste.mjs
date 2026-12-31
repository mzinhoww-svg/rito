// Confere a contagem da página contra a da API em todos os dias de 2024 a 2031.
import assert from 'node:assert';
import { calcularVencimento, somarDias } from '../api/src/datas.js';
import './prazos.js';

let casos = 0;
for (let d = '2024-01-01'; d < '2032-01-01'; d = somarDias(d, 1)) {
  for (const dias of [5, 10, 15, 30]) {
    assert.equal(globalThis.RitoPrazos.contar(d, dias).at(-1).data, calcularVencimento(d, dias), `${d} + ${dias}`);
    casos += 1;
  }
}
console.log(`${casos} prazos iguais aos da API.`);
