// CPF/CNPJ escrito no teor das publicações do DJEN (dados fictícios).
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DJEN_INTERVALO_MS = '0';
const { temDocumento } = await import('../src/documento-djen.js');
const { consultarComunicacoes, conferirTeorDjen } = await import('../src/djen.js');
const resposta = (items, count = items.length) => new Response(JSON.stringify({ status: 'success', count, items }));

test('documento só vale inteiro: com ou sem pontuação, nunca pedaço de outro número', () => {
  for (const t of ['CPF: 111.444.777-35,', 'cpf 11144477735', '111 444 777 35', '(111.444.777-35)']) assert.ok(temDocumento(t, '11144477735'), t);
  for (const t of ['9111.444.777-35', '111444777350', '111.444.777-36', '', null]) assert.ok(!temDocumento(t, '11144477735'), String(t));
  assert.ok(temDocumento('CNPJ 11.222.333/0001-81', '11222333000181'));
});

test('busca no teor: exige período e para no teto de páginas, sem dividir o período', async () => {
  await assert.rejects(consultarComunicacoes({ texto: '111.444.777-35' }), /período/);
  let chamadas = 0;
  const cheia = Array.from({ length: 100 }, (_, i) => ({ id: i }));
  const r = await consultarComunicacoes({ texto: '111.444.777-35', inicio: '2026-01-01', fim: '2026-12-31', maxPaginas: 3 },
    { fetchFn: async () => { chamadas++; return resposta(cheia, 50000); } });
  assert.equal(chamadas, 3);
  assert.equal(r.completo, false);
});

test('conferência ao subir: só contagens, nunca um CPF', async () => {
  const fetchFn = async (url) => (new URL(url).searchParams.get('texto')
    ? resposta([{ texto: 'CPF 111.444.777-35' }, { texto: 'CPF nos autos' }], 40) : resposta([{ texto: 'Intimação' }], 1000));
  const r = await conferirTeorDjen('2026-12-01', { fetchFn });
  assert.match(r, /1000 publicações, 40 com a palavra CPF \(amostra: 2 de 2 conferem, 1 com o número inteiro\)/);
  assert.ok(!r.includes('111.444'));
  assert.match(await conferirTeorDjen('2026-12-01', { fetchFn: async () => { throw new Error('fora'); } }), /falhou/);
});
