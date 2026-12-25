import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALVOS, atacar } from './apoio/fuzz.ts';

for (const alvo of Object.keys(ALVOS)) test(`programas aleatórios: ${alvo}`, async () => assert.deepEqual(await atacar(alvo, 600), []));

for (const [alvo, sinal] of [['plantado: tropeço', /TypeError/], ['plantado: laço', /prendeu a thread/]] as const) test(`o ataque percebe a falha ${alvo}`, async () => {
  assert.match((await atacar(alvo, 40)).join('\n'), sinal);
});
