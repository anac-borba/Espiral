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

test('a escrita segue a ordem do código e se fecha em espiral', () => {
  const d = desenho(Array.from({ length: 24 }, (_, i) => `v${i} = ${i}`).join('\n'));
  const saltos = d.nos.slice(1).map((n, i) => Math.hypot(n.x - d.nos[i].x, n.y - d.nos[i].y));
  assert.ok(Math.max(...saltos) < 3 * Math.min(...saltos), 'instruções vizinhas ficam lado a lado');
  let giro = 0;
  for (let i = 2; i < d.nos.length; i++) {
    const [a, b, c] = [d.nos[i - 2], d.nos[i - 1], d.nos[i]];
    const v = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
    giro += Math.atan2(Math.sin(v), Math.cos(v));
  }
  assert.ok(Math.abs(giro) > 1.6 * Math.PI, `a curva deu ${(giro / Math.PI).toFixed(2)}π`);
  assert.ok(d.limites[2] > d.limites[0] && d.limites[3] > d.limites[1]);
});

test('todas as linhas estão ligadas e cada instrução tem o seu trecho', () => {
  for (const nome of ['sistema-solar', 'lua-quantica', 'fibonacci', 'tradutor', 'viagem', 'planetas']) {
    const d = desenho(readFileSync(`exemplos/${nome}.esp`, 'utf8')), chave = (p: [number, number]) => p.map((v) => v.toFixed(9)).join();
    const vizinhos = new Map<string, string[]>();
    for (const t of d.tracos) for (const [a, b] of [[t.de, t.ate], [t.ate, t.de]]) vizinhos.set(chave(a), [...(vizinhos.get(chave(a)) ?? []), chave(b)]);
    const vistos = new Set([chave(d.tracos[0].de)]), fila = [...vistos];
    while (fila.length) for (const v of vizinhos.get(fila.pop()!)!) if (!vistos.has(v)) { vistos.add(v); fila.push(v); }
    assert.equal(vistos.size, vizinhos.size, `${nome}: há linhas soltas`);
    assert.deepEqual([...new Set(d.tracos.map((t) => t.no))].sort((a, b) => a - b), d.nos.map((_, i) => i), nome);
    for (const n of d.nos) assert.ok(vistos.has(chave([n.x, n.y])), `${nome}: linha ${n.linha} fora da escrita`);
  }
});

test('o mesmo programa dá sempre o mesmo desenho, e programas diferentes dão desenhos diferentes', () => {
  const a = desenho('a = 1\nmostrar(a)');
  assert.deepEqual(a, desenho('a = 1\nmostrar(a)'));
  assert.notDeepEqual(a.tracos, desenho('a = 1\n\nmostrar(a)').tracos);
  assert.deepEqual(desenho('').tracos, []);
});

test('um programa muito longo é desenhado depressa', () => {
  const inicio = performance.now(), d = desenho(Array.from({ length: 4000 }, (_, i) => `se ${i} > 1\n  v = ${i}\nfim`).join('\n'));
  assert.equal(d.nos.length, 8000);
  assert.ok(performance.now() - inicio < 3000, `${(performance.now() - inicio).toFixed(0)} ms`);
});

test('o exemplo do sistema solar tem ramos em três níveis', () => {
  const d = desenharEspiral(Parser.analisar(readFileSync('exemplos/sistema-solar.esp', 'utf8')));
  assert.deepEqual([...new Set(d.nos.map((n) => n.nivel))].sort(), [0, 1, 2]);
});
