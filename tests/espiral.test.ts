import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { desenharEspiral } from '../src/espiral.ts';
import { Parser } from '../src/parser.ts';

const desenho = (c: string) => desenharEspiral(Parser.analisar(c));

test('cada instrução vira um ponto, inclusive as dos blocos', () => {
  const d = desenho('a = 1\nse a > 0\n  b = 2\n  c = 3\nsenao\n  d = 4\nfim\nmostrar(a)');
  assert.equal(d.nos.length, 6);
  assert.deepEqual(d.nos.map((n) => n.linha).sort((x, y) => x - y), [1, 2, 3, 4, 6, 8]);
  assert.deepEqual(d.nos.filter((n) => n.nivel === 1).map((n) => n.linha).sort(), [3, 4, 6]);
});

test('tipos dos pontos', () => {
  const d = desenho('lembrar x = 0\nq = quantico [1, 2]\nciclo ate x == 1\n  x += 1\n  supernova\nfim\nmostrar(x)');
  const tipo = (l: number) => d.nos.find((n) => n.linha === l)!.tipo;
  assert.equal(tipo(1), 'lembrar');
  assert.equal(tipo(2), 'quantico');
  assert.equal(tipo(3), 'ciclo');
  assert.equal(tipo(5), 'fim-de-ciclo');
  assert.equal(tipo(7), 'saida');
});

test('a espiral principal se afasta do centro', () => {
  const d = desenho(Array.from({ length: 12 }, (_, i) => `v${i} = ${i}`).join('\n'));
  const raios = d.nos.map((n) => Math.hypot(n.x, n.y));
  for (let i = 1; i < raios.length; i++) assert.ok(raios[i] > raios[i - 1]);
  assert.ok(d.limites[2] > d.limites[0] && d.limites[3] > d.limites[1]);
});

test('o exemplo do sistema solar tem ramos em três níveis', () => {
  const d = desenharEspiral(Parser.analisar(readFileSync('exemplos/sistema-solar.esp', 'utf8')));
  assert.deepEqual([...new Set(d.nos.map((n) => n.nivel))].sort(), [0, 1, 2]);
});
