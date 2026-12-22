import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MISSOES, verificarMissao } from '../src/expedicao.ts';

for (const m of MISSOES) {
  test(`missão ${m.planeta}: a solução passa e o código inicial não`, () => {
    const certo = verificarMissao(m, m.solucao);
    assert.equal(certo.ok, true, `${m.planeta}: ${certo.mensagens.join(' | ')}`);
    const inicial = verificarMissao(m, m.codigoInicial);
    assert.equal(inicial.ok, false, `${m.planeta}: o código inicial não deveria passar`);
    assert.ok(inicial.mensagens.length > 0);
  });
}

test('as mensagens explicam o que está errado', () => {
  const gemeos = MISSOES.find((m) => m.id === 'gemeos')!;
  const v = verificarMissao(gemeos, 'func alerta(areia)\n  se areia > 70\n    retornar "perigo"\n  senao\n    retornar "seguro"\n  fim\nfim');
  assert.equal(v.ok, false);
  assert.match(v.mensagens[0], /alerta\(70\) deveria ser "atenção"/);
});
