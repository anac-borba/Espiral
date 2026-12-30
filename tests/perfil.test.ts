import { test } from 'node:test';
import assert from 'node:assert/strict';
import { executar, relatorio } from '../src/index.ts';
import { Perfilador } from '../src/perfil.ts';

const medir = (fonte: string, opcoes = {}) => {
  const r = executar(fonte, { gravar: false, perfil: true, ...opcoes });
  const vezes = Object.fromEntries(r.perfil!.linhas.map((l) => [l.linha, l.vezes]));
  const funcao = (nome: string) => r.perfil!.funcoes.find((f) => f.nome === nome)!;
  return { r, p: r.perfil!, vezes, funcao };
};

test('conta quantas vezes cada linha rodou', () => {
  const { vezes } = medir('x = 0\npara i de 1 ate 10\n  se i % 2 == 0\n    x += i\n  fim\nfim\nenquanto x > 0\n  x -= 10\nfim');
  assert.deepEqual([vezes[1], vezes[3], vezes[4], vezes[8]], [1, 10, 5, 3]);
  assert.equal(vezes[2], 11);
});

test('conta as chamadas, inclusive as recursivas e as feitas por mapear', () => {
  const { funcao, p } = medir('func fib(n)\n  se n < 2\n    retornar n\n  fim\n  retornar fib(n - 1) + fib(n - 2)\nfim\nfunc dobro(n)\n  retornar n * 2\nfim\nmostrar(fib(10), [1, 2, 3].mapear(dobro))');
  assert.equal(funcao('fib').chamadas, 177);
  assert.equal(funcao('dobro').chamadas, 3);
  assert.equal(funcao('fib').linha, 1);
  assert.ok(Math.abs(funcao('principal').total - p.ms) < 1e-9);
  assert.ok(funcao('fib').total <= p.ms);
});

test('o tempo vai para a linha certa e nada conta duas vezes', () => {
  let agora = 0;
  const p = new Perfilador(() => agora);
  p.ir(p.raiz, null, 1, true); agora += 5;
  const f = p.entrar(p.raiz, 'f', 10);
  p.ir(f, null, 11, true); agora += 20;
  const g = p.entrar(f, 'g', 20);
  p.ir(g, null, 21, true); agora += 3;
  assert.equal(p.entrar(g, 'f', 10), f);
  p.ir(f, null, 11, true); agora += 2;
  p.ir(p.raiz, null, 1, false); agora += 1;
  const r = p.resultado(), por = Object.fromEntries(r.funcoes.map((x) => [x.nome, [x.proprio, x.total, x.chamadas]]));
  assert.deepEqual(por, { f: [22, 25, 2], principal: [6, 31, 1], g: [3, 3, 1] });
  assert.deepEqual(r.linhas.map((l) => [l.linha, l.ms, l.vezes]), [[11, 22, 2], [1, 6, 1], [21, 3, 1]]);
  assert.equal(r.ms, 31);
});

test('mede ciclos, sinais, arquivos importados e programas que param com erro', () => {
  const modulo = 'func triplo(n)\n  retornar n * 3\nfim';
  const { p, funcao, r } = medir('importar "m.esp"\nfunc sonda(n)\n  emitir "a", triplo(n)\nfim\ntransmitir sonda(4)\nmostrar(sintonizar "a")\nciclo\n  lembrar x = 0\n  x += 1\n  se x == 3\n    escapar\n  fim\n  supernova\nfim\nmostrar(1 / 0)', { arquivo: 'p.esp', ler: () => ({ id: 'm.esp', nome: 'm.esp', fonte: modulo }) });
  assert.match(r.erro!.message, /divisão por zero/);
  assert.equal(funcao('sonda').chamadas, 1);
  assert.equal(funcao('triplo').chamadas, 1);
  assert.ok(p.linhas.some((l) => l.arquivo !== null));
  assert.equal(p.linhas.find((l) => l.linha === 9 && l.arquivo === null)!.vezes, 3);
});

test('sem pedir, nada é medido; o resultado do programa é o mesmo', () => {
  const fonte = 'l = [3, 1, 2]\nmostrar(l.ordenar(func(a, b) => a - b))\nmostrar(aleatorio(1, 100))';
  assert.equal(executar(fonte).perfil, null);
  assert.deepEqual(medir(fonte).r.saida, executar(fonte).saida);
});

test('o relatório mostra funções, linhas e o código', () => {
  const fonte = 'func f(n)\n  retornar n + 1\nfim\npara i de 1 ate 2000\n  f(i)\nfim', t = relatorio(medir(fonte).p, (_, l) => fonte.split('\n')[l - 1]);
  assert.match(t, /2\.000 +f \(linha 1\)/);
  assert.match(t, /2\.000 +2 +retornar n \+ 1/);
});
